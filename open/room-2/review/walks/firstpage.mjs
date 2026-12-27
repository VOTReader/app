// how fast the first page stands: a fresh browser each time, the processor four times slower, the copies by turns
import { start, sleep } from '../h.mjs';
import { openWith } from '../fx/load.mjs';
const rounds = Number(process.argv[2] || 8), rate = Number(process.argv[3] || 4), withLibrary = process.argv.includes('--library');
const got = { 'wt-base': [], 'wt-lane': [] };
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
for (let i = 0; i < rounds; i++) for (const c of i % 2 ? ['wt-lane', 'wt-base'] : ['wt-base', 'wt-lane']) {
  const ctx = await start(c, { fixed: false }); if (withLibrary) await openWith(ctx);
  const cdp = await ctx.page.createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate', { rate }); await cdp.send('Performance.enable'); if (withLibrary) await cdp.send('Network.enable').then(() => cdp.send('Network.setCacheDisabled', { cacheDisabled: true }));
  await ctx.page.evaluateOnNewDocument(() => { const look = () => { if (document.querySelector('#root button')) { window.__stood = performance.now(); return; } requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await ctx.go(); await ctx.wait(() => window.__stood > 0); await sleep(1500);
  const r = await ctx.page.evaluate(() => ({ stood: window.__stood, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime })); const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  got[c].push({ ...r, script: m.ScriptDuration * 1000, task: m.TaskDuration * 1000, heap: m.JSHeapUsedSize / 1048576 }); await ctx.close();
}
for (const [c, a] of Object.entries(got)) console.log(c, Object.keys(a[0]).map((k) => k + ' ' + med(a.map((x) => x[k])).toFixed(1) + ' [' + Math.min(...a.map((x) => x[k])).toFixed(0) + '-' + Math.max(...a.map((x) => x[k])).toFixed(0) + ']').join('  '));
process.exit(0);
