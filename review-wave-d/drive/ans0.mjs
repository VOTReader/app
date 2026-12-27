import { reader, check, note, done, sleep } from './lib.mjs';
const r = await reader({ engine: 'chromium', w: 390, h: 780 });
await r.go('?p=wtlb:baptism:1', 2500);
note(await r.where(), await r.names());
note(await r.page.evaluate(() => Object.keys(window).filter((k) => /answers/i.test(k))));
await r.shot('ans-baptism');
note(r.errors);
await done();
