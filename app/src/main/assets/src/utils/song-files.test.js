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
