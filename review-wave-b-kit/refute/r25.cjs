// B open before; A starts a restore (Add) and the reader goes to tab B at once. Does the restore run? usage: r25.cjs <ms after the tap when B comes to the front> <times>; env V AGE (ms B has been open)
const { k, L, A, pick, fs, DORA, br, sheet, say, slow, choose, profile, records } = require('./base.cjs');
const [ms, times] = process.argv.slice(2); const V = process.env.V || 'walk';
(async () => { for (let i = 0; i < +times; i++) {
  const dir = profile('r25', V); const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600);
  const b = await s.ctx.newPage(); await k.go(s, '', b); await a.bringToFront(); await k.sleep(+(process.env.AGE || 0));
  await A.yourData(a); await pick(a, DORA); await slow(a, 100); const heard = []; let on = true; const w = (async () => { while (on) { const t = (await say(a).catch(() => '')).replace(/\n/g, ' '); if (t && heard[heard.length - 1] !== t) heard.push(t); await k.sleep(120); } })();
  const t0 = Date.now(); await choose(a, 'add'); await k.sleep(+ms); await b.bringToFront();
  const ok = await a.waitForFunction(() => /Backup (added|restored)|didn’t finish|Not all of the backup/.test(document.body.innerText), null, { timeout: 14000 }).then(() => true).catch(() => false);
  const at = Date.now() - t0; if (!ok) k.log('   A shows', (await k.text(a)).replace(/\s+/g, ' ').slice(0, 260), '| dialog', ((await k.text(a, '[role=dialog]')) || '').replace(/\s+/g, ' ').slice(0, 200), '| records', JSON.stringify(await records(a)).slice(0, 120));
  on = false; await w; k.log(V, i + 1, ok ? 'landed' : 'NOTHING CAME', at, 'ms |', br(await (async () => { for (let j = 0; ; j++) { try { return await L.all(a); } catch (e) { if (j > 5) throw e; await k.sleep(900); } } })()), '| A said', heard.join(' ## ').slice(0, 400));
  if (!ok) { await a.bringToFront(); await k.sleep(4000); k.log('   A in front again:', br(await L.all(a)), '| says', (await say(a)).slice(0, 200), '|', (await k.text(a)).replace(/\s+/g, ' ').slice(0, 120)); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
} })().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
