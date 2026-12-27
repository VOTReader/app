// add old-anna to ben's phone, open anna's entry, look at each card, tap the bookmark cards. env V E T W S
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path'); const { pick, result } = require('./b2.cjs');
const env = process.env, E = env.E || 'chromium', tag = ['b13', env.V || 'fix', E, env.T || 'dark', env.W || 390, env.S || ''].join('-');
(async () => {
  const dir = E === 'webkit' ? k.tmp('b13') : undefined, s = await k.open({ version: env.V || 'fix', engine: E, dir, theme: env.T || 'dark', width: +(env.W || 390), scale: env.S }); const p = s.page; await k.go(s);
  await L.make(p, 'ben'); await p.reload(); await k.up(p); await k.sleep(400); await A.yourData(p); await pick(p, path.resolve('../files/old-anna.votbak')); await k.press(p, /^Add what is missing/, { quiet: true }); await result(p); await k.press(p, 'Done', { exact: true, quiet: true }); await k.sleep(500);
  await p.goto(s.base); await k.up(p); await k.press(p, 'Yours', { quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.sleep(600); await k.shot(p, tag + '-0hub'); k.log((await k.names(p)).join(' | ').slice(0, 500));
  await k.press(p, /anna entry/, { quiet: true }); await k.sleep(1500); await k.shot(p, tag + '-1');
  const t = (await k.text(p)).replace(/\n+/g, ' / '); k.log('ENTRY', t.slice(0, 1500)); 
  await p.evaluate(() => { const e = document.querySelector('.screen-scroll'); e.scrollTop = 620; }); await k.sleep(500); await k.shot(p, tag + '-2'); await p.evaluate(() => { const e = document.querySelector('.screen-scroll'); e.scrollTop = 99999; }); await k.sleep(500); await k.shot(p, tag + '-3');
  const cards = (await k.names(p)); k.log('names', cards.join(' | ').slice(0, 1200));
  if (s.errors.length) k.log('errors', [...new Set(s.errors)].slice(0, 3)); await s.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', tag, e.message.slice(0, 500)); process.exit(1); });
