/* ═══════════════════════════════════════════════════════════════════════
   VerseWithNumbers — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { splitIntoVerses } from '../../utils/scripture-parse.js';
import { quotesKept } from './VerseLines.jsx';

// Strip ALL Unicode superscript digits so a data regression (stray ¹ ² ³ in the middle of verse text) never renders as a
// plain white character.
const words = (/** @type {string} */ text) => quotesKept(text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, ''));

export function VerseWithNumbers({ text, refStr }) {
  const segments = splitIntoVerses(text, refStr);
  if (!segments) {
    return <span>{words(text || '')}</span>;   // a single-verse ref
  }
  return (
    <span>
      {segments.map((seg, i) => (
        <span key={i}>
          <sup className="verse-sup">{seg.vNum}</sup>
          {words(seg.text)}
          {i < segments.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}
