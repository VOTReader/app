// tab B opened in the middle of A's Replace: an OLD entry is opened in the editor there and nothing is changed; A ends; B is loaded again. Does the old entry come back into the new library?
// usage: r8.cjs <ms after the tap when B opens> ; env V SLOW READ=1 (only opened to read)
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, has, records } = require('./base.cjs');
const [ms] = process.argv.slice(2); const V = process.env.V || 'walk';
(async () => {
  const dir = profile('r8', V);
  const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(a); await pick(a, DORA); await slow(a, +(process.env.SLOW || 150)); const t0 = Date.now(); await choose(a, 'replace'); await k.sleep(+ms);
  const b = await s.ctx.newPage(); await k.go(s, '', b); k.log(V, 'B is up at', Date.now() - t0, '| B says:', (await say(b)).slice(0, 60));
  await k.press(b, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(b, /^Journal/, { optional: true, ms: 1500, quiet: true });
  if (process.env.READ) await k.press(b, /^ben/, { quiet: true }); else { await k.press(b, /^Entry options/, { quiet: true }); await k.press(b, 'Edit', { exact: true, quiet: true }); }
  await k.sleep(700); k.log('   B at', Date.now() - t0, 'shows', JSON.stringify(await A.vals(b)).slice(0, 80));
  await result(a).catch((e) => k.log('A no result', e.message.slice(0, 80))); k.log('   A done at', Date.now() - t0, br(await L.all(a)));
  await k.sleep(1500); await b.bringToFront(); await b.reload(); await k.up(b); await k.sleep(3000); const l = await L.all(b);
  k.log('   B loaded again:', br(l), '| entries not in the backup:', (l['vot-journal'].list || []).filter((e) => !/dora/.test(e.id)).map((e) => e.title || e.id).join(', ') || 'none', '| without photo', br(l).split('without photo ')[1], '| draft', (await b.evaluate(() => localStorage.getItem('vot-journal-draft') || '')).slice(0, 60));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
