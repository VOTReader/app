import { reader, note, done, sleep, holdMeta } from './kit.mjs';
for (const hold of [false, true]) {
  const r = await reader({ engine: 'chromium', build: 'd' }); const m = hold ? await holdMeta(r) : null;
  await r.go('?p=wtlb:regarding-pride:1', 1200);
  await r.press('Home'); await sleep(300); await r.press('Search'); await sleep(400);
  await r.page.fill('input[type=search], .search-input, input[type=text]', 'pride goes before a fall'); await r.page.keyboard.press('Enter');
  for (let i = 0; i < 10; i++) { await sleep(900); const n = await r.names(); note(hold, i, n.length, n.slice(5, 14)); if (n.length > 14) break; }
  await r.shot('answers-srch0-' + hold); note(m && m.st, r.errors); await r.close();
}
await done();
