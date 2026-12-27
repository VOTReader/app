import { reader, note, done, sleep } from '../lib.mjs';
const r = await reader({ engine: 'chromium', w: 360, h: 780 });
for (const p of ['?p=wtlb:god-speaks-about-the-sabbath:0', '?p=letter:god-speaks-about-the-sabbath:0', '?p=wtlb:come-love-awaits-you:4', '?p=wtlb:the-feasts-of-the-lord:1']) {
  await r.go(p, 3000);
  const k = await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); if (!c) return null; const ks = [...c.querySelectorAll('[data-hl-key]')].map((e) => e.getAttribute('data-hl-key')); return { n: ks.length, first: ks.slice(0, 3), mid: ks[ks.length >> 1], last: ks.slice(-2), h: c.scrollHeight, top: c.scrollTop }; });
  note(p, await r.page.title(), k);
}
await done();
