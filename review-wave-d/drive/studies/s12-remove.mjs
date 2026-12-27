// Remove in the selection's sheet, on the copy it was made on and on the other copy
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const r = await reader({ engine, build, w: 390, h: 780 });
const p = r.page;
const TB = { within: '[aria-label$="Text selection actions"]' };
const kept = async () => (await r.kept()).marks.map((m) => m.k.replace('study:matthew-16:', '') + ' ' + m.color + ' "' + m.text + '"');
await r.go('?p=study:matthew-16:1', 1500);
for (const [make, back, layout] of [['panel-s0', 'panel-s0', 'At the end'], ['panel-s0', '18-s0', 'In the text'], ['18-s0', 'panel-s0', 'At the end']]) {
  await r.layout(make === 'panel-s0' ? 'At the end' : 'In the text');
  await r.choose('study:matthew-16:' + make, 'ekklesia');
  await r.press(/^yellow highlight/, TB); const a = await kept();
  await r.layout(layout);
  await r.choose('study:matthew-16:' + back, 'ekklesia');
  const names = ((await r.toolbar()) || []).filter((x) => /Remove|\*/.test(x));
  await r.press(/^Remove/, TB); await r.shot('studies-12-' + make + '-' + back);
  const asks = await r.toolbar();
  const yes = await r.press(/^Yes, remove/, { soft: true });
  note(make, '->', back, names, 'made', a, 'asks', (asks || []).slice(-3), 'after', await kept(), await r.toast());
  await p.evaluate(() => getSelection().removeAllRanges()); await sleep(400);
}
note('errors', r.errors);
await done();
