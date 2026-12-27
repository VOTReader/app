import { reader, note, done, sleep, open, choose, colour, toAnswers } from './kit.mjs';
for (const build of ['d', 'main', 'b']) {
  const r = await reader({ engine: 'chromium', build }); await open(r, 'the-messiah', 2, 900);
  await choose(r, 'wtlb:the-messiah:2', 0, 99999); await colour(r); await toAnswers(r, /^Saved answers/); await sleep(400);
  note(build, await r.page.evaluate(() => { const b = document.querySelector('.ans-saved-row .ans-hit'); const s = b.querySelector('.ans-hit-snip'); return [Math.round(b.getBoundingClientRect().height), s.textContent.length, getComputedStyle(s).webkitLineClamp]; })); await r.close();
}
await done();
