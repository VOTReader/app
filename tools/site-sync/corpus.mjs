/**
 * site-sync: the app's side. Which file holds which page of the website, and its entries, changed here in memory and
 * written once, by save(), in the file's own hand (patch.mjs).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse, findVar, findEntry, valueOf, patchValue, insertAfter, applyEdits, equal } from './patch.mjs';

export const DATA = 'app/src/main/assets/src/data/';

/**
 * The letters: each index page of the website, and where its letters live. An index page is the only way in: a page no
 * index names is never fetched, listed or named, whatever it is. `vol` is the collection's key in the app.
 */
export const SHELVES = [
  { index: 'Volume One', vol: 'one', file: 'volume-one.js', list: 'LETTERS_V1', preface: 'LETTERS_V1_PREFACE' },
  { index: 'Volume Two', vol: 'two', file: 'volume-two.js', list: 'LETTERS', v2: true },
  { index: 'Volume Three', vol: 'three', file: 'volume-three.js', list: 'LETTERS_V3' },
  { index: 'Volume Four', vol: 'four', file: 'volume-four.js', list: 'LETTERS_V4' },
  { index: 'Volume Five', vol: 'five', file: 'volume-five.js', list: 'LETTERS_V5' },
  { index: 'Volume Six', vol: 'six', file: 'volume-six.js', list: 'LETTERS_V6' },
  { index: 'Volume Seven', vol: 'seven', file: 'volume-seven.js', list: 'LETTERS_V7', preface: 'LETTERS_V7_PREFACE' },
  { index: 'A Testament Against The World: The Lord\'s Rebuke', vol: 'rebuke', file: 'lords-rebuke.js', list: 'LETTERS_REBUKE', preface: 'LETTERS_REBUKE_PREFACE' },
  { index: 'Letters to The Lord\'s Little Flock', vol: 'flock', file: 'letters-flock.js', list: 'LETTERS_FLOCK', preface: 'LETTERS_FLOCK_PREFACE' },
  { index: 'Letters from Timothy', vol: 'timothy', file: 'letters-timothy.js', list: 'LETTERS_TIMOTHY', preface: 'LETTERS_TIMOTHY_PREFACE' },
];
/** One page of the website each, every entry a section of it (Format B). */
export const COMPILATIONS = [
  { page: 'Words To Live By: Part One', vol: 'wtlb1', file: 'wtlb-one.js', list: 'WTLB_ONE' },
  { page: 'Words To Live By: Part Two', vol: 'wtlb2', file: 'wtlb-two.js', list: 'WTLB_TWO' },
  { page: 'The Blessed: More Declarations of Blessedness From The Lord, Our God and Savior', vol: 'blessed', file: 'the-blessed.js', list: 'THE_BLESSED' },
];
export const HOLY_DAYS = 'Regarding The Holy Days';
/** Every collection's page with its contents, and the collection's key in the app. @type {Record<string, string>} */
export const CONTENTS = Object.fromEntries([...SHELVES.map((s) => [s.index, s.vol]), ...COMPILATIONS.map((c) => [c.page, c.vol]), [HOLY_DAYS, 'holydays']]);
/** Where the app keeps what stands under them. */
export const CONTENTS_LINKS = { file: 'contents-links.js', name: 'CONTENTS_LINKS' };
/** The keys of a letter in the order the files write them (Volume Two has its own). */
export const KEYS = ['id', 'title', 'heading', 'formerTitles', 'date', 'from', 'spoken', 'forLine', 'noteLine', 'metaAddendum', 'metaAddendumUrl', 'metaAddendumLink', 'preamble', 'sectionIntro', 'blocks', 'footnotes', 'nkjv',
  'audioUrl', 'soundcloudUrl', 'videoVoiceUrl', 'videoVoiceLabel', 'videoMusicUrl', 'videos', 'channel', 'recordings', 'bibleStudies', 'relatedTopics', 'addendum', 'addendumUrl', 'addendumLink', 'num'];
const KEYS_V2 = ['id', 'num', 'title', 'heading', 'formerTitles', 'date', 'from', 'spoken', 'forLine', 'noteLine', 'metaAddendum', 'metaAddendumUrl', 'metaAddendumLink', 'preamble', 'audioUrl', 'soundcloudUrl', 'videoVoiceUrl', 'videoVoiceLabel',
  'videoMusicUrl', 'videos', 'channel', 'recordings', 'bibleStudies', 'relatedTopics', 'addendum', 'addendumUrl', 'addendumLink', 'footnotes', 'nkjv', 'blocks'];

/** A value whatever the order of its keys. @param {any} v */
const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/** @typedef {{ file: string, name: string }} At a file and the variable in it */

export class Corpus {
  /** @param {string} root the checkout */
  constructor(root) {
    this.root = root;
    /** @type {Map<string, { src: string, ast: any }>} */ this.files = new Map();
    /** One per variable: its entries as the file has them, and as they shall be.
     * @type {Map<string, At & { single: boolean, was: any[], now: any[] }>} */ this.lists = new Map();
  }

  /** @param {string} file */
  open(file) {
    let f = this.files.get(file);
    if (!f) { const src = readFileSync(resolve(this.root, DATA, file), 'utf8'); f = { src, ast: parse(src) }; this.files.set(file, f); }
    return f;
  }

  /** @param {At} at */
  list(at) {
    const key = at.file + ' ' + at.name;
    let l = this.lists.get(key);
    if (!l) {
      const v = valueOf(findVar(this.open(at.file).ast, at.name)), was = [].concat(v ?? []);
      l = { file: at.file, name: at.name, single: !Array.isArray(v), was, now: [...was] };
      this.lists.set(key, l);
    }
    return l;
  }

  /** The entries of a variable of a file, as they shall be. @param {string} file @param {string} name @returns {any[]} */
  read(file, name) { return this.list({ file, name }).now; }

  /** Every letter: { shelf, file, name (the variable), entry }. */
  letters() {
    return SHELVES.flatMap((shelf) => [shelf.preface, shelf.list].filter(Boolean).flatMap((name) => this.read(shelf.file, /** @type {string} */ (name))
      .map((/** @type {any} */ entry) => ({ shelf, file: shelf.file, name: /** @type {string} */ (name), entry }))));
  }

  /** The Holy Days' own copies of letters and of entries. */
  copies() { return this.read('holy-days.js', 'HOLY_DAYS').filter((/** @type {any} */ e) => Array.isArray(e.blocks) || Array.isArray(e.paragraphs)).map((/** @type {any} */ entry) => ({ file: 'holy-days.js', name: 'HOLY_DAYS', entry })); }

  /** An entry's new value, under the id it has. @param {At} at @param {any} now @returns {boolean} whether it differs */
  put(at, now) {
    const l = this.list(at), i = l.now.findIndex((e) => e.id === now.id);
    if (i < 0) throw new Error(at.file + ' has no ' + now.id);
    if (equal(l.now[i], now)) return false;
    l.now[i] = now;
    return true;
  }

  /** Puts a new entry into a list, after the entry with id `after` (null: first). @param {At} at @param {any} entry @param {string | null} after */
  insert(at, entry, after) {
    const l = this.list(at), i = after === null ? -1 : l.now.findIndex((e) => e.id === after);
    if (after !== null && i < 0) throw new Error(at.file + ' has no ' + after);
    l.now.splice(i + 1, 0, entry);
  }

  /** What differs from the files: { file, name, id, was (undefined: new), now }. */
  differences() {
    return [...this.lists.values()].flatMap((l) => {
      const was = new Map(l.was.map((e) => [e.id, e]));
      return l.now.filter((e) => !equal(was.get(e.id), e)).map((now) => ({ file: l.file, name: l.name, id: now.id, was: was.get(now.id), now }));
    });
  }

  /** The files' new text, by name. @returns {Map<string, string>} */
  changed() {
    /** @type {Map<string, import('./patch.mjs').Edit[]>} */ const edits = new Map();
    for (const l of this.lists.values()) {
      const f = this.open(l.file), order = l.file === 'volume-two.js' ? KEYS_V2 : KEYS, ids = l.was.map((e) => e.id);
      /** @type {Map<number, any[]>} */ const add = new Map();
      /** @type {import('./patch.mjs').Edit[]} */ const mine = [];
      let last = -1;
      for (const e of l.now) {
        const i = ids.indexOf(e.id);
        if (i < 0) { add.set(last, [...(add.get(last) || []), e]); continue; }
        last = i;
        mine.push(...patchValue(f.src, findEntry(f.ast, l.name, e.id) || findVar(f.ast, l.name), l.was[i], e, order));   // (a dictionary of verses has no id: the variable itself)
      }
      for (const [after, entries] of add) mine.push(insertAfter(f.src, findVar(f.ast, l.name), after, entries));
      if (mine.length) edits.set(l.file, [...(edits.get(l.file) || []), ...mine]);
    }
    return new Map([...edits].map(([file, e]) => [file, applyEdits(this.open(file).src, e)]));
  }

  /** Writes them: all, or none when one would not parse to what was asked. @returns {string[]} the files */
  save() {
    const c = this.changed();
    for (const [file, src] of c) {
      let ast;
      try { ast = parse(src); } catch (e) { throw new Error(file + ' would not parse: ' + /** @type {Error} */ (e).message); }
      for (const l of this.lists.values()) if (l.file === file && canon([].concat(valueOf(findVar(ast, l.name)))) !== canon(l.now)) throw new Error(file + ' would not say what was asked');
    }
    for (const [file, src] of c) writeFileSync(resolve(this.root, DATA, file), src);
    this.files.clear();
    this.lists.clear();
    return [...c.keys()];
  }
}
