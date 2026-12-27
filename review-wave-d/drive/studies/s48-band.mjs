// the title band at a page's end: does it stand the same in both builds
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'webkit'] = process.argv.slice(2);
for (let k = 0; k < 3; k++) for (const build of ['main', 'd']) {
  const r = await reader({ engine, build, w: 360, h: 780, scale: 1.8, theme: 'light' });
  const out = [];
  for (const u of ['letter:state-of-the-dead-ch2:0', 'letter:purity-ch3:0', 'letter:more-than-a-man-ch0:0']) {
    await r.go('?p=' + u, 1300);
    await r.page.evaluate(async () => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); for (const y of [0.4, 0.4, 0.4, 0.4, 1, 1, 1, 1]) { c.scrollTop = y * (c.scrollHeight - c.clientHeight); await new Promise((q) => setTimeout(q, 70)); } }); await sleep(600);
    out.push(await r.page.evaluate(() => { const b = [...document.querySelectorAll('.mini-title')].find((e) => e.getClientRects().length); if (!b) return 'none'; const s = getComputedStyle(b), q = b.getBoundingClientRect(); return [b.className, s.opacity, s.visibility, Math.round(q.top), Math.round(q.height)].join(' '); }));
  }
  note(build, out); await r.close();
}
await done();
