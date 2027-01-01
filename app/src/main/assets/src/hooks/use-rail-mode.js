/* ═══════════════════════════════════════════════════════════════════════
   useRailMode — "is there a real right-hand gutter to dock a panel in?"
   ═══════════════════════════════════════════════════════════════════════
   Bundled into bundle-b via _entry-b.js.

   The desktop companion rail (Sol review #4, adjudicated the highest-value
   desktop item): on a wide viewport the note card (and What's New) docks
   into the empty gutter BESIDE the reading column instead of opening as a
   bottom sheet 1,000+ px below the tapped marker. This hook is the ONE
   switch both the JSX semantics and the CSS key off:

     - JSX (NoteCard, WhatsNewSheet): rail mode is NOT a modal —
       role="complementary" instead of dialog, no aria-modal, no backdrop,
       and the focus trap stays OFF (the reader keeps reading; trapping
       focus in a persistent side panel is an a11y bug, not a feature).
     - CSS (.note-card.rail, .fn-sheet.rail): docked fixed panel in the right gutter.

   THRESHOLD: 1420px CSS. The column is 860px there, so the gutter is
   (1420 − 860)/2 = 280px, the narrowest a footnote panel reads comfortably;
   it is never narrower above (280px again where the column widens to 1040,
   at 1600). So the usual laptops (1440, 1536) have the note beside the
   words; the owner's (≈2048 CSS px) gets a ~420px rail. KEEP IN SYNC with
   the `@media (min-width: 1420px)` blocks in app.css — a
   test pins this constant so the pair can't drift silently.
   At large text (.vot-large-text) 280px holds two words a line, so there the
   panel waits for a gutter of 380px (1800); below it the sheet stays.

   Escape/Back dismissal is unchanged in rail mode — the sheets' existing
   registrations still close them; only the MODALITY is dropped.

   The open player stands in that gutter (usePlayerBeside): then there is none.
   ═══════════════════════════════════════════════════════════════════════ */

import { useMedia } from './use-media.js';

export var RAIL_MIN_WIDTH_PX = 1420;
var LARGE_TEXT_MIN_WIDTH_PX = 1800;

/** From which width on this page has the gutter: an answer with its contents beside it is 1120px wide, two Bibles are 1240px. @returns {number} */
function railMinWidth() {
  var large = document.documentElement.classList.contains('vot-large-text');
  if (document.querySelector('.two-bibles')) return large ? 2000 : 1800;
  if (large) return LARGE_TEXT_MIN_WIDTH_PX;
  return document.querySelector('.ans-wide') ? 1600 : RAIL_MIN_WIDTH_PX;
}

/** Whether the open player stands beside the page (AudioManagerSheet.jsx, which sends a resize with it). @returns {boolean} */
export function usePlayerBeside() {
  var there = () => document.body.classList.contains('player-beside');
  var [is, setIs] = React.useState(there);
  React.useEffect(() => {
    var look = () => setIs(there());
    look();
    window.addEventListener('resize', look);
    return () => window.removeEventListener('resize', look);
  }, []);
  return is;
}

/**
 * True when the viewport has a usable right-hand gutter for docked
 * companion panels. Resize-reactive; false wherever matchMedia is absent
 * (jsdom default) so every test and every phone keeps bottom sheets.
 *
 * @returns {boolean}
 */
export function useRailMode() {
  var taken = usePlayerBeside();
  // Asked at each render: the page or the text size may have changed since the last one.
  return useMedia('(min-width: ' + railMinWidth() + 'px)') && !taken;
}
