import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markDay, newRun } from '../data/plan-engine.js';
import { AUDIO_RELEASE_PREFIX } from './audio-track.js';
import { _resetAutoDownload, autoDownloadPass, planWeekRefs } from './auto-download.js';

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

  it('one the listener cancelled from the queue is not queued again, on a later visit either', () => {
    const off = store();
    autoDownloadPass({ off, tracks: [1, 2].map(track), unmetered: true });
    off.cancel([track(1).url]);   // the listener's Cancel
    autoDownloadPass({ off, tracks: [1, 2].map(track), unmetered: true });
    _resetAutoDownload();
    autoDownloadPass({ off, tracks: [1, 2, 3].map(track), unmetered: true });
    expect(off.downloads.flat().map((it) => it.url)).toEqual([track(1).url, track(2).url, track(3).url]);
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
});

