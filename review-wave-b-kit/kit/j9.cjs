// write 6 s, Done, then at once: delete all my data | a backup in place of everything | delete it from its own page ; SIGKILL soon after the page is back. Does the entry come back? usage: j9.cjs <version> <wipe|replace|page> [ms]
const k = require('./kit.cjs'), A = require('./acts.cjs'), path = require('path'); const { pick } = require('./b2.cjs');
const [version, how, wait] = [process.argv[2] || 'fix', process.argv[3] || 'wipe', +(process.argv[4] || 1500)];
(async () => {
  const dir = k.tmp('j9'); let s = await k.open({ dir, version }); let p = s.page; await k.go(s);
  await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.press(p, 'Write your first entry'); await k.sleep(500);
  const t0 = Date.now(); let n = 0; while (Date.now() - t0 < 6000) { n++; await p.keyboard.type('w' + n + ' ', { delay: 35 }); }
  await k.press(p, 'Done'); await k.sleep(300);
  if (how === 'wipe') await A.deleteAll(p);
  else if (how === 'replace') { await A.yourData(p); await pick(p, path.resolve('../files/old-anna.votbak')); k.log((await k.names(p)).join(' | ').slice(-260)); await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); const nav = p.waitForNavigation({ timeout: 20000 }).catch(() => null); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); await nav; await k.up(p); }
  else { console.log((await k.names(p)).join(' | ').slice(0, 300)); await k.press(p, /^(More|Entry options|Options)/); await k.press(p, 'Delete entry'); await k.press(p, 'Continue'); await k.press(p, 'Continue'); await k.press(p, 'Delete entry'); }
  await k.sleep(wait); const d = await p.evaluate(() => localStorage.getItem('vot-journal-draft'));
  k.kill(dir); await k.sleep(700); await s.close();
  { const fs = require('fs'), L0 = path.join(dir, 'Default/Local Storage/leveldb'); const t = fs.readdirSync(L0).filter((f) => /\.(log|ldb)$/.test(f)).map((f) => fs.readFileSync(path.join(L0, f)).toString('latin1')).join(''); k.log('   the draft is on the disk at the kill:', t.includes('vot-journal-draft') && /w1 w2 w3/.test(t)); }
  s = await k.open({ dir, version }); p = s.page; await k.go(s);
  const ls = await p.evaluate(() => (localStorage.getItem('vot-journal-draft') || '').length); await k.sleep(1800); const j = await k.disk(p, 'vot-journal');
  k.log(JSON.stringify({ version, how, wait, typed: n, draftBeforeKill: d && d.slice(0, 40), draftAfter: ls, entries: ((j && j.list) || []).map((e) => e.id.slice(0, 12) + ' ' + (e.blocks[0].text || '').length) }));
  await s.close(); require('fs').rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', version, how, e.message.slice(0, 300)); process.exit(1); });
