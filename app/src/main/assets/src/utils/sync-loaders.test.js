// @ts-nocheck -- drives the real module through a fake __makeLazyLoader installed on globalThis.
/* sync-loaders — the two lazy read-along timing files.
   ─────────────────────────────────────────────────────────────────────────
   audio-sync.js (letters) and bible-sync-<edition>.js (Bible) are fetched on
   demand through index.html's __makeLazyLoader factory. This module is the
   ONLY place their path literals live, and that is load-bearing: the deploy
   (tools/list-runtime-src-assets.js) and the APK gate (tools/check-apk-assets.js)
   derive what ships by scanning src/ for exactly these strings, and neither
   scans index.html — which is why the Bible loader moved out of it (c41).

   What these pin: every export is a no-op where the factory is absent (jsdom,
   boot order), one loader per file for the life of the page, the store's
   version is the corpus's own notify, a failed load resolves rather than
   throws, and the Bible key guard admits only `bible-<edition>`. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadAudioSync, loadBibleSync, loadAnswers, resetSyncLoadersForTests } from './sync-loaders.js';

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

