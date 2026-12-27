// type, then delete the entry at once (as fast as the page lets), then: stay | reload | hide+reload after <ms>
const k = require('./kit.cjs'), sd = require('./seed.cjs'), A = require('./acts.cjs'), fs = require('fs');
const V = process.env.V || 'new', E = process.env.E || 'chromium', how = process.argv[2] || 'stay', ms = +(process.argv[3] || 0);
(async () => {
  const dir = E === 'webkit' ? k.tmp('j8') : undefined; const s = await k.open({ version: V, engine: E, dir }); const p = s.page;
  await A.seed(s, { 'vot-journal': { list: [sd.entry('j_seed_1', 'Seeded', ['Alpha one.', 'Beta two.']), sd.entry('j_seed_2', 'Other', ['Other words.'])] } });
  await A.toEditor(p, process.env.NEWONE ? undefined : 'Seeded');
  await A.end(p, 0); await p.keyboard.type(' typed and deleted', { delay: 25 });
  const t0 = Date.now(); const o = { after: 60 };
  await k.press(p, 'Done', { after: 30, exact: true }); await k.press(p, /^Entry options/, o); await k.press(p, 'Delete entry', o); await k.press(p, 'Continue', o); await k.press(p, 'Continue', o); await k.press(p, 'Delete entry', o); const took = Date.now() - t0;
  if (how === 'stay') await k.sleep(4000);
  if (how === 'hide') { await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); }); }
  await k.sleep(ms);
  const names = (await k.names(p)).slice(0, 4).join(' | '); const dr = (await p.evaluate(() => localStorage.getItem('vot-journal-draft')) || 'none').slice(0, 200);
  const d1 = A.words(await k.disk(p, 'vot-journal'));
  await p.reload(); await k.up(p); await k.sleep(1800);
  k.log('RESULT', V, E, how, ms, 'deleted in', took, 'ms | page', names, '| draft', dr, '| disk before the reload', d1, '| after', A.words(await k.disk(p, 'vot-journal')));
  if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 5)); await s.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', V, how, e.message.slice(0, 700)); process.exit(1); });
