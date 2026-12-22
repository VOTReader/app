// @ts-nocheck — drives fake media elements in jsdom
/* audio-player — another voice in the middle (switchVoiceInPlace, 12-22): it goes on from the same words, what was
   heard stays in the list, and what comes next takes the voice too. Until then a voice change started the letter over. */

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

  it('and back again finds the part that has the words', () => {
    volume();
    AudioPlayer.switchVoiceInPlace({ volKey: 'one', reader: 'V' });
    sounds(200);
    at(150);
    AudioPlayer.switchVoiceInPlace({ volKey: 'one', reader: 'B' });
    expect(names().slice(0, 2)).toEqual(['a1', 'a2']);
    expect(st().qi).toBe(1);
    expect(main().src).toBe(URL_OF('a2'));
    expect(st().time).toBeCloseTo(79.7);
  });

  it('is the voice for the rest of the volume too, wherever it has a recording, and what was heard stays', () => {
    volume();
    expect(names()).toEqual(['a1', 'a2', 'b', 'c', 'd']);
    AudioPlayer.playAt(3);
    sounds();
    AudioPlayer.switchVoiceInPlace({ volKey: 'one', reader: 'V' });
    expect(names()).toEqual(['a1', 'a2', 'b', 'cv', 'dv']);
    expect(st().qi).toBe(3);
    expect(st().sourceMode).toBe('collection');   // still the plain run it was: it goes on into the next collection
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

  it('on the bar a restart left, the voice picked is the one that plays, from the same words', async () => {
    volume('c');
    at(55);
    AudioPlayer.toggle();
    main().dispatchEvent(new Event('pause'));
    await boot();
    expect(st()).toMatchObject({ status: 'paused', restoring: true });
    expect(AudioPlayer.switchVoiceInPlace({ volKey: 'one', reader: 'V' })).toBe(true);
    await vi.waitFor(() => expect(main() && main().src).toBe(URL_OF('cv')));
    expect(st().time).toBeCloseTo(69.7);
    expect(names()).toEqual(['cv', 'dv']);
  });

  it('a letter the listener took a part out of keeps its shape', () => {
    volume('c');
    AudioPlayer.playNext({ key: 'one:a', title: 'Letter A', sub: 'Volume One', url: URL_OF('a2'), readerCode: 'B', partLabel: 'Part 2' });
    AudioPlayer.switchVoiceInPlace({ volKey: 'one', reader: 'V' });
    expect(names()).toEqual(['cv', 'a2', 'dv']);
    expect(st().sourceMode).toBe('custom');
  });

  it('leaves no second row on Continue listening for the voice that was changed', async () => {
    const places = new Map();
    globalThis.AudioPositionsStore = { getPosition: (u) => places.get(u) || null, setPosition: (t, at1, d) => places.set(t.url, { t: at1, d }), clearPosition: (u) => places.delete(u) };
    const recordPlace = vi.fn();
    globalThis.AudioLibraryStore = { recordPlayed: vi.fn(), countPlay: vi.fn(), recordPlace, getRate: () => 1 };
    volume('c');
    at(100);
    AudioPlayer.switchVoiceInPlace({ volKey: 'one', reader: 'V' });
    sounds(300);
    expect(places.has(URL_OF('c'))).toBe(false);
    expect(recordPlace).toHaveBeenCalledWith(expect.objectContaining({ url: URL_OF('cv') }), URL_OF('c'));
  });

  it('while the timings load the old voice reads on, and the switch is made from where it is by then', async () => {
    const timings = globalThis.AUDIO_SYNC;
    delete globalThis.AUDIO_SYNC;
    const land = [];
    const corpus = { loaded: false, error: false, subscribe: () => () => {}, getVersion: () => 0 };
    globalThis.__makeLazyLoader = () => ({ corpus, load: () => new Promise((r) => { land.push(r); }) });
    await boot();
    volume();
    at(10);
    expect(AudioPlayer.switchVoiceInPlace({ volKey: 'one', reader: 'V' })).toBe(true);
    expect(main().src).toBe(URL_OF('a1'));
    at(61);
    globalThis.AUDIO_SYNC = timings;
    globalThis.AUDIO_LENGTHS = {};
    land.forEach((r) => r());
    await vi.waitFor(() => expect(main().src).toBe(URL_OF('av')));
    expect(st().time).toBeCloseTo(40.7);
    delete globalThis.AUDIO_LENGTHS;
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
