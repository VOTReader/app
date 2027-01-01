// @ts-check
/* What a printed Bible sets apart inside its verses: the words of YahuShua in red, and the words the translators added in
   italics, each by its own switch (Settings > Reading), off until turned on. Where they stand is the publisher's own:
   src/data/print-<edition>.js (tools/gen-verse-print.mjs), which comes the first time a switch wants it and is then kept
   offline with the Bibles.
   DRESS ONLY, like VerseLines.jsx: a verse stays one [data-hl-key] with the same characters, so marks, links, copies and
   Find count as before. */

import { addScript } from '../../utils/add-script.js';
import { keepReadersLine } from '../../utils/keep-line.js';
import { baseOf } from '../../data/translations.js';

const w = /** @type {any} */ (window);

/** Which Bibles mark what. The restored-name ones have their own places in the file of the Bible they stand on. */
const MARKED = /** @type {Record<string, string[]>} */ ({ jesus: ['nkjv', 'kjv', 'bsb', 'web', 'hnv'], added: ['nkjv', 'kjv', 'bsb', 'asv'] });
const CLASS = /** @type {Record<string, string>} */ ({ jesus: 'of-jesus', added: 'is-added' });

/** What the reader has switched on, as he has it now. @returns {string[]} */
function switchedOn() {
  const s = (typeof StateStore !== 'undefined' && StateStore && (StateStore.get() || {}).settings) || {};
  return [s.redLetters && 'jesus', s.addedItalics && 'added'].filter(Boolean);
}

const fileOf = (/** @type {string} */ edition) => baseOf(edition) || edition;
/** @type {Map<string, Promise<void>>} */ const asked = new Map();

/**
 * Asks for an edition's places, if it has any of `kinds`; again if it failed.
 * @param {string} edition @param {string[]} [kinds] @returns {Promise<void>} settles when they are here, or could not be had
 */
export function wantPrint(edition, kinds = switchedOn()) {
  const file = fileOf(edition);
  if (!kinds.some((k) => MARKED[k].includes(file)) || (w.BIBLE_PRINT || {})[file]) return Promise.resolve();
  let coming = asked.get(file);
  if (!coming) {
    coming = new Promise((done) => addScript('src/data/print-' + file + '.js', () => done(), () => { asked.delete(file); done(); }));
    asked.set(file, coming);
  }
  return coming;
}

/** @typedef {[number, number, string][]} Runs  from, to (-1: the verse's end), its class */
/** @type {Map<string, Map<number, Runs>>} */ const chapters = new Map();

/** The runs of a chapter's verses, or null while its file is not here. @param {string} edition @param {string} bookId @param {number} chapter @param {string[]} kinds */
function runsOf(edition, bookId, chapter, kinds) {
  const file = (w.BIBLE_PRINT || {})[fileOf(edition)];
  if (!file) return null;
  const key = [edition, bookId, chapter, kinds].join('|');
  let verses = chapters.get(key);
  if (!verses) {
    verses = new Map();
    for (const kind of kinds) {
      const of = (/** @type {any} */ file) => (((file || {})[kind] || {})[bookId] || [])[chapter - 1] || '';
      /** @type {Map<number, string>} */ const at = new Map();   // a verse the restored names changed has its own places
      for (const [, n, runs] of (of(file) + ';' + (baseOf(edition) ? of(file.restored) : '')).matchAll(/(\d+):([^;]+)/g)) at.set(Number(n), runs);
      for (const [n, runs] of at) {
        const list = verses.get(n) || [];
        for (const run of runs.split(',')) { const [a, b] = run.split('-'); list.push([Number(a), b ? Number(b) : -1, CLASS[kind]]); }
        verses.set(n, list);
      }
    }
    chapters.set(key, verses);
  }
  return verses;
}

const inWord = (/** @type {string} */ text, /** @type {number} */ i) => i > 0 && i < text.length && /[\p{L}\p{N}]{2}/u.test(text.slice(i - 1, i + 1));

/**
 * What the chapter on the page sets apart: `dress(lines, n, text, lent)` gives a verse's lines (or none) with its runs in
 * them, for HighlightableText; the same object while nothing of it changes, so a verse is drawn again only when its marks do.
 * @param {string} edition @param {string} bookId @param {number} chapter @param {string[]} kinds ['jesus', 'added'], or some of them
 * @param {boolean} lends some verses stand in the NKJV's words
 */
export function useVersePrint(edition, bookId, chapter, kinds, lends) {
  const [, redraw] = React.useState(0);
  const on = kinds.join();
  React.useEffect(() => {
    const missing = [edition, lends ? 'nkjv' : edition].filter((e) => on && on.split(',').some((k) => MARKED[k].includes(fileOf(e))) && !(w.BIBLE_PRINT || {})[fileOf(e)]);
    if (!missing.length) return undefined;
    let live = true;
    const ask = () => { Promise.all(missing.map((e) => wantPrint(e, on.split(',')))).then(() => { if (live) keepReadersLine(() => ReactDOM.flushSync(() => redraw((n) => n + 1))); }); };
    ask();
    window.addEventListener('online', ask);
    return () => { live = false; window.removeEventListener('online', ask); };
  }, [edition, bookId, chapter, on, lends]);
  const drawn = React.useRef(/** @type {Map<number, any>} */ (new Map()));
  return (/** @type {any} */ lines, /** @type {number} */ n, /** @type {string} */ text, /** @type {boolean} */ lent) => {
    const verses = kinds.length ? runsOf(lent ? 'nkjv' : edition, bookId, chapter, kinds) : null, runs = verses && verses.get(n);
    if (!runs) return lines;
    const had = drawn.current.get(n);
    if (had && had.runs === runs && had.lines === lines && had.text === text) return had.out;
    const out = dressed(lines, text, runs);
    drawn.current.set(n, { runs, lines, text, out });
    return out;
  };
}

/**
 * A run that would begin or end inside a word (the words changed since the file was made) leaves the verse plain.
 * @param {any} lines @param {string} text @param {Runs} runs
 */
export function dressed(lines, text, runs) {
  const at = /** @type {Runs} */ (runs.map(([a, b, c]) => [a, b < 0 ? text.length : b, c]));
  if (at.some(([a, b]) => a >= b || b > text.length || inWord(text, a) || inWord(text, b))) return lines;
  const lay = lines ? lines.arrange : (/** @type {[number, any][]} */ parts) => parts.map((p) => p[1]);
  return { ...lines, cuts: [...(lines ? lines.cuts : []), ...at.flatMap(([a, b]) => [a, b])], arrange: (/** @type {[number, any][]} */ parts) => lay(parts.map(([i, piece]) => {
    const names = at.filter(([a, b]) => i >= a && i < b).map((r) => r[2]).join(' ');
    return names ? [i, <span key={'d' + i} className={names}>{piece}</span>] : [i, piece];
  })) };
}
