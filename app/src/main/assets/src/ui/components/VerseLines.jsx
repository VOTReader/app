/* A poem's verses in the lines their publisher prints. Where each line begins in a verse's own string is in
   lines-<edition>.json (tools/gen-verse-lines.mjs), read beside the Bible's text and kept offline with it.
   LAYOUT ONLY: the verse stays one [data-hl-key] with the same characters, so marks, links, copies and searches count
   as before.
   `arrange` puts a span before a line, with the space that parts it from the one above; its ::after is the break
   (app.css .vl). A Psalm's title, and prose, are a box of their own; the number stands at the first line after a title,
   in an empty span too, where a tap is a tap on the verse (verse-tap.js). Who speaks (the HNV's Song of Solomon) stands
   above his line by app.css .verse-said, not in the verse.
   The KJV and the Reina-Valera lack their Psalms' titles in the text: the file holds them, and the page sets one above
   verse 1 (titleOf), outside every verse. These two, the Geneva, Young and Rotherham have no lines but what stands on a
   row of its own (tools/bible-rows.tsv): a title, a letter of Psalm 119, the note at the end of a letter.
   The LSV's own mark of a line's end, "||", goes into the break, unseen. A line that would begin inside a word (the
   words changed since the file was made) leaves its verse a paragraph.
   ONLY WHERE THE READER ASKS FOR IT (Settings > Reading > Poetry in lines): on a phone nearly every line is a word or
   two too long.
   Without it only a title, and who speaks, keep a row of their own (`poem` false).
   The same file says where the paragraphs begin (startsOf), for Verses in paragraphs: there a verse that goes from
   prose into a poem runs on, and the poem's lines are boxes in it (`on`). */

import { keepReadersLine } from '../../utils/keep-line.js';
import { hearAll, HAND_DOWN } from '../../utils/reader-hand.js';
import { nowrap } from './UiParts.jsx';
import { wantPrint } from './VersePrint.jsx';
import { baseOf } from '../../data/translations.js';

/** An edition's file: one written over another reads that one's. @param {string} edition */
const fileOf = (edition) => (edition ? `lines-${baseOf(edition) || edition}.json` : '');
/** @typedef {Record<string, string[]>} Chapters @typedef {{ books: Chapters, paras?: Chapters, restored?: Chapters, restoredParas?: Chapters, titles?: Chapters }} LinesFile */
/** @type {Map<string, LinesFile>} */ const files = new Map();
/** @type {Map<string, Promise<void>>} */ const asked = new Map();
/** @type {Map<string, Map<number, any>>} */ let chapters = new Map();

/**
 * Asks for an edition's lines ahead of its text (_entry-d.js); again if it failed.
 * @param {string} edition @returns {Promise<void>} settles when they are here, or could not be had
 */
export function wantLines(edition) {
  wantPrint(edition);
  const file = fileOf(edition);
  if (!file) return Promise.resolve();
  let coming = asked.get(file);
  if (!coming) {
    coming = fetch(file).then((r) => { if (!r.ok || r.redirected) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((json) => { files.set(file, json); chapters = new Map(); })
      .catch(() => { asked.delete(file); });
    asked.set(file, coming);
  }
  return coming;
}

/** How long a text that is here waits for its lines, in ms: on a phone they come 50 to 200 after it. */
const WAIT = 400;
/** @param {string} edition @returns {Promise<any>} its lines, and what it prints in red or italics where a switch asks, are here, or could not be had, or have had their time */
export const linesBeside = (edition) => Promise.race([Promise.all([files.has(fileOf(edition)) || wantLines(edition), wantPrint(edition)]), new Promise((r) => { setTimeout(r, WAIT); })]);

/**
 * The Bible is drawn once its lines are here too, both by a link (the loader's promise) and when the app opens at its
 * last page (the corpus's own word: index.html __makeLazyLoader).
 * @param {any} win
 */
export function textWaitsForLines(win) {
  const load = win.__loadBibleCorpus, bible = win.__bibleCorpus;
  if (!load || !bible) return;
  const loaded = bible._notify;
  bible._notify = () => { linesBeside('nkjv').then(() => loaded.call(bible)); };
  win.__loadBibleCorpus = (/** @type {any[]} */ ...a) => { wantLines('nkjv'); return load(...a).then(() => linesBeside('nkjv')); };
  if (bible._promise || bible.loaded) wantLines('nkjv');   // asked for before this ran
}

/**
 * A chapter's verses that have lines: verse -> its code. @param {string | undefined} chapter @param {Map<number, any>}
 * into
 */
function read(chapter, into) {
  for (const v of chapter ? chapter.split(';') : []) into.set(parseInt(v, 10), v.replace(/^\d+/, ''));
  return into;
}

/** @param {string} edition @param {string} bookId @param {number} chapter @returns {Map<number, any> | null} */
function chapterLines(edition, bookId, chapter) {
  const file = files.get(fileOf(edition));
  if (!file) return null;
  const key = edition + '|' + bookId + '|' + chapter;
  let verses = chapters.get(key);
  if (!verses) {
    verses = read((file.books[bookId] || [])[chapter - 1], new Map());
    const its = (/** @type {Chapters | undefined} */ of) => (of && of[bookId] || [])[chapter - 1];
    if (file.restored && baseOf(edition)) read(its(file.restored), verses);
    verses.set(0, its(file.titles));
    verses.set(-1, file.paras ? (baseOf(edition) && its(file.restoredParas)) || its(file.paras) || '' : null);
    chapters.set(key, verses);
  }
  return verses;
}

/** So long after a chapter was drawn, a reader who has touched nothing has not begun to read (ms). */
const UNREAD = 1500;
const keepLine = (/** @type {() => void} */ change) => keepReadersLine(change);

/**
 * The lines of the chapter on the page. They are here before it is drawn, but for a bad line or a slow phone. Late ones
 * are laid at once where nobody reads yet, else when the page is out of his sight, never under his eyes; his line keeps
 * its place.
 * @param {string} edition @param {string} bookId @param {number} chapter
 * @param {boolean} [active] it is the page being read
 * @param {(change: () => void, read: boolean) => void} [lay] makes the change, the place kept; read: he has touched the page
 */
export function useChapterLines(edition, bookId, chapter, active = true, lay = keepLine) {
  const key = edition + '|' + bookId + '|' + chapter;
  const drawn = React.useRef({ key: '', lines: /** @type {Map<number, any> | null} */ (null) });
  if (drawn.current.key !== key) drawn.current = { key, lines: chapterLines(edition, bookId, chapter) };
  const [, redraw] = React.useState(0);
  const layRef = React.useRef(lay);
  layRef.current = lay;
  React.useEffect(() => {
    if (drawn.current.lines || !fileOf(edition)) return undefined;
    const from = performance.now();
    let read = false, live = true;
    const late = () => {
      const lines = live && !drawn.current.lines && chapterLines(edition, bookId, chapter);
      if (!lines || (active && !document.hidden && (read || performance.now() - from > UNREAD))) return;
      layRef.current(() => ReactDOM.flushSync(() => { drawn.current = { key, lines }; redraw((n) => n + 1); }), read);
    };
    const ask = () => { wantLines(edition).then(late); };
    ask();
    const noHand = hearAll(window, HAND_DOWN, () => { read = true; });
    document.addEventListener('visibilitychange', ask);
    window.addEventListener('online', ask);
    return () => {
      live = false;
      noHand();
      document.removeEventListener('visibilitychange', ask);
      window.removeEventListener('online', ask);
    };
  }, [key, edition, bookId, chapter, active]);
  return drawn.current.lines;
}

/**
 * Where the chapter's paragraphs begin: `begins` '' a paragraph, or 'v' a line of its own (a poem's verse, a list's
 * row), and one may begin `inside` a verse. Verse 1 is understood. Null while the file isn't here or tells none: each
 * verse by itself.
 * @param {Map<number, any> | null} verses @returns {Map<number, { begins: string | null, inside: number[] }> | null}
 */
export function startsOf(verses) {
  const code = verses && verses.get(-1);
  if (!verses || typeof code !== 'string') return code || null;
  const starts = new Map();
  for (const [, from, to, line, at] of code.matchAll(/(\d+)(?:-(\d+))?(v?)(?::(\d+))?/g)) for (let n = Number(from); n <= Number(to || from); n++) {
    const had = starts.get(n) || { begins: null, inside: [] };
    if (at) had.inside.push(Number(at)); else had.begins = line;
    starts.set(n, had);
  }
  verses.set(-1, starts);
  return starts;
}

/**
 * A verse's lines, or null for a paragraph: `cuts` where one begins, `arrange` for HighlightableText. The same object
 * while the words
 * are the same, so a verse is drawn again only when its marks change.
 * @param {Map<number, any> | null} verses @param {number} n @param {string} text @param {boolean} [poem] in lines; else it runs on
 * @param {boolean} [on] it stands in a paragraph
 * @returns {{ cuts: number[], arrange: (parts: [number, any][]) => any, gap: boolean, title: boolean, run: boolean, on: boolean } | null}
 */
export function linesOf(verses, n, text, poem = true, on = false) {
  const had = verses && verses.get(n);
  if (!verses || !had) return null;
  if (had.text === text && had.poem === poem && had.on === on) return had.lines;
  const code = typeof had === 'string' ? had : had.code;
  const lines = linesFrom(code, n, text, poem, on);
  verses.set(n, { code, text, poem, on, lines });
  return lines;
}

/** The title above verse 1 that is no part of it, or ''. @param {Map<number, any> | null} verses */
export const titleOf = (verses) => (verses && verses.get(0)) || '';

/** @param {string} code "TA18A29" (tools/gen-verse-lines.mjs) @param {number} n @param {string} text @param {boolean} [poem] @param {boolean} [on] */
export function linesFrom(code, n, text, poem = true, on = false) {
  /** @type {Map<number, { kind: string, gap: boolean, who?: string, after: string }>} */ const at = new Map();
  poem = poem && /[ABC+]/.test(code);   // a title and prose: no poem, the verse runs on
  let i = 0, before = '', own = poem;
  for (const [, gap, who, kind, d] of code.matchAll(/(\+?)(?:<([^>]+)>)?([TPABC])(\d*)/g)) {
    i += Number(d || 0);
    if (i && !(i < text.length && /[\s—–]/.test(text[i - 1]))) return null;
    if (kind === 'T' || who) own = true;
    if (poem) at.set(i, { kind, gap: !!gap, who, after: before });
    else if (!i || who || kind === 'T' || before === 'T') at.set(i, { kind: kind === 'T' ? 'T' : 'A', gap: false, who, after: before });
    before = kind;
  }
  /** @type {Set<number>} where what parts two lines begins: the space (the KJV has two before the note at the end of a letter), the LSV's own "||" */
  const spaces = new Set([...at.keys()].filter((k) => k && /\s/.test(text[k - 1])).map((k) => text.slice(0, k).replace(/\s*(?:\|\|)?\s*$/, '').length));
  const first = at.get(0);
  if (!first || !own) return null;
  on = on && poem && first.kind === 'P';
  /** @param {[number, any][]} parts the verse's pieces, each with its place: a piece starts at every cut */
  const arrange = (parts) => {
    const out = [];
    let space = null, numbered = first.kind !== 'T' && !first.who;
    for (let k = 0; k < parts.length;) {
      const start = parts[k][0], line = at.get(start), inside = [];
      if (!line) { space = [space, parts[k++][1]]; continue; }
      do inside.push(parts[k++][1]); while (k < parts.length && !at.has(parts[k][0]) && !spaces.has(parts[k][0]));
      const { kind, gap, who, after } = line;
      const box = kind === 'T' ? 'verse-title' : on && !start ? '' : on ? 'verse-row vr-' + kind.toLowerCase() + (gap ? ' is-stanza' : '') : kind === 'P' ? 'verse-prose' : '';
      out.push(<span key={'l' + start} className={'vl vl-' + kind.toLowerCase() + (start ? ' vl-next' : '')}>{space}</span>);
      space = null;
      if (gap && start && after !== 'T' && !on) out.push(<span key={'g' + start} className="vl-gap" aria-hidden="true" />);
      if (who) out.push(<span key={'s' + start} className="verse-said" data-said={who} />, <span key={'b' + start} className={'vl vl-next vl-' + kind.toLowerCase()} />);
      if ((after === 'T' || who) && !numbered) {
        numbered = true;
        out.push(<span key="n" className="verse-num-at" data-n={n} aria-hidden="true" />);
      }
      if (box) out.push(<span key={'w' + start} className={box} role="presentation">{inside}</span>); else out.push(...inside);
    }
    return out;
  };
  return { cuts: [...at.keys(), ...spaces], arrange, gap: first.gap, title: !!first.who || (first.kind === 'T' && at.size > 1), run: !poem, on };
}

/**
 * A verse with a paragraph's space at each of `places`; one drawn in lines has it from them.
 * @param {ReturnType<typeof linesFrom>} lines @param {number[]} places @param {string} text @returns {ReturnType<typeof linesFrom>}
 */
export function partedAt(lines, places, text) {
  const at = places.filter((i) => i < text.length && /[\s—–]/.test(text[i - 1]));
  if (!at.length || (lines && !lines.run)) return lines;
  const lay = lines ? lines.arrange : (/** @type {[number, any][]} */ parts) => parts.map((p) => p[1]);
  return { gap: false, title: false, run: true, on: false, ...lines, cuts: [...(lines ? lines.cuts : []), ...at], arrange: (/** @type {[number, any][]} */ parts) => lay(parts.map(([i, piece]) => (
    at.includes(i) ? [i, <React.Fragment key={'in' + i}><span className="para-in" />{piece}</React.Fragment>] : [i, piece]))) };
}

/**
 * Quotation marks that close or open one inside the other, with the stop before them: a row never breaks between them.
 */
const PAIR = /([.,;:!?…)]*[’”](?: [’”])+|[“‘](?: [“‘])+)/;
/** Hebrew or Greek in a run of words, its spaces and stops with it. */
const ORIGINAL = /([\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff]+(?:[^\w\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff]{1,3}[\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff]+)*)/;
/** The key of one verse, or of several, a space between. */
const VERSES = /^(?:bible:[^: ]+:\d+:\d+(?::\S+)?(?: |$))+$/;
/**
 * Words with such marks kept together, and Hebrew or Greek in its own tongue; the characters are the same. `place`: the
 * keys of the verses they are from ("bible:john:3:16"), a space between: with it a tap on a Hebrew or Greek word opens
 * its card
 * (SelectionToolbar
 * onWord). A row that is one button gives none. No `dir`: a paragraph with dir="auto" would then stand its Hebrew on
 * the left.
 * @param {string} text @param {string} [place] @param {number} [at] where in its verse a mark's words begin
 */
export const quotesKept = (text, place, at) => (!ORIGINAL.test(text) ? nowrap(text, PAIR) : text.split(ORIGINAL).map((t, i) => (i % 2
  ? <span key={i} {...(VERSES.test(place || '') && { 'data-ow': place, 'data-at': at, role: 'button', tabIndex: 0 })} {...(t < '\u0590' || t > '\u0600' ? { lang: 'el' } : { lang: 'he' })}>{t}</span>
  : <React.Fragment key={i}>{nowrap(t, PAIR)}</React.Fragment>)));

/** In large type too a verse's number stays with its first word. Six letters fit beside it at 300 % on 360 px; a longer one may go under it. @param {string} text */
export const numHeld = (text) => (/^\s*[“‘]*[^\s—]{1,6}[,;:.!?]?(?:[\s—]|$)/.test(text) ? ' is-held' : '');

/**
 * The one Hebrew word the letters and studies quote, from Zechariah 6:11: the note it stands in says so. @param
 * {string} note
 */
export const verseNamed = (note) => (/Zechariah 6:11, the original Hebrew word/.test(note) ? 'bible:zechariah:6:11' : '');

/**
 * The same in a verse that takes marks: its lines (or none), with a cut on each side of such a pair, whose pieces go
 * into one span.
 * @param {ReturnType<typeof linesFrom>} lines @param {string} text
 */
export function linesKept(lines, text) {
  const pairs = [...text.matchAll(new RegExp(PAIR, 'g'))].map((m) => [m.index, m.index + m[0].length]);
  if (!pairs.length) return lines;
  const lay = lines ? lines.arrange : (/** @type {[number, any][]} */ parts) => parts.map((p) => p[1]);
  return { ...lines, cuts: [...(lines ? lines.cuts : []), ...pairs.flat()], arrange: (/** @type {[number, any][]} */ parts) => lay(parts.flatMap((part, i) => {
    const pair = pairs.find(([from, to]) => part[0] >= from && part[0] < to);
    return !pair ? [part] : part[0] > pair[0] ? [] : [[part[0], <span key={'q' + part[0]} className="ui-nowrap">{parts.slice(i).filter((p) => p[0] < pair[1]).map((p) => p[1])}</span>]];
  })) };
}
