// @ts-check
/* audio-player/up-next-undo — another recording started over a list the listener put together (rows added to Up next, moved
   or taken out) takes its place, as every start does. It used to go without a word; now it can be had back. */

import { showUndoToast } from '../toast.js';
import { late, _pendingRestore, _setPendingRestore, _setSource, _source, _state } from './core.js';
import { getPreciseTime, _startAt } from './engine.js';
import { _applyUndoSnapshot, _persist, _rememberOutgoingPosition, _undoSnapshot } from './persist.js';

const REPLACED_TOAST_ID = 'vot-toast-up-next-replaced';

/** The session about to be replaced: the recording left keeps its place (R8b), and a list of the listener's own, with rows
 *  still to come, is offered back. A plan's portion, or a book or volume in its order, is one tap to have again. @returns {void} */
export function _leaveQueue() {
  const bar = _pendingRestore, source = bar || _source, queue = bar ? bar.queue || [] : _state.queue, qi = bar ? bar.qi : _state.qi;
  const own = !!source && (source.mode === 'custom' ? !source.portion : !!source.edited) && qi + 1 < queue.length;
  const time = own ? getPreciseTime() : 0, snap = own && bar ? _undoSnapshot() : null;
  _rememberOutgoingPosition();
  if (!own) return;
  showUndoToast(REPLACED_TOAST_ID, 'Up next replaced', () => {
    if (snap) { late.stop(); if (_applyUndoSnapshot(snap)) { _persist(); late.toggle(); } return; }   // not loaded yet: put back as a reload does
    _rememberOutgoingPosition();
    _setPendingRestore(null);
    _setSource(source);
    _state.queue = queue;
    _state.qi = qi;
    _startAt(() => time);
  });
}
