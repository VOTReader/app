// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   OfflineSongsStore — the songs kept on this phone (IDB v12, Songs K1)
   ═══════════════════════════════════════════════════════════════════════
   `offline-songs`: song id → { id, blob, bytes, sha256, keptAt }. The mp3 as
   the song site served it (a Blob, which IDB keeps on disk and hands back as a
   handle, never as bytes in memory), its byte count (the catalog's `b`, checked
   on the way in), the SHA-256 of those bytes, and when it was kept.

   Bundle-b beside the other stores; utils/song-keep.js (bundle-d) drives it,
   through the OfflineSongsStore global, at call time.

   NOT BACKED UP, deliberately (the only store besides `meta` that the backup
   skips; user-data-parity.test.js pins both by name): the bytes can run to
   gigabytes and come back from the song sites. The LIST of kept ids travels as
   `songKept` in vot-audio-library, so a restore can offer them again.
   ═══════════════════════════════════════════════════════════════════════ */

import { IDBAdapter } from './idb-adapter.js';

const STORE = 'offline-songs';
const ID_RE = /^[0-9a-f]{12}$/;
/** lw-data-24b (review MED 1): a kept song's new copy waits under `<id>.new` until it is stored and checked, so the
 *  kept copy is never written over first. all() leaves these out; dropStaged() clears one a closed tab left. */
const STAGED_RE = /^[0-9a-f]{12}\.new$/;
const _isKey = (/** @type {string} */ k) => ID_RE.test(k) || STAGED_RE.test(k);
/** lw-data-24c (verify N2): a new copy put this recently may be one another open tab is still checking. */
const STAGED_MAX_AGE_MS = 10 * 60 * 1000;

/** @typedef {{ id: string, blob: Blob, bytes: number, sha256: string, keptAt: number }} KeptSong */

/**
 * A stored value, or null when it is not one this build wrote.
 * @param {string} key @param {unknown} v @returns {KeptSong | null}
 */
function _record(key, v) {
  const r = /** @type {any} */ (v);
  if (!_isKey(key) || !r || typeof r !== 'object' || r.id !== key) return null;
  if (typeof Blob === 'undefined' || !(r.blob instanceof Blob)) return null;
  const bytes = Number(r.bytes);
  if (!(bytes > 0)) return null;
  return { id: key, blob: r.blob, bytes, sha256: typeof r.sha256 === 'string' ? r.sha256 : '', keptAt: Number(r.keptAt) || 0 };
}

export const OfflineSongsStore = {
  STORE,

  /** Every kept song (records whose shape this build does not read are left out). @returns {Promise<KeptSong[]>} */
  async all() {
    const raw = await IDBAdapter.getAll(STORE);
    /** @type {KeptSong[]} */
    const out = [];
    for (const key of Object.keys(raw || {})) {
      if (!ID_RE.test(key)) continue;
      const rec = _record(key, raw[key]);
      if (rec) out.push(rec);
    }
    return out;
  },

  /** The key a kept song's new copy is checked under. @param {string} id @returns {string} */
  stagedId(id) { return id + '.new'; },

  /**
   * Clear new copies a closed tab left half-way (the kept copies are not touched). One put in the last ten minutes is
   * left: another open tab may be checking it still (lw-data-24c); one dated far ahead (a clock set back) goes.
   * @returns {Promise<void>}
   */
  async dropStaged() {
    const raw = await IDBAdapter.getAll(STORE);
    const now = Date.now();
    for (const key of Object.keys(raw || {})) {
      if (!STAGED_RE.test(key)) continue;
      const rec = _record(key, raw[key]);
      if (rec && Math.abs(now - rec.keptAt) < STAGED_MAX_AGE_MS) continue;
      await IDBAdapter.delete(STORE, key);
    }
  },

  /** @param {string} id @returns {Promise<KeptSong | null>} */
  async get(id) {
    if (!_isKey(String(id))) return null;
    return _record(id, await IDBAdapter.get(STORE, id));
  },

  /** @param {KeptSong} rec @returns {Promise<void>} */
  async put(rec) {
    if (!rec || !_isKey(String(rec.id))) throw new Error('offline-songs: not a song id');
    if (typeof Blob === 'undefined' || !(rec.blob instanceof Blob) || !(rec.bytes > 0)) throw new Error('offline-songs: no song bytes');
    await IDBAdapter.put(STORE, rec.id, { id: rec.id, blob: rec.blob, bytes: rec.bytes, sha256: String(rec.sha256 || ''), keptAt: Number(rec.keptAt) || Date.now() });
  },

  /** @param {string} id @returns {Promise<void>} */
  async delete(id) {
    if (!_isKey(String(id))) return;
    await IDBAdapter.delete(STORE, id);
  },
};
