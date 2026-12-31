/* ═══════════════════════════════════════════════════════════════════════
   saved-shelf — a recording's star, with word when the full shelf drops one
   ═══════════════════════════════════════════════════════════════════════
   s09.3 (idea sweep 2026-10-22): the saved shelf keeps 100 recordings, and the
   101st pushed the oldest off with no word. The cap stays; a save that pushes
   one off names it in a toast, with Undo (the new one off, the old one back).
   Every recording star goes through toggleSavedRecording.
   On the lists of what is saved the star takes the row away with it, so there it offers Undo (takeOffSaved, songOffSaved). */

import { showUndoToast } from './toast.js';

export const SAVED_CAP_TOAST_ID = 'vot-toast-saved-cap';
export const SAVED_OFF_TOAST_ID = 'vot-toast-saved-off';

/**
 * Toggle a recording's star on `library` (AudioLibraryStore).
 * @param {any} library
 * @param {unknown} track
 * @returns {boolean} whether it is saved after the tap
 */
export function toggleSavedRecording(library, track) {
  if (!library || typeof library.toggleSaved !== 'function') return false;
  const pushed = typeof library.wouldEvict === 'function' ? library.wouldEvict(track) : null;
  const saved = !!library.toggleSaved(track);
  if (saved && typeof StorageHealth !== 'undefined') StorageHealth.checkFirstDataCreation();   // a tab in Safari: after a week away it is gone
  if (saved && pushed) {
    showUndoToast(SAVED_CAP_TOAST_ID,
      'Saved. Your saved list keeps ' + (library.maxSaved || 100) + ', so “' + (pushed.title || 'the oldest') + '” came off.',
      () => { if (typeof library.undoEviction === 'function') library.undoEviction(track, pushed); }, { durationMs: 8000 });
  }
  return saved;
}

/** A recording's star on the list of what is saved. @param {any} library @param {any} track its row, with its savedAt */
export function takeOffSaved(library, track) {
  if (!toggleSavedRecording(library, track)) showUndoToast(SAVED_OFF_TOAST_ID, 'Removed from Saved', () => library.setSaved(track, true, track.savedAt));
}

/** A song's. @param {any} library @param {string} id */
export function songOffSaved(library, id) {
  const place = library.songSaved().indexOf(id);
  if (!library.toggleSongSaved(id)) showUndoToast(SAVED_OFF_TOAST_ID, 'Removed from Saved', () => library.setSongSaved(id, true, place));
}
