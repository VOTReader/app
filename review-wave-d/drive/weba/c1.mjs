/* 57: where the credit breaks at every width, and whether anything stands on it */
import { reader, check, note, done, sleep, openWeb, goReal, slid, settled, KEEP } from './w.mjs';
const [engine, build, scale] = (process.argv[2] || 'chromium:d').split(':');
const sizes = (process.argv[3] || '568x320,640x360,667x375,740x360,780x390,844x390,852x393,891x411,932x430,360x740,390x780,430x932,1024x700,1280x800').split(',').map((s) => s.split('x').map(Number));
const look = (r) => r.page.evaluate(() => {
  const root = document.querySelector('.sw-root'), rot = root.classList.contains('sw-rotated');
  const L = (q) => rot ? { l: q.top, r: q.bottom, t: innerWidth - q.right, b: innerWidth - q.left } : { l: q.left, r: q.right, t: q.top, b: q.bottom };
  const el = document.querySelector('.sw-wbot .sw-credit') || document.querySelector('.sw-credit'); if (!el || !el.getClientRects().length) return { none: true };
  const lines = []; const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
  while ((n = walk.nextNode())) for (let i = 0; i < n.length; i++) { const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); const c = g.getClientRects()[0]; if (!c) continue; const q = L(c); const last = lines[lines.length - 1]; if (last && Math.abs(last.t - q.t) < 5) { last.s += n.data[i]; last.r = Math.max(last.r, q.r); } else lines.push({ t: q.t, l: q.l, r: q.r, b: q.b, s: n.data[i] }); }
  const box = { l: Math.min(...lines.map((x) => x.l)), r: Math.max(...lines.map((x) => x.r)), t: lines[0].t, b: lines[lines.length - 1].b };
  const hits = [...root.querySelectorAll('button, .sw-legend-line, .sw-panel, .sw-filter-pill')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden' && !b.closest('.sw-legend-sub')).map((b) => [b, L(b.getBoundingClientRect())]).filter(([b, q]) => q.l < box.r - 0.5 && q.r > box.l + 0.5 && q.t < box.b - 0.5 && q.b > box.t + 0.5).map(([b, q]) => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 24) + ' by ' + Math.round(Math.min(box.r, q.r) - Math.max(box.l, q.l)) + 'x' + Math.round(Math.min(box.b, q.b) - Math.max(box.t, q.t)));
  const H = rot ? innerWidth : innerHeight, W = rot ? innerHeight : innerWidth;
  return { lines: lines.map((x) => x.s.trim()), hits, out: box.b > H + 0.5 || box.r > W + 0.5 || box.l < -0.5, slot: Math.round(box.r - box.l) };
});
const r = await reader({ engine, build, w: 780, h: 390, touch: true, extra: { isMobile: false }, scale: +(scale || 1), settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
await openWeb(r); const seen = {}; const cdp = engine === 'chromium' ? await r.ctx.newCDPSession(r.page) : null;
const size = async (w, h) => { if (cdp) await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); else await r.page.setViewportSize({ width: w, height: h }); };
const all = async (what) => { for (const [w, h] of sizes) { await size(w, h); await sleep(450); await settled(r, 2500); const k = await look(r); const s = k.none ? 'no credit' : k.lines.join(' / ') + (k.hits.length ? '  ON ' + k.hits.join(', ') : '') + (k.out ? '  OUT' : ''); (seen[what] = seen[what] || []).push(w + 'x' + h + ': ' + s); } };
await all('whole'); 
await size(780, 390); await sleep(500); await r.page.evaluate(() => { const b = [...document.querySelectorAll('.sw-wzoom button')].pop(); for (let i = 0; i < 4; i++) b.click(); }); await settled(r); await all('zoomed');
await size(780, 390); await sleep(500); await goReal(r, 'John 3:16'); await r.page.evaluate(() => { const b = [...document.querySelectorAll('.sw-wzoom button')].pop(); for (let i = 0; i < 4; i++) b.click(); }); await settled(r); await all('zoomed, card');
for (const k of Object.keys(seen)) { note(engine, build, scale || 1, k); for (const s of seen[k]) note('  ', s); }
note(r.errors); await r.close(); await done();
