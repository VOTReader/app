// killed right after an Undo (or Done) that itself was long after the restore: does the sheet come back? usage: b21.cjs <version> <Undo|Done> <ms after its end> [wait before, s]
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick } = require('./b2.cjs'); const [V, close, ms, wait] = process.argv.slice(2);
const sheet = async (p) => (await k.text(p, '#merge-result-sheet') || '(no sheet)').replace(/\n+/g, ' / ').slice(0, 900);
(async () => {
  const dir = k.tmp('b21'); const open = () => k.open({ version: V, dir });
  fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true });
  let s = await open(), p = s.page; await k.go(s); await k.sleep(600); const before = await L.all(p);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak'));
  await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400);
  let nav = p.waitForNavigation({ timeout: 40000 }); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); await nav; await k.up(p);
  await p.waitForSelector('#merge-result-sheet', { timeout: 15000 }); await k.sleep(1000 * (wait || 15));
  if (close === 'Undo') { nav = p.waitForNavigation({ timeout: 25000 }); await k.press(p, 'Undo', { exact: true, after: 0 }); await nav; } else await k.press(p, 'Done', { exact: true, after: 0 });
  await k.sleep(+ms); k.kill(dir); await k.sleep(500); { const L0 = path.join(dir, 'Default/Local Storage/leveldb'); const txt = fs.readdirSync(L0).filter((f) => /\.(log|ldb)$/.test(f)).map((f) => fs.readFileSync(path.join(L0, f)).toString('latin1')).join(''); const at = (w) => { let n = 0, i = -1; while ((i = txt.indexOf(w, i + 1)) >= 0) n++; return n; }; k.log('  on the disk, times named:', ['vot-merge-result', 'vot-merge-undone', 'vot-restore-inflight', 'vot-last-export', 'vot-health-skip'].map((w) => w + ' ' + at(w)).join(', ')); } await s.close().catch(() => {});
  s = await open(); p = s.page; await k.go(s); await k.sleep(2500);
  k.log('b21', V, close, ms, '| library as before:', L.diff(before, await L.all(p)).join(' ') || 'yes', '| next start:', await sheet(p));
  await k.shot(p, ['b21', V, close, ms].join('-'));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 700)); process.exit(1); });
