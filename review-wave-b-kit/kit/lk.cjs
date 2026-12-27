// after a killed restore, one tab alone: does it ever call itself held? usage: lk.cjs <add|replace|undo> <kill at ms> <starts> ; env V E SLOWQ=<ms: the answer about the lock comes that much later>
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs');
const [mode, ms, starts] = process.argv.slice(2); const V = process.env.V || 'fix', E = process.env.E;
const spy = (slowq) => { window.__log = []; const T = () => Math.round(performance.now()); const L = navigator.locks, was = L.request.bind(L), q = L.query.bind(L);
  L.request = function (name, ...r) { const cb = r.pop(); const rec = { lock: T() }; if (/backup/.test(name)) window.__log.push(rec); return was(name, ...r, async function (l) { rec.got = !!l; rec.from = T(); try { return await cb(l); } finally { rec.to = T(); } }); };
  L.query = async function () { const rec = { query: T(), marker: (localStorage.getItem('vot-restore-inflight') || '').slice(0, 40) }; window.__log.push(rec); if (slowq) await new Promise((r) => setTimeout(r, slowq)); const out = await q(); rec.answer = T(); rec.held = (out.held || []).filter((x) => /backup/.test(x.name)).length; return out; };
  window.__said = []; const seen = new Set(); setInterval(() => { const w = [...document.querySelectorAll('.sh-banner, [role=alert]')].map((e) => e.innerText.trim().replace(/\n/g, ' ')).filter(Boolean).join(' || '); if (w && !seen.has(w)) { seen.add(w); window.__said.push([T(), w.slice(0, 90)]); } }, 50); };
(async () => {
  const dir = k.tmp('lk'); if (E !== 'webkit') fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  let s = await k.open({ version: V, dir, engine: E }), p = s.page; await k.go(s); await k.sleep(600); if (E === 'webkit') { await L.make(p, 'ben'); await p.reload(); await k.up(p); await k.sleep(6500); }
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak')); await k.sleep(4500);
  if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
  if (mode === 'undo') { await result(p); await k.sleep(8000); await k.press(p, 'Undo', { exact: true, after: 0 }); }
  await k.sleep(+ms); k.kill(dir); await k.sleep(500); await s.close().catch(() => {});
  const out = [];
  for (let i = 0; i < +starts; i++) {
    const copy = k.tmp('lkc'); fs.cpSync(dir, copy, { recursive: true });
    s = await k.open({ version: V, dir: copy, engine: E }); p = s.page; await p.addInitScript(spy, +(process.env.SLOWQ || 0)); await k.go(s); await k.sleep(7000);
    const r = await p.evaluate(() => ({ log: window.__log, said: window.__said, fenced: typeof isRemoteWriteFenced === 'function' ? isRemoteWriteFenced() : typeof isStoreWriteFenced === 'function' ? isStoreWriteFenced() : '?' }));
    out.push((r.said.map((x) => x.join(' ')).join(' ## ') || 'nothing said') + ' | fenced ' + r.fenced + ' | ' + r.log.slice(0, 6).map((x) => x.lock != null ? 'lock ' + x.from + '-' + x.to : 'query ' + x.query + '>' + x.answer + ' held ' + x.held + (x.marker ? ' M' : '')).join(', '));
    await s.close().catch(() => {}); fs.rmSync(copy, { recursive: true, force: true });
  }
  console.log(V, E || 'chromium', mode, ms); for (const o of out) console.log('  ', o.slice(0, 420));
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
