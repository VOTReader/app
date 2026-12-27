// the key's cues that gave way: painted over "Go to" and "Filters"? For how long?
import { reader, note, done, sleep, fromHome, card } from './kit.mjs';
const [, , engine = 'chromium', build = 'd', size = '390x700', filter = 'Old to New'] = process.argv;
const [w, h] = size.split('x').map(Number); const r = await reader({ engine, build, w, h });
await fromHome(r, 900);
const cues = () => r.page.evaluate(() => { const R = document.querySelector('.sw-root'); return R.className.replace(/sw-root|sw-rotated|sw-compact/g, '').trim() + ' | ' + [...document.querySelectorAll('.sw-legend-line > *')].map((e) => { const s = getComputedStyle(e), q = e.getBoundingClientRect(); const kid = [...e.querySelectorAll('*')].find((x) => getComputedStyle(x).visibility === 'visible' && s.visibility === 'hidden'); return e.textContent.trim().slice(0, 12) + ':' + s.visibility + (kid ? '(child ' + kid.tagName + '.' + String(kid.className).slice(0, 20) + ' visible)' : '') + ':' + s.position + ' op' + s.opacity + ' @' + [q.left, q.top].map(Math.round).join(); }).join(' ; '); });
note('before a filter', await cues()); await r.shot('webb-h5-0');
await r.press(/^Filters/, { within: '.sw-wbot', after: 500 }); await r.press(filter, { soft: true, wait: 1200, after: 300 });
await r.press('Close the filters', { soft: true, wait: 800, after: 0 }); const t = Date.now(); let was = '';
while (Date.now() - t < 5000) { const c = await cues(); if (c !== was) { note(Date.now() - t, 'ms', c); was = c; } await sleep(60); }
await r.shot('webb-h5-5s');
note(await r.page.evaluate(() => { const a = [...document.querySelectorAll('.sw-legend-line, .sw-legend-line *')].flatMap((e) => e.getAnimations ? e.getAnimations().map((x) => (x.transitionProperty || x.animationName) + ' ' + x.playState + ' ' + Math.round(x.currentTime || 0)) : []); return a.slice(0, 8); }));
await done();
