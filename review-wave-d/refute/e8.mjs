import { reader, note, done, sleep, fromHome, goTo, cardUp } from './webb/kit.mjs';
const [, , engine = 'chromium', build = 'd', w = '360', h = '780', scale = '1'] = process.argv;
const r = await reader({ engine, build, w: +w, h: +h, scale: +scale }); await fromHome(r); await goTo(r, 'John 3:16'); await cardUp(r, 600); for (let i = 0; i < 3; i++) await r.press(/^Zoom in/, { soft: true, wait: 1500, after: 500, quiet: true }); await sleep(1200); note(await r.shot('e8-' + scale)); await done();
