/* audio-player/prefetch — the next queued recording, loaded ahead and held (n251).
   Pins every gate before a warm starts (native, offline, a 2g-class link), the kept-song
   skip, that ONE recording is held until its turn (its address at GitHub changes every few
   minutes, so what is let go of is never found again), the handover, and the two minutes without
   data that frees a wedged fetch while leaving its URL retryable. core.js and offline.js are mocked:
   the player's shared state is a plain object the cases set. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const h = vi.hoisted(() => ({
  native: false,
  offline: false,
  el: /** @type {any} */ (null),
  ahead: /** @type {any} */ (null),
  needsTap: false,
  pendingRestore: /** @type {any} */ (null),
  state: { status: 'playing', queue: /** @type {any[]} */ ([]), qi: 0 },
}));

vi.mock('./core.js', () => ({
  get _el() { return h.el; },
  get _ahead() { return h.ahead; },
  _setAhead: (/** @type {any} */ v) => { h.ahead = v; },
  _needsTap: () => h.needsTap,
  get _native() { return h.native; },
  get _pendingRestore() { return h.pendingRestore; },
  get _state() { return h.state; },
  _offline: () => h.offline,
}));
vi.mock('./offline.js', () => ({ _songKept: (/** @type {any} */ t) => !!(t && t.kept) }));
/** Recordings saved in this browser (lw-data-24.2), by URL. */
const saved = vi.hoisted(() => new Set());
vi.mock('../offline-audio.js', () => ({ OfflineAudio: { isSaved: (/** @type {string} */ url) => saved.has(url) } }));

/** The detached warmer: records its listeners and src, never loads anything. */
class FakeAudio {
  constructor() {
    /** @type {Record<string, () => void>} */
    this.listeners = {};
    this.src = '';
    this.readyState = 0;
    this.preload = '';
    this.error = null;
    this.paused = true;
    FakeAudio.made.push(this);
  }
  /** @param {string} type @param {() => void} fn */
  addEventListener(type, fn) { this.listeners[type] = fn; }
  removeAttribute(/** @type {string} */ name) { if (name === 'src') this.src = ''; }
  load() { this.loads = (this.loads || 0) + 1; }
  pause() { this.paused = true; }
  /** @param {string} type */
  fire(type) { this.listeners[type](); }
}
/** @type {FakeAudio[]} */
FakeAudio.made = [];

/** @type {typeof import('./prefetch.js')} */
let P;

const fullyBuffered = () => ({ duration: 100, buffered: { length: 1, end: () => 100 } });
const track = (/** @type {string} */ id, extra = {}) => ({ key: id, url: 'https://cdn.example/' + id + '.mp3', ...extra });
const setConnection = (/** @type {any} */ c) => Object.defineProperty(navigator, 'connection', { value: c, configurable: true });

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();   // a fresh warmer and warmed-set per case
  P = await import('./prefetch.js');
  FakeAudio.made = [];
  vi.stubGlobal('Audio', FakeAudio);
  h.native = false;
  h.offline = false;
  h.ahead = null;
  h.needsTap = false;
  h.pendingRestore = null;
  h.el = fullyBuffered();
  h.state = { status: 'playing', queue: [track('a'), track('b'), track('c'), track('d')], qi: 0 };
  setConnection({ effectiveType: '4g' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (/** @type {any} */ (navigator)).connection;
});

const warmer = () => FakeAudio.made[0];

describe('audio-player prefetch', () => {
  it('warms the next queued track when the current one is fully buffered', () => {
    P._maybePrefetchNext();
    expect(FakeAudio.made).toHaveLength(1);
    expect(warmer().src).toBe(track('b').url);
    expect(warmer().preload).toBe('auto');
  });

  it.each(['2g', 'slow-2g'])('a %s link spends no speculative bytes', (t) => {
    setConnection({ effectiveType: t });
    P._maybePrefetchNext();
    expect(FakeAudio.made).toHaveLength(0);
  });

  it('Save-Data spends none either', () => {
    setConnection({ saveData: true, effectiveType: '4g' });
    P._maybePrefetchNext();
    expect(FakeAudio.made).toHaveLength(0);
  });

  it('native returns early: it buffers the next recording itself', () => {
    h.native = true;
    P._maybePrefetchNext();
    expect(FakeAudio.made).toHaveLength(0);
  });

  it('offline, nothing warms', () => {
    h.offline = true;
    P._maybePrefetchNext();
    expect(FakeAudio.made).toHaveLength(0);
  });

  it('a kept song is on the phone already, so the warm skips to the next track', () => {
    h.state.queue[1] = track('b', { kept: true });
    P._maybePrefetchNext();
    expect(warmer().src).toBe(track('c').url);
  });

  // lw-data-24.2 (audio review MED 2): the player plays a saved recording's own copy, signal or none, so warming it
  // from GitHub spent the listener's data on bytes nothing reads.
  it('a recording saved on the phone is not warmed: the warm skips to the next track', () => {
    saved.add(track('b').url);
    try {
      P._maybePrefetchNext();
      expect(warmer().src).toBe(track('c').url);
      h.state.qi = 1;                  // b plays its own copy; c is still the one coming
      P._maybePrefetchNext();
      expect(warmer().src).toBe(track('c').url);
    } finally { saved.clear(); }
  });

  it('holds the next recording once it has loaded: one, and until its turn', () => {
    P._maybePrefetchNext();
    const w = warmer();
    w.readyState = 4;
    w.fire('canplaythrough');
    w.fire('suspend');
    P._maybePrefetchNext();
    vi.advanceTimersByTime(10 * 60000);           // a long letter: past any address GitHub gives
    P._maybePrefetchNext();
    expect(w.src).toBe(track('b').url);
    expect(FakeAudio.made).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('hands over the element that holds a recording, still loading or done; the one that has played loads the next', () => {
    P._maybePrefetchNext();
    const w = warmer();
    expect(P._takeAhead(track('c').url)).toBeNull();   // not what it holds
    expect(P._takeAhead(track('b').url) === /** @type {any} */ (w)).toBe(true);
    expect(h.ahead).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    const played = /** @type {any} */ (new FakeAudio());
    played.src = track('a').url;
    played.paused = false;
    P._giveSpare(played);
    expect([played.paused, played.src]).toEqual([true, '']);
    h.state.qi = 1;
    P._maybePrefetchNext();
    expect(played.src).toBe(track('c').url);
    expect(w.src).toBe(track('b').url);
    // the one that plays keeps this module's listeners, and nothing it says is about the loading ahead
    w.fire('error');
    expect(played.src).toBe(track('c').url);
    // and they swap again
    expect(P._takeAhead(track('c').url) === played).toBe(true);
    P._giveSpare(/** @type {any} */ (w));
    h.state.qi = 2;
    P._maybePrefetchNext();
    expect(w.src).toBe(track('d').url);
    expect(FakeAudio.made).toHaveLength(2);
  });

  it('in Safari loads ahead only into an element a tap has reached, and takes back one that is refused', () => {
    h.needsTap = true;
    const tap = (/** @type {boolean} */ on) => Object.defineProperty(navigator, 'userActivation', { value: { isActive: on }, configurable: true });
    try {
      tap(false);
      P._readySpare();
      P._maybePrefetchNext();
      expect(FakeAudio.made).toHaveLength(0);          // nothing spent on what may never sound
      tap(true);
      P._readySpare();
      P._readySpare();
      const w = /** @type {any} */ (warmer());
      expect([FakeAudio.made.length, w.loads, w.src]).toEqual([1, 1, '']);   // readied once, nothing asked for
      tap(false);
      P._maybePrefetchNext();
      expect(w.src).toBe(track('b').url);
      const played = /** @type {any} */ (new FakeAudio());
      expect(P._takeAhead(track('b').url) === w).toBe(true);
      P._giveSpare(played);
      expect(P._takeBack(w) === played).toBe(true);    // refused all the same: the first one plays on
      expect(w.src).toBe('');
      h.state.qi = 1;
      P._maybePrefetchNext();
      expect(w.src).toBe('');                          // and this one waits for the next tap
      tap(true);
      P._readySpare();
      P._maybePrefetchNext();
      expect(w.src).toBe(track('c').url);
    } finally { delete (/** @type {any} */ (navigator)).userActivation; }
  });

  it('hands over nothing that failed', () => {
    P._maybePrefetchNext();
    /** @type {any} */ (warmer()).error = { code: 2 };
    expect(P._takeAhead(track('b').url)).toBeNull();
  });

  it('lets go of a recording that is no longer coming up', () => {
    P._maybePrefetchNext();
    h.state.queue = [track('a'), track('x'), track('y')];
    P._maybePrefetchNext();
    expect(warmer().src).toBe(track('x').url);
    h.state.queue = [track('a')];
    P._maybePrefetchNext();
    expect(warmer().src).toBe('');
    expect(h.ahead).toBeNull();
  });

  it('a recording that will not load is left alone for a minute: the warm moves on, then tries it again', () => {
    P._maybePrefetchNext();
    const w = warmer();
    expect(w.src).toBe(track('b').url);
    w.fire('error');
    expect(w.src).toBe('');
    P._maybePrefetchNext();                       // the next tick (timeupdate runs about once a second)
    expect(w.src).toBe(track('c').url);           // not the dead one again
    w.fire('error');
    P._maybePrefetchNext();
    expect(w.src).toBe('');                       // the whole window failed: nothing to fetch
    vi.advanceTimersByTime(59999);
    P._maybePrefetchNext();
    expect(w.src).toBe('');
    vi.advanceTimersByTime(1);
    P._maybePrefetchNext();
    expect(w.src).toBe(track('b').url);           // a bad minute is not for ever
  });

  it('two minutes without data free a wedged load and leaves its URL retryable; a slow one is left to finish', () => {
    P._maybePrefetchNext();
    const w = warmer();
    vi.advanceTimersByTime(100000);
    w.fire('progress');                           // slow, but coming
    vi.advanceTimersByTime(119999);
    expect(w.src).toBe(track('b').url);
    vi.advanceTimersByTime(1);
    expect(w.src).toBe('');                       // released
    expect(h.ahead).toBeNull();
    P._maybePrefetchNext();
    expect(w.src).toBe(track('b').url);           // the same URL is tried again
    expect(FakeAudio.made).toHaveLength(1);       // one loader for the session
  });
});
