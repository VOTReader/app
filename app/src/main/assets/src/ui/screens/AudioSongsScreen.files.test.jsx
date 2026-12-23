// @ts-nocheck -- classic-global screen contract is isolated here.
/* "Download the files" beside Keep (songs-sort, Corbin 2026-11-28): a playlist's line and sheet say how many, how big
   and where the files go, tell keeping in the app apart from the files, and use the ready-made zip where there is one;
   a song page downloads its MP3 by its real name. The harness is slice 2's (AudioSongsScreen.slice2.test.jsx). */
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
import { OfflineAudio } from '../../utils/offline-audio.js';

let store;
let library;
const realFetch = globalThis.fetch;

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
const ids = (list) => list.map((s) => s.id);
const leads = (key, one = true) => SongCatalog.songsForKey(key, one);

const ZIP = { u: 'https://github.com/VOTReader/songs/releases/download/sets/VOTReader-Letters-words-sung.zip', b: 212000000, n: 1, at: '2026-11-28' };
const size = (songs) => formatSongBytes(songs.reduce((n, s) => n + s.b, 0));
// the sheet's Download button: its dot holds to the word before it and the size keeps its unit (no-break spaces)
const dlName = (head, bytesText) => head + '\u00a0· ' + bytesText.replace(' ', '\u00a0');

beforeEach(() => { _resetSongCatalogForTests(); adoptSongCatalog(SORTED); NetStatus._reset?.(); SongFiles._resetForTests(); delete window.showDirectoryPicker; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); globalThis.fetch = realFetch; });

describe('a playlist\'s Download the files', () => {
  it('no ready-made zip: count and size first, one song at a time to Downloads, the songs Play all plays in its order', async () => {
    await install();
    const spy = vi.spyOn(SongFiles, 'downloadSet').mockResolvedValue(undefined);
    renderScreen([{ k: 'list', v: 'set:words' }]);
    const songs = leads('words');
    fireEvent.click(screen.getByRole('button', { name: 'Download the MP3 files' }));
    const sheet = screen.getByRole('dialog', { name: 'Download the MP3 files' });
    expect(within(sheet).getByText(Parts.songCountLabel(songs.length) + ' · ' + size(songs) + ' · MP3')).toBeTruthy();
    expect(within(sheet).getByText('Goes to your Downloads folder, one song at a time')).toBeTruthy();
    expect(within(sheet).getByText('They play in any music player, and you can share them')).toBeTruthy();
    expect(within(sheet).getByText('If your browser asks to download several files, tap Allow.')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: dlName('Download ' + Parts.songCountLabel(songs.length), size(songs)) }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0].slice(0, 2)).toEqual(['words', 'The Letters, sung']);
    // The files are the songs Play all plays, in the order it plays them.
    fireEvent.click(screen.getByRole('button', { name: 'Play all' }));
    expect(ids(spy.mock.calls[0][2])).toEqual(player.playSongs.mock.calls.at(-1)[0].ids);
  });

  it('where the browser can pick a folder, it asks for one', async () => {
    window.showDirectoryPicker = vi.fn();
    await install();
    renderScreen([{ k: 'list', v: 'set:words' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Download the MP3 files' }));
    const sheet = screen.getByRole('dialog', { name: 'Download the MP3 files' });
    expect(within(sheet).getByText('Goes to a folder you choose')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Choose a folder' })).toBeTruthy();
  });

  it('a ready-made zip: its own count and size, one zip file; in parts it says how many files', async () => {
    adoptSongCatalog({ ...SORTED, zips: { words: ZIP, inspired: { b: 1500000000, n: 1, at: '2026-11-28', p: [{ u: 'https://example.org/s-1.zip', b: 900000000, n: 1 }, { u: 'https://example.org/s-2.zip', b: 600000000, n: 0 }] } } });
    await install();
    renderScreen([{ k: 'list', v: 'set:words' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Download the MP3 files' }));
    let sheet = screen.getByRole('dialog', { name: 'Download the MP3 files' });
    expect(within(sheet).getByText('One zip file, the songs numbered in order, with a playlist file')).toBeTruthy();
    expect(within(sheet).getByText('Goes to your Downloads folder')).toBeTruthy();
    expect(within(sheet).getByText(unpackWords())).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: dlName('Download', formatSongBytes(ZIP.b)) })).toBeTruthy();
    cleanup();
    renderScreen([{ k: 'list', v: 'set:inspired' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Download the MP3 files' }));
    sheet = screen.getByRole('dialog', { name: 'Download the MP3 files' });
    expect(within(sheet).getByText('In 2 zip files, the songs numbered in order, with a playlist file')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: dlName('Download 2 files', formatSongBytes(1500000000)) })).toBeTruthy();
  });

  it('the Download button never starts a line with its dot or splits the size (360 px: "Download" / "· 937 MB")', async () => {
    adoptSongCatalog({ ...SORTED, zips: { words: ZIP } });
    await install();
    renderScreen([{ k: 'list', v: 'set:words' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Download the MP3 files' }));
    const sheet = screen.getByRole('dialog', { name: 'Download the MP3 files' });
    const btn = within(sheet).getByRole('button', { name: dlName('Download', formatSongBytes(ZIP.b)) });
    // the dot is held to the word before it (no-break space, as answers-browse's SEP), so a wrap falls after it,
    // and the size's number and unit stay together
    expect(btn.textContent).toBe('Download · ' + formatSongBytes(ZIP.b).replace(' ', ' '));
  });

  it('a zip older than the set says how many newer songs play here', async () => {
    const songs = leads('words');
    if (songs.length < 2) return;
    adoptSongCatalog({ ...SORTED, zips: { words: { ...ZIP, n: songs.length - 1 } } });
    await install();
    renderScreen([{ k: 'list', v: 'set:words' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Download the MP3 files' }));
    expect(screen.getByText('The file has ' + (songs.length - 1) + (songs.length === 2 ? ' song' : ' songs') + '. 1 newer song is added within a week.')).toBeTruthy();
  });

  it('a hybrid sits on one shelf, Partly the Word, so About a Letter\'s file holds every song that shelf shows', async () => {
    // ccccccccccc2 sings the Letter's words and is also about it (bs2): it is on Partly the Word alone, with its mark,
    // and About a Letter (aaaaaaaaaaa2 only) matches its one-song zip, so the sheet has no newer song to explain.
    adoptSongCatalog({ ...SORTED, songs: SORTED.songs.map((s) => (s.id === 'ccccccccccc2' ? { ...s, bs2: 'letter-inspired' } : s)),
      zips: { about: { ...ZIP, n: 1 } } });
    expect(ids(leads('about', false))).toEqual(['aaaaaaaaaaa2']);
    expect(ids(leads('partly', false))).toEqual(['ccccccccccc2']);
    expect(ids(leads('words', false))).not.toContain('ccccccccccc2');
    await install();
    renderScreen([{ k: 'list', v: 'set:partly' }]);
    expect(screen.getAllByText((t, el) => el.classList.contains('ui-row-meta') && t.indexOf('Partly the Letter’s words') === 0).length).toBe(1);
    cleanup();
    renderScreen([{ k: 'list', v: 'set:about' }]);
    expect(screen.queryAllByText((t, el) => el.classList.contains('ui-row-meta') && t.indexOf('Partly') === 0)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Download the MP3 files' }));
    expect(screen.queryByText(/two shelves/)).toBeNull();
    expect(screen.queryByText(/newer song/)).toBeNull();
  });

  it('the two sheets name each other: Or download the MP3 files, Or download them into this app', async () => {
    await install();
    renderScreen([{ k: 'list', v: 'set:words' }]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Download all / })); });
    let sheet = screen.getByRole('dialog', { name: 'Download to this phone' });
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: /^Or download the MP3 files/ })); });
    sheet = screen.getByRole('dialog', { name: 'Download the MP3 files' });
    expect(screen.queryByRole('dialog', { name: 'Download to this phone' })).toBeNull();
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: /^Or download them into this app/ })); });
    expect(screen.getByRole('dialog', { name: 'Download to this phone' })).toBeTruthy();
  });

  it('while it runs: how far it got and Stop; at the end where the files went', async () => {
    await install();
    renderScreen([{ k: 'list', v: 'set:words' }]);
    const songs = leads('words');
    const prog = vi.spyOn(SongFiles, 'progressOf').mockReturnValue({ cur: { total: songs.length, done: 0, busy: true, how: 'files', end: '', where: '' }, before: 0 });
    act(() => { SongFiles._resetForTests(); });
    expect(screen.getByText('Saving 1 of ' + songs.length + '…')).toBeTruthy();
    const stop = vi.spyOn(SongFiles, 'cancel');
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(stop).toHaveBeenCalledWith('words');
    prog.mockReturnValue({ cur: { total: songs.length, done: songs.length, busy: false, how: 'files', end: 'done', where: '' }, before: 0 });
    act(() => { SongFiles._resetForTests(); });
    expect(screen.getByText('All ' + songs.length + ' saved to your Downloads folder')).toBeTruthy();
  });

  it('after the zip starts: the browser owns it, so the line says where to look and how to unpack it', async () => {
    adoptSongCatalog({ ...SORTED, zips: { words: ZIP } });
    await install();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderScreen([{ k: 'list', v: 'set:words' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Download the MP3 files' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: dlName('Download', formatSongBytes(ZIP.b)) })); });
    expect(screen.getByText('Downloading the zip to your Downloads folder')).toBeTruthy();
    expect(screen.getByText('Your browser shows how far it is. It is done when the file is in your Downloads folder.')).toBeTruthy();
    expect(screen.getByText(unpackWords() + '.')).toBeTruthy();
  });

  it('Not sorted yet has no Download the files (no ready-made file; not a playlist to hand on)', async () => {
    await install();
    renderScreen([{ k: 'list', v: 'set:unsorted' }]);
    expect(screen.getByRole('button', { name: /^Download all / })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download the MP3 files' })).toBeNull();
  });

  it('the Android app with no ready-made zip: no Download the files', async () => {
    await install();
    vi.spyOn(OfflineAudio, 'native').mockReturnValue(true);
    renderScreen([{ k: 'list', v: 'set:words' }]);
    expect(screen.queryByRole('button', { name: /^Download the MP3 files/ })).toBeNull();
  });
});

describe('a song page\'s Download the MP3', () => {
  it('the version Play plays, its size; tapped, it downloads by its real name and says where it went', async () => {
    await install();
    const spy = vi.spyOn(SongFiles, 'downloadOne');
    globalThis.fetch = vi.fn(async () => new Response(new Uint8Array(8), { status: 200 }));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderScreen([{ k: 'song', v: 'fam-a' }]);
    const lead = SongCatalog.versionsOf(SongCatalog.familyById('fam-a'))[0];
    const row = [...document.querySelectorAll('.song-page-about .ui-row')].find((r) => r.querySelector('.ui-row-title')?.textContent === 'Download the MP3');
    expect(row.querySelector('.ui-row-meta').textContent).toBe(formatSongBytes(lead.b).replace(' ', '\u00a0') + '\u00a0· plays in any music player');
    await act(async () => { fireEvent.click(row.querySelector('button') || row); });
    expect(spy).toHaveBeenCalledWith(lead);
    expect(screen.getByText('Saved to your Downloads folder')).toBeTruthy();
  });

  it('not in the Android app (no download handler there yet)', async () => {
    await install();
    vi.spyOn(OfflineAudio, 'native').mockReturnValue(true);
    renderScreen([{ k: 'song', v: 'fam-a' }]);
    expect(screen.queryByText('Download the MP3')).toBeNull();
  });
});
