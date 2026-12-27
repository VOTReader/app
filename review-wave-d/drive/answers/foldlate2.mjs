// folded topic + details file that comes late: a shared passage, a row of Yours, a search result. Where does the passage stand once all is in? args engine build scale
import { reader, check, note, done, sleep, para, setFold, settle, holdMeta, metaIn, plant } from './kit.mjs';
const [engine = 'chromium', build = 'next', scale = '1', w = '390'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const right = (p) => p && p.h > 0 && p.top >= (p.headShown ? p.headBottom : p.col) - 2 && p.top < 720;
for (const n of (process.env.NS || '37,100,170').split(',')) for (const wait of [1500, 3500]) for (const fold of [[]]) {
  const r = await reader({ engine, build, w: +w, scale: +scale });
  if (fold) await setFold(r, T, fold);
  const h = await holdMeta(r);
  const go = r.go('?p=wtlb:' + T + ':' + n, 0); await go; await sleep(wait); h.let('ok'); await metaIn(r).catch(() => note('no details')); await sleep(2200); await settle(r);
  const p = await para(r, T, n); check(right(p), [engine, scale, 'shared passage', n, fold ? 'FOLDED' : 'open', 'details +' + wait].join(' '), p && [p.top, p.bottom, 'head', p.headShown ? p.headBottom : 0]);
  await r.close();
}
await done();
