// @ts-nocheck — drives fake media elements in jsdom
/* audio-player — where the listening in a volume goes on (goesOnWith, 12-22): the recording left part-way, the one after
   it once it was heard to its end. A volume's Listen page had only "Play all" from the top, also in its twelfth letter. */

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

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

  it('played once more, it is the place again', () => {
    volume('b');
    AudioPlayer.setSleepAtTrackEnd(true);
    ends();
    volume('b');
    at(100);
    AudioPlayer.stop();
    expect(goesOn('one')).toBe('b');
  });

  it('left in its last seconds, it was heard', () => {
    volume('c');
    at(595);
    AudioPlayer.stop();
    expect(goesOn('one')).toBe('d');
  });

  it('after the last one there is nothing to go on with', () => {
    volume('d');
    AudioPlayer.setSleepAtTrackEnd(true);
    ends();
    expect(goesOn('one')).toBeNull();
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
