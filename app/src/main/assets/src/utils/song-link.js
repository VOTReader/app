// @ts-check
/* song-link — the links that open Songs of the Letters, on a playlist or on one song (share, 12-23)

   …/app/songs?songs=<playlist key>                          Share on a playlist
   …/app/song-<family>?songs=col:<volume>&song=<song id>     Share on a song

   As in passage-link.js the name before the "?" is for the messenger's card and the rest is the app's
   (hooks/use-shared-songs-link.js). A song goes by its own id, so the version that was sent is the one that opens; a
   family's id is made from its title. The volume is for an app from before 12-23, which reads songs= alone: it opens
   the list the song is in. */

import { PUBLIC_APP_URL } from './passage-link.js';
import { SongCatalog } from './song-catalog.js';
import { shareAndSay } from './copy-share.js';

/** @param {string} key  songs-route.js songsFrameOfKey */
export function playlistLink(key) {
  return PUBLIC_APP_URL + 'songs?songs=' + encodeURIComponent(key).replace(/%3A/g, ':');
}

/** The family a song page is of: its frame names the family, or the one version a link was sent for. @param {string} v @returns {any} */
export function songFamily(v) {
  return SongCatalog.familyById(v) || SongCatalog.familyById((SongCatalog.songById(v) || {}).f);
}

/** @param {any} song @returns {string} */
export function songLink(song) {
  return PUBLIC_APP_URL + 'song-' + song.f + '?songs=col:' + (SongCatalog.songVolume(song) || songFamily(song.f).col) + '&song=' + song.id;
}

/** @param {string} title @param {string} link */
export function shareSongs(title, link) {
  return shareAndSay(title + ' · Songs of The Volumes of Truth\n' + link);
}
