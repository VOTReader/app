/* every name bundle-d reads once at its start: is it there at that moment, and is it still the same thing after a while of use? */
import { readFileSync } from 'node:fs';
import { start, sleep } from '../h.mjs';
import { openWith } from '../fx/load.mjs';
const code = readFileSync('/tmp/claude-0/s/624242455109/scratchpad/wt-lane/app/src/main/assets/dist/bundle-d.js', 'utf8');
const m = [...code.matchAll(/[;,{} ]([\w$]+)=window;/g)].map((x) => x[1]); console.log('names of the page', m.slice(0, 5));
const page = m.map((v) => ({ v, n: [...code.matchAll(new RegExp('(?:var |,)([\\w$]+)=' + v.replace('$', '\\$') + '\\.([A-Za-z_$][\\w$]*)(?=[;,])', 'g'))].map((x) => x[2]) })).sort((a, b) => b.n.length - a.n.length)[0];
const names = [...new Set(page.n)]; console.log('read once:', names.length, names.join(' '));
const ctx = await start('wt-lane', { block: /dist\/bundle-d/ });
await ctx.go(); await sleep(3000); console.log('with bundle-d missing, not there:', await ctx.page.evaluate((names) => names.filter((n) => typeof window[n] === 'undefined'), names), 'null:', await ctx.page.evaluate((names) => names.filter((n) => window[n] === null), names));
ctx.block.re = null;
await ctx.page.evaluateOnNewDocument((names) => { document.addEventListener('DOMContentLoaded', () => { window.__first = {}; for (const n of names) window.__first[n] = window[n]; }); }, names);
await openWith(ctx); const changed = () => ctx.page.evaluate((names) => names.filter((n) => window.__first[n] !== window[n]), names); console.log('changed after the start:', await changed());
for (const t of ['Listen', 'Yours', 'Read']) { await ctx.page.evaluate((t) => [...document.querySelectorAll('.tabbar-tab')].find((x) => x.textContent.trim() === t)?.click(), t); await sleep(1200); }
await ctx.page.evaluate(() => { for (const f of ['__loadVotCorpus', '__loadBibleCorpus', '__loadMatthewCorpus', '__loadAnswersCorpus']) window[f] && window[f](); }); await sleep(4000); console.log('changed after every corpus came:', await changed());
await ctx.close(); process.exit(0);
