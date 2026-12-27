// an entry open in tab B; tab A deletes that ONE entry. how: idle | before | after | done (B idle, then presses Done and writes another entry)
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs');
const version = process.argv[2] || 'new', how = process.argv[3] || 'idle', engine = process.argv[4] || 'chromium';
(async () => {
  const s = await k.open({ version, engine }); const a = s.page;
  await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one.', 'Beta two.']), sd.entry('j_seed_2', 'Other', ['Other words.'])] } });
  const b = await s.ctx.newPage(); await k.go(s, '', b); await A.toEditor(b, 'Seeded');
  if (how === 'before') { await A.end(b, 0); await b.keyboard.type(' typed before', { delay: 30 }); await k.sleep(2500); await a.reload(); await k.up(a); }
  await k.press(a, 'Yours', { optional: true, ms: 1500 }); await k.press(a, /^Journal/, { optional: true, ms: 1500 });
  await k.press(a, /^Entry options: Seeded/); await k.press(a, 'Delete entry'); await k.press(a, 'Continue'); await k.press(a, 'Continue'); await k.press(a, 'Delete entry'); await k.sleep(700);
  k.log('after delete, on disk:', A.words(await k.disk(a, 'vot-journal')), '| draft', (await a.evaluate(() => localStorage.getItem('vot-journal-draft')) || 'none').slice(0, 60));
  if (how === 'after') { await A.end(b, 0); await b.keyboard.type(' typed after', { delay: 30 }); await k.sleep(2600); k.log('b typed; on disk:', A.words(await k.disk(b, 'vot-journal'))); }
  if (how === 'done') { await k.press(b, 'Done'); await k.sleep(400); k.log('b after Done:', (await k.names(b)).slice(0, 8).join(' | ')); await k.press(b, /^Back to/, { optional: true, ms: 1500 }); await k.press(b, /^New entry/); await k.sleep(700); await A.area(b, 0).focus(); await b.keyboard.type('Another entry from B', { delay: 20 }); await k.sleep(2500); k.log('b wrote another; on disk:', A.words(await k.disk(b, 'vot-journal'))); }
  await b.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await k.sleep(400);
  await b.reload(); await k.up(b); await k.sleep(2000);
  k.log('RESULT', version, engine, how, 'after B is loaded again:', A.words(await k.disk(b, 'vot-journal')), '| b at', (await k.names(b)).slice(0, 3).join(' | '), '| draft', (await b.evaluate(() => localStorage.getItem('vot-journal-draft')) || 'none').slice(0, 60));
  if (s.errors.length) k.log(s.errors.slice(0, 5));
  await s.close();
})().catch((e) => { console.error('FAILED', version, how, e); process.exit(1); });
