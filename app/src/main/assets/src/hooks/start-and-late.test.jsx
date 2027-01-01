// @ts-nocheck
/* What a start finds and what comes late: a restore cut short, notes the browser's end took, an update held back, texts and translations that land after the page. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, render, cleanup, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useRestoreGuard, RESTORE_INFLIGHT_KEY } from './use-restore-guard.js';
import { newRestoreMarker } from '../utils/restore-marker.js';
import { useUpdateHold } from './use-update-hold.js';
import { updateHolds, remountHolds, _resetForTests } from '../utils/update-hold.js';
import { useLazyBundles } from './use-lazy-bundles.js';
import { useLazyCorpus, useStudies } from './use-lazy-corpus.js';
import { useJournalStudies, useMarkedCorpora } from './use-journal-studies.js';
import { useTranslationLoader, TRANSLATION_MISSING_TOAST_ID } from './use-translation-loader.js';
import { showToast, hideToast, _resetToasts } from '../utils/toast.js';

const own = vi.hoisted(() => (/** @type {any} */ real, /** @type {string} */ k) => (k in globalThis ? /** @type {any} */ (globalThis)[k] : real[k]));
vi.mock('../utils/toast.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get showToast() { return own(real, 'showToast'); }, get hideToast() { return own(real, 'hideToast'); } }; });

describe('a restore cut short', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { delete /** @type {any} */ (globalThis).showToast; });

  describe('useRestoreGuard', () => {
    it('warns once and clears the marker when the last restore never finished', () => {
      localStorage.setItem(RESTORE_INFLIGHT_KEY, '1234');
      const toast = vi.fn();
      /** @type {any} */ (globalThis).showToast = toast;

      renderHook(() => useRestoreGuard());

      expect(toast).toHaveBeenCalledTimes(1);
      expect(toast.mock.calls[0][0]).toMatchObject({ id: 'vot-restore-guard', durationMs: 0 });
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
});

describe('an update held back', () => {
  beforeEach(() => _resetForTests());

  /** @param {{ active: boolean, reason: string, opts?: { remountOnly?: boolean } }} props */
  function renderHold(props) {
    return renderHook(
      (/** @type {{ active: boolean, reason: string, opts?: { remountOnly?: boolean } }} */ { active, reason, opts }) =>
        useUpdateHold(active, reason, opts),
      { initialProps: props }
    );
  }

  describe('useUpdateHold', () => {
    it('holds the reload and the remount while active', () => {
      renderHold({ active: true, reason: 'note' });
      expect(updateHolds()).toEqual(['note']);
      expect(remountHolds()).toEqual(['note']);
    });

    it('releases when active turns false, and re-holds when it turns true again', () => {
      const { rerender } = renderHold({ active: true, reason: 'recording' });
      expect(updateHolds()).toEqual(['recording']);
      rerender({ active: false, reason: 'recording' });
      expect(updateHolds()).toEqual([]);
      expect(remountHolds()).toEqual([]);
      rerender({ active: true, reason: 'recording' });
      expect(updateHolds()).toEqual(['recording']);
    });

    it('a remountOnly hold stops the remount but not the reload', () => {
      renderHold({ active: true, reason: 'journal', opts: { remountOnly: true } });
      expect(updateHolds()).toEqual([]);
      expect(remountHolds()).toEqual(['journal']);
    });

    it('two hooks hold independently; one unmount leaves the other', () => {
      const first = renderHold({ active: true, reason: 'note' });
      const second = renderHold({ active: true, reason: 'recording' });
      expect(updateHolds()).toEqual(['note', 'recording']);
      first.unmount();
      expect(updateHolds()).toEqual(['recording']);
      expect(remountHolds()).toEqual(['recording']);
      second.unmount();
      expect(updateHolds()).toEqual([]);
    });
  });
});

describe('the texts arrive', () => {
  /* Node builtins in an app/src test: this tsconfig has no node types (the
     tools/ suites live outside it), so the three specifiers are ts-ignored
     rather than dragging @types/node into the app's type scope. */
  // @ts-ignore -- no node types in this tsconfig
  // @ts-ignore -- no node types in this tsconfig
  // @ts-ignore -- no node types in this tsconfig

  /* READ FROM index.html, not typed here: every `window.__X = <loader>.corpus`
     the loader IIFE registers. A new lazy bundle therefore fails this file on
     the day it is created, until useLazyBundles subscribes to it. */
  const INDEX_HTML = readFileSync(
    resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'index.html'), 'utf-8');
  const INDEX_LOADERS = [...new Set(
    [...INDEX_HTML.matchAll(/window\.(__\w+)\s*=\s*\w+\.corpus\b/g)].map((m) => m[1]))];
  // __answersCorpus is published by utils/sync-loaders.js, not index.html.
  const GLOBALS = [...new Set([...INDEX_LOADERS, '__answersCorpus'])];

  function makeCorpus() {
    let v = 0;
    const listeners = new Set();
    return {
      subscribe: vi.fn((cb) => { listeners.add(cb); return () => listeners.delete(cb); }),
      getVersion: () => v,
      bump() { v += 1; listeners.forEach((cb) => cb()); },
    };
  }

  let renders = 0;
  function Probe() { useLazyBundles(); renders++; return null; }

  let corpora;
  beforeEach(() => {
    renders = 0;
    corpora = {};
    GLOBALS.forEach((g) => { corpora[g] = makeCorpus(); window[g] = corpora[g]; });
  });
  afterEach(() => {
    cleanup();
    GLOBALS.forEach((g) => { delete window[g]; });
  });

  describe('useLazyBundles (PF6)', () => {
    it.each(GLOBALS)('re-renders when %s arrives — the route is waiting on it', (name) => {
      render(<Probe />);
      const before = renders;
      act(() => { corpora[name].bump(); });
      expect(renders, name + ' bumped and App did not re-render').toBeGreaterThan(before);
    });

    describe('PlatformBridge.onAppReady handshake (first painted frame)', () => {
      afterEach(() => { delete window.PlatformBridge; });

      it('calls PlatformBridge.onAppReady after the first frame', async () => {
        const onAppReady = vi.fn();
        window.PlatformBridge = { onAppReady };
        render(<Probe />);
        await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
        expect(onAppReady).toHaveBeenCalledTimes(1);
      });
    });
  });
});

describe('a screen that asks for them', () => {
  const w = /** @type {any} */ (window);
  const settle = () => act(async () => { await Promise.resolve(); });

  /** A corpus as index.html makes it: its subscribe keeps the listeners on `this`. */
  function corpus() {
    return {
      _v: 0, _subs: new Set(),
      subscribe(cb) { this._subs.add(cb); return () => { this._subs.delete(cb); }; },
      getVersion() { return this._v; },
      land() { this._v++; this._subs.forEach((cb) => cb()); },
    };
  }

  afterEach(() => { cleanup(); ['__votCorpus', '__loadVotCorpus', 'loadBibleStudies', 'BIBLE_STUDIES'].forEach((k) => { delete w[k]; }); });

  describe('useLazyCorpus', () => {
    const Letters = (/** @type {{ wanted?: boolean }} */ { wanted }) => <p>{useLazyCorpus('vot', wanted)}</p>;

    it('asks once as the screen opens, and draws again when the letters land', () => {
      w.__votCorpus = corpus();
      w.__loadVotCorpus = vi.fn(() => Promise.resolve());
      const { container, rerender } = render(<Letters />);
      rerender(<Letters />);
      expect(w.__loadVotCorpus).toHaveBeenCalledTimes(1);
      expect(container.textContent).toBe('0');
      act(() => { w.__votCorpus.land(); });
      expect(container.textContent).toBe('1');
    });

    it('a load that fails, or a page with no loader, leaves the screen standing', async () => {
      w.__loadVotCorpus = () => Promise.reject(new Error('offline'));
      const { container, unmount } = render(<Letters />);
      await settle();
      expect(container.textContent).toBe('0');
      unmount();
      delete w.__loadVotCorpus;
      expect(render(<Letters />).container.textContent).toBe('0');
    });
  });

  describe('useStudies', () => {
    const Studies = (/** @type {{ wanted?: any }} */ { wanted }) => {
      const { here, failed, retry } = useStudies(wanted);
      const made = React.useMemo(() => (w.BIBLE_STUDIES || []).length, [here]);   // eslint-disable-line react-hooks/exhaustive-deps -- as the screens keep what they make of them
      return <p>{here ? made + ' here' : failed ? <button onClick={retry}>Try again</button> : 'none'}</p>;
    };
    const land = (/** @type {any} */ ok) => { w.BIBLE_STUDIES = [{}, {}]; return ok; };

    it('a redraw between their landing and the answer loses nothing', async () => {
      let answer = () => {};
      w.loadBibleStudies = () => new Promise((r) => { answer = () => r(true); });
      const { container, rerender } = render(<Studies />);
      land(true);
      rerender(<Studies />);   // another store's news
      expect(container.textContent).toBe('2 here');
      answer();
      await settle();
      expect(container.textContent).toBe('2 here');
    });
  });
});

describe('marks in a study', () => {
  const g = /** @type {any} */ (globalThis);
  const studies = vi.fn();
  const NAMES = ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'findEntryContext', '__votCorpus', 'BIBLE_STUDIES', 'loadBibleStudies'];
  /** @type {Record<string, any>} */ let had = {};
  /** @type {any} */ let marks, bookmarks, votChanged;
  const vot = { loaded: false, v: 0, getVersion: () => vot.v, subscribe: (/** @type {any} */ f) => { votChanged = f; return () => {}; } };
  const said = () => document.body.textContent;
  const Names = () => { const corpora = useMarkedCorpora(); return React.useMemo(() => <p>{g.findEntryContext('more-than-a-man-ch2') ? 'Section Two' : 'More Than A Man Ch2'}</p>, [corpora]); };   // eslint-disable-line react-hooks/exhaustive-deps -- as the lists keep their names
  const lettersLand = () => act(async () => { vot.loaded = true; vot.v++; votChanged(); });

  beforeEach(() => {
    for (const n of NAMES) had[n] = g[n];
    marks = {}; bookmarks = []; vot.loaded = false; vot.v = 0;
    g.AnnotationStore = { all: () => marks }; g.BookmarkStore = { all: () => bookmarks, get: (id) => bookmarks.find((b) => b.id === id) || null };
    g.NoteStore = { get: (id) => (id === 'n1' ? { keys: ['letter:more-than-a-man-ch2:4'] } : id === 'n2' ? { keys: ['letter:the-wide-path:4'] } : null) }; g.__votCorpus = vot; g.loadBibleStudies = studies; delete g.BIBLE_STUDIES;
    g.findEntryContext = (/** @type {string} */ id) => (id === 'the-wide-path' || g.BIBLE_STUDIES ? { title: id } : null);
    studies.mockReset().mockImplementation(async () => { g.BIBLE_STUDIES = []; return true; });
  });
  afterEach(() => { cleanup(); for (const n of NAMES) { if (had[n] === undefined) delete g[n]; else g[n] = had[n]; } });

  describe('useMarkedCorpora: the lists of what the reader has marked', () => {
    it.each([
      ['a highlight', () => { marks = { 'letter:more-than-a-man-ch2:0:nt:3': [{}] }; }],
      ['a bookmark', () => { bookmarks = [{ hlKey: 'letter:more-than-a-man-ch2:4' }]; }],
    ])('%s in a study: the studies are asked for once the letters are in, and the list names it again', async (_name, make) => {
      make();
      render(<Names />);
      expect(studies).not.toHaveBeenCalled();
      await lettersLand();
      expect(studies).toHaveBeenCalledTimes(1);
      expect(said()).toBe('Section Two');
    });

    it('marks in letters and in the Bible only: the studies are not loaded for them', async () => {
      marks = { 'letter:the-wide-path:2': [{}], 'bible:john:3:16': [{}], 'study:matthew-5:3': [{}] };
      render(<Names />);
      await lettersLand();
      expect(studies).not.toHaveBeenCalled();
    });
  });

  /* 12-27: and a journal entry the app opened on: the card of a note or a bookmark made in a study had that name too. */
  describe('useJournalStudies: the cards of a journal entry', () => {
    const Entry = ({ blocks }) => { useJournalStudies([{ blocks }]); return <p>{g.findEntryContext('more-than-a-man-ch2') ? 'Section Two' : 'More Than A Man Ch2'}</p>; };

    it("a study's own card asks at once; a letter's note, a deleted one and plain words never do", async () => {
      const { rerender } = render(<Entry blocks={[{ type: 'note-card', noteGroupId: 'n2' }, { type: 'note-card', noteGroupId: 'gone' }, { type: 'bookmark-card', bookmarkId: 'gone' }, { type: 'p', text: 'Mine' }]} />);
      await lettersLand();
      expect(studies).not.toHaveBeenCalled();
      vot.loaded = false;
      await act(async () => { rerender(<Entry blocks={[{ type: 'letter-card', volKey: 'study', letterId: 'purity-ch1' }]} />); });
      expect([studies.mock.calls.length, said()]).toEqual([1, 'Section Two']);
    });
  });
});

describe('a translation', () => {
  let resolveLoad;
  beforeEach(() => {
    /** @type {any} */ (globalThis).loadTranslation = vi.fn(() => new Promise((r) => { resolveLoad = r; }));
    /** @type {any} */ (globalThis).releaseTranslationsExcept = vi.fn();
    /** @type {any} */ (globalThis).showToast = vi.fn(); /** @type {any} */ (globalThis).hideToast = vi.fn();
  });
  afterEach(() => {
    delete /** @type {any} */ (globalThis).showToast; delete /** @type {any} */ (globalThis).hideToast;
    delete /** @type {any} */ (globalThis).loadTranslation;
    delete /** @type {any} */ (globalThis).releaseTranslationsExcept;
  });

  const g = () => /** @type {any} */ (globalThis);
  const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

  describe('useTranslationLoader', () => {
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

    // On a slow line a pick left the page in the NKJV for as long as 5 MB took, and said nothing: the tap read as missed.
    it('a pick that takes a while says it is loading, until it is here; the one the app opens with never', async () => {
      vi.useFakeTimers();
      try {
        const said = () => vi.mocked(showToast).mock.calls.map((c) => c[0].text);
        vi.mocked(showToast).mockClear();
        g().BIBLE_BSB = {};
        const { rerender } = renderHook(({ t }) => useTranslationLoader(t, vi.fn()), { initialProps: { t: 'kjv' } });
        vi.advanceTimersByTime(5000);
        expect(said()).toEqual([]);
        rerender({ t: 'bsb' });
        vi.advanceTimersByTime(5000);
        expect(said()).toEqual(['Loading BSB…']);
        vi.mocked(hideToast).mockClear();
        resolveLoad(); await flush();
        expect(hideToast).toHaveBeenCalledWith('vot-toast-wait');
      } finally { vi.useRealTimers(); delete g().BIBLE_BSB; }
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
      expect(opts.text).toMatch(/RVR1960.*NKJV/);
      expect(opts.text).toMatch(/online/);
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

    it('KJV-R is laid over the KJV: its own small file here and the KJV’s not, it says so and loads it again', async () => {
      g().TRANSLATION_OPTIONS.push({ id: 'kjv', label: 'KJV' }, { id: 'rkjv', label: 'KJV-R', base: 'kjv' });
      g().BIBLE_RKJV = {};
      try {
        renderHook(() => useTranslationLoader('rkjv', vi.fn()));
        resolveLoad(); await flush();
        expect(vi.mocked(showToast).mock.calls.map((c) => c[0].text)).toEqual([expect.stringMatching(/KJV-R.*NKJV/)]);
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
  });
});

describe('a translation, tried again', () => {
  const g = () => /** @type {any} */ (globalThis);
  const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
  /** @type {any} */ let onLine;

  beforeEach(() => {
    _resetToasts();
    g().loadTranslation = vi.fn(() => Promise.resolve());
    g().releaseTranslationsExcept = vi.fn();
    g().TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'asv', label: 'ASV' }];
    onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  });
  afterEach(() => {
    delete g().loadTranslation; delete g().releaseTranslationsExcept; delete g().TRANSLATION_OPTIONS; delete g().BIBLE_ASV;
    onLine.mockRestore();
  });

  describe('useTranslationLoader — Try again (s05.1)', () => {
    it('online, a failed download says so with a button that loads it again', async () => {
      const tick = vi.fn();
      renderHook(() => useTranslationLoader('asv', tick));
      await flush();
      const toast = document.getElementById(TRANSLATION_MISSING_TOAST_ID);
      expect(toast.textContent).toContain('ASV');
      const btn = toast.querySelector('button');
      g().loadTranslation.mockImplementation(() => { g().BIBLE_ASV = {}; return Promise.resolve(); });
      act(() => { btn.click(); });
      await flush();
      expect(g().loadTranslation).toHaveBeenCalledTimes(2);
      expect(toast.classList.contains('show')).toBe(false);
    });
  });
});
