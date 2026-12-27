// two tabs with the same result sheet: Undo in both at once, or Undo in A while B restores the same (or another) file.
// usage: r20.cjs <both|restore|other|done> <ms between A's Undo and B's act> ; env V SLOW KILL=ms (SIGKILL that long after B's act), MODE add|replace, MID=1 (B is opened in the middle of A's Undo)
const { k, L, A, pick, result, fs, DORA, ANNA, br, sheet, say, slow, choose, profile, records } = require('./base.cjs');
const [act, gap] = process.argv.slice(2); const V = process.env.V || 'walk', mode = process.env.MODE || 'replace';
(async () => {
  const dir = profile('r20', V);
  let s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600); const before = await L.all(a);
  await A.yourData(a); await pick(a, DORA); await choose(a, mode); await result(a); k.log(V, act, mode, 'restored', br(await L.all(a)));
  let b; if (!process.env.MID) { b = await s.ctx.newPage(); await k.go(s, '', b); await k.sleep(1500); k.log('   B sheet:', (await sheet(b)).slice(0, 60), '| Undo there:', /Undo$/.test((await sheet(b)).trim()) || / \/ Undo/.test(await sheet(b))); }
  await slow(a, +(process.env.SLOW || 60)); if (b) await slow(b, +(process.env.SLOW || 60));
  const undoBtn = (p) => p.locator('.merge-result button', { hasText: /^Undo$/ }).last(); const doneBtn = (p) => p.locator('.merge-result button', { hasText: /^(Done|Keep it as it is)$/ }).last();
  const t0 = Date.now(); await undoBtn(a).click({ timeout: 5000 }); await k.sleep(+gap);
  if (!b) { b = await s.ctx.newPage(); await k.go(s, '', b); k.log('   B opened at', Date.now() - t0, 'says', (await say(b)).slice(0, 70).replace(/\n/g, ' '), '| sheet', (await sheet(b)).slice(0, 200)); }
  if (act === 'both') await undoBtn(b).click({ timeout: 5000 }).catch((e) => k.log('   no Undo in B', e.message.slice(0, 60)));
  else if (act === 'done') await doneBtn(b).click({ timeout: 5000 }).catch((e) => k.log('   no Done in B', e.message.slice(0, 60)));
  else { await doneBtn(b).click({ timeout: 2500 }).catch(() => {}); await k.sleep(300); try { await A.yourData(b); await pick(b, act === 'other' ? ANNA : DORA); k.log('   B sees', (await k.text(b, '[role=dialog]') || '').replace(/\n+/g, ' / ').slice(0, 160)); await choose(b, mode); } catch (e) { k.log('   B could not:', e.message.slice(0, 120), '| B says', (await say(b)).slice(0, 200).replace(/\n/g, ' ')); } }
  k.log('   B acted at', Date.now() - t0, '| says', (await say(b)).slice(0, 160).replace(/\n/g, ' '));
  if (process.env.KILL) { await k.sleep(+process.env.KILL); k.kill(dir); await k.sleep(700); await s.close().catch(() => {}); s = await k.open({ version: V, dir }); const p = s.page; await k.go(s); await k.sleep(2500); const l = await L.all(p); k.log('   KILLED at', Date.now() - t0, 'started again:', br(l), '| sheet:', (await sheet(p)).slice(0, 200), '| records', JSON.stringify(await records(p)).slice(0, 200));
    if (/Undo/.test(await sheet(p))) { const nav = p.waitForNavigation({ timeout: 30000 }).catch(() => k.log('no reload')); await undoBtn(p).click(); await nav; await k.up(p); await k.sleep(2000); const u = await L.all(p); k.log('   its Undo:', br(u), '| differs from before in', L.diff(before, u).join(', ') || 'nothing', '| sheet', (await sheet(p)).slice(0, 120)); }
    await s.close(); fs.rmSync(dir, { recursive: true, force: true }); return; }
  for (let i = 0; i < 9; i++) { await k.sleep(1500); const q = async (p) => { try { return (await say(p)).slice(0, 110).replace(/\n/g, ' ') + ' # ' + (await sheet(p)).slice(0, 60); } catch (e) { return 'busy'; } }; if (i % 2 === 0) k.log('   +' + (Date.now() - t0), 'A:', await q(a), '|| B:', await q(b)); }
  const l = await L.all(a).catch(() => null) || await L.all(b); k.log('   library now:', br(l), '| differs from before in', L.diff(before, l).join(', ') || 'nothing', '| records', JSON.stringify(await records(a)).slice(0, 200));
  await b.reload(); await k.up(b); await k.sleep(2000); const m = await L.all(b); k.log('   B loaded again:', br(m), '| differs from before in', L.diff(before, m).join(', ') || 'nothing', '| sheet', (await sheet(b)).slice(0, 120), '| says', (await say(b)).slice(0, 120));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
