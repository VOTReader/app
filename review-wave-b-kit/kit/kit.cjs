// Playwright kit for the review: two engines, two versions, profiles that can be killed.
const pw = require('playwright');
const fs = require('fs'), path = require('path'), os = require('os');
const { execSync } = require('child_process');
const BASE = { new: 'http://127.0.0.1:8101/', old: 'http://127.0.0.1:8102/', sw: 'http://127.0.0.1:8103/', fix: 'http://127.0.0.1:8105/', sw2: 'http://127.0.0.1:8104/', walk: 'http://127.0.0.1:8106/' };
const SHOTS = '/tmp/claude-0/s/011848073382/scratchpad/shots/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

/** open a browser context. o: {engine, width, height, theme, scale, sw, dir, mobile, version, about, args} */
async function open(o = {}) {
  const engine = o.engine || 'chromium';
  const type = pw[engine];
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  const ctxOpts = {
    ...(engine === 'webkit' && o.mobile !== false ? { userAgent: IPHONE } : {}),
    viewport: { width: o.width || 390, height: o.height || 844 }, deviceScaleFactor: o.dsf || 1,
    isMobile: o.mobile !== false && engine !== 'firefox', hasTouch: o.mobile !== false,
    serviceWorkers: o.sw ? 'allow' : 'block', acceptDownloads: true, ...(o.ctx || {}),
  };
  const args = engine === 'chromium' ? ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', ...(o.args || [])] : [];
  let browser = null, ctx;
  if (o.dir) { ctx = await type.launchPersistentContext(o.dir, { ...ctxOpts, args }); }
  else { browser = await type.launch({ args }); ctx = await browser.newContext(ctxOpts); }
  await ctx.route(/votes\.votreader\.workers\.dev|cloudflareinsights|cloudflare\.com/, (r) => r.abort()).catch(() => {});   // never a vote or a visit from a test
  if (engine === 'chromium') await ctx.grantPermissions(['clipboard-read', 'clipboard-write', 'microphone']).catch(() => {});
  if (o.seed !== false) await ctx.addInitScript(({ theme, scale }) => {
    try {
      if (!localStorage.getItem('__kit')) {
        localStorage.setItem('__kit', '1');
        localStorage.setItem('vot-install-offer', JSON.stringify({ dismissals: 9, haveAt: Date.now(), snoozeUntil: Date.now() + 9e10 })); localStorage.setItem('vot-safari-7day', JSON.stringify({ done: true })); localStorage.setItem('vot-about-seen', '1'); localStorage.setItem('vot-tour-done', '1');
        localStorage.setItem('vot-state', JSON.stringify({ theme, hasSeenWelcome: true, settings: scale ? { fontScale: scale } : {} }));
      }
    } catch (_e) { /* none */ }
  }, { theme: o.theme || 'dark', scale: o.scale || '' });
  const errors = [];
  const watch = (p) => {
    p.on('pageerror', (e) => errors.push('pageerror ' + String((e && e.stack) || e).slice(0, 400)));
    p.on('console', (m) => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 300)); });
  };
  ctx.pages().forEach(watch); ctx.on('page', watch);
  const page = ctx.pages()[0] || await ctx.newPage();
  const base = BASE[o.version || 'new'];
  return { browser, ctx, page, base, errors, engine,
    async close() { await ctx.close().catch(() => {}); if (browser) await browser.close().catch(() => {}); } };
}
/** go to an address and wait until the app is up */
async function go(s, q = '', page = s.page) {
  await page.goto(s.base + q, { waitUntil: 'load' });
  await up(page);
}
async function up(page, ms = 30000) {
  await page.waitForFunction(() => document.querySelector('#root') && document.querySelector('#root').children.length > 0 && document.querySelector('.screen-scroll, .home-root, .pager-page, main, [class*=garden]'), null, { timeout: ms });
  await sleep(400);
}
/** visible controls by the name they carry */
const names = (page) => page.evaluate(() => [...document.querySelectorAll('button,[role=button],a,[role=tab],[role=menuitem],input,textarea')]
  .filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
  .map((b) => (b.getAttribute('aria-label') || b.placeholder || b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 70)));
/** press the first visible control whose name matches (string = starts with, or RegExp) */
async function press(page, name, o = {}) {
  const until = Date.now() + (o.ms || 6000);
  const src = name instanceof RegExp ? { re: name.source, f: name.flags } : { s: name };
  for (;;) {
    const box = await page.evaluate(({ src, nth, within, exact }) => {
      const re = src.re ? new RegExp(src.re, src.f) : null;
      const root = within ? document.querySelector(within) : document;
      if (!root) return null;
      const all = [...root.querySelectorAll('button,[role=button],a,[role=tab],[role=menuitem],[role=menuitemradio],[role=switch],[role=radio],[role=option],label,summary')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden'; });
      const nm = (b) => (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ');
      const hits = all.filter((b) => re ? re.test(nm(b)) : exact ? nm(b) === src.s : nm(b).startsWith(src.s));
      const b = hits[nth || 0]; if (!b) return null;
      b.scrollIntoView({ block: 'nearest' });
      window.__hit = b;
      const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, name: nm(b) };
    }, { src, nth: o.nth, within: o.within, exact: o.exact });
    if (box) {
      if (o.tap) await page.touchscreen.tap(box.x, box.y);
      else if (o.js) await page.evaluate(() => window.__hit.click());
      else {
        // a real press where the control is really on top, else a DOM click
        const onTop = await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return !!e && (window.__hit.contains(e) || e.contains(window.__hit)); }, box);
        if (onTop) await page.mouse.click(box.x, box.y); else { if (!o.quiet) log('   (covered, DOM click:', box.name.slice(0, 40) + ')'); await page.evaluate(() => window.__hit.click()); }
      }
      await sleep(o.after == null ? 350 : o.after);
      return box.name;
    }
    if (Date.now() > until) {
      if (o.optional) return null;
      throw new Error('no control ' + name + ' | there: ' + (await names(page)).join(' | ').slice(0, 900));
    }
    await sleep(120);
  }
}
const shot = (page, name) => page.screenshot({ path: SHOTS + name + '.png' }).then(() => SHOTS + name + '.png');
/** one stored value straight from the disk (IndexedDB), as another page would read it */
const disk = (page, key) => page.evaluate((key) => new Promise((ok, no) => {
  const r = indexedDB.open('votreader'); r.onerror = () => no(r.error);
  r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains(key)) { db.close(); ok(undefined); return; }
    const t = db.transaction(key).objectStore(key); const g = t.get('v'); g.onsuccess = () => { db.close(); ok(g.result); }; g.onerror = () => { db.close(); no(g.error); }; };
}), key);
const media = (page) => page.evaluate(() => new Promise((ok) => {
  const r = indexedDB.open('vot-journal-media'); r.onerror = () => ok(null);
  r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains('media')) { db.close(); ok([]); return; }
    const g = db.transaction('media').objectStore('media').getAll(); g.onsuccess = () => { db.close(); ok(g.result.map((x) => ({ id: x.id, type: x.type, size: x.blob && x.blob.size, unlinked: x.unlinked, draftFor: x.draftFor }))); }; g.onerror = () => { db.close(); ok(null); }; };
}));
const text = (page, sel = 'body') => page.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : null; }, sel);
const scrollInfo = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll('.screen-scroll')].filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden');
  const e = els[els.length - 1]; if (!e) return null; const r = e.getBoundingClientRect();
  return { top: Math.round(e.scrollTop), max: Math.round(e.scrollHeight - e.clientHeight), h: Math.round(r.height), n: els.length };
});
const kill = (dir) => { try { execSync(`pkill -9 -f -- '${dir}'`); } catch (_e) { /* pkill kills its own shell too */ } };
const tmp = (n) => fs.mkdtempSync(path.join('/tmp/claude-0/s/011848073382/scratchpad', 'prof-' + n + '-'));
module.exports = { pw, open, go, up, press, names, shot, disk, media, text, scrollInfo, sleep, log, kill, tmp, BASE, SHOTS };
