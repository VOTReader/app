// what stands on the page while the letters' file is held back after a tap on Continue
import { reader, check, note, done, sleep, at } from './kit.mjs';
const [, , engine = 'chromium', build = 'fix'] = process.argv;
const r = await reader({ engine, build }); await r.go('?p=letter:the-wide-path:1', 2500); await sleep(3000); await r.scroll(900); await sleep(2500); await r.press(/^(Home|Read)$/, { soft: true, wait: 1500, after: 1500, quiet: true });
let let_go; const gate = new Promise((k) => { let_go = k; }); await r.page.route(/bundle-a-vot/i, async (x) => { await gate; await x.continue().catch(() => {}); });
await r.go('', 1200); await r.page.waitForSelector('.home-half.home-now', { timeout: 15000 });
const look = () => r.page.evaluate(() => ({ title: document.title, body: document.body.className, scrolls: [...document.querySelectorAll('.screen-scroll')].map((c) => [c.className.slice(0, 60), !!c.closest('[inert]'), c.getClientRects().length, c.scrollTop, c.innerText.replace(/\s+/g, ' ').slice(0, 60)]), load: [...document.querySelectorAll('.route-fallback,.sc-sheet-loading')].map((e) => [e.className, e.parentElement.className, e.innerText.slice(0, 30)]) }));
const b = await r.page.locator('.home-half.home-now').boundingBox(); await r.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
for (const w of [100, 700, 1000, 2000]) { await sleep(w); note(w, JSON.stringify(await look())); } let_go(); for (const w of [100, 300, 600, 2000]) { await sleep(w); note('let go', w, JSON.stringify(await look())); } await done();
