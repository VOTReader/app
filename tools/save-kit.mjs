/* save-kit: what the walks over a reader's saves and the app's updates share, so that each of them is only its story.

     const app = await serveApp();                       this tree's app, on an address of its own
     const { reader } = await openBrowser();             a real browser with its profile on the disk
     const page = await phone(reader, app);              its window, past the first-run pages
     await press(page, /^Save$/);
     claim('the note is on disk', await onDisk(page, 'my words'));
     done();

   Nothing here waits for a length of time: a walk goes on when the thing it waits for is there, and PATIENCE only says when it
   never came. So a busy PC makes a walk slower, not red. What keeps them short: no service worker where the story has none, readers
   side by side (an address or a browser context each), and one release taking over every window that was made ready for it. */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import puppeteer from 'puppeteer';
import { ASSETS } from './e2e-read-serve.mjs';
import { failureReport, noControl, waitTimedOut } from './e2e-walk-lib.mjs';

export const PATIENCE = 45000;
const NAME = (process.argv[1] || '').replace(/^.*[\\/]|\.\w+$/g, '');
/** Where the walk's own files lie: the browsers' profiles, what the app saved, what it is given. */
export const FILES = mkdtempSync(join(tmpdir(), 'vot-walk-'));
/** @type {import('puppeteer').Browser[]} */ const browsers = [];

/** The walk is over. A browser on a busy PC takes up to two minutes to be gone (its last threads have the lowest rank and wait
 *  for a free moment): it is told to go and nobody waits for it; what the walk kept is thrown away behind it. @param {number} code */
function leave(code) {
  for (const b of browsers) b.process()?.kill('SIGKILL');
  spawn(process.execPath, ['-e', 'fs.rmSync(process.argv[1], { recursive: true, force: true, maxRetries: 50, retryDelay: 200 })', FILES], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  process.removeAllListeners('exit');   // puppeteer's, which would wait
  process.exit(code);
}
for (const e of ['uncaughtException', 'unhandledRejection']) process.on(e, (err) => {
  console.error(failureReport(err, NAME) + '\n' + String(err && err.stack).split('\n').filter((l) => /tools[\\/]/.test(l)).slice(0, 6).join('\n'));
  leave(1);
});

/* ── The app on an address of its own, and its next release ─────────────────────────────────────────────────── */

const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
/** @type {Map<string, Buffer | null>} */ const files = new Map();
/** A file of the app, read once however many phones ask for it. @param {string} path */
function file(path) {
  if (!files.has(path)) {
    const f = normalize(resolve(ASSETS, '.' + path));
    // the meaning files are tens of MB that no story here is about
    files.set(path, !path.startsWith('/semantic/') && f.startsWith(ASSETS) && existsSync(f) && statSync(f).isFile() ? readFileSync(f) : null);
  }
  return files.get(path);
}
/** As service-worker.js hashes what it was given (sha256Stripped). @param {string} text */
const sha = (text) => createHash('sha256').update(text.replaceAll('\r', '')).digest('hex');
/** @param {string} text @param {RegExp | string} from @param {string} to */
function swap(text, from, to) {
  const out = typeof from === 'string' ? text.replaceAll(from, to) : text.replace(from, to);
  if (out === text) throw new Error(`save-kit makes a release out of the built files, and ${from} is no longer in them`);
  return out;
}

/** @typedef {Awaited<ReturnType<typeof serveApp>>} App */
export async function serveApp() {
  let build = 0, waits = false, /** @type {any} */ news = null;
  const shell = () => swap(String(file('/index.html')), '<head>', `<head><meta name="walk-build" content="${build}">`);
  /** A release differs from the one before it as a deploy does: another CACHE_VERSION, and another index.html with its hash. */
  const worker = () => {
    let w = swap(swap(String(file('/service-worker.js')), /(CACHE_VERSION = '[^']+)'/, `$1-walk${build}'`), sha(String(file('/index.html'))), sha(shell()));
    if (waits) w = swap(w, /^ +await takeOver\(\);\r?\n/m, '');
    return w;
  };
  const server = http.createServer((req, res) => {
    let path = decodeURIComponent((req.url || '/').split('?')[0]);
    if (path === '/' || (/^\/[\w-]+$/.test(path) && !file(path))) path = '/index.html';   // a page's own address
    const body = path === '/whats-new.json' && news ? JSON.stringify(news)
      : build && path === '/index.html' ? shell() : build && path === '/service-worker.js' ? worker() : file(path);
    res.writeHead(body ? 200 : 404, { 'Content-Type': MIME[/** @type {keyof typeof MIME} */ (extname(path))] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body || '');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(null)));
  const origin = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
  return {
    origin,
    /** The next release goes out. `waiting`: its worker installs and stays waiting, as an older one did; `brings`: its what's-new.
     *  @param {{ waiting?: boolean, brings?: any }} [o] */
    publish(o = {}) { build++; waits = !!o.waiting; if (o.brings) news = o.brings; return build; },
  };
}
/** The release whose document is on screen (0: the one the walk began with). @param {import('puppeteer').Page} page */
export const buildOf = (page) => page.evaluate(() => Number(/** @type {any} */ (document.querySelector('meta[name="walk-build"]'))?.content || 0));

/* ── A browser, and the phones in it ───────────────────────────────────────────────────────────────────────── */

/** @type {string[]} */ const thrown = [];

/** A browser whose first reader has his profile on the disk, as a phone has. Nothing in it reaches the world outside, and what it
 *  downloads goes to a folder of the walk's own.
 *  @param {{ args?: string[], profile?: string }} [o] */
export async function openBrowser({ args = [], profile = mkdtempSync(join(FILES, 'profile-')) } = {}) {
  const browser = await puppeteer.launch({ headless: true, userDataDir: profile, protocolTimeout: 4 * PATIENCE,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', ...args] });
  browsers.push(browser);
  // The folder holds as long as the session that named it: this one is never let go, or the next file lands in his own Downloads.
  const cdp = await browser.target().createCDPSession();
  const into = (/** @type {string | undefined} */ id) => cdp.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: FILES, eventsEnabled: true, browserContextId: id });
  cdp.on('Browser.downloadWillBegin', (d) => { const w = waiting.get(d.frameId); if (w) { w.guid = d.guid; w.name = d.suggestedFilename; } });
  cdp.on('Browser.downloadProgress', (d) => { if (d.state !== 'inProgress') for (const w of waiting.values()) if (w.guid === d.guid) w.ended(d.state); });
  await into(undefined);
  return { browser, reader: browser.defaultBrowserContext(),
    /** Somebody else, with nothing kept yet. */ async another() { const c = await browser.createBrowserContext(); await into(c.id); return c; } };
}
/** Who waits for a download: by the frame it comes from. @type {Map<string, any>} */ const waiting = new Map();

/** In the page, before the app: what a walk needs to know of it afterwards. */
function watch(/** @type {{ worker: boolean }} */ o) {
  if (!o.worker) delete /** @type {any} */ (Navigator.prototype).serviceWorker;
  try { localStorage.setItem('vot-about-seen', '1'); localStorage.setItem('vot-tour-done', '1'); } catch (_e) { return; }   // an empty page has no storage
  // Files go and come the way they do on a phone: a download, a file picker.
  /** @type {any} */ (window).showSaveFilePicker = undefined; /** @type {any} */ (window).showOpenFilePicker = undefined;
  /** What the app has told the reader since this document began. @type {string[]} */
  const told = /** @type {any} */ (window).__told = [];
  const look = () => {
    for (const e of document.querySelectorAll('.vot-toast.show, .sh-banner, [role="alert"], [role="alertdialog"]')) {
      const words = (e.textContent || '').trim().replace(/\s+/g, ' ');
      if (words && !told.includes(words) && e.getClientRects().length) told.push(words);
    }
  };
  new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
}

/**
 * A window of this reader's, with the app in it. Without `worker` no service worker stands between the walk and the disk.
 * @param {import('puppeteer').BrowserContext} whose @param {App} app
 * @param {{ at?: string, worker?: boolean, before?: any, tab?: boolean, first?: (page: import('puppeteer').Page) => Promise<any> }} [o]
 *   `before` runs in the page before the app, `first` on the page before it goes anywhere; `tab`: beside the one he has, which it covers
 */
export async function phone(whose, app, { at = '/', worker = false, before, tab = false, first } = {}) {
  const page = await whose.newPage(tab ? undefined : { type: 'window' });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => { thrown.push(String(/** @type {any} */ (e).message || e)); console.log('FAIL the page threw: ' + thrown.at(-1)); });
  await page.evaluateOnNewDocument(watch, { worker });
  if (before) await page.evaluateOnNewDocument(before);
  if (first) await first(page);
  await page.goto(app.origin + at, { waitUntil: 'domcontentloaded', timeout: 2 * PATIENCE });
  await up(page);
  return page;
}
/** A letter by its link. @param {string} id */
export const letter = (id) => '/?p=' + encodeURIComponent('letter:' + id);

const STORES = ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore', 'HistoryStore', 'JournalStore', 'ReadingPlanStore'];
/** The app is on screen and has read what it keeps. @param {import('puppeteer').Page} page */
export const up = (page) => until(page, 'the app is up', (/** @type {string[]} */ stores) => {
  const w = /** @type {any} */ (window);
  return typeof w.__openPage === 'function' && (!!document.querySelector('.home-root') || document.querySelectorAll('[data-hl-key]').length > 3 || !!document.querySelector('.screen-scroll'))
    && stores.every((s) => w[s] && w[s]._state === 'loaded');
}, STORES);

/* ── What a walk does and sees ─────────────────────────────────────────────────────────────────────────────── */

/** Waits until the page says yes, and gives what it said. @param {import('puppeteer').Page} page @param {string} what @param {any} fn @param {...any} args */
export async function until(page, what, fn, ...args) {
  for (const end = Date.now() + PATIENCE; ;) {
    try { return await (await page.waitForFunction(fn, { polling: 50, timeout: Math.max(1, end - Date.now()) }, ...args)).jsonValue(); }
    catch (e) {
      if (/Waiting failed|imeout/.test(String(e))) throw waitTimedOut({ what, ms: PATIENCE });
      if (!/context|detached|navigat/i.test(String(e))) throw e;   // it went to another document meanwhile: ask that one
    }
  }
}

/** In the page: the first control with these words that is drawn and on the open screen; pressed, if it may be. */
function control(/** @type {string} */ src, /** @type {string} */ within, /** @type {boolean} */ act) {
  const re = new RegExp(src, 'i'), words = (/** @type {Element} */ e) => (e.textContent || '').trim().replace(/\s+/g, ' ');
  const all = [...document.querySelectorAll(within)].filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('[inert]') && !(/** @type {any} */ (e).disabled));
  const e = /** @type {HTMLElement | undefined} */ (all.find((x) => re.test(words(x)) || re.test(x.getAttribute('aria-label') || '')));
  if (act) { if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; }
  return all.map((x) => (x.getAttribute('aria-label') || words(x)).slice(0, 40)).filter(Boolean);
}
/** Presses the control a reader would press for these words, once it is there.
 * @param {import('puppeteer').Page} page @param {RegExp} words @param {string} [within] */
export async function press(page, words, within = 'button, [role="button"], [role="menuitem"], a') {
  try { await until(page, String(words), control, words.source, within, true); }
  catch (e) {
    if (!/waited \d+ ms/.test(String(e))) throw e;
    throw noControl({ wording: String(words), seen: /** @type {any} */ (await page.evaluate(control, words.source, within, false).catch(() => undefined)) });
  }
}

/** Waits until these words are in front of the reader: in a message, a banner or a sheet. @param {import('puppeteer').Page} page @param {RegExp} words */
export const shown = (page, words) => until(page, `${words} in front of the reader`, (/** @type {string} */ src, /** @type {string} */ flags) => {
  const e = [...document.querySelectorAll('.vot-toast.show, .sh-banner, [role="alert"], [role="alertdialog"], [role="dialog"]')]
    .find((x) => new RegExp(src, flags).test((x.textContent || '').replace(/\s+/g, ' ')) && x.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  return e ? (e.textContent || '').trim().replace(/\s+/g, ' ') : false;
}, words.source, words.flags);
/** All that the app has told the reader in this document. @param {import('puppeteer').Page} page @returns {Promise<string[]>} */
export const told = (page) => page.evaluate(() => /** @type {any} */ (window).__told);

/** The service worker looks after this page. @param {import('puppeteer').Page} page */
export const controlled = (page) => until(page, 'the service worker has the page', () => !!navigator.serviceWorker.controller);
/** A release goes out, and the browser finds it. It is asked again until it does: an ask while the app's own is on its way gets that
 *  one's answer, which may be from before the release. Installed, it takes over when the browser lets the old worker go, and at
 *  times that is when the old one's 30 idle seconds are over: after two of them it is stopped here. @param {import('puppeteer').Page} page @param {App} app @param {Parameters<App['publish']>[0]} [what] */
export async function release(page, app, what) {
  app.publish(what);
  const cdp = await page.createCDPSession(), /** @type {Map<string, any>} */ versions = new Map();
  cdp.on('ServiceWorker.workerVersionUpdated', (/** @type {any} */ e) => {
    for (const v of e.versions) {
      versions.set(v.versionId, v);
      if (v.status !== 'installed') continue;
      setTimeout(() => {
        if (versions.get(v.versionId).status !== 'installed') return;
        for (const old of versions.values()) if (old.status === 'activated' && old.registrationId === v.registrationId) void cdp.send('ServiceWorker.stopWorker', { versionId: old.versionId }).catch(() => {});
      }, 2000);
    }
  });
  await cdp.send('ServiceWorker.enable');
  await page.evaluate(() => {
    const w = /** @type {any} */ (window); w.__same = true;
    window.addEventListener('vot:before-update-reload', () => { w.__same = false; });
    void (async () => {
      const r = /** @type {ServiceWorkerRegistration} */ (await navigator.serviceWorker.getRegistration()); let found = false;
      r.addEventListener('updatefound', () => { found = true; });
      while (!found) { await r.update().catch(() => {}); await new Promise((next) => setTimeout(next, 100)); }
    })();
  });
}
/** The release is on screen, and ready. @param {import('puppeteer').Page} page @param {number} build */
export async function cameUp(page, build) {
  await until(page, `release ${build} is on screen`, (/** @type {string} */ b) => document.querySelector('meta[name="walk-build"]')?.getAttribute('content') === b, String(build));
  await up(page);
}

/** In the page: selects words, as a finger does, and says when the bar that comes up over them has this button. The bar comes a
 *  moment after the words are chosen, and not at all when a page drawn again took the choice away: then they are chosen again,
 *  each time with twice the patience. @param {string | null} id the mark to select, null for words without one @param {string} button @param {string} word */
function select(id, button, word) {
  const s = /** @type {Selection} */ (getSelection()), w = /** @type {any} */ (window), free = (/** @type {Element} */ e) => !e.closest('[inert]');
  if (w.__chose !== (id || '-')) { w.__chose = id || '-'; w.__patience = 500; w.__choseAt = -1e9; }
  if (!s.isCollapsed && [...document.querySelectorAll('.sel-toolbar ' + button)].some((b) => new RegExp(word).test((b.textContent || '').trim()))) { w.__chose = ''; return true; }
  if (performance.now() - w.__choseAt < w.__patience) return false;
  const r = document.createRange();
  if (id) {
    const m = [...document.querySelectorAll(`[data-group-id="${id}"]`)].filter(free);
    if (!m.length) return false;
    r.setStartBefore(m[0]); r.setEndAfter(/** @type {Element} */ (m.at(-1)));
  } else {
    const el = [...document.querySelectorAll('[data-hl-key]')].find((x) => free(x) && !x.querySelector('[data-group-id]') && (x.textContent || '').trim().length > 60);
    const texts = el && document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let t = texts && /** @type {Text | null} */ (texts.nextNode()); while (texts && t && t.data.trim().length < 40) t = /** @type {Text | null} */ (texts.nextNode());
    if (!t) return false;
    const a = t.data.search(/\S/); r.setStart(t, a); r.setEnd(t, a + 20);
  }
  /** @type {Element} */ (r.startContainer.parentElement).scrollIntoView({ block: 'center' });
  s.removeAllRanges(); s.addRange(r); w.__choseAt = performance.now(); w.__patience *= 2;
  return false;
}
/** Marks words of the open letter through the bar. `just` runs right before the colour is pressed.
 * @param {import('puppeteer').Page} page @param {() => Promise<any>} [just] @returns {Promise<{ id: string, key: string, text: string }>} */
export async function highlight(page, just = async () => {}) {
  await until(page, 'the colours come up over the words', select, null, '.sel-color-btn', '');
  const had = await page.evaluate(() => [...document.querySelectorAll('[data-group-id]')].map((m) => m.getAttribute('data-group-id')));
  await just();
  await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('.sel-toolbar .sel-color-btn')).click());
  return until(page, 'the mark is on the words', (/** @type {any[]} */ had) => {
    const m = [...document.querySelectorAll('[data-group-id]')].find((x) => !x.closest('[inert]') && !had.includes(x.getAttribute('data-group-id')));
    const id = m && m.getAttribute('data-group-id');
    return !!m && { id, key: /** @type {Element} */ (m.closest('[data-hl-key]')).getAttribute('data-hl-key'), text: [...document.querySelectorAll(`[data-group-id="${id}"]`)].map((x) => x.textContent).join('') };
  }, had);
}
/** Types a note over a mark, or over words without one; Save is the walk's to press. @param {import('puppeteer').Page} page @param {string | null} id @param {string} words */
export async function writeNote(page, id, words) {
  await until(page, 'Note comes up over the words', select, id, 'button', '^Note$');
  await press(page, /^Note$/, '.sel-toolbar button');
  await until(page, 'the page for a note', () => !!document.querySelector('.note-sheet textarea'));
  await page.type('.note-sheet textarea', words);
}

/** How many records of the app's own database hold these words. @param {import('puppeteer').Page} page @param {string} words @returns {Promise<number>} */
export const onDisk = (page, words) => page.evaluate(async (words) => {
  const db = await new Promise((ok, no) => { const r = indexedDB.open('votreader'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let n = 0;
  for (const s of db.objectStoreNames) {
    const all = await new Promise((ok, no) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    n += all.filter((/** @type {any} */ v) => (JSON.stringify(v) || '').includes(words)).length;
  }
  db.close();
  return n;
}, words);

/** What `act` saves in the reader's Downloads. @param {import('puppeteer').Page} page @param {() => Promise<any>} act @returns {Promise<{ name: string, bytes: Buffer }>} */
export async function saved(page, act) {
  const frame = /** @type {any} */ (page.mainFrame())._id, /** @type {any} */ w = {};
  const there = new Promise((ok, no) => {
    const late = setTimeout(() => no(waitTimedOut({ what: 'a file in Downloads', ms: PATIENCE })), PATIENCE);
    w.ended = (/** @type {string} */ how) => { clearTimeout(late); if (how === 'completed') ok(null); else no(new Error(`the download of ${w.name} was ${how}`)); };
  });
  waiting.set(frame, w);
  await Promise.all([there, act()]);
  waiting.delete(frame);
  return { name: w.name, bytes: readFileSync(join(FILES, w.guid)) };
}
/** Your Data's own Back up now, and the file it leaves in Downloads. @param {import('puppeteer').Page} page */
export const backUp = (page) => saved(page, async () => {
  await page.evaluate(() => { /** @type {any} */ (window).__votOpenYourData = true; window.dispatchEvent(new Event('vot-open-your-data')); });
  await press(page, /^Back up now$/, 'button:not(.sh-banner *, .vot-toast *)');   // the banner's own only leads here
});

/* ── What came of it ──────────────────────────────────────────────────────────────────────────────────────── */

const began = Date.now();
let claims = 0, wrong = 0;
/** One thing the walk says is so. @param {string} what @param {any} so @param {any} [seen] what was there instead */
export function claim(what, so, seen) {
  claims++; if (!so) wrong++;
  console.log(`${so ? 'ok  ' : 'FAIL'} ${what}${so || seen === undefined ? '' : `: ${typeof seen === 'string' ? seen : JSON.stringify(seen)}`}   ${((Date.now() - began) / 1000).toFixed(1)} s`);
  return !!so;
}
/** The walk is through: says how it went, and ends. */
export function done() {
  const bad = wrong + thrown.length;
  console.log(`\n${NAME}: ${bad ? `${bad} of ${claims} things FAILED` : `all ${claims} things hold`}, ${Math.round((Date.now() - began) / 1000)} s`);
  leave(bad || !claims ? 1 : 0);
}
