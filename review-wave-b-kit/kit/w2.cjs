// the app opened again and again on a page left in the middle, real swipes from the first moment on. env E V CPU SECS; args: <address> <depth>
const k = require('./kit.cjs'); const [addr, depth] = [process.argv[2], +process.argv[3]]; const V = process.env.V || 'new', CPU = +(process.env.CPU || 1), SECS = +(process.env.SECS || 48);
(async () => {
  const T0 = Date.now(); const s = await k.open({ version: V }); await k.go(s, addr); await k.sleep(1200);
  const c = await s.ctx.newCDPSession(s.page); if (CPU > 1) await c.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await s.ctx.addInitScript(() => { window.__log = []; window.__moves = 0; document.addEventListener('touchmove', () => { window.__moves++; }, { capture: true, passive: true }); const t0 = performance.now(); let last = ''; const f = () => { const e = typeof __scrollEl === 'undefined' ? null : __scrollEl; const now = e ? Math.round(e.scrollTop) + '/' + (e.scrollHeight - e.clientHeight) : 'none'; if (now !== last) { window.__log.push([Math.round(performance.now() - t0), e ? Math.round(e.scrollTop) : -1, e ? e.scrollHeight - e.clientHeight : -1, window.__moves]); last = now; } requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const T = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }).catch(() => {});
  let n = 0, lost = 0; const how = [];
  while (Date.now() - T0 < SECS * 1000) {
    await s.page.evaluate((d) => { document.dispatchEvent(new Event('wheel')); __scrollEl.scrollTop = d; }, depth); await k.sleep(260);
    await s.page.goto('about:blank'); await s.page.goto(s.base, { waitUntil: 'commit' });
    let on = true, up = true; const t0 = Date.now();
    while (on) { let y = up ? 640 : 460; const a = Date.now(); await T('touchStart', 200, y); while (Date.now() - a < 200) { y += up ? -8 : 8; await T('touchMove', 200, y); await k.sleep(10); } await T('touchEnd'); up = !up; await k.sleep(30);
      const l = await s.page.evaluate(() => window.__log).catch(() => []); const got = l.find((x) => x[2] > 900); if (got && l.length && (await s.page.evaluate((g) => performance.now() - g, got[0]).catch(() => 0)) > 900 || Date.now() - t0 > 9000) on = false; }
    const l = await s.page.evaluate(() => window.__log); const i = l.findIndex((x) => x[2] > 900); const best = Math.max(0, ...l.slice(i).map((x) => x[1])); n++;
    if (process.env.SHOW && n <= +process.env.SHOW) k.log('   ', best < depth - 500 ? 'LOST' : 'kept', l.slice(Math.max(0, i - 2), i + 6).map((x) => x.join('/')).join('  '));
    if (best < depth - 500) { lost++; how.push(l.slice(Math.max(0, i - 1), i + 4).map((x) => x.join('/')).join(' ')); }
  }
  k.log(`${V} ${addr} cpu${CPU}: opened ${n} times with swipes, the place lost ${lost} times`); how.slice(0, 3).forEach((h) => k.log('    [ms/top/room/moves]', h)); await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 400)); process.exit(1); });
