// one kill in Chromium, the words that remain in full
const k = require('./kit.cjs');
(async () => {
  const version = process.argv[2] || 'new', secs = +(process.argv[3] || 7), delay = +(process.argv[4] || 35);
  const dir = k.tmp('j1c');
  let s = await k.open({ dir, version }); let p = s.page; await k.go(s);
  await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.press(p, 'Write your first entry'); await k.sleep(500);
  const t0 = Date.now(); let n = 0; const saves = [];
  await p.evaluate(() => { const w = window; w.__saves = []; const t0 = performance.now(); const o = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, key) { if (this.name === 'vot-journal') { const b = v && v.list && v.list[0] && v.list[0].blocks[0]; w.__saves.push([Math.round(performance.now() - t0), b ? (b.text || '').trim().split(/\s+/).pop() : null]); } return o.apply(this, arguments); }; });
  while (Date.now() - t0 < secs * 1000) { n++; await p.keyboard.type('w' + n + ' ', { delay }); }
  k.log('puts', JSON.stringify(await p.evaluate(() => window.__saves)));
  k.kill(dir); await k.sleep(800); await s.close();
  s = await k.open({ dir, version }); p = s.page; await k.go(s); await k.sleep(1500);
  const j = await k.disk(p, 'vot-journal');
  k.log(version, 'typed w' + n, JSON.stringify(j.list.map((e) => e.blocks.map((b) => b.text))));
  await s.close(); require('fs').rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
