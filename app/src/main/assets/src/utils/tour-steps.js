/* ═══════════════════════════════════════════════════════════════════════
   tour-steps — "Show me around": the stops, as data
   ═══════════════════════════════════════════════════════════════════════
   ES module, bundle-d (via tour-controller). Pure: no React, no DOM except
   findPart(), so the copy and the order are unit-tested as plain data.

   A stop says how the tour gets there (`go`, a verb of hooks/use-tour.js),
   what it rings (`parts`) and its words. A part is a thing on the page: a
   selector, a text where the selector alone is not enough (Home's cards can
   be reordered), and, where a reader can switch the thing off, the sentence
   that speaks of it. The ring goes around the parts that are there, and only
   their sentences are said.

   The tour plays nothing, opens nothing and saves nothing (12-26). It had 13
   stops and 18 cards, and a voice began on Next; what those stops taught
   beyond finding one's way is under "What you can do".
   ═══════════════════════════════════════════════════════════════════════ */

import { byHand } from './device-word.js';

/**
 * @typedef {{ selector: string, text?: string, words?: string }} TourPart
 * @typedef {{ id: string, go: 'home' | 'letter', parts: TourPart[], title: string, text?: string, mark?: boolean }} TourStep
 *   mark: the ringed line wears a highlight's color while the stop shows (TourOverlay; nothing is saved)
 */

/** The gesture, for the first-run hint too (AnnotationHint, through TourController.highlightWords()), so the two cannot
    drift. It names what the bar really holds (SelectionToolbar: the colors, then Note, Link, Copy, Share). */
export const HIGHLIGHT_GESTURE_WORDS = byHand('Press and hold any line,', 'Drag across any line with the mouse,') + ' then tap a color to highlight it, or tap Note, Link, Copy or Share.';

/** Volume One, Letter 1, "Chosen by God" (n114, A08.1): the tour's letter stops open it, and so does first run's Begin Reading. */
export const FIRST_LETTER = Object.freeze({ volKey: 'one', id: 'chosen-by-god', screen: 'vot-one-letter' });

/** @type {ReadonlyArray<TourStep>} */
export const TOUR_STEPS = Object.freeze([
  {
    id: 'read', go: 'home',
    parts: [{ selector: '.home-tile', text: 'The Volumes of Truth' }, { selector: '.home-tile', text: 'The Bible' }],
    title: 'Read',
    text: 'Tap a book to open it.',
  },
  {
    id: 'words', go: 'letter',
    parts: [{ selector: '.nav-more-btn' }],
    title: 'Larger words',
    text: 'Open this menu, then tap A+ until the words are easy to read.',
  },
  {
    id: 'listen', go: 'letter',
    parts: [{ selector: '.hero-play-pill' }],
    title: 'Hear it read',
    text: 'Tap Listen to begin. A bar at the bottom pauses it.',
  },
  {
    id: 'mark', go: 'letter', mark: true,
    parts: [{ selector: '.letter-para > .bold-italic' }],
    title: 'Mark a line',
    text: byHand('Press and hold any line', 'Drag across any line with the mouse') + ' to highlight it or add a note.',
  },
  {
    id: 'tabs', go: 'home',
    parts: [{ selector: '.tabbar' }],
    title: 'Three places',
    text: 'Read has the books. Listen has the recordings and songs. Yours keeps your highlights, notes and journal.',
  },
  {
    id: 'find', go: 'home',
    parts: [
      { selector: '.top-nav .nav-search-btn[aria-label="Search"]', words: 'Search finds any word in the Letters and the Bible.' },
      { selector: '.top-nav .root-gear-btn', words: 'The gear has light or dark, and Settings, where this tour stays.' },
    ],
    title: 'Search and Settings',
  },
]);

/** How long it takes, for the rows that offer it. */
export const TOUR_LENGTH = 'A short tour, about a minute';

/**
 * A part of the page: the first match that is really on the screen's width. The pager keeps a copy of the neighboring
 * letters parked beside it, so a bare querySelector would ring a Listen button nobody sees.
 * @param {TourPart} part @returns {Element | null}
 */
export function findPart(part) {
  for (const el of document.querySelectorAll(part.selector)) {
    if (part.text && !(el.textContent || '').includes(part.text)) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth) return el;
  }
  return null;
}
