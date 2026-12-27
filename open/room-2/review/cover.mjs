/* which of the app's functions ran in my walks: V8's own count, a function at a time; one line for each page I drove, in cover/ran.jsonl */
import { appendFileSync } from 'node:fs';
const OUT = '/tmp/claude-0/s/624242455109/scratchpad/review/cover/ran.jsonl';
export async function cover(ctx) {
  let c; try { c = await ctx.page.createCDPSession(); await c.send('Profiler.enable'); await c.send('Profiler.startPreciseCoverage', { callCount: false, detailed: false }); } catch (_e) { return; }
  const ran = { b: new Set(), c: new Set(), d: new Set() }; let busy = null;
  const take = () => { if (busy) return busy; busy = (async () => { try {
    const { result } = await Promise.race([c.send('Profiler.takePreciseCoverage'), new Promise((_ok, no) => setTimeout(() => no(new Error('slow')), 4000))]);
    for (const s of result) { const m = /dist\/bundle-([bcd])\.js/.exec(s.url); if (m) for (const f of s.functions) if (f.ranges[0].count > 0) ran[m[1]].add(f.ranges[0].startOffset + '-' + f.ranges[0].endOffset); }
  } catch (_e) { /* the page is going */ } busy = null; })(); return busy; };
  const { go, snap, close } = ctx;
  ctx.go = async (...a) => { await take(); return go(...a); };
  ctx.snap = async (...a) => { const d = await snap(...a); await take(); return d; };
  ctx.close = async () => { await take(); if (ctx.copy === 'wt-lane') try { appendFileSync(OUT, JSON.stringify({ walk: process.argv.slice(1).map((x) => x.split('/').pop()).join(' '), at: new Date().toISOString(), b: [...ran.b], c: [...ran.c], d: [...ran.d] }) + '\n'); } catch (_e) { /* */ } return close(); };
}
