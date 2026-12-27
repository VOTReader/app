// Fold on, details late: a reload in an open section; a reload at a folded head; a link; a Search hit read for 5 s
import { reader, check, note, done, sleep, holdMeta, metaIn, settle, setFold, folds, lineAt, lineNow, lines, para, live } from './kit.mjs';
const [engine = 'chromium', build = 'd', only = '1234'] = process.argv.slice(2);
const T = 'regarding-what-is-an-abomination-to-the-lord';
if (only.includes('1')) {
  const r = await reader({ engine, build }); await setFold(r, T, []); 
  await r.go('?p=wtlb:' + T + ':0', 1500);
  await r.press(/^Show \d+ passage/, { nth: 7, after: 600 });
  const h = await r.page.evaluate(() => { const F = [...document.querySelectorAll('.ans-topic .ans-fold')]; const f = F.find((e) => !e.hasAttribute('hidden')); const c = f && f.closest('.screen-scroll'); if (f) c.scrollTop += f.getBoundingClientRect().top + 900 - 200; return f && F.indexOf(f); }); await sleep(1500);
  const L = await lineAt(r, 130), A = await live(r); note('1 reading in open section', h, JSON.stringify(L), JSON.stringify(await folds(r, T)));
  const m = await holdMeta(r); await r.page.reload(); await r.up(); await sleep(1800);
  note('  plain, before the details', JSON.stringify(await lineNow(r, L)), JSON.stringify(await live(r)));
  m.let(); await metaIn(r); await sleep(700);
  const N = await lineNow(r, L); check(N && Math.abs(N.y - L.y) < 30, '1 the line he read stands again after a reload with late details', JSON.stringify(L) + ' -> ' + JSON.stringify(N) + JSON.stringify(await folds(r, T))); await r.shot('answers-q14f1'); await r.close();
}
if (only.includes('2')) {
  const r = await reader({ engine, build }); await setFold(r, T, []);
  await r.go('?p=wtlb:' + T + ':0', 1500); await r.scroll(2200); await sleep(1500);
  const A = await live(r); note('2 at folded heads', JSON.stringify(A));
  const m = await holdMeta(r); await r.page.reload(); await r.up(); await sleep(1800);
  note('  plain, before the details', JSON.stringify(await live(r)));
  m.let(); await metaIn(r); await sleep(700); const B = await live(r);
  check(A[0][2] === B[0][2] && Math.abs(A[0][0] - B[0][0]) < 30, '2 the same heads after', JSON.stringify(B)); await r.shot('answers-q14f2'); await r.close();
}
if (only.includes('3')) {
  const r = await reader({ engine, build }); await setFold(r, T, []); const m = await holdMeta(r);
  await r.go('?p=wtlb:' + T + ':229', 1800);
  note('3 link, before the details', JSON.stringify(await para(r, T, 229))); await r.shot('answers-q14f3-before');
  m.let(); await metaIn(r); await sleep(700); const p = await para(r, T, 229);
  check(!p.folded && p.top < 700, '3 the passage of the link still on show when the details came', JSON.stringify(p) + JSON.stringify(await live(r))); await r.shot('answers-q14f3-after'); await r.close();
}
if (only.includes('4')) {
  const r = await reader({ engine, build }); await setFold(r, T, []); const m = await holdMeta(r);
  await r.go('', 400); await r.press('Search'); await sleep(300);
  await r.page.fill('input[type=search], .search-input, input[type=text]', 'homosexuality abomination'); await r.page.keyboard.press('Enter');
  for (let i = 0; i < 40; i++) { await sleep(300); if ((await r.names()).some((x) => /^Regarding What is an Abom/.test(x))) break; }
  await r.press(/^Regarding What is an Abom/, { after: 5200 });
  const A = await live(r), L = await lineAt(r, 130); note('4 from Search, after 5 s', JSON.stringify(A)); await r.shot('answers-q14f4-before');
  m.let(); await metaIn(r); await sleep(700); const N = L && await lineNow(r, L);
  check(N && N.h > 0 && Math.abs(N.y - L.y) < 30, '4 the line he read is still there', JSON.stringify(L) + ' -> ' + JSON.stringify(N) + JSON.stringify(await live(r)) + JSON.stringify(await folds(r, T))); await r.shot('answers-q14f4-after'); await r.close();
}
await done();
