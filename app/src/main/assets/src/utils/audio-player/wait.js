// @ts-check
/* audio-player/wait — the connection went while something was playing or about to (12-22). The player used to pause
   there for good: a tunnel at the end of a letter was silence until somebody unlocked the phone and pressed Try again,
   in a car, in bed, with the screen off. Now it stays a live session (status 'loading', `waiting` true, "Waiting for a
   connection" on the bar and the lock screen's card) and tries again: at once when the browser says 'online', and on a
   clock, because a phone with one bar of nothing says it is online all along. The first sound ends the wait. So do a
   pause, a stop, a new start and a sleep timer's end; and after WAIT_MAX_MS it is an ordinary pause with "Try again",
   because a phone that starts speaking in a pocket an hour later is worse than one that stopped.
   engine.js owns what a try does (_retryWait) and what giving up says (_giveUpWait). */

import { _state, late } from './core.js';
import { _seamHold, _seamSilenced } from './seam.js';

/** How long a wait may last. */
export const WAIT_MAX_MS = 10 * 60000;
/** The tries on the clock: soon at first (most gaps are seconds), then twice a minute. */
const TRY_MS = [3000, 6000, 12000, 20000, 30000];
/** After 'online': the radio is up a moment before names resolve. */
const ONLINE_MS = 500;

let _timer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
let _tries = 0;
let _until = 0;
/** The browser said 'online' since the last try. */
let _back = false;

/** @param {number} ms */
function _arm(ms) {
  if (_timer) clearTimeout(_timer);
  _timer = setTimeout(_tick, ms);
}

function _nextTry() { return TRY_MS[Math.min(_tries, TRY_MS.length - 1)]; }

function _tick() {
  _timer = null;
  if (!_state.waiting) return;
  if (Date.now() >= _until) { late._giveUpWait(); return; }
  _arm(_nextTry());   // first: a try that fails, or hangs, has the next one behind it
  _tries++;
  // Another app took the sound, or the headphones came out: the silent keeper was paused with it. Not over that, until
  // the reader is here again.
  if (_seamSilenced()) {
    if (document.visibilityState === 'hidden') return;
    _seamHold();
  }
  late._retryWait(_back);
  _back = false;
}

/** The browser says the connection is back, or the reader is back on the page: try now, and often again.
 *  @param {Event} [online] */
function _again(online) {
  if (!_state.waiting) return;
  _back = !!online || _back;
  _tries = 0;
  _arm(ONLINE_MS);
}

function _onShown() { if (document.visibilityState !== 'hidden') _again(); }

/** Begin (or go on) waiting. The caller has the status 'loading' and the recording to wait for in queue[qi].
 *  @returns {boolean} whether this began it */
export function _waitForConnection() {
  if (_state.waiting) return false;
  _state.waiting = true;
  _state.failed = null;
  _tries = 0;
  _back = false;
  _until = Date.now() + WAIT_MAX_MS;
  window.addEventListener('online', _again);
  document.addEventListener('visibilitychange', _onShown);
  _seamHold();
  _arm(_nextTry());
  return true;
}

/** It is over: sound, a pause, a stop, a new start. @returns {boolean} whether there was a wait */
export function _endWait() {
  if (_timer) { clearTimeout(_timer); _timer = null; }
  if (!_state.waiting) return false;
  _state.waiting = false;
  window.removeEventListener('online', _again);
  document.removeEventListener('visibilitychange', _onShown);
  return true;
}
