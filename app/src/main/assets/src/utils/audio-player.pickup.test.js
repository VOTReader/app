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
