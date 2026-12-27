// the result sheet open in two tabs: Done in the second, then Undo in the first. What does it say, and what stands? usage: b23.cjs <version> [webkit]
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path'); const { pick, result } = require('./b2.cjs'); const [V, E] = process.argv.slice(2);
(async () => {
  const dir = k.tmp('b23'); const s = await k.open({ version: V, dir, engine: E }), a = s.page; await k.go(s); await L.make(a, 'ida'); await a.reload(); await k.up(a); const before = await L.all(a);
  await A.yourData(a); await pick(a, path.resolve('../files/old-anna.votbak')); const nav = a.waitForNavigation({ timeout: 40000 }); await k.press(a, /^Add what is missing/, { after: 0, quiet: true }); await nav; await k.up(a); await result(a);
  const landed = await L.all(a); const b = await s.ctx.newPage(); await b.goto(s.base); await k.up(b); await k.sleep(2500); k.log('b23', V, E || 'chromium', '| B shows:', (await k.text(b, '#merge-result-sheet') || 'no sheet').replace(/\n+/g, ' / ').slice(0, 160));
  await k.press(b, 'Done', { exact: true }); await k.sleep(800);
  await a.bringToFront(); await k.press(a, 'Undo', { exact: true, after: 0 }); let t = ''; for (let i = 0; i < 40 && !t; i++) { await k.sleep(100); t = await a.evaluate(() => [...document.querySelectorAll('.vot-toast,[id*=toast]')].map((x) => x.textContent.trim()).filter(Boolean).join(' || ')).catch(() => 'reloading'); }
  k.log('   A, after Undo:', t, '| sheet:', (await k.text(a, '#merge-result-sheet').catch(() => '') || 'no sheet').replace(/\n+/g, ' / ').slice(-90)); await k.shot(a, 'b23-' + V);
  await k.sleep(1500); k.log('   library as landed:', L.diff(landed, await L.all(a)).join(' ') || 'yes', '| as before the restore:', L.diff(before, await L.all(a)).length === 0);
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
