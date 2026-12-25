// @ts-check
/* audio-player/carry — a listener's shelves kept true to the recordings that play now (r11, 2026-12-25). Places, stars
   and history are kept by a recording's address, with the reader it had that day. When a newer reading of a letter
   takes an older one's place (AUDIO_REPLACED, in the manifest), a letter left at 2:03 would start from 0:00 and its
   star stand empty; and a row whose reader the manifest has corrected would go on naming the old one. So once the
   manifest is in, each row goes on to the address that plays now, and says who reads it. */

import { renditionsFor, _volKeyOf } from './catalog.js';
import { _g, _library, _positions, nowUrl } from './core.js';

/** A row's reader, as the manifest has it today. @param {any} row */
function _readerNow(row) {
  const volKey = _volKeyOf(row.key);
  const now = volKey && renditionsFor(volKey, { id: row.key.slice(volKey.length + 1) }, null)
    .flatMap((r) => r.tracks).find((t) => t.url === row.url);
  if (now) row.readerCode = now.readerCode;
}

/**
 * Run whenever the letters' corpus lands (audio-player.js). Writes only when something changes, so a second run does
 * nothing. Two rows of one letter become one: the stores keep the newer.
 * @returns {Promise<void>}
 */
export async function carryShelves() {
  if (!_g().AUDIO_REPLACED) return;
  for (const store of [_library(), _positions()]) {
    try {
      await store._hydrate();
      if (!store.isReady()) continue;   // the storage is slow today: the next start does it
      const was = JSON.stringify(store.get());
      const data = JSON.parse(was.replace(/https:[^"]+\.mp3/g, nowUrl));
      [...(data.saved || []), ...(data.recent || []), ...Object.values(data.places || {})].forEach(_readerNow);
      if (JSON.stringify(data) !== was) store.replaceAll(data);
    } catch (_e) { /* no store here, or it refused: the shelves stay as they were */ }
  }
}
