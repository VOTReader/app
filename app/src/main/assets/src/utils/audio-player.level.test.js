// @ts-nocheck — drives the REAL AudioPlayer singleton through a fake media element.
/* ONE LOUDNESS FOR THE SONGS (2026-12-24): the catalog says how loud each song is (`lu`), the player turns the louder
   ones down to one level (audio-player/level.js) before their first sound, and the sleep fade goes on from there. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AudioPlayer } from './audio-player.js';
import { SONG_LEVEL } from './audio-player/level.js';
import { adoptSongCatalog, songById, songTrack } from './song-catalog.js';
import { SONG_FIXTURE } from './song-catalog.fixture.js';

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
const el = () => FakeAudio.last;
const tick = (t, duration = 600) => { el().duration = duration; el().currentTime = t; el().dispatchEvent(new Event('timeupdate')); };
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

  it('a song whose loudness is not known, and a reading after a loud song, play as before', () => {
    withLoudness(undefined, -8);
    AudioPlayer.playSongs({ ids: shown.slice(0, 2) });
    AudioPlayer.next();
    AudioPlayer.playLetter({ volKey: 'one', letter: { id: 'a', title: 'A' }, collectionLabel: 'Volume One' });
    expect(FakeAudio.began).toEqual([1, down(-8), 1]);
  });

  it('the sleep fade falls from the song\'s level, and the next Play is at that level again', () => {
    vi.useFakeTimers();
    withLoudness(-10);
    AudioPlayer.playSongs({ ids: shown.slice(0, 1) });
    AudioPlayer.setSleepTimer(1);
    vi.advanceTimersByTime(50000); tick(50);
    expect(el().volume).toBeCloseTo(down(-10) / 2, 2);
    vi.advanceTimersByTime(10000);
    expect(AudioPlayer.getState().status).toBe('paused');
    expect(el().volume).toBeCloseTo(down(-10), 3);
  });

  it('a song loaded again after a failure is at its level from the first sound', () => {
    withLoudness(-9);
    AudioPlayer.playSongs({ ids: shown.slice(0, 1) });
    el().pause();
    el().error = { code: 2 };
    el().volume = 1;                          // whatever stood there: another recording's
    FakeAudio.began = [];
    AudioPlayer.toggle();
    expect(FakeAudio.began).toEqual([down(-9)]);
  });

  it('the catalog: a loudness that cannot be one is none, and an older catalog has none', () => {
    withLoudness(-12.6, 3, 'loud');
    expect(shown.slice(0, 4).map((id) => songById(id).lu)).toEqual([-12.6, null, null, null]);
    expect(songTrack(songById(shown[0]))).not.toHaveProperty('lu');
  });
});
