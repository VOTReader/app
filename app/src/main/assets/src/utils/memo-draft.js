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

/** How often the take so far is written down while recording. */
export const MEMO_DRAFT_EVERY_MS = 4000;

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
  const everyMs = opts.everyMs || MEMO_DRAFT_EVERY_MS;
  /** @type {string | null} */
  let id = null;
  let created = 0;
  let lastSize = 0;
  let timer = /** @type {any} */ (0);
  let running = false;
  let gone = false;
  let pending = 0;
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
    if (!snap || !snap.blob || !snap.blob.size || snap.blob.size === lastSize) return chain;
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
        (/** @type {string} */ newId) => { if (!id) id = newId || rec.id || null; },
        // Storage full or any failed write: quiet. The take goes on in memory, and the next write tries again.
        () => { if (lastSize === s.blob.size) lastSize = 0; },
      );
    }).catch(() => undefined).then(() => { pending--; });
    return chain;
  }

  return {
    /** Begin writing down: on a timer, when the page is hidden or left, and before a lazy-ask reload. */
    start() {
      if (running || gone) return;
      running = true;
      timer = setInterval(flush, everyMs);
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
      if (timer) { clearInterval(timer); timer = 0; }
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onHide);
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onLeave);
      if (unregister) { try { unregister(); } catch (_e) { /* best-effort */ } unregister = null; }
      return chain.then(() => id);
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
