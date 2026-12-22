// @ts-nocheck -- classic-global screen contract is isolated here.
/* sy4-3 (Corbin 2026-10-22; pictures calls/song-voting-mockups 01-04): the Songs hub's Popular / All-time loved /
   New shelves from votes.json, the empty Popular card, and the See all page with three tabs. A family shows once;
   no numbers but "N versions". */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const { player } = vi.hoisted(() => ({
  player: {
    subscribe: () => () => {}, getVersion: () => 0,
    getState: () => ({ queue: [], qi: 0, status: 'idle', time: 0, duration: 0 }),
    toggle: vi.fn(), playSongs: vi.fn(() => true), playLetter: vi.fn(),
  },
}));
vi.mock('../../utils/audio-player.js', () => ({ AudioPlayer: player }));

import { AudioSongsScreen } from './AudioSongsScreen.jsx';
import * as Shelf from '../components/AudioShelf.jsx';
import * as Parts from '../components/SongParts.jsx';
import * as KeepParts from '../components/SongKeepParts.jsx';
import { SongKeep, formatSongBytes } from '../../utils/song-keep.js';
import { SongCatalog, adoptSongCatalog, _resetSongCatalogForTests } from '../../utils/song-catalog.js';
import { SongVotes, _resetSongVotesForTests } from '../../utils/song-votes.js';
import { bigSongCatalog } from '../../utils/song-catalog.fixture.js';
import { utilityNav } from '../components/RootNav.jsx';
import * as ReactDOM from 'react-dom';

const BIG = bigSongCatalog(12);
// Family 0 has three versions; its third is the one listeners like.
const extra = ['aa0000000001', 'aa0000000002'].map((id, i) => ({ ...BIG.songs[0], id, v: 'Take ' + (i + 2) }));
BIG.songs.push(...extra);
const ids = BIG.songs.map((s) => s.id);

function installGlobals() {
  globalThis.ReactDOM = ReactDOM;                                                     // the song menu is a portal sheet
  globalThis.ScreenLayout = ({ children, utility }) => <main>{utility ? <nav>{utilityNav(utility)}</nav> : null}{children}</main>;
  globalThis.LibraryNav = ({ backLabel }) => <nav>{backLabel}</nav>;
  globalThis.useModalRegistry = () => {};
  globalThis.useFocusTrap = () => null;
  Object.assign(globalThis, Shelf, Parts, KeepParts, { SongKeep, formatSongBytes });
  globalThis.AudioPlayer = player;
  globalThis.SongCatalog = SongCatalog;
  globalThis.SongVotes = SongVotes;
  globalThis.COL_BY_KEY = new Map([['wtlb1', { label: 'Words to Live By, Part One', volKey: 'wtlb1' }]]);
  globalThis.colLetterArr = () => [];
  globalThis.AudioLibraryStore = { subscribe: () => () => {}, getVersion: () => 0, songSaved: () => [], songRecent: () => [], saved: () => [], recent: () => [] };
}

async function tally(body) {
  globalThis.fetch = vi.fn(async () => (body ? { status: 200, ok: true, text: async () => JSON.stringify(body) } : { status: 404, ok: false }));
  await act(async () => { await SongVotes.loadTally(); });
}

function renderScreen(route) {
  const props = {
    route, onPush: vi.fn(), onReplaceTop: vi.fn(), onBack: vi.fn(), rootBackLabel: 'Home',
    onSearch: () => {}, onHistory: () => {}, onSettings: () => {}, theme: 'dark', onThemeChange: () => {},
  };
  render(<AudioSongsScreen {...props} />);
  return props;
}

const section = (name) => screen.getByRole('heading', { name }).closest('section');

beforeEach(() => {
  _resetSongCatalogForTests();
  _resetSongVotesForTests();
  adoptSongCatalog(BIG);
  installGlobals();
  player.playSongs.mockClear();
  const data = new Map();
  globalThis.IDBAdapter = { get: async (_s, k) => data.get(k), put: async (_s, k, v) => { data.set(k, v); } };
});
afterEach(() => {
  cleanup();
  for (const key of ['ScreenLayout', 'LibraryNav', 'useModalRegistry', 'useFocusTrap', 'AudioPlayer', 'SongCatalog', 'SongVotes', 'COL_BY_KEY', 'colLetterArr', 'AudioLibraryStore', 'IDBAdapter', 'fetch']) delete globalThis[key];
  _resetSongCatalogForTests();
  _resetSongVotesForTests();
});

describe('the hub shelves', () => {
  it('All-time loved and New, each a rail of up to ten tiles, a family once with "N versions"', async () => {
    await tally({ v: 1, min: 3, songs: {}, popular: [], loved: [extra[1].id, ids[3], ids[4], ids[5]] });
    renderScreen([{ k: 'hub' }]);
    const loved = section('All-time loved');
    const tiles = loved.querySelectorAll('.songs-top-tile');
    expect(tiles.length).toBe(4);                                                     // songs-modern: the rail scrolls, so it holds them all
    expect(tiles[0].textContent).toContain('3 versions');
    expect(within(loved).getAllByRole('button', { name: /^Play / }).length).toBe(4);
    expect(section('New from the flock').querySelectorAll('.songs-top-tile').length).toBe(10);   // twelve songs: ten on the rail, See all for the rest
    // No numbers on tiles but the versions line.
    for (const t of tiles) expect(t.textContent.replace(/\d+ versions/, '').replace(/Number \d+/, '')).not.toMatch(/\d/);
  });

  it('a tile plays its shelf from that song (the family\'s ranked version)', async () => {
    await tally({ v: 1, min: 3, songs: {}, popular: [], loved: [extra[1].id, ids[3], ids[4]] });
    renderScreen([{ k: 'hub' }]);
    fireEvent.click(section('All-time loved').querySelector('.songs-top-tile'));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ ids: [extra[1].id, ids[3], ids[4]], startId: extra[1].id, label: 'All-time loved' }));
  });

  it('All-time loved shows on its own, with no Popular in the tally', async () => {
    await tally({ v: 1, min: 3, songs: {}, popular: [], loved: [ids[2], ids[3], ids[4]] });
    renderScreen([{ k: 'hub' }]);
    expect(section('All-time loved').querySelectorAll('.songs-top-tile').length).toBe(3);
  });

  it('All-time loved stays hidden while it is too thin, and with no votes yet (votes.json 404)', async () => {
    await tally({ v: 1, min: 3, songs: {}, popular: [], loved: [ids[2], ids[3]] });
    renderScreen([{ k: 'hub' }]);
    expect(screen.queryByRole('heading', { name: 'All-time loved' })).toBe(null);
    cleanup();
    await tally(null);
    renderScreen([{ k: 'hub' }]);
    expect(screen.queryByRole('heading', { name: 'All-time loved' })).toBe(null);
    expect(section('New from the flock')).toBeTruthy();
  });

  it('See all opens the one page on its tab', async () => {
    await tally({ v: 1, min: 3, songs: {}, popular: [], loved: [ids[2], ids[3], ids[4]] });
    const props = renderScreen([{ k: 'hub' }]);
    fireEvent.click(screen.getByRole('button', { name: 'See all all-time loved songs' }));
    expect(props.onPush).toHaveBeenCalledWith({ k: 'list', v: 'top:loved' });
  });
});

describe('no Popular (Corbin 10-30: "get rid of the popular among users surface")', () => {
  it('a tally with popular songs puts no Popular heading on the hub and no Popular tab on See all', async () => {
    await tally({ v: 1, min: 3, songs: {}, popular: [ids[1], ids[2], ids[3]], loved: [ids[4], ids[5], ids[6]] });
    renderScreen([{ k: 'hub' }]);
    expect(screen.queryByRole('heading', { name: 'Popular' })).toBe(null);
    expect(screen.queryByRole('button', { name: /popular/i })).toBe(null);
    expect(screen.queryByText(/Popular/)).toBe(null);
    cleanup();
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'top:popular' }]);
    expect(screen.queryByRole('tab', { name: 'Popular' })).toBe(null);
    expect(screen.queryByText(/Popular/)).toBe(null);
    expect(SongVotes.popularIds).toBeUndefined();
  });
});

describe('See all: one page, two tabs', () => {
  it('All-time loved is the first tab and the default; a family shows once with its versions link', async () => {
    await tally({ v: 1, min: 3, songs: {}, popular: [], loved: [extra[1].id, ids[0], ids[3]] });
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'top:popular' }]);   // an old frame lands on the default tab
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['All-time loved', 'New']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Songs listeners have loved most')).toBeTruthy();
    const rows = document.querySelectorAll('.songs-top-list .songs-row');
    expect(rows.length).toBe(2);   // ids[0] is the same family as extra[1]
    expect(rows[0].textContent).toContain('3\u00a0versions');
  });

  it('a tab replaces the page in place', async () => {
    await tally({ v: 1, min: 3, songs: {}, popular: [], loved: [ids[1]] });
    const props = renderScreen([{ k: 'hub' }, { k: 'list', v: 'top:loved' }]);
    fireEvent.click(screen.getByRole('tab', { name: 'New' }));
    expect(props.onReplaceTop).toHaveBeenCalledWith({ k: 'list', v: 'top:new' });
  });

  it('New lists the newest songs first; empty All-time loved says so and points to New', async () => {
    await tally(null);
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'top:new' }]);
    expect(screen.getByText('Newest songs first')).toBeTruthy();
    expect(document.querySelectorAll('.songs-top-list .songs-row').length).toBeGreaterThan(0);
    cleanup();
    const props = renderScreen([{ k: 'hub' }, { k: 'list', v: 'top:loved' }]);
    expect(screen.getByText('Songs listeners have loved most')).toBeTruthy();
    expect(screen.getByText('All-time loved fills in as listeners like songs.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Start with New/ }));
    expect(props.onReplaceTop).toHaveBeenCalledWith({ k: 'list', v: 'top:new' });
  });
});

describe('Liked Songs (so-liked, Corbin 10-24)', () => {
  it('hidden while nothing is liked', async () => {
    await tally(null);
    await act(async () => { await SongVotes.load(); });
    renderScreen([{ k: 'hub' }]);
    expect(screen.queryByRole('heading', { name: 'Liked Songs' })).toBeNull();
  });

  it('this listener\'s likes are one of Your songs: a tile with their count that opens the list, and Your songs moves up under the hero', async () => {
    await tally(null);
    await act(async () => { await SongVotes.load(); });
    act(() => { SongVotes.setVote(ids[2], 1, 1000); SongVotes.setVote(ids[5], 1, 3000); SongVotes.setVote(ids[7], 1, 2000); SongVotes.setVote(ids[8], 1, 500); });
    const props = renderScreen([{ k: 'hub' }]);
    // songs-modern: Liked sat among the flock's shelves; it is the listener's own, so it joins Saved and Recently played.
    expect(screen.queryByRole('heading', { name: 'Liked Songs' })).toBeNull();
    const mine = screen.getByRole('group', { name: 'Your songs' });
    const tile = within(mine).getByRole('button', { name: /Liked Songs/ });
    expect(tile.querySelector('.songs-mine-value').textContent).toBe('4 songs');
    // With something of the listener's own, Your songs is the first section under the hero.
    expect([...document.querySelectorAll('.ui-label')].map((h) => h.textContent)[0]).toBe('Your songs');
    fireEvent.click(tile);
    expect(props.onPush).toHaveBeenCalledWith({ k: 'list', v: 'liked' });
  });

  it('the full list scrolls every like and has Play all', async () => {
    await tally(null);
    await act(async () => { await SongVotes.load(); });
    act(() => { for (let i = 0; i < 6; i++) SongVotes.setVote(ids[i + 1], 1, 1000 + i); });
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'liked' }]);
    expect(screen.getByRole('heading', { level: 1, name: 'Liked Songs' })).toBeTruthy();   // the bar's title
    expect(document.querySelectorAll('.songs-list .songs-row').length).toBe(6);
    fireEvent.click(screen.getByRole('button', { name: 'Play all' }));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ ids: [6, 5, 4, 3, 2, 1].map((i) => ids[i]), label: 'Liked Songs' }));
  });
});

/* W3d (listen.html au-songmenu): a row carries no vote pair; the vote is the first thing in its ⋯ menu. */
describe('the vote lives in the song menu (W3d)', () => {
  it('a row has no vote buttons; its menu votes I like it | Not for me and shows the vote', async () => {
    await tally(null);
    await act(async () => { await SongVotes.load(); });
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }]);
    const row = document.querySelector('.songs-list .songs-row');
    const id = BIG.families.find((f) => f.t === row.querySelector('.ui-row-title').textContent).feat;   // the row plays its lead
    expect(row.querySelector('.song-vote-up, .song-vote-down')).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: /^More for / }));
    const menu = () => screen.getByRole('dialog');
    const votes = () => within(menu()).getByRole('group', { name: /^Your vote on / });
    expect(within(votes()).getByRole('button', { name: 'I like it' }).getAttribute('aria-pressed')).toBe('false');
    act(() => { fireEvent.click(within(votes()).getByRole('button', { name: 'I like it' })); });
    expect(SongVotes.voteOf(id)).toBe(1);
    expect(within(votes()).getByRole('button', { name: 'I like it' }).getAttribute('aria-pressed')).toBe('true');
    act(() => { fireEvent.click(within(votes()).getByRole('button', { name: 'Not for me' })); });
    expect(SongVotes.voteOf(id)).toBe(-1);
    expect(within(votes()).getByRole('button', { name: 'Not for me' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(votes()).getByRole('button', { name: 'I like it' }).getAttribute('aria-pressed')).toBe('false');
  });
});
