// kit.mjs: one app of one copy in a browser of its own
import { pathToFileURL } from 'node:url';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { default: puppeteer } = await import(pathToFileURL('/home/user/app/node_modules/puppeteer/lib/puppeteer/puppeteer.js'));
export async function open(ROOT, { width = 412, height = 915, touch = true, first = true, state = null, before = null, args = [] } = {}) {
  const { serveOwnTree } = await import(pathToFileURL(ROOT + '/tools/e2e-read-serve.mjs'));
  const { throughFirstRun, declineTourOffer } = await import(pathToFileURL(ROOT + '/tools/first-run.mjs'));
  const { server, url } = await serveOwnTree();
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', ...args] });
  const page = await browser.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error' && !/404|ERR_/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
  await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
  await page.setRequestInterception(true);
  page.on('request', (r) => { if (/votreader-assets|audio\.votreader|\.mp3(\?|$)|cloudflareinsights/.test(r.url())) r.respond({ status: 404, body: '' }); else r.continue(); });
  if (state) await page.evaluateOnNewDocument((s) => { try { if (!localStorage.getItem('vot-state')) localStorage.setItem('vot-state', JSON.stringify(s)); } catch (_e) { /* */ } }, state);
  if (before) await page.evaluateOnNewDocument(before);
  await page.goto(url, { waitUntil: 'load' });
  if (first) { await throughFirstRun(page); await declineTourOffer(page); }
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const tap = async (src, root = '', wait = 700) => {
    const r = await ev((src, root) => {
      const re = new RegExp(src, 'i'); const lab = (e) => (e.textContent || '').replace(/\s+/g, ' ').trim();
      const els = [...document.querySelectorAll(`${root} :is(button,[role="button"],a,.ui-row,.ui-row-press,.tabbar-tab,[role="tab"],[role="switch"],[role="menuitem"])`)].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && q.height > 0; });
      const el = els.find((e) => re.test(lab(e))) || els.find((e) => re.test(e.getAttribute('aria-label') || ''));
      if (!el) return 'NOT FOUND ' + src + ' among: ' + els.slice(0, 40).map((e) => (e.getAttribute('aria-label') || lab(e)).slice(0, 24)).join(' | ');
      el.scrollIntoView({ block: 'center' }); el.click(); return null;
    }, src, root);
    if (r) throw new Error(r); await sleep(wait);
  };
  const tab = async (l) => {
    for (let i = 0; i < 2; i++) { await page.keyboard.press('Escape'); await sleep(350); }
    for (let i = 0; i < 4 && !(await ev(() => [...document.querySelectorAll('.tabbar-tab')].some((b) => b.getBoundingClientRect().width > 0))); i++) {
      await ev(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(go back|back)/i.test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0); if (b) b.click(); else history.back(); }); await sleep(900);
    }
    await ev((l) => { const b = [...document.querySelectorAll('.tabbar-tab')].find((x) => x.textContent.trim().startsWith(l)); if (b) b.click(); }, l); await sleep(700); };
  const at = async (p) => { await page.goto(url + '?p=' + encodeURIComponent(p), { waitUntil: 'load' }); await sleep(1500); };
  return { page, ev, tap, tab, at, url, errors, sleep, close: async () => { await browser.close(); server.close(); } };
}
