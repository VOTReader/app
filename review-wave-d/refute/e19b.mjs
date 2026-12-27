// the path's open stop: the reader and back; then the path closed and opened again, on another stop: which stop stands open?
import { reader, check, note, done, sleep, fromHome, goTo, card, line, cardUp, webUp } from './webb/kit.mjs';
const [, , engine = 'chromium', build = 'd', trip = '1'] = process.argv;
const r = await reader({ engine, build }); await fromHome(r);
const place = () => r.page.evaluate(() => { const b = document.querySelector('.sw-panel-body'); const q = (s) => (document.querySelector(s) || {}).textContent; return { y: b ? Math.round(b.scrollTop) : null, head: (q('.sw-panel .sw-panel-title') || q('.sw-panel .sw-pbar-title') || q('.sw-panel') || '').trim().slice(0, 40), open: [...document.querySelectorAll('.sw-panel .sw-vr.is-open')].map((e) => e.querySelector('.sw-vr-ref').textContent.trim()), here: [...document.querySelectorAll('.sw-stops .is-here')].map((e) => (e.querySelector('.sw-vr-ref') || e).textContent.trim().slice(0, 30)) }; });
await goTo(r, 'John 3:16'); await cardUp(r, 500); await goTo(r, 'Romans 5:8'); await cardUp(r, 500); await goTo(r, 'Isaiah 53:5'); await cardUp(r, 500);
await r.tapEl('.sw-pbar-path', { after: 900 }); note('path opened', JSON.stringify(await place()));
await r.tapEl('.sw-stops .sw-vr .sw-vr-head', { nth: 1, after: 700 }); note('second stop opened', JSON.stringify(await place()));
if (+trip) { await r.press(/^Open in reader/, { within: '.sw-panel .sw-vr.is-open', after: 1800 }); await r.press(/^Back to The Scripture Web/, { after: 900 }); await webUp(r, 200); await sleep(1500); note('back from the reader', JSON.stringify(await place())); }
await r.press(/^Close/, { within: '.sw-panel', after: 1200 }); note('closed', JSON.stringify(await r.page.evaluate(() => ({ panel: !!document.querySelector('.sw-panel:not([inert])') }))));
await r.press(/^Your path|path/i, { within: '.sw-path-pill', soft: true, wait: 1500, after: 1200 }) || await r.tapEl('.sw-path-pill', { after: 1200, soft: true }); note('opened again', JSON.stringify(await place())); await r.shot('e19b-' + trip);
await r.press(/^Close/, { within: '.sw-panel', soft: true, wait: 1200, after: 1000 }); await goTo(r, 'Genesis 1:1'); await cardUp(r, 500); await r.tapEl('.sw-pbar-path', { after: 900 }); note('walked on to Genesis 1:1, path opened', JSON.stringify(await place())); await r.shot('e19b2-' + trip);
await done();
