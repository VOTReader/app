// @ts-nocheck -- classic-global screen contract is isolated here.
/* The Songs pages over a catalog that says what each song's words are (w, k) and how it sounds (g, g2), as the sorter
   writes them: the Lord's Word only on its own, the sounds to browse by, and a sound picked inside a set. */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

/* The FakeAudio pattern (AudioSavedScreen.test): one fake player, installed in
   the window slot the lazy screen reads across the bundle boundary. */
const { player, setPlayerState } = vi.hoisted(() => {
  let playerState;
  const player = {
    subscribe: () => () => {},
    getVersion: () => 0,
    getState: () => playerState,
    toggle: vi.fn(),
    playSongs: vi.fn(() => true),
    playLetter: vi.fn(),
  };
  return { player, setPlayerState: (next) => { playerState = next; } };
});

vi.mock('../../utils/audio-player.js', () => ({ AudioPlayer: player, AUDIO_TOAST_ID: 'vot-toast-audio' }));   // the song menu's Save toasts

import { AudioSongsScreen } from './AudioSongsScreen.jsx';
import * as Shelf from '../components/AudioShelf.jsx';
import * as Parts from '../components/SongParts.jsx';
import * as KeepParts from '../components/SongKeepParts.jsx';
import { SongKeep, formatSongBytes } from '../../utils/song-keep.js';
import { SongCatalog, adoptSongCatalog, _resetSongCatalogForTests } from '../../utils/song-catalog.js';
import { utilityNav } from '../components/RootNav.jsx';
import * as ReactDOM from 'react-dom';

let library;

function installGlobals({ saved = [], recent = [] } = {}) {
  globalThis.ReactDOM = ReactDOM;                                                     // the song menu is a portal sheet
  // The screen draws a utility bar (W3d): Back named after the frame below, and the frame's title.
  globalThis.ScreenLayout = ({ children, utility }) => <main>{utility ? <nav>{utilityNav(utility)}</nav> : null}{children}</main>;
  globalThis.LibraryNav = ({ backLabel }) => <nav>{backLabel}</nav>;
  globalThis.useModalRegistry = () => {};
  globalThis.useFocusTrap = () => null;
  Object.assign(globalThis, Shelf, Parts, KeepParts, { SongKeep, formatSongBytes });
  globalThis.AudioPlayer = player;
  globalThis.SongCatalog = SongCatalog;
  globalThis.COL_BY_KEY = new Map([
    ['wtlb1', { label: 'Words to Live By, Part One', volKey: 'wtlb1' }],
    ['one', { label: 'Volume One', volKey: 'one' }],
  ]);
  globalThis.colLetterArr = (col) => (col.volKey === 'wtlb1' ? [{ id: 'come-love-awaits-you', title: 'Come, Love Awaits You (the letter)' }] : [{ id: 'the-letter', title: 'The Letter',
    blocks: [{ type: 'para', segments: [{ t: 'bold-italic', v: 'Thus says The Lord:' }, { t: 'text', v: ' Behold, the dry' }, { t: 'fn', v: '1' }, { t: 'text', v: ' grass is gathered,' }] },
      { type: 'para', segments: [{ t: 'text', v: 'and the wind returns.' }] }] }]);
  library = {
    subscribe: () => () => {}, getVersion: () => 0,
    songSaved: () => saved, songRecent: () => recent, saved: () => [], recent: () => [],
  };
  globalThis.AudioLibraryStore = library;
}

function renderScreen(route = [{ k: 'hub' }], overrides = {}) {
  const props = {
    route, onPush: vi.fn(), onReplaceTop: vi.fn(), onBack: vi.fn(), rootBackLabel: 'Home',
    onSearch: () => {}, onHistory: () => {}, onSettings: () => {}, theme: 'dark', onThemeChange: () => {},
    ...overrides,
  };
  return { ...render(<AudioSongsScreen {...props} />), props };
}

const rowOf = (title) => [...document.querySelectorAll('.songs-row')].find((r) => r.querySelector('.ui-row-title').textContent === title) || null;
const barTitle = () => document.querySelector('.bar-title').textContent;

const LETTER = { k: 'letter', id: 'one:the-letter', c: 'h' };
const idOf = (n) => String(n).padStart(12, 'a');
const row = (n, o) => ({ id: idOf(n), t: 'Song ' + n, f: 'fam-' + n, v: 'Main version', st: ['pop'], dl: 'sung', lang: 'en',
  src: { k: 'none', id: '', c: 'l' }, d: 180, b: 3000000, sh: 1, cr: null, lyr: 0, rd: null, fs: '2026-01-' + String(n).padStart(2, '0'), hid: false, dup: null, bs: 'original', dv: 'sung', ...o });
/** Fourteen songs of the Letters' own words (eleven rock, three folk), one Psalm read aloud, one that quotes, one of the maker's own. */
const SONGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((n) => row(n, { w: 'only', k: 'letter', g: n < 12 ? 'rock' : 'folk', src: LETTER, bs: 'letter-words', vs: true, cr: 'Sky' }))
  .concat([
    row(15, { w: 'only', k: 'bible', g: 'ambient', bs: 'bible-words', dv: 'spoken-music' }),
    row(16, { w: 'part', k: 'letter', g: 'rock', src: LETTER, bs: 'letter-words', vs: true }),
    row(17, { w: 'own', g: 'rock', g2: 'folk', bs: 'inspired', cr: 'Sky' }),
  ]);
const CATALOG = {
  schema: 1, version: 'sorted-pages.1', generated: '2026-12-22T00:00:00-07:00', songs: SONGS,
  families: SONGS.map((s) => ({ id: s.f, t: s.t, feat: s.id, n: 1, col: s.w === 'only' && s.k === 'letter' ? 'one' : 'originals', src: s.src, lb: '' })),
  shards: { 1: { base: 'https://example.org/', n: SONGS.length } },
};
const titles = () => [...document.querySelectorAll('.songs-row .ui-row-title')].map((t) => t.textContent);
const labels = () => [...document.querySelectorAll('.songs-section .ui-label')].map((t) => t.textContent);
const chip = (name) => [...document.querySelectorAll('.songs-chip-line .ui-chip')].find((b) => b.firstChild.textContent === name);

beforeEach(() => {
  _resetSongCatalogForTests();
  adoptSongCatalog(CATALOG);
  setPlayerState({ queue: [], qi: 0, status: 'idle', time: 0, duration: 0 });
  player.playSongs.mockClear();
  installGlobals();
});
afterEach(() => {
  cleanup();
  for (const key of ['ScreenLayout', 'LibraryNav', 'useModalRegistry', 'useFocusTrap', 'AudioPlayer', 'SongCatalog', 'COL_BY_KEY', 'colLetterArr', 'AudioLibraryStore']) delete globalThis[key];
  _resetSongCatalogForTests();
});

describe('the Lord’s Word only', () => {
  it('holds every song with nothing added, sung or read, the Letters first and then Scripture, and no other', () => {
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'set:only' }]);
    expect(barTitle()).toBe('The Lord’s Word only');
    expect(screen.getByText('Every word is from a Letter or from Scripture.')).toBeTruthy();
    expect(labels()).toEqual(['The Letters, sung', 'Spoken word']);
    expect(titles().length).toBe(15);
    expect(titles().at(-1)).toBe('Song 15');
    expect(rowOf('Song 16')).toBeNull();
    expect(rowOf('Song 17')).toBeNull();
    expect(document.querySelector('.songs-row-only')).toBeNull();        // the whole page says it; no row repeats it
  });

  it('The Letters, sung goes through the volumes, each under its name', () => {
    const move = (x) => (['fam-3', 'fam-4'].includes(x.f || x.id) ? { ...x, src: { k: 'letter', id: 'wtlb1:come-love-awaits-you', c: 'h' }, ...(x.f ? {} : { col: 'wtlb1' }) } : x);
    adoptSongCatalog({ ...CATALOG, version: 'sorted-pages.3', songs: SONGS.map(move), families: CATALOG.families.map(move) });
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'set:words' }]);
    expect(labels()).toEqual(['Volume One', 'Words to Live By, Part One']);
  });

  it('a song is marked where songs of every kind stand together', () => {
    renderScreen([{ k: 'hub', q: 'song' }]);
    expect(rowOf('Song 1').querySelector('.songs-row-only').textContent).toBe('The Word only');
    expect(rowOf('Song 16').querySelector('.songs-row-only')).toBeNull();
    expect(rowOf('Song 16').querySelector('.ui-row-meta').textContent).toMatch(/^Partly the Letter’s words/);
    expect(rowOf('Song 17').querySelector('.songs-row-only')).toBeNull();
  });
});

describe('the sounds', () => {
  it('a sound’s page puts the Lord’s Word first, then what quotes it, then the flock’s own words', () => {
    renderScreen([{ k: 'hub' }, { k: 'hub', st: 'rock' }]);
    expect(barTitle()).toBe('Rock');
    expect(labels()).toEqual(['The Lord’s Word only', 'Partly the Word', 'In the flock’s own words']);
    expect(titles()).toHaveLength(13);
    expect(titles().slice(11)).toEqual(['Song 16', 'Song 17']);
    fireEvent.click(screen.getByRole('button', { name: 'Play all' }));
    expect(player.playSongs.mock.calls.at(-1)[0].ids).toHaveLength(13);
  });

  /* review of batch 50 (sheets-2): in Pop a song stands with the Word by its main version, and its pop version is the
     flock's own, so "The Lord's Word only" heads two groups. Keyed by that label, the rows stayed on top of every Find. */
  it('a heading that comes twice: Find leaves only what it found, and clearing it brings the list back as it was', () => {
    const twice = [row(20, { f: 'fam-2', w: 'own', k: undefined, g: 'pop', bs: 'inspired' }), ...[1, 3].map((n) => row(20 + n, { f: 'fam-' + n, w: 'only', k: 'letter', g: 'pop', src: LETTER, bs: 'letter-words', vs: true }))];
    adoptSongCatalog({ ...CATALOG, version: 'sorted-pages.twice', songs: SONGS.concat(twice) });
    renderScreen([{ k: 'hub' }, { k: 'hub', st: 'pop' }]);
    const all = titles(), heads = labels();
    expect(heads).toEqual(['The Lord’s Word only', 'In the flock’s own words', 'The Lord’s Word only']);
    const find = document.querySelector('input[type="search"]');
    fireEvent.change(find, { target: { value: 'song 3' } });
    expect(titles()).toHaveLength(1);
    fireEvent.change(find, { target: { value: 'zzz' } });
    expect(titles()).toEqual([]);
    fireEvent.change(find, { target: { value: '' } });
    expect([titles(), labels()]).toEqual([all, heads]);
  });

  it('picked inside a set, the list, Play all and the count are that sound; All goes back', () => {
    const { props } = renderScreen([{ k: 'hub' }, { k: 'list', v: 'set:words' }]);
    expect(chip('Rock').querySelector('.songs-chip-n').textContent).toBe('11');
    expect(chip('Folk').querySelector('.songs-chip-n').textContent).toBe('3');
    fireEvent.click(chip('Folk'));
    expect(props.onReplaceTop).toHaveBeenLastCalledWith({ k: 'list', v: 'set:words', st: 'folk' });
    cleanup();

    const folk = renderScreen([{ k: 'hub' }, { k: 'list', v: 'set:words', st: 'folk' }]).props;
    expect(chip('Folk').getAttribute('aria-checked')).toBe('true');
    expect([...titles()].sort()).toEqual(['Song 12', 'Song 13', 'Song 14']);
    expect(document.querySelector('.songs-list-facts .songs-intro').textContent).toMatch(/^3 songs · /);
    fireEvent.click(screen.getByRole('button', { name: 'Play all' }));
    expect(player.playSongs.mock.calls.at(-1)[0]).toMatchObject({ shuffle: false, label: 'The Letters, sung · Folk' });
    expect([...player.playSongs.mock.calls.at(-1)[0].ids].sort()).toEqual([12, 13, 14].map(idOf));
    // Keep, Download and Share are the whole set's, so they wait for All.
    expect(document.querySelector('.songs-share-btn')).toBeNull();
    fireEvent.click(chip('All'));
    expect(folk.onReplaceTop).toHaveBeenLastCalledWith({ k: 'list', v: 'set:words' });
  });

  it('a sound the set does not hold (an old link, a re-sorted song) shows the whole set', () => {
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'set:words', st: 'reggae' }]);
    expect(titles()).toHaveLength(14);
    expect(chip('All').getAttribute('aria-checked')).toBe('true');
  });
});

describe('Find', () => {
  it('a line half remembered finds the songs of the letter that says it, whatever its commas, under their own heading', () => {
    renderScreen([{ k: 'hub', q: 'dry grass is gathered and the wind' }]);
    expect(labels()).toEqual(['From a letter with these words']);
    // The fourteen that sing the letter's own words and the one that sings part of it; the flock's own words are not in it.
    expect(rowOf('Song 1')).toBeTruthy();
    expect(rowOf('Song 17')).toBeNull();
    fireEvent.click(rowOf('Song 1').querySelector('.ui-row-main'));
    expect(player.playSongs.mock.calls.at(-1)[0]).toMatchObject({ startId: idOf(1) });
    cleanup();
    renderScreen([{ k: 'hub', q: 'grass dry' }]);
    expect(screen.getByText(/^No songs match “grass dry”/)).toBeTruthy();
  });

  it('a song of just that name comes first, and a songwriter leads to their page', () => {
    adoptSongCatalog({ ...CATALOG, version: 'sorted-pages.2', songs: SONGS.map((s) => (s.f === 'fam-17' ? { ...s, t: 'Letter' } : s)),
      families: CATALOG.families.map((f) => (f.id === 'fam-17' ? { ...f, t: 'Letter' } : f)) });
    renderScreen([{ k: 'hub', q: 'letter' }]);
    expect(titles()[0]).toBe('Letter');
    expect(titles().length).toBeGreaterThan(5);
    cleanup();
    const { props } = renderScreen([{ k: 'hub', q: 'sky' }]);
    fireEvent.click([...document.querySelectorAll('.songs-sets .ui-row')].find((r) => r.textContent.startsWith('Sky')));
    expect(props.onPush).toHaveBeenLastCalledWith({ k: 'list', v: 'set:maker:Sky' });
  });
});

describe('a songwriter', () => {
  it('is one tap from their song: its page and its menu lead to the rest, a writer of one song to nothing', () => {
    const { props } = renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-17' }]);
    fireEvent.click(screen.getByRole('button', { name: /^More by Sky/ }));
    expect(props.onPush).toHaveBeenLastCalledWith({ k: 'list', v: 'set:maker:Sky' });
    cleanup();
    renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-16' }]);
    expect(screen.queryByRole('button', { name: /^More by/ })).toBeNull();
    cleanup();

    window.__openSongs = vi.fn();
    try {
      renderScreen([{ k: 'hub' }, { k: 'hub', st: 'rock' }]);
      fireEvent.click(rowOf('Song 17').querySelector('.ui-row-menu'));
      fireEvent.click(screen.getByRole('button', { name: 'More by Sky' }));
      expect(window.__openSongs).toHaveBeenCalledWith([{ k: 'list', v: 'set:maker:Sky' }], '');
    } finally { delete window.__openSongs; }
  });

  it('on their own page a row says how the song sounds, not their name again, nor offers the page it is on', () => {
    window.__openSongs = vi.fn();
    try {
      renderScreen([{ k: 'hub' }, { k: 'list', v: 'set:maker:Sky' }]);
      expect(barTitle()).toBe('Sky');
      expect(rowOf('Song 17').querySelector('.ui-row-meta').textContent.replace('\u00a0', ' ')).toBe('Rock · 3:00');
      fireEvent.click(rowOf('Song 17').querySelector('.ui-row-menu'));
      expect(screen.queryByRole('button', { name: 'More by Sky' })).toBeNull();
    } finally { delete window.__openSongs; }
  });
});

describe('the song page', () => {
  it('says what the words are over the name, and its sound opens the songs that sound like it', () => {
    const { props } = renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-17' }]);
    expect(document.querySelector('.song-page-what').textContent).toBe('Inspired by the Letters');
    fireEvent.click(screen.getByRole('button', { name: /Rock · Folk/ }));
    expect(props.onPush).toHaveBeenLastCalledWith({ k: 'hub', st: 'rock' });
    cleanup();
    renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-15' }]);
    expect(document.querySelector('.song-page-what').textContent).toBe('The Lord’s Word only');
  });
});
