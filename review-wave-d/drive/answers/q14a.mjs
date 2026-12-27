// the details come late: (a) read on by hand, (b) in a landing on a passage, (c) at the page's top, (d) at the very end, (e) never
import { reader, check, note, done, sleep, lines, para, holdMeta, metaIn, settle, folds } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const T = 'regarding-pride';
{ // (a) read on, then the details
  const r = await reader({ engine, build }); const m = await holdMeta(r);
  await r.go('?p=wtlb:' + T + ':1', 1500);
  await r.scroll(9000); await sleep(400);
  const before = await lines(r), top0 = await r.top();
  m.let(); await metaIn(r); await sleep(500);
  const after = await lines(r); note(r.name, 'a) read on', top0, '->', await r.top(), 'asked', m.st.asked);
  for (let i = 0; i < before.length; i++) check(before[i] === after[i] || before[i].split(' ')[1] === after[i].split(' ')[1], 'line', before[i] + '  ||  ' + after[i]);
  await r.shot('answers-q14a'); note(r.errors); await r.close();
}
{ // (c) at the top: the page stays at the top
  const r = await reader({ engine, build }); const m = await holdMeta(r);
  await r.go('?p=wtlb:' + T + ':0', 1500); await r.scroll(0); await sleep(200);
  await r.shot('answers-q14c-before');
  m.let(); await metaIn(r); await sleep(500);
  check(await r.top() === 0, 'c) at the top it stays at the top', await r.top()); await r.shot('answers-q14c-after');
  await r.close();
}
{ // (d) at the very end
  const r = await reader({ engine, build }); const m = await holdMeta(r);
  await r.go('?p=wtlb:' + T + ':1', 1500);
  await r.scroll(10000000); await sleep(400);
  const b = await lines(r); await r.shot('answers-q14d-before');
  m.let(); await metaIn(r); await sleep(500);
  note('d) at the end', b, '->', await lines(r)); await r.shot('answers-q14d-after');
  await r.close();
}
{ // (e) never
  const r = await reader({ engine, build }); const m = await holdMeta(r);
  await r.go('?p=wtlb:' + T + ':1', 1500);
  await r.scroll(9000); await sleep(400); const b = await lines(r);
  m.let('fail'); await sleep(4500); await r.shot('answers-q14e');
  note('e) never', b[1], '->', (await lines(r))[1], 'hero', await r.text('.ans-hero'), 'asked', m.st.asked, r.errors.slice(0, 3));
  await r.close();
}
await done();
