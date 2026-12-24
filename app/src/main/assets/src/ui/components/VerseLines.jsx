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
   verse (verse-tap.js). A speaker's name inside a verse (the HNV's Song of Solomon) has no number after it.

   The KJV marks no lines, and its text here lacks the titles its Psalms are printed with: its file holds those, and the
   page sets one above verse 1 (titleOf), outside every verse, so no mark moves.

   A line that would begin inside a word (words changed since the file was made) leaves its verse a paragraph.
   ═══════════════════════════════════════════════════════════════════════ */

const FILES = /** @type {Record<string, string>} */ ({
  nkjv: 'lines-nkjv.json', rnkjv: 'lines-nkjv.json', web: 'lines-web.json', hnv: 'lines-hnv.json',
  asv: 'lines-asv.json', bsb: 'lines-bsb.json', net: 'lines-net.json', kjv: 'lines-kjv.json', rkjv: 'lines-kjv.json',
});
/** @typedef {{ books: Record<string, string[]>, restored?: Record<string, string[]>, titles?: Record<string, string[]> }} LinesFile */
/** @type {Map<string, LinesFile>} */ const files = new Map();
/** @type {Map<string, Promise<void>>} */ const asked = new Map();
/** @type {Map<string, Map<number, any>>} */ let chapters = new Map();

/** Asks for an edition's lines, ahead of its text (_entry-d.js). One that failed is asked for again. @param {string} edition */
export function wantLines(edition) {
  const file = FILES[edition];
  if (!file || asked.has(file)) return;
  asked.set(file, fetch(file).then((r) => { if (!r.ok || r.redirected) throw new Error('HTTP ' + r.status); return r.json(); })
    .then((json) => { files.set(file, json); chapters = new Map(); })
    .catch(() => { asked.delete(file); }));
}

/** A chapter's verses that have lines: verse -> its code. @param {string | undefined} chapter @param {Map<number, any>} into */
function read(chapter, into) {
  for (const v of chapter ? chapter.split(';') : []) into.set(parseInt(v, 10), v.replace(/^\d+/, ''));
  return into;
}

/** @param {string} edition @param {string} bookId @param {number} chapter @returns {Map<number, any> | null} */
function chapterLines(edition, bookId, chapter) {
  const file = files.get(FILES[edition]);
  if (!file) return null;
  const key = edition + '|' + bookId + '|' + chapter;
  let verses = chapters.get(key);
  if (!verses) {
    verses = read((file.books[bookId] || [])[chapter - 1], new Map());
    if (edition === 'rnkjv' && file.restored) read((file.restored[bookId] || [])[chapter - 1], verses);
    if (file.titles) verses.set(0, (file.titles[bookId] || [])[chapter - 1]);
    chapters.set(key, verses);
  }
  return verses;
}

/**
 * The lines of the chapter on the page, as they were when it was drawn: lines that come later wait for the next chapter,
 * or the verse being read would slide off the screen (1,400 px in the middle of Psalm 119).
 * @param {string} edition @param {string} bookId @param {number} chapter
 */
export function useChapterLines(edition, bookId, chapter) {
  React.useEffect(() => wantLines(edition), [edition, bookId, chapter]);
  return React.useMemo(() => chapterLines(edition, bookId, chapter), [edition, bookId, chapter]);
}

/**
 * A verse's lines, or null for a paragraph: `cuts` where one begins, `arrange` for HighlightableText. The same object
 * while the verse has the same words, so a verse is drawn again only when its marks change.
 * @param {Map<number, any> | null} verses @param {number} n @param {string} text
 * @returns {{ cuts: number[], arrange: (parts: [number, any][]) => any, gap: boolean, title: boolean } | null}
 */
export function linesOf(verses, n, text) {
  const had = verses && verses.get(n);
  if (!verses || !had) return null;
  if (had.text === text) return had.lines;
  const code = typeof had === 'string' ? had : had.code;
  const lines = linesFrom(code, n, text);
  verses.set(n, { code, text, lines });
  return lines;
}

/** The title that stands above verse 1 and is no part of it (the KJV's Psalms), or ''. @param {Map<number, any> | null} verses */
export const titleOf = (verses) => (verses && verses.get(0)) || '';

/** @param {string} code "TA18A29" (tools/gen-verse-lines.mjs) @param {number} n @param {string} text */
export function linesFrom(code, n, text) {
  /** @type {Map<number, { kind: string, gap: boolean, after: string }>} */ const at = new Map();
  /** @type {Set<number>} the spaces lines are parted by */ const spaces = new Set();
  let i = 0, before = '';
  for (const [, gap, kind, d] of code.matchAll(/(\+?)([TPABC])(\d*)/g)) {
    i += Number(d || 0);
    if (i && !(i < text.length && /[\s—–]/.test(text[i - 1]))) return null;
    if (i && /\s/.test(text[i - 1])) spaces.add(i - 1);
    at.set(i, { kind, gap: !!gap, after: before });
    before = kind;
  }
  const first = at.get(0);
  if (!first) return null;
  /** @param {[number, any][]} parts the verse's pieces, each with its place: a piece starts at every cut */
  const arrange = (parts) => {
    const out = [];
    let space = null, numbered = first.kind !== 'T';
    for (let k = 0; k < parts.length;) {
      const start = parts[k][0], line = at.get(start), inside = [];
      if (!line) { space = parts[k++][1]; continue; }
      do inside.push(parts[k++][1]); while (k < parts.length && !at.has(parts[k][0]) && !spaces.has(parts[k][0]));
      const { kind, gap, after } = line, box = kind === 'T' ? 'verse-title' : kind === 'P' ? 'verse-prose' : '';
      out.push(<span key={'l' + start} className={'vl vl-' + kind.toLowerCase() + (start ? ' vl-next' : '')}>{space}</span>);
      space = null;
      if (gap && start && after !== 'T') out.push(<span key={'g' + start} className="vl-gap" aria-hidden="true" />);
      if (after === 'T' && !numbered) {
        numbered = true;
        out.push(<span key="n" className="verse-num-at" data-n={n} aria-hidden="true" />);
      }
      if (box) out.push(<span key={'w' + start} className={box} role="presentation">{inside}</span>); else out.push(...inside);
    }
    return out;
  };
  return { cuts: [...at.keys(), ...spaces], arrange, gap: first.gap, title: first.kind === 'T' && at.size > 1 };
}
