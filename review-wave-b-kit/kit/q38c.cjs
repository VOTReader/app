// after a killed restore: how long does the tidying of the next start hold the backup lock, and what does a press in that moment say? usage: q38c.cjs <add|replace> <press at ms after the start, 0 = no press>
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick } = require('./b2.cjs');
const [mode, when] = process.argv.slice(2); const V = process.env.V || 'fix', E = process.env.E;
const spy = () => { window.__locks = []; const L = navigator.locks, was = L.request.bind(L); L.request = function (name, ...r) { const cb = r.pop(); const o = r[0] || {}; const rec = { t: Math.round(performance.now()), ifA: !!o.ifAvailable }; if (/backup/.test(name)) window.__locks.push(rec); return was(name, ...r, async function (l) { rec.got = !!l; rec.from = Math.round(performance.now()); try { return await cb(l); } finally { rec.to = Math.round(performance.now()); } }); }; };
async function choose(p) { if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); } }
(async () => {
  const dir = k.tmp('q38c'); fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  let s = await k.open({ version: V, dir, engine: E }), p = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak')); await choose(p); await k.sleep(420);
  k.kill(dir); await k.sleep(500); await s.close().catch(() => {});
  s = await k.open({ version: V, dir, engine: E }); p = s.page; await p.addInitScript(spy); await k.go(s); await k.sleep(300);
  const sheet = ((await k.text(p, '#merge-result-sheet')) || '(no sheet)').replace(/\n+/g, ' / ').slice(0, 60);
  await k.press(p, /^Keep it as it is/, { quiet: true, optional: true, ms: 1500 });
  if (+when) {
    await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak')); if (mode === 'replace') { await k.press(p, /^Replace/, { quiet: true, after: 0 }); await k.sleep(200); }
    const name = mode === 'add' ? /^Add what is missing/ : /^Replace what is here/;
    const btn = p.getByRole('button', { name }).first(); await btn.waitFor();
    await p.evaluate((when) => new Promise((ok) => { const go = () => (performance.now() >= when ? ok() : requestAnimationFrame(go)); go(); }), +when); const at = await p.evaluate(() => Math.round(performance.now())); await btn.click({ force: true });
    const said = new Set(); for (let j = 0; j < 30; j++) { await k.sleep(80); const w = await p.evaluate(() => [...document.querySelectorAll('.vot-toast')].map((e) => e.innerText.trim()).filter(Boolean).join(' || ')).catch(() => ''); if (w) said.add(w.replace(/\n/g, ' ').slice(0, 130)); }
    console.log(V, mode, 'after a kill:', sheet, '| pressed at', at, 'said:', [...said].join(' ## '), '| locks', (await p.evaluate(() => JSON.stringify(window.__locks)).catch(() => 'gone')).slice(0, 500));
  } else { await k.sleep(9000); console.log(V, mode, 'after a kill:', sheet, '| locks', await p.evaluate(() => JSON.stringify(window.__locks.map((r) => [r.from, r.to - r.from])))); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
