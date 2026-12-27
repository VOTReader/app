// the early question; then Home; Answers opened anew: what stands there, and the same words typed again (the engine long ready); a reload there
import { reader, check, note, done, sleep, toAnswers } from './answers/kit.mjs';
const [, , engine = 'chromium', build = 'fix', words = 'what happens when we die'] = process.argv;
const r = await reader({ engine, build }); await r.go('', 300);
const ready = () => r.page.evaluate(() => { try { return !!(window.VotSearchMini && VotSearchMini.isCurrent()); } catch (_e) { return false; } });
const say = () => r.page.evaluate(() => { const box = document.querySelector('.ans-results') || document.querySelector('.ans-page'); return { q: (document.querySelector('#ans-q') || {}).value, n: document.querySelectorAll('.ans-res').length, said: box ? box.innerText.replace(/\s+/g, ' ').slice(0, 60) : document.title }; });
const type = async () => { const b = await r.page.locator('#ans-q').boundingBox(); await r.page.touchscreen.tap(b.x + 60, b.y + b.height / 2); await sleep(400); for (const ch of words) { await r.page.keyboard.type(ch); await sleep(45); } await sleep(1500); };
await toAnswers(r); await type(); note(build, engine, 'typed, engine', await ready(), JSON.stringify(await say())); await sleep(6000);
await r.press(/^Back to Read|^Back/, { soft: true, wait: 1500, after: 1200, quiet: true }); note('   Back →', await r.page.title(), JSON.stringify(await say()));
for (let i = 0; i < 2 && !/^VOTReader/.test(await r.page.title()); i++) await r.press(/^(Read|Home)$/, { soft: true, wait: 1500, after: 1200, quiet: true });
await sleep(1500); await toAnswers(r).catch(() => {}); await sleep(1500); note('   Answers opened anew, engine', await ready(), JSON.stringify(await say()));
if (!(await say()).q) { await type(); note('   the same words typed again', JSON.stringify(await say())); await sleep(3000); note('   3 s later', JSON.stringify(await say())); }
await r.page.evaluate(() => document.activeElement.blur()); await sleep(1500); note('   keyboard away', JSON.stringify(await say()));
await done();
