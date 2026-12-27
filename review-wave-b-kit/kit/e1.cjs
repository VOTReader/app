// Edit and Done: does the line at the top stay where it is? env E V W H SC TH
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
  const dir = E === 'webkit' ? k.tmp('e1') : null;
  const s = await k.open({ engine: E, version: V, width: +(process.env.W || 390), height: +(process.env.H || 844), scale: process.env.SC || '', theme: process.env.TH || 'dark', ...(dir ? { dir } : {}) }); const p = s.page; await k.go(s);
  await p.evaluate(async () => { for (const [id, w, h] of [['m1', 900, 1300], ['m2', 1400, 700]]) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = id === 'm1' ? '#345' : '#543'; g.fillRect(0, 0, w, h); const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.7)); await JournalMediaStore.put({ id, type: 'image', blob: b, mime: 'image/jpeg', w, h, created: Date.now() }).catch(async (e) => { console.log('put', e && e.message); }); } });
  await sd.put(p, { 'vot-journal': { list: [sd.entry('j_long', 'A long entry', blocks)] } }); await p.reload(); await k.up(p);
  await k.press(p, 'Yours'); await k.press(p, /^Journal/); await k.press(p, /A long entry/, { quiet: true }); await k.sleep(900);
  // the first block of words whose text starts at or under the bar, and how far under the top it stands
  const at = () => p.evaluate(() => { const box = __scrollEl.getBoundingClientRect(); const out = []; for (const e of document.querySelectorAll('.screen-scroll textarea, .screen-scroll p, .screen-scroll h2, .screen-scroll blockquote, .screen-scroll figcaption, .screen-scroll input, .screen-scroll li')) { const t = (e.value !== undefined ? e.value : e.textContent).trim(); const m = /^(?:- )?([PHQI]\d+[a-c]?)\b/.exec(t); if (!m) continue; const r = e.getBoundingClientRect(); if (r.height < 4) continue; const cs = getComputedStyle(e); out.push([m[1], Math.round(r.top + parseFloat(cs.paddingTop) - box.top)]); } return { top: Math.round(__scrollEl.scrollTop), max: __scrollEl.scrollHeight - __scrollEl.clientHeight, list: out }; });
  const cmp = (a, b) => { const m = new Map(b.list); const near = a.list.filter(([, y]) => y > -300 && y < 800).map(([n, y]) => [n, m.has(n) ? m.get(n) - y : null]); return near.map(([n, d]) => n + (d == null ? '?' : (d > 0 ? '+' : '') + d)).join(' '); };
  let worst = 0;
  for (const f of [0.12, 0.35, 0.55, 0.72, 0.9, 1]) {
    await p.evaluate((f) => { document.dispatchEvent(new Event('wheel')); __scrollEl.scrollTop = (__scrollEl.scrollHeight - __scrollEl.clientHeight) * f; }, f); await k.sleep(500);
    const a = await at(); await k.press(p, 'Edit', { exact: true }); await k.sleep(1000); const b = await at(); if (f === 0.55 && process.env.SHOT) await k.shot(p, `e1-${V}-${E}-${process.env.W || 390}-${process.env.SC || 1}-edit`);
    await k.press(p, 'Done', { exact: true }); await k.sleep(1000); const c = await at(); if (f === 0.55 && process.env.SHOT) await k.shot(p, `e1-${V}-${E}-${process.env.W || 390}-${process.env.SC || 1}-read`);
    k.log(`${E} ${V} ${process.env.W || 390} ${process.env.SC || 1} at ${f}: ${a.top}/${a.max} -> edit ${b.top}/${b.max} -> read ${c.top}/${c.max}`); k.log('    edit:', cmp(a, b).slice(0, 170)); k.log('    done:', cmp(a, c).slice(0, 170));
  }
  if (s.errors.length) k.log([...new Set(s.errors)].slice(0, 4)); await s.close(); if (dir) require('fs').rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
