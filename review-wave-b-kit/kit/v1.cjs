// voice note: names on the sheet at each step. env E V W SC TH
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs'), fs = require('fs');
const V = process.env.V || 'new', E = process.env.E || 'chromium', W = +(process.env.W || 390), SC = process.env.SC || '', TH = process.env.TH || 'dark';
(async () => {
  const dir = k.tmp('v1'); const s = await k.open({ version: V, engine: E, dir, width: W, height: W === 360 ? 740 : 844, scale: SC, theme: TH }); const p = s.page; const tag = ['v1', V, E, W, SC || 1, TH].join('-');
  await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one.', 'Beta two.'])] } });
  k.log('mediaDevices', await p.evaluate(() => [!!navigator.mediaDevices, typeof MediaRecorder, navigator.vendor].join(' ')));
  await A.toEditor(p, 'Seeded'); await A.end(p, 0);
  let had = new Set(await k.names(p)); const say = async (x) => { const now = await k.names(p); k.log(x, '=> new:', now.filter((n) => !had.has(n)).join(' | ').slice(0, 300), '||', (await k.text(p, '[role=dialog]') || '').replace(/\s+/g, ' ').slice(0, 160)); had = new Set(now); };
  await k.press(p, 'Voice', { exact: true }); await k.sleep(1500); await say('Voice'); await k.shot(p, tag + '-1');
  await k.sleep(2000);
  await k.press(p, /^Pause/, { optional: true, ms: 1500 }); await k.sleep(500); await say('Pause'); await k.shot(p, tag + '-2');
  await k.press(p, /^(Resume|Continue|Go on)/, { optional: true, ms: 1500 }); await k.sleep(1500); await say('Resume');
  await k.press(p, /^(Stop|Finish|Done)/, { within: '[role=dialog]', optional: true, ms: 1500 }); await k.sleep(900); await say('Stop'); await k.shot(p, tag + '-3');
  k.log('media', JSON.stringify(await k.media(p)));
  await k.press(p, /^(Save|Add|Insert|Keep)/, { within: '[role=dialog]', optional: true, ms: 1500 }); await k.sleep(900); await say('Save'); await k.shot(p, tag + '-4');
  k.log('media', JSON.stringify(await k.media(p)), '\n blocks', JSON.stringify((await k.disk(p, 'vot-journal')).list[0].blocks).slice(0, 600));
  await k.press(p, 'Done', { exact: true }); await k.sleep(800); await k.shot(p, tag + '-5'); await say('Done');
  if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 5)); await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', V, e.message.slice(0, 700)); process.exit(1); });
