// @ts-nocheck — drives fake media elements in jsdom
/* audio-player — waiting for the connection (audio-player/wait.js, 12-22). A tunnel at the end of a letter ended the
   listening for good: paused on "Nothing ahead is on this phone", and nothing happened when the connection came back.
   FakeAudio as in audio-player.seam.test.js, keeping every element made (the player's own and the silent one). */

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
};
const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 15; SM-S901U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Mobile Safari/537.36';
const realUA = navigator.userAgent;

let AudioPlayer;
let online;
const st = () => AudioPlayer.getState();
const main = () => FakeAudio.all[0];
const keeper = () => FakeAudio.all.find((a) => a !== main()) || null;
const toast = () => { const t = document.getElementById('vot-toast-audio') || document.querySelector('.vot-toast'); return t ? t.textContent : null; };

function setOnline(v) {
  online = v;
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
}
function setVisible(v) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'visible' : 'hidden') });
  document.dispatchEvent(new Event('visibilitychange'));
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
    expect(toast()).toBe('You’re offline. This plays as soon as the connection is back.');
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

  /* Continue: its length came, the place to go on from never did. Not hung (it has a length) and not dry (it never sounded),
     so nothing watched it: "Loading" for good, and the search and the offline library waited behind it (review of 12-24). */
  it('begun at a place that never comes: it waits and loads afresh, as one that runs dry does', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    AudioPlayer.seek(200);
    const a = main(), before = a.loads.length;
    a.duration = 600; a.readyState = 1;
    a.dispatchEvent(new Event('progress'));
    a.dispatchEvent(new Event('loadedmetadata'));
    expect(a.currentTime).toBe(200);
    vi.advanceTimersByTime(39999);
    expect(st()).toMatchObject({ status: 'loading', waiting: false });
    expect(a.loads.length).toBe(before);
    vi.advanceTimersByTime(1);
    expect(st()).toMatchObject({ status: 'loading', waiting: true, time: 200 });
    expect(a.loads.length).toBe(before + 1);
    sounds();
    expect(st()).toMatchObject({ status: 'playing', waiting: false });
    expect(a.currentTime).toBe(200);
  });

  it('a verse tapped on a line gone silent: the same silence at its place is watched too, not "Loading" for good', () => {
    at(200);
    const a = main();
    a.readyState = 2;
    a.dispatchEvent(new Event('waiting'));
    vi.advanceTimersByTime(9000);
    AudioPlayer.seek(300);
    expect(a.currentTime).toBe(300);
    const before = a.loads.length;
    vi.advanceTimersByTime(30999);
    expect(st()).toMatchObject({ status: 'loading', waiting: false });
    vi.advanceTimersByTime(1);
    expect(st()).toMatchObject({ status: 'loading', waiting: true, time: 300 });
    expect(a.loads.length).toBe(before + 1);
    sounds();
    expect(st()).toMatchObject({ status: 'playing', waiting: false });
    expect(a.currentTime).toBe(300);
  });

  it('its length is here and it has not gone to the place asked for: the clock is that place, not the bit of its beginning Safari plays', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    AudioPlayer.seek(200);
    const a = main();
    a.duration = 600; a.readyState = 4; a.currentTime = 0.13;
    expect(AudioPlayer.getPreciseTime()).toBe(200);
    a.dispatchEvent(new Event('timeupdate'));
    expect(st().time).toBe(200);
    a.dispatchEvent(new Event('loadedmetadata'));
    expect(a.currentTime).toBe(200);
    at(201);
    expect([AudioPlayer.getPreciseTime(), st().time]).toEqual([201, 201]);
  });

  it('a clock that goes on is a sound that plays, also where the browser says only that it waits (WebKit, after a jump)', () => {
    at(200);
    const a = main();
    a.readyState = 2;
    AudioPlayer.seek(300);
    for (const n of ['seeking', 'waiting', 'timeupdate']) a.dispatchEvent(new Event(n));
    expect(st().status).toBe('loading');   // there, and silent yet
    at(300.6);
    expect(st().status).toBe('playing');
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

  it('it has the line to itself until it sounds with enough ahead, and what the app fetches behind it waits', () => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    main().networkState = 2;
    expect(AudioPlayer.needsLine()).toBe(true);
    sounds();
    const ahead = (s) => { main().buffered = { length: 1, start: () => 0, end: () => s }; return AudioPlayer.needsLine(); };
    expect(ahead(5)).toBe(true);
    expect(ahead(40)).toBe(false);
    at(30);
    expect(ahead(40)).toBe(true);                  // the line fell behind
    main().networkState = 1;
    expect(AudioPlayer.needsLine()).toBe(false);   // the browser asks for nothing more of it
    main().networkState = 2;
    AudioPlayer.toggle();
    expect(AudioPlayer.needsLine()).toBe(false);   // paused
  });

  it('a chapter of the Bible is begun again after 20 s too', () => {
    globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:jonah': [['brm1_jonah_001', '', 'Chapter 1']] };
    globalThis.BIBLE_AUDIO_BOOKS = [['jonah', 'Jonah']];
    try {
      expect(AudioPlayer.playBibleBook({ volKey: 'bible-brm-kjv', bookId: 'jonah', label: 'KJV' })).toBe(true);
      const before = main().loads.length;
      vi.advanceTimersByTime(20000);
      expect(main().loads.length).toBe(before + 1);
    } finally { delete globalThis.BIBLE_AUDIO_MANIFEST; delete globalThis.BIBLE_AUDIO_BOOKS; }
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
    expect(main().currentTime).toBe(195);   // a minute on, a few words back (audio-player.pickup.test.js)
  });

  it('a lock screen Pause, a stop and a sleep timer end it too', () => {
    at(200);
    fails(2);
    AudioPlayer.pauseIfPlaying();
    expect(st().waiting).toBe(false);
    AudioPlayer.toggle();
    fails(2);
    expect(st().waiting).toBe(true);
    AudioPlayer.setSleepTimer(1);
    vi.advanceTimersByTime(60000);
    expect(st()).toMatchObject({ status: 'paused', waiting: false });
    AudioPlayer.toggle();
    fails(2);
    AudioPlayer.stop();
    expect(st()).toMatchObject({ status: 'idle', waiting: false });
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

  it('a Next that dies goes back to what was playing, and that goes on when the connection is back', () => {
    at(200);
    AudioPlayer.next();
    fails(4);
    expect(st()).toMatchObject({ qi: 0, status: 'loading', waiting: true, time: 200 });
    vi.advanceTimersByTime(3000);
    expect(main().src).toBe(URL_OF('idA1'));
    sounds();
    expect(main().currentTime).toBe(200);
  });

  it('a place moved while waiting is the place it goes on from', () => {
    at(200);
    fails(2);
    AudioPlayer.seek(340);
    vi.advanceTimersByTime(3000);
    sounds();
    expect(main().currentTime).toBe(340);
  });

  it('on Android Chrome the silent recording holds the session for as long as the wait lasts', () => {
    at(200);
    setOnline(false);
    fails(2);
    const k = keeper();
    expect(k.paused).toBe(false);
    vi.advanceTimersByTime(5 * 60000);
    k.dispatchEvent(new Event('timeupdate'));
    expect(k.paused).toBe(false);
    setOnline(true);
    vi.advanceTimersByTime(500);
    sounds();
    at(201);
    expect(k.paused).toBe(true);
  });

  it('another app took the sound meanwhile: the wait does not talk over it', () => {
    at(200);
    setOnline(false);
    fails(2);
    keeper().paused = true;                // Chrome paused it with the page's audio focus
    setVisible(false);
    const before = main().loads.length;
    setOnline(true);
    vi.advanceTimersByTime(60000);
    expect(main().loads.length).toBe(before);
    keeper().paused = false;               // a call that ended gives it back
    vi.advanceTimersByTime(30000);
    expect(main().loads.length).toBe(before + 1);
  });

  it('silenced with the screen off (another app, or Android refusing it): back on the page, it goes on', () => {
    at(200);
    setVisible(false);
    setOnline(false);
    fails(2);
    keeper().paused = true;
    setOnline(true);
    vi.advanceTimersByTime(60000);
    expect(st().waiting).toBe(true);
    const before = main().loads.length;
    setVisible(true);
    vi.advanceTimersByTime(500);
    expect(main().loads.length).toBe(before + 1);
    expect(keeper().paused).toBe(false);
    sounds();
    expect(st()).toMatchObject({ status: 'playing', waiting: false, time: 200 });
  });
});
