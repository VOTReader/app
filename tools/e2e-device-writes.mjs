/**
 * tools/e2e-device-writes.mjs - the reader's writes on a device's own storage (lw-engine-17, 2026-12-03).
 *
 * e2e-storage-full fakes the full disk (a quota override, a thrown put). This walk takes the local build into the
 * Chrome of an Android device or emulator over CDP (e2e-faces' --android route) and does the reader's writes on
 * whatever storage that device really has: on vot_play36 (userdata 100 % full on its own) that is a phone with
 * no room at all, where IndexedDB fails as UnknownError / a forced close, not QuotaExceededError.
 *
 *   node tools/e2e-device-writes.mjs --android emulator-5584 [--label before] [--fill]
 *
 * --full-at-boot: fill before the page loads (the phone is full when the reader opens the app).
 * --room-back: after Back up now, take the filler away with the app still open and wait for the library to open
 *   (column "room back"); the reload then follows. Without it the reload happens on the full disk.
 * --leave N: the same, filled to N MB free (Chrome needs some room of its own or its browser process dies).
 * --give-way S: after the writes, wait S seconds (a failed save's retries run out in ~2 min, then the search index may
 *   give way for room) and report what the app made of the failure (writeFailKind, a closed database, the index entry).
 * --fill: once the letter is open (the corpus cached, as for a reader whose phone filled up later), fill the device's
 * /data with adb dd until it refuses, do the writes, and take the filler away at the end (run the emulator
 * -read-only and nothing of it outlives the run anyway).
 *
 * Writes: W1 a highlight (selection bar), W2 a note on it (Note, type, Save), W3 a bookmark, W4 a journal entry
 * (the stores the screens call), W5 a place move (open another letter), then E1 Back up now (Settings).
 * For each write: told (a save-failed line shown), kept on screen (still in the page's memory / DOM), in the backup
 * (E1's file holds it), after a reload (there again once the page reloads). The backup is read where the page hands
 * it to the browser (URL.createObjectURL), since a full device cannot write the download itself.
 * Counts and the app's own lines only: the walk writes its own marker strings, never reads a reader's words.
 * Exit 0 always prints the table; 3 harness error. Judging the table is the caller's job (it is a measurement).
 */
import puppeteer from 'puppeteer';
import { serveOwnTree } from './e2e-read-serve.mjs';
import { connectAndroid } from './e2e-faces.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const OUT = process.env.E2E_OUT || join(tmpdir(), 'e2e-device-writes'); try { mkdirSync(OUT, { recursive: true }); } catch (_e) { /* exists */ }

const TAG = 'e2e-device-writes';
const argv = process.argv.slice(2);
const at = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const SERIAL = at('--android');
const LABEL = at('--label') || 'run';
const FILL = argv.includes('--fill') || argv.includes('--leave');
const AT_BOOT = argv.includes('--full-at-boot');
const ROOM_BACK = argv.includes('--room-back');   // before the reload: free the disk with the app open, wait for the library   // fill before the page loads: the phone is full when the reader opens the app
const APK = argv.includes('--apk');   // the Android app (its WebView) instead of the local build in Chrome
const PKG = 'com.votreader.sacredui';
const LEAVE_MB = Number(at('--leave') || 0);   // --leave N: fill to N MB free (0: until dd is refused; Chrome itself then dies of SIGBUS)
const ADB = process.env.ADB || (existsSync('D:/platform-tools/adb.exe') ? 'D:/platform-tools/adb.exe' : 'adb');
const sh = (...a) => { try { return execFileSync(ADB, ['-s', SERIAL, 'shell', ...a], { encoding: 'utf8', windowsHide: true, env: { ...process.env, MSYS_NO_PATHCONV: '1' } }).trim(); } catch (e) { return String(e.stdout || '').trim(); } };
const FILLER = '/data/local/tmp/e2e-device-writes.fill';
const dataFree = () => (sh('df', '-k', '/data').split('\n').pop() || '').trim().split(/\s+/)[3] + ' KB free';
/** Fill the device's /data to the brim, as a real full phone (the app's corpus already cached, as for a reader). */
function fillDisk() {
  const freeKB = Number(dataFree().split(' ')[0]);
  const mb = Math.floor(freeKB / 1024) - LEAVE_MB;
  if (LEAVE_MB > 0) { if (mb > 0) sh(`dd if=/dev/zero of=${FILLER} bs=1048576 count=${mb} 2>/dev/null`); }
  else { sh(`dd if=/dev/zero of=${FILLER} bs=4194304 2>/dev/null`); for (let i = 0; i < 4; i++) sh(`dd if=/dev/zero of=${FILLER}${i} bs=4096 2>/dev/null`); }
  return dataFree();
}
const unfillDisk = () => sh(`rm -f ${FILLER}*`);
if (!SERIAL) { console.error(`usage: node tools/${TAG}.mjs --android SERIAL [--label NAME]`); process.exit(2); }

const MARK = 'zq' + 'devwrite';
const TOLD = /couldn.t be saved|wasn.t saved|couldn.t save|storage (is )?closed|closed|no room|full|space/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (m) => console.log('  ' + m);
class Harness extends Error {}
const need = (ok, m) => { if (!ok) throw new Harness(m); };
let page = null;

async function clickText(re, sel = 'button, [role="button"], a', tries = 60) {
  for (let i = 0; i < tries; i++) {
    const ok = await page.evaluate((src, s) => {
      const rx = new RegExp(src, 'i');
      const el = [...document.querySelectorAll(s)].find((b) => b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden'
        && !b.closest('[inert]') && (rx.test((b.textContent || '').trim()) || rx.test((b.getAttribute('aria-label') || '').trim())));
      if (!el) return false;
      el.click(); return true;
    }, re.source, sel);
    if (ok) { await sleep(700); return; }
    await sleep(250);
  }
  throw new Harness(`no control matching ${re}`);
}

async function openLetter(title) {
  await clickText(/Begin Reading/, 'button, [role="button"], a', 8).catch(() => {});
  await page.evaluate(() => { const b = [...document.querySelectorAll('.tabbar-tab, button[title="Home"]')].find((x) => /^(Read|)$/.test((x.textContent || '').trim()) || x.title === 'Home'); if (b) b.click(); });
  await sleep(900);
  await clickText(/^Maybe later$/, 'button', 4).catch(() => {});
  await clickText(/Prophetic Letters/);
  await clickText(/^Volume One/);
  await clickText(title);
  await page.waitForSelector('[data-hl-key]', { timeout: 60000 });
  await sleep(1200);
}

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

const failedStores = () => page.evaluate(() => ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'JournalStore', 'StateStore']
  .filter((s) => window[s] && window[s]._lastWriteFailed));
/** The reader's place: the active tab and the last letter per volume, as the state store holds them. */
const placeKey = () => page.evaluate(() => { try { const st = window.StateStore.get() || {}; return JSON.stringify([null, st.lastReadLetterMap || null]); } catch (_e) { return ''; } });
const refused = async (store) => { for (let i = 0; i < 12; i++) { if (await page.evaluate((s) => !!(window[s] && window[s]._lastWriteFailed), store)) return true; await sleep(500); } return false; };

/** What the device's storage says about this origin, and whether the app's database opens. */
const storageState = () => page.evaluate(async () => {
  let est = null; try { const e = await navigator.storage.estimate(); est = { usageMB: +(e.usage / 1e6).toFixed(1), quotaMB: +(e.quota / 1e6).toFixed(1) }; } catch (_e) { /* none */ }
  const db = await new Promise((ok) => { try { const r = indexedDB.open('votreader'); r.onsuccess = () => { r.result.close(); ok('opens'); }; r.onerror = () => ok('error ' + ((r.error && r.error.name) || '?')); r.onblocked = () => ok('blocked'); } catch (e) { ok('throws ' + e.name); } setTimeout(() => ok('no answer in 8 s'), 8000); });
  return { est, db };
});

/** The few page calls the walk makes, over the WebView page's own socket: Puppeteer's connect hangs on a WebView
    (its browser endpoint answers none of the target calls), as e2e-tour-device found. */
class WvPage {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') { for (const h of this.handlers) h(new Error((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text)); return; }
      const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
    };
  }
  send(method, params = {}) { const id = ++this.id; return new Promise((ok, no) => { this.pending.set(id, { resolve: ok, reject: no }); setTimeout(() => { if (this.pending.delete(id)) no(new Error(method + ' timed out')); }, 60000); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async evaluate(fn, ...args) {
    const expression = typeof fn === 'string' ? fn : `(${fn.toString()})(${args.map((a) => JSON.stringify(a === undefined ? null : a)).join(',')})`;
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error('evaluate: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
    return r.result.value;
  }
  async waitForFunction(fn, opts = {}, ...args) {
    const end = Date.now() + (opts.timeout || 30000);
    while (Date.now() < end) { try { if (await this.evaluate(fn, ...args)) return true; } catch (_e) { /* page busy */ } await sleep(300); }
    throw new Error('waitForFunction timed out');
  }
  async waitForSelector(sel, opts = {}) { return this.waitForFunction((s) => !!document.querySelector(s), opts, sel); }
  async $(sel) { return (await this.evaluate((s) => !!document.querySelector(s), sel)) || null; }
  async type(sel, text) { await this.evaluate((s) => { const e = document.querySelector(s); if (e) e.focus(); }, sel); await this.send('Input.insertText', { text }); }
  on(ev, h) { if (ev === 'pageerror') { this.handlers.push(h); this.send('Runtime.enable').catch(() => {}); } }
  setDefaultTimeout() { /* per call */ }
}

/** The installed app (--apk): stopped, the disk filled first when --full-at-boot, launched, its WebView over CDP. */
async function connectApk(fill) {
  sh('am', 'force-stop', PKG);
  // A reader's app has run before: its WebView data folder exists. Opened the first time on a full disk the WebView
  // cannot make it and the app dies in onCreate (webview_data.lock, ENOENT), so the walk opens it once with room first.
  if (fill) { const warm = await connectApk(false); await warm.page.waitForFunction(() => !!(window.NoteStore && window.BookmarkStore), { timeout: 90000 }); await sleep(4000); await warm.close(); sh('am', 'force-stop', PKG); await sleep(1500); }
  if (fill) note(`[${LABEL}] /data filled before the app opens: ${fillDisk()}`);
  sh('am', 'start', '-n', PKG + '/.MainActivity');
  let pid = '';
  for (let i = 0; i < 60 && !pid; i++) { await sleep(500); pid = sh('pidof', PKG); }
  need(pid, 'the app did not start');
  const fwd = () => execFileSync(ADB, ['-s', SERIAL, 'forward', 'tcp:0', `localabstract:webview_devtools_remote_${pid}`], { encoding: 'utf8', windowsHide: true }).trim();
  let port = 0, pg = null, ws = null;
  for (let i = 0; i < 60 && !pg; i++) {
    try {
      if (!port) port = Number(fwd());
      const list = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(4000) })).json();
      const tg = list.find((x) => x.type === 'page' && /index\.html/.test(x.url));
      if (tg) { ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; setTimeout(() => no(new Error('ws open timed out')), 5000); }); pg = new WvPage(ws); }
    } catch (_e) { /* the WebView's devtools socket is not up yet */ }
    if (!pg) await sleep(1000);
  }
  need(pg, 'no app page in the WebView');
  return { page: pg, async close() { try { ws.close(); } catch (_e) { /* gone */ } try { execFileSync(ADB, ['-s', SERIAL, 'forward', '--remove', `tcp:${port}`], { windowsHide: true }); } catch (_e) { /* gone */ } } };
}

/** The system file picker the app's Back up now opens (Android's Storage Access Framework): tap its Save. */
async function savePicker() {
  let last = '';
  for (let i = 0; i < 40; i++) {
    let xml = '';
    try { xml = execFileSync(ADB, ['-s', SERIAL, 'exec-out', 'uiautomator', 'dump', '/dev/tty'], { encoding: 'utf8', windowsHide: true, env: { ...process.env, MSYS_NO_PATHCONV: '1' } }); } catch (e) { xml = String(e.stdout || ''); }
    const m = /<node[^>]*text="(SAVE|Save)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(xml);
    if (m) { sh('input', 'tap', String((+m[2] + +m[4]) >> 1), String((+m[3] + +m[5]) >> 1)); return 'picker: Save tapped'; }
    if (/votreader\.sacredui/.test(xml) && i > 6 && !/documentsui/.test(xml)) return 'picker: none shown';
    if (i === 8) { try { writeFileSync(`${OUT}/${LABEL}-picker.png`, execFileSync(ADB, ['-s', SERIAL, 'exec-out', 'screencap', '-p'], { windowsHide: true, maxBuffer: 1 << 26 })); } catch (_e) { /* no picture */ } }
    last = xml.slice(0, 160).replace(/\s+/g, ' ') + ' … pkgs ' + [...new Set([...xml.matchAll(/package="([^"]+)"/g)].map((x) => x[1]))].join(',');
    await sleep(700);
  }
  return 'picker: no Save found in 28 s; last dump: ' + last;
}

/** The newest backup file on the device's shared storage, as text (the manifest frame is JSON), or ''. */
function deviceBackup() {
  const list = sh('ls -t /sdcard/Download/*.votbak 2>/dev/null | head -1');
  if (!list || !/votbak/.test(list)) return { name: '', text: '' };
  try { return { name: list, text: execFileSync(ADB, ['-s', SERIAL, 'exec-out', 'cat', list], { windowsHide: true, maxBuffer: 1 << 28 }).toString('latin1') }; } catch (_e) { return { name: list, text: '' }; }
}

async function main() {
  // a hung step must never leave the device full
  setTimeout(() => { if (FILL) unfillDisk(); console.log(`[${TAG}] harness: watchdog (12 min)`); process.exit(3); }, 12 * 60000).unref();
  const served = APK ? null : await serveOwnTree();
  let conn;
  try { conn = APK ? await connectApk(FILL && AT_BOOT) : await connectAndroid(puppeteer, SERIAL); }
  catch (e) { if (FILL) unfillDisk(); console.log(`[${TAG}] harness: ${(e && e.message) || e}`); process.exit(3); }
  const url = APK ? '' : conn.urlFor(served.server.address().port);
  if (APK) sh('rm -f /sdcard/Download/votreader-backup-*.votbak');
  const rows = {};
  const row = (k) => (rows[k] = rows[k] || { refused: '-', told: '-', screen: '-', backup: '-', room: '-', reload: '-' });
  try {
    page = APK ? conn.page : await conn.browser.newPage();
    page.setDefaultTimeout(30000);
    await page[APK ? 'evaluate' : 'evaluateOnNewDocument'](() => {
      try { window.showSaveFilePicker = undefined; } catch (_e) { /* read-only */ }
      window.__e2eBlobs = []; window.__e2eToasts = [];
      new MutationObserver(() => { for (const t of document.querySelectorAll('.vot-toast')) { const x = (t.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 220); if (x && !window.__e2eToasts.includes(x)) window.__e2eToasts.push(x); } }).observe(document, { subtree: true, childList: true, characterData: true });
      const mk = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (b) => { try { if (b && b.text) b.text().then((t) => window.__e2eBlobs.push(t)).catch(() => {}); } catch (_e) { /* */ } return mk(b); };
      window.__e2eLocks = []; window.__e2eConsole = [];
      try {
        const L = navigator.locks; const req = L.request.bind(L);
        L.request = (name, opts, cb) => {
          if (typeof opts === 'function') { cb = opts; opts = {}; }
          const from = String(new Error().stack || '').split('\n').slice(2, 5).map((s) => s.trim().slice(0, 90)).join(' < ');
          return req(name, opts, (lock) => { window.__e2eLocks.push({ name, ifAvailable: !!(opts && opts.ifAvailable), granted: !!lock, at: Date.now() % 100000, from }); return cb(lock); });
        };
      } catch (_e) { /* no Web Locks */ }
      for (const k of ['warn', 'error']) { const o = console[k].bind(console); console[k] = (...a) => { try { window.__e2eConsole.push(k + ': ' + a.map((x) => String((x && x.message) || x)).join(' ').slice(0, 200)); } catch (_e) { /* */ } o(...a); }; }
    });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String((e && e.message) || e).slice(0, 120)));
    if (AT_BOOT && !APK) note(`[${LABEL}] /data filled before the page loads: ${fillDisk()}`);
    if (!APK) await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; }, { timeout: 90000 });
    await page.waitForFunction(() => !!(window.NoteStore && window.BookmarkStore), { timeout: 90000 });
    await sleep(3000);
    note(`[${LABEL}] storage at boot: ${JSON.stringify(await storageState())}`);
    note(`[${LABEL}] lines at boot: ${JSON.stringify(await watch(2500))}`);

    await openLetter(/A Word of Warning/);
    if (FILL && !AT_BOOT) {
      note(`[${LABEL}] /data before the fill: ${dataFree()}`);
      note(`[${LABEL}] /data after the fill: ${fillDisk()}`);
      await sleep(2000);
      note(`[${LABEL}] storage on the full disk: ${JSON.stringify(await storageState())}`);
    }
    // W1 a highlight through the selection bar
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
    await page.waitForSelector('.sel-toolbar .sel-color-btn', { timeout: 10000 });
    await page.evaluate(() => { const b = document.querySelector('.sel-toolbar .sel-color-btn'); b && b.click(); });
    const t1 = await watch(5000);
    const gid = await page.evaluate((key) => {
      const host = [...document.querySelectorAll('[data-hl-key]')].find((x) => x.getAttribute('data-hl-key') === key && !x.closest('[inert]'));
      const m = host && host.querySelector('[data-group-id]');
      return m ? m.getAttribute('data-group-id') : null;
    }, sel);
    need(gid, 'W1 the colour tap made no highlight');
    row('W1 highlight').refused = await refused('AnnotationStore');
    row('W1 highlight').told = t1.some((t) => TOLD.test(t));
    row('W1 highlight').screen = !!(await page.$(`[data-group-id="${gid}"]`));

    // W2 a note on it
    await page.evaluate((g) => {
      const m = [...document.querySelectorAll('[data-group-id]')].filter((x) => x.getAttribute('data-group-id') === g && !x.closest('[inert]'));
      if (!m.length) return;
      m[0].scrollIntoView({ block: 'center' });
      const r = document.createRange(); r.setStartBefore(m[0]); r.setEndAfter(m[m.length - 1]);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }, gid);
    await page.waitForSelector('.sel-toolbar', { timeout: 10000 });
    await sleep(500);
    await clickText(/^Note$/, '.sel-toolbar button');
    await page.waitForSelector('textarea', { timeout: 10000 });
    const W2 = MARK + '-note';
    await page.type('textarea', W2);
    await clickText(/^Save$/, '.note-sheet-save, button');
    const t2 = await watch(5000);
    row('W2 note').refused = await refused('NoteStore');
    row('W2 note').told = t2.some((t) => TOLD.test(t));
    row('W2 note').screen = await page.evaluate((m) => JSON.stringify(window.NoteStore._load()).includes(m), W2);

    // W3 a bookmark, W4 a journal entry: through the stores the screens call
    const W3 = MARK + '-bkm';
    await page.evaluate((m, k) => window.BookmarkStore.add({ id: m, hlKey: k || 'vol1:1:p1', label: m }), W3, sel);
    const t3 = await watch(4000);
    row('W3 bookmark').refused = await refused('BookmarkStore');
    row('W3 bookmark').told = t3.some((t) => TOLD.test(t));
    row('W3 bookmark').screen = await page.evaluate((m) => !!window.BookmarkStore.get(m), W3);
    const W4 = MARK + '-jrn';
    await page.evaluate((m) => window.JournalStore.add({ title: m }), W4);
    const t4 = await watch(4000);
    row('W4 journal entry').refused = await refused('JournalStore');
    row('W4 journal entry').told = t4.some((t) => TOLD.test(t));
    row('W4 journal entry').screen = await page.evaluate((m) => window.JournalStore.all().some((e) => e.title === m), W4);

    // W5 a place move: another letter (a miss here is reported, and the backup and reload columns still run)
    let p1 = '';
    try {
      const p0 = await placeKey();
      await page.evaluate(() => { const b = [...document.querySelectorAll('.tabbar-tab, button[title="Home"]')].find((x) => /^(Read|)$/.test((x.textContent || '').trim()) || x.title === 'Home'); if (b) b.click(); });
      await sleep(900);
      await clickText(/Prophetic Letters/);
      await clickText(/^Volume One/);
      const opened = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('button, [role="button"], a')].filter((b) => b.getClientRects().length > 0 && !b.closest('[inert]'));
        const i = rows.findIndex((b) => /A Word of Warning/i.test(b.textContent || ''));
        const next = i >= 0 ? rows.slice(i + 1).find((b) => (b.textContent || '').trim().length > 6) : null;
        if (next) next.click();
        return !!next;
      });
      if (!opened) throw new Harness('W5 no second letter to open');
      await page.waitForSelector('[data-hl-key]', { timeout: 30000 }).catch(async () => { throw new Harness('W5 the second letter did not open: ' + JSON.stringify(await page.evaluate(() => [(document.querySelector('h1') || {}).textContent || '', document.querySelectorAll('[data-hl-key]').length]))); });
      p1 = await placeKey();
      for (let i = 0; i < 20 && p1 === p0; i++) { await sleep(500); p1 = await placeKey(); }
      const t5 = await watch(4000);
      if (!p1 || p1 === p0) throw new Harness('W5 the place did not move in the state store');
      row('W5 place move').refused = await refused('StateStore');
      row('W5 place move').told = t5.some((t) => TOLD.test(t));
      row('W5 place move').screen = (await placeKey()) === p1;
      note(`[${LABEL}] W5 letters in the place map: ${Object.keys(JSON.parse(p1)[1] || {}).length}`);

    } catch (e) { if (!(e instanceof Harness)) throw e; note(`[${LABEL}] ${e.message}`); p1 = ''; }
    note(`[${LABEL}] stores the page says failed: ${JSON.stringify(await failedStores())}`);

    // lw-engine-20 (review LOW 3): what the app made of the failure, and whether the search index gave way for room.
    const GIVE_WAY = Number(at('--give-way') || 0);
    if (GIVE_WAY > 0) {
      const probe = () => page.evaluate(async () => {
        const g = /** @type {any} */ (window);
        const rep = g.StorageHealth && g.StorageHealth.getReport ? g.StorageHealth.getReport() : null;
        let index = 'unknown';
        try { const c = await caches.open('vot-search-index'); index = (await c.match('/__vot/search-index')) ? 'present' : 'gone'; } catch (e) { index = 'error ' + (e && e.name); }
        const diag = g.DiagnosticLog && g.DiagnosticLog.entries ? g.DiagnosticLog.entries().map((x) => String((x && (x.message || x.msg)) || JSON.stringify(x))).filter((t) => /gave way|closed the database|full|Unknown|Internal/i.test(t)).slice(-6) : [];
        return { writeFailKind: rep && rep.writeFailKind, storesDegraded: rep && rep.storesDegraded, index, diag, console: (g.__e2eConsole || []).filter((t) => /IDB|Unknown|Internal|closing|Quota/i.test(t)).slice(-6) };
      }).catch((e) => ({ error: String(e && e.message) }));
      note(`[${LABEL}] G0 right after the writes: ${JSON.stringify(await probe())}`);
      await sleep(GIVE_WAY * 1000);
      note(`[${LABEL}] G1 after ${GIVE_WAY} s: ${JSON.stringify(await probe())}`);
    }

    // E1 Back up now from Settings
    await page.evaluate(() => { window.__votOpenYourData = true; window.dispatchEvent(new Event('vot-open-your-data')); });
    await sleep(2000);
    const hit = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /^Back up now$/.test((x.textContent || '').trim()) && !x.closest('.sh-banner, .vot-toast, [class*="toast"]') && x.getClientRects().length > 0);
      if (b) b.click();
      return !!b;
    });
    need(hit, 'E1 no Back up now button in Settings');
    // Who asked for which lock around the tap, and whether it was granted (the Android "another tab" line).
    const lockTrail = () => page.evaluate(() => (window.__e2eLocks || []).slice(-12));
    const locksAt = await page.evaluate(async () => { try { const q = await navigator.locks.query(); return { held: q.held.map((l) => l.name), pending: q.pending.map((l) => l.name) }; } catch (_e) { return null; } });
    if (APK) note(`[${LABEL}] E1 ${await savePicker()}`);
    const tE = await watch(APK ? 20000 : 12000);
    note(`[${LABEL}] E1 locks at the tap: ${JSON.stringify(locksAt)}; toasts: ${JSON.stringify(await page.evaluate(() => (window.__e2eToasts || ['(page reloaded: no toast record)']).slice(-3)))}`);
    note(`[${LABEL}] E1 lock requests: ${JSON.stringify(await lockTrail())}`);
    note(`[${LABEL}] E1 console: ${JSON.stringify(await page.evaluate(() => (window.__e2eConsole || []).slice(-8)))}`);
    const blobs = APK ? [] : await page.evaluate(() => window.__e2eBlobs.slice());
    const onDevice = APK ? deviceBackup() : { name: '', text: '' };
    if (APK) note(`[${LABEL}] E1 file on the device: ${onDevice.name ? onDevice.name + ' (' + Math.round(onDevice.text.length / 1024) + ' KB)' : 'none'}`);
    const backup = APK ? onDevice.text : (blobs.find((t) => /vot-|"version"|exportDate/.test(t)) || '');
    note(`[${LABEL}] E1 Back up now: ${backup ? 'a backup handed to the browser (' + Math.round(backup.length / 1024) + ' KB)' : 'NO backup made'}; shown: ${JSON.stringify(tE)}`);
    row('W1 highlight').backup = backup.includes(gid);
    row('W2 note').backup = backup.includes(W2);
    row('W3 bookmark').backup = backup.includes(W3);
    row('W4 journal entry').backup = backup.includes(W4);
    if (p1) { const L = JSON.parse(p1)[1] || {}; const k = Object.keys(L)[0]; row('W5 place move').backup = !!k && backup.includes(JSON.stringify(L[k])); }

    // room comes back while the app is open
    if (ROOM_BACK && FILL) {
      unfillDisk();
      note(`[${LABEL}] room back: ${dataFree()}`);
      const t0 = Date.now();
      let loaded = false;
      for (let i = 0; i < 90 && !loaded; i++) { await sleep(2000); loaded = await page.evaluate(() => ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'JournalStore'].every((s) => window[s] && window[s]._state === 'loaded')); }
      await sleep(3000);
      note(`[${LABEL}] room back: library ${loaded ? 'opened after ' + Math.round((Date.now() - t0) / 1000) + ' s' : 'NOT opened in 180 s'}; lines: ${JSON.stringify(await watch(1500))}`);
      const disk = await page.evaluate((m) => new Promise((ok) => {
        const r = indexedDB.open('votreader');
        r.onerror = () => ok(null);
        r.onsuccess = async () => {
          const db = r.result; const hits = {};
          for (const s of db.objectStoreNames) {
            const vals = await new Promise((k) => { const q = db.transaction(s, 'readonly').objectStore(s).getAll(); q.onsuccess = () => k(q.result); q.onerror = () => k([]); });
            for (const v of vals) { let j = ''; try { j = JSON.stringify(v); } catch (_e) { /* blob */ } for (const n of m) if (n && j.includes(n)) hits[n] = true; }
          }
          db.close(); ok(hits);
        };
      }), [gid, W2, W3, W4]);
      row('W1 highlight').room = !!(disk && disk[gid]); row('W2 note').room = !!(disk && disk[W2]);
      row('W3 bookmark').room = !!(disk && disk[W3]); row('W4 journal entry').room = !!(disk && disk[W4]);
    }
    // after a reload
    if (APK) { await conn.close(); conn = await connectApk(false); page = conn.page; } // the reader closes the app and opens it again
    else await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!(window.NoteStore && window.BookmarkStore && window.StateStore), { timeout: 90000 });
    await sleep(5000);
    const after = await page.evaluate((m) => ({
      hl: JSON.stringify(window.AnnotationStore && window.AnnotationStore._load ? window.AnnotationStore._load() : {}).includes(m.gid),
      note: JSON.stringify(window.NoteStore._load()).includes(m.W2),
      bkm: !!window.BookmarkStore.get(m.W3),
      jrn: window.JournalStore.all().some((e) => e.title === m.W4),
      place: !m.p1 ? '-' : (() => { const st = window.StateStore.get() || {}; return JSON.stringify(st.lastReadLetterMap || null) === JSON.stringify(JSON.parse(m.p1)[1]); })(),
    }), { gid, W2, W3, W4, p1 });
    row('W1 highlight').reload = after.hl; row('W2 note').reload = after.note; row('W3 bookmark').reload = after.bkm;
    row('W4 journal entry').reload = after.jrn; row('W5 place move').reload = after.place;
    note(`[${LABEL}] lines after reload: ${JSON.stringify(await watch(3000))}`);
    note(`[${LABEL}] page errors: ${errs.length}`);
  } catch (e) {
    if (e instanceof Harness) console.log(`[${TAG}] harness: ${e.message}`);
    else console.error(`[${TAG}] harness: ${(e && e.stack) || e}`);
    process.exitCode = 3;
  } finally {
    console.log(`[${TAG}] ${LABEL} | write | save refused | told | kept on screen | in backup | on disk once room is back (app open) | after reload`);
    for (const [k, r] of Object.entries(rows)) console.log(`[${TAG}] ${LABEL} | ${k} | ${r.refused} | ${r.told} | ${r.screen} | ${r.backup} | ${r.room} | ${r.reload}`);
    if (FILL) unfillDisk();
    try { if (page && !APK) await page.close(); } catch (_e) { /* gone */ }
    await conn.close();
    if (served) served.server.close();
  }
  process.exit(process.exitCode === 3 ? 3 : 0);
}

main();
