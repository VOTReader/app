// a file of the app that does not come: each bundle, the sheet of styles, at the first start and once the library is there; what the page says, and what it does when it comes later
import { both, sleep } from '../h.mjs';
import { openWith } from '../fx/load.mjs';
const FILES = (process.argv[2] || 'bundle-a,bundle-b,bundle-c,bundle-d,bundle-w,app.min.css').split(',');
const seen = (ctx) => ctx.page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 900) + ' || focus ' + (document.activeElement && document.activeElement.tagName) + ' || title ' + document.title);
for (const f of FILES) await both('does not come: ' + f, async (ctx, say) => {
  const re = new RegExp('dist/' + f.replace('.', '\\.'));
  ctx.block.re = re; await ctx.go(); await sleep(6000);
  say('first', await seen(ctx)); await ctx.snap('first');
  const c = await ctx.controls(); say(c);
  ctx.block.re = null;
  const again = c.find((x) => /again|reload|retry/i.test(x)); if (again) { await ctx.press(new RegExp('^' + again.replace(/[^\w ]/g, '.'))).catch((e) => say(String(e.message).slice(0, 200))); await sleep(5000); say('later', await seen(ctx)); await ctx.snap('later'); }
  // with a library, and the file missing at a later start
  await openWith(ctx); const before = await ctx.page.evaluate(async () => { const d = await new Promise((ok) => { const r = indexedDB.open('votreader'); r.onsuccess = () => ok(r.result); }); const o = {}; for (const s of d.objectStoreNames) o[s] = await new Promise((ok) => { const r = d.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(JSON.stringify(r.result).length); }); d.close(); return JSON.stringify(o); });
  ctx.block.re = re; await ctx.go(); await sleep(6000); say('with a library', await seen(ctx)); await ctx.snap('with a library');
  ctx.block.re = null; await ctx.go(); await sleep(3500); say('after', (await seen(ctx)).slice(0, 300));
  const after = await ctx.page.evaluate(async () => { const d = await new Promise((ok) => { const r = indexedDB.open('votreader'); r.onsuccess = () => ok(r.result); }); const o = {}; for (const s of d.objectStoreNames) o[s] = await new Promise((ok) => { const r = d.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(JSON.stringify(r.result).length); }); d.close(); return JSON.stringify(o); });
  say('stored before', before); say('stored after', after);
}, { max: 10, lines: 10 });
