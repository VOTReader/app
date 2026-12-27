// Undo on a disk that stays full whatever the Undo gives back (quota far under the usage). usage: r4.cjs <mode> ; env V Q (bytes, default 1) KILL (ms after Undo: SIGKILL)
const { k, L, A, pick, result, fs, DORA, br, sheet, say, choose, profile, records, ls, undoNow } = require('./base.cjs');
const mode = process.argv[2] || 'replace'; const V = process.env.V || 'walk', Q = +(process.env.Q || 1);
(async () => {
  const dir = profile('r4', V);
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(500); const before = await L.all(p);
  await A.yourData(p); await pick(p, DORA); await choose(p, mode); await result(p); await k.sleep(1500); await s.close();
  s = await k.open({ version: V, dir }); p = s.page; const org = s.base.replace(/\/$/, '');
  const cdp = await s.ctx.newCDPSession(p); await cdp.send('Storage.overrideQuotaForOrigin', { origin: org, quotaSize: Q });
  await k.go(s); await result(p); k.log(V, mode, 'quota', Q, 'usage', (await cdp.send('Storage.getUsageAndQuota', { origin: org })).usage, '| now', br(await L.all(p)), '| sheet', (await sheet(p)).slice(0, 60));
  const t0 = Date.now();
  if (process.env.KILL) { await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+process.env.KILL); k.kill(dir); await k.sleep(500); await s.close(); }
  else {
    const said = p.waitForFunction(() => [...document.querySelectorAll('.vot-toast')].map((x) => x.innerText).join(' || '), null, { timeout: 30000 }).then((h) => h.jsonValue()).catch(() => '');
    const nav = p.waitForNavigation({ timeout: 30000 }).then(() => 'reloaded').catch(() => 'no reload'); await k.press(p, 'Undo', { exact: true, after: 0 });
    k.log('   first Undo: said', await said, 'after', Date.now() - t0, 'ms;', await nav); await k.up(p); await k.sleep(1500);
    k.log('   now', br(await L.all(p)), '| sheet', (await sheet(p)).slice(0, 200), JSON.stringify(await records(p))); await s.close();
  }
  // room again: a new start with the ordinary quota
  s = await k.open({ version: V, dir }); p = s.page; await k.go(s); await k.sleep(2500);
  k.log('   new start, room again:', br(await L.all(p)), '| sheet', (await sheet(p)).slice(0, 200), JSON.stringify(await records(p)), JSON.stringify(await ls(p)));
  if (/Undo/.test(await sheet(p))) { await undoNow(p); const l = await L.all(p); k.log('   UNDONE', br(l), '| differs:', L.diff(before, l).join(', ') || 'nothing'); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
