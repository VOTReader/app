// the path's list: go to a stop in the middle, then Back, then on from there (a side path), then Back all the way
import { reader, check, note, done, sleep, fromHome, goTo, card, line, rows, openRow, rowAct, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd'] = process.argv;
const r = await reader({ engine, build });
await fromHome(r);
const say = (c) => c.title || (c.screen === 'web' ? '(web, no card)' + (c.path ? ' ' + c.path : '') : '(page) ' + c.screen);
const along = async (re) => { const all = await rows(r); const i = all.findIndex((x) => re.test(x)); if (i < 0) throw new Error('no row ' + re + ' in ' + all.slice(0, 30).join(', ')); await openRow(r, i); await rowAct(r); return all[i]; };
await goTo(r, 'Isaiah 7:14'); await cardUp(r, 400); note(line(await card(r)));
note(await along(/^Matthew 1:22-23|^Matthew 1:22.*prophecy/)); note(line(await card(r)));
note(await along(/^Matthew 8:17|^Matthew 2:15/)); note(line(await card(r)));
note(await along(/^Isaiah 53:4/)); note(line(await card(r)));
const path = () => r.page.evaluate(() => [...document.querySelectorAll('.sw-stops .sw-vr')].map((e) => { const n = e.querySelector('.sw-vr-note'); return e.querySelector('.sw-vr-ref').textContent.trim() + (n ? ' [' + n.textContent.trim() + ']' : ''); }));
await r.tapEl('.sw-pbar-path', { after: 800 }); note('the path', await path()); await r.shot('webb-w10-path');
await r.tapEl('.sw-stops .sw-vr .sw-vr-head', { nth: 1, after: 500 }); await steadyOpen();
async function steadyOpen() { await sleep(500); }
note('stop 2 offers', await r.page.evaluate(() => [...document.querySelectorAll('.sw-stops .sw-vr.is-open button')].map((b) => (b.getAttribute('aria-label') || b.textContent).trim())), await r.page.evaluate(() => (document.querySelector('.sw-stops .sw-vr.is-open') || {}).innerText)); await r.shot('webb-w10-stop');
await r.press(/^Go (back|to|on)/, { within: '.sw-stops .sw-vr.is-open', after: 1300 }); note('gone to it', line(await card(r)));
note(await along(/^1 Kings 8:15|^Psalm 73:23|^2 Chronicles/)); note(line(await card(r)));
await r.tapEl('.sw-pbar-path', { after: 800 }); note('the path now', await path()); await r.shot('webb-w10-path2'); await r.press(/^Back/, { within: '.sw-pbar', soft: true, wait: 700, after: 500 });
note('after the path is left', line(await card(r)));
for (let i = 0; i < 9; i++) { const was = line(await card(r)); const on = await r.page.evaluate(() => { const s = document.querySelector('.sw-root'); return !!s && !!s.getClientRects().length && !s.closest('[inert]'); }); if (!on) { note('out:', await r.page.title()); break; } await r.press('Back', { within: '.sw-topbar', after: 0 }); const t = Date.now(); while (Date.now() - t < 3500 && line(await card(r)) === was) await sleep(60); await sleep(700); note('Back', i + 1, '→', say(await card(r)), '|', line(await card(r))); }
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
