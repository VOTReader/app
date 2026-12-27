import { open, sleep } from './kit.mjs';
const a = await open(process.argv[2], { state: { theme: 'dark' } });
const cdp = await a.page.createCDPSession(); const W = 412;
const url = a.page.url().split('?')[0].split('#')[0];
const touch = (type, x, y, t) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }], ...(t ? { timestamp: t } : {}) });
const path = (ms) => { const n = Math.max(6, Math.round(ms / 14)); return Array.from({ length: n + 1 }, (_, i) => { const p = i / n; return [Math.round(W * 0.82 - W * 0.6 * (p * p * (3 - 2 * p))), Math.round(470 - 6 * p), Math.round(ms * p)]; }); };
async function finger(ms, lateEnd) {
  const p = path(ms), t0 = Date.now(), seen = [];
  await touch('touchStart', p[0][0], p[0][1]);
  for (const [x, y, at] of p.slice(1)) { const w = at - (Date.now() - t0); if (w > 0) await sleep(w); await touch('touchMove', x, y); seen.push(Date.now() - t0); }
  if (lateEnd) await sleep(lateEnd);
  await touch('touchEnd', p[p.length - 1][0], p[p.length - 1][1]); return [seen[seen.length - 1], Date.now() - t0];
}
const out = [];
for (const [gap, late] of [[70, 0], [70, 0], [70, 0], [70, 60], [120, 0], [200, 0]]) {
  await a.page.goto(url + '?p=bible:genesis:1:1', { waitUntil: 'load' }); await sleep(3500);
  const f1 = await finger(130, 0); await sleep(gap); const f2 = await finger(130, late); await sleep(1500);
  const where = await a.ev(() => { const b = [...document.querySelectorAll('h1,[role=heading],.chapter-title,.bar-title')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 2; }).map((e) => e.textContent.trim()); return b.slice(0, 3).join(' | '); });
  out.push(`gap ${gap} late ${late}: finger ${f1} / ${f2} ms -> ${where}`);
}
console.log(out.join('\n')); await a.close();
