import { reader, check, note, done, sleep, fromHome, state, cam, spot, goTo, settled } from './w.mjs';
for (const engine of ['chromium', 'webkit']) {
  const r = await reader({ engine, w: 390, h: 780 });
  let t = Date.now();
  await fromHome(r);
  note(engine, 'web up in', Date.now() - t, await cam(r), await state(r));
  await r.shot('weba-first');
  t = Date.now();
  await goTo(r, 'John 3:16');
  note('goto', Date.now() - t, await state(r), await cam(r));
  await r.shot('weba-john');
  note('names', await r.names());
  note('errors', r.errors);
  await r.close();
}
await done();
