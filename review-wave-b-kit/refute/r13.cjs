// the journal's long list, scrolled while the letters are still coming: does it move when they land? V=walk (8106) or V=new|old (8104)
const { k, fs } = require('./base.cjs'); const sd = require('/tmp/claude-0/s/011848073382/scratchpad/kit/seed.cjs'); const http = require('http');
const V = process.env.V || 'walk', port = V === 'walk' ? 8106 : 8104, ms = 6000, E = process.env.E || 'chromium';
const get = (u) => new Promise((r) => http.get('http://127.0.0.1:' + port + '/' + u, (x) => { x.resume(); x.on('end', r); }));
(async () => {
  await get('__use/' + V); await get('__slow/0/bundle-a-vot.js'); const dir = E === 'webkit' ? k.tmp('r13') : undefined;
  const s = await k.open({ version: V === 'walk' ? 'walk' : 'sw2', engine: E, dir }); const p = s.page; await k.go(s);
  const list = []; for (let i = 0; i < 300; i++) list.push(sd.entry('j_' + i, i % 3 ? 'Entry ' + i : '', [i % 3 === 0 ? { id: 'c' + i, type: 'letter-card', volKey: 'one', letterId: 'the-wide-path' } : sd.para('Words of entry ' + i + ' ' + 'and more '.repeat(i % 9), 'p' + i)], { created: Date.now() - i * 864e5, updated: Date.now() - i * 864e5 }));
  await sd.put(p, { 'vot-journal': { list } }); await p.reload(); await k.up(p); await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.sleep(1500);
  await get('__slow/' + ms + '/bundle-a-vot.js'); await p.goto(s.base, { waitUntil: 'commit' }).catch(() => {}); const t0 = Date.now();
  await p.waitForFunction(() => /Newest first/.test((document.body || { innerText: '' }).innerText), null, { timeout: 40000 }); await k.sleep(400);
  await p.mouse.move(200, 400); for (let i = 0; i < 12; i++) { if (E === 'webkit') await p.evaluate(() => { __scrollEl.scrollTop += 900; }); else await p.mouse.wheel(0, 900); await k.sleep(60); }
  const at = () => p.evaluate(() => { const sc = document.querySelector('.jrn-hub').closest('.screen-scroll'), top = sc.getBoundingClientRect().top; const c = [...document.querySelectorAll('.jrn-card')].find((e) => e.getBoundingClientRect().bottom > top + 4); return [Math.round(sc.scrollTop), c ? (c.querySelector('.jrn-card-date') || c).textContent.trim().slice(0, 14) + ' at ' + Math.round(c.getBoundingClientRect().top - top) : null, typeof vol1 !== 'undefined' || /The Wide Path/.test(sc.innerText)]; });
  for (let i = 0; i < 9; i++) { k.log(V, E, ((Date.now() - t0) / 1000).toFixed(1), JSON.stringify(await at())); await k.sleep(900); }
  await get('__slow/0/bundle-a-vot.js'); if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 3)); await s.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true });
})().catch(async (e) => { await get('__slow/0/bundle-a-vot.js'); console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
