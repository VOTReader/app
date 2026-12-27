// how long each Back takes to land, and what N presses at a steady pace come to
import { reader, check, note, done, sleep, fromHome, goTo, card, rows, openRow, rowAct, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', gap = '500', times = '5'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r);
const way = [];
const go = async (x) => { await goTo(r, x); await cardUp(r, 300); way.push((await card(r)).title); };
const along = async (i) => { const all = await rows(r); await openRow(r, i); await rowAct(r); way.push((await card(r)).title); };
await go('John 3:16-18'); await along(3); await along(1); await go('Isaiah 7:14'); await along(5); await along(8); await go('Isaiah 53:5'); await along(2);
note('the way', way.join(' > '), '|', (await card(r)).path);
const title = async () => (await card(r)).title || '(no card)';
const press = () => r.page.evaluate(() => window.handleAndroidBack());
const settle = async (max = 15000) => { const was = await title(), t = Date.now(); let n = was; while (Date.now() - t < max && (n = await title()) === was) await sleep(30); return [n, Date.now() - t]; };
const a = [];
await press(); a.push(await settle()); await sleep(700); await press(); a.push(await settle()); await sleep(700);
note('one Back at a time:', a);
const from = await title(); const at = way.lastIndexOf(from);
const t0 = Date.now(); const seen = [];
for (let i = 0; i < +times; i++) { await press(); await sleep(+gap); seen.push(await title()); }
let last = await title(), t = Date.now(); while (Date.now() - t < 5000) { const n = await title(); if (n !== last) { last = n; t = Date.now(); } await sleep(60); if (Date.now() - t0 > 40000) break; }
const end = way.lastIndexOf(last);
note(build, engine, `${times} presses, one every ${gap} ms (${Date.now() - t0} ms in all), from ${from}:`, seen.join(' > '), '| at rest:', last, '| steps', at - end);
note('errors', r.errors);
await done();
