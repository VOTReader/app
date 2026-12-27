import { reader, note, done, sleep } from './kit.mjs';
for (const engine of ['webkit', 'chromium']) {
const r = await reader({ engine, build: 'd' });
await r.go('?p=study:matthew-16:28', 1200);
note(engine, await r.where(), await r.top());
await r.page.evaluate(() => { window.__m = 0; addEventListener('touchmove', () => window.__m++, true); });
await r.drag(340, 400, 40, 410, { ms: 180 }); await sleep(1500);
note('swiped left', await r.where(), await r.page.evaluate(() => window.__m));
await r.shot('studies-t02');
await r.close();
}
await done();
