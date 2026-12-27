// read a page part way, close, open a friend's link into the same page, then Back / Home's Continue / the page again: which place?
import { reader, check, note, done, sleep } from '../lib.mjs';
const [engine = 'chromium', build = 'd', which = 'psalm,letter'] = process.argv.slice(2);
const CASES = {
  psalm: { open: '?p=bible:psalms:119:1', link: '?p=bible:psalms:119:105', el: '#v-105', y: 1500 },
  letter: { open: '?p=letter:it-is-time:0', link: '?p=letter:it-is-time:7', el: '[data-hl-key="letter:it-is-time:7"]', y: 900 },
};
const st = (page) => page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((x) => !x.closest('[inert]') && x.getClientRects().length); const s = StateStore.get(); const t = (s.tabs || [])[s.activeTabIdx || 0] || {}; return { title: document.title, top: c ? Math.round(c.scrollTop) : null, saved: Object.fromEntries(Object.entries(t.scrollPositions || {}).map(([k, v]) => [k, Math.round(v.y)])), way: (t.fromLetterStack || t.fromLetter || []).length }; });
const back = async (r, page) => { r.page = page; };
for (const w of which.split(',')) {
  const c = CASES[w];
  const r = await reader({ engine, build, w: 360, h: 780 });
  await r.go(c.open, 1500); await r.scroll(c.y); await sleep(1500);
  note(w, 'reading', await st(r.page));
  const page = await r.ctx.newPage();
  await r.page.close();
  await page.goto('/index.html' + c.link, { waitUntil: 'load' });
  await page.waitForFunction(() => !(window.__votOpening && window.__votOpening.el) && document.querySelector('.pager-page.is-active .screen-scroll'), null, { timeout: 30000 });
  await sleep(2500);
  note(w, 'after link', await st(page));
  const names = await page.evaluate(() => [...document.querySelectorAll('button,a')].filter((b) => b.getBoundingClientRect().width > 0 && b.getBoundingClientRect().top < 70 && !b.closest('[inert]')).map((b) => (b.getAttribute('aria-label') || b.textContent).trim()));
  note('top bar', names);
  const press = async (re) => { const at = await page.evaluate((src) => { const b = [...document.querySelectorAll('button,a,[role=button]')].find((b) => new RegExp(src).test((b.getAttribute('aria-label') || b.textContent || '').trim()) && b.getBoundingClientRect().width > 0 && !b.closest('[inert]')); if (!b) return null; b.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, n: b.getAttribute('aria-label') || b.textContent }; }, re); if (!at) return null; await page.touchscreen.tap(at.x, at.y); await sleep(1300); return at.n.trim().slice(0, 80); };
  const b = await press('^Back');
  note(w, 'pressed', b, await st(page));
  await page.screenshot({ path: '/tmp/claude-0/s/119878012434/scratchpad/shots/letters-linkback-' + w + '-' + build + '-' + engine + '.png' });
  await page.goto('/index.html', { waitUntil: 'load' }); await sleep(2000);
  note(w, 'app opened again', await st(page));
  await press('^Home');
  note(w, 'home', await st(page), await page.evaluate(() => { const h = document.querySelector('.home-half.home-now'); return h ? h.textContent.trim().replace(/\s+/g, ' ').slice(0, 120) : null; }));
  const n = await page.evaluate(() => { const h = document.querySelector('.home-half.home-now button, button.home-half.home-now, .home-half.home-now'); if (!h) return null; const q = h.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
  if (n) { await page.touchscreen.tap(n.x, n.y); await sleep(1500); note(w, 'Continue', await st(page)); }
  await r.close();
}
await done();
