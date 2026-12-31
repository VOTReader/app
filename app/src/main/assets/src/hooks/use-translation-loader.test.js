/* useTranslationLoader — the active edition's lazy load, and the sweep of the ones left behind.
   ─────────────────────────────────────────────────────────────────────────
   RED 2026-09-11 (settings-builder, w-evict-hook). boot-performance-4-evict inlined this effect
   into App() and app.jsx read 809/800 on check:app-size. Extracted into a hook, the CALLER becomes
   drivable — the branch's own text gate on app.jsx existed because "mounting App in jsdom is not
   on offer"; a hook needs no App. The two helpers are bundle-d globals (published by _entry-d.js)
   and are read by bare name here, so the test installs spies on globalThis for them. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTranslationLoader } from './use-translation-loader.js';
import { showToast, hideToast } from '../utils/toast.js';

vi.mock('../utils/toast.js', () => ({ showToast: vi.fn(), hideToast: vi.fn() }));

let resolveLoad;
beforeEach(() => {
  /** @type {any} */ (globalThis).loadTranslation = vi.fn(() => new Promise((r) => { resolveLoad = r; }));
  /** @type {any} */ (globalThis).releaseTranslationsExcept = vi.fn();
});
afterEach(() => {
  delete /** @type {any} */ (globalThis).loadTranslation;
  delete /** @type {any} */ (globalThis).releaseTranslationsExcept;
});

const g = () => /** @type {any} */ (globalThis);
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('useTranslationLoader', () => {
  it('nkjv: sweeps every other edition at once and loads nothing (the arm that used to return early)', () => {
    const tick = vi.fn();
    renderHook(() => useTranslationLoader('nkjv', tick));
    expect(g().releaseTranslationsExcept).toHaveBeenCalledWith('nkjv');
    expect(g().loadTranslation).not.toHaveBeenCalled();
    expect(tick).not.toHaveBeenCalled();
  });

  it('an absent translation means nkjv', () => {
    renderHook(() => useTranslationLoader(undefined, vi.fn()));
    expect(g().releaseTranslationsExcept).toHaveBeenCalledWith('nkjv');
    expect(g().loadTranslation).not.toHaveBeenCalled();
  });

  it('an alt edition: loads it, and sweeps the others only AFTER the load resolves, then re-renders', async () => {
    const tick = vi.fn();
    renderHook(() => useTranslationLoader('kjv', tick));
    expect(g().loadTranslation).toHaveBeenCalledWith('kjv');
    // Before the load resolves: nothing swept — a reader switching between two alt editions must
    // not be left on NKJV for the length of the download.
    expect(g().releaseTranslationsExcept).not.toHaveBeenCalled();
    expect(tick).not.toHaveBeenCalled();
    resolveLoad();
    await flush();
    expect(g().releaseTranslationsExcept).toHaveBeenCalledWith('kjv');
    expect(tick).toHaveBeenCalledTimes(1);
    expect(typeof tick.mock.calls[0][0]).toBe('function');
    expect(tick.mock.calls[0][0](3)).toBe(4);      // the functional increment App() relies on
  });

  it('runs on the translation, not on every render', async () => {
    const tick = vi.fn();
    const { rerender } = renderHook(({ t }) => useTranslationLoader(t, tick), { initialProps: { t: 'kjv' } });
    rerender({ t: 'kjv' });
    expect(g().loadTranslation).toHaveBeenCalledTimes(1);
    rerender({ t: 'web' });
    expect(g().loadTranslation).toHaveBeenCalledTimes(2);
    expect(g().loadTranslation).toHaveBeenLastCalledWith('web');
  });
});

/* W25 (sweep 10-13): the load's callback had no liveness flag and swept against the
   edition IT loaded. Picking ASV, then WEB, with WEB landing first: ASV's late
   callback ran releaseTranslationsExcept('asv') and freed BIBLE_WEB, so the reader
   saw NKJV under WEB's label until they reselected. A callback now sweeps against
   the CURRENT selection, and only the live one re-renders. */
describe('useTranslationLoader — a late load never frees the edition picked after it (W25)', () => {
  function deferredLoads() {
    const pending = {};
    g().loadTranslation = vi.fn((code) => new Promise((r) => { pending[code] = r; }));
    return pending;
  }

  it('ASV then WEB, WEB lands first: ASV landing late sweeps against WEB, not ASV', async () => {
    const pending = deferredLoads();
    const tick = vi.fn();
    const { rerender } = renderHook(({ t }) => useTranslationLoader(t, tick), { initialProps: { t: 'asv' } });
    rerender({ t: 'web' });
    pending.web(); await flush();
    pending.asv(); await flush();
    const swept = g().releaseTranslationsExcept.mock.calls.map((c) => c[0]);
    expect(swept).not.toContain('asv');
    expect(swept[swept.length - 1]).toBe('web');
    expect(tick).toHaveBeenCalledTimes(1);                 // only the live load re-renders
  });

  it('a load that lands after a switch back to NKJV is swept, not kept', async () => {
    const pending = deferredLoads();
    const { rerender } = renderHook(({ t }) => useTranslationLoader(t, vi.fn()), { initialProps: { t: 'asv' } });
    rerender({ t: 'nkjv' });
    pending.asv(); await flush();
    const swept = g().releaseTranslationsExcept.mock.calls.map((c) => c[0]);
    expect(swept).toEqual(['nkjv', 'nkjv']);                // the late ASV is freed against NKJV
  });

  it('after unmount a late load still sweeps against the last selection and re-renders nothing', async () => {
    const pending = deferredLoads();
    const tick = vi.fn();
    const { unmount } = renderHook(() => useTranslationLoader('asv', tick));
    unmount();
    pending.asv(); await flush();
    expect(tick).not.toHaveBeenCalled();
  });
});

describe('useTranslationLoader — the bundle-d helpers are absent (W25 refuter)', () => {
  it('nothing throws: the hook waits for helpers it cannot reach', () => {
    delete g().loadTranslation;
    delete g().releaseTranslationsExcept;
    expect(() => renderHook(() => useTranslationLoader('nkjv', vi.fn()))).not.toThrow();
    expect(() => renderHook(() => useTranslationLoader('kjv', vi.fn()))).not.toThrow();
  });
});

/* mw16 (seam walk 2026-10-22, O1): RVR1960 picked offline before it was ever downloaded
   failed to load (the SW had no copy and answered 503) and the Bible silently showed NKJV
   under the reader's choice. A load that leaves the edition's global absent now says so,
   and the edition loads again the moment the connection is back. */
describe('useTranslationLoader — an edition that never arrived (mw16 O1)', () => {
  let onLine;
  beforeEach(() => {
    vi.mocked(showToast).mockClear();
    vi.mocked(hideToast).mockClear();
    g().TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'rvr', label: 'RVR1960' }];
    onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  });
  afterEach(() => {
    delete g().TRANSLATION_OPTIONS; delete g().BIBLE_RVR;
    onLine.mockRestore();
  });

  it('offline: says the edition is not on this phone and NKJV shows meanwhile', async () => {
    renderHook(() => useTranslationLoader('rvr', vi.fn()));
    resolveLoad(); await flush();
    expect(showToast).toHaveBeenCalledTimes(1);
    const opts = vi.mocked(showToast).mock.calls[0][0];
    expect(opts.text).toMatch(/^RVR1960 isn’t on this phone yet, so the Bible shows NKJV/);
    expect(opts.text).toMatch(/next time you’re online/);
  });

  it('the connection coming back loads it again, and a load that lands clears the notice', async () => {
    const tick = vi.fn();
    renderHook(() => useTranslationLoader('rvr', tick));
    resolveLoad(); await flush();
    expect(g().loadTranslation).toHaveBeenCalledTimes(1);
    onLine.mockReturnValue(true);
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(g().loadTranslation).toHaveBeenCalledTimes(2);
    g().BIBLE_RVR = {};                                           // this time the script lands
    resolveLoad(); await flush();
    expect(tick).toHaveBeenCalledTimes(2);
    expect(hideToast).toHaveBeenCalledWith('vot-toast-translation-missing');
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(g().loadTranslation).toHaveBeenCalledTimes(2);       // listened once, not forever
  });

  it('a loaded edition raises no notice', async () => {
    g().BIBLE_RVR = {};
    renderHook(() => useTranslationLoader('rvr', vi.fn()));
    resolveLoad(); await flush();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('KJV-R is laid over the KJV: its own small file here and the KJV’s not, it says so and loads it again', async () => {
    g().TRANSLATION_OPTIONS.push({ id: 'kjv', label: 'KJV' }, { id: 'rkjv', label: 'KJV-R', base: 'kjv' });
    g().BIBLE_RKJV = {};
    try {
      renderHook(() => useTranslationLoader('rkjv', vi.fn()));
      resolveLoad(); await flush();
      expect(vi.mocked(showToast).mock.calls.map((c) => c[0].text)).toEqual([expect.stringMatching(/^KJV-R isn’t on this phone yet, so the Bible shows NKJV/)]);
      act(() => { window.dispatchEvent(new Event('online')); });
      expect(g().loadTranslation).toHaveBeenCalledTimes(2);
      g().BIBLE_KJV = {};
      resolveLoad(); await flush();
      expect(hideToast).toHaveBeenCalledWith('vot-toast-translation-missing');
    } finally { delete g().BIBLE_RKJV; delete g().BIBLE_KJV; }
  });

  it('NKJV-R is laid over the NKJV, which is always here: once its own file is, there is no notice', async () => {
    g().TRANSLATION_OPTIONS.push({ id: 'rnkjv', label: 'NKJV-R', base: 'nkjv' });
    g().BIBLE_RNKJV = {};
    try {
      renderHook(() => useTranslationLoader('rnkjv', vi.fn()));
      resolveLoad(); await flush();
      expect(showToast).not.toHaveBeenCalled();
    } finally { delete g().BIBLE_RNKJV; }
  });

  it('the connection returning while the first load is still failing is not missed (refuter)', async () => {
    renderHook(() => useTranslationLoader('rvr', vi.fn()));
    onLine.mockReturnValue(true);
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(g().loadTranslation).toHaveBeenCalledTimes(1);        // still in flight: no second load yet
    resolveLoad(); await flush();
    expect(g().loadTranslation).toHaveBeenCalledTimes(2);        // the failed load tries again at once
  });

  it('switching away before the connection returns stops listening', async () => {
    const { rerender } = renderHook(({ t }) => useTranslationLoader(t, vi.fn()), { initialProps: { t: 'rvr' } });
    resolveLoad(); await flush();
    rerender({ t: 'nkjv' });
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(g().loadTranslation).toHaveBeenCalledTimes(1);
  });
});
