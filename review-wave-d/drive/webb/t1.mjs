// first opening on a slow machine: the CPU slowed four times; by a link, and from Home; what stands on the way, and quick presses while it comes
import { reader, check, note, done, sleep, card, line, cardUp, webUp, goTo } from './kit.mjs';
const [, , build = 'd', way = 'link', rate = '4'] = process.argv;
const r = await reader({ engine: 'chromium', build });
const cdp = await r.ctx.newCDPSession(r.page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +rate });
const t = Date.now(); const seen = []; let was = '';
const look = async () => { const s = await r.page.evaluate(() => { const v = (e) => e && e.getClientRects().length; const root = document.querySelector('.sw-root'); const p = document.querySelector('.sw-panel .sw-panel-title'); return [document.title, location.search, v(root) ? 'web' : '', v(document.querySelector('.sw-loading')) ? 'loading: ' + document.querySelector('.sw-loading').textContent.trim().slice(0, 60) : '', p ? 'card ' + p.textContent.trim() : ''].filter(Boolean).join(' | '); }).catch(() => ''); if (s && s !== was) { seen.push(Math.round((Date.now() - t) / 100) / 10 + 's ' + s); was = s; } return s; };
if (way === 'link') { r.page.goto('/index.html?p=bible:john:3:16&web=verses:3', { waitUntil: 'commit' }).catch(() => {}); }
else { await r.go('', 200); note('Home up', Date.now() - t, 'ms'); await r.press(/^(The )?Scripture Web/, { after: 0, wait: 40000 }); }
while (Date.now() - t < 75000) { const s = await look(); if (way === 'link' ? /card/.test(s) : /web/.test(s) && !/loading/.test(s) && await r.page.evaluate(() => !!document.querySelector('.sw-wfilters, .sw-wlist'))) break; await sleep(100); }
seen.forEach((x) => note(x));
await webUp(r, 500); note(line(await card(r))); await r.shot('webb-t1-' + way);
if (way !== 'link') { await goTo(r, 'John 3:16-18', { after: 0 }); await cardUp(r, 0); note('Go to: card', Date.now() - t, 'ms', line(await card(r))); }
await r.press('Back', { within: '.sw-topbar', after: 1500 }); note('Back', line(await card(r)), await r.page.title());
await r.press('Back', { within: '.sw-topbar', after: 2500, soft: true, wait: 800 }); note('Back', await r.page.title(), await r.page.evaluate(() => location.search));
if (r.errors.length) note('errors', r.errors.slice(0, 3));
await done();
