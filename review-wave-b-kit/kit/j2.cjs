// write an entry, Done, delete it (three steps), SIGKILL soon after: does it come back?
const k = require('./kit.cjs');
const version = process.argv[2] || 'new', secs = +(process.argv[3] || 6), wait = +(process.argv[4] || 1500), engine = process.argv[5] || 'chromium';
(async () => {
  const dir = k.tmp('j2');
  let s = await k.open({ dir, version, engine }); let p = s.page; await k.go(s);
  await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.press(p, 'Write your first entry'); await k.sleep(500);
  const t0 = Date.now(); let n = 0;
  while (Date.now() - t0 < secs * 1000) { n++; await p.keyboard.type('w' + n + ' ', { delay: 35 }); }
  await k.press(p, 'Done'); await k.sleep(300);
  if (!(await k.names(p)).some((x) => /^Entry options:/.test(x))) await k.press(p, /^Back/, { optional: true, ms: 1500 });
  await k.press(p, /^Entry options/); await k.press(p, 'Delete entry'); await k.press(p, 'Continue'); await k.press(p, 'Continue'); await k.press(p, 'Delete entry');
  await k.sleep(wait);
  const before = await k.disk(p, 'vot-journal'); const d = await p.evaluate(() => localStorage.getItem('vot-journal-draft'));
  k.kill(dir); await k.sleep(700); await s.close();
  s = await k.open({ dir, version, engine }); p = s.page; await k.go(s);
  const lsAtBoot = await p.evaluate(() => (localStorage.getItem('vot-journal-draft') || '').length);
  await k.sleep(1800);
  const j = await k.disk(p, 'vot-journal');
  k.log(JSON.stringify({ version, engine, typed: n, wait, deletedOnDisk: before && before.list.length, draftBeforeKill: d && d.slice(0, 40), draftAfter: lsAtBoot, backAgain: j.list.length, words: j.list.map((e) => e.blocks[0].text.length) }));
  await s.close(); require('fs').rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', version, e); process.exit(1); });
