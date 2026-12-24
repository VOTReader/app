/* A passage put into the journal keeps its words and its place, not where each verse begins. The Bible knows that:
   the words are laid over the chapter's verses, letter for letter and blind to spaces (a drag over two verses holds a
   line break between them, a pick by number a space). Nothing is stored, so a passage from any earlier version reads
   the same way. */

/** @typedef {{ n: number | null, text: string }} VersePiece */

const bare = (/** @type {any} */ s) => String(s || '').replace(/\s+/g, '');

/**
 * The words of a passage, parted where a verse begins. Words that are not these verses' words (another edition's, or
 * one verse alone) come back in one piece without a number; a passage begun in mid-verse has none on its first piece.
 * @param {string} text
 * @param {{ n: number, text: string }[] | null | undefined} verses  the chapter's, from the passage's first verse on
 * @returns {VersePiece[]}
 */
export function versePieces(text, verses) {
  const words = String(text || '').replace(/\s+/g, ' ').trim();
  /** @type {VersePiece[]} */ const whole = [{ n: null, text: words }];
  let chapter = '';
  /** @type {Map<number, number>} */ const begins = new Map();
  for (const v of verses || []) { begins.set(chapter.length, v.n); chapter += bare(v.text); }
  let at = words ? chapter.indexOf(bare(words)) : -1;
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
