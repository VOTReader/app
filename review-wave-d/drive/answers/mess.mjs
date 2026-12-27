import { reader, note, done, sleep, open, settle } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '360', scale = '1.8', T = 'the-messiah', n = '2'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, scale: +scale }); await open(r, T, +n, 1500); await settle(r); await sleep(300);
note(build, JSON.stringify(await r.page.evaluate((k) => { const p = document.querySelector('[data-hl-key="' + k + '"]'); if (!p) return [...document.querySelectorAll('.ans-reading [data-hl-key]')].slice(0, 4).map((x) => x.getAttribute('data-hl-key')); const c = getComputedStyle(p); return { cls: p.className, pl: c.paddingLeft, ti: c.textIndent, hy: c.hyphens, ow: c.overflowWrap, w: Math.round(p.getBoundingClientRect().width), html: p.innerHTML.slice(0, 300) }; }, 'wtlb:' + T + ':' + n)));
await r.shot('answers-mess'); await done();
