/* Both builds by turns, run by run: long tasks over a fixed 11 s after a cold start on a letter, CPU slowed 4x. */
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync, rmSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const S = '/tmp/claude-0/s/624242455109/scratchpad'; const N = Number(process.argv[2] || 12);
const puppeteer = createRequire('/home/user/app/package.json')('puppeteer');
const src = readFileSync('/home/user/app/tools/perf-first-paint.mjs', 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const B = {};
for (const d of ['base', 'try']) {
  const { serveOwnTree } = await import(pathToFileURL(`${S}/wt-${d}/tools/e2e-read-serve.mjs`).href);
  const { url, server } = await serveOwnTree(); const prof = `${S}/tmp/prof-${d}`; rmSync(prof, { recursive: true, force: true });
  const browser = await puppeteer.launch({ headless: true, userDataDir: prof, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const seed = new Function('browser', 'url', 'sleep', 'AudioPlayerX', cut('const clickText', 'async function measure') + '; return seed;')(browser, url, sleep);
  await seed('letter', ['one', 'LETTERS_V1', 2]); B[d] = { browser, url, server, runs: [] };
}
const PROBE = new Function('return ' + cut('const PROBE = ', 'const spread').replace('const PROBE = ', '').replace(/;\s*$/, ''))();
async function one({ browser, url, runs }, trace) {
  const page = await browser.newPage(); await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const cdp = await page.createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await page.evaluateOnNewDocument(PROBE);
  await page.goto(url, { waitUntil: 'load' }); await sleep(11000);
  runs.push(await page.evaluate(() => ({ fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, text: window.__perf.text, peeks: window.__perf.peeks, long: window.__perf.long })));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await page.close();
}
for (let i = 0; i <= N; i++) for (const d of i % 2 ? ['base', 'try'] : ['try', 'base']) { await one(B[d]); if (i === 0) B[d].runs.length = 0; }
const med = (a) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[s.length >> 1]); };
for (const d of ['base', 'try']) {
  const r = B[d].runs; const win = (a, b) => r.map((x) => x.long.filter((l) => l[0] >= a && l[0] < b).reduce((t, l) => t + l[1] - l[0], 0)); const cnt = (a, b) => r.map((x) => x.long.filter((l) => l[0] >= a && l[0] < b).length);
  console.log(d === 'try' ? 'lane' : d, 'fcp', med(r.map((x) => x.fcp)), 'text', med(r.map((x) => x.text)), 'beside', med(r.map((x) => x.peeks)), '| long ms 0-2.5 s', med(win(0, 2500)), '2.5-11 s', med(win(2500, 11000)), win(2500, 11000).map(Math.round).join(' '), '| count', cnt(2500, 11000).join(' '), '| longest late', med(r.map((x) => Math.max(0, ...x.long.filter((l) => l[0] > 2500).map((l) => l[1] - l[0])))));
}
writeFileSync(`${S}/tmp/perf2.json`, JSON.stringify({ base: B.base.runs, lane: B.try.runs }));
for (const d of ['base', 'try']) { await B[d].browser.close(); B[d].server.close(); } process.exit(0);
