import { reader, check, note, done, sleep, fromHome } from './webb/kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '360', h = '640', scale = '1', pick = 'Old to New'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h, scale: +scale }); await fromHome(r); await sleep(800); await r.shot('e20p-0-' + w + 'x' + h);
await r.press(/^Filters/, { after: 900 }); await r.press(new RegExp('^' + pick + '$'), { within: '.sw-filter-sheet', after: 500, quiet: true }); await r.press(/^Close the filters/, { after: 1500, quiet: true }); await sleep(1500); await r.shot('e20p-1-' + w + 'x' + h); await done();
