import { reader, note, done, keysOn } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'd' });
for (const q of process.argv.slice(2)) { await r.go(q, 1500); note(q, (await r.where()).title, (await keysOn(r, 400)).filter((_, i) => i % 5 === 0).slice(0, 14)); }
await done();
