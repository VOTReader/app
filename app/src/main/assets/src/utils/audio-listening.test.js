// @ts-nocheck
/* Listening goes on where it was: after a pause, a stop, a sleep timer, a dead signal, another voice, a song in between, a change in Up next. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { SONG_FIXTURE } from './song-catalog.fixture.js';
import { AUDIO_RESUME_REWIND_SEC } from './audio-track.js';
import { normalizeAudioLibrary } from '../stores/audio-library-store.js';
import { normalizeAudioPositions } from '../stores/audio-positions-store.js';
Object.defineProperty(window.navigator, 'vendor', { configurable: true, value: 'Google Inc.' });   // jsdom calls itself Apple's

globalThis.fetch = async () => { throw new TypeError('no network'); };   // nobody here asks the relay

let AudioPlayer, SONG_LEVEL, adoptSongCatalog, syncedSections, resetSyncLoadersForTests;
/** A player of its own for a group that keeps one through its tests. */
const ownPlayer = () => beforeAll(async () => {
  vi.resetModules();
  ({ AudioPlayer } = await import('./audio-player.js'));
  ({ SONG_LEVEL } = await import('./audio-player/level.js'));
  ({ adoptSongCatalog } = await import('./song-catalog.js'));
  ({ syncedSections } = await import('./audio-player/catalog.js'));
  ({ resetSyncLoadersForTests } = await import('./sync-loaders.js'));
});

describe('Close and its Undo', () => {
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      FakeAudio.last = this;
      this._src = ''; this.currentTime = 0; this.readyState = 0; this.duration = 0; this.paused = true;
      this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.error = null; this.playbackRate = this.defaultPlaybackRate; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }

  const MANIFEST = {
    'vol1:preface': [['idPreface', 'B']],
    'vol1:letter-a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']],
    'vol1:letter-c': [['idC', 'T']],
  };
  const ITEMS = [
    { id: 'preface', title: 'A Word of Warning' },
    { id: 'letter-a', title: 'The Wide Path' },
    { id: 'letter-c', title: 'The Seventh Day' },
  ];
  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';

  let AudioPlayer;
  const el = () => FakeAudio.last;
  const st = () => AudioPlayer.getState();
  const flush = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(async () => {
    FakeAudio.last = null;
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = MANIFEST;
    globalThis.AUDIO_ALTERNATES = {};
    // What a reload rebuilds a collection's queue from (the app's collection registry).
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => null;
    globalThis.colLetterArr = () => ITEMS;
    localStorage.removeItem('vot-audio-pos');
    vi.resetModules();
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  });
  afterEach(() => {
    AudioPlayer.stop();
    for (const k of ['AUDIO_MANIFEST', 'AUDIO_ALTERNATES', 'COL_BY_KEY', 'colPreface', 'colLetterArr', 'Audio']) delete globalThis[k];
    localStorage.removeItem('vot-audio-pos');
  });

  /** The whole collection, on the two-part letter's second part, 42 s in, playing. */
  function playingAt42() {
    AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
    AudioPlayer.playAt(2);
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 42;
    el().dispatchEvent(new Event('timeupdate'));
  }

  describe('stopWithUndo / undoStop (player brief 3a: Close shows "Stopped · Undo")', () => {
    it('Close stops; Undo brings the session back at its place and plays it again', async () => {
      playingAt42();
      const token = AudioPlayer.stopWithUndo();
      expect(token).not.toBeNull();
      expect(st().status).toBe('idle');
      expect(localStorage.getItem('vot-audio-pos')).toBeNull();   // a reload would not bring the closed bar back

      expect(AudioPlayer.undoStop(token)).toBe(true);
      await flush(); await flush();
      expect(el().src).toBe(URL_OF('idA2'));
      expect(st().queue.map((t) => t.url)).toEqual([URL_OF('idPreface'), URL_OF('idA1'), URL_OF('idA2'), URL_OF('idC')]);
      expect(st().qi).toBe(2);
      expect(st().time).toBe(42);
      expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time).toBe(42);   // and a reload now would
    });
  });

  describe('state.failed (player brief 3g: the bar says which failure)', () => {
    it('a recording that fails to load says so until the next start, and Close clears it', () => {
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS, collectionLabel: 'Volume One' });
      expect(st().failed).toBeNull();
      el().error = { code: 3 };
      el().dispatchEvent(new Event('error'));
      expect(st().status).toBe('paused');
      expect(st().failed).toBe('load');
      AudioPlayer.next();
      expect(st().failed).toBeNull();
      el().error = { code: 3 };
      el().dispatchEvent(new Event('error'));
      expect(st().failed).toBe('load');
      AudioPlayer.stop();
      expect(st().failed).toBeNull();
    });
  });
});

describe('songs as loud as the reading', () => {
  ownPlayer();
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      FakeAudio.last = this;
      this._src = ''; this.currentTime = 0; this.duration = 0; this.paused = true; this.readyState = 0;
      this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1; this.volume = 1;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; }
    play() { FakeAudio.began.push(Math.round(this.volume * 1000) / 1000); this.paused = false; this.readyState = 4; this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }
  const down = (lu) => Math.round(Math.pow(10, (SONG_LEVEL - lu) / 20) * 1000) / 1000;
  const shown = SONG_FIXTURE.songs.filter((s) => !s.hid && s.sh > 0).map((s) => s.id);
  /** The fixture's catalog with these loudnesses on its first shown songs. */
  const withLoudness = (...lus) => {
    const by = new Map(shown.map((id, i) => [id, lus[i]]));
    adoptSongCatalog({ ...SONG_FIXTURE, songs: SONG_FIXTURE.songs.map((s) => (by.get(s.id) === undefined ? s : { ...s, lu: by.get(s.id) })) });
  };

  beforeEach(() => {
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = { 'one:a': [['idA', 'B']] };
    FakeAudio.began = [];
    AudioPlayer.stop();
  });
  afterEach(() => {
    AudioPlayer.stop();
    vi.useRealTimers();
    adoptSongCatalog(SONG_FIXTURE);
    for (const k of ['Audio', 'AUDIO_MANIFEST', '__votAudioArbiter']) delete globalThis[k];
    localStorage.removeItem('vot-audio-pos');
  });

  describe('the songs at one level', () => {
    it('a loud song is turned down before its first sound, the next one gets its own level, a quiet one plays as it is', () => {
      withLoudness(-8, -12.5, -16);
      AudioPlayer.playSongs({ ids: shown.slice(0, 3) });
      AudioPlayer.next();
      AudioPlayer.next();
      expect(FakeAudio.began).toEqual([down(-8), down(-12.5), 1]);
      expect(down(-8), 'six and a half decibels').toBeCloseTo(0.473, 3);
    });
  });
});

describe('Listen on a page left part-way', () => {
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      FakeAudio.last = this;
      this._src = ''; this.currentTime = 0; this.readyState = 0; this.duration = 0; this.paused = true;
      this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }

  const MANIFEST = {
    'vol1:letter-a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']],
    'vol1:letter-c': [['idC', 'T']],
  };
  const ALTERNATES = { 'vol1:letter-c': [['V', [['idCv']]]] };
  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  const LETTER_C = { id: 'letter-c', title: 'Letter C' };

  let AudioPlayer;
  let saved;
  const el = () => FakeAudio.last;
  /** Let the element report its length, as loadedmetadata does in a browser. */
  const metadata = (d) => { el().duration = d; el().readyState = 1; el().dispatchEvent(new Event('loadedmetadata')); };

  beforeEach(async () => {
    FakeAudio.last = null;
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = MANIFEST;
    globalThis.AUDIO_ALTERNATES = ALTERNATES;
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-brm-kjv:jonah': [['brm1_jonah_001', '', 'Chapter 1'], ['brm1_jonah_002', '', 'Chapter 2'], ['brm1_jonah_003', '', 'Chapter 3']],
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
    saved = {};
    globalThis.AudioPositionsStore = { getPosition: (url) => saved[url] || null, setPosition: vi.fn(), clearPosition: vi.fn() };
    localStorage.removeItem('vot-audio-pos');
    vi.resetModules();
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  });
  afterEach(() => {
    AudioPlayer.stop();
    AudioPlayer.setPreferredReader('auto');
    for (const k of ['AUDIO_MANIFEST', 'AUDIO_ALTERNATES', 'BIBLE_AUDIO_MANIFEST', 'BIBLE_AUDIO_BOOKS', 'AudioPositionsStore', 'Audio']) delete globalThis[k];
    localStorage.removeItem('vot-audio-pos');
  });

  describe('listenResume — what a Listen tap would pick up (ra4)', () => {
    it('a saved place: where Listen resumes and the seconds left from there, and the tap lands there', () => {
      saved[URL_OF('idC')] = { t: 600, d: 1800 };
      const r = AudioPlayer.listenResume({ volKey: 'vol1', letter: LETTER_C, collectionLabel: 'Volume One' });
      expect(r).toEqual({ at: 600 - AUDIO_RESUME_REWIND_SEC, left: 1800 - (600 - AUDIO_RESUME_REWIND_SEC) });
      AudioPlayer.playLetter({ volKey: 'vol1', letter: LETTER_C, collectionLabel: 'Volume One' });
      expect(el().src).toBe(URL_OF('idC'));
      metadata(1800);
      expect(el().currentTime).toBe(r.at);
    });
  });

  /* U04.5 (UX sweep 2026-10-22): the Bible hero said Listen while its own chapter played, and a tap started the
     chapter again. A Listen pill asks the player whether its passage is the recording loaded now; then it says
     Pause (or Loading…) and its tap toggles what is sounding, as the letter's Listen already did. */
  describe('listenHere — is this passage the recording in the player (U04.5)', () => {
    it('a Bible chapter: that chapter, from any edition\'s page; not the next one; a book page counts any chapter', () => {
      AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: 'KJV', chapterNum: 2 });
      expect(AudioPlayer.listenHere({ volKey: 'bible-brm-kjv', bookId: 'jonah', chapterNum: 2 })).toBe(true);
      expect(AudioPlayer.listenHere({ volKey: 'bible-web', bookId: 'jonah', chapterNum: 2 })).toBe(true);
      expect(AudioPlayer.listenHere({ volKey: 'bible-brm-kjv', bookId: 'jonah', chapterNum: 3 })).toBe(false);
      expect(AudioPlayer.listenHere({ volKey: 'bible-brm-kjv', bookId: 'jonah' })).toBe(true);
      expect(AudioPlayer.listenHere({ volKey: 'bible-brm-kjv', bookId: 'ruth', chapterNum: 2 })).toBe(false);
      // The book queues on: once chapter 3 plays, chapter 2's page is no longer the one sounding.
      AudioPlayer.next();
      expect(AudioPlayer.listenHere({ volKey: 'bible-brm-kjv', bookId: 'jonah', chapterNum: 2 })).toBe(false);
      expect(AudioPlayer.listenHere({ volKey: 'bible-brm-kjv', bookId: 'jonah', chapterNum: 3 })).toBe(true);
    });
  });
});

describe('Play after a pause', () => {
  class FakeAudio extends EventTarget {
    constructor(src) {
      super();
      FakeAudio.all.push(this);
      this._src = src || '';
      this.currentTime = 0;
      this.readyState = 0;
      this.duration = 0;
      this.paused = true;
      this.ended = false;
      this.loop = false;
      this.preload = '';
      this.error = null;
      this.defaultPlaybackRate = 1;
      this.playbackRate = 1;
      this.loads = [];
    }
    get src() { return this._src; }
    set src(v) {
      this._src = v; this.currentTime = 0; this.readyState = 0; this.duration = NaN; this.ended = false; this.paused = true; this.error = null;
      this.loads.push(v);
      this.dispatchEvent(new Event('timeupdate'));   // the load algorithm's, at 0
      this.dispatchEvent(new Event('durationchange'));
    }
    play() { this.paused = false; if (this.readyState < 3) this.dispatchEvent(new Event('waiting')); return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }
  FakeAudio.all = [];

  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  let AudioPlayer;
  const st = () => AudioPlayer.getState();
  const main = () => FakeAudio.all[0];
  async function boot() {
    FakeAudio.all = [];
    vi.resetModules();
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  }
  function sounds(d = 900) {
    const a = main();
    a.duration = d; a.readyState = 4; a.paused = false;
    for (const n of ['loadedmetadata', 'durationchange', 'playing', 'timeupdate']) a.dispatchEvent(new Event(n));
  }
  function at(t) { main().currentTime = t; main().dispatchEvent(new Event('timeupdate')); }
  const later = (ms) => vi.setSystemTime(Date.now() + ms);
  const MIN = 60000;

  beforeEach(async () => {
    vi.useFakeTimers();
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = { 'vol1:letter-a': [['idA', 'B']], 'vol1:letter-c': [['idC', 'T']] };
    localStorage.removeItem('vot-audio-pos');
    delete window.AndroidBridge;
    await boot();
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    sounds();
    at(300);
  });
  afterEach(() => {
    AudioPlayer.stop();
    vi.useRealTimers();
    const arbiter = globalThis.__votAudioArbiter;
    if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
    for (const k of ['__votAudioArbiter', 'AUDIO_MANIFEST', 'Audio']) delete globalThis[k];
  });

  /* With the read-along's timings in memory a reading is picked up at the start of the verse or clause being read
     (12-24): the fixed steps alone began in the middle of a sentence. */
  describe('audio-player — Play picks up at the start of the verse or clause', () => {
    const ROWS = [[4, 0, 0, 20], [268, 3, 0, 40], [276, 3, 41, 90], [291, 4, 0, 30], [297.4, 4, 31, 80]];
    beforeEach(() => { globalThis.AUDIO_SYNC = { 'vol1:letter-a': ROWS }; });
    afterEach(() => { for (const k of ['AUDIO_SYNC', 'BIBLE_SYNC_BRM_KJV', 'BIBLE_AUDIO_MANIFEST', 'BIBLE_AUDIO_BOOKS']) delete globalThis[k]; });

    it.each([
      ['a tap taken back at once goes on to the word', 2000, 300],
      ['a short pause: the clause being read', 20000, 297.4],
      ['a pause of minutes: the clause of a few words back', 5 * MIN, 291],
      ['an hour and more: the clause a little further back', 90 * MIN, 276],
    ])('%s', (_name, away, from) => {
      AudioPlayer.toggle();
      later(away);
      AudioPlayer.toggle();
      expect(main().currentTime).toBe(from);
      expect(main().paused).toBe(false);
    });

    it('a place chosen while paused, and a skip, are where Play starts', () => {
      AudioPlayer.toggle();
      later(90 * MIN);
      AudioPlayer.seek(287);
      AudioPlayer.toggle();
      expect(main().currentTime).toBe(287);
      main().dispatchEvent(new Event('playing'));
      AudioPlayer.toggle();
      expect(st().status).toBe('paused');
      later(20000);
      AudioPlayer.skip(-10);
      AudioPlayer.toggle();
      expect(main().currentTime).toBe(277);
    });

    it('a Bible chapter begins at its verse; one with no proven time is passed over', () => {
      globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
      globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:jonah': [['brm1_jonah_001', '', 'Chapter 1'], ['brm1_jonah_002', '', 'Chapter 2']] };
      globalThis.BIBLE_SYNC_BRM_KJV = { jonah: { 1: [350, 1200, 0, 2650] } };
      AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: 'KJV', chapterNum: 1 });
      sounds();
      for (const [t, from] of [[31, 26.5], [22, 12], [3, 0]]) {
        at(t);
        AudioPlayer.toggle();
        later(20000);
        AudioPlayer.toggle();
        expect(main().currentTime).toBe(from);
        main().dispatchEvent(new Event('playing'));
      }
    });
  });

  describe('audio-player — where Play picks up', () => {
    it.each([
      ['a short pause goes on where it was', 20000, 300],
      ['a pause of minutes goes back a few words', 5 * MIN, 295],
      ['an hour and more goes back a little further', 90 * MIN, 280],
    ])('%s', (_name, away, from) => {
      AudioPlayer.toggle();
      expect(st().status).toBe('paused');
      later(away);
      AudioPlayer.toggle();
      expect(main().currentTime).toBe(from);
      expect(st().time).toBe(from);
      expect(main().paused).toBe(false);
    });

    // "Listen from here" at the top of a page: the start had armed the place it was left at last time, and that came after
    it.each([[0, 0], [30, 30]])('a place chosen while it loads (%s s) is where it starts, not the one it was headed for', (to, from) => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      AudioPlayer.seek(200);
      AudioPlayer.seek(to);
      sounds();
      expect(main().currentTime).toBe(from);
    });

    it('a song in a queue of his own goes on exactly where it was after a restart, as it does after a pause', async () => {
      const song = 'https://votreader.github.io/songs-1/aaaaaaaaaaa1.mp3';
      AudioPlayer.playTrack({ key: 'song:aaaaaaaaaaa1', title: 'A song', url: song });
      expect(AudioPlayer.addToQueue({ key: 'vol1:letter-c', volKey: 'vol1', id: 'letter-c', title: 'Letter C', url: URL_OF('idC') })).toBe(true);
      sounds();
      at(101.4);
      AudioPlayer.toggle();
      expect(JSON.parse(localStorage.getItem('vot-audio-pos'))).toMatchObject({ mode: 'custom' });
      await boot();
      later(2 * 60 * MIN);
      AudioPlayer.toggle();
      await vi.advanceTimersByTimeAsync(10);
      expect(main().src).toBe(song);
      sounds();
      expect(main().currentTime).toBe(101.4);
    });
  });
});

describe("what a page's Listen leads to", () => {
  class FakeAudio extends EventTarget {
    constructor(src) {
      super();
      FakeAudio.all.push(this);
      this._src = src || '';
      this.currentTime = 0;
      this.readyState = 0;
      this.duration = 0;
      this.paused = true;
      this.ended = false;
      this.loop = false;
      this.preload = '';
      this.error = null;
      this.defaultPlaybackRate = 1;
      this.playbackRate = 1;
      this.loads = [];
    }
    get src() { return this._src; }
    set src(v) {
      this._src = v; this.currentTime = 0; this.readyState = 0; this.duration = NaN; this.ended = false; this.paused = true; this.error = null;
      this.loads.push(v);
      this.dispatchEvent(new Event('timeupdate'));   // the load algorithm's, at 0
      this.dispatchEvent(new Event('durationchange'));
    }
    play() { this.paused = false; if (this.readyState < 3) this.dispatchEvent(new Event('waiting')); return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }
  FakeAudio.all = [];

  const ITEMS = ['a', 'b', 'c', 'd'].map((id) => ({ id, title: 'Letter ' + id.toUpperCase() }));
  const setAll = (o) => { for (const k of Object.keys(o)) globalThis[k] = o[k]; };
  const GLOBALS = {
    // a: two parts by Benjamin, one file by the computer voice. b: only Benjamin. c, d: both.
    AUDIO_MANIFEST: { 'one:a': [['a1', 'B', 'Part 1'], ['a2', 'B', 'Part 2']], 'one:b': [['b', 'B']], 'one:c': [['c', 'B']], 'one:d': [['d', 'B']] },
    AUDIO_ALTERNATES: { 'one:a': [['V', [['av']]]], 'one:c': [['V', [['cv']]]], 'one:d': [['V', [['dv']]]] },
    BIBLE_AUDIO_BOOKS: [['jonah', 'Jonah'], ['micah', 'Micah'], ['nahum', 'Nahum']],
    BIBLE_AUDIO_MANIFEST: {
      'bible-brm-kjv:jonah': [1, 2, 3].map((n) => ['brm1_jonah_00' + n, '', 'Chapter ' + n]),
      'bible-brm-kjv:nahum': [['brm1_nahum_001', '', 'Chapter 1'], ['brm1_nahum_002', '', 'Chapter 2']],
    },
    COL_BY_KEY: new Map([['one', { volKey: 'one' }]]),
    colPreface: () => null,
    colLetterArr: () => ITEMS,
  };
  let AudioPlayer, Library, Positions;
  const st = () => AudioPlayer.getState();
  const main = () => FakeAudio.all[0];
  const names = () => st().queue.map((t) => t.url.split('/').pop().replace('.mp3', ''));
  async function boot() {
    FakeAudio.all = [];
    vi.resetModules();
    Library = (await import('../stores/audio-library-store.js')).AudioLibraryStore;
    Positions = (await import('../stores/audio-positions-store.js')).AudioPositionsStore;
    Library._resetForTests({ forceLoaded: true });
    Positions._resetForTests({ forceLoaded: true });
    globalThis.AudioLibraryStore = Library;
    globalThis.AudioPositionsStore = Positions;
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  }
  /** The recording loads, goes to where it was headed and sounds. */
  function sounds(d = 600) {
    const a = main();
    a.duration = d; a.readyState = 4;
    for (const n of ['loadedmetadata', 'durationchange', 'playing', 'timeupdate']) a.dispatchEvent(new Event(n));
  }
  function at(t) { main().currentTime = t; main().dispatchEvent(new Event('timeupdate')); }
  const volume = (startId = 'a') => {
    AudioPlayer.playCollection({ volKey: 'one', items: ITEMS, collectionLabel: 'Volume One', startId });
    sounds();
  };

  beforeEach(async () => {
    globalThis.Audio = FakeAudio;
    setAll(GLOBALS);
    localStorage.removeItem('vot-audio-pos');
    delete window.AndroidBridge;
    await boot();
  });
  afterEach(() => {
    AudioPlayer.stop();
    const arbiter = globalThis.__votAudioArbiter;
    if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
    for (const k of [...Object.keys(GLOBALS), '__votAudioArbiter', 'Audio', 'AudioPositionsStore', 'AudioLibraryStore', '__makeLazyLoader']) delete globalThis[k];
  });

  /** The recording plays to its last second. */
  function ends() { at(main().duration); main().ended = true; main().dispatchEvent(new Event('ended')); }
  /** What Continue plays in this volume. */
  const goesOn = (volKey) => { const p = Library.place(volKey); const t = p && AudioPlayer.goesOnWith(p); return t ? t.url.split('/').pop().replace('.mp3', '') : null; };

  describe('audio-player — where a volume goes on', () => {
    it('the recording it was left in, wherever the run had come to by itself', () => {
      volume();
      at(75);
      expect(goesOn('one')).toBe('a1');
      ends();
      expect(goesOn('one'), 'the next part of the same letter').toBe('a2');
      sounds();
      ends();
      sounds();
      at(120);
      AudioPlayer.stop();
      expect(goesOn('one')).toBe('b');
      AudioPlayer.playTrack(AudioPlayer.goesOnWith(Library.place('one')));
      expect(names()).toEqual(['b', 'c', 'd']);
      sounds();
      expect(main().currentTime).toBe(115);
    });

    it('heard to its end with the sleep timer on "the end of this recording", it is the one after', () => {
      volume('b');
      AudioPlayer.setSleepAtTrackEnd(true);
      ends();
      expect(st().status).toBe('paused');
      expect(goesOn('one')).toBe('c');
    });

    it('a Bible edition goes on with the next chapter, and over a book it has not recorded', () => {
      AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: 'KJV', chapterNum: 2 });
      sounds();
      AudioPlayer.setSleepAtTrackEnd(true);
      ends();
      expect(goesOn('bible-brm-kjv')).toBe('brm1_jonah_003');
      AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: 'KJV', chapterNum: 3 });
      sounds();
      AudioPlayer.setSleepAtTrackEnd(true);
      ends();
      expect(goesOn('bible-brm-kjv')).toBe('brm1_nahum_001');
    });
  });
});

describe("a plan's readings", () => {
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      FakeAudio.last = this;
      this._src = ''; this.currentTime = 0; this.readyState = 0; this.duration = 0; this.paused = true;
      this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }

  const MANIFEST = {
    'vol1:letter-a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']],
  };
  const ALTERNATES = {};
  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  const OT = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-brm-v1/' + id + '.mp3';
  const LETTER_A = { id: 'letter-a', title: 'Letter A' };

  let AudioPlayer;
  let saved;
  const el = () => FakeAudio.last;
  /** Let the element report its length, as loadedmetadata does in a browser. */

  beforeEach(async () => {
    FakeAudio.last = null;
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = MANIFEST;
    globalThis.AUDIO_ALTERNATES = ALTERNATES;
    globalThis.BIBLE_AUDIO_MANIFEST = {
      'bible-brm-kjv:jonah': [['brm1_jonah_001', '', 'Chapter 1'], ['brm1_jonah_002', '', 'Chapter 2'], ['brm1_jonah_003', '', 'Chapter 3']],
    };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
    saved = {};
    globalThis.AudioPositionsStore = { getPosition: (url) => saved[url] || null, setPosition: vi.fn(), clearPosition: vi.fn() };
    localStorage.removeItem('vot-audio-pos');
    vi.resetModules();
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  });
  afterEach(() => {
    AudioPlayer.stop();
    AudioPlayer.setPreferredReader('auto');
    for (const k of ['AUDIO_MANIFEST', 'AUDIO_ALTERNATES', 'BIBLE_AUDIO_MANIFEST', 'BIBLE_AUDIO_BOOKS', 'AudioPositionsStore', 'Audio']) delete globalThis[k];
    localStorage.removeItem('vot-audio-pos');
  });

  describe('playPortion — today’s portion as one queue that stops (mw18 C5)', () => {
    it('queues the chapters and the letter in order, and nothing after them', () => {
      const ok = AudioPlayer.playPortion({ label: 'Bible in a Year', items: [
        { volKey: 'bible-brm-kjv', item: { id: 'jonah' }, collectionLabel: 'KJV', chapterNum: 2 },
        { volKey: 'bible-brm-kjv', item: { id: 'jonah' }, collectionLabel: 'KJV', chapterNum: 3 },
        { volKey: 'vol1', item: LETTER_A, collectionLabel: 'Volume One' },
      ] });
      expect(ok).toBe(true);
      expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual([OT('brm1_jonah_002'), OT('brm1_jonah_003'), URL_OF('idA1'), URL_OF('idA2')]);
      expect(el().src).toBe(OT('brm1_jonah_002'));
      // the last track ends: the queue is not extended into anything else
      AudioPlayer.next(); AudioPlayer.next(); AudioPlayer.next();
      expect(el().src).toBe(URL_OF('idA2'));
      el().dispatchEvent(new Event('ended'));
      expect(AudioPlayer.getState().status).not.toBe('playing');
      expect(AudioPlayer.getState().queue.some((t) => !/jonah_00[23]|idA[12]/.test(t.url))).toBe(false);
    });

    it("the portion's end is a finished portion (the bar: today's listening is done), and the saved place remembers it is a portion", () => {
      AudioPlayer.playPortion({ label: 'Bible in a Year', items: [
        { volKey: 'bible-brm-kjv', item: { id: 'jonah' }, collectionLabel: 'KJV', chapterNum: 2 },
      ] });
      el().dispatchEvent(new Event('playing'));
      el().currentTime = 40;
      el().dispatchEvent(new Event('timeupdate'));
      expect(JSON.parse(localStorage.getItem('vot-audio-pos')).portion).toBe(true);
      el().dispatchEvent(new Event('ended'));
      expect(AudioPlayer.getState().status).toBe('idle');
      expect(AudioPlayer.finished().portion).toBe(true);
    });

    it.each([['p_1', ['p_1']], [undefined, [true]]])('a listen tells which plan it was heard in, also after the app was closed in the middle (12-23): %s', async (run, told) => {
      const listened = vi.fn();
      globalThis.__votAudioListened = listened;
      const jonah = (/** @type {number} */ n) => ({ volKey: 'bible-brm-kjv', item: { id: 'jonah' }, collectionLabel: 'KJV', chapterNum: n });
      const heard = () => { el().dispatchEvent(new Event('playing')); el().currentTime = 40; el().dispatchEvent(new Event('timeupdate')); };
      AudioPlayer.playPortion({ label: 'Day 1', run, items: [jonah(2), jonah(3)] });
      heard();
      el().dispatchEvent(new Event('ended'));
      expect(listened).toHaveBeenLastCalledWith('bible-brm-kjv', 'jonah', 2, ...told);
      heard();
      vi.resetModules();   // the phone let the app go; it opens again with chapter 3 paused
      AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
      AudioPlayer.toggle();
      await vi.waitFor(() => expect(el().src).toBe(OT('brm1_jonah_003')));
      heard();
      el().dispatchEvent(new Event('ended'));
      expect(listened).toHaveBeenLastCalledWith('bible-brm-kjv', 'jonah', 3, ...told);
      expect(AudioPlayer.finished().portion).toBe(true);   // and it still ends with the day
      delete globalThis.__votAudioListened;
    });

    it('something of his own put in between counts in no plan, and the chapter after it still in the plan', () => {
      const listened = vi.fn();
      globalThis.__votAudioListened = listened;
      const jonah = (/** @type {number} */ n) => ({ volKey: 'bible-brm-kjv', item: { id: 'jonah' }, collectionLabel: 'KJV', chapterNum: n });
      AudioPlayer.playPortion({ label: 'Day 1', run: 'p_1', items: [jonah(2), jonah(3)] });
      AudioPlayer.playNext(AudioPlayer.portionTracks([jonah(1)]));
      for (let i = 0; i < 3; i++) {
        el().dispatchEvent(new Event('playing')); el().currentTime = 40; el().dispatchEvent(new Event('timeupdate')); el().dispatchEvent(new Event('ended'));
      }
      expect(listened.mock.calls.map((c) => c.slice(2))).toEqual([[2, 'p_1'], [1], [3, 'p_1']]);
      delete globalThis.__votAudioListened;
    });
  });
});

describe('Up next after a restart', () => {
  class FakeAudio extends EventTarget {
    constructor() { super(); FakeAudio.last = this; Object.assign(this, { _src: '', currentTime: 0, duration: 0, paused: true, error: null, preload: '', defaultPlaybackRate: 1, playbackRate: 1 }); }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }
  const ITEMS = { one: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], two: [{ id: 'c', title: 'C' }, { id: 'd', title: 'D' }] };
  const NAMES = { one: 'Volume One', two: 'Volume Two' };
  const G = globalThis;
  let AudioPlayer;
  const url = (id) => AudioPlayer.playbackTracks(id < 'c' ? 'one' : 'two', { id, title: id.toUpperCase() }, 'x')[0].url;
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const load = async () => { vi.resetModules(); ({ AudioPlayer } = await import('./audio-player.js')); };
  /** A session paused on `id`, then a new one. */
  async function boot(snap) {
    await load();
    localStorage.setItem('vot-audio-pos', JSON.stringify({ v: 1, time: 12, ...snap(url) }));
    await load();
  }
  const run = (id, qi) => (u) => ({ mode: 'collection', volKey: 'one', label: 'Volume One', qi, key: 'one:' + id, track: { key: 'one:' + id, title: id.toUpperCase(), sub: 'Volume One', readerCode: 'B', partLabel: null, url: u(id) } });
  const keys = (q) => q.map((t) => t.key);

  beforeEach(() => {
    G.Audio = FakeAudio;
    G.AUDIO_MANIFEST = { 'one:a': [['idA', 'B']], 'one:b': [['idB', 'B']], 'two:c': [['idC', 'B']], 'two:d': [['idD', 'B']] };
    G.COLLECTIONS = ['one', 'two'].map((volKey) => ({ volKey, cardId: 'c-' + volKey, label: NAMES[volKey] }));
    G.COL_BY_KEY = new Map(G.COLLECTIONS.map((c) => [c.volKey, c]));
    G.colLetterArr = (col) => ITEMS[col.volKey] || [];
  });
  afterEach(() => { if (AudioPlayer) AudioPlayer.stop(); for (const k of ['COLLECTIONS', 'COL_BY_KEY', 'colLetterArr', 'AUDIO_MANIFEST', 'Audio']) delete G[k]; localStorage.removeItem('vot-audio-pos'); });

  describe('Up next on a bar that is only restored', () => {
    it('a tap on a row of the next volume goes over into it', async () => {
      await boot(run('b', 1));
      const seen = await AudioPlayer.peekRestored();
      AudioPlayer.playRestoredAt(3, seen.queue[3]); await settle();
      const s = AudioPlayer.getState();
      expect([s.queue[s.qi].key, FakeAudio.last.src, s.queue[s.qi].sub]).toEqual(['two:d', url('d'), 'Volume Two']);
      expect(keys(s.queue)).toEqual(['two:c', 'two:d']);
    });
  });
});

describe('between two recordings', () => {
  class FakeAudio extends EventTarget {
    constructor(src) {
      super();
      FakeAudio.all.push(this);
      this._src = src || '';
      this.currentTime = 0;
      this.readyState = 0;
      this.duration = 0;
      this.paused = true;
      this.ended = false;
      this.loop = false;
      this.preload = '';
      this.error = null;
      this.defaultPlaybackRate = 1;
      this.playbackRate = 1;
      this.plays = 0;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.ended = false; this.playbackRate = this.defaultPlaybackRate; }
    play() { this.plays++; this.paused = false; return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }
  FakeAudio.all = [];

  const MANIFEST = {
    'vol1:letter-a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']],
    'vol1:letter-c': [['idC', 'T']],
  };
  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 15; SM-S901U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Mobile Safari/537.36';
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

  let AudioPlayer;
  let blobs;
  const realUA = navigator.userAgent;

  function setUA(ua) { Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => ua }); }

  async function load() {
    vi.resetModules();
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  }

  /** The player's element: the first one made. */
  const main = () => FakeAudio.all[0];
  /** The silent one, once made. */
  const keeper = () => FakeAudio.all.find((a) => a !== main()) || null;

  /** The player's element playing `t` seconds into a `d`-second recording (timeupdate as the browser fires it). */
  function at(t, d = 100) {
    main().duration = d;
    main().currentTime = t;
    main().dispatchEvent(new Event('timeupdate'));
  }

  /** A recording's end as the browser reports it: paused with ended true, 'pause', then 'ended'. */
  function end() {
    main().ended = true;
    main().paused = true;
    main().dispatchEvent(new Event('pause'));
    main().dispatchEvent(new Event('ended'));
  }

  beforeEach(async () => {
    FakeAudio.all = [];
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = MANIFEST;
    localStorage.removeItem('vot-audio-pos');
    blobs = [];
    URL.createObjectURL = vi.fn((b) => { blobs.push(b); return 'blob:silence-' + blobs.length; });
    setUA(ANDROID_CHROME);
    delete window.AndroidBridge;   // the installed web app: no APK bridge
    await load();
  });

  afterEach(() => {
    const arbiter = globalThis.__votAudioArbiter;
    if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
    delete globalThis.__votAudioArbiter;
    delete globalThis.AUDIO_MANIFEST;
    delete globalThis.Audio;
    delete URL.createObjectURL;
    delete window.AndroidBridge;
    setUA(realUA);
  });

  describe('audio-player — the seam on Android Chrome (rv4)', () => {
    it('a silent recording plays across the seam: from the last seconds until the next recording plays', () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
      main().dispatchEvent(new Event('playing'));
      at(50);
      const k = keeper();
      expect(k.paused).toBe(true);            // mid-recording: the reading holds the session itself
      at(98.5);
      expect(k.paused).toBe(false);           // started before the end, while the session still has the reading
      expect(k.loop).toBe(true);
      end();                                   // Part 1 ends: the player loads Part 2
      expect(AudioPlayer.getState().qi).toBe(1);
      expect(main().src).toBe(URL_OF('idA2'));
      expect(k.paused).toBe(false);           // the session is not empty while Part 2 loads
      at(0, NaN);                              // the src swap's timeupdate, before a sound
      expect(k.paused).toBe(false);
      main().dispatchEvent(new Event('playing'));
      at(0.25, 120);
      expect(k.paused).toBe(false);           // not yet: Chrome may not have Part 2's player in the session
      at(0.5, 120);
      expect(k.paused).toBe(true);            // Part 2 holds the session now
    });

    it('a pause, a stop or a load error in the bridge stops the silent recording', async () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
      main().dispatchEvent(new Event('playing'));
      at(99);
      end();                                   // Part 2 loading
      main().dispatchEvent(new Event('error')); // ... and it fails
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(keeper().paused).toBe(true);

      AudioPlayer.toggle();                    // retry
      main().dispatchEvent(new Event('playing'));
      at(99);
      expect(keeper().paused).toBe(false);
      AudioPlayer.toggle();                    // the listener's pause in the last seconds
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(keeper().paused).toBe(true);

      AudioPlayer.toggle();
      main().dispatchEvent(new Event('playing'));
      at(99.1);
      expect(keeper().paused).toBe(false);
      AudioPlayer.stop();
      expect(keeper().paused).toBe(true);
    });

    it('not in the APK (native plays, m3), not on an iPhone (one sound at a time: it would pause the reading), not on a desktop', async () => {
      for (const [ua, bridge] of [[ANDROID_CHROME, {}], [IPHONE, null], [realUA, null]]) {
        FakeAudio.all = [];
        setUA(ua);
        if (bridge) window.AndroidBridge = bridge; else delete window.AndroidBridge;
        await load();
        AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
        main().dispatchEvent(new Event('playing'));
        at(99);
        expect(keeper()).toBe(null);
        AudioPlayer.stop();
      }
    });
  });
});

describe('the letters inside a compilation', () => {
  ownPlayer();
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      this._src = ''; this.currentTime = 0; this.duration = 0; this.paused = true; this.readyState = 0;
      this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }

  const A1 = 'sec-part2-s1';
  const A2 = 'sec-part2-s2';
  /* WTLB Part Two as AUDIO_SECTIONS labels it by hand: Section 2 really reads Entries 31-58. */
  const HAND = [['Section 1 · Intro–28', A1, 'V'], ['Section 2 · 29–56', A2, 'V']];
  const ENTRIES = [{ id: 'introduction', num: 1 }, ...Array.from({ length: 60 }, (_, i) => ({ id: 'e' + (i + 2), num: i + 2 }))];
  const TABLE = {
    [A1]: { 'wtlb2:introduction': [[1, 0, 0, 9, 0]], 'wtlb2:e30': [[50, 0, 0, 9, 0]] },
    [A2]: { 'wtlb2:e31': [[1, 0, 0, 9, 0]], 'wtlb2:e58': [[50, 0, 0, 9, 0]] },
  };

  let loader = null;
  function installFactory() {
    globalThis.__makeLazyLoader = vi.fn((name, path) => {
      const listeners = new Set();
      let version = 0;
      const corpus = {
        loaded: false, error: false,
        subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
        getVersion() { return version; },
        land() { this.loaded = true; version += 1; listeners.forEach((cb) => cb()); },
        fail() { this.error = true; version += 1; listeners.forEach((cb) => cb()); },
      };
      if (name === 'audio-sync-sections') loader = { name, path, corpus, load: vi.fn(() => new Promise(() => {})) };
      return { name, path, corpus, load: () => new Promise(() => {}), ...(name === 'audio-sync-sections' ? loader : {}) };
    });
  }
  const titles = () => AudioPlayer.getState().queue.map((t) => t.title);

  beforeEach(() => {
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = {};
    globalThis.AUDIO_SECTIONS = { wtlb2: HAND };
    globalThis.COL_BY_KEY = new Map([['wtlb2', { volKey: 'wtlb2', label: 'Words To Live By: Part Two', kind: 'wtlb' }]]);
    globalThis.colLetterArr = () => ENTRIES;
    localStorage.removeItem('vot-audio-pos');
    AudioPlayer.stop();
  });

  afterEach(() => {
    AudioPlayer.stop();
    resetSyncLoadersForTests();
    loader = null;
    for (const k of ['Audio', 'AUDIO_MANIFEST', 'AUDIO_SECTIONS', 'AUDIO_SYNC_SECTIONS', 'COL_BY_KEY', 'colLetterArr',
      '__makeLazyLoader']) delete globalThis[k];
    localStorage.removeItem('vot-audio-pos');
    vi.restoreAllMocks();
  });

  describe('syncedSections: a compilation list labelled from its synced rows', () => {
    it('with the timings in, names the entries each file reads, and hands back the same array until they change', () => {
      globalThis.AUDIO_SYNC_SECTIONS = TABLE;
      const first = syncedSections(HAND);
      expect(first.map((s) => s[0])).toEqual(['Section 1 · Intro–30', 'Section 2 · 31–58']);
      expect(first[0][1]).toBe(A1);
      expect(syncedSections(HAND)).toBe(first);
      // Another list is its own cache entry; new timings are worked out again.
      const copy = HAND.map((s) => [...s]);
      expect(syncedSections(copy)).not.toBe(first);
      expect(syncedSections(copy)).toEqual(first);
      globalThis.AUDIO_SYNC_SECTIONS = { ...TABLE };
      const again = syncedSections(HAND);
      expect(again).not.toBe(first);
      expect(again).toEqual(first);
    });
  });

  describe('the player names a compilation by what it reads', () => {
    it('queued before the timings land: names only, then the synced range once they do', () => {
      installFactory();
      AudioPlayer.playSection('wtlb2', 1, 'Words To Live By: Part Two');
      expect(titles()).toEqual(['Section 2']);
      globalThis.AUDIO_SYNC_SECTIONS = TABLE;
      loader.corpus.land();
      expect(titles()).toEqual(['Section 2 · 31–58']);
    });
  });
});

describe('the letter under the clock', () => {
  ownPlayer();
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      FakeAudio.last = this;
      this._src = ''; this.currentTime = 0; this.duration = 0; this.paused = true; this.readyState = 0;
      this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
    play() { this.paused = false; this.readyState = 4; this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }

  /* The align lane's two-asset fixture (as in audio-player.test.js). */
  const PART1_ID = '1U0xmOIDAo6Q99aZMeKh-3CYVDninq62g';
  const SECTIONS_FIXTURE = {
    [PART1_ID]: {
      'wtlb1:introduction': [[4.2, 0, -1, -1, 0], [5.31, 0, 30, 50, 0], [6.97, 0, 58, 91, 0], [12.66, 0, 99, 131, 0]],
      'wtlb1:come-love-awaits-you': [[61.0, 0, 0, 54, 0], [66.16, 1, 0, 40, 0], [69.32, 1, 42, 82, 0], [72.5, 2, 0, 33, 0]],
      'wtlb1:crowning-glory': [[118.5, 0, 0, 40, 0], [121.7, 1, 0, 50, 0], [125.34, 1, 52, 90, 0]],
    },
  };
  const SECTIONS_MANIFEST = {
    wtlb1: [['Part 1 · Intro–19', PART1_ID, 'V'], ['Part 2 · 20–39', '1LTCwtvaNo8aqhyYBltky8cwfmVFe46su', 'V']],
  };
  const WTLB1 = { volKey: 'wtlb1', label: 'Words To Live By: Part One', readKey: 'wtlb1' };
  const ITEMS = {
    wtlb1: [
      { id: 'introduction', title: 'Introduction' },
      { id: 'come-love-awaits-you', title: 'Come, Love Awaits You' },
      { id: 'crowning-glory', title: 'Crowning Glory' },
    ],
  };
  const FILE_END = 130;

  class FakeMetadata { constructor(init) { Object.assign(this, init); } }

  let listened;
  let completions;
  let nowPlaying;
  let session;

  /** The element reports a clock, the way a real one does ~4 times a second. */
  const tick = (t) => { const el = FakeAudio.last; el.duration = FILE_END; el.currentTime = t; el.dispatchEvent(new Event('timeupdate')); };
  /** Play continuously from `a` to `b` in quarter-second steps. */
  const playThrough = (a, b) => { for (let t = a; t <= b + 1e-9; t += 0.25) tick(+t.toFixed(2)); };
  const startPart1 = () => AudioPlayer.playSection('wtlb1', 0, WTLB1.label);

  beforeEach(() => {
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = {};
    globalThis.AUDIO_SECTIONS = SECTIONS_MANIFEST;
    globalThis.AUDIO_SYNC_SECTIONS = SECTIONS_FIXTURE;
    globalThis.COL_BY_KEY = new Map([['wtlb1', WTLB1]]);
    globalThis.colLetterArr = (col) => ITEMS[col.volKey] || [];
    listened = vi.fn();
    globalThis.__votAudioListened = listened;
    completions = 0;
    globalThis.AudioLibraryStore = { countCompletion: () => { completions += 1; return completions; } };
    nowPlaying = vi.fn();
    window.AndroidBridge = { setAudioActive: vi.fn(), setAudioNowPlaying: nowPlaying };
    session = { metadata: null, playbackState: 'none', setActionHandler: vi.fn(), setPositionState: vi.fn() };
    Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true });
    globalThis.MediaMetadata = FakeMetadata;
    localStorage.removeItem('vot-audio-pos');
    AudioPlayer.stop();
  });

  afterEach(() => {
    AudioPlayer.stop();
    for (const k of ['Audio', 'AUDIO_MANIFEST', 'AUDIO_SECTIONS', 'AUDIO_SYNC_SECTIONS', 'COL_BY_KEY', 'colLetterArr',
      '__votAudioListened', 'AudioLibraryStore', 'MediaMetadata', '__votAudioArbiter']) delete globalThis[k];
    delete window.AndroidBridge;
    delete navigator.mediaSession;
    localStorage.removeItem('vot-audio-pos');
  });

  describe('liveLetter(): the letter a compilation is reading', () => {
    it('names the letter under the clock, and nothing during the file intro', () => {
      startPart1();
      tick(2);
      expect(AudioPlayer.liveLetter()).toBe(null);
      tick(5);
      expect(AudioPlayer.liveLetter()).toEqual({ key: 'wtlb1:introduction', title: 'Introduction' });
      tick(63);
      expect(AudioPlayer.liveLetter()).toEqual({ key: 'wtlb1:come-love-awaits-you', title: 'Come, Love Awaits You' });
    });
  });

  describe('the media card follows the letter', () => {
    it('the Android card is re-sent on a letter boundary, not on every tick inside a letter', () => {
      startPart1();
      tick(5);
      const atIntro = nowPlaying.mock.calls.length;
      expect(nowPlaying.mock.calls[atIntro - 1][0]).toBe('Introduction');
      playThrough(5.25, 20);
      // whole-second ticks re-sync nothing natively (the card interpolates on its own); only a new letter does
      expect(nowPlaying.mock.calls.length, 'no re-send inside one letter').toBe(atIntro);
      tick(61.1);
      expect(nowPlaying.mock.calls.length).toBe(atIntro + 1);
      expect(nowPlaying.mock.calls[atIntro][0]).toBe('Come, Love Awaits You');
    });
  });

  describe('each letter heard through a compilation is credited', () => {
    it('a letter played through is credited when the clock walks into the next one', () => {
      startPart1();
      playThrough(0, 61.25);
      expect(listened).toHaveBeenCalledTimes(1);
      expect(listened).toHaveBeenCalledWith('wtlb1', 'introduction', 0);
    });

    it('a letter skipped by a seek is not credited', () => {
      startPart1();
      playThrough(0, 62);                                // introduction credited, come-love-awaits-you begun
      listened.mockClear();
      AudioPlayer.seek(117);                             // jump over most of come-love-awaits-you
      playThrough(117, 119);                             // walk into crowning-glory
      expect(listened).not.toHaveBeenCalled();
    });
  });
});

describe('the skip buttons', () => {
  ownPlayer();
  afterEach(async () => {
    AudioPlayer.setSkipSeconds(10);
    delete window.AndroidBridge;
    await Promise.resolve();
  });

  describe('the skip step', () => {
    it('keeps a typed or stored value to 5-60 whole seconds; anything not a number is the default', () => {
      expect(AudioPlayer.clampSkipSeconds(12.4)).toBe(12);
      expect(AudioPlayer.clampSkipSeconds('30')).toBe(30);
      expect(AudioPlayer.clampSkipSeconds(1)).toBe(5);
      expect(AudioPlayer.clampSkipSeconds(600)).toBe(60);
      for (const v of [undefined, null, '', 'ten', NaN, {}]) expect(AudioPlayer.clampSkipSeconds(v)).toBe(10);
    });
  });
});

describe("the sleep timer's last seconds", () => {
  ownPlayer();
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      FakeAudio.last = this;
      this._src = ''; this.currentTime = 0; this.duration = 0; this.paused = true; this.readyState = 0;
      this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1; this.volume = 1;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
    play() { this.paused = false; this.readyState = 4; this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }

  const el = () => FakeAudio.last;
  /** A timeupdate at clock `t` (the element fires these ~4 times a second while playing). */
  const tick = (t, duration = 600) => { el().duration = duration; el().currentTime = t; el().dispatchEvent(new Event('timeupdate')); };
  const play = () => AudioPlayer.playLetter({ volKey: 'one', letter: { id: 'a', title: 'A' }, collectionLabel: 'Volume One' });

  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = { 'one:a': [['idA', 'B']], 'one:b': [['idB', 'B']] };
    localStorage.removeItem('vot-audio-pos');
    AudioPlayer.stop();
    AudioPlayer.setPlaybackRate(1);   // the reading speed outlives stop(): one test plays at 2x
  });
  afterEach(() => {
    AudioPlayer.stop();
    vi.useRealTimers();
    for (const k of ['Audio', 'AUDIO_MANIFEST', '__votAudioArbiter']) delete globalThis[k];
    localStorage.removeItem('vot-audio-pos');
  });

  describe('the countdown sleep timer fades out', () => {
    it('full voice until the last stretch, a falling volume through it, the pause on time, full volume after', () => {
      play();
      AudioPlayer.setSleepTimer(1);                        // 60 s
      vi.advanceTimersByTime(30000); tick(30);
      expect(el().volume, '30 s left: untouched').toBe(1);
      vi.advanceTimersByTime(20000); tick(50);
      expect(el().volume, '10 s left: halfway down a 20 s fade').toBeCloseTo(0.5, 1);
      vi.advanceTimersByTime(8000); tick(58);
      expect(el().volume).toBeLessThan(0.2);
      vi.advanceTimersByTime(2000);                        // the deadline
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(el().volume, 'the next Play is at full voice').toBe(1);
    });

    it('clearing the timer in the middle of the fade brings the voice straight back', () => {
      play();
      AudioPlayer.setSleepTimer(1);
      vi.advanceTimersByTime(50000); tick(50);
      expect(el().volume).toBeLessThan(1);
      AudioPlayer.clearSleepTimer();
      expect(el().volume).toBe(1);
      tick(51);
      expect(el().volume).toBe(1);
    });
  });
});

describe('sleep at the end of the queue', () => {
  ownPlayer();
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      FakeAudio.last = this;
      this._src = ''; this.currentTime = 0; this.duration = 0; this.paused = true; this.readyState = 0;
      this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1; this.volume = 1; this.ended = false;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.ended = false; this.playbackRate = this.defaultPlaybackRate; }
    // A real element (and native's ENDED, NativeAudioController) seeks an ended recording to 0 on play().
    play() { if (this.ended) { this.ended = false; this.currentTime = 0; } this.paused = false; this.readyState = 4; this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }

  const el = () => FakeAudio.last;
  const end = () => { el().duration = 300; el().currentTime = 300; el().ended = true; el().paused = true; el().dispatchEvent(new Event('ended')); };
  const ITEMS = { one: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], two: [{ id: 'c', title: 'C' }] };
  const playRun = () => AudioPlayer.playCollection({ volKey: 'one', items: ITEMS.one, collectionLabel: 'Volume One' });
  const toastText = () => (document.getElementById('vot-toast-audio') || {}).textContent || '';

  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = { 'one:a': [['idA', 'B']], 'one:b': [['idB', 'B']], 'two:c': [['idC', 'B']] };
    globalThis.COLLECTIONS = [{ volKey: 'one', cardId: 'c1', label: 'Volume One' }, { volKey: 'two', cardId: 'c2', label: 'Volume Two' }];
    globalThis.COL_BY_KEY = new Map([['one', { volKey: 'one' }], ['two', { volKey: 'two' }]]);
    globalThis.colLetterArr = (col) => ITEMS[col.volKey] || [];
    localStorage.removeItem('vot-audio-pos');
    AudioPlayer.stop();
  });

  afterEach(() => {
    AudioPlayer.stop();
    document.body.innerHTML = '';
    delete globalThis.COLLECTIONS; delete globalThis.COL_BY_KEY; delete globalThis.colLetterArr;
    vi.useRealTimers();
  });

  describe('sleep at the end of the queue', () => {
    it('plays out what is queued, does not run on into the next collection, and pauses at the last end', () => {
      playRun();
      expect(AudioPlayer.setSleepAtQueueEnd()).toBe(true);
      expect(AudioPlayer.getState().sleepAtQueueEnd).toBe(true);
      end();   // A ends: B starts, the run is NOT extended into Volume Two
      const s = AudioPlayer.getState();
      expect(s.qi).toBe(1);
      expect(s.queue.map((t) => t.key)).toEqual(['one:a', 'one:b']);
      expect(s.status).not.toBe('paused');
      end();   // B ends: the queue is spent, the sleep fires
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(AudioPlayer.getState().sleepAtQueueEnd).toBe(false);
      expect(AudioPlayer.getState().qi).toBe(1);
      expect(toastText()).toMatch(/sleep timer/i);
    });
  });

  describe('Play 15 more minutes', () => {
    it('the countdown ending offers it; the tap plays on with a 15-minute timer', () => {
      playRun();
      AudioPlayer.setSleepTimer(30);
      vi.advanceTimersByTime(30 * 60000);
      expect(AudioPlayer.getState().status).toBe('paused');
      const btn = document.querySelector('#vot-toast-audio button');
      expect(btn && btn.textContent).toMatch(/15/);
      btn.click();
      const s = AudioPlayer.getState();
      expect(s.status).not.toBe('paused');
      expect(s.sleepMinutes).toBe(15);
      expect(AudioPlayer.getSleepRemainingSeconds()).toBeGreaterThan(14 * 60);
    });
  });

  describe('Play after a sleep that ended with the recording', () => {
    it('moves on to the next recording instead of replaying the one just heard', () => {
      playRun();
      AudioPlayer.setSleepAtTrackEnd();
      end();   // A ends: paused at its end
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(AudioPlayer.getState().qi).toBe(0);
      AudioPlayer.toggle();
      const s = AudioPlayer.getState();
      expect(s.qi).toBe(1);
      expect(el().src).toContain('idB');
      expect(s.status).not.toBe('paused');
    });
  });
});

describe('Up next changed by hand', () => {
  ownPlayer();
  class FakeAudio extends EventTarget {
    constructor() {
      super();
      FakeAudio.last = this;
      this._src = ''; this.currentTime = 0; this.duration = 0; this.paused = true; this.readyState = 0;
      this.preload = ''; this.error = null; this.defaultPlaybackRate = 1; this.playbackRate = 1; this.volume = 1;
    }
    get src() { return this._src; }
    set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
    play() { this.paused = false; this.readyState = 4; this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }

  const ITEMS = { one: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }], two: [{ id: 'd', title: 'D' }] };
  const keys = () => AudioPlayer.getState().queue.map((t) => t.key + (t.partLabel ? '#' + t.partLabel : ''));
  const playRun = () => AudioPlayer.playCollection({ volKey: 'one', items: ITEMS.one, collectionLabel: 'Volume One' });
  const trackOf = (volKey, id) => AudioPlayer.playbackTracks(volKey, { id, title: id.toUpperCase() }, volKey === 'two' ? 'Volume Two' : 'Volume One');

  beforeEach(() => {
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = {
      'one:a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']], 'one:b': [['idB', 'B']], 'one:c': [['idC', 'B']], 'two:d': [['idD', 'B']],
    };
    globalThis.COLLECTIONS = [{ volKey: 'one', cardId: 'c1', label: 'Volume One' }, { volKey: 'two', cardId: 'c2', label: 'Volume Two' }];
    globalThis.COL_BY_KEY = new Map([['one', { volKey: 'one' }], ['two', { volKey: 'two' }]]);
    globalThis.colLetterArr = (col) => ITEMS[col.volKey] || [];
    localStorage.removeItem('vot-audio-pos');
    AudioPlayer.stop();
  });

  afterEach(() => {
    AudioPlayer.stop();
    delete globalThis.COLLECTIONS; delete globalThis.COL_BY_KEY; delete globalThis.colLetterArr;
  });

  describe('insertUpcoming (the swipe-remove Undo)', () => {
    it('puts a removed row back where it was', () => {
      playRun();
      const before = keys();
      const removed = AudioPlayer.getState().queue[3];
      AudioPlayer.removeUpcoming(3);
      expect(AudioPlayer.insertUpcoming(3, removed)).toBe(true);
      expect(keys()).toEqual(before);
    });
  });

  describe('Clear upcoming, with Undo', () => {
    it('brings back the rows and the run on into the site order', () => {
      playRun();
      const before = keys();
      const token = AudioPlayer.clearUpcomingWithUndo();
      expect(keys()).toEqual(['one:a#Part 1']);
      expect(AudioPlayer.undoClearUpcoming(token)).toBe(true);
      expect(keys()).toEqual(before);
      // the run still continues into Volume Two when it is spent
      AudioPlayer.playAt(3);
      expect(keys()).toContain('two:d');
    });
  });

  describe('Play next, Add to Up next', () => {
    it('Play next lands after the playing letter, after all its parts', () => {
      playRun();
      expect(AudioPlayer.playNext(trackOf('two', 'd'))).toBe(true);
      expect(keys()).toEqual(['one:a#Part 1', 'one:a#Part 2', 'two:d', 'one:b', 'one:c']);
      expect(AudioPlayer.getState().qi).toBe(0);
      expect(AudioPlayer.getState().sourceMode).toBe('custom');
    });

    it('Add to Up next lands behind what was added before, ahead of the rest of the volume', () => {
      playRun();
      expect(AudioPlayer.addToQueue(trackOf('two', 'd'))).toBe(true);
      AudioPlayer.addToQueue(trackOf('one', 'c'));
      expect(keys()).toEqual(['one:a#Part 1', 'one:a#Part 2', 'two:d', 'one:c', 'one:b', 'one:c']);
    });
  });

  describe('another recording started over a list of one\u2019s own', () => {
    const offer = () => { const t = document.getElementById('vot-toast-up-next-replaced'); return t && t.classList.contains('show') ? t : null; };
    beforeEach(() => { document.body.innerHTML = ''; });

    it('replaces it, and Undo brings back every row and goes on where it was', () => {
      AudioPlayer.playTrack(trackOf('two', 'd')[0]);
      AudioPlayer.addToQueue(trackOf('one', 'c'));
      AudioPlayer.addToQueue(trackOf('one', 'b'));
      const mine = keys();
      const el = FakeAudio.last;
      el.duration = 300;
      el.dispatchEvent(new Event('loadedmetadata'));
      el.currentTime = 42;
      el.dispatchEvent(new Event('timeupdate'));
      playRun();
      expect(keys()[0]).toBe('one:a#Part 1');
      expect(offer().textContent).toBe('Up next replacedUndo');
      offer().querySelector('button').click();
      expect(keys()).toEqual(mine);
      expect(AudioPlayer.getState().qi).toBe(0);
      expect(AudioPlayer.getState().status).toBe('playing');
      FakeAudio.last.duration = 300;
      FakeAudio.last.dispatchEvent(new Event('loadedmetadata'));
      expect(Math.round(FakeAudio.last.currentTime)).toBe(42);
      expect(offer()).toBeNull();
    });
  });
});

describe('another voice', () => {
  class FakeAudio extends EventTarget {
    constructor(src) {
      super();
      FakeAudio.all.push(this);
      this._src = src || '';
      this.currentTime = 0;
      this.readyState = 0;
      this.duration = 0;
      this.paused = true;
      this.ended = false;
      this.loop = false;
      this.preload = '';
      this.error = null;
      this.defaultPlaybackRate = 1;
      this.playbackRate = 1;
      this.loads = [];
    }
    get src() { return this._src; }
    set src(v) {
      this._src = v; this.currentTime = 0; this.readyState = 0; this.duration = NaN; this.ended = false; this.paused = true; this.error = null;
      this.loads.push(v);
      this.dispatchEvent(new Event('timeupdate'));   // the load algorithm's, at 0
      this.dispatchEvent(new Event('durationchange'));
    }
    play() { this.paused = false; if (this.readyState < 3) this.dispatchEvent(new Event('waiting')); return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }
  FakeAudio.all = [];

  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  const ITEMS = ['a', 'b', 'c', 'd'].map((id) => ({ id, title: 'Letter ' + id.toUpperCase() }));
  const setAll = (o) => { for (const k of Object.keys(o)) globalThis[k] = o[k]; };
  const GLOBALS = {
    // a: two parts by Benjamin, one file by the computer voice. b: only Benjamin. c, d: both.
    AUDIO_MANIFEST: { 'one:a': [['a1', 'B', 'Part 1'], ['a2', 'B', 'Part 2']], 'one:b': [['b', 'B']], 'one:c': [['c', 'B']], 'one:d': [['d', 'B']] },
    AUDIO_ALTERNATES: { 'one:a': [['V', [['av']]]], 'one:c': [['V', [['cv']]]], 'one:d': [['V', [['dv']]]] },
    AUDIO_SYNC: { 'one:a': [[4, 0, 0, 40, 0], [60, 1, 0, 30, 0], [3, 2, 0, 50, 1], [80, 2, 51, 90, 1]], 'one:c': [[1, 0, 0, 20, 0], [50, 0, 21, 60, 0]] },
    AUDIO_SYNC_ALT: { av: [[2, 0, 0, 40, 0], [41, 1, 0, 30, 0], [90, 2, 0, 50, 0], [140, 2, 51, 90, 0]], cv: [[2, 0, 0, 20, 0], [70, 0, 21, 60, 0]] },
    BIBLE_AUDIO_BOOKS: [['jonah', 'Jonah']],
    BIBLE_AUDIO_MANIFEST: {
      'bible-brm-kjv:jonah': [1, 2, 3].map((n) => ['brm1_jonah_00' + n, '', 'Chapter ' + n]),
      'bible-wop-nkjv:jonah': [1, 2, 3].map((n) => ['wop1_jonah_00' + n, '', 'Chapter ' + n]),
    },
    BIBLE_SYNC_BRM_KJV: { jonah: { 2: [300, 4000, 9000] } },
    BIBLE_SYNC_WOP_NKJV: { jonah: { 2: [900, 6000, 12000] } },
    COL_BY_KEY: new Map([['one', { volKey: 'one' }]]),
    colPreface: () => null,
    colLetterArr: () => ITEMS,
  };
  let AudioPlayer;
  const st = () => AudioPlayer.getState();
  const main = () => FakeAudio.all[0];
  const names = () => st().queue.map((t) => t.url.split('/').pop().replace('.mp3', ''));
  const snap = () => JSON.parse(localStorage.getItem('vot-audio-pos') || 'null');
  async function boot() {
    FakeAudio.all = [];
    vi.resetModules();
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  }
  /** The recording loads, goes to where it was headed and sounds. */
  function sounds(d = 600) {
    const a = main();
    a.duration = d; a.readyState = 4;
    for (const n of ['loadedmetadata', 'durationchange', 'playing', 'timeupdate']) a.dispatchEvent(new Event(n));
  }
  function at(t) { main().currentTime = t; main().dispatchEvent(new Event('timeupdate')); }
  const volume = (startId = 'a') => {
    AudioPlayer.playCollection({ volKey: 'one', items: ITEMS, collectionLabel: 'Volume One', startId });
    sounds();
  };

  beforeEach(async () => {
    globalThis.Audio = FakeAudio;
    setAll(GLOBALS);
    localStorage.removeItem('vot-audio-pos');
    delete window.AndroidBridge;
    await boot();
  });
  afterEach(() => {
    AudioPlayer.stop();
    const arbiter = globalThis.__votAudioArbiter;
    if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
    for (const k of [...Object.keys(GLOBALS), '__votAudioArbiter', 'Audio', 'AudioPositionsStore', 'AudioLibraryStore', '__makeLazyLoader']) delete globalThis[k];
  });

  describe('audio-player — another voice in the middle of a letter', () => {
    it('goes on from the sentence being read, in the voice picked', () => {
      volume();
      at(75);   // the second block, 15 s in
      expect(AudioPlayer.switchVoiceInPlace({ volKey: 'one', reader: 'V' })).toBe(true);
      expect(main().src).toBe(URL_OF('av'));
      expect(st().time).toBeCloseTo(40.7);   // the clock says so at once
      sounds(200);
      expect(main().currentTime).toBeCloseTo(40.7);
      expect(st().status).toBe('playing');
    });

    it('comes back after a restart in the same voice, at the same place, with the rest in it too', async () => {
      volume();
      AudioPlayer.switchVoiceInPlace({ volKey: 'one', reader: 'V' });
      sounds(200);
      at(120);
      AudioPlayer.toggle();
      main().dispatchEvent(new Event('pause'));
      expect(snap()).toMatchObject({ mode: 'collection', reader: 'V', startReader: 'V' });
      await boot();
      AudioPlayer.toggle();
      await vi.waitFor(() => expect(main() && main().src).toBe(URL_OF('av')));
      expect(names()).toEqual(['av', 'b', 'cv', 'dv']);
      expect(st().time).toBeCloseTo(120);
    });
  });

  describe('audio-player — another edition in the middle of a chapter', () => {
    it('goes on from the same verse, the chapters after it follow, and a restart rebuilds that edition', () => {
      AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', chapterNum: 2, label: 'KJV' });
      sounds();
      at(50);
      expect(AudioPlayer.switchVoiceInPlace({ volKey: 'bible-wop-nkjv', label: 'NKJV' })).toBe(true);
      expect(names()).toEqual(['wop1_jonah_002', 'wop1_jonah_003']);
      expect(st().time).toBeCloseTo(59.7);
      expect(snap()).toMatchObject({ mode: 'collection', volKey: 'bible-wop-nkjv', startKey: 'bible-wop-nkjv:jonah', label: 'NKJV' });
    });
  });
});

describe('a signal that goes', () => {
  class FakeAudio extends EventTarget {
    constructor(src) {
      super();
      FakeAudio.all.push(this);
      this._src = src || '';
      this.currentTime = 0;
      this.readyState = 0;
      this.duration = 0;
      this.paused = true;
      this.ended = false;
      this.loop = false;
      this.preload = '';
      this.error = null;
      this.defaultPlaybackRate = 1;
      this.playbackRate = 1;
      this.loads = [];
    }
    get src() { return this._src; }
    set src(v) {
      this._src = v; this.currentTime = 0; this.readyState = 0; this.duration = NaN; this.ended = false; this.paused = true; this.error = null;
      this.loads.push(v);
      this.dispatchEvent(new Event('loadstart'));
      this.dispatchEvent(new Event('timeupdate'));   // the load algorithm's, at 0
      this.dispatchEvent(new Event('durationchange'));
    }
    play() { this.paused = false; if (this.readyState < 3) this.dispatchEvent(new Event('waiting')); return Promise.resolve(); }
    pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
    load() {}
    removeAttribute(name) { if (name === 'src') this._src = ''; }
  }
  FakeAudio.all = [];

  const MANIFEST = {
    'vol1:letter-a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']],
    'vol1:letter-c': [['idC', 'T']],
    'vol1:letter-d': [['idD1', 'B', 'Part 1'], ['idD2', 'B', 'Part 2'], ['idD3', 'B', 'Part 3']],
  };
  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 15; SM-S901U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Mobile Safari/537.36';
  const realUA = navigator.userAgent;

  let AudioPlayer;
  let online;
  const st = () => AudioPlayer.getState();
  const main = () => FakeAudio.all[0];
  const toast = () => { const t = document.getElementById('vot-toast-audio') || document.querySelector('.vot-toast'); return t ? t.textContent : null; };

  function setOnline(v) {
    online = v;
    window.dispatchEvent(new Event(v ? 'online' : 'offline'));
  }
  /** The recording loads and sounds at wherever it was headed. */
  function sounds(d = 600) {
    const a = main();
    a.duration = d; a.readyState = 4;
    a.dispatchEvent(new Event('loadedmetadata'));
    a.dispatchEvent(new Event('durationchange'));
    a.dispatchEvent(new Event('playing'));
    a.dispatchEvent(new Event('timeupdate'));
  }
  function at(t) { main().currentTime = t; main().dispatchEvent(new Event('timeupdate')); }
  function end() { const a = main(); a.ended = true; a.paused = true; a.dispatchEvent(new Event('pause')); a.dispatchEvent(new Event('ended')); }
  function fails(code = 4) { main().error = { code }; main().dispatchEvent(new Event('error')); }

  beforeEach(async () => {
    vi.useFakeTimers();
    FakeAudio.all = [];
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = MANIFEST;
    localStorage.removeItem('vot-audio-pos');
    URL.createObjectURL = vi.fn(() => 'blob:silence');
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => ANDROID_CHROME });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
    online = true;
    delete window.AndroidBridge;
    vi.resetModules();
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    sounds();
  });

  afterEach(() => {
    AudioPlayer.stop();
    delete document.visibilityState;
    vi.useRealTimers();
    const arbiter = globalThis.__votAudioArbiter;
    if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
    delete globalThis.__votAudioArbiter;
    delete globalThis.AUDIO_MANIFEST;
    delete globalThis.Audio;
    delete URL.createObjectURL;
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => realUA });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
  });

  describe('audio-player — waiting for the connection', () => {
    it('a tunnel at the end of a recording: it waits on the next one and plays it when the connection is back', () => {
      setOnline(false);
      at(599);
      end();
      fails();
      expect(st()).toMatchObject({ qi: 1, status: 'loading', waiting: true, failed: null });
      expect(toast()).toMatch(/offline.*back/i);
      const before = main().loads.length;
      vi.advanceTimersByTime(60000);
      expect(main().loads.length).toBe(before);   // the browser says offline: nothing to try
      setOnline(true);
      vi.advanceTimersByTime(500);
      expect(main().loads.length).toBe(before + 1);
      expect(main().src).toBe(URL_OF('idA2'));
      sounds();
      expect(st()).toMatchObject({ qi: 1, status: 'playing', waiting: false });
    });

    it('dropped partway through: it goes on from where it stopped, however many tries it takes', () => {
      at(200);
      fails(2);
      expect(st()).toMatchObject({ qi: 0, status: 'loading', waiting: true, time: 200, duration: 600 });
      vi.advanceTimersByTime(3000);          // the browser never said offline: the clock tries
      fails(4);
      vi.advanceTimersByTime(6000);
      fails(4);
      expect(st()).toMatchObject({ waiting: true, time: 200, duration: 600 });
      vi.advanceTimersByTime(12000);
      sounds();
      expect(st()).toMatchObject({ status: 'playing', waiting: false, time: 200 });
      expect(main().currentTime).toBe(200);
    });

    it('runs dry with no error: after 20 s with no data it waits and loads afresh', () => {
      at(200);
      main().readyState = 2;
      main().dispatchEvent(new Event('waiting'));
      vi.advanceTimersByTime(10000);
      main().dispatchEvent(new Event('progress'));   // a trickle is not a lost connection
      vi.advanceTimersByTime(12000);
      expect(st().waiting).toBe(false);
      const before = main().loads.length;
      vi.advanceTimersByTime(8000);
      expect(st()).toMatchObject({ status: 'loading', waiting: true, time: 200 });
      expect(main().loads.length).toBe(before + 1);
      sounds();
      expect(main().currentTime).toBe(200);
    });

    it('slow is not silent: with a little coming all the time it is left alone', () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      AudioPlayer.seek(200);
      const a = main(), before = a.loads.length;
      a.duration = 600; a.readyState = 1;
      a.dispatchEvent(new Event('loadedmetadata'));
      for (let i = 0; i < 12; i++) { vi.advanceTimersByTime(10000); a.dispatchEvent(new Event('progress')); }
      expect(st()).toMatchObject({ status: 'loading', waiting: false });
      expect(a.loads.length).toBe(before);
    });

    it('nothing at all comes: begun again once after 20 s, as a hung start needs, and after 20 more it is waited for', () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      const before = main().loads.length;
      vi.advanceTimersByTime(19999);
      expect(main().loads.length).toBe(before);
      vi.advanceTimersByTime(1);
      expect(main().loads.length).toBe(before + 1);
      vi.advanceTimersByTime(19999);
      expect(st()).toMatchObject({ status: 'loading', waiting: false });
      vi.advanceTimersByTime(1);
      expect(st().waiting).toBe(true);              // the bar says so, and it tries on the clock
      vi.advanceTimersByTime(3000);
      expect(main().loads.length).toBe(before + 2);
      sounds();
      expect(st()).toMatchObject({ status: 'playing', waiting: false });
    });

    it('pause ends the wait: nothing starts by itself afterwards', () => {
      at(200);
      fails(2);
      AudioPlayer.toggle();
      expect(st()).toMatchObject({ status: 'paused', waiting: false });
      const before = main().loads.length;
      setOnline(false);
      setOnline(true);
      vi.advanceTimersByTime(60000);
      expect(main().loads.length).toBe(before);
      AudioPlayer.toggle();                  // and Play goes on from the place
      sounds();
      expect(main().currentTime).toBe(195);   // a minute on, a few words back
    });

    it('gives up after ten minutes: paused at the place, with the reason', () => {
      at(200);
      setOnline(false);
      fails(2);
      vi.advanceTimersByTime(9 * 60000);
      expect(st().waiting).toBe(true);
      vi.advanceTimersByTime(2 * 60000);
      expect(st()).toMatchObject({ status: 'paused', waiting: false, failed: 'offline', time: 200 });
      const before = main().loads.length;
      setOnline(true);
      vi.advanceTimersByTime(60000);
      expect(main().loads.length).toBe(before);
    });

    it('a recording gone from the release is passed over; one asked for by itself says so and stops', async () => {
      vi.stubGlobal('fetch', vi.fn(async (/** @type {string} */ u) => (/idD2|idC/.test(u) ? { ok: false, status: 404 } : { ok: true, status: 200 })));
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-d', title: 'Letter D' } });
      sounds();
      at(599);
      end();
      fails();
      await vi.advanceTimersByTimeAsync(0);
      expect(main().src).toBe(URL_OF('idD3'));
      expect(toast()).toMatch(/Playing the next one/);
      AudioPlayer.stop();
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      fails();
      await vi.advanceTimersByTimeAsync(0);
      expect(st()).toMatchObject({ status: 'paused', waiting: false, failed: 'load' });
      // Safari calls it no failure: it stalls, and nothing more comes
      for (const [id, title, is] of [['letter-c', 'Letter C', { status: 'paused', failed: 'load' }], ['letter-a', 'Letter A', { status: 'loading', failed: null }]]) {
        AudioPlayer.stop();
        AudioPlayer.playLetter({ volKey: 'vol1', letter: { id, title } });
        main().dispatchEvent(new Event('stalled'));
        await vi.advanceTimersByTimeAsync(0);
        expect(st(), /** @type {string} */ (title)).toMatchObject(is);
      }
      vi.unstubAllGlobals();
    });

    it('a place moved while waiting is the place it goes on from', () => {
      at(200);
      fails(2);
      AudioPlayer.seek(340);
      vi.advanceTimersByTime(3000);
      sounds();
      expect(main().currentTime).toBe(340);
    });
  });
});

describe("a recording that took another's place", () => {
  const OLD = '1OldReadingOfTheBridegroom0000001', NEW = '1NewReadingOfTheBridegroom0000001';
  const url = (/** @type {string} */ id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  const row = (/** @type {string} */ id, over = {}) => ({ key: 'wtlb2:the-bridegroom', title: 'The Bridegroom', sub: 'Part Two', url: url(id), readerCode: 'B', partLabel: null, ...over });

  /** @param {(v: any) => any} normalize @param {any} data */
  function holder(normalize, data) {
    let cache = normalize(data);
    return {
      ready: true,
      _hydrate: vi.fn(() => Promise.resolve()),
      isReady() { return this.ready; },
      get: () => normalize(cache),
      replaceAll: vi.fn((/** @type {any} */ v) => { cache = normalize(v); }),
    };
  }

  const g = /** @type {any} */ (globalThis);
  /** @type {any} */ let library;
  /** @type {any} */ let positions;

  beforeEach(() => {
    vi.resetModules();
    g.AUDIO_MANIFEST = {
      'wtlb2:the-bridegroom': [[NEW, 'B']],
      'study:chapter-1': [['1ChapterOneOfTheStudy00000000001', 'B']],
      'one:a-letter': [['1ALetterAnotherReaderHas00000001', 'T']],
    };
    g.AUDIO_ALTERNATES = { 'one:a-letter': [['V', [['1ALetterInTextToSpeech0000000001']]]] };
    g.AUDIO_REPLACED = { [OLD]: NEW };
    library = g.AudioLibraryStore = holder(normalizeAudioLibrary, {});
    positions = g.AudioPositionsStore = holder(normalizeAudioPositions, {});
  });
  afterEach(() => {
    for (const k of ['AUDIO_MANIFEST', 'AUDIO_ALTERNATES', 'AUDIO_REPLACED', 'AudioLibraryStore', 'AudioPositionsStore', '__votCorpus']) delete g[k];
  });

  const carry = async () => (await import('./audio-player/carry.js')).carryShelves();

  describe('carryShelves', () => {
    it('a place in the reading that was replaced is the place in the new one', async () => {
      positions.replaceAll({ positions: { [url(OLD)]: { t: 123, d: 220, at: 5 } } });
      await carry();
      expect(positions.get().positions).toEqual({ [url(NEW)]: { t: 123, d: 220, at: 5 } });
    });

    it('the star, the history and the volume’s place go on to it; starred in both, it is saved once', async () => {
      library.replaceAll({
        saved: [row(OLD, { savedAt: 5 }), row(NEW, { savedAt: 8 })], recent: [row(OLD, { playedAt: 5 })],
        places: { wtlb2: { ...row(OLD), at: 5, heard: false } }, songSaved: ['abcdef123456'], rate: 1.5, plays: 7,
      });
      await carry();
      const now = library.get();
      expect(now.saved.map((/** @type {any} */ t) => [t.url, t.savedAt])).toEqual([[url(NEW), 8]]);
      expect(now.recent[0].url).toBe(url(NEW));
      expect(now.places.wtlb2.url).toBe(url(NEW));
      expect([now.songSaved, now.rate, now.plays]).toEqual([['abcdef123456'], 1.5, 7]);
    });

    it('writes nothing when there is nothing to carry, before the manifest is in, or over a store not read yet', async () => {
      library.replaceAll({ saved: [row(NEW, { savedAt: 1 })] });
      library.replaceAll.mockClear();
      await carry();
      expect(library.replaceAll).not.toHaveBeenCalled();
      library.replaceAll({ saved: [row(OLD, { savedAt: 1 })] });
      library.replaceAll.mockClear();
      library.ready = false;
      await carry();
      expect(library.replaceAll).not.toHaveBeenCalled();
      library.ready = true;
      delete g.AUDIO_REPLACED;
      await carry();
      expect(library.replaceAll).not.toHaveBeenCalled();
    });
  });
});
