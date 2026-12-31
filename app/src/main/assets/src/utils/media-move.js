// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   media-move — the photos and voice notes from before, brought to where Chrome's clearing does not reach (2026-12-27)
   ═══════════════════════════════════════════════════════════════════════
   Bundle-d; _entry-d.js starts it.

   New ones go to the kept place at once (stores/journal-media-store.js, TWO PLACES). These are the ones that already stood
   in the site's own database. A few seconds after a start, quietly, the newest first and one at a time:
     1. it is written to the kept place, onto the disk itself, unless the reader has deleted it since;
     2. it is read back from there and every byte is compared;
     3. only then does the old one go, and only if it is still the one that was read.
   A kill between any two of these leaves one or two whole copies, never none, and two are one item to the app; the next
   run goes on with them. There is never more than one of them on the phone twice, and one there is no room for stays
   where it is: the smaller ones still go, and the next start tries it again.

   The same id in both places with different bytes is a voice note that went on being recorded in one of them: the longer
   one is the reader's.

   A tab of an older build knows only the old place: it would show a moved photo as missing, with the way to delete it
   beside it, and leave it out of a backup. So nothing moves while one is open (a note being typed or a recording keeps
   such a tab from its update). One that does not answer is asleep or loading, and is waited for a few minutes only; a
   recording no entry has yet may be the one in its hand, and stays until the next start.

   The mark of such a recording goes with it ('unlinked'), from whichever place has it: only the journal on the disk says
   that an entry holds it now. That is asked at the end, for every one that is marked, for a mark can be left behind (the
   old place refused while Chrome cleared it, an older tab saved the entry, or a backup from before it was in one was restored
   and undone). Where nothing is moved it is asked all the same: with its mark left, a recording whose entry he deletes is offered
   again.
   ═══════════════════════════════════════════════════════════════════════ */

import { JournalMediaStore } from '../stores/journal-media-store.js';
import { commitNow } from '../stores/idb-chunks.js';
import { withBackupLockWithin } from './backup-lock.js';
import { olderTabs } from './sw-register.js';
import { notInHand } from './memo-draft.js';
import { NEW_ONES_KEPT } from '../stores/kept-step.js';

/** One tab moves at a time. */
const LOCK = 'vot-media-move';
const SLICE = 1 << 20;
const rest = (/** @type {number} */ ms) => new Promise((ok) => { setTimeout(ok, ms); });
const size = (/** @type {any} */ rec) => rec.blob.size;

/**
 * Whether the new copy is good, a piece at a time: 1 every byte is there (a longer one: it can be read to its end), 0 the
 * bytes are others, -1 it cannot be read whole. Rejects when it is the old one that cannot.
 * @param {Blob} was @param {Blob} is
 */
async function judge(was, is) {
  const piece = async (/** @type {Blob} */ b, /** @type {number} */ at) => new Uint8Array(await b.slice(at, at + SLICE).arrayBuffer());
  let good = 1;
  for (let at = 0; at < is.size; at += SLICE) {
    const x = await piece(is.size > was.size ? is : was, at), y = await piece(is, at).catch(() => x.slice(1));
    if (y.length !== Math.min(SLICE, is.size - at)) return -1;
    if (x.some((v, i) => v !== y[i])) good = 0;
  }
  return good;
}

/**
 * One of them (the three steps above).
 * @param {string} id @param {any} old @param {any} kept @param {any} ask  journal-media-store.js `places`
 * @param {number} room  one this large found no room in this run
 * @param {any} silent  a tab says nothing: no recording that is in no entry (one that a tab has in hand is never taken)
 * @returns {Promise<any>} its size when there was no room for it
 */
async function moveOne(id, old, kept, ask, room, silent) {
  const at = (/** @type {any} */ p) => ask(p, (/** @type {IDBTransaction} */ t) => t.objectStore('media').get(id));
  /** Takes it from a place, unless it was written to since it was read. */
  const drop = (/** @type {any} */ p, /** @type {any} */ rec) => ask(p, (/** @type {IDBTransaction} */ t) => {
    const media = t.objectStore('media'), now = media.get(id);
    now.onsuccess = () => {
      const left = now.result;
      if (left && size(left) === size(rec)) media.delete(id);
      commitNow(t);
    };
  }, true);
  const was = await at(old);
  if (!was || !was.blob || size(was) >= room || (was.unlinked && (silent || !(await notInHand([was])).length))) return;   // deleted meanwhile, or there is no room
  try {
    await ask(kept, (/** @type {IDBTransaction} */ t) => {
      const media = t.objectStore('media'), marks = t.objectStore('gone');
      const gone = marks.get(id), all = marks.get('*'), now = media.get(id);
      now.onsuccess = () => {
        const is = now.result;
        if (!gone.result && !all.result && (!is || size(is) < size(was))) media.put({ ...is, ...was });
        commitNow(t);
      };
    }, true);
  } catch (/** @type {any} */ e) { return e.name === 'QuotaExceededError' ? size(was) : Promise.reject(e); }
  const is = await at(kept);
  if (!is || size(is) < size(was)) return;                         // the reader deleted it, or replaced them all
  const good = await judge(was.blob, is.blob);
  if (good > 0) return drop(old, was);
  // The disk gives it back broken: the good one is the one to be read, and the next start tries again.
  if (good < 0 && size(is) === size(was)) return drop(kept, is);
}

/**
 * All that still stand in the old place. One that cannot be moved stops none of the others.
 * @param {number} [pause] between two of them, for the reader's own writes
 * @param {any} [silent]
 * @returns {Promise<any>}
 */
export async function moveMedia(pause = 150, silent) {
  return JournalMediaStore.places(async (old, kept, ask) => {
    let room = Infinity;
    for (const id of (await ask(old, (t) => t.objectStore('media').getAllKeys())).reverse()) {
      try { room = await moveOne(id, old, kept, ask, room, silent) || room; }
      catch (e) { console.warn('A photo or voice note stays where it was for now', e); }
      await rest(pause);
    }
    // Only now, when nothing that was read is still to be written, have the marks of what was deleted done their work. Under the
    // backup lock: an import that is putting its own in the place of all these leaves one that must stand (commitStaged).
    // (Not at the beginning too: a delete may still be on its way to the old place.)
    await withBackupLockWithin(() => ask(kept, (t) => t.objectStore('gone').clear(), true), 60000);
    await linkNamed();
  });
}
const linkNamed = async () => JournalStore.linkMediaWhenSaved((await JournalMediaStore.list()).filter((r) => r.unlinked).map((r) => r.id));

/** App start, once the page has settled. Where there is no kept place, no tab is asked and nothing moves. */
export async function startMediaMove() {
  await rest(8000);
  try {
    await JournalMediaStore.remind();
    if (!NEW_ONES_KEPT || !(/** @type {any} */ (navigator).storageBuckets)) return void await linkNamed();
    let older;
    for (let asked = 1; (older = await olderTabs()) && (older > 1 || asked < 4); asked++) await rest(60000);
    await navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => lock && moveMedia(150, older));
  } catch (e) { console.warn('Moving photos and voice notes broke off', e); }
}
