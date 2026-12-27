// does one more drawing, with nothing else changed, put the names clear of the key? (then the fault is a picture that is not made again)
import { reader, note, done, sleep, fromHome, goTo, cardUp } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '390', h = '664'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h });
await fromHome(r);
await r.press(/^Filters/, { within: '.sw-root', after: 600 }); await r.press(/^Old to New$/, { within: '.sw-filter-sheet', after: 500 }); await r.press('Close the filters', { after: 3500 });
await r.shot('e20c-1'); 
await r.page.evaluate(() => { const c = document.querySelector('.sw-root canvas'); const p = c.parentElement; const s = p.style.paddingRight; window.dispatchEvent(new Event('resize')); p.style.paddingRight = s; });
await sleep(900); await r.shot('e20c-2');
// a finger's small move of the web and back
await r.press('Zoom in', { within: '.sw-root', after: 1200 }); await r.press('Zoom out', { within: '.sw-root', after: 1800 }); await r.shot('e20c-3');
await done();
