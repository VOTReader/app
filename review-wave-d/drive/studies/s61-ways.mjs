// Every prophecy's name, looked up from its first word and from each word of it: at whose card does the page's own locate() open?
// Three ways held against each other: as it is, the longest head that stands on the page, the same with the sentence's marks left out.
import { readFileSync } from 'node:fs';
import { reader, note, done } from './kit.mjs';
const [engine = 'chromium', build = 'fix'] = process.argv.slice(2);
const A = '/home/user/app/app/src/main/assets/src/';
const S = new Function(readFileSync(A + 'data/bible-studies.js', 'utf8') + ';return BIBLE_STUDIES')();
const src = readFileSync(A + 'ui/components/FindInUnit.jsx', 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); return src.slice(a, b); };
const code = cut('const SKIP =', 'const PLACE_LEN') + cut('export function readUnitText', '/**\n * A Range over flat').replace('export ', '') + cut('export function locate', '/** @param {string} flat @param {number} i').replace('export ', '')
 + `;const squash = (flat) => { let sq = ''; const map = []; let space = true; for (let i = 0; i < flat.length; i++) { if (/\\s/.test(flat[i])) { if (!space) { sq += ' '; map.push(i); space = true; } } else { sq += flat[i]; map.push(i); space = false; } } return [sq, map]; };
  const longest = (flat, w) => { const want = String(w || '').replace(/\\s+/g, ' ').trim(); if (!want) return -1; const [sq, map] = squash(flat); for (let len = Math.min(40, want.length); len >= Math.min(12, want.length); len--) { const at = sq.indexOf(want.slice(0, len)); if (at >= 0) return map[at]; } return -1; };
  const bareOf = (flat) => { let sq = ''; const map = []; let space = true; for (let i = 0; i < flat.length; i++) { if (/[\\s.?!]/.test(flat[i])) { if (!space) { sq += ' '; map.push(i); space = true; } } else { sq += flat[i]; map.push(i); space = false; } } return [sq, map]; };
  const bare = (flat, w) => { const want = String(w || '').replace(/[\\s.?!]+/g, ' ').trim(); if (!want) return -1; const [sq, map] = bareOf(flat); for (let len = Math.min(40, want.length); len >= Math.min(12, want.length); len--) { const at = sq.indexOf(want.slice(0, len)); if (at >= 0) return map[at]; } return -1; };
  return { readUnitText, ways: { now: locate, longest, bare } };`;
const TAG = /^(?:Old Testament Prophecy|Fulfilled in the New Testament|Fulfillment in the Volumes of Truth)$/;
const r = await reader({ engine, build, w: 390, h: 780 }); const p = r.page;
const sum = {}; const list = [];
for (const c of S[0].chapters.slice(1, 12)) {
  const groups = (c.blocks || []).filter((b) => b.type === 'prophecy-group'); if (!groups.length) continue;
  const names = groups.map((g) => [...new Set([g, g.ot, g.nt, g.vot].map((x) => x && x.label).filter((n) => n && !TAG.test(n)))].map((n) => (/[.?!]$/.test(n) ? n : n + '.')).join(' '));
  await r.go('?p=letter:' + c.id + ':0', 700);
  const wants = [];
  names.forEach((n, i) => { const rest = names.slice(i).join(' '), first = groups[i].label || n; for (let at = 0; at >= 0 && at < first.length;) { wants.push([i, at, rest.slice(at, at + 90)]); const nx = first.indexOf(' ', at); at = nx < 0 ? -1 : nx + 1; } });
  const out = await p.evaluate(({ code, wants, id }) => {
    const { readUnitText, ways } = new Function(code)(); const pg = document.querySelector('.pager-page.is-active'); const main = pg.querySelector('main') || pg;
    const { flat, segs } = readUnitText(main, 'letter:' + id + ':', null);
    const labels = [...main.querySelectorAll('.prophecy-group-label')].map((e) => { const t = document.createTreeWalker(e, NodeFilter.SHOW_TEXT).nextNode(); const s = segs.find((x) => x.node === t); return s ? s.start : -1; });
    const got = {}; for (const [n, f] of Object.entries(ways)) got[n] = wants.map((w) => f(flat, w[2]));
    return { flat: flat.length, labels, got };
  }, { code, wants, id: c.id });
  for (const [way, got] of Object.entries(out.got)) got.forEach((at, k) => {
    const [i, w0, words] = wants[k], from = out.labels[i], to = out.labels[i + 1] ?? out.flat, kind = w0 ? 'later word' : 'first word';
    const s = sum[way + ', ' + kind] = sum[way + ', ' + kind] || { all: 0, right: 0, wrong: 0, none: 0 }; s.all++;
    if (at < 0) s.none++; else if (at < from || at >= to) { s.wrong++; if (way !== 'now' && !w0) list.push(way + ': ' + words.slice(0, 60)); } else s.right++;
  });
}
note(sum); for (const l of list.slice(0, 40)) console.log('   ' + l);
await done();
