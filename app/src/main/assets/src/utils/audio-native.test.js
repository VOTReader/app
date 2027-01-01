// @ts-nocheck
/* The Android app's own player and the page agree: what plays, where, and what the lock screen did. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe("the page's player over the phone's", () => {
  class FakeAudio extends EventTarget {
    constructor() { super(); FakeAudio.last = this; this.src = ''; this.currentTime = 0; this.readyState = 0; this.duration = 0; this.paused = true; this.error = null; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    load() {}
    removeAttribute() { this.src = ''; }
  }

  const MANIFEST = {
    'vol1:letter-a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']],
    'vol1:letter-c': [['idC', 'T']],
  };
  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';

  let AudioPlayer;
  let bridge;

  const send = (e) => window.__votNativeAudio(JSON.stringify(e));
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const loads = () => bridge.audioLoad.mock.calls.map((c) => JSON.parse(c[0]));
  const ITEMS = [{ id: 'letter-a', title: 'Letter A' }, { id: 'letter-c', title: 'Letter C' }];
  function setOnline(value) {
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
  }
  async function downloaded(ids) {
    bridge.offlineAudioState = () => JSON.stringify({ items: ids.map((id) => ({ url: URL_OF(id), key: '', title: '', bytes: 1, savedAt: 1 })), totalBytes: ids.length, freeBytes: 1e9, active: null, queued: [] });
    const { OfflineAudio } = await import('./offline-audio.js');
    OfflineAudio.refresh();
  }

  beforeEach(async () => {
    FakeAudio.last = null;
    globalThis.Audio = FakeAudio;
    globalThis.AUDIO_MANIFEST = MANIFEST;
    localStorage.removeItem('vot-audio-pos');
    localStorage.setItem('vot.audioEngine', 'native');
    bridge = {
      setAudioActive: vi.fn(() => true), setAudioNowPlaying: vi.fn(),
      audioLoad: vi.fn(), audioPlay: vi.fn(), audioPause: vi.fn(), audioSeek: vi.fn(), audioRate: vi.fn(),
      audioVolume: vi.fn(), audioUpcoming: vi.fn(), audioRelease: vi.fn(), audioJournal: vi.fn(() => ''),
      audioAskNotifications: vi.fn(), audioMeta: vi.fn(),
    };
    window.AndroidBridge = bridge;
    vi.resetModules();
    AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
  });

  afterEach(() => {
    // End this test's session. vi.resetModules gives each test its own player, and one left playing keeps its native
    // stand-in's 250 ms clock running; nativeBridge() reads window.AndroidBridge at each call, so that old player told
    // the NEXT test's bridge what it would play next (ra2's "what comes next is back" read idC or a song instead of
    // idA2 whenever a tick fell inside its flush: a red hook run on a loaded machine, 10-23 and 12-02).
    AudioPlayer.stop();
    const arbiter = globalThis.__votAudioArbiter;
    if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
    delete globalThis.__votAudioArbiter;
    delete globalThis.__votAudioListened;
    delete globalThis.AUDIO_MANIFEST;
    delete globalThis.Audio;
    delete window.AndroidBridge;
    delete window.__votNativeAudio;
    localStorage.removeItem('vot.audioEngine');
    setOnline(true);
    vi.restoreAllMocks();
  });

  describe('audio-player on the native player (m3)', () => {
    it('hands native the recording, its lock-screen text and the next part; the WebView keep-alive stays out', async () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' }, collectionLabel: 'Volume One' });
      expect(FakeAudio.last).toBeNull();   // no <audio> made
      const [load] = loads();
      expect(load.url).toBe(URL_OF('idA1'));
      expect(load.title).toBeTruthy();
      expect(load.upcoming.map((t) => t.url)).toEqual([URL_OF('idA2')]);
      expect(load.upcoming[0].rate).toBe(1);
      expect(bridge.audioPlay).toHaveBeenCalled();
      send({ type: 'state', url: URL_OF('idA1'), pos: 0, dur: 60000, playing: true, want: true });
      await flush();
      expect(AudioPlayer.getState().status).toBe('playing');
      expect(AudioPlayer.getState().duration).toBe(60);
      expect(bridge.setAudioActive).not.toHaveBeenCalled();
      expect(bridge.setAudioNowPlaying).not.toHaveBeenCalled();
    });

    it('a seam native crossed moves the queue on without a reload, and the letter is credited at its real end', async () => {
      const listened = vi.fn();
      globalThis.__votAudioListened = listened;
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
      send({ type: 'state', url: URL_OF('idA1'), pos: 0, dur: 60000, playing: true, want: true });
      send({ type: 'transition', from: URL_OF('idA1'), url: URL_OF('idA2'), seq: 1, pos: 100, dur: 50000, playing: true, want: true });
      await flush();
      const s = AudioPlayer.getState();
      expect(s.qi).toBe(1);
      expect(s.status).toBe('playing');
      expect(s.duration).toBe(50);
      expect(bridge.audioLoad).toHaveBeenCalledTimes(1);   // part 2 adopted, not loaded
      expect(listened).not.toHaveBeenCalled();            // part 1 is not the whole letter
      // Part 2 is the last: nothing comes after it, and native is told so.
      expect(bridge.audioUpcoming).toHaveBeenLastCalledWith('[]');
      send({ type: 'state', url: URL_OF('idA2'), pos: 50000, dur: 50000, playing: false, want: false, ended: true });
      expect(listened).toHaveBeenCalledWith('vol1', 'letter-a', 0);
      expect(AudioPlayer.getState().status).toBe('idle');
      expect(bridge.audioRelease).toHaveBeenCalled();
    });

    it('offline, native passes over what is not on the phone to the next recording that is, as the page would', async () => {
      await downloaded(['idA1', 'idC']);
      setOnline(false);
      AudioPlayer.playCollection({ volKey: 'vol1', items: ITEMS });
      expect(loads()[0].url).toBe(URL_OF('idA1'));
      expect(loads()[0].upcoming.map((t) => t.url)).toEqual([URL_OF('idC')]);   // idA2 is not on the phone
      send({ type: 'state', url: URL_OF('idA1'), pos: 0, dur: 60000, playing: true, want: true });
      send({ type: 'transition', from: URL_OF('idA1'), url: URL_OF('idC'), seq: 1, pos: 50, dur: 40000, playing: true, want: true });
      await flush();
      const s = AudioPlayer.getState();
      expect(s.queue[s.qi].url).toBe(URL_OF('idC'));
      expect(s.status).toBe('playing');
      expect(bridge.audioLoad).toHaveBeenCalledTimes(1);   // the page skipped the same way and adopted idC
    });

    it('online, a recording gone from the release (HTTP 404, native 2004) is a load failure, not No signal, and is not stepped back from', async () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      send({ type: 'state', url: URL_OF('idC'), pos: 100000, dur: 900000, playing: true, want: true });
      await flush();
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'Letter A' } });
      send({ type: 'error', url: URL_OF('idA1'), pos: 0, dur: 0, playing: false, want: true, code: 2004, name: 'ERROR_CODE_IO_BAD_HTTP_STATUS' });
      await flush();
      const s = AudioPlayer.getState();
      expect(s.failed).toBe('load');
      expect(s.queue[s.qi].title).toBe('Letter A');
      expect((document.getElementById('vot-toast-audio') || {}).textContent || '').not.toContain('No signal');
    });

    it('a sleep timeout that runs late fires from the clock: paused at its time, not a minute of silence later', async () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      send({ type: 'state', url: URL_OF('idC'), pos: 0, dur: 600000, playing: true, want: true });
      await flush();
      const t0 = Date.now();
      expect(AudioPlayer.setSleepTimer(5)).toBe(true);
      vi.spyOn(Date, 'now').mockReturnValue(t0 + 5 * 60000 + 200);   // the timeout has not run (a hidden page's timers)
      send({ type: 'tick', url: URL_OF('idC'), pos: 300200, dur: 600000, playing: true, want: true });
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(AudioPlayer.getState().sleepEndsAt).toBe(0);
      expect(bridge.audioPause).toHaveBeenCalled();
    });

    it('sleep at the end of this recording pauses native there, so a later seek does not play (refutation M1)', async () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      send({ type: 'state', url: URL_OF('idC'), pos: 5000, dur: 600000, playing: true, want: true });
      await flush();
      AudioPlayer.setSleepAtTrackEnd();
      bridge.audioPause.mockClear();
      // ExoPlayer at its end still wants to play (native also pauses itself there; the page does not rely on it).
      send({ type: 'state', url: URL_OF('idC'), pos: 600000, dur: 600000, playing: false, want: true, ended: true });
      await flush();
      expect(AudioPlayer.getState().status).toBe('paused');
      expect(bridge.audioPause).toHaveBeenCalledTimes(1);
      send({ type: 'state', url: URL_OF('idC'), pos: 600000, dur: 600000, playing: false, want: false, ended: true });
      AudioPlayer.seek(100);
      expect(bridge.audioSeek).toHaveBeenCalledWith(100000);
      send({ type: 'state', url: URL_OF('idC'), pos: 100000, dur: 600000, playing: false, want: false });
      await flush();
      expect(AudioPlayer.getState().status).toBe('paused');
    });

    it('a pause from the lock screen pauses the player; the page\'s pause goes to native', async () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      send({ type: 'state', url: URL_OF('idC'), pos: 5000, dur: 60000, playing: true, want: true });
      await flush();
      send({ type: 'state', url: URL_OF('idC'), pos: 6000, dur: 60000, playing: false, want: false, reason: 4 });
      expect(AudioPlayer.getState().status).toBe('paused');
      AudioPlayer.toggle();
      expect(bridge.audioPlay).toHaveBeenCalledTimes(2);
      send({ type: 'state', url: URL_OF('idC'), pos: 6000, dur: 60000, playing: true, want: true });
      await flush();
      AudioPlayer.pauseIfPlaying();
      expect(bridge.audioPause).toHaveBeenCalled();
      expect(AudioPlayer.getState().status).toBe('paused');
    });

    it('(W4) a restored bar resumes AT its place: native loads it there, and the clock never reads 0', async () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      send({ type: 'state', url: URL_OF('idC'), pos: 41000, dur: 600000, playing: true, want: true });
      await flush();
      AudioPlayer.toggle();                                    // paused at 0:41: the snapshot is written
      send({ type: 'state', url: URL_OF('idC'), pos: 41000, dur: 600000, playing: false, want: false });
      await flush();
      vi.resetModules();                                       // a new session
      bridge.audioLoad.mockClear();
      bridge.audioSeek.mockClear();
      AudioPlayer = (await import('./audio-player.js')).AudioPlayer;
      expect(AudioPlayer.getState().restoring).toBe(true);
      AudioPlayer.toggle();
      await vi.waitFor(() => expect(bridge.audioLoad).toHaveBeenCalled());
      expect(loads()[0].url).toBe(URL_OF('idC'));
      // The pause read the running clock a moment after native's 41 s: under load that is 41.001 (fast pool, 10-13).
      expect(loads()[0].startMs).toBeGreaterThanOrEqual(41000);
      expect(loads()[0].startMs).toBeLessThan(41100);
      // A 0 from native before metadata is the place it is on its way to, not a place: never the bar's, never saved.
      send({ type: 'state', url: URL_OF('idC'), pos: 0, dur: 0, playing: false, want: false, buffering: true });
      await flush();
      expect(Math.round(AudioPlayer.getState().time)).toBe(41);
      AudioPlayer.toggle();                                    // a pause while it loads saves the place, not 0
      await flush();
      expect(Math.round(JSON.parse(localStorage.getItem('vot-audio-pos')).time)).toBe(41);
      AudioPlayer.toggle();
      send({ type: 'state', url: URL_OF('idC'), pos: 41000, dur: 600000, playing: true, want: true });
      await flush();
      expect(bridge.audioSeek).not.toHaveBeenCalled();         // the load carried it: no second seek at metadata
      expect(Math.round(AudioPlayer.getState().time)).toBe(41);
    });

    it('(W4) a seek before metadata goes to native at once, and the load\'s first 0 does not undo it', async () => {
      AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-c', title: 'Letter C' } });
      expect(loads()[0].startMs).toBe(0);
      AudioPlayer.seek(100);
      expect(bridge.audioSeek).toHaveBeenCalledWith(100000);
      send({ type: 'state', url: URL_OF('idC'), pos: 0, dur: 0, playing: false, want: false, buffering: true });
      await flush();
      expect(AudioPlayer.getState().time).toBe(100);
      send({ type: 'state', url: URL_OF('idC'), pos: 100000, dur: 600000, playing: true, want: true });
      await flush();
      expect(bridge.audioSeek).toHaveBeenCalledTimes(1);
      expect(Math.round(AudioPlayer.getState().time)).toBe(100);
    });
  });
});

describe("the phone's player as an audio element", () => {
  const A = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/a.mp3';
  const B = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/b.mp3';
  const C = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/c.mp3';

  let NativeAudio;
  let bridge;
  let clock;

  const send = (e) => window.__votNativeAudio(JSON.stringify(e));
  const state = (over) => send(Object.assign({ type: 'state', url: A, pos: 0, dur: 60000, buf: 0, rate: 1, playing: false, want: false, buffering: false, ended: false }, over));
  const flush = () => new Promise((r) => setTimeout(r, 0));

  /** Every event the element fires, in order. */
  function recorder(el) {
    const seen = [];
    for (const t of ['play', 'playing', 'pause', 'waiting', 'ended', 'error', 'loadedmetadata', 'durationchange', 'timeupdate', 'progress']) {
      el.addEventListener(t, () => seen.push(t));
    }
    return seen;
  }

  beforeEach(async () => {
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    bridge = {
      audioLoad: vi.fn(), audioPlay: vi.fn(), audioPause: vi.fn(), audioSeek: vi.fn(), audioRate: vi.fn(),
      audioVolume: vi.fn(), audioUpcoming: vi.fn(), audioRelease: vi.fn(), audioJournal: vi.fn(() => ''),
      audioMeta: vi.fn(),
    };
    window.AndroidBridge = bridge;
    localStorage.setItem('vot.audioEngine', 'native');
    vi.resetModules();
    ({ NativeAudio } = await import('./native-audio.js'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete window.AndroidBridge;
    delete window.__votNativeAudio;
    localStorage.removeItem('vot.audioEngine');
  });

  describe('native-audio - the <audio> surface', () => {
    it('loads at the first play, where currentTime was set, with the lock-screen text and what comes next', () => {
      const el = new NativeAudio({
        meta: (url) => ({ title: 'Psalms 133', artist: 'KJV', album: url === A ? 'Psalms' : '' }),
        upcoming: () => [{ url: B, title: 'Psalms 134', rate: 1 }, { nope: 1 }, null],
      });
      const seen = recorder(el);
      el.preload = 'metadata';
      el.src = A;
      expect(bridge.audioLoad).not.toHaveBeenCalled();   // setting src fetches nothing (preload is ignored)
      el.currentTime = 41.5;
      el.playbackRate = 1.25;
      el.volume = 0.5;
      expect(bridge.audioSeek).not.toHaveBeenCalled();
      el.play();
      const load = JSON.parse(bridge.audioLoad.mock.calls[0][0]);
      expect(load).toEqual({ url: A, startMs: 41500, rate: 1.25, volume: 0.5, autoplay: false,
        title: 'Psalms 133', artist: 'KJV', album: 'Psalms', upcoming: [{ url: B, title: 'Psalms 134', rate: 1 }] });
      expect(bridge.audioPlay).toHaveBeenCalledTimes(1);
      expect(el.paused).toBe(false);
      expect(el.currentTime).toBe(41.5);
      expect(seen).toContain('play');
      el.play();   // a second play does not reload
      expect(bridge.audioLoad).toHaveBeenCalledTimes(1);
    });

    it('follows native\'s own pause and play (focus lost, headphones out, the lock screen)', () => {
      const el = new NativeAudio();
      el.src = A;
      el.play();
      state({ playing: true, want: true });
      const seen = recorder(el);
      state({ playing: false, want: false, reason: 3 });
      expect(seen).toContain('pause');
      expect(el.paused).toBe(true);
      state({ playing: true, want: true });
      expect(seen.slice(-3)).toEqual(['play', 'playing', 'timeupdate']);
      expect(el.paused).toBe(false);
    });

    it('a phone call holding native silent reads as a pause, and native going on after it as play (m3 N2)', () => {
      const el = new NativeAudio();
      el.src = A;
      el.play();
      state({ playing: true, want: true });
      const seen = recorder(el);
      state({ pos: 3000, playing: false, want: true, suppressed: true });   // the call: still wanting, held silent
      expect(el.paused).toBe(true);
      expect(seen).toContain('pause');
      state({ pos: 3000, playing: false, want: true, suppressed: true });
      expect(seen.filter((t) => t === 'pause')).toHaveLength(1);
      state({ pos: 3000, playing: true, want: true, suppressed: false });  // the call ended: native plays on
      expect(el.paused).toBe(false);
      expect(seen.slice(-3)).toEqual(['play', 'playing', 'timeupdate']);
    });

    it('an error is a MediaError the next play loads afresh', () => {
      const el = new NativeAudio();
      el.src = A;
      el.play();
      const seen = recorder(el);
      send({ type: 'error', url: A, code: 2001, name: 'ERROR_CODE_IO_NETWORK_CONNECTION_FAILED' });
      expect(seen).toEqual(['error']);
      expect(el.error.code).toBe(2);                   // the network
      el.play();
      send({ type: 'error', url: A, code: 2004, name: 'ERROR_CODE_IO_BAD_HTTP_STATUS' });
      expect(el.error.code).toBe(4);                   // the file is not there: not playable
      el.play();
      send({ type: 'error', url: A, code: 3001, name: 'ERROR_CODE_PARSING_CONTAINER_MALFORMED' });
      expect(el.error.code).toBe(3);                   // the file will not decode
      el.play();
      expect(bridge.audioLoad).toHaveBeenCalledTimes(4);
      send({ type: 'error', url: A, code: 0, name: 'not-playable' });
      expect(el.error.code).toBe(4);
    });
  });

  describe('native-audio - the seam', () => {
    /** An element playing A with B upcoming, whose 'ended' listener does what next() does: src = B, play(). */
    function playing(advanceTo = B) {
      const upcoming = vi.fn(() => [{ url: advanceTo, rate: 1 }]);
      const el = new NativeAudio({ upcoming });
      el.src = A;
      el.play();
      state({ playing: true, want: true, pos: 58000 });
      el.addEventListener('ended', () => { el.src = advanceTo; el.playbackRate = 1; el.play(); });
      return el;
    }

    it('native crossed: ended for the old, the next is ADOPTED - no reload, no pause, playing at native\'s clock', async () => {
      const el = playing();
      const seen = recorder(el);
      send({ type: 'transition', from: A, url: B, seq: 1, pos: 200, dur: 30000, playing: true, want: true });
      expect(seen[0]).toBe('ended');
      expect(el.src).toBe(B);
      expect(bridge.audioLoad).toHaveBeenCalledTimes(1);     // only A's
      expect(bridge.audioPause).not.toHaveBeenCalled();
      expect(el.ended).toBe(false);
      expect(el.duration).toBe(30);
      expect(el.currentTime).toBeCloseTo(0.2);
      await flush();
      expect(seen).toContain('playing');
      expect(seen).toContain('loadedmetadata');
    });

    it('each seam counts once (the live event and the journal carry the same number)', () => {
      const el = playing();
      const ended = vi.fn();
      el.addEventListener('ended', ended);
      send({ type: 'transition', from: A, url: B, seq: 1, playing: true, want: true });
      send({ type: 'transition', from: A, url: B, seq: 1, playing: true, want: true });
      bridge.audioJournal.mockReturnValue(JSON.stringify({ url: B, pos: 3000, dur: 30000, playing: true, want: true, last: 1,
        seams: [{ seq: 1, from: A, url: B, at: 1 }] }));
      el.reconcile();
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('a page that slept through two seams replays both on its return, in order', () => {
      const el = new NativeAudio({ upcoming: () => [] });
      el.src = A;
      el.play();
      state({ playing: true, want: true });
      const heard = [];
      el.addEventListener('ended', () => {
        heard.push(el.src);
        el.src = el.src === A ? B : C;
        el.play();
      });
      bridge.audioJournal.mockReturnValue(JSON.stringify({ url: C, pos: 7000, dur: 90000, playing: true, want: true, last: 2,
        seams: [{ seq: 1, from: A, url: B, at: Date.now() + 1 }, { seq: 2, from: B, url: C, at: Date.now() + 2 }] }));
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      expect(heard).toEqual([A, B]);
      expect(el.src).toBe(C);
      expect(el.currentTime).toBe(7);
      expect(el.duration).toBe(90);
      expect(bridge.audioLoad).toHaveBeenCalledTimes(1);
    });

    it('repeat one: after native used up the copy it held, the page hands over the next copy (refutation S1)', () => {
      const el = new NativeAudio({ upcoming: () => [{ url: A, rate: 1 }] });
      el.addEventListener('ended', () => { el.currentTime = 0; el.src = A; el.play(); el.syncUpcoming(); });
      el.src = A;
      el.play();
      expect(JSON.parse(bridge.audioLoad.mock.calls[0][0]).upcoming.map((t) => t.url)).toEqual([A]);
      state({ pos: 1000, playing: true, want: true });
      bridge.audioUpcoming.mockClear();
      send({ type: 'transition', from: A, url: A, seq: 1, pos: 0, dur: 60000, playing: true, want: true });
      expect(bridge.audioUpcoming).toHaveBeenCalledWith(JSON.stringify([{ url: A, rate: 1 }]));
    });

    it('the page going away (reload, update, renderer rebuilt) lets native go (refutation S4)', () => {
      const el = new NativeAudio();
      el.src = A;
      el.play();
      window.dispatchEvent(new Event('pagehide'));
      expect(bridge.audioRelease).toHaveBeenCalled();
      expect(el.paused).toBe(true);
    });
  });
});
