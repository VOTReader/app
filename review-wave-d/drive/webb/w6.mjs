// 1280 with a keyboard: Backspace all the way to the first stop, then Shift+Backspace forward again; a branch; the path's list
import { reader, check, note, done, sleep, fromHome, goTo, card, rows, openRow, rowAct, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build, w: 1280, h: 800 });
await fromHome(r);
const way = [];
const go = async (x) => { await goTo(r, x); await cardUp(r, 300); way.push((await card(r)).title); };
const along = async (re) => { const all = await rows(r); const i = all.findIndex((x) => re.test(x)); await openRow(r, i); await rowAct(r); way.push((await card(r)).title); };
await go('John 3:16-18'); await along(/^Romans 8:1 .*from 3:18/); await go('Isaiah 7:14'); await along(/^Matthew 1:22.*prophecy/); await along(/^(1 Kings 8:15|Matthew 8:17)/); await go('Micah 5:2'); await along(/^Matthew 2:1.*prophecy/); await go('Psalm 118:26'); await along(/^Matthew 21:.*prophecy/);
note('way', way.join(' > '), '|', (await card(r)).path);
await r.shot('webb-w6-end');
const title = async () => (await card(r)).title || '(no card)';
const key = async (k) => { const was = await title(); await r.page.keyboard.press(k); const t = Date.now(); while (Date.now() - t < 4000 && (await title()) === was) await sleep(40); await sleep(250); return title(); };
const back = [await title()]; for (let i = 0; i < 14; i++) { const n = await key('Backspace'); if (n === back[back.length - 1]) break; back.push(n); }
check(back.join('>') === way.slice().reverse().join('>'), 'Backspace all the way is the way backwards', back.join(' > '));
if (back[back.length - 1] === '(no card)') note('it closed the last card'); 
const fwd = [await title()]; for (let i = 0; i < 14; i++) { const n = await key('Shift+Backspace'); if (n === fwd[fwd.length - 1]) break; fwd.push(n); }
check(fwd.join('>') === way.join('>'), 'Shift+Backspace all the way is the way again', fwd.join(' > '));
note('path', (await card(r)).path);
// the path's own list
await r.tapEl('.sw-pbar-path', { after: 900, mouse: true });
note('stops', await r.page.evaluate(() => [...document.querySelectorAll('.sw-stops .sw-vr')].map((e) => e.querySelector('.sw-vr-ref').textContent.trim() + (e.querySelector('.sw-vr-note') ? ' [' + e.querySelector('.sw-vr-note').textContent.trim() + ']' : '')))); await r.shot('webb-w6-path');
note('errors', r.errors);
await done();
