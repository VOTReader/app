// @ts-nocheck -- classic-global screen contract is isolated here.
/* A song not sorted yet carries no shelf name (hub 11-28: "A song we say is not sorted cannot carry a shelf name under
   it"): not on its row in Not sorted yet, Find or Saved, not in its menu, not on its song page. Harness: slice 2's. */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, act } from '@testing-library/react';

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


/** fam-b sits in the old Inspired collection; sorted, it is not sorted yet. */
const BS = { aaaaaaaaaaa1: 'letter-words', aaaaaaaaaaa2: 'letter-inspired', bbbbbbbbbbb1: 'unsorted', ccccccccccc1: 'unsorted', ccccccccccc2: 'letter-words' };
// b1 has no version name, as the live song in Corbin's picture (11-24-23 ...): its row then falls back to the shelf line.
const SORTED = { ...SONG_FIXTURE, version: 'unsorted.1', songs: SONG_FIXTURE.songs.map((s) => ({ ...s, bs: BS[s.id] || 'original', dv: 'sung', ...(s.id === 'bbbbbbbbbbb1' ? { v: '' } : {}) })) };
const famRowMeta = (title) => [...document.querySelectorAll('.ui-row, .songs-row')].find((r) => r.querySelector('.ui-row-title, .songs-row-title')?.textContent === title);

beforeEach(() => { _resetSongCatalogForTests(); adoptSongCatalog(SORTED); NetStatus._reset?.(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); globalThis.fetch = realFetch; });

describe('a song not sorted yet names no shelf', () => {
  it('its row in Not sorted yet says no Inspired by the letters', async () => {
    await install();
    renderScreen([{ k: 'list', v: 'set:unsorted' }]);
    const row = famRowMeta('Lead Me To That Place');
    expect(row).toBeTruthy();
    expect(row.textContent).not.toMatch(/Inspired/i);
  });

  it('its song page line and letter link claim no basis', async () => {
    await install();
    renderScreen([{ k: 'song', v: 'fam-b' }]);
    expect(document.querySelector('.song-page-line').textContent).not.toMatch(/Inspired/i);
    cleanup();
    renderScreen([{ k: 'song', v: 'fam-c' }]);   // lead c2 sings the letter's words: the volume, From the letter
    expect(document.querySelector('.song-page-line').textContent).toMatch(/^Volume One · /);
  });

  it('its menu line is its length alone', async () => {
    await install();
    globalThis.ReactDOM = await import('react-dom');
    renderScreen([{ k: 'list', v: 'set:unsorted' }]);
    const row = famRowMeta('Lead Me To That Place');
    const more = row.querySelector('button[aria-label^="More"], button[aria-haspopup]');
    expect(more).toBeTruthy();
    await act(async () => { fireEvent.click(more); });
    const dialog = document.querySelector('[role=dialog]');
    expect(dialog.textContent).toMatch(/Lead Me To That Place/);
    expect(dialog.textContent).not.toMatch(/Inspired/i);
  });
});
