// webkit.mjs ROOT OUT.json : a tour of the app in Safari's own engine as an iPhone; at each stop the words, the tree of tags and what a screen
// reader is told are written down, and every page error. One clock and one dice, so two builds can be held against each other.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const [ROOT, OUT] = process.argv.slice(2);
const { webkit, devices } = createRequire('/opt/node-tools/node_modules/playwright/package.json')('playwright');
const { serveOwnTree } = await import(pathToFileURL(ROOT + '/tools/e2e-read-serve.mjs'));
const { throughFirstRun, declineTourOffer } = await import(pathToFileURL(ROOT + '/tools/first-run.mjs'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { server, url } = await serveOwnTree();
const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices['iPhone 14'], bypassCSP: true, serviceWorkers: 'block' });
const page = await ctx.newPage(); const errors = [], stops = {};
page.on('pageerror', (e) => errors.push(String((e && e.stack) || e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load|ERR_|cloudflare/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 300)); });
await page.route(/votreader-assets|audio\.votreader|\.mp3(\?|$)|cloudflareinsights/, (r) => r.fulfill({ status: 404, body: '' }));
await page.addInitScript(() => {
  let s = 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
});
await page.goto(url, { waitUntil: 'load' });
await throughFirstRun(page); await declineTourOffer(page);
await sleep(2000);
const snap = async (name) => {
  stops[name] = await page.evaluate(() => {
    const out = []; const seen = (el) => el.getClientRects().length > 0;
    const walk = (el) => { for (const c of el.childNodes) {
      if (c.nodeType === 3) { const t = c.textContent.replace(/\s+/g, ' ').trim(); if (t) out.push('"' + t.slice(0, 160) + '"'); continue; }
      if (c.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(c.tagName) || !seen(c)) continue;
      out.push('<' + c.tagName.toLowerCase() + ['class', 'role', 'aria-label', 'aria-expanded', 'aria-checked', 'aria-selected', 'd'].map((a) => (c.getAttribute(a) ? ' ' + a + '=' + c.getAttribute(a) : '')).join('') + '>'); walk(c);
    } };
    walk(document.body); return out;
  });
};
const press = async (re, wait = 900) => {
  const r = await page.evaluate((src) => { const re = new RegExp(src, 'i'); const lab = (e) => (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim();
    const els = [...document.querySelectorAll('button,[role="button"],a,[role="tab"],[role="menuitem"],[role="radio"],[role="switch"]')].filter((e) => e.getClientRects().length && !e.closest('[inert]'));
    const el = els.reverse().find((e) => re.test(lab(e))); if (!el) return 'NOT FOUND ' + src + ': ' + els.slice(0, 30).map((e) => lab(e).slice(0, 22)).join(' | '); el.scrollIntoView({ block: 'center' }); el.click(); return null; }, re);
  await sleep(wait); if (r) throw new Error(r);
};
const at = async (p, wait = 2500) => { await page.goto(url + '?p=' + encodeURIComponent(p), { waitUntil: 'load' }); await sleep(wait); };
const step = async (name, fn) => { try { await fn(); await snap(name); } catch (e) { stops[name] = ['THROWN ' + String(e.message || e).slice(0, 300)]; } process.stdout.write(name + ' '); };
const choose = (key) => page.evaluate((key) => { const el = document.querySelector('.pager-page.is-active [data-hl-key="' + key + '"]') || document.querySelector('.pager-page.is-active [data-hl-key]'); if (!el) throw new Error('no block'); el.scrollIntoView({ block: 'center' });
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = w.nextNode(); while (n && n.data.trim().length < 12) n = w.nextNode(); const r = document.createRange(); r.setStart(n, 0); r.setEnd(n, Math.min(11, n.length)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange')); return el.dataset.hlKey; }, key);

await step('home', async () => {});
for (const t of ['Bible', 'Volumes', 'Listen', 'Yours', 'Read', 'Library']) await step('tab ' + t, () => press('^' + t + '(\\b|$)'));
await step('letter', () => at('letter:the-wide-path'));
await step('letter more menu', () => press('^More'));
await step('letter menu closed', async () => { await page.keyboard.press('Escape'); await sleep(500); });
await step('words chosen', async () => { await choose(''); await sleep(1200); });
await step('highlighted', () => press('^yellow'));
await step('highlight kept', async () => { stops['store'] = [await page.evaluate(() => JSON.stringify(Object.values(AnnotationStore.all()).flat().map((h) => [h.kind, h.color, h.start, h.end])))]; });
await step('letter again', async () => { await sleep(1200); await at('letter:the-wide-path'); });
await step('note card', async () => { const ok = await page.evaluate(() => { const b = [...document.querySelectorAll('.pager-page.is-active .fn-num, .pager-page.is-active [data-fn], .pager-page.is-active sup')].find((x) => x.getClientRects().length); if (b) { b.scrollIntoView({ block: 'center' }); b.click(); } return !!b; }); if (!ok) throw new Error('no note'); await sleep(1500); });
await step('bible john 3', () => at('bible:john:3:16', 3500));
await step('verse sheet', async () => { await page.evaluate(() => window.dispatchEvent(new CustomEvent('vot:verse-sheet', { detail: { tab: 'related', label: 'John 3:16', parts: [{ bookId: 'john', chapter: 3, verse: 16 }] } }))); await sleep(2500); });
for (const t of ['Letters', 'Compare', 'Greek']) await step('verse sheet ' + t, () => press('^' + t, 2500));
await step('matthew study', () => at('matthew:5:3', 4000));
await step('answers', async () => { await at('answers', 3000); });
await step('search', async () => { await at('search', 1500); });
await step('search faith', async () => { await page.evaluate(() => { const i = document.querySelector('.search-input') || document.querySelector('input'); i.focus(); }); await page.keyboard.type('living water', { delay: 40 }); await page.keyboard.press('Enter'); await sleep(9000); });
for (const s of ['settings', 'journal', 'plans', 'history', 'notes', 'highlights', 'bookmarks', 'links', 'garden', 'scripture-web', 'about']) await step('page ' + s, () => at(s, 2500));
await step('settings by the menu', async () => { await page.goto(url, { waitUntil: 'load' }); await sleep(2000); await press('^Quick settings'); await press('^(All settings|Settings)', 1800); });
for (const s of ['Reading', 'Appearance|Look', 'Listening', 'Your data', 'Home']) await step('settings ' + s, async () => { await press('^(' + s + ')', 1800); await snap('settings in ' + s); await page.evaluate(() => (window.__screenBack ? window.__screenBack() : history.back())); await sleep(900); });
stops.errors = errors;
writeFileSync(OUT, JSON.stringify(stops, null, 1));
console.log('\nstops', Object.keys(stops).length, 'errors', errors.length, errors.slice(0, 5).join('\n'));
await browser.close(); server.close(); process.exit(0);
