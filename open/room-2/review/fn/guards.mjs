/* every question the lane's build answers for good, asked of the lane's own built page in four kinds of browser, at bundle-d's start and later */
import { readFileSync } from 'node:fs';
import { start, sleep } from '../h.mjs';
import { openWith } from '../fx/load.mjs';
import { shell, oldShell, iphone } from '../fx/shell.mjs';
const all = new Map(); for (const b of ['b', 'd']) for (const m of readFileSync('/tmp/claude-0/s/624242455109/scratchpad/review/wt-asked/app/src/main/assets/dist/bundle-' + b + '.js', 'utf8').matchAll(/__ask\("([^"]+)","([^"]+)",([^,]+),([^,]+),"([^"]+)"/g)) { const val = (x) => x === '!0' ? true : x === '!1' ? false : x === 'true'; const key = m[1] + '|' + m[2] + '|' + val(m[3]) + '|' + val(m[4]); (all.get(key) || all.set(key, []).get(key)).push(b + ' ' + m[5]); }
console.log('questions', [...all.values()].reduce((a, v) => a + v.length, 0), 'kinds of question', all.size, 'names', new Set([...all.keys()].map((k) => k.split('|')[0])).size);
const qs = [...all.keys()].map((k) => k.split('|'));
const other = (page, when) => page.evaluate((qs) => qs.filter(([n, kind, eq, said]) => { let t; try { t = n.split('.').reduce((o, p) => o[p], window); t = typeof t; } catch (_e) { t = 'THROWS'; } return String((t === kind) === (eq === 'true')) !== said; }).map((q) => q.join(' ')), qs).then((l) => console.log(when, 'other answers:', l.length, l.slice(0, 40)));
for (const [kind, before] of [['plain', []], ['android', [shell]], ['old shell', [oldShell]], ['iphone', [iphone]]]) {
  const ctx = await start('wt-lane', { before });
  await ctx.page.evaluateOnNewDocument((qs) => { document.addEventListener('DOMContentLoaded', () => { window.__atStart = qs.filter(([n, kind, eq, said]) => { let t; try { t = n.split('.').reduce((o, p) => o[p], window); t = typeof t; } catch (_e) { t = 'THROWS'; } return String((t === kind) === (eq === 'true')) !== said; }).map((q) => q.join(' ')); }); }, qs);
  await openWith(ctx, 'library', null).catch((e) => console.log(String(e.message).slice(0, 200)));
  console.log(kind, 'when the page was read:', await ctx.page.evaluate(() => window.__atStart)); await sleep(1500); await other(ctx.page, kind + ' later'); await ctx.close();
}
process.exit(0);
