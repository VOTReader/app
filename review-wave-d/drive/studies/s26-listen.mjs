// Listen > Studies at 360, plain and at 180 %
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
for (const scale of [1, 1.8]) {
  const r = await reader({ engine, build, w: 360, h: 780, scale });
  const p = r.page;
  await r.go('', 1000);
  await r.press(/^Listen$/, { after: 1200 });
  if (scale === 1) note((await r.names()).slice(0, 30));
  await r.press(/Studies/, { after: 2200 }); await r.shot('studies-26-list-' + scale);
  await r.press(new RegExp('^Open ' + (process.argv[4] || 'YahuShua The Messiah, The Lamb')), { after: 1800 });
  note(await r.where(), (await r.names()).slice(0, 40));
  const only = await p.evaluate(() => [...document.querySelectorAll('.audio-collection-text-only-link')].map((e) => { const b = e.getBoundingClientRect(); return { t: e.textContent.trim().slice(0, 50), align: getComputedStyle(e).textAlign, h: Math.round(b.height), y: Math.round(b.top) }; }));
  note('text only rows', only.length, only.slice(0, 5));
  await r.shot('studies-26-a-' + scale);
  if (only.length) { await p.evaluate(() => document.querySelector('.audio-collection-text-only-link').scrollIntoView({ block: 'center' })); await sleep(400); await r.shot('studies-26-b-' + scale); }
  if (r.errors.length) note(r.errors);
  await r.close();
}
await done();
