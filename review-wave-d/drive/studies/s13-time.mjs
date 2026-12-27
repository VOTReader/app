// Matthew 24 (95 letters' notes): the change of layout and a chevron's opening, d beside main
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium'] = process.argv.slice(2);
for (const build of ['d', 'main', 'd', 'main']) {
  const r = await reader({ engine, build, w: 390, h: 780 });
  const p = r.page;
  await r.go('?p=study:matthew-24:1', 2500);
  const t = await p.evaluate(async () => {
    const btn = (n) => [...document.querySelectorAll('.pager-page.is-active button')].find((b) => b.textContent.trim() === n);
    const frame = () => new Promise((q) => requestAnimationFrame(() => setTimeout(q, 0)));
    const out = { inText: [], atEnd: [], chevron: [] };
    for (let i = 0; i < 6; i++) {
      let a = performance.now(); btn('In the text').click(); await frame(); out.inText.push(Math.round(performance.now() - a)); await new Promise((q) => setTimeout(q, 700));
      a = performance.now(); btn('At the end').click(); await frame(); out.atEnd.push(Math.round(performance.now() - a)); await new Promise((q) => setTimeout(q, 700));
      const c = document.querySelector('.pager-page.is-active .verse-notes-mark'); a = performance.now(); c.click(); await frame(); out.chevron.push(Math.round(performance.now() - a)); await new Promise((q) => setTimeout(q, 400));
    }
    return out;
  });
  note(engine, build, t);
  await r.close();
}
await done();
