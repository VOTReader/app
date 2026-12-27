// claim 1: how long must the result sheet have stood before Undo, for the kill to leave no sheet? usage: r1.cjs <mode> <wait on the sheet, ms> <ms after Undo> ; env V SLOW
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, records, ls, undoNow } = require('./base.cjs');
const [mode, wait, ms] = process.argv.slice(2); const V = process.env.V || 'new';
(async () => {
  const dir = profile('r1', V);
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(600); const before = await L.all(p);
  await A.yourData(p); await pick(p, DORA); await choose(p, mode); await result(p);
  await k.sleep(+wait); await slow(p, +(process.env.SLOW || 40)); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms);
  k.kill(dir); await k.sleep(500); await s.close();
  s = await k.open({ version: V, dir }); p = s.page; await k.go(s); await k.sleep(2500);
  k.log(V, mode, 'waited', wait, 'killed', ms, '| AGAIN', br(await L.all(p)), '\n   sheet:', await sheet(p), '| said:', await say(p), '\n   records', JSON.stringify(await records(p)), JSON.stringify(await ls(p)));
  if (/Undo/.test(await sheet(p))) { await undoNow(p); const l = await L.all(p); k.log('   UNDONE', br(l), '| differs:', L.diff(before, l).join(', ') || 'nothing'); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
