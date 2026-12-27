// claim 3 with the entry closed by Done in tab B before A's restore ends. usage: r9.cjs <mode> <ms when B opens> ; env V SLOW NODONE
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, has, records } = require('./base.cjs');
const [mode, ms] = process.argv.slice(2); const V = process.env.V || 'walk', W = 'WORDS FROM TAB B';
(async () => {
  const dir = profile('r9', V);
  const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(a); await pick(a, DORA); await slow(a, +(process.env.SLOW || 250)); const t0 = Date.now(); await choose(a, mode); await k.sleep(+ms);
  const b = await s.ctx.newPage(); await k.go(s, '', b); const up = Date.now() - t0;
  await k.press(b, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(b, /^Journal/, { optional: true, ms: 1500, quiet: true }); await k.press(b, /^New entry/, { quiet: true }); await k.sleep(300);
  await A.area(b, 0).focus(); await b.keyboard.type(W, { delay: 15 }); await k.sleep(2300); const saved = has(await L.all(b), W);
  if (!process.env.NODONE) { await k.press(b, 'Done', { exact: true, quiet: true }); await k.sleep(700); }
  k.log(V, mode, 'B up at', up, '; wrote, on disk', saved, 'at', Date.now() - t0, '| done pressed:', !process.env.NODONE, '| A still at it:', !/Backup (added|restored)/.test(await k.text(a)));
  await result(a).catch((e) => k.log('A no result', e.message.slice(0, 80))); k.log('   A done at', Date.now() - t0, br(await L.all(a)));
  await k.sleep(1000); await b.bringToFront(); await b.reload(); await k.up(b); await k.sleep(2500); const l = await L.all(b);
  k.log('   B loaded again:', br(l), '| WORDS OF B THERE:', has(l, W));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
