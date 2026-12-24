#!/usr/bin/env node
/* tools/search-bench/typed.mjs — a line typed out as the text has it, letter by letter (2026-12-24).

   Corbin: "Some searches, verbatim the source, are correct initially but as you continue to type them out ... what it
   initially had correct, changes to something incorrect"; "sometimes it's a character or two". Passages are taken by seed
   from the letters and the Bible and typed as they stand, capitals and marks and all; at each letter from the third word on,
   a text holding the line so far must be first, wherever there is one (src/search/typed-line.js).

     node tools/search-bench/typed.mjs [--passages 48] [--seed 11] [--words 14] [--json out.json]

   A verse holds it in its KJV wording too, and on into the next verse. A reference is its card and is not counted. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { engine, docs, unitKey, ASSETS, kjvVerses } from './corpus.mjs';

const argv = process.argv.slice(2);
const val = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d; };
const N = Number(val('--passages', 48)), WORDS = Number(val('--words', 14));
let seed = Number(val('--seed', 11));
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

const { E } = await engine();
const { kjvEncode } = await import(pathToFileURL(path.join(ASSETS, 'src/search/tokenize.js')).href);
await E.search('peace');
await E.whenMeaningReady();
const D = (await docs('nkjv')).filter((d) => d.text);
const KJV = kjvVerses();
const read = (s) => ' ' + kjvEncode(s).join(' ') + ' ';
const isVerse = (d) => d.kind === 'verse';
const bookOf = (d) => (d.bookId === 'matthew-plain' ? 'matthew' : d.bookId);
const verses = D.filter((d) => isVerse(d) && d.corpus === 'scriptures');
const at = new Map(verses.map((d, i) => [d, i]));
const says = new Map(D.map((d) => {
  const next = at.has(d) ? verses[at.get(d) + 1] : null;
  const on = next && bookOf(next) === bookOf(d) ? ' ' + next.text : '';
  const old = isVerse(d) ? ((KJV[bookOf(d)] || {})[d.chapterNum] || []).find((v) => v.n === d.verseNum) : null;
  return [unitKey(d), [read(d.text + on), read(d.title || ''), old ? read(old.text) : '']];
}));
const holds = (key, line) => (says.get(key) || []).some((t) => t.includes(line));

const letters = D.filter((d) => !isVerse(d) && !/^(answers|holydays)$/.test(d.volumeId || ''));
const rows = [];
let keys = 0, wrong = 0, after = 0, slow = 0;
for (let i = 0; i < N; i++) {
  const d = pick(i % 3 === 2 ? verses : letters);
  let text = String(d.text);
  if (!isVerse(d)) { const starts = [0]; for (const m of text.matchAll(/[.!?…]["'”’)]*\s+/g)) starts.push(m.index + m[0].length); text = text.slice(pick(starts)); }
  const words = text.split(/\s+/).filter(Boolean).slice(0, WORDS);
  if (words.length < 5) { i--; continue; }
  const full = words.join(' ');
  let been = false;
  for (let k = words.slice(0, 2).join(' ').length + 2; k <= full.length; k++) {
    if (full[k - 1] === ' ') continue;
    const q = full.slice(0, k), line = read(q).trimEnd();
    const t0 = performance.now();
    const r = await E.search(q, { limit: 6000, perVolume: 400, corpus: 'all', allWords: true });
    slow = Math.max(slow, performance.now() - t0);
    if (!r.parsed || r.parsed.kind !== 'text' || ![...says.keys()].some((x) => holds(x, line))) continue;
    keys++;
    const ok = !!r.results[0] && holds(unitKey(r.results[0].doc), line);
    if (!ok) { wrong++; if (been) after++; rows.push({ q, from: unitKey(d), first: r.results[0] ? unitKey(r.results[0].doc) : '', been }); }
    been = been || ok;
  }
}
for (const r of rows.slice(0, 40)) console.log('  ' + JSON.stringify(r.q) + ' -> ' + (r.first || 'nothing') + (r.been ? ' (had it)' : ''));
console.log(N + ' passages, ' + keys + ' letters typed: another text first at ' + wrong + ', ' + after + ' of them after the line’s own; slowest ' + Math.round(slow) + ' ms');
if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify({ keys, wrong, after, rows }, null, 1));
process.exit(0);
