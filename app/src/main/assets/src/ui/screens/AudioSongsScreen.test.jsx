// @ts-nocheck -- classic-global screen contract is isolated here.
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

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
import { RouteFocusContext } from '../../hooks/use-route-focus.js';
import * as Shelf from '../components/AudioShelf.jsx';
import { setReadingHost } from '../../utils/reading-list.js';
import { _forgetViewsForTests } from '../../utils/tab-view.js';
import * as Parts from '../components/SongParts.jsx';
import * as KeepParts from '../components/SongKeepParts.jsx';
import { SongKeep, formatSongBytes } from '../../utils/song-keep.js';
import { SongCatalog, adoptSongCatalog, _resetSongCatalogForTests } from '../../utils/song-catalog.js';
import { SONG_FIXTURE } from '../../utils/song-catalog.fixture.js';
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
  globalThis.colLetterArr = (col) => (col.volKey === 'wtlb1' ? [{ id: 'come-love-awaits-you', title: 'Come, Love Awaits You (the letter)' }] : [{ id: 'the-letter', title: 'The Letter' }]);
  library = {
    subscribe: () => () => {}, getVersion: () => 0,
    songSaved: () => saved, songRecent: () => recent, saved: () => [], recent: () => [],
  };
  globalThis.AudioLibraryStore = library;
}

function renderScreen(route = [{ k: 'hub' }], overrides = {}) {
  const props = {
    route, onPush: vi.fn(), onReplaceTop: vi.fn(), onBack: vi.fn(), rootBackLabel: 'Read',
    onSearch: () => {}, onHistory: () => {}, onSettings: () => {}, theme: 'dark', onThemeChange: () => {},
    ...overrides,
  };
  return { ...render(<AudioSongsScreen {...props} />), props };
}

const rowOf = (title) => [...document.querySelectorAll('.songs-row')].find((r) => r.querySelector('.ui-row-title').textContent === title) || null;
const barTitle = () => document.querySelector('.bar-title').textContent;
/** songs-modern: one of Your songs' tiles, by its name. */
const mineTile = (title) => [...within(screen.getByRole('group', { name: 'Your songs' })).getAllByRole('button')]
  .find((b) => b.querySelector('.songs-mine-title').textContent === title) || null;
/** songs-modern: a volume's card on its rail, by its name. */
const colCard = (title) => [...within(screen.getByRole('group', { name: 'From the Letters, by volume' })).getAllByRole('button')]
  .find((b) => b.querySelector('.songs-col-title').textContent === title) || null;
/** A sound's tile on the hub, by its name. */
const soundTile = (title) => [...document.querySelectorAll('.songs-sound')].find((b) => b.querySelector('.songs-sound-name').textContent === title) || null;
/** A ListGroup's row by its title: the row button and its value. */
const groupRow = (group, title) => [...within(screen.getByRole('group', { name: group })).getAllByRole('button')]
  .find((b) => b.querySelector('.ui-row-title') && b.querySelector('.ui-row-title').textContent === title) || null;

beforeEach(() => {
  _resetSongCatalogForTests();
  adoptSongCatalog(SONG_FIXTURE);
  setPlayerState({ queue: [], qi: 0, status: 'idle', time: 0, duration: 0 });
  player.toggle.mockClear();
  player.playSongs.mockClear();
  player.playLetter.mockClear();
  installGlobals();
});

afterEach(() => {
  cleanup();
  for (const key of ['ScreenLayout', 'LibraryNav', 'useModalRegistry', 'useFocusTrap', 'AudioPlayer', 'SongCatalog', 'COL_BY_KEY', 'colLetterArr', 'AudioLibraryStore']) delete globalThis[key];
  _resetSongCatalogForTests();
});

describe('AudioSongsScreen -- pages to the reader’s focus', () => {
  it('names a list, a sound and a song as pages of their own; the hub, and what a frame remembers of itself, are not', () => {
    const mgr = { setSub: vi.fn() };
    const at = (/** @type {any[]} */ route) => { const r = render(<RouteFocusContext.Provider value={/** @type {any} */ (mgr)}><AudioSongsScreen route={route} onPush={vi.fn()} onReplaceTop={vi.fn()} onBack={vi.fn()} /></RouteFocusContext.Provider>); const page = mgr.setSub.mock.lastCall[0]; r.unmount(); return page; };
    const hub = { k: 'hub' };
    expect(at([hub])).toBe(null);
    expect(at([{ k: 'hub', q: 'love' }])).toBe(null);
    expect(at([hub, { k: 'hub', st: 'worship' }])).toBe('worship');
    expect(at([hub, { k: 'list', v: 'one' }])).toBe('list:one');
    expect(at([hub, { k: 'list', v: 'one', sp: 'about' }])).toBe('list:one');
  });
});

describe('AudioSongsScreen -- the hub', () => {
  it('Shuffle all plays one version of every song, shuffled', () => {
    const { props } = renderScreen();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Songs of the Letters');   // the bar's title
    fireEvent.click(screen.getByRole('button', { name: 'Back to Read' }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /^Shuffle all/i }));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ filter: {}, shuffle: true, onePerFamily: true }));
  });

  it('the Lord’s Word only comes first: Play and Shuffle there are its songs, its title opens them', () => {
    const { props } = renderScreen();
    const only = SongCatalog.leadsOf(SongCatalog.songsForKey('only', false)).map((s) => s.id);
    expect(only.length).toBeGreaterThan(0);
    const card = document.querySelector('.songs-word');
    expect(card.compareDocumentPosition(document.querySelector('.songs-sounds')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Play the songs of the Lord’s Word only' }));
    expect([...player.playSongs.mock.calls.at(-1)[0].ids].sort()).toEqual([...only].sort());
    expect(player.playSongs.mock.calls.at(-1)[0].shuffle).toBe(false);
    fireEvent.click(within(card).getByRole('button', { name: /^The Lord’s Word only, all / }));
    expect(props.onPush).toHaveBeenLastCalledWith({ k: 'list', v: 'set:only' });
  });

  it('a sound opens its own page: Play all and Shuffle play that sound, its songs under what their words are', () => {
    const { props } = renderScreen();
    expect(soundTile('Worship').querySelector('.songs-sound-n').textContent).toBe('2 songs');   // fam-b and fam-c each have a worship version
    fireEvent.click(soundTile('Worship'));
    expect(props.onReplaceTop).toHaveBeenCalledWith({ k: 'hub' });
    expect(props.onPush).toHaveBeenCalledWith({ k: 'hub', st: 'worship' });
    cleanup();

    renderScreen([{ k: 'hub' }, { k: 'hub', st: 'worship' }]);
    expect(barTitle()).toBe('Worship');
    expect(screen.getByRole('button', { name: 'Back to Songs of the Letters' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Find a song in Worship')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
    const played = player.playSongs.mock.calls.at(-1)[0];
    expect(played.shuffle).toBe(true);
    expect(played.ids.length).toBe(2);
    expect(played.ids.every((id) => SongCatalog.songSounds(SongCatalog.songById(id), 'worship'))).toBe(true);
    // The sound lists its songs, each led by its worship version, under what that version's words are.
    expect([...document.querySelectorAll('.songs-section .ui-label')].map((h) => h.textContent)).toEqual(['In the flock’s own words']);
    expect(rowOf('The Letter')).toBeTruthy();
    expect(rowOf('Come, Love Awaits You')).toBeNull();
  });

  it('Find filters songs in memory by title, maker or letter, and says so when nothing matches', () => {
    renderScreen();
    const input = screen.getByPlaceholderText('Song, letter or songwriter');
    fireEvent.change(input, { target: { value: 'love awaits' } });
    expect(screen.getByText('1 song').getAttribute('aria-live')).toBe('polite');    // the count is announced (n3-11)
    const row = rowOf('Come, Love Awaits You');
    expect(row.querySelector('.ui-row-meta').textContent).toBe('The Word only\u00a0· 2\u00a0versions');   // a list of all kinds marks the Word
    fireEvent.click(within(row).getByRole('button', { name: /Play Come, Love Awaits You/ }));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ ids: ['aaaaaaaaaaa1'], startId: 'aaaaaaaaaaa1' }));

    fireEvent.change(input, { target: { value: 'hmarie777' } });            // a maker
    expect(rowOf('Come, Love Awaits You')).toBeTruthy();
    fireEvent.change(input, { target: { value: 'the letter' } });           // a letter's title
    expect(rowOf('The Letter')).toBeTruthy();
    fireEvent.change(input, { target: { value: 'zzzz' } });
    expect(screen.getByRole('heading', { name: 'No song with those words' })).toBeTruthy();   // songs-modern: the empty state, a headline and its one line
    expect(screen.getByText('Try a word from the letter.')).toBeTruthy();
  });

  it('a row whose song is playing is marked current and says Pause, and a tap pauses rather than restarting', () => {
    setPlayerState({ queue: [{ key: 'song:aaaaaaaaaaa2', url: 'x' }], qi: 0, status: 'playing', time: 3, duration: 100 });
    renderScreen([{ k: 'list', v: 'col:wtlb1' }]);
    const row = rowOf('Come, Love Awaits You');
    expect(row.className).toContain('is-current');
    const button = within(row).getByRole('button', { name: 'Pause Come, Love Awaits You' });
    expect(button.getAttribute('aria-current')).toBe('true');
    fireEvent.click(button);
    expect(player.toggle).toHaveBeenCalledTimes(1);
    expect(player.playSongs).not.toHaveBeenCalled();
  });

  it('shows New from the flock, Your songs as tiles, and the volumes as cards', () => {
    const { props } = renderScreen();
    expect(screen.getByRole('heading', { name: 'New from the flock' })).toBeTruthy();
    expect(mineTile('Saved songs').textContent).toContain('None yet');
    expect(mineTile('Recently played').textContent).toContain('None yet');
    expect(screen.queryByText(/^On this phone/)).toBeNull();                       // Downloads is the one place to keep songs (U 8.6)
    const col = colCard('Words to Live By, Part One');
    expect(col.querySelector('.songs-col-n').textContent).toBe('1 song');            // as its page counts: songs, not versions
    fireEvent.click(col);
    expect(props.onReplaceTop).toHaveBeenCalledWith({ k: 'hub' });
    expect(props.onPush).toHaveBeenCalledWith({ k: 'list', v: 'col:wtlb1' });
    // fam-d's only song has no shard: nothing to hear, so no shelf that opens onto it.
    expect(screen.queryByRole('button', { name: /Flock originals and prayers/ })).toBeNull();
  });

  it('Your songs counts the saved and recent songs and opens their lists', () => {
    installGlobals({ saved: ['aaaaaaaaaaa1', 'ccccccccccc2'], recent: ['bbbbbbbbbbb1'] });
    const { props } = renderScreen();
    expect(mineTile('Saved songs').querySelector('.songs-mine-value').textContent).toBe('2 songs');
    fireEvent.click(mineTile('Recently played'));
    expect(props.onPush).toHaveBeenCalledWith({ k: 'list', v: 'recent' });
  });

  it('leaving a sound’s page keeps its Find box, so Back returns to the same results', () => {
    const { props } = renderScreen([{ k: 'hub' }, { k: 'hub', st: 'worship' }]);
    fireEvent.change(screen.getByPlaceholderText('Find a song in Worship'), { target: { value: 'the letter' } });
    fireEvent.click(within(rowOf('The Letter')).getByRole('button', { name: /^More for/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /song page|versions/i }));
    expect(props.onReplaceTop).toHaveBeenCalledWith({ k: 'hub', st: 'worship', q: 'the letter' });
  });

  it('a hub frame opened from Search arrives with its Find box filled', () => {
    renderScreen([{ k: 'hub', q: 'love awaits' }]);
    expect(screen.getByPlaceholderText('Song, letter or songwriter').value).toBe('love awaits');
    expect(rowOf('Come, Love Awaits You')).toBeTruthy();
  });
});

describe('AudioSongsScreen -- lists', () => {
  it('a collection lists its songs with Play all, and the bar\'s Back names the hub', () => {
    const { props } = renderScreen([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }]);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Words to Live By, Part One']);   // the bar's title, no hero
    fireEvent.click(screen.getByRole('button', { name: 'Back to Songs of the Letters' }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Play all/ }));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ ids: ['aaaaaaaaaaa1'], shuffle: false }));
    expect(screen.queryByRole('button', { name: /^Download all/ })).toBeNull();          // Downloads is the one place to keep songs (U 8.6)
  });

  /* n3-09 (sweep 2): the header counted every VERSION ("109 songs" for WTLB Part
     One) while Play all plays one song per family (55). It now names both. */
  it('(n3-09) a collection header counts its songs and, apart, their versions', () => {
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }]);
    const intro = document.querySelector('.songs-intro').textContent;
    expect(intro).toMatch(/^1 song · 2 versions · /);
  });

  /* n3-09: New from the flock sorted every version by date, so a song new in three
     versions filled three of its places. One place per song now. */
  it('(n3-09) New from the flock lists a song once, whatever its versions', () => {
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'new' }]);
    const titles = [...document.querySelectorAll('.songs-section .ui-row-title')].map((e) => e.textContent);
    expect(titles.length).toBeGreaterThan(0);
    expect(titles.filter((t) => t === 'Come, Love Awaits You').length).toBe(1);
  });

  it('a letter\'s list never shows a low-confidence song, and leads with that letter\'s version', () => {
    renderScreen([{ k: 'list', v: 'letter:one:the-letter' }]);
    const row = rowOf('The Letter');
    expect(row).toBeTruthy();                                                         // led by c2 (medium); c1 is a low link
    fireEvent.click(within(row).getByRole('button', { name: /Play The Letter/ }));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ ids: ['ccccccccccc2'], startId: 'ccccccccccc2' }));
  });

  it('saved songs resolve a hidden duplicate to its kept twin; an empty shelf says what to do', () => {
    installGlobals({ saved: ['aaaaaaaaaaa3'] });
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'saved' }]);
    const row = rowOf('Come, Love Awaits You');
    fireEvent.click(within(row).getByRole('button', { name: /Play/ }));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ ids: ['aaaaaaaaaaa2'], startId: 'aaaaaaaaaaa2' }));
    cleanup();
    installGlobals({ recent: [] });
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'recent' }]);
    expect(screen.getByText('Songs you play are listed here.')).toBeTruthy();
  });
});

describe('AudioSongsScreen -- the song page (final-03)', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ v: 1, synced: true, lines: [{ t: 'Come, love awaits you', s: 1, e: 2 }] }) }));
    library.isSongSaved = vi.fn(() => false);
    library.toggleSongSaved = vi.fn();
    window.__openAudioText = vi.fn();
  });
  afterEach(() => { delete window.__openAudioText; });

  /* n3-08 (sweep 2): the page's Save looked at and toggled the family's first
     version only, while the desk saves the version playing. Saved from the desk
     as its second version, the song showed "Save" on its page, and tapping it
     saved a second copy. The page now counts any version saved, and unsaving
     clears the ones it holds. */
  it('(n3-08) the page shows Saved when any version is saved, and unsaving clears that version', () => {
    library.isSongSaved = vi.fn((id) => id === 'aaaaaaaaaaa2');
    renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-a' }]);
    const save = document.querySelector('.song-page-save');
    expect(save.textContent).toBe('Saved');
    fireEvent.click(save);
    expect(library.toggleSongSaved).toHaveBeenCalledTimes(1);
    expect(library.toggleSongSaved).toHaveBeenCalledWith('aaaaaaaaaaa2');
  });

  // Sweep 2026-10-13 (readalong low): Save said its state twice ("Saved" AND aria-pressed), so a screen reader heard
  // "Saved, toggle button, pressed". The words carry the state; a toggle whose label changes takes no aria-pressed.
  it('the page Save names its state in words only', () => {
    library.isSongSaved = vi.fn(() => false);
    renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-a' }]);
    const save = document.querySelector('.song-page-save');
    expect(save.textContent).toBe('Save');
    expect(save.hasAttribute('aria-pressed')).toBe(false);
    cleanup();
    library.isSongSaved = vi.fn(() => true);
    renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-a' }]);
    const saved = document.querySelector('.song-page-save');
    expect(saved.textContent).toBe('Saved');
    expect(saved.hasAttribute('aria-pressed')).toBe(false);
  });

  it('a row PLAYS on a tap (W-02); its menu opens the song page; the page names its versions, its letter and its makers', async () => {
    const { props } = renderScreen([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }]);
    const row = rowOf('Come, Love Awaits You');
    expect(row.querySelector('.ui-row-meta').textContent).toContain('2\u00a0versions');
    expect(within(row).queryByRole('button', { name: /versions/ })).toBeNull();      // no "N versions ›" link on the row
    fireEvent.click(within(row).getByRole('button', { name: 'Play Come, Love Awaits You' }));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ startId: 'aaaaaaaaaaa1' }));
    expect(props.onPush).not.toHaveBeenCalled();
    fireEvent.click(within(row).getByRole('button', { name: 'More for Come, Love Awaits You' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Song page and lyrics' }));
    expect(props.onPush).toHaveBeenCalledWith({ k: 'song', v: 'fam-a' });
    expect(screen.queryByRole('dialog')).toBeNull();
    player.playSongs.mockClear();
    cleanup();

    renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-a' }]);
    expect(barTitle()).toBe('Song');
    expect(screen.getByRole('button', { name: 'Back to Songs of the Letters' })).toBeTruthy();
    expect(document.querySelector('.song-page h1').textContent).toBe('Come, Love Awaits You');
    expect(document.querySelector('.song-page-line').textContent).toBe('2 versions · made with Suno by hmarie777 and others');
    const about = screen.getByRole('group', { name: 'About this song' });
    const letterRow = within(about).getByRole('button', { name: /Come, Love Awaits You \(the letter\)/ });
    expect(letterRow.textContent).toContain('From the letter');
    expect(letterRow.querySelector('.ui-row-meta').textContent).toBe('Words to Live By, Part One');
    fireEvent.click(letterRow);
    expect(window.__openAudioText).toHaveBeenCalledWith({ key: 'wtlb1:come-love-awaits-you', title: 'Come, Love Awaits You (the letter)' });
    expect(screen.queryByRole('button', { name: /Keep/ })).toBeNull();                // Downloads is the one place to keep songs (U 8.6)
    fireEvent.click(screen.getByRole('button', { name: /^Play$/ }));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ filter: { family: 'fam-a' }, startId: 'aaaaaaaaaaa1' }));
    fireEvent.click(screen.getByRole('button', { name: /Play Come, Love Awaits You, Pop/ }));
    expect(player.playSongs).toHaveBeenLastCalledWith(expect.objectContaining({ startId: 'aaaaaaaaaaa2' }));
    fireEvent.click(document.querySelector('.song-page-save'));
    expect(library.toggleSongSaved).toHaveBeenCalledWith('aaaaaaaaaaa1');
    // The lyrics wait behind their row, which opens them.
    const lyricsRow = await screen.findByRole('button', { name: 'Show the lyrics of Come, Love Awaits You' });
    expect(screen.queryByRole('region', { name: 'Lyrics of Come, Love Awaits You' })).toBeNull();
    fireEvent.click(lyricsRow);
    expect(within(screen.getByRole('region', { name: 'Lyrics of Come, Love Awaits You' })).getByText('Come, love awaits you')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide the lyrics of Come, Love Awaits You' }));
    expect(screen.queryByRole('region', { name: 'Lyrics of Come, Love Awaits You' })).toBeNull();
  });
  it('the lyrics he was reading are open when he comes back from its letter', async () => {
    setReadingHost({ tab: () => ({ id: 't1' }), patch: () => {} });
    try {
      renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-a' }]);
      fireEvent.click(await screen.findByRole('button', { name: 'Show the lyrics of Come, Love Awaits You' }));
      cleanup();
      renderScreen([{ k: 'hub' }, { k: 'song', v: 'fam-a' }]);
      expect(await screen.findByRole('region', { name: 'Lyrics of Come, Love Awaits You' })).toBeTruthy();
    } finally { setReadingHost(null); _forgetViewsForTests(); }
  });

  // listen item 3: the star on the row saves it; its menu does not say Save a second time.
  it('a row\'s star saves it; its menu (⋯ or a long-press) opens its letter and has no second Save', () => {
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }]);
    const row = rowOf('Come, Love Awaits You');
    fireEvent.click(within(row).getByRole('button', { name: 'Save Come, Love Awaits You' }));
    expect(library.toggleSongSaved).toHaveBeenLastCalledWith('aaaaaaaaaaa1');
    fireEvent.contextMenu(row);
    const sheet = screen.getByRole('dialog', { name: 'Come, Love Awaits You' });
    expect(within(sheet).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(within(sheet).queryByRole('button', { name: 'Remove from Saved' })).toBeNull();
    fireEvent.click(document.querySelector('.select-sheet-backdrop'));
    fireEvent.click(within(row).getByRole('button', { name: 'More for Come, Love Awaits You' }));
    const letter = within(screen.getByRole('dialog')).getByRole('button', { name: /Open the letter/ });
    expect(letter.querySelector('.ui-row-meta').textContent).toBe('Come, Love Awaits You (the letter)');
    fireEvent.click(letter);
    expect(window.__openAudioText).toHaveBeenCalledWith({ key: 'wtlb1:come-love-awaits-you', title: 'Come, Love Awaits You (the letter)' });
  });

  it('a song with no letter says what its words are, and has no letter link', () => {
    renderScreen([{ k: 'song', v: 'fam-b' }]);
    expect(barTitle()).toBe('Song');
    expect(document.querySelector('.song-page-what').textContent).toBe('Inspired by the Letters');
    expect(document.querySelector('.song-page-line').textContent).toBe('3:00 · made with Suno by members of the flock');
    expect(screen.queryByRole('button', { name: /From the letter|Inspired by the letter/ })).toBeNull();
  });
});

describe('AudioSongsScreen -- letters read with music (final-06)', () => {
  beforeEach(() => {
    globalThis.AUDIO_ALTERNATES = { 'wtlb1:come-love-awaits-you': [['M', [['x']]]], 'one:the-letter': [['T', [['y']]]] };
    window.__openAudioText = vi.fn();
  });
  afterEach(() => { delete globalThis.AUDIO_ALTERNATES; delete window.__openAudioText; });

  it('lists the catalog readings and the reader-M letters in reading order; play is the READING in reader M', () => {
    renderScreen([{ k: 'hub' }, { k: 'readings' }]);
    expect(barTitle()).toBe('Letters read with music');
    const rows = [...document.querySelectorAll('.reading-row')];
    expect(rows.map((r) => r.querySelector('strong').textContent)).toEqual(['Come, Love Awaits You (the letter)', 'Blessed Are Those Who Worship Me']);
    expect(rows[1].textContent).toContain('3:16');                                   // the catalog's length
    fireEvent.click(within(rows[0]).getByRole('button', { name: /Play Come, Love Awaits You \(the letter\), read with music/ }));
    expect(player.playLetter).toHaveBeenCalledWith({ volKey: 'wtlb1', letter: { id: 'come-love-awaits-you', title: 'Come, Love Awaits You (the letter)' }, collectionLabel: 'Words to Live By, Part One', reader: 'M' });
    fireEvent.click(within(rows[1]).getByRole('button', { name: /Read along with/ }));
    expect(player.playLetter).toHaveBeenCalledTimes(2);
    expect(window.__openAudioText).toHaveBeenCalledWith({ key: 'blessed:blessed-are-those-who-worship-me', title: 'Blessed Are Those Who Worship Me' });
    expect(player.playSongs).not.toHaveBeenCalled();                                   // a reading, never a song
  });

  it('the hub shelf counts the letters and opens the list', () => {
    const { props } = renderScreen();
    const shelf = groupRow('More to hear', 'Letters read with music');
    expect(shelf.querySelector('.ui-row-value').textContent).toBe('2 letters');
    fireEvent.click(shelf);
    expect(props.onPush).toHaveBeenCalledWith({ k: 'readings' });
  });
});

describe('AudioSongsScreen -- states', () => {
  it('shows a skeleton while the catalog loads, and asks for it', () => {
    const load = vi.fn(() => new Promise(() => {}));
    installGlobals();
    globalThis.SongCatalog = { loaded: false, error: false, subscribe: () => () => {}, getVersion: () => 0, load };
    renderScreen();
    expect(screen.getByRole('status', { name: 'Loading songs' })).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('with no catalog anywhere it says songs need a connection the first time, and can try again', () => {
    const load = vi.fn(() => Promise.resolve(false));
    installGlobals();
    globalThis.SongCatalog = { loaded: false, error: true, subscribe: () => () => {}, getVersion: () => 0, load };
    renderScreen();
    expect(screen.getByText('The songs didn’t load. Check your connection, then try again.')).toBeTruthy();
    load.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(load).toHaveBeenCalledTimes(1);
  });
});

/* The verbatim gate (Corbin 2026-09-25): a song page may say its words are the letter's only when the song sings
   them, word for word. "Born Again" (Rock, hmarie777) sings wholly new lyrics and said "Words from the letter". */
describe('AudioSongsScreen -- the verbatim gate on the song page', () => {
  beforeEach(async () => {
    const { VERBATIM_FIXTURE } = await import('../../utils/song-catalog.fixture.js');
    _resetSongCatalogForTests();
    adoptSongCatalog(VERBATIM_FIXTURE);
    installGlobals();
    globalThis.COL_BY_KEY = new Map([
      ['three', { label: 'Volume Three', volKey: 'three' }],
      ['wtlb1', { label: 'Words to Live By, Part One', volKey: 'wtlb1' }],
    ]);
    globalThis.colLetterArr = (col) => (col.volKey === 'three' ? [{ id: 'born-again', title: 'Born Again' }]
      : [{ id: 'come-love-awaits-you', title: 'Come, Love Awaits You' }, { id: 'the-kingdom', title: 'The Kingdom' }]);
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ v: 1, synced: false, lines: [{ t: 'A line the song sings', s: 1, e: 2 }] }) }));
    library.isSongSaved = vi.fn(() => false);
    library.toggleSongSaved = vi.fn();
    window.__openAudioText = vi.fn();
  });
  afterEach(() => { delete window.__openAudioText; });

  /** The song page's letter row (title = the letter, meta = how the song uses it) and its Lyrics row, once the words land. */
  const aboutRows = async (title) => {
    const lyrics = await screen.findByRole('button', { name: 'Show the lyrics of ' + title });
    const letter = [...document.querySelectorAll('.song-page-about button')].find((b) => b !== lyrics && b.querySelector('.ui-row-title')) || null;
    fireEvent.click(lyrics);
    return { letter, lyrics };
  };

  it('(golden) "Born Again" says Inspired by the letter, keeps the way there, and never claims the letter\'s words', async () => {
    renderScreen([{ k: 'hub' }, { k: 'song', v: 'born-again' }]);
    const { letter, lyrics } = await aboutRows('Born Again');
    expect(letter.querySelector('.ui-row-title').textContent).toBe('Born Again');
    expect(letter.querySelector('.ui-row-over').textContent).toBe('Inspired by the letter');
    fireEvent.click(letter);
    expect(window.__openAudioText).toHaveBeenCalledWith({ key: 'three:born-again', title: 'Born Again' });
    expect(within(screen.getByRole('region', { name: 'Lyrics of Born Again' })).getByText('A line the song sings')).toBeTruthy();
    expect(lyrics.querySelector('.ui-row-meta').textContent).toBe('Lyrics transcribed from the song');
    const page = document.querySelector('.song-page').textContent;
    expect(page).not.toMatch(/From the letter/i);
    expect(page).not.toMatch(/Words from the letter/i);
  });

  it('a verbatim song says the Lord’s Word only over its name, and keeps From the letter', async () => {
    renderScreen([{ k: 'hub' }, { k: 'song', v: 'come-love-awaits-you' }]);
    const { letter, lyrics } = await aboutRows('Come, Love Awaits You');
    expect(letter.querySelector('.ui-row-title').textContent).toBe('Come, Love Awaits You');
    expect(letter.querySelector('.ui-row-over').textContent).toBe('From the letter');
    expect(screen.getByText('A line the song sings')).toBeTruthy();
    expect(document.querySelector('.song-page-what').textContent).toBe('The Lord’s Word only');
    expect(lyrics.querySelector('.ui-row-meta').textContent).toBe('Word for word\u00a0· lyrics transcribed');
  });

  it('a catalog row without vs claims nothing', async () => {
    globalThis.colLetterArr = () => [{ id: 'old-letter', title: 'Old Letter' }];
    globalThis.COL_BY_KEY = new Map([['one', { label: 'Volume One', volKey: 'one' }]]);
    renderScreen([{ k: 'hub' }, { k: 'song', v: 'no-vs' }]);
    const { letter, lyrics } = await aboutRows('Old Catalog Song');
    expect(letter.querySelector('.ui-row-title').textContent).toBe('Old Letter');
    expect(letter.querySelector('.ui-row-over').textContent).toBe('Inspired by the letter');
    expect(screen.getByText('A line the song sings')).toBeTruthy();
    expect(lyrics.querySelector('.ui-row-meta').textContent).toBe('Lyrics transcribed from the song');
  });

  it('the letter card\'s list ("sung:") holds only the verbatim versions; the song page\'s "letter:" list keeps every song', () => {
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'sung:wtlb1:the-kingdom' }]);
    fireEvent.click(screen.getByRole('button', { name: /Play all/i }));
    expect(player.playSongs).toHaveBeenCalledWith(expect.objectContaining({ ids: ['00000000cab2'] }));
    cleanup();
    player.playSongs.mockClear();
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'sung:three:born-again' }]);
    expect(rowOf('Born Again')).toBeNull();
    cleanup();
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'letter:three:born-again' }]);
    expect(rowOf('Born Again')).toBeTruthy();
  });
});
