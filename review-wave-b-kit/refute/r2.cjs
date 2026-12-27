// restore -> Undo cut short by a kill -> the sheet closed ("Keep it as it is" / Done) -> an entry written -> restore again (same | other file) -> Undo. Is the entry there?
// usage: r2.cjs <mode> <ms after Undo> <same|other> ; env V SLOW WAIT
const { k, L, A, pick, result, fs, DORA, ANNA, br, sheet, say, slow, choose, profile, records, ls, undoNow, writeEntry, has } = require('./base.cjs');
const [mode, ms, which] = process.argv.slice(2); const V = process.env.V || 'walk';
const W = 'Written after the cut Undo';
(async () => {
  const dir = profile('r2', V);
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(p); await pick(p, DORA); await choose(p, mode); await result(p);
  await k.sleep(+(process.env.WAIT || 0)); await slow(p, +(process.env.SLOW || 40)); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms);
  k.kill(dir); await k.sleep(500); await s.close();
  s = await k.open({ version: V, dir }); p = s.page; await k.go(s); await k.sleep(2500);
  k.log(V, mode, which, 'after the kill:', br(await L.all(p)), '\n   sheet:', await sheet(p));
  await k.press(p, /^(Keep it as it is|Done)/, { quiet: true, optional: true, ms: 2000 }); await k.sleep(800);
  await writeEntry(p, W + ', before the next restore.');
  k.log('   entry on the disk:', has(await L.all(p), W), 'records', JSON.stringify(await records(p)));
  await p.goto(s.base); await k.up(p); await k.sleep(1500); k.log('   sheet at a new start:', await sheet(p));
  await A.yourData(p); await pick(p, which === 'same' ? DORA : ANNA); await choose(p, mode); await result(p);
  k.log('   restored again:', br(await L.all(p)), 'entry there:', has(await L.all(p), W), '\n   sheet:', (await sheet(p)).slice(0, 400));
  await undoNow(p); const l = await L.all(p);
  k.log('   after Undo:', br(l), 'ENTRY THERE:', has(l, W), '| said:', await say(p), '\n   sheet:', await sheet(p), '\n   records', JSON.stringify(await records(p)));
  if (/Undo/.test(await sheet(p))) { await k.shot(p, 'r2-second-sheet'); await undoNow(p); const l2 = await L.all(p); k.log('   after the Undo that sheet offers:', br(l2), 'ENTRY THERE:', has(l2, W)); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 800)); process.exit(1); });
