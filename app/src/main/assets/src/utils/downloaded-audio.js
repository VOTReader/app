// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   downloaded-audio — what "Clear all" can take besides personal data (held4, Corbin 11-28 via the hub's ruling:
   "all" means all, and the reader sees the cost before agreeing)
   ═══════════════════════════════════════════════════════════════════════
   The wipe's vot- prefix missed vot.offlineAudioIndex, so downloaded recordings and kept songs stayed on the phone
   after Clear all. The confirm now carries one switch, on by default, naming them and their real size; on, they go
   (the index AND the stored bytes); off, they stay and keep playing. Where the bytes live:
   - the phone app: recordings and kept songs are files in its own OfflineAudioStore; the bridge's remove(["*"])
     takes every one, and anything still on its way.
   - the web: recordings are responses in Cache Storage (OFFLINE_AUDIO_CACHE) listed by vot.offlineAudioIndex, with
     the queue beside it (vot.offlineAudioQueue). Kept songs are blobs in the library database's offline-songs store,
     which the wipe deletes with everything else, so on the web they always go and the switch covers the recordings.
   ═══════════════════════════════════════════════════════════════════════ */
import { OfflineAudio } from './offline-audio.js';
import { OFFLINE_AUDIO_CACHE, INDEX_KEY, QUEUE_KEY } from './offline-audio-web.js';

/** Decimal units, as the phone's storage screen and the Downloads screen show them ("48 MB", "1.2 GB"). @param {number} n */
function _size(n) {
  if (!(n > 0)) return '';
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + ' GB';
  const mb = n / 1e6;
  return (mb < 10 ? mb.toFixed(1).replace(/\.0$/, '') : String(Math.round(mb))) + ' MB';
}

/**
 * What is downloaded now. recordings/songs are what the switch covers; webSongs are the web's kept songs, which go
 * with the library database whatever the switch says.
 * @returns {{ recordings: number, recordingBytes: number, songs: number, songBytes: number, webSongs: number }}
 */
export function downloadedAudioSummary() {
  const out = { recordings: 0, recordingBytes: 0, songs: 0, songBytes: 0, webSongs: 0 };
  let native = false;
  try {
    native = OfflineAudio.native();
    if (OfflineAudio.available()) {
      out.recordings = OfflineAudio.items().length;
      out.recordingBytes = out.recordings ? OfflineAudio.totalBytes() : 0;
      if (native) {
        const songs = OfflineAudio.songItems();
        out.songs = songs.length;
        out.songBytes = songs.reduce((n, it) => n + (it.bytes > 0 ? it.bytes : 0), 0);
      }
    }
  } catch (_e) { /* no store: nothing downloaded */ }
  if (!native) {
    const keep = /** @type {any} */ (globalThis).SongKeep;
    try { if (keep && typeof keep.keptIds === 'function') out.webSongs = keep.keptIds().length; } catch (_e) { /* none */ }
  }
  return out;
}

/**
 * The switch row's words, or null when nothing it covers is on the phone (then the confirm is as it was).
 * @param {ReturnType<typeof downloadedAudioSummary>} s
 * @returns {{ label: string, goes: string, stays: string } | null}
 */
export function downloadedAudioWords(s) {
  if (!s || !(s.recordings + s.songs)) return null;
  const noun = s.recordings && s.songs ? 'Downloaded recordings and songs' : s.songs ? 'Downloaded songs' : 'Downloaded recordings';
  const many = !!s.songs;
  const size = _size(s.recordingBytes + s.songBytes);
  return {
    label: noun + (size ? ' · ' + size : ''),
    goes: noun + (many ? ' go too.' : ' goes too.'),
    stays: noun + (many ? ' stay and keep playing.' : ' stays and keeps playing.'),
  };
}

/** Take every downloaded recording and kept song off the phone: the index and the stored bytes. Best-effort. */
export async function clearDownloadedAudio() {
  let native = false;
  try {
    native = OfflineAudio.native();
    // the phone app: every file, recordings and kept songs, and what is on its way; the web: the queue stops and the
    // index empties
    if (OfflineAudio.available()) OfflineAudio.remove(['*']);
  } catch (_e) { /* best-effort */ }
  if (native) return;
  // the web's bytes: the whole cache at once (remove's own per-entry deletes run after the page has gone)
  try { const cs = /** @type {any} */ (globalThis).caches; if (cs && typeof cs.delete === 'function') await cs.delete(OFFLINE_AUDIO_CACHE); } catch (_e) { /* best-effort */ }
  for (const k of [INDEX_KEY, QUEUE_KEY]) { try { localStorage.removeItem(k); } catch (_e) { /* no storage */ } }
}
