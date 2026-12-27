// claim 7's steps; then: which automatic copies hold the entry, and can the reader bring it back? usage: r14.cjs <add|replace> <ms of the kill>; env V E
const { k, L, A, pick, result, fs, DORA, br, sheet, say, choose, profile, records, writeEntry, undoNow, has, slow } = require('./base.cjs');
const [mode, ms] = process.argv.slice(2); const V = process.env.V || 'walk', W = 'Written between the two tries.';
const copies = (p, w) => p.evaluate(async (w) => { const out = []; const walk = async (d, at) => { for await (const [n, h] of d.entries()) { if (h.kind === 'directory') await walk(h, at + n + '/'); else { const t = await (await h.getFile()).text(); out.push(at + n + ' ' + t.length + (t.includes(w) ? ' HOLDS THE ENTRY' : '')); } } }; await walk(await navigator.storage.getDirectory(), ''); return out; }, w);
(async () => {
  const dir = profile('r14', V);
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(500);
  await A.yourData(p); await pick(p, DORA); if (process.env.SLOW) await slow(p, +process.env.SLOW); await choose(p, mode); await k.sleep(+ms); k.kill(dir); await k.sleep(500); await s.close();
  s = await k.open({ version: V, dir }); p = s.page; await k.go(s); await k.sleep(2500); k.log(V, mode, 'after the kill:', br(await L.all(p)), '|', (await sheet(p)).slice(0, 60), JSON.stringify(await records(p)));
  await k.press(p, /^Keep it as it is/, { quiet: true, optional: true, ms: 1500 }); await k.sleep(300);
  await writeEntry(p, W); await p.goto(s.base); await k.up(p); await A.yourData(p); await pick(p, DORA); await choose(p, mode); await result(p); k.log('   second try:', br(await L.all(p)), 'entry there', has(await L.all(p), W), '| sheet', (await sheet(p)).slice(-230));
  await undoNow(p); const l = await L.all(p); k.log('   UNDONE', br(l), 'entry there', has(l, W), '| copies', JSON.stringify(await copies(p, W)));
  await k.sleep(5000); await A.yourData(p); await k.press(p, /^Automatic copies/, { optional: true, ms: 2500, quiet: true }); await k.sleep(800); k.log('   Automatic copies shows:', (await k.text(p, '[role=dialog]') || await k.text(p)).replace(/\s+/g, ' ').slice(0, 500));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
