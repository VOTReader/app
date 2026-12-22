/**
 * tools/e2e-sw-refused.mjs - a refused build in real Chrome (lw-engine-22b, hub 12-06).
 *
 * WHY. A build the worker refuses (one checked file never matches its hash: a stale CDN copy) was installed again at
 * every return to the app and hourly, refetching the shell each time and showing the 6 s "failed to install" toast,
 * with no end until a good build was published. lw-engine-22/22b keep verified files, back off by build (the whole
 * worker's fingerprint), probe the refused file with one HEAD, and tell the reader once. The unit tests run the worker
 * in a fake; this walk runs it in headless Chrome against a local server whose files the walk changes, as a CDN would.
 *
 *   A  the ordinary upgrade: f76dc498a's worker (OLD) -> this tree's (NEW) takes over at once; local data and place equal
 *   B  a refused build (B1: a new CSS whose old bytes the server still serves): the NEW worker keeps serving, the GET
 *      count over several returns, the toast count
 *   C  the same build fixed on the server (no new build id): installs at the next attempt, inside the back-off
 *   D  a new build (B3) published while a refused one (B2) is in back-off installs at once
 *   E  a worker-only publish (B2w: B2's code changed, same CACHE_VERSION) during B2's back-off is tried at once
 *
 * Builds are made the way the worker reads them: its constants (CACHE_VERSION, the CSS's ASSET_INTEGRITY hash,
 * WORKER_FINGERPRINT regenerated as tools/sync-sw-version.js does). The back-off clock is moved by rewriting the
 * refusal record's time in Cache Storage from the page (the worker reads Date.now(); nothing else can move it).
 *
 * EXIT: 0 pass, 1 fail, 3 harness. Run from the repo root: node tools/e2e-sw-refused.mjs [--json FILE]
 */
import puppeteer from 'puppeteer';
import http from 'node:http';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { throughFirstRun, declineTourOffer } from './first-run.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..', 'app', 'src', 'main', 'assets');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const JSON_OUT = arg('json', null);
const OLD_REF = arg('old', 'f76dc498a');
const CSS = '/dist/app.min.css';
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A CDP call on a worker that stopped never answers: give up on it after ms. */
const within = (pr, ms) => Promise.race([Promise.resolve(pr).catch(() => null), sleep(ms).then(() => null)]);
const fails = [];
let stepName = 'start';
const step = (n) => { stepName = n; console.log('  .. ' + n); };
setTimeout(() => { console.error('[e2e-sw-refused] WATCHDOG: stuck at ' + stepName); process.exit(3); }, 300000).unref();
const rows = [];
const check = (id, ok, what) => { rows.push({ id, ok, what }); console.log((ok ? '  ok   ' : '  FAIL ') + id + ' ' + what); if (!ok) fails.push(id + ' ' + what); };

// ── builds ──
const sha = (buf) => createHash('sha256').update(Buffer.from(buf).filter((b) => b !== 0x0d)).digest('hex');
// A content-hash ETag. GitHub Pages differs (read 2026-12-07, lw-engine-22c): its ETag is "<deploy mtime hex>-<size hex>",
// weak W/"..." on the gzip variant a browser gets (identity and gzip differ; HEAD and GET of one variant agree), with
// Last-Modified = the deploy time on every file. So on Pages every deploy changes every file's ETag, and the worker's
// one HEAD reads any new deploy as "changed": a refused build is tried again at each deploy, never held across one.
// Both kinds change when the bytes change, which is all the walk's cases need.
const etag = (buf) => '"' + createHash('sha1').update(buf).digest('hex').slice(0, 16) + '"';
const FP_RE = /const WORKER_FINGERPRINT = '[^']*';/;
function fingerprint(src) {
  if (!FP_RE.test(src)) return src;
  const blank = src.replace(FP_RE, "const WORKER_FINGERPRINT = '';");
  return src.replace(FP_RE, "const WORKER_FINGERPRINT = '" + sha(Buffer.from(blank, 'utf8')).slice(0, 12) + "';");
}
/** A publish: this tree's worker with a new CACHE_VERSION and the CSS's hash for these bytes; extra code if asked. */
function build(base, version, cssBytes, extra = '') {
  let s = base.replace(/const CACHE_VERSION = '[^']*';/, "const CACHE_VERSION = '" + version + "';");
  s = s.replace(/('\.\/dist\/app\.min\.css': ')[0-9a-f]{64}(')/, '$1' + sha(cssBytes) + '$2');
  if (extra) s = s.replace('async function takeOver() {', 'async function takeOver() {\n  ' + extra);
  return fingerprint(s);
}

const dirty = execSync('git status --porcelain -- app/src/main/assets').toString().trim();
if (dirty) { console.error('[e2e-sw-refused] REFUSING: dirty tree\n' + dirty); process.exit(3); }
const HEAD = execSync('git rev-parse --short HEAD').toString().trim();
const NEW_SW = readFileSync(resolve(ASSETS, 'service-worker.js'), 'utf8');
// The old worker is served beside this tree's files, so its hashes are this tree's: with its own it refuses every file changed
// since, never controls the page, and the walk stopped at A0 (2026-12-22).
const OLD_SW = execSync(`git show ${OLD_REF}:app/src/main/assets/service-worker.js`, { maxBuffer: 64 << 20 }).toString()
  .replace(/'(\.\/[^']*)': '[0-9a-f]{64}'/g, (row, p) => {
    const f = resolve(ASSETS, p === './' ? './index.html' : p);
    return existsSync(f) ? "'" + p + "': '" + sha(readFileSync(f)) + "'" : row;
  });
if (!/const BUILD_KEY/.test(NEW_SW) || /const BUILD_KEY/.test(OLD_SW)) { console.error('[e2e-sw-refused] trees are not the expected old/new pair'); process.exit(3); }
const CSS0 = readFileSync(resolve(ASSETS, 'dist/app.min.css'));
const cssV = (n) => Buffer.concat([CSS0, Buffer.from('\n/* walk build ' + n + ' */\n')]);
const B1 = build(NEW_SW, 'v-walk-b1', cssV(1));
const B2 = build(NEW_SW, 'v-walk-b2', cssV(2));
const B2w = build(NEW_SW, 'v-walk-b2', cssV(2), '/* a worker-only fix */');
const B3 = build(NEW_SW, 'v-walk-b3', cssV(3));

// ── server: this tree, with per-path overrides; every request counted ──
const over = new Map();
const hits = new Map();   // 'GET /path' -> n
const count = (m, p) => hits.get(m + ' ' + p) || 0;
const resetHits = () => hits.clear();
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const k = req.method + ' ' + p;
  hits.set(k, (hits.get(k) || 0) + 1);
  let body = over.get(p);
  if (!body) {
    const f = normalize(resolve(ASSETS, '.' + p));
    if (!f.startsWith(ASSETS) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
    body = readFileSync(f);
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(p).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-cache', ETag: etag(body), 'Content-Length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/';
const publish = (sw, css) => { over.set('/service-worker.js', Buffer.from(sw, 'utf8')); if (css) over.set(CSS, css); else over.delete(CSS); };

const browser = await puppeteer.launch({ headless: true, args: ['--no-first-run', '--no-default-browser-check'] });
const out = { head: HEAD, old: OLD_REF, rows, hits: {} };
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 412, height: 860, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  /** The build the controlling worker runs: read its BUILD_KEY / CACHE_VERSION through the CDP worker target. */
  async function runningBuild() {
    for (let i = 0; i < 40; i++) {
      const targets = browser.targets().filter((t) => t.type() === 'service_worker' && t.url().startsWith(BASE));
      for (const t of targets) {
        const w = await within(t.worker(), 2000);
        if (!w) continue;
        const v = w.evaluate(() => {
          // eslint-disable-next-line no-undef
          const key = typeof BUILD_KEY === 'string' ? BUILD_KEY : null;
          const reg = self.registration;
          // eslint-disable-next-line no-undef
          return { key, cache: CACHE_VERSION, active: !!reg.active && (!self.serviceWorker || reg.active === self.serviceWorker) };
        });
        const got = await within(v, 2000);
        if (got && got.active) return got;
      }
      await sleep(250);
    }
    return null;
  }
  // what pokeUpdate does at each return to the app and hourly; a takeover reloads the page mid-call (that is fine)
  const poke = () => page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    try { await r.update(); } catch (_e) { /* a refused install rejects update() */ }
    await new Promise((res) => setTimeout(res, 400));
    for (let i = 0; i < 100 && (r.installing || r.waiting); i++) await new Promise((res) => setTimeout(res, 100));
  }).catch(() => {});
  const snapshot = () => page.evaluate(async () => {
    const ls = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); ls[k] = (localStorage.getItem(k) || '').length; }
    const idb = {};
    for (const d of await indexedDB.databases()) {
      const db = await new Promise((res) => { const q = indexedDB.open(d.name); q.onsuccess = () => res(q.result); q.onerror = () => res(null); q.onblocked = () => res(null); setTimeout(() => res(null), 3000); });
      if (!db) { idb[d.name] = 'unopened'; continue; }
      for (const s of db.objectStoreNames) {
        idb[d.name + '/' + s] = await new Promise((res) => { const q = db.transaction(s).objectStore(s).count(); q.onsuccess = () => res(q.result); q.onerror = () => res(-1); });
      }
      db.close();
    }
    return { href: location.href, lsKeys: Object.keys(ls).sort(), idb };
  });
  // the toast and the refusal messages, counted across reloads by a sessionStorage tally the page cannot lose
  const arm = () => page.evaluate(() => {
    if (window.__walkArmed) return; window.__walkArmed = true;
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'INSTALL_REFUSED') sessionStorage.setItem('walk-refused', String(Number(sessionStorage.getItem('walk-refused') || 0) + 1));
    });
    new MutationObserver(() => {
      const t = document.getElementById('vot-toast-sw-refused');
      if (t && !t.__walkSeen) { t.__walkSeen = true; sessionStorage.setItem('walk-toast', String(Number(sessionStorage.getItem('walk-toast') || 0) + 1)); }
    }).observe(document.documentElement, { childList: true, subtree: true });
  });
  const tallies = () => page.evaluate(() => ({ refused: Number(sessionStorage.getItem('walk-refused') || 0), toast: Number(sessionStorage.getItem('walk-toast') || 0) }));
  const clearTallies = () => page.evaluate(() => { sessionStorage.removeItem('walk-refused'); sessionStorage.removeItem('walk-toast'); });
  /** Move the back-off clock: the refusal was recorded `mins` minutes earlier than it was. */
  const ageRefusal = (mins) => page.evaluate(async (m) => {
    const c = await caches.open('vot-sw-meta');
    const hit = await c.match('./__vot-refused-build');
    if (!hit) return null;
    const r = await hit.json();
    r.at -= m * 60e3;
    await c.put('./__vot-refused-build', new Response(JSON.stringify(r), { headers: { 'content-type': 'application/json' } }));
    return r;
  }, mins);
  const record = () => page.evaluate(async () => { const h = await (await caches.open('vot-sw-meta')).match('./__vot-refused-build'); return h ? h.json() : null; });

  // ── A: OLD -> NEW ──
  publish(OLD_SW, null);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; }, { timeout: 30000 });
  await throughFirstRun(page);
  await sleep(500); await declineTourOffer(page);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 30000 });
  const oldRun = await runningBuild();
  check('A0', !!oldRun && oldRun.key === null, 'the old build controls the page (no BUILD_KEY): ' + JSON.stringify(oldRun));
  await sleep(1500);
  step('snapshot before');
  const before = await snapshot();
  step('publish NEW, poke');
  publish(NEW_SW, null);
  resetHits();
  const t0 = Date.now();
  const reloaded = page.waitForNavigation({ timeout: 30000 }).then(() => true, () => false);
  await poke();
  const didReload = await reloaded;
  step('after reload: wait root');
  await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; }, { timeout: 30000 });
  await sleep(1500);
  step('running build');
  const newRun = await runningBuild();
  step('snapshot after');
  const after = await snapshot();
  check('A1', !!newRun && newRun.key && newRun.key.startsWith(newRun.cache), 'the new build took over at once (' + (Date.now() - t0) + ' ms, page reloaded: ' + didReload + ')');
  // Nothing may go; a mark the update itself leaves (the build last seen, say) may come.
  const lsGone = before.lsKeys.filter((k) => !after.lsKeys.includes(k)), lsNew = after.lsKeys.filter((k) => !before.lsKeys.includes(k));
  check('A2', !lsGone.length, 'local storage: ' + after.lsKeys.length + ' keys, gone ' + JSON.stringify(lsGone) + ', new ' + JSON.stringify(lsNew));
  const idbLess = Object.keys(before.idb).filter((k) => !(k in after.idb) || after.idb[k] === 'unopened' || after.idb[k] < before.idb[k]);
  const idbMore = Object.keys(after.idb).filter((k) => !(k in before.idb) || after.idb[k] > before.idb[k]).map((k) => k + ' ' + before.idb[k] + ' -> ' + after.idb[k]);
  check('A3', !idbLess.length, 'IndexedDB: ' + Object.keys(after.idb).length + ' stores, fewer in ' + JSON.stringify(idbLess) + ', more in ' + JSON.stringify(idbMore));
  check('A4', before.href === after.href, 'place equal (' + after.href + ')');
  out.hits.A = Object.fromEntries(hits);
  const NEW_KEY = newRun && newRun.key;

  step('B');
  // ── B: B1 refused (the server serves the previous CSS) ──
  await arm(); await clearTallies();
  publish(B1, CSS0);
  resetHits();
  await poke();
  const r1 = await record();
  check('B1', r1 && r1.held && r1.count === 1, 'B1 refused and remembered: ' + JSON.stringify(r1 && { count: r1.count, held: r1.held, url: r1.url }));
  await sleep(1000);
  const first = { css: count('GET', CSS), bundle: count('GET', '/dist/bundle-a.js'), head: count('HEAD', CSS), sw: count('GET', '/service-worker.js') };
  // five returns inside the first step (15 min): nothing fetched but one HEAD each
  for (let i = 0; i < 5; i++) await poke();
  const held = { css: count('GET', CSS) - first.css, head: count('HEAD', CSS) - first.head, bundle: count('GET', '/dist/bundle-a.js') - first.bundle, sw: count('GET', '/service-worker.js') - first.sw };
  check('B2', held.css === 0 && held.bundle === 0 && held.head === held.sw, '5 returns in back-off: CSS GETs ' + held.css + ', bundle GETs ' + held.bundle
    + ', HEADs ' + held.head + ' (one per install attempt: worker script fetched ' + held.sw + 'x; before the loop ' + first.head + ' HEAD, ' + first.sw + ' script)');
  // past the first step: one real attempt, the CSS (bad) fetched twice, the rest kept
  await ageRefusal(16);
  const pre = { css: count('GET', CSS), bundle: count('GET', '/dist/bundle-a.js') };
  await poke();
  const r2 = await record();
  check('B3', count('GET', CSS) - pre.css === 2 && count('GET', '/dist/bundle-a.js') - pre.bundle === 0 && r2 && r2.count === 2,
    'past 15 min: one attempt, CSS GET x' + (count('GET', CSS) - pre.css) + ' (verify + refetch), bundle x' + (count('GET', '/dist/bundle-a.js') - pre.bundle) + ', count ' + (r2 && r2.count));
  const runB = await runningBuild();
  check('B4', !!runB && runB.key === NEW_KEY, 'the previous build keeps serving (' + (runB && runB.cache) + ')');
  await sleep(500);
  const tB = await tallies();
  check('B5', tB.refused === 1 && tB.toast === 1, 'told once: INSTALL_REFUSED x' + tB.refused + ', toast x' + tB.toast);
  out.hits.B = Object.fromEntries(hits);

  step('C');
  // ── C: the same build fixed on the server (no new id), inside the back-off ──
  over.set(CSS, cssV(1));
  resetHits();
  const tc = Date.now();
  const navC = page.waitForNavigation({ timeout: 30000 }).then(() => true, () => false);
  await poke();
  await navC;
  await sleep(1500);
  const runC = await runningBuild();
  check('C1', !!runC && runC.cache === 'v-walk-b1', 'fixed same build installed at the next attempt (' + (Date.now() - tc) + ' ms after the fix; HEAD x' + count('HEAD', CSS) + ', CSS GET x' + count('GET', CSS) + ')');
  check('C2', !(await record()), 'its refusal was forgotten');
  out.hits.C = Object.fromEntries(hits);

  step('D');
  // ── D: B2 refused, then B3 published during its back-off ──
  await arm(); await clearTallies();
  publish(B2, cssV(1));   // the server still has B1's CSS
  await poke();
  const rD = await record();
  check('D0', rD && rD.held && rD.build.startsWith('v-walk-b2/'), 'B2 refused: ' + (rD && rD.build));
  // E first (it needs B2's back-off): a worker-only publish of B2, server CSS still stale
  publish(B2w, cssV(1));
  resetHits();
  await poke();
  const rE = await record();
  check('E1', count('GET', CSS) === 2 && rE && rE.build !== rD.build && rE.count === 1,
    'worker-only publish tried at once: CSS GET x' + count('GET', CSS) + ', a new record (' + (rE && rE.build) + ', count ' + (rE && rE.count) + ')');
  // D: B3 with its CSS served right
  publish(B3, cssV(3));
  resetHits();
  const navD = page.waitForNavigation({ timeout: 30000 }).then(() => true, () => false);
  await poke();
  await navD;
  await sleep(1500);
  const runD = await runningBuild();
  check('D1', !!runD && runD.cache === 'v-walk-b3', 'a new build during back-off installed at once (' + (runD && runD.cache) + ')');
  out.hits.D = Object.fromEntries(hits);
} catch (e) {
  console.error('[e2e-sw-refused] harness error', e);
  fails.push('harness ' + (e && e.message));
} finally {
  await browser.close().catch(() => {});
  server.close();
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(out, null, 2));
console.log(fails.length ? `FAIL ${fails.length}: ` + fails.join(' | ') : `PASS ${rows.length} checks on ${HEAD}`);
process.exit(fails.length ? 1 : 0);
