// @ts-check
/* audio-player/level — one loudness for the songs (2026-12-24). They were made by many hands and tools and run from
   -16 to -8 LUFS, so on shuffle one could sound twice as loud as the one before. The catalog says how loud each one is
   (`lu`), and the louder ones are turned down to SONG_LEVEL. Nothing is turned up, and no recording is changed.
   Not in the APK: its service goes on to the next song while the page sleeps, and would take this song's level along.
   On an iPhone a page cannot set the volume, so the songs play there as they are. */

import { songIdOfKey } from '../audio-track.js';
import { songById } from '../song-catalog.js';
import { _native, _state } from './core.js';

/** LUFS. One song in ten is a little under it, by less than 2 dB. */
export const SONG_LEVEL = -14.5;

/** How far the recording on the bar is turned down: 1 for a reading, and for a song whose loudness is not known. @returns {number} */
export function _songGain() {
  const track = _native ? null : _state.queue[_state.qi];
  const song = track ? songById(songIdOfKey(track.key)) : null;
  return song && song.lu !== null && song.lu > SONG_LEVEL ? Math.pow(10, (SONG_LEVEL - song.lu) / 20) : 1;
}
