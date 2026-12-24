// @ts-nocheck — drives fake media elements in jsdom
/* audio-player — where Play picks up (12-22): a few words back after a pause of a minute, more after an hour, and past
   the fade after a sleep timer's end; exactly where it is after a short pause, or a place the listener chose. */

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

  it('after a sleep timer’s end it is still thirty seconds back at the least', () => {
    AudioPlayer.setSleepTimer(10);
    vi.advanceTimersByTime(10 * MIN);
    at(300);
    AudioPlayer.toggle();
    expect(main().currentTime).toBe(268);
  });

  it('a clause that began more than twenty seconds ago is not gone back to', () => {
    at(260);
    AudioPlayer.toggle();
    later(20000);
    AudioPlayer.toggle();
    expect(main().currentTime).toBe(260);
  });

  it('in the title, ahead of the first clause: from the beginning', () => {
    at(3);
    AudioPlayer.toggle();
    later(20000);
    AudioPlayer.toggle();
    expect(main().currentTime).toBe(0);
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

  it('the bar a restart left does the same', async () => {
    AudioPlayer.toggle();
    await boot();
    later(5 * MIN);
    AudioPlayer.toggle();
    await vi.advanceTimersByTimeAsync(10);
    sounds();
    expect(main().currentTime).toBe(291);
  });

  it('Continue on a letter left for another does the same, and the pill counts from there', () => {
    const letter = { id: 'letter-a', title: 'Letter A' };
    globalThis.AudioPositionsStore = { getPosition: () => ({ t: 300, d: 900, at: 1 }), setPosition: () => {}, clearPosition: () => {} };
    try {
      AudioPlayer.stop();
      expect(AudioPlayer.listenResume({ volKey: 'vol1', letter })).toEqual({ at: 291, left: 609 });
      AudioPlayer.playLetter({ volKey: 'vol1', letter });
      sounds();
      expect(main().currentTime).toBe(291);
      AudioPlayer.stop();
      globalThis.AudioLibraryStore = { getPlaybackRate: () => 1.5, subscribe: () => () => {}, recordPlayed: () => {} };
      expect(AudioPlayer.listenResume({ volKey: 'vol1', letter })).toEqual({ at: 291, left: 406 });
    } finally { delete globalThis.AudioPositionsStore; delete globalThis.AudioLibraryStore; }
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

  it('after a sleep timer’s end it goes back past the fade, however soon', () => {
    AudioPlayer.setSleepTimer(10);
    vi.advanceTimersByTime(10 * MIN);
    expect(st().status).toBe('paused');
    at(300);
    AudioPlayer.toggle();
    expect(main().currentTime).toBe(270);
  });

  it('a place chosen while paused is where Play starts', () => {
    AudioPlayer.toggle();
    later(90 * MIN);
    AudioPlayer.seek(420);
    AudioPlayer.toggle();
    expect(main().currentTime).toBe(420);
  });

  // "Listen from here" at the top of a page: the start had armed the place it was left at last time, and that came after
  it.each([[0, 0], [30, 30]])('a place chosen while it loads (%s s) is where it starts, not the one it was headed for', (to, from) => {
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
    AudioPlayer.seek(200);
    AudioPlayer.seek(to);
    sounds();
    expect(main().currentTime).toBe(from);
  });

  it('never before the beginning', () => {
    at(3);
    AudioPlayer.toggle();
    later(5 * MIN);
    AudioPlayer.toggle();
    expect(main().currentTime).toBe(0);
  });

  it('Pause while it is still loading keeps the place it was going to', async () => {
    AudioPlayer.toggle();
    await boot();
    AudioPlayer.toggle();
    await vi.advanceTimersByTimeAsync(10);
    expect(st()).toMatchObject({ status: 'loading', time: 300 });
    AudioPlayer.toggle();
    main().dispatchEvent(new Event('timeupdate'));   // the pause algorithm fires one (the HTML spec): nothing is loaded, it reads 0
    expect(st()).toMatchObject({ status: 'paused', time: 300 });
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).time).toBe(300);
    AudioPlayer.toggle();
    sounds();
    expect(main().currentTime).toBe(300);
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

  it('the bar a restart left does the same, unless a place was chosen on it', async () => {
    AudioPlayer.toggle();
    const saved = localStorage.getItem('vot-audio-pos');
    for (const [choose, from] of [[null, 280], [420, 420]]) {
      localStorage.setItem('vot-audio-pos', saved);
      await boot();
      later(90 * MIN);
      expect(st()).toMatchObject({ status: 'paused', time: 300 });
      if (choose) AudioPlayer.seek(choose);
      AudioPlayer.toggle();
      await vi.advanceTimersByTimeAsync(10);
      expect(main().src).toBe(URL_OF('idA'));
      sounds();
      expect(main().currentTime).toBe(from);
      AudioPlayer.stop();
    }
  });
});
