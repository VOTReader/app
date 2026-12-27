// words typed in Answers before the engine is ready, that no title holds: the list then, when the engine is ready, after the keyboard is put away, 10 s later, after Enter
import { reader, check, note, done, sleep, toAnswers } from './answers/kit.mjs';
const [, , engine = 'chromium', build = 'd', words = 'what happens when we die', hold = '1'] = process.argv;
const r = await reader({ engine, build }); let free = !+hold; const held = [];
await r.page.route(/bundle-w\.js|search-lexicon|bundle-a-matthew/, async (route) => { if (!free) await new Promise((f) => held.push(f)); await route.continue(); });
await r.go('', 1500); await toAnswers(r); await sleep(300);
const ready = () => r.page.evaluate(() => { try { return !!(window.VotSearchMini && VotSearchMini.isCurrent()); } catch (_e) { return false; } });
const say = () => r.page.evaluate(() => { const box = document.querySelector('.ans-results') || document.querySelector('.ans-page'); const v = [...document.querySelectorAll('.ans-res')].map((e) => e.querySelector('.ans-row-title').textContent.slice(0, 34)); return { n: v.length, said: box ? box.innerText.replace(/\s+/g, ' ').slice(0, 110) : document.title, rows: v.slice(0, 4) }; });
const b = await r.page.locator('#ans-q').boundingBox(); await r.page.touchscreen.tap(b.x + 60, b.y + b.height / 2); await sleep(200); for (const ch of words) { await r.page.keyboard.type(ch); await sleep(45); } await sleep(900);
note(build, engine, '"' + words + '" typed, engine ready', await ready(), JSON.stringify(await say()));
free = true; held.splice(0).forEach((f) => f()); const t0 = Date.now(); while (!(await ready()) && Date.now() - t0 < 40000) await sleep(150); await sleep(1500);
note('engine ready   ', await ready(), JSON.stringify(await say()));
await r.page.evaluate(() => document.activeElement.blur()); await sleep(1500); note('keyboard away  ', JSON.stringify(await say()));
await sleep(8000); note('8 s later      ', JSON.stringify(await say())); await r.shot('b11m');
await r.page.locator('#ans-q').focus(); await r.page.keyboard.press('Enter'); await sleep(2500); note('Enter          ', JSON.stringify(await say()));
await done();
