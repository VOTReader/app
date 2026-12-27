// the row he came along, with a filter that hides its line: kept (as the code says) or gone?
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, row, cardUp, openRow, rowAct } from './kit.mjs';
const [, , engine = 'chromium', builds = 'd,main'] = process.argv;
for (const build of builds.split(',')) for (const v of ['3:17', '3:16']) {
  const r = await reader({ engine, build });
  await fromHome(r); await goTo(r, 'John 3:16-18'); await cardUp(r);
  const want = v === '3:17' ? 'Luke 19:10' : 'Romans 5:8';
  const all = await rows(r); const i = all.findIndex((x) => x.startsWith(want + ' ') && x.includes('from ' + v));
  await openRow(r, i); await rowAct(r);
  note(build, line(await card(r)));
  await r.press(/^Filters/, { after: 600 });
  await r.press('Old to New', { after: 500 });
  await r.press('Close the filters', { after: 900 });
  const c = await card(r); note('   filtered:', line(c), c.filt); note('   rows', (await rows(r)).join(' | '));
  check((await rows(r)).some((x) => x.startsWith('John ' + v)), `${build}: with "Old to New" on, the row back to John ${v} (the way he came) stands`);
  await r.close();
}
await done();
