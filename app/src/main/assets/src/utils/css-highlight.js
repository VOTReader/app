/* ═══════════════════════════════════════════════════════════════════════
   css-highlight — is the CSS Custom Highlight API here? (compat-floor-n2)
   ═══════════════════════════════════════════════════════════════════════
   The read-along wash, Follow the voice, find-in-page marks and the landing
   mark paint through CSS.highlights + new Highlight(range): Chrome 105+,
   Safari 17.2+. The build's floor is older (chrome108 is in, but iOS 16.4 is
   not), so every painter checks first and does nothing without it, and
   Settings does not offer read-along rows that could do nothing.
   One definition, so the painters and the Settings gate cannot disagree.

   HOW FAR A HIGHLIGHT'S COLOURS REACH (2026-12-23). app.css gives them to the
   root alone, and the elements inside take them from it: Chrome 134 and later.
   Asked once, before the first mark is painted: an engine that does not pass
   them down gets `hl-each` on the root, and app.css puts them on every element. */

import { sharedState } from './shared-state.js';

/** app.css's :root::highlight(vot-find) colour, as an element inside the root reports it where it is passed down. */
const PASSED_DOWN = 'rgb(235, 201, 111)';
const _st = sharedState('css-highlight', () => ({ asked: false }));   // bundles b and d each carry this module
function askReach() {
  if (_st.asked || typeof document === 'undefined') return;
  _st.asked = true;
  let down = false;
  // the head: inside the root, outside <body>, whose light look has colours of its own
  try { down = getComputedStyle(document.head, '::highlight(vot-find)').color === PASSED_DOWN; } catch (_e) { /* cannot say: every element */ }
  if (!down) document.documentElement.classList.add('hl-each');
}

/** @returns {boolean} CSS.highlights and the Highlight constructor are both present. */
export function canHighlight() {
  const can = typeof CSS !== 'undefined' && !!(/** @type {any} */ (CSS).highlights)
    && typeof (/** @type {any} */ (globalThis).Highlight) === 'function';
  if (can) askReach();
  return can;
}
