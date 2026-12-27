import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markDay, newRun, pauseRun } from '../data/plan-engine.js';
import { AUDIO_RELEASE_PREFIX } from './audio-track.js';
import { _resetAutoDownload, askedByHand, autoDownloadPass, planWeekRefs, starredTracks, unmeteredNow, upNextTracks } from './auto-download.js';

const at = (key) => new Date(key + 'T09:00:00');
/** A 30-day plan of one chapter a day: Psalms 1..30. */
const psalms = (now) => newRun({ id: 'p1', plan: 'psalms', tracks: [{ kind: 'bible', by: 'count',
  items: Array.from({ length: 30 }, (_, i) => ({ k: 'psalms:' + (i + 1), w: 300 })) }], pace: { mode: 'days', n: 30 } }, now);

/** A download store double: statusOf from a map, download/cancel recorded. */
function store(status = {}) {
  const s = {
    status: { ...status }, downloads: /** @type {any[][]} */ ([]), cancels: /** @type {string[][]} */ ([]), isPaused: false,
    statusOf: (url) => s.status[url] || 'none',
    items: () => Object.keys(s.status).filter((u) => s.status[u] === 'saved').map((url) => ({ url })),
    sizeOf: (url) => (url.endsWith('-p2.mp3') ? 4_000_000 : null),
    paused: () => s.isPaused,
    download(list) { s.downloads.push(list); for (const it of list) s.status[it.url] = 'queued'; return true; },
    taken: /** @type {string[]} */ ([]),
    cancel(urls) { s.cancels.push(urls); s.taken.push(...urls); for (const u of urls) delete s.status[u]; },
    takeCancels() { const out = s.taken; s.taken = []; return out; },
  };
  return s;
}
const track = (n) => ({ url: AUDIO_RELEASE_PREFIX + 'psalms-p' + n + '.mp3', key: 'k:' + n, title: 'Psalms ' + n, partLabel: null });
const SONG = 'https://votreader.github.io/songs-1/27009c0316ce.mp3';
/* The watcher talks to the real download store and player; these doubles stand in for
   them so a pass can run in jsdom (no network, no service worker, no Android bridge). */
const watcherMocks = vi.hoisted(() => {
  const off = {
    available: true,
    status: {},
    downloads: [],
    cancels: [],
    taken: [],
    isPaused: false,
    subs: [],
  };
  const player = { state: { queue: [], qi: 0 }, subs: [] };
  return {
    off,
    player,
    OfflineAudio: {
      available: () => off.available,
      subscribe: (cb) => { off.subs.push(cb); return () => {}; },
      statusOf: (url) => off.status[url] || 'none',
      items: () => Object.keys(off.status).filter((u) => off.status[u] === 'saved').map((url) => ({ url })),
      sizeOf: (url) => (url.endsWith('-p2.mp3') ? 4_000_000 : null),
      paused: () => off.isPaused,
      download: (list) => { off.downloads.push(list); for (const it of list) off.status[it.url] = 'queued'; return true; },
      cancel: (urls) => { off.cancels.push(urls); off.taken.push(...urls); for (const u of urls) delete off.status[u]; },
      takeCancels: () => { const out = off.taken; off.taken = []; return out; },
    },
    AudioPlayer: {
      getState: () => player.state,
      subscribe: (cb) => { player.subs.push(cb); return () => {}; },
    },
  };
});
vi.mock('./offline-audio.js', () => ({ OfflineAudio: watcherMocks.OfflineAudio }));
vi.mock('./audio-player.js', () => ({ AudioPlayer: watcherMocks.AudioPlayer }));
/** The songs' own downloads: statusOf from a map, keep recorded. */
const songMocks = vi.hoisted(() => {
  const s = { status: /** @type {Record<string, string>} */ ({}), asked: /** @type {string[]} */ ([]), ok: true, changed: () => {} };
  const statusOf = (id) => s.status[id] || 'none';
  return { s, SongKeep: {
    availability: () => 'ok', ready: async () => {}, statusOf, isKept: (id) => statusOf(id) === 'kept',
    subscribe: (cb) => { s.changed = cb; return () => {}; },
    progressOf: (ids) => ({ busy: ids.filter((id) => statusOf(id) === 'keeping').length }),
    keep: async (ids) => { s.asked.push(...ids); if (s.ok) for (const id of ids) s.status[id] = 'keeping'; return { ok: s.ok, text: '' }; },
  } };
});
vi.mock('./song-keep.js', () => ({ SongKeep: songMocks.SongKeep }));
vi.mock('./song-catalog.js', () => ({ SongCatalog: { loaded: true, load: async () => true } }));


describe('auto-download - what is wanted (dl-d5)', () => {
  it('a running plan wants its next 7 days from the day it is on, rolling as days are read', () => {
    let run = psalms(at('2026-10-20'));
    expect(planWeekRefs([run], at('2026-10-20')).map((r) => r.cid)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    run = markDay(run, 0, true, at('2026-10-20'));
    run = markDay(run, 1, true, at('2026-10-21'));
    expect(planWeekRefs([run], at('2026-10-22')).map((r) => r.cid)).toEqual([3, 4, 5, 6, 7, 8, 9]);
  });

  it('a paused plan, a plan switched off and nothing at all want nothing', () => {
    const run = psalms(at('2026-10-20'));
    expect(planWeekRefs([pauseRun(run, at('2026-10-21'))], at('2026-10-21'))).toEqual([]);
    expect(planWeekRefs([{ ...run, autoAudio: false }], at('2026-10-20'))).toEqual([]);
    expect(planWeekRefs([{ ...run, autoAudio: true }], at('2026-10-20'))).toHaveLength(7);
    expect(planWeekRefs(null, at('2026-10-20'))).toEqual([]);
  });

  it('up next is the 3 after the one playing', () => {
    const queue = [1, 2, 3, 4, 5, 6].map(track);
    expect(upNextTracks({ queue, qi: 1 }).map((t) => t.title)).toEqual(['Psalms 3', 'Psalms 4', 'Psalms 5']);
    expect(upNextTracks({ queue, qi: 4 }).map((t) => t.title)).toEqual(['Psalms 6']);
    expect(upNextTracks(null)).toEqual([]);
    const withSong = [track(1), { url: SONG, title: 'A song' }, track(2), track(3), track(4)];
    expect(upNextTracks({ queue: withSong, qi: 0 }).map((t) => t.title)).toEqual(['Psalms 2', 'Psalms 3', 'Psalms 4']);   // songs keep their own shelf
  });
});

describe('auto-download - a pass (dl-d5)', () => {
  beforeEach(() => { localStorage.clear(); _resetAutoDownload(); });
  afterEach(() => { delete window.AndroidBridge; });

  it('on Wi-Fi it queues what is not on the phone, once, with the size it knows', () => {
    const off = store({ [track(1).url]: 'saved', [track(3).url]: 'downloading' });
    const r = autoDownloadPass({ off, tracks: [1, 2, 2, 3, 4].map(track), unmetered: true });
    expect(r.queued).toBe(2);
    expect(off.downloads[0]).toEqual([
      { url: track(2).url, key: 'k:2', title: 'Psalms 2', wifi: true, bytes: 4_000_000 },
      { url: track(4).url, key: 'k:4', title: 'Psalms 4', wifi: true },
    ]);
    off.status[track(2).url] = 'failed';
    off.status[track(4).url] = 'failed';
    expect(autoDownloadPass({ off, tracks: [2, 4].map(track), unmetered: true }).queued).toBe(0);   // not again this visit
  });

  it('on mobile data it queues nothing and takes back only its own that have not started', () => {
    const off = store({ [track(9).url]: 'queued' });   // the listener's own download
    autoDownloadPass({ off, tracks: [1, 2, 3].map(track), unmetered: true });
    off.status[track(1).url] = 'downloading';
    const r = autoDownloadPass({ off, tracks: [1, 2, 3, 4].map(track), unmetered: false });
    expect(r).toEqual({ queued: 0, withdrawn: 2 });
    expect(off.cancels).toEqual([[track(2).url, track(3).url]]);
    expect(off.status[track(9).url]).toBe('queued');
    expect(off.downloads).toHaveLength(1);
    // Back on Wi-Fi the withdrawn ones come back.
    expect(autoDownloadPass({ off, tracks: [1, 2, 3].map(track), unmetered: true }).queued).toBe(2);
  });

  it('it remembers its own across a restart, and forgets one once it is on the phone', () => {
    const off = store();
    autoDownloadPass({ off, tracks: [1].map(track), unmetered: true });
    _resetAutoDownload();   // the app opened again
    expect(autoDownloadPass({ off, tracks: [], unmetered: false }).withdrawn).toBe(1);
    autoDownloadPass({ off, tracks: [5].map(track), unmetered: true });
    off.status[track(5).url] = 'saved';
    autoDownloadPass({ off, tracks: [], unmetered: true });
    expect(JSON.parse(localStorage.getItem('vot-auto-downloads'))).toEqual([]);
  });

  it('one the listener cancelled from the queue is not queued again, on a later visit either', () => {
    const off = store();
    autoDownloadPass({ off, tracks: [1, 2].map(track), unmetered: true });
    off.cancel([track(1).url]);   // the listener's Cancel
    autoDownloadPass({ off, tracks: [1, 2].map(track), unmetered: true });
    _resetAutoDownload();
    autoDownloadPass({ off, tracks: [1, 2, 3].map(track), unmetered: true });
    expect(off.downloads.flat().map((it) => it.url)).toEqual([track(1).url, track(2).url, track(3).url]);
  });

  it('one that failed while the app was closed (off the queue, never cancelled) is asked for again next visit', () => {
    const off = store();
    autoDownloadPass({ off, tracks: [1].map(track), unmetered: true });
    delete off.status[track(1).url];   // the phone gave up on it; the page was not there to hear 'failed'
    _resetAutoDownload();               // the app opens again
    expect(autoDownloadPass({ off, tracks: [1].map(track), unmetered: true }).queued).toBe(1);
  });

  it('its own withdrawals on mobile data are not taken as the listener cancelling', () => {
    const off = store();
    autoDownloadPass({ off, tracks: [1].map(track), unmetered: true });
    expect(autoDownloadPass({ off, tracks: [1].map(track), unmetered: false }).withdrawn).toBe(1);
    expect(autoDownloadPass({ off, tracks: [1].map(track), unmetered: true }).queued).toBe(1);
  });

  it('one the listener removed from the phone is not downloaded again by itself, wanted then or not', () => {
    // 7 was downloaded by hand and is not wanted now; 1 is wanted and on the phone; 2 is queued here.
    const off = store({ [track(1).url]: 'saved', [track(7).url]: 'saved' });
    autoDownloadPass({ off, tracks: [1, 2].map(track), unmetered: true });
    off.status[track(2).url] = 'saved';
    autoDownloadPass({ off, tracks: [1, 2].map(track), unmetered: true });
    for (const n of [1, 2, 7]) delete off.status[track(n).url];   // removed
    autoDownloadPass({ off, tracks: [], unmetered: true });
    _resetAutoDownload();   // even on a later visit, and once 7 comes into the window
    expect(autoDownloadPass({ off, tracks: [1, 2, 3, 7].map(track), unmetered: true }).queued).toBe(1);
    expect(off.downloads[off.downloads.length - 1].map((it) => it.url)).toEqual([track(3).url]);
  });

  it('a corrupt kept-list reads as empty', () => {
    const off = store();
    localStorage.setItem('vot-auto-downloads', 'not json{');
    expect(autoDownloadPass({ off, tracks: [1].map(track), unmetered: true }).queued).toBe(1);
    localStorage.setItem('vot-auto-downloads', '{"a":1}');
    expect(autoDownloadPass({ off, tracks: [], unmetered: true }).queued).toBe(0);
  });

  it('only string urls survive the kept-list read', () => {
    const kept = 'https://x/kept.mp3';
    const off = store({ [kept]: 'queued' });
    localStorage.setItem('vot-auto-downloads', JSON.stringify([kept, 7, null]));
    autoDownloadPass({ off, tracks: [2].map(track), unmetered: true });
    expect(JSON.parse(localStorage.getItem('vot-auto-downloads'))).toEqual([kept, track(2).url]);
  });

  it('with downloads paused it adds nothing', () => {
    const off = store();
    off.isPaused = true;
    expect(autoDownloadPass({ off, tracks: [1].map(track), unmetered: true }).queued).toBe(0);
  });

  it('Wi-Fi is the phone app\'s word when it has one, else the browser\'s connection type', () => {
    window.AndroidBridge = { offlineAudioUnmetered: () => true };
    expect(unmeteredNow()).toBe(true);
    window.AndroidBridge = { offlineAudioUnmetered: () => { throw new Error('gone'); } };
    expect(unmeteredNow()).toBe(false);
    delete window.AndroidBridge;
    const had = Object.getOwnPropertyDescriptor(navigator, 'connection');
    try {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { type: 'wifi' } });
      expect(unmeteredNow()).toBe(true);
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { type: 'cellular' } });
      expect(unmeteredNow()).toBe(false);
      Object.defineProperty(navigator, 'connection', { configurable: true, value: undefined });
      expect(unmeteredNow()).toBe(false);   // a browser that cannot tell
    } finally {
      if (had) Object.defineProperty(navigator, 'connection', had); else delete /** @type {any} */ (navigator).connection;
    }
  });
});

/* W3-listen (Downloads > By themselves): "Download what I star" wants every saved recording; saved songs come through
   the songs' own downloads (the watcher, below). */
describe('starredTracks', () => {
  it('is the saved shelf’s recordings, songs and broken entries left out, nothing without a store', () => {
    const lib = { saved: () => [{ url: 'https://x/audio-v1/a.mp3', key: 'one:a' }, { url: 'https://x/songs-v1/s.mp3', key: 'song:s' }, null, { key: 'no-url' }] };
    const got = starredTracks(lib).map((t) => t.url);
    expect(got).toContain('https://x/audio-v1/a.mp3');
    expect(got.every((u) => typeof u === 'string')).toBe(true);
    expect(starredTracks(null)).toEqual([]);
    expect(starredTracks({})).toEqual([]);
  });
});
/* The watcher (setAutoDownloads / _run / _start): the pass runs on a timer after any
   change, and only where downloads work. The module's watcher state is per-import (started,
   the switches, what it heard), so each test imports it afresh, and one that needs a running
   watcher starts it itself (startWatcher): the first hand-over starts it, later ones only flip switches. */
describe('auto-download - the watcher (dl-d5)', () => {
  const { off, player } = watcherMocks;
  const connCalls = [];
  const planSubs = [];
  const libSubs = [];
  let connHad;
  let run;
  /** @type {typeof import('./auto-download.js').setAutoDownloads} */
  let setAutoDownloadsHere;

  beforeEach(async () => {
    vi.resetModules();
    const fresh = await import('./auto-download.js');
    setAutoDownloadsHere = fresh.setAutoDownloads;
    vi.useFakeTimers();
    localStorage.clear();
    fresh._resetAutoDownload();
    off.subs = [];
    player.subs = [];
    connCalls.length = 0;
    planSubs.length = 0;
    libSubs.length = 0;
    run = undefined;
    off.available = true;
    off.status = {};
    off.downloads = [];
    off.cancels = [];
    off.taken = [];
    off.isPaused = false;
    player.state = { queue: [], qi: 0 };
    window.AndroidBridge = { offlineAudioUnmetered: () => true };
    delete /** @type {any} */ (globalThis).ReadingPlanStore;
    delete /** @type {any} */ (globalThis).AudioLibraryStore;
    connHad = Object.getOwnPropertyDescriptor(navigator, 'connection');
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    delete window.AndroidBridge;
    delete /** @type {any} */ (globalThis).ReadingPlanStore;
    delete /** @type {any} */ (globalThis).AudioLibraryStore;
    if (connHad) Object.defineProperty(navigator, 'connection', connHad);
    else delete /** @type {any} */ (navigator).connection;
  });

  const tracksOf = (refs) => refs.map((r) => track(20 + r.cid));
  const flush = () => vi.advanceTimersByTime(2000);
  /** A running watcher with these switches: started, its first pass run, its once-a-minute interval dropped. */
  const startWatcher = (keepNext, keepStarred = false) => {
    setAutoDownloadsHere(tracksOf, keepNext, keepStarred);
    flush();
    vi.clearAllTimers();
  };

  it('does not start where downloads are not available', () => {
    off.available = false;
    setAutoDownloadsHere(tracksOf, true);
    expect(off.subs).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts on the first hand-over and runs a pass after the settle', () => {
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { addEventListener: (...args) => connCalls.push(args) },
    });
    setAutoDownloadsHere(() => [track(1)], true);
    expect(off.subs).toHaveLength(1);
    expect(connCalls).toEqual([['change', expect.any(Function)]]);
    expect(vi.getTimerCount()).toBe(2);   // the settle timeout + the once-a-minute interval
    flush();
    expect(off.downloads).toEqual([
      [{ url: track(1).url, key: 'k:1', title: 'Psalms 1', wifi: true }],
    ]);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('a flip schedules another pass, a repeat hand-over does not', () => {
    startWatcher(true);
    setAutoDownloadsHere(tracksOf, true);   // Keep-next already on: no flip, no pass
    expect(vi.getTimerCount()).toBe(0);
    setAutoDownloadsHere(tracksOf, false);  // flipped: a pass is scheduled
    expect(vi.getTimerCount()).toBe(1);
    setAutoDownloadsHere(tracksOf, true);   // flipped again, but the pass is already scheduled
    expect(vi.getTimerCount()).toBe(1);
    flush();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a new track playing schedules a pass only when Keep-next is on', () => {
    startWatcher(true);
    const onPlayer = player.subs[0];
    expect(typeof onPlayer).toBe('function');
    player.state = { queue: [track(1), track(2)], qi: 0 };
    onPlayer();   // a new track: a pass is scheduled
    expect(vi.getTimerCount()).toBe(1);
    onPlayer();   // the same track: nothing scheduled
    expect(vi.getTimerCount()).toBe(1);
    flush();      // the pass runs: up-next track(2) is queued
    expect(off.downloads.flat().map((it) => it.url)).toContain(track(2).url);
    expect(vi.getTimerCount()).toBe(0);
    setAutoDownloadsHere(tracksOf, false);   // Keep-next off
    flush();
    player.state = { queue: [track(1), track(2)], qi: 1 };
    onPlayer();   // a new track, but Keep-next is off: nothing scheduled
    expect(vi.getTimerCount()).toBe(0);
    player.state = { queue: [], qi: 0 };
    onPlayer();   // nothing playing: the empty side of the same check
    expect(vi.getTimerCount()).toBe(0);
  });

  it('hears the plan store once it appears, and only once', () => {
    startWatcher(false);
    run = psalms(new Date());
    /** @type {any} */ (globalThis).ReadingPlanStore = {
      all: () => [run],
      subscribe: (cb) => { planSubs.push(cb); return () => {}; },
    };
    setAutoDownloadsHere(tracksOf, true);   // flipped: Keep-next was off
    flush();
    expect(planSubs).toHaveLength(1);
    expect(off.downloads.flat().map((it) => it.url)).toEqual(
      [21, 22, 23, 24, 25, 26, 27].map((n) => track(n).url),
    );
    planSubs[0]();   // the store changed: another pass, but no second subscribe
    flush();
    expect(planSubs).toHaveLength(1);
    expect(off.downloads).toHaveLength(1);   // nothing new: all seven already asked for
  });

  it('a plan switched off, paused or stopped has what still waits for it taken back; what another one wants comes again', () => {
    const store = () => { /** @type {any} */ (globalThis).ReadingPlanStore = { all: () => [run], subscribe: (cb) => { planSubs.push(cb); return () => {}; } }; };
    const changed = (to) => { run = { ...run, ...to }; planSubs[0](); flush(); }, urls = (...n) => n.map((x) => track(x).url);
    run = psalms(new Date()); store();
    player.state = { queue: [track(1), track(22)], qi: 0 };   // Psalm 2 is played next: the plan wants it, and so does Keep-next
    startWatcher(true);
    expect(off.downloads.flat().map((it) => it.url)).toEqual(urls(21, 22, 23, 24, 25, 26, 27));
    off.status[track(21).url] = 'downloading';
    changed({ name: 'Renamed' });
    expect(off.cancels).toEqual([]);
    run = { ...run, autoAudio: false }; planSubs[0]();
    expect(off.cancels).toEqual([urls(22, 23, 24, 25, 26, 27)]);   // at once (the app may be closed next); the one on its way finishes
    flush();
    expect(off.downloads.slice(1).flat().map((it) => it.url)).toEqual(urls(22));
    changed({ autoAudio: true });
    expect(off.downloads.slice(2).flat().map((it) => it.url)).toEqual(urls(23, 24, 25, 26, 27));
    changed({ status: 'paused', paused: '2026-10-20' });
    expect(off.cancels.slice(1)).toEqual([urls(22, 23, 24, 25, 26, 27)]);
  });

  it('what the listener has asked for himself since is his: the switch leaves it (Volume One, chosen whole in Downloads)', () => {
    run = psalms(new Date());
    /** @type {any} */ (globalThis).ReadingPlanStore = { all: () => [run], subscribe: (cb) => { planSubs.push(cb); return () => {}; } };
    startWatcher(false);
    askedByHand([track(22).url, track(23).url, track(99).url]);
    run = { ...run, autoAudio: false }; planSubs[0]();
    expect(off.cancels).toEqual([[21, 24, 25, 26, 27].map((x) => track(x).url)]);
  });

  it('a hand-over that throws waits for the next pass', () => {
    startWatcher(true);
    run = psalms(new Date());
    /** @type {any} */ (globalThis).ReadingPlanStore = {
      all: () => [run],
      subscribe: () => () => {},
    };
    setAutoDownloadsHere(() => { throw new Error('boom'); }, false);   // flipped: Keep-next was on
    expect(() => flush()).not.toThrow();
    expect(off.downloads).toHaveLength(0);
    setAutoDownloadsHere(tracksOf, true);   // a good hand-over again
    flush();
    expect(off.downloads.flat().map((it) => it.url)).toEqual(
      [21, 22, 23, 24, 25, 26, 27].map((n) => track(n).url),
    );
  });

  it('hears the library when it appears, and a star is queued like a plan day', () => {
    startWatcher(true);
    /** @type {any} */ (globalThis).AudioLibraryStore = { saved: () => [track(31)] };   // no subscribe: still read
    setAutoDownloadsHere(tracksOf, true, true);   // flipped: Keep-starred was off
    flush();
    expect(off.downloads.flat().map((it) => it.url)).toContain(track(31).url);
    /** @type {any} */ (globalThis).AudioLibraryStore = {
      saved: () => [track(32)],
      subscribe: (cb) => { libSubs.push(cb); return () => {}; },
    };
    const onPlayer = player.subs[0];
    player.state = { queue: [track(1), track(2)], qi: 0 };
    onPlayer();   // a new track schedules the pass that finds the library
    flush();
    expect(libSubs).toHaveLength(1);
    expect(off.downloads.flat().map((it) => it.url)).toContain(track(32).url);
    libSubs[0]();   // a new star: another pass, but no second subscribe
    flush();
    expect(libSubs).toHaveLength(1);
    expect(off.downloads).toHaveLength(2);
    setAutoDownloadsHere(tracksOf, true, false);   // Keep-starred off
    flush();
    libSubs[0]();   // a new star, but Keep-starred is off: nothing scheduled
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starred songs come one at a time; one removed or stopped does not come back by itself', async () => {
    const { s } = songMocks;
    Object.assign(s, { status: { here: 'kept' }, asked: [], ok: true });
    /** @type {any} */ (globalThis).AudioLibraryStore = { saved: () => [], songSaved: () => ['here', 'one', 'two', 'three'], subscribe: () => () => {} };
    const pass = async (then) => { then(); s.changed(); await vi.advanceTimersByTimeAsync(2000); return s.asked; };
    setAutoDownloadsHere(tracksOf, false, true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(s.asked).toEqual(['one']);
    expect(await pass(() => {})).toEqual(['one']);                                        // still on its way
    expect(await pass(() => { s.status.one = 'kept'; })).toEqual(['one', 'two']);
    // Two is stopped on its way and Here, downloaded by hand, is removed: neither is asked for again.
    expect(await pass(() => { delete s.status.two; delete s.status.here; })).toEqual(['one', 'two', 'three']);
    expect(await pass(() => { s.status.three = 'kept'; })).toEqual(['one', 'two', 'three']);
  });

  it('starred songs wait for Wi-Fi, and one that found no room is asked for again', async () => {
    const { s } = songMocks;
    Object.assign(s, { status: {}, asked: [], ok: false });
    window.AndroidBridge = { offlineAudioUnmetered: () => false };
    /** @type {any} */ (globalThis).AudioLibraryStore = { saved: () => [], songSaved: () => ['one'], subscribe: () => () => {} };
    setAutoDownloadsHere(tracksOf, false, true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(s.asked).toEqual([]);
    window.AndroidBridge = { offlineAudioUnmetered: () => true };
    s.changed();
    await vi.advanceTimersByTimeAsync(2000);
    s.changed();
    await vi.advanceTimersByTimeAsync(2000);
    expect(s.asked).toEqual(['one', 'one']);
  });

  it('a plan store without all() and a library without saved() are ignored', () => {
    startWatcher(true);
    /** @type {any} */ (globalThis).ReadingPlanStore = {};
    /** @type {any} */ (globalThis).AudioLibraryStore = {};
    player.state = { queue: [], qi: 0 };
    setAutoDownloadsHere(tracksOf, true, true);   // flipped: Keep-starred was off
    flush();
    expect(off.downloads).toHaveLength(0);
  });
});

