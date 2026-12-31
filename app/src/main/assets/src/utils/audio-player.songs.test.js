// @ts-nocheck — drives a fake media element in jsdom
/* audio-player — Songs of the Letters on the one engine (2026-09-24).

   Songs ride the real singleton under `song:<id>` keys (README §6.3). Each test
   here fails on the lie it names: a finished song crediting a reading, a
   900-song shuffle bloating the boot snapshot, the reading speed warping a
   song (or not coming back), a restore that cannot rebuild the songs queue,
   repeat that does not replay or wrap, and a song URL outside the exact
   pattern playing. Same harness as audio-player.test.js: a FakeAudio element
   and a fresh module per test (vi.resetModules), with the catalog adopted
   into THAT module instance. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SONG_FIXTURE, TAKES_FIXTURE, bigSongCatalog } from './song-catalog.fixture.js';

class FakeAudio extends EventTarget {
  constructor() {
    super();
    FakeAudio.last = this;
    this._src = '';
    this.currentTime = 0;
    this.readyState = 0;
    this.duration = 0;
    this.paused = true;
    this.plays = 0;
    this.preload = '';
    this.error = null;
    this.defaultPlaybackRate = 1;
    this.playbackRate = 1;
  }
  get src() { return this._src; }
  set src(v) { this._src = v; this.currentTime = 0; this.readyState = 0; this.playbackRate = this.defaultPlaybackRate; }
  play() { this.plays++; this.paused = false; return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
  load() {}
  removeAttribute(name) { if (name === 'src') this._src = ''; }
}

const LETTER_URL = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
const SONG_URL = (sh, id) => 'https://votreader.github.io/songs-' + sh + '/' + id + '.mp3';

let AudioPlayer;
let Songs;
const el = () => FakeAudio.last;

/** A fresh player AND a fresh catalog module (the player's own instance). */
async function load(catalog = SONG_FIXTURE) {
  vi.resetModules();
  AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  Songs = await import('./song-catalog.js');
  if (catalog) Songs.adoptSongCatalog(catalog);
}

const playingKey = () => { const s = AudioPlayer.getState(); return s.queue[s.qi].key; };
function ended() { el().dispatchEvent(new Event('ended')); }

/** A library bridge with a stored reading speed and spies on every counter. */
function library(rate = 1) {
  return {
    rate,
    getPlaybackRate() { return this.rate; },
    setPlaybackRate: vi.fn(function (r) { this.rate = r; return r; }),
    recordPlayed: vi.fn(),
    countPlay: vi.fn(),
    countCompletion: vi.fn(),
    recordSongPlayed: vi.fn(),
  };
}

const realFetch = globalThis.fetch;

beforeEach(async () => {
  // The boot rebuild asks the catalog loader, which is network-first: no test
  // may reach the real network, so the network is down and the catalog adopted
  // into the module instance stands.
  globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('no network in tests')));
  FakeAudio.last = null;
  globalThis.Audio = FakeAudio;
  globalThis.AUDIO_MANIFEST = { 'vol1:letter-a': [['idA1', 'B']], 'vol1:letter-b': [['idB1', 'T']] };
  localStorage.removeItem('vot-audio-pos');
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
  await load();
});

afterEach(() => {
  const arbiter = globalThis.__votAudioArbiter;
  if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
  for (const k of ['AUDIO_MANIFEST', 'AudioLibraryStore', 'AudioPositionsStore', '__votAudioListened', '__votAudioArbiter',
    'Audio', 'COLLECTIONS', 'COL_BY_KEY', 'colPreface', 'colLetterArr', 'MediaMetadata']) delete globalThis[k];
  delete window.navigator.mediaSession;
  delete window.AndroidBridge;
  globalThis.fetch = realFetch;
});

describe('playSongs — a songs queue on the one engine', () => {
  it('queues catalog songs as song: tracks and starts the first', () => {
    expect(AudioPlayer.playSongs({ filter: { family: 'fam-a' } })).toBe(true);
    const s = AudioPlayer.getState();
    expect(s.sourceMode).toBe('songs');
    expect(s.queue.map((t) => t.key)).toEqual(['song:aaaaaaaaaaa1', 'song:aaaaaaaaaaa2']);   // featured first, hidden twin out
    expect(s.queue[0]).toMatchObject({ title: 'Come, Love Awaits You', partLabel: 'Country · hmarie777', readerCode: '' });
    expect(el().src).toBe(SONG_URL(1, 'aaaaaaaaaaa1'));
  });

  it('a song tapped in a list has the songs before it one Previous away, by name or by filter, after a restart too', async () => {
    for (const named of [true, false]) {
      await load(bigSongCatalog(6));
      const all = Songs.songQueue({ filter: {}, one: true }).map((s) => s.id);
      const list = named ? { ids: all } : { filter: {}, onePerFamily: true };
      AudioPlayer.playSongs({ ...list, startId: all[2] });
      expect(AudioPlayer.getState().queue.map((t) => t.key)).toEqual(all.map((id) => 'song:' + id));
      expect(playingKey()).toBe('song:' + all[2]);
      AudioPlayer.prev();
      expect(playingKey()).toBe('song:' + all[1]);
      AudioPlayer.next();
      AudioPlayer.next();
      expect(playingKey()).toBe('song:' + all[3]);
      AudioPlayer.toggle();
      await load(bigSongCatalog(6));      // a new session
      AudioPlayer.toggle();
      await vi.waitFor(() => expect(AudioPlayer.getState().restoring).toBe(false));
      expect(playingKey()).toBe('song:' + all[3]);
      AudioPlayer.prev();
      expect(playingKey()).toBe('song:' + all[2]);
    }
  });

  it('refuses without a catalog, and when nothing matches', async () => {
    await load(null);
    expect(AudioPlayer.playSongs({ filter: {} })).toBe(false);
    await load();
    expect(AudioPlayer.playSongs({ filter: { col: 'nowhere' } })).toBe(false);
    expect(AudioPlayer.getState().status).toBe('idle');
  });

  it('a song URL outside the exact pattern never plays', () => {
    AudioPlayer.playTrack({ key: 'song:aaaaaaaaaaa1', title: 'x', url: 'https://votreader.github.io/songs-1/../app/aaaaaaaaaaa1.mp3' });
    AudioPlayer.playTrack({ key: 'song:aaaaaaaaaaa1', title: 'x', url: 'https://votreader.github.io/songs/aaaaaaaaaaa1.mp3' });
    AudioPlayer.playTrack({ key: 'song:aaaaaaaaaaa1', title: 'x', url: 'https://github.com/VOTReader/votreader-songs/releases/download/songs-v1/aaaaaaaaaaa1.mp3' });
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(el()).toBe(null);   // the element was never even made
    // …while the exact pattern does play, at its place among its versions.
    AudioPlayer.playTrack({ key: 'song:aaaaaaaaaaa2', title: 'x', url: SONG_URL(1, 'aaaaaaaaaaa2') });
    expect(AudioPlayer.getState()).toMatchObject({ sourceMode: 'songs', qi: 1 });
    expect(playingKey()).toBe('song:aaaaaaaaaaa2');
  });

  it('a saved row of a hidden duplicate plays its kept twin; a taken-down song does not play', async () => {
    AudioPlayer.playTrack({ key: 'song:aaaaaaaaaaa3', title: 'x', url: SONG_URL(1, 'aaaaaaaaaaa3') });
    expect(playingKey()).toBe('song:aaaaaaaaaaa2');
    await load({ ...SONG_FIXTURE, songs: SONG_FIXTURE.songs.map((s) => (s.id === 'bbbbbbbbbbb1' ? { ...s, hid: true } : s)) });
    AudioPlayer.playTrack({ key: 'song:bbbbbbbbbbb1', title: 'x', url: SONG_URL(2, 'bbbbbbbbbbb1') });
    expect(AudioPlayer.getState().status).toBe('idle');
  });
});

describe('songs are gated out of reading credit and counters', () => {
  it('a finished song does NOT call __votAudioListened, nor count a completion', () => {
    const listened = vi.fn();
    const lib = library();
    globalThis.__votAudioListened = listened;
    globalThis.AudioLibraryStore = lib;
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    ended();                                       // first song ends → advances
    ended();                                       // last song ends → queue ends
    expect(listened).not.toHaveBeenCalled();
    expect(lib.countCompletion).not.toHaveBeenCalled();
    // The control: the same bridge IS called for a reading, so the silence above is the gate.
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    ended();
    expect(listened).toHaveBeenCalledWith('vol1', 'letter-a', 0);
    expect(lib.countCompletion).toHaveBeenCalledTimes(1);
  });

  it('a song URL filed under a LETTER key still earns no credit (the key follows the URL)', () => {
    const listened = vi.fn();
    const lib = library();
    globalThis.__votAudioListened = listened;
    globalThis.AudioLibraryStore = lib;
    AudioPlayer.playTrack({ key: 'vol1:letter-a', title: 'Not a letter', url: SONG_URL(2, 'bbbbbbbbbbb1') });
    expect(AudioPlayer.getState().queue[0].key).toBe('song:bbbbbbbbbbb1');
    ended();
    expect(listened).not.toHaveBeenCalled();
    expect(lib.countCompletion).not.toHaveBeenCalled();
  });

  it('a song goes on the songs shelf by id — never the recordings shelf or the lifetime play count', () => {
    const lib = library();
    globalThis.AudioLibraryStore = lib;
    AudioPlayer.playSongs({ filter: {}, startId: 'bbbbbbbbbbb1' });
    el().dispatchEvent(new Event('playing'));
    expect(lib.recordSongPlayed).toHaveBeenCalledWith('bbbbbbbbbbb1');
    expect(lib.recordPlayed).not.toHaveBeenCalled();
    expect(lib.countPlay).not.toHaveBeenCalled();
  });

  it('songs keep no resume point and consult none — they start at 0', () => {
    const positions = { getPosition: vi.fn(() => ({ t: 120, d: 200 })), setPosition: vi.fn(), clearPosition: vi.fn() };
    globalThis.AudioPositionsStore = positions;
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    el().readyState = 1;
    el().currentTime = 95;
    el().dispatchEvent(new Event('timeupdate'));   // 95 s in: a reading would be remembered here
    AudioPlayer.next();                            // …and at this boundary
    AudioPlayer.stop();                            // …and at the ✕
    expect(positions.setPosition).not.toHaveBeenCalled();
    expect(positions.getPosition).not.toHaveBeenCalled();
    expect(el().currentTime).toBe(0);
  });

  it('the reading speed never warps a song, and comes back on the next reading', () => {
    const lib = library(1.5);
    globalThis.AudioLibraryStore = lib;
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    expect(el().playbackRate).toBe(1);
    expect(AudioPlayer.getState().rate).toBe(1);
    // Changing the speed during a song stores the READING speed and leaves the song alone.
    AudioPlayer.setPlaybackRate(1.75);
    expect(lib.setPlaybackRate).toHaveBeenCalledWith(1.75);
    expect(el().playbackRate).toBe(1);
    AudioPlayer.next();                            // still a song
    expect(el().playbackRate).toBe(1);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(el().playbackRate).toBe(1.75);
    expect(AudioPlayer.getState().rate).toBe(1.75);
  });

  it('(U04.2) a letter that dies in a dead zone gives the song back at 1x, not the reading speed', () => {
    globalThis.AudioLibraryStore = library(1.5);
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 100; el().dispatchEvent(new Event('timeupdate'));
    expect(AudioPlayer.getState().rate).toBe(1);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.getState().rate).toBe(1.5);
    el().error = { code: 2 };
    el().dispatchEvent(new Event('error'));
    const s = AudioPlayer.getState();
    expect(s.queue[s.qi].key.startsWith('song:')).toBe(true);   // the step was undone
    expect(s.rate).toBe(1);
    AudioPlayer.toggle();   // the wait taken back, then Play
    AudioPlayer.toggle();
    expect(el().playbackRate).toBe(1);
  });

  it('a songs queue never continues into letters, even with the site order present', () => {
    globalThis.COLLECTIONS = [{ volKey: 'vol1', cardId: 'v1' }];
    globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1' }]]);
    globalThis.colPreface = () => null;
    globalThis.colLetterArr = () => [{ id: 'letter-a', title: 'Letter A' }, { id: 'letter-b', title: 'Letter B' }];
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    AudioPlayer.next();                            // the last song starts: a letter queue would extend here
    expect(AudioPlayer.getState().queue.every((t) => t.key.startsWith('song:'))).toBe(true);
    ended();
    expect(AudioPlayer.getState().status).toBe('idle');
    expect(el().src).not.toBe(LETTER_URL('idA1'));
  });
});

describe('the boot snapshot of a songs queue', () => {
  it('a 900-song shuffle serializes under 2 KB — a descriptor, never a queue', async () => {
    await load(bigSongCatalog(900));
    AudioPlayer.playSongs({ filter: {}, shuffle: true, seed: 12345, label: 'Shuffle all songs' });
    expect(AudioPlayer.getState().queue).toHaveLength(900);
    AudioPlayer.next();
    AudioPlayer.toggle();                          // pause → the snapshot is written
    const raw = localStorage.getItem('vot-audio-pos');
    expect(raw).toBeTruthy();
    expect(raw.length).toBeLessThan(2048);
    const snap = JSON.parse(raw);
    expect(snap).toMatchObject({ mode: 'songs', seed: 12345, shuffle: true, qi: 1 });
    expect(snap.customQueue).toBeUndefined();
  });

  it('an edited songs queue stays a small descriptor (ids), not a custom queue', async () => {
    await load(bigSongCatalog(900));
    AudioPlayer.playSongs({ filter: {}, shuffle: true, seed: 5 });
    expect(AudioPlayer.removeUpcoming(3)).toBe(true);
    AudioPlayer.toggle();
    const raw = localStorage.getItem('vot-audio-pos');
    expect(raw.length).toBeLessThan(32768);         // ids only: ~14 KB for 899 songs
    const snap = JSON.parse(raw);
    expect(snap.mode).toBe('songs');
    expect(snap.customQueue).toBeUndefined();
    expect(snap.ids).toHaveLength(899);             // the whole queue from the playing song forward (cap 1000)
    expect(snap.ids[0]).toBe(AudioPlayer.getState().queue[0].key.slice(5));
  });

  it('a restore rebuilds the songs queue from the descriptor, at the saved song', async () => {
    await load(bigSongCatalog(120));
    AudioPlayer.playSongs({ filter: {}, shuffle: true, seed: 777, label: 'Pop' });
    const original = AudioPlayer.getState().queue.map((t) => t.url);
    AudioPlayer.next(); AudioPlayer.next(); AudioPlayer.next();
    AudioPlayer.setRepeat('all');
    AudioPlayer.toggle();                          // paused at the 4th song; snapshot written

    await load(bigSongCatalog(120));               // a new session: fresh player, catalog available
    const restored = AudioPlayer.getState();
    expect(restored.restoring).toBe(true);
    expect(restored.queue).toHaveLength(1);        // the placeholder bar
    expect(restored.shuffle).toBe(true);
    expect(restored.repeat).toBe('all');
    expect(restored.sourceLabel).toBe('Pop');      // the player's top line, before and after the rebuild
    AudioPlayer.toggle();                          // the first tap rebuilds
    await vi.waitFor(() => expect(AudioPlayer.getState().restoring).toBe(false));
    const s = AudioPlayer.getState();
    expect(s.restoring).toBe(false);
    expect(s.sourceMode).toBe('songs');
    expect(s.queue.map((t) => t.url)).toEqual(original);
    expect(s.qi).toBe(3);
    expect(s.sourceLabel).toBe('Pop');
    expect(el().src).toBe(original[3]);
    expect(s.repeat).toBe('all');
  });

  it('Play on a restored song whose list is still on its way is asked for again after an update\'s reload (12-24)', async () => {
    const KEY = 'vot-audio-resume-after-update';
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    el().readyState = 4; el().duration = 200;
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 42; el().dispatchEvent(new Event('timeupdate'));
    AudioPlayer.toggle();                          // paused at 0:42; snapshot written
    const url = AudioPlayer.getState().queue[0].url;
    await load(null);                              // a new session, the list not here yet
    globalThis.fetch = () => new Promise(() => {});
    AudioPlayer.toggle();
    expect(AudioPlayer.getState()).toMatchObject({ status: 'loading', restoring: true });
    window.dispatchEvent(new Event('vot:before-update-reload'));
    expect(JSON.parse(sessionStorage.getItem(KEY) || 'null')).toMatchObject({ url, time: 42 });
    sessionStorage.removeItem(KEY);
  });

  it('Next on a restored bar paused on the LAST song (repeat off) resumes it, not an end that erases the place (sweep v021)', async () => {
    // The restored bar offers Next. A songs queue never extends, so a step past its last song ended the session
    // and cleared the boot snapshot: one tap and the listener's place was gone.
    await load(bigSongCatalog(3));
    AudioPlayer.playSongs({ filter: {} });
    const original = AudioPlayer.getState().queue.map((t) => t.url);
    AudioPlayer.next(); AudioPlayer.next();
    AudioPlayer.toggle();                          // paused on the last song; snapshot written

    await load(bigSongCatalog(3));
    expect(AudioPlayer.getState().restoring).toBe(true);
    AudioPlayer.next();
    await vi.waitFor(() => expect(AudioPlayer.getState().restoring).toBe(false));
    await new Promise((r) => setTimeout(r, 20));
    const s = AudioPlayer.getState();
    expect(s.status).not.toBe('idle');
    expect(s.qi).toBe(2);
    expect(el().src).toBe(original[2]);
    expect(localStorage.getItem('vot-audio-pos')).not.toBe(null);
  });

  it('a restored songs bar still plays at 1× over a stored 1.5 reading speed', async () => {
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    AudioPlayer.toggle();
    globalThis.AudioLibraryStore = library(1.5);
    await load();
    expect(AudioPlayer.getState().rate).toBe(1);
  });
});

describe('repeat and shuffle', () => {
  it("repeat 'one' replays the song that ended", () => {
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    expect(AudioPlayer.setRepeat('one')).toBe('one');
    const plays = el().plays;
    el().currentTime = 180;
    ended();
    const s = AudioPlayer.getState();
    expect(s.qi).toBe(0);
    expect(s.queue[0].key).toBe('song:aaaaaaaaaaa1');
    expect(el().plays).toBe(plays + 1);
    expect(el().currentTime).toBe(0);
    // A tap on next still moves on: repeat-one governs the song's END only.
    AudioPlayer.next();
    expect(AudioPlayer.getState().qi).toBe(1);
  });

  it("repeat 'all' wraps at the end of the queue; 'off' ends it", () => {
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    AudioPlayer.setRepeat('all');
    AudioPlayer.next();
    ended();                                       // the last song ends
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(AudioPlayer.getState().status).not.toBe('idle');
    expect(el().src).toBe(SONG_URL(1, 'aaaaaaaaaaa1'));
    AudioPlayer.setRepeat('off');
    AudioPlayer.next();
    ended();
    expect(AudioPlayer.getState().status).toBe('idle');
  });

  it('a reading never inherits repeat: a letter after a repeating song plays through', () => {
    const listened = vi.fn();
    globalThis.__votAudioListened = listened;
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    AudioPlayer.setRepeat('one');
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.getState().repeat).toBe('off');
    ended();
    expect(AudioPlayer.getState().status).toBe('idle');   // a lone letter ended; nothing looped
  });

  it('shuffle on keeps the playing song and shuffles the rest; off returns to catalog order', async () => {
    await load(bigSongCatalog(40));
    AudioPlayer.playSongs({ filter: {} });
    AudioPlayer.next(); AudioPlayer.next();
    const playing = AudioPlayer.getState().queue[2];
    const srcBefore = el().src;
    expect(AudioPlayer.setShuffle(true)).toBe(true);
    let s = AudioPlayer.getState();
    expect(s.shuffle).toBe(true);
    expect(s.queue[0]).toEqual(playing);
    expect(s.qi).toBe(0);
    expect(s.queue).toHaveLength(40);
    expect(el().src).toBe(srcBefore);              // the song never stopped
    expect(AudioPlayer.setShuffle(false)).toBe(true);
    s = AudioPlayer.getState();
    expect(s.shuffle).toBe(false);
    // Off is catalog order turned to begin at the playing song: ALL 40 still there (sweep n3-01: it cut to the
    // songs after the playing one's catalog place, about half on average).
    expect(s.queue).toHaveLength(40);
    const catalog = Songs.songQueue({ filter: {} }).map((x) => 'song:' + x.id);
    const at = catalog.indexOf(playing.key);
    expect(s.queue.map((t) => t.key)).toEqual(catalog.slice(at).concat(catalog.slice(0, at)));
    // Not a songs queue: shuffle does nothing.
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.setShuffle(true)).toBe(false);
    expect(AudioPlayer.getState().shuffle).toBe(false);
  });

  it('shuffle reorders and never drops: every version on a song page stays in the queue', () => {
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });   // a1, a2
    expect(AudioPlayer.setShuffle(true)).toBe(true);
    const keys = AudioPlayer.getState().queue.map((t) => t.key);
    expect(keys[0]).toBe('song:aaaaaaaaaaa1');
    expect(keys.slice().sort()).toEqual(['song:aaaaaaaaaaa1', 'song:aaaaaaaaaaa2']);
  });

  it('"Shuffle all songs" is one version of each song, and stays so when shuffle is turned off', () => {
    AudioPlayer.playSongs({ filter: {}, shuffle: true, seed: 11 });
    let s = AudioPlayer.getState();
    const songs = () => new Set(AudioPlayer.getState().queue.map((t) => Songs.rowKeyOf(Songs.songById(t.key.slice(5))))).size;
    expect(s.queue).toHaveLength(4);                          // fam-a, fam-b, one take each; fam-c's two are two songs
    expect(songs()).toBe(4);
    const playing = s.queue[0];
    expect(AudioPlayer.setShuffle(false)).toBe(true);
    s = AudioPlayer.getState();
    expect(s.shuffle).toBe(false);
    expect(s.queue[0]).toEqual(playing);
    expect(songs()).toBe(s.queue.length);
    AudioPlayer.toggle();                                     // the snapshot carries the rule
    expect(JSON.parse(localStorage.getItem('vot-audio-pos'))).toMatchObject({ mode: 'songs', one: true });
  });
});

describe('songs - the sweep n3 paths', () => {
  it('shuffle on then off, from a song late in the catalog, keeps every song (n3-01)', async () => {
    await load(bigSongCatalog(30));
    AudioPlayer.playSongs({ filter: {}, shuffle: true, seed: 5 });
    for (let i = 0; i < 7; i++) AudioPlayer.next();
    expect(AudioPlayer.setShuffle(false)).toBe(true);
    let s = AudioPlayer.getState();
    expect(s.queue).toHaveLength(30);
    expect(new Set(s.queue.map((t) => t.key)).size).toBe(30);
    // and the rebuild after a restart agrees (the descriptor carries the rule)
    AudioPlayer.toggle();
    const saved = JSON.parse(localStorage.getItem('vot-audio-pos'));
    expect(saved).toMatchObject({ mode: 'songs', wrap: true });
    const order = s.queue.map((t) => t.key);
    await load(bigSongCatalog(30));
    AudioPlayer.toggle();
    await vi.waitFor(() => expect(AudioPlayer.getState().queue.length).toBe(30));
    s = AudioPlayer.getState();
    expect(s.queue.map((t) => t.key)).toEqual(order);
  });

  it('a version switch plays the other take in its place: queue, place, label, shuffle kept (n3-02)', () => {
    AudioPlayer.playSongs({ filter: {}, shuffle: true, seed: 3, label: 'My mix' });
    let s = AudioPlayer.getState();
    const famA = s.queue.findIndex((t) => Songs.songById(t.key.slice(5)).f === 'fam-a');
    while (AudioPlayer.getState().qi < famA) AudioPlayer.next();
    const before = AudioPlayer.getState();
    const other = before.queue[before.qi].key === 'song:aaaaaaaaaaa1' ? 'aaaaaaaaaaa2' : 'aaaaaaaaaaa1';
    expect(AudioPlayer.switchSongVersion(other)).toBe(true);
    s = AudioPlayer.getState();
    expect(s.queue).toHaveLength(before.queue.length);
    expect(s.qi).toBe(before.qi);
    expect(s.queue[s.qi].key).toBe('song:' + other);
    expect(s.queue.filter((_t, i) => i !== s.qi)).toEqual(before.queue.filter((_t, i) => i !== before.qi));
    expect(s.shuffle).toBe(true);
    expect(el().src).toBe(SONG_URL(1, other));
    // A restart replays the switch: the rebuild puts the chosen take in the same place.
    AudioPlayer.toggle();
    const saved = JSON.parse(localStorage.getItem('vot-audio-pos'));
    expect(saved).toMatchObject({ mode: 'songs', label: 'My mix', shuffle: true, key: 'song:' + other });
    expect(Object.values(saved.swaps)).toEqual([other]);
    // Not another version of the same song, or nothing songs playing: refused.
    expect(AudioPlayer.switchSongVersion('bbbbbbbbbbb1')).toBe(false);
    expect(AudioPlayer.switchSongVersion('not-an-id')).toBe(false);
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.switchSongVersion(other)).toBe(false);
  });

  it('switching back to the catalog take forgets the swap; an explicit list swaps the id', () => {
    AudioPlayer.playSongs({ filter: { family: 'fam-a' }, onePerFamily: true });   // a1 featured
    expect(AudioPlayer.getState().queue[0].key).toBe('song:aaaaaaaaaaa1');
    expect(AudioPlayer.switchSongVersion('aaaaaaaaaaa2')).toBe(true);
    expect(AudioPlayer.switchSongVersion('aaaaaaaaaaa1')).toBe(true);
    AudioPlayer.toggle();
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).swaps).toBeUndefined();
    AudioPlayer.playSongs({ ids: ['aaaaaaaaaaa1', 'bbbbbbbbbbb1'], label: 'Two' });
    expect(AudioPlayer.switchSongVersion('aaaaaaaaaaa2')).toBe(true);
    const s = AudioPlayer.getState();
    expect(s.queue.map((t) => t.key)).toEqual(['song:aaaaaaaaaaa2', 'song:bbbbbbbbbbb1']);
    AudioPlayer.toggle();
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).ids).toEqual(['aaaaaaaaaaa2', 'bbbbbbbbbbb1']);
  });

  it('a song that will not load is passed over; three in a row pause; one that plays resets the count (n3-03)', async () => {
    await load(bigSongCatalog(10));
    AudioPlayer.playSongs({ filter: {} });
    el().dispatchEvent(new Event('error'));            // loading, nothing heard: passed over
    expect(AudioPlayer.getState().qi).toBe(1);
    expect(AudioPlayer.getState().status).toBe('loading');
    el().dispatchEvent(new Event('playing'));          // it played: the count starts again
    AudioPlayer.next();
    expect(AudioPlayer.getState().qi).toBe(2);
    el().dispatchEvent(new Event('error'));
    el().dispatchEvent(new Event('error'));
    el().dispatchEvent(new Event('error'));
    expect(AudioPlayer.getState().qi).toBe(5);          // three passed over
    el().dispatchEvent(new Event('error'));            // the fourth in a row: the network, not the song
    expect(AudioPlayer.getState().status).toBe('paused');
    expect(AudioPlayer.getState().qi).toBe(5);
  });

  it('a drop partway through a song pauses at its place; the last song failing pauses too (s2r S1 S2)', async () => {
    await load(bigSongCatalog(4));
    AudioPlayer.playSongs({ filter: {} });
    el().dispatchEvent(new Event('playing'));
    el().currentTime = 95;
    el().dispatchEvent(new Event('timeupdate'));
    el().dispatchEvent(new Event('error'));            // a tunnel, online: not the file
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(AudioPlayer.getState().status).toBe('paused');
    AudioPlayer.playSongs({ filter: {}, startId: Songs.songQueue({ filter: {} })[3].id });
    expect(AudioPlayer.getState()).toMatchObject({ qi: 3 });
    el().dispatchEvent(new Event('error'));            // the last song: nothing to skip to
    expect(AudioPlayer.getState()).toMatchObject({ status: 'paused', qi: 3 });   // the bar stays, Play tries again
  });

  it('every version queued: a change goes to its place, none is dropped or doubled, and a restart rebuilds it (s2r M1 M2)', async () => {
    AudioPlayer.playSongs({ filter: { family: 'fam-a' }, startId: 'aaaaaaaaaaa1', label: 'Come' });
    expect(AudioPlayer.getState().queue.map((t) => t.key)).toEqual(['song:aaaaaaaaaaa1', 'song:aaaaaaaaaaa2']);
    AudioPlayer.switchSongVersion('aaaaaaaaaaa2');
    expect(AudioPlayer.getState().queue.map((t) => t.key)).toEqual(['song:aaaaaaaaaaa1', 'song:aaaaaaaaaaa2']);
    expect(AudioPlayer.getState().qi).toBe(1);
    AudioPlayer.playSongs({ filter: { family: 'fam-a' }, startId: 'aaaaaaaaaaa1', label: 'Come' });
    AudioPlayer.next();
    expect(AudioPlayer.switchSongVersion('aaaaaaaaaaa1')).toBe(true);
    const live = AudioPlayer.getState();
    expect(live.queue.map((t) => t.key)).toEqual(['song:aaaaaaaaaaa1', 'song:aaaaaaaaaaa2']);
    expect(live.qi).toBe(0);
    AudioPlayer.toggle();
    await load();
    AudioPlayer.toggle();
    await vi.waitFor(() => expect(AudioPlayer.getState().status).not.toBe('idle'));
    await vi.waitFor(() => expect(AudioPlayer.getState().queue.map((t) => t.key)).toEqual(live.queue.map((t) => t.key)));
    expect(AudioPlayer.getState().qi).toBe(live.qi);
  });

  it('another version goes on at the line being sung: its clock says so at once, the element seeks once it can', () => {
    AudioPlayer.playSongs({ filter: { family: 'fam-a' }, onePerFamily: true, startId: 'aaaaaaaaaaa1' });
    el().readyState = 1;
    expect(AudioPlayer.switchSongVersion('aaaaaaaaaaa2', { at: 37.5 })).toBe(true);
    expect(AudioPlayer.getState().time).toBe(37.5);
    expect(el().src).toBe(SONG_URL(1, 'aaaaaaaaaaa2'));
    el().readyState = 1;
    el().dispatchEvent(new Event('loadedmetadata'));
    expect(el().currentTime).toBe(37.5);
  });

  it('a song a friend sent is held: on the bar, silent, nothing asked for; Play begins it with its list behind it', async () => {
    const before = FakeAudio.last;
    expect(AudioPlayer.holdSong('aaaaaaaaaaa2', { filter: {}, label: 'All songs' })).toBe(true);
    const s = AudioPlayer.getState();
    expect(s).toMatchObject({ status: 'paused', restoring: true, time: 0, sourceLabel: 'All songs' });
    expect(s.queue.map((t) => t.key)).toEqual(['song:aaaaaaaaaaa2']);
    expect(FakeAudio.last).toBe(before);                       // no element made, so no request
    expect(localStorage.getItem('vot-audio-pos')).toBeNull();
    AudioPlayer.toggle();
    await vi.waitFor(() => expect(AudioPlayer.getState().restoring).toBe(false));
    const live = AudioPlayer.getState();
    expect(live.queue[live.qi].key).toBe('song:aaaaaaaaaaa2');
    expect(live.queue.length).toBeGreaterThan(1);
    expect(live.queue.filter((t) => /song:a/.test(t.key))).toHaveLength(1);   // one version of each song
    expect(el().src).toBe(SONG_URL(1, 'aaaaaaaaaaa2'));
    expect(el().plays).toBe(1);
  });

  it('held over something playing: that stops, keeps its place, and the reload brings the held song', async () => {
    AudioPlayer.playSongs({ ids: ['bbbbbbbbbbb1'] });
    const was = el();
    expect(AudioPlayer.holdSong('aaaaaaaaaaa2', { ids: ['aaaaaaaaaaa1', 'aaaaaaaaaaa2'] })).toBe(true);
    expect(was.paused).toBe(true);
    expect(AudioPlayer.getState()).toMatchObject({ status: 'paused', restoring: true });
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).key).toBe('song:aaaaaaaaaaa2');
    expect(AudioPlayer.holdSong('not-an-id')).toBe(false);
  });

  it('offline, a failed song waits for the connection instead of walking the queue', () => {
    AudioPlayer.playSongs({ filter: {} });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    el().dispatchEvent(new Event('error'));
    expect(AudioPlayer.getState()).toMatchObject({ qi: 0, status: 'loading', waiting: true });
    AudioPlayer.stop();
  });
});

describe('songs kept on this phone (K1)', () => {
  /** Mark songs kept on the web: the offline-songs store holds them, song-keep reads them. */
  async function keptOnWeb(ids) {
    globalThis.OfflineSongsStore = {
      all: async () => ids.map((id) => ({ id, blob: new Blob([new Uint8Array(4)]), bytes: 4, sha256: '', keptAt: 1 })),
      get: async () => null, put: async () => {}, delete: async () => {},
    };
    if (!globalThis.indexedDB) globalThis.indexedDB = {};
    await load();
    const { SongKeep } = await import('./song-keep.js');
    await SongKeep.ready();
    return SongKeep;
  }
  let made;
  beforeEach(() => {
    made = [];
    URL.createObjectURL = vi.fn(() => { const u = 'blob:kept-' + made.length; made.push(u); return u; });
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => { delete globalThis.OfflineSongsStore; vi.useRealTimers(); });

  it('a kept song plays from its stored bytes (an object URL), online too; the next song streams', async () => {
    await keptOnWeb(['aaaaaaaaaaa1']);
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    expect(el().src).toBe('blob:kept-0');
    AudioPlayer.next();
    expect(el().src).toBe(SONG_URL(1, 'aaaaaaaaaaa2'));
    expect(made).toHaveLength(1);
  });

  it('offline, a kept song plays; one not kept says so on the bar, then the next kept song plays', async () => {
    vi.useFakeTimers();
    await keptOnWeb(['aaaaaaaaaaa2']);
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    expect(AudioPlayer.playSongs({ filter: { family: 'fam-a' } })).toBe(true);   // a1 is not kept, a2 is
    expect(AudioPlayer.getState().qi).toBe(0);
    expect(AudioPlayer.getState().status).toBe('paused');   // the bar: "Not on this phone"
    vi.advanceTimersByTime(3000);
    expect(AudioPlayer.getState().qi).toBe(1);
    expect(el().src).toBe('blob:kept-0');
    expect(AudioPlayer.getState().status).toBe('loading');
  });

  // n366 (RC.1 on the wrap): Repeat all's wrap from the last song skipped the offline refusal, so offline with no
  // kept song the wrap paused on queue[0] and the song playing from its buffer stopped.
  it('offline, Repeat all with nothing kept refuses the wrap: the last song plays on', async () => {
    await keptOnWeb([]);
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    AudioPlayer.next();
    AudioPlayer.setRepeat('all');
    el().dispatchEvent(new Event('playing'));
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    AudioPlayer.next();
    expect(AudioPlayer.getState().qi).toBe(1);
    expect(AudioPlayer.getState().status).toBe('playing');
    expect(el().src).toBe(SONG_URL(1, 'aaaaaaaaaaa2'));
  });

  it('offline, Repeat all wraps onto a kept song at the top', async () => {
    await keptOnWeb(['aaaaaaaaaaa1']);
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    AudioPlayer.next();
    AudioPlayer.setRepeat('all');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    AudioPlayer.next();
    expect(AudioPlayer.getState().qi).toBe(0);
  });

  // Songs pass 12-27: the song's page says "Next: ..." with the next one on the phone in it. Next stood three seconds
  // on a silent one that is not there before it went on to the one named.
  it('offline, Next goes at once to the song it has named: the next one kept, with Repeat all also from the top', async () => {
    const at = () => AudioPlayer.getState().queue.map((t) => t.key.slice(5))[AudioPlayer.getState().qi];
    const list = ['aaaaaaaaaaa1', 'aaaaaaaaaaa2', 'bbbbbbbbbbb1', 'ccccccccccc1'];
    await keptOnWeb(['aaaaaaaaaaa1', 'ccccccccccc1']);
    AudioPlayer.playSongs({ ids: list, label: 'Four' });
    el().dispatchEvent(new Event('playing'));
    expect(AudioPlayer.comesNext()).toBe(1);
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    expect(AudioPlayer.comesNext()).toBe(3);
    AudioPlayer.next();
    expect([at(), AudioPlayer.getState().status, el().src]).toEqual(['ccccccccccc1', 'loading', 'blob:kept-1']);
    expect(AudioPlayer.comesNext()).toBe(-1);
    AudioPlayer.setRepeat('all');
    expect(AudioPlayer.comesNext()).toBe(0);
    AudioPlayer.prev();                                  // back over the two that are not there, as Next came
    expect(at()).toBe('aaaaaaaaaaa1');
    el().dispatchEvent(new Event('playing'));
    el().dispatchEvent(new Event('ended'));              // by itself too
    expect([at(), AudioPlayer.getState().status]).toEqual(['ccccccccccc1', 'loading']);
  });

  it('offline, Repeat all with only the song playing kept: Next says so, and at its end it comes round again', async () => {
    await keptOnWeb(['aaaaaaaaaaa2']);
    AudioPlayer.playSongs({ ids: ['aaaaaaaaaaa1', 'aaaaaaaaaaa2', 'bbbbbbbbbbb1'], startId: 'aaaaaaaaaaa2', label: 'Three' });
    AudioPlayer.setRepeat('all');
    el().dispatchEvent(new Event('playing'));
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    const { qi } = AudioPlayer.getState();
    AudioPlayer.next();
    expect([AudioPlayer.getState().qi, AudioPlayer.getState().status]).toEqual([qi, 'playing']);
    el().dispatchEvent(new Event('ended'));
    expect([AudioPlayer.getState().qi, AudioPlayer.getState().status]).toEqual([qi, 'loading']);
  });

  it('offline with nothing kept, a songs queue is refused with the offline notice', async () => {
    await keptOnWeb([]);
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    expect(AudioPlayer.playSongs({ filter: { family: 'fam-a' } })).toBe(false);
    expect(AudioPlayer.getState().status).toBe('idle');
  });

  it('(device check) a song goes on Recently played only once it plays: an offline skip over it never records it', async () => {
    vi.useFakeTimers();
    const lib = library();
    globalThis.AudioLibraryStore = lib;
    await keptOnWeb(['aaaaaaaaaaa2']);
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });   // a1 is not kept: "Not on this phone", then a2
    expect(lib.recordSongPlayed).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3000);
    expect(lib.recordSongPlayed).not.toHaveBeenCalled();     // loading is not playing
    el().dispatchEvent(new Event('playing'));
    expect(lib.recordSongPlayed).toHaveBeenCalledTimes(1);
    expect(lib.recordSongPlayed).toHaveBeenCalledWith('aaaaaaaaaaa2');
    el().dispatchEvent(new Event('playing'));                 // a resume is not a second play
    expect(lib.recordSongPlayed).toHaveBeenCalledTimes(1);
  });

  it('a version chosen on the song\u2019s page goes on Recently played once it plays, and Next records nothing', () => {
    const lib = library();
    globalThis.AudioLibraryStore = lib;
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    el().dispatchEvent(new Event('playing'));
    expect(lib.recordSongPlayed.mock.calls).toEqual([['aaaaaaaaaaa1']]);
    expect(AudioPlayer.switchSongVersion('aaaaaaaaaaa2')).toBe(true);
    expect(lib.recordSongPlayed).toHaveBeenCalledTimes(1);     // loading is not playing
    el().dispatchEvent(new Event('playing'));
    expect(lib.recordSongPlayed.mock.calls).toEqual([['aaaaaaaaaaa1'], ['aaaaaaaaaaa2']]);
    AudioPlayer.next();
    el().dispatchEvent(new Event('playing'));
    expect(lib.recordSongPlayed).toHaveBeenCalledTimes(2);
  });

  it('(W2-02) offline, a tapped song that is not kept says so and links to the kept songs; a reading keeps its words', async () => {
    await keptOnWeb(['aaaaaaaaaaa1']);
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    window.__openSongs = vi.fn();
    try {
      // The kept song sits BEFORE the tapped one, as on the walk's Recently played list.
      AudioPlayer.playSongs({ ids: ['aaaaaaaaaaa1', 'bbbbbbbbbbb1'], startId: 'bbbbbbbbbbb1', label: 'Recently played songs' });
      const toast = document.getElementById('vot-toast-song-offline');
      expect(toast && toast.classList.contains('show')).toBe(true);
      expect(toast.textContent).toContain('You’re offline, and this song isn’t on this phone.');
      const link = toast.querySelector('button');
      expect(link.textContent).toBe('Downloaded songs ›');
      link.click();
      expect(window.__openSongs).toHaveBeenCalledWith([{ k: 'list', v: 'kept' }], '');
      expect(toast.classList.contains('show')).toBe(false);
      // Nothing kept in the queue at all: the same words, not the readings' notice.
      toast.remove();
      AudioPlayer.playSongs({ ids: ['bbbbbbbbbbb1'] });
      expect(document.getElementById('vot-toast-song-offline').textContent).toContain('this song isn’t on this phone.');
      // A reading offline keeps its own notice.
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
      expect(document.getElementById('vot-toast-audio').textContent).toBe('You’re offline, and this isn’t on this phone. Go online to listen.');
    } finally { delete window.__openSongs; }
  });

  it('(W5) offline, a restored bar\'s kept song plays from its stored bytes, not the offline refusal', async () => {
    await keptOnWeb(['aaaaaaaaaaa2']);
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    AudioPlayer.next();
    AudioPlayer.toggle();                                     // paused on the kept take; snapshot written
    await keptOnWeb(['aaaaaaaaaaa2']);                        // a new session
    expect(AudioPlayer.getState().restoring).toBe(true);
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    AudioPlayer.toggle();
    await vi.waitFor(() => expect(AudioPlayer.getState().restoring).toBe(false));
    expect(AudioPlayer.getState().queue[AudioPlayer.getState().qi].key).toBe('song:aaaaaaaaaaa2');
    expect(el().src).toMatch(/^blob:kept-/);
  });

  it('(W5) offline, a Versions chip on a restored bar whose song is not kept says so once and stops', async () => {
    await keptOnWeb([]);
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    AudioPlayer.toggle();                                     // paused on a1, not kept
    await keptOnWeb([]);
    expect(AudioPlayer.getState().restoring).toBe(true);
    // A fuse: each rebuild asks navigator.onLine. The bug re-ran the rebuild in an endless microtask chain, which
    // starves every timer; going "online" after 200 asks lets that chain end so the count can fail the test.
    let asks = 0;
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => ++asks > 200 });
    expect(AudioPlayer.switchSongVersion('aaaaaaaaaaa2')).toBe(true);
    for (let i = 0; i < 50; i++) await Promise.resolve();
    expect(asks).toBeLessThan(20);
    expect(AudioPlayer.getState().restoring).toBe(true);     // still the restored bar, nothing started
    expect(document.getElementById('vot-toast-song-offline').textContent).toContain('this song isn’t on this phone.');
  });

  it('a stop before the skip lands cancels it', async () => {
    vi.useFakeTimers();
    await keptOnWeb(['aaaaaaaaaaa2']);
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    AudioPlayer.stop();
    vi.advanceTimersByTime(5000);
    expect(AudioPlayer.getState().status).toBe('idle');
  });
});

describe('the media card for a song', () => {
  it('artist names the songwriter and the version; the web card carries the cover', () => {
    const session = { setActionHandler() {}, setPositionState() {}, metadata: null, playbackState: 'none' };
    Object.defineProperty(window.navigator, 'mediaSession', { configurable: true, value: session });
    globalThis.MediaMetadata = class { constructor(o) { Object.assign(this, o); } };
    const bridge = { setAudioActive: vi.fn(), setAudioNowPlaying: vi.fn() };
    window.AndroidBridge = bridge;
    AudioPlayer.playSongs({ filter: { family: 'fam-a' } });
    expect(session.metadata).toMatchObject({
      title: 'Come, Love Awaits You',
      artist: 'hmarie777 · Country',
      artwork: [{ src: 'https://votreader.github.io/songs/thumbs/512/aaaaaaaaaaa1.webp', sizes: '512x512', type: 'image/webp' }],
    });
    const last = bridge.setAudioNowPlaying.mock.calls.at(-1);
    expect(last[0]).toBe('Come, Love Awaits You');
    expect(last[1]).toBe('hmarie777 · Country');
    // A reading's card carries no artwork.
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(session.metadata.artwork).toBeUndefined();
  });
});

describe('a thumbs-down plays less in this device\'s shuffle (sy4-3 slice 5, Corbin 2026-10-22)', () => {
  const meanAt = (keys, ids) => {
    const at = ids.map((id) => keys.indexOf('song:' + id)).filter((i) => i >= 0);
    return at.reduce((a, b) => a + b, 0) / at.length;
  };

  it('thumbs-down songs come later on average, and none is dropped', async () => {
    const big = bigSongCatalog(200);
    await load(big);
    const Votes = await import('./song-votes.js');
    const down = big.songs.filter((_s, i) => i % 10 === 0).map((s) => s.id);   // 20 of 200
    for (const id of down) Votes.setSongVote(id, -1);
    let later = 0;
    for (const seed of [11, 22, 33, 44, 55]) {
      AudioPlayer.playSongs({ filter: {}, shuffle: true, seed });
      const keys = AudioPlayer.getState().queue.map((t) => t.key);
      expect(keys).toHaveLength(200);
      const others = big.songs.map((s) => s.id).filter((id) => down.indexOf(id) < 0);
      if (meanAt(keys, down) > meanAt(keys, others) + 30) later++;
    }
    expect(later).toBe(5);
  });

  it('a liked song or no vote shuffles exactly as before', async () => {
    const big = bigSongCatalog(50);
    await load(big);
    AudioPlayer.playSongs({ filter: {}, shuffle: true, seed: 99 });
    const before = AudioPlayer.getState().queue.map((t) => t.key);
    const Votes = await import('./song-votes.js');
    Votes.setSongVote(big.songs[3].id, 1);
    AudioPlayer.playSongs({ filter: {}, shuffle: true, seed: 99 });
    expect(AudioPlayer.getState().queue.map((t) => t.key)).toEqual(before);
  });

  it('a restore rebuilds the order it was played in, even if the votes changed since', async () => {
    const big = bigSongCatalog(120);
    await load(big);
    let Votes = await import('./song-votes.js');
    for (const s of big.songs.slice(0, 15)) Votes.setSongVote(s.id, -1);
    AudioPlayer.playSongs({ filter: {}, shuffle: true, seed: 4242 });
    const original = AudioPlayer.getState().queue.map((t) => t.url);
    AudioPlayer.next(); AudioPlayer.next();
    AudioPlayer.toggle();                          // snapshot written
    expect(JSON.parse(localStorage.getItem('vot-audio-pos')).down).toHaveLength(15);

    await load(big);                               // a new session with no thumbs-down at all
    Votes = await import('./song-votes.js');
    expect(Votes.downVotedIds()).toEqual([]);
    AudioPlayer.toggle();
    await vi.waitFor(() => expect(AudioPlayer.getState().restoring).toBe(false));
    expect(AudioPlayer.getState().queue.map((t) => t.url)).toEqual(original);
    expect(AudioPlayer.getState().qi).toBe(2);
  });

  it('an explicit list shuffles with the same lean', async () => {
    const big = bigSongCatalog(100);
    await load(big);
    const Votes = await import('./song-votes.js');
    const ids = big.songs.map((s) => s.id);
    const down = ids.slice(0, 10);
    for (const id of down) Votes.setSongVote(id, -1);
    AudioPlayer.playSongs({ ids, shuffle: true, seed: 7 });
    const keys = AudioPlayer.getState().queue.map((t) => t.key);
    expect(keys).toHaveLength(100);
    expect(meanAt(keys, down)).toBeGreaterThan(meanAt(keys, ids.slice(10)) + 20);
  });
});

/* Fix list 29: inside a queue the listener made (a letter with a song added), another version of the playing song
   closed the sheet and changed nothing. A custom queue persists as it stands, so the take swaps in its place there. */
describe('a version switch in a mixed queue (fix list 29)', () => {
  it('swaps the playing take in place and keeps the rest of the queue', () => {
    AudioPlayer.playSongs({ ids: ['aaaaaaaaaaa1'], label: 'One' });
    const song = AudioPlayer.getState().queue[0];
    AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
    expect(AudioPlayer.addToQueue([song])).toBe(true);
    const at = AudioPlayer.getState().queue.findIndex((t) => t.key === 'song:aaaaaaaaaaa1');
    AudioPlayer.playAt(at);
    const before = AudioPlayer.getState();
    expect(AudioPlayer.switchSongVersion('aaaaaaaaaaa2')).toBe(true);
    const s = AudioPlayer.getState();
    expect(s.qi).toBe(before.qi);
    expect(s.queue[s.qi].key).toBe('song:aaaaaaaaaaa2');
    expect(s.queue.filter((_t, i) => i !== s.qi).map((t) => t.key)).toEqual(before.queue.filter((_t, i) => i !== before.qi).map((t) => t.key));
    expect(el().src).toBe(SONG_URL(1, 'aaaaaaaaaaa2'));
  });
});

/* Corbin 2026-12-27: what Next brings can be chosen on the page, and the other way round. Every recording of a letter's own
   words is a version of one song, under whatever title. */
describe('songs - versions of one letter under titles of their own', () => {
  const [I_AM, I_AM_2, OWN, AMEN, QUOTES, THE_I_AM, WHOLE] = ['aaa000000001', 'aaa000000002', 'abd000000001', 'bbb000000001', 'abc000000001', 'ccc000000001', 'ddd000000001'];
  const queue = () => AudioPlayer.getState().queue.map((t) => t.key.slice(5));
  const here = () => playingKey().slice(5);
  const saved = () => JSON.parse(localStorage.getItem('vot-audio-pos'));
  beforeEach(async () => { await load(TAKES_FIXTURE); });

  it('from the letter: every version is queued, and one chosen on the page plays at the second asked for, in its own place', () => {
    const all = Songs.songsForLetter('one:i-am', { verbatim: true }).map((s) => s.id);
    AudioPlayer.playSongs({ ids: all, startId: I_AM, label: 'And He Shall Be Called I AM' });
    expect(queue()).toEqual([WHOLE, THE_I_AM, AMEN, I_AM, I_AM_2]);
    expect(AudioPlayer.switchSongVersion(THE_I_AM, { at: 61 })).toBe(true);
    expect(AudioPlayer.getState()).toMatchObject({ qi: 1, time: 61 });
    expect(queue()).toEqual(all);
    AudioPlayer.next();
    expect(here()).toBe(AMEN);
    expect(AudioPlayer.switchSongVersion(QUOTES), 'a song that only quotes the letter is another song').toBe(false);
  });

  it('a song played again from Listen or Recently played has the versions its page shows around it, and none of another song', () => {
    AudioPlayer.playTrack({ key: 'song:' + AMEN, title: 'x', url: SONG_URL(1, AMEN) });
    expect(queue()).toEqual([WHOLE, THE_I_AM, AMEN, I_AM, I_AM_2]);
    expect(AudioPlayer.getState().qi).toBe(2);
    AudioPlayer.playTrack({ key: 'song:abd000000001', title: 'x', url: SONG_URL(1, 'abd000000001') });
    expect(queue(), 'the other "I AM", in somebody\'s own words').toEqual(['abd000000001']);
  });

  it('in a list with other songs between them the two change places: none is passed over, none comes twice', () => {
    AudioPlayer.playSongs({ ids: [I_AM, QUOTES, AMEN, '200000000001'], label: 'Pop' });
    expect(AudioPlayer.switchSongVersion(AMEN)).toBe(true);
    expect(queue()).toEqual([AMEN, QUOTES, I_AM, '200000000001']);
    expect(AudioPlayer.getState().qi).toBe(0);
    AudioPlayer.toggle();
    expect(saved().ids).toEqual([AMEN, QUOTES, I_AM, '200000000001']);
  });

  it('in every song shuffled too: a restart keeps their new places, and shuffle turned off gives each its own back', async () => {
    AudioPlayer.playSongs({ filter: { col: 'one' }, onePerFamily: true });
    const list = [I_AM, OWN, AMEN, QUOTES, THE_I_AM, WHOLE, 'eee000000001', 'fff000000001'];
    expect(queue()).toEqual(list);
    expect(AudioPlayer.switchSongVersion(THE_I_AM)).toBe(true);
    const moved = [THE_I_AM, OWN, AMEN, QUOTES, I_AM, WHOLE, 'eee000000001', 'fff000000001'];
    expect(queue()).toEqual(moved);
    AudioPlayer.toggle();
    await load(TAKES_FIXTURE);
    AudioPlayer.toggle();
    await vi.waitFor(() => expect(queue()).toEqual(moved));
    // On from there: back to the first by its new place, and a take that is in no list.
    for (let i = 0; i < 4; i++) AudioPlayer.next();
    expect(here()).toBe(I_AM);
    expect(AudioPlayer.switchSongVersion(I_AM_2)).toBe(true);
    expect(queue()).toEqual([THE_I_AM, OWN, AMEN, QUOTES, I_AM_2, WHOLE, 'eee000000001', 'fff000000001']);
    expect(AudioPlayer.setShuffle(true)).toBe(true);
    expect(here()).toBe(I_AM_2);
    expect([...queue()].sort()).toEqual([I_AM_2, OWN, AMEN, QUOTES, THE_I_AM, WHOLE, 'eee000000001', 'fff000000001'].sort());
    expect(AudioPlayer.setShuffle(false)).toBe(true);
    expect(queue()).toEqual([I_AM_2, OWN, AMEN, QUOTES, THE_I_AM, WHOLE, 'eee000000001', 'fff000000001']);
  });
});
