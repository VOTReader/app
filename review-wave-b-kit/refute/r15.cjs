// after an Undo cut by a kill: what does the health check say some seconds into the next start? usage: r15.cjs <ms after Undo> <keep|look>; env V SLOW
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, records } = require('./base.cjs');
const [ms, then] = process.argv.slice(2); const V = process.env.V || 'walk';
(async () => {
  const dir = profile('r15', V);
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(p); await pick(p, DORA); await choose(p, 'replace'); await result(p); await k.sleep(8000); await slow(p, +(process.env.SLOW || 40)); await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms); k.kill(dir); await k.sleep(500); await s.close();
  s = await k.open({ version: V, dir }); p = s.page; await k.go(s); await k.sleep(2500); k.log(V, 'next start:', br(await L.all(p)), '| sheet', (await sheet(p)).slice(0, 100));
  if (then === 'keep') await k.press(p, /^(Keep it as it is|Done)/, { quiet: true, optional: true, ms: 1500 });
  for (let i = 0; i < 6; i++) { await k.sleep(1500); const t = await say(p); if (t) { k.log('   says at', (i + 1) * 1.5, 's:', t.slice(0, 300)); break; } } k.log('   then:', br(await L.all(p)), '| sheet', (await sheet(p)).slice(0, 60), '| says', (await say(p)).slice(0, 300).replace(/\n/g, ' '), '| dialogs', (await p.evaluate(() => [...document.querySelectorAll('[role=dialog]')].map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 260)).join(' || '))));
  await k.shot(p, 'refute-r15-' + V); await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
