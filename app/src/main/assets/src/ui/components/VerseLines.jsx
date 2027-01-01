/* ═══════════════════════════════════════════════════════════════════════
   VerseLines — a poem's verses in the lines their publisher prints (2026-12-24)
   ═══════════════════════════════════════════════════════════════════════
   The Psalms, the prophets and the songs in the history books stood as paragraphs. Where each line begins in a verse's own
   string is in lines-<edition>.json (tools/gen-verse-lines.mjs), read beside the Bible's text and kept offline with it.

   LAYOUT ONLY. The verse stays one [data-hl-key] with the same characters, so every mark, note, link, copy, search hit and
   lit word counts as before; the lines are inline too, so a drag over them chooses, and a screen reader reads, one run of
   words. `arrange` puts a span before a line, with the space that parts it from the line above: its ::after is the break,
   and pulls the new line out of the hanging room every wrapped row has (app.css .vl). A Psalm's title and words that run on as prose are a box of their own;
   the number stands at the first line after a title that opens the verse, in an empty span too: a tap on it is a tap on the
   verse (verse-tap.js). Who speaks (the HNV's Song of Solomon) stands above his line, drawn by app.css .verse-said: no letter of
   it is in the verse.

   The KJV marks no lines, and its text here lacks the titles its Psalms are printed with (the Reina-Valera's too): its file holds those, and the
   page sets one above verse 1 (titleOf), outside every verse, so no mark moves. It, the Geneva, Young, Rotherham and the Reina-Valera have
   no lines but what stands on a row of its own (tools/bible-rows.tsv): a title, a letter of Psalm 119, the note at the end of a letter.
   Under or over it the verse runs on, lines asked for or not.

   The LSV's own mark for a line's end, "||", is in its verses: where the lines are drawn it goes into the break, unseen.

   A line that would begin inside a word (words changed since the file was made) leaves its verse a paragraph.

   ONLY WHERE THE READER ASKS FOR IT (Settings > Reading > Poetry in lines; Corbin, 2026-12-25: "The psalms are definitely
   looking weird lol, they weren't like that before"). On a phone nearly every printed line is a word or two too long, and
   the leftovers hung in the middle of the page. Without it a verse runs on as it always did, and only a Psalm's title, and
   who speaks, keep a row of their own (`poem` false).

   The same file says where the chapter's paragraphs begin (startsOf), for Settings > Reading > Verses in paragraphs: BibleChapterView
   draws one block for each, its verses inline in it. There a verse that begins as prose and goes on as a poem runs on too, and the lines
   of the poem are boxes in it (`on`): a block of its own would have torn it from the words before it.
   ═══════════════════════════════════════════════════════════════════════ */

import { keepReadersLine } from '../../utils/keep-line.js';
import { hearAll, HAND_DOWN } from '../../utils/reader-hand.js';
import { nowrap } from './UiParts.jsx';
import { baseOf } from '../../data/translations.js';

/** An edition's file: one written over another reads that one's. @param {string} edition */
const fileOf = (edition) => (edition ? `lines-${baseOf(edition) || edition}.json` : '');
/** @typedef {Record<string, string[]>} Chapters @typedef {{ books: Chapters, paras?: Chapters, restored?: Chapters, restoredParas?: Chapters, titles?: Chapters }} LinesFile */
/** @type {Map<string, LinesFile>} */ const files = new Map();
/** @type {Map<string, Promise<void>>} */ const asked = new Map();
/** @type {Map<string, Map<number, any>>} */ let chapters = new Map();

/**
 * Asks for an edition's lines, ahead of its text (_entry-d.js). One that failed is asked for again.
 * @param {string} edition @returns {Promise<void>} settles when they are here, or could not be had
 */
export function wantLines(edition) {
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

/** How long a text that is here waits for its lines before it is drawn (ms): on a phone they come 50 to 200 after it. */
const WAIT = 400;
/** @param {string} edition @returns {Promise<void>} its lines are here, or could not be had, or have had their time */
export const linesBeside = (edition) => (files.has(fileOf(edition)) ? Promise.resolve()
  : Promise.race([wantLines(edition), new Promise((r) => { setTimeout(r, WAIT); })]));

/**
 * The Bible's text is drawn once its lines are here too: a phone runs the text first, however early they came. Both ways a
 * chapter comes to be drawn wait: a link's, on the loader's promise, and that of the app opened at its last page, on the
 * corpus's own word that it is loaded (index.html __makeLazyLoader).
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

/** A chapter's verses that have lines: verse -> its code. @param {string | undefined} chapter @param {Map<number, any>} into */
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
 * The lines of the chapter on the page. They are here before it is drawn (linesBeside), but for a bad line or a slow phone.
 * Those that come later are laid at once where nobody is reading yet, and else when the page is out of his sight (the app
 * left, the page turned): never under his eyes, 1,400 px in the middle of Psalm 119. His line keeps its place.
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
 * Where the chapter's paragraphs begin: a verse that does not run on from the one before it `begins` '' a paragraph or 'v' a line of its own
 * (a poem's verse, a list's row), and one may begin `inside` a verse. That verse 1 begins one is understood. Null while its file is not here, or where it tells none: each verse stands by itself.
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
 * while the verse has the same words, so a verse is drawn again only when its marks change.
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

/** The title that stands above verse 1 and is no part of it (the KJV's and the RVR's Psalms), or ''. @param {Map<number, any> | null} verses */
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
 * A verse with a paragraph's space at each of `places` in it; one whose lines are drawn has it from them.
 * @param {ReturnType<typeof linesFrom>} lines @param {number[]} places @param {string} text @returns {ReturnType<typeof linesFrom>}
 */
export function partedAt(lines, places, text) {
  const at = places.filter((i) => i < text.length && /[\s—–]/.test(text[i - 1]));
  if (!at.length || (lines && !lines.run)) return lines;
  const lay = lines ? lines.arrange : (/** @type {[number, any][]} */ parts) => parts.map((p) => p[1]);
  return { gap: false, title: false, run: true, on: false, ...lines, cuts: [...(lines ? lines.cuts : []), ...at], arrange: (/** @type {[number, any][]} */ parts) => lay(parts.map(([i, piece]) => (
    at.includes(i) ? [i, <React.Fragment key={'in' + i}><span className="para-in" />{piece}</React.Fragment>] : [i, piece]))) };
}

/** Quotation marks that close or open one inside the other ("’ ”"), and the stop before them: a row never begins or ends between them. */
const PAIR = /([.,;:!?…)]*[’”](?: [’”])+|[“‘](?: [“‘])+)/;
/** Hebrew or Greek in a run of words, its spaces and stops with it. */
const ORIGINAL = /([\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff]+(?:[^\w\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff]{1,3}[\u0370-\u03ff\u1f00-\u1fff\u0590-\u05ff]+)*)/;
/** The key of one verse, or of several, a space between. */
const VERSES = /^(?:bible:[^: ]+:\d+:\d+(?::\S+)?(?: |$))+$/;
/**
 * Words with such marks kept together, and Hebrew or Greek in its own tongue: the same characters, so they copy and are found as they
 * stand. `place`: the keys of the verses they are from ("bible:john:3:16"), a space between; a letter's keys do nothing. With it a tap on
 * a word of the Hebrew or Greek opens its card, on every surface alike (SelectionToolbar.jsx onWord). A row that is one button gives none:
 * its tap opens the row. No `dir`: a paragraph with dir="auto" would not count it, and stand its Hebrew on the left.
 * @param {string} text @param {string} [place] @param {number} [at] where in its verse a mark's words begin
 */
export const quotesKept = (text, place, at) => (!ORIGINAL.test(text) ? nowrap(text, PAIR) : text.split(ORIGINAL).map((t, i) => (i % 2
  ? <span key={i} {...(VERSES.test(place || '') && { 'data-ow': place, 'data-at': at, role: 'button', tabIndex: 0 })} {...(t < '\u0590' || t > '\u0600' ? { lang: 'el' } : { lang: 'he' })}>{t}</span>
  : <React.Fragment key={i}>{nowrap(t, PAIR)}</React.Fragment>)));

/** The verse of the one Hebrew word the letters and studies quote (the name in Zechariah 6:11): the note it stands in says it. @param {string} note */
export const verseNamed = (note) => (/Zechariah 6:11, the original Hebrew word/.test(note) ? 'bible:zechariah:6:11' : '');

/**
 * The same in a verse that takes marks: a verse's lines (or none) with a cut on each side of such a pair, whose pieces go into one span.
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
