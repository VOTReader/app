/* ═══════════════════════════════════════════════════════════════════════
   tour-steps — "Show me around" and "What you can do", as data
   ═══════════════════════════════════════════════════════════════════════
   ES module, bundle-d (via tour-controller). Pure: no React, no DOM except
   findPart(), so the copy and the order are unit-tested as plain data.

   A stop says how the tour gets there (`go`, a verb of hooks/use-tour.js),
   what it rings (`parts`) and its words. A part is a thing on the page: a
   selector, a text where the selector alone is not enough, and, where a reader can switch the thing off, the sentence
   that speaks of it. The ring goes around the parts that are there, and only
   their sentences are said.

   A task of "What you can do" is one such stop, under the row the list gives
   it (AboutScreen). Its ring is open: a finger on the thing does it.

   The tour plays nothing, opens nothing and saves nothing (12-26). It had 13
   stops and 18 cards, and a voice began on Next; what those stops taught
   beyond finding one's way is under "What you can do".
   ═══════════════════════════════════════════════════════════════════════ */

import { byHand } from './device-word.js';

/**
 * @typedef {{ selector: string, text?: string, words?: string }} TourPart
 * @typedef {{ id: string, go: 'home' | 'letter', parts: TourPart[], title: string, text?: string, mark?: boolean }} TourStep
 *   mark: the ringed line wears a highlight's color while the stop shows (TourOverlay; nothing is saved)
 * @typedef {{ id: string, group: string, go: string, parts: TourPart[], title: string, text: string, mark?: boolean, needs?: 'search' | 'continue' | 'bookmark', meta?: string }} TourTask
 *   title: the row in the list and the card's heading; needs: what may be switched off, or not there yet; meta: a line under the row
 */

/** The gesture, for the first-run hint too (AnnotationHint, through TourController.highlightWords()), so the two cannot
    drift. It names what the bar really holds (SelectionToolbar: the colors, then Note, Link, Copy, Share). */
export const HIGHLIGHT_GESTURE_WORDS = byHand('Press and hold any line,', 'Drag across any line with the mouse,') + ' then tap a color to highlight it, or tap Note, Link, Copy or Share.';

/** The letter the tour's letter stops open: Volume One's Letter 1. The page before it, where reading begins (first-letter.js),
    is all verse, with no line in a paragraph to mark. */
export const TOUR_LETTER = Object.freeze({ id: 'chosen-by-god', screen: 'vot-one-letter' });

/** @type {ReadonlyArray<TourStep>} */
export const TOUR_STEPS = Object.freeze([
  {
    id: 'read', go: 'home',
    parts: [{ selector: '.home-volumes' }, { selector: '.home-scriptures' }],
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

// The page being read already has Pause there, and the pill beside it is the song's: with no Listen to tap, nothing is ringed.
const LISTEN = [{ selector: '.hero-play-pill:not(.is-playing):not(.letter-sung-pill)' }], SEARCH = [{ selector: '.top-nav .nav-search-btn[aria-label="Search"]' }];

/** What a reader may want to do, in the order of the list. @type {ReadonlyArray<TourTask>} */
export const TOUR_TASKS = Object.freeze([
  { id: 'larger', group: 'Reading', go: 'home', parts: [{ selector: '.top-nav .root-gear-btn' }],
    title: 'Make the words larger', text: 'Tap the gear, then tap A+ until the words are easy to read.' },
  { id: 'continue', group: 'Reading', go: 'home', needs: 'continue', parts: [{ selector: '.home-half', text: 'Continue reading' }],
    title: 'Go back to where you were', text: 'The page you were on is kept here, on Read. Tap it to continue.' },
  { id: 'find', group: 'Reading', go: 'home', needs: 'search', parts: SEARCH,
    title: 'Find a word or a verse', text: 'Tap here, then type a word, or a verse like John 3:16.' },
  { id: 'translation', group: 'Reading', go: 'scriptures', parts: [{ selector: '.rd-trans-pill' }],
    title: 'Read in another translation', text: 'Tap here, then tap the one you want.' },
  { id: 'bookmark', group: 'Reading', go: 'letter', needs: 'bookmark', parts: [{ selector: '.nav-bookmark-btn' }],
    title: 'Bookmark a page', text: 'Tap the ribbon. You find the page again in Yours, under Bookmarks.' },
  { id: 'plan', group: 'Reading', go: 'yours', parts: [{ selector: '.root-screen .ui-row, .root-screen .ui-door', text: 'Reading plans' }],
    title: 'Read a little each day', text: 'Tap here and choose a plan. It shows what to read each day.' },
  { id: 'hear', group: 'Listening', go: 'letter', parts: LISTEN,
    title: 'Hear a page read aloud', text: 'Tap Listen on a letter or a chapter. The words light up as they are read.' },
  { id: 'voice', group: 'Listening', go: 'letter', parts: LISTEN,
    title: 'Change the voice or the speed', text: 'Tap Listen, then tap the bar at the bottom. Speed and Voice are there.' },
  { id: 'offline', group: 'Listening', go: 'listen', parts: [{ selector: '.listen-downloads' }],
    title: 'Listen offline', meta: 'Reading works offline already', text: 'Tap here to choose recordings.' },
  { id: 'songs', group: 'Listening', go: 'listen', parts: [{ selector: '.ui-door', text: 'Songs of The Volumes of Truth' }],
    title: 'Hear the songs', text: 'Songs made from the Letters. Tap here, then tap one to hear it.' },
  { id: 'highlight', group: 'What you write', go: 'letter', mark: true, parts: [{ selector: '.letter-para > .bold-italic' }],
    title: 'Highlight a line or add a note', text: byHand('Press and hold any line', 'Drag across any line with the mouse') + ', then tap a color or Note.' },
  { id: 'journal', group: 'What you write', go: 'journal', parts: [{ selector: '.jrn-fab-newentry, .jrn-hub .ui-empty .ui-btn' }],
    title: 'Write in your journal', text: 'Tap here to begin. Photos and voice notes can go in too.' },
  { id: 'backup', group: 'What you write', go: 'data', parts: [{ selector: '.ws3-backup .ui-btn', text: 'Back up now' }],
    title: 'Make a backup', meta: 'What you write is only on this phone', text: 'Tap here, then save the file. It holds all you made in the app.' },
]);

/** How long it takes, for the rows that offer it. */
export const TOUR_LENGTH = 'A short tour · 1 min';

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
