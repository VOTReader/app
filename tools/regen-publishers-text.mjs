#!/usr/bin/env node
// @ts-nocheck
/**
 * regen-publishers-text.mjs: five Bibles as their publishers have them today (2026-12-27; the HNV and the LSV 2026-12-31).
 *
 *   src/data/bible-bsb.js  the Berean Standard Bible   https://bereanbible.com/bsb.txt, one verse a row; public domain
 *   src/data/bible-web.js  the World English Bible Classic (the edition that says "Yahweh")   https://ebible.org/Scriptures/eng-web_usfm.zip;
 *                          public domain. Not `engwebp`, which is called Updated and says "the LORD"
 *   src/data/bible-net.js  the NET Bible   https://labs.bible.org/api/, its publisher's own service, with its small capitals (`formatting=full`).
 *                          Copyright Biblical Studies Press; the verse text is free in free, non-commercial work with its credit line, and an
 *                          app with internet links "NET" to netbible.org (netbible.com/copyright, read 2026-12-27): AboutScreen.jsx has both.
 *                          The copies at ebible.org (engnet), biblehub.com and MySword are an older text ("Listen, Israel").
 *   src/data/bible-hnv.js  the Hebrew Names Version, its present name the World Messianic Bible   https://ebible.org/Scriptures/engwmb_usfm.zip;
 *                          public domain
 *   src/data/bible-lsv.js  the Literal Standard Version   https://ebible.org/Scriptures/englsv_usfm.zip; Covenant Press, CC BY-SA 4.0. Its "||" is
 *                          its own mark for the end of a poem's line and stays in the verse
 *
 * Every word and every mark is the publisher's. What is no verse stays out: notes, headings, the names over the Song of Solomon's
 * speeches, the Hebrew Bible's own numbers "(63:19b)" of the NET. A Psalm's title opens its verse 1 and a letter of Psalm 119 its
 * verse, as in the app's other Bibles; the BSB's file has no letters. A verse the LSV numbers without words (3 John 1:15) is none. Verse numbers follow the KJV: the NET divides three chapters
 * otherwise (gen-verse-lines.mjs layNet), and the WEB's doxology stays at Romans 14:24-26 (translations.js _VERSIFICATION_ALIAS).
 *
 * A highlight or a note made on the words a verse had is found again by them (utils/verse-was.js), so the file goes on carrying them.
 *
 *   node tools/regen-publishers-text.mjs [bsb web net hnv lsv] [--from DIR]   DIR: the sources, fetched when they are not there (tools/_bibles-cache, git-ignored).
 *                                                                For what stands there today, begin with an empty one.
 *   then: node tools/gen-verse-lines.mjs --from DIR bsb web net hnv lsv     the lines of their poetry, counted in the new words
 *         node tools/bible-mends.mjs --sums                         and what else reads them: docs/DATA-FORMATS.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OLDER, TAKEN, placesBetween, versesOf, wasLine, wordingsOf } from './bible-mends.mjs';
import { fetchSources, sourcesOf, USFM } from './gen-verse-lines.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, '../app/src/main/assets/src/data');
const BSB = 'https://bereanbible.com/bsb.txt';

/** The books in order, their chapters and verses: the KJV's. */
const kjv = [...versesOf('kjv').keys()];
const BOOKS = [...new Set(kjv.map((k) => k.split(' ')[0]))];

/** A verse's lines run on as one: one space between them, none beside a dash. */
const run = (pieces) => pieces.map((p) => p.text).join(' ').replace(/[ \t\r\n]+/g, ' ').replace(/— | —/g, '—').trim();

/** @returns {Map<string, string>} 'genesis 1:1' -> its words */
function readBsb(dir) {
  const out = new Map(), names = [];
  for (const row of fs.readFileSync(path.join(dir, 'bsb.txt'), 'utf8').split(/\r?\n/)) {
    const m = /^(.+) (\d+):(\d+)\t(.*)$/.exec(row);
    if (!m) continue;
    if (names.at(-1) !== m[1]) names.push(m[1]);
    out.set(`${BOOKS[names.length - 1]} ${m[2]}:${m[3]}`, m[4].trim());
  }
  if (names.length !== USFM.length) throw new Error(`bsb.txt: ${names.length} books`);
  return out;
}
function readPieces(code, dir) {
  const out = new Map(), [books, lettered] = sourcesOf(code, dir);   // lettered: the HNV's Psalms with the letters of the 119th
  for (const [book, chapters] of Object.entries({ ...books, ...lettered })) for (const [c, verses] of Object.entries(chapters)) for (const [n, pieces] of Object.entries(verses)) out.set(`${book} ${c}:${n}`, run(pieces));
  return out;
}

/** The verses the oldest manuscripts lack, and the doxology the WEB has in chapter 14: tools/validate-schemas.js holds the list. */
function write(code, theirs) {
  const now = versesOf(code), data = {};
  const order = [...new Set([...kjv, ...theirs.keys()])].filter((k) => theirs.get(k));
  const place = (k) => { const [, b, c, n] = /^(\S+) (\d+):(\d+)$/.exec(k); return [BOOKS.indexOf(b), +c, +n]; };
  order.sort((x, y) => { const [a, b] = [place(x), place(y)]; return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; });
  for (const key of order) {
    const [, b, c, n] = /^(\S+) (\d+):(\d+)$/.exec(key);
    ((data[b] ||= {})[c] ||= []).push({ n: +n, text: theirs.get(key) });
  }
  const gone = [...now.keys()].filter((k) => !theirs.get(k)), come = order.filter((k) => !now.has(k));
  if (gone.length || come.length) console.log(`${code}: verses it no longer has: ${gone.join(', ') || 'none'}; new ones: ${come.join(', ') || 'none'}`);

  const other = order.filter((k) => now.has(k) && now.get(k) !== theirs.get(k)), reworded = other.filter((k) => placesBetween(now.get(k), theirs.get(k)));
  const file = path.join(DATA, `bible-${code}.js`), carried = fs.readFileSync(file, 'utf8').includes('_WAS = ') ? wordingsOf(code) : [];
  const wordings = reworded.length || !carried.length ? [now, ...carried] : carried, was = {};
  if (wordings.length > OLDER.length) throw new Error(`${code}: utils/verse-was.js looks for ${OLDER.length} wordings`);
  for (const k of order) {
    const places = wordings.map((w) => (w.has(k) && placesBetween(w.get(k), theirs.get(k))) || []);
    // A wording is there where it is not the one after it.
    places.forEach((p, i) => { if (JSON.stringify(p) !== JSON.stringify(places[i - 1] || [])) was[k.replace(/[ :]/g, ':') + OLDER[i]] = p; });
  }
  fs.writeFileSync(file, `var BIBLE_${code.toUpperCase()} = ${JSON.stringify(data)};\n` + wasLine(code, was));
  console.log(`${code}: ${order.length} verses, ${other.length} changed, ${reworded.length} of them in their words; ${fs.statSync(file).size} bytes`);
}

const args = process.argv.slice(2), at = args.indexOf('--from'), dir = at < 0 ? path.join(HERE, '_bibles-cache') : path.resolve(args[at + 1]);
const codes = args.filter((a, i) => at < 0 || (i !== at && i !== at + 1));
for (const code of codes.length ? codes : TAKEN) {
  if (!TAKEN.includes(code)) throw new Error(`${code}: not one of ${TAKEN.join(', ')}`);
  await fetchSources(dir, [code]);
  if (code === 'bsb' && !fs.existsSync(path.join(dir, 'bsb.txt'))) fs.writeFileSync(path.join(dir, 'bsb.txt'), Buffer.from(await (await fetch(BSB)).arrayBuffer()));
  write(code, code === 'bsb' ? readBsb(dir) : readPieces(code, dir));
}
