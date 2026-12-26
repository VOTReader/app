#!/usr/bin/env node
// @ts-nocheck
/**
 * bible-mends.mjs: every Bible here has its publisher's words, and keeps them (2026-12-24).
 *
 * Every verse of every edition was held against its publisher. What was wrong here (a word a scan misread, a chapter a
 * module file had half turned into another Bible, a letter of Psalm 119 at the end of the verse before) is mended by a
 * list an edition, tools/bible-mends/<code>.tsv: verse, the words that stood here, the publisher's; its '#' lines name the
 * source. A form of the edition or a publisher's later revision is no slip and stands in no list. A row whose verse is '*'
 * is a sign the whole text has wrong (Young's "--"): every one is mended, before the other rows are looked for.
 * The Hebrew and Greek (orig) come from their generator as they should be (tools/gen-original-words.py, which calls this at
 * its end); their list is only the way back to the words that stood there before.
 *
 *   node tools/bible-mends.mjs [code ...]   put the lists on a text that is still as it came (after a regen-*)
 *   node tools/bible-mends.mjs --check      each book against its sum in tools/bible-sums.json, without the sources
 *   node tools/bible-mends.mjs --sums       write the sums, after a change that was meant
 *
 * A mark is kept by its words and their place in the verse. So a file also carries what stood in its mended verses
 * (BIBLE_ASV_WAS: verse -> [place now, words then, words now], only where a word changed): utils/verse-was.js finds a mark
 * made on the old wording by it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, '..', 'app/src/main/assets/src/data');
const LISTS = path.join(HERE, 'bible-mends'), SUMS = path.join(HERE, 'bible-sums.json');

/** Every Bible of the app. The restored-name ones hold only the verses that differ (tools/gen-restored-nt.mjs makes them). */
export const EDITIONS = ['nkjv', 'kjv', 'web', 'bsb', 'net', 'hnv', 'gnv', 'asv', 'lsv', 'ylt', 'ebr', 'rvr', 'orig', 'rnkjv', 'rkjv'];

const read = (/** @type {string} */ file) => fs.readFileSync(path.join(DATA, file), 'utf8');
const pick = (/** @type {string} */ src, /** @type {string} */ name) => new Function(src + '\n;return typeof ' + name + ' === "undefined" ? null : ' + name)();
/** The NKJV stands in two files with much besides its verses. */
const filesOf = (/** @type {string} */ code) => (code === 'nkjv' ? ['books.js', 'matthew-plain.js'] : ['bible-' + code + '.js']);
const nameOf = (/** @type {string} */ code) => 'BIBLE_' + code.toUpperCase();

/** @typedef {Map<string, string>} Verses 'genesis 1:1' -> its words, in the file's order */

/** @param {string} code @returns {Verses} */
export function versesOf(code) {
  const out = new Map();
  if (code === 'nkjv') {
    const books = pick(read('books.js'), 'BOOKS');
    for (const book of [...Object.values(books), pick(read('matthew-plain.js'), 'MATTHEW_PLAIN')]) {
      for (const ch of book.chapters) for (const s of ch.sections) for (const v of s.verses) out.set(`${book.id} ${ch.num}:${v.n}`, v.text);
    }
    return out;
  }
  for (const [b, chapters] of Object.entries(pick(read(filesOf(code)[0]), nameOf(code)))) {
    for (const [c, verses] of Object.entries(chapters)) for (const v of verses) out.set(`${b} ${c}:${v.n}`, v.text);
  }
  return out;
}

/** @param {Verses} verses @returns {Record<string, string>} a book -> the sum of its verses, their numbers and their order */
export function sumsOf(verses) {
  /** @type {Record<string, import('node:crypto').Hash>} */ const sums = {};
  for (const [key, text] of verses) (sums[key.split(' ')[0]] ||= createHash('sha256')).update(key + '\t' + text + '\n');
  return Object.fromEntries(Object.entries(sums).map(([b, h]) => [b, h.digest('hex').slice(0, 12)]));
}

/** @param {string} code @returns {Record<string, [string, string][]>} verse -> its places, first to last */
export function listOf(code) {
  /** @type {Record<string, [string, string][]>} */ const out = {};
  const file = path.join(LISTS, code + '.tsv');
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line || line[0] === '#') continue;
    const [verse, was, now, more] = line.split('\t');
    if (!was || !now || more !== undefined) throw new Error(`bible-mends/${code}.tsv: ${line}`);
    (out[verse] ||= []).push([was, now]);
  }
  return out;
}

/** What a mark is found by: the words, with their capitals ("they" would go to another "they" once its own is "They"), and the
 *  signs renderer/anchor-resolve.js does not pass over. */
const words = (/** @type {string} */ s) => String(s.match(/[\p{L}\p{N}`·]+/gu));

/**
 * One verse with its places mended. @param {string} text @param {[string, string][]} places @param {string} verse
 * @returns {{ text: string, was: [number, string, string][] | null }} `was`: how to get back, null where every word is as it was
 */
export function mendVerse(text, places, verse) {
  let out = '', from = 0;
  /** @type {[number, string, string][]} */ const was = [];
  for (const [before, after] of places) {
    const at = text.indexOf(before);
    if (at < from || text.indexOf(before, at + 1) >= 0) throw new Error(`${verse}: "${before}" does not stand there once`);
    out += text.slice(from, at);
    // Only the words that differ: the rest of a place is there to find it by.
    const least = Math.min(before.length, after.length);
    const cuts = (/** @type {string} */ s, /** @type {number} */ i) => /[\p{L}\p{N}]/u.test(s[i - 1] || '') && /[\p{L}\p{N}]/u.test(s[i] || '');
    let head = 0, tail = 0;
    while (head < least && before[head] === after[head]) head++;
    while (head && (cuts(before, head) || cuts(after, head))) head--;
    while (tail < least - head && before.at(-1 - tail) === after.at(-1 - tail)) tail++;
    while (tail && (cuts(before, before.length - tail) || cuts(after, after.length - tail))) tail--;
    was.push([out.length + head, before.slice(head, before.length - tail), after.slice(head, after.length - tail)]);
    out += after;
    from = at + before.length;
  }
  out += text.slice(from);
  return { text: out, was: words(out) === words(text) ? null : was };
}

/** The wording a mended verse had. @param {string} text @param {[number, string, string][]} was */
export function unmend(text, was) {
  let out = text;
  for (const [at, before, after] of [...was].reverse()) {
    if (out.slice(at, at + after.length) !== after) return null;
    out = out.slice(0, at) + before + out.slice(at + after.length);
  }
  return out;
}

/** Without a brace: whoever reads a Bible's file as text takes the verses up to its last one (utils/edition-compare.js, in the
 *  app readers have not updated yet too). */
const wasLine = (/** @type {string} */ code, /** @type {Record<string, any>} */ was) => `var ${nameOf(code)}_WAS = Object.fromEntries(${JSON.stringify(Object.entries(was))});\n`;

/** Puts an edition's list on its text and writes its file. @param {string} code @returns {number} verses mended */
function apply(code) {
  const { '*': every = [], ...list } = listOf(code), verses = versesOf(code);
  /** @type {Record<string, any>} */ const was = {};
  /** @type {Record<string, [string, string]>} */ const changed = {};
  for (const [verse, text] of verses) {
    const now = every.reduce((t, [before, after]) => t.replaceAll(before, after), text);
    if (now !== text) changed[verse] = [text, now];
  }
  for (const [verse, places] of Object.entries(list)) {
    let text = verses.get(verse);
    if (text === undefined) throw new Error(`${code} ${verse}: no such verse`);
    if (code === 'orig') text = mendVerse(text, places.map(([before, after]) => [after, before]), code + ' ' + verse).text;
    const m = mendVerse(changed[verse]?.[1] ?? text, places, code + ' ' + verse);
    changed[verse] = [text, m.text];
    if (m.was) was[verse.replace(/[ :]/g, ':')] = m.was;
  }
  if (code === 'orig') {
    fs.writeFileSync(path.join(DATA, filesOf(code)[0]), read(filesOf(code)[0]).split(`var ${nameOf(code)}_WAS`)[0] + wasLine(code, was));
  } else if (code === 'nkjv') {
    for (const file of filesOf(code)) {
      let src = read(file);
      for (const [verse, [before, after]] of Object.entries(changed)) {
        if ((verse.split(' ')[0] === 'matthew-plain') !== (file === 'matthew-plain.js')) continue;
        const quoted = JSON.stringify(before), at = src.indexOf(quoted);
        if (at < 0 || src.indexOf(quoted, at + 1) >= 0) throw new Error(`${file} ${verse}: its words do not stand there once`);
        src = src.slice(0, at) + JSON.stringify(after) + src.slice(at + quoted.length);
      }
      if (file === 'books.js') src = src.trimEnd() + '\n' + wasLine(code, was);
      fs.writeFileSync(path.join(DATA, file), src);
    }
  } else {
    const data = pick(read(filesOf(code)[0]), nameOf(code));
    for (const [b, chapters] of Object.entries(data)) {
      for (const [c, vs] of Object.entries(chapters)) for (const v of vs) { const m = changed[`${b} ${c}:${v.n}`]; if (m) v.text = m[1]; }
    }
    fs.writeFileSync(path.join(DATA, filesOf(code)[0]), `var ${nameOf(code)} = ${JSON.stringify(data)};\n` + (Object.keys(was).length ? wasLine(code, was) : ''));
  }
  return Object.keys(changed).length;
}

const recorded = () => (fs.existsSync(SUMS) ? JSON.parse(fs.readFileSync(SUMS, 'utf8')) : {});

/** Everything that is not as it should be. @param {string[]} [codes] @returns {string[]} */
export function problems(codes = EDITIONS) {
  const want = recorded();
  /** @type {string[]} */ const out = [];
  for (const code of codes) {
    const verses = versesOf(code), have = sumsOf(verses), should = want[code] || {};
    for (const b of new Set([...Object.keys(should), ...Object.keys(have)])) if (have[b] !== should[b]) out.push(`${code} ${b}: other words than its publisher's text had here`);
    const { '*': every = [], ...list } = listOf(code), was = pick(read(filesOf(code)[0]), nameOf(code) + '_WAS') || {};
    for (const [verse, text] of every.length ? verses : []) if (every.some(([before]) => text.includes(before))) out.push(`${code} ${verse}: a sign its list has mended everywhere`);
    for (const [verse, places] of Object.entries(list)) {
      const key = verse.replace(/[ :]/g, ':'), now = verses.get(verse) || '';
      const before = was[key] ? unmend(now, was[key]) : null;
      if (was[key] ? before === null || mendVerse(before, places, verse).text !== now : places.some(([, after]) => !now.includes(after))) out.push(`${code} ${verse}: not as its list has it`);
    }
    for (const key of Object.keys(was)) if (!list[key.replace(':', ' ')]) out.push(`${code} ${key}: an old wording no list knows`);
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), codes = args.filter((a) => a[0] !== '-');
  if (args.includes('--sums')) {
    const all = Object.fromEntries(EDITIONS.map((code) => [code, sumsOf(versesOf(code))]));
    fs.writeFileSync(SUMS, '{\n' + Object.entries(all).map(([c, s]) => `"${c}": ${JSON.stringify(s)}`).join(',\n') + '\n}\n');
    console.log(`[bible-mends] the sums of ${EDITIONS.length} Bibles, ${Object.values(all).reduce((n, s) => n + Object.keys(s).length, 0)} books`);
  } else if (!args.includes('--check')) {
    const want = recorded();
    for (const code of codes.length ? codes : EDITIONS) {
      if (!Object.keys(listOf(code)).length) continue;
      if (code !== 'orig' && JSON.stringify(sumsOf(versesOf(code))) === JSON.stringify(want[code])) { console.log(`[bible-mends] ${code}: mended already`); continue; }
      console.log(`[bible-mends] ${code}: ${apply(code)} verses mended`);
    }
  } else {
    const wrong = problems();
    for (const line of wrong.slice(0, 40)) console.error('[bible-mends] ' + line);
    if (wrong.length) { console.error(`[bible-mends] ${wrong.length} in all. A change that was meant: put it in tools/bible-mends/, then --sums.`); process.exit(1); }
    console.log(`[bible-mends] OK: ${EDITIONS.length} Bibles, every book as it should be`);
  }
}
