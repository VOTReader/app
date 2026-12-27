#!/usr/bin/env node
// @ts-nocheck
/**
 * regen-lxx.mjs: the Septuagint in English, Sir Lancelot Brenton's translation (1851), public domain (2026-12-27).
 *
 *   src/data/bible-lxx.js  from tools/_bibles-cache/LXX.json (git-ignored): eBible.org's eng-Brenton of 2026-12-02, held against a second
 *                          typed copy and the printed pages, its 39 Old Testament books laid on the KJV's numbers. Rows {book 1-39, chapter,
 *                          verse, text}; `through`: the row holds the KJV's verses up to there; `also`: the KJV's verses whose words stand
 *                          inside this one, elsewhere than the KJV has them.
 *
 * Every word and every mark is his. The Bible has gaps, and they are real: the Greek he translated lacks those verses, so they have no row
 * here, and data/translations.js wordsAt says so ("Not in the Septuagint"). A verse whose words stand in another is named in that one's
 * `has`: {"n":17,"text":"…","has":["35:15"]}. No New Testament: its line in TRANSLATION_OPTIONS (index.html) says that with `ot`.
 *
 * Left out, as for every Bible here: his footnotes, his cross references, his own numbers, and the marks on the words he supplied (italics).
 * What stands on a row of its own above a verse (a Psalm's title, a heading of Isaiah, the opening of Lamentations) opens the verse, and
 * its place goes to tools/bible-rows.tsv.
 *
 *   node tools/regen-lxx.mjs [LXX.json]
 *   then: node tools/gen-verse-lines.mjs --rows && node tools/bible-mends.mjs --sums      and what else reads it: docs/DATA-FORMATS.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { versesOf } from './bible-mends.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../app/src/main/assets/src/data/bible-lxx.js'), ROWS = path.join(HERE, 'bible-rows.tsv');
const kjv = [...versesOf('kjv').keys()], BOOKS = [...new Set(kjv.map((k) => k.split(' ')[0]))].slice(0, 39);

/** A slip of the file's marks, not of its words: a space is missing before a mark. */
const SLIPS = { 'ezekiel 11:7': ['this<i>city</i>', 'this <i>city</i>'] };

const source = JSON.parse(fs.readFileSync(process.argv[2] || path.join(HERE, '_bibles-cache/LXX.json'), 'utf8'));
const data = {}, rows = [], used = new Set();
for (const r of source) {
  const book = BOOKS[r.book - 1], ref = `${book} ${r.chapter}:${r.verse}`;
  let text = r.text;
  if (SLIPS[ref]) {
    if (!text.includes(SLIPS[ref][0])) throw new Error(`${ref}: the slip is mended in the source, take it out here`);
    text = text.replace(...SLIPS[ref]);
    used.add(ref);
  }
  text = text.replaceAll('<i>', '').replaceAll('</i>', '');
  if (text.includes('<br/>')) {
    const [above, ...rest] = text.split('<br/>'), title = above.replace('<b>', '').replace('</b>', '');
    if (rest.length !== 1) throw new Error(`${ref}: more than one row above it`);
    rows.push(`lxx\t${ref}\t${title}`);
    text = title + ' ' + rest[0];
  }
  if (/[<>]| {2}|^\s|\s$|^$/.test(text)) throw new Error(`${ref}: a mark or a space this does not know`);
  const has = [...(r.also || []), ...(r.through ? [`${r.chapter}:${r.verse + 1}-${r.through}`] : [])].flatMap((at) => {
    const [, c, from, to] = /^(\d+):(\d+)(?:-(\d+))?$/.exec(at);
    return Array.from({ length: (to || from) - from + 1 }, (_, i) => `${c}:${+from + i}`);
  });
  ((data[book] ||= {})[r.chapter] ||= []).push({ n: r.verse, text, ...(has.length ? { has } : {}) });
}
if (used.size !== Object.keys(SLIPS).length) throw new Error('a slip that is no longer there');

const old = new Set(kjv.filter((k) => BOOKS.includes(k.split(' ')[0]))), have = new Set(), held = new Set();
for (const [b, chapters] of Object.entries(data)) for (const [c, verses] of Object.entries(chapters)) {
  verses.sort((x, y) => x.n - y.n);
  for (const v of verses) {
    have.add(`${b} ${c}:${v.n}`);
    for (const at of v.has || []) held.add(`${b} ${at}`);
  }
}
if (have.size !== source.length) throw new Error('a verse stands there twice');
for (const k of have) if (!old.has(k)) throw new Error(`${k}: no verse of the KJV`);
for (const k of held) if (have.has(k) || !old.has(k)) throw new Error(`${k}: has a row of its own, or is no verse of the KJV`);

fs.writeFileSync(OUT, `var BIBLE_LXX = ${JSON.stringify(data)};\n`);
const list = fs.readFileSync(ROWS, 'utf8').split('\n').filter((l) => !l.startsWith('lxx\t') && !l.startsWith('# LXX:'));
while (!list.at(-1)) list.pop();
fs.writeFileSync(ROWS, [...list, '# LXX: the titles of the Psalms, eight headings of Isaiah and the opening of Lamentations, written by tools/regen-lxx.mjs', ...rows].join('\n') + '\n');
console.log(`lxx: ${have.size} of the KJV's ${old.size} verses; ${held.size} more stand in another; ${old.size - have.size - held.size} are not there. ${rows.length} rows above a verse; ${fs.statSync(OUT).size} bytes`);
