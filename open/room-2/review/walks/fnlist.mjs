import { start, boot } from '../h.mjs';
import { readFileSync } from 'node:fs';
const N = JSON.parse(readFileSync(new URL('../names-seen.json', import.meta.url), 'utf8'));
const ctx = await start('wt-lane'); await boot(ctx);
const std = await ctx.page.evaluate(async () => { const f = document.createElement('iframe'); document.body.appendChild(f); const n = Object.getOwnPropertyNames(f.contentWindow); f.remove(); return n; });
const own = N['wt-lane'].later.filter((x) => !std.includes(x));
console.log(await ctx.page.evaluate((own) => own.map((n) => { const v = window[n]; return n + ':' + (typeof v === 'function' ? 'f' + v.length : Array.isArray(v) ? 'a' + v.length : typeof v); }).join(' '), own));
await ctx.close();
