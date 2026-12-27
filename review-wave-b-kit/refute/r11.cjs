// an EMPTY phone: restore, Undo, killed in the middle; the next start (and what comes seconds later). usage: r11.cjs <ms after Undo> ; env V SLOW STAND (ms the sheet stands first)
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, records, ls, undoNow, HERE } = require('./base.cjs');
const [ms] = process.argv.slice(2); const V = process.env.V || 'walk';
(async () => {
  const dir = fs.mkdtempSync(HERE + 'prof-r11-');
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(1500); const before = await L.all(p);
  await A.yourData(p); await pick(p, DORA); k.log(V, 'asked:', (await k.text(p, '[role=dialog]') || '').replace(/\n+/g, ' / ').slice(0, 120)); await k.press(p, /^Restore$/, { after: 0, quiet: true }); await result(p); await k.sleep(+(process.env.STAND || 7000));
  k.log('   restored', br(await L.all(p)), '|', (await sheet(p)).slice(0, 120)); await slow(p, +(process.env.SLOW || 40)); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms);
  k.kill(dir); await k.sleep(500); await s.close();
  s = await k.open({ version: V, dir }); p = s.page; await k.go(s); for (const t of [1000, 4000, 5000]) { await k.sleep(t); k.log('   next start +' + t, br(await L.all(p)), '| sheet', (await sheet(p)).slice(0, 110), '| says', (await say(p)).slice(0, 160).replace(/\n/g, ' '), JSON.stringify(await records(p))); }
  if (/Undo/.test(await sheet(p))) { await undoNow(p); for (const t of [500, 7000]) { await k.sleep(t); const l = await L.all(p); k.log('   UNDONE +' + t, br(l), '| differs from before in', L.diff(before, l).join(', ') || 'nothing', '| sheet', (await sheet(p)).slice(0, 80), '| says', (await say(p)).slice(0, 120)); } }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
