/* ═══════════════════════════════════════════════════════════════════════
   ProphecyExpandToggle — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Expand / Collapse every prophecy card of the letter. POL1 (UI pass rule:
   nothing floats over a reader): it was a position:fixed FAB portaled to
   <body> (.mode-toggle-wrap); it is now a worded gold button in the page,
   just above the letter's first prophecy group (LetterView), like the
   study-notes switch under a chapter title. `lead` stands at the row's
   left: how many prophecies there are, which opens their list. */

import { IconFrame } from './UiIcon.jsx';

/** @param {{ allExpanded: boolean, onToggle: (expand: boolean) => void, lead?: any }} props */
export function ProphecyExpandToggle({ allExpanded, onToggle, lead = null }) {
  return (
    <div className="prophecy-expand-row">
      {lead}
      <button type="button" className="ui-link prophecy-expand-btn" aria-expanded={allExpanded} onClick={() => onToggle(!allExpanded)}>
        <IconFrame w="1.8">
          <polyline points={allExpanded ? '6 15 12 9 18 15' : '6 9 12 15 18 9'} />
        </IconFrame>
        {allExpanded ? "Collapse all cards" : "Expand all cards"}
      </button>
    </div>
  );
}
