// looks: long names on the card, its head, its buttons, the Share row, at a size
import { reader, check, note, done, sleep, openWeb, card, line, rows, openRow, rowAct, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '360', h = '740', scale = '1.8', theme = 'dark', q = '?p=bible:1thessalonians:5:27&web=verses:5'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h, scale: +scale, theme });
await openWeb(r, q, { ms: 700 });
note(line(await card(r)));
const fits = () => r.page.evaluate(() => { const out = []; const P = document.querySelector('.sw-panel').getBoundingClientRect(); for (const e of document.querySelectorAll('.sw-panel .sw-panel-title, .sw-panel .sw-pbar-back, .sw-panel .sw-pbar-path, .sw-panel .sw-sheet-close, .sw-panel .sw-act, .sw-mrow')) { if (!e.getClientRects().length) continue; const b = e.getBoundingClientRect(); const cut = e.scrollWidth > e.clientWidth + 1 || [...e.querySelectorAll('*')].some((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow !== 'visible'); out.push([(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 60), cut ? 'CUT' : 'whole', b.left < P.left - 1 || b.right > P.right + 1 || b.top < -1 || b.bottom > innerHeight + 1 ? 'outside ' + [b.left, b.top, b.right, b.bottom].map(Math.round) : '']); } return out.slice(0, 12); });
note(await fits()); await r.shot('webb-v1-card');
const all = await rows(r); await openRow(r, Math.min(2, all.length - 1)); await r.shot('webb-v1-row');
await rowAct(r); note(line(await card(r))); note(await fits()); await r.shot('webb-v1-next');
await r.press('More controls', { after: 500 }); note(await r.page.evaluate(() => [...document.querySelectorAll('.sw-mrow')].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return [e.textContent.trim().replace(/\s+/g, ' ').slice(0, 70), [b.left, b.top, b.right, b.bottom].map(Math.round).join(',')]; }))); await r.shot('webb-v1-menu');
note('errors', r.errors);
await done();
