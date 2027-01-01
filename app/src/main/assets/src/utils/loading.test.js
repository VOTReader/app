// @ts-nocheck
/* What comes late or not at all: a file, the signal, room on the disk. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadAudioSync, loadBibleSync, loadAnswers, resetSyncLoadersForTests } from './sync-loaders.js';
import { noteLoading, noteDone, noteGaveUp, WAIT_TOAST_ID } from './wait-notice.js';
import { _resetToasts } from './toast.js';
import { NetStatus, RETRY_MS, isNetworkError } from './net-status.js';
import { sharedState } from './shared-state.js';
import { isQuotaError } from './disk-full.js';
import { DiagnosticLog } from './diagnostic-log.js';
import { ensureVerseRelated } from './verse-about.js';

describe('the files of the timings', () => {
  /** A stand-in for index.html's __makeLazyLoader: records what was asked for
   *  and hands back a corpus whose notify() the test can fire. */
  let made;
  function installFactory() {
    made = [];
    globalThis.__makeLazyLoader = vi.fn((name, path, finishFn) => {
      const listeners = new Set();
      let version = 0;
      const corpus = {
        loaded: false,
        error: false,
        subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
        getVersion() { return version; },
        notify() { this.loaded = true; version += 1; listeners.forEach((cb) => cb()); },
      };
      const l = { name, path, finishFn, corpus, load: vi.fn(() => Promise.resolve()) };
      made.push(l);
      return l;
    });
  }
  const byPath = (p) => made.find((l) => l.path === p) || null;

  beforeEach(() => { resetSyncLoadersForTests(); });
  afterEach(() => { resetSyncLoadersForTests(); delete globalThis.__makeLazyLoader; vi.restoreAllMocks(); });

  describe('sync-loaders — the letter timings', () => {
    beforeEach(installFactory);

    it('creates ONE loader for src/data/audio-sync.js, however often it is asked', async () => {
      await loadAudioSync();
      await loadAudioSync();
      await loadAudioSync();
      expect(globalThis.__makeLazyLoader).toHaveBeenCalledTimes(1);
      expect(globalThis.__makeLazyLoader).toHaveBeenCalledWith('audio-sync', 'src/data/audio-sync.js', null);
      expect(made).toHaveLength(1);
      expect(byPath('src/data/audio-sync.js').load).toHaveBeenCalledTimes(3);
    });
  });

  describe('sync-loaders — the Bible timings', () => {
    beforeEach(installFactory);

    it('one loader per edition, keyed by volKey, path built from the edition', async () => {
      await loadBibleSync('bible-brm-kjv');
      await loadBibleSync('bible-brm-kjv');
      await loadBibleSync('bible-wop-nkjv');
      expect(globalThis.__makeLazyLoader).toHaveBeenCalledTimes(2);
      expect(globalThis.__makeLazyLoader).toHaveBeenNthCalledWith(1, 'bible-sync-brm-kjv', 'src/data/bible-sync-brm-kjv.js', null);
      expect(globalThis.__makeLazyLoader).toHaveBeenNthCalledWith(2, 'bible-sync-wop-nkjv', 'src/data/bible-sync-wop-nkjv.js', null);
      expect(byPath('src/data/bible-sync-brm-kjv.js').load).toHaveBeenCalledTimes(2);
    });

    it('a failed edition load resolves rather than throws', async () => {
      await loadBibleSync('bible-brm-kjv');
      byPath('src/data/bible-sync-brm-kjv.js').load.mockImplementation(() => Promise.reject(new Error('offline')));
      await expect(loadBibleSync('bible-brm-kjv')).resolves.toBeUndefined();
    });
  });

  describe('sync-loaders — an edition that declares itself untimed is never fetched', () => {
    beforeEach(installFactory);

    /* WHY THIS PAIR, AND WHY IN ONE TEST.
       bibleSyncEditionFor is a LOOP over BIBLE_AUDIO_EDITIONS, so 'john-film'
       passed the `!ed` guard the moment its entry existed and built a loader for a
       bible-sync-john-film.js that will never be written. ReadAlongHighlight's
       effect carries `playerVersion` — deliberately, so a real retry can succeed —
       which made that one 404 per pause, resume, seek and track change for the
       whole session.

       "It did not fetch" is not on its own a measurement: a harness that never
       reached the function produces exactly the same zero. So the assertion is a
       NUMBER THAT MOVES AND THEN DOES NOT — one timed edition takes the count from
       0 to 1, and the untimed one leaves it at 1, in the same test, with one field
       of difference between them. (Web Builder, 2026-09-06.) */
    it('a timed edition builds a loader and an untimed one leaves the count where it was', async () => {
      await loadBibleSync('bible-brm-kjv');
      expect(globalThis.__makeLazyLoader, 'the harness never reached the real function')
        .toHaveBeenCalledTimes(1);

      await loadBibleSync('bible-john-film');
      expect(globalThis.__makeLazyLoader,
             'the untimed edition built a loader for a sync file that will never exist')
        .toHaveBeenCalledTimes(1);
    });
  });

  describe('the Answers corpus (src/data/answers.js)', () => {
    afterEach(() => { delete globalThis.__makeLazyLoader; });

    it('makes ONE loader, for the literal path, finishing through __finishVotInit, and publishes it', async () => {
      installFactory();
      await loadAnswers();
      await loadAnswers();
      const l = byPath('src/data/answers.js');
      expect(l).toBeTruthy();
      expect(made.filter((x) => x.path === 'src/data/answers.js').length).toBe(1);
      expect(l.finishFn).toBe('__finishVotInit');
      expect(l.load).toHaveBeenCalledTimes(2);
      // screen-routes gates on these, useLazyBundles subscribes App to the corpus.
      expect(globalThis.__answersCorpus).toBe(l.corpus);
      expect(typeof globalThis.__loadAnswersCorpus).toBe('function');
    });

    it('a reader\'s own Try again reaches the loader as one (an ask without it waits out a fresh failure)', async () => {
      installFactory();
      await loadAnswers();
      await globalThis.__loadAnswersCorpus(true);
      expect(byPath('src/data/answers.js').load).toHaveBeenLastCalledWith(true);
    });
  });
});

describe('a wait is said', () => {
  const toast = (id = WAIT_TOAST_ID) => document.getElementById(id);

  beforeEach(() => { _resetToasts(); });

  describe('wait-notice', () => {
    it('says it is loading, then goes when the wait ends', () => {
      noteLoading('Loading the letters…');
      expect(toast().textContent).toBe('Loading the letters…');
      expect(toast().classList.contains('show')).toBe(true);
      noteDone();
      expect(toast().classList.contains('show')).toBe(false);
    });

    it('a give-up with retry carries a button that hides the toast and tries again', () => {
      const retry = vi.fn();
      noteGaveUp('ASV didn’t load.', { id: 'vot-toast-x', retry });
      const btn = toast('vot-toast-x').querySelector('button');
      expect(btn.textContent).toBe('Try again');
      expect(toast('vot-toast-x').classList.contains('vot-toast-action')).toBe(true);
      btn.click();
      expect(retry).toHaveBeenCalledTimes(1);
      expect(toast('vot-toast-x').classList.contains('show')).toBe(false);
      // the next plain notice on that id takes no finger
      noteGaveUp('Still nothing.', { id: 'vot-toast-x' });
      expect(toast('vot-toast-x').classList.contains('vot-toast-action')).toBe(false);
    });
  });
});

describe('the signal', () => {
  const setOnLine = (v) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });

  beforeEach(() => { vi.useFakeTimers(); setOnLine(true); NetStatus._reset(); });
  afterEach(() => { NetStatus._reset(); vi.useRealTimers(); setOnLine(true); });

  describe('NetStatus', () => {
    it('a failed request turns it offline even while navigator.onLine is true, and tells subscribers once', () => {
      const cb = vi.fn();
      const off = NetStatus.subscribe(cb);
      NetStatus.reportFailure();
      NetStatus.reportFailure();
      expect(NetStatus.isOffline()).toBe(true);
      expect(cb).toHaveBeenCalledTimes(1);
      off();
    });

    it('recovers on the browser online event', () => {
      const cb = vi.fn();
      const off = NetStatus.subscribe(cb);
      NetStatus.reportFailure();
      window.dispatchEvent(new Event('online'));
      expect(NetStatus.isOffline()).toBe(false);
      expect(cb).toHaveBeenCalledTimes(2);
      off();
    });

    it('offers the features again after RETRY_MS (the next real request asks again)', () => {
      NetStatus.reportFailure();
      vi.advanceTimersByTime(RETRY_MS - 1);
      expect(NetStatus.isOffline()).toBe(true);
      vi.advanceTimersByTime(1);
      expect(NetStatus.isOffline()).toBe(false);
    });

    it('only a network rejection is a failure: not an abort, not an HTTP error', () => {
      expect(isNetworkError(new TypeError('Failed to fetch'))).toBe(true);
      expect(isNetworkError(Object.assign(new Error('aborted'), { name: 'AbortError' }))).toBe(false);
      expect(isNetworkError(new Error('lyrics 404'))).toBe(false);
    });
  });
});

describe('sharedState', () => {
  afterEach(() => { delete window.__votShared['t-once']; });

  it('makes the state once and hands every later caller the same object', () => {
    const make = vi.fn(() => ({ n: 0 }));
    const a = sharedState('t-once', make);
    const b = sharedState('t-once', make);
    expect(a).toBe(b);
    expect(make).toHaveBeenCalledTimes(1);
    expect(window.__votShared['t-once']).toBe(a);
  });
});

describe('bundles-n1: the words Search carried to Answers are one value for both bundles', () => {
  it('a value set in one copy (d: Search, AnswersHome) is read by the other (b: use-android-back)', async () => {
    const d = await import('./answers-from-search.js?copy=d');
    const b = await import('./answers-from-search.js?copy=b');
    expect(d).not.toBe(b);
    d.setAnswersFromSearch('  the latter rain ');
    expect(b.answersFromSearch()).toBe('the latter rain');
    b.setAnswersFromSearch(null);
    expect(d.answersFromSearch()).toBeNull();
  });
});

describe('bundles-n2: toasts from both bundles stack and share their timers', () => {
  let b; let d;
  beforeEach(async () => {
    vi.useFakeTimers();
    b = await import('./toast.js?copy=b');
    d = await import('./toast.js?copy=d');
    b._resetToasts();
  });
  afterEach(() => { b._resetToasts(); vi.useRealTimers(); });

  it('a b toast shown while a d toast is up is pushed off it instead of covering it', () => {
    d.showToast({ id: 'vot-toast-hl', className: 'vot-toast', text: 'Highlighted', durationMs: 5000 });
    b.showToast({ id: 'vot-toast-copy', className: 'vot-toast', text: 'Copied', durationMs: 3000 });
    expect(document.getElementById('vot-toast-hl').style.marginBottom).toBe('');
    expect(document.getElementById('vot-toast-copy').style.marginBottom).toBe('8px');
  });
});

describe('a full disk', () => {
  const named = (/** @type {string} */ name, message = 'x') => Object.assign(new Error(message), { name });

  describe('isQuotaError', () => {
    it('by its name, by the old number, or only in its words', () => {
      expect(isQuotaError(named('QuotaExceededError'))).toBe(true);
      expect(isQuotaError({ code: 22 })).toBe(true);
      expect(isQuotaError(new Error('The quota has been exceeded.'))).toBe(true);
      expect(isQuotaError('QuotaExceededError')).toBe(true);
    });

    it('any other failure is none, nor is no error at all', () => {
      for (const e of [named('AbortError', 'Transaction aborted'), named('VersionError'), new Error('random'), new Error(''), {}, null, undefined]) {
        expect(isQuotaError(e)).toBe(false);
      }
    });
  });
});

describe('the log', () => {
  beforeEach(() => {
    DiagnosticLog.clear();
  });

  describe('DiagnosticLog — ring buffer capacity + FIFO eviction', () => {
    it('evicts oldest first — the first 50 of 250 are gone, newest retained', () => {
      const total = DiagnosticLog.CAPACITY + 50; // 250
      for (let i = 0; i < total; i++) DiagnosticLog.warn('t', 'm' + i);
      const e = DiagnosticLog.entries();
      // Oldest surviving entry is m50 (m0..m49 evicted); newest is m249.
      expect(e[0].msg).toBe('m' + (total - DiagnosticLog.CAPACITY));
      expect(e[e.length - 1].msg).toBe('m' + (total - 1));
    });
  });

  describe('DiagnosticLog — sanitization (parity with BoundedLogTree)', () => {
    it('redacts ALL occurrences, not just the first (the /g-flag contract)', () => {
      DiagnosticLog.warn('x', '/data/a and /cache/b both failed');
      expect(DiagnosticLog.entries()[0].msg).toBe('[path] and [path] both failed');
    });

    it('redacts HTTP query strings and fragments while keeping the endpoint useful', () => {
      DiagnosticLog.warn('net', 'failed https://example.test/releases/file.jpg?token=secret#trace');
      expect(DiagnosticLog.entries()[0].msg).toBe('failed https://example.test/releases/file.jpg[redacted]');
    });

    it('redacts all userinfo through the last authority at sign', () => {
      DiagnosticLog.warn('net', 'failed https://user:secret@more@example.test/file');
      expect(DiagnosticLog.entries()[0].msg).toBe('failed https://[redacted]@example.test/file');
    });
  });

  /* Bundle d carries its own copy of this module (idb-chunks for thumb-store) beside bundle-b's. An entry d's copy
     logged went into a buffer Export JSON never reads. The ?copy= import is a second instance, as d's is. */
  describe('DiagnosticLog — one buffer for every bundle copy', () => {
    it('an entry logged through the other copy is in this copy\'s export, and a clear empties both', async () => {
      // @ts-ignore — the query makes a second module instance
      const d = await import('./diagnostic-log.js?copy=d');
      expect(d.DiagnosticLog).not.toBe(DiagnosticLog);
      d.DiagnosticLog.warn('thumb', 'thumbnail chunk write failed');
      expect(DiagnosticLog.entries().map((e) => e.msg)).toEqual(['thumbnail chunk write failed']);
      expect(JSON.parse(DiagnosticLog.toJSON())).toHaveLength(1);
      DiagnosticLog.clear();
      expect(d.DiagnosticLog.entries()).toEqual([]);
    });
  });
});

describe('a file asked for again', () => {
  /** @type {HTMLScriptElement[]} */
  let put = [];
  const page = () => { put = []; vi.spyOn(document.head, 'appendChild').mockImplementation((el) => { put.push(/** @type {any} */ (el)); return el; }); };
  /** What the browser does with a file it could not read as a script: its error, then its load. @param {HTMLScriptElement} s */
  const comesBroken = (s) => { window.dispatchEvent(new ErrorEvent('error', { filename: s.src, message: "Unexpected token '<'" })); /** @type {any} */ (s).onload(); };
  afterEach(() => { vi.restoreAllMocks(); delete /** @type {any} */ (window).VERSE_RELATED; });

  describe('addScript', () => {
    it('"Try again" asks for it again', async () => {
      page();
      const first = ensureVerseRelated();
      comesBroken(put[0]);
      expect(await first).toBeNull();
      const again = ensureVerseRelated();
      expect(put.length).toBe(2);
      /** @type {any} */ (window).VERSE_RELATED = { counts: '' };
      /** @type {any} */ (put[1]).onload();
      expect(await again).toEqual({ counts: '' });
    });
  });
});
