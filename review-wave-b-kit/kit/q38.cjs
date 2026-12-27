// is a restore refused while the app's own tidying holds the backup lock? usage: q38.cjs <replace|add> <runs> <ms to wait between the page being up and the press>
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick } = require('./b2.cjs');
const [mode, runs, wait] = process.argv.slice(2); const V = process.env.V || 'fix', E = process.env.E;
(async () => {
  const dir = k.tmp('q38'); if (E !== 'webkit') fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  const s = await k.open({ version: V, dir, engine: E }); const a = s.page;
  await a.addInitScript(() => {
    window.__t0 = performance.now(); window.__locks = [];
    try { const L = navigator.locks, was = L.request.bind(L); L.request = function (name, ...r) { const t = Math.round(performance.now()); const cb = r.pop(); const o = r[0] || {}; const rec = { name: String(name).slice(0, 40), t, mode: o.mode, ifA: !!o.ifAvailable }; if (/backup/.test(name)) window.__locks.push(rec); return was(name, ...r, async function (l) { rec.got = !!l; rec.from = Math.round(performance.now()); try { return await cb(l); } finally { rec.to = Math.round(performance.now()); } }); }; } catch (e) { window.__locks.push(String(e)); }
  });
  await k.go(s); await k.sleep(600); if (E === 'webkit') { await L.make(a, 'ben'); }
  for (let i = 0; i < +runs; i++) {
    await a.reload(); await k.up(a); const up = await a.evaluate(() => Math.round(performance.now()));
    await A.yourData(a); await pick(a, path.resolve('../files/old-dora.votbak'));
    if (mode === 'replace') { await k.press(a, /^Replace/, { quiet: true, after: 0 }); await k.sleep(300); }
    const now = await a.evaluate(() => Math.round(performance.now())); if (+wait > now) await k.sleep(+wait - now);
    const at = await a.evaluate(() => Math.round(performance.now()));
    await k.press(a, mode === 'replace' ? /^Replace what is here/ : /^Add what is missing/, { after: 0, quiet: true });
    const said = new Set(); for (let j = 0; j < 40; j++) { await k.sleep(100); const w = await a.evaluate(() => [...document.querySelectorAll('.vot-toast')].map((e) => e.innerText.trim()).filter(Boolean).join(' || ')).catch(() => ''); if (w) said.add(w.replace(/\n/g, ' ').slice(0, 160)); if (/busy|try again/i.test(w)) break; }
    const locks = await a.evaluate(() => JSON.stringify(window.__locks)).catch(() => 'page gone (it reloads: the restore landed)');
    console.log(V, E || 'chromium', mode, 'run', i, 'up at', up, 'pressed at', at, '| said:', [...said].join(' ## ') || '(nothing)'); if (/busy|try again/i.test([...said].join())) console.log('    locks', locks.slice(0, 900));
    await k.sleep(9000); await k.up(a).catch(() => {}); const u = a.getByRole('button', { name: 'Undo', exact: true }); if (await u.count()) { const nav = a.waitForNavigation({ timeout: 30000 }).catch(() => {}); await u.first().click(); await nav; await k.up(a); await k.sleep(1500); }
  }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
