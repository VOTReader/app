// links to passages: is the first line clear of the head, whatever its height? args engine build w scale topic n,n,n
import { reader, check, note, done, sleep, para, open, settle } from './kit.mjs';
const [engine = 'chromium', build = 'd', w = '390', scale = '1', T = 'regarding-what-is-an-abomination-to-the-lord', ns = '210,211,212,213,216,218'] = process.argv.slice(2);
const r = await reader({ engine, build, w: +w, h: +(process.env.H || 780), scale: +scale });
const list = ns.includes('-') ? Array.from({ length: +ns.split('-')[1] - +ns.split('-')[0] + 1 }, (_, i) => +ns.split('-')[0] + i) : ns.split(',').map(Number);
let bad = 0;
for (const n of list) {
  await open(r, T, n, 1500); await settle(r); await sleep(350);
  const p = await para(r, T, n);
  const line = await r.page.evaluate(({ T, n }) => { const el = document.querySelector('.ans-topic [data-hl-key="wtlb:' + T + ':' + n + '"]'); const R = document.createRange(); R.selectNodeContents(el); const f = [...R.getClientRects()].filter((b) => b.width > 0 && b.height > 0); const h = document.querySelector('.ans-runhead'); return { first: f.length ? Math.round(Math.min(...f.map((b) => b.top))) : null, name: h && h.innerText.replace(/\n/g, ' / ').slice(0, 90) }; }, { T, n });
  const edge = p.headShown ? p.headBottom : p.col; const ok = line.first >= edge - +(process.env.SLACK || 1) && line.first < 700; if (!ok) bad++;
  check(ok, n, 'first line at ' + line.first + ', head to ' + p.headBottom + (p.headShown ? '' : ' (not shown)') + ', paragraph ' + p.top + '..' + p.bottom + ' (' + p.h + '), top ' + p.st + '  ' + line.name);
  if (!ok && bad < 4) await r.shot('answers-q16-' + n);
}
await done();
