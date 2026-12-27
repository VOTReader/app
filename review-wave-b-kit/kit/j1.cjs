// typing without a pause, then reload / hidden+kill / SIGKILL. What is there afterwards?
const k = require('./kit.cjs');
const engine = process.argv[2] || 'chromium', how = process.argv[3] || 'reload', version = process.argv[4] || 'new', secs = +(process.argv[5] || 7);
const WORDS = Array.from({ length: 400 }, (_, i) => 'w' + (i + 1));
(async () => {
  const dir = k.tmp('j1');
  let s = await k.open({ engine, dir, version });
  let p = s.page;
  await k.go(s);
  await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.press(p, 'Write your first entry'); await k.sleep(500);
  // type words without a pause
  const t0 = Date.now(); let n = 0;
  while (Date.now() - t0 < secs * 1000) { await p.keyboard.type(WORDS[n] + ' ', { delay: 35 }); n++; }
  const typed = n;
  if (how === 'reload') { await p.reload({ waitUntil: 'load' }); await k.up(p); }
  else {
    if (how === 'hide-kill') {
      await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
      await k.sleep(400);
    }
    const tk = Date.now(); k.kill(dir); k.log('killed after', tk - t0);
    await k.sleep(800);
    await s.close();
    s = await k.open({ engine, dir, version }); p = s.page; await k.go(s);
  }
  await k.sleep(2500);
  const j = await k.disk(p, 'vot-journal');
  const got = ((j && j.list) || []).map((e) => e.blocks.map((b) => b.text).join('\n'));
  const last = got.map((g) => g.trim().split(/\s+/).pop());
  k.log(JSON.stringify({ engine, how, version, typed: 'w' + typed, entries: got.length, last, contiguous: got.map((g) => g.trim().split(/\s+/).every((w, i) => w === 'w' + (i + 1))) }));
  k.log('draft', (await p.evaluate(() => localStorage.getItem('vot-journal-draft')) || '').slice(0, 80), '| stats', JSON.stringify(await k.disk(p, 'vot-journal-stats')));
  if (s.errors.length) k.log(s.errors);
  await s.close();
  require('fs').rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', engine, how, version, e); process.exit(1); });
