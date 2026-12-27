import { reader, check, note, done, sleep, card, line, choose, toolbar, keysOn, webUp, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', q = '?p=study:matthew-5:b1', k1 = 'study:matthew-5:3', k2 = 'study:matthew-5:5', wait = '1500'] = process.argv;
const r = await reader({ engine, build });
await r.go(q, +wait);
note('chosen', await choose(r, k1, 0, 0, k2 || undefined)); note('toolbar', (await toolbar(r) || []).slice(-9)); await r.shot('webb-d3');
const p = await r.press(/^Related verses/, { after: 900, soft: true }); note('pressed', p);
if (p) { note((await r.names()).slice(-12)); await r.shot('webb-d3-sheet');
  const has = (await r.names()).some((x) => /Scripture Web/.test(x)); note('door', has);
  if (has) { await r.press(/Scripture Web/, { after: 300 }); await webUp(r, 200); await cardUp(r, 400); note(line(await card(r))); } }
note('errors', r.errors);
await done();
