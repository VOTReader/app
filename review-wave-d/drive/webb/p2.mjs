// after a line of a passage's second verse: does the next card still say which row he came from?
import { reader, check, note, done, sleep, openWeb, card, line, rows, row, cardUp } from './kit.mjs';
const [, , engine = 'chromium', builds = 'd,main'] = process.argv;
for (const build of builds.split(',')) {
  for (const [q, v, other, here] of [['?p=bible:john:3:16&web=verses:3', 'from 3:17', 'Luke 19:10', 'John 3:17'], ['?p=bible:john:3:16&web=verses:3', 'from 3:16', 'Romans 5:8', 'John 3:16'], ['?p=bible:john:3:16&web=verses:3', 'from 3:18', 'Romans 8:1', 'John 3:18']]) {
    const r = await reader({ engine, build });
    if (build === 'main') { // main's address names one verse: open the passage by Go to
      const { fromHome, goTo } = await import('./kit.mjs'); await fromHome(r); await goTo(r, 'John 3:16-18'); await cardUp(r);
    } else await openWeb(r, q);
    const all = await rows(r);
    const i = all.findIndex((x) => x.startsWith(other + ' ') && x.includes(v));
    const { openRow, rowAct } = await import('./kit.mjs');
    await openRow(r, i); await rowAct(r);
    const c = await card(r);
    const rs = await rows(r);
    note(build, engine, `John 3:16-18 → ${all[i]} →`, line(c));
    note('     its row for where he came from:', rs.filter((x) => x.startsWith('John 3:1')).join(' | '), ' first rows:', rs.slice(0, 4).join(' | '));
    check(c.came.includes(here), `${build}: ${here} says "you came from here"`, c.came);
    if (v === 'from 3:17') await r.shot('webb-p2');
    await r.close();
  }
}
await done();
