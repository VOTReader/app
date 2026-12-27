// a restore cut short (its tab closed: the marker is on the disk), then N tabs start at the same moment: is one of them held for nothing? usage: lk2.cjs <add|replace> <tabs> <rounds> ; env V E GAP=<ms between the starts>
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick } = require('./b2.cjs');
const [mode, tabs, rounds] = process.argv.slice(2); const V = process.env.V || 'fix', E = process.env.E;
const spy = () => { window.__log = []; const T = () => Math.round(performance.now()); const L = navigator.locks, was = L.request.bind(L), q = L.query.bind(L);
  L.request = function (name, ...r) { const cb = r.pop(); const rec = { lock: T() }; if (/backup/.test(name)) window.__log.push(rec); return was(name, ...r, async function (l) { rec.got = !!l; rec.from = T(); try { return await cb(l); } finally { rec.to = T(); } }); };
  L.query = async function () { const rec = { query: T(), marker: !!localStorage.getItem('vot-restore-inflight') }; window.__log.push(rec); const out = await q(); rec.answer = T(); rec.held = (out.held || []).filter((x) => /backup/.test(x.name)).length; return out; };
  window.__said = []; const seen = new Set(); setInterval(() => { const w = [...document.querySelectorAll('.sh-banner, [role=alert]')].map((e) => e.innerText.trim().replace(/\n/g, ' ')).filter(Boolean).join(' || '); if (w && !seen.has(w)) { seen.add(w); window.__said.push([T(), w.slice(0, 60)]); } }, 50); };
(async () => {
  const dir = k.tmp('lk2'); fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  let s = await k.open({ version: V, dir, engine: E }), p = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak')); await k.sleep(4500);
    if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
  await k.sleep(+(process.env.CUT || 350)); const marker = await p.evaluate(() => localStorage.getItem('vot-restore-inflight')); await s.close();
  console.log(V, mode, 'marker when closed:', (marker || 'none').slice(0, 60)); let held = 0;
  for (let i = 0; i < +rounds; i++) {
    const copy = k.tmp('lk2c'); fs.cpSync(dir, copy, { recursive: true }); s = await k.open({ version: V, dir: copy, engine: E });
    const first = await s.ctx.newPage(); await first.goto(s.base + 'offline.html').catch(() => {}); const had = await first.evaluate(() => { const was = localStorage.getItem('vot-restore-inflight'); if (!was) localStorage.setItem('vot-restore-inflight', JSON.stringify({ v: 3, at: Date.now() - 4000, by: 'restore', n: '12345' })); return was; }); if (!i) console.log('  marker on the disk:', had || 'none, laid in');
    const ps = [s.page]; while (ps.length < +tabs) ps.push(await s.ctx.newPage()); for (const q of ps) await q.addInitScript(spy);
    await Promise.all(ps.map(async (q, j) => { await k.sleep(j * +(process.env.GAP || 0)); await q.goto(s.base); })); await k.sleep(7500);
    const r = []; for (const q of ps) r.push(await q.evaluate(() => ({ log: window.__log, said: window.__said })));
    for (const x of r) { const bad = x.said.some((y) => /another tab/.test(y[1])); if (bad) held++; console.log('  round', i, bad ? 'HELD' : 'free', '|', x.said.map((y) => y.join(' ')).join(' ## ').slice(0, 200) || 'nothing said', '|', x.log.slice(0, 5).map((y) => (y.lock != null ? 'lock ' + y.from + '-' + y.to : 'query ' + y.query + '>' + y.answer + ' held ' + y.held + (y.marker ? ' M' : ''))).join(', ')); }
    await s.close().catch(() => {}); fs.rmSync(copy, { recursive: true, force: true });
  }
  console.log('held for nothing:', held, 'of', +rounds * +tabs, 'starts'); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
