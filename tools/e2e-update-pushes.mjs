#!/usr/bin/env node
/* e2e-update-pushes: a new build takes over the moment it has installed, whatever the reader is doing (Corbin
 * 2026-11-20: "Make sure updates are actually pushing ... there's no reason users should be outdated", and of a
 * build that would wait for a reader mid-session or for a recording: "neither of those should make the update
 * wait. Clearly we're having issues pushing updates.").
 *
 *   node tools/e2e-update-pushes.mjs
 *
 * Until that day this file was e2e-update-waits (up1, 2026-10-23): a new build waited for the next open or for 10+
 * minutes away, so every open ran the build the PREVIOUS open had downloaded.
 *
 * Serves its own committed tree on an ephemeral port with the real service worker, boots until the page is
 * CONTROLLED, then publishes a new build the way a deploy does (service-worker.js served with a bumped
 * CACHE_VERSION; the assets and their integrity map as committed, so the install verifies) and asks the
 * registration to update. In arms 1 to 4 the page must reload onto the build just published (a marker set on
 * window is gone, the new worker controls the page, nothing is left waiting); arms 5 and 6 are the one thing that
 * still holds a RELOAD, a note being typed (update-hold.js), which never holds the takeover:
 *
 *   1  MID-READ. The reader is partway down a letter, has touched the page, and its clock says three hours have
 *      passed. After the reload they are on the same letter at the same place (Corbin 2026-09-10: "land reader back
 *      exactly where they were before the update").
 *   2  LISTENING. The media session reads 'playing'.
 *   3  OUT OF SIGHT. The page is hidden.
 *   4  THE SECOND DOOR. The published worker does not skip waiting by itself (what a build of the up1 weeks did,
 *      and what a failed skipWaiting leaves): the page sees it installed and asks, and it takes over.
 *   5  TWO TABS, ONE HOLDING A NOTE. The free tab reloads at once. The tab with the note open keeps its document,
 *      is already under the new worker and knows it (the takeover flag); when the note is saved it reloads.
 *   6  A HELD PAGE ASKS FOR A LAZY CORPUS. Bundle names carry no hash, so after the takeover every lazy byte would
 *      be the NEW build's inside a page still running the OLD one. The loader refuses and reloads the page instead
 *      (index.html, service-worker-1); the words of the note are kept by note-draft.js, not by this hold.
 *   7  A NOTE TYPED BY HAND, THEN THE ASK (lw-data-12b). Arm 6 with a real note: a highlight is made, its Note
 *      opened and typed in (the sheet's own edit hold), the build takes over, more words, and the lazy ask comes
 *      a few ms after the last key, inside note-draft's 700 ms beat: only NoteSheet's pagehide flush can keep
 *      those words (the guard calls location.reload()). After the reload a tap on the mark opens the note with
 *      every word, to the character. Red without that flush (bundle mutant, 12-03: the last words were gone).
 *   9  A VOICE MEMO STILL RECORDING, THEN THE ASK (lw-data-13). A new entry, a line typed, Voice: Chrome's fake
 *      microphone records. The sheet holds the reload, the build takes over, and the lazy ask reloads the page.
 *      The take so far must come back as ONE unlinked record naming the entry, that decodes, with the seconds
 *      recorded before the ask; the entry's editor offers it back, and Add it puts it in the entry and links it.
 *  10  A FINISHED TAKE NOT YET SAVED, THEN THE ASK (lw-data-13). Record, Finish, the preview up: the same ask
 *      reloads it, and the editor offers the take back. Then a take recorded and saved the ordinary way leaves no
 *      draft behind: one record, linked, naming no entry.
 *   8  A JOURNAL ENTRY BEING TYPED (lw-data-12b). The editor holds only the late-load remount; the reload waits
 *      for the first short pause (update-hold.js UPDATE_PAUSE_MS), never coming between two keys. The bench types
 *      one key at a time, reads each back and pauses as a writer does; after the reload the reader opens the
 *      entry (Library > Journal > the entry, Edit) and sees every character the page had.
 *
 * Visibility is driven in-page (document.visibilityState is overridden and visibilitychange dispatched) and the
 * page's clock by shifting Date.now. /semantic/ answers 404: the meaning search's 55 MB first download would keep
 * the old worker busy, and the browser activates a new worker only once the old one has no request in flight
 * (measured 2026-11-20: 37 s instead of 2). Exit 0 pass, 1 fail. */
import http from 'node:http';
import { resolve, dirname, normalize, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync, statSync } from 'node:fs';
import puppeteer from 'puppeteer';
import { failureReport, installFailureReport } from './e2e-walk-lib.mjs';

installFailureReport('e2e-update-pushes');

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..', 'app', 'src', 'main', 'assets');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const TAKEOVER_MS = 90000;

let swBump = '';
let swWaits = false;   // arm 4: the published worker leaves the takeover to the page
const served = { old: null, new: null };
const server = await new Promise((r) => {
  const s = http.createServer((req, res) => {
    let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath === '/' || urlPath === '') urlPath = '/index.html';
    const filePath = normalize(resolve(ASSETS, '.' + urlPath));
    if (urlPath.startsWith('/semantic/') || !filePath.startsWith(ASSETS) || !existsSync(filePath) || !statSync(filePath).isFile()) { res.writeHead(404); res.end('not found'); return; }
    let body = readFileSync(filePath);
    if (urlPath === '/service-worker.js') {
      let text = body.toString('utf8').replace(/\r\n/g, '\n');
      const m = /CACHE_VERSION = '([^']+)'/.exec(text);
      if (m) {
        served.old = m[1];
        if (swBump) { served.new = m[1] + '-' + swBump; text = text.replace(m[0], `CACHE_VERSION = '${served.new}'`); }
      }
      if (swWaits) {
        if (!text.includes('    await takeOver();\n')) { res.writeHead(500); res.end('service-worker.js no longer calls takeOver() at the end of its install: arm 4 needs a new handle'); return; }
        text = text.replace('    await takeOver();\n', '');
      }
      body = Buffer.from(text, 'utf8');
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  });
  s.listen(0, '127.0.0.1', () => r(s));
});
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const failures = [];
const fail = (m) => { failures.push(m); console.log('FAIL ' + m); };
const note = (m) => console.log('  ' + m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// UPDATE_PUSHES_ARMS=9,10 runs only those arms (a new arm's red-first run against an older build).
const ARMS = process.env.UPDATE_PUSHES_ARMS ? new Set(process.env.UPDATE_PUSHES_ARMS.split(',').map((x) => x.trim())) : null;
const want = (/** @type {number} */ n) => !ARMS || ARMS.has(String(n));

/** The CACHE_VERSION of the worker controlling the page, asked the way update-toast.js asks. */
const controllerVersion = (page) => page.evaluate(() => new Promise((res) => {
  const c = navigator.serviceWorker.controller;
  if (!c) { res(null); return; }
  const ch = new MessageChannel();
  ch.port1.onmessage = (e) => res((e.data && e.data.cacheVersion) || null);
  c.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
  setTimeout(() => res(null), 3000);
}));
const waitingState = (page) => page.evaluate(async () => {
  const r = await navigator.serviceWorker.getRegistration();
  return { waiting: !!(r && r.waiting), installing: !!(r && r.installing) };
});
const setVisibility = (page, v) => page.evaluate((state) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
}, v);

// The fake microphone (arms 9 and 10) records a tone; the fake prompt grants it.
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => note('pageerror: ' + (e && e.message)));
  await page.goto(BASE, { waitUntil: 'load' });
  for (let i = 0; i < 3 && !(await page.evaluate(() => !!navigator.serviceWorker.controller)); i++) {
    await page.evaluate(() => navigator.serviceWorker.ready);
    await sleep(500);
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload({ waitUntil: 'load' });
  }
  const v0 = await controllerVersion(page);
  if (!v0) throw new Error('the page never came under the service worker');
  note(`controlled by ${v0}`);

  /**
   * One arm: the app is up and the reader in it, `before` sets the scene, a build is published, and the page must
   * reload onto it by itself.
   * @param {string} n  the arm's number and name
   * @param {string} tag  goes into the published CACHE_VERSION
   * @param {() => Promise<void>} before
   * @param {boolean} [waits]  the published worker leaves the takeover to the page (arm 4)
   */
  const arm = async (n, tag, before, waits = false) => {
    await page.waitForFunction(() => !!document.body && document.body.innerText.length > 200, { timeout: 30000 });
    await sleep(2000);
    await page.evaluate(() => { /** @type {any} */ (window).__e2eMark = 'same document'; window.dispatchEvent(new Event('pointerdown')); });
    await before();
    const nav = page.waitForNavigation({ waitUntil: 'load', timeout: TAKEOVER_MS }).then(() => true, () => false);
    const t = Date.now();
    swWaits = waits;
    swBump = tag + Date.now().toString(36);
    await page.evaluate(() => { navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {}); });
    if (!(await nav)) {
      const st = await waitingState(page).catch(() => ({ waiting: false, installing: false }));
      fail(`${n}: the build published (${served.new}) did not take over within ${TAKEOVER_MS / 1000} s (waiting=${st.waiting}, installing=${st.installing})`);
      return;
    }
    const took = Date.now() - t;
    await page.evaluate(() => navigator.serviceWorker.ready);
    const v = await controllerVersion(page);
    const before0 = failures.length;
    if (await page.evaluate(() => /** @type {any} */ (window).__e2eMark !== undefined)) fail(`${n}: the page did not reload`);
    if (v !== served.new || !String(v).includes('-' + tag)) fail(`${n}: after the takeover the page is controlled by ${v}, want ${served.new} (this arm's -${tag})`);
    if ((await waitingState(page)).waiting) fail(`${n}: a build is still waiting after the takeover`);
    if (failures.length === before0) note(`${n}: reloaded onto ${v} ${took} ms after it was published`);
  };

  // The reader's place: the letter on screen and how far down its column they are.
  const place = () => page.evaluate(() => {
    const col = Array.from(document.querySelectorAll('.screen-scroll')).find((c) => !c.closest('[inert]') && c.scrollHeight > c.clientHeight + 400);
    return { title: document.title, y: col ? Math.round(col.scrollTop) : null };
  });
  const clickText = (re) => page.evaluate((src) => { const rx = new RegExp(src); const b = [...document.querySelectorAll('button,[role=button]')].find((x) => rx.test(x.textContent || '')); if (b) b.click(); return !!b; }, re.source);
  if (want(1)) {
  let before1 = null;
  await arm('1 mid-read', 'read', async () => {
    // A first run's welcome is answered, then a letter is opened by its link and read partway down.
    for (const re of [/Continue/, /Begin Reading/]) { if (await clickText(re)) await sleep(800); }
    await page.goto(BASE + '?p=' + encodeURIComponent('letter:christmas:3'), { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelectorAll('[data-hl-key]').length > 3, { timeout: 30000 });
    await sleep(2500);
    await page.evaluate(() => {
      const col = Array.from(document.querySelectorAll('.screen-scroll')).find((c) => !c.closest('[inert]') && c.scrollHeight > c.clientHeight + 400);
      if (col) col.scrollTop += 900;
    });
    await sleep(2000);
    before1 = await place();
    await page.evaluate(() => { /** @type {any} */ (window).__e2eMark = 'same document'; window.dispatchEvent(new Event('pointerdown')); const now = Date.now.bind(Date); Date.now = () => now() + 3 * 60 * 60 * 1000; });
  });
  if (!before1 || before1.y === null || before1.y < 500) fail(`1 mid-read: the bench never got a reader partway down a letter (${JSON.stringify(before1)})`);
  else {
    let after1 = await place().catch(() => null);
    for (let i = 0; i < 16 && !(after1 && after1.title === before1.title && after1.y !== null && Math.abs(after1.y - before1.y) <= 6); i++) { await sleep(500); after1 = await place().catch(() => null); }
    if (!after1 || after1.title !== before1.title) fail(`1 mid-read: the reader was on ${JSON.stringify(before1.title)} and came back on ${JSON.stringify(after1 && after1.title)}`);
    else if (after1.y === null || Math.abs(after1.y - before1.y) > 6) fail(`1 mid-read: the reader was ${before1.y} px down ${JSON.stringify(before1.title)} and came back at ${after1.y} px`);
    else note(`1 mid-read: back on ${JSON.stringify(after1.title)} at ${after1.y} px (was ${before1.y} px)`);
  }
  }
  if (want(2)) await arm('2 listening', 'play', () => page.evaluate(() => { navigator.mediaSession.playbackState = 'playing'; }));
  if (want(3)) await arm('3 out of sight', 'away', () => setVisibility(page, 'hidden'));
  if (want(4)) await arm('4 the second door (the worker leaves it to the page)', 'door', async () => {}, true);

  // ── 5 TWO TABS, ONE HOLDING A NOTE ──
  const appUp = (pg) => pg.waitForFunction(() => !!document.body && document.body.innerText.length > 200 && typeof (/** @type {any} */ (window)).holdUpdateReload === 'function', { timeout: 30000 });
  const hold = (pg) => pg.evaluate(() => { const w = /** @type {any} */ (window); w.__e2eMark = 'same document'; w.__e2eRelease = w.holdUpdateReload('note'); });
  const heldState = (pg) => pg.evaluate(() => { const w = /** @type {any} */ (window); return { mark: w.__e2eMark, took: !!w.__votSwTookOver }; }).catch(() => null);
  if (want(5)) {
  const held = await browser.newPage();
  await held.goto(BASE, { waitUntil: 'load' });
  await appUp(held);
  await sleep(2000);
  await hold(held);
  await page.bringToFront();
  await arm('5 two tabs, the free one', 'tabs', async () => {});
  await sleep(2500);
  const h5 = await heldState(held);
  const hv5 = await controllerVersion(held).catch(() => null);
  if (!h5 || h5.mark !== 'same document') fail('5 the tab holding a note was reloaded under it');
  else if (hv5 !== served.new) fail(`5 the takeover waited for the tab holding a note (it is controlled by ${hv5}, the build published is ${served.new})`);
  else if (!h5.took) fail('5 the held tab was taken over without its takeover flag: a lazy load there would mix two builds');
  else {
    note('5 the tab holding a note: same document, already under the new worker, takeover flag set');
    const navH = held.waitForNavigation({ waitUntil: 'load', timeout: 20000 }).then(() => true, () => false);
    const tH = Date.now();
    await held.evaluate(() => (/** @type {any} */ (window)).__e2eRelease());
    if (!(await navH)) fail('5 the held tab did not reload within 20 s of the note being saved');
    else {
      await held.evaluate(() => navigator.serviceWorker.ready);
      const v = await controllerVersion(held);
      if (v !== served.new) fail(`5 after its reload the held tab is controlled by ${v}, want ${served.new}`);
      else note(`5 the note saved: the held tab reloaded onto ${v} ${Date.now() - tH} ms later`);
    }
  }
  await held.close();
  }

  // ── 6 A HELD PAGE ASKS FOR A LAZY CORPUS ──
  // A page loads its three lazy corpora by itself 2 to 8 s after it opens (probed 2026-11-20), so a reader with a
  // note open has normally nothing left to lazy-load. To put the question at all, this tab's Matthew corpus is kept
  // from loading until the arm asks for it: the page's own early ask gets a promise that never settles.
  if (want(6)) {
  const lazy = await browser.newPage();
  await lazy.evaluateOnNewDocument(() => {
    const w = /** @type {any} */ (window);
    let real = null;
    Object.defineProperty(w, '__loadMatthewCorpus', { configurable: true, set: (f) => { real = f; }, get: () => (w.__e2eAskNow && real ? real : () => new Promise(() => {})) });
  });
  await lazy.goto(BASE, { waitUntil: 'load' });
  await appUp(lazy);
  await sleep(9000);   // past the page's own loading of the other corpora
  const had = await lazy.evaluate(() => [...document.querySelectorAll('script[src]')].some((x) => /bundle-a-matthew/.test(x.getAttribute('src') || '')));
  if (had) fail('6 the bench did not keep the Matthew corpus from loading: nothing lazy is left to ask for');
  await hold(lazy);
  swWaits = false;
  swBump = 'lazy' + Date.now().toString(36);
  // served.new is only renamed when the server next serves the worker: until then it still names arm 5's build,
  // which is what controls this page now. This arm's takeover is a controller that carries this arm's tag.
  served.new = null;
  const mine6 = (/** @type {any} */ v) => !!v && v === served.new && String(v).includes('-lazy');
  await lazy.evaluate(() => { navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {}); });
  const t6 = Date.now();
  let v6 = await controllerVersion(lazy).catch(() => null);
  while (!mine6(v6) && Date.now() - t6 < TAKEOVER_MS) { await sleep(400); v6 = await controllerVersion(lazy).catch(() => null); }
  const h6 = await heldState(lazy);
  if (!mine6(v6)) fail(`6 the build published (${served.new}) did not take over the held page within ${TAKEOVER_MS / 1000} s (it is controlled by ${v6})`);
  else if (!h6 || h6.mark !== 'same document' || !h6.took) fail(`6 the held page after the takeover: ${JSON.stringify(h6)} (want the same document with the takeover flag)`);
  else if (!had) {
    const nav6 = lazy.waitForNavigation({ waitUntil: 'load', timeout: 20000 }).then(() => true, () => false);
    const asked = await lazy.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.__e2eAskNow = true;
      if (typeof w.__loadMatthewCorpus !== 'function') return 'no loader';
      w.__loadMatthewCorpus().catch(() => {});
      return [...document.querySelectorAll('script[src]')].some((x) => /bundle-a-matthew/.test(x.getAttribute('src') || '')) ? 'APPENDED' : 'refused';
    }).catch(() => 'reloading');   // the reload may take the document before the answer comes back
    if (asked === 'no loader') fail('6 index.html no longer has window.__loadMatthewCorpus: this arm needs a new lazy corpus to ask for');
    else if (asked === 'APPENDED') fail('6 the held page appended a lazy bundle after the takeover: the new build\'s code inside the old page');
    else if (!(await nav6)) fail('6 the held page asked for a lazy corpus after the takeover and did not reload within 20 s');
    else {
      await lazy.evaluate(() => navigator.serviceWorker.ready);
      const v = await controllerVersion(lazy);
      if (v !== served.new) fail(`6 after the reload the page is controlled by ${v}, want ${served.new}`);
      else note(`6 a held page asked for a lazy corpus after the takeover: nothing appended, reloaded onto ${v}`);
    }
  }
  await lazy.close();
  }

  // ── 7 A NOTE TYPED BY HAND, THE PAGE ASKS FOR A LAZY CORPUS A BEAT AFTER THE LAST KEY ──
  // Arm 6 holds programmatically. Here a reader makes a highlight, opens its Note and types; the sheet's own edit hold
  // (useUpdateHold) keeps the takeover from reloading; then more words, and the lazy ask comes within a few ms of the
  // last key, inside note-draft's 700 ms beat, so only the pagehide flush can keep them (index.html's guard reloads
  // with location.reload(), no vot:before-update-reload). After the reload the note is opened again by hand and the
  // editor must hold every word typed, to the character.
  const keepMatthewBack = (pg) => pg.evaluateOnNewDocument(() => {
    const w = /** @type {any} */ (window);
    let real = null;
    Object.defineProperty(w, '__loadMatthewCorpus', { configurable: true, set: (f) => { real = f; }, get: () => (w.__e2eAskNow && real ? real : () => new Promise(() => {})) });
  });
  const tapIn = (pg, re, sel = 'button,[role=button],a') => pg.evaluate((src, s) => {
    const rx = new RegExp(src);
    const b = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length > 0 && !x.closest('[inert]') && (rx.test((x.textContent || '').trim()) || rx.test(x.getAttribute('aria-label') || '')));
    if (b) b.click();
    return !!b;
  }, re.source, sel);
  const tapWait = async (pg, re, sel) => { for (let i = 0; i < 40; i++) { if (await tapIn(pg, re, sel)) { await sleep(700); return true; } await sleep(250); } return false; };
  const selectGroup = (pg, gid) => pg.evaluate((g) => {
    const m = [...document.querySelectorAll('[data-group-id]')].filter((x) => x.getAttribute('data-group-id') === g && !x.closest('[inert]'));
    if (!m.length) return false;
    m[0].scrollIntoView({ block: 'center' });
    const r = document.createRange(); r.setStartBefore(m[0]); r.setEndAfter(m[m.length - 1]);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    return true;
  }, gid);
  // waits for this arm's build to control `pg` while `pg` keeps its document
  const takeOverHeld = async (pg, tag, n) => {
    swWaits = false;
    swBump = tag + Date.now().toString(36);
    served.new = null;
    const mine = (/** @type {any} */ v) => !!v && v === served.new && String(v).includes('-' + tag);
    await pg.evaluate(() => { navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {}); });
    const t0 = Date.now();
    let v = await controllerVersion(pg).catch(() => null);
    while (!mine(v) && Date.now() - t0 < TAKEOVER_MS) { await sleep(400); v = await controllerVersion(pg).catch(() => null); }
    const h = await heldState(pg);
    if (!mine(v)) { fail(`${n}: the build published (${served.new}) did not take over within ${TAKEOVER_MS / 1000} s (controlled by ${v})`); return false; }
    if (!h || h.mark !== 'same document' || !h.took) { fail(`${n}: the held page after the takeover: ${JSON.stringify(h)} (want the same document with the takeover flag)`); return false; }
    return true;
  };

  if (want(7)) {
  const typed = await browser.newPage();
  await typed.setViewport({ width: 412, height: 915 });
  await keepMatthewBack(typed);
  await typed.evaluateOnNewDocument(() => { document.addEventListener('keydown', () => { /** @type {any} */ (window).__e2eLastKey = Date.now(); }, true); });
  const LETTER = BASE + '?p=' + encodeURIComponent('letter:christmas:3');
  await typed.goto(LETTER, { waitUntil: 'load' });
  await typed.waitForFunction(() => document.querySelectorAll('[data-hl-key]').length > 3, { timeout: 30000 });
  await sleep(9000);   // past the page's own loading of the other corpora
  const sel7 = await typed.evaluate(() => {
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
  let gid7 = null;
  if (sel7 && await tapWait(typed, /.*/, '.sel-toolbar .sel-color-btn')) {
    gid7 = await typed.evaluate((key) => {
      const host = [...document.querySelectorAll('[data-hl-key]')].find((x) => x.getAttribute('data-hl-key') === key && !x.closest('[inert]'));
      const m = host && host.querySelector('[data-group-id]');
      return m ? m.getAttribute('data-group-id') : null;
    }, sel7);
  }
  const WORDS_A = 'Typed before the update came, ';
  const WORDS_B = 'and these last words just before the ask qz7.';
  let opened7 = false;
  if (gid7 && await selectGroup(typed, gid7)) {
    await sleep(500);
    if (await tapWait(typed, /^Note$/, '.sel-toolbar button')) opened7 = !!(await typed.waitForSelector('textarea', { timeout: 8000 }).catch(() => null));
  }
  if (!opened7) fail(`7 the bench never got a note open by hand (passage ${sel7}, group ${gid7})`);
  else {
    await typed.type('textarea', WORDS_A);
    await typed.evaluate(() => { /** @type {any} */ (window).__e2eMark = 'same document'; });
    const had7 = await typed.evaluate(() => [...document.querySelectorAll('script[src]')].some((x) => /bundle-a-matthew/.test(x.getAttribute('src') || '')));
    if (had7) fail('7 the bench did not keep the Matthew corpus from loading: nothing lazy is left to ask for');
    else if (await takeOverHeld(typed, 'typed', '7')) {
      const nav7 = typed.waitForNavigation({ waitUntil: 'load', timeout: 20000 }).then(() => true, () => false);
      await typed.type('textarea', WORDS_B);
      const asked = await typed.evaluate(() => {
        const w = /** @type {any} */ (window);
        const gap = Date.now() - (w.__e2eLastKey || 0);
        w.__e2eAskNow = true;
        if (typeof w.__loadMatthewCorpus !== 'function') return 'no loader';
        const v = (document.querySelector('textarea') || {}).value;
        w.__loadMatthewCorpus().catch(() => {});
        return JSON.stringify({ gap, v });
      }).catch(() => 'reloading');
      if (asked === 'no loader') fail('7 index.html no longer has window.__loadMatthewCorpus');
      else if (!(await nav7)) fail('7 the page holding a typed note asked for a lazy corpus after the takeover and did not reload within 20 s');
      else {
        if (asked !== 'reloading') {
          const a = JSON.parse(asked);
          if (a.v !== WORDS_A + WORDS_B) fail(`7 the editor held ${JSON.stringify(a.v)} at the ask, want every word typed`);
          if (!(a.gap >= 0 && a.gap < 700)) fail(`7 the ask came ${a.gap} ms after the last key: past note-draft's 700 ms beat, so the arm no longer tests the pagehide flush`);
          else note(`7 the lazy ask came ${a.gap} ms after the last key`);
        }
        await typed.waitForFunction((g) => [...document.querySelectorAll('[data-group-id]')].some((x) => x.getAttribute('data-group-id') === g && !x.closest('[inert]')), { timeout: 30000 }, gid7).catch(() => null);
        await sleep(1500);
        // The reader opens the note again the way a reader does: a tap on its marked words.
        const tapMark = (g) => typed.evaluate((gg) => {
          const m = [...document.querySelectorAll('[data-group-id]')].find((x) => x.getAttribute('data-group-id') === gg && !x.closest('[inert]'));
          if (!m) return false;
          m.scrollIntoView({ block: 'center' });
          const r = m.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, clientX: r.left + 3, clientY: r.top + r.height / 2, pointerId: 1, isPrimary: true };
          m.dispatchEvent(new PointerEvent('pointerdown', o)); m.dispatchEvent(new PointerEvent('pointerup', o)); m.click();
          return true;
        }, g);
        const sheetText = () => typed.evaluate(() => { const t = document.querySelector('.note-sheet textarea.note-sheet-textarea'); return t ? t.value : null; });
        const shown = await typed.evaluate(() => (document.querySelector('.note-sheet') ? 'sheet open at load' : ''));
        if (!shown) await tapMark(gid7);
        let back = null;
        for (let i = 0; i < 20 && back === null; i++) { await sleep(250); back = await sheetText(); }
        const how = shown || (back !== null ? 'tap on the mark' : 'nothing opened on a tap: ' + (await typed.evaluate(() => [...document.querySelectorAll('[role=dialog]')].map((d) => d.className).join(' | '))));
        note(`7 reopened by ${how}; NoteStore: ${JSON.stringify(await typed.evaluate((g) => { const n = /** @type {any} */ (window).NoteStore && /** @type {any} */ (window).NoteStore.get(g); return n ? { body: n.body, updated: n.updated } : null; }, gid7))}`);
        if (back !== WORDS_A + WORDS_B) fail(`7 after the reload the note opened with ${JSON.stringify(back)}, want ${JSON.stringify(WORDS_A + WORDS_B)} (draft: ${await typed.evaluate(() => localStorage.getItem('vot-note-draft')).catch(() => '?')})`);
        else note(`7 a note typed by hand, a lazy ask straight after the last key: reloaded, and the note opens with every word (${back.length} chars)`);
      }
    }
  }
  await typed.close();
  }

  // ── 8 A JOURNAL ENTRY BEING TYPED WHEN THE UPDATE TAKES OVER ──
  // The journal editor holds only the late-load remount (remountOnly): it saves as it goes, so the takeover reloads
  // the page at the first pause of 5 s (a reader in the middle of something does not make it wait, Corbin 11-20), and
  // not between two keys. The bench types one character at a time and reads each back, so it knows every character the
  // page had before it went, and rests 6.5 s after every 60; after the reload the entry must hold all of them, in the
  // store or in the draft the editor recovers from.
  if (want(8)) {
  const jr = await browser.newPage();
  await jr.setViewport({ width: 412, height: 915 });
  await jr.goto(BASE, { waitUntil: 'load' });
  await appUp(jr);
  await sleep(2000);
  for (const re of [/Continue/, /Begin Reading/, /^Maybe later$/]) { if (await tapIn(jr, re)) await sleep(800); }
  // a reading view hides the tab bar: its Home button first (lesson: a walk that only taps the bar is trapped there)
  if (!(await jr.evaluate(() => !!document.querySelector('.tabbar-tab')))) { await tapIn(jr, /^Home$/, 'button[title="Home"], button[aria-label="Home"]'); await sleep(1200); }
  await tapIn(jr, /^Maybe later$/);
  let opened8 = (await tapWait(jr, /^(Yours|Library)$/, '.tabbar-tab, button')) && (await tapWait(jr, /^Journal/, '.lib-row, button, [role=button]')) && (await tapWait(jr, /New entry|Write your first entry/, 'button'));
  if (opened8) opened8 = !!(await jr.waitForSelector('textarea.jrn-block-textarea', { timeout: 8000 }).catch(() => null));
  if (!opened8) fail('8 the bench never got a new journal entry open by hand (Library > Journal > New entry); buttons: ' + (await jr.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => (b.textContent || b.getAttribute('aria-label') || b.title || '').trim().slice(0, 24)).join(' | '))).slice(0, 600));
  else {
    const J = 'A journal line written as the update arrives, every letter of it kept qz8 ';
    await jr.type('textarea.jrn-block-textarea', J.slice(0, 20));
    await sleep(1500);   // the entry exists in the store (the debounced save)
    await jr.evaluate(() => { /** @type {any} */ (window).__e2eMark = 'same document'; });
    const nav8 = jr.waitForNavigation({ waitUntil: 'load', timeout: TAKEOVER_MS }).then(() => true, () => false);
    swWaits = false;
    swBump = 'jrnl' + Date.now().toString(36);
    served.new = null;
    const ask8 = () => jr.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => (r ? r.update().then(() => 'asked', (e) => 'update threw ' + e) : 'no registration'), (e) => 'getRegistration threw ' + e)).catch((e) => 'page gone ' + e);
    let asked8 = await ask8();
    let lastAsk = Date.now();
    let confirmed = J.slice(0, 20); let next = '';
    let gone = false; let cut = false;
    const same8 = () => jr.evaluate(() => /** @type {any} */ (window).__e2eMark === 'same document').catch(() => false);
    const tj = Date.now();
    for (let i = 20; !gone && Date.now() - tj < TAKEOVER_MS; i++) {
      if (i % 60 === 0) { await sleep(6500); next = ''; if (!(await same8())) { gone = true; break; } }
      next = J[i % J.length];
      try {
        await jr.keyboard.type(next);
        const v = await jr.evaluate(() => { const t = document.querySelector('textarea.jrn-block-textarea'); return t ? t.value : null; });
        if (v === null) gone = cut = true; else confirmed = v;
      } catch (_e) { gone = cut = true; }
      await sleep(15);
      if (!gone && !served.new && Date.now() - lastAsk > 5000) { asked8 = await ask8(); lastAsk = Date.now(); }
    }
    if (!(await nav8)) fail(`8 the build published (${served.new}) did not take over a page with a journal entry being typed within ${TAKEOVER_MS / 1000} s (last update ask: ${asked8}; typed ${confirmed.length} chars, page gone=${gone})`);
    else {
      if (cut) fail(`8 the page went between two keys, after ${confirmed.length} chars`);
      // the reload may come back on the journal editor itself, a screen with little text: wait for the store, not words
      await jr.waitForFunction(() => { const W = /** @type {any} */ (window); return !!W.JournalStore && typeof W.holdUpdateReload === 'function'; }, { timeout: 30000 });
      await sleep(2500);
      const got = await jr.evaluate(async () => {
        const W = /** @type {any} */ (window);
        if (W.JournalStore && W.JournalStore.whenReady) await W.JournalStore.whenReady();
        const texts = (W.JournalStore ? W.JournalStore.all() : []).map((e) => (e.blocks || []).map((b) => b.text || '').join('\n'));
        let drafts = [];
        try { const o = JSON.parse(localStorage.getItem('vot-journal-draft') || 'null'); drafts = o && o.drafts ? Object.values(o.drafts).map((d) => (d.blocks || []).map((b) => b.text || '').join('\n')) : []; } catch (_e) { /* none */ }
        return { texts, drafts };
      });
      const ok = (t) => t === confirmed || t === confirmed + next;
      const where = got.texts.some(ok) ? 'the store' : got.drafts.some(ok) ? 'the draft' : null;
      if (!where) fail(`8 the page had ${JSON.stringify(confirmed)} (${confirmed.length} chars) when the update reloaded it; after: store ${JSON.stringify(got.texts)}, drafts ${JSON.stringify(got.drafts)}`);
      else {
        // and the reader sees them: on the editor the reload came back to, or by opening the entry again (Library >
        // Journal > the entry, Edit if it opens to read)
        const edText = () => jr.evaluate(() => [...document.querySelectorAll('textarea.jrn-block-textarea')].map((t) => t.value).join(String.fromCharCode(10)));
        let onScreen = await edText(); let how8 = 'the editor the reload came back to';
        if (!ok(onScreen)) {
          how8 = 'Library > Journal > the entry';
          if (!(await jr.evaluate(() => !!document.querySelector('.tabbar-tab')))) { await tapIn(jr, /^Home$/, 'button[title="Home"], button[aria-label="Home"]'); await sleep(1200); }
          if (await tapWait(jr, /^(Yours|Library)$/, '.tabbar-tab, button')) await tapWait(jr, /^Journal/, '.lib-row, button, [role=button]');
          await tapWait(jr, /.*/, '.jrn-card-open');
          await sleep(800);
          onScreen = await edText();
          if (!ok(onScreen) && await tapWait(jr, /^Edit$/, 'button')) { how8 += ' > Edit'; await sleep(800); onScreen = await edText(); }
        }
        if (!ok(onScreen)) fail(`8 the words are in ${where} but the reader opening the entry (${how8}) sees ${JSON.stringify(onScreen)}, want ${JSON.stringify(confirmed)}`);
        else note(`8 a journal entry typed through the takeover (update ask: ${asked8}): ${confirmed.length} chars on the page when it went, all back from ${where}, shown by ${how8}`);
      }
    }
  }
  await jr.close();
  }

  // ── 9 and 10: A VOICE MEMO WHEN THE PAGE HAS TO ASK (lw-data-13) ──
  // The recording sheet holds the update reload (ds2); a lazy ask after the takeover reloads at once (the 11-20
  // ruling). The take is in memory until Finish, so the sheet writes it down as it goes (utils/memo-draft.js) and
  // the ask gives that write up to 1.5 s.
  /** Library > Journal > New entry, a line typed; resolves the new entry's id (null when the bench got lost). */
  const newEntry = async (pg, n, line) => {
    // the app may open on the entry the arm before was writing (it comes back after an update or a restart)
    for (const re of [/^Done$/, /^Back to Journal$/]) { if (await tapIn(pg, re, 'button')) await sleep(1200); }
    for (const re of [/Continue/, /Begin Reading/, /^Maybe later$/]) { if (await tapIn(pg, re)) await sleep(800); }
    if (!(await pg.evaluate(() => !!document.querySelector('.tabbar-tab')))) { await tapIn(pg, /^Home$/, 'button[title="Home"], button[aria-label="Home"]'); await sleep(1200); }
    await tapIn(pg, /^Maybe later$/);
    let ok = (await tapWait(pg, /^(Yours|Library)$/, '.tabbar-tab, button')) && (await tapWait(pg, /^Journal/, '.lib-row, button, [role=button]')) && (await tapWait(pg, /New entry|Write your first entry/, 'button'));
    if (ok) ok = !!(await pg.waitForSelector('textarea.jrn-block-textarea', { timeout: 8000 }).catch(() => null));
    if (!ok) { fail(`${n}: the bench never got a new journal entry open (Library > Journal > New entry); buttons: ` + (await pg.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => (b.textContent || b.getAttribute('aria-label') || b.title || '').trim().slice(0, 24)).join(' | ')))); return null; }
    await pg.type('textarea.jrn-block-textarea', line);
    await sleep(1800);   // the debounced save: the entry is in the store
    const id = await pg.evaluate((l) => { const e = /** @type {any} */ (window).JournalStore.all().find((x) => (x.blocks || []).some((b) => (b.text || '') === l)); return e ? e.id : null; }, line);
    if (!id) fail(`${n}: the entry typed (${JSON.stringify(line)}) never reached the store`);
    return id;
  };
  /** Voice, then record until the sheet's clock shows `secs`. Resolves the seconds shown, or null. */
  const record = async (pg, n, secs) => {
    if (!(await tapWait(pg, /^Voice$/, '.jrn-ebar button'))) { fail(`${n}: no Voice button on the entry`); return null; }
    const clock = () => pg.evaluate(() => { const t = document.querySelector('.jrn-rec-time'); const m = t && /(\d+):(\d+)/.exec(t.textContent || ''); return m ? +m[1] * 60 + +m[2] : null; });
    let shown = null;
    for (let i = 0; i < 120 && !(shown !== null && shown >= secs); i++) { await sleep(250); shown = await clock(); }
    if (shown === null || shown < secs) { fail(`${n}: the fake microphone never recorded ${secs} s (sheet: ${await pg.evaluate(() => (document.querySelector('.note-sheet, [role=dialog]') || {}).textContent || 'none')})`); return null; }
    return shown;
  };
  // a tab opened now may restore onto the journal editor, a screen with little text: wait for the stores, not words
  const storesUp = (pg) => pg.waitForFunction(() => { const W = /** @type {any} */ (window); return !!W.JournalStore && !!W.JournalMediaStore && typeof W.holdUpdateReload === 'function'; }, { timeout: 30000 });
  /** Every unclaimed recording on the page, each decoded: { id, draftFor, duration, size, decoded (s) }. */
  const keptTakes = (pg) => pg.evaluate(async () => {
    const W = /** @type {any} */ (window);
    if (W.JournalStore && W.JournalStore.whenReady) await W.JournalStore.whenReady();
    const rows = await W.JournalMediaStore.unclaimed(W.JournalStore.collectAllMediaIds());
    const out = [];
    for (const r of rows) {
      const rec = await W.JournalMediaStore.get(r.id);
      let decoded = null;
      try { decoded = Math.round((await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await rec.blob.arrayBuffer())).duration * 10) / 10; } catch (e) { decoded = 'did not decode: ' + e; }
      out.push({ id: r.id, draftFor: r.draftFor || null, duration: r.duration, size: rec.blob.size, decoded });
    }
    return out;
  });
  /** The lazy ask on a held page after the takeover; resolves true once the page has reloaded and is up. */
  const askAndReload = async (pg, n) => {
    const nav = pg.waitForNavigation({ waitUntil: 'load', timeout: 20000 }).then(() => true, () => false);
    await pg.evaluate(() => { const w = /** @type {any} */ (window); w.__e2eAskNow = true; w.__loadMatthewCorpus().catch(() => {}); }).catch(() => {});
    if (!(await nav)) { fail(`${n}: the page asked for a lazy corpus after the takeover and did not reload within 20 s`); return false; }
    await pg.waitForFunction(() => { const W = /** @type {any} */ (window); return !!W.JournalStore && !!W.JournalMediaStore && typeof W.holdUpdateReload === 'function'; }, { timeout: 30000 });
    await sleep(2500);
    return true;
  };
  /** The entry's editor (the reload's own restore, or Library > Journal > the entry > Edit) offers the take back. */
  const offeredBack = async (pg, entryText) => {
    const offer = () => pg.evaluate(() => [...document.querySelectorAll('.jrn-kept-memo .jrn-unclaimed-when')].map((x) => x.textContent || '').join(' | '));
    let got = await offer(); let how = 'the editor the reload came back to';
    if (!got) {
      how = 'Library > Journal > the entry';
      if (!(await pg.evaluate(() => !!document.querySelector('.tabbar-tab')))) { await tapIn(pg, /^Home$/, 'button[title="Home"], button[aria-label="Home"]'); await sleep(1200); }
      if (await tapWait(pg, /^(Yours|Library)$/, '.tabbar-tab, button')) await tapWait(pg, /^Journal/, '.lib-row, button, [role=button]');
      await tapWait(pg, new RegExp(entryText.slice(0, 12)), '.jrn-card-open');
      await sleep(800);
      got = await offer();
      if (!got && await tapWait(pg, /^Edit$/, 'button')) { how += ' > Edit'; await sleep(1200); got = await offer(); }
    }
    return { got, how };
  };

  if (want(9)) {
  const memo = await browser.newPage();
  await memo.setViewport({ width: 412, height: 915 });
  await keepMatthewBack(memo);
  await memo.goto(BASE, { waitUntil: 'load' });
  await storesUp(memo);
  await sleep(9000);   // past the page's own loading of the other corpora
  const line9 = 'A line before the voice memo qm9';
  const id9 = await newEntry(memo, '9', line9);
  const shown9 = id9 ? await record(memo, '9', 3) : null;
  if (shown9 !== null) {
    await memo.evaluate(() => { /** @type {any} */ (window).__e2eMark = 'same document'; });
    if (await takeOverHeld(memo, 'memo', '9')) {
      const secs9 = await memo.evaluate(() => { const t = document.querySelector('.jrn-rec-time'); const m = t && /(\d+):(\d+)/.exec(t.textContent || ''); return m ? +m[1] * 60 + +m[2] : null; });
      if (await askAndReload(memo, '9')) {
        const kept = await keptTakes(memo);
        const mine = kept.filter((k) => k.draftFor === id9);
        if (mine.length !== 1) fail(`9 a take recording ${secs9} s when the ask reloaded the page: want ONE kept take naming entry ${id9}, got ${JSON.stringify(kept)}`);
        else if (typeof mine[0].decoded !== 'number' || mine[0].decoded < secs9 - 1.5) fail(`9 the kept take does not play back whole: ${JSON.stringify(mine[0])}, ${secs9} s were recorded before the ask`);
        else if (!(mine[0].duration >= secs9 - 1)) fail(`9 the kept take shows ${mine[0].duration} s, ${secs9} s were recorded`);
        else {
          note(`9 a take recording ${secs9} s when the ask reloaded the page: kept, one record, decodes to ${mine[0].decoded} s (${mine[0].size} bytes), shows ${mine[0].duration} s`);
          const off = await offeredBack(memo, line9);
          if (!/is still here/.test(off.got)) fail(`9 the entry's editor (${off.how}) does not offer the take back: ${JSON.stringify(off.got)}`);
          else {
            await tapWait(memo, /^Add it$/, '.jrn-kept-memo button');
            await sleep(3000);   // the immediate save, then markLinked
            const after = await memo.evaluate(async (args) => {
              const W = /** @type {any} */ (window);
              const e = W.JournalStore.get(args.e);
              const rec = await W.JournalMediaStore.get(args.m);
              return { inEntry: !!(e && (e.blocks || []).some((b) => b.type === 'audio' && b.mediaId === args.m)), unlinked: rec ? !!rec.unlinked : 'gone', draftFor: rec ? rec.draftFor || null : 'gone' };
            }, { e: id9, m: mine[0].id });
            if (!after.inEntry || after.unlinked !== false || after.draftFor !== null) fail(`9 Add it: ${JSON.stringify(after)} (want the take in the entry, linked, naming no entry)`);
            else note(`9 offered back by ${off.how}: "${off.got}"; Add it put it in the entry, linked`);
          }
        }
      }
    }
  }
  await memo.close();
  }

  if (want(10)) {
  const fin = await browser.newPage();
  await fin.setViewport({ width: 412, height: 915 });
  await keepMatthewBack(fin);
  await fin.goto(BASE, { waitUntil: 'load' });
  await storesUp(fin);
  await sleep(9000);
  const line10 = 'A line before a finished memo qf10';
  const id10 = await newEntry(fin, '10', line10);
  const shown10 = id10 ? await record(fin, '10', 2) : null;
  if (shown10 !== null) {
    await tapWait(fin, /Finish/, '.jrn-rec-stop-btn');
    const pv = !!(await fin.waitForSelector('.jrn-rec-preview', { timeout: 8000 }).catch(() => null));
    if (!pv) fail('10 Finish never showed the preview');
    else {
      await fin.evaluate(() => { /** @type {any} */ (window).__e2eMark = 'same document'; });
      if (await takeOverHeld(fin, 'fin', '10') && await askAndReload(fin, '10')) {
        const kept = (await keptTakes(fin)).filter((k) => k.draftFor === id10);
        if (kept.length !== 1 || typeof kept[0].decoded !== 'number' || kept[0].decoded < shown10 - 1.5) fail(`10 a finished take at its preview when the ask reloaded the page: ${JSON.stringify(kept)} (want one, decoding to about ${shown10} s or more)`);
        else {
          const off = await offeredBack(fin, line10);
          if (!/is still here/.test(off.got)) fail(`10 the entry's editor (${off.how}) does not offer the finished take back: ${JSON.stringify(off.got)}`);
          else note(`10 a finished take at its preview when the ask reloaded the page: kept (decodes to ${kept[0].decoded} s), offered back by ${off.how}`);
          if (await tapWait(fin, /^Delete$/, '.jrn-kept-memo button') && await tapWait(fin, /^Yes, delete$/, 'button')) {
            await sleep(800);
            const gone = await fin.evaluate((m) => /** @type {any} */ (window).JournalMediaStore.get(m).then((r) => !r), kept[0].id);
            if (!gone) fail('10 Discard (confirmed) left the audio in the store');
            else note('10 Discard, confirmed: the audio is gone from the store');
          } else fail('10 the offer has no Discard + confirm');
        }
      }
    }
    // The ordinary way: record, Finish, Save. One record, linked, naming no entry; no draft left.
    const before = await fin.evaluate(() => /** @type {any} */ (window).JournalMediaStore.allIds());
    const onEditor = await fin.evaluate(() => !!document.querySelector('.jrn-ebar'));
    if (!onEditor) fail('10 the bench is not on the entry\'s editor for the ordinary take');
    else if ((await record(fin, '10 ordinary', 2)) !== null) {
      await tapWait(fin, /Finish/, '.jrn-rec-stop-btn');
      await fin.waitForSelector('.jrn-rec-preview', { timeout: 8000 }).catch(() => null);
      await tapWait(fin, /^Save$/, '.jrn-rec-preview button, button');
      await sleep(3500);
      const after = await fin.evaluate(async (prev) => {
        const W = /** @type {any} */ (window);
        const ids = (await W.JournalMediaStore.allIds()).filter((x) => !prev.includes(x));
        const recs = await Promise.all(ids.map((x) => W.JournalMediaStore.get(x)));
        return recs.map((r) => ({ id: r.id, unlinked: !!r.unlinked, draftFor: r.draftFor || null, size: r.blob.size }));
      }, before);
      if (after.length !== 1 || after[0].unlinked || after[0].draftFor) fail(`10 a take recorded and saved the ordinary way left ${JSON.stringify(after)} (want one record, linked, naming no entry)`);
      else note(`10 a take recorded and saved the ordinary way: one record (${after[0].size} bytes), linked, no draft left`);
    }
  }
  await fin.close();
  }
} catch (e) {
  fail('walk: ' + failureReport(e, 'e2e-update-pushes'));
} finally {
  await browser.close();
  server.close();
}
console.log(failures.length ? `FAIL e2e-update-pushes: ${failures.length} problem(s)` : 'PASS e2e-update-pushes: a new build takes over the moment it has installed: mid-read, while listening, out of sight, and when the page has to ask; a note being typed holds only its own tab\'s reload; a voice memo in progress is kept through the ask');
process.exit(failures.length ? 1 : 0);
