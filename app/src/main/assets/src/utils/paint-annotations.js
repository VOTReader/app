import { spotOf } from './focus-return.js';

/** The document-wide annotation pass (highlights, links, note icons), for a page put in the DOM outside the screen's
 *  own render: a page beside the one being read, a tab drawn for its picture. Each pass skips what it has painted already. */
export function paintAnnotations() {
  const g = /** @type {any} */ (globalThis);
  // The icons are drawn anew, the page being read's too: the one that has the focus gives it to the one in its place.
  const on = document.activeElement;
  const spot = on && on.matches('.inline-link-icon, .hl-note-icon') ? spotOf(/** @type {HTMLElement} */ (on)) : null;
  for (const pass of ['applyDOMHighlights', 'applyDOMLinks', 'applyNoteIcons', 'applyActiveNoteState']) {
    try { if (typeof g[pass] === 'function') g[pass](); } catch (e) { console.error(pass + ' failed', e); }
  }
  if (spot && on && !on.isConnected) spot.focus();
}
