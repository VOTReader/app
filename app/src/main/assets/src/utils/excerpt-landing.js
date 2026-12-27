/* ═══════════════════════════════════════════════════════════════════════
   excerpt-landing — which block of a unit a search excerpt belongs to
   ═══════════════════════════════════════════════════════════════════════
   Pure helper shared by LetterView and WtlbEntryView (the two consumers of
   the `{type:'excerpt'}` anchor a search hit produces, use-search.js).

   The engine cuts the excerpt (snippet.js matchExcerpt) as a fixed run of
   characters from the FIRST occurrence that still fits every query term, so
   it can open with the tail of the block BEFORE the one the words sit in:
   "The Passover. For as it is written in The Law, a" for a search of
   "written in The Law". Matching the head alone (40 chars, then 24, then 12)
   landed that excerpt on the block holding "The Passover" — the wrong block,
   and the voice seeked to it (read-along find, 2026-09-22).

   So at every length the HEAD is tried and then the TAIL, longer runs before
   shorter ones: a 24-char tail beats a 12-char head. Both sides are cut in
   the index's whitespace domain (the caller squashes its block texts the
   way the index flattened them). The offset reported is where the matched
   run starts in the block's squashed text — the clause the read-along
   seeks to.

   ONE SENTENCE OF TWO (search benchmark, 2026-10-05). An excerpt that starts
   at the matched word can run on into the NEXT block ("multitudes be divided!
   Behold, they have divided"): neither 40-char end fits one block, and the
   24-char tail landed on the block after the sentence meant. Given the words
   the card marked, such an excerpt is split at its sentence ends and the
   piece holding most of them lands it, before the shorter heads and tails.

   THE PAIR IT STRADDLES (search sr11, 2026-10-15). A run from a heading into
   the next block's date line ("Men - Section One 8/19/10 From The Lord, Our
   God") has no sentence end to split at, and its 24-char tail is a date line
   the topic opens with too: the tail landed 141 blocks above the heading. An
   excerpt that ends one block and starts the next lands on that pair first,
   on the side holding more of the marked words: before its 40-char tail too
   ("fire! My son, even now there are many wolves" for "lake of fire", 12-27).
   ═══════════════════════════════════════════════════════════════════════ */

/** The lengths tried, longest first — the same ladder the consumers used. */
const LENGTHS = [40, 24, 12];

/** A piece or a marked word as its words: any case, accents folded the way the index folds them (tokenize.js),
 *  either apostrophe inside a word, punctuation and quote marks a space (sweep W33: "word." and a straight
 *  "god's" against the text's God’s used to count nothing). */
function wordsOf(/** @type {string} */ s) {
  let t = String(s).toLowerCase();
  if (/[^ -~]/.test(t)) t = t.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return t.replace(/[‘’]/g, "'").split(/[^a-z0-9']+/)
    .map((w) => w.replace(/^'+|'+$/g, '')).filter(Boolean).join(' ');
}

/** How many of `terms` a piece of text holds (whole words, any case). */
export function termsIn(/** @type {string} */ piece, /** @type {string[]} */ terms) {
  const p = ' ' + wordsOf(piece) + ' ';
  return terms.filter((t) => {
    const w = t ? wordsOf(t) : '';
    return w && p.indexOf(' ' + w + ' ') >= 0;
  }).length;
}

/**
 * The block the excerpt's head piece ENDS and the next block (headings, '', skipped) its rest STARTS.
 * @param {string} ex
 * @param {string[]} texts
 * @returns {{ i: number, j: number, a: string, b: string } | null}
 */
function straddle(ex, texts) {
  for (let p = ex.indexOf(' '); p > 0 && p < ex.length - 1; p = ex.indexOf(' ', p + 1)) {
    const a = ex.slice(0, p);
    const b = ex.slice(p + 1);
    for (let i = 0; i < texts.length; i++) {
      if (!texts[i] || !texts[i].endsWith(a)) continue;
      let j = i + 1;
      while (j < texts.length && !texts[j]) j++;
      if (j < texts.length && texts[j].startsWith(b)) return { i, j, a, b };
    }
  }
  return null;
}

/**
 * @param {string} excerpt  the anchor's text, already squashed
 * @param {string[]} texts  the unit's block texts, squashed the same way
 *   (a block that cannot be landed on — a heading — is an empty string)
 * @param {string[]} [terms]  the words the result card marked (the anchor's find.terms)
 * @returns {{ index: number, off: number }}  -1 / -1 when nothing holds it
 */
export function excerptLanding(excerpt, texts, terms) {
  const ex = String(excerpt || '');
  const words = terms && terms.length ? terms : null;
  const find = (/** @type {string} */ probe) => {
    for (let i = 0; probe && i < texts.length; i++) {
      const off = texts[i] ? texts[i].indexOf(probe) : -1;
      if (off >= 0) return { index: i, off };
    }
    return null;
  };
  let more = 0;   // which of the two blocks it runs across says more of the words: under 0 the first
  /** @type {ReturnType<typeof straddle>} */
  let pair = null;
  for (const len of LENGTHS) {
    if (len === LENGTHS[1] && words) {
      // Neither 40-char end sits in one block: the two blocks it runs across, when the words pick a side.
      if (pair && more > 0) return { index: pair.j, off: 0 };
      // Else the sentence of the excerpt holding most of the marked words.
      const pieces = ex.split(/(?<=[.!?]["”’)]?)\s+/);
      if (pieces.length > 1) {
        const best = pieces.filter((x) => x.length >= LENGTHS[2]).map((x) => ({ x, n: termsIn(x, words) })).sort((a, b) => b.n - a.n || b.x.length - a.x.length)[0];
        const at = best && best.n > 0 ? find(best.x) || find(best.x.replace(/\.$/, '')) : null;   // the index ends a prophecy's name with a stop
        if (at) return at;
      }
    }
    const head = find(ex.slice(0, len));
    if (head) return head;
    if (len === LENGTHS[0] && words) {
      pair = straddle(ex, texts);
      if (pair) more = termsIn(pair.b, words) - termsIn(pair.a, words);
      if (pair && more < 0) return { index: pair.i, off: texts[pair.i].length - pair.a.length };
    }
    const tail = ex.length > len ? find(ex.slice(-len)) : null;
    if (tail) return tail;
  }
  return { index: -1, off: -1 };
}
