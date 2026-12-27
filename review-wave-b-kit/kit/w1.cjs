// the app opened again on a page left in the middle, with the finger already moving. env E V ; args: <address> <depth px> <none|syn|cdp> [cpu]
const k = require('./kit.cjs');
const [addr, depth, how, cpu] = [process.argv[2], +process.argv[3] || 3000, process.argv[4] || 'none', +(process.argv[5] || 1)];
const E = process.env.E || 'chromium', V = process.env.V || 'new';
(async () => {
  const dir = k.tmp('w1'); const o = { engine: E, version: V, width: 390, height: 844, dir };
  let s = await k.open(o); await k.go(s, addr); await k.sleep(1500);
  const top = () => s.page.evaluate(() => { const e = typeof __scrollEl === 'undefined' ? null : __scrollEl; return e ? Math.round(e.scrollTop) : null; });
  await s.page.evaluate((d) => { document.dispatchEvent(new Event('wheel')); __scrollEl.scrollTop = d; }, depth); await k.sleep(900);
  await s.page.evaluate((d) => { __scrollEl.scrollTop += 7; }); await k.sleep(4200);
  const was = await top(); const line = await s.page.evaluate(() => { const r = __scrollEl.getBoundingClientRect(); const e = document.elementFromPoint(120, r.top + 60); return e ? e.textContent.trim().slice(0, 50) : ''; });
  await s.close(); await k.sleep(400);
  s = await k.open({ ...o, seed: false });
  if (how === 'syn') await s.ctx.addInitScript(() => { const t0 = performance.now(); const f = () => { const e = document.elementFromPoint(150, 400) || document.body; if (e) e.dispatchEvent(new Event('touchmove', { bubbles: true })); if (performance.now() - t0 < 6000) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await s.ctx.addInitScript(() => { window.__log = []; const t0 = performance.now(); let last = ''; const f = () => { const e = typeof __scrollEl === 'undefined' ? null : __scrollEl; const now = e ? Math.round(e.scrollTop) + '/' + (e.scrollHeight - e.clientHeight) : 'none'; if (now !== last) { window.__log.push(Math.round(performance.now() - t0) + ':' + now); last = now; } if (performance.now() - t0 < 9000) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  let c = null; if (E === 'chromium') { c = await s.ctx.newCDPSession(s.page); if (cpu > 1) await c.send('Emulation.setCPUThrottlingRate', { rate: cpu }); }
  const going = s.page.goto(s.base, { waitUntil: 'commit' });
  if (how === 'cdp') { await going; let y = 600; await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y }] }); const t0 = Date.now(); let n = 0; while (Date.now() - t0 < 5000) { n++; y += (n % 40 < 20 ? 1 : -1); await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y }] }); await k.sleep(12); } await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  // swipes one after another, as someone does who waits for the page: each 260 ms long, 180 px up and down again
  if (how === 'swipes') { await going; const t0 = Date.now(); let up = true; while (Date.now() - t0 < 4500) { let y = up ? 640 : 460; const a = Date.now(); const X = 200; await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: X, y }] }); while (Date.now() - a < 260) { y += up ? -10 : 10; await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: X, y }] }); await k.sleep(12); } for (let i = 0; i < 5; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: X, y }] }); await k.sleep(14); } await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); up = !up; await k.sleep(40); } }
  await going; await k.sleep(how === 'cdp' || how === 'swipes' ? 800 : 6500);
  const now = await top(); const line2 = await s.page.evaluate(() => { const r = __scrollEl.getBoundingClientRect(); const e = document.elementFromPoint(120, r.top + 60); return e ? e.textContent.trim().slice(0, 50) : ''; });
  k.log(`${E} ${V} ${addr} ${how} cpu${cpu}`.padEnd(62), 'left at', was, '-> opened at', now, line === line2 ? '(same words)' : `(${line} | ${line2})`, Math.abs(was - now) < (how === 'swipes' ? 700 : 60) ? 'OK' : 'LOST');
  k.log('    ', (await s.page.evaluate(() => window.__log)).slice(0, 14).join('  '));
  await s.close(); require('fs').rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 400)); process.exit(1); });
