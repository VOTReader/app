import { reader, note, done, sleep, choose, colour } from './kit.mjs';
for (const engine of ['chromium', 'webkit']) {
  const r = await reader({ engine });
  await r.go('?p=wtlb:regarding-pride:6', 2500);
  note(await choose(r, 'wtlb:regarding-pride:6', 5, 40));
  await sleep(900);
  note(engine, (await r.names()).slice(-20)); await r.shot('answers-sel0');
  await colour(r); note(await r.page.evaluate(() => JSON.stringify(AnnotationStore.all())));
  await r.shot('answers-sel1');
  await r.close();
}
await done();
