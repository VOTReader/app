// an Undo cut short, taken again and cut short again (N times), then let through. usage: r3.cjs <mode> <ms1,ms2,...> ; env V SLOW E
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, records, ls, undoNow } = require('./base.cjs');
const [mode, list] = process.argv.slice(2); const V = process.env.V || 'walk', SLOW = +(process.env.SLOW || 40);
(async () => {
  const dir = profile('r3', V);
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(600); const before = await L.all(p);
  await A.yourData(p); await pick(p, DORA); await choose(p, mode); await result(p);
  for (const ms of list.split(',')) {
    await slow(p, SLOW); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms);
    k.kill(dir); await k.sleep(500); await s.close();
    s = await k.open({ version: V, dir }); p = s.page; await k.go(s); await k.sleep(2500);
    k.log(V, mode, 'killed', ms, '| AGAIN', br(await L.all(p)), '| sheet:', (await sheet(p)).slice(0, 90), '| said:', await say(p), JSON.stringify(await records(p)));
    if (!/Undo/.test(await sheet(p))) break;
  }
  if (/Undo/.test(await sheet(p))) { await undoNow(p); const l = await L.all(p); k.log('   UNDONE', br(l), '| differs:', L.diff(before, l).join(', ') || 'nothing', '| sheet', await sheet(p), '| said', await say(p), JSON.stringify(await records(p))); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
