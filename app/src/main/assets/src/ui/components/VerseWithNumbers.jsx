/* ═══════════════════════════════════════════════════════════════════════
   VerseWithNumbers — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { splitIntoVerses } from '../../utils/scripture-parse.js';

export function VerseWithNumbers({ text, refStr }) {
  const segments = splitIntoVerses(text, refStr);
  if (!segments) {
    // Single-verse ref — strip ALL Unicode superscript digits so a data
    // regression (stray ¹ ² ³ in the middle of verse text) never renders
    // as a plain white character.
    const cleaned = (text || "").replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, "");
    return <span>{cleaned}</span>;
  }
  return (
    <span>
      {segments.map((seg, i) => (
        <span key={i}>
          <sup className="verse-sup">{seg.vNum}</sup>
          {seg.text.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, '')}
          {i < segments.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}
