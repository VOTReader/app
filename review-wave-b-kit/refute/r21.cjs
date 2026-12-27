// Safari's engine: restore -> Undo cut (kill, or END=close: the tab closed) -> started again -> the sheet's Undo; THEN=keep: Keep it as it is, write, restore the same file, Undo
// usage: r21.cjs <mode> <ms after Undo> ; env V SLOW END THEN
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, records, writeEntry, undoNow, has } = require('./base.cjs');
const [mode, ms] = process.argv.slice(2); const V = process.env.V || 'walk', W = 'Written after the Undo that was cut.', E = 'webkit';
(async () => {
  const dir = k.tmp('r21');
  let s = await k.open({ version: V, dir, engine: E }); let p = s.page; await k.go(s); await L.make(p, 'ben'); await p.reload(); await k.up(p); await k.sleep(800); const before = await L.all(p);
  await A.yourData(p); await pick(p, DORA); await choose(p, mode); await result(p); await k.sleep(+(process.env.WAIT || 0)); await slow(p, +(process.env.SLOW || 60)); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms);
  if (process.env.END === 'close') { const q = await s.ctx.newPage(); await p.close(); p = q; await k.go(s, '', p); }
  else { k.kill(dir); await k.sleep(900); await s.close().catch(() => {}); s = await k.open({ version: V, dir, engine: E }); p = s.page; await k.go(s); }
  await k.sleep(2500); k.log('webkit', V, mode, process.env.END || 'killed', ms, 'ms into Undo; again:', br(await L.all(p)), '\n   sheet', (await sheet(p)).slice(0, 200), JSON.stringify(await records(p)).slice(0, 160));
  if (process.env.THEN === 'keep') {
    await k.press(p, /^(Keep it as it is|Done)/, { quiet: true, optional: true, ms: 1500 }); await k.sleep(400); await writeEntry(p, W); k.log('   wrote; there', has(await L.all(p), W));
    await p.goto(s.base); await k.up(p); await A.yourData(p); await pick(p, DORA); await choose(p, mode); await result(p); k.log('   restored again', br(await L.all(p)));
  }
  if (/Undo/.test(await sheet(p))) { await undoNow(p); const l = await L.all(p); k.log('   UNDONE', br(l), '| differs from before in', L.diff(before, l).join(', ') || 'nothing', '| ENTRY THERE', has(l, W), '| said', (await say(p)).slice(0, 90), '| sheet', (await sheet(p)).slice(0, 90)); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
