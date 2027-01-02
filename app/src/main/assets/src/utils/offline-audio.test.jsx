// @ts-nocheck
/* What is on the phone: recordings in the Android app, the gate of downloads, the translations and the library kept for no signal. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { OfflineAudio } from './offline-audio.js';
import { sectionTracks } from './audio-player/catalog.js';
import { trackUrl } from './audio-player/core.js';
import { loadAudioSyncSections, resetSyncLoadersForTests } from './sync-loaders.js';
import { bulkDownloadsOk, downloadsWait, setWifiOnly, _resetDownloadGate } from './download-gate.js';
import { buildTvot, checkState, initialWanted, planOf, roomShort, heldReaders, unitOnPhone, unitHeld } from './download-tree.js';
import { WebOfflineAudio, OFFLINE_AUDIO_CACHE, INDEX_KEY, QUEUE_KEY } from './offline-audio-web.js';
import { clearDownloadedAudio } from './downloaded-audio.js';
import { OfflineLibrary, FIXED_SHOW_MS } from './offline-library.js';
import { OfflineEditions, editionCodes, editionUrl, editionShownLabel } from './offline-editions.js';
import { OfflineEditionsRow } from '../ui/components/OfflineEditionsRow.jsx';
import { tellShown } from '../data/translations.js';

describe('recordings in the phone app', () => {
  const U1 = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/one-christmas-B.mp3';
  const U2 = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/one-wide-path-B.mp3';

  /** @type {any} */ let native;
  function fakeBridge(initial = []) {
    native = { items: initial.slice(), freeBytes: 5e9 };
    const b = {
      offlineAudioState: vi.fn(() => JSON.stringify({
        items: native.items, totalBytes: native.items.reduce((n, i) => n + i.bytes, 0), freeBytes: native.freeBytes, active: null, queued: [],
      })),
      offlineAudioSave: vi.fn(),
      offlineAudioRemove: vi.fn(),
      offlineAudioCancel: vi.fn(),
      offlineAudioSizes: vi.fn(),
    };
    /** @type {any} */ (window).AndroidBridge = b;
    return b;
  }
  const send = (o) => /** @type {any} */ (window).__votOfflineAudio(JSON.stringify(o));

  beforeEach(() => { OfflineAudio._reset(); });
  afterEach(() => { delete /** @type {any} */ (window).AndroidBridge; OfflineAudio._reset(); });

  describe('offline-audio — in the phone app', () => {
    it('reads what is on the phone from the native store', () => {
      fakeBridge([{ url: U1, key: 'one:christmas', title: 'Christmas', bytes: 6_000_000, savedAt: 1 }]);
      OfflineAudio.refresh();
      expect(OfflineAudio.available()).toBe(true);
      expect(OfflineAudio.isSaved(U1)).toBe(true);
      expect(OfflineAudio.statusOf(U1)).toBe('saved');
      expect(OfflineAudio.isSaved(U2)).toBe(false);
      expect(OfflineAudio.totalBytes()).toBe(6_000_000);
      expect(OfflineAudio.freeBytes()).toBe(5e9);
      expect(OfflineAudio.freeToTell()).toBe(5e9);
      expect(OfflineAudio.items().map((i) => i.url)).toEqual([U1]);
    });

    it('follows a download through progress to done, and a failure keeps its reason', () => {
      fakeBridge();
      send({ type: 'queued', url: U1 });
      expect(OfflineAudio.statusOf(U1)).toBe('queued');
      send({ type: 'progress', url: U1, bytes: 300, total: 1000 });
      expect(OfflineAudio.statusOf(U1)).toBe('downloading');
      expect(OfflineAudio.progressOf(U1)).toEqual({ bytes: 300, total: 1000 });
      native.items.push({ url: U1, key: 'one:christmas', title: 'Christmas', bytes: 1000, savedAt: 2 });
      send({ type: 'done', url: U1, bytes: 1000 });
      expect(OfflineAudio.statusOf(U1)).toBe('saved');
      expect(OfflineAudio.progressOf(U1)).toBeNull();

      send({ type: 'queued', url: U2 });
      send({ type: 'failed', url: U2, reason: 'space' });
      expect(OfflineAudio.statusOf(U2)).toBe('failed');
      expect(OfflineAudio.failureOf(U2)).toBe('space');
      // A new attempt clears the old failure.
      OfflineAudio.download([{ url: U2, key: 'one:wide-path', title: 'The Wide Path' }]);
      expect(OfflineAudio.statusOf(U2)).toBe('queued');
      expect(OfflineAudio.failureOf(U2)).toBeNull();
    });

    it('keeps kept SONGS (K1) off the recordings shelf: items, total and Remove all leave them alone', () => {
      const S1 = 'https://votreader.github.io/songs-2/a1b2c3d4e5f6.mp3';
      const b = fakeBridge([
        { url: U1, key: 'k1', title: 't1', bytes: 10, savedAt: 1 },
        { url: S1, key: 'song:a1b2c3d4e5f6', title: 'A song', bytes: 3000, savedAt: 2 },
      ]);
      OfflineAudio.refresh();
      expect(OfflineAudio.items().map((i) => i.url)).toEqual([U1]);
      expect(OfflineAudio.songItems().map((i) => i.url)).toEqual([S1]);
      expect(OfflineAudio.totalBytes()).toBe(10);
      expect(OfflineAudio.isSaved(S1)).toBe(true);
      OfflineAudio.removeAll();
      expect(JSON.parse(b.offlineAudioRemove.mock.calls[0][0])).toEqual([U1]);   // never '*' while a song is kept
      OfflineAudio.cancelAll();
      expect(b.offlineAudioCancel).not.toHaveBeenCalled();                       // nothing of the recordings' on its way
    });

    it('marks a download whose release was uploaded again, and updates it in place (n2-01)', () => {
      const b = fakeBridge([{ url: U1, key: 'k1', title: 't1', bytes: 20, savedAt: 1 }]);
      b.offlineAudioCheck = vi.fn();
      OfflineAudio.refresh();
      expect(OfflineAudio.items()[0].stale).toBe(false);
      OfflineAudio.checkForUpdates();
      expect(b.offlineAudioCheck).toHaveBeenCalledTimes(1);
      native.items[0].stale = true;
      send({ type: 'checked' });
      expect(OfflineAudio.items()[0].stale).toBe(true);
      expect(OfflineAudio.update([{ url: U2, key: 'k2', title: 't2' }])).toBe(false);   // not on the phone: no update
      expect(OfflineAudio.update([OfflineAudio.items()[0]])).toBe(true);
      expect(JSON.parse(b.offlineAudioSave.mock.calls[0][0])).toEqual([{ url: U1, key: 'k1', title: 't1', update: true }]);
      send({ type: 'queued', urls: [U1] });
      expect(OfflineAudio.isUpdating(U1)).toBe(true);
      expect(OfflineAudio.statusOf(U1)).toBe('saved');   // it plays from the old file meanwhile
    });

    it('ignores a malformed event and a bridge that throws', () => {
      const b = fakeBridge();
      expect(() => /** @type {any} */ (window).__votOfflineAudio('not json')).not.toThrow();
      expect(() => /** @type {any} */ (window).__votOfflineAudio(JSON.stringify({ type: 'progress' }))).not.toThrow();
      b.offlineAudioState.mockImplementation(() => { throw new Error('native threw'); });
      expect(() => OfflineAudio.refresh()).not.toThrow();
    });
  });
});

describe('in a browser', () => {
  it('a download also asks for the read-along timings of what it brings, so it lights the text with no signal', () => {
    vi.spyOn(WebOfflineAudio, 'supported').mockReturnValue(true);
    const save = vi.spyOn(WebOfflineAudio, 'offlineAudioSave').mockImplementation(() => {});
    const asked = [];
    resetSyncLoadersForTests();
    globalThis.__makeLazyLoader = (_name, file) => ({
      corpus: { loaded: false, error: false, subscribe: () => () => {}, getVersion: () => 0 },
      load: () => { asked.push(file); return Promise.resolve(); },
    });
    const rel = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/';
    try {
      expect(OfflineAudio.download([{ url: rel + 'one-christmas-B.mp3', key: 'one:christmas', title: 'Christmas' }, { url: rel + 'wtlb1-part-1.mp3', key: '', title: 'Part 1' }])).toBe(true);
      expect(save).toHaveBeenCalled();
      expect(asked).toEqual(expect.arrayContaining(['src/data/audio-sync.js', 'src/data/audio-sync-sections.js']));
    } finally { vi.restoreAllMocks(); delete globalThis.__makeLazyLoader; resetSyncLoadersForTests(); OfflineAudio._reset(); }
  });
});

describe('a whole edition at once', () => {
  const url = (i) => `https://github.com/VOTReader/votreader-assets/releases/download/audio-bible-v1/kjv-c${i}.mp3`;
  const list = (n) => Array.from({ length: n }, (_, i) => ({ url: url(i + 1), key: `bible-kjv-${i + 1}`, title: `Chapter ${i + 1}`, bytes: 1000 + i }));

  /** @type {any} */ let state;
  function fakeBridge(extra = {}) {
    state = { items: [], totalBytes: 0, freeBytes: 5e9, active: null, queued: [] };
    const b = {
      offlineAudioState: vi.fn(() => JSON.stringify(state)),
      offlineAudioSave: vi.fn(),
      offlineAudioRemove: vi.fn(),
      offlineAudioCancel: vi.fn(),
      offlineAudioSizes: vi.fn(),
      offlineAudioPause: vi.fn(() => { state.paused = true; state.reason = 'paused'; }),
      offlineAudioResume: vi.fn(() => { state.paused = false; state.reason = null; }),
      ...extra,
    };
    /** @type {any} */ (window).AndroidBridge = b;
    return b;
  }

  beforeEach(() => { OfflineAudio._reset(); });
  afterEach(() => { delete /** @type {any} */ (window).AndroidBridge; OfflineAudio._reset(); });

  describe('offline-audio, a whole edition in one Download (dl-d2)', () => {
    it('hands 1,189 urls to the phone 400 at a time, with their bytes, and shows every one queued', () => {
      const b = fakeBridge();
      expect(OfflineAudio.download(list(1189))).toBe(true);
      const calls = b.offlineAudioSave.mock.calls.map((c) => JSON.parse(c[0]));
      expect(calls.map((c) => c.length)).toEqual([400, 400, 389]);
      expect(calls.flat().map((t) => t.url)).toEqual(list(1189).map((t) => t.url));
      expect(calls[0][0]).toEqual({ url: url(1), key: 'bible-kjv-1', title: 'Chapter 1', bytes: 1000, pri: 'bulk' });
      expect(OfflineAudio.statusOf(url(1189))).toBe('queued');
    });
  });

  describe('offline-audio, the saved queue\'s words (dl-d2)', () => {
    it('lists the queue in order, the one downloading first, with what each was asked as', () => {
      fakeBridge();
      OfflineAudio.download(list(3));
      Object.assign(state, { active: { url: url(2), bytes: 10, total: 100 }, queued: [url(1), url(3), url(9)] });
      OfflineAudio.refresh();
      expect(OfflineAudio.queue().map((t) => t.url)).toEqual([url(2), url(1), url(3), url(9)]);
      expect(OfflineAudio.queue()[0].title).toBe('Chapter 2');
      expect(OfflineAudio.queue()[3]).toEqual({ url: url(9), key: '', title: '' });
    });
  });
});

describe("a compilation's name", () => {
  const A1 = 'sec-part2-s1';
  const A2 = 'sec-part2-s2';
  const LABEL = 'Words To Live By: Part Two';
  /* As AUDIO_SECTIONS labels it by hand: Section 2 really reads Entries 31-58. */
  const HAND = [['Section 1 · Intro–28', A1, 'V'], ['Section 2 · 29–56', A2, 'V']];
  const ENTRIES = [{ id: 'introduction', num: 1 }, ...Array.from({ length: 60 }, (_, i) => ({ id: 'e' + (i + 2), num: i + 2 }))];
  const TABLE = {
    [A1]: { 'wtlb2:introduction': [[1, 0, 0, 9, 0]], 'wtlb2:e30': [[50, 0, 0, 9, 0]] },
    [A2]: { 'wtlb2:e31': [[1, 0, 0, 9, 0]], 'wtlb2:e58': [[50, 0, 0, 9, 0]] },
  };

  let loader = null;
  function installFactory() {
    globalThis.__makeLazyLoader = vi.fn((name, path) => {
      const listeners = new Set();
      let version = 0;
      const corpus = {
        loaded: false, error: false,
        subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },
        getVersion() { return version; },
        land() { this.loaded = true; version += 1; listeners.forEach((cb) => cb()); },
        fail() { this.error = true; version += 1; listeners.forEach((cb) => cb()); },
      };
      const l = { name, path, corpus, load: vi.fn(() => new Promise(() => {})) };
      if (name === 'audio-sync-sections') loader = l;
      return l;
    });
  }
  /** The timings land (the player asks for them when it plays a compilation, if nothing here did). */
  function land() { if (!loader) void loadAudioSyncSections(); globalThis.AUDIO_SYNC_SECTIONS = TABLE; loader.corpus.land(); }

  /** The phone app's store: keeps each download as it was asked (title included), as OfflineAudioStore does. */
  function fakePhone({ items = [] } = {}) {
    const store = { items: items.map((it) => ({ bytes: 5, savedAt: 1, ...it })), queue: [] };
    const b = {
      saves: [],
      offlineAudioState: () => JSON.stringify({ items: store.items, totalBytes: 0, freeBytes: 1e9, actives: [],
        queued: store.queue.map((q) => q.url), queue: store.queue }),
      offlineAudioSave: (json) => {
        for (const it of JSON.parse(json)) { b.saves.push(it); store.queue.push({ url: it.url, key: it.key, title: it.title, pri: 0 }); }
      },
      offlineAudioRemove() {}, offlineAudioCancel() {}, offlineAudioSizes() {},
      finish(url) {
        const q = store.queue.find((x) => x.url === url);
        store.queue = store.queue.filter((x) => x !== q);
        store.items.push({ url, key: q.key, title: q.title, bytes: 5, savedAt: 2 });
        window.__votOfflineAudio(JSON.stringify({ type: 'done', url }));
      },
      store,
    };
    window.AndroidBridge = b;
    return b;
  }
  const titleOf = (list, url) => (list.find((t) => t.url === url) || {}).title;
  const S2 = () => trackUrl(A2);

  beforeEach(() => {
    OfflineAudio._reset();
    globalThis.AUDIO_SECTIONS = { wtlb2: HAND };
    globalThis.COL_BY_KEY = new Map([['wtlb2', { volKey: 'wtlb2', label: LABEL, kind: 'wtlb' }]]);
    globalThis.colLetterArr = () => ENTRIES;
  });

  afterEach(() => {
    OfflineAudio._reset();
    resetSyncLoadersForTests();
    loader = null;
    delete window.AndroidBridge;
    for (const k of ['AUDIO_SECTIONS', 'AUDIO_SYNC_SECTIONS', 'COL_BY_KEY', 'colLetterArr', '__makeLazyLoader', '__votCorpus']) delete globalThis[k];
    vi.restoreAllMocks();
  });

  describe('a compilation downloaded before its timings land', () => {
    it('is named by them once they land: on its way, and on the phone', () => {
      installFactory();
      const phone = fakePhone();
      OfflineAudio.refresh();
      // What playSection queues (and Download the next 3 hands over) while the timings are on their way.
      const track = sectionTracks('wtlb2', LABEL)[1];
      expect(track.title).toBe('Section 2');
      expect(OfflineAudio.download([{ url: track.url, key: '', title: track.title }])).toBe(true);
      expect(titleOf(OfflineAudio.queue(), S2())).toBe('Section 2');
      const heard = vi.fn();
      OfflineAudio.subscribe(heard);
      land();
      expect(titleOf(OfflineAudio.queue(), S2())).toBe('Section 2 · 31–58');
      expect(heard).toHaveBeenCalled();   // the screens listing it draw again
      phone.finish(S2());
      expect(titleOf(OfflineAudio.items(), S2())).toBe('Section 2 · 31–58');
      // Nothing downloaded again for a name.
      expect(phone.saves.map((s) => s.url)).toEqual([S2()]);
    });
  });
});

describe('Download only on Wi-Fi', () => {
  /** navigator.connection as Chrome on Android keeps it: a type, and 'change' when it moves. */
  function fakeConnection(type) {
    const c = new EventTarget();
    c.type = type;
    c.move = (next) => { c.type = next; c.dispatchEvent(new Event('change')); };
    return c;
  }

  const defs = [];
  function define(obj, name, value) {
    const had = Object.getOwnPropertyDescriptor(obj, name);
    Object.defineProperty(obj, name, { value, configurable: true, writable: true });
    defs.push(() => { if (had) Object.defineProperty(obj, name, had); else delete obj[name]; });
  }

  beforeEach(() => { _resetDownloadGate(); });
  afterEach(() => {
    while (defs.length) defs.pop()();
    delete window.AndroidBridge;
    _resetDownloadGate();
  });

  describe('download-gate (ra6)', () => {
    it('on, a browser download waits on mobile data and not on Wi-Fi', () => {
      const c = fakeConnection('cellular');
      define(navigator, 'connection', c);
      setWifiOnly(true);
      expect(downloadsWait()).toBe(true);
      c.type = 'wifi';
      expect(downloadsWait()).toBe(false);
      c.type = 'ethernet';
      expect(downloadsWait()).toBe(false);
    });
  });

  /* platform-2 + web-platform-n2 (audit 2026-11-23): the meaning files and the song covers came on Data Saver and
     mobile data too. A large download nobody asked for starts only on a link the browser does not call metered. */
  describe('bulkDownloadsOk (platform-2)', () => {
    const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
    const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
    it('Data Saver waits, on any link', () => {
      define(navigator, 'connection', Object.assign(fakeConnection('wifi'), { saveData: true }));
      expect(bulkDownloadsOk()).toBe(false);
    });
    it('a desktop browser that reports no type goes; a phone that cannot tell (an iPhone) waits', () => {
      define(navigator, 'connection', { effectiveType: '4g' });
      define(navigator, 'userAgent', DESKTOP);
      expect(bulkDownloadsOk()).toBe(true);
      define(navigator, 'connection', undefined);
      define(navigator, 'userAgent', IPHONE);
      expect(bulkDownloadsOk()).toBe(false);
    });
  });
});

describe("the Downloads screen's tree", () => {
  /** A store over a fixed table: url -> [status, bytes]. */
  function fakeStore(/** @type {Record<string, [string, number]>} */ table) {
    return {
      statusOf: (/** @type {string} */ u) => (table[u] ? table[u][0] : 'none'),
      sizeOf: (/** @type {string} */ u) => (table[u] ? table[u][1] : null),
    };
  }

  const t = (/** @type {string} */ url, /** @type {string} */ partLabel = '') => ({ url, title: url, partLabel: partLabel || null });

  /** Volume One: a letter, Christmas in two parts, a third letter; Volume Two: one letter. */
  const player = {
    playbackTracks: (/** @type {string} */ volKey, /** @type {any} */ item) => {
      if (volKey === 'v1' && item.id === 'christmas') return [t('v1/xmas-1.mp3'), t('v1/xmas-2.mp3')];
      if (volKey === 'v1' && item.id === 'silent') return [];
      if (volKey === 'bible-kjv') {
        const n = item.id === 'ruth' ? 4 : item.id === 'jude' ? 1 : 0;
        return Array.from({ length: n }, (_, i) => t('kjv/' + item.id + '-' + (i + 1) + '.mp3', 'Chapter ' + (i + 1)));
      }
      return [t(volKey + '/' + item.id + '.mp3')];
    },
    // As the catalog answers: the primary first, nothing for a letter with no recording; Timothy also read every letter
    // but "Chosen by God" (a voice with a gap, for the fallback).
    renditionsFor: (/** @type {string} */ volKey, /** @type {any} */ item) => {
      const primary = player.playbackTracks(volKey, item);
      if (!primary.length) return [];
      const out = [{ reader: 'B', tracks: primary }];
      if (item.id !== 'chosen') out.push({ reader: 'T', tracks: [t(volKey + '/' + item.id + '-tim.mp3')] });
      return out;
    },
  };
  const collections = [{ volKey: 'v1', label: 'Volume One' }, { volKey: 'v2', label: 'Volume Two' }, { volKey: 'empty', label: 'Empty' }];
  const items = /** @type {Record<string, any[]>} */ ({
    v1: [{ id: 'warning', title: 'A Word of Warning' }, { id: 'christmas', title: 'Christmas' }, { id: 'silent', title: 'Text only' }, { id: 'chosen', title: 'Chosen by God' }],
    v2: [{ id: 'one', title: 'One' }],
    empty: [{ id: 'none', title: 'None' }],
  });
  const tvot = () => buildTvot({ collections, itemsOf: (col) => (col.volKey === 'empty' ? [] : items[col.volKey]), player });

  describe('download-tree: the tree', () => {
    it('a letter in parts is one unit, a letter with no recording and an empty collection are left out', () => {
      const tree = tvot();
      expect(tree.children.map((c) => c.title)).toEqual(['Volume One', 'Volume Two']);
      const v1 = tree.children[0];
      expect(v1.units.map((u) => u.id)).toEqual(['v1:warning', 'v1:christmas', 'v1:chosen']);
      expect(v1.units[1].tracks).toHaveLength(2);
      expect(v1.units[1].readings.map((r) => r.reader)).toEqual(['B', 'T']);
      expect(tree.units).toHaveLength(4);
    });
  });

  describe('download-tree: ticks', () => {
    it('a parent with mixed children is "some"; all ticked is "all"; none is "none"', () => {
      const v1 = tvot().children[0];
      expect(checkState(v1, new Set())).toBe('none');
      expect(checkState(v1, new Set(['v1:warning']))).toBe('some');
      expect(checkState(v1, new Set(['v1:warning', 'v1:christmas', 'v1:chosen']))).toBe('all');
    });
    it('the screen opens with what is on the phone or on its way ticked; a letter with one part saved is not', () => {
      const off = fakeStore({ 'v1/warning.mp3': ['saved', 3e6], 'v1/xmas-1.mp3': ['saved', 5e6], 'v2/one.mp3': ['queued', 7e6] });
      expect([...initialWanted(off, tvot().units)]).toEqual(['v1:warning', 'v1:warning@B', 'v2:one', 'v2:one@B']);
    });
    it('a unit on its way is not added again; unticked, it is removed (its saved parts freed, none counted twice)', () => {
      const off = fakeStore({ 'v1/xmas-1.mp3': ['saved', 5e6], 'v1/xmas-2.mp3': ['downloading', 6e6], 'v2/one.mp3': ['queued', 7e6] });
      const units = tvot().units;
      const kept = planOf(off, units, new Set(['v1:christmas', 'v2:one']));
      expect(kept.add).toHaveLength(0);
      const dropped = planOf(off, units, new Set());
      expect(dropped.remove.map((u) => u.id)).toEqual(['v1:christmas', 'v2:one']);
      expect(dropped.removeBytes).toBe(5e6);
    });
  });

  // dl-rework A (defects 2, 3, 6): a reading is a thing of its own; what is on the phone never depends on the voice.
  describe('download-tree: readings', () => {
    const tim = () => buildTvot({ collections, itemsOf: (col) => (col.volKey === 'empty' ? [] : items[col.volKey]), player, voice: 'T' });
    it('a letter saved in one voice is on the phone under any voice, and says which reader', () => {
      const off = fakeStore({ 'v1/xmas-1.mp3': ['saved', 5e6], 'v1/xmas-2.mp3': ['saved', 6e6] });
      const xmas = tim().units[1];
      expect(xmas.reader).toBe('T');
      expect(unitOnPhone(off, xmas)).toBe(true);
      expect(unitHeld(off, xmas)).toBe(true);
      expect(heldReaders(off, xmas)).toEqual(['B']);
      // Choosing Timothy adds nothing and removes nothing for it.
      const units = tim().units;
      const p = planOf(off, units, initialWanted(off, units), 'T');
      expect(p.add).toHaveLength(0);
      expect(p.remove).toHaveLength(0);
    });
  });

  describe('download-tree: the plan', () => {
    const off = fakeStore({
      'v1/warning.mp3': ['saved', 3e6], 'v1/xmas-1.mp3': ['saved', 5e6], 'v1/xmas-2.mp3': ['none', 6e6],
      'v1/chosen.mp3': ['saved', 10e6], 'v2/one.mp3': ['none', 7e6],
    });
    it('adds the ticked units not on the phone (only their missing parts cost bytes) and removes the unticked ones', () => {
      const units = tvot().units;
      const wanted = new Set(['v1:warning', 'v1:christmas', 'v2:one']);
      const p = planOf(off, units, wanted);
      expect(p.add.map((u) => u.id)).toEqual(['v1:christmas', 'v2:one']);
      expect(p.addBytes).toBe(13e6);
      expect(p.remove.map((u) => u.id)).toEqual(['v1:chosen']);
      expect(p.removeBytes).toBe(10e6);
    });
    it('room: removals free space first, the margin is kept, unknown free space never blocks', () => {
      expect(roomShort(1000, 900, 0, 200)).toBe(100);
      expect(roomShort(1000, 900, 100, 200)).toBe(0);
      expect(roomShort(-1, 9e9, 0, 200)).toBe(0);
    });
  });
});

describe('Remove all', () => {
  /** @type {any} */
  const G = globalThis;

  const spyOff = ({ available = true, native = false, items = [], total = 0, songs = [] } = {}) => {
    vi.spyOn(OfflineAudio, 'available').mockReturnValue(available);
    vi.spyOn(OfflineAudio, 'native').mockReturnValue(native);
    vi.spyOn(OfflineAudio, 'items').mockReturnValue(items);
    vi.spyOn(OfflineAudio, 'totalBytes').mockReturnValue(total);
    vi.spyOn(OfflineAudio, 'songItems').mockReturnValue(songs);
  };

  afterEach(() => { vi.restoreAllMocks(); delete G.SongKeep; delete G.caches; localStorage.clear(); });

  describe('clearDownloadedAudio', () => {
    it('the web: every recording goes, the stored bytes (Cache Storage) and the index and queue with them', async () => {
      spyOff({ items: [{ url: 'a' }], total: 1e6 });
      const remove = vi.spyOn(OfflineAudio, 'remove').mockImplementation(() => {});
      const del = vi.fn(async () => true);
      G.caches = { delete: del };
      localStorage.setItem(INDEX_KEY, '[]');
      localStorage.setItem(QUEUE_KEY, '{}');
      await clearDownloadedAudio();
      expect(remove).toHaveBeenCalledWith(['*']);
      expect(del).toHaveBeenCalledWith(OFFLINE_AUDIO_CACHE);
      expect(localStorage.getItem(INDEX_KEY)).toBeNull();
      expect(localStorage.getItem(QUEUE_KEY)).toBeNull();
    });

    it('the phone app: its store removes every file, recordings and kept songs ("*")', async () => {
      spyOff({ native: true });
      const remove = vi.spyOn(OfflineAudio, 'remove').mockImplementation(() => {});
      const del = vi.fn(async () => true);
      G.caches = { delete: del };
      await clearDownloadedAudio();
      expect(remove).toHaveBeenCalledWith(['*']);
      expect(del).not.toHaveBeenCalled();
    });
  });
});

describe('the library, whole or not', () => {
  /** A worker stand-in that answers each message type from a script. */
  function fakeWorker(answers) {
    const asked = [];
    return {
      asked,
      postMessage(msg, ports) {
        asked.push(msg.type);
        const a = answers[msg.type];
        const reply = typeof a === 'function' ? a() : a;
        if (reply !== undefined && ports && ports[0]) ports[0].postMessage(reply);
      },
    };
  }
  const status = (missing) => ({ type: 'OFFLINE_STATUS', total: 60, missing, complete: missing.length === 0 });

  beforeEach(() => { OfflineLibrary._reset(); localStorage.removeItem('vot-offline-told'); });
  afterEach(() => { OfflineLibrary._reset(); vi.useRealTimers(); delete /** @type {any} */ (navigator).onLine; });

  describe('OfflineLibrary.check', () => {
    it('incomplete library -> "incomplete" with the missing count', async () => {
      const w = fakeWorker({ CHECK_OFFLINE: status(['a', 'b', 'c']) });
      await OfflineLibrary.check(() => w, 1000);
      expect(OfflineLibrary.getState()).toEqual({ phase: 'incomplete', missing: 3 });
    });
    it('no answer -> "unknown" (nothing to show, never a false alarm)', async () => {
      await OfflineLibrary.check(() => fakeWorker({}), 50);
      expect(OfflineLibrary.getState().phase).toBe('unknown');
    });
  });

  describe('OfflineLibrary.retry', () => {
    it('asks REPAIR_OFFLINE and shows "fixed" only when the fresh read is complete, then settles', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      let repaired = false;
      const w = fakeWorker({
        CHECK_OFFLINE: status(['a', 'b']),
        REPAIR_OFFLINE: () => { repaired = true; return status([]); },
      });
      await OfflineLibrary.check(() => w, 1000);
      const p = OfflineLibrary.retry(1000);
      expect(OfflineLibrary.getState()).toEqual({ phase: 'retrying', missing: 2 });
      await p;
      expect(repaired).toBe(true);
      expect(w.asked).toEqual(['CHECK_OFFLINE', 'REPAIR_OFFLINE']);
      expect(OfflineLibrary.getState().phase).toBe('fixed');
      vi.advanceTimersByTime(FIXED_SHOW_MS + 1);
      expect(OfflineLibrary.getState().phase).toBe('complete');
    });
  });

  /* 12-23: the app fetches what is missing by itself. It speaks only when files stay away with the connection there. */
  describe('OfflineLibrary.fill', () => {
    it('while a recording he asked for is on its way the worker is told to hold, once a second, and no longer (12-24)', async () => {
      let coming = true;
      vi.stubGlobal('AudioPlayer', { needsLine: () => coming });
      let answer;
      const w = { asked: [], postMessage(msg, ports) { this.asked.push(msg.type); if (msg.type === 'CHECK_OFFLINE') ports[0].postMessage(status(['a'])); else if (ports) answer = () => ports[0].postMessage(status([])); } };
      await OfflineLibrary.check(() => w, 1000);
      vi.useFakeTimers();
      try {
        const filled = OfflineLibrary.fill();
        expect(w.asked).toEqual(['CHECK_OFFLINE', 'HOLD_OFFLINE', 'REPAIR_OFFLINE']);   // before the worker begins
        const holds = () => w.asked.filter((t) => t === 'HOLD_OFFLINE').length;
        vi.advanceTimersByTime(5000);
        expect(holds()).toBe(6);
        coming = false;
        vi.advanceTimersByTime(5000);
        expect(holds()).toBe(6);
        vi.useRealTimers();
        answer();
        expect(await filled).toBe('complete');
      } finally { vi.unstubAllGlobals(); }
    });
  });

  // Corbin 2027-01-01: a tab put in the back may be put to sleep any moment, and with the 9 s wait it held no Bible when he came back offline.
  it('a tab in the back fetches the library at once; he comes back to it in the middle: it is asked for again', async () => {
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const w = fakeWorker({ CHECK_OFFLINE: status(['a', 'b']) });   // ended by the browser before it could answer the repair
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({ active: w }) } });
    try {
      OfflineLibrary.start();
      await vi.waitFor(() => expect(w.asked).toEqual(['CHECK_OFFLINE', 'REPAIR_OFFLINE']), { timeout: 3000, interval: 5 });
      seen.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(w.asked).toEqual(['CHECK_OFFLINE', 'REPAIR_OFFLINE', 'REPAIR_OFFLINE']);
    } finally { seen.mockRestore(); delete /** @type {any} */ (navigator).serviceWorker; }
  });

  /* h1104-19: a library left incomplete by a dropped signal stayed incomplete when the signal came back: the banner
     (and the "still" banner's "Connect to the internet, then retry") waited for a tap. Now the page repairs it on its
     own when the browser says it is back online, quietly for a reader who dismissed the banner. */
  describe('OfflineLibrary repairs itself when the network returns', () => {
    it('incomplete, then online: the missing files are fetched without a tap', async () => {
      const w = fakeWorker({ CHECK_OFFLINE: status(['a', 'b']), REPAIR_OFFLINE: status([]) });
      await OfflineLibrary.check(() => w, 1000);
      expect(OfflineLibrary.getState().phase).toBe('incomplete');
      window.dispatchEvent(new Event('online'));
      // The repair's answer comes back over a MessageChannel: wait on the state, not on one tick (rel1: under a loaded
      // machine the port's message landed after a single setTimeout(0) and the test saw 'retrying').
      await vi.waitFor(() => expect(OfflineLibrary.getState().phase).toBe('complete'), { timeout: 3000, interval: 5 });
      expect(w.asked).toEqual(['CHECK_OFFLINE', 'REPAIR_OFFLINE']);
    });
  });
});

describe('the translations', () => {
  const OPTIONS = [
    { id: 'nkjv', label: 'NKJV' }, { id: 'web', label: 'WEB', mb: 4.59 }, { id: 'kjv', label: 'KJV', mb: 4.7 }, { id: 'rkjv', label: 'KJV-R', mb: 0.18, base: 'kjv' },
  ];

  /** A cache that holds `held` urls; a fetch through the "worker" adds the url unless `fail` names its code. */
  function stubWorld({ held = [], fail = [], controller = true } = {}) {
    const cached = new Set(held.map(editionUrl));
    const fetched = [];
    vi.stubGlobal('TRANSLATION_OPTIONS', OPTIONS);
    vi.stubGlobal('caches', { match: vi.fn(async (url) => (cached.has(url) ? {} : undefined)) });
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      fetched.push(url);
      const code = /bible-([a-z]+)\.js$/.exec(url)[1];
      if (fail.includes(code)) throw new TypeError('Failed to fetch');
      cached.add(url);
      return { ok: true, body: { cancel: vi.fn(async () => {}) } };
    }));
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: controller ? {} : null }, configurable: true });
    return { cached, fetched };
  }

  let swDescriptor;
  beforeEach(() => {
    swDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    OfflineEditions._reset();
  });
  afterEach(() => {
    tellShown();
    vi.unstubAllGlobals();
    if (swDescriptor) Object.defineProperty(navigator, 'serviceWorker', swDescriptor);
    else delete /** @type {any} */ (navigator).serviceWorker;
    OfflineEditions._reset();
  });

  describe('OfflineEditions.check', () => {
    it('reads the caches: some held -> partial with both lists', async () => {
      stubWorld({ held: ['kjv'] });
      expect(await OfflineEditions.check()).toBe('partial');
      expect(OfflineEditions.getState()).toMatchObject({ have: ['kjv'], missing: ['web', 'rkjv'] });
    });
  });

  describe('a translation the reader put away', () => {
    /** The worker's buckets: { name: [file, …] }. */
    function stubBuckets(buckets) {
      const held = Object.fromEntries(Object.entries(buckets).map(([name, files]) => [name, new Set(files)]));
      vi.stubGlobal('caches', {
        keys: async () => Object.keys(held),
        match: vi.fn(async (url) => (Object.values(held).some((b) => b.has(url)) ? {} : undefined)),
        open: async (name) => ({ match: async (url) => (held[name].has(url) ? {} : undefined), delete: async (url) => held[name].delete(url) }),
      });
      return () => Object.fromEntries(Object.entries(held).map(([name, files]) => [name, [...files]]));
    }
    const [WEB, KJV, RKJV] = ['web', 'kjv', 'rkjv'].map(editionUrl), OTHER = './dist/bundle-a-bible.js', STUDIES = './src/data/bible-studies.js';

    it('is not looked for, counted or downloaded; the row in Settings speaks of those in his list', async () => {
      const w = stubWorld({ held: ['web'] });
      tellShown(['nkjv', 'web', 'kjv'], 'nkjv');
      expect(editionCodes()).toEqual(['web', 'kjv']);
      await act(async () => { render(<OfflineEditionsRow translation="nkjv" />); });
      expect(screen.getByRole('status').textContent).toBe('1 of 2. The others download when you pick them.');
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Download all translations, 5 MB' })); });
      expect(screen.getByRole('status').textContent).toBe('All 2 open offline.');
      expect(w.fetched).toEqual([KJV]);
    });

    it('leaves the phone, from the worker’s old buckets too; what is in his list, what that is written over, and every other file stay', async () => {
      stubWorld();
      const held = stubBuckets({ 'vot-core-v1': [OTHER, WEB], 'vot-corpus-c1': [WEB, KJV], 'vot-corpus-c2': [OTHER, STUDIES, WEB, KJV, RKJV] });
      tellShown(['nkjv', 'rkjv'], 'nkjv');
      await OfflineEditions.tidy();
      expect(held()).toEqual({ 'vot-core-v1': [OTHER, WEB], 'vot-corpus-c1': [KJV], 'vot-corpus-c2': [OTHER, STUDIES, KJV, RKJV] });
      expect(OfflineEditions.getState()).toMatchObject({ phase: 'complete', have: ['rkjv'] });
      tellShown(['nkjv'], 'kjv');
      await OfflineEditions.tidy();
      expect(held()['vot-corpus-c2'], 'the one he reads stays, whatever he chose').toEqual([OTHER, STUDIES, KJV]);
      tellShown(['nkjv'], 'nkjv');
      await OfflineEditions.tidy(['kjv']);
      expect(held()['vot-corpus-c2'], 'one more he still needs').toEqual([OTHER, STUDIES, KJV]);
      await OfflineEditions.tidy();
      expect(held()['vot-corpus-c2']).toEqual([OTHER, STUDIES]);
    });

    /** The one bucket of stubWorld, to sweep in. */
    const bucketOf = (w) => Object.assign(globalThis.caches, {
      keys: async () => ['vot-corpus-c1'],
      open: async () => ({ match: async (url) => (w.cached.has(url) ? {} : undefined), delete: async (url) => w.cached.delete(url) }),
    });

    it('stays while the voice he picked reads it aloud; the KJV of the voice everyone begins with goes like any other', async () => {
      const swept = async (/** @type {any} */ settings) => {
        const w = stubWorld({ held: ['web', 'kjv'] });
        bucketOf(w);
        vi.stubGlobal('StateStore', { getState: () => 'loaded', get: () => ({ settings }) });
        tellShown(['nkjv']);
        await OfflineEditions.tidy();
        return [...w.cached];
      };
      expect(await swept({ bibleAudio: 'web-ebible' })).toEqual([WEB]);
      expect(await swept({ bibleAudio: 'brm-kjv' })).toEqual([]);
      expect(await swept({ bibleAudio: 'brm-kjv', touched: { bibleAudio: true } })).toEqual([KJV]);
      expect(await swept({ bibleAudio: 'off' })).toEqual([]);
    });

    describe('at each start', () => {
      const start = async (settings, state = 'loaded', was = settings?.shownTranslations) => {
        const w = stubWorld({ held: ['web', 'kjv'] });
        bucketOf(w);
        vi.stubGlobal('StateStore', { getState: () => state, get: () => ({ settings }) });
        tellShown(settings?.shownTranslations, settings?.translation);
        OfflineEditions.tidyAtStart(was);
        await new Promise((r) => setTimeout(r));
        return [...w.cached];
      };

      it('nothing goes on the word of a library that has all of them, or could not be read', async () => {
        expect(await start({ translation: 'nkjv' })).toEqual([WEB, KJV]);
        expect(await start({ shownTranslations: 'all', translation: 'nkjv' })).toEqual([WEB, KJV]);
        expect(await start({ shownTranslations: ['nkjv'], translation: 'nkjv' }, 'pending')).toEqual([WEB, KJV]);
        expect(await start(undefined)).toEqual([WEB, KJV]);
      });
    });
  });

  describe('OfflineEditions.downloadAll', () => {
    it('fetches only the missing editions, one at a time, and ends complete', async () => {
      const w = stubWorld({ held: ['kjv'] });
      expect(await OfflineEditions.downloadAll()).toBe('complete');
      expect(w.fetched).toEqual([editionUrl('web'), editionUrl('rkjv')]);
      expect(OfflineEditions.getState()).toMatchObject({ phase: 'complete', missing: [], done: 2, total: 2 });
    });

    it('a fetch that fails stops the run; the next run fetches only what is still missing', async () => {
      const w = stubWorld({ fail: ['kjv'] });
      expect(await OfflineEditions.downloadAll()).toBe('stopped');
      expect(OfflineEditions.getState()).toMatchObject({ have: ['web'], missing: ['kjv', 'rkjv'] });
      expect(w.fetched).toEqual([editionUrl('web'), editionUrl('kjv')]);
      w.fetched.length = 0;
      vi.mocked(globalThis.fetch).mockImplementation(async (url) => { w.fetched.push(url); w.cached.add(url); return /** @type {any} */ ({ ok: true }); });
      expect(await OfflineEditions.downloadAll()).toBe('complete');
      expect(w.fetched).toEqual([editionUrl('kjv'), editionUrl('rkjv')]);
    });

    // The worker hands a file on that a full store could not keep: the row sent its reader to look at his connection.
    it('no room for the next one: it says so, and not that the connection failed', async () => {
      stubWorld({ held: ['web'] });
      vi.mocked(globalThis.fetch).mockImplementation(async () => /** @type {any} */ ({ ok: true, headers: new Headers({ 'X-VOT-No-Room': '1' }) }));
      expect(await OfflineEditions.downloadAll()).toBe('stopped');
      await act(async () => { render(<OfflineEditionsRow translation="nkjv" />); });
      expect(screen.getByRole('status').textContent).toBe('1 of 3. Not enough room on this phone.');
    });
  });

  // U09.2 / s05.1: Home and Settings said "WEB" while the Bible showed NKJV (WEB picked offline, never downloaded).
  describe('the picked edition as the reader sees it', () => {
    afterEach(() => { delete /** @type {any} */ (window).BIBLE_WEB; });

    it('KJV-R is laid over the KJV: with its own small file here and the KJV’s not, the Bible shows NKJV and it says so', async () => {
      stubWorld({ held: ['rkjv'] });
      /** @type {any} */ (window).BIBLE_RKJV = {};
      try {
        await OfflineEditions.check();
        expect(editionShownLabel('rkjv')).toMatch(/KJV-R.*NKJV/);
        stubWorld({ held: ['rkjv', 'kjv'] });
        await OfflineEditions.check();
        expect(editionShownLabel('rkjv')).toBe('KJV-R');
      } finally { delete /** @type {any} */ (window).BIBLE_RKJV; }
    });
  });
});
