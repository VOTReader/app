// a link ?p=wtlb:<id>:<n> into a folded topic and an open one
import { reader, check, note, done, sleep, para, folds, setFold, settle } from './kit.mjs';
const [engine = 'chromium', build = 'd', n = '100', scale = '1', w = '390'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
for (const fold of [undefined, []]) {
  const r = await reader({ engine, build, w: +w, scale: +scale });
  if (fold) await setFold(r, T, fold);
  await r.go('?p=wtlb:' + T + ':' + n, 1200); await settle(r);
  const p = await para(r, T, n);
  note(engine, build, fold ? 'FOLDED' : 'open', JSON.stringify(p), JSON.stringify(await folds(r, T)));
  check(p && p.h > 0 && p.top >= (p.headShown ? p.headBottom : p.col) - 2 && p.top < 700, 'passage ' + n + ' on show and not behind the head', p && [p.top, p.headBottom]);
  await r.shot('answers-q15a-' + n + (fold ? '-folded' : '-open'));
  await sleep(4500); note('   after 5 s', JSON.stringify(await para(r, T, n)));
  await r.close();
}
await done();
