// Isaiah 7:14, reached by Go to from 2 Corinthians 5:17: how long does Back take, and does pressing again put it off?
import { reader, check, note, done, sleep, fromHome, goTo, card, rows, openRow, rowAct, cardUp } from './kit.mjs';
const [, , engine = 'webkit', build = 'd', gap = '900', times = '8', w = '390', h = '780'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h });
await fromHome(r);
await goTo(r, 'John 3:16-18'); await cardUp(r, 300);
{ const all = await rows(r); const i = all.findIndex((x) => x.startsWith('Romans 8:1 ') && x.includes('from 3:18')); await openRow(r, i); await rowAct(r); }
{ await openRow(r, 1); await rowAct(r); }
await goTo(r, 'Isaiah 7:14'); await cardUp(r, 500);
const title = async () => (await card(r)).title || '(no card)';
note('at', await title(), (await card(r)).path);
const press = () => r.page.evaluate(() => window.handleAndroidBack());
const until = async (was, max) => { const t = Date.now(); while (Date.now() - t < max) { const n = await title(); if (n !== was) return [n, Date.now() - t]; await sleep(25); } return [was, 'still after ' + max]; };
let was = await title(); let t = Date.now(); await press(); note('one Back alone:', await until(was, 20000));
await sleep(1200); await r.press('Go to', { within: '.sw-wbot', soft: true, wait: 300, after: 100 }); await r.page.keyboard.press('Escape'); await sleep(300);
// forward to Isaiah 7:14 again by its box, then press again and again
await goTo(r, 'Isaiah 7:14'); await cardUp(r, 900); note('at', await title(), (await card(r)).path);
const seen = []; t = Date.now(); was = await title();
for (let i = 0; i < +times; i++) { await press(); await sleep(+gap); const n = await title(); seen.push(n + ' ' + (Date.now() - t)); if (n !== was) break; }
note(build, engine, `a press every ${gap} ms:`, seen.join(' | '));
note('then left alone:', await until(was, 15000));
note('errors', r.errors);
await done();
