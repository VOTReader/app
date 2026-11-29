/* ═══════════════════════════════════════════════════════════════════════
   backup-lock — the cross-tab backup mutex's name, and a read-only look at it
   ═══════════════════════════════════════════════════════════════════════
   W7 (sweep 2026-10-13). backup.js holds this Web Lock across every import,
   export, verify and Clear All. The boot hooks look at it before they touch
   what a restore leaves while it runs: use-restore-guard.js (the in-flight
   marker) and use-journal-media-sweep.js (the import staging and the orphan
   prune). A tab opened while another tab restores used to treat that
   restore's marker as a crash and sweep its staged media away. The lock is
   released by the browser when its tab dies, so a lock nobody holds plus a
   marker still set is a restore that really died. */

export const BACKUP_LOCK = 'votreader-backup-import';

/** Whether this browser can say who holds a Web Lock (Chromium 69+; the test shim cannot). */
export function canQueryBackupLock() {
  const locks = globalThis.navigator && globalThis.navigator.locks;
  return !!locks && typeof locks.query === 'function';
}

/**
 * True while any tab holds or waits for the backup lock. False when none does,
 * or when this browser cannot say (canQueryBackupLock false: the callers keep
 * their marker-only behaviour). A query that throws counts as held, so the
 * caller errs toward leaving data alone. Never rejects.
 * @returns {Promise<boolean>}
 */
export async function backupLockBusy() {
  if (!canQueryBackupLock()) return false;
  try {
    const snap = await globalThis.navigator.locks.query();
    /** @param {any} l */
    const ours = (l) => !!l && l.name === BACKUP_LOCK;
    return ((snap && snap.held) || []).some(ours) || ((snap && snap.pending) || []).some(ours);
  } catch (_e) {
    return true;
  }
}

/** How often a tab waiting on another tab's backup operation looks at the lock again. */
export const LOCK_POLL_MS = 2000;

/**
 * Run `fn` once the backup lock has been free for two looks in a row,
 * LOCK_POLL_MS apart. A restore that ends normally removes its marker moments
 * after it lets the lock go, so a marker still set after that belongs to a
 * restore whose tab died (Codex refuter, W7 round 1: a tab that only looked
 * once at boot never noticed). Polls for as long as the lock stays held.
 * Returns a cancel function.
 * @param {() => void} fn
 * @returns {() => void}
 */
export function whenBackupLockFree(fn) {
  let stopped = false;
  let freeOnce = false;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;
  const look = () => {
    timer = null;
    if (stopped) return;
    void backupLockBusy().then((busy) => {
      if (stopped) return;
      if (busy) freeOnce = false;
      else if (freeOnce) {
        stopped = true;
        try { fn(); } catch (_e) { /* the caller's work must not break the poll's caller */ }
        return;
      } else freeOnce = true;
      timer = setTimeout(look, LOCK_POLL_MS);
    });
  };
  timer = setTimeout(look, LOCK_POLL_MS);
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}

/**
 * Run `fn` while holding the backup lock, or skip it when another tab holds it.
 * W7 round 3 (Codex refuter): a staging clear decided on two free looks could
 * still wait in the media store's write queue and land after another tab's
 * restore took the lock and staged its first records. Under the lock, no
 * restore can start until the clear is done (it is told another backup
 * operation is running). Without Web Locks, `fn` simply runs.
 * @param {() => any} fn
 * @returns {Promise<boolean>} whether `fn` ran
 */
export function withBackupLockIfFree(fn) {
  const locks = globalThis.navigator && globalThis.navigator.locks;
  if (!locks || typeof locks.request !== 'function') return Promise.resolve(fn()).then(() => true);
  return locks.request(BACKUP_LOCK, { mode: 'exclusive', ifAvailable: true }, async (/** @type {any} */ lock) => {
    if (!lock) return false;
    await fn();
    return true;
  });
}

/**
 * Run `fn` holding the backup lock, waiting up to `ms` for it (merge-2, hub 11-28). The app's own housekeeping (the
 * journal media sweep a few seconds after boot) holds the lock for a moment; a tap that only took the lock when free
 * was refused then, and the reader was told another tab was busy. Past `ms` it gives up (false), and a grant that
 * comes later never runs `fn` (Node's locks ignore the abort signal, so a flag guards it too). Without Web Locks,
 * `fn` simply runs.
 * @param {() => any} fn
 * @param {number} ms
 * @returns {Promise<boolean>} whether `fn` ran
 */
export function withBackupLockWithin(fn, ms) {
  const locks = globalThis.navigator && globalThis.navigator.locks;
  if (!locks || typeof locks.request !== 'function') return Promise.resolve(fn()).then(() => true);
  let late = false;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { late = true; if (ctl) ctl.abort(); resolve(false); }, ms);
    /** @type {LockOptions} */ const opts = ctl ? { mode: 'exclusive', signal: ctl.signal } : { mode: 'exclusive' };
    locks.request(BACKUP_LOCK, opts, async (/** @type {any} */ lock) => {
      if (late || !lock) return;
      clearTimeout(timer);
      await fn();
      resolve(true);
    }).catch((/** @type {any} */ e) => { clearTimeout(timer); if (late || (e && e.name === 'AbortError')) resolve(false); else reject(e); });
  });
}
