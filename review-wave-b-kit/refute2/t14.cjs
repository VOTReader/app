// two last checks. usage: t14.cjs plan|undone ; env V MODE
// plan: an old backup whose plan stands in vot-state settings.readingPlans (the oldest kind) is put in place / added, then Undo: is the plan gone again, and is everything as before?
// undone: "Nothing was undone": the sheet stands in two tabs; it is closed in B (Done); Undo pressed in A: what does it say, what does the library hold?
const b = require('./base2.cjs'), { k, L, A, pick, result, fs, br, sheet, say, choose, profile, settled, undoNow, done, flat, cmp } = b;
const V = process.env.V || 'walk', MODE = process.env.MODE || 'replace', what = process.argv[2];
(async () => {
  const dir = profile('t14', V); const s = await k.open({ version: V, dir }), a = s.page; await k.go(s); const plans = async (p) => { const v = (await p.evaluate(() => window.IDBAdapter.get('vot-reading-plans', 'v'))) || []; return (Array.isArray(v) ? v : v.list || []).map((r) => r.plan + ' ' + r.status); }; const before = flat(await L.all(a)), was = await plans(a);
  await settled(a); await b.data(a); await pick(a, '/tmp/claude-0/s/011848073382/scratchpad/files/rp1.votbak'); await choose(a, MODE); await k.sleep(2500); await result(a).catch(() => result(a)); await k.sleep(3000); k.log(V, MODE, what, '| plans before', JSON.stringify(was), 'after it', JSON.stringify(await plans(a)));
  if (what === 'plan') { await undoNow(a); await k.sleep(2500); k.log('   UNDONE: plans', JSON.stringify(await plans(a)), '|', cmp(before, flat(await L.all(a))).s); await a.reload(); await k.up(a); await k.sleep(3000); k.log('   one start later: plans', JSON.stringify(await plans(a)), '|', cmp(before, flat(await L.all(a))).s.slice(0, 60)); }
  await done(s, dir);
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
