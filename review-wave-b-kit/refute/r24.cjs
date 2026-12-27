// tab B is opened in the middle of A's UNDO of a Replace; an entry of the backup is only opened in its editor there. The Undo ends; B is loaded again. Is that entry of the backup in the reader's own library now?
// usage: r24.cjs <ms after Undo when B opens> ; env V SLOW
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile } = require('./base.cjs');
const [ms] = process.argv.slice(2); const V = process.env.V || 'walk';
(async () => {
  const dir = profile('r24', V);
  const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600); const before = await L.all(a);
  await A.yourData(a); await pick(a, DORA); await choose(a, 'replace'); await result(a); await slow(a, +(process.env.SLOW || 200)); const t0 = Date.now(); await k.press(a, 'Undo', { exact: true, after: 0 }); await k.sleep(+ms);
  const b = await s.ctx.newPage(); await k.go(s, '', b); k.log(V, 'B is up at', Date.now() - t0, 'ms of the Undo | B says:', (await say(b)).slice(0, 60).replace(/\n/g, ' '), '| sheet', (await sheet(b)).slice(0, 40));
  await b.locator('.merge-result button', { hasText: /^(Done|Keep it as it is)$/ }).last().click({ timeout: 2500 }).catch(() => {}); await k.sleep(300);
  await k.press(b, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(b, /^Journal/, { optional: true, ms: 1500, quiet: true });
  const opt = (await k.names(b)).find((x) => /^Entry options/.test(x)); if (!opt) { k.log('   no entry to open in B', (await k.text(b)).slice(0, 200)); } else { await k.press(b, opt, { exact: true, quiet: true }); await k.press(b, 'Edit', { exact: true, quiet: true }); await k.sleep(700); }
  k.log('   B at', Date.now() - t0, 'has open:', opt, '| A still at it:', /Backup restored/.test(await k.text(a).catch(() => '')));
  await a.waitForFunction(() => /Undone|Undo didn/.test(document.body.innerText), null, { timeout: 40000 }).catch(() => k.log('A never said Undone')); await k.sleep(1500); k.log('   A undone:', br(await L.all(a)));
  await b.bringToFront(); await b.reload(); await k.up(b); await k.sleep(3000); const l = await L.all(b);
  k.log('   B loaded again:', br(l), '| differs from before in', L.diff(before, l).join(', ') || 'nothing');
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
