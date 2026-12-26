/**
 * A study's block as a mark records its words (renderer/anchor-view.js chromeAwareView, without a page to draw it on): the numbers of
 * the notes are no words but count in the places, and a line of a poem and an empty line begin with a line's end that does not.
 */
import { segmentsDomPieces } from '../app/src/main/assets/src/utils/segment-dom-text.js';

/** @param {any} b @returns {{ text: string, at: number[] } | null} null: a block without words to mark */
export function viewOf(b) {
  const lines = b.lines || (b.segments ? [b.segments] : null);
  if (!lines || b.type === 'heading') return null;
  let text = '', off = 0;
  /** @type {number[]} */ const at = [];
  const seam = () => { if (text) { text += '\n'; at.push(off); } };
  lines.forEach((/** @type {any[]} */ line, /** @type {number} */ l) => {
    if (l) seam();
    for (const p of segmentsDomPieces(line)) {
      if (p.seam) { if (!b.lines) seam(); continue; }
      if (!p.fn) for (let k = 0; k < p.text.length; k++) { text += p.text[k]; at.push(off + k); }
      off += p.text.length;
    }
  });
  return { text, at };
}
