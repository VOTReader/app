// does Back from the web land on the line the reader left?
import { reader, check, note, done, sleep, card, line, choose, toolbar, webUp, cardUp, leaveWeb, topOf } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', n = '30', k2 = ''] = process.argv;
const r = await reader({ engine, build });
await r.go('?p=bible:john:3:16', 1300);
// a finger's way down the page, so the app knows it
for (let i = 0; i < 3; i++) { await r.drag(200, 600, 200, 250, { ms: 260, hold: 120 }); await sleep(500); }
await sleep(900);
const key = 'bible:john:3:' + n;
const a = { top: await r.top(), at: await topOf(r, key) };
// words of a verse on show, without moving the page
const said = await r.page.evaluate(({ key, k2 }) => { const root = document.querySelector('.pager-page.is-active') || document; const m = (k) => { const w = document.createTreeWalker(root.querySelector('[data-hl-key="' + k + '"]'), 4); const o = []; for (let n; (n = w.nextNode());) for (let i = 0; i < n.data.length; i++) o.push([n, i]); return o; }; const A = m(key), B = k2 ? m('bible:john:3:' + k2) : A; const s = getSelection(); s.removeAllRanges(); s.setBaseAndExtent(A[4][0], A[4][1], B[B.length - 1][0], B[B.length - 1][1] + 1); return String(s).slice(0, 60); }, { key, k2 });
note('chosen', said); await toolbar(r); await sleep(700);
const b = { top: await r.top(), at: await topOf(r, key) };
await r.press(/^Related verses/, { after: 900 });
await r.press(/See it in the Scripture Web/, { after: 300 }); await webUp(r, 200); await cardUp(r, 400);
note(line(await card(r)));
const n2 = await leaveWeb(r); await sleep(700);
const c = { top: await r.top(), at: await topOf(r, key) };
note(build, engine, 'before', a, 'sheet up', b, 'after Back x' + n2, c, r.errors);
check(Math.abs(a.at - c.at) < 30, 'the same line');
await r.shot('webb-d4');
await done();
