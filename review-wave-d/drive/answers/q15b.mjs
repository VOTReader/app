// folded topic: a Saved mark, a Library row (Highlights), and the same with the fold off
import { reader, check, note, done, sleep, para, folds, settle, plant, toAnswers } from './kit.mjs';
const [engine = 'chromium', build = 'd', scale = '1', w = '390'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord', N = 229;
const r = await reader({ engine, build, w: +w, scale: +scale });
await r.go('?p=wtlb:' + T + ':' + N, 1500);
note(await plant(r, [{ key: 'wtlb:' + T + ':' + N, words: 'sending them strong delusions' }]));
await r.scroll(0); await sleep(300);
await r.press(/Contents/, { within: '.ans-hero' }); await r.press(/[Ff]old/, { within: '[role=dialog]' }); await r.page.keyboard.press('Escape'); await sleep(400);
note('folded', await folds(r, T));
const markAt = () => r.page.evaluate(() => { const m = [...document.querySelectorAll('.ans-topic mark[data-group-id]')][0]; const b = m && m.getBoundingClientRect(); const h = document.querySelector('.ans-runhead'); return b && { top: Math.round(b.top), h: Math.round(b.height), head: h && !h.classList.contains('is-hidden') ? Math.round(h.getBoundingClientRect().bottom) : null }; });
await toAnswers(r, /^Saved answers/);
await r.press(/sending them strong/); await sleep(1500); await settle(r);
let m = await markAt(); note('from Saved', m, await folds(r, T)); check(m && m.h > 0 && m.top > (m.head || 66) && m.top < 720, 'Saved answers lands on the mark in a folded topic', m);
await r.shot('answers-q15b-saved');
// fold all again
await r.page.evaluate((T) => { const f = JSON.parse(localStorage.getItem('vot-answers-fold') || '{}'); f[T] = []; localStorage.setItem('vot-answers-fold', JSON.stringify(f)); }, T);
await r.press('Home'); await sleep(400); await r.press('Yours'); await sleep(900); note((await r.names()).slice(0, 25)); await r.shot('answers-q15b-yours');
await r.press(/^Highlights/); await sleep(900); note((await r.names()).slice(0, 25));
await r.press(/sending them strong/); await sleep(1800); await settle(r);
m = await markAt(); note('from Yours', m, await folds(r, T), 'top', await r.top()); check(m && m.h > 0 && m.top > (m.head || 66) && m.top < 720, 'Yours > Highlights lands on the mark in a folded topic', m);
await r.shot('answers-q15b-library');
note(r.errors); await r.close(); await done();
