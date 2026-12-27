// the app opened again and again on a page left in the middle, the wheel (or a trackpad's own run) turning. env E V CPU SECS W ; args: <address> <depth>
const k = require('./kit.cjs'); const [addr, depth] = [process.argv[2], +process.argv[3]]; const V = process.env.V || 'new', E = process.env.E || 'chromium', CPU = +(process.env.CPU || 1), SECS = +(process.env.SECS || 45);
(async () => {
  const T0 = Date.now(); const s = await k.open({ engine: E, version: V, width: +(process.env.W || 1280), height: 800, mobile: false }); await k.go(s, addr); await k.sleep(1200);
  if (CPU > 1 && E === 'chromium') { const c = await s.ctx.newCDPSession(s.page); await c.send('Emulation.setCPUThrottlingRate', { rate: CPU }); }
  await s.ctx.addInitScript(() => { window.__log = []; window.__moves = 0; document.addEventListener('wheel', () => { window.__moves++; }, { capture: true, passive: true }); const t0 = performance.now(); let last = ''; const f = () => { const e = typeof __scrollEl === 'undefined' ? null : __scrollEl; const now = e ? Math.round(e.scrollTop) + '/' + (e.scrollHeight - e.clientHeight) : 'none'; if (now !== last) { window.__log.push([Math.round(performance.now() - t0), e ? Math.round(e.scrollTop) : -1, e ? e.scrollHeight - e.clientHeight : -1, window.__moves]); last = now; } requestAnimationFrame(f); }; requestAnimationFrame(f); });
  let n = 0, lost = 0; const how = []; await s.page.mouse.move(640, 500);
  while (Date.now() - T0 < SECS * 1000) {
    await s.page.evaluate((d) => { document.dispatchEvent(new Event('wheel')); __scrollEl.scrollTop = d; }, depth); await k.sleep(260);
    await s.page.goto('about:blank'); await s.page.goto(s.base, { waitUntil: 'commit' });
    const t0 = Date.now(); let i0 = 0;
    for (;;) { await s.page.mouse.wheel(0, i0++ % 2 ? 6 : 5); await k.sleep(12); if (i0 % 8 === 0) { const d = await s.page.evaluate(() => { const g = window.__log.find((x) => x[2] > 900); return g ? performance.now() - g[0] : 0; }).catch(() => 0); if (d > 700 || Date.now() - t0 > 9000) break; } }
    const l = await s.page.evaluate(() => window.__log); const i = l.findIndex((x) => x[2] > 900); const best = Math.max(0, ...l.slice(i).map((x) => x[1])); n++; const bad = best < depth - 900; if (bad) lost++;
    if (how.length < 3) how.push((bad ? 'LOST ' : 'kept ') + l.slice(Math.max(0, i - 1), i + 5).map((x) => x.join('/')).join('  '));
  }
  k.log(`${E} ${V} ${addr} cpu${CPU}: opened ${n} times with the wheel turning, the place lost ${lost} times`); how.forEach((h) => k.log('    [ms/top/room/wheels]', h)); await s.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 400)); process.exit(1); });
