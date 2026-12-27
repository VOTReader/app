/* 60: the same places drawn by d and by main, compared dot by dot */
import { reader, check, note, done, sleep, openWeb, goReal, slid, cam, settled, KEEP, SHOTS } from './w.mjs';
import { execSync } from 'node:child_process';
const [engine, theme] = (process.argv[2] || 'chromium:dark').split(':');
const pics = {};
for (const build of ['main', 'd']) {
  const r = await reader({ engine, build, theme, w: 1280, h: 800, settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
  await openWeb(r); await r.page.mouse.move(640, 20); await settled(r); await sleep(700); const at = [];
  const shot = async (n) => { await r.page.mouse.move(640, 20); await settled(r); await sleep(900); at.push(await r.shot('weba-same-' + n)); };
  await shot('whole');
  await r.page.mouse.move(700, 420); for (let i = 0; i < 6; i++) { await r.page.mouse.wheel(0, -240); await sleep(160); } await settled(r); await shot('near');
  for (let i = 0; i < 10; i++) { await r.page.mouse.move(700, 420); await r.page.mouse.wheel(0, -240); await sleep(120); } await settled(r); note(build, 'nearest', (await cam(r)).ppv); await shot('nearest');
  await r.press(/^Whole web/, { after: 900, quiet: true }); await settled(r); await goReal(r, 'John 3:16'); await shot('verse');
  pics[build] = at; note(build, r.errors.slice(0, 2)); await r.close();
}
const crop = ['1280x330+0+50', '1280x330+0+50', '1280x330+0+50', '810x330+0+50'];
for (let i = 0; i < 4; i++) { const f = (p) => `\\( ${p} -crop ${crop[i]} +repage \\)`; let ae = ''; try { ae = execSync(`convert ${f(pics.main[i])} ${f(pics.d[i])} -metric AE -compare -format "%[distortion]" info:`).toString(); } catch (e) { ae = String(e.stdout || e); } const mx = execSync(`convert ${f(pics.main[i])} ${f(pics.d[i])} -compose difference -composite -colorspace Gray -format "%[fx:int(maxima*255)] mean %[fx:mean*255]" info:`).toString(); note(engine, theme, ['whole', 'near', 'nearest', 'verse'][i], 'dots that differ', ae, 'largest difference', mx); }
await done();
