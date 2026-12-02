/* ═══════════════════════════════════════════════════════════════════════
   css-highlight — is the CSS Custom Highlight API here? (compat-floor-n2)
   ═══════════════════════════════════════════════════════════════════════
   The read-along wash, Follow the voice, find-in-page marks and the landing
   mark paint through CSS.highlights + new Highlight(range): Chrome 105+,
   Safari 17.2+. The build's floor is older (chrome108 is in, but iOS 16.4 is
   not), so every painter checks first and does nothing without it, and
   Settings does not offer read-along rows that could do nothing.
   One definition, so the painters and the Settings gate cannot disagree. */

/** @returns {boolean} CSS.highlights and the Highlight constructor are both present. */
export function canHighlight() {
  return typeof CSS !== 'undefined' && !!(/** @type {any} */ (CSS).highlights)
    && typeof (/** @type {any} */ (globalThis).Highlight) === 'function';
}
