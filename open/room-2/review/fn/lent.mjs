/* everything bundle-d takes from window.__lent: is it lent? both copies */
import { readFileSync } from 'node:fs';
import { start, sleep } from '../h.mjs';
for (const c of ['wt-base', 'wt-lane']) {
  const code = readFileSync('/tmp/claude-0/s/624242455109/scratchpad/' + c + '/app/src/main/assets/dist/bundle-d.js', 'utf8'); const v = [...code.matchAll(/[;,{} ]([\w$]+)=window\.__lent[;,]/g)].map((x) => x[1]); const names = new Set();
  for (const q of new Set(v)) for (const x of code.matchAll(new RegExp('(?<![\\w$.])' + q.replace(/\$/g, '\\$') + '\\.([A-Za-z_$][\\w$]*)', 'g'))) names.add(x[1]);
  const ctx = await start(c, { block: /dist\/bundle-d/ }); await ctx.go(); await sleep(2500);
  console.log(c, 'as', [...new Set(v)].join(','), 'takes', names.size, 'not lent:', await ctx.page.evaluate((n) => n.filter((x) => !window.__lent || !(x in window.__lent)), [...names]), 'lent undefined:', await ctx.page.evaluate((n) => n.filter((x) => window.__lent && x in window.__lent && window.__lent[x] === undefined), [...names]), 'lent in all', await ctx.page.evaluate(() => Object.keys(window.__lent || {}).length)); await ctx.close();
}
process.exit(0);
