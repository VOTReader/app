// @ts-nocheck -- classic-global screen contract is isolated here.
/* Download everything (fix-ui-a download-all, Corbin 2026-11-29: "There's no way to download a playlist of
   EVERYTHING, already sorted?"): one row on the Songs landing; its sheet lists every sorted shelf's ready-made
   files with their songs and size from the catalog, says each unpacks to its own folder, hands them all to the
   browser in turn from one gold button, lets each file be fetched alone, and on mobile data waits for Wi-Fi first.
   The harness is AudioSongsScreen.files.test.jsx's. */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within, act } from '@testing-library/react';

const { player } = vi.hoisted(() => ({
  player: {
    subscribe: () => () => {}, getVersion: () => 0,
    getState: () => ({ queue: [], qi: 0, status: 'idle', time: 0, duration: 0 }),
    toggle: vi.fn(), playSongs: vi.fn(() => true), playLetter: vi.fn(),
  },
}));
vi.mock('../../utils/audio-player.js', () => ({ AudioPlayer: player }));
const { shareSpy } = vi.hoisted(() => ({ shareSpy: vi.fn(async () => 'copied-instead') }));
vi.mock('../../utils/copy-share.js', async (orig) => ({ ...(await orig()), shareText: shareSpy }));

import { AudioSongsScreen } from './AudioSongsScreen.jsx';
import * as Shelf from '../components/AudioShelf.jsx';
import * as Parts from '../components/SongParts.jsx';
import * as KeepParts from '../components/SongKeepParts.jsx';
import { SongKeep, formatSongBytes } from '../../utils/song-keep.js';
import { SongCatalog, adoptSongCatalog, _resetSongCatalogForTests } from '../../utils/song-catalog.js';
import { SONG_FIXTURE } from '../../utils/song-catalog.fixture.js';
import { NetStatus } from '../../utils/net-status.js';
import { utilityNav } from '../components/RootNav.jsx';
import { SongFiles, unpackWords } from '../../utils/song-files.js';

let store;
let library;
const realFetch = globalThis.fetch;
let hrefs = [];

function fakeStore(ids = []) {
  const map = new Map(ids.map((id) => [id, { id, blob: new Blob([new Uint8Array(4)]), bytes: 3000000, sha256: '', keptAt: 1 }]));
  return {
    map,
    all: vi.fn(async () => [...map.values()]),
    get: vi.fn(async (id) => map.get(id) || null),
    put: vi.fn(async (rec) => { map.set(rec.id, rec); }),
    delete: vi.fn(async (id) => { map.delete(id); }),
  };
}

async function install({ kept = [] } = {}) {
  globalThis.ScreenLayout = ({ children, utility }) => <main>{utility ? <nav>{utilityNav(utility)}</nav> : null}{children}</main>;
  globalThis.LibraryNav = ({ backLabel }) => <nav>{backLabel}</nav>;
  globalThis.useModalRegistry = () => {};
  globalThis.useFocusTrap = () => null;
  Object.assign(globalThis, Shelf, Parts, KeepParts, { SongKeep, formatSongBytes });
  globalThis.AudioPlayer = player;
  globalThis.SongCatalog = SongCatalog;
  globalThis.COL_BY_KEY = new Map([['wtlb1', { label: 'Words to Live By, Part One', volKey: 'wtlb1' }], ['one', { label: 'Volume One', volKey: 'one' }]]);
  globalThis.colLetterArr = () => [];
  if (!globalThis.indexedDB) globalThis.indexedDB = {};
  store = fakeStore(kept);
  globalThis.OfflineSongsStore = store;
  library = {
    subscribe: () => () => {}, getVersion: () => 0,
    songSaved: () => [], songRecent: () => [], saved: () => [], recent: () => [],
    kept: kept.slice(),
    songKept() { return this.kept.slice(); },
    setSongsKept: vi.fn(function (ids, on) { const rest = this.kept.filter((x) => ids.indexOf(x) < 0); this.kept = on ? ids.concat(rest) : rest; }),
    sets: [],
    songSets() { return this.sets.map((x) => ({ ...x })); },
    setSongSet: vi.fn(function (k, o) { this.sets = [{ k, all: !!o.all, grow: !!o.grow, at: 1 }].concat(this.sets.filter((x) => x.k !== k)); return true; }),
    removeSongSet: vi.fn(function (k) { this.sets = this.sets.filter((x) => x.k !== k); return true; }),
  };
  globalThis.AudioLibraryStore = library;
  SongKeep._reset();
  await SongKeep.ready();
}

function renderScreen(route, onPush = vi.fn()) {
  render(<AudioSongsScreen route={route} onPush={onPush} onReplaceTop={vi.fn()} onBack={vi.fn()} rootBackLabel="Home"
    onSearch={() => {}} onHistory={() => {}} onSettings={() => {}} theme="dark" onThemeChange={() => {}} />);
  return onPush;
}


/** The app fixture with the catalog's sort fields, as catalog 2026-11-27.2157.2 on publishes them. */
const BS = { aaaaaaaaaaa1: 'letter-words', aaaaaaaaaaa2: 'letter-inspired', bbbbbbbbbbb1: 'inspired', ccccccccccc1: 'unsorted', ccccccccccc2: 'letter-words' };
const SORTED = {
  ...SONG_FIXTURE, version: 'sorted.1',
  songs: SONG_FIXTURE.songs.map((s) => ({ ...s, bs: BS[s.id] || 'original', dv: s.dl === 'spoken' ? 'spoken-music' : 'sung', cr: s.id === 'ccccccccccc2' ? 'Sky' : s.cr })),
};

const WORDS = { u: 'https://example.org/words.zip', b: 937000000, n: 2, at: '2026-11-28' };
const INSPIRED = { b: 2706000000, n: 1, at: '2026-11-28', p: [{ u: 'https://example.org/insp-1.zip', b: 1500000000, n: 1 }, { u: 'https://example.org/insp-2.zip', b: 1206000000, n: 0 }] };
const withZips = (zips = { words: WORDS, inspired: INSPIRED }) => adoptSongCatalog({ ...SORTED, zips });
const btn = (head, bytes) => head + '\u00a0· ' + formatSongBytes(bytes).replace(' ', '\u00a0');
const TOTAL = WORDS.b + INSPIRED.b;

/** navigator.connection as Chrome on Android keeps it: a type, and 'change' when it moves. */
function fakeConnection(type) {
  const c = new EventTarget();
  c.type = type;
  c.move = (next) => { c.type = next; c.dispatchEvent(new Event('change')); };
  return c;
}

beforeEach(() => {
  _resetSongCatalogForTests(); adoptSongCatalog(SORTED); NetStatus._reset?.(); SongFiles._resetForTests(); delete window.showDirectoryPicker;
  hrefs = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { hrefs.push(this.href); });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); globalThis.fetch = realFetch; delete navigator.connection; });

function openSheet() {
  fireEvent.click(screen.getByRole('button', { name: /^Download everything/ }));
  return screen.getByRole('dialog', { name: 'Download everything' });
}

describe('Download everything', () => {
  it('the landing row says how many playlists, files and how big, from the catalog', async () => {
    withZips();
    await install();
    renderScreen([{ k: 'hub' }]);
    const row = screen.getByRole('button', { name: /^Download everything/ });
    expect(row.textContent).toContain('All 2 playlists\u00a0· 3 files\u00a0· ' + formatSongBytes(TOTAL).replace(' ', '\u00a0'));
  });

  it('no ready-made file anywhere: no row', async () => {
    await install();
    renderScreen([{ k: 'hub' }]);
    expect(screen.queryByRole('button', { name: /^Download everything/ })).toBeNull();
  });

  it('the sheet: songs and size, one folder per playlist, the songs not in the files, each file a row', async () => {
    withZips();
    await install();
    renderScreen([{ k: 'hub' }]);
    const sheet = openSheet();
    expect(within(sheet).getByText('All 2 playlists, sorted')).toBeTruthy();
    expect(within(sheet).getByText(Parts.songCountLabel(3) + ' · ' + formatSongBytes(TOTAL) + ' · MP3')).toBeTruthy();
    expect(within(sheet).getByText('In 3 zip files. Each unpacks to its own folder, named for its playlist, with its playlist file; a playlist in parts unpacks into one folder')).toBeTruthy();
    expect(within(sheet).getByText(unpackWords(true))).toBeTruthy();
    const unsorted = SongCatalog.songsForKey('unsorted', true).length;
    expect(unsorted).toBeGreaterThan(0);
    expect(within(sheet).getByText(/not sorted yet/).textContent).toMatch(/not in these files/);
    expect(within(sheet).getByText(/If your browser asks to download several files, tap Allow/)).toBeTruthy();
    const list = within(sheet).getByRole('group', { name: 'The files' });
    const rows = within(list).getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(rows).toEqual(['Download The Letters, sung', 'Download Inspired by the Letters, part 1 of 2', 'Download Inspired by the Letters, part 2 of 2']);
    expect(within(sheet).getByRole('button', { name: btn('Download all 3', TOTAL) })).toBeTruthy();
  });

  it('the gold button hands every file to the browser in turn, through the shelf zip links, and shows how far', async () => {
    withZips();
    await install();
    renderScreen([{ k: 'hub' }]);
    vi.useFakeTimers();
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: btn('Download all 3', TOTAL) }));
    expect(hrefs).toEqual(['https://example.org/words.zip']);
    // Part way: the sheet stays open and says which file is on its way.
    expect(within(sheet).getByRole('status').textContent).toBe('Sending file 1 of 3 to your browser…');
    expect(within(sheet).getByRole('button', { name: 'Download The Letters, sung, started' })).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(within(sheet).getByRole('status').textContent).toBe('Sending file 2 of 3 to your browser…');
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(hrefs).toEqual(['https://example.org/words.zip', 'https://example.org/insp-1.zip', 'https://example.org/insp-2.zip']);
    expect(within(sheet).getByRole('status').textContent).toMatch(/^All 3 files started\./);
    expect(within(sheet).getByRole('button', { name: 'Done' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Download everything/ }).textContent).toContain('All 3 files started');
  });

  it('Stop ends the run after the file on its way', async () => {
    withZips();
    await install();
    renderScreen([{ k: 'hub' }]);
    vi.useFakeTimers();
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: btn('Download all 3', TOTAL) }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Stop' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(hrefs).toEqual(['https://example.org/words.zip']);
    expect(within(sheet).getByRole('button', { name: btn('Download the other 2', INSPIRED.b) })).toBeTruthy();
  });

  it('a file tapped by itself goes alone, and the gold button then takes the others', async () => {
    withZips();
    await install();
    renderScreen([{ k: 'hub' }]);
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Download Inspired by the Letters, part 2 of 2' }));
    expect(hrefs).toEqual(['https://example.org/insp-2.zip']);
    expect(within(sheet).getByText('1 of 3 files started.')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: btn('Download the other 2', WORDS.b + INSPIRED.p[0].b) })).toBeTruthy();
  });

  it('on mobile data: Wait for Wi-Fi is the gold button, Download now the plain one with its size; waiting starts on Wi-Fi', async () => {
    const c = fakeConnection('cellular');
    Object.defineProperty(navigator, 'connection', { value: c, configurable: true, writable: true });
    withZips();
    await install();
    renderScreen([{ k: 'hub' }]);
    vi.useFakeTimers();
    let sheet = openSheet();
    const wait = within(sheet).getByRole('button', { name: 'Wait for Wi-Fi' });
    const now = within(sheet).getByRole('button', { name: btn('Download\u00a0now', TOTAL) });
    expect(wait.className).toMatch(/is-primary/);
    expect(now.className).not.toMatch(/is-primary/);
    fireEvent.click(wait);
    expect(hrefs).toEqual([]);
    expect(within(sheet).getByRole('status').textContent).toMatch(/^Waiting for Wi-Fi\. Leave the app open/);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep waiting' }));
    expect(screen.getByRole('button', { name: /^Download everything/ }).textContent).toContain('Waiting for Wi-Fi');
    await act(async () => { c.move('wifi'); await vi.advanceTimersByTimeAsync(2400); });
    expect(hrefs.length).toBe(3);
  });
});