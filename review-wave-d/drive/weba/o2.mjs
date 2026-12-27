/* no signal in Safari's engine, the page already open (its driver cannot load a page with no signal); and a letter's threads in both */
import { reader, check, note, done, sleep, webUp, goReal, goRow, state, slid, settled, KEEP } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build] = a.split(':'); const r = await reader({ engine, build, w: 390, h: 780, sw: 'allow', settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP });
  await r.go('', 800); const t0 = Date.now();
  const kept = () => r.page.evaluate(async () => { let n = 0, graph = false, bible = false; for (const k of await caches.keys()) { const u = (await (await caches.open(k)).keys()).map((q) => q.url); n += u.length; if (u.some((x) => /scripture-web-data\.js/.test(x))) graph = true; if (u.some((x) => /bundle-a-bible\.js/.test(x))) bible = true; } return { n, graph, bible }; });
  let was = -1, same = 0; for (;;) { const k = await kept(); if (k.graph && k.bible && k.n === was) { if (++same > 5) break; } else same = 0; was = k.n; if (Date.now() - t0 > 100000) { note(a, 'gave up waiting', k); break; } await sleep(1000); }
  note(a, 'kept', was, 'files after', Date.now() - t0, 'ms');
  await r.go('?p=letter:the-wide-path:1', 1500); r.page.on('response', (q) => { if (q.status() >= 500) note('503', q.url().slice(-70)); });
  await r.ctx.setOffline(true); r.errors.length = 0;
  const step = async (what, f) => { try { await f(); check(true, a + ' ' + what, await r.page.evaluate(() => (document.querySelector('.sw-panel-title') || document.querySelector('h1') || {}).textContent)); } catch (e) { check(false, a + ' ' + what, String(e.message).slice(0, 200)); } };
  await step("this letter's scriptures", async () => { await r.page.evaluate(() => window.__openScriptureWeb('this-letter')); await webUp(r, 800); await slid(r); await r.page.waitForSelector('.sw-panel-title', { timeout: 15000 }); }); note(await state(r)); await r.shot('weba-offline-letter');
  await step('Go to John 3:16', async () => { await goReal(r, 'John 3:16'); }); note((await state(r)).vlist);
  await step('on', async () => { await goRow(r, 0); await slid(r); });
  await step('My Web', async () => { await r.press(/^Close$/, { within: '.sw-panel', after: 500, quiet: true, soft: true }); await r.press(/^My Web/, { after: 1500, quiet: true }); }); await r.shot('weba-offline-my');
  note('errors', r.errors.slice(0, 8)); await r.close();
}
await done();
