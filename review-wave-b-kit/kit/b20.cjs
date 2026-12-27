// who holds the backup lock after a start that follows a kill right after a landing, and for how long? usage: b20.cjs <version> <ms after the landing toast>
const k = require('./kit.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick } = require('./b2.cjs'); const [V, ms] = process.argv.slice(2);
(async () => {
  const dir = k.tmp('b20'); const open = () => k.open({ version: V, dir });
  fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  let s = await open(), p = s.page; await k.go(s); await k.sleep(600);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak'));
  await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true });
  await p.waitForFunction(() => /Reloading/.test(document.body.innerText), null, { timeout: 25000 }); await k.sleep(+ms);
  k.kill(dir); await k.sleep(500); await s.close().catch(() => {});
  s = await open(); p = s.page;
  await p.addInitScript(() => { window.__locks = []; const was = navigator.locks.request.bind(navigator.locks); navigator.locks.request = function (n, o, f) { if (!/backup|media/.test(n)) return was(n, o, f); const fn = typeof o === 'function' ? o : f, op = typeof o === 'function' ? {} : o; const by = (new Error().stack || '').split('\n').slice(2, 7).map((x) => (x.match(/at (?:async )?([\w.$]+)/) || [])[1]).join('<'); const t0 = performance.now(); return was(n, op, async (l) => { const t1 = performance.now(); try { return await fn(l); } finally { window.__locks.push([n, by, 'asked', Math.round(t0), 'got', l ? Math.round(t1) : 'no', 'left', Math.round(performance.now())]); } }); }; });
  await k.go(s); await k.sleep(12000);
  for (const x of await p.evaluate(() => window.__locks)) k.log(JSON.stringify(x));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 700)); process.exit(1); });
