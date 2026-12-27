/* the threads listed beside a tapped line, with a filter on: only what the filter leaves? choosing one of them; the way back */
import { reader, check, note, done, sleep, openWeb, state, slid, filtersOn, toGlass, cam } from './w.mjs';
const NT = /^(Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|Philippians|Colossians|1 Thess|2 Thess|1 Tim|2 Tim|Titus|Philemon|Hebrews|James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation)/;
for (const a of process.argv.slice(2)) { const [engine, build, w, h] = a.split(':'); const big = +w > 1000; const r = await reader({ engine, build, w: +w, h: +h, settings: { swGuideSeen: true, swTurnSeen: true } });
  await openWeb(r); await filtersOn(r, [/^Old to Old$/]); const c = await cam(r); const H = big ? +h : Math.min(+w, +h); let seen = 0, wrong = [];
  for (const [fx, fy] of [[0.2, 0.62], [0.35, 0.55], [0.5, 0.62], [0.42, 0.45], [0.6, 0.66]]) {
    const p = await toGlass(r, c.W * fx, H * fy * 0.95); if (big) await r.page.mouse.click(p.x, p.y); else await r.page.touchscreen.tap(p.x, p.y); await sleep(500); await slid(r);
    const k = await r.page.evaluate(() => ({ t: (document.querySelector('.sw-panel-title') || {}).textContent, ends: [...document.querySelectorAll('.sw-panel .sw-verse-ref')].map((e) => e.textContent.trim()), also: [...document.querySelectorAll('.sw-panel .sw-sec-plain .sw-choice-row')].map((b) => b.textContent.trim().slice(0, 44)) }));
    note(a, fx, fy, k.t, k.ends, k.also.slice(0, 4)); for (const x of k.also) { seen++; const two = x.split('↔').map((q) => q.trim()); if (two.some((q) => NT.test(q))) wrong.push(x); }
    if (k.also.length && fx === 0.35) { await r.tapEl('.sw-panel .sw-sec-plain .sw-choice-row', { nth: 0, into: 'center', after: 700 }); await slid(r); note(a, 'the first of them chosen:', await r.page.evaluate(() => [...document.querySelectorAll('.sw-panel .sw-verse-ref')].map((e) => e.textContent.trim())), (await state(r)).live); }
    if (k.t) { await r.press(/^Close$/, { within: '.sw-panel', after: 500, quiet: true, soft: true }); await slid(r); }
    await r.press(/^Whole web/, { soft: true, wait: 300, quiet: true, after: 900 });
  }
  check(!wrong.length, a + ' Old to Old: none of the ' + seen + ' listed reaches the New', wrong.slice(0, 5)); note(r.errors); await r.close(); }
await done();
