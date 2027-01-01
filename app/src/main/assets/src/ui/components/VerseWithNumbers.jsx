/* ═══════════════════════════════════════════════════════════════════════
   VerseWithNumbers — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { splitIntoVerses } from '../../utils/scripture-parse.js';
import { numHeld, quotesKept, verseNamed } from './VerseLines.jsx';

// Strip ALL Unicode superscript digits so a data regression (stray ¹ ² ³ in the middle of verse text) never renders as a
// plain white character.
const words = (/** @type {string} */ text, /** @type {string | undefined} */ place) => quotesKept(text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, ''), place);

/** @param {{ text: string, refStr: string, place?: string }} props  place: the keys of the verses (quotesKept) */
export function VerseWithNumbers({ text, refStr, place = verseNamed(text) }) {
  const segments = splitIntoVerses(text, refStr);
  if (!segments) {
    return <span>{words(text || '', place)}</span>;   // a single-verse ref
  }
  return (
    <span>
      {segments.map((seg, i) => (
        <span key={i}>
          <sup className={'verse-sup' + numHeld(seg.text)}>{seg.vNum}</sup>
          {words(seg.text, place)}
          {i < segments.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}
