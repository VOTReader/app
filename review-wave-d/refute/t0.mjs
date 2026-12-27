import { reader, check, note, done, sleep } from './lib.mjs';
for (const engine of ['chromium', 'webkit']) {
  const r = await reader({ engine, build: 'fix' });
  await r.go('');
  note(engine, r.name, await r.names());
  await r.close();
}
await done();
