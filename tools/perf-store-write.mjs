/**
 * tools/perf-store-write.mjs - what one vot-state write costs for a heavy reader (lw-engine-1c, 2026-12-02).
 * The scroll path's throttled disk write (use-scroll-memory armDisk) calls __flushPersistState(u => u) every
 * SCROLL_DISK_MS while the reader scrolls; this times that call end to end (sync part + the store's lock, merge and
 * IDB put) on a CPU slowed 4x, for the union as a fresh install has it and for synthetic heavy unions.
 *
 * Main-thread time is CDP TaskDuration over the window from the call to StateStore.whenSaved() + 50 ms, minus the
 * same window with no call (median of the controls).
 * Run: node tools/perf-store-write.mjs [--reps 15] [--json FILE]
 */
import puppeteer from 'puppeteer';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const TREE = resolve(new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '..');
const REPS = Number(opt('--reps', '15'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

const { serveOwnTree } = await import(pathToFileURL(join(TREE, 'tools', 'e2e-read-serve.mjs')).href);
const { server, url } = await serveOwnTree();
const profile = join(tmpdir(), 'vot-perf-store-' + process.pid);
rmSync(profile, { recursive: true, force: true });
const browser = await puppeteer.launch({ headless: true, userDataDir: profile, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

const clickText = async (page, re) => {
  for (let i = 0; i < 20; i++) {
    const ok = await page.evaluate((src) => {
      const el = [...document.querySelectorAll('button, [role="button"], a')].find((b) => b.getClientRects().length && new RegExp(src, 'i').test((b.textContent || '').trim()));
      if (!el) return false; el.click(); return true;
    }, re.source);
    if (ok) { await sleep(600); return true; }
    await sleep(250);
  }
  return false;
};

const page = (await browser.pages())[0] || await browser.newPage();
await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; });
await clickText(page, /^Continue$/); await clickText(page, /Begin Reading/); await clickText(page, /^Maybe later$/);
await page.waitForFunction("typeof window.__flushPersistState === 'function' && window.StateStore && window.StateStore.getState() === 'loaded'", { timeout: 60000 });
await sleep(1500);
const cdp = await page.createCDPSession();
await cdp.send('Performance.enable');
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const task = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;

/* Shapes: tabs[].scrollPositions (LRU cap SCROLL_POSITIONS_MAX = 100), readItems `${VERSION_ID}:${bid}:${cid}` -> ms,
   lastReadChapters book -> chapter, lastReadLetterMap volume/series -> letter id. Values sized like the real ones. */
const SHAPES = {
  fresh: null,
  heavy: { tabs: 15, positions: 100, readItems: 3000, letterMap: 400 },
  max: { tabs: 50, positions: 100, readItems: 6000, letterMap: 2000 },
};

const out = { reps: REPS, cpu: '4x', shapes: {} };
for (const [name, s] of Object.entries(SHAPES)) {
  if (s) {
    await page.evaluate((s) => {
      const pos = (t) => { const m = {}; for (let i = 0; i < s.positions; i++) m[`letter-vot-${t}-${1000 + i}`] = { y: 1234 + i, pct: 0.4321, anchorKey: `p-vot-${1000 + i}-17`, anchorOff: -12.5 }; return m; };
      const now = Date.now();
      window.__flushPersistState((u) => {
        const tabs = []; for (let t = 0; t < s.tabs; t++) tabs.push({ ...(u.tabs[0] || {}), id: 'perf-' + t, letterId: `vot-${1000 + t}`, scrollPositions: pos(t) });
        const readItems = { ...u.readItems }; for (let i = 0; i < s.readItems; i++) readItems[`kjv:${i % 66 + 1}:${i}`] = now - i * 60000;
        const lastReadChapters = { ...u.lastReadChapters }; for (let b = 1; b <= 66; b++) lastReadChapters[b] = b % 20 + 1;
        const lastReadLetterMap = { ...u.lastReadLetterMap }; for (let i = 0; i < s.letterMap; i++) lastReadLetterMap[`series-${i}`] = `vot-${2000 + i}`;
        return { ...u, tabs, activeTabIdx: 0, readItems, lastReadChapters, lastReadLetterMap };
      });
    }, s);
    await page.evaluate(() => window.StateStore.whenSaved());
    await sleep(500);
  }
  const bytes = await page.evaluate(() => JSON.stringify(window.StateStore.get()).length);
  const run = async (doWrite) => {
    const a = await task();
    const sync = await page.evaluate(async (doWrite) => {
      const t0 = performance.now();
      if (doWrite) window.__flushPersistState((u) => u);
      const s = performance.now() - t0;
      await window.StateStore.whenSaved();
      await new Promise((r) => setTimeout(r, 50));
      return s;
    }, doWrite);
    return { ms: (await task()) - a, sync };
  };
  const ctl = []; const wr = []; const sy = [];
  for (let i = 0; i < REPS; i++) {
    ctl.push((await run(false)).ms);
    const w = await run(true); wr.push(w.ms); sy.push(w.sync);
    await sleep(150);
  }
  const after = await page.evaluate(() => JSON.stringify(window.StateStore.get()).length);
  const c = med(ctl);
  const r = { unionKB: +(bytes / 1024).toFixed(1), unionKBAfter: +(after / 1024).toFixed(1), writeMsMed: +(med(wr) - c).toFixed(1), writeMsMax: +(Math.max(...wr) - c).toFixed(1), syncMsMed: +med(sy).toFixed(1), controlMsMed: +c.toFixed(1) };
  out.shapes[name] = r;
  console.log(name, JSON.stringify(r));
}
const jsonOut = opt('--json', null);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(out, null, 2));
await browser.close(); server.close();
rmSync(profile, { recursive: true, force: true });
