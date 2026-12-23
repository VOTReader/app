/* How many letters until the box offers the thing itself (2026-12-23, src/search/suggest.js).
   ─────────────────────────────────────────────────────────────────
   Each target is typed one letter at a time until it is among the rows offered. A row prints how many of them were ever
   offered, the letters it took (median, and the slowest tenth) and what share of the whole was typed.

     title    every titled text, typed from the title's start
     word     the same texts, typed from the title's first telling word ("sabbath" of "God Speaks About The Sabbath")
     line     the hundred most read verses (asked.json famousVerses), typed from the start of what they say
     story    the recon's stories, typed as a reader types them (asked.json)
     short    refind.json's shortest searches: does the thing looked for come up before the search is whole?

     node tools/search-bench/suggest.mjs            print
     node tools/search-bench/suggest.mjs "sab"      what is offered for these letters
   ─────────────────────────────────────────────────────────────────── */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { docs, blocks, engine, kjvVerses, unitKey } = await import('./corpus.mjs');
const { makeClasses } = await import('./classes.mjs');
const { E } = await engine();
const asked = process.argv.slice(2);
if (asked.length) {
  for (const q of asked) { console.log('== ' + q); for (const s of E.suggest(q)) console.log('   ' + s.kind.padEnd(8) + s.label + '  |  ' + s.hint); }
  process.exit(0);
}
const REFIND = JSON.parse(fs.readFileSync(path.join(HERE, 'real/refind.json'), 'utf8')).cases;
const ASKED = JSON.parse(fs.readFileSync(path.join(HERE, 'real/asked.json'), 'utf8'));
const D = await docs('nkjv');
const K = makeClasses({ D, B: await blocks(), KJV: kjvVerses() });
const plainBook = (b) => (b === 'matthew-plain' ? 'matthew' : b);
const TELLING = /^(?:thus|says?|declares|the|lord|god|speaks?|about|against|regarding|concerning|on|of|a|an|to|who|those|and|is|are|in|my|your|you|i|am|for|not|it|with|be|by|q|part|one|two|1|2)$/i;

const spent = [];
/** The letters typed when `isIt` was first offered, or null. */
function lettersTo(text, isIt) {
  for (let n = 2; n <= Math.min(text.length, 40); n++) {
    if (text[n - 1] === ' ') continue;
    const t = performance.now();
    const rows = E.suggest(text.slice(0, n));
    spent.push(performance.now() - t);
    if (rows.some(isIt)) return n;
  }
  return null;
}
const parts = {};
const note = (part, text, n, held) => { (parts[part] = parts[part] || []).push({ text: held ? '(held)' : text, n, share: n ? n / text.length : 1 }); };

const seen = new Set();
for (const d of D) {
  if (d.kind === 'verse' || !d.title) continue;
  const cut = d.kind === 'bible-study' ? d.title.indexOf(' — ') : -1;
  const title = (cut > 0 ? d.title.slice(cut + 3) : d.title).replace(/’/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  if (seen.has(title)) continue;
  seen.add(title);
  const isIt = (s) => s.doc && s.doc.title && s.doc.title.toLowerCase() === d.title.toLowerCase();
  note('title', title, lettersTo(title, isIt));
  const ws = title.split(' ');
  const i = ws.findIndex((w) => !TELLING.test(w));
  if (i > 0) { const from = ws.slice(i).join(' '); note('word', from, lettersTo(from, isIt)); }
}
const verseOf = (d, p) => d && d.kind === 'verse' && plainBook(d.bookId) === plainBook(p.bookId) && d.chapterNum === p.chapter && d.verseNum >= (p.verseStart || 1) && d.verseNum <= (p.verseEnd || p.verseStart || 999);
for (const r of ASKED.famousVerses) {
  const p = E.parse(r);
  const doc = p && D.find((d) => d.corpus === 'scriptures' && verseOf(d, p));
  if (doc) { const line = doc.text.replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60); note('line', line, lettersTo(line, (s) => verseOf(s.doc, p))); }
}
for (const x of ASKED.story) {
  const re = new RegExp(x.e, 'i');
  // the place it opens, and the verses after it: a story's pattern may name any of them
  const from = (s) => { const d = s.doc && s.doc.kind === 'verse' ? { b: s.doc.bookId, c: s.doc.chapterNum, v: s.doc.verseNum, n: 6 } : null; const p = !d && s.kind === 'passage' ? E.parse(s.hint) : null; return d || (p && p.bookId ? { b: p.bookId, c: p.chapter, v: p.verseStart || 1, n: p.verseStart ? 1 + (p.verseEnd || p.verseStart) - p.verseStart : 60 } : null); };
  note('story', x.q, lettersTo(x.q, (s) => { const f = from(s); return !!f && [...Array(f.n).keys()].some((i) => re.test(plainBook(f.b) + ' ' + f.c + ':' + (f.v + i))); }));
}
for (const c of REFIND) {
  const members = c.uk ? new Set(K.classOf({ level: 'unit', uk: c.uk, title: c.title, style: 'unitgist' }).members) : null;
  const isIt = (s) => (members ? !!s.doc && members.has(unitKey(s.doc)) : verseOf(s.doc, { bookId: c.bookId, chapter: c.ch, verseStart: c.v, verseEnd: c.ve }));
  note('short', c.s, lettersTo(c.s, isIt), c.held);
}

console.log('part       n  offered   letters (median, slowest tenth)   share typed');
for (const k of Object.keys(parts)) {
  const a = parts[k];
  const got = a.filter((x) => x.n).map((x) => x.n).sort((x, y) => x - y);
  const share = a.reduce((s, x) => s + x.share, 0) / a.length;
  console.log(k.padEnd(8) + String(a.length).padStart(4) + String(got.length).padStart(6) + (' ' + Math.round((100 * got.length) / a.length) + '%').padStart(5) + String(got[got.length >> 1] || '-').padStart(9) + String(got[Math.floor(got.length * 0.9)] || '-').padStart(5) + ((100 * share).toFixed(0) + '%').padStart(26));
}
const ms = spent.sort((a, b) => a - b);
console.log('one key: median ' + ms[ms.length >> 1].toFixed(2) + ' ms, 99 % under ' + ms[Math.floor(ms.length * 0.99)].toFixed(1) + ' ms');
if (process.env.SHOW) for (const k of process.env.SHOW.split(',')) for (const x of parts[k] || []) if (!x.n || x.share > 0.7) console.log('  ' + k + ' ' + x.text + ' -> ' + (x.n || 'never'));
process.exit(0);
