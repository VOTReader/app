// citations broken inside a verse range ("41:37-" / "45") in the study notes, every chapter, both layouts
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '390', sc = '1', layout = 'end', chs = '5,10,16,21,24,26'] = process.argv.slice(2);
const r = await reader({ engine, build, w: Number(w), h: 780, scale: Number(sc) }); const p = r.page;
let first = true;
for (const ch of chs.split(',')) {
  await r.go('?p=study:matthew-' + ch + ':1', 1300);
  if (first && layout === 'text') { await r.layout(/In the text/); await sleep(600); } first = false;
  const out = await p.evaluate(() => {
    const pg = document.querySelector('.pager-page.is-active'); const res = []; let n = 0;
    const tw = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT);
    for (let t; (t = tw.nextNode());) { if (!t.parentElement.getClientRects().length) continue; for (const m of t.data.matchAll(/\d+-\d+/g)) { n++; const g = document.createRange(); g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length); const rs = [...g.getClientRects()].filter((x) => x.width > 0); if (rs.length > 1 && rs[rs.length - 1].top - rs[0].top > 6) res.push(m[0] + ' in "' + t.data.trim().slice(0, 50) + '" .' + String(t.parentElement.className).slice(0, 40)); } }
    return { n, broken: res };
  });
  note(ch, out.n, out.broken);
}
await done();
