// a random walk along the lines (from any verse of a passage), then Back all the way: the walk reversed, nothing skipped or doubled?
import { reader, check, note, done, sleep, card, line, rows, openRow, rowAct, cardUp, fromHome, goTo } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', steps = '16', seed = '3', how = 'arrow'] = process.argv;
let s = +seed; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const r = await reader({ engine, build });
await fromHome(r); await goTo(r, 'Isaiah 7:14'); await cardUp(r, 400);
const at = [(await card(r)).title]; const via = []; const vs = [(await card(r)).v]; const t0 = Date.now();
for (let i = 0; i < +steps && Date.now() - t0 < 85000; i++) {
  const all = await rows(r); let c = all.map((x, i) => [x, i]).filter(([x]) => !/came from|on your path/.test(x)); const p = c.filter(([x]) => /prophecy/.test(x)); if (p.length && rnd() < 0.6) c = p;
  const far = c.filter(([x]) => /from \d+:\d+/.test(x) && !new RegExp('from ' + (/(\d+:\d+)/.exec(at[at.length - 1]) || [])[1] + '\\b').test(x)); if (far.length && rnd() < 0.8) c = far;
  if (i % 4 === 3 || !c.length) { await goTo(r, ['Psalm 118:26', 'Micah 5:2', 'Hosea 11:1', 'Romans 5:8-10', 'Joel 2:28-29', 'Zechariah 9:9', 'Isaiah 61:1-2', 'John 3:35-4:2'][(i >> 2) % 8]); await cardUp(r, 400); at.push((await card(r)).title); via.push('Go to'); vs.push((await card(r)).v); continue; }
  const [name, k] = c[Math.floor(rnd() * c.length)]; const was = at[at.length - 1];
  await openRow(r, k); await rowAct(r, 'Go to this verse', 0); const t = Date.now(); while (Date.now() - t < 6000 && (await card(r)).title === was) await sleep(50); await sleep(450);
  const now = await card(r); at.push(now.title); via.push(name); vs.push(now.v);
}
note(build, engine, at.length, 'cards:', at.map((x, i) => (i ? '—(' + via[i - 1].replace(/^[^[]*/, '') + ')→ ' : '') + x).join(' '));
const out = [], ov = []; const back = async () => { if (how === 'phone') await r.page.evaluate(() => window.handleAndroidBack()); else if (how === 'browser') await r.page.evaluate(() => history.back()); else await r.press('Back', { within: '.sw-topbar', after: 0 }); };
for (let i = 0; i < at.length - 1; i++) { const was = (await card(r)).title; await back(); const t = Date.now(); while (Date.now() - t < 6000 && (await card(r)).title === was) await sleep(50); await sleep(350); const c = await card(r); out.push(c.title); ov.push(c.v); }
const want = at.slice(0, -1).reverse(), wv = vs.slice(0, -1).reverse();
check(JSON.stringify(out) === JSON.stringify(want) && JSON.stringify(ov) === JSON.stringify(wv), build + ' ' + engine + ' ' + how + ': Back gives the walk reversed, with the same numbers', JSON.stringify(out) === JSON.stringify(want) ? '' : { out, want });
await back(); await sleep(900); note('then', line(await card(r))); await back(); await sleep(1500); note('then', await r.page.title());
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
