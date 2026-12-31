/* useJournalMediaSweep — boot (+4s) hygiene sweep.
   ─────────────────────────────────────────────────────────────────────
   Two independent halves share one deferred timer slot:

     A) storage-backup-5 — sweep JournalMediaStore's import-staging store
        when no restore is in flight (RESTORE_INFLIGHT_KEY absent). A v3
        restore killed mid-stream never reaches commitImportReplace/
        commitImportMerge (the only things that otherwise clear staging),
        so the staged duplicate would sit forever without this.
     B) the pre-existing orphan sweep — prune live JournalMediaStore blobs
        no journal entry references any more, but only once JournalStore
        has fully hydrated.

   Both run from the SAME 4s setTimeout, independently guarded — the
   staging sweep runs even when JournalStore is undefined/not ready, and
   the orphan sweep runs even when the staging sweep itself throws. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useJournalMediaSweep } from './use-journal-media-sweep.js';
import { RESTORE_INFLIGHT_KEY } from './use-restore-guard.js';
import { heldLongEnough, ORPHANS_SEEN_KEY, ORPHAN_HOLD_MS } from './use-journal-media-sweep.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../stores/journal-media-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalMediaStore() { return /** @type {any} */ (globalThis).JournalMediaStore; } }; });
vi.mock('../stores/journal-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStore() { return /** @type {any} */ (globalThis).JournalStore; } }; });
// data-1: the prune waits for this boot's health verdict; healthy unless a case says otherwise.
// MED 4: the native memo recovery rides this timer; spied here, tested in utils/native-memo-recovery.test.js.
vi.mock('../utils/native-memo-recovery.js', () => ({ recoverNativeMemos: vi.fn(() => Promise.resolve(0)), MEMOS_RECOVERED_EVENT: 'vot-native-memos-recovered' }));
import { recoverNativeMemos } from '../utils/native-memo-recovery.js';
vi.mock('../utils/data-safety.js', () => ({
  whenJudged: () => /** @type {any} */ (globalThis).__verdict || Promise.resolve('snapshotted'),
  judgedHealthy: (/** @type {string} */ v) => v === 'snapshotted' || v === 'fresh',
}));

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete /** @type {any} */ (globalThis).JournalMediaStore;
  delete /** @type {any} */ (globalThis).JournalStore;
  delete /** @type {any} */ (globalThis).__verdict;
});

describe('useJournalMediaSweep — storage-backup-5: stale import-staging cleanup', () => {
  it('REPRO: sweeps import-staging 4s after boot when no restore is in flight', async () => {
    const abortImportReplace = vi.fn().mockResolvedValue(undefined);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace };

    renderHook(() => useJournalMediaSweep());
    expect(abortImportReplace).not.toHaveBeenCalled(); // deferred, not immediate

    await vi.advanceTimersByTimeAsync(4000);

    expect(abortImportReplace).toHaveBeenCalledTimes(1);
  });

  it('does NOT sweep staging while a restore is genuinely in flight (marker present)', async () => {
    localStorage.setItem(RESTORE_INFLIGHT_KEY, String(Date.now()) + ':x');
    const abortImportReplace = vi.fn().mockResolvedValue(undefined);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace };

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);

    // Safety-critical: a live restore's staged blobs must never be wiped
    // out from under it.
    expect(abortImportReplace).not.toHaveBeenCalled();
  });

  it('does not throw when JournalMediaStore is unavailable', async () => {
    renderHook(() => useJournalMediaSweep());
    await expect(vi.advanceTimersByTimeAsync(4000)).resolves.not.toThrow();
  });

  it('a rejected abortImportReplace is caught (does not crash the timer callback)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    /** @type {any} */ (globalThis).JournalMediaStore = {
      abortImportReplace: vi.fn().mockRejectedValue(new Error('boom')),
    };

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);

    expect(warn.mock.calls.some((a) => /Stale import-staging sweep failed/.test(String(a[0])))).toBe(true);
  });

  it('unmounting before 4s cancels the sweep entirely', async () => {
    const abortImportReplace = vi.fn().mockResolvedValue(undefined);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace };

    const { unmount } = renderHook(() => useJournalMediaSweep());
    unmount();
    await vi.advanceTimersByTimeAsync(5000);

    expect(abortImportReplace).not.toHaveBeenCalled();
  });
});

describe('useJournalMediaSweep — pre-existing orphan sweep (regression guard)', () => {
  function fakeMediaStore(overrides) {
    return {
      abortImportReplace: vi.fn().mockResolvedValue(undefined),
      pruneOrphans: vi.fn().mockResolvedValue(0),
      unclaimed: async () => [],
      ...overrides,
    };
  }

  it('prunes orphaned media once JournalStore is loaded', async () => {
    const pruneOrphans = vi.fn().mockResolvedValue(2);
    /** @type {any} */ (globalThis).JournalMediaStore = fakeMediaStore({ pruneOrphans });
    /** @type {any} */ (globalThis).JournalStore = {
      isReady: () => true,
      getState: () => 'loaded',
      collectAllMediaIds: () => ['a', 'b'],
    };

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);

    expect(pruneOrphans).toHaveBeenCalledWith(['a', 'b'], expect.any(Number), undefined, expect.any(Function));
  });

  it('the journal came back short: what lost its entry is offered in the Journal again, once; an ordinary orphan is not', async () => {
    const order = [], heard = () => { order.push('told'); };
    window.addEventListener('vot-native-memos-recovered', heard);
    const start = async (/** @type {string[]} */ ids) => {
      /** @type {any} */ (globalThis).JournalMediaStore = fakeMediaStore({
        pruneOrphans: async (/** @type {any} */ _r, /** @type {any} */ _at, /** @type {any} */ _more, /** @type {any} */ mayDelete) => { mayDelete(ids, null); return 0; },
        markLost: async (/** @type {string[]} */ lost) => { await Promise.resolve(); order.push(lost.join()); },
      });
      /** @type {any} */ (globalThis).JournalStore = { isReady: () => true, getState: () => 'loaded', collectAllMediaIds: () => [], letGo: (/** @type {string} */ id) => id === 'thrown away since' };
      const { unmount } = renderHook(() => useJournalMediaSweep());
      await vi.advanceTimersByTimeAsync(4100);
      unmount();
    };
    await start(['deleted']);
    expect(order).toEqual([]);
    localStorage.setItem(ORPHANS_SEEN_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(ORPHANS_SEEN_KEY)), '*': 1 }));
    await start(['deleted', 'lost', 'lost too', 'thrown away since']);
    await start(['deleted', 'lost', 'lost too', 'later']);
    expect(order).toEqual(['lost,lost too', 'told']);
    window.removeEventListener('vot-native-memos-recovered', heard);
  });

  it('a recording on offer whose entry came back (a backup file) is linked again: it is not offered once that entry is deleted', async () => {
    /** @type {any} */ (globalThis).JournalMediaStore = fakeMediaStore({ unclaimed: async () => [{ id: 'back' }, { id: 'still lost' }] });
    const linkMediaWhenSaved = vi.fn().mockResolvedValue(['back']);
    /** @type {any} */ (globalThis).JournalStore = { isReady: () => true, getState: () => 'loaded', collectAllMediaIds: () => ['back'], linkMediaWhenSaved };
    const { unmount } = renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4100);
    unmount();
    expect(linkMediaWhenSaved.mock.calls).toEqual([[['back', 'still lost']]]);   // those the disk names (journal-store.test.js)
  });

  it('a part deleted before the app was killed in the background takes its marks at the next start, once', async () => {
    const purgeBlockMarks = vi.fn();
    localStorage.setItem('vot-journal-cut', JSON.stringify({ b1: ['e1', 1] }));
    /** @type {any} */ (globalThis).JournalMediaStore = fakeMediaStore();
    /** @type {any} */ (globalThis).JournalStore = { isReady: () => true, getState: () => 'loaded', collectAllMediaIds: () => [], purgeBlockMarks };

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);

    expect(purgeBlockMarks.mock.calls).toEqual([['e1', 'b1']]);
    expect(localStorage.getItem('vot-journal-cut')).toBeNull();
  });

  it('also keeps what the stored journal names, read under the journal save lock (a sibling tab, review 11-26)', async () => {
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    const held = vi.fn((fn) => fn());
    /** @type {any} */ (globalThis).JournalMediaStore = fakeMediaStore({ pruneOrphans });
    /** @type {any} */ (globalThis).JournalStore = {
      isReady: () => true,
      getState: () => 'loaded',
      collectAllMediaIds: () => ['a'],
      mediaIdsOnDisk: () => Promise.resolve(['b']),
      withSavesHeld: held,
    };

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);

    expect(held).toHaveBeenCalledTimes(1);
    expect(pruneOrphans).toHaveBeenCalledWith(['a'], expect.any(Number), expect.any(Function), expect.any(Function));
    await expect(pruneOrphans.mock.calls[0][2]()).resolves.toEqual(['b']);
  });

  it('skips the orphan prune when JournalStore is not ready (degraded/pending)', async () => {
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    /** @type {any} */ (globalThis).JournalMediaStore = fakeMediaStore({ pruneOrphans });
    /** @type {any} */ (globalThis).JournalStore = {
      isReady: () => false,
      getState: () => 'degraded',
      collectAllMediaIds: () => ['a'],
    };

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);

    expect(pruneOrphans).not.toHaveBeenCalled();
  });

  it('the staging sweep and the orphan sweep both run from the same timer, independently', async () => {
    const abortImportReplace = vi.fn().mockResolvedValue(undefined);
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    /** @type {any} */ (globalThis).JournalMediaStore = fakeMediaStore({ abortImportReplace, pruneOrphans });
    /** @type {any} */ (globalThis).JournalStore = {
      isReady: () => true,
      getState: () => 'loaded',
      collectAllMediaIds: () => [],
    };

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);

    expect(abortImportReplace).toHaveBeenCalledTimes(1);
    expect(pruneOrphans).toHaveBeenCalledTimes(1);
  });
});

/* W7 (sweep 2026-10-13): tab A restores a backup with media; tab B opens. Four
   seconds later B's sweep emptied A's import staging, so A's exact replace
   cleared live media and copied in only what was left. And B's orphan prune runs
   on B's journal, loaded before A's entries landed, so it would reclaim A's
   imported media. The backup Web Lock says a restore is live in another tab. */
describe('useJournalMediaSweep — W7: a restore live in another tab', () => {
  afterEach(() => { delete /** @type {any} */ (navigator.locks).query; });
  /** @param {() => boolean} held */
  function lockState(held) {
    /** @type {any} */ (navigator.locks).query = vi.fn(async () => ({
      held: held() ? [{ name: 'votreader-backup-import', mode: 'exclusive' }] : [], pending: [],
    }));
  }
  function loadedJournal() {
    return { isReady: () => true, getState: () => 'loaded', collectAllMediaIds: () => ['old'] };
  }
  /** Let the sweep's lock look (a microtask chain) settle after the timer fires. */
  async function settle() { for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0); }

  it('leaves the staging and the live media alone while another tab holds the backup lock', async () => {
    lockState(() => true);
    const abortImportReplace = vi.fn().mockResolvedValue(undefined);
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace, pruneOrphans };
    /** @type {any} */ (globalThis).JournalStore = loadedJournal();

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);
    await settle();

    expect(abortImportReplace).not.toHaveBeenCalled();
    expect(pruneOrphans).not.toHaveBeenCalled();
  });

  it('skips the orphan prune when a restore was live at boot, even if it ended before the sweep', async () => {
    let held = true;
    lockState(() => held);
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace: vi.fn().mockResolvedValue(undefined), pruneOrphans };
    /** @type {any} */ (globalThis).JournalStore = loadedJournal();

    renderHook(() => useJournalMediaSweep());
    await settle();
    held = false;                      // the other tab's restore finished and it reloaded
    await vi.advanceTimersByTimeAsync(4000);
    await settle();

    expect(pruneOrphans).not.toHaveBeenCalled();
  });

  it('sweeps as before when no tab holds the lock', async () => {
    lockState(() => false);
    const abortImportReplace = vi.fn().mockResolvedValue(undefined);
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace, pruneOrphans };
    /** @type {any} */ (globalThis).JournalStore = loadedJournal();

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);
    await settle();

    expect(abortImportReplace).toHaveBeenCalledTimes(1);
    expect(pruneOrphans).toHaveBeenCalledWith(['old'], expect.any(Number), undefined, expect.any(Function));
  });
});

describe('useJournalMediaSweep — W7 round 2: the restoring tab dies while this one is open', () => {
  afterEach(() => { delete /** @type {any} */ (navigator.locks).query; });

  it('sweeps the staging a dead restore left once the lock has stayed free; the orphan prune stays off', async () => {
    localStorage.setItem(RESTORE_INFLIGHT_KEY, 'tok-A');
    let held = true;
    /** @type {any} */ (navigator.locks).query = vi.fn(async () => ({
      held: held ? [{ name: 'votreader-backup-import', mode: 'exclusive' }] : [], pending: [],
    }));
    const abortImportReplace = vi.fn().mockResolvedValue(undefined);
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace, pruneOrphans };
    /** @type {any} */ (globalThis).JournalStore = { isReady: () => true, getState: () => 'loaded', collectAllMediaIds: () => [] };

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);
    await vi.advanceTimersByTimeAsync(6000);
    expect(abortImportReplace).not.toHaveBeenCalled();
    held = false;                                  // tab A died: its marker stays, its staging is stale
    await vi.advanceTimersByTimeAsync(5000);

    expect(abortImportReplace).toHaveBeenCalledTimes(1);
    expect(pruneOrphans).not.toHaveBeenCalled();
  });
});

describe('useJournalMediaSweep — W7 round 3: the staging clear runs under the backup lock', () => {
  /** @type {any} */ let realRequest = null;
  afterEach(() => {
    delete /** @type {any} */ (navigator.locks).query;
    if (realRequest) { /** @type {any} */ (navigator.locks).request = realRequest; realRequest = null; }
  });

  it('does not clear staging when another tab took the lock between the look and the clear', async () => {
    /** @type {any} */ (navigator.locks).query = vi.fn(async () => ({ held: [], pending: [] }));
    realRequest = navigator.locks.request;
    /** @type {any} */ (navigator.locks).request = (/** @type {string} */ _n, /** @type {any} */ _o, /** @type {any} */ cb) => Promise.resolve(cb(null));
    const abortImportReplace = vi.fn().mockResolvedValue(undefined);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace, pruneOrphans: vi.fn().mockResolvedValue(0) };

    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);
    for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(0);

    expect(abortImportReplace).not.toHaveBeenCalled();
  });
});

describe('useJournalMediaSweep — data-1: the prune waits for a healthy verdict', () => {
  const readyJournal = () => ({ isReady: () => true, getState: () => 'loaded', collectAllMediaIds: () => [] });

  it('REPRO: a journal that loaded short (verdict damaged) prunes nothing; the staging sweep still runs', async () => {
    /** @type {any} */ (globalThis).__verdict = Promise.resolve('damaged');
    const abortImportReplace = vi.fn().mockResolvedValue(undefined);
    const pruneOrphans = vi.fn().mockResolvedValue(3);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace, pruneOrphans };
    /** @type {any} */ (globalThis).JournalStore = readyJournal();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(10000);
    expect(abortImportReplace).toHaveBeenCalledTimes(1);
    expect(pruneOrphans).not.toHaveBeenCalled();
  });

  it('does not prune before the verdict comes (HydrationGate judges after this timer)', async () => {
    /** @type {(v: string) => void} */ let judge = () => {};
    /** @type {any} */ (globalThis).__verdict = new Promise((r) => { judge = r; });
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace: vi.fn().mockResolvedValue(undefined), pruneOrphans };
    /** @type {any} */ (globalThis).JournalStore = readyJournal();
    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4500);
    expect(pruneOrphans).not.toHaveBeenCalled();
    judge('fresh');
    await vi.advanceTimersByTimeAsync(1);
    expect(pruneOrphans).toHaveBeenCalledTimes(1);
  });

  it('a restore that began while the verdict was pending stops the prune', async () => {
    /** @type {(v: string) => void} */ let judge = () => {};
    /** @type {any} */ (globalThis).__verdict = new Promise((r) => { judge = r; });
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace: vi.fn().mockResolvedValue(undefined), pruneOrphans };
    /** @type {any} */ (globalThis).JournalStore = readyJournal();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4500);
    localStorage.setItem(RESTORE_INFLIGHT_KEY, String(Date.now()) + ':x');
    judge('snapshotted');
    await vi.advanceTimersByTimeAsync(1);
    expect(pruneOrphans).not.toHaveBeenCalled();
  });

  it('unmounted before the verdict: no prune', async () => {
    /** @type {(v: string) => void} */ let judge = () => {};
    /** @type {any} */ (globalThis).__verdict = new Promise((r) => { judge = r; });
    const pruneOrphans = vi.fn().mockResolvedValue(0);
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace: vi.fn().mockResolvedValue(undefined), pruneOrphans };
    /** @type {any} */ (globalThis).JournalStore = readyJournal();
    const { unmount } = renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4500);
    unmount();
    judge('snapshotted');
    await vi.advanceTimersByTimeAsync(1);
    expect(pruneOrphans).not.toHaveBeenCalled();
  });
});

describe('useJournalMediaSweep — MED 4: Android voice memos the app let go are taken in', () => {
  const stores = () => {
    /** @type {any} */ (globalThis).JournalMediaStore = { abortImportReplace: vi.fn().mockResolvedValue(undefined), pruneOrphans: vi.fn().mockResolvedValue(0) };
    /** @type {any} */ (globalThis).JournalStore = { isReady: () => true, getState: () => 'ready', collectAllMediaIds: () => [] };
  };
  beforeEach(() => { /** @type {any} */ (recoverNativeMemos).mockClear(); });

  it('runs once, 4 s after boot, when no restore is live', async () => {
    stores();
    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(3999);
    expect(recoverNativeMemos).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(recoverNativeMemos).toHaveBeenCalledTimes(1);
  });

  it('REPRO (emulator): runs although the staging clear holds the backup lock at that moment', async () => {
    stores();
    // A lock manager like the browser's: one holder; ifAvailable gets null while it is held; others wait in turn.
    /** @type {string | null} */
    let held = null;
    /** @type {Array<() => void>} */
    const queue = [];
    const locks = {
      query: async () => ({ held: held ? [{ name: held }] : [], pending: [] }),
      request: (/** @type {string} */ name, /** @type {any} */ opts, /** @type {any} */ cb) => {
        if (typeof opts === 'function') { cb = opts; opts = {}; }
        if (held && opts.ifAvailable) return Promise.resolve(cb(null));
        return new Promise((resolve, reject) => {
          const run = () => {
            held = name;
            Promise.resolve().then(() => cb({ name })).then(resolve, reject).finally(() => { held = null; const next = queue.shift(); if (next) next(); });
          };
          if (held) queue.push(run); else run();
        });
      },
    };
    /** @type {any} */ (globalThis).JournalMediaStore.abortImportReplace = vi.fn(() => new Promise((r) => setTimeout(r, 50)));
    vi.stubGlobal('navigator', { ...globalThis.navigator, locks });
    try {
      renderHook(() => useJournalMediaSweep());
      await vi.advanceTimersByTimeAsync(4000);
      await vi.advanceTimersByTimeAsync(200);
      expect(/** @type {any} */ (globalThis).JournalMediaStore.abortImportReplace).toHaveBeenCalledTimes(1);
      expect(recoverNativeMemos).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('never while a restore is live: a replace would wipe what it put after the phone let the file go', async () => {
    stores();
    localStorage.setItem(RESTORE_INFLIGHT_KEY, String(Date.now()) + ':x');
    renderHook(() => useJournalMediaSweep());
    await vi.advanceTimersByTimeAsync(4000);
    expect(recoverNativeMemos).not.toHaveBeenCalled();
  });
});

describe('heldLongEnough and an older build that does not see the kept place (2026-12-27)', () => {
  const D = 86400000;
  /** An older build's sweep: it sees only what stands in the old place, and writes the list anew. */
  const older = (ids, now) => heldLongEnough(ids, now, null);
  beforeEach(() => { localStorage.removeItem(ORPHANS_SEEN_KEY); });

  it('what had to be kept is kept still after an older build wrote the list without it', () => {
    localStorage.setItem(ORPHANS_SEEN_KEY, JSON.stringify({ '*': 1 }));       // the journal came back short
    expect(heldLongEnough(['lost'], 0, ['lost', 'b'])).toEqual([]);
    older([], D);
    expect(heldLongEnough(['lost'], 2 * D, ['lost', 'b'])).toEqual([]);
    expect(heldLongEnough(['lost'], 60 * D, ['lost', 'b'])).toEqual([]);
  });

  it('the older build met the short journal itself: what it could not see is kept too', () => {
    localStorage.setItem(ORPHANS_SEEN_KEY, JSON.stringify({ '*': 1 }));
    older(['x'], 0);
    for (const now of [D, 60 * D]) expect(heldLongEnough(['x', 'lost'], now, ['lost'])).toEqual([]);
  });

  it('otherwise an orphan in the kept place has its week like any other', () => {
    heldLongEnough([], 0, ['a']);
    expect(heldLongEnough(['a', 'b'], D, ['a'])).toEqual([]);
    expect(heldLongEnough(['a', 'b'], D + ORPHAN_HOLD_MS, ['a'])).toEqual(['a', 'b']);
  });
});

describe('heldLongEnough — data-1 mark-then-sweep', () => {
  beforeEach(() => { localStorage.clear(); });
  const D = 86400000;

  it('a blob first seen unreferenced goes only once it stayed so for a week of healthy boots', () => {
    expect(heldLongEnough(['x', 'y'], 1000)).toEqual([]);
    expect(heldLongEnough(['x', 'y'], 1000 + 3 * D)).toEqual([]);
    expect(heldLongEnough(['x', 'y'], 1000 + ORPHAN_HOLD_MS)).toEqual(['x', 'y']);
    expect(JSON.parse(localStorage.getItem(ORPHANS_SEEN_KEY) || '{}')).toEqual({});
  });

  it('a blob referenced again (Restore brought its entry back) starts over', () => {
    heldLongEnough(['x'], 0);
    heldLongEnough([], 2 * D);                    // referenced on this boot: forgotten
    expect(heldLongEnough(['x'], ORPHAN_HOLD_MS)).toEqual([]);
    expect(heldLongEnough(['x'], 2 * ORPHAN_HOLD_MS)).toEqual(['x']);  // a week from the new mark
  });

  it('a mark from the future (clock moved back) or a broken record deletes nothing yet', () => {
    localStorage.setItem(ORPHANS_SEEN_KEY, JSON.stringify({ x: 99 * D }));
    expect(heldLongEnough(['x'], D)).toEqual([]);
    localStorage.setItem(ORPHANS_SEEN_KEY, '{broken');
    expect(heldLongEnough(['x'], 50 * D)).toEqual([]);
  });

  it('the journal came back short (a repair at the start): what its lost entries held stays for good, older orphans go as before', () => {
    heldLongEnough(['old'], 0);                                                      // an orphan before the repair: its week runs on
    localStorage.setItem(ORPHANS_SEEN_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(ORPHANS_SEEN_KEY)), '*': 1 }));
    expect(heldLongEnough(['old', 'lost'], D)).toEqual([]);
    expect(heldLongEnough(['old', 'lost', 'later'], ORPHAN_HOLD_MS)).toEqual(['old']);
    expect(heldLongEnough(['lost', 'later'], 5 * ORPHAN_HOLD_MS)).toEqual(['later']);  // only the first look after the repair keeps
    heldLongEnough([], 6 * ORPHAN_HOLD_MS);                                          // its entry came back (a backup file)...
    heldLongEnough(['lost'], 7 * ORPHAN_HOLD_MS);                                    // ...and was deleted: an orphan like any other
    expect(heldLongEnough(['lost'], 8 * ORPHAN_HOLD_MS)).toEqual(['lost']);
  });

  it('with no storage it keeps everything', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(heldLongEnough(['x'], 0)).toEqual([]);
    expect(heldLongEnough(['x'], 30 * D)).toEqual([]);
  });
});
