// progress.mjs ROOT : opens Genesis 1 for a set time and says what is kept of the reading, then what History and Home say
import { pathToFileURL } from 'node:url';
const ROOT = process.argv[2];
const { serveOwnTree } = await import(pathToFileURL(ROOT + '/tools/e2e-read-serve.mjs'));
const { throughFirstRun, declineTourOffer } = await import(pathToFileURL(ROOT + '/tools/first-run.mjs'));
const { default: puppeteer } = await import(pathToFileURL(ROOT + '/node_modules/puppeteer/lib/puppeteer/puppeteer.js')).catch(() => import('puppeteer'));
const { server, url } = await serveOwnTree();
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const dwell of (process.argv[3] || '2400,2550,2700,2850,3000,3150').split(',').map(Number)) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.setRequestInterception(true);
  page.on('request', (r) => { if (/votreader-assets|audio\.votreader|\.mp3(\?|$)|cloudflareinsights/.test(r.url())) r.respond({ status: 404, body: '' }); else r.continue(); });
  await page.goto(url, { waitUntil: 'load' });
  await throughFirstRun(page); await declineTourOffer(page);
  await page.goto(url + '?p=' + encodeURIComponent('bible:genesis:1:1'), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('[data-hl-key^="bible:genesis:1"]'), { timeout: 20000 });
  const t0 = Date.now(); await page.evaluate(() => { window.__zzk = window.__readTrackerMeta && window.__readTrackerMeta.key; }); await sleep(dwell);
  await page.evaluate(() => (window.__screenBack ? window.__screenBack() : history.back())); await sleep(1500);
  const p = await page.evaluate(() => { const st = ReadingStatsStore._cache || (ReadingStatsStore.get && ReadingStatsStore.get()); const all = window.__zzk ? ReadingStatsStore.getProgress(window.__zzk) : JSON.stringify(st).slice(0, 300); const card = [...document.querySelectorAll('button')].find((b) => /continue reading/i.test(b.textContent)); return { all, at: location.hash, card: card && card.textContent, words: document.body.innerText.slice(0, 80) }; });
  console.log(dwell, Date.now() - t0, JSON.stringify(p));
  await ctx.close();
}
await browser.close(); server.close();
