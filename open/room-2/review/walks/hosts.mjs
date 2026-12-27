// with the service worker: installed, then no signal at all; the pages open, a page not kept says so; then an update waits and is taken
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { sayStored } from '../stored.mjs';
await both('no signal, with the worker', async (ctx, say) => {
  const k = kit(ctx, say), { page } = ctx;
  await page.setRequestInterception(false).catch(() => {});
  await ctx.go(); await ctx.throughFirstRun(page); await sleep(700); await ctx.declineTourOffer(page); await sleep(500);
  const ready = await page.evaluate(() => Promise.race([navigator.serviceWorker.ready.then((r) => 'ready ' + !!r.active), new Promise((ok) => setTimeout(() => ok('no worker'), 25000))])); say(ready);
  await sleep(4000);
  const cached = () => page.evaluate(async () => { const o = {}; for (const n of await caches.keys()) o[n.replace(/v?\d+\.\d+\.\d+-[0-9a-f]+/, 'V')] = (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname.replace(/^.*\/(dist|src|fonts)\//, '$1/')).sort(); return o; });
  const before = await cached(); say('kept', Object.fromEntries(Object.entries(before).map(([n, l]) => [n, l.length + ' files'])));
  ctx.snaps.set('kept files', JSON.stringify(before, null, 1));
  await ctx.go(); await sleep(2500); say('controlled', await page.evaluate(() => !!navigator.serviceWorker.controller));
  await page.setOfflineMode(true); await ctx.go().catch((e) => say('go: ' + e.message.slice(0, 100))); await sleep(4000); await ctx.snap('home without signal'); say(await ctx.controls());
  await k.letter(/^Volume Two/, /The Seventh Day/).catch((e) => say('letter: ' + e.message.slice(0, 200))); await ctx.snap('letter without signal');
  await k.tab('Read'); await ctx.press(/The Bible/); await sleep(1500); await ctx.snap('bible without signal');
  await k.tab('Listen'); await sleep(1500); await ctx.snap('listen without signal');
  await k.tab('Read'); await ctx.press(/Answers Only God/); await sleep(2500); await ctx.snap('answers without signal');
  await k.tab('Read'); await ctx.press(/Studies/); await sleep(2500); await ctx.snap('studies without signal');
  await k.tab('Read'); await ctx.press(/^Search/); await sleep(1500); await ctx.snap('search without signal');
  await page.setOfflineMode(false); await sleep(1500); await ctx.snap('signal again');
}, { max: 10, lines: 10, start: { sw: true } });
