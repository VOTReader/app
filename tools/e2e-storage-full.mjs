/**
 * tools/e2e-storage-full.mjs - a full phone loses nothing quietly (lw-engine-16, 2026-12-03).
 *
 * Headless Chrome on the local build, two ways a browser refuses a reader's save:
 *
 *  1. A real full quota. Chrome takes an origin's quota when its storage first opens in a browser session (an
 *     override set under a live page is reported active and never enforced: lw-data-9), so the walk boots once on a
 *     fresh profile, measures what the app uses, relaunches on the SAME profile with Storage.overrideQuotaForOrigin set
 *     before the first navigation, and fills what is left with random bytes until even 128 bytes are refused.
 *     Chrome's check is loose at the brim: a write under ~64 KB, or the app's 16 KB pieces of a big value, can land
 *     past the quota (a 300 KB note landed 319 KB over it), so the squeeze drives what it refuses for certain:
 *     W1 a highlight (the selection bar, right after the fill), and E1 Back up now.
 *  2. The browser's own refusal, put where the browser raises it: IDBObjectStore.put on the app's database throws
 *     QuotaExceededError. Every layer above it (the stores' saves, StorageHealth, the banner, the screens) runs as on
 *     a full disk: W2 a note (Note, type, Save), W3 a bookmark, W4 a journal entry, W5 a plan run.
 *
 *   W1-W5  the save was refused (else the walk proved nothing: exit 3), the reader was told ("could not be saved"
 *          banner, or the save-failed toast), and the words are still on screen.
 *   E1     Back up now with the quota full: a file downloads, or the reader is told why not (never nothing); the file
 *          holds W1's refused highlight and the toast does not call it missing (the banner's promise).
 *   G1     the quota stays full until W1's retries are spent: the search index (built by one search before the squeeze,
 *          ~21 MB, rebuilt offline) gives way and the highlight lands on disk (lw-engine-17).
 *   R1     every retry spent (STORE-4: 5 to 60 s), room comes back, the reader returns to the app: every store that
 *          failed is saved within a few seconds and the banner goes (before lw-engine-16 they stayed in memory only).
 *   R2     after a reload, everything W1-W5 wrote is on disk.
 *   V1     a second tab opens the database at a newer version: the next save is not silent.
 *   C1     the browser closes the database under the page (Storage.clearDataForOrigin): the next save says so.
 *   C2     then the banner offers Back up now, and the backup holds the save the closed database refused (lw-engine-17).
 *
 * No reader's words are printed: the walk writes its own marker strings and reports counts.
 * --part brim walks W1, E1 and G1, --part refused the rest (each waits out a store's retries, so side by side they take half).
 * RETRY_SPENT_MS (default 110000) shortens R1's wait for a quick look; below 105000 R1 no longer proves the fix.
 * Exit 0 PASS, 1 FAIL, 3 harness error (a refusal did not happen, a control was not found).
 */
import puppeteer from 'puppeteer';
import { mkdtempSync, rmSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { serveOwnTree } from './e2e-read-serve.mjs';
import { installFailureReport } from './e2e-walk-lib.mjs';

const TAG = 'e2e-storage-full';
installFailureReport(TAG);

const MARK = 'zq' + 'storagefull';               // a string no letter contains
const RETRY_SPENT_MS = Number(process.env.RETRY_SPENT_MS || 110000);   // STORE-4's 5+10+30+60 s, and a little
const PART = process.argv.includes('--part') ? process.argv[process.argv.indexOf('--part') + 1] : '';   // brim: W1, E1, G1; refused: the rest; none: both
if (!['', 'brim', 'refused'].includes(PART)) { console.error('--part brim or --part refused'); process.exit(3); }
const STORES = ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'JournalStore', 'ReadingPlanStore'];
const TOLD = /couldn.t be saved|wasn.t saved/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const note = (m) => console.log('  ' + m);
class Harness extends Error {}
const need = (ok, m) => { if (!ok) throw new Harness(m); };

const WORK = mkdtempSync(join(tmpdir(), 'vot-storage-full-'));
const PROFILE = join(WORK, 'profile');
const DOWNLOADS = join(WORK, 'downloads');
let browser = null, page = null, cdp = null, origin = '', url = '';

async function launch(quotaSize) {
  if (browser) await browser.close();
  browser = await puppeteer.launch({ headless: true, userDataDir: PROFILE, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] });
  page = (await browser.pages())[0] || await browser.newPage();
  page.setDefaultTimeout(30000);
  await page.setViewport({ width: 412, height: 915 });
  await page.evaluateOnNewDocument(() => {
    // The export takes the Blob download (no File System Access), as on every WebKit and most phones.
    try { window.showSaveFilePicker = undefined; } catch (_e) { /* read-only */ }
    // The browser's refusal, where the browser raises it: on the app's database while __e2eRefuse is up.
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      if (window.__e2eRefuse && this.transaction && this.transaction.db && this.transaction.db.name === 'votreader') {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }
      return put.apply(this, a);
    };
  });
  page.on('pageerror', (e) => note('pageerror: ' + String((e && e.message) || e).slice(0, 160)));
  cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOADS, eventsEnabled: true });
  if (quotaSize != null) await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; });
  await page.waitForFunction(() => !!(window.NoteStore && window.BookmarkStore), { timeout: 30000 });
  await sleep(2000);
}

async function clickText(re, sel = 'button, [role="button"], a', tries = 60) {
  for (let i = 0; i < tries; i++) {
    const ok = await page.evaluate((src, s) => {
      const rx = new RegExp(src, 'i');
      const el = [...document.querySelectorAll(s)].find((b) => b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden'
        && !b.closest('[inert]') && (rx.test((b.textContent || '').trim()) || rx.test((b.getAttribute('aria-label') || '').trim())));
      if (!el) return false;
      el.click(); return true;
    }, re.source, sel);
    if (ok) { await sleep(600); return; }
    await sleep(250);
  }
  throw new Harness(`no control matching ${re}`);
}

/** Open "A Word of Warning" from wherever the app is (the first boot's welcome, or a resumed page). */
async function openLetter() {
  if (await page.$('[data-hl-key]')) return;
  await clickText(/Begin Reading/, 'button, [role="button"], a', 8).catch(() => {});
  await page.evaluate(() => { const b = [...document.querySelectorAll('.tabbar-tab, button[title="Home"]')].find((x) => /^(Read|)$/.test((x.textContent || '').trim()) || x.title === 'Home'); if (b) b.click(); });
  await sleep(800);
  await clickText(/Prophetic Letters/);
  await clickText(/^Volume One/);
  await clickText(/A Word of Warning/);
  await page.waitForSelector('[data-hl-key]');
  await sleep(800);
}

/** Every toast, banner or alert text visible at any poll within `ms`. */
async function watch(ms) {
  const seen = new Set();
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const now = await page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
      return [...document.querySelectorAll('.vot-toast, [class*="toast"], .sh-banner, [role="alert"], [role="alertdialog"], [role="status"]')]
        .filter(vis).map((el) => (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 200)).filter(Boolean);
    }).catch(() => []);
    for (const t of now) seen.add(t);
    await sleep(250);
  }
  return [...seen];
}

/** Fill the origin's quota with random bytes (compression cannot shrink them) until even 128 bytes are refused. */
const fill = () => page.evaluate(async () => {
  const db = await new Promise((ok, no) => { const q = indexedDB.open('e2e-filler'); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  const rnd = (n) => { const a = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(a.subarray(i, Math.min(n, i + 65536))); return a; };
  let n = 0, bytes = 0;
  for (const size of [1 << 20, 1 << 16, 1 << 12, 1 << 10, 256, 128]) {
    for (let k = 0; k < 4000; k++) {
      const landed = await new Promise((res) => { const tx = db.transaction('s', 'readwrite'); tx.objectStore('s').put(rnd(size), 'k' + Date.now() + '-' + n); tx.oncomplete = () => res(true); tx.onabort = tx.onerror = () => res(false); });
      if (!landed) break;
      n++; bytes += size;
    }
  }
  db.close();
  return { n, bytes };
});
const unfill = () => page.evaluate(() => new Promise((res) => { const d = indexedDB.deleteDatabase('e2e-filler'); d.onsuccess = d.onerror = d.onblocked = () => res(true); }));
const refuse = (on) => page.evaluate((v) => { window.__e2eRefuse = v; }, on);
const failed = (store) => page.evaluate((s) => !!(window[s] && window[s]._lastWriteFailed), store);
/** The warm search index is in the Cache API. */
const hasIndex = () => page.evaluate(async () => { try { const c = await caches.open('vot-search-index'); return !!(await c.match('/__vot/search-index')); } catch (_e) { return false; } });

/** Which needles some votreader record holds (each needle -> how many records). */
const onDisk = (needles) => page.evaluate(async (needles) => {
  const db = await new Promise((ok, no) => { const r = indexedDB.open('votreader'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const hits = {};
  for (const s of db.objectStoreNames) {
    const vals = await new Promise((ok) => { const r = db.transaction(s, 'readonly').objectStore(s).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => ok([]); });
    for (const v of vals) { let j = ''; try { j = JSON.stringify(v); } catch (_e) { /* a blob */ } for (const n of needles) if (n && j.includes(n)) hits[n] = (hits[n] || 0) + 1; }
  }
  db.close();
  return hits;
}, needles);

/** One refused save: the store said so, the reader was told, the words are still on screen. */
async function check(name, store, told, onScreen) {
  let refused = await failed(store);   // a merge store's save waits on its cross-tab lock first
  for (let i = 0; i < 16 && !refused; i++) { await sleep(500); refused = await failed(store); }
  const said = told.some((t) => TOLD.test(t));
  const shown = await onScreen();
  note(`${name}: refused ${refused}, told ${said}, still on screen ${shown}`);
  need(refused, `${name}: the save was not refused, so this run proves nothing about it`);
  if (!said) fails.push(`${name}: the save was refused and the reader was not told`);
  if (!shown) fails.push(`${name}: the save was refused and the words left the screen`);
}

function readdirSafe(d) { try { return readdirSync(d); } catch (_e) { return []; } }

/** A highlight through the selection bar; `just()` runs right before the colour tap. Resolves its id, and what was said after it. */
async function highlight(just = async () => {}) {
  const sel = await page.evaluate(() => {
    const el = [...document.querySelectorAll('[data-hl-key]')].find((x) => !x.closest('[inert]') && (x.textContent || '').trim().length > 30);
    if (!el) return null;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let t = w.nextNode(); while (t && t.nodeValue.trim().length < 20) t = w.nextNode();
    if (!t) return null;
    el.scrollIntoView({ block: 'center' });
    const r = document.createRange(); const a = t.nodeValue.search(/\S/);
    r.setStart(t, a); r.setEnd(t, a + 20);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    return el.getAttribute('data-hl-key');
  });
  need(sel, 'no passage text to select');
  await page.waitForSelector('.sel-toolbar .sel-color-btn', { timeout: 8000 });
  await just();
  await page.evaluate(() => { const b = document.querySelector('.sel-toolbar .sel-color-btn'); b && b.click(); });
  const at = Date.now();
  const told = await watch(4000);
  const gid = await page.evaluate((key) => {
    const host = [...document.querySelectorAll('[data-hl-key]')].find((x) => x.getAttribute('data-hl-key') === key && !x.closest('[inert]'));
    const m = host && host.querySelector('[data-group-id]');
    return m ? m.getAttribute('data-group-id') : null;
  }, sel);
  need(gid, 'W1 the colour tap made no highlight');
  return { gid, at, told };
}

async function main() {
  const served = await serveOwnTree();
  url = served.url; origin = new URL(url).origin;
  const marks = {};
  try {
    if (PART !== 'refused') {
    // ---- 1. a real full quota ------------------------------------------------------------------------------
    await launch(null);
    await openLetter();
    // G1's index: one search builds the warm index (~21 MB, Cache API) and stores it, as a reader's first search does
    await page.evaluate(() => window.VotSearchMini.search('faith', { translation: 'nkjv' }).catch(() => null));
    let indexed = false;
    for (let i = 0; i < 120 && !indexed; i++) { indexed = await hasIndex(); if (!indexed) await sleep(500); }
    need(indexed, 'G1 the search index was never stored, so its giving way cannot be seen');
    // what the search keeps beside its index is still landing: measured too soon, it filled the room itself (CI, 12-24)
    let used = 0;
    for (let i = 0, still = 0; i < 90 && still < 8; i++) {
      const now = (await cdp.send('Storage.getUsageAndQuota', { origin })).usage;
      still = now === used ? still + 1 : 0;
      used = now;
      await sleep(1000);
    }
    await launch(used + 20 * 1024 * 1024);   // the boot's caches grow by a varying few MB; the filler takes the rest
    await openLetter();
    const filled = await fill();
    const q = await cdp.send('Storage.getUsageAndQuota', { origin });
    note(`squeezed: quota ${(q.quota / 1e6).toFixed(1)} MB, used ${(q.usage / 1e6).toFixed(1)} MB, ${filled.n} filler records (${(filled.bytes / 1e6).toFixed(1)} MB)`);
    need(filled.n > 0, 'the filler landed nothing: the profile had no room to start with');

    // W1 a highlight through the selection bar, the moment the quota is full
    const { gid, at: w1At, told: toldW1 } = await highlight(fill);
    marks.W1 = gid;
    await check('W1 highlight (full quota)', 'AnnotationStore', toldW1, async () => !!(await page.$(`[data-group-id="${gid}"]`)));

    // E1 Back up now with the quota full
    await fill();
    const before = readdirSafe(DOWNLOADS).length;
    await page.evaluate(() => { window.__votOpenYourData = true; window.dispatchEvent(new Event('vot-open-your-data')); });
    await sleep(1500);
    // Settings' own Back up now (the banner carries one too, which only opens Your Data)
    const hit = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /^Back up now$/.test((x.textContent || '').trim()) && !x.closest('.sh-banner, .vot-toast, [class*="toast"]') && x.getClientRects().length > 0);
      if (b) b.click();
      return !!b;
    });
    need(hit, 'E1 no Back up now button in Settings');
    const toldE1 = await watch(10000);
    const files = readdirSafe(DOWNLOADS).filter((f) => !f.endsWith('.crdownload')).length - before;
    note(`E1 Back up now with the quota full: ${files} file(s) downloaded; shown: ${JSON.stringify(toldE1)}`);   // the app's own lines, no reader words
    if (files < 1 && !toldE1.some((t) => /could not|couldn|failed|full|space|try again/i.test(t))) fails.push('E1 Back up now with the quota full downloaded nothing and said nothing');
    // The banner offers Back up now to keep the work it says is "still on screen": the file must hold W1's highlight
    // (refused by the full quota), and the toast must not call it missing (before lw-engine-16: "3 recent changes may be
    // missing" - the export read the disk, which never got them).
    if (files >= 1) {
      const f = readdirSafe(DOWNLOADS).filter((x) => !x.endsWith('.crdownload')).map((x) => join(DOWNLOADS, x)).pop();
      const held = readFileSync(f).includes(Buffer.from(gid));
      note(`E1 the backup holds the refused highlight: ${held}`);
      if (!held) fails.push('E1 the backup taken while the disk was full lacks the highlight the disk refused (the work the banner says is on screen)');
    }
    if (toldE1.some((t) => /may be missing/i.test(t))) fails.push('E1 the backup says recent changes may be missing: it was read from the disk, not from what is on screen');

    // ---- G1: the quota stays full and W1's retries are spent: the search index gives way, the highlight lands ----
    // (lw-engine-17) The index comes back from the app's own corpus with no network, so nothing is said about it.
    note(`G1 waiting ${Math.round((w1At + RETRY_SPENT_MS - Date.now()) / 1000)} s for W1's retries to be spent, the quota still full`);
    await sleep(Math.max(0, w1At + RETRY_SPENT_MS - Date.now()));
    let landedG1 = false;
    for (let i = 0; i < 20 && !landedG1; i++) { landedG1 = !(await failed('AnnotationStore')); if (!landedG1) await sleep(500); }
    const indexLeft = await hasIndex();
    const hitG1 = (await onDisk([gid]))[gid] > 0;
    note(`G1 retries spent on a full quota: index dropped ${!indexLeft}, highlight saved ${landedG1}, on disk ${hitG1}`);
    if (indexLeft) fails.push('G1 the disk stayed full past every retry and the search index (rebuilt offline) kept its room');
    if (!hitG1) fails.push('G1 the search index gave way, yet the refused highlight is not on disk');

    }
    if (PART !== 'brim') {
    // ---- 2. the browser refuses the app's database ---------------------------------------------------------
    await launch(null);
    await openLetter();
    const { gid } = await highlight();
    marks.W1 = gid;
    await refuse(true);
    // W2 a note on W1's highlight
    await page.evaluate((g) => {
      const m = [...document.querySelectorAll('[data-group-id]')].filter((x) => x.getAttribute('data-group-id') === g && !x.closest('[inert]'));
      if (!m.length) return;
      m[0].scrollIntoView({ block: 'center' });
      const r = document.createRange(); r.setStartBefore(m[0]); r.setEndAfter(m[m.length - 1]);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }, gid);
    await page.waitForSelector('.sel-toolbar', { timeout: 8000 });
    await sleep(400);
    await clickText(/^Note$/, '.sel-toolbar button');
    await page.waitForSelector('textarea', { timeout: 8000 });
    marks.W2 = MARK + '-note';
    await page.type('textarea', marks.W2);
    await clickText(/^Save$/, '.note-sheet-save, button');
    await check('W2 note', 'NoteStore', await watch(4000), () => page.evaluate((m) => JSON.stringify(window.NoteStore._load()).includes(m), marks.W2));
    // W3 a bookmark, W4 a journal entry, W5 a plan run: through the stores the screens call
    marks.W3 = MARK + '-bkm';
    await page.evaluate((m) => window.BookmarkStore.add({ id: m, hlKey: 'vol1:1:p1', label: m }), marks.W3);
    await check('W3 bookmark', 'BookmarkStore', await watch(3000), () => page.evaluate((m) => !!window.BookmarkStore.get(m), marks.W3));
    marks.W4 = MARK + '-jrn';
    await page.evaluate((m) => window.JournalStore.add({ title: m }), marks.W4);
    await check('W4 journal entry', 'JournalStore', await watch(3000), () => page.evaluate((m) => window.JournalStore.all().some((e) => e.title === m), marks.W4));
    marks.W5 = MARK + '-plan';
    await page.evaluate((m) => window.ReadingPlanStore.put({ id: m, plan: 'nt-90', status: 'running', start: '2026-12-01', segs: [], tracks: [{ items: [{ k: 'matthew:1' }] }] }), marks.W5);
    await check('W5 plan run', 'ReadingPlanStore', await watch(3000), () => page.evaluate((m) => !!window.ReadingPlanStore.get(m), marks.W5));

    // ---- R1: every retry spent, then room --------------------------------------------------------------------
    note(`R1 waiting ${Math.round(RETRY_SPENT_MS / 1000)} s for every retry to be spent`);
    await sleep(RETRY_SPENT_MS);
    const stuck = [];
    for (const s of STORES) if (await failed(s)) stuck.push(s);
    note(`R1 still unsaved after the retries: ${stuck.length} (${stuck.join(', ')})`);
    await unfill();
    await refuse(false);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));   // the reader is back in the app
    await sleep(5000);
    const left = [];
    for (const s of stuck) if (await failed(s)) left.push(s);
    if (left.length) fails.push(`R1 room came back and the reader returned, yet ${left.join(', ')} stayed unsaved (in memory only: lost on close)`);
    const still = (await watch(1500)).filter((t) => TOLD.test(t));
    if (!left.length && still.length) fails.push('R1 every store saved, yet the "could not be saved" line stayed');
    note(`R1 saved on return: ${stuck.length - left.length} of ${stuck.length}`);

    // ---- R2: reload, all on disk -----------------------------------------------------------------------------
    await page.reload({ waitUntil: 'domcontentloaded' });
    await sleep(4000);
    const want = [marks.W1, marks.W2, marks.W3, marks.W4, marks.W5];
    const hits = await onDisk(want);
    const missing = want.filter((m) => !hits[m]);
    if (missing.length) fails.push(`R2 after reload ${missing.length} of ${want.length} saves are not on disk`);
    note(`R2 on disk after reload: ${want.length - missing.length} of ${want.length}`);

    // ---- V1: a second tab opens the database at a newer version ----------------------------------------------
    const v = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('votreader'); r.onsuccess = () => { const n = r.result.version; r.result.close(); ok(n); }; r.onerror = () => ok(0); }));
    const second = await browser.newPage();
    await second.goto(url + 'service-worker.js');
    const upgraded = await second.evaluate((ver) => new Promise((ok) => { const r = indexedDB.open('votreader', ver + 1); r.onupgradeneeded = () => {}; r.onsuccess = () => { r.result.close(); ok(true); }; r.onerror = () => ok(false); r.onblocked = () => ok('blocked'); }), v);
    await second.close();
    await page.bringToFront();
    await page.evaluate((m) => window.BookmarkStore.add({ id: m + '-v', hlKey: 'vol1:1:p1', label: 'v' }), MARK);
    const toldV1 = await watch(4000);
    note(`V1 another tab opened the database at v${v + 1} (${upgraded}): ${toldV1.length} message(s) after the next save`);
    if (!toldV1.some((t) => /newer|update|wasn.t saved|couldn|reload|close the app/i.test(t))) fails.push('V1 another tab upgraded the database and the next save said nothing');

    // ---- C1: the browser closes the database under the page --------------------------------------------------
    await launch(null);   // a fresh session on this profile: this build cannot open the v+1 database (V1 said so)
    await page.evaluate(() => new Promise((res) => { const d = indexedDB.deleteDatabase('votreader'); d.onsuccess = d.onerror = d.onblocked = () => res(true); }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.BookmarkStore, { timeout: 30000 });
    await sleep(3000);
    await cdp.send('Storage.clearDataForOrigin', { origin, storageTypes: 'indexeddb' });
    await sleep(1000);
    await page.evaluate((m) => window.BookmarkStore.add({ id: m + '-c', hlKey: 'vol1:1:p1', label: 'c' }), MARK);
    const toldC1 = await watch(5000);
    note(`C1 after the browser closed the database: ${toldC1.length} message(s)`);
    if (!toldC1.some((t) => /closed|wasn.t saved|couldn|close the app/i.test(t))) fails.push('C1 the browser closed the database and the next save said nothing');

    // ---- C2: with the database closed, Back up now keeps what is on screen (lw-engine-17) --------------------
    // A full phone ends here: the save fails, then the browser force-closes the database, and a restart cannot open
    // it with no room. What is on screen is the library; the banner must offer Back up now, and the file must hold it.
    const offered = await page.evaluate(() => [...document.querySelectorAll('.sh-banner button, .vot-toast button')].map((b) => (b.textContent || '').trim()));
    note(`C2 the closed-database banner and toast offer: ${JSON.stringify(offered)}`);
    if (!offered.some((t) => /back up now|your data/i.test(t))) fails.push('C2 the database is closed and nothing offers Back up now: what is on screen is lost when the app closes');
    const sinceC2 = Date.now();
    await page.evaluate(() => { window.__votOpenYourData = true; window.dispatchEvent(new Event('vot-open-your-data')); });
    await sleep(1500);
    const hitC2 = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /^Back up now$/.test((x.textContent || '').trim()) && !x.closest('.sh-banner, .vot-toast, [class*="toast"]') && x.getClientRects().length > 0);
      if (b) b.click();
      return !!b;
    });
    need(hitC2, 'C2 no Back up now button in Settings');
    const toldC2 = await watch(10000);
    // Same day, same name as E1's file: Chrome replaces it, so a new backup is one written since the tap.
    const newC2 = readdirSafe(DOWNLOADS).filter((x) => !x.endsWith('.crdownload')).map((x) => join(DOWNLOADS, x)).filter((p) => statSync(p).mtimeMs >= sinceC2 - 1000);
    const filesC2 = newC2.length;
    note(`C2 Back up now with the database closed: ${filesC2} file(s); shown: ${JSON.stringify(toldC2)}`);
    if (filesC2 < 1) fails.push('C2 Back up now with the database closed wrote no backup');
    else {
      const f = newC2[0];
      const held = readFileSync(f).includes(Buffer.from(MARK + '-c'));
      note(`C2 the backup holds the bookmark the closed database refused: ${held}`);
      if (!held) fails.push('C2 the backup taken with the database closed lacks the bookmark on screen');
    }
    }
  } catch (e) {
    if (e instanceof Harness) console.log(`[${TAG}] harness: ${e.message}`);
    else console.error(`[${TAG}] harness: ${(e && e.stack) || e}`);
    process.exitCode = 3;
  } finally {
    if (browser) await browser.close().catch(() => {});
    served.server.close();
    try { rmSync(WORK, { recursive: true, force: true }); } catch (_e) { /* Windows may hold the profile a moment */ }
  }
  if (process.exitCode === 3) process.exit(3);
  if (fails.length) { console.log(`[${TAG}] FAIL\n  ` + fails.join('\n  ')); process.exit(1); }
  console.log(`[${TAG}] PASS`);
  process.exit(0);
}

main();
