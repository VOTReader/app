import { reader, check, note, done, sleep, st } from './kit.mjs';
const r = await reader({ engine: 'chromium', build: 'd', w: 360, h: 780 });
for (const p of ['?p=bible:john:1:1', '?p=bible:matthew:5:1', '?p=study:matthew-5:1', '?p=letter:purity-ch1:0', '?p=wtlb:come-love-awaits-you:0', '?p=wtlb:the-holy-days:0', '?p=letter:chosen-by-god:0', '?p=wtlb:god-speaks-about-the-sabbath:0', '?p=letter:lamb-of-god-ch1:0']) {
  await r.go(p, 1800);
  note(p, await r.page.evaluate(() => { const c = document.querySelector('.pager-page.is-active .screen-scroll'); const o = {}; for (const s of ['.fn-ref', '.inline-scrip-ref', '.wtlb-cite', '.scripture-ref', '.inline-note-scripture', '.verse-num', '.letter-poetry', '.footnote-list-item']) { const n = c.querySelectorAll(s).length; if (n) o[s] = n; } const all = [...c.querySelectorAll('.fn-ref, .inline-scrip-ref, .wtlb-cite, .scripture-ref, .inline-note-scripture')]; const l = all[all.length - 1]; if (l) { const b = l.getBoundingClientRect(); o.last = l.textContent.trim().slice(0, 30); o.fromEnd = Math.round(c.scrollHeight - (c.scrollTop + b.bottom)); } o.h = c.scrollHeight; return o; }));
}
await done();
