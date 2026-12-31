// @ts-nocheck
/* "Download the files" (songs-sort, Corbin 2026-11-28): real MP3s outside the app, from the publisher's ready-made zips
   (their sheet: screens/SongsPages.test.jsx) or one song by itself. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SongFiles, songFileName, unpackWords } from './song-files.js';
import { SongCatalog, adoptSongCatalog, _resetSongCatalogForTests } from './song-catalog.js';
import { SONG_FIXTURE } from './song-catalog.fixture.js';
import { OfflineAudio } from './offline-audio.js';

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
  it('Title - Maker.mp3, the maker only where credited', () => {
    expect(songFileName({ t: 'Come, Love Awaits You', cr: 'hmarie777' })).toBe('Come, Love Awaits You - hmarie777.mp3');
    expect(songFileName({ t: 'Born Again', cr: null })).toBe('Born Again.mp3');
  });

  it('takes out what no file system allows, and trailing dots', () => {
    expect(songFileName({ t: 'What? Is: "This" / That...', cr: 'a|b' })).toBe('What Is This That - a b.mp3');
    expect(songFileName({ t: '', cr: null })).toBe('Song.mp3');
  });
});

describe('what to do with a zip, on this device', () => {
  function as(ua, platform, touch = 0) {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua });
    Object.defineProperty(navigator, 'platform', { configurable: true, get: () => platform });
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => touch });
  }
  afterEach(() => { for (const k of ['userAgent', 'platform', 'maxTouchPoints']) Reflect.deleteProperty(navigator, k); });

  it('a phone opens it in Files; Windows extracts it; a Mac double-clicks', () => {
    as('Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/131 Mobile', 'Linux armv8l');
    expect(unpackWords()).toBe('Open it in your Files app to unpack the songs');
    as('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)', 'iPhone');
    expect(unpackWords()).toBe('Open it in your Files app to unpack the songs');
    as('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', 'MacIntel', 5);   // an iPad asks for the desktop site
    expect(unpackWords()).toBe('Open it in your Files app to unpack the songs');
    as('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131', 'Win32');
    expect(unpackWords()).toBe('Right-click it and choose Extract All to unpack the songs');
    as('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131', 'MacIntel');
    expect(unpackWords()).toBe('Double-click it to unpack the songs');
  });

  it('the Android app is a phone', () => {
    as('Mozilla/5.0 (X11; Linux x86_64) wv', 'Linux x86_64');
    vi.spyOn(OfflineAudio, 'native').mockReturnValue(true);
    expect(unpackWords()).toBe('Open it in your Files app to unpack the songs');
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

  it('a set over 1 GB comes in parts, in order, totals on top; one bad part refuses the set', () => {
    const p = [{ u: 'https://example.org/i-1.zip', b: 900, n: 300 }, { u: 'https://example.org/i-2.zip', b: 800, n: 280 }];
    adoptSongCatalog(catalogWith({
      inspired: { b: 1700, n: 580, at: '2026-11-28', p },
      originals: { b: 1700, n: 580, at: '2026-11-28', p: [p[0], { u: 'http://example.org/o-2.zip', b: 800, n: 280 }] },
    }));
    expect(SongCatalog.zipOf('inspired')).toEqual({ u: '', b: 1700, n: 580, at: '2026-11-28', p });
    expect(SongCatalog.zipOf('originals')).toBeNull();
  });

  it('a catalog with no zips has none', () => {
    adoptSongCatalog(SONG_FIXTURE);
    expect(SongCatalog.zipOf('words')).toBeNull();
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

  it('on the app\'s own origin a song is a link with its name: the browser saves it, nothing fetched into the page', async () => {
    adoptSongCatalog(SONG_FIXTURE);
    const song = SongCatalog.songs().find((s) => s.cr);
    SongFiles._resetForTests('https://votreader.github.io');
    globalThis.fetch = vi.fn();
    await SongFiles.downloadOne(song);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(saved).toEqual([{ href: SongCatalog.songAssetUrl(song), name: song.t + ' - ' + song.cr + '.mp3' }]);
  });

  it('a failed fetch says failed and saves nothing; the Android app is not offered it', async () => {
    adoptSongCatalog(SONG_FIXTURE);
    const song = SongCatalog.songs()[0];
    globalThis.fetch = vi.fn(async () => new Response('', { status: 404 }));
    await SongFiles.downloadOne(song);
    expect(SongFiles.stateOfOne(song.id)).toBe('failed');
    expect(saved).toEqual([]);
    vi.spyOn(OfflineAudio, 'native').mockReturnValue(true);
    globalThis.fetch = vi.fn();
    SongFiles._resetForTests();
    await SongFiles.downloadOne(song);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});

describe('the edges: a device that cannot, junk remembered, stops', () => {
  it('names fall back and long names are cut to fit', () => {
    expect(songFileName(null)).toBe('Song.mp3');
    const long = songFileName({ t: 'x'.repeat(200), cr: 'y'.repeat(100) });
    expect(long.length).toBeLessThanOrEqual(144);
    expect(long.endsWith('.mp3')).toBe(true);
  });

  it('unpack words with a blank agent, and the platform from userAgentData', () => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => '' });
    Object.defineProperty(navigator, 'platform', { configurable: true, get: () => '' });
    try {
      expect(unpackWords(true)).toBe('Double-click each to unpack the songs');
      Object.defineProperty(navigator, 'userAgentData', { configurable: true, get: () => ({ platform: 'Windows' }) });
      expect(unpackWords()).toBe('Right-click it and choose Extract All to unpack the songs');
    } finally {
      for (const k of ['userAgent', 'platform', 'userAgentData']) Reflect.deleteProperty(navigator, k);
    }
  });

  it('no fetch on this device: nothing is offered, zip or not', async () => {
    adoptSongCatalog(catalogWith({ words: ZIP }));
    globalThis.fetch = undefined;
    expect(SongFiles.availability()).toBe('none');
    await SongFiles.downloadOne({ id: 's1', t: 'One', sh: 1 });
    expect(saved).toEqual([]);
    expect(SongFiles.stateOfOne('s1')).toBe('');
  });

  it('one song: nothing, no id, no asset, and a second tap while saving all do nothing new', async () => {
    adoptSongCatalog(SONG_FIXTURE);
    await SongFiles.downloadOne(null);
    await SongFiles.downloadOne({ t: 'No id' });
    await SongFiles.downloadOne({ id: 'no-asset', t: 'No asset' });
    expect(SongFiles.stateOfOne('no-asset')).toBe('failed');

    const song = SongCatalog.songs()[0];
    let land;
    globalThis.fetch = vi.fn(() => new Promise((r) => { land = r; }));
    const run = SongFiles.downloadOne(song);
    expect(SongFiles.stateOfOne(song.id)).toBe('saving');
    await SongFiles.downloadOne(song);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    land(new Response(new Uint8Array(8), { status: 200 }));
    await run;
    expect(SongFiles.stateOfOne(song.id)).toBe('saved');
  });

  it('download everything: junk files, all started, Stop in the gap, Stop with nothing running', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
    try {
      SongFiles.downloadFile(null);
      SongFiles.downloadFile({ id: 'x' });
      expect(saved).toEqual([]);
      SongFiles.stopAll();
      await SongFiles.downloadAll([]);
      const files = [
        { id: 'a#1', u: 'https://example.org/a.zip' },
        { id: 'b#1', u: 'https://example.org/b.zip' },
        { id: 'c#1', u: 'https://example.org/c.zip' },
      ];
      const run = SongFiles.downloadAll(files);
      await SongFiles.downloadAll(files);   // already running
      expect(saved.map((s) => s.href)).toEqual(['https://example.org/a.zip']);
      SongFiles.stopAll();
      await vi.runAllTimersAsync();
      await run;
      expect(saved.length).toBe(1);
      expect(SongFiles.allState().busy).toBe(false);
      // The one handed over is not handed over again; the rest still can be.
      const again = SongFiles.downloadAll(files.slice(0, 1));
      await vi.runAllTimersAsync();
      await again;
      expect(saved.length).toBe(1);
    } finally { vi.useRealTimers(); }
  });

  it('waiting for Wi-Fi: cellular waits, the change to Wi-Fi starts the files', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
    const conn = new EventTarget();
    conn.type = 'cellular';
    Object.defineProperty(navigator, 'connection', { configurable: true, get: () => conn });
    try {
      const files = [{ id: 'a#1', u: 'https://example.org/a.zip' }];
      SongFiles.waitForWifi(files);
      expect(SongFiles.allState().waiting).toBe(true);
      conn.dispatchEvent(new Event('change'));
      await vi.advanceTimersByTimeAsync(0);
      expect(saved).toEqual([]);
      conn.type = 'wifi';
      conn.dispatchEvent(new Event('change'));
      await vi.advanceTimersByTimeAsync(2000);
      expect(saved.map((s) => s.href)).toEqual(['https://example.org/a.zip']);
      expect(SongFiles.allState().waiting).toBe(false);
    } finally {
      Reflect.deleteProperty(navigator, 'connection');
      vi.useRealTimers();
    }
  });

  it('waiting for Wi-Fi on a browser with no connection object still polls, and stopWaiting ends it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
    try {
      SongFiles.waitForWifi([{ id: 'a#1', u: 'https://example.org/a.zip' }]);
      expect(SongFiles.allState().waiting).toBe(true);
      SongFiles.stopWaiting();
      expect(SongFiles.allState().waiting).toBe(false);
      await vi.advanceTimersByTimeAsync(60000);
      expect(saved).toEqual([]);
    } finally { vi.useRealTimers(); }
  });
});
