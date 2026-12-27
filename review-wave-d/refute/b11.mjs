// words typed before the engine is ready, that no title holds: what stands there then, after Home and back, after a reload, after Enter
import { reader, check, note, done, sleep, toAnswers } from './answers/kit.mjs';
const [, , engine = 'chromium', build = 'd', words = 'hell fire forever'] = process.argv;
const r = await reader({ engine, build }); let free = false; const held = [];
await r.page.route(/bundle-w\.js|search-lexicon|bundle-a-matthew/, async (route) => { if (!free) await new Promise((f) => held.push(f)); await route.continue(); });
await r.go('', 1500); await toAnswers(r); await sleep(300);
const ready = () => r.page.evaluate(() => { try { return !!(window.VotSearchMini && VotSearchMini.isCurrent()); } catch (_e) { return false; } });
const say = () => r.page.evaluate(() => { const box = document.querySelector('.ans-results'); const v = [...document.querySelectorAll('.ans-res')].map((e) => e.querySelector('.ans-row-title').textContent.slice(0, 34)); return { q: (document.querySelector('#ans-q') || {}).value, n: v.length, said: box ? box.innerText.replace(/\s+/g, ' ').slice(0, 170) : '(no results box) ' + document.title, rows: v.slice(0, 5) }; });
const box = r.page.locator('#ans-q'); const b = await box.boundingBox(); await r.page.touchscreen.tap(b.x + 60, b.y + b.height / 2); await sleep(200); for (const ch of words) { await r.page.keyboard.type(ch); await sleep(45); } await sleep(900);
note(build, engine, 'typed, engine ready', await ready(), JSON.stringify(await say()));
free = true; held.splice(0).forEach((f) => f()); const t0 = Date.now(); while (!(await ready()) && Date.now() - t0 < 40000) await sleep(150); await sleep(1200);
note('engine ready', await ready(), JSON.stringify(await say())); await r.shot('b11-typed');
const close = r.page.locator('.ans-results a, .ans-results button').filter({ hasText: /Regarding|Signs|The / }).first();
note('a closest topic', (await close.textContent().catch(() => null))); const cb = await close.boundingBox(); await r.page.touchscreen.tap(cb.x + 60, cb.y + 20); await sleep(2200); note('   opened', await r.page.title());
await r.page.goBack(); await sleep(2800); note('Back           ', JSON.stringify(await say())); await r.shot('b11-back');
await r.page.goBack(); await sleep(1200); note('Back once more ', await r.page.title()); await toAnswers(r); await sleep(2500); note('Answers opened from Home', JSON.stringify(await say()));
const bx = await r.page.locator('#ans-q').boundingBox(); await r.page.touchscreen.tap(bx.x + 60, bx.y + bx.height / 2); await sleep(300); if (!(await say()).q) await r.page.keyboard.type(words, { delay: 40 }); await sleep(1500); note('typed again    ', JSON.stringify(await say())); await r.page.keyboard.press('Enter'); await sleep(2500); note('Enter          ', JSON.stringify(await say()));
await done();
