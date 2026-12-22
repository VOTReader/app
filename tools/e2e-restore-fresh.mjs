/* e2e-restore-fresh — B2: does a backup made by Export restore EXACTLY on a device that has never
   run the app?

   backup.test.js already proves the data plane (export -> wipe -> import -> reload against the real
   stores on a fake IndexedDB). What nothing proved is the path a reader actually takes: Settings ->
   Your Data -> Export in a real browser, the file that lands on disk, then Import on a CLEAN
   profile, the confirm sheet, the completion toast and the reload. This walks that path in
   headless Chrome, twice fresh:

     A  a clean profile. Seeds a multi-store dataset through the app's OWN stores (a note, a
        bookmark, a highlight, a link, a reading position, a journal entry holding an IMAGE and a
        VOICE MEMO), then exports through the UI. The web export takes the Blob-download path
        (window.showSaveFilePicker is removed first, as on every browser without the File System
        Access API), and the file is caught on disk.
     B  another clean profile. Imports that file through the UI (the DOM file-input path), accepts
        the confirm sheet, waits for "Backup restored. Reloading..." and the reload, then compares:
        records per store, the sha256 of both media blobs, the journal entry's links to them, and
        one navigable reference (the bookmark opens its chapter).
     C  the negative control, a third clean profile: the same file cut short by 1 KB. The app must
        refuse it or say the restore was partial. "Backup restored." on a cut file is a FALSE DONE.
     D  Merge (merge-2, 2026-11-28): a fourth clean profile with its OWN records (a highlight, a note, a bookmark, a
        link, a journal entry) merges A's file through the sheet's Merge; every record of both sides must be there
        by id after the reload, then the result sheet's Undo must put the profile back exactly as it was, by id.
     E  Replace, then Undo (lw-data-1, audit data-2): a fifth clean profile with its own records and its own photo
        replaces with A's file; it must then hold the file's records with its photo still on disk, and the result
        sheet's Undo must put back every record and the photo byte for byte.

   Exit 0 = B restored exactly, C did not claim success, D merged both sides and undid it, E replaced and undid it; 1 = a FAIL line names what differed;
   2 = not drivable (a precondition). --keep keeps the downloaded backup; --shots <dir> writes
   screenshots. A CI gate since 2026-09-25 (n7-06, ci.yml): npm run e2e:restore-fresh. */

import http from 'node:http';
import { createHash } from 'node:crypto';
import { resolve, dirname, normalize, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, statSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer';
import { failureReport, installFailureReport } from './e2e-walk-lib.mjs';

installFailureReport('e2e-restore-fresh');

const argv = process.argv.slice(2);
const shotsDir = argv.includes('--shots') ? argv[argv.indexOf('--shots') + 1] : null;
const keep = argv.includes('--keep');

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..', 'app', 'src', 'main', 'assets');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

function startServer() {
  const server = http.createServer((req, res) => {
    let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/' || urlPath === '') urlPath = '/index.html';
    const filePath = normalize(resolve(ASSETS, '.' + urlPath));
    if (!filePath.startsWith(ASSETS) || !existsSync(filePath) || !statSync(filePath).isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(readFileSync(filePath));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));   // an OS port, never a fixed one
}

const server = await startServer();
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
const WORK = mkdtempSync(join(tmpdir(), 'vot-b2-'));
const failures = [];
const fail = (m) => { failures.push(m); console.log('FAIL ' + m); };
const note = (m) => console.log('  ' + m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
let exitCode = 0;
class Precondition extends Error {}
const need = (ok, what) => { if (!ok) throw new Precondition(what); };

const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
console.log(`browser ${await browser.version()}  work ${WORK}`);

/** A clean profile (its own storage, service worker and downloads), booted past the welcome. */
async function freshProfile(tag, { downloads } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`${tag}: ${e && e.message ? e.message : String(e)}`));
  // No File System Access API: the export takes the Blob download and the import the DOM file
  // input - the path every browser without it (all of WebKit) takes by default.
  await page.evaluateOnNewDocument(() => {
    try { window.showSaveFilePicker = undefined; } catch (_e) { /* read-only: the offer escape still reaches the Blob sink */ }
    try { window.showOpenFilePicker = undefined; } catch (_e) { /* ditto: the DOM input */ }
  });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    if (/github\.com\/VOTReader\/votreader-assets|\.mp3(\?|$)/.test(r.url())) r.respond({ status: 404, body: '' });
    else r.continue();
  });
  if (downloads) {
    const cdp = await page.createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads, browserContextId: ctx.id, eventsEnabled: true });
  }
  await page.goto(BASE, { waitUntil: 'load' });
  await booted(page);
  // The first-run About pages (then Letter 1), clicked through until Home shows. One click each right after
  // boot missed when About rendered a beat late (the answers lane: 1 run in 3 locally), and
  // the profile stayed on About page 1 - which hides the Settings gear.
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (await onHome(page)) break;
    // First run's Begin Reading opens Volume One, Letter 1 (n114, 52553a0c7); its Home button, or the Read tab
    // wherever the bar shows (the three tabs, 2026-11-10), brings the walk to Home.
    if (!(await clickIf(page, 'Continue')) && !(await clickIf(page, 'Begin Reading')) && !(await openTab(page, 'Read')) && !(await clickIf(page, 'Home'))) await sleep(250);
  }
  need(await onHome(page), `${tag}: never reached Home past the first-run pages`);
  await hydrated(page);
  // The tour offer over Home on a first visit can also arrive a beat late.
  for (let i = 0; i < 8 && !(await clickIf(page, 'Maybe later')); i++) await sleep(250);
  return { ctx, page, errors };
}

/** Home is the Read tab's root (.home-root, the three-tab layout of 2026-11-10); it no longer carries the old tiles' eyebrows. */
const onHome = (page) => page.evaluate(() => !!document.querySelector('.home-root'));
/** Tap a bottom tab (.tabbar-tab) by its label; false when the bar is not up on this screen. */
async function openTab(page, label) {
  const hit = await page.evaluate((label) => {
    const t = [...document.querySelectorAll('.tabbar-tab')].find((b) => (b.textContent || '').trim() === label);
    if (t) /** @type {HTMLElement} */ (t).click();
    return !!t;
  }, label);
  if (hit) await sleep(450);
  return hit;
}

const booted = (page) => page.waitForFunction(() => document.querySelector('#root') && document.querySelector('#root').children.length > 0, { timeout: 30000 });
/** Every IDB-backed store loaded (HydrationGate's own condition) and the stores reachable. */
const hydrated = (page) => page.waitForFunction(() => typeof window.hasAnyPendingStores === 'function' && !window.hasAnyPendingStores()
  && typeof window.JournalMediaStore !== 'undefined', { timeout: 30000 });

/** Click the first button whose aria-label or text starts with `label`; false when there is none. */
async function clickIf(page, label) {
  const hit = await page.evaluate((label) => {
    const b = [...document.querySelectorAll('button,[role=button]')]
      .find((el) => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').startsWith(label));
    if (b) /** @type {HTMLElement} */ (b).click();
    return !!b;
  }, label);
  if (hit) await sleep(450);
  return hit;
}
async function click(page, label) { need(await clickIf(page, label), `no control labelled ${JSON.stringify(label)}`); }

/** Settings -> Your Data, open. */
async function openYourData(page) {
  // Settings is the last row of Quick settings, which the gear in the top bar of every screen with a bar opens
  // (GEAR1, 2026-11-12). Where a screen has no gear, the walk goes to Home by the Read tab first.
  if (!(await page.evaluate(() => !!document.querySelector('[aria-label="Quick settings"]')))) await openTab(page, 'Read');
  const via = await page.evaluate(async () => {
    const gear = document.querySelector('[aria-label="Quick settings"]');
    if (!gear) return null;
    /** @type {HTMLElement} */ (gear).click();
    await new Promise((r) => setTimeout(r, 120));
    const row = [...document.querySelectorAll('.quick-settings-sheet [role="menuitem"]')].find((b) => b.textContent.trim() === 'Settings');
    if (!row) return null;
    /** @type {HTMLElement} */ (row).click();
    return 'gear';
  });
  need(via, 'no Settings gear on this screen');
  const found = await page.waitForSelector('section[data-settings-group="data"] .settings-group-head', { timeout: 10000 }).then(() => true, () => false);
  if (!found && shotsDir) await page.screenshot({ path: join(shotsDir, 'b2-no-your-data.png') });
  need(found, `Settings opened (via ${via}) but it has no "Your Data" group`);
  const open = await page.$eval('section[data-settings-group="data"] .settings-group-head', (b) => b.getAttribute('aria-expanded') === 'true');
  if (!open) await page.click('section[data-settings-group="data"] .settings-group-head');
  await page.waitForSelector('section[data-settings-group="data"] .settings-group-body', { timeout: 5000 });
}

/** Library tab -> Bookmarks tile -> the seeded bookmark (Home's own Bookmarks shortcut went with the home trim, and the Library is a tab since the three-tab layout, 2026-11-10). Returns the text the reading view then shows ('' when
 *  the row was missing). A reader's route, so the app records the reading position itself. */
async function openSeededBookmark(page) {
  // From a reader the bar is hidden: its Home button (or the Read tab) comes first, then the Library tab.
  if (!(await openTab(page, 'Library'))) {
    await page.evaluate(() => { const h = document.querySelector('[aria-label="Home"]'); if (h) /** @type {HTMLElement} */ (h).click(); });
    await sleep(700);
    need(await openTab(page, 'Library'), 'no Library tab on Home');
  }
  need(await clickIf(page, 'Bookmarks'), 'no Bookmarks tile in the Library');
  const listed = await page.waitForFunction(() => [...document.querySelectorAll('.bkm-row')].some((r) => /B2 bookmark/.test(r.textContent || '')), { timeout: 8000 }).then(() => true, () => false);
  if (!listed) return '';
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('.bkm-row')].find((r) => /B2 bookmark/.test(r.textContent || ''));
    const go = row && row.querySelector('.ui-row-main');
    if (go) /** @type {HTMLElement} */ (go).click();
  });
  await page.waitForFunction(() => /In the beginning/i.test((document.querySelector('.screen-layout') || document.body).textContent || ''), { timeout: 10000 }).catch(() => null);
  await sleep(1200);   // the reading position commits on landing; let the persist debounce write it
  return page.evaluate(() => (document.querySelector('.screen-layout') || document.body).textContent.replace(/\s+/g, ' ').slice(0, 600));
}

/** The newest toast text, or ''. */
const toastText = (page) => page.evaluate(() => {
  const t = [...document.querySelectorAll('.vot-toast')].pop();
  return t ? t.textContent.trim().replace(/\s+/g, ' ') : '';
});
async function waitToast(page, re, ms) {
  const t0 = Date.now();
  let last = '';
  while (Date.now() - t0 < ms) {
    last = await toastText(page).catch(() => last);
    if (re.test(last)) return last;
    await sleep(100);
  }
  return null;
}

/** What this profile holds, read through the app's own stores. */
function snapshot(page) {
  return page.evaluate(async () => {
    const W = /** @type {any} */ (window);
    const hex = async (blob) => {
      const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
      return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
    };
    const journal = W.JournalStore.all().filter((e) => e.title === 'B2 restore proof');
    const media = {};
    for (const id of await W.JournalMediaStore.allIds()) {
      const rec = await W.JournalMediaStore.get(id);
      media[id] = rec && rec.blob ? { type: rec.type, mime: rec.mime, size: rec.blob.size, sha256: await hex(rec.blob) } : null;
    }
    const state = W.StateStore.get ? W.StateStore.get() : null;
    return {
      notes: Object.keys(W.NoteStore.all()).length,
      bookmarks: W.BookmarkStore.all().map((b) => ({ id: b.id, hlKey: b.hlKey, label: b.label })),
      annotations: Object.fromEntries(Object.entries(W.AnnotationStore.all()).map(([k, v]) => [k, v.length])),
      links: W.LinkStore.all().length,
      journal: journal.map((e) => ({ id: e.id, blocks: e.blocks.map((b) => b.type + (b.mediaId ? ':' + b.mediaId : '')) })),
      lastReadChapters: state && state.lastReadChapters ? state.lastReadChapters : null,
      media,
    };
  });
}

let backupPath = null;
try {
  // ── A: a clean profile, a synthetic multi-store dataset, Export through the UI ──
  const dl = join(WORK, 'downloads');
  mkdirSync(dl, { recursive: true });
  const A = await freshProfile('A', { downloads: dl });
  const seeded = await A.page.evaluate(async () => {
    const W = /** @type {any} */ (window);
    // A 64x64 PNG from a canvas and a quarter-second 440 Hz WAV: real media, generated here.
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const c2 = canvas.getContext('2d');
    c2.fillStyle = '#c9a227'; c2.fillRect(0, 0, 64, 64);
    c2.fillStyle = '#101010'; c2.fillRect(8, 8, 24, 24);
    const png = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    const sr = 8000; const n = 2000;
    const buf = new ArrayBuffer(44 + n * 2); const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(2 * Math.PI * 440 * i / sr) * 12000), true);
    const wav = new Blob([buf], { type: 'audio/wav' });

    const imageId = await W.JournalMediaStore.put({ type: 'image', blob: png, width: 64, height: 64 });
    const audioId = await W.JournalMediaStore.put({ type: 'audio', blob: wav, duration: 0.25 });
    W.JournalStore.add({
      title: 'B2 restore proof',
      blocks: [
        { id: 'b2-p', type: 'p', text: 'A journal entry that has to survive a fresh-device restore.' },
        { id: 'b2-img', type: 'image', mediaId: imageId, caption: 'generated 64x64' },
        { id: 'b2-aud', type: 'audio', mediaId: audioId, duration: 0.25 },
      ],
    });
    const now = Date.now();
    W.AnnotationStore.add('bible:genesis:1:1', { id: 'b2-hl', groupId: 'b2-hl', kind: 'highlight', color: 'yellow', start: 0, end: 12, text: 'In the begin', created: now, updated: now });
    W.AnnotationStore.add('bible:genesis:1:3', { id: 'b2-note', groupId: 'b2-note', kind: 'note', color: 'yellow', start: 0, end: 8, text: 'Then God', created: now, updated: now });
    W.NoteStore.set('b2-note', { body: 'Light first.', keys: ['bible:genesis:1:3'] });
    W.BookmarkStore.add({ id: 'b2-bkm', hlKey: 'bible:genesis:1:1', label: 'B2 bookmark', thought: 'restore me', created: now, updated: now });
    W.LinkStore.add({ id: 'b2-lnk', source: { key: 'bible:genesis:1:1', start: 0, end: 12, text: 'In the begin' }, target: { key: 'bible:john:1:1', start: 0, end: 12, text: 'In the begin' }, created: now });
    const stores = ['JournalStore', 'AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore', 'StateStore'];
    await Promise.all(stores.map((s) => W[s] && W[s].whenSaved ? W[s].whenSaved() : null));
    return { imageId, audioId };
  });
  // A reading position: open the bookmark's chapter the way a reader would, so vot-state records it.
  const inA = await openSeededBookmark(A.page);
  need(/Genesis/i.test(inA) && /In the beginning/i.test(inA), `A: the seeded bookmark did not open Genesis 1: ${inA.slice(0, 160)}`);
  const before = await snapshot(A.page);
  need(before.lastReadChapters && Object.keys(before.lastReadChapters).length > 0, `A: opening Genesis 1 recorded no reading position: ${JSON.stringify(before.lastReadChapters)}`);
  need(before.journal.length === 1 && Object.keys(before.media).length === 2, `seed did not land: ${JSON.stringify(before)}`);
  note(`A seeded: journal 1 (image ${seeded.imageId}, audio ${seeded.audioId}), bookmarks ${before.bookmarks.length}, notes ${before.notes}, links ${before.links}, annotation keys ${Object.keys(before.annotations).length}`);
  note(`A reading position (recorded by opening the bookmark): ${JSON.stringify(before.lastReadChapters)}`);

  await openYourData(A.page);
  await click(A.page, 'Back up now');
  const exported = await waitToast(A.page, /saved|exported|backup/i, 30000);
  note(`A export toast: ${JSON.stringify(exported)}`);
  // The Blob download lands in `dl`; wait for a complete file (no .crdownload).
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    const done = readdirSync(dl).filter((f) => !f.endsWith('.crdownload'));
    if (done.length) { backupPath = join(dl, done[0]); break; }
    await sleep(200);
  }
  need(backupPath, 'no backup file was downloaded');
  // rel17: Chrome on Windows renames the download first and writes its Zone.Identifier
  // (Mark-of-the-Web) after; that write moves the mtime, and a File B picked before it throws
  // NotReadableError on every read (the app then said 'could not be read'). Hand B a settled
  // file: the mark is on (win32, when Chrome writes one) and the mtime has held for 500 ms.
  {
    const tSettle = Date.now();
    let last = statSync(backupPath).mtimeMs, since = Date.now(), marked = process.platform !== 'win32';
    while (Date.now() - tSettle < 10000) {
      await sleep(50);
      if (!marked) marked = existsSync(backupPath + ':Zone.Identifier');
      const m = statSync(backupPath).mtimeMs;
      if (m !== last) { last = m; since = Date.now(); }
      if (marked && Date.now() - since >= 500) break;
    }
    note(`download settled in ${Date.now() - tSettle} ms${process.platform === 'win32' ? (marked ? ' (Zone.Identifier on)' : ' (no Zone.Identifier after 10 s)') : ''}`);
  }
  const bytes = readFileSync(backupPath);
  note(`backup ${backupPath.split(/[\\/]/).pop()} ${bytes.length} B sha256 ${sha256(bytes).slice(0, 16)}...`);
  if (shotsDir) await A.page.screenshot({ path: join(shotsDir, 'b2-A-exported.png') });
  await A.ctx.close();

  // ── B: another clean profile, Import through the UI, compare ──
  const B = await freshProfile('B');
  // A beside failure names its error: the app's backupWarn lines (name + message) from B.
  B.page.on('console', async (m) => { if (m.type() !== 'warning' && m.type() !== 'error') return; let det; try { det = (await Promise.all(m.args().map((h) => h.evaluate((e) => (e && typeof e.name === 'string' && 'message' in e ? e.name + ': ' + e.message : typeof e === 'string' ? e : JSON.stringify(e)))))).join(' | '); } catch (_e) { det = m.text(); } console.log('  [B console ' + m.type() + '] ' + det); });
  await openYourData(B.page);
  const [chooser] = await Promise.all([B.page.waitForFileChooser({ timeout: 10000 }), click(B.page, 'Restore from a backup')]);
  await chooser.accept([backupPath]);
  try {
    // ORDER-merge (11-28): the sheet asks Merge or Replace first; this walk restores, so Replace, then today's confirm.
    await B.page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Replace'), { timeout: 15000 });
    await click(B.page, 'Replace');
    await B.page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Replace what is here'), { timeout: 15000 });
  } catch (e) {
    // Beside-run timeouts here (rel11, rel15, rel16) never said which sub-step was lost: print what the page shows.
    const seen = await B.page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      return {
        fileInputs: [...document.querySelectorAll('input[type=file]')].map((i) => ({ accept: i.accept, files: [...(i.files || [])].map((f) => `${f.name} ${f.size} B`) })),
        sheets: [...document.querySelectorAll('[role=dialog], [role=alertdialog], .ui-sheet')].filter(vis).map(txt),
        toasts: [...document.querySelectorAll('.vot-toast, [role=status], [role=alert]')].filter(vis).map(txt).filter(Boolean),
        buttons: [...document.querySelectorAll('button')].filter(vis).map(txt).filter(Boolean).slice(0, 30),
        heading: txt(document.querySelector('h1, h2') || document.body).slice(0, 60),
      };
    }).catch((err) => ({ evaluateFailed: String(err && err.message || err) }));
    console.log('[e2e-restore-fresh] no "Replace what is here" after the file was chosen; the page shows: ' + JSON.stringify(seen));
    if (shotsDir) await B.page.screenshot({ path: join(shotsDir, 'b2-B-timeout.png') }).catch(() => {});
    throw e;
  }
  if (shotsDir) await B.page.screenshot({ path: join(shotsDir, 'b2-B-confirm.png') });
  const reloaded = B.page.waitForNavigation({ waitUntil: 'load', timeout: 30000 });
  await click(B.page, 'Replace what is here');
  const doneToast = await waitToast(B.page, /Backup restored|not all of it|did not finish|couldn.t/i, 30000);
  note(`B import toast: ${JSON.stringify(doneToast)}`);
  if (!/^Backup restored\. Reloading/.test(doneToast || '')) fail(`B: the import did not report a clean restore: ${JSON.stringify(doneToast)}`);
  await reloaded;
  await booted(B.page);
  await hydrated(B.page);
  await clickIf(B.page, 'Maybe later');
  // lw-data-1: a Replace leaves "Backup restored" with Undo for the next boot; B reads it and keeps the restore (Done).
  const sheetB = await B.page.waitForSelector('#merge-result-sheet', { timeout: 30000 }).then(() => true, () => false);
  if (!sheetB) fail('B: no "Backup restored" sheet after the Replace');
  else {
    const wordsB = await B.page.$eval('#merge-result-sheet', (el) => el.innerText.replace(/\s+/g, ' ').trim().slice(0, 300));
    note(`B result: ${JSON.stringify(wordsB)}`);
    if (!/Backup restored/.test(wordsB) || !/\bUndo\b/.test(wordsB)) fail(`B: the result sheet does not say "Backup restored" with Undo: ${JSON.stringify(wordsB)}`);
    if (shotsDir) await B.page.screenshot({ path: join(shotsDir, 'b2-B-result.png') });
    await B.page.evaluate(() => { const b = [...document.querySelectorAll('#merge-result-sheet button')].find((x) => x.textContent.trim() === 'Done'); if (b) b.click(); });
    await B.page.waitForFunction(() => !document.querySelector('#merge-result-sheet'), { timeout: 10000 }).catch(() => fail('B: Done did not close the result sheet'));
  }
  const after = await snapshot(B.page);

  const same = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`B ${what} differs: exported ${JSON.stringify(a)} restored ${JSON.stringify(b)}`); else note(`B ${what}: equal`); };
  same('bookmarks', before.bookmarks, after.bookmarks);
  same('notes', before.notes, after.notes);
  same('annotations per key', before.annotations, after.annotations);
  same('links', before.links, after.links);
  same('journal entry + its media links', before.journal, after.journal);
  same('media (type, mime, size, sha256)', before.media, after.media);
  same('reading positions', before.lastReadChapters, after.lastReadChapters);

  // One navigable reference: the restored bookmark opens its chapter, by the reader's route.
  const inB = await openSeededBookmark(B.page);
  if (!inB) fail('B: the restored bookmark is not listed on the Bookmarks screen');
  else if (!/Genesis/i.test(inB) || !/In the beginning/i.test(inB)) fail(`B: the restored bookmark did not open Genesis 1: ${inB.slice(0, 160)}`);
  else note('B bookmark: listed, and opens Genesis 1');
  if (shotsDir) await B.page.screenshot({ path: join(shotsDir, 'b2-B-restored.png') });
  if (B.errors.length) note(`B page errors: ${B.errors.join(' | ')}`);
  await B.ctx.close();

  // ── C: the negative control, the same file cut short by 1 KB ──
  const cut = join(WORK, 'cut.votbak');
  writeFileSync(cut, bytes.subarray(0, Math.max(0, bytes.length - 1024)));
  const C = await freshProfile('C');
  await openYourData(C.page);
  const [chooserC] = await Promise.all([C.page.waitForFileChooser({ timeout: 10000 }), click(C.page, 'Restore from a backup')]);
  await chooserC.accept([cut]);
  const replaceShown = await C.page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Replace'), { timeout: 8000 }).then(() => true, () => false);
  if (replaceShown) await click(C.page, 'Replace');   // ORDER-merge: Replace first, then today's confirm
  const confirmShown = replaceShown && await C.page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Replace what is here'), { timeout: 8000 }).then(() => true, () => false);
  let cToast;
  if (confirmShown) {
    await click(C.page, 'Replace what is here');
    cToast = await waitToast(C.page, /Backup restored|not all of it|did not finish|couldn.t|damaged|cut short|isn.t a/i, 20000);
  } else {
    cToast = await toastText(C.page);
  }
  note(`C (cut by 1 KB): confirm ${confirmShown ? 'shown' : 'refused before it'}; toast ${JSON.stringify(cToast)}`);
  if (/^Backup restored\. Reloading/.test(cToast || '')) fail('C: a backup cut short by 1 KB reported "Backup restored." - a FALSE DONE');
  if (shotsDir) await C.page.screenshot({ path: join(shotsDir, 'b2-C-cut.png') });
  await C.ctx.close();

  // ── D: Merge (merge-2, hub 11-28): a profile that holds its own records merges A's file; both sides' records are
  //    there by id; then Undo puts the profile back as it was. The real path, not an injected result. ──
  const D = await freshProfile('D');
  D.page.on('console', (m) => { if (m.type() === 'error' || /\[merge\]/.test(m.text())) console.log('  [D console ' + m.type() + '] ' + m.text().slice(0, 300)); });
  await D.page.evaluate(async () => {
    const W = /** @type {any} */ (window);
    const now = Date.now();
    W.AnnotationStore.add('bible:psalms:23:1', { id: 'd-hl', groupId: 'd-hl', kind: 'highlight', color: 'green', start: 0, end: 9, text: 'The LORD', created: now, updated: now });
    W.AnnotationStore.add('bible:john:3:16', { id: 'd-note', groupId: 'd-note', kind: 'note', color: 'blue', start: 0, end: 7, text: 'For God', created: now, updated: now });
    W.NoteStore.set('d-note', { body: 'This phone’s own note.', keys: ['bible:john:3:16'] });
    W.BookmarkStore.add({ id: 'd-bkm', hlKey: 'bible:psalms:23:1', label: 'D bookmark', thought: 'kept through the merge', created: now, updated: now });
    W.LinkStore.add({ id: 'd-lnk', source: { key: 'bible:psalms:23:1', start: 0, end: 9, text: 'The LORD' }, target: { key: 'bible:john:10:11', start: 0, end: 5, text: 'I am ' }, created: now });
    W.JournalStore.add({ title: 'D phone entry', blocks: [{ id: 'd-p', type: 'p', text: 'Written on this phone before the merge.' }] });
    await Promise.all(['JournalStore', 'AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore'].map((s) => W[s] && W[s].whenSaved ? W[s].whenSaved() : null));
  });
  /** Every record id this profile holds, per kind, read through the app's own stores. */
  const idsOf = (page) => page.evaluate(async () => {
    const W = /** @type {any} */ (window);
    const sort = (a) => [...new Set(a)].sort();
    return {
      highlights: sort(Object.values(W.AnnotationStore.all()).flat().map((s) => s.groupId || s.id)),
      notes: sort(Object.keys(W.NoteStore.all())),
      bookmarks: sort(W.BookmarkStore.all().map((b) => b.id)),
      links: sort(W.LinkStore.all().map((l) => l.id)),
      journal: sort(W.JournalStore.all().map((e) => e.title)),
      media: sort(await W.JournalMediaStore.allIds()),
    };
  });
  const phoneD = await idsOf(D.page);
  note(`D phone: ${JSON.stringify(phoneD)}`);
  await openYourData(D.page);
  const [chooserD] = await Promise.all([D.page.waitForFileChooser({ timeout: 10000 }), click(D.page, 'Restore from a backup')]);
  await chooserD.accept([backupPath]);
  need(await D.page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Add what is missing'), { timeout: 15000 }).then(() => true, () => false), 'D: no Merge on the restore sheet');
  const mergedNav = D.page.waitForNavigation({ waitUntil: 'load', timeout: 60000 });
  await click(D.page, 'Add what is missing');
  await mergedNav;
  await booted(D.page);
  await hydrated(D.page);
  const sheetD = await D.page.waitForSelector('#merge-result-sheet', { timeout: 30000 }).then(() => true, () => false);
  if (!sheetD) fail('D: no "Backup merged" sheet after the merge');
  else note(`D result: ${JSON.stringify(await D.page.$eval('#merge-result-sheet', (el) => el.innerText.replace(/\s+/g, ' ').trim().slice(0, 300)))}`);
  if (shotsDir) await D.page.screenshot({ path: join(shotsDir, 'b2-D-merged.png') });
  const mergedD = await idsOf(D.page);
  const fileIds = { highlights: ['b2-hl', 'b2-note'], notes: ['b2-note'], bookmarks: ['b2-bkm'], links: ['b2-lnk'], journal: ['B2 restore proof'], media: Object.keys(before.media) };
  for (const k of Object.keys(phoneD)) {
    const lostPhone = phoneD[k].filter((i) => !mergedD[k].includes(i));
    const lostFile = fileIds[k].filter((i) => !mergedD[k].includes(i));
    if (lostPhone.length) fail(`D merge: this phone's ${k} missing after the merge: ${lostPhone.join(', ')}`);
    if (lostFile.length) fail(`D merge: the file's ${k} missing after the merge: ${lostFile.join(', ')}`);
    if (!lostPhone.length && !lostFile.length) note(`D merge ${k}: both sides there (${mergedD[k].length})`);
  }
  // Undo: the profile goes back to what it held before the merge.
  const undoneNav = D.page.waitForNavigation({ waitUntil: 'load', timeout: 60000 });
  await D.page.evaluate(() => { const b = [...document.querySelectorAll('#merge-result-sheet button')].find((x) => x.textContent.trim() === 'Undo'); if (b) b.click(); });
  const undoneOk = await undoneNav.then(() => true, () => false);
  if (!undoneOk) fail(`D: Undo did not reload within 60 s (toast ${JSON.stringify(await toastText(D.page).catch(() => ''))})`);
  else {
    await booted(D.page);
    await hydrated(D.page);
    const undoneD = await idsOf(D.page);
    if (JSON.stringify(undoneD) !== JSON.stringify(phoneD)) fail(`D Undo: the profile is not as before the merge: before ${JSON.stringify(phoneD)} after ${JSON.stringify(undoneD)}`);
    else note('D Undo: every kind as before the merge, by id');
    const undoneToast = await waitToast(D.page, /^Undone/, 8000);
    note(`D Undo toast: ${JSON.stringify(undoneToast)}`);
  }
  if (D.errors.length) note(`D page errors: ${D.errors.join(' | ')}`);
  await D.ctx.close();

  // ── E: Replace, then Undo (lw-data-1, audit data-2): a profile with its own records AND its own photo replaces
  //    with A's file. After the Replace the profile holds the file's records; Undo puts back every record and the
  //    photo, byte for byte. The real path: the sheet's Replace, today's confirm, the result sheet's Undo. ──
  const E = await freshProfile('E');
  E.page.on('console', (m) => { if (m.type() === 'error' || /\[merge\]|replace/.test(m.text())) console.log('  [E console ' + m.type() + '] ' + m.text().slice(0, 300)); });
  await E.page.evaluate(async () => {
    const W = /** @type {any} */ (window);
    const now = Date.now();
    W.AnnotationStore.add('bible:psalms:23:1', { id: 'e-hl', groupId: 'e-hl', kind: 'highlight', color: 'green', start: 0, end: 9, text: 'The LORD', created: now, updated: now });
    W.BookmarkStore.add({ id: 'e-bkm', hlKey: 'bible:psalms:23:1', label: 'E bookmark', created: now, updated: now });
    const photo = await W.JournalMediaStore.put({ type: 'image', blob: new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4, 5])], { type: 'image/png' }), width: 1, height: 1 });
    W.JournalStore.add({ title: 'E phone entry', blocks: [{ id: 'e-p', type: 'p', text: 'Written on this phone before the restore.' }, { id: 'e-img', type: 'image', mediaId: photo }] });
    await Promise.all(['JournalStore', 'AnnotationStore', 'BookmarkStore'].map((s) => W[s] && W[s].whenSaved ? W[s].whenSaved() : null));
  });
  /** idsOf plus each photo's sha256: Undo must put back the bytes, not only the ids. */
  const deepOf = async (page) => ({ ...(await idsOf(page)), bytes: await page.evaluate(async () => {
    const W = /** @type {any} */ (window);
    const out = {};
    for (const id of (await W.JournalMediaStore.allIds()).sort()) {
      const r = await W.JournalMediaStore.get(id);
      out[id] = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await r.blob.arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return out;
  }) });
  const phoneE = await deepOf(E.page);
  note(`E phone: ${JSON.stringify({ ...phoneE, bytes: Object.keys(phoneE.bytes).length + ' photo(s)' })}`);
  need(phoneE.media.length === 1 && phoneE.journal.length === 1, `E: seed did not land: ${JSON.stringify(phoneE)}`);
  await openYourData(E.page);
  const [chooserE] = await Promise.all([E.page.waitForFileChooser({ timeout: 10000 }), click(E.page, 'Restore from a backup')]);
  await chooserE.accept([backupPath]);
  need(await E.page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Replace'), { timeout: 15000 }).then(() => true, () => false), 'E: no Replace on the restore sheet');
  await click(E.page, 'Replace');
  need(await E.page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Replace what is here'), { timeout: 15000 }).then(() => true, () => false), 'E: no Replace what is here');
  const confirmWords = await E.page.evaluate(() => (document.querySelector('#settings-import-confirm') || document.body).innerText.replace(/\s+/g, ' '));
  if (!/You can undo it for a day/.test(confirmWords)) fail('E: the Replace confirm does not say it can be undone');
  const replacedNav = E.page.waitForNavigation({ waitUntil: 'load', timeout: 60000 });
  await click(E.page, 'Replace what is here');
  await replacedNav;
  await booted(E.page);
  await hydrated(E.page);
  await clickIf(E.page, 'Maybe later');
  const sheetE = await E.page.waitForSelector('#merge-result-sheet', { timeout: 30000 }).then(() => true, () => false);
  if (!sheetE) fail('E: no "Backup restored" sheet after the Replace');
  else note(`E result: ${JSON.stringify(await E.page.$eval('#merge-result-sheet', (el) => el.innerText.replace(/\s+/g, ' ').trim().slice(0, 300)))}`);
  if (shotsDir) await E.page.screenshot({ path: join(shotsDir, 'b2-E-replaced.png') });
  const replacedE = await deepOf(E.page);
  for (const k of ['highlights', 'notes', 'bookmarks', 'links', 'journal']) {
    if (JSON.stringify(replacedE[k]) !== JSON.stringify(fileIds[k].slice().sort())) fail(`E Replace: ${k} is not the file's: ${JSON.stringify(replacedE[k])} (file ${JSON.stringify(fileIds[k])})`);
  }
  const keptPhoto = phoneE.media.filter((id) => replacedE.media.includes(id));
  if (keptPhoto.length !== phoneE.media.length) fail(`E Replace: the phone's own photo was deleted, so Undo cannot bring it back (${JSON.stringify(replacedE.media)})`);
  else note(`E Replace: the file's records stand; the phone's photo is kept for Undo (${keptPhoto.join(', ')})`);
  const undoneNavE = E.page.waitForNavigation({ waitUntil: 'load', timeout: 60000 });
  await E.page.evaluate(() => { const b = [...document.querySelectorAll('#merge-result-sheet button')].find((x) => x.textContent.trim() === 'Undo'); if (b) b.click(); });
  const undoneOkE = await undoneNavE.then(() => true, () => false);
  if (!undoneOkE) fail(`E: Undo did not reload within 60 s (toast ${JSON.stringify(await toastText(E.page).catch(() => ''))})`);
  else {
    await booted(E.page);
    await hydrated(E.page);
    const undoneE = await deepOf(E.page);
    if (JSON.stringify(undoneE) !== JSON.stringify(phoneE)) fail(`E Undo: the profile is not as before the Replace: before ${JSON.stringify(phoneE)} after ${JSON.stringify(undoneE)}`);
    else note('E Undo: every kind as before the Replace, by id, and the photo byte for byte');
    const undoneToastE = await waitToast(E.page, /^Undone/, 8000);
    if (!undoneToastE) fail('E: no "Restore undone" toast after the Undo');
    note(`E Undo toast: ${JSON.stringify(undoneToastE)}`);
    if (shotsDir) await E.page.screenshot({ path: join(shotsDir, 'b2-E-undone.png') });
  }
  if (E.errors.length) note(`E page errors: ${E.errors.join(' | ')}`);
  await E.ctx.close();
} catch (e) {
  if (e instanceof Precondition) { console.log('NOT DRIVABLE: ' + e.message); exitCode = 2; }
  else { console.log('ERROR ' + failureReport(e, 'e2e-restore-fresh') + '\n' + (e && e.stack ? e.stack : e)); exitCode = 2; }
} finally {
  await browser.close();
  server.close();
  // Only ever the mkdtemp directory this run made under the OS temp dir.
  if (!keep && WORK.startsWith(tmpdir()) && /vot-b2-[^\\/]+$/.test(WORK)) {
    try { rmSync(WORK, { recursive: true, force: true }); } catch (_e) { /* a temp dir; the OS cleans it */ }
  }
  else console.log(`kept ${WORK}`);
}
if (exitCode === 0 && failures.length) exitCode = 1;
console.log(exitCode === 0 ? 'PASS restore-fresh: B restored exactly; C did not claim success; D merged both sides and Undo put it back; E replaced and Undo put it back' : `exit ${exitCode} (${failures.length} FAIL)`);
process.exit(exitCode);
