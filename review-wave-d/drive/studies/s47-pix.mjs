// the same pages in both builds, picture against picture
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', group = 'a', w = '390', sc = '1', theme = 'dark'] = process.argv.slice(2);
const G = {
  a: ['letter:more-than-a-man-ch0:0', 'letter:more-than-a-man-ch1:0', 'letter:more-than-a-man-ch6:0', 'letter:more-than-a-man-ch12:0', 'letter:more-than-a-man-ch20:0', 'letter:lamb-of-god-ch0:0', 'letter:lamb-of-god-ch3:0'],
  b: ['letter:lamb-of-god-ch15:0', 'letter:state-of-the-dead-ch2:0', 'letter:state-of-the-dead-ch5:0', 'letter:grace-and-the-law-ch4:0', 'letter:grace-and-the-law-ch6:0', 'letter:trinity-exposed-ch2:0', 'letter:trinity-exposed-ch6:0', 'letter:purity-ch3:0'],
  m: ['study:matthew-1:1', 'study:matthew-5:1', 'study:matthew-13:1', 'study:matthew-24:1', 'study:matthew-27:1'],
};
const R = {}; for (const build of ['main', 'd']) R[build] = await reader({ engine, build, w: Number(w), h: 780, scale: Number(sc), theme });
let i = 0;
for (const u of G[group]) {
  for (const [k, y] of [['0', 0], ['m', 0.4], ['e', 1]]) {
    for (const build of ['main', 'd']) {
      const r = R[build]; if (k === '0') await r.go('?p=' + u, 1100);
      await r.page.evaluate(async (y) => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); for (let j = 0; j < 4; j++) { c.scrollTop = y * (c.scrollHeight - c.clientHeight); await new Promise((q) => setTimeout(q, 70)); } }, y); await sleep(350);
      await r.shot(`studies-47-${group}${i}${k}`);
    }
  }
  i++;
}
await done();
