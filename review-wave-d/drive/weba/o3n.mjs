/* no signal for real: my own copy of the server, stopped once the app has kept itself */
import { spawn } from 'node:child_process';
import { reader, check, note, done, sleep, webUp, goReal, goRow, state, slid, KEEP } from './w.mjs';
const PORT = 8152; const root = '/tmp/claude-0/s/119878012434/scratchpad/next/app/src/main/assets';
for (const engine of process.argv.slice(2)) {
  const srv = spawn('python3', ['/home/user/app/tools/preview-server.py', String(PORT), root], { stdio: 'ignore', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }); await sleep(1200);
  const r = await reader({ engine, build: 'next', w: 390, h: 780, sw: 'allow', settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP, extra: { baseURL: `http://127.0.0.1:${PORT}/` } }); const a = engine;
  try {
    await r.go('', 800); const t0 = Date.now();
    const kept = () => r.page.evaluate(async () => { let n = 0, graph = false, bible = false; for (const k of await caches.keys()) { const u = (await (await caches.open(k)).keys()).map((q) => q.url); n += u.length; if (u.some((x) => /scripture-web-data\.js/.test(x))) graph = true; if (u.some((x) => /bundle-a-bible\.js/.test(x))) bible = true; } return { n, graph, bible }; });
    let was = -1, same = 0; for (;;) { const k = await kept(); if (k.graph && k.bible && k.n === was) { if (++same > 5) break; } else same = 0; was = k.n; if (Date.now() - t0 > 100000) { note(a, 'gave up waiting', k); break; } await sleep(1000); }
    note(a, 'kept', was, 'files after', Date.now() - t0, 'ms');
    srv.kill(); await sleep(700); r.errors.length = 0;
    const step = async (what, f) => { try { await f(); check(true, a + ' ' + what, await r.page.evaluate(() => (document.querySelector('.sw-panel-title') || document.querySelector('h1') || {}).textContent)); } catch (e) { check(false, a + ' ' + what, String(e.message).slice(0, 200)); } };
    await step('Home loads', async () => { await r.go('', 800); });
    await step('the web opens', async () => { await r.press(/^(The )?Scripture Web/, { after: 200, wait: 15000 }); await webUp(r, 600); });
    await step('Go to John 3:16', async () => { await goReal(r, 'John 3:16'); }); note((await state(r)).vlist);
    await step('on', async () => { await goRow(r, 0); await slid(r); });
    await step('a link into it', async () => { await r.page.goto('/index.html?p=bible:john:3:16&web=verse', { waitUntil: 'load' }); await webUp(r, 800); await r.page.waitForSelector('.sw-panel-title', { timeout: 15000 }); });
    await step("a letter's scriptures", async () => { await r.go('?p=letter:the-wide-path:1', 1200); await r.page.evaluate(() => window.__openScriptureWeb('this-letter')); await webUp(r, 800); await slid(r); await r.page.waitForSelector('.sw-panel-title', { timeout: 15000 }); }); await r.shot('weba-offline-letter');
    await step('My Web', async () => { await r.press(/^Close$/, { within: '.sw-panel', after: 500, quiet: true, soft: true }); await r.press(/^My Web/, { after: 1500, quiet: true }); }); await r.shot('weba-offline-my');
    note('errors', r.errors.slice(0, 8));
  } finally { srv.kill(); await r.close().catch(() => {}); }
}
await done();
