/* ═══════════════════════════════════════════════════════════════════════
   memo-draft — a voice memo still recording outlives a reload (lw-data-13)
   ═══════════════════════════════════════════════════════════════════════
   A take keeps its audio in memory until Finish (the web recorder's 250 ms
   chunks). The update reload waits for an open recording sheet (update-hold.js),
   but a reader's lazy ask after a takeover reloads at once (index.html, the
   11-20 ruling), and a kill or crash never waited for anything. Typed words ride
   note-draft.js; audio cannot be retyped, so the take so far is written down too.

   ONE record per take, in JournalMediaStore, marked `unlinked` like every take
   before its entry saves (journal-3) and carrying `draftFor` (the entry it was
   recorded in). It is rewritten in place every few seconds, at pause, when the
   page is hidden or left, and before a lazy-ask reload (beforeLazyReload, which
   gives it at most 1.5 s). After a reload the journal editor offers it back in
   that entry, and the Journal Hub lists it with every other unclaimed recording.

   Finish reuses the same id for the finished take, so a take leaves one record;
   it keeps `draftFor` until Save's entry is on disk (markLinked drops both). A confirmed discard deletes it. A failed
   write (storage full) is quiet: the take goes on in memory and the next write
   tries again. Nothing here leaves the device.
   ═══════════════════════════════════════════════════════════════════════ */

import { MEMOS_RECOVERED_EVENT } from './native-memo-recovery.js';
import { olderTabs } from './sw-register.js';

/* Takes still in the app's hands: being recorded, heard before Save, just discarded, or waiting for room. What the store
   holds under such an id is only the beginning of one, or about to go, so its entry and the Journal do not offer it back:
   added, it would stay a second long or be missing, and deleted, it would come back. The app's other tabs see it by a Web
   Lock of the take's name, which goes with this page however it ends. A take that is offered back is taken in hand the same
   way at the tap (takeUp), and one that an entry has taken in stays there until that entry is on the disk. */
const TAKE = 'vot-take:';
/** @type {Map<string, (() => void) | null>} */
const inHand = new Map();
/** @param {string} id */
export function takeInHand(id) { return inHand.has(id); }
/** @param {string | null | undefined} id @returns {Promise<boolean>} false: it is in someone's hands already */
export function holdTake(id) {
  if (!id || inHand.has(id)) return Promise.resolve(false);
  inHand.set(id, null);
  return new Promise((got) => {
    if (!navigator.locks) { got(true); return; }
    navigator.locks.request(TAKE + id, { ifAvailable: true }, (l) => {
      got(!!l);
      if (!l) inHand.delete(id);
      return l && inHand.has(id) ? new Promise((end) => { inHand.set(id, () => end(0)); }) : 0;
    }).catch(() => got(true));
  });
}
/** Which of these are in nobody's hands, in any tab. A tab of an older build cannot say what it has in its own: while one is open, none.
 *  @template {{ id: string }} T @param {T[]} takes @returns {Promise<T[]>} */
export async function notInHand(takes) {
  /** @type {any} */ let q = null;
  try { q = await navigator.locks.query(); } catch (_e) { /* this tab's own, then */ }
  const held = new Set(((q && q.held) || []).map((/** @type {any} */ l) => l.name));
  const free = takes.filter((r) => !inHand.has(r.id) && !held.has(TAKE + r.id));
  return free.length && (await olderTabs()) > 1 ? [] : free;
}
const ENTRY = 'vot-entry:';
/** An entry open in an editor, for the app's other tabs to see. @param {string} id @returns {() => void} it closed */
export function holdEntry(id) {
  let close = () => {};
  const open = new Promise((end) => { close = () => end(0); });
  if (navigator.locks) navigator.locks.request(ENTRY + id, { mode: 'shared' }, () => open).catch(() => {});
  return close;
}
const _app = () => /** @type {any} */ (globalThis);
/** A take that was offered back, asked for again at the tap: this page's from now on (letTakeGo), or false where another tab
 *  has it, or an entry by now (on the disk: another tab's). `own`: this page may have it already.
 *  @param {string} id @param {boolean} [own] @returns {Promise<boolean>} */
export async function takeUp(id, own) {
  if (!(await holdTake(id)) && !(own && inHand.has(id))) return false;
  const J = _app().JournalStore;
  return !(await J.mediaIdsOnDisk()).concat(J.collectAllMediaIds()).includes(id);
}
/** Deletes a photo or recording that no entry names, unless another tab has it in hand. No tab saves its journal meanwhile. Where
 *  the disk does not say, it stays (and rejects). `eid`: the entry it was cut from. While that is open elsewhere too it stays for the
 *  weekly sweep: a caption written under it there brings its part back. @param {string} id @param {boolean} [own] @param {string} [eid] */
export async function dropMedia(id, own, eid) {
  const J = _app().JournalStore;
  const drop = () => J.withSavesHeld(async () => { if (await takeUp(id, own)) await _app().JournalMediaStore.delete(id); });
  try {
    await J.whenSaved();
    await (eid && navigator.locks ? navigator.locks.request(ENTRY + eid, { ifAvailable: true }, (alone) => alone && drop()) : drop());
  } finally { letTakeGo(id); }
}
/** The sheet is done with it. `kept`: it went without Save or Discard, and the take is offered back from now on.
 *  @param {string | null | undefined} id @param {boolean} [kept] */
export function letTakeGo(id, kept) {
  const end = id && inHand.get(id);
  if (id) inHand.delete(id);
  if (end) end();
  if (id && kept) window.dispatchEvent(new CustomEvent(MEMOS_RECOVERED_EVENT, { detail: { count: 1 } }));
}

/** An app update waits until the returned release runs. @returns {() => void} */
function holdUpdate() {
  const hold = /** @type {any} */ (globalThis).holdUpdateReload;
  return typeof hold === 'function' ? hold('recording') : () => {};
}

const ROOM_MS = 5000;
/**
 * A finished take whose sheet went away while there was no room for it (the "Open Your data" of the word that said so, a
 * link): saved as soon as there is, and then its entry offers it back. Only this page holds it, so an app update waits.
 * @param {any} record
 */
export function saveWhenRoom(record) {
  const g = /** @type {any} */ (globalThis);
  holdTake(record.id);
  const letUpdate = holdUpdate();
  const go = () => g.JournalMediaStore.put(record).then((/** @type {string} */ id) => {
    letUpdate();
    // The phone's own file of it goes, as after any save (journal-3): the next start would take it in once more.
    if (record.sourceName) { try { g.PlatformBridge.nativeDeleteRecording(record.sourceName); } catch (_e) { /* housekeeping only */ } }
    letTakeGo(record.id || id, true);
  }, () => { setTimeout(go, ROOM_MS); });
  go();
}

/** How often the take so far is written down while it is small. */
export const MEMO_DRAFT_EVERY_MS = 4000;
/** The first write comes sooner (some 16 KB by then): a take cut off after two or three seconds was gone whole. */
const FIRST_MS = 1000;

/**
 * The wait before the next timed write, by the size of the take so far (lw-data-13b). Each write
 * rewrites the whole take: measured 12-03 in Chrome, Opus records at 126 kbps (~0.95 MB a minute),
 * and a re-put of a 60-minute take (57 MB) took ~1 s plus ~0.8 s to build its snapshot. Every 4 s
 * that is ~25 GB written over the hour; these steps make it ~2 GB and keep each write a few
 * percent of its wait. A kill loses at most one step; hide, pagehide, pause and the lazy-reload
 * flush write at once whatever the size.
 * @param {number} bytes
 * @returns {number}
 */
export function draftEveryMs(bytes) {
  if (bytes < 1e6) return MEMO_DRAFT_EVERY_MS;     // under ~1 min
  if (bytes < 10e6) return 15000;                  // under ~10 min: ~0.2 s per write
  if (bytes < 30e6) return 30000;                  // under ~30 min
  return 60000;
}

/**
 * @typedef {{ blob: Blob, durMs: number, mime: string }} MemoSnapshot
 * @typedef {{
 *   store: any,
 *   snapshot: () => (MemoSnapshot | null),
 *   owner?: string | null,
 *   everyMs?: number,
 * }} MemoDraftOpts
 */

/**
 * @param {MemoDraftOpts} opts
 */
export function createMemoDraft(opts) {
  const store = opts.store;
  const fixedMs = opts.everyMs || 0;   // a caller's fixed beat; else draftEveryMs by size
  /** @type {string | null} */
  let id = null;
  let created = 0;
  let lastSize = 0;
  let seenSize = 0;     // the take's size at the last look: the timer's step (a failed write still backs off)
  let timer = /** @type {any} */ (0);
  let running = false;
  let gone = false;
  let pending = 0;
  /** What the last write could not put down (no room), whole. @type {any} */
  let unsaved = null;
  /** @type {Promise<any>} */
  let chain = Promise.resolve();
  /** @type {(() => void) | null} */
  let unregister = null;

  const onHide = () => { if (typeof document === 'undefined' || document.visibilityState === 'hidden') flush(); };
  const onLeave = () => { flush(); };

  /** Write the take so far. The snapshot is taken NOW; the write queues behind any earlier one. */
  function flush() {
    if (!running || gone || !store || typeof store.put !== 'function') return chain;
    /** @type {MemoSnapshot | null} */
    let snap = null;
    try { snap = opts.snapshot(); } catch (_e) { snap = null; }
    if (!snap || !snap.blob || !snap.blob.size) return chain;
    seenSize = snap.blob.size;
    if (snap.blob.size === lastSize) return chain;
    lastSize = snap.blob.size;
    const s = snap;
    pending++;
    chain = chain.then(() => {
      if (gone) return undefined;
      if (!created) created = Date.now();
      /** @type {any} */
      const rec = {
        type: 'audio',
        blob: s.blob,
        mime: s.blob.type || s.mime || 'audio/webm',
        duration: Math.max(1, Math.round((s.durMs || 0) / 1000)),
        created,
        unlinked: true,
        draftFor: opts.owner || '',
      };
      if (id) rec.id = id;
      return store.put(rec).then(
        (/** @type {string} */ newId) => { unsaved = null; if (!id) { id = newId || rec.id || null; holdTake(id); } },
        // Storage full or any failed write: quiet. The take goes on in memory, and the next write tries again.
        () => { unsaved = rec; if (lastSize === s.blob.size) lastSize = 0; },
      );
    }).catch(() => undefined).then(() => { pending--; });
    return chain;
  }

  function arm() {
    timer = setTimeout(tick, fixedMs || (seenSize ? draftEveryMs(seenSize) : FIRST_MS));
  }
  function tick() {
    timer = 0;
    if (!running || gone) return;
    flush();
    arm();
  }

  return {
    /** Begin writing down: on a timer (backing off as the take grows), when the page is hidden or left, and before a lazy-ask reload. */
    start() {
      if (running || gone) return;
      running = true;
      arm();
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onHide);
      if (typeof window !== 'undefined') window.addEventListener('pagehide', onLeave);
      const reg = /** @type {any} */ (globalThis).beforeLazyReload;
      if (typeof reg === 'function') unregister = reg(flush);
    },
    flush,
    /**
     * Stop writing. Resolves with the draft's id (null when nothing was written) once every write has landed,
     * so the finished take can be put under the same id and no second record is left behind.
     * @returns {Promise<string | null>}
     */
    stop() {
      running = false;
      if (timer) { clearTimeout(timer); timer = 0; }
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onHide);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onLeave);
      if (unregister) { try { unregister(); } catch (_e) { /* best-effort */ } unregister = null; }
      return chain.then(() => id);
    },
    /**
     * The page went with the take still running: write it as it stands, and its entry offers it back. With no room for
     * it, it waits for room, like a finished one.
     * @returns {Promise<void>}
     */
    keep() {
      const letUpdate = holdUpdate();
      flush();
      return this.stop().then((did) => {
        if (unsaved) saveWhenRoom(unsaved); else letTakeGo(did, true);
        letUpdate();
      });
    },
    /**
     * The reader threw the take away: stop, and delete what was written.
     * @returns {Promise<void>}
     */
    discard() {
      const done = this.stop();
      gone = true;
      return done.then((did) => {
        if (did && store && typeof store.delete === 'function') return store.delete(did);
        return undefined;
      }).catch(() => undefined);
    },
    /** @returns {string | null} */
    id() { return id; },
    /** The draft's id when no write is in flight (null: none was written); undefined while one is. */
    idNow() { return pending ? undefined : id; },
  };
}
