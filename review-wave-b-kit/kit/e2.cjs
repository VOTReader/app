// Edit and Done pressed while the wheel (a trackpad's own run) is turning: is the place kept? env E V W H SC TH CPU N
const k = require('./kit.cjs'), sd = require('./seed.cjs'); const E = process.env.E || 'chromium', V = process.env.V || 'new';
const LONG = 'The morning was still and I read slowly, and wrote down what stayed with me: ';
const blocks = []; const P = (i, n) => sd.para(`P${i} ` + LONG.repeat(n), 'b' + i);
for (let i = 0; i < 26; i++) {
  blocks.push(P(i, 1 + (i * 7) % 5));
  if (i === 3) blocks.push({ id: 'h3', type: 'h2', text: 'H3 A heading of my own that is long enough to wrap on a phone' });
  if (i === 5) blocks.push({ id: 'q5', type: 'quote', text: 'Q5 ' + LONG.repeat(2), cite: 'Mark 4:39' });
  if (i === 7) blocks.push({ id: 'c7', type: 'letter-card', volKey: 'one', letterId: 'the-wide-path', title: 'The Wide Path' });
  if (i === 9) blocks.push({ id: 'd9', type: 'divider' });
  if (i === 11) blocks.push({ id: 'v11', type: 'verse-block', bookId: 'mark', chapter: 4, start: 39, end: 40, ref: 'Mark 4:39-40', text: 'And He arose, and rebuked the wind, and said to the sea, “Peace, be still!”' });
  if (i === 13) blocks.push({ id: 'i13', type: 'image', mediaId: 'm1', caption: 'I13 by the river' });
  if (i === 15) blocks.push({ id: 'c15', type: 'chapter-card', bookId: 'genesis', chapter: 3 });
  if (i === 17) blocks.push({ id: 'i17', type: 'image', mediaId: 'm2', caption: '' });
  if (i === 19) blocks.push({ id: 'l19', type: 'p', text: '- P19a a list line\n- P19b another list line that is a good deal longer than the first one was\n- P19c' });
}

(async () => {
  const dir = E === 'webkit' ? k.tmp('e2') : null; const W = +(process.env.W || 1280), H = +(process.env.H || 800), CPU = +(process.env.CPU || 1);
  const s = await k.open({ engine: E, version: V, width: W, height: H, scale: process.env.SC || '', theme: process.env.TH || 'dark', mobile: false, ...(dir ? { dir } : {}) }); const p = s.page; await k.go(s);
  await sd.put(p, { 'vot-journal': { list: [sd.entry('j_long', 'A long entry', blocks.filter((b) => b.type !== 'image'))] } }); await p.reload(); await k.up(p);
  await k.press(p, 'Yours', { quiet: true }); await k.press(p, /^Journal/, { quiet: true }); await k.press(p, /A long entry/, { quiet: true }); await k.sleep(900);
  if (CPU > 1 && E === 'chromium') { const c = await s.ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: CPU }); }
  await p.mouse.move(W / 2, H / 2); await p.evaluate(() => { window.__log = []; let last = ''; const f = () => { const e = typeof __scrollEl === 'undefined' ? null : __scrollEl; const v = (document.querySelector('.jrn-editor') ? 'E' : 'V') + ' ' + (e ? Math.round(e.scrollTop) + '/' + (e.scrollHeight - e.clientHeight) : 'none'); if (v !== last) { window.__log.push([Math.round(performance.now()), v]); last = v; } requestAnimationFrame(f); }; f(); });
  let bad = 0, n = 0; const how = []; let name = 'Edit';
  for (let i = 0; i < +(process.env.N || 16); i++) {
    await p.evaluate((f) => { document.dispatchEvent(new Event('wheel')); __scrollEl.scrollTop = (__scrollEl.scrollHeight - __scrollEl.clientHeight) * f; window.__log.length = 0; }, 0.25 + (i % 5) * 0.12); await k.sleep(i % 3 ? 300 : 40);
    const from = await p.evaluate(() => __scrollEl.scrollTop); let wheeled = 0;
    for (let j = 0; j < 46; j++) { if (j === 6) await p.evaluate((name) => { [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name && b.offsetParent).click(); }, name); await p.mouse.wheel(0, 6); wheeled += 6; await k.sleep(12); }
    await k.sleep(500); const l = await p.evaluate(() => window.__log.slice()), end = await p.evaluate(() => __scrollEl.scrollTop); n++;
    // the page must end within the wheel's own way of where it stood (heights of the two pages differ a little here and there)
    const lost = end < from - 150 || end > from + wheeled + 250; if (lost) bad++; if (lost && how.length < 4 || !how.length) how.push(name + ' from ' + Math.round(from) + ' wheel ' + wheeled + ' end ' + Math.round(end) + (lost ? ' LOST ' : ' ok ') + l.map((x) => x.join(' ')).filter((_, i, a) => i < 5 || i > a.length - 3).join(' | ').slice(0, 300));
    name = name === 'Edit' ? 'Done' : 'Edit';
  }
  k.log(`${E} ${V} ${W} cpu${CPU}: ${n} turns with the wheel running, the place lost ${bad} times`); how.forEach((h) => k.log('   ', h)); if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 3)); await s.close(); if (dir) require('fs').rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
