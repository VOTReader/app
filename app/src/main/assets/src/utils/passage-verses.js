/* A passage put into the journal keeps its words and, since 2026-12-27, where each verse begins in them (`begins`): they
   are the words of the Bible read that day, and another read later has others. One from before has only its words, the
   NKJV's; the Bible knows where its verses begin: the words are laid over the chapter's, letter for letter and blind to
   spaces (a drag over two verses holds a line break between them, a pick by number a space). */

/** @typedef {{ n: number | null, text: string }} VersePiece */

const bare = (/** @type {any} */ s) => String(s || '').replace(/\s+/g, '');

/** Where each verse begins in the words of several, counted in letters without the spaces. @param {string} text
 *  @param {{ n: number, text: string }[]} verses @returns {[number | null, number][] | undefined} */
export function verseBegins(text, verses) {
  const pieces = versePieces(text, verses);
  let at = 0;
  return pieces.length < 2 ? undefined : pieces.map((p) => { const from = at; at += bare(p.text).length; return [p.n, from]; });
}

/**
 * The words of a passage, parted where a verse begins. Words that are not these verses' words (another edition's, or
 * one verse alone) come back in one piece without a number; a passage begun in mid-verse has none on its first piece.
 * @param {string} text
 * @param {{ n: number, text: string }[] | null | undefined} verses  the chapter's, from the passage's first verse on
 * @param {[number | null, number][]} [kept]  the passage's own `begins`
 * @returns {VersePiece[]}
 */
export function versePieces(text, verses, kept) {
  const words = String(text || '').replace(/\s+/g, ' ').trim();
  /** @type {VersePiece[]} */ const whole = [{ n: null, text: words }];
  let chapter = '';
  /** @type {Map<number, number | null>} */ const begins = new Map((kept || []).map(([n, from]) => [from, n]));
  if (!kept) for (const v of verses || []) { begins.set(chapter.length, v.n); chapter += bare(v.text); }
  let at = kept ? 0 : words ? chapter.indexOf(bare(words)) : -1;
  if (at < 0) return whole;
  /** @type {VersePiece[]} */ const pieces = [];
  for (const word of words.split(' ')) {
    const n = begins.get(at);
    if (n !== undefined || !pieces.length) pieces.push({ n: n === undefined ? null : n, text: word });
    else pieces[pieces.length - 1].text += ' ' + word;
    at += word.length;
  }
  return pieces.length > 1 ? pieces : whole;
}
