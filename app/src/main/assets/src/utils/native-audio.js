// @ts-check
/* The phone app's stand-in for <audio>. There the recording plays in ExoPlayer within a media service
   (PlaybackService.kt), for Android mutes a background app without one, and the WebView lost it at every chapter's end
   with the screen off.

   audio-player drives this object just as it drives <audio>: the same properties, methods and events, as far as it uses
   them.

   Between recordings: the page tells native what comes next (setUpcoming), and native goes on by itself. It reports a
   `transition`; 'ended' is fired here for the finished one, and the player's next() sets a `src` that native plays
   already, which is ADOPTED: no reload, no gap. A page that slept reads the missed ones from the journal.

   The clock: native sends its position at every change and once a second; currentTime runs on from there, and
   'timeupdate' fires 4x a second while the page is on the screen.

   window.AndroidBridge.audioLoad / audioPlay / audioPause / audioSeek / audioRate / audioVolume / audioUpcoming /
   audioRelease / audioJournal; events through window.__votNativeAudio(json). */

/** @typedef {{ title?: string, artist?: string, album?: string, art?: string, kind?: string }} NativeMeta */
/** @typedef {{ url: string, title?: string, artist?: string, album?: string, art?: string, kind?: string, rate?: number }} NativeNext */
/** @typedef {{ meta?: (url: string) => NativeMeta, upcoming?: () => NativeNext[] }} NativeHooks */

/**
 * How long currentTime runs on past native's last word, in seconds of the wall: in media time the clock would stand
 * still at 2x.
 */
const MAX_EXTRAPOLATE_S = 1.5;
/** The most of a native event's delivery time the clock makes up (a stale snapshot is not a slow bridge). */
const MAX_LAG_MS = 1000;
/** <audio> fires timeupdate every 250 ms or so while playing. */
const TICK_MS = 250;
/** MediaError codes (the player only reads that one exists). */
const MEDIA_ERR_NETWORK = 2;
const MEDIA_ERR_DECODE = 3;
const MEDIA_ERR_SRC_NOT_SUPPORTED = 4;

const _g = () => /** @type {any} */ (globalThis);

/** @returns {any} the bridge when it carries the native player, else null */
function nativeBridge() {
  const b = typeof window !== 'undefined' ? /** @type {any} */ (window).AndroidBridge : null;
  return b && typeof b.audioLoad === 'function' && typeof b.audioJournal === 'function' ? b : null;
}

/**
 * The card fields native is sent, as strings; the picture and kind (pl-l5) only when there are some.
 * @param {NativeMeta} meta @returns {NativeMeta}
 */
function metaOf(meta) {
  /** @type {NativeMeta} */
  const m = { title: String(meta.title || ''), artist: String(meta.artist || ''), album: String(meta.album || '') };
  if (meta.art) m.art = String(meta.art);
  if (meta.kind) m.kind = String(meta.kind);
  return m;
}

/**
 * In a phone app whose bridge has it, always.
 * @returns {boolean}
 */
function nativeAudioAvailable() {
  return !!nativeBridge();
}

/** The one live instance (the player makes one element per page). */
/** @type {NativeAudio | null} */
let _live = null;

class NativeAudio extends EventTarget {
  /** @param {NativeHooks} [hooks] */
  constructor(hooks) {
    super();
    /** @type {NativeHooks} */
    this.hooks = hooks || {};
    this.preload = 'none';
    /** @type {{ code: number, missing?: boolean } | null} */
    this.error = null;
    this._src = '';
    /** The url native plays or last reported (after a seam, before the player adopts it). */
    this._nativeUrl = '';
    this._loaded = false;         // native was handed _src
    this._paused = true;
    this._ended = false;
    this._ready = 0;              // readyState
    this._dur = NaN;
    this._buf = 0;
    this._pos = 0;                // seconds, at _anchorAt
    this._anchorAt = 0;
    this._playing = false;        // native says it is producing sound
    this._want = false;           // native's playWhenReady
    this._held = false;           // native wants to play but is held silent (a phone call: transient focus loss)
    this._buffering = false;
    this._rate = 1;
    this._default = 1;
    this._volume = 1;
    /** Where this recording's load begins, or a seek before native's first word is headed (ms): until then, native's
     *  0 is the place it has not reached yet, not a place (sweep W4). */
    this._startMs = 0;
    /** Native has reported a duration or a position past 0 since this load: its positions are its word from then on. */
    this._heard = false;
    this._lastSeq = 0;
    this._upcomingSent = '';
    this._metaSent = '';
    /**
     * What the page last asked of native (true: play), until native says it heard: what is on the way still carries the
     * old wish. Null: nothing asked.
     * @type {boolean | null}
     */
    this._expect = null;
    /** While a journal replay runs: native's own playWhenReady then, which a replayed advance must not override. */
    this._replaying = false;
    this._replayWant = false;
    /** When this page handed native the recording (epoch ms): a journaled seam before it is not this page's. */
    this._loadedAt = 0;
    this._gen = 0;                // bumps at every src change: stale async work checks it
    /** @type {ReturnType<typeof setInterval> | null} */
    this._ticker = null;
    _live = this;
    _g().__votNativeAudio = receive;
    if (typeof document !== 'undefined' && document.addEventListener) {
      this._onVisibility = () => { if (document.visibilityState === 'visible') this.reconcile(); this._syncTicker(); };
      document.addEventListener('visibilitychange', this._onVisibility);
    }
    // The page goes, and the queue with it, so native stops. audio-player's own pagehide has saved the place by now.
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('pagehide', () => { if (_live === this && this._loaded) this._release(); });
    }
  }

  /* ── the <audio> surface ─────────────────────────────────────────── */

  /** Native crossed a seam into `url` and the page has not taken it yet (sweep W60). @param {string} url */
  crossedInto(url) { return !!url && this._loaded && url === this._nativeUrl && url !== this._src; }

  get src() { return this._src; }
  set src(v) {
    const url = v ? String(v) : '';
    if (url === this._src && this._loaded) return;
    this._gen++;
    this.error = null;
    this._ended = false;
    if (url && url === this._nativeUrl && this._loaded) {
      // A seam native already crossed: native plays this url now. Adopt it (from native's clock: no start pending).
      this._src = url;
      this._startMs = 0;
      return;
    }
    if (this._loaded && !this._paused) nativeBridge()?.audioPause();
    this._src = url;
    this._loaded = false;
    this._paused = true;
    this._ready = 0;
    this._dur = NaN;
    this._buf = 0;
    this._pos = 0;
    this._startMs = 0;
    this._heard = false;
    this._playing = false;
    // What native wanted was for the recording being left; else the new load's first state would read as a pause.
    this._want = false;
    this._buffering = false;
    this._expect = null;
    this._syncTicker();
    if (!url) this._release();
  }

  get currentTime() {
    if (!this._playing || !this._anchorAt) return this._pos;
    const ran = Math.min(MAX_EXTRAPOLATE_S, (now() - this._anchorAt) / 1000) * this._rate;
    const t = this._pos + Math.max(0, ran);
    return this._dur > 0 ? Math.min(t, this._dur) : t;
  }
  set currentTime(v) {
    const t = Math.max(0, Number(v) || 0);
    this._pos = t;
    this._anchorAt = now();
    this._ended = false;
    if (this._loaded) {
      nativeBridge()?.audioSeek(Math.round(t * 1000));
      // Before native's first word the load's own events (its first state reads the start it was given) are on the way.
      if (!this._heard) this._startMs = Math.round(t * 1000);
    } else this._startMs = Math.round(t * 1000);
    const gen = this._gen;
    queueMicrotask(() => { if (gen === this._gen) this._fire('timeupdate'); });
  }

  get duration() { return this._dur; }
  get paused() { return this._paused; }
  get ended() { return this._ended; }
  get readyState() { return this._ready; }
  get buffered() {
    const end = this._buf;
    return { length: end > 0 ? 1 : 0, start: () => 0, end: () => end };
  }

  get playbackRate() { return this._rate; }
  set playbackRate(v) {
    const r = Number(v) > 0 ? Number(v) : 1;
    if (Math.abs(r - this._rate) < 1e-6) return;
    this._pos = this.currentTime;
    this._anchorAt = now();
    this._rate = r;
    if (this._loaded) nativeBridge()?.audioRate(r);
  }
  get defaultPlaybackRate() { return this._default; }
  set defaultPlaybackRate(v) { this._default = Number(v) > 0 ? Number(v) : 1; }

  get volume() { return this._volume; }
  set volume(v) {
    const vol = Math.max(0, Math.min(1, Number(v)));
    if (!Number.isFinite(vol) || Math.abs(vol - this._volume) < 0.001) return;
    this._volume = vol;
    if (this._loaded) nativeBridge()?.audioVolume(vol);
  }

  /** @returns {Promise<void>} */
  play() {
    const b = nativeBridge();
    if (!this._src || !b) return Promise.reject(new DOMException('no source', 'NotSupportedError'));
    const wasPaused = this._paused;
    // A journal replay's advance (next() -> play) must not resume what the listener paused since (refutation S5).
    const hold = this._replaying && !this._replayWant;
    this._paused = hold;
    this._ended = false;
    if (!this._loaded) {
      this._loaded = true;
      this._heard = false;
      this._loadedAt = Date.now();
      this._nativeUrl = this._src;
      const meta = metaOf(this._meta(this._src));
      this._metaSent = JSON.stringify(meta);
      const upcoming = this._upcoming();
      this._upcomingSent = JSON.stringify(upcoming);
      b.audioLoad(JSON.stringify({
        url: this._src, startMs: this._startMs, rate: this._rate, volume: this._volume, autoplay: false,
        ...meta, upcoming,
      }));
      this._pos = this._startMs / 1000;
      this._anchorAt = now();
    }
    if (hold) return Promise.resolve();
    this._expect = true;
    b.audioPlay();
    if (wasPaused) this._fire('play');
    // Adopted after a seam: native is already producing sound for this url, and says so only at its next edge.
    if (this._playing && this._nativeUrl === this._src) {
      const gen = this._gen;
      queueMicrotask(() => { if (gen === this._gen && !this._paused) this._fire('playing'); });
    }
    return Promise.resolve();
  }

  pause() {
    if (this._paused) {
      // At its end, or in a replay, native still wants to play: tell it, or its next seek would start it.
      if (this._loaded && this._want && this._expect !== false) { this._expect = false; nativeBridge()?.audioPause(); }
      return;
    }
    this._paused = true;
    this._pos = this.currentTime;
    this._anchorAt = now();
    this._playing = false;
    this._syncTicker();
    if (this._loaded) { this._expect = false; nativeBridge()?.audioPause(); }
    const gen = this._gen;
    queueMicrotask(() => { if (gen === this._gen && this._paused) this._fire('pause'); });
  }

  /** The media load algorithm: with no src it lets go of the recording. */
  load() { if (!this._src) this._release(); }

  /** @param {string} name */
  removeAttribute(name) { if (name === 'src') this.src = ''; }

  /**
   * New lock-screen text for the recording playing (a compilation's letter changed; sweep n1-03).
   * @param {NativeMeta} meta
   */
  setMeta(meta) {
    if (!this._loaded || !meta) return;
    const json = JSON.stringify(metaOf(meta));
    if (json === this._metaSent) return;
    this._metaSent = json;
    const b = nativeBridge();
    if (b && typeof b.audioMeta === 'function') b.audioMeta(json);
  }

  /** A letter with a recording opened: native binds its player service now, so the first Listen starts warm
   *  (sweep n1-05). Plays and loads nothing. */
  prewarm() {
    const b = nativeBridge();
    if (b && typeof b.audioPrewarm === 'function') b.audioPrewarm();
  }

  /* ── the seam ────────────────────────────────────────────────────── */

  /** Tell native what plays after this recording (only when it changed). The player calls this at each start and
   *  once a second. */
  syncUpcoming() {
    if (!this._loaded) return;
    const list = this._upcoming();
    const json = JSON.stringify(list);
    if (json === this._upcomingSent) return;
    this._upcomingSent = json;
    nativeBridge()?.audioUpcoming(json);
  }

  /** Back on screen: replay the seams native crossed that this page never heard, then take native's state. */
  reconcile() {
    const b = nativeBridge();
    if (!b || !this._loaded) return;
    let j = null;
    try { j = JSON.parse(b.audioJournal() || 'null'); } catch (_e) { j = null; }
    if (!j || typeof j !== 'object') return;
    this._replaying = true;
    this._replayWant = !!j.want;
    try {
      for (const seam of Array.isArray(j.seams) ? j.seams : []) this._seam(seam, !!j.want);
    } finally { this._replaying = false; }
    this.handle(Object.assign({}, j, { type: 'state' }));
  }

  /**
   * One native event (JsEvent.NativeAudio).
   * @param {any} e
   */
  handle(e) {
    if (!e || typeof e !== 'object') return;
    if (e.type === 'transition') { this._seam({ seq: e.seq, from: e.from, url: e.url }, !!e.want); }
    const url = typeof e.url === 'string' ? e.url : '';
    // After a load error a Play from a headset, a car or the lock screen plays it all the same: the page follows. That
    // it is idle wakes nothing.
    if (!this._loaded && this.error && e.type !== 'error' && url && url === this._src && e.want && (e.playing || e.buffering)) {
      this._loaded = true;
      this.error = null;
    }
    // Native still on a recording the page has left (a src change it has not heard yet): not this element's news.
    if (!this._loaded || (url && url !== this._src && url !== this._nativeUrl)) return;
    if (e.type === 'error') { this._error(e); return; }
    if (url === this._nativeUrl && url !== this._src) return;   // crossed a seam the page has not adopted yet
    const wasPlaying = this._playing;
    const wasWant = this._want;
    const wasHeld = this._held;
    const wasBuffering = this._buffering;
    const dur = Number(e.dur) > 0 ? Number(e.dur) / 1000 : NaN;
    const pos = Math.max(0, Number(e.pos) || 0) / 1000;
    // On the way to a place past 0:00 native's 0 is not the place, until it first reports a length or a position.
    if (dur > 0 || pos > 0) this._heard = true;
    this._pos = !this._heard && this._startMs > 0 ? this._startMs / 1000 : pos;
    // The clock runs from when native read the position (e.at), not from when it arrived.
    this._anchorAt = now() - lagMs(e);
    this._rate = Number(e.rate) > 0 ? Number(e.rate) : this._rate;
    this._buf = Math.max(0, Number(e.buf) || 0) / 1000;
    this._playing = !!e.playing;
    this._want = !!e.want;
    this._held = this._want && !!e.suppressed;
    this._buffering = !!e.buffering;
    // A seek from the lock screen, Bluetooth or a car: told before the clock jumps, so that a compilation does not
    // count the letters it passed over.
    if (e.type === 'seeked') this._fire('seeking');
    if (dur > 0 && dur !== this._dur) {
      const first = !(this._dur > 0);
      this._dur = dur;
      if (this._ready < 4) this._ready = 4;
      if (first) this._fire('loadedmetadata');
      this._fire('durationchange');
    }
    if (this._playing && this._ready < 4) this._ready = 4;
    if (e.ended) {
      if (!this._ended) {
        this._ended = true;
        this._paused = true;
        this._playing = false;
        this._syncTicker();
        this._fire('pause');
        this._fire('ended');
      }
      return;
    }
    if (this._expect !== null) {
      // What was sent before native heard the page carries the old wish.
      if (this._want === this._expect) this._expect = null;
    } else if (wasWant && (!this._want || (this._held && !wasHeld)) && !this._paused) {
      // Another app took the sound, the headphones came out, the lock screen, or a phone call: after a call it goes on
      // by itself, and the bar says paused meanwhile.
      this._paused = true;
      this._fire('pause');
    } else if (this._want && this._paused && !this._held && (!wasWant || wasHeld || this._playing)) {
      // Native's own play (the lock screen, a headset, Play at an end): the page follows.
      this._paused = false;
      this._ended = false;
      this._fire('play');
    }
    if (this._paused) { this._playing = false; this._syncTicker(); this._fire('timeupdate'); return; }
    if (this._want && this._buffering && !wasBuffering) this._fire('waiting');
    if (this._playing && !wasPlaying) this._fire('playing');
    this._fire('timeupdate');
    if (e.type === 'tick') this._fire('progress');
    this._syncTicker();
  }

  /* ── inside ──────────────────────────────────────────────────────── */

  /**
   * `from` finished and `url` began: fires 'ended' for `from` when this element is still on it. Each counts once; one
   * out of a recording the page has left counts for nothing.
   * @param {{ seq?: number, from?: string, url?: string, at?: number }} seam
   * @param {boolean} want native's playWhenReady now: a replay does not resume what was paused since (S5)
   */
  _seam(seam, want) {
    const seq = Number(seam && seam.seq) || 0;
    if (seq && seq <= this._lastSeq) return;
    if (seq) this._lastSeq = seq;
    const url = seam && typeof seam.url === 'string' ? seam.url : '';
    if (!url || !this._loaded || seam.from !== this._src) return;
    if (Number(seam.at) > 0 && Number(seam.at) < this._loadedAt) return;   // journaled before this page's load
    this._nativeUrl = url;
    // Native consumed what it was told comes next: say it again for the new recording, even when it is the same
    // list (repeat one: A after A, refutation S1).
    this._upcomingSent = '';
    this._metaSent = '';   // native shows the text it was given with the upcoming list
    this._ended = true;
    this._pos = this._dur > 0 ? this._dur : this._pos;
    this._fire('ended');
    // The player moved on (src now native's url, adopted): the new recording starts at native's clock.
    if (this._src === url) {
      this._ended = false;
      this._paused = !want;
      this._dur = NaN;
      this._ready = 1;
      this._pos = 0;
      this._anchorAt = now();
    }
  }

  /** @param {any} e */
  _error(e) {
    this._playing = false;
    this._paused = true;
    this._syncTicker();
    // `missing`: the server answered that it is gone, or the file is. <audio> cannot tell that from no signal, native
    // can.
    const n = Number(e && e.code) || 0;
    this.error = { code: mediaErrorOf(e), missing: n === 2004 || n === 2005 };
    this._loaded = false;
    this._expect = null;   // play() loads it afresh (the player's retry)
    this._fire('error');
  }

  _release() {
    this._loaded = false;
    this._expect = null;
    this._want = false;
    this._nativeUrl = '';
    this._paused = true;
    this._playing = false;
    this._syncTicker();
    nativeBridge()?.audioRelease();
  }

  /** @param {string} url @returns {NativeMeta} */
  _meta(url) {
    try { return (this.hooks.meta && this.hooks.meta(url)) || {}; } catch (_e) { return {}; }
  }

  /** @returns {NativeNext[]} */
  _upcoming() {
    try {
      const list = this.hooks.upcoming ? this.hooks.upcoming() : [];
      return Array.isArray(list) ? list.filter((t) => t && typeof t.url === 'string' && t.url) : [];
    } catch (_e) { return []; }
  }

  /** 4 Hz 'timeupdate' while playing on screen (native's 1 Hz ticks carry it while hidden). */
  _syncTicker() {
    const want = this._playing && !(typeof document !== 'undefined' && document.visibilityState === 'hidden');
    if (want && !this._ticker) this._ticker = setInterval(() => this._fire('timeupdate'), TICK_MS);
    else if (!want && this._ticker) { clearInterval(this._ticker); this._ticker = null; }
  }

  /** @param {string} type */
  _fire(type) {
    try { this.dispatchEvent(new Event(type)); } catch (_e) { /* a listener's throw must not stop the next event */ }
  }
}

/**
 * As <audio> would give it: the file itself is SRC_NOT_SUPPORTED, one that will not decode DECODE, the rest the
 * network.
 * @param {any} e @returns {number}
 */
function mediaErrorOf(e) {
  const n = Number(e && e.code) || 0;
  if ((e && e.name === 'not-playable') || n === 2004 || n === 2005) return MEDIA_ERR_SRC_NOT_SUPPORTED;
  if (n >= 3000 && n < 5000) return MEDIA_ERR_DECODE;
  return MEDIA_ERR_NETWORK;
}

/** @param {string} json */
function receive(json) {
  if (!_live) return;
  let e = null;
  try { e = typeof json === 'string' ? JSON.parse(json) : json; } catch (_e) { return; }
  _live.handle(e);
}

/**
 * By its `at` (epoch ms): 0 without one, at most MAX_LAG_MS.
 * @param {any} e
 * @returns {number}
 */
function lagMs(e) {
  const at = Number(e && e.at);
  if (!(at > 0)) return 0;
  return Math.max(0, Math.min(MAX_LAG_MS, Date.now() - at));
}

function now() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

export { NativeAudio, nativeAudioAvailable };
