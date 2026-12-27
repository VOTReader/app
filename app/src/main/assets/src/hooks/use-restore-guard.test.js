/* useRestoreGuard — boot warning when a restore died mid-apply.
   The write side (marker set before applyFn, removed on completion) is
   covered in SettingsScreen.test.jsx; the shared key literal is pinned on
   BOTH sides because the classic-script seam allows no import between them. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useRestoreGuard, RESTORE_INFLIGHT_KEY } from './use-restore-guard.js';
import { newRestoreMarker } from '../utils/restore-marker.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../utils/toast.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get showToast() { return /** @type {any} */ (globalThis).showToast; } }; });

beforeEach(() => { localStorage.clear(); });
afterEach(() => { delete /** @type {any} */ (globalThis).showToast; });

describe('useRestoreGuard', () => {
  it('pins the key SettingsScreen writes (classic-script seam sync gate)', () => {
    expect(RESTORE_INFLIGHT_KEY).toBe('vot-restore-inflight');
  });

  it('warns once and clears the marker when the last restore never finished', () => {
    localStorage.setItem(RESTORE_INFLIGHT_KEY, '1234');
    const toast = vi.fn();
    /** @type {any} */ (globalThis).showToast = toast;

    renderHook(() => useRestoreGuard());

    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toMatchObject({ id: 'vot-restore-guard', durationMs: 0 });
    expect(toast.mock.calls[0][0].text).toMatch(/restore may not have finished/i);
    // One-shot: the marker is consumed so every later boot stays quiet.
    expect(localStorage.getItem(RESTORE_INFLIGHT_KEY)).toBeNull();
  });

  // An Undo cut short has a sheet of its own at every start ("Undo didn’t finish"); "restore your backup again" is
  // what the reader was taking back.
  it('clears the marker of an Undo that never finished without a word', () => {
    const toast = /** @type {any} */ (globalThis).showToast = vi.fn();
    for (const marker of [newRestoreMarker('undo'), '1234:undo']) {
      localStorage.setItem(RESTORE_INFLIGHT_KEY, marker);
      renderHook(() => useRestoreGuard());
      expect(localStorage.getItem(RESTORE_INFLIGHT_KEY)).toBeNull();
    }
    expect(toast).not.toHaveBeenCalled();
    localStorage.setItem(RESTORE_INFLIGHT_KEY, newRestoreMarker('restore'));
    renderHook(() => useRestoreGuard());
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('does nothing on a clean boot', () => {
    const toast = vi.fn();
    /** @type {any} */ (globalThis).showToast = toast;

    renderHook(() => useRestoreGuard());

    expect(toast).not.toHaveBeenCalled();
  });
});

/* W7 (sweep 2026-10-13): tab A restores; tab B opens. B used to consume A's live
   marker and show a false "may not have finished" toast. The backup Web Lock says
   whether a restore is live in another tab (utils/backup-lock.js). */
describe('useRestoreGuard — W7: a restore live in another tab', () => {
  afterEach(() => { delete /** @type {any} */ (navigator.locks).query; });
  /** @param {boolean} held */
  function lockState(held) {
    /** @type {any} */ (navigator.locks).query = vi.fn().mockResolvedValue({
      held: held ? [{ name: 'votreader-backup-import', mode: 'exclusive' }] : [], pending: [],
    });
  }

  it('leaves the marker and stays quiet while another tab holds the backup lock', async () => {
    localStorage.setItem(RESTORE_INFLIGHT_KEY, 'tok-A');
    lockState(true);
    const toast = vi.fn();
    /** @type {any} */ (globalThis).showToast = toast;

    renderHook(() => useRestoreGuard());
    await new Promise((r) => setTimeout(r, 0));

    expect(toast).not.toHaveBeenCalled();
    expect(localStorage.getItem(RESTORE_INFLIGHT_KEY)).toBe('tok-A');
  });

  it('still warns and consumes the marker when no tab holds the lock (the restoring tab died)', async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem(RESTORE_INFLIGHT_KEY, 'tok-A');
      lockState(false);
      const toast = vi.fn();
      /** @type {any} */ (globalThis).showToast = toast;

      renderHook(() => useRestoreGuard());
      await vi.advanceTimersByTimeAsync(5000);     // two free looks, 2 s apart

      expect(toast).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(RESTORE_INFLIGHT_KEY)).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it('round 3: one free look is not enough (a restore lets the lock go a moment before it removes its marker)', async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem(RESTORE_INFLIGHT_KEY, 'tok-A');
      lockState(false);                            // the first look lands just after A let the lock go
      const toast = vi.fn();
      /** @type {any} */ (globalThis).showToast = toast;

      renderHook(() => useRestoreGuard());
      await vi.advanceTimersByTimeAsync(2500);
      localStorage.removeItem(RESTORE_INFLIGHT_KEY); // ... and A finishes cleanly
      await vi.advanceTimersByTimeAsync(6000);

      expect(toast).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
});

describe('useRestoreGuard — W7 round 2: the restoring tab dies while this one is open', () => {
  afterEach(() => { vi.useRealTimers(); delete /** @type {any} */ (navigator.locks).query; });
  /** @param {() => boolean} held */
  function lockState(held) {
    /** @type {any} */ (navigator.locks).query = vi.fn(async () => ({
      held: held() ? [{ name: 'votreader-backup-import', mode: 'exclusive' }] : [], pending: [],
    }));
  }

  it('warns once the lock has stayed free and the marker it saw at boot is still set', async () => {
    vi.useFakeTimers();
    localStorage.setItem(RESTORE_INFLIGHT_KEY, 'tok-A');
    let held = true;
    lockState(() => held);
    const toast = vi.fn();
    /** @type {any} */ (globalThis).showToast = toast;

    renderHook(() => useRestoreGuard());
    await vi.advanceTimersByTimeAsync(5000);
    expect(toast).not.toHaveBeenCalled();
    held = false;                                  // tab A died mid-restore: the browser dropped its lock
    await vi.advanceTimersByTimeAsync(5000);

    expect(toast).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(RESTORE_INFLIGHT_KEY)).toBeNull();
  });

  it('stays quiet when the restore finished (it removed its own marker)', async () => {
    vi.useFakeTimers();
    localStorage.setItem(RESTORE_INFLIGHT_KEY, 'tok-A');
    let held = true;
    lockState(() => held);
    const toast = vi.fn();
    /** @type {any} */ (globalThis).showToast = toast;

    renderHook(() => useRestoreGuard());
    await vi.advanceTimersByTimeAsync(5000);
    held = false;
    localStorage.removeItem(RESTORE_INFLIGHT_KEY);
    await vi.advanceTimersByTimeAsync(10000);

    expect(toast).not.toHaveBeenCalled();
  });
});
