/* the first drawing: pictures at 1, 3, 6, 10 s with nothing touched */
import { reader, note, done, sleep, SHOTS } from './w.mjs';
import { execSync } from 'node:child_process';
for (const a of process.argv.slice(2)) {
  const [engine, build, w, h] = a.split(':'); const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } });
  await r.go('', 600); await r.press(/^(The )?Scripture Web/, { after: 0, wait: 15000 }); const t0 = Date.now();
  await r.page.waitForFunction(() => document.querySelector('.sw-root') && !document.querySelector('.sw-loading'), null, { timeout: 60000 }); const up = Date.now() - t0;
  const out = [];
  for (const at of [800, 2500, 5000, 9000]) { while (Date.now() - t0 - up < at) await sleep(60); const p = await r.shot('weba-first-' + at); const big = +w > 1000; const crop = big ? '1000x250+100+120' : (+w > 500 ? '600x200+60+70' : '200x600+110+80'); out.push(at + ': ' + execSync(`convert ${p} -crop ${crop} -colorspace Gray -format "%[fx:int(mean*2550)/10] max %[fx:int(maxima*255)]" info:`).toString()); }
  note(engine, build, w + 'x' + h, 'up after', up, 'ms; brightness of the web:', out.join(' | '), r.errors.slice(0, 3)); await r.close();
}
await done();
