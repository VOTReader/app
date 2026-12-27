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

const back = () => press('^Back to', 1100);
const root = async (tab) => { for (let i = 0; i < 6; i++) { if (await page.evaluate(() => [...document.querySelectorAll('button,[role="tab"]')].some((b) => /^Yours$/.test((b.getAttribute('aria-label') || b.textContent || '').trim()) && b.getClientRects().length))) break; await page.keyboard.press('Escape'); await sleep(400); await press('^(Back to|Home$)', 1000).catch(() => {}); } await press('^' + tab + '$', 1000); };
await step('home', async () => {});
await step('home menu', () => press('^Quick settings'));
await step('settings', () => press('^Settings$', 1500));
for (const s of ['Appearance', 'Reading(?! progress)', 'Listening', 'Search, tabs', 'Sharing', 'The Garden', 'Your data', 'Reading progress', 'What you can do', 'Install VOTReader', 'Send feedback', 'About VOTReader']) {
  await step('settings > ' + s, () => press('^' + s, 2200)); await step('settings back from ' + s, async () => { await page.keyboard.press('Escape'); await sleep(500); if (!(await page.evaluate(() => /Send feedback/.test(document.body.innerText) && /Your data/i.test(document.body.innerText) && /Show me around/.test(document.body.innerText)))) await back(); });
}
await step('Yours', () => root('Yours'));
for (const s of ['Reading plans', 'Progress', 'Notes', 'Highlights', 'Bookmarks', 'Journal', 'Links', 'See all history']) { await step('Yours > ' + s, () => press('^' + s, 1800)); await step('Yours again ' + s, () => root('Yours')); }
await step('Listen', () => root('Listen'));
for (const s of ['Prophetic Letters', 'Holy Scripture', 'Topics & Doctrines', 'Study Editions', 'The Garden', 'Scripture Web']) await step('Home > ' + s, async () => { await root('Read'); await press('^' + s, s === 'Scripture Web' ? 7000 : 2500); });
await step('letter', () => at('letter:death-and-awakening:3', 3500));
await step('letter more', () => press('^More$'));
await step('letter more closed', async () => { await page.keyboard.press('Escape'); await sleep(600); });
await step('footnote', () => press('^Footnote 3$', 1800));
await step('footnote closed', async () => { await page.keyboard.press('Escape'); await sleep(700); });
await step('words chosen', async () => { await choose(''); await sleep(1500); });
await step('highlighted', () => press('^yellow', 1500));
await step('mark on the page', async () => { stops.store = [await page.evaluate(() => JSON.stringify(Object.values(AnnotationStore.all()).flat().map((h) => [h.kind, h.color, h.start, h.end])))]; });
await step('undone', () => press('^Undo', 1500));
await step('mark after undo', async () => { stops.store2 = [await page.evaluate(() => JSON.stringify(Object.values(AnnotationStore.all()).flat().length))]; });
await step('bookmark', () => press('^Bookmark$', 1800));
await step('bookmark closed', async () => { await page.keyboard.press('Escape'); await sleep(700); });
await step('listen pressed', () => press('^Listen', 2500));
await step('John 3', () => at('bible:john:3:16', 3500));
await step('verse sheet', async () => { await page.evaluate(() => window.dispatchEvent(new CustomEvent('vot:verse-sheet', { detail: { tab: 'related', label: 'John 3:16', parts: [{ bookId: 'john', chapter: 3, verse: 16 }] } }))); await sleep(2500); });
for (const t of ['Letters', 'Compare', 'Greek']) await step('verse sheet ' + t, () => press('^' + t, 2500));
await step('verse sheet closed', async () => { await page.keyboard.press('Escape'); await sleep(700); });
await step('a verse chosen', async () => { await choose('bible:john:3:16'); await sleep(1500); });
await step('note begun', () => press('^(Note|Add a note|Add note)', 1500));
await step('note typed', async () => { await page.keyboard.type('a word of my own', { delay: 30 }); await press('^Save', 1500); });
await step('note in Yours', async () => { await root('Yours'); await press('^Notes', 1800); });
await step('search', async () => { await root('Read'); await press('^Search$', 1800); });
await step('search result', async () => { await page.evaluate(() => { const i = [...document.querySelectorAll('input')].find((x) => x.getClientRects().length); i.focus(); }); await page.keyboard.type('living water', { delay: 40 }); await page.keyboard.press('Enter'); await sleep(9000); });
await step('search volumes', () => press('^Volumes', 1800));
stops.errors = errors; writeFileSync(OUT, JSON.stringify(stops, null, 1));
console.log('\nstops', Object.keys(stops).length, 'errors', errors.length, errors.slice(0, 5).join('\n'));
await browser.close(); server.close(); process.exit(0);
