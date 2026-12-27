/* no signal: the web, a verse, a letter's threads, a link into it, the reader and back */
import { reader, check, note, done, sleep, webUp, goReal, goRow, state, slid, settled, KEEP, spot } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build] = a.split(':'); const r = await reader({ engine, build, w: 390, h: 780, sw: 'allow', settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
  await r.go('', 800); const t0 = Date.now();
  const kept = () => r.page.evaluate(async () => { let n = 0, graph = false, bible = false; for (const k of await caches.keys()) { const u = (await (await caches.open(k)).keys()).map((q) => q.url); n += u.length; if (u.some((x) => /scripture-web-data\.js/.test(x))) graph = true; if (u.some((x) => /bundle-a-bible\.js/.test(x))) bible = true; } return { n, graph, bible }; });
  let was = -1, same = 0; for (;;) { const k = await kept(); if (k.graph && k.bible && k.n === was) { if (++same > 5) break; } else same = 0; was = k.n; if (Date.now() - t0 > 100000) { note(a, 'gave up waiting', k); break; } await sleep(1000); }
  note(a, 'kept after', Date.now() - t0, 'ms', await r.page.evaluate(async () => { const o = {}; for (const k of await caches.keys()) o[k] = (await (await caches.open(k)).keys()).length; return [o, !!navigator.serviceWorker.controller]; }));
  await sleep(1500);
  await r.ctx.setOffline(true); r.errors.length = 0;
  const step = async (what, f) => { try { await f(); check(true, a + ' ' + what, await r.page.evaluate(() => (document.querySelector('.sw-panel-title') || document.querySelector('h1') || {}).textContent)); } catch (e) { check(false, a + ' ' + what, String(e.message).slice(0, 200)); } };
  await step('Home loads', async () => { await r.go('', 800); });
  await step('the web opens', async () => { await r.press(/^(The )?Scripture Web/, { after: 200, wait: 15000 }); await webUp(r, 600); });
  await step('Go to John 3:16', async () => { await goReal(r, 'John 3:16'); });
  await step('on to its first verse', async () => { await goRow(r, 0); await slid(r); });
  await r.shot('weba-offline-verse');
  await step('Open in reader', async () => { await r.press(/^Open in reader/, { within: '.sw-panel', after: 1500 }); await r.page.waitForFunction(() => !document.querySelector('.sw-root'), null, { timeout: 15000 }); }); note(await r.where());
  await step('Back to the web', async () => { await r.press(/^Back/, { after: 800 }); await webUp(r, 600); }); note((await state(r)).title);
  await step('a link into it', async () => { await r.page.goto('/index.html?p=bible:john:3:16&web=verse', { waitUntil: 'load' }); await webUp(r, 1200); await r.page.waitForSelector('.sw-panel', { timeout: 15000 }); }); note((await state(r)).title);
  await r.shot('weba-offline-link');
  await step("a letter's threads", async () => { await r.page.evaluate(() => { const g = globalThis; g.__openScriptureWeb && g.__openScriptureWeb(null, { mine: true }); }); await sleep(1500); }); note(await state(r));
  note('errors', r.errors.slice(0, 8)); await r.close();
}
await done();
