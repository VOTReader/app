// who takes the backup lock after a start, and for how long. usage: q38b.cjs <seconds>
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs');
const [secs] = process.argv.slice(2); const V = process.env.V || 'fix', E = process.env.E;
const spy = () => { window.__locks = []; const L = navigator.locks, was = L.request.bind(L); L.request = function (name, ...r) { const cb = r.pop(); const o = r[0] || {}; const rec = { t: Math.round(performance.now()), mode: o.mode, ifA: !!o.ifAvailable, by: (new Error().stack || '').split('\n').slice(2, 5).map((x) => x.trim().replace(/.*dist\//, '').slice(0, 40)).join(' < ') }; if (/backup/.test(name)) window.__locks.push(rec); return was(name, ...r, async function (l) { rec.got = !!l; rec.from = Math.round(performance.now()); try { return await cb(l); } finally { rec.to = Math.round(performance.now()); } }); }; };
(async () => {
  const dir = k.tmp('q38b'); if (E !== 'webkit') fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await a.addInitScript(spy);
  await k.go(s); await k.sleep(600); if (E === 'webkit') await L.make(a, 'ben');
  const look = async (what) => { await k.sleep(+secs * 1000); const l = await a.evaluate(() => window.__locks); console.log(V, E || 'chromium', what); for (const r of l) console.log('   asked at', r.t, 'got', r.got, 'held', r.from, '-', r.to, r.ifA ? '(only if free)' : '', '|', r.by); };
  await a.reload(); await k.up(a); await look('a plain start');
  await A.yourData(a); await pick(a, path.resolve('../files/old-dora.votbak')); await k.press(a, /^Replace/, { quiet: true }); await k.sleep(300); await k.press(a, /^Replace what is here/, { after: 0, quiet: true }); await result(a); await k.sleep(500); await look('the start after a restore');
  await k.press(a, 'Done', { exact: true }); await k.sleep(500); await a.reload(); await k.up(a); await look('the start after Done');
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
