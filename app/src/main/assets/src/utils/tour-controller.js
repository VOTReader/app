/* ═══════════════════════════════════════════════════════════════════════
   TourController — runs "Show me around", and the one card of a task
   ═══════════════════════════════════════════════════════════════════════
   ES module, bundle-d; on the window, where the screens and bundle-b's audio
   player look it up when they need it. A tiny store in the shape of every
   other store here: subscribe / getVersion / getState.

   WHO CALLS WHAT
     the welcome page, Settings, About, What's new   start()
     "What you can do"        show(task)
     TourOverlay              next() · back() · skip() · take()
     App (hooks/use-tour.js)  attachNav({ hold, home, letter, ... })

   The tour borrows the reader's tab and gives it back. hold() remembers where
   he is and stops everything that would write; what it returns puts him back
   there. So every way out (Done, Skip, Escape, the phone's Back) is end(),
   and it leaves nothing: his page, his places, History and what is marked as
   read are as they were. A page that is closed in the middle of the tour
   opens where he was too, since nothing was saved after hold().

   A task is one card at the thing that does it. Done goes back to the list the
   same way. take(), a finger on the thing itself, is the one way out that
   leaves him there: from then on the page is his, and is written down.

   Nothing of the tour is remembered but that it was seen (TourDoneFlagStore:
   the first-reading tip waits for it): it always starts at its first stop.
   ═══════════════════════════════════════════════════════════════════════ */

import { TOUR_STEPS, TOUR_TASKS, HIGHLIGHT_GESTURE_WORDS, FIRST_LETTER } from './tour-steps.js';
import { TourDoneFlagStore } from '../stores/app-flag-stores.js';
import { modalRegistry } from '../hooks/use-modal-registry.js';

const listeners = new Set();
let version = 0;
/** @type {Record<string, any>} */ let nav = {};
/** @type {null | ((stay: boolean) => void)} */ let putBack = null;
let state = fresh();

/** @returns {{ active: boolean, index: number, task: import('./tour-steps.js').TourTask | null }} */
function fresh() { return { active: false, index: 0, task: null }; }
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
  state = { active: true, index, task: null };
  if (TOUR_STEPS[index].go !== from) call(TOUR_STEPS[index].go);
  bump();
}
function hold() {
  // A sheet he opened it from, or any other: the stops are pages.
  for (const id of modalRegistry.openIds().reverse()) modalRegistry.dismiss(id);
  putBack = call('hold');
}
function end(stay = false) {
  if (!state.active) return;
  state = { ...state, active: false };
  if (putBack) putBack(stay);
  putBack = null;
  if (!state.task) try { TourDoneFlagStore.set(); } catch (_e) { /* no store on a bare host */ }
  bump();
}

export const TourController = {
  subscribe(/** @type {() => void} */ cb) { listeners.add(cb); return () => listeners.delete(cb); },
  getVersion() { return version; },
  getState() { return { ...state, step: state.task || TOUR_STEPS[state.index] }; },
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
    hold();
    goTo(0);
  },
  /** One task's card. @param {string} id */
  show(id) {
    const task = TOUR_TASKS.find((t) => t.id === id);
    if (state.active || !task) return;
    hold();
    state = { active: true, index: 0, task };
    call(task.go);
    bump();
  },
  /** He does it himself: a task's card is gone and the page is his. */
  take() { if (state.task) end(true); },
  next() { if (state.active) { if (!state.task && state.index < TOUR_STEPS.length - 1) goTo(state.index + 1); else end(); } },
  back() { if (state.active && state.index) goTo(state.index - 1); },
  skip() { end(); },

  _resetForTests() { state = fresh(); nav = {}; putBack = null; listeners.clear(); version = 0; },
};
