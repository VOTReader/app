// all the prophecies looked up by their own name: at whose card would the page's own locate() open? (the app's functions, run on the page's text)
import { readFileSync } from 'node:fs';
import { reader, check, note, done, sleep } from './kit.mjs';
const [engine = 'chromium', build = 'd'] = process.argv.slice(2);
const A = '/home/user/app/app/src/main/assets/src/';
const S = new Function(readFileSync(A + 'data/bible-studies.js', 'utf8') + ';return BIBLE_STUDIES')();
const src = readFileSync(A + 'ui/components/FindInUnit.jsx', 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); return src.slice(a, b); };
const code = cut("const SKIP =", "const PLACE_LEN") + cut('export function readUnitText', '/**\n * A Range over flat').replace('export ', '') + cut('export function locate', '/** @param {string} flat @param {number} i').replace('export ', '') + ';return { readUnitText, locate };';
const TAG = /^(Old Testament Prophecy|Fulfilled in the New Testament|Fulfillment in the Volumes of Truth)/i;
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page; let all = 0, wrong = 0, none = 0; const list = [];
for (const c of S[0].chapters.slice(1, 12)) {
  const groups = (c.blocks || []).filter((b) => b.type === 'prophecy-group'); if (!groups.length) continue;
  const names = groups.map((g) => [...new Set([g, g.ot, g.nt, g.vot].map((x) => x && x.label).filter((n) => n && !TAG.test(n)))].map((n) => /[.?!]$/.test(n) ? n : n + '.').join(' '));
  await r.go('?p=letter:' + c.id + ':0', 900);
  const out = await p.evaluate(({ code, wants, id }) => {
    const { readUnitText, locate } = new Function(code)(); const pg = document.querySelector('.pager-page.is-active'); const main = pg.querySelector('main') || pg;
    const { flat, segs } = readUnitText(main, 'letter:' + id + ':', null);
    const labels = [...main.querySelectorAll('.prophecy-group-label')].map((e) => { const t = document.createTreeWalker(e, NodeFilter.SHOW_TEXT).nextNode(); const s = segs.find((x) => x.node === t); return s ? s.start : -1; });
    return { flat: flat.length, labels, got: wants.map((w) => locate(flat, w)) };
  }, { code, wants: names.map((_, i) => names.slice(i).join(' ').slice(0, 48)), id: c.id });
  let w = 0; out.got.forEach((at, i) => { all++; const from = out.labels[i], to = out.labels[i + 1] ?? out.flat; if (at < 0) { none++; } else if (at < from || at >= to) { wrong++; w++; const j = out.labels.findLastIndex((x) => x <= at); list.push(c.id.replace('more-than-a-man-', '') + ': "' + (groups[i].label || '') + '" opens at "' + ((groups[j] || {}).label || 'before the cards') + '"'); } });
  note(c.id, groups.length, 'cards;', w, 'open at another card;', out.got.filter((x) => x < 0).length, 'not placed', 'labels read', out.labels.filter((x) => x >= 0).length);
}
note('in all', all, 'wrong', wrong, 'not placed', none); for (const l of list) console.log('   ' + l);
await done();
