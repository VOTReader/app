// what the Matthew study's notes are: plain remarks and letters' notes that do not open, several verses, neighbours
import { readFileSync } from 'node:fs';
const A = '/home/user/app/app/src/main/assets/src/data/';
const load = (f, n) => new Function(readFileSync(A + f, 'utf8') + ';return ' + n)();
const M = load('matthew.js', 'MATTHEW'), N = load('matthew-nkjv.js', 'MATTHEW_NKJV');
console.log('keys of a chapter', Object.keys(M.chapters[0]), 'keys of MATTHEW', Object.keys(M));
let plain = 0, multi = 0;
for (const ch of M.chapters) {
  const s = (ch.scriptures || []).map((x, i) => ({ i, ref: x.ref, plain: !N[x.cite], cite: x.cite, word: x.word })).filter((x) => x.plain);
  plain += s.length;
  const v = (ch.votNotes || []).map((n, i) => ({ i, ref: n.ref, vol: n.vol, letter: n.letter, ex: !!n.excerpt, remark: !!n.remark }));
  multi += s.filter((x) => /,/.test(x.ref)).length;
  console.log(ch.num, 'verses', ch.verses.length, 'scr', (ch.scriptures || []).length, 'plain', s.map((x) => x.i + '[' + x.ref + ']' + x.cite.length).join(' '), '| vot', v.length, 'no excerpt', v.filter((x) => !x.ex).map((x) => x.i + '[' + x.ref + '] ' + x.letter).join('; '), '| links', (ch.links || []).length);
}
console.log({ plain, multi });
