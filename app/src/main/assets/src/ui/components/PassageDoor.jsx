/* ═══════════════════════════════════════════════════════════════════════
   PassageDoor — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The way to a highlight, a note or Copy for a reader without a finger: one button after a reading page's bar, seen only
   while the keyboard is on it, as a "skip to" link is. It chooses the first verse on the glass and raises the selection
   toolbar, whose first row goes on from there (utils/passage-pick.js). It stands over the pages, not in one, so taking
   focus never scrolls the page back to its top.
   ═══════════════════════════════════════════════════════════════════════ */

import { openPassage } from '../../utils/passage-pick.js';

/** @param {{ kind: string }} props the place's kind (utils/reading-order.js) */
export function PassageDoor({ kind }) {
  return (
    <button type="button" className="passage-door ui-btn" onClick={() => { openPassage(); }}>
      Highlight, note or copy {kind === 'bible' ? 'a verse' : 'a passage'}
    </button>
  );
}
