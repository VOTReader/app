/* ═══════════════════════════════════════════════════════════════════════
   DataSafety — automatic snapshots + the boot-time data-health check
   ═══════════════════════════════════════════════════════════════════════
   ES module. Bundled into bundle-b; exposed on window for bundle-d (the
   StorageHealthBanner's Restore button, Clear All, Import).

   datasafe 2026-10-05. The owner's phone lost its whole library on 10-02 (55
   highlights, 6 notes, 3 links, 627 read marks, a 48-day streak): the
   WebView's database came back empty with no reinstall and no clear, and the
   only copy that survived was a manual export from 09-24. So:

   1. SNAPSHOT (run, once a day): after EVERY registered store has loaded, the
      raw store records (exactly what an export carries, media excluded) go to
      snapshot-sink - the app's private files on the phone app, OPFS on the
      web - which keeps 7 daily + 4 weekly. A library that looks damaged (2) is
      never snapshotted, so a loss cannot roll the good copies out.
   2. HEALTH CHECK (run, every boot, before 1): the library is scored
      (highlights + notes + links + bookmarks + 3 x journal entries + notebooks
      + read marks / 10) and compared with the newest snapshot. Score under
      half of a snapshot that scored at least MIN_SCORE - in total or in any one
      category - with no import or Clear All just done (HEALTH_SKIP_KEY),
      raises StorageHealth's data-missing banner and a data-health diagnostic
      line. W9 (2026-10-13): a progress reset leaves out only the read marks
      (PROGRESS_RESET_KEY); neither token counts on a database the browser
      created or reset this boot (Clear All's own excepted); and the newest
      snapshot is the newest that READS - one a power cut left broken is
      walked past, and none readable this boot means nothing is judged or saved. The banner's "Keep as is" (acceptCurrent)
      says the drop was the reader's own: today's snapshot is taken at once.
   3. RESTORE (restoreMissing, the banner's button): MERGE the snapshot into
      the live data store by store - record by record, the newer edit wins,
      read counts keep the higher, history unions - so nothing made since the
      snapshot is dropped, then reload. Never a replace.

   2026-10-11: the same phone's database was thrown away again (idb-adapter.js
   header: Chromium found it corrupt at open and recreated it empty). The banner
   came up and Restore ran, but the reader still lost a day and saw the app
   reset. So:

   4. A SNAPSHOT EVERY TIME THE READER LEAVES (saveLatest): once this boot's
      health pass found the library healthy, the page going hidden, pagehide,
      the browser force-closing the database, and every PERIODIC_MS while
      visible each save one, if anything changed. On the phone app it is taken
      from the stores' MEMORY (one page, so memory is the library: no wait on a
      save the kill may cut short, and it works when the database is failing);
      on the web from the database (another tab may hold what this one never
      saw), memory only when that cannot be read, joined then with the newest
      copy another tab saved since this page opened. It is judged like the boot
      pass: a library under half of the last one raises the finding instead.
      Never while a restore, import or Clear All has fenced the stores, nor
      after another tab deleted or upgraded the database, or the reader cleared
      the site in the browser's settings. The daily prune keeps
      the newest of each day, so a wipe now costs nothing made before the
      reader last left the app, instead of up to a day.
   5. AUTO-RESTORE: a library that comes back with NOTHING in it (no
      highlights, notes, links, bookmarks, journal, notebooks, read marks or
      history) beside a snapshot that had something is a thrown-away
      database, not a reader's choice (Clear All and an import set the skip
      token; Android's "Clear storage" and an uninstall take the snapshots
      too). It is restored at once and the page reloads, at most once in ten
      minutes per snapshot (a store that keeps coming back empty gets the
      banner, not a reload loop; Chrome clears a nearly full phone every half
      hour, snapshot-sink.js). Any smaller drop still asks. Either restore leaves a
      note, and the next boot's toast says which copy came back. An empty
      library the reader chose (the skip token, or Keep as is) IS snapshotted,
      so no later boot measures it against an older full copy and undoes it.
   6. A restore after a total wipe takes the snapshot's settings, theme and
      tabs: the live ones are the wipe's defaults (it was the reader's own
      translation, dark theme and open tabs that stayed reset on 10-11).
      Counters keep the higher value and id lists union, field by field.

   Never on the boot path: run() is called by HydrationGate after a delay, or
   at once when this boot met a freshly created database (freshDatabase()).
   ═══════════════════════════════════════════════════════════════════════ */

import { IDBAdapter } from '../stores/idb-adapter.js';
import { storesNotLoaded, storesUnreadable, registeredStores, setStoreWriteFence, isStoreWriteFenced, LS_CLEANUP_DONE_KEY } from '../stores/cached-store.js';
import {
  mergeAnnotationsStore, mergeMapStore, mergeArrayStore, mergePlanStore, mergeListStore, mergeStateStore, putBackJournal, putBackNotes, withoutDeleted, goneOf,
} from '../stores/store-merge.js';
import { DiagnosticLog } from './diagnostic-log.js';
import { StorageHealth } from './storage-health.js';
import { snapshotSink, snapshotTime } from './snapshot-sink.js';
import { showToast } from './toast.js';
import { linkAgain } from './opening.js';
import { announceLibraryChange, heldByOtherTab } from './other-tabs.js';
import { withBackupLockWithin } from './backup-lock.js';
import { applyBackupMeta, readBackupMeta, SONG_VOTES_META } from './song-votes-backup.js';
import { deviceCopy } from './device-word.js';
import { storeLabel, storeNames } from './store-labels.js';
import { pagesMarked } from './hl-keys.js';

/** Set (localStorage) by an import or Clear All just before its reload: the next boot's
 *  smaller library is the reader's own doing, so it is not compared. In LS_SKIP_LIST.
 *  W9: ignored when this boot's database was created or reset by the browser (a wipe met
 *  the reload), except Clear All's own (SKIP_CLEAR_ALL): Clear All deletes the database. */
export const HEALTH_SKIP_KEY = 'vot-health-skip';
/** HEALTH_SKIP_KEY's value after Clear All (backup-flow.js); an import's is '1'. */
export const SKIP_CLEAR_ALL = 'clear-all';
/** W9: set by a progress reset (store-merge.js allowProgressClear): the next boot does not
 *  count the read marks it took, and judges everything else. In LS_SKIP_LIST. */
export const PROGRESS_RESET_KEY = 'vot-health-progress';
/** A snapshot scoring under this is too small to judge a drop against. */
export const MIN_SCORE = 5;
/** Never snapshot a manifest bigger than this (SnapshotStore refuses 24 MB). */
const MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024;
/** The cap in force (a test lowers it). */
let _maxSnapshotBytes = MAX_SNAPSHOT_BYTES;
/** ds5 s34.1: the size of the last snapshot refused for the cap, 0 when none was: Your Data shows it. */
let _tooBigBytes = 0;
/** A snapshot past the cap: logged once a session, kept for status(). @param {number} n */
function _tooBig(n) {
  if (!_tooBigBytes) DiagnosticLog.warn('data-health', 'library too big for an automatic snapshot: ' + n + ' chars (cap ' + _maxSnapshotBytes + '); none saved');
  _tooBigBytes = n;
}
/** Stores never snapshotted: song bytes (gigabytes; they come back from the song sites). */
const SKIP_STORES = new Set(['offline-songs']);
/** localStorage {name, at} of the last auto-restore: once in ten minutes per snapshot (5). In LS_SKIP_LIST. */
export const AUTO_RESTORE_KEY = 'vot-auto-restore';
const AUTO_RESTORE_WINDOW_MS = 600000;
/** localStorage {at, auto}: a restore just ran; the next boot's toast says from when. In LS_SKIP_LIST. */
export const RESTORED_NOTE_KEY = 'vot-restored-note';
/** A snapshot while the reader is in the app, if anything changed (4). */
const PERIODIC_MS = 10 * 60000;
/** Two hidden events this close are one leave (an unchanged library is never saved twice anyway). */
const HIDDEN_GAP_MS = 2000;
/** The vot-state fields that describe the reader's setup, not their library (6). */
const SESSION_FIELDS = ['settings', 'theme', 'tabs', 'activeTabIdx', 'activeReadKey'];

/** @param {any} v */
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
/** @param {any} v */
const arr = (v) => (Array.isArray(v) ? v : []);

/**
 * What a library holds, in reader terms: a highlight over five verses is one, a page's bookmark is one, however many an older version kept on it.
 * @param {Record<string, any>} stores raw store records by name
 */
export function summarize(stores) {
  const s = obj(stores);
  const state = obj(s['vot-state']), marks = Object.values(obj(s['vot-annotations'])).flatMap(arr), marked = arr(s['vot-bookmarks']);
  return {
    highlights: new Set(marks.map((a) => a && (a.groupId || a.id))).size,
    notes: Object.keys(obj(s['vot-notes'])).length,
    links: arr(s['vot-links']).length,
    bookmarks: pagesMarked(marked).size,
    journal: arr(obj(s['vot-journal']).list).length,
    notebooks: arr(obj(s['vot-notebooks']).list).length + arr(obj(s['vot-journal-notebooks']).list).length,
    readMarks: Object.keys(obj(state.readItems)).length,
    history: arr(s['vot-history']).length,
    plans: arr(s['vot-reading-plans']).length,
    rows: [marks.length, 0, 0, marked.length],   // the records these are, in the order of `parts`
  };
}

/** @param {any} m */
export function score(m) {
  return m.highlights + m.notes + m.links + m.bookmarks + 3 * m.journal + m.notebooks + Math.floor(m.readMarks / 10);
}

/** Each category's weight in the score, judged on its own too. @param {ReturnType<typeof summarize>} m */
const parts = (m) => [m.highlights, m.notes, m.links, m.bookmarks, 3 * m.journal, m.notebooks, Math.floor(m.readMarks / 10)];

/**
 * True when `now` looks like a loss against `then`: the whole score, or any one
 * category that weighed MIN_SCORE or more, fell under half. Per category so a
 * single store's loss (all 55 highlights, the rest intact) is not hidden by the
 * total, and its snapshot never becomes the newest. Highlights and bookmarks are
 * judged by their records too, where more than two of them went: four over three
 * verses each are twelve, and one or two are taken away by hand.
 * @param {any} then @param {any} now
 */
export function looksDamaged(then, now) {
  const a = parts(then), b = parts(now);
  const fell = (/** @type {any} */ was, /** @type {any} */ is) => was >= MIN_SCORE && is < was / 2;
  return fell(score(then), score(now)) || a.some((v, i) => fell(v, b[i]) || (v - b[i] > 2 && fell(then.rows?.[i], now.rows?.[i])));
}

/** data-3: the names of the stores whose record cannot be read at all. @returns {Set<string>} */
const _unreadableNames = () => new Set(storesUnreadable().map((s) => s._idbStoreName));

/** Stores not loaded that waiting could still bring (data-3: an unreadable one never will). */
const _stillLoading = () => storesNotLoaded().filter((s) => !s.isUnreadable());

/** Every registered store's record straight from the database, an unreadable one (data-3) left out. @returns {Promise<Record<string, any>>} */
async function collectStores() {
  /** @type {Record<string, any>} */ const out = {};
  const unreadable = _unreadableNames();
  for (const store of registeredStores()) {
    const name = store._idbStoreName;
    if (!name || SKIP_STORES.has(name) || unreadable.has(name)) continue;
    const v = await IDBAdapter.get(name, 'v');
    if (v !== undefined) out[name] = v;
  }
  return out;
}

/**
 * Every registered store's record as the page holds it now (4): what the reader
 * sees, a save still in flight included, and readable when the database is not.
 * Null when any store has not loaded its real data (its memory is defaults).
 * @returns {Record<string, any> | null}
 */
function collectMemory() {
  /** @type {Record<string, any>} */ const out = {};
  for (const store of registeredStores()) {
    const name = store._idbStoreName;
    if (!name || SKIP_STORES.has(name)) continue;
    if (store.getState() !== 'loaded') return null;
    const v = store._load();
    if (v !== undefined && v !== null) out[name] = v;
  }
  return out;
}

/** Nothing at all in it: the shape of a database the browser threw away (5), and of a library with nothing to keep. A reading plan
 *  is something, also where History is off and nothing is marked. @param {ReturnType<typeof summarize>} m */
function isWiped(m) {
  return score(m) === 0 && m.readMarks === 0 && m.history === 0 && m.plans === 0;
}

/** True when this boot's open had to create the database: run the pass at once (HydrationGate). */
export function freshDatabase() {
  try { const info = IDBAdapter.openInfo(); return !!info && info.oldVersion === 0; } catch (_e) { return false; }
}

/** W9: this boot's open created the database, or the browser said it lost data in it. */
function _databaseReset() {
  if (freshDatabase()) return true;
  try { const info = IDBAdapter.openInfo(); return !!info && !!info.dataLoss && info.dataLoss !== 'none'; } catch (_e) { return false; }
}

/** A summary with the read marks left out: a progress reset took them on purpose (W9). @param {ReturnType<typeof summarize>} m */
const _withoutReadMarks = (m) => Object.assign({}, m, { readMarks: 0 });

/**
 * The newest snapshot that parses, walking back past broken ones (W9): a power cut or a
 * killed save can leave the newest empty or cut short, and judging against nothing made
 * a damaged library the newest snapshot. `failed`: one could not be read at all this
 * time (the sinks answer '' on an I/O error) and none parsed, so nothing may be judged.
 * @param {any} sink @param {{ name: string, at?: number, size?: number }[]} list
 * @returns {Promise<{ entry: { name: string, at?: number } | null, snap: any, failed: boolean }>}
 */
async function _newestReadable(sink, list) {
  let failed = false;
  for (const entry of list) {
    if (entry.size === 0) continue;                // broken: a save killed before it wrote
    const text = await sink.read(entry.name);
    if (!text) { failed = true; continue; }
    const snap = _parse(text);
    if (snap) return { entry, snap, failed: false };
  }
  return { entry: null, snap: null, failed };
}

/** @type {any} */ let _meta = null;
/** data-rest-n1: Liked Songs (IDB meta's votes map) for a snapshot; null when none. No store holds them: once the database is gone, as read last, with what
 *  the other tab's copy had (_collectForLeave) and what the songs' own page knows. */
async function _collectMeta() {
  try { _meta = await readBackupMeta(IDBAdapter); } catch (_e) {
    const votes = (/** @type {any} */ from) => obj(obj(from).meta)[SONG_VOTES_META];
    const live = /** @type {any} */ (globalThis).SongVotes;
    _meta = { [SONG_VOTES_META]: Object.assign({}, votes(_theirs), votes({ meta: _meta }), live && live.all()) };
  }
  return _meta;
}

/** A stores JSON with the meta that rides beside it, for the "same as last time" check. @param {string} json @param {any} meta */
const _withMeta = (json, meta) => (json && meta ? json + JSON.stringify(meta) : json);

/**
 * data-3: put each unreadable store's copy from the newest snapshot that reads into `stores`.
 * @param {any} sink @param {Record<string, any>} stores @param {string[]} names
 */
async function _carryUnreadable(sink, stores, names) {
  const found = await _newestReadable(sink, await sink.list());
  const from = found.snap && found.snap.stores ? found.snap.stores : {};
  const carried = names.filter((n) => from[n] !== undefined);
  for (const n of carried) stores[n] = from[n];
  DiagnosticLog.warn('data-health', 'could not read ' + names.join(', ') + ': ' +
    (carried.length ? 'kept ' + carried.join(', ') + ' from ' + (found.entry && found.entry.name) : 'no snapshot holds it') + ' in this snapshot');
}

/** A local calendar day key. @param {number} ms */
const dayOf = (ms) => new Date(ms).toDateString();

/** The snapshot manifest. @param {Record<string, any>} stores @param {ReturnType<typeof summarize>} summary @param {number} ms @param {any} [meta] Liked Songs (data-rest-n1) */
function snapshotJson(stores, summary, ms, meta) {
  return snapshotJsonOf(JSON.stringify(stores), summary, ms, meta ? JSON.stringify(meta) : '');
}

/**
 * data-9: the same manifest, byte for byte, from the stores and meta already turned into JSON: the leave-page save
 * turns the whole library into JSON once for its "same as last time" check and builds the file around that string,
 * not a second JSON.stringify of every store (a large library on a budget phone, at every leave).
 * @param {string} storesJson @param {ReturnType<typeof summarize>} summary @param {number} ms @param {string} metaJson '' when none
 */
function snapshotJsonOf(storesJson, summary, ms, metaJson) {
  const head = JSON.stringify({ app: 'VOTReader', exportVersion: 3, snapshot: true, exportDate: new Date(ms).toISOString(), summary, data: {}, media: [] });
  return head.slice(0, -1) + ',"stores":' + storesJson + (metaJson ? ',"meta":' + metaJson : '') + '}';
}

/** What the database told this boot, for the data-health line. */
function _openNote() {
  const info = IDBAdapter.openInfo();
  if (!info) return '';
  const lost = !!info.dataLoss && info.dataLoss !== 'none';
  if (info.oldVersion !== 0 && !lost) return '';            // an ordinary schema upgrade (v12 -> v13)
  return '; database ' + (info.oldVersion === 0 ? 'created this boot' : 'reset by the browser this boot') +
    (lost ? ', dataLoss ' + info.dataLoss + (info.dataLossMessage ? ' (' + info.dataLossMessage + ')' : '') : '');
}

/** May this boot restore `name` on its own? Once in ten minutes per snapshot (5). Taken before the
 *  restore (its reload must find it spent); ds5 s34.2: a restore that then did not run
 *  hands it back (_refundAutoRestore), so a busy lock or another tab does not cost it.
 *  @param {string} name @param {number} ms @returns {{ prev: string | null } | null} */
function _mayAutoRestore(name, ms) {
  try {
    const prev = localStorage.getItem(AUTO_RESTORE_KEY);
    const last = JSON.parse(prev || 'null');
    if (last && last.name === name && Math.abs(ms - (+last.at || 0)) < AUTO_RESTORE_WINDOW_MS) return null;   // a clock set back does not stretch it
    localStorage.setItem(AUTO_RESTORE_KEY, JSON.stringify({ name, at: ms }));
    return { prev };
  } catch (_e) { return null; }                  // no storage, no guard: never restore on our own
}

/** @param {{ prev: string | null }} token */
function _refundAutoRestore(token) {
  try {
    if (token.prev == null) localStorage.removeItem(AUTO_RESTORE_KEY);
    else localStorage.setItem(AUTO_RESTORE_KEY, token.prev);
  } catch (_e) { /* no storage */ }
}

/**
 * A part whose pieces are gone (data-3: a save Safari cut short, idb-chunks.js sweep) comes back before the app opens (HydrationGate): from the
 * newest copy that holds it, or, with no copy and not one piece left, empty. While it cannot be read it keeps no change, so left as it was the
 * reader could never highlight again. A copy that cannot be read just now may be the one: then the part waits for the next start.
 * @param {{ sink?: any }} [opts]
 */
export async function bringBack(opts) {
  const sink = (opts && opts.sink) || snapshotSink();
  /** @type {string[]} */ const back = [];
  /** @type {string[]} */ const gone = [];
  let at = 0, unsure = false;
  try {
    if (heldByOtherTab()) return;
    /** @type {Record<string, any>} */ const found = {};
    const names = [..._unreadableNames()];
    for (const c of sink ? await sink.list() : []) {
      if (names.every((n) => n in found)) break;
      const text = await sink.read(c.name), snap = _parse(text);
      if (!snap) { unsure = unsure || (!text && c.size !== 0); continue; }
      for (const n of names) if (!(n in found) && snap.stores[n] !== undefined) { found[n] = snap.stores[n]; at = at || c.at || snapshotTime(c.name); }
    }
    for (const s of storesUnreadable()) {
      const n = s._idbStoreName;
      const err = await IDBAdapter.get(n, 'v').then(() => null, (e) => e);
      if (err && (err.name !== 'DataError' || (!(n in found) && (unsure || err.left)))) continue;
      if (err && n in found) { await IDBAdapter.put(n, 'v', found[n]); back.push(n); }
      else if (err) { await IDBAdapter.delete(n, 'v'); gone.push(n); }
      s._hydratePromise = null;
      await s._hydrate();
    }
  } catch (e) { DiagnosticLog.warn('data-health', 'could not bring back a broken part: ' + ((e && /** @type {any} */ (e).name) || e)); }
  if (!back.length && !gone.length) return;
  if (back.concat(gone).includes('vot-journal')) _keepLostMedia();
  DiagnosticLog.warn('data-health', 'pieces gone: ' + (back.join(', ') || 'none') + ' put back from a copy, ' + (gone.join(', ') || 'none') + ' begun anew');
  const text = (back.length ? 'Your ' + storeNames(back) + ' came back from the copy saved ' + _whenSaid(at) + '. ' : '')
    + (gone.length ? deviceCopy('This phone lost your ' + storeNames(gone) + ', and there is no copy here. A backup file you saved brings back what was in it.') : '');
  try { showToast({ id: 'vot-toast-restored', className: 'vot-toast', text: text.trim(), durationMs: gone.length ? 15000 : 8000 }); } catch (_e) { /* no document */ }
}

/** The journal comes back empty, or from a copy older than its last entries: the photos and voice notes those held are no orphans, and the sweep keeps
 *  what it now finds unreferenced for the first time ('*' in its list, use-journal-media-sweep.js heldLongEnough). They went after a week (12-27).
 *  `anew`: the sweep has run since the loss and listed them, so its list goes too. @param {boolean} [anew] */
function _keepLostMedia(anew) {
  /** @type {any} */ let seen = null;
  try { if (!anew) seen = JSON.parse(localStorage.getItem('vot-media-orphans-seen') || '{}'); } catch (_e) { /* a broken list begins anew */ }
  try { localStorage.setItem('vot-media-orphans-seen', JSON.stringify({ ...seen, '*': 1 })); } catch (_e) { /* no storage: the sweep keeps everything */ }
}

/** When a copy was saved, in words ('earlier' when it does not say). @param {any} at */
function _whenSaid(at) {
  try { if (at) return new Date(at).toLocaleString(undefined, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (_e) { /* a clock's nonsense */ }
  return 'earlier';
}

/** The toast after a restore's reload: which copy came back. Shown once. */
function _showRestoredNote() {
  /** @type {any} */ let note = null;
  try {
    const raw = localStorage.getItem(RESTORED_NOTE_KEY);
    if (!raw) return;
    localStorage.removeItem(RESTORED_NOTE_KEY);
    note = JSON.parse(raw);
  } catch (_e) { return; }
  try {
    showToast({ id: 'vot-toast-restored', className: 'vot-toast', text: 'Your data was restored from the copy saved ' + _whenSaid(note && note.at) + '.', durationMs: 6000 });
  } catch (_e) { /* no document */ }
}

/**
 * The boot-time pass: check health, then take today's snapshot. Quiet on every
 * failure. Resolves to what it did, for tests and the diagnostic log.
 * @param {{ now?: () => number, sink?: any, force?: boolean, weeklyBridge?: any, reload?: () => void }} [opts] force: snapshot now, no comparison (acceptCurrent); weeklyBridge: a stand-in for AndroidBridge (tests); reload: the auto-restore's reload (tests)
 * @returns {Promise<'no-sink' | 'not-loaded' | 'damaged' | 'restored' | 'snapshotted' | 'fresh' | 'empty' | 'too-big' | 'failed'>}
 */
export async function run(opts) {
  const verdict = await _run(opts);
  if (_anew && HEALTHY_VERDICTS.has(verdict)) await _notNew().catch(() => { /* judged once more on the next start */ });
  if (!(opts && opts.force)) _judged(verdict);
  return verdict;
}

/** The database was made on this start, or on one that ended before its pass did: killed in its first second after Chrome's clearing, a start
 *  left empty parts behind, and the next took them for the reader's own (12-27). The mark stands in the database itself (idb-adapter.js). */
let _anew = false;
const _notNew = () => IDBAdapter.delete('meta', 'new');

// ─── data-1: this page's health verdict, for work that must not run on a damaged library ───

/** The verdicts that found the library whole (the ones that arm the leave snapshots), plus
 *  no-sink: a browser with nowhere to keep a copy never gets a verdict, and never had one. */
const HEALTHY_VERDICTS = new Set(['fresh', 'snapshotted', 'empty', 'too-big', 'no-sink']);
/** @type {(v: string) => void} */ let _judged = () => {};
/** @type {Promise<string>} */ let _verdict = _newVerdict();
function _newVerdict() { return new Promise((resolve) => { _judged = resolve; }); }

/**
 * The first boot verdict of this page (run() without force). Never resolves when no pass runs:
 * whatever waits on it then waits for good, which is the safe side for a deletion.
 * @returns {Promise<string>}
 */
export function whenJudged() { return _verdict; }

/** True when `verdict` found the library whole and no loss is flagged now (data-1). @param {string} verdict */
export function judgedHealthy(verdict) {
  return HEALTHY_VERDICTS.has(verdict) && !StorageHealth.getReport().dataMissing;
}

/** @param {{ now?: () => number, sink?: any, force?: boolean, weeklyBridge?: any, reload?: () => void }} [opts] */
async function _run(opts) {
  const now = (opts && opts.now) || Date.now;
  const force = !!(opts && opts.force);
  _showRestoredNote();
  /** @type {string | null} */ let skipToken = null;
  let progressReset = false;
  try {
    skipToken = localStorage.getItem(HEALTH_SKIP_KEY); localStorage.removeItem(HEALTH_SKIP_KEY);
    progressReset = localStorage.getItem(PROGRESS_RESET_KEY) != null; localStorage.removeItem(PROGRESS_RESET_KEY);
  } catch (_e) { /* no storage */ }
  // W9: a database the browser created or reset this boot is a loss, whatever the reader did
  // before it (a wipe can meet an import's reload or follow a progress reset). Only Clear
  // All's token holds: Clear All deletes the database itself. The journal's photos and voice notes may have outlived it.
  _anew = _databaseReset() || !!(await IDBAdapter.get('meta', 'new').catch(() => 0));
  const anew = _anew && skipToken !== SKIP_CLEAR_ALL;
  if (anew) { skipToken = null; progressReset = false; _keepLostMedia(); }
  const skip = skipToken != null;
  const sink = (opts && opts.sink) || snapshotSink();
  if (!sink) return 'no-sink';
  if (_stillLoading().length) return 'not-loaded';
  try {
    const stores = await collectStores();
    // data-3: a store whose record is broken does not stop the pass. Its last good copy rides
    // on from the newest snapshot that has it, so the library is judged whole and a broken
    // store can never rotate its good copies out. bringBack puts it back before the app opens.
    const unreadable = [..._unreadableNames()];
    if (unreadable.length) await _carryUnreadable(sink, stores, unreadable);
    const meta = await _collectMeta();
    const summary = summarize(stores);
    // All my data is all of it: a tab still open from before the web's copies had a bucket (snapshot-sink.js) could not delete them
    // there, and a delete can fail. What is still there goes now.
    const list = skipToken === SKIP_CLEAR_ALL && await sink.clear() ? [] : await sink.list();
    /** The snapshot this boot is measured against: the newest that reads (W9). */
    let newest = list[0] || null;
    let allBroken = false;                         // every snapshot is broken for good: save a good one
    if (newest && !skip && !force) {
      const found = await _newestReadable(sink, list);
      if (!found.snap && found.failed) {
        DiagnosticLog.warn('data-health', 'no snapshot could be read (' + list.length + ' listed): nothing judged or saved this boot');
        return 'failed';
      }
      newest = found.entry;
      allBroken = !newest;
      const then = found.snap ? summarize(found.snap.stores) : null;   // counted here: its own `summary` may be an older version's count
      // A progress reset took read marks on purpose: everything else is still judged (W9).
      // In a new database whatever the copy has more of is a loss (5): a small library goes as whole as a big one, and a start or a
      // restore killed half way leaves a part of it.
      if (then && newest && (anew ? Object.values(then).flat().some((v, i) => v > Object.values(summary).flat()[i])
        : looksDamaged(progressReset ? _withoutReadMarks(then) : then, progressReset ? _withoutReadMarks(summary) : summary))) {
        DiagnosticLog.warn('data-health', 'library looks smaller than snapshot ' + newest.name + ': ' + JSON.stringify(then) + ' -> ' + JSON.stringify(summary) + _openNote());
        // (5) The database was thrown away: what the copy has comes back now, beside what this one holds by then (an entry that was open came
        // from its draft while the copies could not be read yet). Nobody is told that something is missing while it is on its way.
        const token = anew || isWiped(summary) ? _mayAutoRestore(newest.name, now()) : null;
        const missing = { name: newest.name, at: newest.at || snapshotTime(newest.name), then, now: summary };
        StorageHealth.setDataMissing({ ...missing, coming: !!token });
        if (token) {
          let back = false;
          const late = setTimeout(() => StorageHealth.setDataMissing(missing), 20000);   // a storage that was just cleared may never answer
          try { back = await restoreMissing({ sink, reload: opts && opts.reload, auto: true }); } finally { clearTimeout(late); if (!back) StorageHealth.setDataMissing(missing); }
          if (back) return 'restored';
          _refundAutoRestore(token);
        }
        return 'damaged';
      }
    }
    // An import, a restore of the reader's choosing or a reset (skip, or a progress
    // reset) changed the library on purpose: snapshot it now, not tomorrow.
    const chosen = skip || progressReset;
    if (!force && !chosen && newest && dayOf(newest.at || snapshotTime(newest.name)) === dayOf(now())) {
      _arm(sink, summary, '');
      return 'fresh';
    }
    if (isWiped(summary)) {
      // Emptied on purpose (a reset, Clear All, Keep as is): record it, or the boot after
      // next would compare it with an older full snapshot and restore over the choice (5).
      // Every snapshot broken (W9): the empty library is the good copy there is.
      if ((((chosen || force) && newest) || allBroken) && !_cleared && await sink.save(snapshotJson(stores, summary, now(), meta))) {
        _arm(sink, summary, _withMeta(_memoryJson(), meta));
        return 'snapshotted';
      }
      _arm(sink, summary, '');
      return 'empty';
    }
    const json = snapshotJson(stores, summary, now(), meta);
    if (json.length > _maxSnapshotBytes) {
      // ds5 s34.1: said, and the leave checks stay armed: a loss this session is still caught.
      _tooBig(json.length);
      if (!_cleared) _arm(sink, summary, '');
      return 'too-big';
    }
    if (_cleared) return 'empty';                 // Clear All ran while this pass read
    const saved = await sink.save(json);
    // The weekly copy rides the same healthy pass: never from a library that looked
    // damaged or empty above, so a loss can never rotate the good copies out. Nor
    // after a Clear All that landed while the snapshot saved (vs3).
    if (!_cleared) await weeklyCopy({ now, stores, meta, bridge: opts && opts.weeklyBridge });
    if (!saved) return 'failed';
    _mine = saved;
    _arm(sink, summary, _withMeta(_memoryJson(), meta));
    return 'snapshotted';
  } catch (e) {
    DiagnosticLog.warn('data-health', 'snapshot pass failed: ' + ((e && /** @type {any} */ (e).name) || e));
    return 'failed';
  }
}

/**
 * Clear All is running on this page, or ran (beginClear, clearSnapshots, clearWeeklyCopies):
 * a pass already reading must not save a copy of the data being cleared. Lifted only by
 * abortClear, when the wipe failed and the library is still here (sweep v034).
 */
let _cleared = false;

// ─── (4) A snapshot every time the reader leaves the app ─────────────────────

/** This boot's health pass found the library healthy; saveLatest may run. */
let _healthy = false;
/** The summary of the last snapshot this page took or judged healthy: the bar saveLatest holds to. */
let _lastSummary = /** @type {ReturnType<typeof summarize> | null} */ (null);
/** The stores JSON of the last snapshot this page saved, to skip saving the same thing twice. */
let _lastStoresJson = '';
let _lastHiddenSaveAt = 0;
/** @type {any} */ let _autoSink = null;
/** @type {Promise<string> | null} */ let _saving = null;
/** A leave came while a save was in flight: save once more when it lands. */
let _again = false;
/** The browser force-closed the database: only memory is left to read. */
let _dbClosed = false;
/** The last copy this page saved, all of it known to its memory too, and the newest other one since the page opened (_collectForLeave). */
/** @type {any} */ let _mine = '';
/** @type {any} */ let _theirs = null;
/** Chrome's own clearing leaves localStorage: where the mark of every start (clearLegacyLs) went with the database, the reader cleared the site himself. */
const _mark = () => { try { return !!localStorage.getItem(LS_CLEANUP_DONE_KEY); } catch (_e) { return false; } };
let _marked = false;
/** @type {(() => void) | null} */ let _disarm = null;

/** The stores in memory as JSON ('' when one has not loaded). */
function _memoryJson() {
  const m = collectMemory();
  return m ? JSON.stringify(m) : '';
}

/**
 * The library is healthy: let saveLatest run, against `summary`, and hook the
 * moments the reader leaves (once per page).
 * @param {any} sink @param {ReturnType<typeof summarize>} summary @param {string} savedJson
 */
function _arm(sink, summary, savedJson) {
  _healthy = true;
  _lastSummary = summary;
  _lastStoresJson = savedJson;
  _autoSink = sink;
  _marked = _mark();
  if (_disarm) return;
  const hidden = () => {
    if (document.visibilityState !== 'hidden' || Date.now() - _lastHiddenSaveAt < HIDDEN_GAP_MS) return;
    _lastHiddenSaveAt = Date.now();
    saveLatest({ sink: _autoSink });
  };
  const pagehide = () => { saveLatest({ sink: _autoSink }); };
  const timer = setInterval(() => { if (document.visibilityState === 'visible') saveLatest({ sink: _autoSink }); }, PERIODIC_MS);
  const offClose = IDBAdapter.onBrowserClose(() => {
    _dbClosed = true;
    StorageHealth.setDatabaseClosed();
    // (a page behind another one saved as it went there, and may know less by now)
    if (!document.hidden || sink.kind === 'android') saveLatest({ sink: _autoSink });
  });
  // Another tab deleted (Clear All) or upgraded the database: this page's memory is
  // no longer the library, so it saves nothing more until it reloads. A delete while
  // this page's own Clear All runs is that Clear All's (the backup lock keeps every
  // other tab's out): _cleared already holds the saves, and a failed one lifts it
  // (abortClear), so the library that survived it is snapshotted again (sweep v034).
  const offVersion = IDBAdapter.onVersionChange((/** @type {any} */ ev) => {
    if (_cleared && !(ev && typeof ev.newVersion === 'number')) return;
    _healthy = false;
  });
  document.addEventListener('visibilitychange', hidden);
  window.addEventListener('pagehide', pagehide);
  _disarm = () => {
    document.removeEventListener('visibilitychange', hidden);
    window.removeEventListener('pagehide', pagehide);
    clearInterval(timer);
    offClose();
    offVersion();
  };
}

/** Two libraries of one time as one: a journal entry that one of the two deleted does not come back by the other.
 *  @param {string} n @param {any} a @param {any} b @param {any} [opts] */
function _joined(n, a, b, opts) {
  if (n !== 'vot-journal') return mergeForRestore(n, a, b, opts);
  return { ...mergeForRestore(n, withoutDeleted(a, b), withoutDeleted(b, a)), ...goneOf(a, b) };
}

/**
 * The library to snapshot on a leave. The phone app has one page, so its memory is
 * the library and is read at once (no wait on a save the kill may cut short). On the
 * web a second tab may have saved what this tab's memory never saw, so the database
 * is read, once this tab's own saves have landed; memory only when it cannot be read.
 * @param {any} sink
 * @returns {Promise<Record<string, any> | null>}
 */
async function _collectForLeave(sink) {
  const web = !(sink && sink.kind === 'android');
  if (web && !_dbClosed) {
    try {
      await Promise.all(registeredStores().map((s) => s.whenSaved()));
      return await collectStores();
    } catch (_e) { /* memory, then */ }
  }
  const lib = collectMemory();
  if (!web || !lib) return lib;
  // This page's memory lacks what another tab saved since it opened, and its copy would take the place of the one that has it: both go in.
  const last = (await sink.list())[0];
  if (last && last.name !== _mine && last.at > performance.timeOrigin) _theirs = _parse(await sink.read(last.name)) || _theirs;
  for (const n in _theirs && _theirs.stores) {
    lib[n] = _joined(n, lib[n], _theirs.stores[n]);
  }
  return lib;
}

/**
 * Snapshot the library as the page holds it, if this boot found it healthy and
 * it changed since the last one (header, 4). Quiet on every failure.
 * @param {{ sink?: any, now?: () => number }} [opts]
 * @returns {Promise<'off' | 'no-sink' | 'not-loaded' | 'empty' | 'damaged' | 'unchanged' | 'snapshotted' | 'failed'>}
 */
export async function saveLatest(opts) {
  if (_saving) { _again = true; return /** @type {any} */ (_saving); }
  const save = () => _saveLatest(opts);
  // from memory, one page after the other: the second takes in what the first saved
  const p = _dbClosed && navigator.locks ? navigator.locks.request('vot-copies', save).catch(save) : save();
  _saving = p;
  try { return /** @type {any} */ (await p); } finally {
    if (_saving === p) _saving = null;
    if (_again) { _again = false; saveLatest(opts); }
  }
}

/** @param {{ sink?: any, now?: () => number }} [opts] */
async function _saveLatest(opts) {
  const now = (opts && opts.now) || Date.now;
  if (!_healthy || _cleared || isStoreWriteFenced() || StorageHealth.getReport().dataMissing) return 'off';
  const sink = (opts && opts.sink) || _autoSink || snapshotSink();
  if (!sink) return 'no-sink';
  try {
    if (storesNotLoaded().length) return 'not-loaded';
    const stores = await _collectForLeave(sink);
    if (!stores) return 'not-loaded';
    if (!_healthy || _cleared || isStoreWriteFenced()) return 'off';     // changed while it read
    const summary = summarize(stores);
    let chosen = false;                            // an import or Clear All (skip token), about to reload
    let progressReset = false;                     // read marks the reader cleared (W9: those only)
    try {
      chosen = localStorage.getItem(HEALTH_SKIP_KEY) != null;
      progressReset = localStorage.getItem(PROGRESS_RESET_KEY) != null;
    } catch (_e) { /* no storage */ }
    if (isWiped(summary) && !chosen && !progressReset) return 'empty';
    const judged = progressReset && _lastSummary ? [_withoutReadMarks(_lastSummary), _withoutReadMarks(summary)] : [_lastSummary, summary];
    if (!chosen && judged[0] && looksDamaged(judged[0], judged[1])) {
      _healthy = false;
      const newest = (await _newestReadable(sink, await sink.list())).entry;   // one Restore can read (W9)
      DiagnosticLog.warn('data-health', 'memory smaller than the last snapshot: ' + JSON.stringify(_lastSummary) + ' -> ' + JSON.stringify(summary));
      if (newest) StorageHealth.setDataMissing({ name: newest.name, at: newest.at || snapshotTime(newest.name), then: _lastSummary, now: summary });
      return 'damaged';
    }
    const meta = await _collectMeta();
    const onlyStores = JSON.stringify(stores);
    const metaJson = meta ? JSON.stringify(meta) : '';
    const storesJson = onlyStores + metaJson;        // as _withMeta, without turning the library into JSON again
    if (storesJson === _lastStoresJson) return 'unchanged';
    const json = snapshotJsonOf(onlyStores, summary, now(), metaJson);
    if (json.length > _maxSnapshotBytes) { _tooBig(json.length); return 'failed'; }
    if (_dbClosed && _marked && !_mark()) _cleared = true;
    if (_cleared || isStoreWriteFenced()) return 'off';
    const saved = await sink.save(json);
    if (!saved) return 'failed';
    _mine = _dbClosed || score(summary) === score(summarize(collectMemory())) ? saved : '';   // else another tab's things came from the database
    _lastStoresJson = storesJson;
    _lastSummary = summary;
    return 'snapshotted';
  } catch (e) {
    DiagnosticLog.warn('data-health', 'leave snapshot failed: ' + ((e && /** @type {any} */ (e).name) || e));
    return 'failed';
  }
}

/**
 * data-2: an import is about to replace stores. The library as it is now is kept as a
 * pre-import copy (the web's snapshot folder, a week; never judged against, never rotated
 * out by the snapshot that follows the import). Best effort: false when it could not be
 * kept (no sink that keeps one: the phone app's lives in Kotlin and has none yet).
 * @param {{ sink?: any, now?: () => number }} [opts]
 * @returns {Promise<boolean>}
 */
export async function savePreImport(opts) {
  const sink = (opts && opts.sink) || snapshotSink();
  if (!sink || typeof sink.savePreImport !== 'function' || _cleared) return false;
  try {
    const stores = await collectStores();
    const summary = summarize(stores);
    if (isWiped(summary)) return false;   // nothing to keep
    const json = snapshotJson(stores, summary, ((opts && opts.now) || Date.now)(), await _collectMeta());
    const ok = await sink.savePreImport(json.replace('"snapshot":true', '"snapshot":true,"preImport":true'));
    DiagnosticLog[ok ? 'note' : 'warn']('data-health', ok ? 'kept the library as it was before the import' : 'could not keep a pre-import copy');
    return !!ok;
  } catch (e) {
    DiagnosticLog.warn('data-health', 'pre-import copy failed: ' + ((e && /** @type {any} */ (e).name) || e));
    return false;
  }
}

/** TEST-ONLY: forget this page's state (a new boot). */
/** @param {{ maxSnapshotBytes?: number }} [opts] */
export function _resetForTests(opts) {
  _maxSnapshotBytes = (opts && opts.maxSnapshotBytes) || MAX_SNAPSHOT_BYTES;
  _tooBigBytes = 0;
  if (_disarm) _disarm();
  _disarm = null;
  _healthy = false;
  _lastSummary = null;
  _lastStoresJson = '';
  _lastHiddenSaveAt = 0;
  _autoSink = null;
  _saving = null;
  _again = false;
  _dbClosed = false;
  _mine = '';
  _theirs = _meta = null;
  _cleared = false;
  _verdict = _newVerdict();
}

/**
 * The banner's "Keep as is": the smaller library is the reader's own doing.
 * Clears the finding and takes today's snapshot from it at once. Before every store has
 * loaded it does neither and answers 'not-loaded' (id-datasafe 4: the tap hid the banner and
 * snapshotted nothing), so the banner stays up for another tap.
 * @param {{ sink?: any }} [opts]
 */
export async function acceptCurrent(opts) {
  if (storesNotLoaded().length) return 'not-loaded';
  StorageHealth.setDataMissing(null);
  DiagnosticLog.warn('data-health', 'reader kept the smaller library');
  return run({ sink: opts && opts.sink, force: true });
}

/** A snapshot to restore from: a JSON object whose `stores` is an object (what SnapshotStore.kt's
 *  StrictSnapshotJson also requires, so the two sides agree on what reads, W9). @param {string} text */
function _parse(text) {
  try { const o = JSON.parse(text); return o && typeof o === 'object' && obj(o.stores) === o.stores ? o : null; } catch (_e) { return null; }
}

/** Newest wins by `ts`, de-duplicated by key + time. @param {any} a @param {any} b */
function _unionHistory(a, b) {
  const seen = new Set();
  const out = [];
  for (const e of arr(a).concat(arr(b))) {
    const k = (e && e.key) + '|' + (e && e.ts);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out.sort((x, y) => (y.ts || 0) - (x.ts || 0)).slice(0, 2000);
}

/** Union two lists by key, the live entry first and winning. An entry with no key is
 *  kept unless the live list holds the same one (one keyless entry must not stand for
 *  them all). @param {any[]} a @param {any[]} b @param {(e: any) => any} key */
function _unionBy(a, b, key) {
  const seen = new Set(a.map(key).filter((k) => k != null));
  const same = new Set(a.map((e) => JSON.stringify(e)));
  return a.concat(b.filter((e) => { const k = key(e); return k != null ? !seen.has(k) : !same.has(JSON.stringify(e)); }));
}

/** A record's time, whatever this store calls it. @param {any} r */
const _t = (r) => (r && (r.t || r.updatedAt || r.updated || r.at || r.savedAt)) || 0;

/** An audio position's time: `at`, its last touch. Its `t` is seconds into the recording,
 *  so `_t` would keep whichever side got further, not the newer one (sweep v084). @param {any} r */
const _audioAt = (r) => (r && +r.at) || 0;

/** Key-wise, the record with the later time wins (b on a tie).
 *  @param {any} a @param {any} b @param {(r: any) => number} [time] reads a record's time; `_t` by default */
function _newerByTime(a, b, time = _t) {
  const out = Object.assign({}, obj(a));
  for (const [k, v] of Object.entries(obj(b))) if (!(k in out) || time(v) >= time(out[k])) out[k] = v;
  return out;
}

/**
 * Two plain records with nothing more specific known: keys from both, numbers
 * keep the higher (counters and totals only climb), nested objects recurse
 * (wordsByDay), a map of timestamped records keeps the newer record
 * (progress), and the live side wins anything else.
 * @param {any} live @param {any} snap
 */
function _deepUnion(live, snap) {
  const out = Object.assign({}, obj(snap));
  for (const [k, v] of Object.entries(obj(live))) {
    const s = out[k];
    if (typeof v === 'number' && typeof s === 'number') out[k] = Math.max(v, s);
    else if (v && s && typeof v === 'object' && typeof s === 'object' && !Array.isArray(v) && !Array.isArray(s)) {
      const timed = Object.values(v).concat(Object.values(s)).some((x) => x && typeof x === 'object' && 't' in x);
      out[k] = timed ? _newerByTime(s, v) : _deepUnion(v, s);
    } else if (Array.isArray(v) && Array.isArray(s)) {
      // A list of ids (milestones unlocked) unions; any other list (samples) is never
      // emptied by a wiped live side (6).
      out[k] = v.concat(s).every((x) => typeof x === 'string') ? Array.from(new Set(v.concat(s))) : (v.length ? v : s);
    } else out[k] = v;
  }
  return out;
}

/** Whole days from local date `a` to `b` ('YYYY-MM-DD'). @param {string} a @param {string} b */
function _daysBetween(a, b) {
  return Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);
}

/**
 * The streak after a restore. The later reading day decides the run; when a wipe
 * cut a run the reader kept up (the live run began the day after the snapshot's
 * last day), the two runs join, and a wipe's fresh day count adds to the old one.
 * @param {any} live @param {any} snap @param {boolean} wiped
 */
function _mergeStreak(live, snap, wiped) {
  const L = obj(live), S = obj(snap);
  const ld = String(L.lastReadDate || ''), sd = String(S.lastReadDate || '');
  const lc = +L.currentStreak || 0, sc = +S.currentStreak || 0;
  let currentStreak = lc, lastReadDate = L.lastReadDate;
  if (!ld || sd > ld) { currentStreak = sc; lastReadDate = S.lastReadDate; }
  else if (sd === ld) currentStreak = Math.max(lc, sc);
  else if (sd && lc >= 1 && _daysBetween(sd, ld) - (lc - 1) === 1) currentStreak = sc + lc;
  const totalDays = wiped && sd && ld > sd ? (+S.totalDays || 0) + (+L.totalDays || 0) : Math.max(+L.totalDays || 0, +S.totalDays || 0);
  return Object.assign({}, S, L, {
    currentStreak, lastReadDate,
    longestStreak: Math.max(+L.longestStreak || 0, +S.longestStreak || 0, currentStreak),
    totalDays,
  });
}

/**
 * One store's restore: the live record (ours) merged with the snapshot's
 * (theirs), base-less, so a record either side has survives. `wiped`: the live
 * library came back with nothing in it, so its setup is the wipe's defaults and
 * the snapshot's setup wins (header, 6). `before`: the library from before a restore, which the reader picked: an entry or
 * note written in since gets back the words it lacks (`media`: the ids of the photos and recordings there are).
 * @param {string} name @param {any} live @param {any} snap @param {{ wiped?: boolean, before?: boolean, media?: Set<string> | null }} [opts]
 */
export function mergeForRestore(name, live, snap, opts) {
  if (live === undefined || live === null) return snap;
  if (snap === undefined || snap === null) return live;
  const wiped = !!(opts && opts.wiped);
  if (opts && opts.before && name === 'vot-journal') return putBackJournal(live, snap, opts.media);
  if (opts && opts.before && name === 'vot-notes') return putBackNotes(live, snap);
  switch (name) {
    case 'vot-annotations': return mergeAnnotationsStore(null, live, snap);
    case 'vot-notes': return mergeMapStore(null, live, snap);
    case 'vot-links': case 'vot-bookmarks': return mergeArrayStore(null, live, snap);
    case 'vot-reading-plans': return mergePlanStore(null, live, snap);
    case 'vot-notebooks': case 'vot-journal': case 'vot-journal-notebooks': return mergeListStore(null, live, snap);
    case 'vot-state': {
      const st = mergeStateStore(null, live, snap, { noGuard: true });
      if (wiped) for (const f of SESSION_FIELDS) if (f in obj(snap)) st[f] = snap[f];
      return st;
    }
    case 'vot-history': return _unionHistory(live, snap);
    case 'vot-reading-streak': return _mergeStreak(live, snap, wiped);
    case 'vot-audio-positions': return Object.assign({}, snap, live, { positions: _newerByTime(obj(snap).positions, obj(live).positions, _audioAt) });
    case 'vot-audio-library': {
      const L = obj(live), S = obj(snap);
      const out = Object.assign({}, S, L, {
        recent: _unionBy(arr(L.recent), arr(S.recent), (e) => e && e.key),
        saved: _unionBy(arr(L.saved), arr(S.saved), (e) => e && (e.key || e.url)),
      });
      if (Array.isArray(L.songSets) || Array.isArray(S.songSets)) out.songSets = _unionBy(arr(L.songSets), arr(S.songSets), (e) => e && e.k);
      for (const k of ['songSaved', 'songRecent']) if (Array.isArray(L[k]) || Array.isArray(S[k])) out[k] = _unionBy(arr(L[k]), arr(S[k]), (e) => (typeof e === 'string' ? e : e && (e.key || e.id || e.url)));
      if (L.places || S.places) out.places = _newerByTime(obj(S.places), obj(L.places), _audioAt);
      if (Array.isArray(L.songKept) || Array.isArray(S.songKept)) out.songKept = [...new Set([...arr(L.songKept), ...arr(S.songKept)])];
      for (const k of ['plays', 'completions']) if (typeof L[k] === 'number' || typeof S[k] === 'number') out[k] = Math.max(+L[k] || 0, +S[k] || 0);
      if (wiped && 'rate' in S) out.rate = S.rate;            // the reader's speed, not the default
      return out;
    }
    default: {
      if (live === true || snap === true) return true;            // a flag either side set
      if (Array.isArray(live) || Array.isArray(snap)) return arr(live).length ? live : snap;
      if (typeof live === 'object' && typeof snap === 'object') return _deepUnion(live, snap);
      return live;
    }
  }
}

/**
 * A store's boot-script copy in localStorage (vot-state's theme and font, which the
 * first paint reads before the database loads), from what a restore just wrote, so
 * the reload does not open in the wipe's light theme.
 * @param {string} name @param {any} value
 */
function _syncShim(name, value) {
  for (const s of registeredStores()) {
    if (s._idbStoreName !== name || typeof s._idbLsShim !== 'function') continue;
    try { localStorage.setItem(name, JSON.stringify(s._idbLsShim(value))); } catch (_e) { /* the first paint uses the old theme once */ }
  }
}

/**
 * The banner's Restore, and the boot's own after a total wipe (`auto`): merge
 * the flagged snapshot into the live data and reload. Resolves false (and
 * changes nothing) when there is nothing to restore.
 * `pick`: the copy the reader chose from the list in Your Data; else the one the finding names.
 * @param {{ reload?: () => void, sink?: any, auto?: boolean, pick?: { name: string, at: number, before?: boolean } }} [opts]
 * @returns {Promise<boolean>}
 */
export async function restoreMissing(opts) {
  const sink = (opts && opts.sink) || snapshotSink();
  const missing = (opts && opts.pick) || StorageHealth.getReport().dataMissing;
  // ds5 s16.1: the banner's tap is answered on every path that does nothing (the boot's own stays quiet).
  /** @param {string} text */
  const said = (text) => {
    if (opts && opts.auto) return false;
    try { showToast({ id: 'vot-toast-restore', className: 'vot-toast', text, durationMs: 6000 }); } catch (_e) { /* no document */ }
    return false;
  };
  if (!missing) return false;
  if (!sink || _stillLoading().length) return said('Couldn’t restore yet. Nothing was changed. Try again in a moment.');
  // W8: another tab changed the library under this one: this tab's writes would not land.
  if (heldByOtherTab()) return said('Your data was changed in another tab. Reload this tab, then try again.');
  const snap = _parse(await sink.read(missing.name));
  if (!snap) return said('Couldn’t read the saved copy. Nothing was changed.');
  // W8 refuter round 2: an Import or Clear All in another tab holds the backup Web Lock while it
  // writes the library; a Restore holds it too, so two tabs never write the library at once (a
  // Restore's merge read the library before the import and would land over it). Another backup
  // operation running: nothing happens, the finding stays up and Restore can be tapped again.
  let restored = false;
  // merge-2 (hub 11-28): it waits for the lock (10 s): the app's own media sweep holds it for a moment after boot, and
  // a tap then was refused as 'another tab'.
  const ran = await withBackupLockWithin(async () => {
    if (heldByOtherTab()) return;                // that operation finished just before the lock came free
    restored = await _restoreLocked(sink, missing, snap, opts);
  }, 10000);
  if (!ran && !(opts && opts.auto)) {
    try {
      showToast({ id: 'vot-toast-restore', className: 'vot-toast', text: deviceCopy('Something else on this phone is still saving. Try again in a moment.'), durationMs: 5000 });
    } catch (_e) { /* no document */ }
  }
  return restored;
}

/**
 * data-rest-n2: the toast of a restore that stopped on a failed write, by what it had put back by then. Parts with no
 * name a reader knows are counted, not named.
 * @param {readonly string[]} written @returns {string}
 */
export function partialRestoreWords(written) {
  if (!written.length) return 'Couldn’t restore just now. Nothing was changed. Try again in a moment.';
  /** @type {string[]} */ const named = [];
  let others = 0;
  for (const name of written) {
    const w = name === 'song-votes' ? 'liked songs' : storeLabel(name);
    if (w === name) others += 1; else if (named.indexOf(w) < 0) named.push(w);
  }
  const what = named.length
    ? 'Your ' + (named.length < 2 ? named[0] : named.slice(0, -1).join(', ') + ' and ' + named[named.length - 1])
      + (others ? ' and ' + others + ' other part' + (others === 1 ? '' : 's') : '') + ' came back'
    : others + ' part' + (others === 1 ? '' : 's') + ' of your data came back';
  return 'The restore stopped part way. ' + what + '; the rest is as it was. Try again in a moment.';
}

/**
 * restoreMissing's writes, under the backup lock.
 * @param {any} sink @param {any} missing @param {any} snap
 * @param {{ reload?: () => void, auto?: boolean, pick?: { before?: boolean } }} [opts]
 * @returns {Promise<boolean>}
 */
async function _restoreLocked(sink, missing, snap, opts) {
  const w = /** @type {any} */ (window);
  // The live writers would put their pre-restore state back: flush the persist
  // sink, freeze it, fence every store (not the adapter: the puts below go
  // through it), and let any save already in flight land BEFORE reading.
  if (typeof w.__flushPersistState === 'function') w.__flushPersistState();
  if (typeof w.__freezePersistState === 'function') w.__freezePersistState(true);
  setStoreWriteFence(true, { storesOnly: true });
  // W8: the other open tabs hold their saves from here (their old copy would land on the restore).
  const op = announceLibraryChange('changing');
  let wrote = false;
  /** @type {string[]} */ const written = [];   // data-rest-n2: what a restore cut off part way had put back
  try {
    await Promise.all(registeredStores().map((s) => s.whenSaved()));
    const live = await collectStores();
    // Its own restore is of a database begun anew: the setup in that one is a first start's, also where an entry stands in it by then.
    const wiped = !!(opts && opts.auto) || isWiped(summarize(live));
    const before = !!(opts && opts.pick && opts.pick.before);
    const media = before && w.JournalMediaStore ? await w.JournalMediaStore.allIds().then((/** @type {string[]} */ ids) => new Set(ids), () => null) : null;
    // data-rest-n2: a part this build does not know (a snapshot a newer build wrote) has no place to go here: its write
    // threw and took the whole restore with it. It is left alone; the parts this build knows come back.
    const known = new Set(registeredStores().map((s) => s._idbStoreName).filter(Boolean));
    _keepLostMedia(!!(opts && opts.pick));           // picked by hand: days after the loss, maybe
    for (const name of Object.keys(snap.stores)) {
      if (SKIP_STORES.has(name) || !known.has(name)) continue;
      const merged = (opts && opts.auto ? _joined : mergeForRestore)(name, live[name], snap.stores[name], { wiped, before, media });
      if (merged !== live[name]) { await IDBAdapter.put(name, 'v', merged); wrote = true; written.push(name); _syncShim(name, merged); }
    }
    // data-rest-n1: Liked Songs come back too, merged (a vote is never taken away).
    if (snap.meta && await applyBackupMeta(IDBAdapter, snap.meta)) { wrote = true; written.push('song-votes'); }
    await _notNew();
  } catch (e) {
    // Nothing reloads: lift the fence and the freeze so this session keeps saving
    // (an edit the fence held is saved now), and say so. The finding stays up.
    // The other tabs save again too, unless part of the restore landed.
    announceLibraryChange(wrote ? 'changed' : 'unchanged', op);
    setStoreWriteFence(false);
    if (typeof w.__freezePersistState === 'function') w.__freezePersistState(false);
    DiagnosticLog.warn('data-health', 'restore from ' + missing.name + ' failed: ' + ((e && /** @type {any} */ (e).name) || e));
    try {
      showToast({ id: 'vot-toast-restore', className: 'vot-toast', text: partialRestoreWords(written), durationMs: wrote ? 8000 : 5000 });
    } catch (_e) { /* no document */ }
    return false;
  }
  setStoreWriteFence(true);
  announceLibraryChange('changed', op);          // W8: the other tabs ask for a reload too
  _healthy = false;                              // nothing more from this page: it reloads
  DiagnosticLog.warn('data-health', 'restored from ' + missing.name + ' (merge' + (opts && opts.auto ? ', on its own after a total wipe' : '') + ')');
  try { localStorage.setItem(RESTORED_NOTE_KEY, JSON.stringify({ at: missing.at || snapshotTime(missing.name), auto: !!(opts && opts.auto) })); } catch (_e) { /* no note, no toast */ }
  // No HEALTH_SKIP_KEY: the next boot checks the restored library like any other,
  // so a restore that missed something is offered again, never buried.
  linkAgain();
  ((opts && opts.reload) || (() => window.location.reload()))();
  return true;
}

/**
 * Your Data's "Automatic copies" line: where they live, how many, the newest's time, and each one to choose from. The
 * library from before a restore is one of them (`before`): once that restore's own Undo is closed, it is the only way back.
 * @param {{ sink?: any }} [opts]
 * @returns {Promise<{ where: 'phone' | 'browser' | null, count: number, newestAt: number, tooBig: number, kept?: boolean | null, copies?: { name: string, at: number, size?: number, before?: boolean }[] }>}  tooBig: the size of a snapshot refused for the cap this session (ds5 s34.1), else 0;
 *   kept: whether every photo and voice note stands where Chrome's clearing does not reach (journal-media-store.js allKept)
 */
export async function status(opts) {
  const sink = (opts && opts.sink) || snapshotSink();
  if (!sink) return { where: null, count: 0, newestAt: 0, tooBig: _tooBigBytes };
  const before = typeof sink.listPreImport === 'function' ? await sink.listPreImport() : [];
  const copies = (await sink.list()).map((s) => ({ ...s, at: s.at || snapshotTime(s.name) }))
    .concat(before.map((/** @type {any} */ s) => ({ ...s, before: true })));
  const media = /** @type {any} */ (window).JournalMediaStore;
  const kept = media ? await media.allKept().catch(() => null) : null;
  return { where: sink.kind === 'android' ? 'phone' : 'browser', count: copies.length, newestAt: copies.length ? copies[0].at : 0, tooBig: _tooBigBytes, kept, copies };
}

/**
 * Clear All My Data is about to delete the databases: from now on no pass saves a copy
 * of what it reads (sweep v034). The copies themselves go only once the databases did
 * (clearSnapshots, clearWeeklyCopies).
 */
export function beginClear() {
  _cleared = true;
}

/**
 * Clear All My Data failed and the library is still on the device (sweep v034): its
 * snapshots and weekly copies were kept, and this page snapshots it again.
 */
export function abortClear() {
  _cleared = false;
}

/** Clear All My Data: the snapshots go with the data they copy, and with them the bucket the journal's photos and voice notes stand in.
 *  False where that is still there. */
export async function clearSnapshots() {
  _cleared = true;
  const sink = snapshotSink();
  if (!sink) return true;
  const ok = (await sink.clear()) || (await sink.clear());
  if (!ok) DiagnosticLog.warn('data-health', 'Clear All could not delete the automatic snapshots');
  return ok || sink.kind === 'android' || !(/** @type {any} */ (navigator).storageBuckets);
}

// ─── The weekly copy in Downloads/VOTReader (dl-weekly, phone app only) ─────
// A snapshot lives in the app's files dir: it outlives a WebView storage wipe but
// not an uninstall. Once a week the same stores also go to a file the reader can
// see (DownloadsCopy.kt keeps the newest 4), which Import reads like any backup and
// which carries the data to another build of the app. On by default; the reader
// can turn it off in Your Data.

export const WEEKLY_OFF_KEY = 'vot-weekly-copy-off';
/** id-datasafe 159: the last failed weekly copy, `{ at, reason: 'too-big' | 'failed' }`; gone once one is written. */
export const WEEKLY_FAIL_KEY = 'vot-weekly-copy-fail';
/** DownloadsCopy.kt MAX_BYTES: a copy past it is refused there. */
export const WEEKLY_MAX_BYTES = 24 * 1024 * 1024;
/** After a failed copy, the next try waits this long (it retried on every pass, silently). */
export const WEEKLY_RETRY_MS = 86400000;
/** A copy is due 6.5 days after the last, so a daily pass at a slightly earlier hour keeps the week. */
const WEEKLY_DUE_MS = 6.5 * 86400000;

/** @param {any} [b] */
function weeklyBridge(b) {
  const w = /** @type {any} */ (typeof window !== 'undefined' ? window : {});
  const x = b || w.AndroidBridge;
  return x && typeof x.weeklyCopySave === 'function' && typeof x.weeklyCopyStatus === 'function' ? x : null;
}

/** On unless the reader turned it off. */
export function weeklyOn() {
  try { return localStorage.getItem(WEEKLY_OFF_KEY) !== '1'; } catch (_e) { return true; }
}

/** @param {boolean} on */
export function setWeeklyOn(on) {
  try { if (on) localStorage.removeItem(WEEKLY_OFF_KEY); else localStorage.setItem(WEEKLY_OFF_KEY, '1'); } catch (_e) { /* no storage */ }
}

/** @returns {{ at: number, reason: string } | null} */
function _weeklyFailure() {
  try {
    const f = JSON.parse(localStorage.getItem(WEEKLY_FAIL_KEY) || 'null');
    return f && typeof f.at === 'number' ? { at: f.at, reason: f.reason === 'too-big' ? 'too-big' : 'failed' } : null;
  } catch (_e) { return null; }
}

/** @param {{ at: number, reason: string } | null} f */
function _setWeeklyFailure(f) {
  try { if (f) localStorage.setItem(WEEKLY_FAIL_KEY, JSON.stringify(f)); else localStorage.removeItem(WEEKLY_FAIL_KEY); } catch (_e) { /* no storage */ }
}

/** `{ supported, on, count, newestAt, failure }`; supported is false off the phone app and before Android 10.
 *  failure: the last try that wrote nothing (`{ at, reason }`), or null. @param {{ bridge?: any }} [opts] */
export function weeklyStatus(opts) {
  const none = { supported: false, on: false, count: 0, newestAt: 0, failure: null };
  const b = weeklyBridge(opts && opts.bridge);
  if (!b) return none;
  try {
    const st = JSON.parse(String(b.weeklyCopyStatus() || '{}'));
    if (!st || !st.supported) return none;
    return { supported: true, on: weeklyOn(), count: +st.count || 0, newestAt: +st.newestAt || 0, failure: _weeklyFailure() };
  } catch (_e) { return none; }
}

/**
 * The weekly copy's file: a v2 JSON backup Import accepts (validateImportEnvelope).
 * No `media` key at all - an import of `media: {}` would prune every journal photo
 * on the phone; without one the import leaves media alone. `data` carries the
 * boot-shim keys a real export does (backup.js DEFAULT_DATA_LS_KEYS).
 * @param {Record<string, any>} stores @param {number} nowMs @param {any} [meta] Liked Songs (data-rest-n1)
 */
export function weeklyCopyJson(stores, nowMs, meta) {
  /** @type {Record<string, string>} */ const data = {};
  try { const v = localStorage.getItem('vot-state'); if (typeof v === 'string') data['vot-state'] = v; } catch (_e) { /* no storage */ }
  return JSON.stringify(Object.assign({ app: 'VOTReader', exportVersion: 2, weeklyCopy: true, exportDate: new Date(nowMs).toISOString(), data, stores }, meta ? { meta } : {}));
}

/**
 * Clear All My Data (vs3): the weekly copies in Downloads hold the same journal, notes and
 * highlights, and outlive an uninstall, so they go too. True when none is left (and off the
 * phone app, where there are none). @param {{ bridge?: any }} [opts]
 */
export function clearWeeklyCopies(opts) {
  _cleared = true;
  _setWeeklyFailure(null);
  const b = weeklyBridge(opts && opts.bridge);
  if (!b || typeof b.weeklyCopyClear !== 'function') return true;
  try { if (b.weeklyCopyClear()) return true; } catch (_e) { /* logged below */ }
  DiagnosticLog.warn('data-health', 'Clear All could not delete the weekly copies in Downloads');
  return false;
}

/**
 * Write this week's copy when one is due. Returns 'off' | 'unsupported' | 'recent' | 'written' | 'failed'.
 * @param {{ now: () => number, stores: Record<string, any>, meta?: any, bridge?: any }} p
 */
export async function weeklyCopy(p) {
  if (!weeklyOn()) return 'off';
  const b = weeklyBridge(p.bridge);
  const st = weeklyStatus({ bridge: b });
  if (!b || !st.supported) return 'unsupported';
  const t = p.now();
  if (st.newestAt && t - st.newestAt < WEEKLY_DUE_MS) return 'recent';
  const failed = st.failure;
  if (failed && t >= failed.at && t - failed.at < WEEKLY_RETRY_MS) return 'recent';
  const json = weeklyCopyJson(p.stores, t, p.meta);
  if (new TextEncoder().encode(json).length > WEEKLY_MAX_BYTES) {
    _setWeeklyFailure({ at: t, reason: 'too-big' });
    DiagnosticLog.warn('data-health', 'weekly copy skipped: ' + json.length + ' chars is over the Downloads cap');
    return 'failed';
  }
  try {
    if (b.weeklyCopySave(json)) { _setWeeklyFailure(null); return 'written'; }
  } catch (_e) { /* logged below */ }
  _setWeeklyFailure({ at: t, reason: 'failed' });
  DiagnosticLog.warn('data-health', 'weekly copy to Downloads failed');
  return 'failed';
}

export const DataSafety = { bringBack, savePreImport, whenJudged, judgedHealthy, weeklyStatus, setWeeklyOn, clearWeeklyCopies, run, saveLatest, freshDatabase, restoreMissing, acceptCurrent, beginClear, abortClear, clearSnapshots, status, mergeForRestore, _resetForTests };
