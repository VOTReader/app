// the same with Enter (the keyboard's Go) pressed before the engine is ready
import { reader, check, note, done, sleep, toAnswers } from './answers/kit.mjs';
const [, , engine = 'chromium', build = 'd', words = 'what happens when we die'] = process.argv;
const r = await reader({ engine, build }); let free = false; const held = [];
await r.page.route(/bundle-w\.js|search-lexicon|bundle-a-matthew/, async (route) => { if (!free) await new Promise((f) => held.push(f)); await route.continue(); });
await r.go('', 1500); await toAnswers(r); await sleep(300);
const ready = () => r.page.evaluate(() => { try { return !!(window.VotSearchMini && VotSearchMini.isCurrent()); } catch (_e) { return false; } });
const say = () => r.page.evaluate(() => { const box = document.querySelector('.ans-results') || document.querySelector('.ans-page'); const v = [...document.querySelectorAll('.ans-res')].map((e) => e.querySelector('.ans-row-title').textContent.slice(0, 34)); return { n: v.length, said: box ? box.innerText.replace(/\s+/g, ' ').slice(0, 90) : document.title, rows: v.slice(0, 3) }; });
const b = await r.page.locator('#ans-q').boundingBox(); await r.page.touchscreen.tap(b.x + 60, b.y + b.height / 2); await sleep(200); for (const ch of words) { await r.page.keyboard.type(ch); await sleep(45); } await sleep(300); await r.page.keyboard.press('Enter'); await sleep(900);
note(build, engine, '"' + words + '", Enter; engine ready', await ready(), JSON.stringify(await say()), 'field focused', await r.page.evaluate(() => document.activeElement && document.activeElement.id));
free = true; held.splice(0).forEach((f) => f()); const t0 = Date.now(); while (!(await ready()) && Date.now() - t0 < 40000) await sleep(150); await sleep(2500);
note('engine ready   ', await ready(), JSON.stringify(await say()));
await sleep(12000); note('12 s later     ', JSON.stringify(await say())); await r.shot('b11e');
await done();
