// the same from the app's own Search: can the topic be folded?
import { reader, check, note, done, sleep, folds, settle } from './kit.mjs';
const [engine, build] = process.argv.slice(2); const T = 'regarding-what-is-an-abomination-to-the-lord'; const r = await reader({ engine, build });
await r.go('', 800); await r.press('Search', { soft: true, wait: 4000 }); await sleep(400); await r.page.fill('input[type=search], .search-input, input[type=text]', process.argv[4] || 'churches of men are an abomination'); await r.page.keyboard.press('Enter');
for (let i = 0; i < 60; i++) { await sleep(300); if ((await r.names()).some((x) => /Abomination/.test(x))) break; } await sleep(800); await r.press(/What is an Abomination|Is an Abomination/, { after: 5000 });
const p = await r.page.evaluate(() => { const e = [...document.querySelectorAll('[class*=find-pill]')].find((x) => x.getClientRects().length); return e && e.textContent.slice(0, 40); }); note((await r.where()).title, await r.top(), 'pill', p);
await r.press(/^Done/, { soft: true, wait: 1000, after: 700 }); await r.scroll(0); await sleep(600); await r.press(/Contents/, { within: '.ans-hero', after: 900 }); await r.press(/Fold sections/, { within: '[role=dialog]', after: 900 }); await r.page.keyboard.press('Escape'); await sleep(800); const f = await folds(r, T); check(f.folds === 17, `${build} ${engine} folds after the app's Search`, JSON.stringify([f.folds, f.kept]));
// leave by Home, and come again by Continue reading
await r.press('Home', { after: 900 }); await r.press(/What is an Abomination/, { soft: true, wait: 3000, after: 3000 }); note('again by Home', (await r.where()).title, JSON.stringify(await folds(r, T)), await r.top()); await done();
