// @ts-check
/* What a printed Bible sets apart inside its verses: the words of YahuShua in red, the words the translators added in
   italics, and the signs of the translators' own notes, each by its own switch (Settings > Reading), off until turned on.
   Where they stand is the publisher's own: src/data/print-<edition>.js and notes-<edition>.js (tools/gen-verse-print.mjs),
   which come the first time a switch wants them and are then kept offline with the Bibles.
   DRESS ONLY, like VerseLines.jsx: a verse stays one [data-hl-key] with the same characters, so marks, links, copies and
   Find count as before. A note's sign is drawn by app.css and holds no character at all. */

import { addScript } from '../../utils/add-script.js';
import { keepReadersLine } from '../../utils/keep-line.js';
import { baseOf } from '../../data/translations.js';

const w = /** @type {any} */ (window);

/** Which Bibles mark what. The restored-name ones have their own places in the file of the Bible they stand on. */
const MARKED = /** @type {Record<string, string[]>} */ ({ jesus: ['nkjv', 'kjv', 'bsb', 'web', 'hnv'], added: ['nkjv', 'kjv', 'bsb', 'asv'], notes: ['nkjv', 'kjv', 'bsb', 'web', 'hnv'] });
const CLASS = /** @type {Record<string, string>} */ ({ jesus: 'of-jesus', added: 'is-added' });
/** What a kind's file is called, and where it lies once it is here. */
const FILE = (/** @type {string} */ kind) => (kind === 'notes' ? ['notes-', 'BIBLE_NOTES'] : ['print-', 'BIBLE_PRINT']);

/** What the reader has switched on, as he has it now. @returns {string[]} */
function switchedOn() {
  const s = (typeof StateStore !== 'undefined' && StateStore && (StateStore.get() || {}).settings) || {};
  return [s.redLetters && 'jesus', s.addedItalics && 'added', s.bibleNotes && 'notes'].filter(Boolean);
}

const fileOf = (/** @type {string} */ edition) => baseOf(edition) || edition;
/** @type {Map<string, Promise<void>>} */ const asked = new Map();

/**
 * Asks for an edition's places, if it has any of `kinds`; again if it failed.
 * @param {string} edition @param {string[]} [kinds] @returns {Promise<void>} settles when they are here, or could not be had
 */
export function wantPrint(edition, kinds = switchedOn()) {
  const file = fileOf(edition);
  return Promise.all(missing(edition, kinds).map((name) => {
    let coming = asked.get(name + file);
    if (!coming) {
      coming = new Promise((done) => {
        const here = () => done(), not = () => { asked.delete(name + file); done(); };
        if (name === 'notes-') addScript('src/data/notes-' + file + '.js', here, not); else addScript('src/data/print-' + file + '.js', here, not);
      });
      asked.set(name + file, coming);
    }
    return coming;
  })).then(() => {});
}

/** Which of its two files an edition has for these kinds and are not here. @param {string} edition @param {string[]} kinds @returns {string[]} */
const missing = (edition, kinds) => {
  const file = fileOf(edition);
  return [...new Set(kinds.filter((k) => MARKED[k].includes(file)).map(FILE).filter(([, held]) => !(w[held] || {})[file]).map(([name]) => name))];
};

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
    for (const kind of kinds.filter((k) => CLASS[k])) {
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

/** @typedef {[number, number, string][]} Notes  its verse, the character its sign stands before, its words with *stars* around italics */

/** The notes of a chapter's verses, or null while their file is not here. @param {string} edition @param {string} bookId @param {number} chapter */
function notesOf(edition, bookId, chapter) {
  const file = (w.BIBLE_NOTES || {})[fileOf(edition)];
  if (!file) return null;
  const key = [edition, bookId, chapter, 'notes'].join('|');
  let verses = chapters.get(key);
  if (!verses) {
    verses = new Map();
    const of = (/** @type {any} */ file) => /** @type {Notes} */ (((file || {})[bookId] || [])[chapter - 1] || []);
    const own = baseOf(edition) ? of(file.restored) : [], moved = new Set(own.map((n) => n[0]));
    for (const note of [...of(file).filter((n) => !moved.has(n[0])), ...own]) { const list = verses.get(note[0]) || []; list.push(note); verses.set(note[0], list); }
    chapters.set(key, verses);
  }
  return verses;
}

const inWord = (/** @type {string} */ text, /** @type {number} */ i) => i > 0 && i < text.length && /[\p{L}\p{N}]{2}/u.test(text.slice(i - 1, i + 1));

/**
 * What the chapter on the page sets apart: `dress(lines, n, text, lent)` gives a verse's lines (or none) with its runs in
 * them, for HighlightableText; the same object while nothing of it changes, so a verse is drawn again only when its marks do.
 * @param {string} edition @param {string} bookId @param {number} chapter @param {string[]} kinds ['jesus', 'added', 'notes'], or some of them
 * @param {boolean} lends some verses stand in the NKJV's words
 * @param {(note: import('./NoteCard.jsx').NoteItem) => void} onNote a note's sign was tapped
 */
export function useVersePrint(edition, bookId, chapter, kinds, lends, onNote) {
  const [, redraw] = React.useState(0);
  const on = kinds.join();
  React.useEffect(() => {
    const its = on ? on.split(',') : [], of = [edition, lends ? 'nkjv' : edition].filter((e) => missing(e, its).length);
    if (!of.length) return undefined;
    let live = true;
    const ask = () => { Promise.all(of.map((e) => wantPrint(e, its))).then(() => { if (live) keepReadersLine(() => ReactDOM.flushSync(() => redraw((n) => n + 1))); }); };
    ask();
    window.addEventListener('online', ask);
    return () => { live = false; window.removeEventListener('online', ask); };
  }, [edition, bookId, chapter, on, lends]);
  const drawn = React.useRef(/** @type {Map<number, any>} */ (new Map()));
  return (/** @type {any} */ lines, /** @type {number} */ n, /** @type {string} */ text, /** @type {boolean} */ lent) => {
    const own = lent ? 'nkjv' : edition;
    const runs = kinds.length ? runsOf(own, bookId, chapter, kinds)?.get(n) : null, notes = kinds.includes('notes') ? notesOf(own, bookId, chapter)?.get(n) : null;
    if (!runs && !notes) return lines;
    const had = drawn.current.get(n);
    if (had && had.runs === runs && had.notes === notes && had.lines === lines && had.text === text) return had.out;
    const out = signed(runs ? dressed(lines, text, runs) : lines, text, notes || [], onNote);
    drawn.current.set(n, { runs, notes, lines, text, out });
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

/** A note as the card takes it: *stars* are its italics. @param {string} said */
function wordsOf(said) {
  const parts = said.split('*');
  return { text: parts.join(''), segments: parts.length > 1 ? parts.map((v, i) => ({ t: i % 2 ? 'italic' : 'text', v })).filter((s) => s.v) : undefined };
}

/**
 * The signs of a verse's notes, a, b, c, each before its character. One that would stand inside a word is left out.
 * @param {any} lines @param {string} text @param {Notes} notes @param {(note: any) => void} onNote
 */
function signed(lines, text, notes, onNote) {
  const at = notes.filter(([, i]) => i <= text.length && !inWord(text, i));
  if (!at.length) return lines;
  const lay = lines ? lines.arrange : (/** @type {[number, any][]} */ parts) => parts.map((p) => p[1]);
  const signs = at.map(([n, i, said], k) => {
    const num = String.fromCharCode(97 + k), go = () => onNote({ num, of: String(n), fn: wordsOf(said) });
    return /** @type {[number, any]} */ ([i, <span key={'n' + k} className="verse-note" role="button" tabIndex={0} data-n={num} aria-label={'Note ' + num} onClick={go} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }} />]);
  });
  return { ...lines, cuts: [...(lines ? lines.cuts : []), ...at.map((n) => n[1])], arrange: (/** @type {[number, any][]} */ parts) => {
    // A sign goes with the piece it stands before: as a piece of its own it took a poem's line for itself, and the two had one key.
    const left = [...signs], out = parts.map(([i, piece]) => {
      const here = left.splice(0, left.filter((s) => s[0] <= i).length).map((s) => s[1]);
      return /** @type {[number, any]} */ ([i, here.length ? <React.Fragment key={'s' + i}>{here}{piece}</React.Fragment> : piece]);
    });
    return lay([...out, ...left]);
  } };
}
