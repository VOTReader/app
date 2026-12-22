/* ═══════════════════════════════════════════════════════════════════════
   InlineEcho — Cluster D (esbuild bundle-d.js)
   A study note can belong to several verses ("5:22, 29, 30"): it stands after the first, and each of the others ends
   with this link up to it (Settings > Reading > Links back to a study note).
   ═══════════════════════════════════════════════════════════════════════ */

import { scrollBehavior } from '../../utils/reduced-motion.js';
import { lastVerseOfFirstRange } from '../../utils/scripture-parse.js';

export function InlineEcho({ scriptures, votNotes }) {
  if (!scriptures.length && !votNotes.length) return null;
  const goTo = (/** @type {any} */ e, /** @type {number | null} */ verse) => {
    const col = e.currentTarget.closest('.screen-scroll');   // this page's own verse: its neighbours have the same numbers
    const target = col && verse != null ? col.querySelector('#v-' + verse) : null;
    if (target) target.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
  };
  const pill = (/** @type {string} */ key, /** @type {string} */ ref, /** @type {string} */ from) => {
    const verse = lastVerseOfFirstRange(ref);
    return (
      <button key={key} type="button" className="inline-echo-pill" onClick={(e) => goTo(e, verse)}>
        <span className="echo-arrow" aria-hidden="true">{"↑"}</span>
        <span>{'Note at verse ' + verse + (from ? ' · ' + from : '')}</span>
      </button>
    );
  };
  return (
    <div className="inline-echo">
      {scriptures.map((s, i) => pill(`es${i}`, s.ref, ''))}
      {votNotes.map((n, i) => pill(`ev${i}`, n.ref, votNoteVolLabel(n)))}
    </div>
  );
}
