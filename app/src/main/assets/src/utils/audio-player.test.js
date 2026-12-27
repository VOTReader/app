// @ts-nocheck — drives a fake media element in jsdom
/* audio-player — the streaming audio-letter store.

   jsdom has no media pipeline, so `globalThis.Audio` is replaced with an
   EventTarget-backed FakeAudio and the module is re-imported per test
   (vi.resetModules + dynamic import) to reset its singleton state. The
   manifest globals are installed on globalThis in beforeEach, matching the
   classic-script `var AUDIO_MANIFEST` reality of src/data/audio-manifest.js. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { AUDIO_RESUME_REWIND_SEC } from './audio-track.js';
import { _resetCoverArt } from './audio-player/cover-art.js';

/** Mimics the bits of HTMLAudioElement this module touches. */
class FakeAudio extends EventTarget {
  constructor() {
    super();
    FakeAudio.last = this;
    this._src = '';
    this.srcHistory = [];
    this.currentTime = 0;
    // HAVE_NOTHING. A prewarm's preload='metadata' raises this to
    // HAVE_METADATA (1) behind the app's back, which is exactly the state
    // the deferred-seek tests below have to be able to describe.
    this.readyState = 0;
    this.duration = 0;
    this.paused = true;
    this.played = false;
    this.preload = '';
    this.error = null;
    this.loadCalls = 0;
    this.defaultPlaybackRate = 1;
    this.playbackRate = 1;
  }
  // Assigning src resets the media element — real behavior, and it keeps the
  // prev()/next() tests honest about where currentTime stands after a switch.
  // The load algorithm also resets playbackRate to defaultPlaybackRate, which
  // is why _start() must apply the chosen rate AFTER pointing at the track.
  get src() { return this._src; }
  set src(v) { this._src = v; this.srcHistory.push(v); this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
  play() { FakeAudio.sounding = this; this.played = true; this.paused = false; return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
  load() { this.loadCalls++; }
  // The queue warmer releases its connection via removeAttribute('src'),
  // which real elements have and EventTarget doesn't.
  removeAttribute(name) { if (name === 'src') this._src = ''; }
}

const MANIFEST = {
  'vol1:preface': [['idPreface', 'B']],
  'vol1:letter-a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']],
  'vol1:letter-c': [['idC', 'T']],
  'vol2:solo': [['idSolo', 'M']],
  // A study's chapters (volKey 'study', ids are chapter ids; ch3 has no recording).
  'study:lamb-ch1': [['idLamb1', 'V']],
  'study:lamb-ch2': [['idLamb2', 'V']],
  'study:purity-ch1': [['idPurity1', 'V']],
};

/* Cross-reader alternates: a complete second reading of the same letter,
   ordered by reader rank. Only letters with a genuine alternate appear. */
const ALTERNATES = {
  'vol1:letter-c': [['V', [['idCv']]]],
  'vol1:letter-a': [['V', [['idA1v', 'Part 1'], ['idA2v', 'Part 2']]]],
};

const SECTIONS = {
  wtlb1: [
    ['Part 1 · Intro–19', 'sec1', 'V'],
    ['Part 2 · 20–39', 'sec2', 'V'],
    ['Part 3 · 40–59', 'sec3', 'V'],
  ],
};

const ITEMS = [
  { id: 'preface', title: 'Preface' },
  { id: 'letter-a', title: 'Letter A' },
  { id: 'letter-b', title: 'Letter B (no audio)' },
  { id: 'letter-c', title: 'Letter C' },
];

const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';

let AudioPlayer;
let AUDIO_TOAST_ID;
let trackUrl;
let toastMod;
let bridge;

/** Fresh module instance (the store is a module-level singleton). */
async function load() {
  vi.resetModules();
  const mod = await import('./audio-player.js');
  toastMod = await import('./toast.js');
  AudioPlayer = mod.AudioPlayer;
  AUDIO_TOAST_ID = mod.AUDIO_TOAST_ID;
  trackUrl = mod.trackUrl;
}

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
}

/** The element the module lazily created on first play. */
const el = () => FakeAudio.last;

beforeEach(async () => {
  FakeAudio.last = null;
  globalThis.Audio = FakeAudio;
  globalThis.AUDIO_MANIFEST = MANIFEST;
  globalThis.AUDIO_SECTIONS = SECTIONS;
  globalThis.AUDIO_ALTERNATES = ALTERNATES;
  localStorage.removeItem('vot-audio-pos');   // no cross-test resume state
  setOnline(true);
  bridge = { setAudioActive: vi.fn(), setAudioNowPlaying: vi.fn() };
  window.AndroidBridge = bridge;
  await load();
});

afterEach(() => {
  if (toastMod) toastMod._resetToasts();
  const arbiter = globalThis.__votAudioArbiter;
  if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
  delete globalThis.AUDIO_MANIFEST;
  delete globalThis.AUDIO_SECTIONS;
  delete globalThis.AUDIO_ALTERNATES;
  delete globalThis.AudioLibraryStore;
  delete globalThis.AudioPositionsStore;
  delete globalThis.__votAudioArbiter;
  delete globalThis.Audio;
  delete window.AndroidBridge;
  setOnline(true);
});

describe('audio-player — trackUrl + readerLabel', () => {
  it('builds the GitHub release stream URL (Drive id = asset name)', () => {
    expect(trackUrl('abc123')).toBe('https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/abc123.mp3');
  });

  it('maps every reader code, null for unknown', () => {
    expect(AudioPlayer.readerLabel('B')).toBe('Read by Benjamin');
    expect(AudioPlayer.readerLabel('T')).toBe('Read by Timothy');
    expect(AudioPlayer.readerLabel('V')).toBe('Text-to-speech');
    expect(AudioPlayer.readerLabel('M')).toBe('Read with music');
    expect(AudioPlayer.readerLabel('Z')).toBe(null);
    expect(AudioPlayer.readerLabel(undefined)).toBe(null);
  });
});

describe('audio-player — manifest guards', () => {
  it('reports no audio at all when the lazy corpus globals are absent', async () => {
    delete globalThis.AUDIO_MANIFEST;
    delete globalThis.AUDIO_SECTIONS;
    await load();
    expect(AudioPlayer.hasAudio('vol1', 'letter-a')).toBe(false);
    expect(AudioPlayer.collectionHasAudio('vol1')).toBe(false);
    expect(AudioPlayer.sectionsFor('wtlb1')).toBe(null);
  });

  it('hasAudio matches on the "volKey:letterId" key', () => {
    expect(AudioPlayer.hasAudio('vol1', 'letter-a')).toBe(true);
    expect(AudioPlayer.hasAudio('vol1', 'letter-b')).toBe(false);
    expect(AudioPlayer.hasAudio('vol2', 'letter-a')).toBe(false);
  });

  it('collectionHasAudio answers per volKey prefix', () => {
    expect(AudioPlayer.collectionHasAudio('vol1')).toBe(true);
    expect(AudioPlayer.collectionHasAudio('vol2')).toBe(true);
    expect(AudioPlayer.collectionHasAudio('vol9')).toBe(false);
  });

  it('caches the per-volKey answer after the first real computation', () => {
    expect(AudioPlayer.collectionHasAudio('vol1')).toBe(true);
    delete globalThis.AUDIO_MANIFEST;
    // Cached — a manifest read would now return false.
    expect(AudioPlayer.collectionHasAudio('vol1')).toBe(true);
  });

  it('does NOT cache a pre-corpus "no" (the manifest arrives lazily)', () => {
    delete globalThis.AUDIO_MANIFEST;
    expect(AudioPlayer.collectionHasAudio('vol1')).toBe(false);
    globalThis.AUDIO_MANIFEST = MANIFEST;
    expect(AudioPlayer.collectionHasAudio('vol1')).toBe(true);
  });

  it('sectionsFor returns the section list or null', () => {
    expect(AudioPlayer.sectionsFor('wtlb1')).toHaveLength(3);
    expect(AudioPlayer.sectionsFor('wtlb2')).toBe(null);
  });
});

describe('audio-player — playLetter', () => {
  it('queues every part with its label and starts playback', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
    const s = AudioPlayer.getState();
    expect(s.status).not.toBe('idle');
    expect(s.qi).toBe(0);
    expect(s.queue).toEqual([
      { key: 'vol1:letter-a', title: 'Letter A', sub: 'Volume One', url: URL_OF('idA1'), readerCode: 'B', partLabel: 'Part 1' },
      { key: 'vol1:letter-a', title: 'Letter A', sub: 'Volume One', url: URL_OF('idA2'), readerCode: 'B', partLabel: 'Part 2' },
    ]);
    expect(el().src).toBe(URL_OF('idA1'));
    expect(el().played).toBe(true);
    expect(el().preload).toBe('none');
  });

  it('leaves partLabel null on a single-part letter', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    expect(AudioPlayer.getState().queue[0]).toMatchObject({ partLabel: null, sub: null, readerCode: 'T' });
  });

  it('is a no-op for a letter with no recording', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-b', title: 'Letter B' } });
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(AudioPlayer.getState().queue).toHaveLength(0);
    expect(el()).toBe(null); // never even constructed the element
  });

  it('queues the collection FROM the letter onward when the registry is present', () => {
    // index.html registry globals — present in the real app, absent above so
    // the single-letter fallback tests stay honest.
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
      const s = AudioPlayer.getState();
      // Forward-only: Letter A's parts + Letter C follow; the preface stays behind.
      expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
      expect(s.qi).toBe(0);
      expect(el().src).toBe(URL_OF('idA1'));
      AudioPlayer.next();
      AudioPlayer.next();                          // walks forward into the neighboring letter
      expect(el().src).toBe(URL_OF('idC'));
      // Persisted as a collection source so a restart rebuilds the same queue.
      const snapshot = JSON.parse(localStorage.getItem('vot-audio-pos'));
      expect(snapshot.mode).toBe('collection');
      expect(snapshot.startKey).toBe('vol1:letter-a');
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });

  /* STUDIES CHAIN LIKE A BOOK (2026-09-20). A study chapter's Listen used to
     build a queue of ONE: 'study' is no collection in COL_BY_KEY, so the album
     branch never fired, next() found nothing and stop() dropped the bar at the
     chapter's end — where a Bible chapter runs on into the next. The study that
     owns the chapter (BIBLE_STUDIES, the lazy studies corpus) IS its collection:
     its chapters from this one onward, recordings only, forward-only. */
  it('a study chapter queues the REST OF ITS STUDY (recordings only), like a book', () => {
    globalThis.BIBLE_STUDIES = [
      { id: 'purity', title: 'Purity', chapters: [{ id: 'purity-ch1', title: 'P1' }] },
      { id: 'lamb', title: 'The Lamb of God', chapters: [{ id: 'lamb-ch1', title: 'One' }, { id: 'lamb-ch2', title: 'Two' }, { id: 'lamb-ch3', title: 'Three (no recording)' }] },
    ];
    try {
      AudioPlayer.playLetter({ volKey: 'study', letter: { id: 'lamb-ch1', title: 'One' }, collectionLabel: 'The Lamb of God' });
      const s = AudioPlayer.getState();
      expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idLamb1'), URL_OF('idLamb2')]);
      expect(s.queue.map((t) => t.key)).toEqual(['study:lamb-ch1', 'study:lamb-ch2']);
      AudioPlayer.next();
      expect(el().src).toBe(URL_OF('idLamb2'));            // chapter 1 ended: chapter 2 plays by itself
      expect(JSON.parse(localStorage.getItem('vot-audio-pos')).mode).toBe('collection');
    } finally {
      delete globalThis.BIBLE_STUDIES;
    }
  });

  /* ra1 (2026-09-21): the site order runs on PAST a study's last chapter, the
     way a book runs into the next book. The next study in the order every page
     lists them (12-25; the data file has another) that has any recording is the next unit; a study with no recordings is
     passed over; the last study ends the order. */
  it('a study runs on into the next recorded study in the order they are listed (Purity -> Lamb of God)', () => {
    globalThis.BIBLE_STUDIES = [
      { id: 'lamb-of-god', title: 'The Lamb of God', chapters: [{ id: 'lamb-ch1', title: 'One' }, { id: 'lamb-ch2', title: 'Two' }] },
      { id: 'state-of-the-dead', title: 'State of the Dead', chapters: [{ id: 'state-ch1', title: 'S1 (no recording)' }] },
      { id: 'purity', title: 'Purity', chapters: [{ id: 'purity-ch1', title: 'P1' }] },
    ];
    try {
      AudioPlayer.playLetter({ volKey: 'study', letter: { id: 'purity-ch1', title: 'P1' }, collectionLabel: 'Purity' });   // its last: the order is appended now
      const s = AudioPlayer.getState();
      expect(s.queue.map((t) => t.key)).toEqual(['study:purity-ch1', 'study:lamb-ch1', 'study:lamb-ch2']);
      expect(s.queue[1].sub).toBe('The Lamb of God');       // the next study's own name, not Purity's
      AudioPlayer.next();
      expect(el().src).toBe(URL_OF('idLamb1'));
      expect(AudioPlayer.getState().status).not.toBe('idle');
      AudioPlayer.next();
      AudioPlayer.next();                                   // the last study ends the order
      expect(AudioPlayer.getState().status).toBe('idle');
    } finally {
      delete globalThis.BIBLE_STUDIES;
    }
  });

  it('a study chapter still plays alone when the studies corpus has not landed', () => {
    AudioPlayer.playLetter({ volKey: 'study', letter: { id: 'lamb-ch1', title: 'One' }, collectionLabel: 'The Lamb of God' });
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idLamb1')]);
  });
});

describe('audio-player — playCollection', () => {
  it('skips items without audio, expands parts, keeps caller order (preface first)', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    const q = AudioPlayer.getState().queue;
    expect(q.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
    expect(q[0].title).toBe('Preface');
    expect(AudioPlayer.getState().qi).toBe(0);
  });

  it('startId sets a forward-only horizon — the letters behind it are not queued', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, startId: 'letter-a' });
    const s = AudioPlayer.getState();
    expect(s.qi).toBe(0);
    expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
    expect(el().src).toBe(URL_OF('idA1'));
  });

  it('prev at the chosen start clamps — it never walks into the letters behind it', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, startId: 'letter-a' });
    el().currentTime = 1.0;   // under the restart threshold
    AudioPlayer.prev();
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(el().src).toBe(URL_OF('idA1'));   // still Letter A, not the preface
  });

  it('falls back to the full queue when startId has no audio', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, startId: 'letter-b' });
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(AudioPlayer.getState().queue).toHaveLength(4);
  });

  it('is a no-op when nothing in the collection has audio', () => {
    AudioPlayer.playCollection({ volKey: 'vol9', items: ITEMS });
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(AudioPlayer.getState().queue).toHaveLength(0);
  });
});

describe('audio-player — playSection', () => {
  it('queues the chosen section and the ones after it (forward-only)', () => {
    AudioPlayer.playSection('wtlb1', 1, 'Words To Live By');
    const s = AudioPlayer.getState();
    expect(s.queue.map((t) => t.url)).toEqual([URL_OF('sec2'), URL_OF('sec3')]);
    expect(s.qi).toBe(0);
    expect(s.queue[1]).toEqual({
      key: null, title: 'Part 3 · 40–59', sub: 'Words To Live By',
      url: URL_OF('sec3'), readerCode: 'V', partLabel: null,
    });
    expect(el().src).toBe(URL_OF('sec2'));
  });

  it('sectionTracks names the very files playSection queues (what a compilation\'s Download saves, item 8)', () => {
    const tracks = AudioPlayer.sectionTracks('wtlb1', 'Words To Live By');
    expect(tracks.map((t) => t.url)).toEqual([URL_OF('sec1'), URL_OF('sec2'), URL_OF('sec3')]);
    AudioPlayer.playSection('wtlb1', 1, 'Words To Live By');
    expect(AudioPlayer.getState().queue).toEqual(tracks.slice(1));
    expect(AudioPlayer.sectionTracks('wtlb2')).toEqual([]);
  });

  it('clamps an out-of-range index and no-ops for a collection with no sections', () => {
    AudioPlayer.playSection('wtlb1', 99);
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(AudioPlayer.getState().queue).toHaveLength(1);   // clamped to the last section
    expect(el().src).toBe(URL_OF('sec3'));
    AudioPlayer.stop();
    AudioPlayer.playSection('wtlb2', 0);
    expect(AudioPlayer.getState().queue).toHaveLength(0);
  });
});

describe('audio-player — next / prev / seek / stop', () => {
  it('auto-advances to the next part when the track ends', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('ended'));
    expect(AudioPlayer.getState().qi).toBe(1);
    expect(el().src).toBe(URL_OF('idA2'));
  });

  it('stops at the end of the queue (status idle, queue cleared, connection dropped)', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('ended'));
    const s = AudioPlayer.getState();
    expect(s.status).toBe('idle');
    expect(s.queue).toHaveLength(0);
    expect(s.qi).toBe(0);
    expect(el().src).toBe('');       // src cleared…
    expect(el().loadCalls).toBe(1);  // …and load() drops the Drive connection
  });

  it('the end of the order is Finished for 10 s, by the collection the bar named (player brief 3g: it vanished silently)', () => {
    vi.useFakeTimers();
    try {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
      el().dispatchEvent(new Event('ended'));
      expect(AudioPlayer.getState().status).toBe('idle');
      const fin = AudioPlayer.finished();
      expect(fin && fin.label).toBe('Volume One');
      expect(fin.portion).toBe(false);
      expect(fin.queue.map((t) => t.url)).toEqual([URL_OF('idC')]);
      expect(document.getElementById(AUDIO_TOAST_ID), 'the bar says it now, not a toast').toBeNull();
      vi.advanceTimersByTime(9900);
      expect(AudioPlayer.finished()).not.toBeNull();
      vi.advanceTimersByTime(200);
      expect(AudioPlayer.finished()).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it('Replay plays the finished queue again from its top at 0:00', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('ended'));
    el().currentTime = 50;
    el().dispatchEvent(new Event('ended'));
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(AudioPlayer.replayFinished()).toBe(true);
    const s = AudioPlayer.getState();
    expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2')]);
    expect(s.qi).toBe(0);
    expect(el().src).toBe(URL_OF('idA1'));
    expect(s.status).not.toBe('idle');
    expect(AudioPlayer.finished()).toBeNull();
    expect(AudioPlayer.replayFinished(), 'spent').toBe(false);
  });

  it('Close is not an ending, and anything that starts ends Finished', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    AudioPlayer.stop();
    expect(AudioPlayer.finished()).toBeNull();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('ended'));
    expect(AudioPlayer.finished()).not.toBeNull();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.finished()).toBeNull();
    AudioPlayer.stop();
    expect(AudioPlayer.finished(), 'a later stop never brings it back').toBeNull();
  });

  it('prev restarts the current track when more than 3s in', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
    AudioPlayer.next();
    expect(AudioPlayer.getState().qi).toBe(1);
    el().duration = 100;
    el().currentTime = 12;
    AudioPlayer.prev();
    expect(AudioPlayer.getState().qi).toBe(1);
    expect(el().currentTime).toBe(0);
    expect(AudioPlayer.getState().time).toBe(0);
  });

  it('prev steps back under 3s and clamps at the head of the queue', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
    AudioPlayer.next();
    el().currentTime = 1.5;
    AudioPlayer.prev();
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(el().src).toBe(URL_OF('idPreface'));
    AudioPlayer.prev();
    expect(AudioPlayer.getState().qi).toBe(0);
  });

  /* Head of queue is where "previous" is most often pressed and was the one
     place it did nothing: the clamp walked qi to ITSELF, and _start() skips the
     src assignment when the URL is unchanged, so the element kept playing from
     wherever it was. Both sides of the 3s threshold must restart. */
  it('prev at the head RESTARTS the track when under the 3s threshold', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
    expect(AudioPlayer.getState().qi).toBe(0);
    el().duration = 100;
    el().currentTime = 1.5;
    const srcAssignments = el().srcHistory.length;

    AudioPlayer.prev();
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(el().currentTime).toBe(0);
    expect(AudioPlayer.getState().time).toBe(0);
    // A restart is a SEEK, never a re-fetch of a track already streaming.
    expect(el().srcHistory).toHaveLength(srcAssignments);
  });

  it('prev at the head restarts past the 3s threshold too, and on a queue of one', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
    el().duration = 100;
    el().currentTime = 42;
    AudioPlayer.prev();
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(el().currentTime).toBe(0);

    // The lone-recording case the bar now exposes as a Restart control.
    AudioPlayer.stop();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().duration = 100;
    el().currentTime = 2;
    AudioPlayer.prev();
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(el().currentTime).toBe(0);
    el().currentTime = 30;
    AudioPlayer.prev();
    expect(el().currentTime).toBe(0);
  });

  it('seek clamps to [0, duration]', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().duration = 60;
    el().dispatchEvent(new Event('durationchange'));
    AudioPlayer.seek(-5);
    expect(el().currentTime).toBe(0);
    AudioPlayer.seek(1000);
    expect(el().currentTime).toBe(60);
    AudioPlayer.seek(12.5);
    expect(AudioPlayer.getState().time).toBe(12.5);
  });

  it('toggle pauses a playing track and resumes a paused one; no-ops when idle', () => {
    AudioPlayer.toggle(); // idle — must not throw or build an element
    expect(el()).toBe(null);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    expect(AudioPlayer.getState().status).toBe('playing');
    AudioPlayer.toggle();
    expect(AudioPlayer.getState().status).toBe('paused');
    el().played = false;
    AudioPlayer.toggle();
    expect(el().played).toBe(true);
  });

  it('pauseIfPlaying pauses a loading track before it can bleed into a recording', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    AudioPlayer.pauseIfPlaying();
    expect(el().paused).toBe(true);
    expect(AudioPlayer.getState().status).toBe('paused');
  });

  it('does not wedge or self-restart when paused during loading', () => {
    vi.useFakeTimers();
    try {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      expect(AudioPlayer.getState().status).toBe('loading');
      AudioPlayer.toggle();
      expect(el().paused).toBe(true);
      expect(AudioPlayer.getState().status).toBe('paused');
      const srcAssignments = el().srcHistory.length;
      vi.advanceTimersByTime(21000);
      expect(el().srcHistory).toHaveLength(srcAssignments);

      AudioPlayer.toggle();
      el().dispatchEvent(new Event('playing'));
      expect(AudioPlayer.getState().status).toBe('playing');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('audio-player — listening controls + arbitration', () => {
  it('uses the saved speed preference, records a trusted direct play, and rejects arbitrary URLs', () => {
    const library = {
      getPlaybackRate: vi.fn(() => 1.5),
      recordPlayed: vi.fn(),
      setPlaybackRate: vi.fn(),
    };
    globalThis.AudioLibraryStore = library;
    const direct = {
      key: 'vol2:solo', title: 'Solo', sub: 'Volume Two', url: URL_OF('idSolo'), readerCode: 'M', partLabel: null,
    };
    AudioPlayer.playTrack(direct);
    expect(AudioPlayer.getState().rate).toBe(1.5);
    // Both must hold AFTER the src assignment's load-algorithm reset.
    expect(el().playbackRate).toBe(1.5);
    expect(el().defaultPlaybackRate).toBe(1.5);
    expect(library.recordPlayed).toHaveBeenCalledWith(expect.objectContaining({ url: URL_OF('idSolo') }));

    AudioPlayer.setPlaybackRate(1.25);
    expect(el().playbackRate).toBe(1.25);
    expect(el().defaultPlaybackRate).toBe(1.25);
    expect(library.setPlaybackRate).toHaveBeenCalledWith(1.25);

    // A fine rate (2026-09-21) reaches the element unrounded, and the
    // read-along clock is the element's own currentTime with NO rate term:
    // at 1.37x the wash asks for where the audio IS, never time x rate.
    AudioPlayer.setPlaybackRate(1.37);
    expect(el().playbackRate).toBe(1.37);
    expect(library.setPlaybackRate).toHaveBeenCalledWith(1.37);
    el().readyState = 1; el().currentTime = 42.5;
    expect(AudioPlayer.getPreciseTime()).toBe(42.5);

    AudioPlayer.stop();
    AudioPlayer.playTrack({ ...direct, url: 'https://example.test/not-vot.mp3' });
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(AudioPlayer.getState().queue).toEqual([]);
  });

  it('a sleep timer that ran out while he had it paused does not stop his next Play, nor Listen elsewhere', () => {
    vi.useFakeTimers();
    try {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      el().dispatchEvent(new Event('playing'));
      /** Paused with fifteen minutes to go; the phone sleeps for eight hours, and its timers with it. */
      const night = () => {
        AudioPlayer.setSleepTimer(15);
        AudioPlayer.toggle();
        expect(AudioPlayer.getState().status).toBe('paused');
        vi.setSystemTime(Date.now() + 8 * 3600000);
      };
      const heard = () => { el().dispatchEvent(new Event('playing')); el().currentTime = 30; el().dispatchEvent(new Event('timeupdate')); };
      night();
      AudioPlayer.toggle();
      heard();
      expect(AudioPlayer.getState().status).toBe('playing');
      expect(AudioPlayer.getState().sleepEndsAt).toBe(0);
      night();
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
      heard();
      expect(AudioPlayer.getState().status).toBe('playing');
      expect(document.getElementById(AUDIO_TOAST_ID)?.textContent || '').not.toContain('sleep timer');
    } finally { vi.useRealTimers(); }
  });

  it('pauses at the end of a session-only sleep timer without clearing the queue', () => {
    vi.useFakeTimers();
    try {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      el().dispatchEvent(new Event('playing'));
      expect(AudioPlayer.setSleepTimer(15)).toBe(true);
      expect(AudioPlayer.getSleepRemainingSeconds()).toBe(900);
      vi.advanceTimersByTime(15 * 60000);
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(AudioPlayer.getState().queue).toHaveLength(1);
      expect(AudioPlayer.getState().sleepEndsAt).toBe(0);
      expect(el().paused).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('edits only future queue entries and persists an edited queue as a custom source', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    AudioPlayer.next(); // current = Letter A, part 1; keep it fixed while rearranging after it
    expect(AudioPlayer.moveUpcoming(3, 2)).toBe(true);
    expect(AudioPlayer.getState().queue.map((track) => track.url)).toEqual([
      URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idC'), URL_OF('idA2'),
    ]);
    expect(AudioPlayer.removeUpcoming(3)).toBe(true);
    expect(AudioPlayer.removeUpcoming(1)).toBe(false); // current track is protected

    const snapshot = JSON.parse(localStorage.getItem('vot-audio-pos'));
    expect(snapshot).toMatchObject({ v: 2, mode: 'custom', qi: 1 });
    expect(snapshot.customQueue.map((track) => track.url)).toEqual([
      URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idC'),
    ]);
  });

  it('a custom queue is saved from one copy per queue, not re-copied on every write (player brief s7)', () => {
    const put = vi.fn(async () => {});
    globalThis.IDBAdapter = { put, get: vi.fn(async () => null), delete: vi.fn(async () => {}) };
    try {
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
      AudioPlayer.next();
      expect(AudioPlayer.moveUpcoming(3, 2)).toBe(true);   // an edited queue persists as custom
      el().dispatchEvent(new Event('playing'));
      const saved = () => put.mock.calls.map((c) => c[2]).filter((s) => s && s.mode === 'custom').map((s) => s.customQueue);
      for (const t of [5, 10, 15]) { el().currentTime = t; el().dispatchEvent(new Event('timeupdate')); }
      const ticks = saved().slice(-3);
      expect(ticks).toHaveLength(3);
      expect(new Set(ticks).size).toBe(1);                  // one saved copy, written three times
      // an edit is a new queue, and the next write carries it
      expect(AudioPlayer.removeUpcoming(3)).toBe(true);
      const after = saved().at(-1);
      expect(after).not.toBe(ticks[0]);
      expect(after.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idC')]);
    } finally {
      delete globalThis.IDBAdapter;
    }
  });

  it('pauses the VOT stream when a journal or other DOM audio element starts', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    const memo = document.createElement('audio');
    document.body.appendChild(memo);
    try {
      memo.dispatchEvent(new Event('play', { bubbles: true }));
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(el().paused).toBe(true);
    } finally {
      memo.remove();
    }
  });

  // 2026-12-27: a voice note was played while the letter stood paused; Play on the bar left the two sounding together
  it('Play after a pause stops the voice note that is sounding, as a start does', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().readyState = 4;
    el().dispatchEvent(new Event('playing'));
    AudioPlayer.toggle();
    expect(AudioPlayer.getState().status).toBe('paused');
    const memo = document.createElement('audio');
    Object.defineProperty(memo, 'paused', { value: false, configurable: true });
    const pause = vi.spyOn(memo, 'pause').mockImplementation(() => {});
    document.body.appendChild(memo);
    try {
      AudioPlayer.toggle();
      expect(el().paused).toBe(false);
      expect(pause).toHaveBeenCalledTimes(1);
    } finally {
      memo.remove();
    }
  });
});

/* The fourth sleep option. A minute countdown cannot express "stop at the end
   of what I'm listening to": playback rate and buffering make any computed end
   time wrong, so the flag is read by the 'ended' EVENT, before the advance. */
/* audio-player-3 — THE BOOT SNAPSHOT AFTER A FINISHED RECORDING.

   The `ended` handler already knows a recording is finished and already protects
   ONE of the two things that remember a position:

     audio-player.js:537   _finishedUrl = (finished && finished.url) || null;
                    :538   _forgetPosition(_finishedUrl);
                    :1224  if (_finishedUrl && track.url === _finishedUrl) return;   <- _rememberPosition

   `_persist()` — the BOOT SNAPSHOT — has no such guard. On the normal path that
   does not matter, because next() advances qi and starts the new track BEFORE it
   persists, so the url no longer matches. On the sleep-at-track-end path there is
   no advance, so `_markPaused() -> _persist()` writes the finished recording at
   its ending clock, and the next session resumes AT the end of something the
   listener already heard. Pressing play fires `ended` again immediately, which
   runs `_notifyListened` a SECOND time for the same recording.

   The asymmetry is the defect: the per-recording map is guarded and the snapshot
   is not, and the guard that exists is the model for the one that does not. */
/* audio-player-4 — THE FORWARD-ONLY HORIZON IS PART-GRAINED AT PLAY TIME AND
   KEY-GRAINED IN THE SNAPSHOT.

   `playCollection` applies `startPartIndex` by SLICING, so a listener who starts
   at "Part 2" gets a queue whose first track IS part 2 (audio-player.js:1807).
   Nothing carries that across a reboot:

     :1402  _persist   writes startKey / startIndex / startReader — not the part
     :1444  _restore   reads the same three
     :1587  the rebuild slices to the start KEY, and a multi-part letter shares
            one key across its parts, so the queue regrows from part 1

   So the reader who deliberately left part 1 behind is handed it again on the next
   boot. It is the same forward-only promise the key-level horizon already keeps —
   "a rebuilt queue never regrows the tracks that were deliberately left behind" —
   applied one level down, where the code stops keeping it. */
describe('audio-player — the part-grained horizon across a reboot (audio-player-4)', () => {
  const snap = () => JSON.parse(localStorage.getItem('vot-audio-pos') || 'null');
  const rebuildGlobals = () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
  };
  const dropGlobals = () => {
    delete globalThis.COL_BY_KEY;
    delete globalThis.colPreface;
    delete globalThis.colLetterArr;
  };

  it('CONTROL and precondition: starting at PART 2 really does slice the live queue', () => {
    /* If playCollection's own slicing ever broke, every assertion below would be
       about a queue that never had a part horizon — and "the rebuild matches the
       live queue" would pass with both wrong. */
    AudioPlayer.playCollection({
      volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One',
      startId: 'letter-a', startPartIndex: 1,
    });
    const st = AudioPlayer.getState();
    expect(st.queue).toHaveLength(2);                 // part 2, then Letter C
    expect(st.queue[0].url).toBe(URL_OF('idA2'));
    expect(st.queue[1].url).toBe(URL_OF('idC'));
  });

  it('the snapshot RECORDS the part the listener started at', () => {
    AudioPlayer.playCollection({
      volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One',
      startId: 'letter-a', startPartIndex: 1,
    });
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 30;
    el().dispatchEvent(new Event('timeupdate'));
    expect(snap().startKey).toBe('vol1:letter-a');
    expect(snap().startPartIndex).toBe(1);
  });

  it('THE READER-FACING CONSEQUENCE: a reboot does not hand part 1 back', async () => {
    AudioPlayer.playCollection({
      volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One',
      startId: 'letter-a', startPartIndex: 1,
    });
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 30;
    el().dispatchEvent(new Event('timeupdate'));

    await load();                                      // a fresh session
    rebuildGlobals();
    try {
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      expect(st.restoring).toBe(false);
      expect(st.queue).toHaveLength(2);                // NOT 3 — part 1 stays behind
      expect(st.queue[0].url).toBe(URL_OF('idA2'));
    } finally { dropGlobals(); }
  });

  it('survives a SECOND boot — the rebuild carries the horizon it just replayed', async () => {
    /* The rebuild's own `_setSource` has to record startPartIndex, or the first
       persist after a restore drops the horizon it has just replayed and the next
       boot regrows part 1. A bite on that pass-through left every other case here
       green, because none of them booted twice. */
    AudioPlayer.playCollection({
      volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One',
      startId: 'letter-a', startPartIndex: 1,
    });
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 30;
    el().dispatchEvent(new Event('timeupdate'));

    for (let boot = 0; boot < 2; boot++) {
      await load();
      rebuildGlobals();
      try {
        AudioPlayer.toggle();
        await new Promise((r) => setTimeout(r, 0));
        expect(AudioPlayer.getState().queue).toHaveLength(2);
        expect(AudioPlayer.getState().queue[0].url).toBe(URL_OF('idA2'));
        // …and this session persists the horizon again, for the next boot to find.
        el().dispatchEvent(new Event('playing'));
        el().currentTime = 45;
        el().dispatchEvent(new Event('timeupdate'));
        expect(snap().startPartIndex).toBe(1);
      } finally { dropGlobals(); }
    }
  });

  it('the run === 0 guard: a start letter that is GONE keeps the whole rebuild, not its last track', async () => {
    /* WITNESSABLE AT LAST, and only because audio-player-5 fixed what masked it.
       This guard's input is a startKey absent from the rebuilt queue — which was
       the same condition that left _rebuildRestoredQueue's qi at -1, so _start()
       emptied the bar whatever the guard did and no snapshot could separate the
       two. With the qi fallback reached, the guard's two outcomes are visible and
       different: the queue UNCHANGED (four tracks) against `slice(-1)`, which
       keeps exactly one and dresses it as a horizon. */
    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 2, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 1, time: 30,
      key: 'vol1:letter-gone', startKey: 'vol1:letter-gone', startPartIndex: 2,
      track: { key: 'vol1:letter-gone', title: 'A letter that is gone', sub: 'Volume One', url: URL_OF('idGone'), readerCode: 'B', partLabel: 'Part 3' },
    }));
    await load();
    rebuildGlobals();
    try {
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
      expect(st.qi).toBe(1);
    } finally { dropGlobals(); }
  });

  it('a snapshot claiming a part the letter no longer has lands on its LAST part', async () => {
    /* The clamp. Letter A has two parts; a snapshot claiming part 5 must not
       `slice(5)` — that empties the queue outright and the bar comes back with
       nothing to play. Clamped to the start item's own run, so it lands on part 2.

       The saved track is part TWO, because that is what a real snapshot at part 5 of
       a two-part letter carries. My first version said part ONE, and a snapshot that
       disagrees with itself is correctly repaired by _withRestoredAlternate rebuilding
       the whole letter — measured: 3 tracks, A1/A2/C, the slice undone. That was my
       fixture, not the clamp. */
    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 2, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 0,
      key: 'vol1:letter-a', time: 12,
      track: { key: 'vol1:letter-a', title: 'Letter A', sub: 'Volume One', url: URL_OF('idA2'), readerCode: 'B', partLabel: 'Part 2' },
      startKey: 'vol1:letter-a', startPartIndex: 5,
    }));
    await load();
    rebuildGlobals();
    try {
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      expect(st.queue).toHaveLength(2);                    // NOT emptied by slice(5)
      expect(st.queue[0].url).toBe(URL_OF('idA2'));        // the letter's last part
    } finally { dropGlobals(); }
  });

  it('CONTROL: a letter started with NO part horizon rebuilds unchanged', async () => {
    /* The arm that fails if the part slice is applied unconditionally, or if a
       missing field is read as anything other than "no part horizon". */
    AudioPlayer.playCollection({
      volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a',
    });
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 30;
    el().dispatchEvent(new Event('timeupdate'));
    expect(AudioPlayer.getState().queue).toHaveLength(3);   // A1, A2, C

    await load();
    rebuildGlobals();
    try {
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      expect(st.queue).toHaveLength(3);
      expect(st.queue[0].url).toBe(URL_OF('idA1'));
    } finally { dropGlobals(); }
  });
});

describe('audio-player — a dropped letter must not throw the rebuilt queue away (audio-player-5)', () => {
  /* A corpus bump that renames or retires a letter leaves last night's snapshot
     naming a key the rebuild cannot produce. The url search misses, the alternate
     swap misses, the by-key search finds no hits — and the clamp that exists for
     exactly this case sat behind an `else`, so it never ran. `_state.qi` stayed at
     -1, `_start()` read `queue[-1]`, found undefined and called `stop()`, which
     threw away the queue it had just rebuilt correctly. Measured before the fix:
     `len=0 qi=0 status=idle` where the rebuild had produced four real tracks. */
  const rebuildGlobals = () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
  };
  const dropGlobals = () => {
    delete globalThis.COL_BY_KEY;
    delete globalThis.colPreface;
    delete globalThis.colLetterArr;
  };

  const GONE_SNAPSHOT = (over) => Object.assign({
    v: 2, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 1, time: 1200,
    key: 'vol1:letter-gone', startKey: 'vol1:letter-gone', startPartIndex: null,
    track: { key: 'vol1:letter-gone', title: 'A letter that is gone', sub: 'Volume One', url: URL_OF('idGone'), readerCode: 'B', partLabel: null },
  }, over || {});

  async function boot(snapshot) {
    localStorage.setItem('vot-audio-pos', JSON.stringify(snapshot));
    await load();
    rebuildGlobals();
    try {
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
    } finally { dropGlobals(); }
    return AudioPlayer.getState();
  }

  it('PRECONDITION: the fixture corpus really has no letter-gone, so the fallback is the only route', () => {
    /* If the fixture ever grew this letter, every case below would be about a queue
       that CONTAINS the saved track, and the fallback would never be reached. */
    expect(ITEMS.some((i) => i.id === 'letter-gone')).toBe(false);
    expect(Object.keys(MANIFEST)).not.toContain('vol1:letter-gone');
  });

  it('THE READER-FACING CONSEQUENCE: the rebuilt collection survives the letter it lost', async () => {
    const st = await boot(GONE_SNAPSHOT());
    expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
    expect(st.qi).toBe(1);
    expect(st.status).not.toBe('idle');
    expect(el()).not.toBe(null);
    expect(el().src).toBe(URL_OF('idA1'));
  });

  it('the saved clock does NOT follow into a recording it never belonged to', async () => {
    /* The snapshot's 1,200 seconds are an offset into the letter that is gone.
       Carrying it into whatever the clamp lands on seeks twenty minutes into a
       three-minute recording, which ends the track at once and skips it. The
       honest answer on this path is no position, not someone else's position. */
    const st = await boot(GONE_SNAPSHOT());
    expect(st.queue).not.toHaveLength(0);
    expect(el()).not.toBe(null);
    el().duration = 180;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(0);
  });

  it('a saved index past the end of a SHRUNKEN collection lands inside it, not past it', async () => {
    /* The clamp itself, and a second route to the same empty bar. A corpus that
       retires letters makes last night's qi larger than tonight's queue; without
       `Math.min(..., queue.length - 1)` the rebuild sets qi to 9, `_start()` reads
       queue[9], finds undefined and calls stop(). Written because a bite on the
       Math.min read 0 RED: every case above used an index the queue still had. */
    const st = await boot(GONE_SNAPSHOT({ qi: 9 }));
    expect(st.queue).toHaveLength(4);
    expect(st.qi).toBe(3);
    expect(el()).not.toBe(null);
    expect(el().src).toBe(URL_OF('idC'));
  });

  it('CONTROL: a saved track still in the corpus keeps BOTH its place and its clock', async () => {
    /* The arm that fails if the fallback is applied unconditionally, or if the
       clock is zeroed on the path where it still means something. */
    const st = await boot(GONE_SNAPSHOT({
      qi: 1, time: 123, key: 'vol1:letter-a', startKey: 'vol1:letter-a',
      track: { key: 'vol1:letter-a', title: 'Letter A', sub: 'Volume One', url: URL_OF('idA2'), readerCode: 'B', partLabel: 'Part 2' },
    }));
    expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
    expect(st.qi).toBe(1);
    el().duration = 500;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(123);
  });

  it('CONTROL: a stale URL whose KEY still exists lands by key, clock intact', async () => {
    /* The branch immediately above the fallback. Turning its `else if` into a
       plain `if` must not cost the by-key search its answer. */
    const st = await boot(GONE_SNAPSHOT({
      qi: 0, time: 77, key: 'vol1:letter-c', startKey: null,
      track: { key: 'vol1:letter-c', title: 'Letter C', sub: 'Volume One', url: URL_OF('idRetired'), readerCode: 'T', partLabel: null },
    }));
    expect(st.queue[st.qi].url).toBe(URL_OF('idC'));
    el().duration = 400;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(77);
  });
});

describe('audio-player — the restored bar closed while its first Play still loads the corpus (sweep v82)', () => {
  /* The first tap on a restored bar clears the pending restore and then awaits the lazy VOT corpus (2-5 MB, seconds
     on a budget phone). A ✕ in that window ran stop(), and the rebuild then carried on regardless: it set the source,
     the queue and qi and started playing, so the bar the reader had just closed came back, playing. */
  const SNAPSHOT = {
    v: 2, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 0,
    key: 'vol1:preface', time: 90,
    track: { key: 'vol1:preface', title: 'Preface', sub: 'Volume One', url: URL_OF('idPreface'), readerCode: 'B', partLabel: null },
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  /** A cold boot onto a restored bar before the VOT corpus has landed; returns the call that lands it. */
  async function restoredBeforeCorpus() {
    localStorage.setItem('vot-audio-pos', JSON.stringify(SNAPSHOT));
    await load();
    delete globalThis.AUDIO_MANIFEST;
    let land = () => {};
    globalThis.__loadVotCorpus = vi.fn(() => new Promise((res) => {
      land = () => {
        globalThis.AUDIO_MANIFEST = MANIFEST;
        globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
        globalThis.colPreface = () => ITEMS[0];
        globalThis.colLetterArr = () => ITEMS.slice(1);
        res();
      };
    }));
    return () => land();
  }

  afterEach(() => {
    delete globalThis.__loadVotCorpus;
    delete globalThis.COL_BY_KEY;
    delete globalThis.colPreface;
    delete globalThis.colLetterArr;
  });

  it('CONTROL: with nothing in between, the rebuild waits for the corpus and then plays from the saved place', async () => {
    const landCorpus = await restoredBeforeCorpus();
    AudioPlayer.toggle();
    await flush();
    expect(globalThis.__loadVotCorpus).toHaveBeenCalledTimes(1);
    landCorpus();
    await flush();
    const st = AudioPlayer.getState();
    expect(st.status).not.toBe('idle');
    expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
    expect(el().src).toBe(URL_OF('idPreface'));
  });

  it('THE READER-FACING CONSEQUENCE: ✕ during the corpus load stays closed once the corpus lands', async () => {
    const landCorpus = await restoredBeforeCorpus();
    AudioPlayer.toggle();
    await flush();
    AudioPlayer.stop();
    landCorpus();
    await flush();
    const st = AudioPlayer.getState();
    expect(st.status).toBe('idle');
    expect(st.queue).toHaveLength(0);
    expect(el() ? el().played : false).toBe(false);
    expect(localStorage.getItem('vot-audio-pos')).toBe(null);   // nothing for the next boot to resurrect
  });

  it('Next during the load joins the rebuild: a step past the saved recording once the corpus lands, never a stop (sweep v021)', async () => {
    // It used to read the one-track placeholder as the end of a queue of one and stop; the bar now offers Next
    // while restoring, so Next has to mean Next.
    const landCorpus = await restoredBeforeCorpus();
    AudioPlayer.toggle();
    await flush();
    AudioPlayer.next();
    expect(AudioPlayer.getState().status).not.toBe('idle');
    landCorpus();
    await flush();
    const st = AudioPlayer.getState();
    expect(st.status).not.toBe('idle');
    expect(st.queue).toHaveLength(4);
    expect(st.qi).toBe(1);
    expect(el().src).toBe(URL_OF('idA1'));
  });

  it('✕ after a Next during the load still stays closed', async () => {
    const landCorpus = await restoredBeforeCorpus();
    AudioPlayer.toggle();
    await flush();
    AudioPlayer.next();
    AudioPlayer.stop();
    landCorpus();
    await flush();
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(AudioPlayer.getState().queue).toHaveLength(0);
    expect(el() ? el().played : false).toBe(false);
    expect(localStorage.getItem('vot-audio-pos')).toBe(null);
  });
});

describe('audio-player — the boot snapshot after a finished recording (audio-player-3)', () => {
  /** Play the collection and put a real clock on it, so there is something to write back. */
  const playedTo = (seconds) => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    el().currentTime = seconds;
    el().dispatchEvent(new Event('timeupdate'));
    return AudioPlayer.getState();
  };
  const snap = () => JSON.parse(localStorage.getItem('vot-audio-pos') || 'null');

  it('CONTROL and precondition: a normal pause mid-track persists THAT track at its clock', () => {
    /* The guard must not fire when nothing has finished. If this case ever goes
       red, every assertion below is about a snapshot that stopped being written
       at all, which looks identical to the fix working. */
    const st = playedTo(300);
    AudioPlayer.toggle();                                  // pause, mid-recording
    expect(snap().track.url).toBe(st.queue[0].url);
    expect(snap().time).toBe(300);
    expect(snap().qi).toBe(0);
  });

  it('ADVANCES past the recording the listener finished', () => {
    const st = playedTo(300);
    const finished = st.queue[0], upNext = st.queue[1];
    expect(AudioPlayer.setSleepAtTrackEnd()).toBe(true);

    el().dispatchEvent(new Event('ended'));

    /* The BAR is unchanged and that is deliberate: the reader who set a sleep
       timer wakes to "this is where you got to", paused at the end. */
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(AudioPlayer.getState().status).toBe('paused');
    /* The SNAPSHOT is the thing the next session resumes from, and it must not
       name a recording that is over. */
    expect(snap().qi).toBe(1);
    expect(snap().track.url).toBe(upNext.url);
    expect(snap().track.url).not.toBe(finished.url);
    expect(snap().time).toBe(0);
  });

  it('THE CONSEQUENCE: the next session does not count the same recording finished TWICE', async () => {
    playedTo(300);
    AudioPlayer.setSleepAtTrackEnd();
    el().dispatchEvent(new Event('ended'));

    // A fresh session, restoring from whatever the sleep path wrote.
    const listened = vi.fn();
    await load();
    globalThis.__votAudioListened = listened;
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.toggle();                                // the reader presses play
      await new Promise((r) => setTimeout(r, 0));
      el().dispatchEvent(new Event('ended'));
      /* Resuming AT the ending clock fires `ended` at once, and `_notifyListened`
         credits the completion again. After the fix the snapshot starts at
         letter-a part 1, whose completion is not announced until its LAST part —
         so nothing is counted here at all, which is the correct answer. */
      expect(listened).not.toHaveBeenCalled();
    } finally {
      delete globalThis.__votAudioListened;
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });

  it('CONTROL: a NORMAL track boundary advances the snapshot exactly ONE track, not two', () => {
    /* next() persists too, and it does so AFTER qi has already moved — so the
       url comparison is what stops the guard taking a second bite there. Without
       it, finishing a track normally writes a snapshot pointing one track past
       where the listener actually is, and they lose a whole recording on the next
       boot. A bite proved nothing witnessed this. */
    const st = playedTo(300);
    const upNext = st.queue[1];
    el().dispatchEvent(new Event('ended'));                 // no sleep armed: a real advance

    expect(AudioPlayer.getState().qi).toBe(1);              // the bar moved on
    expect(snap().qi).toBe(1);                              // and the snapshot agrees
    expect(snap().track.url).toBe(upNext.url);
    expect(snap().track.url).not.toBe(st.queue[2].url);     // not two
  });

  it('finishing the LAST recording clears the snapshot, the same as reaching the end normally', () => {
    /* next() calls stop() at the end of a queue, and stop() clears the snapshot
       because "the boot snapshot is the part that must not resurrect the bar".
       The sleep path must agree: there is nothing left to resume. */
    AudioPlayer.playLetter({ volKey: 'vol2', letter: { id: 'solo', title: 'Solo' } });
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 120;
    el().dispatchEvent(new Event('timeupdate'));
    expect(AudioPlayer.getState().queue).toHaveLength(1);
    expect(snap()).not.toBeNull();                          // it WAS written
    AudioPlayer.setSleepAtTrackEnd();

    el().dispatchEvent(new Event('ended'));

    expect(snap()).toBeNull();
  });
});

describe('audio-player — sleep at end of track', () => {
  it('pauses at the boundary instead of advancing, keeps the queue, and disarms itself', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    expect(AudioPlayer.setSleepAtTrackEnd()).toBe(true);
    expect(AudioPlayer.getState().sleepAtTrackEnd).toBe(true);
    const src = el().src;

    el().dispatchEvent(new Event('ended'));
    expect(AudioPlayer.getState().qi).toBe(0);              // never advanced
    expect(el().src).toBe(src);
    expect(AudioPlayer.getState().status).toBe('paused');
    expect(AudioPlayer.getState().queue).toHaveLength(4);   // pause, never stop
    expect(AudioPlayer.getState().sleepAtTrackEnd).toBe(false);
    expect(el().paused).toBe(true);
    // The words, then the one action every sleep end offers (pl-l2): 'Play 15 more minutes'.
    expect(document.getElementById(AUDIO_TOAST_ID).firstChild.textContent).toBe('The sleep timer stopped the sound.');
    expect(document.querySelector('#' + AUDIO_TOAST_ID + ' button').textContent).toBe('Play 15 more minutes');

    // One-shot: the next boundary advances normally.
    AudioPlayer.toggle();
    el().dispatchEvent(new Event('playing'));
    el().dispatchEvent(new Event('ended'));
    expect(AudioPlayer.getState().qi).toBe(1);
  });

  it('survives a pause and resume — it is a flag, not a clock', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
    el().dispatchEvent(new Event('playing'));
    AudioPlayer.setSleepAtTrackEnd();

    AudioPlayer.toggle();                                    // pause
    expect(AudioPlayer.getState().status).toBe('paused');
    expect(AudioPlayer.getState().sleepAtTrackEnd).toBe(true);
    AudioPlayer.toggle();                                    // resume
    el().dispatchEvent(new Event('playing'));
    expect(AudioPlayer.getState().sleepAtTrackEnd).toBe(true);

    el().dispatchEvent(new Event('ended'));
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(AudioPlayer.getState().status).toBe('paused');
  });

  it('Clear cancels it, and the two sleep modes replace each other', () => {
    // Fake timers pin the clock: getSleepRemainingSeconds() reads Date.now(),
    // and a >0.5s stall between arm and assert (seen under v8 coverage
    // instrumentation in CI) rounds 1800 down to 1799.
    vi.useFakeTimers();
    try {
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
      el().dispatchEvent(new Event('playing'));

      AudioPlayer.setSleepAtTrackEnd();
      AudioPlayer.clearSleepTimer();
      expect(AudioPlayer.getState().sleepAtTrackEnd).toBe(false);
      el().dispatchEvent(new Event('ended'));
      expect(AudioPlayer.getState().qi).toBe(1);               // disarmed — advanced

      // Arming a countdown drops the flag…
      AudioPlayer.setSleepAtTrackEnd();
      AudioPlayer.setSleepTimer(30);
      expect(AudioPlayer.getState().sleepAtTrackEnd).toBe(false);
      expect(AudioPlayer.getSleepRemainingSeconds()).toBe(1800);
      // …and arming the flag drops the countdown.
      AudioPlayer.setSleepAtTrackEnd();
      expect(AudioPlayer.getSleepRemainingSeconds()).toBe(0);
      expect(AudioPlayer.getState().sleepAtTrackEnd).toBe(true);
      AudioPlayer.clearSleepTimer();
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses to arm with nothing playing, and stop() disarms it', () => {
    expect(AudioPlayer.setSleepAtTrackEnd()).toBe(false);
    expect(AudioPlayer.getState().sleepAtTrackEnd).toBe(false);

    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
    el().dispatchEvent(new Event('playing'));
    AudioPlayer.setSleepAtTrackEnd();
    AudioPlayer.stop();
    expect(AudioPlayer.getState().sleepAtTrackEnd).toBe(false);
  });
});

describe('audio-player — listen completion counts', () => {
  it('notifies the read-count bridge when a letter plays to its end', () => {
    const listened = vi.fn();
    globalThis.__votAudioListened = listened;
    try {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      el().dispatchEvent(new Event('playing'));
      el().dispatchEvent(new Event('ended'));
      // The third argument is the CHAPTER, and a letter has none.
      expect(listened).toHaveBeenCalledExactlyOnceWith('vol1', 'letter-c', 0);
    } finally {
      delete globalThis.__votAudioListened;
    }
  });

  it('multi-part letters count once — on the LAST part only', () => {
    const listened = vi.fn();
    globalThis.__votAudioListened = listened;
    try {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
      el().dispatchEvent(new Event('playing'));
      el().dispatchEvent(new Event('ended'));      // Part 1 → Part 2, same key
      expect(listened).not.toHaveBeenCalled();
      el().dispatchEvent(new Event('playing'));
      el().dispatchEvent(new Event('ended'));      // Part 2 = the letter's end
      expect(listened).toHaveBeenCalledExactlyOnceWith('vol1', 'letter-a', 0);
    } finally {
      delete globalThis.__votAudioListened;
    }
  });

  it('range-compilation sections (key null) never notify', () => {
    const listened = vi.fn();
    globalThis.__votAudioListened = listened;
    try {
      AudioPlayer.playSection('wtlb1', 0, 'WTLB One');
      el().dispatchEvent(new Event('playing'));
      el().dispatchEvent(new Event('ended'));
      expect(listened).not.toHaveBeenCalled();
    } finally {
      delete globalThis.__votAudioListened;
    }
  });

  /* The listening library's own tally of finished recordings (My Progress).
     It rides the SAME moment as the read-count bridge — one whole recording,
     last part only — but must not depend on that bridge being wired. */
  it('counts one library completion per WHOLE recording finished', () => {
    const library = { countPlay: vi.fn(), recordPlayed: vi.fn(), countCompletion: vi.fn() };
    globalThis.AudioLibraryStore = library;
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('ended'));      // part 1 of 2 — not finished yet
    expect(library.countCompletion).not.toHaveBeenCalled();
    el().dispatchEvent(new Event('ended'));      // part 2 — the letter is done
    expect(library.countCompletion).toHaveBeenCalledTimes(1);
  });

  it('counts the completion even with no read-count bridge mounted', () => {
    const library = { countPlay: vi.fn(), recordPlayed: vi.fn(), countCompletion: vi.fn() };
    globalThis.AudioLibraryStore = library;
    expect(globalThis.__votAudioListened).toBeUndefined();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('ended'));
    expect(library.countCompletion).toHaveBeenCalledTimes(1);
  });

  it('survives a library store that throws — the queue still advances', () => {
    globalThis.AudioLibraryStore = {
      countPlay: vi.fn(), recordPlayed: vi.fn(),
      countCompletion: () => { throw new Error('idb gone'); },
    };
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    const before = AudioPlayer.getState().qi;
    el().dispatchEvent(new Event('ended'));
    expect(AudioPlayer.getState().qi).toBe(before + 1);
  });
});

describe('audio-player — honest play counting', () => {
  /** Only the transport methods the player touches; countPlay is the thing under test. */
  const fakeLibrary = () => ({ countPlay: vi.fn(), recordPlayed: vi.fn() });

  it('counts a Play All ONCE — not once per track the queue starts', () => {
    const library = fakeLibrary();
    globalThis.AudioLibraryStore = library;
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('ended'));   // preface → Letter A part 1
    el().dispatchEvent(new Event('ended'));   // → part 2
    el().currentTime = 1;                     // under the restart threshold
    AudioPlayer.prev();                       // → back to part 1
    expect(AudioPlayer.getState().qi).toBe(1);
    // BOTH counters read the tap, not the traversal (2026-08-10): the recent
    // shelf holds 30 rows, and one long queue used to flush every one of them.
    expect(library.recordPlayed).toHaveBeenCalledTimes(1);
    expect(library.recordPlayed).toHaveBeenCalledWith(expect.objectContaining({ url: URL_OF('idPreface') }));
    expect(library.countPlay).toHaveBeenCalledTimes(1);
  });

  it('an auto-advance never touches the recent shelf (the 30-row flush)', () => {
    const library = fakeLibrary();
    globalThis.AudioLibraryStore = library;
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    library.recordPlayed.mockClear();
    el().dispatchEvent(new Event('ended'));   // ended → next(): the queue moved itself
    expect(AudioPlayer.getState().qi).toBe(1);
    expect(library.recordPlayed).not.toHaveBeenCalled();
  });

  it('closed in its third recording, a run is on the shelf there, and what was put on is under it', () => {
    /** @type {string[]} */
    let shelf = [];
    const put = (/** @type {any} */ t, /** @type {any} */ gone) => { shelf = [t.url, ...shelf.filter((u) => u !== t.url && u !== gone)]; };
    globalThis.AudioLibraryStore = { countPlay: vi.fn(), recordPlayed: put, recordPlace: put };
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    el().dispatchEvent(new Event('ended'));
    el().dispatchEvent(new Event('playing'));
    el().dispatchEvent(new Event('ended'));
    el().dispatchEvent(new Event('playing'));
    const at = AudioPlayer.getState().queue[AudioPlayer.getState().qi].url;
    AudioPlayer.stop();
    expect(shelf).toEqual([at, URL_OF('idPreface')]);
  });

  it('neither counter fires for next / prev / playAt — only for a decision', () => {
    const library = fakeLibrary();
    globalThis.AudioLibraryStore = library;
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    library.recordPlayed.mockClear();
    library.countPlay.mockClear();
    AudioPlayer.next();
    AudioPlayer.playAt(3);
    el().currentTime = 0;
    AudioPlayer.prev();
    expect(library.recordPlayed).not.toHaveBeenCalled();
    expect(library.countPlay).not.toHaveBeenCalled();
  });

  it('records the shelf row even when the lifetime counter throws, and vice versa', () => {
    const recordPlayed = vi.fn();
    globalThis.AudioLibraryStore = { recordPlayed, countPlay: () => { throw new Error('idb gone'); } };
    AudioPlayer.playLetter({ volKey: 'vol2', letter: { id: 'solo', title: 'Solo' } });
    expect(recordPlayed).toHaveBeenCalledTimes(1);
    expect(el().played).toBe(true);

    const countPlay = vi.fn();
    globalThis.AudioLibraryStore = { recordPlayed: () => { throw new Error('idb gone'); }, countPlay };
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    expect(countPlay).toHaveBeenCalledTimes(1);
  });

  it('counts playSection and playTrack once each; resuming a snapshot counts none', async () => {
    const library = fakeLibrary();
    globalThis.AudioLibraryStore = library;
    AudioPlayer.playSection('wtlb1', 0, 'Words To Live By');
    AudioPlayer.playTrack({
      key: 'vol2:solo', title: 'Solo', sub: 'Volume Two', url: URL_OF('idSolo'), readerCode: 'M', partLabel: null,
    });
    expect(library.countPlay).toHaveBeenCalledTimes(2);

    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 2, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 0, key: 'vol1:preface', time: 30,
      track: { key: 'vol1:preface', title: 'Preface', sub: 'Volume One', url: URL_OF('idPreface'), readerCode: 'B', partLabel: null },
    }));
    await load();
    library.countPlay.mockClear();
    AudioPlayer.toggle();                     // the resume rebuild
    await new Promise((r) => setTimeout(r, 0));
    expect(el().played).toBe(true);
    expect(library.countPlay).not.toHaveBeenCalled();
  });
});

/* A1 (owner directive 2026-08-10). Every Listening Library row and "Resume
   last" used to build a queue of ONE, so a Bible chapter dead-ended after four
   minutes with next hidden. A row is a PLACE in the corpus; playTrack rebuilds
   the queue around it and only falls back to a lone recording when nothing in
   the manifests carries that URL any more. */
describe('audio-player — a library row continues (playTrack rebuilds around it)', () => {
  const withRegistry = (fn) => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try { fn(); } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  };
  const row = (over) => ({
    key: 'vol1:letter-c', title: 'Letter C', sub: 'Volume One',
    url: URL_OF('idC'), readerCode: 'T', partLabel: null, ...over,
  });

  it('a letter row rebuilds its collection FORWARD from that letter', () => {
    withRegistry(() => {
      AudioPlayer.playTrack(row({ key: 'vol1:letter-a', title: 'Letter A', url: URL_OF('idA1'), readerCode: 'B', partLabel: 'Part 1' }));
      const s = AudioPlayer.getState();
      expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
      expect(s.qi).toBe(0);
      expect(el().src).toBe(URL_OF('idA1'));
      // Not a dead end any more: the transport walks on past the row's letter.
      AudioPlayer.next();
      AudioPlayer.next();
      expect(el().src).toBe(URL_OF('idC'));
    });
  });

  it('opens on the exact PART and VOICE the row names, not the primary reading', () => {
    withRegistry(() => {
      AudioPlayer.playTrack(row({ key: 'vol1:letter-a', title: 'Letter A', url: URL_OF('idA2v'), readerCode: 'V', partLabel: 'Part 2' }));
      const s = AudioPlayer.getState();
      expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idA2v'), URL_OF('idC')]);
      expect(s.queue[0].readerCode).toBe('V');
      expect(el().src).toBe(URL_OF('idA2v'));
    });
  });

  it('honors the remembered position of the row it rebuilt around', () => {
    globalThis.AudioPositionsStore = { getPosition: () => ({ t: 200, d: 900 }), setPosition: vi.fn(), clearPosition: vi.fn() };
    withRegistry(() => {
      AudioPlayer.playTrack(row());
      expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idC')]);
      el().duration = 900;
      el().dispatchEvent(new Event('loadedmetadata'));
      expect(el().currentTime).toBe(195);          // 200 − the 5s rewind nudge
    });
  });

  it('still plays alone when the registry has not landed (nothing to rebuild from)', () => {
    AudioPlayer.playTrack(row());
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idC')]);
  });

  it('still plays alone for a recording no manifest carries any more', () => {
    withRegistry(() => {
      // A saved row whose asset was retired: the key resolves, the URL does not.
      AudioPlayer.playTrack(row({ url: URL_OF('idRetired') }));
      const s = AudioPlayer.getState();
      expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idRetired')]);
      expect(s.queue).toHaveLength(1);
    });
  });

  it('still plays alone for a range compilation (no key at all)', () => {
    withRegistry(() => {
      AudioPlayer.playTrack({ key: null, title: 'Part 1 · Intro–19', sub: 'WTLB One', url: trackUrl('sec1'), readerCode: 'V', partLabel: null });
      expect(AudioPlayer.getState().queue).toHaveLength(1);
    });
  });
});

describe('audio-player — a Bible library row continues into its BOOK', () => {
  const OT = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-brm-v1/' + id + '.mp3';
  const LEGACY = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-bible-v1/brm-kjv_jonah.mp3';

  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-brm-kjv:jonah': [
        ['brm1_jonah_001', '', 'Chapter 1'], ['brm1_jonah_002', '', 'Chapter 2'],
        ['brm1_jonah_003', '', 'Chapter 3'], ['brm1_jonah_004', '', 'Chapter 4'],
      ],
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
  });
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.BIBLE_AUDIO_BOOKS;
  });

  it('rebuilds the book from the tapped chapter forward', () => {
    AudioPlayer.playTrack({
      key: 'bible-brm-kjv:jonah', title: 'Jonah', sub: 'KJV · Biblical Restoration Ministries',
      url: OT('brm1_jonah_003'), readerCode: '', partLabel: 'Chapter 3',
    });
    const s = AudioPlayer.getState();
    expect(s.queue.map((t) => t.url)).toEqual([OT('brm1_jonah_003'), OT('brm1_jonah_004')]);
    expect(s.qi).toBe(0);
    expect(el().src).toBe(OT('brm1_jonah_003'));
  });

  it('the chapter comes from the URL, not the stored label', () => {
    AudioPlayer.playTrack({
      key: 'bible-brm-kjv:jonah', title: 'Jonah', sub: null,
      url: OT('brm1_jonah_002'), readerCode: '', partLabel: 'Chapter 99',
    });
    expect(AudioPlayer.getState().queue[0].url).toBe(OT('brm1_jonah_002'));
  });

  it('a remembered position wins on this path — there is no chapter TAP to outrank it', () => {
    globalThis.AudioPositionsStore = { getPosition: () => ({ t: 120, d: 400 }), setPosition: vi.fn(), clearPosition: vi.fn() };
    AudioPlayer.playTrack({
      key: 'bible-brm-kjv:jonah', title: 'Jonah', sub: null,
      url: OT('brm1_jonah_002'), readerCode: '', partLabel: 'Chapter 2',
    });
    el().duration = 400;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(115);
  });

  it('a legacy whole-book recording still plays alone (its asset left the manifest)', () => {
    AudioPlayer.playTrack({
      key: 'bible-brm-kjv:jonah', title: 'Jonah', sub: null, url: LEGACY, readerCode: '', partLabel: null,
    });
    const s = AudioPlayer.getState();
    expect(s.queue.map((t) => t.url)).toEqual([LEGACY]);
    expect(s.queue).toHaveLength(1);
  });
});

/* A3 (owner directive 2026-08-10). Bible listening earned NOTHING: the
   same-key guard credited only a book's last chapter, and the read bridge had
   no bible-* branch at all. Every chapter is a whole recording. */
describe('audio-player — Bible chapters earn per-chapter credit', () => {
  const mkParts = (book, n) => Array.from({ length: n }, (_v, i) =>
    ['brm1_' + book + '_' + String(i + 1).padStart(3, '0'), '', 'Chapter ' + (i + 1)]);

  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:jonah': mkParts('jonah', 4) };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
  });
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.BIBLE_AUDIO_BOOKS;
    delete globalThis.__votAudioListened;
  });

  it('notifies the read bridge for EVERY chapter, naming the chapter', () => {
    const listened = vi.fn();
    globalThis.__votAudioListened = listened;
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: null });
    el().dispatchEvent(new Event('ended'));        // chapter 1 → 2
    expect(listened).toHaveBeenCalledExactlyOnceWith('bible-brm-kjv', 'jonah', 1);
    el().dispatchEvent(new Event('ended'));        // chapter 2 → 3
    expect(listened).toHaveBeenCalledTimes(2);
    expect(listened).toHaveBeenLastCalledWith('bible-brm-kjv', 'jonah', 2);
  });

  it('counts one library completion PER CHAPTER, not one per book', () => {
    const library = { countPlay: vi.fn(), recordPlayed: vi.fn(), countCompletion: vi.fn() };
    globalThis.AudioLibraryStore = library;
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: null });
    el().dispatchEvent(new Event('ended'));
    el().dispatchEvent(new Event('ended'));
    expect(library.countCompletion).toHaveBeenCalledTimes(2);
  });

  it('credits the same chapter whatever SHAPE the queue happens to be', () => {
    const listened = vi.fn();
    globalThis.__votAudioListened = listened;
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: null, chapterNum: 3 });
    AudioPlayer.clearUpcoming();                   // a lone-chapter queue, user-edited
    expect(AudioPlayer.getState().queue).toHaveLength(1);
    el().dispatchEvent(new Event('ended'));
    expect(listened).toHaveBeenCalledExactlyOnceWith('bible-brm-kjv', 'jonah', 3);
  });

  it('a whole-book recording names no chapter, but still counts as finished', () => {
    const listened = vi.fn();
    const library = { countPlay: vi.fn(), recordPlayed: vi.fn(), countCompletion: vi.fn() };
    globalThis.__votAudioListened = listened;
    globalThis.AudioLibraryStore = library;
    AudioPlayer.playTrack({
      key: 'bible-brm-kjv:jonah', title: 'Jonah', sub: null, partLabel: null, readerCode: '',
      url: 'https://github.com/VOTReader/votreader-assets/releases/download/audio-bible-v1/brm-kjv_jonah.mp3',
    });
    el().dispatchEvent(new Event('ended'));
    expect(listened).toHaveBeenCalledExactlyOnceWith('bible-brm-kjv', 'jonah', 0);
    expect(library.countCompletion).toHaveBeenCalledTimes(1);
  });
});

describe('audio-player — reader-alternate renditions', () => {
  it('lists the primary rendition first, then one entry per alternate reader', () => {
    const list = AudioPlayer.renditionsFor('vol1', { id: 'letter-a', title: 'Letter A' }, 'Volume One');
    expect(list.map((r) => r.reader)).toEqual(['B', 'V']);
    expect(list[0].tracks.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2')]);
    expect(list[1].tracks).toEqual([
      { key: 'vol1:letter-a', title: 'Letter A', sub: 'Volume One', url: URL_OF('idA1v'), readerCode: 'V', partLabel: 'Part 1' },
      { key: 'vol1:letter-a', title: 'Letter A', sub: 'Volume One', url: URL_OF('idA2v'), readerCode: 'V', partLabel: 'Part 2' },
    ]);
  });

  it('plays a rendition with a completeness note like any other, and hands the note on (2026-09-04 manifest shape)', () => {
    // gen-audio-manifest.mjs now appends a THIRD element to a partial reader
    // rendition — "1 of 2 parts". A partial rendition must play exactly like
    // any other; the voice rows show the note (r11, 2026-12-25). If this test
    // ever fails, the manifest and the player have disagreed about the row
    // shape and a listener loses a reading.
    const saved = globalThis.AUDIO_ALTERNATES;
    globalThis.AUDIO_ALTERNATES = {
      'vol1:letter-a': [['V', [['idA1v', 'Part 1']], '1 of 2 parts']],
    };
    try {
      const list = AudioPlayer.renditionsFor('vol1', { id: 'letter-a', title: 'Letter A' }, 'Volume One');
      expect(list.map((r) => r.reader)).toEqual(['B', 'V']);
      expect(list[1].tracks).toEqual([
        { key: 'vol1:letter-a', title: 'Letter A', sub: 'Volume One', url: URL_OF('idA1v'), readerCode: 'V', partLabel: 'Part 1' },
      ]);
      expect(list.map((r) => r.note)).toEqual([undefined, '1 of 2 parts']);
    } finally { globalThis.AUDIO_ALTERNATES = saved; }
  });

  it('is the primary alone without alternates, and empty when the letter has no audio', () => {
    const preface = AudioPlayer.renditionsFor('vol1', { id: 'preface', title: 'Preface' }, 'Volume One');
    expect(preface.map((r) => r.reader)).toEqual(['B']);
    expect(preface[0].tracks.map((t) => t.url)).toEqual([URL_OF('idPreface')]);
    expect(AudioPlayer.renditionsFor('vol1', { id: 'letter-b', title: 'Letter B' }, null)).toEqual([]);
    expect(AudioPlayer.renditionsFor('vol1', null, null)).toEqual([]);
  });

  it('playCollection startReader swaps only the start letter; the next keeps its primary', () => {
    AudioPlayer.playCollection({
      volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a', startReader: 'V',
    });
    const s = AudioPlayer.getState();
    expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idA1v'), URL_OF('idA2v'), URL_OF('idC')]);
    expect(s.queue.map((t) => t.readerCode)).toEqual(['V', 'V', 'T']);
    expect(el().src).toBe(URL_OF('idA1v'));
  });

  it('falls back to the primary rendition when that reader has none', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, startId: 'letter-a', startReader: 'M' });
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
  });

  it('playLetter with a reader uses that rendition even without the collection registry', () => {
    AudioPlayer.playLetter({
      volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One', reader: 'V',
    });
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idCv')]);
    expect(el().src).toBe(URL_OF('idCv'));
  });

  it('persists the chosen reader and resumes on that rendition after a reboot', async () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.playCollection({
        volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a', startReader: 'V',
      });
      el().dispatchEvent(new Event('playing'));
      el().currentTime = 10;
      el().dispatchEvent(new Event('timeupdate'));
      const snapshot = JSON.parse(localStorage.getItem('vot-audio-pos'));
      expect(snapshot.startReader).toBe('V');
      expect(snapshot.track.url).toBe(URL_OF('idA1v'));

      await load();   // the reboot
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      // The rebuilt default queue holds Letter A's PRIMARY tracks; the saved
      // reader's rendition takes their place so the position survives.
      expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idA1v'), URL_OF('idA2v'), URL_OF('idC')]);
      expect(st.qi).toBe(0);
      expect(el().src).toBe(URL_OF('idA1v'));
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });
});

/* settings.letterReader (owner directive 2026-08-09): one preferred voice for
   the whole Letters corpus, consulted only where the caller named none. Since
   ra5 (Corbin 2026-10-14, brief design-5) it is the voice of EVERY letter that
   reader recorded: the start, the letters queued behind it, the next collection
   the queue grows into, and the queue a reboot rebuilds. */
describe('audio-player — the default letter reader', () => {
  afterEach(() => AudioPlayer.setPreferredReader('auto'));

  it('starts a collection on the preferred reader, and every letter after it that reader read follows in that voice', () => {
    AudioPlayer.setPreferredReader('V');
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
    const s = AudioPlayer.getState();
    expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idA1v'), URL_OF('idA2v'), URL_OF('idCv')]);
    // …and it is recorded, so a reboot resumes on the same voice.
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 10;
    el().dispatchEvent(new Event('timeupdate'));
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).startReader).toBe('V');
  });

  it('falls back to the manifest primary for a letter that reader never read', () => {
    AudioPlayer.setPreferredReader('M');   // no alternate anywhere in the fixture
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
  });

  it('applies to playLetter, and an explicit reader always outranks it', () => {
    AudioPlayer.setPreferredReader('V');
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idCv')]);

    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One', reader: 'T' });
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idC')]);
  });

  it("a letter screen warms the recording Listen will start: the preferred reader's, else the primary (player brief s7)", () => {
    AudioPlayer.setPreferredReader('V');
    AudioPlayer.prewarm('vol1', 'letter-a');
    expect(el().src).toBe(URL_OF('idA1v'));
    // the voice changed while the letter stays open: the warm follows it
    AudioPlayer.setPreferredReader('M');
    AudioPlayer.prewarm('vol1', 'letter-a');
    expect(el().src).toBe(URL_OF('idA1'));
    // Listen keeps the warm load (no second fetch of the same recording)
    const warmed = el();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
    expect(el()).toBe(warmed);
    expect(el().src).toBe(URL_OF('idA1'));
  });

  it("'auto', an unknown code, and a non-string all mean the manifest's own pick", () => {
    for (const value of ['auto', 'Z', '', null, 42]) {
      AudioPlayer.setPreferredReader(value);
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
      expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
    }
  });

  it('applies to Play All: each letter that reader read plays in their voice, the rest keep the primary', () => {
    AudioPlayer.setPreferredReader('V');
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    expect(AudioPlayer.getState().queue.map((t) => t.url))
      .toEqual([URL_OF('idPreface'), URL_OF('idA1v'), URL_OF('idA2v'), URL_OF('idCv')]);
  });

  it('a voice named for the start letter picks that letter only; the letters after it follow the preference', () => {
    AudioPlayer.setPreferredReader('V');
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a', startReader: 'B' });
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idCv')]);
    // A library row naming a voice and a part (playTrack) opens on exactly those, and the queue behind it follows the preference.
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.playTrack({ key: 'vol1:letter-a', title: 'Letter A', sub: 'Volume One', url: URL_OF('idA2'), readerCode: 'B', partLabel: 'Part 2' });
      expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idA2'), URL_OF('idCv')]);
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });

  it('a reboot rebuilds the queue in the preferred voice, not just the letter that was playing', async () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.setPreferredReader('V');
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
      el().dispatchEvent(new Event('playing'));
      el().currentTime = 10;
      el().dispatchEvent(new Event('timeupdate'));

      await load();   // the reboot; the app pushes the setting again as it renders (screen-routes)
      AudioPlayer.setPreferredReader('V');
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idA1v'), URL_OF('idA2v'), URL_OF('idCv')]);
      expect(st.qi).toBe(0);
      expect(el().src).toBe(URL_OF('idA1v'));
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });

  it('a reboot keeps the voice named for the start letter, and the letters after it follow the preference', async () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.setPreferredReader('V');
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a', startReader: 'B' });
      el().dispatchEvent(new Event('playing'));
      el().currentTime = 10;
      el().dispatchEvent(new Event('timeupdate'));
      AudioPlayer.next();
      AudioPlayer.next();   // on to Letter C in V: the saved track is past the start letter, so only startReader names its voice
      expect(el().src).toBe(URL_OF('idCv'));
      el().dispatchEvent(new Event('playing'));
      el().currentTime = 10;
      el().dispatchEvent(new Event('timeupdate'));

      await load();
      AudioPlayer.setPreferredReader('V');
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idCv')]);
      expect(st.qi).toBe(2);
      expect(el().src).toBe(URL_OF('idCv'));
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });
});

describe('audio-player — gentle queue prefetch', () => {
  /** Buffered stub covering [0, end). */
  const buffered = (end) => ({ length: 1, end: () => end });

  /** Start a collection, mark the current track fully buffered, tick 1s. */
  function primeFullyBuffered() {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    const main = FakeAudio.sounding;
    main.dispatchEvent(new Event('playing'));
    main.duration = 100;
    main.buffered = buffered(100);
    main.currentTime = 1;
    main.dispatchEvent(new Event('timeupdate'));
    return main;
  }

  /** Chrome: a second element may sound without a tap of its own (jsdom calls itself Apple's). */
  const inChrome = () => Object.defineProperty(window.navigator, 'vendor', { configurable: true, value: 'Google Inc.' });
  beforeEach(inChrome);
  afterEach(() => { delete window.navigator.vendor; delete window.navigator.userActivation; });
  /** An iPhone, its finger just off a button. */
  const inSafari = () => {
    delete window.navigator.vendor;
    Object.defineProperty(window.navigator, 'userActivation', { configurable: true, value: { isActive: true } });
  };

  /** The next recording has come in whole. */
  function loaded(warm) {
    warm.duration = 60;
    warm.buffered = buffered(60);
    warm.readyState = 4;
    warm.dispatchEvent(new Event('canplaythrough'));
  }

  it('loads the next queued track once the current one is fully buffered, and holds it', () => {
    const main = primeFullyBuffered();
    const warm = FakeAudio.last;
    expect(warm).not.toBe(main);            // a second, detached element
    expect(warm.preload).toBe('auto');
    expect(warm.played).toBe(false);        // silent until its turn
    expect(warm.src).toBe(URL_OF('idA1'));  // first upcoming after the preface
    loaded(warm);
    main.dispatchEvent(new Event('progress'));
    expect(FakeAudio.last).toBe(warm);
    expect(warm.srcHistory).toEqual([URL_OF('idA1')]);   // one, and not let go of
  });

  it('at the seam the element that holds the next recording plays it, and the two take turns', () => {
    const main = primeFullyBuffered();
    const warm = FakeAudio.last;
    loaded(warm);
    AudioPlayer.setSleepTimer(1);            // fading: 8 s of the last 20 are left
    const clock = vi.spyOn(Date, 'now').mockReturnValue(AudioPlayer.getState().sleepEndsAt - 8000);
    main.dispatchEvent(new Event('ended'));
    clock.mockRestore();
    expect(AudioPlayer.getState().queue[AudioPlayer.getState().qi].url).toBe(URL_OF('idA1'));
    expect([warm.paused, warm.srcHistory.length, warm.volume]).toEqual([false, 1, 0.4]);   // not asked for again
    expect(main.src).toBe('');
    expect(AudioPlayer.getState().duration).toBe(60);
    warm.dispatchEvent(new Event('playing'));
    expect(AudioPlayer.getState().status).toBe('playing');
    // the element that is done says nothing more to the player
    main.dispatchEvent(new Event('pause'));
    main.dispatchEvent(new Event('error'));
    main.dispatchEvent(new Event('ended'));
    expect([AudioPlayer.getState().status, AudioPlayer.getState().qi]).toEqual(['playing', 1]);
    warm.currentTime = 1;
    warm.dispatchEvent(new Event('timeupdate'));
    expect(AudioPlayer.getState().time).toBe(1);
    expect(main.src).toBe(URL_OF('idA2'));   // and loads the one after
    loaded(main);
    AudioPlayer.next();                      // a Next in the middle of it
    expect([main.paused, warm.paused, warm.src]).toEqual([false, true, '']);
    main.dispatchEvent(new Event('playing'));
    expect([AudioPlayer.getState().qi, AudioPlayer.getState().status]).toEqual([2, 'playing']);
  });

  it('with no signal at the seam, a next recording that came in whole plays on', () => {
    const main = primeFullyBuffered();
    const warm = FakeAudio.last;
    loaded(warm);
    setOnline(false);
    main.dispatchEvent(new Event('ended'));
    expect([warm.paused, warm.srcHistory.length, AudioPlayer.getState().waiting]).toEqual([false, 1, false]);
  });

  it('in Safari an element a tap has reached plays what it holds', () => {
    inSafari();
    const main = primeFullyBuffered();
    const warm = FakeAudio.last;
    expect([warm === main, warm.src, warm.loadCalls]).toEqual([false, URL_OF('idA1'), 1]);
    loaded(warm);
    main.dispatchEvent(new Event('ended'));
    expect([warm.paused, warm.srcHistory.length, main.src]).toEqual([false, 1, '']);
  });

  it('in Safari an element that is refused all the same gives way to the one that has played, at the same place', async () => {
    inSafari();
    const main = primeFullyBuffered();
    const warm = FakeAudio.last;
    loaded(warm);
    warm.play = () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
    main.dispatchEvent(new Event('ended'));
    await vi.waitFor(() => expect(main.src).toBe(URL_OF('idA1')));
    expect([main.paused, warm.src, AudioPlayer.getState().status, AudioPlayer.getState().qi]).toEqual([false, '', 'loading', 1]);
    main.dispatchEvent(new Event('playing'));
    expect(AudioPlayer.getState().status).toBe('playing');
  });

  it('in Safari nothing is loaded ahead when no tap has reached a second element', () => {
    delete window.navigator.vendor;
    const main = primeFullyBuffered();
    expect(FakeAudio.last).toBe(main);
  });

  it('never warms while the current track is still buffering', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    const main = FakeAudio.last;
    main.dispatchEvent(new Event('playing'));
    main.duration = 100;
    main.buffered = buffered(40);           // mid-download
    main.currentTime = 1;
    main.dispatchEvent(new Event('timeupdate'));
    expect(FakeAudio.last).toBe(main);      // no warmer created
  });

  it('never spends speculative bytes under Save-Data', () => {
    Object.defineProperty(window.navigator, 'connection', { configurable: true, value: { saveData: true } });
    try {
      const main = primeFullyBuffered();
      expect(FakeAudio.last).toBe(main);
    } finally {
      delete window.navigator.connection;
    }
  });

  it('a failed warm leaves the URL retryable and stop() releases the warmer', () => {
    const main = primeFullyBuffered();
    const warm = FakeAudio.last;
    warm.dispatchEvent(new Event('error'));  // transient failure
    expect(warm.src).toBe('');
    main.dispatchEvent(new Event('progress'));   // the next tick does not ask for it again at once
    expect(warm.src).not.toBe(URL_OF('idA1'));
    warm.dispatchEvent(new Event('error'));      // its neighbour, if it took one
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 60000);
    try {
      main.dispatchEvent(new Event('progress')); // a minute on → retry
      expect(warm.src).toBe(URL_OF('idA1'));
    } finally {
      clock.mockRestore();
    }

    AudioPlayer.stop();
    expect(warm.src).toBe('');
    expect(AudioPlayer.getState().status).toBe('idle');
  });
});

describe('audio-player — getShape moves on every change but the clock (s18.3)', () => {
  it('a clock tick moves the version, not the shape; a pause or a new recording moves both', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    const shape = AudioPlayer.getShape();
    const version = AudioPlayer.getVersion();
    el().currentTime = 3;
    el().dispatchEvent(new Event('timeupdate'));
    expect(AudioPlayer.getVersion()).toBeGreaterThan(version);
    expect(AudioPlayer.getShape(), 'a Listening screen does not redraw for the clock').toBe(shape);
    el().dispatchEvent(new Event('pause'));
    const paused = AudioPlayer.getShape();
    expect(paused).not.toBe(shape);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.getShape()).not.toBe(paused);
  });
});

describe('audio-player — offline', () => {
  it('playLetter leaves state idle and toasts the offline notice', async () => {
    setOnline(false);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(AudioPlayer.getState().queue).toHaveLength(0);
    const toast = document.getElementById(AUDIO_TOAST_ID);
    expect(toast).toBeTruthy();
    expect(toast.textContent).toBe('You’re offline, and this isn’t on this phone. Go online to listen.');
    await vi.waitFor(() => expect(toast.getAttribute('aria-live'), 'a notice, not an interruption (s31.6), said once the toast stands').toBe('polite'));
    expect(toast.classList.contains('vot-toast')).toBe(true);
  });

  it('playCollection and playSection are blocked too', () => {
    setOnline(false);
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
    expect(AudioPlayer.getState().queue).toHaveLength(0);
    AudioPlayer.playSection('wtlb1', 0);
    expect(AudioPlayer.getState().queue).toHaveLength(0);
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(document.getElementById(AUDIO_TOAST_ID)).toBeTruthy();
  });
});

describe('audio-player — a Bible voice swap, offline', () => {
  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-brm-kjv:jonah': [['brm1_jonah_001', '', 'Chapter 1'], ['brm1_jonah_002', '', 'Chapter 2'], ['brm1_jonah_003', '', 'Chapter 3']],
      'bible-wop-nkjv:jonah': [['wop1_jonah_001', '', 'Chapter 1'], ['wop1_jonah_002', '', 'Chapter 2'], ['wop1_jonah_003', '', 'Chapter 3']],
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
  });
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.BIBLE_AUDIO_BOOKS;
    setOnline(true);
  });

  it('an edition the phone does not have is refused as "refused", and the queue stays as it was', () => {
    setOnline(true);
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', chapterNum: 2, label: 'KJV' });
    const urls = () => AudioPlayer.getState().queue.map((t) => t.url);
    const before = urls();
    setOnline(false);
    expect(AudioPlayer.switchVoiceInPlace({ volKey: 'bible-wop-nkjv', label: 'NKJV' })).toBe('refused');
    expect(urls()).toEqual(before);
  });

  it('playBibleBook says whether the book started: true when it plays, false when offline refuses it', () => {
    setOnline(true);
    expect(AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', chapterNum: 2, label: 'KJV' })).toBe(true);
    setOnline(false);
    expect(AudioPlayer.playBibleBook({ volKey: 'bible-wop-nkjv', bookId: 'jonah', chapterNum: 2, label: 'NKJV' })).toBe(false);
  });

  it('the same switch online is made in place and reports true', () => {
    setOnline(true);
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', chapterNum: 2, label: 'KJV' });
    expect(AudioPlayer.switchVoiceInPlace({ volKey: 'bible-wop-nkjv', label: 'NKJV' })).toBe(true);
    const st = AudioPlayer.getState();
    expect(st.queue[st.qi].url).toContain('wop1_jonah_002');
  });
});

/* Listening item 8 (2026-09-24): recordings downloaded to the phone play with no signal. The Android app's
   OfflineAudioStore answers the <audio> element from disk; the player must stop refusing them. Offline, a queue plays
   what is on the phone from where the listener started, passing over what is not; a seam onto a recording that is not
   on the phone pauses there with the offline notice. On the web nothing is ever downloaded, so today's refusals stand. */
describe('audio-player — offline, recordings downloaded to the phone (item 8)', () => {
  async function downloaded(ids) {
    bridge.offlineAudioState = () => JSON.stringify({ items: ids.map((id) => ({ url: URL_OF(id), key: '', title: '', bytes: 1, savedAt: 1 })), totalBytes: ids.length, freeBytes: 1e9, active: null, queued: [] });
    const { OfflineAudio } = await import('./offline-audio.js');
    OfflineAudio.refresh();
  }

  it('a downloaded letter plays with no signal', async () => {
    await downloaded(['idC']);
    setOnline(false);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    expect(AudioPlayer.getState().status).toBe('loading');
    expect(el().src).toBe(URL_OF('idC'));
    expect(document.getElementById(AUDIO_TOAST_ID)).toBe(null);
  });

  it('a downloaded compilation plays with no signal, and one not on the phone is refused', async () => {
    await downloaded(['sec2']);
    setOnline(false);
    AudioPlayer.playSection('wtlb1', 1);
    expect(AudioPlayer.getState().status).toBe('loading');
    expect(el().src).toBe(URL_OF('sec2'));
    AudioPlayer.stop();
    AudioPlayer.playSection('wtlb1', 2);
    expect(AudioPlayer.getState().queue).toHaveLength(0);
    expect(document.getElementById(AUDIO_TOAST_ID)).toBeTruthy();
  });

  it('Play all with no signal files the letter it plays, not the one it passed over', async () => {
    const library = { countPlay: vi.fn(), recordPlayed: vi.fn() };
    globalThis.AudioLibraryStore = library;
    try {
      await downloaded(['idC']);
      setOnline(false);
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
      expect(library.recordPlayed).not.toHaveBeenCalled();
      expect(library.countPlay).not.toHaveBeenCalled();
      el().dispatchEvent(new Event('playing'));
      expect(library.recordPlayed).toHaveBeenCalledTimes(1);
      expect(library.recordPlayed).toHaveBeenCalledWith(expect.objectContaining({ url: URL_OF('idC') }));
      expect(library.countPlay).toHaveBeenCalledTimes(1);
      el().dispatchEvent(new Event('playing'));   // a resume after a stall is the same play
      expect(library.recordPlayed).toHaveBeenCalledTimes(1);
    } finally {
      delete globalThis.AudioLibraryStore;
    }
  });

  it('Play all with no signal, nothing played: stopped before a sound, nothing is filed', async () => {
    const library = { countPlay: vi.fn(), recordPlayed: vi.fn() };
    globalThis.AudioLibraryStore = library;
    try {
      await downloaded(['idC']);
      setOnline(false);
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
      const first = el();
      AudioPlayer.stop();
      first.dispatchEvent(new Event('playing'));
      expect(library.recordPlayed).not.toHaveBeenCalled();
      expect(library.countPlay).not.toHaveBeenCalled();
    } finally {
      delete globalThis.AudioLibraryStore;
    }
  });

  it('Play all with no signal starts at the first downloaded recording', async () => {
    await downloaded(['idC']);
    setOnline(false);
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
    const s = AudioPlayer.getState();
    expect(s.queue[s.qi].url).toBe(URL_OF('idC'));
    expect(el().src).toBe(URL_OF('idC'));
  });

  it('a seam onto a recording not on the phone waits there for the connection', async () => {
    await downloaded(['idA1']);
    setOnline(false);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('playing'));
    el().dispatchEvent(new Event('ended'));
    const s = AudioPlayer.getState();
    expect(s).toMatchObject({ status: 'loading', waiting: true });
    expect(s.queue[s.qi].url).toBe(URL_OF('idA2'));
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toBe('You’re offline. This plays as soon as the connection is back.');
    // The element holds the recording the bar names, not the one that ended.
    expect(el().src).toBe(URL_OF('idA2'));
    AudioPlayer.stop();
  });

  it('a load error on a downloaded recording is a load failure, not a missing connection', async () => {
    await downloaded(['idC']);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    setOnline(false);
    el().dispatchEvent(new Event('error'));
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toBe('Couldn’t play this recording. Try again.');
  });

  it('a restored bar whose recording is on the phone resumes with no signal', async () => {
    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 1, mode: 'letter', volKey: 'vol1', label: 'Volume One', qi: 0, key: 'vol1:letter-c', time: 12,
      track: { title: 'Letter C', sub: 'Volume One', readerCode: 'T', partLabel: null, url: URL_OF('idC'), key: 'vol1:letter-c' },
    }));
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      await load();
      await downloaded(['idC']);
      setOnline(false);
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      expect(el().src).toBe(URL_OF('idC'));
      expect(document.getElementById(AUDIO_TOAST_ID)).toBe(null);
    } finally {
      delete globalThis.COL_BY_KEY; delete globalThis.colPreface; delete globalThis.colLetterArr;
    }
  });

  /* The Codex refutation of 2026-09-24 (out/offline-refute.md). A Next there is refused since RC.1 (below: the one
     playing plays on); a queue row the listener picks still lands, and M1 holds for it. */
  it('a queue row onto a recording not on the phone stops the one playing (M1)', async () => {
    await downloaded(['idA1']);
    setOnline(false);
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
    expect(el().src).toBe(URL_OF('idA1'));
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 36;
    el().dispatchEvent(new Event('timeupdate'));
    AudioPlayer.playAt(1);   // part 2 is not on the phone, and nothing after it is
    const s = AudioPlayer.getState();
    expect(s.queue[s.qi].url).toBe(URL_OF('idA2'));
    expect(s).toMatchObject({ status: 'loading', waiting: true });
    // The element let go of part 1: it no longer plays under a bar that names part 2, so no clock of part 1 is
    // filed as part 2's place (it went on playing, and its timeupdates saved 36 s under part 2).
    expect(el().src).toBe(URL_OF('idA2'));
    expect(s.time).toBe(0);
    const snap = JSON.parse(localStorage.getItem('vot-audio-pos'));
    expect([snap.track.url, snap.time]).toEqual([URL_OF('idA2'), 0]);
    AudioPlayer.stop();
  });

  it('a reading swapped in offline resumes on itself once the signal is back, not on the chosen voice (M2)', async () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      await downloaded(['idCv']);
      setOnline(false);
      // Letter C chosen in reader T; only its V reading is on the phone, so V plays.
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-c', startReader: 'T' });
      expect(el().src).toBe(URL_OF('idCv'));
      el().dispatchEvent(new Event('playing'));
      el().currentTime = 35;
      el().dispatchEvent(new Event('timeupdate'));
      const snap = JSON.parse(localStorage.getItem('vot-audio-pos'));
      expect([snap.track.url, snap.time]).toEqual([URL_OF('idCv'), 35]);

      await load();   // the next day, with a signal
      setOnline(true);
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      // 35 s is a place in the V reading: it resumes there, not 35 s into T's.
      expect(el().src).toBe(URL_OF('idCv'));
    } finally {
      delete globalThis.COL_BY_KEY; delete globalThis.colPreface; delete globalThis.colLetterArr;
    }
  });

  it('starting at part 2 offline plays part 2 of the reading that is on the phone (S6)', async () => {
    await downloaded(['idA1v', 'idA2v']);
    setOnline(false);
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a', startPartIndex: 1 });
    expect(el().src).toBe(URL_OF('idA2v'));
    // Forward-only: part 1 stays behind, as it did in the reading asked for.
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([URL_OF('idA2v'), URL_OF('idC')]);
  });

  it('a reading swapped in offline keeps the letter\'s title (N7)', async () => {
    await downloaded(['idCv']);
    setOnline(false);
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-c', startReader: 'T' });
    expect(el().src).toBe(URL_OF('idCv'));
    const s = AudioPlayer.getState();
    expect(s.queue[s.qi].title).toBe('Letter C');
  });

  it('a row downloads what its own Play plays: the chosen reader where that reader read it, else the primary', () => {
    AudioPlayer.setPreferredReader('V');
    try {
      expect(AudioPlayer.playbackTracks('vol1', { id: 'letter-c', title: 'Letter C' }, 'Volume One').map((t) => t.url)).toEqual([URL_OF('idCv')]);
      expect(AudioPlayer.playbackTracks('vol1', { id: 'preface', title: 'Preface' }, 'Volume One').map((t) => t.url)).toEqual([URL_OF('idPreface')]);
    } finally { AudioPlayer.setPreferredReader('auto'); }
    expect(AudioPlayer.playbackTracks('vol1', { id: 'letter-c', title: 'Letter C' }, 'Volume One').map((t) => t.url)).toEqual([URL_OF('idC')]);
    expect(AudioPlayer.playbackTracks('vol1', { id: 'letter-b', title: 'Letter B' }, 'Volume One')).toEqual([]);
  });

  it('with no signal, a letter queued in the preferred voice plays the primary when only that is on the phone (ra5)', async () => {
    await downloaded(['idA1v', 'idA2v', 'idC']);   // Letter A in V; Letter C only in its primary reading (T)
    setOnline(false);
    AudioPlayer.setPreferredReader('V');
    try {
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
      expect(el().src).toBe(URL_OF('idA1v'));
      el().dispatchEvent(new Event('playing'));
      el().dispatchEvent(new Event('ended'));
      expect(el().src).toBe(URL_OF('idA2v'));
      el().dispatchEvent(new Event('playing'));
      el().dispatchEvent(new Event('ended'));
      const s = AudioPlayer.getState();
      expect(s.queue[s.qi].url).toBe(URL_OF('idC'));
      expect(el().src).toBe(URL_OF('idC'));
      expect(document.getElementById(AUDIO_TOAST_ID)).toBe(null);
    } finally { AudioPlayer.setPreferredReader('auto'); }
  });

  it('with no signal, a letter queued in one reading plays the reading that IS on the phone', async () => {
    await downloaded(['idCv']);   // the V reading of letter C was downloaded; the queue holds the primary (idC)
    setOnline(false);
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-c' });
    const s = AudioPlayer.getState();
    expect(s.queue[s.qi].url).toBe(URL_OF('idCv'));
    expect(el().src).toBe(URL_OF('idCv'));
    expect(document.getElementById(AUDIO_TOAST_ID)).toBe(null);
  });

  // The refutation of 2026-09-24, MUST 3: "On this phone", the shelf rows and Resume last all play through playTrack.
  it('playTrack plays a downloaded recording with no signal, and refuses one that is not on the phone', async () => {
    await downloaded(['idC']);
    setOnline(false);
    AudioPlayer.playTrack({ key: 'vol1:letter-c', title: 'Letter C', url: URL_OF('idC') });
    expect(el().src).toBe(URL_OF('idC'));
    expect(document.getElementById(AUDIO_TOAST_ID)).toBe(null);
    AudioPlayer.stop();
    AudioPlayer.playTrack({ key: 'vol1:letter-a', title: 'Letter A', url: URL_OF('idA1') });
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toBe('You’re offline, and this isn’t on this phone. Go online to listen.');
  });

  // SHOULD 5: a letter the listener CHOSE is refused when it is not on the phone, even if a later one is.
  it('with no signal, a chosen letter not on the phone is refused, not swapped for a later downloaded one', async () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      await downloaded(['idC']);
      setOnline(false);
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
      expect(AudioPlayer.getState().status).toBe('idle');
      expect(document.getElementById(AUDIO_TOAST_ID).textContent).toBe('You’re offline, and this isn’t on this phone. Go online to listen.');
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
      expect(AudioPlayer.getState().status).toBe('idle');
      // Play all (no chosen start) still plays what is on the phone.
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
      expect(el().src).toBe(URL_OF('idC'));
    } finally {
      delete globalThis.COL_BY_KEY; delete globalThis.colPreface; delete globalThis.colLetterArr;
    }
  });

  it('CONTROL: with no signal, a recording not on the phone is still refused before anything changes', async () => {
    await downloaded(['idC']);
    setOnline(false);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(AudioPlayer.getState().queue).toHaveLength(0);
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toBe('You’re offline, and this isn’t on this phone. Go online to listen.');
  });
});

describe('audio-player — load errors', () => {
  it('a network error waits for the connection, keeping the queue, and says so', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().error = { code: 2 };
    el().dispatchEvent(new Event('error'));
    const s = AudioPlayer.getState();
    expect(s).toMatchObject({ status: 'loading', waiting: true, qi: 0 });
    expect(s.queue).toHaveLength(2);
    // A streamed recording that failed at the network, with the phone online: a dead zone.
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toBe('You’re offline. This plays as soon as the connection is back.');
    AudioPlayer.stop();
  });

  it('a failure that is not the network keeps the plain load-failure line', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().error = { code: 3 };   // MEDIA_ERR_DECODE
    el().dispatchEvent(new Event('error'));
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toBe('Couldn’t play this recording. Try again.');
  });

  it('reports the offline cause when the connection is the reason', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    setOnline(false);
    el().dispatchEvent(new Event('error'));
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toBe('You’re offline. This plays as soon as the connection is back.');
    AudioPlayer.stop();
  });

  it('stop() teardown does not fire a spurious failure toast', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    AudioPlayer.stop();
    el().dispatchEvent(new Event('error')); // real browsers fire this on src=''
    expect(document.getElementById(AUDIO_TOAST_ID)).toBe(null);
  });

  it('toggle after an error re-loads the track and resumes from where it died', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().currentTime = 12.4;
    el().dispatchEvent(new Event('timeupdate'));
    el().error = { code: 2 };
    el().dispatchEvent(new Event('error'));

    el().played = false;
    AudioPlayer.toggle();                          // the wait taken back
    AudioPlayer.toggle();
    expect(el().src).toBe(URL_OF('idC'));
    expect(el().played).toBe(true);
    expect(el().currentTime).toBe(0);              // src assignment reset it…
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(12.4);           // …and metadata restores it
  });

  // cf1: a recording saved in this browser streams online and plays its saved copy offline. A pause across losing
  // the signal swaps one for the other, and that resume carries on from where it was, not from 0:00 (the refuter).
  it('a pause across losing signal resumes a saved recording from its saved copy where it was', async () => {
    const { OfflineAudio } = await import('./offline-audio.js');
    const LOCAL = 'https://app.test/app/offline-audio/audio-v1/idC.mp3';
    vi.spyOn(OfflineAudio, 'webSrc').mockImplementation((url) => (el().src === LOCAL || navigator.onLine === false ? LOCAL : url));
    vi.spyOn(OfflineAudio, 'webSameRecording').mockImplementation((url, src) => src === url || src === LOCAL);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    expect(el().src).toBe(URL_OF('idC'));          // online: streamed from GitHub, as always
    el().currentTime = 12.4;
    el().dispatchEvent(new Event('timeupdate'));
    AudioPlayer.toggle();                           // pause
    setOnline(false);
    AudioPlayer.toggle();                           // play, with no signal
    expect(el().src).toBe(LOCAL);
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(12.4);
    // Back online, the saved copy it holds keeps playing (no reload to GitHub).
    AudioPlayer.toggle();
    setOnline(true);
    AudioPlayer.toggle();
    expect(el().src).toBe(LOCAL);
  });

  /* The retry above arms its OWN deferred seek, and it is the same singleton
     and the same one listener slot as every other one. If the reader gives up
     on the failing recording and opens a different one before its metadata
     arrives, the retry's seek lands on THAT track instead — a letter they have
     never played, opened twelve seconds in.

     Second instance of audio-player-1, hand-written beside the shared helper
     rather than through it. The fix is to route it through the helper, which
     is where the generation guard lives. */
  it('a retry seek does not survive onto a recording the reader opened instead', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().currentTime = 12.4;
    el().dispatchEvent(new Event('timeupdate'));
    el().error = { code: 2 };
    el().dispatchEvent(new Event('error'));

    AudioPlayer.toggle();                    // the wait taken back
    AudioPlayer.toggle();                    // arms the retry seek for letter C
    expect(el().currentTime).toBe(0);

    // The reader gives up and opens something else before metadata arrives.
    el().error = null;
    AudioPlayer.playLetter({ volKey: 'vol2', letter: { id: 'solo', title: 'Solo' } });
    expect(el().src).toBe(URL_OF('idSolo'));
    el().dispatchEvent(new Event('loadedmetadata'));

    expect(el().currentTime).toBe(0);        // letter C's clock stayed with letter C
  });
});

describe('audio-player — subscribe / version', () => {
  it('notifies on play and on pause, and stops after unsubscribe', () => {
    const seen = vi.fn();
    const off = AudioPlayer.subscribe(seen);
    const v0 = AudioPlayer.getVersion();

    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    expect(seen).toHaveBeenCalled();
    expect(AudioPlayer.getVersion()).toBeGreaterThan(v0);

    el().dispatchEvent(new Event('playing'));
    const afterPlaying = seen.mock.calls.length;
    AudioPlayer.toggle();
    expect(seen.mock.calls.length).toBeGreaterThan(afterPlaying);

    off();
    const afterOff = seen.mock.calls.length;
    AudioPlayer.stop();
    expect(seen.mock.calls.length).toBe(afterOff);
  });

  it('timeupdate notifies at most once per whole second', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    const seen = vi.fn();
    AudioPlayer.subscribe(seen);

    el().currentTime = 0.2;
    el().dispatchEvent(new Event('timeupdate'));
    expect(seen).toHaveBeenCalledTimes(1);

    el().currentTime = 0.7;
    el().dispatchEvent(new Event('timeupdate'));
    expect(seen).toHaveBeenCalledTimes(1);        // same whole second — no re-render
    expect(AudioPlayer.getState().time).toBe(0.7); // …but time is still current

    el().currentTime = 1.1;
    el().dispatchEvent(new Event('timeupdate'));
    expect(seen).toHaveBeenCalledTimes(2);
  });
});

/* Two module-private descriptors the listening desk has to DESCRIBE, mirrored
   into public state so the desk cannot describe them wrong (A6/the voice-switch
   warning, 2026-08-10). */
describe('audio-player — queue shape the desk can read', () => {
  it('reports HOW the queue was built', () => {
    expect(AudioPlayer.getState().sourceMode).toBe('');
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    expect(AudioPlayer.getState().sourceMode).toBe('collection');
    AudioPlayer.playSection('wtlb1', 0, 'WTLB One');
    expect(AudioPlayer.getState().sourceMode).toBe('section');
    AudioPlayer.playLetter({ volKey: 'vol2', letter: { id: 'solo', title: 'Solo' } });
    expect(AudioPlayer.getState().sourceMode).toBe('letter');
    AudioPlayer.stop();
    expect(AudioPlayer.getState().sourceMode).toBe('');
  });

  it('a queue EDIT turns the source custom — the fact a voice switch must warn about', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    expect(AudioPlayer.getState().sourceMode).toBe('collection');
    AudioPlayer.removeUpcoming(2);
    expect(AudioPlayer.getState().sourceMode).toBe('custom');
  });

  it('a paused restore shows the library speed, including one that hydrates later (ra3)', async () => {
    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 2, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 0, key: 'vol1:preface', time: 90,
      track: { key: 'vol1:preface', title: 'Preface', sub: 'Volume One', url: URL_OF('idPreface'), readerCode: 'B', partLabel: null },
    }));
    // bundle-b's store is present at eval but IDB has not answered: it still reads the default.
    const listeners = new Set();
    let rate = 1;
    globalThis.AudioLibraryStore = {
      getPlaybackRate: () => rate,
      setPlaybackRate: vi.fn((r) => { rate = r; }),
      subscribe: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
      recordPlayed: vi.fn(),
    };
    try {
      await load();
      expect(AudioPlayer.getState().restoring).toBe(true);
      const seen = vi.fn();
      AudioPlayer.subscribe(seen);
      const v0 = AudioPlayer.getVersion();
      // Hydration lands 1.37 and notifies — the desk over a paused bar must say 1.37x, not 1x.
      rate = 1.37;
      for (const cb of listeners) cb();
      expect(AudioPlayer.getState().rate).toBe(1.37);
      expect(AudioPlayer.getVersion()).toBeGreaterThan(v0);
      expect(seen).toHaveBeenCalled();
      // …and once a track is live the store no longer drives the player from behind.
      AudioPlayer.playTrack({ key: 'vol2:solo', title: 'Solo', sub: 'Volume Two', url: URL_OF('idSolo'), readerCode: 'M', partLabel: null });
      rate = 2;
      for (const cb of listeners) cb();
      expect(AudioPlayer.getState().rate).toBe(1.37);
    } finally {
      delete globalThis.AudioLibraryStore;
    }
  });

  it('flags a restore placeholder until the real queue is rebuilt', async () => {
    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 2, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 0, key: 'vol1:preface', time: 90,
      track: { key: 'vol1:preface', title: 'Preface', sub: 'Volume One', url: URL_OF('idPreface'), readerCode: 'B', partLabel: null },
    }));
    await load();
    // One placeholder track stands in for a queue whose SHAPE is unknown.
    expect(AudioPlayer.getState().restoring).toBe(true);
    expect(AudioPlayer.getState().queue).toHaveLength(1);

    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      expect(AudioPlayer.getState().restoring).toBe(false);
      expect(AudioPlayer.getState().queue).toHaveLength(4);
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });
});

/* read-along-4 — TAP-TO-SEEK ON THE BOOT-RESTORED BAR.

   The bar a cold boot paints is a PLACEHOLDER: _restoreFromSaved() installs one
   track, status 'paused', duration 0, and NO media element (the prewarm at :858
   is guarded by _pendingRestore). ReadAlongHighlight's fragment tap calls
   AudioPlayer.seek() straight through, and seek()'s first line is
   `if (!_el) return;` — so a reader who opens a timed chapter after a boot and
   taps a verse gets NOTHING, silently, until they think to press play first.

   MEASURED BEFORE WRITING THIS GATE, AND IT MOVED THE TARGET. seek() has three
   external callers, and the brief named one. The other two are not symptoms:

     AudioSeekSlider.jsx:74   `disabled={dur === 0}` and a restored bar reports
                              duration 0, so the scrubber cannot be dragged
     tour-controller.js:90    inside the tour's own `st.time < at` check, and no
                              tour is running on a cold boot

   So ReadAlongHighlight is the only live caller — and the fix still belongs in
   seek() rather than at that call site, because it is the one place all three
   route through and the guard would otherwise have to be written three times. */
describe('audio-player — a seek on the boot-restored bar (read-along-4)', () => {
  const SNAPSHOT = {
    v: 2, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 0,
    key: 'vol1:preface', time: 90,
    track: { key: 'vol1:preface', title: 'Preface', sub: 'Volume One', url: URL_OF('idPreface'), readerCode: 'B', partLabel: null },
  };

  /** A cold boot that finds a snapshot: one placeholder track, no element. */
  async function restored() {
    localStorage.setItem('vot-audio-pos', JSON.stringify(SNAPSHOT));
    await load();
    return AudioPlayer.getState();
  }

  it('CONTROL, and the harness precondition every case below rests on: the restored bar has NO element and an UNKNOWN duration', async () => {
    const st = await restored();
    expect(st.restoring).toBe(true);
    expect(st.time).toBe(90);
    /* This case carries two jobs and says so. If either expectation below
       changes, nothing else in this describe means anything whatever colour it
       shows: the defect exists only while there is no element, and the clamp
       trap exists only while duration reads 0. */
    expect(el()).toBe(null);
    expect(st.duration).toBe(0);
  });

  it('an IDLE player is untouched — no element AND nothing restoring means nothing to seek', () => {
    /* Not an edge case: this is the COMMON one for the very same tap. A reader
       opens a timed chapter with the player empty and taps a verse. Without the
       `if (!_pendingRestore) return;` line, `_pendingRestore.time = at` runs on
       null and every such tap throws a TypeError — and a bite proved nothing in
       this file witnessed that guard until this case existed. beforeEach clears
       the snapshot, so the player here is genuinely idle. */
    expect(AudioPlayer.getState().restoring).toBe(false);
    expect(el()).toBe(null);
    expect(() => AudioPlayer.seek(150)).not.toThrow();
    expect(AudioPlayer.getState().time).toBe(0);
    expect(localStorage.getItem('vot-audio-pos')).toBe(null);
  });

  it('moves the clock to the tapped position instead of silently doing nothing', async () => {
    await restored();
    AudioPlayer.seek(150);
    expect(AudioPlayer.getState().time).toBe(150);
  });

  it('is NOT clamped by the unknown duration — 0 there means UNKNOWN, not zero-length', async () => {
    await restored();
    AudioPlayer.seek(150);
    /* seek()'s normal path clamps to `_state.duration || _el.duration || 0`.
       On a restored bar that whole expression is 0, so routing this case
       through that clamp seeks every tap to the START of the recording — a
       wrong answer where the old code at least gave none. This is the case that
       reddens if the guard is ever "tidied" into falling through. */
    expect(AudioPlayer.getState().time).not.toBe(0);
    expect(AudioPlayer.getState().time).toBe(150);
  });

  it('tells subscribers, or the bar keeps painting the old position over the new state', async () => {
    await restored();
    const seen = vi.fn();
    AudioPlayer.subscribe(seen);
    const before = seen.mock.calls.length;
    AudioPlayer.seek(150);
    /* getState() reads the module's own object, so every other case here would
       pass with no notify at all — and the reader would still see the old clock,
       because the bar repaints on the subscription and nothing else. This case
       exists because a bite proved the notify was otherwise unwitnessed. */
    expect(seen.mock.calls.length).toBeGreaterThan(before);
  });

  it('tells the snapshot, so closing the app right after the tap resumes there', async () => {
    await restored();
    AudioPlayer.seek(150);
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time).toBe(150);
  });

  it('THE READER-FACING CONSEQUENCE: play after the tap starts at the tapped verse, not at the snapshot', async () => {
    await restored();
    AudioPlayer.seek(150);
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      expect(AudioPlayer.getState().restoring).toBe(false);
      /* The rebuild resumes at the descriptor's own `time`
         (_rebuildRestoredQueue: `resumeAt = r.time || 0`), armed as a DEFERRED
         seek because assigning src drops the fake element back to readyState 0. */
      el().dispatchEvent(new Event('loadedmetadata'));
      expect(el().currentTime).toBe(150);
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });

  it('keeps the exact onset of the tapped clause: a clause at 150.7 s is not floored back into the one before it', async () => {
    /* Timing rows start anywhere in a second, and read-along paints fragmentAt(time + 0.15): a floored 150 lights the
       PREVIOUS clause and Play starts inside it. The live element's seek keeps the exact time; so must the bar's. */
    await restored();
    AudioPlayer.seek(150.7);
    expect(AudioPlayer.getState().time).toBe(150.7);
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time).toBeCloseTo(150.7, 1);
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      el().dispatchEvent(new Event('loadedmetadata'));
      expect(el().currentTime).toBeCloseTo(150.7, 3);
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });
});

describe('audio-player — a seek on a restored bar whose element holds a prewarm (sweep v83)', () => {
  /* The restored bar USUALLY has no element, and seek() chose its branch by that alone. But the durable (IDB) copy
     is adopted whenever the player is merely idle, and a letter screen's prewarm leaves it idle with an element
     pointed at ANOTHER recording. Boot with no LS copy (the kill case the durable copy exists for), a prewarm before
     the IDB read lands, and a verse tap or a desk +15 then seeks the prewarmed element: the descriptor the rebuild
     resumes from keeps the old clock, so Play starts at the old place, and read-along reads the wrong clock. */
  const SNAP = {
    v: 2, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 0, key: 'vol1:preface', time: 90,
    track: { key: 'vol1:preface', title: 'Preface', sub: 'Volume One', url: URL_OF('idPreface'), readerCode: 'B', partLabel: null },
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  /** Cold boot, no LS copy; a letter screen prewarms Letter A; then the IDB read lands the snapshot. */
  async function prewarmedThenAdopted() {
    let land = () => {};
    globalThis.IDBAdapter = {
      put: vi.fn(async () => {}), delete: vi.fn(async () => {}),
      get: vi.fn(() => new Promise((res) => { land = () => res({ ...SNAP, at: Date.now() }); })),
    };
    await load();
    AudioPlayer.prewarm('vol1', 'letter-a');
    el().duration = 300;     // preload='metadata' has loaded the prewarmed recording's header
    el().readyState = 1;
    land();
    await flush();
  }

  afterEach(() => {
    delete globalThis.IDBAdapter;
    delete globalThis.COL_BY_KEY;
    delete globalThis.colPreface;
    delete globalThis.colLetterArr;
  });

  it('PRECONDITION: the durable copy restores the bar while the element still holds the other letter\'s prewarm', async () => {
    await prewarmedThenAdopted();
    const st = AudioPlayer.getState();
    expect(st.restoring).toBe(true);
    expect(st.time).toBe(90);
    expect(el()).not.toBe(null);
    expect(el().src).toBe(URL_OF('idA1'));
  });

  it('THE READER-FACING CONSEQUENCE: Play after the seek starts at the place sought, not the snapshot\'s', async () => {
    await prewarmedThenAdopted();
    AudioPlayer.seek(150);
    expect(AudioPlayer.getState().time).toBe(150);
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    AudioPlayer.toggle();
    await flush();
    expect(el().src).toBe(URL_OF('idPreface'));
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(150);
  });

  it('the prewarmed element is left alone: the seek is a place in the restored recording, not in the warmed one', async () => {
    await prewarmedThenAdopted();
    AudioPlayer.seek(150);
    expect(el().src).toBe(URL_OF('idA1'));
    expect(el().currentTime).toBe(0);
  });

  it('read-along reads the restored clock, not the prewarmed element\'s', async () => {
    await prewarmedThenAdopted();
    expect(AudioPlayer.getPreciseTime()).toBe(90);
    AudioPlayer.seek(150);
    expect(AudioPlayer.getPreciseTime()).toBe(150);
  });
});

describe('audio-player — Android keep-alive bridge', () => {
  it('activates on the first Listen, HOLDS through pause, deactivates on stop', () => {
    // Media-card rework 2026-08-09: pause no longer releases the anchor —
    // the paused system media card needs the WebView (this player) alive for
    // its Play button to work, so only 'idle' (stop / queue end) deactivates.
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    // v02-audio-01 (improvement sweep 2026-09-22): the anchor rises at the START
    // ('loading'), not at the first 'playing' event. MainActivity.onPause halts
    // the WebView's media unless streamAudioActive, so a screen turned off during
    // the 1-2 s cold start (20 s in a stall) stopped the letter before it began.
    expect(bridge.setAudioActive).toHaveBeenCalledWith(true);

    el().dispatchEvent(new Event('playing'));
    expect(bridge.setAudioActive).not.toHaveBeenCalledWith(false);

    AudioPlayer.toggle();   // pause
    expect(bridge.setAudioActive).not.toHaveBeenCalledWith(false);

    el().dispatchEvent(new Event('playing'));
    AudioPlayer.stop();
    expect(bridge.setAudioActive).toHaveBeenLastCalledWith(false);
  });

  it('survives a missing bridge (the PWA has none)', () => {
    delete window.AndroidBridge;
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    expect(() => el().dispatchEvent(new Event('playing'))).not.toThrow();
    expect(AudioPlayer.getState().status).toBe('playing');
  });
});

describe('audio-player — native media card (setAudioNowPlaying + __votMediaCommand)', () => {
  // The web MediaSession is inert inside the Android WebView, so the player
  // mirrors the same metadata to AndroidBridge.setAudioNowPlaying for the
  // system media card (QS carousel / lock screen), and receives the card's
  // transport taps back through window.__votMediaCommand.

  it('mirrors track metadata + state to the bridge on start and edges', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
    // Track start ('loading') already pushes metadata so the card titles
    // itself before the first byte arrives.
    expect(bridge.setAudioNowPlaying).toHaveBeenCalledWith(
      'Letter A — Part 1', 'Read by Benjamin',
      true,               // buffering counts as playing — same rule as the web session
      expect.any(Number), expect.any(Number), expect.any(Number)
    );
    el().dispatchEvent(new Event('playing'));
    expect(bridge.setAudioNowPlaying).toHaveBeenLastCalledWith(
      'Letter A — Part 1', expect.any(String), true,
      expect.any(Number), expect.any(Number), expect.any(Number)
    );
    AudioPlayer.toggle();   // pause edge → playing=false
    expect(bridge.setAudioNowPlaying).toHaveBeenLastCalledWith(
      expect.any(String), expect.any(String), false,
      expect.any(Number), expect.any(Number), expect.any(Number)
    );
  });

  /* A7 (owner directive 2026-08-10). A Bible track carries no reader code, so
     the card's second line said "The Volumes of Truth" for all three editions
     alike — the one line that could name the voice named nothing. */
  it('names the EDITION on the second line for a Bible chapter', () => {
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-wop-nkjv:jonah': [['wop1_jonah_001', '', 'Chapter 1'], ['wop1_jonah_002', '', 'Chapter 2']],
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
    try {
      AudioPlayer.playBibleBook({ volKey: 'bible-wop-nkjv', bookId: 'jonah', label: 'NKJV · The Word of Promise (Dramatized)' });
      expect(bridge.setAudioNowPlaying).toHaveBeenLastCalledWith(
        'Jonah 1', 'NKJV · The Word of Promise', true,
        expect.any(Number), expect.any(Number), expect.any(Number)
      );
    } finally {
      delete globalThis.BIBLE_AUDIO_MANIFEST;
      delete globalThis.BIBLE_AUDIO_BOOKS;
    }
  });

  it('an unknown bible-* volKey falls back to the app name rather than inventing one', () => {
    globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-nope:jonah': [['brm1_jonah_001', '', 'Chapter 1']] };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
    try {
      AudioPlayer.playBibleBook({ volKey: 'bible-nope', bookId: 'jonah', label: null });
      expect(bridge.setAudioNowPlaying).toHaveBeenLastCalledWith(
        expect.any(String), 'The Volumes of Truth', true,
        expect.any(Number), expect.any(Number), expect.any(Number)
      );
    } finally {
      delete globalThis.BIBLE_AUDIO_MANIFEST;
      delete globalThis.BIBLE_AUDIO_BOOKS;
    }
  });

  it('does NOT sync natively on per-second timeupdates (edge-driven, not chatty)', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('playing'));
    const calls = bridge.setAudioNowPlaying.mock.calls.length;
    for (let t = 1; t <= 5; t++) {
      el().currentTime = t;
      el().dispatchEvent(new Event('timeupdate'));
    }
    // Five 1 Hz ticks, zero native updates — the card interpolates position
    // from (position, rate); per-second Intents would be binder churn.
    expect(bridge.setAudioNowPlaying.mock.calls.length).toBe(calls);
  });

  it('resyncs on seek (a position jump breaks the card interpolation)', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('playing'));
    el().duration = 60;
    el().dispatchEvent(new Event('durationchange'));
    const calls = bridge.setAudioNowPlaying.mock.calls.length;
    AudioPlayer.seek(42);
    expect(bridge.setAudioNowPlaying.mock.calls.length).toBe(calls + 1);
    const last = bridge.setAudioNowPlaying.mock.calls.at(-1);
    expect(last[3]).toBe(42);   // positionSec
    expect(last[4]).toBe(60);   // durationSec
  });

  it('routes system transport commands into the player', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    expect(typeof window.__votMediaCommand).toBe('function');

    window.__votMediaCommand('toggle', 0);
    expect(AudioPlayer.getState().status).toBe('paused');
    window.__votMediaCommand('play', 0);
    // The command reached the element (toggle -> el.play()); the status flips
    // on the 'playing' event, which the fake element doesn't auto-fire.
    expect(el().paused).toBe(false);
    el().dispatchEvent(new Event('playing'));
    expect(AudioPlayer.getState().status).toBe('playing');

    const beforeNext = AudioPlayer.getState().qi;
    window.__votMediaCommand('next', 0);
    expect(AudioPlayer.getState().qi).toBe(beforeNext + 1);
    window.__votMediaCommand('prev', 0);
    expect(AudioPlayer.getState().qi).toBe(beforeNext);

    el().duration = 90;
    el().dispatchEvent(new Event('durationchange'));
    window.__votMediaCommand('seekTo', 30000);   // ms in, seconds applied
    expect(AudioPlayer.getState().time).toBe(30);
  });

  // v02-audio-02 (improvement sweep 2026-09-22): the platform MediaSession sends
  // onPause (KEYCODE_MEDIA_PAUSE, Assistant, Wear, a car head unit) whatever the
  // state, and the session advertises both ACTION_PLAY and ACTION_PAUSE. Through
  // toggle(), an explicit Pause while paused STARTED playback.
  it('an explicit Pause while paused stays paused; an explicit Play while playing keeps playing', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    window.__votMediaCommand('pause', 0);
    expect(AudioPlayer.getState().status).toBe('paused');
    window.__votMediaCommand('pause', 0);
    expect(AudioPlayer.getState().status).toBe('paused');
    expect(el().paused).toBe(true);
    window.__votMediaCommand('play', 0);
    expect(el().paused).toBe(false);
    el().dispatchEvent(new Event('playing'));
    window.__votMediaCommand('play', 0);
    expect(AudioPlayer.getState().status).toBe('playing');
    expect(el().paused).toBe(false);
    // The notification's own button stays a toggle.
    window.__votMediaCommand('toggle', 0);
    expect(AudioPlayer.getState().status).toBe('paused');
  });

  it('a bad command never throws into the bridge', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('playing'));
    expect(() => window.__votMediaCommand('definitely-not-a-command', NaN)).not.toThrow();
  });
});

describe('audio-player — Media Session', () => {
  it('publishes metadata for the starting track and clears handlers on stop', () => {
    const session = {
      metadata: null, handlers: {}, position: null, playbackState: 'none',
      setActionHandler(a, h) { this.handlers[a] = h; },
      setPositionState(state) { this.position = state; },
    };
    Object.defineProperty(window.navigator, 'mediaSession', { configurable: true, value: session });
    globalThis.MediaMetadata = class { constructor(o) { Object.assign(this, o); } };
    // A canvas that draws: a letter's card carries its collection's cover (pl-l5).
    const getContext = HTMLCanvasElement.prototype.getContext;
    const toDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {}, strokeRect() {}, fillText() {}, measureText: () => ({ width: 100 }) });
    HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,VOLUMEONE';
    try {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
      expect(session.metadata.title).toBe('Letter A — Part 1');
      expect(session.metadata.artist).toBe('Read by Benjamin');
      expect(session.metadata.album).toBe('Volume One');
      expect(session.metadata.artwork).toEqual([{ src: 'data:image/png;base64,VOLUMEONE', sizes: '512x512', type: 'image/png' }]);
      expect(typeof session.handlers.nexttrack).toBe('function');
      el().duration = 60;
      el().dispatchEvent(new Event('durationchange'));
      el().currentTime = 12;
      el().dispatchEvent(new Event('timeupdate'));
      expect(session.position).toEqual({ duration: 60, position: 12, playbackRate: 1 });
      el().dispatchEvent(new Event('playing'));
      expect(session.playbackState).toBe('playing');

      AudioPlayer.stop();
      expect(session.metadata).toBe(null);
      expect(session.handlers.nexttrack).toBe(null);
      expect(session.handlers.seekto).toBe(null);
      expect(session.playbackState).toBe('none');
    } finally {
      HTMLCanvasElement.prototype.getContext = getContext;
      HTMLCanvasElement.prototype.toDataURL = toDataURL;
      _resetCoverArt();
      delete window.navigator.mediaSession;
      delete globalThis.MediaMetadata;
    }
  });

  // Sweep 2026-10-13 (readalong low): the web card's play/pause went through toggle(), so a hardware Pause key or
  // Chrome's media hub sending 'pause' while paused STARTED playback. Same rule as the native bridge (v02-audio-02).
  it('a web Pause while paused stays paused; a web Play while playing keeps playing', () => {
    const session = {
      metadata: null, handlers: {}, position: null, playbackState: 'none',
      setActionHandler(a, h) { this.handlers[a] = h; },
      setPositionState(state) { this.position = state; },
    };
    Object.defineProperty(window.navigator, 'mediaSession', { configurable: true, value: session });
    try {
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
      el().dispatchEvent(new Event('playing'));
      session.handlers.pause();
      expect(AudioPlayer.getState().status).toBe('paused');
      session.handlers.pause();
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(el().paused).toBe(true);
      session.handlers.play();
      expect(el().paused).toBe(false);
      el().dispatchEvent(new Event('playing'));
      session.handlers.play();
      expect(AudioPlayer.getState().status).toBe('playing');
      expect(el().paused).toBe(false);
    } finally {
      delete window.navigator.mediaSession;
    }
  });

  /* Desktop-PWA only in practice: the web MediaSession is inert inside the
     Android WebView (the phone reads the native card instead), so these
     handlers exist for Chrome's own media hub and hardware keys. */
  it('registers ∓ the skip step and stop, and offers prev/next only when the queue has somewhere to go', () => {
    const session = {
      metadata: null, handlers: {}, position: null, playbackState: 'none',
      setActionHandler(a, h) { this.handlers[a] = h; },
      setPositionState(state) { this.position = state; },
    };
    Object.defineProperty(window.navigator, 'mediaSession', { configurable: true, value: session });
    try {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      el().duration = 300;
      el().dispatchEvent(new Event('durationchange'));

      // A lone recording must not advertise dead transport on the media card.
      expect(session.handlers.previoustrack).toBe(null);
      expect(session.handlers.nexttrack).toBe(null);

      expect(typeof session.handlers.seekbackward).toBe('function');
      expect(typeof session.handlers.seekforward).toBe('function');
      expect(typeof session.handlers.stop).toBe('function');

      // No offset named: the player's own skip step (10 s unless Settings says, player-1025).
      session.handlers.seekforward();
      expect(AudioPlayer.getState().time).toBe(10);
      session.handlers.seekforward();
      expect(AudioPlayer.getState().time).toBe(20);
      session.handlers.seekbackward();
      expect(AudioPlayer.getState().time).toBe(10);
      session.handlers.seekforward({ seekOffset: 5 });   // a host that names its own offset keeps it
      expect(AudioPlayer.getState().time).toBe(15);

      // A real queue re-registers them…
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
      expect(typeof session.handlers.previoustrack).toBe('function');
      expect(typeof session.handlers.nexttrack).toBe('function');
      session.handlers.nexttrack();
      expect(AudioPlayer.getState().qi).toBe(1);

      // …and a queue EDIT that shrinks it back to one drops them again, with no
      // track start to piggyback on.
      expect(AudioPlayer.clearUpcoming()).toBe(true);
      expect(AudioPlayer.getState().queue).toHaveLength(2);
      expect(typeof session.handlers.nexttrack).toBe('function');
      expect(AudioPlayer.removeUpcoming(0)).toBe(false);   // current is protected
      AudioPlayer.playAt(0);
      expect(AudioPlayer.clearUpcoming()).toBe(true);
      expect(AudioPlayer.getState().queue).toHaveLength(1);
      expect(session.handlers.previoustrack).toBe(null);
      expect(session.handlers.nexttrack).toBe(null);

      session.handlers.stop();
      expect(AudioPlayer.getState().status).toBe('idle');
    } finally {
      delete window.navigator.mediaSession;
    }
  });
});

describe('audio-player — durable resume (position survives restart)', () => {
  const tick = (t) => {
    el().currentTime = t;
    el().dispatchEvent(new Event('timeupdate'));
  };
  const saved = () => JSON.parse(localStorage.getItem('vot-audio-pos'));

  it('persists position on pause and ~every 5s of playback', async () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    tick(1);
    expect(localStorage.getItem('vot-audio-pos')).toBe(null); // 1s in — still under the 5s throttle
    tick(6);
    expect(saved()).toBeTruthy();
    expect(saved().time).toBe(6);
    expect(saved().mode).toBe('collection');
    expect(saved().volKey).toBe('vol1');
    tick(8);
    expect(saved().time).toBe(6); // throttled
    el().pause();                 // walk-away point writes immediately
    expect(saved().time).toBe(8);
    expect(saved().track.title).toBe('Preface');
  });

  it('boot restore: bar comes back paused at the saved spot, no element created', async () => {
    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 1, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 2, key: 'vol1:letter-a', time: 123,
      track: { title: 'Letter A', sub: 'Volume One', readerCode: 'B', partLabel: 'Part 2', url: URL_OF('idA2'), key: 'vol1:letter-a' },
    }));
    await load();
    const st = AudioPlayer.getState();
    expect(st.status).toBe('paused');
    expect(st.time).toBe(123);
    expect(st.queue.length).toBe(1);
    expect(st.queue[0].title).toBe('Letter A');
    expect(st.queue[0].partLabel).toBe('Part 2');
    expect(FakeAudio.last).toBe(null); // display-only: no media element yet
  });

  it('toggle() after a boot restore rebuilds the real queue and resumes at the saved position', async () => {
    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 1, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 2, key: 'vol1:letter-a', time: 123,
      track: { title: 'Letter A', sub: 'Volume One', readerCode: 'B', partLabel: 'Part 2', url: URL_OF('idA2'), key: 'vol1:letter-a' },
    }));
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      await load();
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      expect(st.queue.length).toBe(4);            // preface + A1 + A2 + C
      expect(st.qi).toBe(2);                      // saved part of the multi-part letter
      expect(st.queue[st.qi].url).toBe(URL_OF('idA2'));
      expect(el().played).toBe(true);
      el().duration = 500;
      el().dispatchEvent(new Event('loadedmetadata'));
      expect(el().currentTime).toBe(123);          // seek-back once seekable
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });

  /* sweep v021: the restored bar now offers Next (it used to hide it as a "queue of one"), so Next has to
     mean Next. It used to rebuild the queue and resume the SAVED recording, which is what Play does. */
  describe('Next on a boot-restored bar (sweep v021)', () => {
    const SNAPSHOT = {
      v: 1, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 2, key: 'vol1:letter-a', time: 123,
      track: { title: 'Letter A', sub: 'Volume One', readerCode: 'B', partLabel: 'Part 2', url: URL_OF('idA2'), key: 'vol1:letter-a' },
    };
    beforeEach(() => {
      globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
      globalThis.colPreface = () => ITEMS[0];
      globalThis.colLetterArr = () => ITEMS.slice(1);
    });
    afterEach(() => {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
      delete globalThis.__loadVotCorpus;
    });

    it('rebuilds the real queue and plays the recording AFTER the saved one', async () => {
      const positions = { getPosition: vi.fn(() => null), setPosition: vi.fn(), clearPosition: vi.fn() };
      globalThis.AudioPositionsStore = positions;
      localStorage.setItem('vot-audio-pos', JSON.stringify(SNAPSHOT));
      await load();
      expect(AudioPlayer.getState().restoring).toBe(true);
      AudioPlayer.next();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      expect(st.restoring).toBe(false);
      expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
      expect(st.qi).toBe(3);                           // one past the saved part, not the saved part again
      expect(el().src).toBe(URL_OF('idC'));
      expect(st.status).toBe('loading');
      // The recording stepped over keeps the place the listener left it at.
      expect(positions.setPosition).toHaveBeenCalledWith(expect.objectContaining({ url: URL_OF('idA2') }), 123, expect.any(Number));
    });

    it('a second Next while the corpus is still loading is a second step, not a stop on the placeholder', async () => {
      // The lazy corpus is not in memory on a cold boot: the rebuild waits for it, and until it lands the bar
      // still holds its ONE placeholder track. A Next read that as the end of a queue of one and stopped.
      delete globalThis.AUDIO_MANIFEST;
      globalThis.__loadVotCorpus = () => new Promise((res) => setTimeout(() => { globalThis.AUDIO_MANIFEST = MANIFEST; res(); }, 5));
      localStorage.setItem('vot-audio-pos', JSON.stringify({ ...SNAPSHOT, qi: 0, key: 'vol1:preface', time: 40,
        track: { title: 'Preface', sub: 'Volume One', readerCode: 'B', partLabel: null, url: URL_OF('idPreface'), key: 'vol1:preface' } }));
      await load();
      AudioPlayer.next();
      AudioPlayer.next();
      expect(AudioPlayer.getState().status).not.toBe('idle');
      await new Promise((r) => setTimeout(r, 20));
      const st = AudioPlayer.getState();
      expect(st.status).toBe('loading');
      expect(st.queue).toHaveLength(4);
      expect(st.qi).toBe(2);                           // preface → A1 → A2
      expect(el().src).toBe(URL_OF('idA2'));
    });

    it('a prev while the corpus is still loading waits for the rebuild instead of playing the placeholder from 0:00', async () => {
      delete globalThis.AUDIO_MANIFEST;
      globalThis.__loadVotCorpus = () => new Promise((res) => setTimeout(() => { globalThis.AUDIO_MANIFEST = MANIFEST; res(); }, 5));
      localStorage.setItem('vot-audio-pos', JSON.stringify({ ...SNAPSHOT, qi: 0, key: 'vol1:preface', time: 40,
        track: { title: 'Preface', sub: 'Volume One', readerCode: 'B', partLabel: null, url: URL_OF('idPreface'), key: 'vol1:preface' } }));
      await load();
      AudioPlayer.toggle();                            // Play: the rebuild starts and waits for the corpus
      AudioPlayer.prev();
      expect(FakeAudio.last).toBe(null);               // nothing started on the placeholder
      expect(AudioPlayer.getState().time).toBe(40);
      await new Promise((r) => setTimeout(r, 20));
      const st = AudioPlayer.getState();
      expect(st.queue).toHaveLength(4);
      expect(st.qi).toBe(0);
      expect(el().srcHistory).toEqual([URL_OF('idPreface')]);
      expect(st.time).toBe(40);                        // resumed where it was left
    });

    it('offline, with the saved recording not on the phone, Next neither rebuilds nor moves', async () => {
      localStorage.setItem('vot-audio-pos', JSON.stringify(SNAPSHOT));
      await load();
      setOnline(false);
      AudioPlayer.next();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      expect(st.restoring).toBe(true);
      expect(st.queue).toHaveLength(1);
      expect(FakeAudio.last).toBe(null);
    });

    it('with no corpus to rebuild from, Next resumes the saved recording instead of ending the session', async () => {
      // The rebuild falls back to the bar's own placeholder track (a designed path: the corpus failed to load). That
      // is not a real queue to step through: stepping past its one track stopped the session and erased the resume
      // snapshot, so one tap on the bar's Next with no corpus lost the listener's place.
      delete globalThis.AUDIO_MANIFEST;
      globalThis.__loadVotCorpus = () => Promise.reject(new Error('offline'));
      localStorage.setItem('vot-audio-pos', JSON.stringify(SNAPSHOT));
      await load();
      AudioPlayer.next();
      await new Promise((r) => setTimeout(r, 20));
      const st = AudioPlayer.getState();
      expect(st.status).toBe('loading');
      expect(st.queue).toHaveLength(1);
      expect(el().src).toBe(URL_OF('idA2'));
      expect(localStorage.getItem('vot-audio-pos')).not.toBe(null);
    });

    it('on the LAST track of a rebuilt letter queue, Next resumes it instead of ending the session', async () => {
      // A letter queue never extends (_extendQueue refuses it), so a step past its last track stopped the session
      // and erased the snapshot. Nowhere to step to: the resume stands, as Play would have.
      localStorage.setItem('vot-audio-pos', JSON.stringify({
        v: 2, mode: 'letter', volKey: 'vol1', label: 'Volume One', qi: 0, key: 'vol1:letter-c', startKey: 'vol1:letter-c', time: 300,
        track: { title: 'Letter C', sub: 'Volume One', readerCode: 'T', partLabel: null, url: URL_OF('idC'), key: 'vol1:letter-c' },
      }));
      await load();
      expect(AudioPlayer.getState().restoring).toBe(true);
      AudioPlayer.next();
      await new Promise((r) => setTimeout(r, 20));
      const st = AudioPlayer.getState();
      expect(st.status).toBe('loading');
      expect(st.queue).toHaveLength(1);
      expect(el().src).toBe(URL_OF('idC'));
      expect(localStorage.getItem('vot-audio-pos')).not.toBe(null);
    });

    it('on the LAST track of a restored custom queue, Next resumes it instead of ending the session', async () => {
      const first = { key: 'vol1:preface', title: 'Preface', sub: 'Volume One', readerCode: 'B', partLabel: null, url: URL_OF('idPreface') };
      const second = { key: 'vol1:letter-c', title: 'Letter C', sub: 'Volume One', readerCode: 'T', partLabel: null, url: URL_OF('idC') };
      localStorage.setItem('vot-audio-pos', JSON.stringify({
        v: 2, mode: 'custom', volKey: '', label: 'Volume One', qi: 1, key: second.key, time: 31,
        track: second, customQueue: [first, second],
      }));
      await load();
      AudioPlayer.next();
      await new Promise((r) => setTimeout(r, 20));
      const st = AudioPlayer.getState();
      expect(st.status).toBe('loading');
      expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idC')]);
      expect(st.qi).toBe(1);
      expect(el().src).toBe(URL_OF('idC'));
      expect(localStorage.getItem('vot-audio-pos')).not.toBe(null);
    });

    it('while the corpus loads the bar is still the restored one, so Next stays offered', async () => {
      // The descriptor is consumed before the wait; the flag the bar and the desk read went with it, and the
      // one-track placeholder hid Next again (and greyed it on the desk) for as long as the corpus took.
      delete globalThis.AUDIO_MANIFEST;
      let land = () => {};
      globalThis.__loadVotCorpus = () => new Promise((res) => { land = () => { globalThis.AUDIO_MANIFEST = MANIFEST; res(); }; });
      localStorage.setItem('vot-audio-pos', JSON.stringify(SNAPSHOT));
      await load();
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      expect(AudioPlayer.getState().restoring).toBe(true);
      land();
      await new Promise((r) => setTimeout(r, 0));
      expect(AudioPlayer.getState().restoring).toBe(false);
      expect(AudioPlayer.getState().queue).toHaveLength(4);
    });

    it('Play shows loading while the corpus loads, and a Pause then stops the start: the bar stays the restored one (s32.1)', async () => {
      delete globalThis.AUDIO_MANIFEST;
      let land = () => {};
      globalThis.__loadVotCorpus = () => new Promise((res) => { land = () => { globalThis.AUDIO_MANIFEST = MANIFEST; res(); }; });
      localStorage.setItem('vot-audio-pos', JSON.stringify(SNAPSHOT));
      await load();
      AudioPlayer.toggle();                            // Play: the rebuild waits for the corpus
      expect(AudioPlayer.getState().status).toBe('loading');
      AudioPlayer.toggle();                            // Pause, before anything has started
      expect(AudioPlayer.getState().status).toBe('paused');
      land();
      await new Promise((r) => setTimeout(r, 0));
      expect(FakeAudio.last).toBe(null);               // nothing started
      let st = AudioPlayer.getState();
      expect(st.status).toBe('paused');
      expect(st.restoring).toBe(true);                 // still the restored bar, at its place
      expect(st.time).toBe(123);
      AudioPlayer.toggle();                            // Play again: the corpus is in, so it starts at once
      await new Promise((r) => setTimeout(r, 0));
      st = AudioPlayer.getState();
      expect(st.queue).toHaveLength(4);
      expect(el().src).toBe(URL_OF('idA2'));
      expect(st.status).toBe('loading');
    });

    /* Corbin 2026-10-22 23:5x: audio does not play on the Garden or the Scripture Web; entering one calls
       pauseIfPlaying. A Play still waiting for its corpus has no element to pause: it must not start later. */
    it('pauseIfPlaying during that wait takes the start back too', async () => {
      delete globalThis.AUDIO_MANIFEST;
      let land = () => {};
      globalThis.__loadVotCorpus = () => new Promise((res) => { land = () => { globalThis.AUDIO_MANIFEST = MANIFEST; res(); }; });
      localStorage.setItem('vot-audio-pos', JSON.stringify(SNAPSHOT));
      await load();
      AudioPlayer.toggle();                            // Play: the rebuild waits for the corpus
      expect(AudioPlayer.getState().status).toBe('loading');
      AudioPlayer.pauseIfPlaying();
      expect(AudioPlayer.getState().status).toBe('paused');
      land();
      await new Promise((r) => setTimeout(r, 0));
      expect(FakeAudio.last).toBe(null);               // nothing started
      const st = AudioPlayer.getState();
      expect(st.status).toBe('paused');
      expect(st.time).toBe(123);                       // paused at the same spot, one tap from resuming
    });
  });

  it('restores a v2 custom queue without needing the lazy corpus', async () => {
    const first = { key: 'vol1:preface', title: 'Preface', sub: 'Volume One', readerCode: 'B', partLabel: null, url: URL_OF('idPreface') };
    const second = { key: 'vol1:letter-c', title: 'Letter C', sub: 'Volume One', readerCode: 'T', partLabel: null, url: URL_OF('idC') };
    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 2, mode: 'custom', volKey: '', label: 'Volume One', qi: 1, key: second.key, time: 31,
      track: second, customQueue: [first, second],
    }));
    await load();
    expect(AudioPlayer.getState().status).toBe('paused');
    expect(AudioPlayer.getState().queue).toHaveLength(1); // display-only boot placeholder

    AudioPlayer.toggle();
    expect(AudioPlayer.getState().queue.map((track) => track.url)).toEqual([URL_OF('idPreface'), URL_OF('idC')]);
    expect(AudioPlayer.getState().qi).toBe(1);
    expect(el().src).toBe(URL_OF('idC'));
  });

  it('an edited run restores at once and asks for the corpus its site order needs, without waiting for it (s31.1)', async () => {
    const first = { key: 'vol1:preface', title: 'Preface', sub: 'Volume One', readerCode: 'B', partLabel: null, url: URL_OF('idPreface') };
    const second = { key: 'vol1:letter-c', title: 'Letter C', sub: 'Volume One', readerCode: 'T', partLabel: null, url: URL_OF('idC') };
    delete globalThis.AUDIO_MANIFEST;                // a cold boot: the letters' corpus is not in memory
    const loadCorpus = vi.fn(() => new Promise(() => {}));
    globalThis.__loadVotCorpus = loadCorpus;
    try {
      localStorage.setItem('vot-audio-pos', JSON.stringify({
        v: 2, mode: 'custom', volKey: 'vol1', label: 'Volume One', qi: 1, key: second.key, time: 31,
        track: second, customQueue: [first, second],
      }));
      await load();
      AudioPlayer.toggle();
      expect(el().src).toBe(URL_OF('idC'));          // the queue never waited for the corpus
      expect(loadCorpus).toHaveBeenCalledTimes(1);
      const st = AudioPlayer.getState();
      expect(st.queue.map((track) => track.url)).toEqual([URL_OF('idPreface'), URL_OF('idC')]);
      expect(st.sourceMode).toBe('custom');
    } finally {
      delete globalThis.__loadVotCorpus;
      globalThis.AUDIO_MANIFEST = MANIFEST;
    }
  });

  it('a startId queue persists its horizon and rebuilds forward-only after a reboot', async () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
    try {
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
      el().dispatchEvent(new Event('playing'));
      tick(10);
      expect(saved().startKey).toBe('vol1:letter-a');

      await load();   // the reboot
      AudioPlayer.toggle();
      await new Promise((r) => setTimeout(r, 0));
      const st = AudioPlayer.getState();
      // The preface stays behind the horizon — only Letter A's parts + Letter C.
      expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
      expect(st.qi).toBe(0);
      expect(st.queue[st.qi].url).toBe(URL_OF('idA1'));
    } finally {
      delete globalThis.COL_BY_KEY;
      delete globalThis.colPreface;
      delete globalThis.colLetterArr;
    }
  });

  it('a mid-list section queue rebuilds from its chosen section after a reboot', async () => {
    AudioPlayer.playSection('wtlb1', 1, 'Words To Live By');
    el().dispatchEvent(new Event('playing'));
    tick(10);
    expect(saved().startIndex).toBe(1);

    await load();
    AudioPlayer.toggle();
    await new Promise((r) => setTimeout(r, 0));
    const st = AudioPlayer.getState();
    expect(st.queue.map((t) => t.url)).toEqual([URL_OF('sec2'), URL_OF('sec3')]);
    expect(st.qi).toBe(0);
  });

  it('close (stop) clears the snapshot — the next boot stays idle', async () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    tick(10);
    expect(saved()).toBeTruthy();
    AudioPlayer.stop();
    expect(localStorage.getItem('vot-audio-pos')).toBe(null);
    await load();
    expect(AudioPlayer.getState().status).toBe('idle');
  });
});

describe('audio-player — durable per-recording positions', () => {
  /* AudioPositionsStore rides bundle-b; the player only ever sees it through
     the fail-quiet globalThis bridge, so an in-memory stand-in with the same
     three methods is the whole contract. */
  const urlOf = (value) => (typeof value === 'string' ? value : (value && value.url) || '');
  function installPositions(seed) {
    const map = new Map(Object.entries(seed || {}));
    const store = {
      map,
      getPosition: vi.fn((value) => map.get(urlOf(value)) || null),
      setPosition: vi.fn((value, t, d) => { map.set(urlOf(value), { t, d }); }),
      clearPosition: vi.fn((value) => { map.delete(urlOf(value)); }),
    };
    globalThis.AudioPositionsStore = store;
    return store;
  }
  const tick = (t) => { el().currentTime = t; el().dispatchEvent(new Event('timeupdate')); };
  const meta = (duration) => { el().duration = duration; el().dispatchEvent(new Event('loadedmetadata')); };
  const SOLO = { key: 'vol2:solo', title: 'Solo', sub: 'Volume Two', url: URL_OF('idSolo'), readerCode: 'M', partLabel: null };

  it('resumes a remembered recording five seconds before where it was left', () => {
    installPositions({ [URL_OF('idSolo')]: { t: 300, d: 1200 } });
    AudioPlayer.playTrack(SOLO);
    expect(el().src).toBe(URL_OF('idSolo'));
    expect(el().currentTime).toBe(0);      // pre-metadata the seek is deferred…
    meta(1200);
    expect(el().currentTime).toBe(295);    // …then lands with the context nudge
  });

  it('does not resume a recording barely begun (under 30s)', () => {
    installPositions({ [URL_OF('idSolo')]: { t: 29.9, d: 1200 } });
    AudioPlayer.playTrack(SOLO);
    meta(1200);
    expect(el().currentTime).toBe(0);
  });

  it('does not resume a recording already at its tail (97% or past)', () => {
    installPositions({ [URL_OF('idSolo')]: { t: 1164, d: 1200 } });   // exactly 97%
    AudioPlayer.playTrack(SOLO);
    meta(1200);
    expect(el().currentTime).toBe(0);
  });

  it('still resumes when the length was never recorded', () => {
    // Not knowing how long a recording runs is no reason to throw away an
    // hour of it — the tail test is simply skipped.
    installPositions({ [URL_OF('idSolo')]: { t: 3000, d: 0 } });
    AudioPlayer.playTrack(SOLO);
    meta(4000);
    expect(el().currentTime).toBe(2995);
  });

  it('a recording of ~31s or less can NEVER resume — emergent, and CORRECT', () => {
    // `t >= 30` and `t < 0.97 * d` have no common solution until d exceeds
    // 30 / 0.97 ≈ 30.93, so nothing at or under half a minute can ever resume,
    // whatever is stored for it. That is the RIGHT answer, not an oversight: a
    // clip that short is cheaper to hear again than to be dropped into, and the
    // 5s nudge would land at or before its own beginning. Pinned here so that
    // changing either threshold is a decision someone makes on purpose.
    const positions = installPositions({ [URL_OF('idSolo')]: { t: 29.9, d: 30 } });
    AudioPlayer.playTrack(SOLO);
    meta(30);
    expect(el().currentTime).toBe(0);          // below the 30s floor

    AudioPlayer.stop();
    positions.map.set(URL_OF('idSolo'), { t: 30, d: 30 });   // the only other candidate
    AudioPlayer.playTrack(SOLO);
    meta(30);
    expect(el().currentTime).toBe(0);          // …and it is already "finished"
  });

  it('playLetter resumes the letter it starts', () => {
    installPositions({ [URL_OF('idC')]: { t: 480, d: 1500 } });
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    meta(1500);
    expect(el().currentTime).toBe(475);
  });

  it('playCollection consults the STARTING track only', () => {
    installPositions({
      [URL_OF('idPreface')]: { t: 240, d: 900 },
      [URL_OF('idA1')]: { t: 500, d: 900 },
    });
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    meta(900);
    expect(el().currentTime).toBe(235);        // the preface's own remembered place

    // Walking forward starts the next recording at its beginning: only the
    // track the listener actually chose is consulted.
    AudioPlayer.next();
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(0);
  });

  it('a recording heard to its end is forgotten, and the advance cannot write it back', () => {
    const positions = installPositions();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    tick(40);
    expect(positions.map.get(URL_OF('idC'))).toEqual({ t: 40, d: 0 });

    el().dispatchEvent(new Event('ended'));
    expect(positions.clearPosition).toHaveBeenCalledWith(URL_OF('idC'));
    expect(positions.map.has(URL_OF('idC'))).toBe(false);
  });

  it('attributes the clock to the track being LEFT, not the one starting (R8)', () => {
    const positions = installPositions();
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    el().duration = 420;
    tick(200);
    positions.setPosition.mockClear();

    AudioPlayer.next();
    expect(positions.setPosition).toHaveBeenCalledTimes(1);
    expect(positions.setPosition.mock.calls[0][0].url).toBe(URL_OF('idPreface'));
    expect(positions.setPosition.mock.calls[0][1]).toBe(200);
    expect(positions.map.get(URL_OF('idPreface'))).toEqual({ t: 200, d: 420 });
    expect(positions.map.has(URL_OF('idA1'))).toBe(false);   // nothing landed on the new track
  });

  it('closing the bar keeps the place in the recording', () => {
    const positions = installPositions();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    el().duration = 3600;
    tick(1800);

    AudioPlayer.stop();
    expect(localStorage.getItem('vot-audio-pos')).toBe(null);                 // the one-slot snapshot goes
    expect(positions.map.get(URL_OF('idC'))).toEqual({ t: 1800, d: 3600 });   // the memory does not
  });

  it('writes at most once a second, and always at a boundary', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-08-09T12:00:00Z'));
      const positions = installPositions();
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      el().duration = 600;
      el().dispatchEvent(new Event('durationchange'));

      AudioPlayer.seek(100);
      AudioPlayer.seek(150);
      AudioPlayer.seek(200);
      expect(positions.setPosition).toHaveBeenCalledTimes(1);   // a drag cannot storm the store

      vi.advanceTimersByTime(1100);
      AudioPlayer.seek(250);
      expect(positions.setPosition).toHaveBeenCalledTimes(2);

      AudioPlayer.stop();                                       // a boundary always lands
      expect(positions.setPosition).toHaveBeenCalledTimes(3);
      expect(positions.map.get(URL_OF('idC'))).toEqual({ t: 250, d: 600 });
    } finally {
      vi.useRealTimers();
    }
  });

  /* A6 (owner directive 2026-08-10). The 30s floor is the RESUME rule, so it
     belongs on the write path too: a position that can never resume means the
     same thing as no position at all, and storing one spends a slot of a
     200-entry LRU — skipping chapters through a book filed a dead row for
     every chapter passed and evicted the real places the listener left. */
  it('never stores a position too early to resume — not even at a forced boundary', () => {
    const positions = installPositions();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    el().duration = 3600;
    tick(12);                                     // 12s into a one-hour recording
    expect(positions.setPosition).not.toHaveBeenCalled();

    AudioPlayer.stop();                           // the forced ✕ write lands too
    expect(positions.setPosition).not.toHaveBeenCalled();
    expect(positions.map.size).toBe(0);
  });

  it('starts storing the moment the position becomes resumable', () => {
    const positions = installPositions();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    el().duration = 3600;
    tick(29);
    expect(positions.map.has(URL_OF('idC'))).toBe(false);
    tick(35);                                     // the next ~5s snapshot tick
    expect(positions.map.get(URL_OF('idC'))).toEqual({ t: 35, d: 3600 });
  });

  it('skipping forward through a queue files no dead rows', () => {
    const positions = installPositions();
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    el().duration = 900;
    tick(6);
    AudioPlayer.next();                           // "not this one either"
    tick(4);
    AudioPlayer.next();
    expect(positions.setPosition).not.toHaveBeenCalled();
    expect(positions.map.size).toBe(0);
  });

  it('writes the outgoing position when a NEW queue replaces the old one (R8b)', () => {
    const positions = installPositions();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    el().duration = 900;
    tick(300);
    positions.setPosition.mockClear();

    // Starting something else is a boundary: without the write, up to the
    // whole throttle window of the outgoing recording is lost.
    AudioPlayer.playLetter({ volKey: 'vol2', letter: { id: 'solo', title: 'Solo' } });
    expect(positions.setPosition).toHaveBeenCalledTimes(1);
    expect(positions.setPosition.mock.calls[0][0].url).toBe(URL_OF('idC'));
    expect(positions.map.get(URL_OF('idC'))).toEqual({ t: 300, d: 900 });
  });

  it('the same boundary write covers playCollection, playSection and playTrack', () => {
    const positions = installPositions();
    for (const start of [
      () => AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' }),
      () => AudioPlayer.playSection('wtlb1', 0, 'WTLB One'),
      () => AudioPlayer.playTrack(SOLO),
    ]) {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      el().dispatchEvent(new Event('playing'));
      el().duration = 900;
      tick(300);
      positions.map.delete(URL_OF('idC'));
      start();
      expect(positions.map.get(URL_OF('idC'))).toEqual({ t: 300, d: 900 });
      AudioPlayer.stop();
    }
  });

  it('plays exactly the same with no positions store, or one that throws', () => {
    delete globalThis.AudioPositionsStore;
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    tick(40);
    expect(AudioPlayer.getState().status).toBe('playing');
    AudioPlayer.stop();

    const boom = () => { throw new Error('store is on fire'); };
    globalThis.AudioPositionsStore = { getPosition: boom, setPosition: boom, clearPosition: boom };
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().dispatchEvent(new Event('playing'));
    tick(40);
    expect(AudioPlayer.getState().status).toBe('playing');
    el().dispatchEvent(new Event('ended'));
    expect(AudioPlayer.getState().status).toBe('idle');
  });
});

describe('audio-player — prewarm (instant-tap pipe warming)', () => {
  it('points the idle element at the letter’s first track without changing state', () => {
    AudioPlayer.prewarm('vol1', 'letter-a');
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(el()).not.toBe(null);
    expect(el().src).toBe(URL_OF('idA1'));
    expect(el().preload).toBe('metadata');
    expect(el().played).toBe(false);
  });

  it('playLetter after prewarm reuses the buffered element (no src reassignment)', () => {
    AudioPlayer.prewarm('vol1', 'letter-a');
    const assignsBefore = el().srcHistory.length;
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
    expect(el().srcHistory.length).toBe(assignsBefore); // same src kept
    expect(el().played).toBe(true);
  });

  /* Row 5 (2026-09-13 measurement, row5-measurement.md): a prewarm whose load
     FAILED (captive portal, DNS miss) left the element at NO_SOURCE with
     `error` set; `_onError` said nothing because the status was still idle,
     and the press then trusted the warmed src, so play() rejected in silence
     and only the 20 s cold-start watchdog surfaced "Couldn't load this track."
     — where an unwarmed Bible chapter said it at 0.3 s. A failed warm must be
     re-pointed so the FIRST failure fires at status 'loading' and toasts. */
  it('playLetter after a FAILED prewarm re-points src so the load (and its error) restart', () => {
    AudioPlayer.prewarm('vol1', 'letter-a');
    el().error = { code: 4 };                              // MEDIA_ERR_SRC_NOT_SUPPORTED, as measured
    el().dispatchEvent(new Event('error'));                // fired while idle: nothing to show, nothing recorded
    const assignsBefore = el().srcHistory.length;
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
    expect(el().srcHistory.length).toBe(assignsBefore + 1); // re-pointed: the failed warm is not trusted
    expect(el().src).toBe(URL_OF('idA1'));
  });

  it('never disturbs active playback, offline, or a restored bar; repeats are no-ops', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    const src = el().src;
    AudioPlayer.prewarm('vol1', 'letter-a');
    expect(el().src).toBe(src);                          // playing — untouched

    AudioPlayer.stop();
    setOnline(false);
    AudioPlayer.prewarm('vol1', 'letter-a');
    expect(el().src).toBe('');                           // offline — untouched
    setOnline(true);

    AudioPlayer.prewarm('vol1', 'letter-a');
    const assigns = el().srcHistory.length;
    AudioPlayer.prewarm('vol1', 'letter-a');
    expect(el().srcHistory.length).toBe(assigns);        // repeat — no-op
  });

  it('prewarm of a DIFFERENT letter than the one played still plays the right track', () => {
    AudioPlayer.prewarm('vol1', 'letter-a');
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    expect(el().src).toBe(URL_OF('idC'));
    expect(el().played).toBe(true);
  });

  /* The prewarm that made the tap instant used to eat the durable resume.
     preload='metadata' fires `loadedmetadata` while nobody is listening;
     _start() then deliberately keeps the warmed src, so no second load runs
     and the event never comes again. The once-listener the resume seek arms
     was dead on arrival and an hour into a letter started over at zero.
     Silent: the bar looked healthy, the position store still held the row. */
  it('honors the durable resume on a letter that was already prewarmed', () => {
    globalThis.AudioPositionsStore = {
      getPosition: (value) => {
        const url = typeof value === 'string' ? value : (value && value.url) || '';
        return url === URL_OF('idA1') ? { t: 600, d: 3600 } : null;
      },
      setPosition() {},
      clearPosition() {},
    };

    AudioPlayer.prewarm('vol1', 'letter-a');
    // What a real element looks like after a metadata preload: the browser
    // announced the duration with the app not yet listening.
    el().readyState = 1;
    el().duration = 3600;
    el().dispatchEvent(new Event('loadedmetadata'));

    const assignsBefore = el().srcHistory.length;
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });

    expect(el().currentTime).toBe(600 - AUDIO_RESUME_REWIND_SEC);
    expect(el().srcHistory.length).toBe(assignsBefore);   // prewarm reuse intact
  });

  /* THE OTHER HALF OF THE SAME SINGLETON: a seek armed for one recording
     firing on the NEXT one (audio-player-1).
     ─────────────────────────────────────────────────────────────────
     There is one media element and one shared listener slot. When a start's
     metadata has not arrived before the reader taps something else, the first
     start's `loadedmetadata` listener is still attached — and the SECOND
     track's metadata event fires it. The reader opens a letter they have
     never played and lands ten minutes in.

     Neither the bar nor the position store looks wrong afterwards: the app
     believes it is where it seeked to. Same family as the prewarm case above
     — a deferred seek is a promise about ONE track, and nothing was checking
     which track collected it. */
  it('does not let a pending seek from one recording land on the next', () => {
    globalThis.AudioPositionsStore = {
      getPosition: (value) => {
        const url = typeof value === 'string' ? value : (value && value.url) || '';
        return url === URL_OF('idA1') ? { t: 600, d: 3600 } : null;
      },
      setPosition() {},
      clearPosition() {},
    };

    // Letter A: a saved position, and metadata that never arrives — so the
    // seek is deferred and the listener stays armed.
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
    expect(el().currentTime).toBe(0);          // nothing seeked yet

    // Letter C: no saved position at all. Its src assignment resets the
    // element, and its metadata now arrives.
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    expect(el().src).toBe(URL_OF('idC'));
    el().duration = 1800;
    el().dispatchEvent(new Event('loadedmetadata'));

    // Letter C starts at its beginning, because letter A's resume was
    // letter A's business.
    expect(el().currentTime).toBe(0);
  });

  /* `noResume` is the desk's voice-switch promise: "start this again". It
     arms no seek of its own — which is exactly why it cannot defend itself.
     A pending seek from the PREVIOUS voice survives the switch and lands on
     the new one, dropping the listener mid-sentence in a recording with
     different pacing: the precise outcome noResume exists to prevent. */
  it('keeps the noResume promise when a seek is still pending from the last start', () => {
    globalThis.AudioPositionsStore = {
      getPosition: (value) => {
        const url = typeof value === 'string' ? value : (value && value.url) || '';
        return url === URL_OF('idA1') ? { t: 600, d: 3600 } : null;
      },
      setPosition() {},
      clearPosition() {},
    };

    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
    expect(el().currentTime).toBe(0);

    AudioPlayer.playLetter({
      volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' },
      collectionLabel: 'Volume One', reader: 'V', noResume: true,
    });
    el().duration = 3600;
    el().dispatchEvent(new Event('loadedmetadata'));

    expect(el().currentTime).toBe(0);
  });

  // Sweep 2026-10-13 (readalong low): the desk's fallback (no collection registry) went through playLetter, which
  // dropped noResume, so a voice with its own saved place resumed there instead of starting the letter again.
  it('playLetter keeps noResume when the chosen voice has a saved place of its own', () => {
    globalThis.AudioPositionsStore = {
      getPosition: (value) => {
        const url = typeof value === 'string' ? value : (value && value.url) || '';
        return url === URL_OF('idA1v') ? { t: 600, d: 3600 } : null;
      },
      setPosition() {},
      clearPosition() {},
    };

    AudioPlayer.playLetter({
      volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' },
      collectionLabel: 'Volume One', reader: 'V', noResume: true,
    });
    expect(el().src).toBe(URL_OF('idA1v'));
    el().duration = 3600;
    el().dispatchEvent(new Event('loadedmetadata'));

    expect(el().currentTime).toBe(0);
  });
});

/* The whole-book shape is LEGACY as of 2026-08-09: every shipped edition is
   per-chapter (see the BRM/WOP describes below). It stays exercised because
   audio-bible-v1 is permanent — saved Listening Library recordings and
   pre-switch resume snapshots still point at those one-file-per-book tracks,
   and the code that plays them must keep working forever. */
describe('audio-player — whole-book Bible audiobooks (bible-* volKeys)', () => {
  const BURL = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-bible-v1/' + id + '.mp3';
  const BIBLE_MANIFEST = {
    'bible-brm-kjv:genesis': [['brm-kjv_genesis', '']],
    'bible-brm-kjv:exodus': [['brm-kjv_exodus', '']],
    'bible-brm-kjv:revelation': [['brm-kjv_revelation', '']],
  };
  const BIBLE_BOOKS = [['genesis', 'Genesis'], ['exodus', 'Exodus'], ['revelation', 'Revelation']];

  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = BIBLE_MANIFEST;
    globalThis.BIBLE_AUDIO_BOOKS = BIBLE_BOOKS;
  });
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.BIBLE_AUDIO_BOOKS;
  });

  it('hasAudio routes bible- volKeys to the Bible manifest without touching the letter map', () => {
    expect(AudioPlayer.hasAudio('bible-brm-kjv', 'genesis')).toBe(true);
    expect(AudioPlayer.hasAudio('bible-brm-kjv', 'psalms')).toBe(false);   // not in this fixture
    expect(AudioPlayer.hasAudio('vol1', 'preface')).toBe(true);            // letters unaffected
    expect(AudioPlayer.collectionHasAudio('bible-brm-kjv')).toBe(true);
  });

  it('playBibleBook queues the tapped book — and its LAST track carries the next recorded book behind it (site order, Corbin 2026-09-11), streaming from audio-bible-v1', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'exodus', label: 'KJV · Biblical Restoration Ministries' });
    const s = AudioPlayer.getState();
    // The 08-10 book scope still bounds what a TAP queues (Exodus alone); the whole-book shape's one track
    // is the book's last, so the site order has already appended the next recorded book (Revelation).
    expect(s.queue.map((t) => t.url)).toEqual([BURL('brm-kjv_exodus'), BURL('brm-kjv_revelation')]);
    expect(s.qi).toBe(0);
    expect(s.queue[0].title).toBe('Exodus');
    expect(s.queue[0].sub).toBe('KJV · Biblical Restoration Ministries');
    expect(el().src).toBe(BURL('brm-kjv_exodus'));
    // next() walks into Revelation; Revelation is the edition's last recorded book, so the order ends there.
    AudioPlayer.next();
    expect(el().src).toBe(BURL('brm-kjv_revelation'));
    AudioPlayer.next();
    expect(AudioPlayer.getState().status).toBe('idle');
  });

  it('never offers reader alternates — a whole-book edition has one voice', () => {
    globalThis.AUDIO_ALTERNATES = { 'bible-brm-kjv:exodus': [['V', [['brm-tts_exodus']]]] };
    const list = AudioPlayer.renditionsFor('bible-brm-kjv', { id: 'exodus', title: 'Exodus' }, null);
    expect(list).toHaveLength(1);
    expect(list[0].tracks.map((t) => t.url)).toEqual([BURL('brm-kjv_exodus')]);
  });

  it('never prefetch-warms whole-book Bible tracks (a warm = a full audiobook download)', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'genesis', label: null });
    const main = FakeAudio.last;
    main.dispatchEvent(new Event('playing'));
    main.duration = 100;
    main.buffered = { length: 1, end: () => 100 };   // fully buffered — letters would warm here
    main.currentTime = 1;
    main.dispatchEvent(new Event('timeupdate'));
    expect(FakeAudio.last).toBe(main);               // no warmer element created
  });

  it('restores a persisted Bible collection across a reboot without any corpus load', async () => {
    localStorage.setItem('vot-audio-pos', JSON.stringify({
      v: 2, mode: 'collection', volKey: 'bible-brm-kjv', label: 'KJV · Biblical Restoration Ministries',
      qi: 1, key: 'bible-brm-kjv:exodus', time: 120,
      track: { key: 'bible-brm-kjv:exodus', title: 'Exodus', sub: 'KJV · Biblical Restoration Ministries', url: BURL('brm-kjv_exodus'), readerCode: '' },
    }));
    await load();   // fresh module = the reboot
    let s = AudioPlayer.getState();
    expect(s.status).toBe('paused');                 // placeholder bar, zero network
    expect(s.queue.length).toBe(1);
    expect(s.queue[0].url).toBe(BURL('brm-kjv_exodus'));
    AudioPlayer.toggle();                            // first transport tap rebuilds
    await Promise.resolve(); await Promise.resolve();
    s = AudioPlayer.getState();
    // Book scope for the REBUILD (only Exodus is rebuilt from the snapshot), then the site order appends
    // the next recorded book because the rebuilt track is the queue's last (Corbin 2026-09-11).
    expect(s.queue.map((t) => t.url)).toEqual([BURL('brm-kjv_exodus'), BURL('brm-kjv_revelation')]);
    expect(s.qi).toBe(0);
    expect(el().src).toBe(BURL('brm-kjv_exodus'));
  });
});

describe('audio-player — Bible chapter seek (whole-book track + offset index)', () => {
  const BURL = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-bible-v1/' + id + '.mp3';

  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:jeremiah': [['brm-kjv_jeremiah', '']] };
    globalThis.BIBLE_AUDIO_BOOKS = [['jeremiah', 'Jeremiah']];
    globalThis.BIBLE_AUDIO_CHAPTERS = { 'bible-brm-kjv:jeremiah': [0, 184, 552, 1000, 1200, 1500, 1755] };
  });
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.BIBLE_AUDIO_BOOKS;
    delete globalThis.BIBLE_AUDIO_CHAPTERS;
  });

  it('bibleChapterStart maps chapters to offsets, 0 for ch1/unknown/uncovered', () => {
    expect(AudioPlayer.bibleChapterStart('bible-brm-kjv', 'jeremiah', 7)).toBe(1755);
    expect(AudioPlayer.bibleChapterStart('bible-brm-kjv', 'jeremiah', 2)).toBe(184);
    expect(AudioPlayer.bibleChapterStart('bible-brm-kjv', 'jeremiah', 1)).toBe(0);   // book start keeps the intro
    expect(AudioPlayer.bibleChapterStart('bible-brm-kjv', 'jeremiah', 99)).toBe(0);  // beyond the index
    expect(AudioPlayer.bibleChapterStart('bible-brm-kjv', 'genesis', 5)).toBe(0);    // no row
    expect(AudioPlayer.bibleChapterStart('bible-brm-kjv', 'jeremiah', null)).toBe(0);
  });

  it('playBibleBook with chapterNum seeks once metadata arrives', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jeremiah', label: 'KJV', chapterNum: 7 });
    expect(el().src).toBe(BURL('brm-kjv_jeremiah'));
    expect(el().currentTime).toBe(0);            // pre-metadata: seek deferred
    el().duration = 13414;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(1755);
  });

  it('chapter 1 and books without a chapter row start from the book head', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jeremiah', label: 'KJV', chapterNum: 1 });
    el().duration = 13414;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(0);
  });

  it('a remembered position resumes the book when no chapter was tapped', () => {
    globalThis.AudioPositionsStore = { getPosition: () => ({ t: 600, d: 13414 }), setPosition() {}, clearPosition() {} };
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jeremiah', label: 'KJV' });
    el().duration = 13414;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(595);
  });

  it('an explicitly tapped chapter outranks a remembered position', () => {
    // Both deferred seeks are registered; the chapter's is added second and
    // therefore assigns last. A tap on chapter 7 must mean chapter 7.
    globalThis.AudioPositionsStore = { getPosition: () => ({ t: 600, d: 13414 }), setPosition() {}, clearPosition() {} };
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jeremiah', label: 'KJV', chapterNum: 7 });
    el().duration = 13414;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(1755);
  });
});

describe('audio-player — per-chapter Bible edition (Word of Promise)', () => {
  const OT = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-wop-v1/' + id + '.mp3';
  const mkParts = (book, t, n) => Array.from({ length: n }, (_v, i) => {
    const c = String(i + 1).padStart(3, '0');
    return ['wop' + t + '_' + book + '_' + c, '', 'Chapter ' + (i + 1)];
  });

  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-wop-nkjv:jonah': mkParts('jonah', 1, 4),
      'bible-wop-nkjv:micah': mkParts('micah', 1, 7),
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah'], ['micah', 'Micah']];
  });
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.BIBLE_AUDIO_BOOKS;
  });

  it('chapters are queue TRACKS with partLabels, streaming from the wop release', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-wop-nkjv', bookId: 'jonah', label: 'NKJV · The Word of Promise' });
    const s = AudioPlayer.getState();
    expect(s.queue.length).toBe(4);                        // book scope: Jonah's 4 chapters, Micah stays out
    expect(s.queue[0].url).toBe(OT('wop1_jonah_001'));
    expect(s.queue[0].partLabel).toBe('Chapter 1');
    expect(s.qi).toBe(0);
  });

  it('choosing chapter N positions the queue at that chapter track (no seek)', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-wop-nkjv', bookId: 'jonah', label: null, chapterNum: 3 });
    const s = AudioPlayer.getState();
    expect(s.queue[0].url).toBe(OT('wop1_jonah_003'));     // horizon starts AT the chapter
    expect(s.queue[0].partLabel).toBe('Chapter 3');
    expect(s.qi).toBe(0);
    expect(el().src).toBe(OT('wop1_jonah_003'));
    // next() walks to chapter 4 — the book's last, so starting it appends Micah (site order, Corbin
    // 2026-09-11); the next boundary crosses into Micah 1 instead of stopping.
    AudioPlayer.next();
    expect(AudioPlayer.getState().queue[AudioPlayer.getState().qi].url).toBe(OT('wop1_jonah_004'));
    AudioPlayer.next();
    expect(AudioPlayer.getState().status).not.toBe('idle');
    expect(AudioPlayer.getState().queue[AudioPlayer.getState().qi].url).toBe(OT('wop1_micah_001'));
  });

  it('a chapterNum past the book clamps to its last chapter', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-wop-nkjv', bookId: 'jonah', label: null, chapterNum: 99 });
    expect(AudioPlayer.getState().queue[0].url).toBe(OT('wop1_jonah_004'));
  });
});

/* The BRM KJV edition became per-chapter on 2026-08-09 (1,189 files across
   audio-brm-v1 OT / audio-brm-v2 NT, replacing the 66 whole-book tracks).
   Parity with the Word of Promise describe above is the point: playBibleBook
   branches on SHAPE, not edition id, so both editions must behave identically. */
describe('audio-player — per-chapter Bible edition (BRM KJV)', () => {
  const OT = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-brm-v1/' + id + '.mp3';
  const NT = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-brm-v2/' + id + '.mp3';
  const mkParts = (book, t, n) => Array.from({ length: n }, (_v, i) => {
    const c = String(i + 1).padStart(3, '0');
    return ['brm' + t + '_' + book + '_' + c, '', 'Chapter ' + (i + 1)];
  });

  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-brm-kjv:jonah': mkParts('jonah', 1, 4),
      'bible-brm-kjv:micah': mkParts('micah', 1, 7),
      'bible-brm-kjv:jude': mkParts('jude', 2, 1),
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah'], ['micah', 'Micah'], ['jude', 'Jude']];
  });
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.BIBLE_AUDIO_BOOKS;
  });

  it('chapters are queue TRACKS with partLabels, streaming from the brm release', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: 'KJV · Biblical Restoration Ministries' });
    const s = AudioPlayer.getState();
    expect(s.queue.length).toBe(4);                        // book scope: Jonah only
    expect(s.queue[0].url).toBe(OT('brm1_jonah_001'));
    expect(s.queue[0].partLabel).toBe('Chapter 1');
    expect(s.queue[0].title).toBe('Jonah 1');
    expect(s.qi).toBe(0);
  });

  /* A4 (owner directive 2026-08-10): a book's parts shared ONE title, so 150
     desk rows, shelf rows, bar titles and native cards all read "Psalms". */
  it('titles every chapter track by its CHAPTER, and keeps the label too', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'micah', label: null });
    const q = AudioPlayer.getState().queue;
    expect(q.map((t) => t.title)).toEqual([
      'Micah 1', 'Micah 2', 'Micah 3', 'Micah 4', 'Micah 5', 'Micah 6', 'Micah 7',
    ]);
    // partLabel is unchanged: the desk head, the jump-to-text and the read
    // credit all read the chapter THERE.
    expect(q.map((t) => t.partLabel)).toEqual([
      'Chapter 1', 'Chapter 2', 'Chapter 3', 'Chapter 4', 'Chapter 5', 'Chapter 6', 'Chapter 7',
    ]);
  });

  it('a one-chapter book still reads as the book (Jude 1, not Jude)', () => {
    // Jude's single part IS chapter 1, but its manifest row is one part long —
    // the "whole-book vs per-chapter" test is the SHAPE, so this book keeps
    // its plain title, exactly as a legacy whole-book recording does.
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jude', label: null });
    expect(AudioPlayer.getState().queue[0].title).toBe('Jude');
  });

  it('letters are untouched — a part is not a chapter', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.getState().queue.map((t) => t.title)).toEqual(['Letter A', 'Letter A']);
  });

  it('the testament digit in the asset name — not the book — picks the tag', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jude', label: null });
    expect(AudioPlayer.getState().queue[0].url).toBe(NT('brm2_jude_001'));
  });

  it('choosing chapter N positions the queue at that chapter track (no seek)', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: null, chapterNum: 3 });
    const s = AudioPlayer.getState();
    expect(s.queue[0].url).toBe(OT('brm1_jonah_003'));     // horizon starts AT the chapter
    expect(s.queue[0].partLabel).toBe('Chapter 3');
    expect(s.qi).toBe(0);
    expect(el().src).toBe(OT('brm1_jonah_003'));
    // No whole-book seek is armed any more: the chapter IS the file.
    el().duration = 300;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(0);
    // next() walks to chapter 4 — the book's last, so starting it appends Micah (site order, Corbin
    // 2026-09-11); the next boundary crosses into Micah 1 instead of stopping.
    AudioPlayer.next();
    expect(AudioPlayer.getState().queue[AudioPlayer.getState().qi].url).toBe(OT('brm1_jonah_004'));
    AudioPlayer.next();
    expect(AudioPlayer.getState().status).not.toBe('idle');
    expect(AudioPlayer.getState().queue[AudioPlayer.getState().qi].url).toBe(OT('brm1_micah_001'));
  });

  it('a chapterNum past the book clamps to its last chapter', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: null, chapterNum: 99 });
    expect(AudioPlayer.getState().queue[0].url).toBe(OT('brm1_jonah_004'));
  });

  it('per-chapter tracks DO prefetch-warm — only the legacy whole-book release is skipped', () => {
    // The skip in _warmTargets tests exactly one prefix (audio-bible-v1), so
    // this falls out of the switch rather than needing its own rule: a chapter
    // file is letter-sized, and warming it is the same start-latency win.
    Object.defineProperty(window.navigator, 'vendor', { configurable: true, value: 'Google Inc.' });   // jsdom calls itself Apple's
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: null });
    const main = FakeAudio.last;
    main.dispatchEvent(new Event('playing'));
    main.duration = 100;
    main.buffered = { length: 1, end: () => 100 };
    main.currentTime = 1;
    main.dispatchEvent(new Event('timeupdate'));
    delete window.navigator.vendor;
    const warm = FakeAudio.last;
    expect(warm).not.toBe(main);                           // a warmer WAS created
    expect(warm.src).toBe(OT('brm1_jonah_002'));
    expect(warm.played).toBe(false);
  });
});

/* R6 — the resume hazard of the whole-book → per-chapter switch. An installed
   app can hold a vot-audio-pos snapshot written by the PREVIOUS build: a
   whole-book audio-bible-v1 URL plus a clock measured against the entire book.
   Replayed verbatim against the new per-chapter queue that is a ~9,000s seek
   into a ~300s file — the element fires 'ended' at once and the place is lost. */
describe('audio-player — whole-book → per-chapter resume migration', () => {
  const LEGACY = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-bible-v1/' + id + '.mp3';
  const OT = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-brm-v1/' + id + '.mp3';
  const mkParts = (book, n) => Array.from({ length: n }, (_v, i) => {
    const c = String(i + 1).padStart(3, '0');
    return ['brm1_' + book + '_' + c, '', 'Chapter ' + (i + 1)];
  });
  /* Real BRM chapter-start offsets (the shipped BIBLE_AUDIO_CHAPTERS rows),
     so the arithmetic under test is the arithmetic that will run on device. */
  const GEN_STARTS = [0, 294, 485, 720, 939, 1114, 1326, 1527, 1716, 1955, 2149, 2350, 2531, 2686, 2891, 3067, 3211, 3477, 3781, 4126, 4309, 4562, 4784, 4959, 5560, 5802, 6093, 6530, 6738, 6988, 7313, 7793, 8057, 8226, 8475, 8684, 8973, 9244, 9481, 9663, 9835, 10270, 10592, 10915, 11201, 11435, 11700, 12013, 12272, 12672];

  /** Where the migration must land for a book-relative clock. */
  function expected(starts, saved) {
    let index = 0;
    for (let i = 0; i < starts.length; i++) {
      if (starts[i] > saved) break;
      index = i;
    }
    return { chapter: index + 1, offset: saved - starts[index] };
  }

  /** A snapshot written by the pre-switch build, then a reboot. */
  async function reboot(snapshot) {
    localStorage.setItem('vot-audio-pos', JSON.stringify(snapshot));
    await load();
    AudioPlayer.toggle();                       // first transport tap rebuilds
    await Promise.resolve(); await Promise.resolve();
    return AudioPlayer.getState();
  }

  beforeEach(() => {
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-brm-kjv:genesis': mkParts('genesis', 50),
      'bible-brm-kjv:exodus': mkParts('exodus', 40),
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['genesis', 'Genesis'], ['exodus', 'Exodus']];
    globalThis.BIBLE_AUDIO_CHAPTERS = { 'bible-brm-kjv:genesis': GEN_STARTS };
  });
  afterEach(() => {
    delete globalThis.BIBLE_AUDIO_MANIFEST;
    delete globalThis.BIBLE_AUDIO_BOOKS;
    delete globalThis.BIBLE_AUDIO_CHAPTERS;
  });

  it('maps a deep whole-book position to the right chapter track and offset inside it', async () => {
    const SAVED = 9000;
    const want = expected(GEN_STARTS, SAVED);
    expect(want.chapter).toBe(37);              // fixture sanity: 9,000s in = Genesis 37
    expect(want.offset).toBe(27);

    const s = await reboot({
      v: 2, mode: 'collection', volKey: 'bible-brm-kjv', label: 'KJV · Biblical Restoration Ministries',
      qi: 0, key: 'bible-brm-kjv:genesis', time: SAVED,
      track: { key: 'bible-brm-kjv:genesis', title: 'Genesis', sub: 'KJV · Biblical Restoration Ministries', url: LEGACY('brm-kjv_genesis'), readerCode: '' },
    });

    const pad = String(want.chapter).padStart(3, '0');
    expect(s.queue[s.qi].url).toBe(OT('brm1_genesis_' + pad));
    expect(s.queue[s.qi].partLabel).toBe('Chapter ' + want.chapter);
    expect(el().src).toBe(OT('brm1_genesis_' + pad));
    // Without the migration this is chapter 1 seeked to 9,000s — the R6 bug.
    expect(s.qi).not.toBe(0);
    el().duration = 300;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(want.offset);
    expect(el().currentTime).toBeLessThan(el().duration);
  });

  it('rebuilds ONLY the saved book and lands on the migrated chapter', async () => {
    const SAVED = 9000;
    const want = expected(GEN_STARTS, SAVED);
    // Book scope (owner 2026-08-10): even a legacy whole-Bible snapshot
    // rebuilds just the saved track's book.
    const s = await reboot({
      v: 2, mode: 'collection', volKey: 'bible-brm-kjv', label: null,
      qi: 0, key: 'bible-brm-kjv:genesis', time: SAVED,
      track: { key: 'bible-brm-kjv:genesis', title: 'Genesis', sub: null, url: LEGACY('brm-kjv_genesis'), readerCode: '' },
    });
    expect(s.queue.length).toBe(50);            // Genesis only — Exodus stays out
    expect(s.qi).toBe(want.chapter - 1);
    expect(s.queue[s.qi].key).toBe('bible-brm-kjv:genesis');
  });

  it('falls back to chapter 1 at 0 when the book has no chapter index', async () => {
    // Exodus has no BIBLE_AUDIO_CHAPTERS row here. The failure mode being
    // avoided is a deep seek into a short file, so the only safe answer is the
    // book's start — never the saved clock.
    const s = await reboot({
      v: 2, mode: 'collection', volKey: 'bible-brm-kjv', label: null,
      qi: 1, key: 'bible-brm-kjv:exodus', time: 5000,
      track: { key: 'bible-brm-kjv:exodus', title: 'Exodus', sub: null, url: LEGACY('brm-kjv_exodus'), readerCode: '' },
    });
    expect(s.queue[s.qi].url).toBe(OT('brm1_exodus_001'));
    el().duration = 300;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(0);
  });

  it('leaves a genuinely whole-book queue alone (a saved legacy recording still plays whole)', async () => {
    // A saved Listening Library track is mode 'custom': its queue holds the
    // legacy URL itself, so there is nothing to migrate and the clock is still
    // book-relative and correct. audio-bible-v1 is permanent for exactly this.
    const s = await reboot({
      v: 2, mode: 'custom', volKey: '', label: 'KJV · Biblical Restoration Ministries',
      qi: 0, key: 'bible-brm-kjv:genesis', time: 9000,
      track: { key: 'bible-brm-kjv:genesis', title: 'Genesis', sub: null, url: LEGACY('brm-kjv_genesis'), readerCode: '' },
      customQueue: [{ key: 'bible-brm-kjv:genesis', title: 'Genesis', sub: null, url: LEGACY('brm-kjv_genesis'), readerCode: '' }],
    });
    expect(s.queue[s.qi].url).toBe(LEGACY('brm-kjv_genesis'));
    el().duration = 13414;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(9000);
  });
});

describe('audio-player — section compilations resume', () => {
  it('playSection resumes a remembered position with the rewind nudge', () => {
    const url = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/sec1.mp3';
    globalThis.AudioPositionsStore = {
      getPosition: (u) => (u === url ? { t: 1200, d: 7200 } : null),
      setPosition: () => {}, clearPosition: () => {},
    };
    try {
      AudioPlayer.playSection('wtlb1', 0, 'WTLB Part One');
      expect(el().src).toBe(url);
      el().duration = 7200;
      el().dispatchEvent(new Event('loadedmetadata'));
      expect(el().currentTime).toBe(1195);   // 1200 − 5s rewind nudge
    } finally {
      delete globalThis.AudioPositionsStore;
    }
  });
});

describe('audio-player — voice switch honors its own promise (noResume)', () => {
  it('a voice switch starts the chapter at 0 even when the target voice has a remembered position', () => {
    const target = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-wop-v1/wop1_jonah_002.mp3';
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-wop-nkjv:jonah': [['wop1_jonah_001', '', 'Chapter 1'], ['wop1_jonah_002', '', 'Chapter 2']],
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
    globalThis.AudioPositionsStore = {
      getPosition: (u) => (u === target ? { t: 120, d: 240 } : null),
      setPosition: () => {}, clearPosition: () => {},
    };
    try {
      AudioPlayer.playBibleBook({ volKey: 'bible-wop-nkjv', bookId: 'jonah', chapterNum: 2, label: null, noResume: true });
      expect(el().src).toBe(target);
      el().duration = 240;
      el().dispatchEvent(new Event('loadedmetadata'));
      expect(el().currentTime).toBe(0);   // the switch RESTARTS — no mid-sentence drop
    } finally {
      delete globalThis.BIBLE_AUDIO_MANIFEST;
      delete globalThis.BIBLE_AUDIO_BOOKS;
      delete globalThis.AudioPositionsStore;
    }
  });
});

/* ── the update reload (Corbin, 2026-09-10): "land reader back exactly where they were" ──
   For a listener that is the same recording at the EXACT clock, playing again if the
   browser allows it, and one tap away if it does not. The periodic snapshot is up to
   five seconds late and whole-second; the reload event is answered with the element's
   own currentTime, and the boot after the reload tries play() before asking for a tap. */
describe('audio-player — resume across the update reload', () => {
  const REC_KEY = 'vot-audio-resume-after-update';
  const rebuildGlobals = () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
  };
  const dropGlobals = () => { delete globalThis.COL_BY_KEY; delete globalThis.colPreface; delete globalThis.colLetterArr; };
  const SNAP = { v: 2, mode: 'letter', volKey: 'vol1', label: 'Volume One', qi: 0, key: 'vol1:letter-c', time: 40,
    track: { key: 'vol1:letter-c', title: 'Letter C', sub: 'Volume One', url: URL_OF('idC'), readerCode: 'T', partLabel: null } };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  class Counting extends FakeAudio { constructor() { super(); this.playCalls = 0; } play() { this.playCalls += 1; return super.play(); } }
  class Refusing extends Counting { play() { this.playCalls += 1; this.played = true; this.paused = true; return Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })); } }
  afterEach(() => { sessionStorage.removeItem(REC_KEY); delete window.__votUpdateToastResume; });

  it('the reload event while PLAYING records the recording and the EXACT clock, and refreshes the snapshot', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    el().readyState = 4; el().duration = 60;
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 41.37;
    window.dispatchEvent(new Event('vot:before-update-reload'));
    const rec = JSON.parse(sessionStorage.getItem(REC_KEY) || 'null');
    expect(rec && rec.url).toBe(URL_OF('idC'));
    expect(rec.time, 'the element clock, not the whole-second store value').toBe(41.37);
    expect(typeof rec.at).toBe('number');
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time, 'the durable snapshot is refreshed at the same instant, exact — it stopped flooring on 2026-09-11 (a floor lost up to a second at the one moment the reader cannot tap: the close)').toBe(41.37);
  });

  it('a recording he has just asked for, not sounding yet, goes on being asked for after the reload (12-24)', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    expect(AudioPlayer.getState().status).toBe('loading');
    window.dispatchEvent(new Event('vot:before-update-reload'));
    expect(JSON.parse(sessionStorage.getItem(REC_KEY) || 'null')).toMatchObject({ url: URL_OF('idC'), time: 0 });
  });

  it('the reload event while idle or paused leaves NO record — a stale flag must not impersonate the reader\'s choice', () => {
    sessionStorage.setItem(REC_KEY, JSON.stringify({ url: URL_OF('idC'), time: 5, at: Date.now() }));
    window.dispatchEvent(new Event('vot:before-update-reload'));
    expect(sessionStorage.getItem(REC_KEY)).toBeNull();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    el().dispatchEvent(new Event('playing'));
    AudioPlayer.toggle();                                  // paused by the reader
    window.dispatchEvent(new Event('vot:before-update-reload'));
    expect(sessionStorage.getItem(REC_KEY)).toBeNull();
  });

  it('boot with the record rebuilds the bar, seeks to the EXACT clock and tries play() — no tap asked for', async () => {
    globalThis.Audio = Counting;
    const offer = vi.fn(); window.__votUpdateToastResume = offer;
    localStorage.setItem('vot-audio-pos', JSON.stringify(SNAP));
    sessionStorage.setItem(REC_KEY, JSON.stringify({ url: URL_OF('idC'), time: 41.37, at: Date.now() }));
    await load(); rebuildGlobals();
    try {
      await tick(); await tick();
      expect(sessionStorage.getItem(REC_KEY), 'consumed on boot, never replayed').toBeNull();
      expect(el() && el().playCalls, 'play() was tried without a gesture').toBe(1);
      el().readyState = 1; el().duration = 60; el().dispatchEvent(new Event('loadedmetadata'));
      expect(el().currentTime).toBe(41.37);
      expect(AudioPlayer.getState().queue[AudioPlayer.getState().qi].url).toBe(URL_OF('idC'));
      expect(offer).not.toHaveBeenCalled();
    } finally { dropGlobals(); }
  });

  /* An update comes in at nine in the evening, half an hour of sleep timer to go: the letters went on after the reload and
     the timer was gone, so they read all night (12-23). */
  it.each([
    ['a sleep timer', () => AudioPlayer.setSleepTimer(30), { sleepMinutes: 30 }],
    ['"when this recording ends"', () => AudioPlayer.setSleepAtTrackEnd(), { sleepAtTrackEnd: true, sleepEndsAt: 0 }],
    ['"end of the queue"', () => AudioPlayer.setSleepAtQueueEnd(), { sleepAtQueueEnd: true, sleepEndsAt: 0 }],
  ])('%s goes over the reload', async (_name, arm, want) => {
    globalThis.Audio = Counting;
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    el().readyState = 4; el().duration = 60;
    el().dispatchEvent(new Event('playing'));
    arm();
    const ends = AudioPlayer.getState().sleepEndsAt;
    window.dispatchEvent(new Event('vot:before-update-reload'));
    const at = Date.now();
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => at + 5000);
    await load(); rebuildGlobals();
    try {
      await tick(); await tick();
      expect(el().playCalls).toBe(1);
      expect(AudioPlayer.getState()).toMatchObject(want);
      expect(AudioPlayer.getState().sleepEndsAt, 'the same minute as before, not half an hour from now').toBe(ends);
    } finally { clock.mockRestore(); dropGlobals(); }
  });

  it('a play() the browser refuses (NotAllowedError) parks the bar PAUSED and offers ONE tap through the update toast; the tap plays', async () => {
    globalThis.Audio = Refusing;
    const offer = vi.fn(); window.__votUpdateToastResume = offer;
    localStorage.setItem('vot-audio-pos', JSON.stringify(SNAP));
    sessionStorage.setItem(REC_KEY, JSON.stringify({ url: URL_OF('idC'), time: 41.37, at: Date.now() }));
    await load(); rebuildGlobals();
    try {
      await tick(); await tick(); await tick();
      expect(offer).toHaveBeenCalledTimes(1);
      expect(typeof offer.mock.calls[0][0]).toBe('function');
      expect(AudioPlayer.getState().status, 'not stuck in loading: the bar shows Play').toBe('paused');
      expect(el().playCalls).toBe(1);
      offer.mock.calls[0][0]();                           // the reader taps the toast
      await tick();
      expect(el().playCalls, 'the tap is a play command at the same clock').toBe(2);
    } finally { dropGlobals(); }
  });

  it('a refused play() parks the bar at the RESUME clock, not at zero: the bar shows it and the snapshot keeps it', async () => {
    /* Measured under --autoplay-policy=user-gesture-required (tools/e2e-update-reload.mjs, r5):
       "the player came back paused at 0 s, not at the 41.009193 s the event wrote". _start() zeroes
       the clock, the seek waits for metadata a refused play() never loads, and the refusal's own
       _persist() wrote that 0 into vot-audio-pos over the reader's place. Close the app before the
       tap and the place is gone. The intent of the seek IS the clock (seek() already says so:
       "state still reflects intent"), so the deferred seek records it the moment it is armed. */
    globalThis.Audio = Refusing;
    const offer = vi.fn(); window.__votUpdateToastResume = offer;
    localStorage.setItem('vot-audio-pos', JSON.stringify(SNAP));
    sessionStorage.setItem(REC_KEY, JSON.stringify({ url: URL_OF('idC'), time: 41.37, at: Date.now() }));
    await load(); rebuildGlobals();
    try {
      await tick(); await tick(); await tick();
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(AudioPlayer.getState().time, 'the bar shows the clock the reader was at, not 0:00').toBe(41.37);
      expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time, 'the boot snapshot keeps the place, exact — the refusal must not persist 0 over it').toBe(41.37);
      // The tap then lands the seek at that clock: the deferred seek is still armed for this element.
      offer.mock.calls[0][0]();
      await tick();
      el().readyState = 1; el().duration = 60; el().dispatchEvent(new Event('loadedmetadata'));
      expect(el().currentTime).toBe(41.37);
    } finally { dropGlobals(); }
  });

  it('getPreciseTime() reads the intended clock BEFORE metadata, and the element\'s live clock after it', async () => {
    /* The read-along's frame loop pulls getPreciseTime() up to once per frame, and the
       loop is live from `loading` on. Between a restored start and `loadedmetadata`
       the element has no position — its currentTime reads 0 — while the seek's intent
       is already the clock (_seekOnMetadata records it). An element with nothing
       loaded is a null wearing a number: the frame loop would paint the first
       sentence and could follow it to the top of the letter for the length of the
       metadata gap. Six 4 s traces did not catch it (walk r5-r7); a class is closed
       here, not a measurement answered. After metadata the ELEMENT is the clock again:
       the store only moves on whole seconds and the wash lands on syllables. */
    globalThis.Audio = Counting;
    localStorage.setItem('vot-audio-pos', JSON.stringify(SNAP));
    sessionStorage.setItem(REC_KEY, JSON.stringify({ url: URL_OF('idC'), time: 41.37, at: Date.now() }));
    await load(); rebuildGlobals();
    try {
      await tick(); await tick();
      expect(el() && el().readyState, 'precondition: the element exists and has no metadata yet').toBe(0);
      expect(el().currentTime, 'precondition: the element has no position yet').toBe(0);
      expect(AudioPlayer.getState().time, 'the store carries the intent').toBe(41.37);
      expect(AudioPlayer.getPreciseTime(), 'before metadata the intended clock, not the empty element\'s 0').toBe(41.37);
      el().readyState = 1; el().duration = 60; el().dispatchEvent(new Event('loadedmetadata'));
      expect(el().currentTime).toBe(41.37);
      el().readyState = 4; el().currentTime = 43.2;             // playing on: the element is ahead of the store's whole seconds
      expect(AudioPlayer.getPreciseTime(), 'after metadata the element\'s live clock, never the store').toBe(43.2);
      expect(AudioPlayer.getState().time, 'control: the store has not moved — the two differ, so the read above chose').toBe(41.37);
    } finally { dropGlobals(); }
  });

  it('a pagehide while PLAYING (the tab closed, the app destroyed — no reload event) writes the EXACT clock to the snapshot', () => {
    /* audio-clock-close-gap-1: the Verifier read the restored bar ~14 s behind after a browser
       close. A closed tab is not an update — nothing fires vot:before-update-reload — and the
       periodic snapshot is up to ~5 s late. pagehide is the last event a document gets (tab
       close, navigation away, the WebView's destroy), with the element still live; the phone's
       background (visibilitychange → hidden) is one more point, not the last: audio keeps
       playing there and the periodic writer keeps running. */
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    el().readyState = 4; el().duration = 60;
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 41.37;
    window.dispatchEvent(new Event('pagehide'));
    const s = JSON.parse(localStorage.getItem('vot-audio-pos') || 'null');
    expect(s && s.key).toBe('vol1:letter-c');
    expect(s.time, 'the element clock, exact — the reader cannot tap through a close').toBe(41.37);
    expect(sessionStorage.getItem(REC_KEY), 'a close is not an update: no resume record, so the next boot attempts no play()').toBeNull();
    el().currentTime = 44.02;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try { document.dispatchEvent(new Event('visibilitychange')); } finally { delete /** @type {any} */ (document).visibilityState; }
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time, 'hidden while playing: the clock at that moment').toBe(44.02);
  });

  it('a pagehide while PAUSED or idle leaves the snapshot as the pause wrote it — a stopped clock is not re-read from a live element', () => {
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem('vot-audio-pos'), 'idle: nothing to write').toBeNull();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    el().readyState = 4; el().duration = 60;
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 41.37;
    el().dispatchEvent(new Event('timeupdate'));           // the store saw 41.37
    AudioPlayer.toggle();                                  // paused by the reader: the pause wrote 41.37
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time).toBe(41.37);
    el().currentTime = 50;                                 // a stray element value while paused
    window.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time, 'paused: the pause\'s clock stands').toBe(41.37);
  });

  it('the boot restore keeps the snapshot\'s EXACT clock — the reader floored too, and a floor on read undoes the flush', async () => {
    localStorage.setItem('vot-audio-pos', JSON.stringify({ ...SNAP, time: 41.37 }));
    await load(); rebuildGlobals();
    try {
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(AudioPlayer.getState().time, 'the bar shows the clock the close wrote, not its floor').toBe(41.37);
      expect(AudioPlayer.getPreciseTime(), 'the read-along reads the same clock before any element exists').toBe(41.37);
    } finally { dropGlobals(); }
  });

  /* THE DURABLE SNAPSHOT (w-audio-kill-cadence). A kill fires no event, and localStorage does not
     survive one: measured 2026-09-11 (probe-kill-durability.mjs), under an abrupt kill of the whole
     browser process tree LS came back at its FIRST commit — Chromium commits it 5 s after the
     first write and then at most ~60 times an hour — while IndexedDB came back with the last
     write, every time. The walk's kill arm then lost the snapshot ENTIRELY (the bar came back
     idle), so the durable record is the whole snapshot, not a clock beside it: the same object
     _persist() writes to LS, put to IDB (meta/audio-snapshot) at every snapshot write and every
     whole second while playing. LS keeps the synchronous first paint and older data; at boot the
     IDB record wins unless the LS copy is newer. IDBAdapter is bundle-b, reached through the
     globalThis bridge like the positions store; absent, the writes are silent no-ops. */
  const fakeIdb = (rec) => { const idb = { put: vi.fn(async () => {}), get: vi.fn(async () => rec), delete: vi.fn(async () => {}) }; globalThis.IDBAdapter = idb; return idb; };
  const snapPuts = (idb) => idb.put.mock.calls.filter((c) => c[0] === 'meta' && c[1] === 'audio-snapshot').map((c) => c[2]);

  it('every whole second while PLAYING the durable snapshot is put to IDB (meta/audio-snapshot) with the exact clock and the identity; the pause writes it once more', async () => {
    const idb = fakeIdb(null);
    try {
      await load(); rebuildGlobals();
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
      el().readyState = 4; el().duration = 60;
      el().dispatchEvent(new Event('playing'));
      const tick = (t) => { el().currentTime = t; el().dispatchEvent(new Event('timeupdate')); };
      idb.put.mockClear();
      tick(41.2); tick(41.45); tick(41.7);            // one whole second: one write
      expect(snapPuts(idb).length, 'one write per whole second, not per timeupdate').toBe(1);
      expect(snapPuts(idb)[0]).toMatchObject({ v: 2, mode: 'collection', volKey: 'vol1', key: 'vol1:letter-c', time: 41.2, track: { url: URL_OF('idC') } });   // playLetter queues the letter inside its collection
      expect(typeof snapPuts(idb)[0].at, 'stamped, so the boot can tell which copy is newer').toBe('number');
      tick(42.05); tick(43.1); tick(44.02);
      expect(snapPuts(idb).map((r) => r.time)).toEqual([41.2, 42.05, 43.1, 44.02]);
      AudioPlayer.toggle();                            // paused: the pause's own snapshot carries the clock once more, to both channels;
      const n = snapPuts(idb).length;                  // the cadence then stops with the event itself (a paused element fires no timeupdate)
      expect(snapPuts(idb)[n - 1].time).toBe(44.02);
      expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time, 'the LS copy is the same record').toBe(44.02);
    } finally { dropGlobals(); delete globalThis.IDBAdapter; }
  });

  it('the boot takes the durable snapshot over the LS copy: a newer clock for the same recording, and the whole identity when LS lost it', async () => {
    localStorage.setItem('vot-audio-pos', JSON.stringify({ ...SNAP, time: 40 }));   // the last LS commit that survived (no stamp: an older build's)
    fakeIdb({ ...SNAP, time: 55.25, at: Date.now() });
    try {
      await load(); rebuildGlobals();
      await tick(); await tick();
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(AudioPlayer.getState().time, 'the bar shows the durable clock, not the stale LS copy').toBe(55.25);
      expect(AudioPlayer.getPreciseTime()).toBe(55.25);
    } finally { dropGlobals(); delete globalThis.IDBAdapter; }
    localStorage.removeItem('vot-audio-pos');                                       // the kill took the LS copy with it (measured: arm D came back idle)
    fakeIdb({ ...SNAP, key: 'vol1:letter-z', time: 12.5, at: Date.now(), track: { ...SNAP.track, key: 'vol1:letter-z', title: 'Letter Z', url: URL_OF('idZ') } });
    try {
      await load(); rebuildGlobals();
      await tick(); await tick();   // the IDB read is a microtask away; with a fake it has already landed
      expect(AudioPlayer.getState().status, 'the bar is back from IDB alone').toBe('paused');
      expect(AudioPlayer.getState().queue[0] && AudioPlayer.getState().queue[0].url).toBe(URL_OF('idZ'));
      expect(AudioPlayer.getState().time).toBe(12.5);
    } finally { dropGlobals(); delete globalThis.IDBAdapter; }
    localStorage.setItem('vot-audio-pos', JSON.stringify({ ...SNAP, time: 40, at: Date.now() }));   // LS stamped NEWER than IDB: only an older build's data can do that
    fakeIdb({ ...SNAP, time: 55.25, at: Date.now() - 600000 });
    try {
      await load(); rebuildGlobals();
      await tick(); await tick();
      expect(AudioPlayer.getState().time, 'the newer copy stands, whichever channel holds it').toBe(40);
    } finally { dropGlobals(); delete globalThis.IDBAdapter; }
  });

  it('the update reload\'s own record outranks the durable snapshot, and stop() clears it with the LS copy', async () => {
    globalThis.Audio = Counting;
    localStorage.setItem('vot-audio-pos', JSON.stringify(SNAP));
    sessionStorage.setItem(REC_KEY, JSON.stringify({ url: URL_OF('idC'), time: 41.37, at: Date.now() }));
    const idb = fakeIdb({ ...SNAP, time: 39.5, at: Date.now() - 4000 });
    try {
      await load(); rebuildGlobals();
      await tick(); await tick(); await tick();
      expect(AudioPlayer.getState().time, 'the reload record is exact and newer by construction').toBe(41.37);
      AudioPlayer.stop();
      expect(idb.delete.mock.calls.some((c) => c[0] === 'meta' && c[1] === 'audio-snapshot'), 'stop() forgets the durable copy with the LS one').toBe(true);
      expect(localStorage.getItem('vot-audio-pos')).toBeNull();
    } finally { dropGlobals(); delete globalThis.IDBAdapter; }
  });

  it('a record for ANOTHER recording, or older than two minutes, is dropped without a play attempt', async () => {
    globalThis.Audio = Counting;
    localStorage.setItem('vot-audio-pos', JSON.stringify(SNAP));
    sessionStorage.setItem(REC_KEY, JSON.stringify({ url: URL_OF('idA1'), time: 41.37, at: Date.now() }));
    await load(); rebuildGlobals();
    try {
      await tick(); await tick();
      expect(sessionStorage.getItem(REC_KEY)).toBeNull();
      expect(el() ? el().playCalls : 0).toBe(0);
      expect(AudioPlayer.getState().status).toBe('paused');   // the ordinary restored bar
    } finally { dropGlobals(); }
    sessionStorage.setItem(REC_KEY, JSON.stringify({ url: URL_OF('idC'), time: 41.37, at: Date.now() - 3 * 60 * 1000 }));
    await load(); rebuildGlobals();
    try {
      await tick(); await tick();
      expect(sessionStorage.getItem(REC_KEY)).toBeNull();
      expect(el() ? el().playCalls : 0).toBe(0);
    } finally { dropGlobals(); }
  });
});

describe('audio-player — the boot resume retries ONCE past the activation race (update-resume-activation-race-1)', () => {
  /* Measured by the Verifier on 95's tree (verifier-launch-gates/autoplay-after-reload.mjs, 2026-09-11):
     after an update reload that followed a trusted tap, the reloaded document inherits the reader's
     STICKY activation at once (navigator.userActivation.hasBeenActive) but its TRANSIENT activation
     arrives ~90–175 ms after document start, and the restore's play() lands before it on a fast boot
     (NotAllowedError — 11 of 11 local arms parked with the LISTEN toast) and after it on a heavier one
     (3 of 4 live arms resumed by themselves). play() held to +166 ms: REFUSED; to +443 ms: ALLOWED.
     So: when the boot play() is refused and hasBeenActive is true — the reader DID tap this origin
     and the reload kept the bit — retry exactly once ~300 ms later; a second refusal takes today's
     path (paused at the exact clock, "Tap to continue listening.", one tap resumes). An absent
     userActivation API is not "true": no retry. Nothing starts audio twice; the clock never moves. */
  const REC_KEY = 'vot-audio-resume-after-update';
  const RETRY_MS = 300;
  const rebuildGlobals = () => {
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => ITEMS[0];
    globalThis.colLetterArr = () => ITEMS.slice(1);
  };
  const dropGlobals = () => { delete globalThis.COL_BY_KEY; delete globalThis.colPreface; delete globalThis.colLetterArr; };
  const SNAP = { v: 2, mode: 'letter', volKey: 'vol1', label: 'Volume One', qi: 0, key: 'vol1:letter-c', time: 40,
    track: { key: 'vol1:letter-c', title: 'Letter C', sub: 'Volume One', url: URL_OF('idC'), readerCode: 'T', partLabel: null } };
  const refusal = () => Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
  /** Refuses the first `refuse` play() calls, allows the rest; counts every call. */
  class RefusingN extends FakeAudio {
    constructor() { super(); this.playCalls = 0; }
    play() {
      this.playCalls += 1;
      if (this.playCalls <= RefusingN.refuse) { this.paused = true; return Promise.reject(refusal()); }
      this.played = true; this.paused = false; return Promise.resolve();
    }
  }
  RefusingN.refuse = 1;
  const activation = (hasBeenActive) => Object.defineProperty(window.navigator, 'userActivation', { configurable: true, get: () => ({ hasBeenActive, isActive: false }) });
  const advance = (ms) => vi.advanceTimersByTimeAsync(ms);
  let offer;
  /** Boot the module with the record armed, under fake timers (the retry is a timer). */
  const bootWithRecord = async () => {
    globalThis.Audio = RefusingN;
    offer = vi.fn(); window.__votUpdateToastResume = offer;
    localStorage.setItem('vot-audio-pos', JSON.stringify(SNAP));
    sessionStorage.setItem(REC_KEY, JSON.stringify({ url: URL_OF('idC'), time: 41.37, at: Date.now() }));
    vi.useFakeTimers();
    await load(); rebuildGlobals();
    await advance(5);                                   // the restored queue rebuilds and _start() runs play()
  };
  afterEach(() => {
    vi.useRealTimers();
    dropGlobals();
    sessionStorage.removeItem(REC_KEY);
    delete window.__votUpdateToastResume;
    delete /** @type {any} */ (window.navigator).userActivation;
    RefusingN.refuse = 1;
  });

  it('refused with hasBeenActive true: ONE retry about 300 ms later plays; no toast offer', async () => {
    activation(true);
    RefusingN.refuse = 1;
    await bootWithRecord();
    expect(el().playCalls, 'the boot play() was tried').toBe(1);
    expect(AudioPlayer.getState().status, 'refused: the bar shows Play meanwhile').toBe('paused');
    expect(offer, 'no offer yet — the retry is owed first').not.toHaveBeenCalled();
    await advance(RETRY_MS - 20);
    expect(el().playCalls, 'not before ~300 ms').toBe(1);
    await advance(40);
    expect(el().playCalls, 'exactly one retry').toBe(2);
    el().dispatchEvent(new Event('playing'));
    expect(AudioPlayer.getState().status).toBe('playing');
    expect(offer, 'the retry was allowed: no toast offer').not.toHaveBeenCalled();
    await advance(10000);
    expect(el().playCalls, 'nothing starts audio a third time').toBe(2);
  });

  it('refused with hasBeenActive false: no retry; today\'s path (the offer, one play() only)', async () => {
    activation(false);
    RefusingN.refuse = 99;
    await bootWithRecord();
    expect(el().playCalls).toBe(1);
    expect(offer).toHaveBeenCalledTimes(1);
    await advance(10000);
    expect(el().playCalls, 'no retry without the sticky bit').toBe(1);
    expect(offer).toHaveBeenCalledTimes(1);
  });

  it('no userActivation API at all (jsdom, older WebViews): absent is not true — no retry', async () => {
    delete /** @type {any} */ (window.navigator).userActivation;
    RefusingN.refuse = 99;
    await bootWithRecord();
    expect(el().playCalls).toBe(1);
    expect(offer).toHaveBeenCalledTimes(1);
    await advance(10000);
    expect(el().playCalls).toBe(1);
  });

  it('refused twice: the toast offer after the second refusal, no third try, the clock untouched', async () => {
    activation(true);
    RefusingN.refuse = 99;
    await bootWithRecord();
    expect(el().playCalls).toBe(1);
    expect(offer).not.toHaveBeenCalled();
    await advance(RETRY_MS + 20);
    expect(el().playCalls, 'the one retry').toBe(2);
    expect(offer, 'refused again: the offer, once').toHaveBeenCalledTimes(1);
    expect(AudioPlayer.getState().status).toBe('paused');
    expect(AudioPlayer.getState().time, 'the bar still shows the resume clock').toBe(41.37);
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time, 'the snapshot still holds it — a second refusal must not persist 0 over it either').toBe(41.37);
    await advance(10000);
    expect(el().playCalls, 'no third try').toBe(2);
    expect(offer).toHaveBeenCalledTimes(1);
    offer.mock.calls[0][0]();                           // the reader taps the toast
    await advance(5);
    expect(el().playCalls, 'the tap is the next play command').toBe(3);
  });

  it('the reader taps Play inside the retry window: the retry stands down — audio is never asked to start twice', async () => {
    activation(true);
    RefusingN.refuse = 1;
    await bootWithRecord();
    expect(el().playCalls).toBe(1);
    await advance(100);
    AudioPlayer.toggle();                               // the reader's own tap on the bar, 100 ms in
    expect(el().playCalls).toBe(2);
    await advance(RETRY_MS + 100);
    expect(el().playCalls, 'the timer fired and did nothing: the element was already asked to play').toBe(2);
    expect(offer).not.toHaveBeenCalled();
  });
});

/* The two-asset fixture the align lane ships for this shape (tools/fixtures/audio-sync-sections.fixture.js,
   d-wtlb-sections 49d12d65) — inlined so this suite is green on this branch alone. Asset 1 = Part 1: three
   letters, first row 4.2 s (intro silence), the intro's first row the Format-B sentinel. Asset 2 = Section 1:
   wtlb2:i-am-the-lord-s is ABSENT between two present letters; the last letter has ONE row to the file's end. */
const SECTIONS_FIXTURE = {
  '1U0xmOIDAo6Q99aZMeKh-3CYVDninq62g': {
    'wtlb1:introduction': [[4.2, 0, -1, -1, 0], [5.31, 0, 30, 50, 0], [6.97, 0, 58, 91, 0], [12.66, 0, 99, 131, 0]],
    'wtlb1:come-love-awaits-you': [[61.0, 0, 0, 54, 0], [66.16, 1, 0, 40, 0], [69.32, 1, 42, 82, 0], [72.5, 2, 0, 33, 0]],
    'wtlb1:crowning-glory': [[118.5, 0, 0, 40, 0], [121.7, 1, 0, 50, 0], [125.34, 1, 52, 90, 0]],
  },
  '1xFRVnuKEBAjhk3ccHkl6nWkJFv7zo7rL': {
    'wtlb2:introduction': [[3.0, 0, 2, 18, 0], [4.51, 0, 24, 32, 0], [5.66, 1, 1, 21, 0]],
    'wtlb2:the-bridegroom-approaches': [[90.0, 0, -1, -1, 0], [94.34, 0, 35, 197, 0], [106.0, 0, 198, 222, 0]],
    'wtlb2:the-only-way': [[150.25, 0, 0, 40, 0]],
  },
};
const SECTIONS_MANIFEST = {
  wtlb1: [['Part 1 · Intro–19', '1U0xmOIDAo6Q99aZMeKh-3CYVDninq62g', 'V'], ['Part 2 · 20–39', '1LTCwtvaNo8aqhyYBltky8cwfmVFe46su', 'V']],
  wtlb2: [['Section 1 · Intro–28', '1xFRVnuKEBAjhk3ccHkl6nWkJFv7zo7rL', 'V']],
};

/* THE WTLB COMPILATIONS READ MANY LETTERS FROM ONE FILE (2026-09-20). A section
   track keeps key null (one file, one resume position); the letter being read is
   a function of (asset, clock) — AUDIO_SYNC_SECTIONS[assetId] in playback order,
   letter i current while rows_i[0][0] <= t < rows_{i+1}[0][0]. The player answers
   it once, here, for the read-along, the follower, the desk and the shelf. */
describe('audio-player — sectionLetterKeyAt / sectionOpeningKey (WTLB compilations)', () => {
  const PART1 = () => ({ key: null, title: 'Part 1 · Intro–19', sub: 'Words To Live By: Part One', url: URL_OF('1U0xmOIDAo6Q99aZMeKh-3CYVDninq62g'), readerCode: 'V', partLabel: null });
  const SEC1 = () => ({ key: null, title: 'Section 1 · Intro–28', sub: 'Words To Live By: Part Two', url: URL_OF('1xFRVnuKEBAjhk3ccHkl6nWkJFv7zo7rL'), readerCode: 'V', partLabel: null });
  beforeEach(() => { globalThis.AUDIO_SECTIONS = SECTIONS_MANIFEST; globalThis.AUDIO_SYNC_SECTIONS = SECTIONS_FIXTURE; });
  afterEach(() => { delete globalThis.AUDIO_SECTIONS; delete globalThis.AUDIO_SYNC_SECTIONS; });

  it('answers the letter under the clock, nothing before the first row, the last letter to the end of the file', () => {
    expect(AudioPlayer.sectionLetterKeyAt(PART1(), 2)).toBe(null);                          // intro silence
    expect(AudioPlayer.sectionLetterKeyAt(PART1(), 4.2)).toBe('wtlb1:introduction');
    expect(AudioPlayer.sectionLetterKeyAt(PART1(), 60.99)).toBe('wtlb1:introduction');
    expect(AudioPlayer.sectionLetterKeyAt(PART1(), 61)).toBe('wtlb1:come-love-awaits-you');
    expect(AudioPlayer.sectionLetterKeyAt(PART1(), 5000)).toBe('wtlb1:crowning-glory');     // runs to the end
  });

  it('an absent letter is skipped by construction: Section 1 goes introduction -> the-bridegroom-approaches', () => {
    expect(AudioPlayer.sectionLetterKeyAt(SEC1(), 40)).toBe('wtlb2:introduction');
    expect(AudioPlayer.sectionLetterKeyAt(SEC1(), 90)).toBe('wtlb2:the-bridegroom-approaches');
    expect(AudioPlayer.sectionLetterKeyAt(SEC1(), 150.25)).toBe('wtlb2:the-only-way');
  });

  it('is null for a keyed track, for a section the table lacks, and before the table lands', () => {
    expect(AudioPlayer.sectionLetterKeyAt({ key: 'vol1:letter-a', url: URL_OF('idA1') }, 100)).toBe(null);
    expect(AudioPlayer.sectionLetterKeyAt({ key: null, url: URL_OF('1LTCwtvaNo8aqhyYBltky8cwfmVFe46su') }, 100)).toBe(null);   // Part 2: not timed yet
    delete globalThis.AUDIO_SYNC_SECTIONS;
    expect(AudioPlayer.sectionLetterKeyAt(PART1(), 100)).toBe(null);
  });

  it('the opening letter (for "Open the reading" during the intro silence) is the first key', () => {
    expect(AudioPlayer.sectionOpeningKey(PART1())).toBe('wtlb1:introduction');
    expect(AudioPlayer.sectionOpeningKey({ key: 'vol1:letter-a', url: URL_OF('idA1') })).toBe(null);
  });
});

/* sf1 (hub 2026-09-24 22:14): screen-off playback on Android 17. At a recording's end the spec fires 'pause' (ended
   already true) and then 'ended'; filing that pause as the listener's told native "not playing" at every seam, the
   service left the foreground and, with the screen off, could not come back, so Android 17 muted the next chapter
   while its clock ran (dumpsys audio: 'AudioHardening background playback muted'). Digest:
   $REPORTS/phone-audio-and-growth-2026-09-24/DIGEST.md, section 1, A1-A4. */
describe('audio-player — screen-off playback: the seam, the re-arm, the honest pause (sf1)', () => {
  function setVisibility(v) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  }
  afterEach(() => { delete document.visibilityState; });

  /** The spec's end of a recording: paused turns true, 'pause' fires with ended already true, then 'ended'. */
  function endOfRecording() {
    el().paused = true;
    el().ended = true;
    el().dispatchEvent(new Event('pause'));
    el().dispatchEvent(new Event('ended'));
    el().ended = false;   // the next src assignment resets it on a real element
  }

  it('a recording ending is a seam, not a pause: native never hears playing=false between tracks (A1)', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('playing'));
    bridge.setAudioNowPlaying.mockClear();
    bridge.setAudioActive.mockClear();
    endOfRecording();
    expect(el().src).toBe(URL_OF('idA2'));
    expect(bridge.setAudioNowPlaying.mock.calls.map((c) => c[2])).not.toContain(false);
    expect(bridge.setAudioActive).not.toHaveBeenCalledWith(false);
    expect(AudioPlayer.getState().status).not.toBe('paused');
  });

  it('the end of the queue still stops, and a sleep set for the end of the recording still pauses (A1)', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });   // one part
    el().dispatchEvent(new Event('playing'));
    AudioPlayer.setSleepAtTrackEnd(true);
    endOfRecording();
    expect(AudioPlayer.getState().status).toBe('paused');
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toMatch(/The sleep timer stopped the sound/);
    AudioPlayer.toggle();
    el().dispatchEvent(new Event('playing'));
    endOfRecording();
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(bridge.setAudioActive).toHaveBeenLastCalledWith(false);
  });

  it('with the screen off, a refused playback service pauses the recording instead of playing it muted (A4)', async () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('playing'));
    setVisibility('hidden');
    bridge.setAudioActive.mockReturnValue(false);   // Android refused the foreground service from the background
    endOfRecording();                                // part 2 starts: the keep-alive rises, and is refused
    await new Promise((r) => setTimeout(r, 0));
    const s = AudioPlayer.getState();
    expect(s.queue[s.qi].url).toBe(URL_OF('idA2'));
    expect(s.status).toBe('paused');
    expect(el().paused).toBe(true);
    // Nothing was heard, so nothing is filed as heard: part 2 keeps its place at 0.
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time).toBe(0);
    // Back on screen, the listener is told why it stopped; Play goes on from there.
    expect(document.getElementById(AUDIO_TOAST_ID)).toBe(null);
    bridge.setAudioActive.mockReturnValue(true);
    setVisibility('visible');
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toMatch(/stopped the sound while the screen was off/);
  });

  it('a refusal with the app on screen changes nothing (A4)', async () => {
    setVisibility('visible');
    bridge.setAudioActive.mockReturnValue(false);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('playing'));
    await new Promise((r) => setTimeout(r, 0));
    expect(AudioPlayer.getState().status).toBe('playing');
    expect(el().paused).toBe(false);
  });

  it('native reporting the service lost while hidden pauses honestly too, and is no toggle on screen (A4)', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('playing'));
    setVisibility('visible');
    window.__votMediaCommand('refused', 0);   // on screen nothing is muted: not a pause, and never a toggle
    expect(AudioPlayer.getState().status).toBe('playing');
    setVisibility('hidden');
    window.__votMediaCommand('refused', 0);
    expect(AudioPlayer.getState().status).toBe('paused');
    expect(el().paused).toBe(true);
    window.__votMediaCommand('refused', 0);   // paused already: it stays paused
    expect(AudioPlayer.getState().status).toBe('paused');
    setVisibility('visible');
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toMatch(/stopped the sound while the screen was off/);
  });

  it('coming back on screen while playing raises the keep-alive again (A3)', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    el().dispatchEvent(new Event('playing'));
    setVisibility('hidden');
    bridge.setAudioActive.mockClear();
    setVisibility('visible');
    expect(bridge.setAudioActive).toHaveBeenCalledWith(true);
  });
});

/* RC.1 + U04.2 (UX sweep re-check 2026-10-22): a step onto a recording that cannot load must not kill the one playing.
   Really offline, Next and Previous are refused before the queue moves when nothing that way is on the phone (RC.1).
   With the phone online but every request failing (a dead zone), a switch that dies at the network before it ever
   sounds puts back what was playing, at its place, and waits for the connection there (U04.2, 12-22). */
describe('audio-player — a failed step keeps what was playing (RC.1, U04.2)', () => {
  async function downloaded(ids) {
    bridge.offlineAudioState = () => JSON.stringify({ items: ids.map((id) => ({ url: URL_OF(id), key: '', title: '', bytes: 1, savedAt: 1 })), totalBytes: ids.length, freeBytes: 1e9, active: null, queued: [] });
    const { OfflineAudio } = await import('./offline-audio.js');
    OfflineAudio.refresh();
  }
  const toast = () => { const t = document.getElementById(AUDIO_TOAST_ID); return t ? t.textContent : null; };
  /** The recording sounds and its clock reaches `at`. */
  const sounding = (at) => { el().currentTime = at; el().dispatchEvent(new Event('playing')); el().dispatchEvent(new Event('timeupdate')); };
  const here = () => { const s = AudioPlayer.getState(); return s.queue[s.qi] ? s.queue[s.qi].url : null; };

  it('offline, Next with nothing ahead on the phone is refused: the one playing from its buffer plays on (RC.1)', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    sounding(45);
    setOnline(false);
    AudioPlayer.next();
    expect(here()).toBe(URL_OF('idPreface'));
    expect(AudioPlayer.getState().status).toBe('playing');
    expect(el().src).toBe(URL_OF('idPreface'));
    expect(el().paused).toBe(false);
    expect(toast()).toBe('You’re offline, and the next recording isn’t on this phone.');
  });

  it('offline, Next still reaches a recording further on that IS on the phone', async () => {
    await downloaded(['idC']);
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    sounding(45);
    setOnline(false);
    AudioPlayer.next();
    expect(here()).toBe(URL_OF('idC'));
  });

  it('offline, Next onto a part not on the phone keeps the part playing, and files no clock under the other (RC.1, M1)', async () => {
    await downloaded(['idA1']);
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
    sounding(36);
    setOnline(false);
    AudioPlayer.next();   // part 2 is not on the phone, and nothing after it is
    expect(here()).toBe(URL_OF('idA1'));
    expect(el().paused).toBe(false);
    el().currentTime = 41;
    el().dispatchEvent(new Event('timeupdate'));
    const snap = JSON.parse(localStorage.getItem('vot-audio-pos'));
    expect(snap.track.url).toBe(URL_OF('idA1'));
  });

  it('offline, Previous onto a recording not on the phone is refused the same way (RC.1)', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    AudioPlayer.next();
    expect(here()).toBe(URL_OF('idA1'));
    sounding(1);
    setOnline(false);
    AudioPlayer.prev();
    expect(here()).toBe(URL_OF('idA1'));
    expect(AudioPlayer.getState().status).toBe('playing');
    expect(toast()).toBe('You’re offline, and the one before isn’t on this phone.');
  });

  it('a dead zone: a new queue that dies at the network before it sounds puts back what was playing (U04.2)', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' }, collectionLabel: 'Volume One' });
    sounding(109);
    AudioPlayer.playLetter({ volKey: 'vol2', letter: { id: 'solo', title: 'Solo' }, collectionLabel: 'Volume Two' });
    expect(here()).toBe(URL_OF('idSolo'));
    el().error = { code: 2 };
    el().dispatchEvent(new Event('error'));
    const s = AudioPlayer.getState();
    expect(here()).toBe(URL_OF('idC'));
    expect(s.queue).toHaveLength(1);
    expect(s.time).toBe(109);
    expect(s).toMatchObject({ status: 'loading', waiting: true });
    expect(toast()).toBe('You’re offline. This plays as soon as the connection is back.');
    // It resumes where it was, by itself or by a tap.
    el().error = null;
    AudioPlayer.toggle();
    AudioPlayer.toggle();
    expect(el().src).toBe(URL_OF('idC'));
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(109);
  });

  it('a dead zone: a Next that dies at the network goes back to the recording it left', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    sounding(45);
    AudioPlayer.next();
    expect(here()).toBe(URL_OF('idA1'));
    el().error = { code: 2 };
    el().dispatchEvent(new Event('error'));
    expect(here()).toBe(URL_OF('idPreface'));
    expect(AudioPlayer.getState()).toMatchObject({ time: 45, status: 'loading', waiting: true });
    AudioPlayer.stop();
  });

  it('an advance at a recording\'s end is not undone: the wait is for the next one', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    sounding(10);
    el().dispatchEvent(new Event('ended'));
    expect(here()).toBe(URL_OF('idA2'));
    el().error = { code: 2 };
    el().dispatchEvent(new Event('error'));
    expect(here()).toBe(URL_OF('idA2'));
    expect(AudioPlayer.getState()).toMatchObject({ status: 'loading', waiting: true });
    expect(toast()).toBe('You’re offline. This plays as soon as the connection is back.');
    AudioPlayer.stop();
  });

  /* A fetch that fails outright reports MediaError 4, not 2: before any metadata the HTML spec says "the media data
     cannot be fetched at all" is SRC_NOT_SUPPORTED, and the S22 measured exactly that for a DNS miss (2026-09-13). A
     dead zone's new recording never reaches metadata, so 4 is the case that matters most. */
  it('a dead zone\'s usual failure, MediaError 4 before any metadata, puts back what was playing too', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    sounding(30);
    AudioPlayer.playLetter({ volKey: 'vol2', letter: { id: 'solo', title: 'Solo' } });
    el().error = { code: 4 };
    el().dispatchEvent(new Event('error'));
    expect(here()).toBe(URL_OF('idC'));
    expect(AudioPlayer.getState().time).toBe(30);
    expect(toast()).toBe('You’re offline. This plays as soon as the connection is back.');
    AudioPlayer.stop();
  });

  it('a second try at the same recording with nothing played between lands on it, so it can be stepped past', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    sounding(45);
    AudioPlayer.next();
    el().error = { code: 4 };
    el().dispatchEvent(new Event('error'));
    expect(here()).toBe(URL_OF('idPreface'));
    el().error = null;
    AudioPlayer.next();
    el().error = { code: 4 };
    el().dispatchEvent(new Event('error'));
    expect(here()).toBe(URL_OF('idA1'));             // landed on it this time
    el().error = null;
    AudioPlayer.next();
    expect(here()).toBe(URL_OF('idA2'));             // and the listener steps past it
  });

  it('a failure that is not the network keeps the new recording and the plain line', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    sounding(30);
    AudioPlayer.playLetter({ volKey: 'vol2', letter: { id: 'solo', title: 'Solo' } });
    el().error = { code: 3 };   // MEDIA_ERR_DECODE
    el().dispatchEvent(new Event('error'));
    expect(here()).toBe(URL_OF('idSolo'));
    expect(toast()).toBe('Couldn’t play this recording. Try again.');
  });

  it('a stopped session has nothing to go back to', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    sounding(30);
    AudioPlayer.stop();
    AudioPlayer.playLetter({ volKey: 'vol2', letter: { id: 'solo', title: 'Solo' } });
    el().error = { code: 2 };
    el().dispatchEvent(new Event('error'));
    expect(here()).toBe(URL_OF('idSolo'));
  });
});
