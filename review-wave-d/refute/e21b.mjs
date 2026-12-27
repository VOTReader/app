// a long title on the way back at large text: does it stay in its place
import { reader, check, note, done, sleep } from './lib.mjs';
const [, , engine = 'chromium', build = 'd', w = '360', scale = '1.8', q = '?p=letter:the-wide-path:1'] = process.argv;
const r = await reader({ engine, build, w: +w, scale: +scale }); await r.go(q, 1800);
await r.tapEl('.pager-page.is-active .fn-ref', { into: 'center', after: 1200, soft: true }); await r.press(/^Read chapter/, { after: 2500, soft: true, wait: 4000 });
const g = () => r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active') || document; const p = c.querySelector('.back-hint-pill') || document.querySelector('.back-hint-pill'); if (!p) return null; const b = p.getBoundingClientRect(); const row = p.closest('.back-hint-row'); return { pill: [Math.round(b.left), Math.round(b.right), Math.round(b.height)], html: p.innerText.replace(/\s+/g, ' '), kids: [...(row || p).querySelectorAll('*')].filter((e) => e.getClientRects().length).map((e) => [e.tagName + '.' + String(e.className.baseVal ?? e.className).slice(0, 26), Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().right), e.scrollWidth > e.clientWidth + 1 ? 'cut' : '']) }; });
note(build, engine, w, scale, JSON.stringify(await g())); await r.shot('e21b-' + w); await done();
