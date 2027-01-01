// @ts-check
/* The line under a playing song's name, on the bar, the lock screen and a car: its songwriter first, then the version
   ("Yah's Beats · Rock · Take 2"). Each of them cuts a long line at its end, and the version label ends with the name. */

import { songIdOfKey } from './audio-track.js';
import { songById } from './song-catalog.js';

/** @param {any} track @returns {string} */
export function songCredit(track) {
  const label = track.partLabel || 'Songs of The Volumes of Truth';
  const song = songById(songIdOfKey(track.key) || '');
  const by = song && song.cr;
  return by ? [by, ...label.split(' · ').filter((/** @type {string} */ p) => p !== by)].join(' · ') : label;
}
