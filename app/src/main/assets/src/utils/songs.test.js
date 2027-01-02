// @ts-nocheck
/* Songs: the catalog taken in and kept, what plays and in what order, votes, words lit on time, and the page's place. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SONG_FIXTURE, bigSongCatalog } from './song-catalog.fixture.js';
import { isVotAudioUrl, normalizeAudioTrack } from './audio-track.js';
import { adoptSongCatalog, loadSongCatalog, normalizeSongCatalog, songById, songQueue, SongCatalog, _resetSongCatalogForTests, songsInSet, songsInVolume, basisOf, SONG_SETS, songsForKey, leadsOf, isPlaylistKey, songTier } from './song-catalog.js';
import { SongFiles, songFileName } from './song-files.js';
import { SongLines, lineOf, _resetSongLinesForTests } from './song-lines.js';
import * as TABLE from './song-times-table.js';
import { hasSungLines, shortTimes, sungTimes } from './song-times.js';
import { shortId } from './song-sort.js';
import { letterLines, songWords, sameLine, sungLine } from './song-words.js';
import { SONG_VOTE_KEYS, loadSongVotes, voteOf, setSongVote, voteToSend, downVotedIds, flushSongVotes, pendingSongVotes, _resetSongVotesForTests } from './song-votes.js';
import { mergeVotesMaps } from './song-votes-backup.js';
import { decodeSongsRoute, encodeSongsRoute, pushSongsFrame, popSongsFrame, SONGS_SCREEN } from './songs-route.js';
Object.defineProperty(window.navigator, 'vendor', { configurable: true, value: 'Google Inc.' });   // jsdom calls itself Apple's

describe('playing songs', () => {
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

    it('refuses without a catalog, and when nothing matches', async () => {
      await load(null);
      expect(AudioPlayer.playSongs({ filter: {} })).toBe(false);
      await load();
      expect(AudioPlayer.playSongs({ filter: { col: 'nowhere' } })).toBe(false);
      expect(AudioPlayer.getState().status).toBe('idle');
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
  });

  describe('songs - the sweep n3 paths', () => {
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
  });
});

describe('the catalog', () => {
  beforeEach(() => {
    _resetSongCatalogForTests();
  });

  describe('the song trust boundary — ONE exact pattern, not a prefix', () => {
    const ok = 'https://votreader.github.io/songs-3/3fa9c1d2e4b5.mp3';

    it('accepts exactly a shard mp3 named by a 12-hex id', () => {
      expect(isVotAudioUrl(ok)).toBe(true);
      expect(isVotAudioUrl('https://votreader.github.io/songs-12/000000000000.mp3')).toBe(true);
    });

    it('a song URL can never carry a letter’s key: the key is derived from the URL', () => {
      expect(normalizeAudioTrack({ key: 'wtlb1:come-love-awaits-you', title: 'x', url: ok }).key).toBe('song:3fa9c1d2e4b5');
      expect(normalizeAudioTrack({ key: null, title: 'x', url: ok }).key).toBe('song:3fa9c1d2e4b5');
    });
  });

  describe('adopting a catalog', () => {
    it('REFUSES an unknown schema major and keeps the copy it had', () => {
      adoptSongCatalog(SONG_FIXTURE);
      const before = SongCatalog.getVersion();
      expect(adoptSongCatalog({ ...SONG_FIXTURE, schema: 2, version: 'future' })).toBe(false);
      expect(adoptSongCatalog({ ...SONG_FIXTURE, schema: '2.0', version: 'future' })).toBe(false);
      expect(adoptSongCatalog({ ...SONG_FIXTURE, schema: undefined })).toBe(false);
      expect(SongCatalog.catalogVersion()).toBe('2026-09-24.6');
      expect(SongCatalog.getVersion()).toBe(before);
      // A minor bump within major 1 is still read.
      expect(normalizeSongCatalog({ ...SONG_FIXTURE, schema: '1.3' })).toBeTruthy();
      expect(normalizeSongCatalog({ ...SONG_FIXTURE, schema: 1.3 })).toBeTruthy();
    });
  });

  describe('lookups', () => {
    beforeEach(() => { adoptSongCatalog(SONG_FIXTURE); });

    it('songById resolves hidden rows too (a saved id must still resolve)', () => {
      expect(songById('aaaaaaaaaaa3')).toMatchObject({ hid: true, dup: 'aaaaaaaaaaa2' });
      expect(songById('ffffffffffff')).toBe(null);
    });
  });

  describe('order — the seeded shuffle and songQueue', () => {
    it('shuffle plays ONE version of each song — the featured one, unless a filter needs another', () => {
      adoptSongCatalog(SONG_FIXTURE);
      const all = songQueue({ filter: {}, one: true, shuffle: true, seed: 7 }).map((s) => s.id).sort();
      // fam-c's two are not one song: c2 sings the letter, c1 only has its title.
      expect(all).toEqual(['aaaaaaaaaaa1', 'bbbbbbbbbbb1', 'ccccccccccc1', 'ccccccccccc2']);
      // Worship: fam-c's featured version is rock, so its worship take stands in.
      expect(songQueue({ filter: { style: 'worship' }, one: true, shuffle: true, seed: 7 }).map((s) => s.id).sort()).toEqual(['bbbbbbbbbbb1', 'ccccccccccc1']);
    });
  });

  describe('the loader — network first, the last good copy kept (landing B)', () => {
    /** A fake IDBAdapter holding the last good copy in `meta`. */
    function fakeIdb(initial) {
      const map = new Map();
      if (initial) map.set('meta/songs-catalog', initial);
      return {
        map,
        get: vi.fn(async (store, key) => map.get(store + '/' + key)),
        put: vi.fn(async (store, key, value) => { map.set(store + '/' + key, value); }),
      };
    }
    const ok = (body) => Promise.resolve({ ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body });
    const v2 = { ...SONG_FIXTURE, version: '2026-09-25.6' };

    afterEach(() => {
      delete globalThis.IDBAdapter;
      delete globalThis.fetch;
      vi.useRealTimers();
    });

    it('fetches the published catalog URL, adopts it and keeps it as the last good copy', async () => {
      const idb = fakeIdb(SONG_FIXTURE);
      globalThis.IDBAdapter = idb;
      globalThis.fetch = vi.fn(() => ok(v2));
      let notified = 0;
      SongCatalog.subscribe(() => { notified++; });
      const p = loadSongCatalog();
      expect(notified).toBe(0);                                  // async-notify-only: nothing synchronous
      expect(await p).toBe(true);
      expect(globalThis.fetch.mock.calls[0][0]).toBe('https://votreader.github.io/songs/catalog.json');
      expect(globalThis.fetch.mock.calls[0][1]).toMatchObject({ cache: 'no-cache', credentials: 'omit' });
      expect(SongCatalog.catalogVersion()).toBe('2026-09-25.6');   // the network wins over the stored copy
      expect(idb.put).toHaveBeenCalledWith('meta', 'songs-catalog', v2);
      expect(await loadSongCatalog()).toBe(true);                 // once per launch: no second fetch
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    });

    it('offline: the last good copy is adopted', async () => {
      globalThis.IDBAdapter = fakeIdb(SONG_FIXTURE);
      globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
      expect(await loadSongCatalog()).toBe(true);
      expect(SongCatalog.loaded).toBe(true);
      expect(SongCatalog.error).toBe(false);
      expect(SongCatalog.catalogVersion()).toBe('2026-09-24.6');
      expect(songById('aaaaaaaaaaa1')).toBeTruthy();
    });
  });

  /* n3-06 (sweep 2): a takedown or a new song reached a reader only on a later
     cold launch, and never in an APK process left running for days (the loader
     fetched once per process). Now the catalog is checked again when the app
     comes back into view, when the link returns, or when a screen asks for it,
     at most once per SONG_CATALOG_RECHECK_MS. */
  describe('the loader — re-checked when the reader comes back (n3-06)', () => {
    const ok = (body) => Promise.resolve({ ok: true, status: 200, text: async () => JSON.stringify(body), json: async () => body });
    const T0 = new Date('2026-09-25T12:00:00Z');
    const firstSong = SONG_FIXTURE.songs[0].id;
    /** The fixture with its first song taken down (the publisher's `hid` flag), stamped anew. */
    const takenDown = {
      ...SONG_FIXTURE,
      version: '2026-09-25.7',
      songs: SONG_FIXTURE.songs.map((s, i) => (i === 0 ? { ...s, hid: true } : s)),
    };
    let hidden = false;
    let made = false;
    function setHidden(v) {
      hidden = v;
      document.dispatchEvent(new Event('visibilitychange'));
    }
    const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
      vi.setSystemTime(T0);
      hidden = false;
      // Under jsdom (the repo-root run) the real document and window; under node
      // (this folder's own config) bare event targets in their place.
      made = typeof document === 'undefined';
      if (made) {
        globalThis.document = new EventTarget();
        globalThis.window = new EventTarget();
      }
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
      globalThis.IDBAdapter = { get: vi.fn(async () => null), put: vi.fn(async () => {}) };
    });
    afterEach(() => {
      delete globalThis.IDBAdapter;
      delete globalThis.fetch;
      _resetSongCatalogForTests();   // drops the listeners before the targets go
      delete document.visibilityState;   // jsdom's own getter (on the prototype) answers again
      if (made) {
        delete globalThis.document;
        delete globalThis.window;
      }
      vi.useRealTimers();
    });

    it('coming back after the interval fetches again and adopts a takedown', async () => {
      globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
      expect(await loadSongCatalog()).toBe(true);
      expect(songById(firstSong).hid).toBe(false);
      globalThis.fetch = vi.fn(() => ok(takenDown));
      setHidden(true);
      vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
      setHidden(false);
      await flush();
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      expect(SongCatalog.catalogVersion()).toBe('2026-09-25.7');
      expect(songById(firstSong).hid).toBe(true);
      expect(globalThis.IDBAdapter.put).toHaveBeenLastCalledWith('meta', 'songs-catalog', takenDown);
    });

    it('an OLDER catalog (a CDN edge, a stale copy) never replaces the one loaded: a takedown stays', async () => {
      globalThis.fetch = vi.fn(() => ok({ ...takenDown, generated: '2026-09-25T10:00:00-06:00' }));
      await loadSongCatalog();
      expect(songById(firstSong).hid).toBe(true);
      const puts = globalThis.IDBAdapter.put.mock.calls.length;
      globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));   // generated 2026-09-24T23:40:00-06:00
      vi.setSystemTime(new Date(T0.getTime() + 31 * 60 * 1000));
      setHidden(true); setHidden(false);
      await flush();
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      expect(songById(firstSong).hid).toBe(true);
      expect(globalThis.IDBAdapter.put.mock.calls.length).toBe(puts);
    });

    it('a launch that found no catalog anywhere loads when the link comes back', async () => {
      globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('offline')));
      expect(await loadSongCatalog()).toBe(false);
      expect(SongCatalog.error).toBe(true);
      globalThis.fetch = vi.fn(() => ok(SONG_FIXTURE));
      window.dispatchEvent(new Event('online'));
      await flush();
      expect(SongCatalog.loaded).toBe(true);
      expect(SongCatalog.error).toBe(false);
    });
  });
});

describe('a song by a line of it', () => {
  const WORDS = 'https://votreader.github.io/songs/words.json';
  const file = (id, more = {}) => ({ schema: 1, id, words: {
    'fam-a': 'Come, love awaits you\nI left the ninety-nine\n\nwhen the sky caved in',
    'fam-b': 'You don’t have to stand alone\nEvery wall falls in between\nHe went out for the one of ninety, and nine stayed', ...more } });
  const ok = (body) => Promise.resolve({ ok: true, status: 200, text: async () => JSON.stringify(body) });
  const sung = (typed, inARow = true) => Object.fromEntries(SongLines.singing(lineOf(typed), SongCatalog.families(), inARow));
  let kept;
  beforeEach(() => {
    _resetSongCatalogForTests(); _resetSongLinesForTests(); vi.useRealTimers();
    kept = new Map();
    globalThis.IDBAdapter = { get: async (store, key) => kept.get(key), put: async (store, key, v) => { kept.set(key, v); } };
    adoptSongCatalog({ ...SONG_FIXTURE, words: 'w1' });
  });
  afterEach(() => { delete globalThis.IDBAdapter; delete globalThis.fetch; });

  it('is found by the words in a row, whatever its marks, the last as far as it is typed, and over a line’s end', async () => {
    globalThis.fetch = vi.fn(() => ok(file('w1')));
    expect(sung('dont have to stand')).toEqual({});
    await SongLines.load();
    expect(sung('dont have to stand al')).toEqual({ 'fam-b': 'You don’t have to stand alone' });
    expect(sung('ninety nine when the sky')).toEqual({ 'fam-a': 'I left the ninety-nine / when the sky caved in' });
    expect(sung('ninety')).toEqual({});   // (one word is a name, not a line)
  });
  it('or by all its words in a line or two', async () => {
    globalThis.fetch = vi.fn(() => ok(file('w1', { 'fam-c': 'Nine ' + 'and on it went '.repeat(20) + 'until ninety left' })));
    await SongLines.load();
    expect(sung('left ninety nine', false)).toEqual({ 'fam-a': 'I left the ninety-nine' });
    expect(sung('wall falls alone', false)).toEqual({ 'fam-b': 'You don’t have to stand alone / Every wall falls in between' });
    expect(sung('left ninety camels', false)).toEqual({});
  });
  it('the words are asked for once, kept, and asked for again only when the catalog names others', async () => {
    globalThis.fetch = vi.fn(() => ok(file('w1')));
    await Promise.all([SongLines.load(), SongLines.load()]);
    await SongLines.load();
    expect(globalThis.fetch.mock.calls.map((c) => c[0])).toEqual([WORDS]);
    // the next launch, with no connection: the kept ones
    _resetSongLinesForTests();
    globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    await SongLines.load();
    expect([globalThis.fetch.mock.calls.length, Object.keys(sung('every wall falls'))]).toEqual([0, ['fam-b']]);
    // a word changed: the old ones stand until the new are in, and a refused ask is not made again at every key
    adoptSongCatalog({ ...SONG_FIXTURE, words: 'w2' });
    await SongLines.load(); await SongLines.load();
    expect([globalThis.fetch.mock.calls.length, Object.keys(sung('every wall falls'))]).toEqual([1, ['fam-b']]);
  });
});

describe('the lists', () => {
  const song = (o) => ({
    t: 'Untitled', f: '', v: '', st: [], dl: 'sung', lang: 'en', src: { k: 'none', id: '', c: 'l' },
    d: 180, b: 3000000, sh: 1, cr: null, lyr: 0, rd: null, fs: '2025-09-21', hid: false, dup: null, ...o,
  });
  const fam = (o) => ({ n: 1, col: 'inspired', src: { k: 'none', id: '', c: 'l' }, lb: 'unknown', ...o });

  const ids = (list) => list.map((s) => s.id);

  beforeEach(() => { _resetSongCatalogForTests(); });

  /* songs-sort slice 2: the catalog's own basis (bs) and delivery (dv), catalog 2026-11-27.2157.2 on. */
  const SORTED = {
    schema: 1, version: 'sets.2', generated: '', readings: [], styles: {},
    bases: { 'letter-words': 'A Letter\'s own words', original: 'Flock originals', bogus: 'never read' },
    songs: [
      song({ id: 'a00000000001', f: 'w', bs: 'letter-words', dv: 'sung', src: { k: 'letter', id: 'one:a', c: 'h' }, cr: 'Sky' }),
      song({ id: 'a00000000002', f: 'w', bs: 'letter-words', dv: 'spoken-music', dl: 'spoken', src: { k: 'letter', id: 'one:a', c: 'h' } }),
      song({ id: 'a00000000003', f: 'w', bs: 'letter-inspired', dv: 'sung', src: { k: 'letter', id: 'one:a', c: 'h' }, cr: 'Sky' }),
      song({ id: 'b00000000001', f: 'b', bs: 'bible-words', dv: 'sung', vs: true, src: { k: 'bible', id: 'john:1', c: 'h' } }),
      song({ id: 'b00000000002', f: 'b', bs: 'bible-inspired', dv: 'sung' }),
      song({ id: 'e00000000001', f: 'g', bs: 'inspired', dv: 'spoken-music', dl: 'spoken', cr: 'Ana' }),
      song({ id: 'f00000000001', f: 'o', bs: 'original', dv: 'sung', cr: 'Ana' }),
      song({ id: 'c00000000001', f: 'p', bs: 'prayer', dv: 'sung' }),
      song({ id: 'd00000000001', f: 'u', bs: 'unsorted', dv: 'sung', vs: true, src: { k: 'letter', id: 'one:b', c: 'h' } }),
      song({ id: 'ab0000000001', f: 'x', bs: 'made-up', dv: 'sung', hid: false }),
      song({ id: 'ae0000000001', f: 'h', bs: 'original', dv: 'sung', hid: true, cr: 'Hidden' }),
    ],
    families: [
      fam({ id: 'w', t: 'W', feat: 'a00000000001', n: 3, col: 'one', vfeat: 'a00000000001' }),
      fam({ id: 'b', t: 'B', feat: 'b00000000001', n: 2, col: 'bible' }),
      fam({ id: 'g', t: 'G', feat: 'e00000000001' }),
      fam({ id: 'o', t: 'O', feat: 'f00000000001', col: 'originals' }),
      fam({ id: 'p', t: 'P', feat: 'c00000000001', col: 'prayers' }),
      fam({ id: 'u', t: 'U', feat: 'd00000000001', col: 'one' }),
      fam({ id: 'x', t: 'X', feat: 'ab0000000001' }),
      fam({ id: 'h', t: 'H', feat: 'ae0000000001', col: 'originals' }),
    ],
  };

  describe('the sets on bs and dv', () => {
    beforeEach(() => { adoptSongCatalog(SORTED); });

    it('every sorted, visible song is on exactly one of the hub\'s sets', () => {
      const seen = new Map();
      for (const name of SONG_SETS) for (const s of songsInSet(name)) seen.set(s.id, (seen.get(s.id) || 0) + 1);
      const sorted = SongCatalog.songs().filter((s) => !s.hid && s.sh && basisOf(s));
      for (const s of sorted) expect([s.id, seen.get(s.id)]).toEqual([s.id, 1]);
    });
  });

  describe('a kept playlist by its key', () => {
    beforeEach(() => { adoptSongCatalog(SORTED); });

    it('reads a set, a maker, a volume and a volume split; one of each takes each song\'s lead', () => {
      expect(ids(songsForKey('maker:Sky', false))).toEqual(['a00000000001', 'a00000000003']);
      expect(ids(songsForKey('maker:Sky', true))).toEqual(['a00000000001']);
      expect(ids(songsForKey('col:one:words', false))).toEqual(['a00000000001', 'a00000000002']);
      expect(ids(songsForKey('col:one', true))).toEqual(['a00000000001', 'd00000000001']);
      expect(ids(songsForKey('bible', true)), 'one title: Scripture\'s words, and a song about them').toEqual(['b00000000001', 'b00000000002']);
      expect(ids(songsForKey('scripture', true))).toEqual(['b00000000001']);
      expect(ids(songsForKey('passage', true))).toEqual(['b00000000002']);
      expect(songsForKey('col:one:bogus', false)).toEqual([]);
      expect(songsForKey(7, false)).toEqual([]);
      expect(ids(leadsOf(songsInSet('words')))).toEqual(['a00000000001']);
    });
  });

  /* The order of a list (Corbin 2026-12-02: "the sorting is also just sort of, poor"): closest to the Word first, then
     where the words come from (a Letter in reading order, Scripture in canon order), then A to Z. */
  const ORDER = {
    schema: 1, version: 'order.1', generated: '', readings: [], styles: {},
    songs: [
      song({ id: '0a0000000001', f: 'n1', t: '30.4 My Watchmen Are Sent', bs: 'inspired', cr: 'Trent' }),
      song({ id: '0a0000000002', f: 'n2', t: 'Abide', bs: 'inspired', cr: 'Trent' }),
      song({ id: '0a0000000003', f: 'n3', t: '_The Origin of Life_', bs: 'inspired' }),
      song({ id: '0a0000000004', f: 'n4', t: 'zion Rising', bs: 'inspired' }),
      song({ id: '0b0000000001', f: 'l1', t: 'Second', bs: 'letter-words', src: { k: 'letter', id: 'one:second', c: 'h' }, cr: 'Trent' }),
      song({ id: '0b0000000002', f: 'l2', t: 'A First', bs: 'letter-words', src: { k: 'letter', id: 'one:first', c: 'h' } }),
      song({ id: '0b0000000003', f: 'l3', t: 'Rebuke', bs: 'letter-words', src: { k: 'letter', id: 'rebuke:r', c: 'h' } }),
      song({ id: '0b0000000004', f: 'l4', t: 'Aaa Low Link', bs: 'letter-words', src: { k: 'letter', id: 'one:first', c: 'l' } }),
      song({ id: '0c0000000001', f: 'p1', t: 'Psalm', bs: 'bible-words', src: { k: 'bible', id: 'psalms:23', c: 'h' } }),
      song({ id: '0c0000000002', f: 'p2', t: 'Genesis', bs: 'bible-words', src: { k: 'bible', id: 'genesis:1', c: 'h' } }),
      song({ id: '0c0000000003', f: 'p3', t: 'Matthew', bs: 'bible-words', src: { k: 'bible', id: 'matthew-plain:5', c: 'm' } }),
      song({ id: '0c0000000004', f: 'p4', t: 'Psalm Later', bs: 'bible-words', src: { k: 'bible', id: 'psalms:119', c: 'h' } }),
      song({ id: '0d0000000001', f: 'h1', t: 'Hybrid', bs: 'letter-words', bs2: 'inspired', src: { k: 'letter', id: 'one:first', c: 'h' }, cr: 'Trent' }),
      song({ id: '0e0000000001', f: 'o1', t: 'Own', bs: 'original', cr: 'Trent' }),
      song({ id: '0e0000000002', f: 'a1', t: 'About First', bs: 'letter-inspired', src: { k: 'letter', id: 'one:first', c: 'h' }, cr: 'Trent' }),
    ],
    families: [],
  };
  for (const s of ORDER.songs) ORDER.families.push(fam({ id: s.f, t: s.t, feat: s.id, col: s.src.k === 'letter' ? s.src.id.split(':')[0] : 'inspired' }));

  describe('the order of a list', () => {
    const g = /** @type {any} */ (globalThis);
    const saved = {};
    beforeEach(() => {
      saved.reg = g.COL_BY_KEY; saved.arr = g.colLetterArr;
      delete g.COL_BY_KEY; delete g.colLetterArr;
      adoptSongCatalog(ORDER);
      return () => { g.COL_BY_KEY = saved.reg; g.colLetterArr = saved.arr; };
    });

    it('a volume reads its Letters in order, each Letter\'s songs closest to the Word first', () => {
      g.COL_BY_KEY = new Map([['one', { key: 'one' }]]);
      g.colLetterArr = () => [{ id: 'first' }, { id: 'second' }];
      expect(ids(songsInVolume('one', 'all'))).toEqual(['0b0000000002', '0d0000000001', '0e0000000002', '0b0000000001']);   // a low link says nothing: no volume
    });
  });
});

describe('saving the file', () => {
  const ZIP = { u: 'https://github.com/VOTReader/songs/releases/download/sets-2026-11-28/words.zip', b: 212000000, n: 63, at: '2026-11-28' };
  const realFetch = globalThis.fetch;
  let saved;

  function catalogWith(zips) {
    return { ...SONG_FIXTURE, version: 'files.1', zips };
  }

  beforeEach(() => {
    _resetSongCatalogForTests();
    SongFiles._resetForTests();
    try { window.localStorage.clear(); } catch { /* none */ }
    saved = [];
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { saved.push({ href: this.href, name: this.download }); });
  });
  afterEach(() => { vi.restoreAllMocks(); globalThis.fetch = realFetch; });

  describe('file names', () => {
    it('takes out what no file system allows, and trailing dots', () => {
      expect(songFileName({ t: 'What? Is: "This" / That...', cr: 'a|b' })).toBe('What Is This That - a b.mp3');
      expect(songFileName({ t: '', cr: null })).toBe('Song.mp3');
    });
  });

  describe('the catalog\'s ready-made zips', () => {
    it('reads a zip per playlist key, https only, known keys only', () => {
      adoptSongCatalog(catalogWith({
        words: ZIP,
        'col:wtlb1:about': { ...ZIP, u: 'https://example.org/a.zip' },
        'maker:Sky': { ...ZIP, u: 'https://example.org/sky.zip' },
        spoken: { ...ZIP, u: 'http://example.org/plain.zip' },
        'col:nowhere': ZIP,
        'col:wtlb1:other': ZIP,
        nonsense: ZIP,
        about: { ...ZIP, b: 0 },
      }));
      expect(SongCatalog.zipOf('words')).toEqual({ ...ZIP, p: [] });
      expect(SongCatalog.zipOf('col:wtlb1:about').u).toBe('https://example.org/a.zip');
      expect(SongCatalog.zipOf('maker:Sky').u).toBe('https://example.org/sky.zip');
      for (const k of ['spoken', 'col:nowhere', 'col:wtlb1:other', 'nonsense', 'about', 'inspired']) expect(SongCatalog.zipOf(k)).toBeNull();
    });
  });

  describe('one song', () => {
    it('saves the MP3 as "Title - Maker.mp3"; says so', async () => {
      adoptSongCatalog(SONG_FIXTURE);
      const song = SongCatalog.songs().find((s) => s.cr);
      globalThis.fetch = vi.fn(async () => new Response(new Uint8Array(8), { status: 200 }));
      await SongFiles.downloadOne(song);
      expect(globalThis.fetch).toHaveBeenCalledWith(SongCatalog.songAssetUrl(song), expect.anything());
      expect(saved).toEqual([{ href: 'blob:x', name: song.t + ' - ' + song.cr + '.mp3' }]);
      expect(SongFiles.stateOfOne(song.id)).toBe('saved');
    });
  });
});

describe('what a song is', () => {
  const row = (o) => ({ t: 'A song', f: 'fam-' + o.id, v: '', st: [], dl: 'sung', lang: 'en', src: { k: 'none', id: '', c: 'l' }, d: 180, b: 1, sh: 1, fs: '2026-12-01', ...o });
  const catalogOf = (songs) => ({ schema: 1, version: 't', generated: '', songs, families: [], readings: [], styles: { pop: 'Pop', retro: 'Retro', spanish: 'Spanish', blues: 'Blues' } });
  const LETTER = { k: 'letter', id: 'one:the-letter', c: 'h' };
  const ids = (list) => list.map((s) => s.id.slice(-1)).join('');

  afterEach(() => _resetSongCatalogForTests());

  describe('the catalog, sorted', () => {
    const songs = [
      row({ id: 'aaaaaaaaaaa1', w: 'only', k: 'letter', g: 'rock', src: LETTER, bs: 'letter-inspired', vs: false }),
      row({ id: 'aaaaaaaaaaa2', w: 'only', k: 'letter', g: 'cinematic', src: LETTER, bs: 'letter-words', dv: 'spoken-music' }),
      row({ id: 'aaaaaaaaaaa3', w: 'only', k: 'bible', g: 'folk', bs: 'bible-words' }),
      row({ id: 'aaaaaaaaaaa4', w: 'part', k: 'letter', g: 'pop', g2: 'rock', src: LETTER, bs: 'letter-words', vs: true }),
      row({ id: 'aaaaaaaaaaa5', bs: 'original', st: ['retro', 'pop'] }),
      row({ id: 'aaaaaaaaaaa6', w: 'only', k: 'letter', g: 'pop', lang: 'es', src: LETTER, bs: 'letter-words' }),
    ];
    it('the Lord\'s Word only holds the Letters sung, read aloud, and Scripture, and nothing with a word added', () => {
      adoptSongCatalog(catalogOf(songs));
      expect(ids(songsForKey('only', true))).toBe('1623');
      expect(songTier(songById('aaaaaaaaaaa4'))).toBe('partly');
      expect(isPlaylistKey('only')).toBe(true);
      expect(SONG_SETS).not.toContain('only');           // its three parts have the ready-made files
    });
    it('a queue saved with a tag of an older build still finds its songs', () => {
      adoptSongCatalog(catalogOf(songs));
      expect(ids(songQueue({ filter: { style: 'retro' } }))).toBe('5');
      expect(ids(songQueue({ filter: { style: 'spanish' } }))).toBe('6');
    });
  });
});

describe('when each line is sung', () => {
  const A = 'a1b2c3d4e5f6', B = 'b1b2c3d4e5f6';
  /** The reader over another table. */
  const reader = async (whole, inside = '') => {
    vi.resetModules();
    vi.doMock('./song-times-table.js', () => ({ SUNG_LINES: whole, SUNG_INSIDE: inside }));
    return import('./song-times.js');
  };
  afterEach(() => { vi.doUnmock('./song-times-table.js'); vi.resetModules(); });

  describe('song-times', () => {
    it('reads back what was written: lines passed over, sung again, after a long rest, in a long letter', async () => {
      const at = [{ c: 3, s: 0.25 }, { c: 4, s: 4 }, { c: 6, s: 9.5 }, { c: 6, s: 60 }, { c: 7, s: 75.5 }, { c: 0, s: 91 }, { c: 130, s: 400.25 }];
      const { sungTimes: read } = await reader(shortTimes(B, 5, [{ c: 0, s: 1 }]) + ' ' + shortTimes(A, 133, at));
      expect(read(A)).toEqual({ n: 133 % 64, inside: false, at });
      expect(read(B).at).toEqual([{ c: 0, s: 1 }]);
    });

    it('the app\'s own table: each song once, its lines one after another within the song', () => {
      const pieces = [TABLE.SUNG_LINES, TABLE.SUNG_INSIDE].flatMap((t) => t.split(' '));
      expect(new Set(pieces.map((p) => p.slice(0, 4))).size).toBe(pieces.length);
      expect(hasSungLines('1c8e2e3ff254')).toBe(true);          // The Alarm of War, published without any words
      expect(TABLE.SUNG_LINES).toContain(shortId('1c8e2e3ff254'));
      const { at } = sungTimes('1c8e2e3ff254');
      expect(at[0].c).toBeGreaterThan(40);
      at.forEach((x, i) => { if (i) expect(x.s).toBeGreaterThan(at[i - 1].s); expect(x.s).toBeLessThan(183); });
    });
  });
});

describe('the words under a song', () => {
  const para = (t, kind = '') => ({ kind, pieces: [{ t }] });
  const POEM = letterLines('wtlb1:come', [
    { kind: 'head', lead: true, pieces: [{ t: 'From The Lord' }] },
    para('Come, all those who are crippled;\nLet us run and leap for joy together!'),
    para('Come, all those faithless;\nI shall fill your cup, and watch how it overflows!'),
    para('Come, all murderers;\nWatch Me raise you, and all who sleep, from the grave.'),
  ]);
  const line = (t, s, e = s + 3) => ({ t, s, e });
  const take = (synced, ...lines) => ({ synced, lines });

  const A = take(true, line('Come all those who are crippled', 10), line('Let us run and leap for joy together', 14), line('Come all those faithless', 20),
    line('I shall fill your cup and watch how it overflows', 24), line('Come all murderers', 30), line('Watch me raise you and all who sleep from the grave', 34));
  const B = take(true, line('[Verse]', 0), line('Come all those who are crippled, let us run and leap for joy together', 30, 38), line('Come, all those faithless', 41),
    line('I shall fill your cup and watch how it overflows', 45), line('Come all those faithless', 60), line('I shall fill your cup and watch how it overflows', 64));

  describe('songWords', () => {
    it('lies on the letter’s lines, with the second each is sung', () => {
      const w = songWords(A, POEM, true);
      expect(w.of).toBe('wtlb1:come');
      expect(w.at.map((x) => x.c)).toEqual([0, 1, 2, 3, 4, 5]);
      expect(w.at[1].s).toBe(14);
    });
    it('times that were not proved light nothing, and the words still stand', () => {
      const w = songWords({ ...A, synced: false }, POEM, true);
      expect(w.of).toBe('wtlb1:come');
      expect(w.at).toEqual([]);
    });
  });

  it('what the maker told the machine, and who sings, are no words to read', () => {
    const told = ['[Genre / Vibe: West Coast hip-hop, modern trap.', 'Instrumentation: Heavy 808 sub-bass, crisp trap drums.', 'Vocals: Male rap vocals. You can specify a male rap lead]', 'Emotional, Intimate]', '*(Verse 1 – The Deception)*', '(Bridge (Hook)'];
    expect(told.map(sungLine)).toEqual(told.map(() => ''));
    expect(['Voice 2: Not by might, not by power', 'All: Walls come down', 'They’re from *The Volumes of Truth*', 'Ask anything: He hears [Chorus]'].map(sungLine))
      .toEqual(['Not by might, not by power', 'Walls come down', 'They’re from The Volumes of Truth', 'Ask anything: He hears']);
  });

  describe('sameLine', () => {
    const a = songWords(A, POEM, true), b = songWords(B, POEM, true);
    it('goes on at the line being sung, a breath before it', () => {
      expect(sameLine(a, 21, b)).toBeCloseTo(41 - 0.15, 3);
      expect(sameLine(b, 42, a)).toBeCloseTo(20 - 0.15, 3);
    });
  });
});

describe('votes', () => {
  const A = 'aaaaaaaaaaaa';
  const B = 'bbbbbbbbbbbb';
  const C = 'cccccccccccc';

  /** A meta store in memory, IDBAdapter's get/put shape. */
  function fakeIdb(seed = {}) {
    const data = new Map(Object.entries(seed));
    return {
      data,
      get: vi.fn(async (store, key) => (store === 'meta' ? data.get(key) : undefined)),
      put: vi.fn(async (store, key, value) => { if (store === 'meta') data.set(key, JSON.parse(JSON.stringify(value))); }),
    };
  }

  /** fetch answering the vote URL with `status` (or throwing when status is 'net'). */
  function fakeFetch(status) {
    return vi.fn(async (url, init) => {
      if (status === 'net') throw new TypeError('Failed to fetch');
      return { status, ok: status >= 200 && status < 300, text: async () => '', url, init };
    });
  }

  const settle = () => new Promise((r) => setTimeout(r, 0));

  let idb;
  beforeEach(() => {
    _resetSongVotesForTests();
    idb = fakeIdb();
    globalThis.IDBAdapter = idb;
    globalThis.fetch = fakeFetch(204);
  });
  afterEach(() => {
    _resetSongVotesForTests();
    delete globalThis.IDBAdapter;
    delete globalThis.fetch;
    delete window.AndroidBridge;
  });

  describe('what a change of vote sends (👎 never leaves the device)', () => {
    it('sends 1 for a 👍, 0 when a 👍 is cleared or turned into 👎, nothing else', () => {
      expect(voteToSend(0, 1)).toBe(1);
      expect(voteToSend(-1, 1)).toBe(1);
      expect(voteToSend(1, 0)).toBe(0);
      expect(voteToSend(1, -1)).toBe(0);
      expect(voteToSend(0, -1)).toBe(null);
      expect(voteToSend(-1, 0)).toBe(null);
      expect(voteToSend(1, 1)).toBe(null);
    });

    it('a 👎 on a song with no vote puts nothing in the outbox and makes no request', async () => {
      await loadSongVotes();
      globalThis.fetch.mockClear();
      setSongVote(A, -1);
      await settle();
      expect(voteOf(A)).toBe(-1);
      expect(pendingSongVotes()).toEqual([]);
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(downVotedIds()).toEqual([A]);
    });
  });

  describe('the pair: one vote, changeable, the lit one clears', () => {
    it('saves the votes on the device and reads them back on the next launch', async () => {
      await loadSongVotes();
      setSongVote(A, 1, 1000);
      setSongVote(B, -1, 2000);
      await settle();
      const saved = idb.data.get(SONG_VOTE_KEYS.votes);
      expect(saved).toEqual({ [A]: { v: 1, at: 1000 }, [B]: { v: -1, at: 2000 } });
      _resetSongVotesForTests();
      globalThis.IDBAdapter = fakeIdb({ [SONG_VOTE_KEYS.votes]: saved });
      await loadSongVotes();
      expect(voteOf(A)).toBe(1);
      expect(voteOf(B)).toBe(-1);
    });
  });

  describe('the outbox', () => {
    it('keeps the vote with no network, and sends it when the link is back', async () => {
      globalThis.fetch = fakeFetch('net');
      await loadSongVotes();
      setSongVote(A, 1, Date.now());
      await flushSongVotes();
      expect(voteOf(A)).toBe(1);                        // shows at once, as any vote
      expect(pendingSongVotes()).toHaveLength(1);
      expect(Object.keys(idb.data.get(SONG_VOTE_KEYS.outbox))).toEqual([A]);
      globalThis.fetch = fakeFetch(204);
      window.dispatchEvent(new Event('online'));
      await settle();
      await flushSongVotes();
      expect(pendingSongVotes()).toEqual([]);
    });

    it('holds only the latest state per song: like then clear offline sends one 0', async () => {
      globalThis.fetch = fakeFetch('net');
      await loadSongVotes();
      const t = Date.now();
      setSongVote(A, 1, t);
      setSongVote(A, 0, t + 10);
      await flushSongVotes();
      expect(pendingSongVotes()).toEqual([expect.objectContaining({ song: A, v: 0, at: t + 10 })]);
    });

    it('in the APK hands the votes to the native job instead of posting them', async () => {
      const queued = [];
      window.AndroidBridge = { queueSongVote: (json) => { queued.push(JSON.parse(json)); return true; } };
      await loadSongVotes();
      globalThis.fetch.mockClear();
      setSongVote(A, 1, Date.now());
      await flushSongVotes();
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(queued).toEqual([expect.objectContaining({ song: A, v: 1 })]);
      expect(pendingSongVotes()).toEqual([]);
    });
  });

  describe('a vote cast before the votes are read', () => {
    /** gets answer later, with the data as it was when asked */
    const slowReads = () => {
      let open = () => {};
      const gate = new Promise((r) => { open = r; });
      idb.get = vi.fn(async (store, key) => { const v = store === 'meta' ? idb.data.get(key) : undefined; await gate; return v; });
      return () => open();
    };

    it('keeps every stored vote on the device', async () => {
      idb.data.set(SONG_VOTE_KEYS.votes, { [A]: { v: 1, at: 1 }, [B]: { v: -1, at: 2 } });
      const read = slowReads();
      setSongVote(C, 1, Date.now());
      await settle();
      read();
      await loadSongVotes();
      await settle();
      expect(Object.keys(idb.data.get(SONG_VOTE_KEYS.votes)).sort()).toEqual([A, B, C].sort());
      expect(voteOf(A)).toBe(1);
      expect(voteOf(B)).toBe(-1);
    });

    it('a load that could not read the device writes nothing over it; the next one does', async () => {
      idb.data.set(SONG_VOTE_KEYS.votes, { [A]: { v: 1, at: 1 } });
      const real = globalThis.IDBAdapter;
      delete globalThis.IDBAdapter;   // bundle-b not there yet
      setSongVote(B, 1, Date.now());
      await loadSongVotes();
      globalThis.IDBAdapter = real;
      setSongVote(C, -1, Date.now());
      await settle(); await settle();
      expect(Object.keys(idb.data.get(SONG_VOTE_KEYS.votes)).sort()).toEqual([A, B, C].sort());
    });
  });
});

describe('song-votes-backup (data-rest-n1)', () => {
  it('merge: newest at wins, a tie keeps the live vote, nothing is taken away', () => {
    const { merged, changed } = mergeVotesMaps({ a: { v: 1, at: 5 }, b: { v: -1, at: 5 } }, { a: { v: -1, at: 5 }, b: { v: 1, at: 6 }, c: { v: 1, at: 1 } });
    expect(merged).toEqual({ a: { v: 1, at: 5 }, b: { v: 1, at: 6 }, c: { v: 1, at: 1 } });
    expect(changed).toBe(true);
    expect(mergeVotesMaps({ a: { v: 1, at: 5 } }, { a: { v: 1, at: 2 } }).changed).toBe(false);
  });
});

describe('songs-route: the Songs stack in audioColKey', () => {
  it('reads anything that is not ours as the hub, never a throw', () => {
    for (const key of [null, undefined, '', 'wtlb1', 'study:abc', 'songs:', 'songs:{bad json', 'songs:{"k":"hub"}', 'songs:[]', 'songs:[{"k":"nope"}]', 42]) {
      expect(decodeSongsRoute(key)).toEqual([{ k: 'hub' }]);
    }
  });

  it('round-trips hub, list, song and readings frames', () => {
    const frames = [{ k: 'hub' }, { k: 'find', q: 'love awaits' }, { k: 'list', v: 'col:wtlb1', sp: 'words' }, { k: 'list', v: 'set:only', st: 'folk', by: 'Yah’s Beats', vol: 'two' },
      { k: 'list', v: 'snd:rock', by: '?', w: '1' }, { k: 'song', v: 'come-love-awaits-you' }, { k: 'down' }, { k: 'readings' }];
    expect(decodeSongsRoute(encodeSongsRoute(frames))).toEqual(frames);
    expect(SONGS_SCREEN).toBe('audio-library-songs');
  });

  it('opens what an older build left in a tab', () => {
    const was = [{ k: 'hub', st: 'folk' }, { k: 'hub', q: 'love' }, { k: 'list', v: 'top:loved' }, { k: 'list', v: 'new' }, { k: 'list', v: 'shelf:bible' }, { k: 'list', v: 'makers' }];
    expect(decodeSongsRoute('songs:' + JSON.stringify(was))).toEqual([{ k: 'list', v: 'snd:folk' }, { k: 'find', q: 'love' }, { k: 'list', v: 'set:all' }, { k: 'list', v: 'top:new' },
      { k: 'list', v: 'set:bible' }, { k: 'list', v: 'makers' }]);
  });

  it('pushes, pops to the bottom frame and then reports the way out', () => {
    let key = encodeSongsRoute([{ k: 'hub' }]);
    key = pushSongsFrame(key, { k: 'list', v: 'saved' });
    expect(decodeSongsRoute(key)).toEqual([{ k: 'hub' }, { k: 'list', v: 'saved' }]);
    key = popSongsFrame(key);
    expect(decodeSongsRoute(key)).toEqual([{ k: 'hub' }]);
    expect(popSongsFrame(key)).toBeNull();
  });
});
