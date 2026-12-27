// a restore that fills the disk itself: quota = what is used + ROOM bytes when it starts. What does the next start say, and what does its Undo do?
// usage: r22.cjs <mode> <room bytes> ; env V
const { k, L, A, pick, fs, DORA, br, sheet, say, choose, profile, records, ls, undoNow } = require('./base.cjs');
const [mode, room] = process.argv.slice(2); const V = process.env.V || 'walk';
(async () => {
  const dir = profile('r22', V);
  const s = await k.open({ version: V, dir }); const p = s.page; const org = s.base.replace(/\/$/, ''); await k.go(s); await k.sleep(800); const before = await L.all(p);
  const cdp = await s.ctx.newCDPSession(p); const use = async () => (await cdp.send('Storage.getUsageAndQuota', { origin: org })).usage; const u0 = await use();
  await A.yourData(p); await pick(p, DORA); k.log(V, mode, 'used', u0, 'room', room, '| sheet', ((await k.text(p, '[role=dialog]')) || '').replace(/\n+/g, ' / ').slice(0, 100));
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: org, quotaSize: u0 + +room });
  const nav = p.waitForNavigation({ timeout: 45000 }).then(() => 'reloaded').catch(() => 'no reload'); const heard = [];
  await choose(p, mode); const t0 = Date.now(); let on = true; const watch = (async () => { while (on) { const t = await say(p).catch(() => ''); if (t && heard[heard.length - 1] !== t) heard.push(t); await k.sleep(150); } })();
  const how = await nav; on = false; await watch; await k.up(p).catch(() => {}); await k.sleep(2500);
  k.log('  ', how, 'after', Date.now() - t0, 'ms; usage', await use(), '| said', heard.map((x) => x.replace(/\n/g, ' ').slice(0, 170)).join(' ## ').slice(0, 700));
  k.log('   now', br(await L.all(p)), '\n   sheet', (await sheet(p)).slice(0, 420), '\n   records', JSON.stringify(await records(p)).slice(0, 200), '| note', (await ls(p)).note.slice(0, 120));
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: org }); await k.sleep(300);
  if (/Undo/.test(await sheet(p))) { await undoNow(p); const l = await L.all(p); k.log('   UNDONE (room again)', br(l), '| differs from before in', L.diff(before, l).join(', ') || 'nothing'); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
