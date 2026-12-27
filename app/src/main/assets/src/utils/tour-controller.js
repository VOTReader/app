/* ═══════════════════════════════════════════════════════════════════════
   TourController — runs "Show me around"
   ═══════════════════════════════════════════════════════════════════════
   ES module, bundle-d; on the window, where the screens and bundle-b's audio
   player look it up when they need it. A tiny store in the shape of every
   other store here: subscribe / getVersion / getState.

   WHO CALLS WHAT
     the welcome page, Settings, About, What's new   start()
     TourOverlay              next() · back() · skip()
     App (hooks/use-tour.js)  attachNav({ hold, home, letter })

   The tour borrows the reader's tab and gives it back. hold() remembers where
   he is and stops everything that would write; what it returns puts him back
   there. So every way out (Done, Skip, Escape, the phone's Back) is end(),
   and it leaves nothing: his page, his places, History and what is marked as
   read are as they were. A page that is closed in the middle of the tour
   opens where he was too, since nothing was saved after hold().

   Nothing of the tour is remembered but that it was seen (TourDoneFlagStore:
   the first-reading tip waits for it): it always starts at its first stop.
   ═══════════════════════════════════════════════════════════════════════ */

import { TOUR_STEPS, HIGHLIGHT_GESTURE_WORDS, FIRST_LETTER } from './tour-steps.js';
import { TourDoneFlagStore } from '../stores/app-flag-stores.js';
import { modalRegistry } from '../hooks/use-modal-registry.js';

const listeners = new Set();
let version = 0;
/** @type {Record<string, any>} */ let nav = {};
/** @type {null | (() => void)} */ let putBack = null;
let state = fresh();

function fresh() { return { active: false, index: 0 }; }
function bump() {
  version++;
  for (const cb of listeners) { try { cb(); } catch (_e) { /* a listener's problem, not ours */ } }
}
/** @param {string} verb */
function call(verb) {
  try { return typeof nav[verb] === 'function' ? nav[verb]() : null; } catch (e) { console.warn('tour: ' + verb, e); return null; }
}
/** @param {number} index */
function goTo(index) {
  const from = state.active ? TOUR_STEPS[state.index].go : null;
  state = { active: true, index };
  if (TOUR_STEPS[index].go !== from) call(TOUR_STEPS[index].go);
  bump();
}
function end() {
  if (!state.active) return;
  state = { ...state, active: false };
  if (putBack) putBack();
  putBack = null;
  try { TourDoneFlagStore.set(); } catch (_e) { /* no store on a bare host */ }
  bump();
}

export const TourController = {
  subscribe(/** @type {() => void} */ cb) { listeners.add(cb); return () => listeners.delete(cb); },
  getVersion() { return version; },
  getState() { return { ...state, step: TOUR_STEPS[state.index] }; },
  count() { return TOUR_STEPS.length; },

  /** The gesture's words, for the first-run hint pill: the string tour-steps.js owns. */
  highlightWords() { return HIGHLIGHT_GESTURE_WORDS; },
  /** Volume One, Letter 1 ({ volKey, id, screen }), for first run's Begin Reading (n114). */
  firstLetter() { return FIRST_LETTER; },

  /** The app hands over what the tour does to it (hooks/use-tour.js). @param {Record<string, any>} n */
  attachNav(n) { nav = n || {}; },

  /** Begin at the first stop. */
  start() {
    if (state.active) return;
    // A sheet he opened it from, or any other: the stops are pages.
    for (const id of modalRegistry.openIds().reverse()) modalRegistry.dismiss(id);
    putBack = call('hold');
    goTo(0);
  },
  next() { if (state.active) { if (state.index < TOUR_STEPS.length - 1) goTo(state.index + 1); else end(); } },
  back() { if (state.active && state.index) goTo(state.index - 1); },
  skip() { end(); },

  _resetForTests() { state = fresh(); nav = {}; putBack = null; listeners.clear(); version = 0; },
};
