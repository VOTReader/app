// @ts-nocheck — drives a fake media element in jsdom
/* audio-player — the streaming audio-letter store.

   jsdom has no media pipeline, so `globalThis.Audio` is replaced with an
   EventTarget-backed FakeAudio and the module is re-imported per test
   (vi.resetModules + dynamic import) to reset its singleton state. The
   manifest globals are installed on globalThis in beforeEach, matching the
   classic-script `var AUDIO_MANIFEST` reality of src/data/audio-manifest.js. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { _resetCoverArt } from './audio-player/cover-art.js';
const vendor = (value) => Object.defineProperty(window.navigator, 'vendor', { configurable: true, value });
vendor('Google Inc.');   // jsdom calls itself Apple's

globalThis.fetch = async () => { throw new TypeError('no network'); };   // nobody here asks the relay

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
});

describe('audio-player — playLetter', () => {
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
});

describe('audio-player — playCollection', () => {
  it('skips items without audio, expands parts, keeps caller order (preface first)', () => {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    const q = AudioPlayer.getState().queue;
    expect(q.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
    expect(q[0].title).toBe('Preface');
    expect(AudioPlayer.getState().qi).toBe(0);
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

  // Safari says Infinity of a recording that has not come: the bar read "Infinity min left".
  it('a length that is not known yet is none', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    el().duration = Infinity;
    for (const n of ['durationchange', 'timeupdate']) el().dispatchEvent(new Event(n));
    expect(AudioPlayer.getState().duration).toBe(0);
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

  it('THE READER-FACING CONSEQUENCE: the rebuilt collection survives the letter it lost', async () => {
    const st = await boot(GONE_SNAPSHOT());
    expect(st.queue.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
    expect(st.qi).toBe(1);
    expect(st.status).not.toBe('idle');
    expect(el()).not.toBe(null);
    expect(el().src).toBe(URL_OF('idA1'));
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
    expect(document.getElementById(AUDIO_TOAST_ID).firstChild.textContent).toMatch(/sleep timer/i);
    expect(document.querySelector('#' + AUDIO_TOAST_ID + ' button').textContent).toBe('Play 15 more minutes');

    // One-shot: the next boundary advances normally.
    AudioPlayer.toggle();
    el().dispatchEvent(new Event('playing'));
    el().dispatchEvent(new Event('ended'));
    expect(AudioPlayer.getState().qi).toBe(1);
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
});

describe('audio-player — reader-alternate renditions', () => {
  it('playCollection startReader swaps only the start letter; the next keeps its primary', () => {
    AudioPlayer.playCollection({
      volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a', startReader: 'V',
    });
    const s = AudioPlayer.getState();
    expect(s.queue.map((t) => t.url)).toEqual([URL_OF('idA1v'), URL_OF('idA2v'), URL_OF('idC')]);
    expect(s.queue.map((t) => t.readerCode)).toEqual(['V', 'V', 'T']);
    expect(el().src).toBe(URL_OF('idA1v'));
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

  /** The next recording has come in whole. */
  function loaded(warm) {
    warm.duration = 60;
    warm.buffered = buffered(60);
    warm.readyState = 4;
    warm.dispatchEvent(new Event('canplaythrough'));
  }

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

  it('never spends speculative bytes under Save-Data', () => {
    Object.defineProperty(window.navigator, 'connection', { configurable: true, value: { saveData: true } });
    try {
      const main = primeFullyBuffered();
      expect(FakeAudio.last).toBe(main);
    } finally {
      delete window.navigator.connection;
    }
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

  it('a download of a reading that a newer one replaced plays with no signal, until the newer one is on the phone', async () => {
    globalThis.AUDIO_REPLACED = { idOld: 'idC' };
    try {
      await downloaded(['idOld']);
      setOnline(false);
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      expect(el().src).toBe(URL_OF('idOld'));
    } finally { delete globalThis.AUDIO_REPLACED; }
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
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toMatch(/offline.*back/i);
    // The element holds the recording the bar names, not the one that ended.
    expect(el().src).toBe(URL_OF('idA2'));
    AudioPlayer.stop();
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
      expect(document.getElementById(AUDIO_TOAST_ID).textContent).toMatch(/offline.*isn’t on this/i);
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One', startId: 'letter-a' });
      expect(AudioPlayer.getState().status).toBe('idle');
      // Play all (no chosen start) still plays what is on the phone.
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
      expect(el().src).toBe(URL_OF('idC'));
    } finally {
      delete globalThis.COL_BY_KEY; delete globalThis.colPreface; delete globalThis.colLetterArr;
    }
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
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toMatch(/offline.*back/i);
    AudioPlayer.stop();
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
});

/* Asked by `src`, Safari fetches the whole of a recording GitHub calls application/octet-stream and refuses it. */
describe('audio-player — in Safari', () => {
  beforeEach(() => { vendor('Apple Computer, Inc.'); FakeAudio.prototype.appendChild = function (s) { this.source = s; }; });
  afterEach(() => { vendor('Google Inc.'); delete FakeAudio.prototype.appendChild; });

  it('a recording is asked for with its type; if it does not come, plainly and played on; then the player waits', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    const main = FakeAudio.sounding;
    expect([main.source.type, main.source.src, main.src, main.srcHistory]).toEqual(['audio/mpeg', URL_OF('idC'), URL_OF('idC'), []]);
    main.played = false;
    main.source.dispatchEvent(new Event('error'));
    expect([main.srcHistory, main.played]).toEqual([[URL_OF('idC')], true]);
    main.error = { code: 4 };
    main.dispatchEvent(new Event('error'));
    expect(AudioPlayer.getState()).toMatchObject({ status: 'loading', waiting: true });
    AudioPlayer.stop();
  });

  it('a recording that is put away is not asked for again', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    const main = FakeAudio.sounding;
    AudioPlayer.stop();
    main.source.dispatchEvent(new Event('error'));
    expect([main.src, main.srcHistory.includes(URL_OF('idC'))]).toEqual(['', false]);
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

  it('moves the clock to the tapped position instead of silently doing nothing', async () => {
    await restored();
    AudioPlayer.seek(150);
    expect(AudioPlayer.getState().time).toBe(150);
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
      expect(session.metadata.artist).toMatch(/Benjamin/);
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

  it('does not resume a recording already at its tail (97% or past)', () => {
    installPositions({ [URL_OF('idSolo')]: { t: 1164, d: 1200 } });   // exactly 97%
    AudioPlayer.playTrack(SOLO);
    meta(1200);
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
});

describe('audio-player — prewarm (instant-tap pipe warming)', () => {
  it('playLetter after prewarm reuses the buffered element (no src reassignment)', () => {
    AudioPlayer.prewarm('vol1', 'letter-a');
    const assignsBefore = el().srcHistory.length;
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
    expect(el().srcHistory.length).toBe(assignsBefore); // same src kept
    expect(el().played).toBe(true);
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

  it('playBibleBook queues the tapped book — and its LAST track carries the next recorded book behind it (site order, Corbin 2026-09-11), streaming from audio-bible-v1', () => {
    AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'exodus', label: 'KJV · Biblical Restoration Ministries' });
    const s = AudioPlayer.getState();
    // The 08-10 book scope still bounds what a TAP queues (Exodus alone); the whole-book shape's one track
    // is the book's last, so the site order has already appended the next recorded book (Revelation).
    expect(s.queue.map((t) => t.url)).toEqual([BURL('brm-kjv_exodus'), BURL('brm-kjv_revelation')]);
    expect(s.qi).toBe(0);
    expect(s.queue[0].title).toBe('Exodus');
    expect(s.queue[0].sub).toMatch(/^KJV\b/);
    expect(el().src).toBe(BURL('brm-kjv_exodus'));
    // next() walks into Revelation; Revelation is the edition's last recorded book, so the order ends there.
    AudioPlayer.next();
    expect(el().src).toBe(BURL('brm-kjv_revelation'));
    AudioPlayer.next();
    expect(AudioPlayer.getState().status).toBe('idle');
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
});

/* The BRM KJV edition became per-chapter on 2026-08-09 (1,189 files across
   audio-brm-v1 OT / audio-brm-v2 NT, replacing the 66 whole-book tracks).
   Parity with the Word of Promise describe above is the point: playBibleBook
   branches on SHAPE, not edition id, so both editions must behave identically. */
describe('audio-player — per-chapter Bible edition (BRM KJV)', () => {
  const OT = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-brm-v1/' + id + '.mp3';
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
});

/* sf1 (hub 2026-09-24 22:14): screen-off playback on Android 17. At a recording's end the spec fires 'pause' (ended
   already true) and then 'ended'; filing that pause as the listener's told native "not playing" at every seam, the
   service left the foreground and, with the screen off, could not come back, so Android 17 muted the next chapter
   while its clock ran (dumpsys audio: 'AudioHardening background playback muted'). */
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
    expect(document.getElementById(AUDIO_TOAST_ID).textContent).toMatch(/stopped.*screen/i);
  });
});

/* RC.1 + U04.2 (UX sweep re-check 2026-10-22): a step onto a recording that cannot load must not kill the one playing.
   Really offline, Next and Previous are refused before the queue moves when nothing that way is on the phone (RC.1).
   With the phone online but every request failing (a dead zone), a switch that dies at the network before it ever
   sounds puts back what was playing, at its place, and waits for the connection there (U04.2, 12-22). */
describe('audio-player — a failed step keeps what was playing (RC.1, U04.2)', () => {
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
    expect(toast()).toMatch(/offline.*next/i);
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
    expect(toast()).toMatch(/offline.*back/i);
    // It resumes where it was, by itself or by a tap.
    el().error = null;
    AudioPlayer.toggle();
    AudioPlayer.toggle();
    expect(el().src).toBe(URL_OF('idC'));
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(109);
  });
});
