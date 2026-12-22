/**
 * site-sync: the app's side. Which file holds which page of the website, and a change written into it in the file's own
 * hand (patch.mjs).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse, findVar, findEntry, valueOf, patchValue, applyEdits, print, equal } from './patch.mjs';

export const DATA = 'app/src/main/assets/src/data/';

/**
 * The letters: each index page of the website, and where its letters live. An index page is the only way in: a page no
 * index names is never fetched, listed or named, whatever it is.
 */
export const SHELVES = [
  { index: 'Volume One', file: 'volume-one.js', list: 'LETTERS_V1', preface: 'LETTERS_V1_PREFACE' },
  { index: 'Volume Two', file: 'volume-two.js', list: 'LETTERS', v2: true },
  { index: 'Volume Three', file: 'volume-three.js', list: 'LETTERS_V3' },
  { index: 'Volume Four', file: 'volume-four.js', list: 'LETTERS_V4' },
  { index: 'Volume Five', file: 'volume-five.js', list: 'LETTERS_V5' },
  { index: 'Volume Six', file: 'volume-six.js', list: 'LETTERS_V6' },
  { index: 'Volume Seven', file: 'volume-seven.js', list: 'LETTERS_V7', preface: 'LETTERS_V7_PREFACE' },
  { index: 'A Testament Against The World: The Lord\'s Rebuke', file: 'lords-rebuke.js', list: 'LETTERS_REBUKE', preface: 'LETTERS_REBUKE_PREFACE' },
  { index: 'Letters to The Lord\'s Little Flock', file: 'letters-flock.js', list: 'LETTERS_FLOCK', preface: 'LETTERS_FLOCK_PREFACE' },
  { index: 'Letters from Timothy', file: 'letters-timothy.js', list: 'LETTERS_TIMOTHY', preface: 'LETTERS_TIMOTHY_PREFACE' },
];
/** One page of the website each, every entry a section of it (Format B). */
export const COMPILATIONS = [
  { page: 'Words To Live By: Part One', file: 'wtlb-one.js', list: 'WTLB_ONE' },
  { page: 'Words To Live By: Part Two', file: 'wtlb-two.js', list: 'WTLB_TWO' },
  { page: 'The Blessed: More Declarations of Blessedness From The Lord, Our God and Savior', file: 'the-blessed.js', list: 'THE_BLESSED' },
];
/** The keys of a letter in the order the files write them (Volume Two has its own). */
export const KEYS = ['id', 'title', 'date', 'from', 'spoken', 'forLine', 'noteLine', 'metaAddendum', 'metaAddendumUrl', 'metaAddendumLink', 'preamble', 'sectionIntro', 'blocks', 'footnotes', 'nkjv',
  'audioUrl', 'soundcloudUrl', 'videoVoiceUrl', 'videoVoiceLabel', 'videoMusicUrl', 'videos', 'bibleStudies', 'relatedTopics', 'addendum', 'addendumUrl', 'addendumLink', 'num'];
const KEYS_V2 = ['id', 'num', 'title', 'date', 'from', 'spoken', 'forLine', 'noteLine', 'metaAddendum', 'metaAddendumUrl', 'metaAddendumLink', 'preamble', 'audioUrl', 'soundcloudUrl', 'videoVoiceUrl', 'videoVoiceLabel',
  'videoMusicUrl', 'videos', 'bibleStudies', 'relatedTopics', 'addendum', 'addendumUrl', 'addendumLink', 'footnotes', 'nkjv', 'blocks'];

export class Corpus {
  /** @param {string} root the checkout */
  constructor(root) {
    this.root = root;
    /** @type {Map<string, { src: string, ast: any, edits: import('./patch.mjs').Edit[] }>} */ this.files = new Map();
  }

  /** @param {string} file */
  open(file) {
    let f = this.files.get(file);
    if (!f) { const src = readFileSync(resolve(this.root, DATA, file), 'utf8'); f = { src, ast: parse(src), edits: [] }; this.files.set(file, f); }
    return f;
  }

  /** The value of a variable of a file. @param {string} file @param {string} name @returns {any} */
  read(file, name) { return valueOf(findVar(this.open(file).ast, name)); }

  /** Every letter: { shelf, name (the variable), entry }. */
  letters() {
    return SHELVES.flatMap((shelf) => [shelf.preface, shelf.list].filter(Boolean).flatMap((name) => [].concat(this.read(shelf.file, /** @type {string} */ (name)))
      .filter(Boolean).map((/** @type {any} */ entry) => ({ shelf, file: shelf.file, name: /** @type {string} */ (name), entry }))));
  }

  /** The Holy Days' own copies of whole letters. */
  copies() { return this.read('holy-days.js', 'HOLY_DAYS').filter((/** @type {any} */ e) => Array.isArray(e.blocks)).map((/** @type {any} */ entry) => ({ file: 'holy-days.js', name: 'HOLY_DAYS', entry })); }

  /** Writes an entry's new value. @param {{ file: string, name: string }} at @param {any} was @param {any} now @returns {boolean} */
  put(at, was, now) {
    if (equal(was, now)) return false;
    const f = this.open(at.file), node = findEntry(f.ast, at.name, was.id);
    if (!node) throw new Error(at.file + ' has no ' + was.id);
    f.edits.push(...patchValue(f.src, node, was, now, at.file === 'volume-two.js' ? KEYS_V2 : KEYS));
    return true;
  }

  /** Puts a new entry into a list, after the entry with id `after` (null: first). @param {{ file: string, name: string }} at @param {any} entry @param {string | null} after */
  insert(at, entry, after) {
    const f = this.open(at.file), list = findVar(f.ast, at.name), els = list.elements;
    const i = after === null ? -1 : els.findIndex((/** @type {any} */ n) => valueOf(n).id === after);
    if (after !== null && i < 0) throw new Error(at.file + ' has no ' + after);
    const was = els.map(valueOf);
    f.edits.push(...patchValue(f.src, list, was, [...was.slice(0, i + 1), entry, ...was.slice(i + 1)]));
  }

  /** The files' new text, by name. @returns {Map<string, string>} */
  changed() {
    /** @type {Map<string, string>} */ const out = new Map();
    for (const [file, f] of this.files) if (f.edits.length) out.set(file, applyEdits(f.src, f.edits));
    return out;
  }
  save() {
    const c = this.changed();
    for (const [file, src] of c) { try { parse(src); } catch (e) { throw new Error(file + ' would not parse: ' + /** @type {Error} */ (e).message); } }   // all or none
    for (const [file, src] of c) writeFileSync(resolve(this.root, DATA, file), src);
    this.files.clear();
    return [...c.keys()];
  }
}
export { print };
