/* ═══════════════════════════════════════════════════════════════════════
   queue-menu — "Play next" and "Add to Up next" for a row's ⋯ menu (player
   brief 3c, pl-l2 L3). Cluster D: the Listening Library's collection rows and
   every song row (SongRows) offer them in their row sheets. Its own module,
   so the song parts and the player's sheets never import each other.
   ═══════════════════════════════════════════════════════════════════════ */

import { AudioPlayer, AUDIO_TOAST_ID } from '../../utils/audio-player.js';
import { showToast } from '../../utils/toast.js';

/** What a row's menu did, said in a toast. @param {string} text */
export const sayDone = (text) => showToast({ id: AUDIO_TOAST_ID, className: 'vot-toast', text, ariaLive: 'polite' });

/** Put them in Up next, and say so; with nothing in the player they start, and the bar that comes up shows it. @param {(tracks: any[]) => boolean} put @param {any[]} list @param {string} said */
function queued(put, list, said) {
  const starts = AudioPlayer.getState().status === 'idle';
  if (put(list) && !starts) sayDone(said);
}

/**
 * The two as an ActionSheet's rows: the row's recordings go right after the one playing
 * or at the end of Up next, and a toast says so. None over a restored bar whose queue is not rebuilt yet.
 * @param {{ tracks: any[], name: string }} props
 * @returns {Array<{ id: string, label: string, icon: string, onSelect: () => void }>}
 */
export function queueMenuItems({ tracks, name }) {
  const list = Array.isArray(tracks) ? tracks.filter(Boolean) : [];
  if (!list.length || AudioPlayer.getState().restoring) return [];
  return [
    { id: 'next', icon: 'next', label: 'Play next', onSelect: () => queued(AudioPlayer.playNext, list, 'Playing next: ' + name) },
    { id: 'queue', icon: 'plus', label: 'Add to Up next', onSelect: () => queued(AudioPlayer.addToQueue, list, 'Added to Up next: ' + name) },
  ];
}
