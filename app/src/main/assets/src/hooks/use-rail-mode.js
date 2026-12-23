/* ═══════════════════════════════════════════════════════════════════════
   useRailMode — "is there a real right-hand gutter to dock a panel in?"
   ═══════════════════════════════════════════════════════════════════════
   Global-scope module. Bundled into bundle-b via _entry-b.js.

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
   ═══════════════════════════════════════════════════════════════════════ */

export var RAIL_MIN_WIDTH_PX = 1420;
var QUERY = '(min-width: ' + RAIL_MIN_WIDTH_PX + 'px)';
var LARGE_TEXT_QUERY = '(min-width: 1800px)';

/**
 * True when the viewport has a usable right-hand gutter for docked
 * companion panels. Resize-reactive; false wherever matchMedia is absent
 * (jsdom default) so every test and every phone keeps bottom sheets.
 *
 * @returns {boolean}
 */
export function useRailMode() {
  var again = React.useReducer(function(/** @type {number} */ n) { return n + 1; }, 0)[1];
  var can = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  React.useEffect(function() {
    if (!can) return undefined;
    var lists = [QUERY, LARGE_TEXT_QUERY].map(function(q) { return window.matchMedia(q); });
    lists.forEach(function(l) { l.addEventListener('change', again); });
    return function() { lists.forEach(function(l) { l.removeEventListener('change', again); }); };
  }, [can, again]);
  // Asked at each render: the text size may have changed since the last one.
  return can && window.matchMedia(document.documentElement.classList.contains('vot-large-text') ? LARGE_TEXT_QUERY : QUERY).matches;
}
