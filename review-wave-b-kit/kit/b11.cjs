// the way to a liked song, a playlist and a place in a recording, by hand. env V
const k = require('./kit.cjs'), L = require('./lib.cjs');
(async () => {
  const s = await k.open({ version: process.env.V || 'old' }); const p = s.page; await k.go(s);
  await k.press(p, 'Listen', { exact: true }); await k.press(p, /^Songs of the Letters/); await k.sleep(1500); k.log('1', (await k.names(p)).join(' | ').slice(0, 900));
  const n = (await k.names(p)); const first = n.find((x) => /^Volume One/.test(x)); if (first) { await k.press(p, new RegExp('^' + first.slice(0, 12))); await k.sleep(1200); k.log('2', (await k.names(p)).join(' | ').slice(0, 900)); }
  await k.shot(p, 'b11-songs'); k.log(JSON.stringify((await L.all(p))['vot-audio-library'] || null).slice(0, 400)); await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
