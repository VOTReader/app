// an entry open in tab B; tab A deletes everything. case: idle | before (typed and saved before) | after (typed after)
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs');
const version = process.argv[2] || 'new', how = process.argv[3] || 'idle', engine = process.argv[4] || 'chromium';
(async () => {
  const s = await k.open({ version, engine }); const a = s.page;
  await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one.', 'Beta two.']), sd.entry('j_seed_2', 'Other', ['Other words.'])] } });
  const b = await s.ctx.newPage(); await k.go(s, '', b); await A.toEditor(b, 'Seeded');
  if (how === 'before') { await A.end(b, 0); await b.keyboard.type(' typed before', { delay: 30 }); await k.sleep(2500); }
  await A.deleteAll(a); await k.sleep(300);
  k.log('after delete, on disk:', A.words(await k.disk(a, 'vot-journal')), '| ls keys', await a.evaluate(() => Object.keys(localStorage).join(',')));
  await k.sleep(500); await k.shot(b, 'j4-' + version + '-' + how + '-b');
  k.log('b shows:', (await k.text(b)).replace(/\s+/g, ' ').slice(0, 260));
  if (how === 'after') { await A.end(b, 0); await b.keyboard.type(' typed after', { delay: 30 }); await k.sleep(2600); k.log('draft', (await b.evaluate(() => localStorage.getItem('vot-journal-draft')) || '').slice(0, 300)); }
  // hide it, then load it again
  await b.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await k.sleep(400);
  k.log('draft after hide', (await b.evaluate(() => localStorage.getItem('vot-journal-draft')) || 'none').slice(0, 160));
  await b.reload(); await k.up(b); await k.sleep(2000);
  k.log('RESULT', version, engine, how, 'after B is loaded again:', A.words(await k.disk(b, 'vot-journal')), '| b at', (await k.names(b)).slice(0, 3).join(' | '), '| stats', JSON.stringify(await k.disk(b, 'vot-journal-stats')));
  if (s.errors.length) k.log(s.errors.slice(0, 5));
  await s.close();
})().catch((e) => { console.error('FAILED', version, how, e); process.exit(1); });
