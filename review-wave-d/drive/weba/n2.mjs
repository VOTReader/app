/* the same with the drawing kept in the canvas for the picture (preserveDrawingBuffer), to tell a black web from a black photograph */
import { reader, note, done, sleep } from './w.mjs';
import { execSync } from 'node:child_process';
const init = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { if (/webgl/.test(k)) { o = Object.assign({}, o, { preserveDrawingBuffer: true }); } const c = g.call(this, k, o); if (c && /webgl/.test(k) && !c.__n) { c.__n = 1; window.__draws = 0; for (const f of ['drawArrays', 'drawArraysInstanced', 'drawElements', 'drawElementsInstanced']) { const was = c[f]; if (was) c[f] = function () { window.__draws++; return was.apply(this, arguments); }; } } return c; }; };
for (const a of process.argv.slice(2)) {
  const [engine, build, w, h] = a.split(':'); const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true }, init });
  await r.go('', 600); await r.press(/^(The )?Scripture Web/, { after: 0, wait: 15000 }); const t0 = Date.now();
  await r.page.waitForFunction(() => document.querySelector('.sw-root') && !document.querySelector('.sw-loading'), null, { timeout: 60000 }); const up = Date.now() - t0;
  const out = [];
  for (const at of [800, 2500, 5000]) { while (Date.now() - t0 - up < at) await sleep(60); const p = await r.shot('weba-kept-' + at); const crop = +w > 500 ? '600x200+60+70' : '200x600+110+80'; out.push(at + ': ' + execSync(`convert ${p} -crop ${crop} -colorspace Gray -format "%[fx:int(mean*2550)/10] max %[fx:int(maxima*255)]" info:`).toString() + ' draws ' + await r.page.evaluate(() => window.__draws)); }
  note(engine, build, w + 'x' + h, 'up after', up, 'ms; brightness:', out.join(' | '), r.errors.slice(0, 3)); await r.close();
}
await done();
