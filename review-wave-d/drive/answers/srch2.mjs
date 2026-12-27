import { reader, note, done, sleep, holdMeta } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'd' }); const m = await holdMeta(r);
await r.go('', 800); note((await r.names()).slice(0, 8));
await r.press('Search', { soft: true, wait: 4000 }); await sleep(400);
const t0 = Date.now(); await r.page.fill('input[type=search], .search-input, input[type=text]', process.argv[2] || 'the prideful man who considers himself righteous'); await r.page.keyboard.press('Enter');
for (let i = 0; i < 25; i++) { await sleep(400); const n = await r.names(); if (n.some((x) => /Regarding Pride/.test(x))) { note(Date.now() - t0, n.slice(3, 24)); break; } if (i === 24) note('none', n); }
await r.shot('answers-srch2'); note(m.st, r.errors); await r.close(); await done();
