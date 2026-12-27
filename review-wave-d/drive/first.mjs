import { reader, check, note, done, sleep } from './lib.mjs';
for (const engine of ['chromium', 'webkit']) {
  const r = await reader({ engine, w: 390, h: 780 });
  const t0 = Date.now();
  await r.go('');
  note(engine, 'home in', Date.now() - t0, await r.where(), (await r.names()).slice(0, 30));
  await r.shot('home');
  await r.go('?p=bible:john:3:16', 1500);
  note(engine, await r.where(), 'top', await r.top(), await r.names());
  await r.shot('john316');
  note('errors', r.errors);
  await r.close();
}
await done();
