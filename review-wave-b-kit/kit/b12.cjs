// find a song's id and what a star on the page keeps. env V
const k = require('./kit.cjs'), L = require('./lib.cjs');
(async () => {
  const s = await k.open({ version: process.env.V || 'old' }); const p = s.page; await k.go(s);
  await k.press(p, 'Listen', { exact: true }); await k.press(p, /^Songs of the Letters/); await k.sleep(1500); await k.press(p, /^♪?Volume One/); await k.sleep(1500);
  k.log('2', (await k.names(p)).join(' | ').slice(0, 700)); await k.shot(p, 'b12-songs');
  const more = (await k.names(p)).find((x) => /^(More|Song options|Options)/.test(x)); k.log('more:', more); if (more) { await k.press(p, more, { exact: true }); await k.sleep(500); k.log('3', (await k.names(p)).join(' | ').slice(-400)); await k.press(p, /^Save$/, { optional: true, ms: 1500 }); await k.sleep(900); }
  k.log(JSON.stringify((await L.all(p))['vot-audio-library'] || null).slice(0, 500)); await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
