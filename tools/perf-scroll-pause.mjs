/**
 * tools/perf-scroll-pause.mjs - what a reading pause costs (heart-3, 2026-12-02). A reader scrolls, stops to read,
 * scrolls again; each stop used to write the tab's scroll place into tab state 120 ms later, re-rendering App and the
 * whole reading view. This counts React commits and main-thread time per pause on a long chapter, CPU slowed 4x.
 *
 * Commits are counted through a stub of React's devtools hook (onCommitFiberRoot), which production React calls too.
 * Each pause: scroll the reading column by 500 px, wait 700 ms (the old 120 ms settle and its render fit inside),
 * and read the commits and CDP TaskDuration over that window.
 * Run: node tools/perf-scroll-pause.mjs [--tree DIR] [--pauses 12] [--json FILE]
 *   --tree  another checkout's root (an older commit extracted with `git archive`); default this one.
 */
import puppeteer from 'puppeteer';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const TREE = resolve(opt('--tree', resolve(new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), '..')));
const PAUSES = Number(opt('--pauses', '12'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

const { serveOwnTree } = await import(pathToFileURL(join(TREE, 'tools', 'e2e-read-serve.mjs')).href);
const { server, url } = await serveOwnTree();
const profile = join(tmpdir(), 'vot-perf-pause-' + process.pid);
rmSync(profile, { recursive: true, force: true });
const browser = await puppeteer.launch({ headless: true, userDataDir: profile, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const out = { tree: TREE, pauses: PAUSES, pages: {} };

const HOOK = () => {
  window.__commits = 0;
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), isDisabled: false,
    inject() { return 1; }, checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    onCommitFiberRoot() { window.__commits++; },
  };
};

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

/** Open the page once through the audio text door (as perf-first-paint.mjs does), so the tab reopens on it. */
async function seed(how, arg) {
  const page = (await browser.pages())[0] || await browser.newPage();
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => { const r = document.getElementById('root'); return !!r && r.children.length > 0; });
  await clickText(page, /^Continue$/); await clickText(page, /Begin Reading/); await clickText(page, /^Maybe later$/);
  await page.evaluate(() => { window.__loadVotCorpus && window.__loadVotCorpus(); window.__loadBibleCorpus && window.__loadBibleCorpus(); });
  await page.waitForFunction("typeof window.__openAudioText === 'function' && window.__votCorpus && window.__votCorpus.loaded && window.__bibleCorpus && window.__bibleCorpus.loaded", { timeout: 60000 });
  const ok = await page.evaluate((h, a) => {
    if (h === 'bible') {
      const ed = window.BIBLE_AUDIO_EDITIONS && window.BIBLE_AUDIO_EDITIONS['brm-kjv'];
      AudioPlayer.playBibleBook({ volKey: ed.volKey, bookId: a[0], label: ed.label, chapterNum: a[1] });
    } else {
      const l = (window[a[1]] || [])[a[2]];
      AudioPlayer.playLetter({ volKey: a[0], letter: l, collectionLabel: 'perf' });
    }
    const st = AudioPlayer.getState(); const tr = st.queue[st.qi];
    if (!tr) return false;
    window.__openAudioText(tr); return true;
  }, how, arg);
  if (!ok) throw new Error('perf: could not open ' + how);
  await sleep(1500);
  await page.evaluate(() => AudioPlayer.stop());
  await sleep(3000);
  await page.close();
}

async function measure() {
  const page = await browser.newPage();
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(HOOK);
  const cdp = await page.createCDPSession();
  await cdp.send('Performance.enable');
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => { const e = typeof __scrollEl !== "undefined" ? __scrollEl : null; return !!e && e.scrollHeight - e.clientHeight > 4000; }, { timeout: 60000 });
  await sleep(4000);   // boot work, corpora and the swipe neighbours settle
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await sleep(1000);
  const task = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
  const rows = [];
  for (let i = 0; i < PAUSES; i++) {
    const c0 = await page.evaluate(() => window.__commits);
    const t0 = await task();
    await page.evaluate(() => { const e = __scrollEl; e.scrollTop = Math.min(e.scrollTop + 500, e.scrollHeight - e.clientHeight); });
    await sleep(700);
    const c1 = await page.evaluate(() => window.__commits);
    const t1 = await task();
    rows.push({ commits: c1 - c0, taskMs: Math.round(t1 - t0) });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.close();
  return rows;
}

try {
  for (const [name, how, arg] of [['letter', 'letter', ['one', 'LETTERS_V1', 2]], ['bible', 'bible', ['psalms', 119]]]) {
    await seed(how, arg);
    const rows = await measure();
    const commits = rows.reduce((s, r) => s + r.commits, 0);
    out.pages[name] = { rows, commitsPerPause: +(commits / rows.length).toFixed(2), taskMsMedian: med(rows.map((r) => r.taskMs)) };
    console.log(name, 'commits/pause', out.pages[name].commitsPerPause, 'main-thread ms/pause (median)', out.pages[name].taskMsMedian);
  }
} finally {
  await browser.close().catch(() => {});
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
if (opt('--json', null)) writeFileSync(resolve(opt('--json', null)), JSON.stringify(out, null, 1));
