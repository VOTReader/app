// an entry open in tab B; tab A puts a backup in place of everything, or adds one. case: idle | before | after ; env V E MODE FILE SAME
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs'), B2 = require('./b2.cjs'), fs = require('fs');
const V = process.env.V || 'new', E = process.env.E || 'chromium', MODE = process.env.MODE || 'replace', how = process.argv[2] || 'idle', FILE = process.env.FILE || '../files/new-ben.votbak';
(async () => {
  const dir = E === 'webkit' ? k.tmp('j6') : undefined; const s = await k.open({ version: V, engine: E, dir }); const a = s.page;
  await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one.', 'Beta two.']), sd.entry('j_seed_2', 'Other', ['Other words.'])] } });
  const b = await s.ctx.newPage(); await k.go(s, '', b); await A.toEditor(b, 'Seeded');
  if (how === 'before') { await A.end(b, 0); await b.keyboard.type(' typed before', { delay: 30 }); await k.sleep(2500); }
  if (how === 'mid') { await A.end(b, 0); await b.keyboard.type(' typed just now', { delay: 20 }); }
  await a.bringToFront(); await A.yourData(a); await B2.pick(a, FILE);
  if (MODE === 'add') await k.press(a, /^Add what is missing/); else { await k.press(a, /^Replace/); await k.sleep(400); await k.press(a, /^Replace what is here/, { optional: true, ms: 2500 }); }
  await B2.result(a); k.log('after', MODE, 'on disk:', A.words(await k.disk(a, 'vot-journal')).slice(0, 400));
  await b.bringToFront(); await k.sleep(500); await k.shot(b, 'j6-' + V + '-' + how + '-b');
  k.log('b shows:', (await k.text(b)).replace(/\s+/g, ' ').slice(0, 220));
  if (how === 'after') { await A.end(b, 0); await b.keyboard.type(' typed after', { delay: 30 }); await k.sleep(2600); }
  k.log('draft', (await b.evaluate(() => localStorage.getItem('vot-journal-draft')) || 'none').slice(0, 220));
  k.log('disk now', A.words(await k.disk(b, 'vot-journal')).slice(0, 400));
  await b.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await k.sleep(400); await b.reload(); await k.up(b); await k.sleep(2000);
  k.log('RESULT', V, E, MODE, how, 'after B is loaded again:', A.words(await k.disk(b, 'vot-journal')).slice(0, 500)); k.log('  B at', (await k.names(b)).slice(0, 4).join(' | '), '| shows', (await k.text(b)).replace(/\s+/g, ' ').slice(0, 160));
  await a.reload(); await k.up(a); await k.sleep(800); k.log('  A again:', A.words(await k.disk(a, 'vot-journal')).slice(0, 200));
  if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 5)); await s.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', V, how, e.message.slice(0, 700)); process.exit(1); });
