// Go to past a chapter's end, every chapter: the row's name against the verses there are
import { g, rp, ref, parseReference, pm } from './model.mjs';
let bad = 0, n = 0; const odd = [];
for (const [bi, ch, first, len] of g.chapters) {
  const book = g.books[bi].title;
  const tries = [[`${book} ${ch}:${len}-${len + 3}`, first + len - 1, first + len - 1], [`${book} ${ch}:${Math.max(1, len - 1)}-${len + 9}`, first + Math.max(0, len - 2), first + len - 1], [`${book} ${ch}:1-${len}`, first, first + len - 1]];
  const next = g.chapters.find((c) => c[0] === bi && c[1] === ch + 1);
  if (next) tries.push([`${book} ${ch}:${len}-${ch + 1}:999`, first + len - 1, next[2] + next[3] - 1], [`${book} ${ch}:${len}-${ch + 1}:1`, first + len - 1, next[2]]);
  for (const [q, lo, hi] of tries) {
    n++;
    const p = rp.placeOfRef(g, parseReference(q, { corpus: 'scriptures' }));
    const want = pm.passageLabel(g, lo, hi);
    if (!p || p.lo !== lo || p.hi !== hi || p.label !== want) { bad++; if (odd.length < 12) odd.push([q, p && [p.label, p.lo, p.hi], want]); }
  }
}
console.log(n, 'typed,', bad, 'differ'); console.log(odd);
