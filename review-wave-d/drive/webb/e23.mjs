/* the key's cues that give way: how long does each still stand, drawn, at the row's start (over the pills)? args engine:build:w:h … */
import { reader, check, note, done, sleep, fromHome } from './kit.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build, w, h] = a.split(':');
  const r = await reader({ engine, build, w: +w, h: +h });
  await fromHome(r);
  await r.page.evaluate(() => { window.__c = []; window.__on = true; const t0 = performance.now(); const tick = () => { const rows = [...document.querySelectorAll('.sw-wbot .sw-legend-line, .sw-wbot .sw-legend-line > *')].filter((e) => { const c = getComputedStyle(e); if (c.position !== 'absolute' || c.visibility !== 'visible' || c.display === 'none') return false; const b = e.getBoundingClientRect(); return b.width > 0 && [...document.querySelectorAll('.sw-wpills .sw-pill, .sw-wbot button:not(.sw-chip)')].some((p) => { const q = p.getBoundingClientRect(); return q.width && Math.min(b.right, q.right) - Math.max(b.left, q.left) > 2 && Math.min(b.bottom, q.bottom) - Math.max(b.top, q.top) > 2; }); }); const now = Math.round(performance.now() - t0); if (rows.length) window.__c.push([now, rows.map((e) => e.textContent.trim().slice(0, 22)).join(' + '), document.querySelector('.sw-root').className.replace(/^sw-root /, '')]); if (window.__on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const take = async (what) => { await sleep(1400); const c = await r.page.evaluate(() => { const x = window.__c; window.__c = []; return x; }); const words = [...new Set(c.map((x) => x[1]))]; check(c.length === 0, a + ' ' + what, c.length ? c.length + ' frames over ' + (c[c.length - 1][0] - c[0][0]) + ' ms: ' + words.slice(0, 3).join(' | ') + ' · ' + c[0][2] : ''); };
  await take('opening');
  await r.press(/^Filters/, { within: '.sw-root', after: 700 }); await take('Filters opened');
  await r.press(/^Old to New$/, { within: '.sw-filter-sheet', after: 400 }); await r.press('Close the filters', { after: 0 }); await take('Filters closed');
  await r.press(/^(Clear the filters|Clear filters)/, { after: 0, quiet: true, soft: true }); await take('filters cleared');
  const turn = async (W, H) => { if (engine === 'chromium') { const c = await r.ctx.newCDPSession(r.page); await c.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: true }); } else await r.page.setViewportSize({ width: W, height: H }); };
  await turn(+h, +w); await take('phone turned');
  await turn(+w, +h); await take('phone turned back');
  const late = await r.page.evaluate(() => [...document.querySelectorAll('.sw-wbot .sw-legend-line, .sw-wbot .sw-legend-line > *')].filter((e) => { const c = getComputedStyle(e); return c.position === 'absolute' && c.visibility === 'visible'; }).map((e) => e.textContent.trim().slice(0, 20)));
  check(late.length === 0, a + ' at rest', late.join(' | ')); await r.close();
}
await done();
