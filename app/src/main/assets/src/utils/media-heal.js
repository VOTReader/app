// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   media-heal — photos and voice notes that a restore broke, made whole again (2026-12-26)
   ═══════════════════════════════════════════════════════════════════════
   Bundle-d; _entry-d.js starts it.

   Until 2026-12-26 a restore put each photo and voice note into the database as a slice of the picked backup, and Safari keeps
   the WHOLE file behind a slice: the record says 39,140 bytes and holds the backup itself. The journal showed an empty frame,
   and the next backup got the first 39,140 bytes of the old one for that photo.

   But then the photo is still there, in the file behind its record. It is read out of it by its id and put back in its place.
   A record is asked how much is really behind it (new Blob([blob]).size), so where all is well not a byte is read. One whole
   pass, and it never runs again (MARK, in the database's `meta`); one that met something it could not read runs again at the
   next start.
   ═══════════════════════════════════════════════════════════════════════ */

import { decodeUint64BE, encodeUint64BE, isContainerMagic, readContainer } from './backup-container.js';
import { withBackupLockWithin } from './backup-lock.js';

export const MARK = 'media-whole';

/** @param {Blob} file @param {number} from @param {number} n */
const bytesOf = async (file, from, n) => new Uint8Array(await file.slice(from, from + n).arrayBuffer());

/** Where each photo and voice note begins in a backup. @param {Blob} file @returns {Promise<Map<string, number>>} */
async function placesIn(file) {
  const places = new Map();
  let at = 16 + decodeUint64BE(await bytesOf(file, 8, 8));       // the magic, the manifest's length, the manifest
  for (const e of (await readContainer(file)).entries) { places.set(e.id, at + 8); at += 8 + e.blob.size; }
  return places;
}

/**
 * @param {{ media: { allIds(): Promise<string[]>, get(id: string): Promise<any>, put(rec: any): Promise<any> },
 *   idb: { get(store: string, key: string): Promise<any>, put(store: string, key: string, value: any): Promise<any> } }} env
 * @returns {Promise<number>} how many were made whole
 */
export async function healMedia({ media, idb }) {
  if (await idb.get('meta', MARK)) return 0;
  let healed = 0, broke = null, /** @type {Map<string, number>} */ places = new Map(), placesOf = 0;   // of the backup met last: one restore, one file
  for (const id of await media.allIds()) {
    try {
      const rec = await media.get(id);
      if (!rec || !rec.blob || !rec.size) continue;
      const file = new Blob([rec.blob]);
      if (file.size < rec.size) throw new Error('its bytes were not there');   // the storage ended: a dead blob counts for nothing, without a word
      if (file.size === rec.size || !isContainerMagic(await bytesOf(file, 0, 8))) continue;
      let at = file.size === placesOf ? places.get(id) : 0;
      if (!at || String(await bytesOf(file, at - 8, 8)) !== String(encodeUint64BE(rec.size))) {
        places = await placesIn(file); placesOf = file.size; at = places.get(id);
      }
      const own = at && await bytesOf(file, at, rec.size);
      // A backup made on a phone already hurt holds a piece of an older one in the photo's place: that one is lost here.
      if (!own || isContainerMagic(own)) continue;
      if (own.length < rec.size) throw new Error('its bytes were not there');
      const now = await media.get(id);                             // deleted meanwhile: it stays deleted
      if (!now) continue;
      await media.put({ ...now, blob: new Blob([own], { type: rec.mime || rec.blob.type }) });
      healed++;
    } catch (e) { broke = e; }                                    // one that cannot be read stops none of the others
  }
  if (broke) console.warn('A photo or voice note could not be read to be mended', broke);
  else await idb.put('meta', MARK, 1);
  return healed;
}

/** App start, once the page has settled; a backup or a restore waits until it is done. */
export function startMediaHeal() {
  setTimeout(() => {
    withBackupLockWithin(() => healMedia({ media: JournalMediaStore, idb: IDBAdapter }), 60000)
      .catch((/** @type {any} */ e) => console.warn('Mending photos and voice notes broke off', e));
  }, 6000);
}
