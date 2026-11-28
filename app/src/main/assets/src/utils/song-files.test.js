// @ts-nocheck
/* "Download the files" (songs-sort, Corbin 2026-11-28): real MP3s outside the app, named, in playlist order, from the
   publisher's ready-made zip where there is one, else streamed into a folder or one song at a time; resumable. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SongFiles, songFileName, setFileName, unpackWords } from './song-files.js';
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
  delete window.showDirectoryPicker;
});
afterEach(() => { vi.restoreAllMocks(); globalThis.fetch = realFetch; delete window.showDirectoryPicker; });

describe('file names', () => {
  it('Title - Maker.mp3, the maker only where credited; numbered in a playlist', () => {
    expect(songFileName({ t: 'Come, Love Awaits You', cr: 'hmarie777' })).toBe('Come, Love Awaits You - hmarie777.mp3');
    expect(songFileName({ t: 'Born Again', cr: null })).toBe('Born Again.mp3');
    expect(songFileName({ t: 'Born Again', cr: null }, 7, 2)).toBe('07 Born Again.mp3');
    expect(songFileName({ t: 'Born Again', cr: null }, 7, 3)).toBe('007 Born Again.mp3');
  });

  it('takes out what no file system allows, and trailing dots', () => {
    expect(songFileName({ t: 'What? Is: "This" / That...', cr: 'a|b' })).toBe('What Is This That - a b.mp3');
    expect(songFileName({ t: '', cr: null })).toBe('Song.mp3');
    expect(setFileName('The Letters’ words, sung')).toBe('The Letters’ words, sung');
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

describe('the way a playlist downloads here', () => {
  it('the zip where there is one; else a folder where the browser can pick one; else one at a time', () => {
    adoptSongCatalog(catalogWith({ words: ZIP }));
    expect(SongFiles.wayFor('words')).toBe('zip');
    expect(SongFiles.wayFor('spoken')).toBe('files');
    window.showDirectoryPicker = vi.fn();
    expect(SongFiles.wayFor('spoken')).toBe('folder');
  });

  it('the Android app: the zip (its link opens the phone\'s browser), nothing where there is no zip', () => {
    adoptSongCatalog(catalogWith({ words: ZIP }));
    vi.spyOn(OfflineAudio, 'native').mockReturnValue(true);
    expect(SongFiles.availability()).toBe('native');
    expect(SongFiles.wayFor('words')).toBe('zip');
    expect(SongFiles.wayFor('spoken')).toBe('');
  });

  it('a set in parts: each part\'s link, in order', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      const p = [{ u: 'https://example.org/i-1.zip', b: 900, n: 300 }, { u: 'https://example.org/i-2.zip', b: 800, n: 280 }];
      adoptSongCatalog(catalogWith({ inspired: { b: 1700, n: 580, at: '2026-11-28', p } }));
      const run = SongFiles.downloadSet('inspired', 'Inspired by the Letters', []);
      await vi.runAllTimersAsync();
      await run;
      expect(saved).toEqual([{ href: p[0].u, name: '' }, { href: p[1].u, name: '' }]);
    } finally { vi.useRealTimers(); }
  });

  it('a zip is a plain link: nothing fetched into the page', async () => {
    adoptSongCatalog(catalogWith({ words: ZIP }));
    globalThis.fetch = vi.fn();
    await SongFiles.downloadSet('words', 'The Letters’ words, sung', SongCatalog.songs().slice(0, 2));
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(saved).toEqual([{ href: ZIP.u, name: '' }]);
    expect(SongFiles.progressOf('words', []).cur.end).toBe('started');
  });
});

describe('one song at a time (no zip, no folder picker)', () => {
  it('saves each song numbered in order, then the playlist file; stops on a dropped signal and goes on from there', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      adoptSongCatalog(SONG_FIXTURE);
      const songs = SongCatalog.songs().slice(0, 3);
      let calls = 0;
      globalThis.fetch = vi.fn(async () => {
        calls++;
        if (calls === 2) throw new TypeError('Failed to fetch');
        return new Response(new Uint8Array(8), { status: 200 });
      });
      const first = SongFiles.downloadSet('spoken', 'Spoken word', songs);
      await vi.runAllTimersAsync();
      await first;
      const p1 = SongFiles.progressOf('spoken', songs.map((s) => s.id)).cur;
      expect(p1).toMatchObject({ end: 'stopped', done: 1, total: 3, busy: false });
      expect(saved.map((s) => s.name)).toEqual([songFileName(songs[0], 1)]);

      SongFiles._resetForTests();   // a new visit: what was saved is remembered on this device
      expect(SongFiles.progressOf('spoken', songs.map((s) => s.id)).before).toBe(1);
      const urls = [];
      globalThis.fetch = vi.fn(async (u) => { urls.push(u); return new Response(new Uint8Array(8), { status: 200 }); });
      const again = SongFiles.downloadSet('spoken', 'Spoken word', songs);
      await vi.runAllTimersAsync();
      await again;
      expect(urls).toEqual([SongCatalog.songAssetUrl(songs[1]), SongCatalog.songAssetUrl(songs[2])]);
      expect(saved.map((s) => s.name)).toEqual([songFileName(songs[0], 1), songFileName(songs[1], 2), songFileName(songs[2], 3), 'Spoken word.m3u']);
      expect(SongFiles.progressOf('spoken', []).cur).toMatchObject({ end: 'done', done: 3 });
      // All saved: the next download is a fresh one.
      SongFiles._resetForTests();
      expect(SongFiles.progressOf('spoken', songs.map((s) => s.id)).before).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it('Stop ends it after the song on its way', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      adoptSongCatalog(SONG_FIXTURE);
      const songs = SongCatalog.songs().slice(0, 3);
      globalThis.fetch = vi.fn(async () => { SongFiles.cancel('spoken'); return new Response(new Uint8Array(8), { status: 200 }); });
      const run = SongFiles.downloadSet('spoken', 'Spoken word', songs);
      await vi.runAllTimersAsync();
      await run;
      expect(SongFiles.progressOf('spoken', []).cur).toMatchObject({ end: 'stopped', done: 1 });
      expect(saved.length).toBe(1);
    } finally { vi.useRealTimers(); }
  });
});

describe('into a folder the person picks', () => {
  function fakeDir() {
    const files = new Map();
    const sub = {
      files,
      async getFileHandle(name) {
        return {
          async getFile() { return { size: files.has(name) ? files.get(name).length : 0 }; },
          async createWritable() {
            const parts = [];
            const done = () => files.set(name, { length: parts.reduce((n, p) => n + (typeof p === 'number' ? p : p.length), 0), parts });
            // A FileSystemWritableFileStream: a WritableStream (pipeTo closes it) with write() and close() of its own.
            const ws = new WritableStream({ write(c) { parts.push(typeof c === 'string' ? c : c.length); }, close: done });
            ws.write = async (c) => { parts.push(typeof c === 'string' ? c : c.length); };
            ws.close = async () => { done(); };
            return ws;
          },
        };
      },
    };
    return { name: 'Music', sub, async getDirectoryHandle(n) { sub.name = n; return sub; } };
  }

  it('streams each song into a folder named for the playlist, skips one already there whole, writes the playlist file', async () => {
    adoptSongCatalog(SONG_FIXTURE);
    const songs = SongCatalog.songs().slice(0, 2).map((s) => ({ ...s, b: 8 }));
    const root = fakeDir();
    root.sub.files.set(songFileName(songs[0], 1), { length: 8 });
    window.showDirectoryPicker = vi.fn(async () => root);
    const urls = [];
    globalThis.fetch = vi.fn(async (u) => { urls.push(u); return new Response(new Uint8Array(8), { status: 200 }); });
    await SongFiles.downloadSet('spoken', 'Spoken word', songs);
    expect(urls).toEqual([SongCatalog.songAssetUrl(songs[1])]);
    expect(root.sub.name).toBe('Spoken word');
    expect([...root.sub.files.keys()].sort()).toEqual([songFileName(songs[0], 1), songFileName(songs[1], 2), 'Spoken word.m3u'].sort());
    expect(SongFiles.progressOf('spoken', []).cur).toMatchObject({ end: 'done', done: 2, where: 'Music/Spoken word' });
    expect(saved).toEqual([]);   // nothing went through a Blob download
  });

  it('closing the picker starts nothing', async () => {
    adoptSongCatalog(SONG_FIXTURE);
    window.showDirectoryPicker = vi.fn(async () => { throw new DOMException('aborted', 'AbortError'); });
    globalThis.fetch = vi.fn();
    await SongFiles.downloadSet('spoken', 'Spoken word', SongCatalog.songs().slice(0, 2));
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(SongFiles.progressOf('spoken', []).cur).toBeNull();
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
