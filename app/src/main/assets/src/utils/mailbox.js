// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   mailbox — a message to the dev of this app: the draft, the pictures, the outbox
   ═══════════════════════════════════════════════════════════════════════
   Corbin 2026-12-23: "a feature so anyone using the app can anonymously message
   me with complaints, suggestions, anything, and the option to attach
   screenshots". The page is ui/screens/WriteScreen.jsx, the other end is his
   Worker (mail/README.md):

     POST https://mail.votreader.workers.dev/v1/message   multipart/form-data:
          m = {id, words, helps: [[label, value], ...], answer}, p = JPEGs
     204 it has it · 400, 413, 415 never as it is · 410 he closed it · else later.

   Anonymous: `id` is made anew for each message, so that one sent twice is one;
   it says nothing about who or which phone. The page he was on, the version and
   the kind of device (facts) and what the problem log holds (problems) go beside
   the words by themselves, without a word of the reader's. `answer`, the way to
   reach him, was asked for until 2026-12-26 and still goes with a message kept
   from then.
   A picture is drawn again (redraw), so what a camera writes into a file (the
   place, the phone) stays here.

   Nothing typed is lost: every letter is kept as it is typed, in a small
   database of its own ('votreader-mail', one store, `box`): 'draft', 'pics' and
   one 'out:<id>' for each message on its way. Of its own, so the service worker
   can empty it with the app closed (Background Sync 'mail', service-worker.js
   drainMail) and a picture never swells the library's database. It is in no
   backup; Delete all my data deletes it (backup-flow.js). A phone where nobody
   wrote never gets one: only a first write makes it.

   Bundle-d; _entry-d.js starts it.
   ═══════════════════════════════════════════════════════════════════════ */

import { JournalMediaStore } from '../stores/journal-media-store.js';
import { getBuildVersion, fetchServerBuildVersion } from './build-version.js';
import { PlatformBridge } from './platform-bridge.js';
import { isIpad } from './ipad.js';
import { timeAgo } from './dates.js';
import { bibleFor } from '../data/translations.js';

export const MAIL_URL = 'https://mail.votreader.workers.dev/v1/message';
export const MAIL_DB = 'votreader-mail';
export const MAIL_SYNC_TAG = 'mail';
export const MAIL_WORDS_MAX = 6000;
export const MAIL_PICTURES_MAX = 4;
/** The Worker takes 900 KB a picture. */
const PICTURE_BYTES = 880 * 1024;
const SEND_TIMEOUT_MS = 90000;
const STORE = 'box';
/** The Worker takes 6 lines of 300 letters beside the words, and his channel shows 900 letters of them. */
const LINE_MAX = 300, LINES_SHOWN = 860, LOG_LINES = 2;
/** Left by the crash panel's Send feedback (ErrorBoundary.jsx): what went wrong. */
export const MAIL_CRASH_KEY = 'vot-mail-crash';

/** @typedef {{ words: string, from?: string[] }} MailDraft  from: the place it was begun at and its name, for a start of the app
 *  that has not loaded that text */
/** @typedef {'waiting' | 'closed' | 'refused' | 'sent'} MailState */
/** @typedef {{ id: string, words: string, helps: [string, string][], answer: string, pics: Blob[], at: number, state: MailState, trying?: boolean }} MailItem */

/** @returns {MailDraft} */
const empty = () => ({ words: '' });
/** Words of several places as one text. @param {(string | undefined)[]} parts */
const _join = (...parts) => parts.filter(Boolean).join('\n\n').slice(0, MAIL_WORDS_MAX);
/** @type {MailDraft} */
let _draft = empty();
/** @type {Blob[]} */
let _pics = [];
/** @type {MailItem[]} */
let _out = [];
/** False once this browser would not keep a write: the page says to send before leaving. */
let _keeps = true;
/** Something was typed or added before the stored draft was read: it stays. */
let _touched = false;
let _version = 0;
/** @type {Promise<void> | null} */
let _loading = null;
/** @type {Promise<void> | null} */
let _flushing = null;
/** @type {Set<() => void>} */
const _listeners = new Set();

function _bump() {
  _version++;
  _listeners.forEach((cb) => { try { cb(); } catch (e) { console.warn('[mail] subscriber threw', e); } });
}

/**
 * One transaction on the box; `fn` fills `done` with what it read. The connection is closed after each, so nothing holds
 * up Delete all my data. @param {IDBTransactionMode} mode @param {(store: IDBObjectStore, done: (v: any) => void) => void} fn
 * @returns {Promise<any>} undefined when there is no box yet and this only reads
 */
function _box(mode, fn) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MAIL_DB, 1);
    let absent = false;
    req.onupgradeneeded = () => {
      if (mode === 'readonly') { absent = true; /** @type {IDBTransaction} */ (req.transaction).abort(); return; }
      req.result.createObjectStore(STORE);
    };
    req.onerror = (e) => { if (absent) { e.preventDefault(); resolve(undefined); } else reject(req.error); };
    req.onsuccess = () => {
      const db = req.result;
      /** @type {any} */
      let out;
      try {
        const tx = db.transaction(STORE, mode);
        fn(tx.objectStore(STORE), (v) => { out = v; });
        tx.oncomplete = () => { db.close(); resolve(out); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
      } catch (e) { db.close(); reject(e); }
    };
  });
}

/** @type {Promise<void>} */
let _writes = Promise.resolve();
/** @param {(store: IDBObjectStore) => void} fn @returns {Promise<void>} after every write before it */
function _write(fn) {
  _writes = _writes.then(() => _box('readwrite', fn)).then(() => { _keeps = true; }, (e) => {
    if (_keeps) { _keeps = false; console.warn('[mail] not kept', e); _bump(); }
  });
  return _writes;
}

/** The stored draft, its pictures and what waits. @returns {Promise<void>} */
function load() {
  _loading = _loading || _box('readonly', (store, done) => {
    /** @type {any} */
    const got = { out: [] };
    store.openCursor().onsuccess = (e) => {
      const c = /** @type {any} */ (e.target).result;
      if (!c) { done(got); return; }
      if (String(c.key).startsWith('out:')) got.out.push(c.value); else got[c.key] = c.value;
      c.continue();
    };
  }).then((got) => {
    if (!got) return;
    if (!_touched) { const { words, answer, from } = got.draft || {}; _draft = { words: _join(words, answer), from }; _pics = got.pics || []; }
    _out = got.out.sort((/** @type {MailItem} */ a, /** @type {MailItem} */ b) => a.at - b.at).concat(_out);
    _bump();
  }).catch(() => { _keeps = false; _bump(); });
  return _loading;
}

const _keepDraft = () => { const d = _draft; return _write((s) => { s.put(d, 'draft'); }); };
const _keepPics = () => { const p = _pics; return _write((s) => { s.put(p, 'pics'); }); };

/** @param {Partial<MailDraft>} part */
function edit(part) {
  _touched = true;
  _draft = { ..._draft, ...part };
  _bump();
  void _keepDraft();
}

/** A picture as the app draws it: a JPEG no larger than the Worker takes, with nothing of the file it came from. @param {Blob} file */
async function redraw(file) {
  for (const [maxDim, quality] of [[2000, 0.82], [1600, 0.72], [1200, 0.6]]) {
    const { blob } = await JournalMediaStore.compressImage(file, { maxDim, quality });
    if (blob.size <= PICTURE_BYTES) return blob;
  }
  throw new Error('too large');
}

/** Add pictures, up to MAIL_PICTURES_MAX. @param {Iterable<File>} files @returns {Promise<'' | 'full' | 'unread'>} why one was left out */
async function addPictures(files) {
  /** @type {'' | 'full' | 'unread'} */
  let why = '';
  for (const f of Array.from(files)) {
    if (_pics.length >= MAIL_PICTURES_MAX) return 'full';
    try {
      const blob = await redraw(f);
      _touched = true;
      _pics = _pics.concat(blob);
      _bump();
    } catch (_e) { why = 'unread'; }
  }
  void _keepPics();
  return why;
}

/** @param {number} i */
function removePicture(i) {
  _pics = _pics.filter((_p, n) => n !== i);
  _bump();
  void _keepPics();
}

/** 16 random bytes as 22 letters. */
function _newId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {MailItem} item @returns {Promise<MailState>} */
async function _post(item) {
  const form = new FormData();
  form.set('m', JSON.stringify({ id: item.id, words: item.words, helps: item.helps, answer: item.answer }));
  item.pics.forEach((p) => form.append('p', p, 'p.jpg'));
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetch(MAIL_URL, { method: 'POST', body: form, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: ctl.signal });
    return res.ok ? 'sent' : res.status === 410 ? 'closed' : [400, 413, 415].includes(res.status) ? 'refused' : 'waiting';
  } catch (_e) { return 'waiting'; } finally { clearTimeout(timer); }
}

/** One at a time with the service worker and every other tab, so a picture is not sent twice. @param {() => Promise<void>} fn */
const _alone = (fn) => (navigator.locks ? navigator.locks.request(MAIL_DB, fn) : fn());

/** Send what waits. @returns {Promise<void>} */
function flush() {
  _flushing = _flushing || _alone(async () => {
    await _writes;
    // What the service worker sent while the app was closed or asleep is no longer in the box.
    const kept = _keeps ? await _box('readonly', (store, done) => { store.getAllKeys().onsuccess = (e) => done(/** @type {any} */ (e.target).result); }).catch(() => null) : null;
    for (const item of _out.filter((m) => m.state !== 'sent' && m.state !== 'refused')) {
      if (!_out.includes(item)) continue;                      // taken back meanwhile
      item.trying = true;
      _bump();
      const state = kept && !kept.includes('out:' + item.id) ? 'sent' : await _post(item);
      item.trying = false;
      item.state = state;
      _bump();
      if (state === 'sent') await _write((s) => { s.delete('out:' + item.id); });
      else if (state !== 'waiting') await _write((s) => { s.put({ ...item }, 'out:' + item.id); });
      else break;                                              // no network, or too many at once: the rest waits too
    }
  }).catch(() => {}).then(() => { _flushing = null; });
  return _flushing;
}

/** Whether a message goes by itself with the app closed: Background Sync, and a service worker that runs this page. */
const goesClosed = () => 'SyncManager' in window && !!(navigator.serviceWorker && navigator.serviceWorker.controller);

/** An error can quote what it was reading: quoted words stay out (a name out of the code may stay), and any address. @param {string} s */
const _bare = (s) => s.replace(/(?<![\p{L}\p{N}])["'`“‘](.+?)["'`”’](?![\p{L}\p{N}])/gu, (all, words) => (/json/i.test(s) || !/^[\w$.()[\]-]{1,40}$/.test(words) ? '“…”' : all))
  .replace(/\S+@\S+/g, '(address)');

/** What the problem log holds, as it goes with a message without being asked for (Corbin 2026-12-23): the newest first, the
 *  same thing once with how often, in as many letters as are left. @param {number} room @returns {[string, string][]} */
function problems(room) {
  /** @type {any} */
  let log = [];
  try { log = JSON.parse(PlatformBridge.getCrashLog()); } catch (_e) { /* none */ }
  /** @type {Map<string, { t: number, n: number }>} */
  const seen = new Map();
  for (const e of Array.isArray(log) ? log.reverse() : []) {
    if (!e || e.lvl === 'I') continue;   // how long something took, no problem
    const what = _bare(e.tag + ': ' + e.msg).replace(/\s+/g, ' ').slice(0, 160);
    const had = seen.get(what);
    if (had) had.n++; else seen.set(what, { t: e.t, n: 1 });
  }
  /** @type {[string, string][]} */
  const lines = [];
  for (const [what, { t, n }] of seen) {
    const one = timeAgo(t) + ', ' + what + (n > 1 ? ' (' + n + ' times)' : '');
    const last = lines[lines.length - 1];
    room -= one.length + 2;
    if (room < 0) break;
    if (last && last[1].length + one.length + 2 <= LINE_MAX) last[1] += '; ' + one;
    else if (lines.length < LOG_LINES) { lines.push(['Problem log', one]); room -= 16; }
    else break;
  }
  return lines;
}

/**
 * The draft becomes a message on its way, in one step, and is sent now if it can be.
 * @param {[string, string][]} helps what goes beside the words (facts) @returns {Promise<MailItem>} it, and how it went
 */
async function send(helps) {
  const log = problems(LINES_SHOWN - helps.reduce((n, h) => n + h[0].length + h[1].length + 6, 0));
  /** @type {MailItem} */
  const item = { id: _newId(), words: _draft.words.trim(), helps: helps.concat(log), answer: '', pics: _pics, at: Date.now(), state: 'waiting' };
  _out = _out.concat(item);
  _draft = empty();
  _pics = [];
  _touched = true;
  _bump();
  await _write((s) => { s.put({ ...item }, 'out:' + item.id); s.put(_draft, 'draft'); s.delete('pics'); });
  try { sessionStorage.removeItem(MAIL_CRASH_KEY); } catch (_e) { /* no storage */ }
  // Asked for before the first try, so that closing the app in the middle of it loses nothing.
  if (goesClosed()) navigator.serviceWorker.ready.then((/** @type {any} */ reg) => reg.sync.register(MAIL_SYNC_TAG)).catch(() => {});
  if (_flushing) await _flushing;
  await flush();
  return item;
}

/** A message that has not gone comes back into the draft, behind what is there. @param {string} id @returns {Promise<void>} */
async function takeBack(id) {
  const item = _out.find((m) => m.id === id);
  if (!item) return;
  _out = _out.filter((m) => m !== item);
  _touched = true;
  _draft = { ..._draft, words: _join(_draft.words, item.words, item.answer) };
  _pics = _pics.concat(item.pics).slice(0, MAIL_PICTURES_MAX);
  _bump();
  const d = _draft, p = _pics;
  await _write((s) => { s.put(d, 'draft'); s.put(p, 'pics'); s.delete('out:' + id); });
}

/** App start (_entry-b.js): what waited from last time goes, and again whenever the network or the app comes back. */
function start() {
  const go = () => { if (navigator.onLine !== false) void load().then(() => { if (_out.some((m) => m.state !== 'sent' && m.state !== 'refused')) void flush(); }); };
  window.addEventListener('online', go);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') go(); });
  setTimeout(go, 6000);
}

/** The place a reader wrote from, past Settings and About, in words that show nothing of theirs: a search's words, the
 *  name they gave a tab and a journal entry's title stay out. The three first pages, where the gear is, say little by themselves
 *  ("a user can have many reading tabs", Corbin 2026-12-23): the text opened last goes with them.
 *  @param {any} origin @param {any} settings @param {string} [last] */
function _place(origin, settings, last) {
  let o = origin;
  while (o && ['settings', 'about', 'write'].includes(o.screen)) o = o.returnOrigin;
  if (!o) return '';
  if (o.screen === 'search') return 'Search';
  const first = o.screen === 'home' ? 'Read' : o.screen === 'audio-library' ? 'Listen' : o.screen === 'library' ? 'Yours' : '';
  if (first) return 'The ' + first + ' page' + (last ? ' · last open: ' + last : '');
  const d = /** @type {any} */ (window).describeTab(o);   // bundle-d's
  const key = [o.screen, o.bookId, o.chapterNum, o.letterId, o.studyChapterId].join(), was = _draft.from;
  if (!d.resolved && was && was[0] === key) return was[1];
  // a chapter by its translation, not its Testament
  const name = [d.title, o.screen === 'bible-ch' && settings.translation ? bibleFor(settings.translation, o.bookId).toUpperCase() : d.subtitle].filter(Boolean).join(' · ');
  if (d.resolved) _draft = { ..._draft, from: [key, name] };
  return name;
}

/** "Chrome 159 on Android", the browser and the system by name and number, nothing finer. An iPad says it is a Mac, so it is asked.
 * @param {string} ua @param {boolean} [ipad] */
export function browserWords(ua, ipad = isIpad()) {
  /** @type {[RegExp, string][]} */
  const browsers = [[/\bEdgA?\/(\d+)/, 'Edge'], [/SamsungBrowser\/(\d+)/, 'Samsung Internet'], [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'], [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'], [/Version\/([\d.]+).*Safari/, 'Safari']];
  /** @type {[RegExp, string][]} */
  const systems = [[/iPhone|iPad/, 'iOS'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']];
  const b = browsers.find(([re]) => re.test(ua)), s = systems.find(([re]) => re.test(ua));
  return (b ? b[1] + ' ' + (/** @type {RegExpExecArray} */ (b[0].exec(ua)))[1] : 'A browser') + (ipad ? ' on iPad' : s ? ' on ' + s[1] : '');
}

/**
 * What goes beside the words, as he reads it. @param {any} origin where Back leads @param {any} settings
 * @param {string} [last] the text opened last, by name
 * @returns {Promise<{ key: string, label: string, value: string }[]>}
 */
async function facts(origin, settings, last) {
  const s = settings || {};
  const build = await getBuildVersion().catch(() => null) || (PlatformBridge.isAndroid ? await fetchServerBuildVersion().catch(() => null) : null);
  const scale = Math.round((parseFloat(String(s.fontScale || '1')) || 1) * 100);
  const theme = document.body.classList.contains('light') ? 'light' : 'dark';
  const installed = PlatformBridge.isAndroid ? ', the Android app' : window.matchMedia && window.matchMedia('(display-mode: standalone)').matches ? ', installed' : '';
  let crash = '';
  try { crash = sessionStorage.getItem(MAIL_CRASH_KEY) || ''; } catch (_e) { /* no storage */ }
  return [
    { key: 'crash', label: 'What went wrong', value: _bare(crash) },
    { key: 'page', label: 'Page you were on', value: _place(origin, s, last) },
    { key: 'app', label: 'App version', value: build ? [build.cacheVersion, build.corpusVersion].filter(Boolean).join(' · ') : '' },
    { key: 'device', label: 'Device type', value: `${browserWords(navigator.userAgent)}${installed} · ${window.innerWidth} × ${window.innerHeight} · text ${scale}% · ${theme}` },
  ].filter((f) => f.value);
}

export const Mailbox = {
  subscribe(/** @type {() => void} */ cb) { _listeners.add(cb); return () => { _listeners.delete(cb); }; },
  getVersion: () => _version,
  draft: () => _draft,
  pictures: () => _pics,
  /** The messages on their way, and those that went while the app is open. */
  out: () => _out,
  keeps: () => _keeps,
  load, edit, addPictures, removePicture, send, takeBack, flush, goesClosed, facts, start,
  /** Tests only. */
  _reset() { _draft = empty(); _pics = []; _out = []; _keeps = true; _touched = false; _loading = null; _flushing = null; _writes = Promise.resolve(); _version = 0; _listeners.clear(); },
};
