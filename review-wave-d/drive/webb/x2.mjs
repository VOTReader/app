// a phone that refuses WebGL2: the web as a list. A prophecy's row names a passage; what does the reader mark?
import { reader, check, note, done, sleep, lit } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', at = 'isaiah:7:14', want = '^Matthew 1:2'] = process.argv;
const REFUSE = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/i.test(t) ? null : g.call(this, t, ...a); }; };
const r = await reader({ engine, build, init: REFUSE });
await r.go('?p=bible:' + at, 1500);
const [b, c, v] = at.split(':');
await r.page.evaluate(([b, c, v]) => window.__openScriptureWeb({ verse: { bookId: b, chapter: +c, verse: +v } }), [b, c, v]);
await r.page.waitForFunction(() => /can.t be drawn/.test(document.body.innerText), null, { timeout: 30000 }); await sleep(500);
const list = await r.page.evaluate((w) => [...document.querySelectorAll('button, a, [role=button]')].filter((e) => e.getClientRects().length && !e.closest('[inert]')).map((e, i) => (e.getAttribute('aria-label') || e.textContent).trim().replace(/\s+/g, ' ').slice(0, 120)).filter((x) => new RegExp(w).test(x)), want);
note(build, engine, 'rows that match', list);
await r.page.evaluate((w) => { const e = [...document.querySelectorAll('button, a, [role=button]')].find((e) => e.getClientRects().length && new RegExp(w).test((e.getAttribute('aria-label') || e.textContent).trim())); if (e) e.scrollIntoView({ block: 'center', behavior: 'instant' }); }, want); await sleep(400); await r.shot('webb-x2-row');
const row = await r.press(new RegExp(want), { soft: true, after: 500, wait: 2500 });
await r.page.waitForFunction(() => !/Scripture Web/.test(document.title), null, { timeout: 8000 }).catch(() => {});
await sleep(1500);
const l = await lit(r); note(build, engine, 'pressed', row, '→', l.title, '| marked', l.marked, '| way back', l.pill[0]); await r.shot('webb-x2-reader');
const back = await r.press(/^Back to The Scripture Web/, { soft: true, after: 1500 }); note('back', back, (await r.names()).slice(0, 5));
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
