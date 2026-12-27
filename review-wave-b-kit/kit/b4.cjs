// a restore cut short, kept as it is, an entry written, the same file restored again, then Undo: is the entry still there?
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs'); const V = process.env.V || 'new';
(async () => {
  const dir = k.tmp('b4'); fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  let s = await k.open({ version: V, dir }); let p = s.page; await k.go(s); await k.sleep(500);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak'));
  await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); await k.sleep(+process.env.MS || 600);
  k.kill(dir); await k.sleep(500); await s.close();
  s = await k.open({ version: V, dir }); p = s.page; await k.go(s); await k.sleep(2500);
  k.log(V, 'after the kill:', (await k.text(p, '#merge-result-sheet') || '(no sheet)').replace(/\n+/g, ' / '));
  await k.press(p, /^Keep it as it is/, { quiet: true, optional: true, ms: 2000 }); await k.sleep(400);
  await k.press(p, 'Yours', { optional: true, ms: 2500 }); await k.press(p, /^Journal/); await k.press(p, /^New entry/); await k.sleep(500);
  await A.area(p, 0).focus(); await p.keyboard.type('Written after the cut restore, before the second try.'); await k.sleep(600);
  await k.press(p, 'Done', { exact: true }); await k.sleep(1500);
  const j = await L.all(p); k.log('entries now:', j['vot-journal'].list.length, 'mine there:', JSON.stringify(j['vot-journal']).includes('Written after the cut'));
  await p.goto(s.base); await k.up(p); await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak')); await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); await result(p);
  const l2 = await L.all(p); k.log('after the second try:', l2['vot-journal'].list.length, 'mine there:', JSON.stringify(l2['vot-journal']).includes('Written after the cut'), '|', (await k.text(p, '#merge-result-sheet') || '').replace(/\n+/g, ' / '));
  await k.shot(p, 'b4-' + V);
  const nav = p.waitForNavigation({ timeout: 20000 }).catch(() => k.log('no reload')); await k.press(p, 'Undo', { exact: true }); await nav; await k.up(p); await k.sleep(1500);
  const l3 = await L.all(p); k.log('after Undo:', l3['vot-journal'].list.length, 'mine there:', JSON.stringify(l3['vot-journal']).includes('Written after the cut'));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 700)); process.exit(1); });
