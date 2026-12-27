import { reader, check, note, done, sleep } from './lib.mjs';
const [engine, build] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
const r = await reader({ engine, build, w: 390, h: 780 });
const st = () => r.page.evaluate((T) => { const f = JSON.parse(localStorage.getItem('vot-answers-fold') || '{}'); const F = [...document.querySelectorAll('.ans-topic .ans-fold')]; return { kept: f[T], open: F.map((e, i) => (e.hasAttribute('hidden') ? null : i)).filter((x) => x != null), folds: F.length, h: document.querySelector('.ans-topic') && Math.round(document.querySelector('.ans-topic').getBoundingClientRect().height) }; }, T);
const say = async (w) => note(w, await st(), 'top', await r.top());
await r.go('?p=wtlb:' + T + ':1', 2500);
await r.scroll(0);
await r.press(/Contents/, { within: '.ans-hero' });
await r.press(/[Ff]old/, { within: '[role=dialog]' });
await r.page.keyboard.press('Escape'); await sleep(500);
await say('folded');
// open two sections by hand
await r.press(/^Show \d+ passage|^Show section/, { nth: 2 });
await say('one opened');
await r.press(/^Show \d+ passage|^Show section/, { nth: 5 });
await say('two opened');
await sleep(1200);
const before = await r.top();
await r.page.reload(); await r.up(); await sleep(2500);
await say('after reload (was ' + before + ')');
await r.shot('ans2-reload');
// a door to a letter inside an open section, and Back
await r.tapEl('.ans-fold:not([hidden]) [data-ans=src]', { soft: true, into: 'center', after: 1800 });
note('door', await r.where(), 'top', await r.top());
await r.shot('ans2-door');
await r.press(/^Back/); await sleep(1500);
await say('Back');
await r.shot('ans2-back');
// from a search
await r.press('Home'); await sleep(500);
await r.press('Search');
await sleep(500);
await r.page.fill('input[type=search], .search-input, input[type=text]', 'homosexuality abomination'); await r.page.keyboard.press('Enter');
await sleep(2500);
await r.shot('ans2-search');
note((await r.names()).slice(0, 30));
note('errors', r.errors);
await done();
