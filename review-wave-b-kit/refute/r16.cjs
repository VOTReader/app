// as r2, but no kill: the reader only loads the page again (or closes the tab) while Undo works. usage: r16.cjs <mode> <ms after Undo> <same|other>; env V SLOW
const { k, L, A, pick, result, fs, DORA, ANNA, br, sheet, say, slow, choose, profile, records, writeEntry, undoNow, has } = require('./base.cjs');
const [mode, ms, file] = process.argv.slice(2); const V = process.env.V || 'walk', W = 'Written after the Undo that was cut.';
(async () => {
  const dir = profile('r16', V);
  const s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(p); await pick(p, DORA); await choose(p, mode); await result(p); await slow(p, +(process.env.SLOW || 40)); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms);
  const q = await s.ctx.newPage(); await p.close(); p = q; await k.go(s, '', p); await k.sleep(2500);
  k.log(V, mode, 'tab closed', ms, 'ms into Undo; opened again:', br(await L.all(p)), '| sheet', (await sheet(p)).slice(0, 90), JSON.stringify(await records(p)));
  await k.press(p, /^(Keep it as it is|Done)/, { quiet: true, optional: true, ms: 1500 }); await k.sleep(400);
  await writeEntry(p, W); k.log('   wrote; there', has(await L.all(p), W), br(await L.all(p)));
  await p.goto(s.base); await k.up(p); await A.yourData(p); await pick(p, file === 'other' ? ANNA : DORA); await choose(p, mode); await result(p); k.log('   restored', file, br(await L.all(p)), '| sheet', (await sheet(p)).slice(0, 330));
  await undoNow(p); const l = await L.all(p); k.log('   UNDONE', br(l), '| ENTRY THERE', has(l, W), '| said', (await say(p)).slice(0, 90), '| sheet', (await sheet(p)).slice(0, 90));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
