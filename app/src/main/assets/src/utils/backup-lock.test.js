/* backup-lock — W7 (sweep 2026-10-13): the boot hooks ask it whether another tab restores. */

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { BACKUP_LOCK, LOCK_POLL_MS, backupLockBusy, canQueryBackupLock, whenBackupLockFree, withBackupLockIfFree, withBackupLockWithin } from './backup-lock.js';

afterEach(() => { delete /** @type {any} */ (navigator.locks).query; });

describe('backupLockBusy', () => {
  it('names the lock backup.js holds across every import, export, verify and Clear All', () => {
    expect(BACKUP_LOCK).toBe('votreader-backup-import');
  });

  it('cannot say without a Web Locks query (the test shim): false, and canQueryBackupLock says so', async () => {
    expect(canQueryBackupLock()).toBe(false);
    expect(await backupLockBusy()).toBe(false);
  });

  it('true when a tab holds the backup lock, false when only other locks are held', async () => {
    /** @type {any} */ (navigator.locks).query = vi.fn()
      .mockResolvedValueOnce({ held: [{ name: BACKUP_LOCK, mode: 'exclusive' }], pending: [] })
      .mockResolvedValueOnce({ held: [{ name: 'vot-store:vot-history', mode: 'exclusive' }], pending: [] });
    expect(canQueryBackupLock()).toBe(true);
    expect(await backupLockBusy()).toBe(true);
    expect(await backupLockBusy()).toBe(false);
  });

  it('a query that throws counts as held, so a caller leaves the data alone', async () => {
    /** @type {any} */ (navigator.locks).query = vi.fn().mockRejectedValue(new Error('SecurityError'));
    expect(await backupLockBusy()).toBe(true);
  });

  it('a query that says nothing counts as free (no held or pending list)', async () => {
    /** @type {any} */ (navigator.locks).query = vi.fn().mockResolvedValue(null);
    expect(canQueryBackupLock()).toBe(true);
    expect(await backupLockBusy()).toBe(false);
  });
});

describe('whenBackupLockFree (W7 round 2: a restore whose tab dies after this tab looked)', () => {
  afterEach(() => { vi.useRealTimers(); });
  /** @param {() => boolean} held */
  function lockState(held) {
    /** @type {any} */ (navigator.locks).query = vi.fn(async () => ({ held: held() ? [{ name: BACKUP_LOCK, mode: 'exclusive' }] : [], pending: [] }));
  }

  it('runs once the lock has been free for two looks in a row, and only once', async () => {
    vi.useFakeTimers();
    let held = true;
    lockState(() => held);
    const fn = vi.fn();
    whenBackupLockFree(fn);
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS * 3);
    expect(fn).not.toHaveBeenCalled();             // held all along
    held = false;
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS);
    expect(fn).not.toHaveBeenCalled();             // free once is not enough
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS * 5);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('a lock taken again between two looks starts the count over', async () => {
    vi.useFakeTimers();
    const states = [false, true, false, false];
    lockState(() => (states.length ? /** @type {boolean} */ (states.shift()) : false));
    const fn = vi.fn();
    whenBackupLockFree(fn);
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS * 3);
    expect(fn).not.toHaveBeenCalled();             // free, held, free
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS);
    expect(fn).toHaveBeenCalledTimes(1);           // free, free
  });

  it('cancel stops the watch', async () => {
    vi.useFakeTimers();
    lockState(() => false);
    const fn = vi.fn();
    const cancel = whenBackupLockFree(fn);
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS);
    cancel();
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS * 4);
    expect(fn).not.toHaveBeenCalled();
  });

  it('cancel before the first look fires stops the watch at the door', async () => {
    vi.useFakeTimers();
    lockState(() => false);
    const fn = vi.fn();
    const cancel = whenBackupLockFree(fn);
    cancel();
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS * 3);
    expect(fn).not.toHaveBeenCalled();
  });

  it('cancel while a look waits on the lock state stops the watch mid-look', async () => {
    vi.useFakeTimers();
    /** @type {any} */ let resolveQuery;
    /** @type {any} */ (navigator.locks).query = vi.fn(() => new Promise((r) => { resolveQuery = r; }));
    const fn = vi.fn();
    const cancel = whenBackupLockFree(fn);
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS);
    cancel();
    resolveQuery({ held: [], pending: [] });
    await vi.advanceTimersByTimeAsync(LOCK_POLL_MS * 2);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('withBackupLockIfFree (W7 round 3: a queued staging clear vs a restore that just started)', () => {
  /** @type {any} */ let realRequest;
  afterEach(() => { if (realRequest) { /** @type {any} */ (navigator.locks).request = realRequest; realRequest = null; } });

  it('runs fn holding the backup lock', async () => {
    realRequest = navigator.locks.request;
    /** @type {any[]} */ const asked = [];
    /** @type {any} */ (navigator.locks).request = (/** @type {string} */ name, /** @type {any} */ opts, /** @type {any} */ cb) => { asked.push([name, opts]); return Promise.resolve(cb({ name })); };
    const fn = vi.fn().mockResolvedValue(undefined);
    expect(await withBackupLockIfFree(fn)).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(asked).toEqual([[BACKUP_LOCK, { mode: 'exclusive', ifAvailable: true }]]);
  });

  it('skips fn when another tab holds the lock', async () => {
    realRequest = navigator.locks.request;
    /** @type {any} */ (navigator.locks).request = (/** @type {string} */ _n, /** @type {any} */ _o, /** @type {any} */ cb) => Promise.resolve(cb(null));
    const fn = vi.fn();
    expect(await withBackupLockIfFree(fn)).toBe(false);
    expect(fn).not.toHaveBeenCalled();
  });

  it('runs fn when the browser has locks but no request (the test shim cannot)', async () => {
    realRequest = navigator.locks.request;
    /** @type {any} */ (navigator.locks).request = undefined;
    const fn = vi.fn().mockResolvedValue(undefined);
    expect(await withBackupLockIfFree(fn)).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

// merge-2 (hub 11-28): the app's own media sweep holds the backup lock for a moment a few seconds after boot; an Undo
// tapped then was refused as "another tab". withBackupLockWithin waits for the lock, up to a limit.

/** Web Locks as the browser has them for one name: a queue, and ifAvailable refuses while held or queued
 *  (vitest.setup.js's shim always queues, which would let a refuse-when-busy lock pass these tests). */
function faithfulLocks() {
  /** @type {Map<string, Promise<any>>} */ const tails = new Map();
  return {
    request(/** @type {string} */ name, /** @type {any} */ o, /** @type {any} */ c) {
      const cb = typeof o === 'function' ? o : c;
      const opts = typeof o === 'function' ? {} : (o || {});
      if (opts.ifAvailable && tails.has(name)) return Promise.resolve().then(() => cb(null));
      const run = (tails.get(name) || Promise.resolve()).then(() => cb({ name }));
      const tail = run.then(() => {}, () => {});
      tails.set(name, tail);
      tail.then(() => { if (tails.get(name) === tail) tails.delete(name); });
      return run;
    },
  };
}
let _realLocks = /** @type {any} */ (null);
const useFaithfulLocks = () => {
  beforeEach(() => { _realLocks = Object.getOwnPropertyDescriptor(navigator, 'locks'); Object.defineProperty(navigator, 'locks', { configurable: true, value: faithfulLocks() }); });
  afterEach(() => { if (_realLocks) Object.defineProperty(navigator, 'locks', _realLocks); });
};

describe('withBackupLockWithin', () => {
  useFaithfulLocks();
  const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  it('the fake refuses ifAvailable while held (so these tests can tell waiting from refusing)', async () => {
    let held; const isHeld = new Promise((r) => { held = r; });
    const hold = navigator.locks.request(BACKUP_LOCK, async () => { held(); await sleep(50); });
    await isHeld;
    expect(await withBackupLockIfFree(() => {})).toBe(false);
    await hold;
  });
  it('waits while this page holds the lock for 300 ms, then runs', async () => {
    let held; const isHeld = new Promise((r) => { held = r; });
    const hold = navigator.locks.request(BACKUP_LOCK, async () => { held(); await sleep(300); });
    await isHeld;
    const fn = vi.fn();
    const t0 = Date.now();
    expect(await withBackupLockWithin(fn, 3000)).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(250);
    await hold;
  });
  it('gives up past the limit, and a late grant never runs the work', async () => {
    let held; const isHeld = new Promise((r) => { held = r; });
    const hold = navigator.locks.request(BACKUP_LOCK, async () => { held(); await sleep(400); });
    await isHeld;
    const fn = vi.fn();
    expect(await withBackupLockWithin(fn, 100)).toBe(false);
    await hold; await sleep(50);
    expect(fn).not.toHaveBeenCalled();
  });
  it('runs at once when the lock is free', async () => {
    const fn = vi.fn();
    expect(await withBackupLockWithin(fn, 100)).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('runs fn at once when the browser has locks but no request', async () => {
    /** @type {any} */ (navigator.locks).request = undefined;
    const fn = vi.fn();
    expect(await withBackupLockWithin(fn, 100)).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('without AbortController the wait still gives up past the limit', async () => {
    let held; const isHeld = new Promise((r) => { held = r; });
    const hold = navigator.locks.request(BACKUP_LOCK, async () => { held(); await sleep(400); });
    await isHeld;
    /** @type {any} */ const realAC = globalThis.AbortController;
    try {
      /** @type {any} */ (globalThis).AbortController = undefined;
      const fn = vi.fn();
      expect(await withBackupLockWithin(fn, 100)).toBe(false);
      expect(fn).not.toHaveBeenCalled();
    } finally { /** @type {any} */ (globalThis).AbortController = realAC; }
    await hold;
  });

  it('a lock request that rejects with an abort error counts as not run', async () => {
    /** @type {any} */ (navigator.locks).request = () => { const e = new Error('aborted'); e.name = 'AbortError'; return Promise.reject(e); };
    const fn = vi.fn();
    expect(await withBackupLockWithin(fn, 1000)).toBe(false);
    expect(fn).not.toHaveBeenCalled();
  });

  it('a lock request that rejects with any other error rejects', async () => {
    /** @type {any} */ (navigator.locks).request = () => Promise.reject(new Error('boom'));
    const fn = vi.fn();
    await expect(withBackupLockWithin(fn, 1000)).rejects.toThrow('boom');
    expect(fn).not.toHaveBeenCalled();
  });

  it('a lock request rejected after the limit still counts as not run', async () => {
    /** @type {any} */ let rejectRequest;
    /** @type {any} */ (navigator.locks).request = () => new Promise((_resolve, reject) => { rejectRequest = reject; });
    const fn = vi.fn();
    const p = withBackupLockWithin(fn, 50);
    await sleep(120);
    rejectRequest(new Error('late boom'));
    expect(await p).toBe(false);
    expect(fn).not.toHaveBeenCalled();
  });

  it('a lock request rejected with no error still rejects', async () => {
    /** @type {any} */ (navigator.locks).request = () => Promise.reject(null);
    /** @type {any} */ let caught = 'unset';
    try { await withBackupLockWithin(() => {}, 1000); } catch (e) { caught = e; }
    expect(caught).toBeNull();
  });
});

/* The app's own tidying holds the lock for a moment after a start: a restore or a backup pressed then was told another
   tab was busy, and did nothing. */
describe('a restore or a backup while something holds the lock', () => {
  useFaithfulLocks();
  const g = /** @type {any} */ (globalThis);
  afterEach(() => { vi.useRealTimers(); delete g.heldByOtherTab; });
  const hold = async () => { /** @type {any} */ let free; await new Promise((r) => { void navigator.locks.request(BACKUP_LOCK, () => new Promise((go) => { free = go; r(undefined); })); }); return free; };

  for (const name of ['withImportLock', 'withBackupLock']) {
    it(`${name}: it runs once the tidying has let go`, async () => {
      const lock = /** @type {any} */ (await import('./backup.js'))[name], free = await hold(), ran = vi.fn(async () => 'done');
      const it = lock(ran);
      await new Promise((r) => { setTimeout(r, 30); });
      expect(ran).not.toHaveBeenCalled();
      free();
      await expect(it).resolves.toBe('done');
      expect(ran).toHaveBeenCalledTimes(1);
    });

    it(`${name}: another tab's restore turns out to be what held it: refused, nothing runs`, async () => {
      const lock = /** @type {any} */ (await import('./backup.js'))[name], free = await hold(), ran = vi.fn();
      const it = lock(ran);
      await new Promise((r) => { setTimeout(r, 30); });
      g.heldByOtherTab = () => true;
      free();
      await expect(it).rejects.toThrow(/already in progress/);
      expect(ran).not.toHaveBeenCalled();
    });
  }

  it('held on and on: refused in the end, and not run later', async () => {
    const { withImportLock, LOCK_WAIT_MS } = await import('./backup.js'), free = await hold(), ran = vi.fn();
    vi.useFakeTimers();
    const it = expect(withImportLock(ran)).rejects.toThrow(/already in progress/);
    await vi.advanceTimersByTimeAsync(LOCK_WAIT_MS + 10);
    await it;
    vi.useRealTimers();
    free();
    await new Promise((r) => { setTimeout(r, 30); });
    expect(ran).not.toHaveBeenCalled();
  });
});
