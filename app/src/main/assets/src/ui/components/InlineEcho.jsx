/* ═══════════════════════════════════════════════════════════════════════
   InlineEcho — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { scrollBehavior } from '../../utils/reduced-motion.js';
import { parseRefRanges } from '../../utils/scripture-parse.js';

export function InlineEcho({ scriptures, votNotes }) {
  if (!scriptures.length && !votNotes.length) return null;
  const scrollToRef = (/** @type {any} */ e, /** @type {string} */ ref) => {
    const ranges = parseRefRanges(ref);
    const col = e.currentTarget.closest('.screen-scroll');   // this page's own verse: its neighbours have the same numbers
    if (ranges.length > 0 && col) {
      const target = col.querySelector('#v-' + ranges[0].end);
      if (target) target.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
    }
  };
  return (
    <div className="inline-echo">
      {scriptures.map((s, i) => (
        <button key={`es${i}`} className="inline-echo-pill" onClick={(e) => scrollToRef(e, s.ref)} title={`See note at ${s.ref}`}>
          <span className="echo-arrow">{"↑"}</span>
          <span>{s.ref}</span>
        </button>
      ))}
      {votNotes.map((n, i) => (
        <button key={`ev${i}`} className="inline-echo-pill" onClick={(e) => scrollToRef(e, n.ref)} title={`See note at ${n.ref}`}>
          <span className="echo-arrow">{"↑"}</span>
          <span>{n.ref}{votNoteVolLabel(n) ? " · " + votNoteVolLabel(n) : ""}</span>
        </button>
      ))}
    </div>
  );
}
