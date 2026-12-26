// @ts-nocheck -- classic-global screen contract is isolated here.
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const { player, setPlayerState } = vi.hoisted(() => {
  let playerState;
  const player = {
    subscribe: () => () => {},
    getVersion: () => 0,
    getShape: () => '0|',
    getState: () => playerState,
    collectionHasAudio: vi.fn(() => true),
    readerLabel: () => null,
    toggle: vi.fn(),
    playTrack: vi.fn(),
    goesOnWith: vi.fn((t) => t),
    prev: vi.fn(),
    next: vi.fn(),
    seek: vi.fn(),
  };
  return { player, setPlayerState: (next) => { playerState = next; } };
});

vi.mock('../../utils/audio-player.js', () => ({ AudioPlayer: player }));

import { AudioLibraryScreen, continueTitle } from './AudioLibraryScreen.jsx';
import * as Shelf from '../components/AudioShelf.jsx';
import * as AudioTrack from '../../utils/audio-track.js';
import * as AudioCoverage from '../../utils/audio-coverage.js';
import { AudioSeekSlider } from '../components/AudioSeekSlider.jsx';
import { CoverageBadge } from '../components/CoverageBadge.jsx';
import { onFullPlayerRequest } from '../components/player-open.js';
import { SongKeep } from '../../utils/song-keep.js';

const savedTrack = {
  key: 'one:wide-path', title: 'The Wide Path', sub: 'Volume One', partLabel: 'Part 1',
  url: 'https://example.test/wide.mp3', readerCode: 'vot', savedAt: 1,
};
const recentTrack = {
  key: 'one:narrow-path', title: 'The Narrow Path', sub: 'Volume One', partLabel: null,
  url: 'https://example.test/narrow.mp3', readerCode: 'vot', playedAt: Date.now() - 60_000,
};

/** N distinct recent rows, newest first — for the Show-all fold. */
function manyRecent(count) {
  return Array.from({ length: count }, (_, i) => ({
    ...recentTrack,
    title: 'Recent ' + (i + 1),
    url: 'https://example.test/recent-' + i + '.mp3',
    playedAt: Date.now() - (i + 1) * 60_000,
  }));
}

function installGlobals({ saved = [savedTrack], recent = [recentTrack], activeSaved = true, votManifest = true } = {}) {
  globalThis.ScreenLayout = ({ children, navChildren, navEnd }) => <main><nav>{navChildren}{navEnd}</nav>{children}</main>;
  globalThis.LibraryNav = () => null;
  /* The bundle-d slots these screens read across the bundle boundary since
     landing 24 (AudioShelf's rows and icons, the seek slider, the coverage
     badge, the audio tables). They are installed from THIS file's graph, not
     a shared setup: the vi.mock above only reaches modules imported here, and
     a shelf row bound to the real player would call straight past the fake. */
  Object.assign(globalThis, Shelf, AudioTrack, AudioCoverage, { AudioSeekSlider, CoverageBadge });
  // The screen reads the player from its window slot now (bundle-h reaches
  // across to bundle-d's one player); this is the same fake, installed there.
  globalThis.AudioPlayer = player;
  globalThis.COLLECTIONS = [{ volKey: 'one', cardId: 'vot-one-index', label: 'Volume One' }];
  globalThis.COL_BY_KEY = new Map([['one', { letterScreen: 'vot-one-letter' }]]);
  delete globalThis.AUDIO_MANIFEST;
  if (votManifest) globalThis.AUDIO_MANIFEST = { 'one:wide-path': [['idWide', 'B']] };
  globalThis.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:genesis': [['g', '']], 'bible-brm-kjv:exodus': [['e', '']] };
  globalThis.AudioLibraryStore = {
    subscribe: () => () => {}, getVersion: () => 0,
    saved: () => saved, recent: () => recent,
    isSaved: (track) => activeSaved && !!track && track.url === savedTrack.url,
    toggleSaved: vi.fn(), clearRecent: vi.fn(), removeRecent: vi.fn(),
  };
}

function renderScreen(overrides = {}) {
  return render(
    <AudioLibraryScreen
      onBack={() => {}} onOpenCollection={() => {}} onOpenVolumes={() => {}} onOpenSaved={() => {}} onOpenTrack={() => {}}
      onSearch={() => {}} onHistory={() => {}} onSettings={() => {}}
      theme="dark" onThemeChange={() => {}}
      {...overrides}
    />
  );
}

beforeEach(() => {
  setPlayerState({ queue: [], qi: 0, status: 'idle', time: 0, duration: 0 });
  Object.values(player).forEach((value) => { if (typeof value === 'function' && 'mockClear' in value) value.mockClear(); });
  localStorage.removeItem('vot-audio-recent-open');
  installGlobals();
});

afterEach(() => {
  cleanup();
  delete globalThis.AudioPlayer;
  for (const key of ['ScreenLayout', 'LibraryNav', 'COLLECTIONS', 'COL_BY_KEY', 'AUDIO_MANIFEST', 'BIBLE_AUDIO_MANIFEST', 'AudioLibraryStore']) delete globalThis[key];
  localStorage.removeItem('vot-audio-recent-open');
});

/* The LISTEN tab's root (THE LOOK, 12-22): the card, the four doors, Your listening, Recently played. */

describe('AudioLibraryScreen -- the Listen root', () => {
  it('is a root titled Listen; Continue listening plays the newest recording; the saved row opens the shelf', () => {
    const onOpenSaved = vi.fn();
    renderScreen({ onOpenSaved });
    expect(screen.getByRole('heading', { level: 1, name: 'Listen' })).toBeTruthy();
    expect(screen.getByText('Continue listening')).toBeTruthy();
    expect(document.querySelector('.ui-lead .ui-door-name').textContent).toBe('The Narrow Path');   // no part label: the title alone
    expect(document.querySelector('.is-primary'), 'a quiet card, no filled button (Corbin 12-22)').toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play: The Narrow Path' }));
    expect(player.playTrack).toHaveBeenCalledWith(recentTrack);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Continue listening', 'Listen to', 'Your listening']);   // the card's recording is not listed again under it
    expect([...document.querySelectorAll('button.ui-door .ui-door-name')].map((n) => n.textContent)).toEqual(['The Volumes of Truth', 'The Bible', 'Studies']);   // the studies' file is not here yet: the door has its place
    // The saved shelf is a doorway, with its count.
    expect(screen.queryByText('The Wide Path')).toBeNull();
    const saved = screen.getByRole('button', { name: /^Saved/ });
    expect(saved.querySelector('.ui-row-value').textContent).toBe('1');
    fireEvent.click(saved);
    expect(onOpenSaved).toHaveBeenCalledTimes(1);
  });

  it('a recording heard to its end is not offered again: the card has the one after it', () => {
    const after = { ...recentTrack, title: 'The Next Letter', url: recentTrack.url.replace('.mp3', 'n.mp3') };
    player.goesOnWith.mockReturnValueOnce(after);
    renderScreen();
    fireEvent.click(screen.getByRole('button', { name: 'Play: The Next Letter' }));
    expect(player.playTrack).toHaveBeenLastCalledWith(after);
  });

  it('the next reading of a plan is played in the plan, and the card says which (12-23)', () => {
    const play = vi.fn(), inPlan = vi.fn(() => ({ facts: 'New Testament · Day 2', play }));
    player.playTrack.mockClear();
    renderScreen({ inPlan });
    expect(document.querySelector('.ui-lead').textContent).toMatch(/New\sTestament\s·\sDay\s2/);
    fireEvent.click(screen.getByRole('button', { name: 'Play: The Narrow Path' }));
    expect([inPlan.mock.calls[0][0], play.mock.calls.length, player.playTrack.mock.calls.length]).toEqual([recentTrack, 1, 0]);
  });

  // PL-LISTEN (REVIEW-listen 7): the row says "Recordings and songs you starred" and counted recordings only.
  it('the Saved row counts starred songs too', () => {
    globalThis.AudioLibraryStore.songSaved = () => ['s1', 's2', 's3'];
    renderScreen();
    expect(screen.getByRole('button', { name: /^Saved/ }).querySelector('.ui-row-value').textContent).toBe('4');
  });

  it('with nothing played yet the card says where to start, and there is no Recently played', () => {
    installGlobals({ recent: [], saved: [] });
    const onPlay = vi.fn();
    renderScreen({ startHere: { name: 'Chosen by God', facts: 'Volume One · Letter 1', onPlay } });
    expect(screen.queryByText('Continue listening')).toBeNull();
    expect(screen.queryByText('Recently played')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play: Chosen by God' }));
    fireEvent.click(screen.getByRole('button', { name: 'Listen: Chosen by God, Volume One, Letter 1' }));
    expect(onPlay).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: /^Saved/ }).textContent).toBe('SavedRecordings and songs you star');
  });

  it('a tap on a recent row plays it, as its play button does', () => {
    installGlobals({ recent: manyRecent(3) });
    renderScreen();
    fireEvent.click(screen.getByText('Recent 2'));
    fireEvent.click(screen.getByRole('button', { name: 'Play Recent 3' }));
    expect(player.playTrack.mock.calls.map(([t]) => t.title)).toEqual(['Recent 2', 'Recent 3']);
  });

  it('recently played is always open (no disclosure, listen.html au-root) and folds long trails behind Show all', () => {
    installGlobals({ recent: manyRecent(11) });
    renderScreen();
    expect(screen.getAllByText('Recent 1').length).toBeGreaterThan(0);
    expect(screen.queryByText('Recent 11')).toBeNull();           // beyond the preview
    fireEvent.click(screen.getByRole('button', { name: 'Show all 10' }));   // the newest is the card
    expect(screen.getByText('Recent 11')).toBeTruthy();

    expect(screen.queryByRole('button', { name: 'Collapse recently played' })).toBeNull();
    expect(screen.getByText('Recent 2')).toBeTruthy();
  });

  it('one doorway per source family: the Volumes together, the Bible on its own screen (au-bible)', () => {
    installGlobals({ votManifest: false });                       // lazy corpus not yet landed
    const onOpenBible = vi.fn();
    const onOpenVolumes = vi.fn();
    renderScreen({ onOpenBible, onOpenVolumes });
    expect(screen.queryByRole('button', { name: /^Volume One/ })).toBeNull();
    const volumesRow = screen.getByRole('button', { name: /The Volumes of Truth/ });
    expect(volumesRow.textContent).toContain('The letters, read aloud');
    fireEvent.click(volumesRow);
    expect(onOpenVolumes).toHaveBeenCalledTimes(1);
    expect(onOpenBible).not.toHaveBeenCalled();

    const bible = screen.getByRole('button', { name: /^The Bible/ });
    expect(bible.querySelector('.ui-door-line').textContent).toMatch(/^KJV\u00a0· NKJV\u00a0· WEB/);
    fireEvent.click(bible);
    expect(onOpenBible).toHaveBeenCalledTimes(1);
  });

  it('the active recording: its progress and pause', () => {
    setPlayerState({ queue: [savedTrack], qi: 0, status: 'playing', time: 48, duration: 120 });
    renderScreen();
    expect(screen.getByText('Continue listening'), 'au-root: always Continue listening').toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open the player: The Wide Path, Part 1, Volume One, 1 min left' })).toBeTruthy();
    expect(document.querySelector('.ui-lead .ui-door-line').textContent).toBe('Volume One\u00a0· 1\u00a0min left');
    expect(/** @type {HTMLElement} */ (document.querySelector('.ui-lead .ui-progress > span')).style.width).toBe('40%');
    expect(screen.queryByRole('progressbar'), 'its button already says how much is left').toBeNull();
    cleanup();
    setPlayerState({ queue: [savedTrack], qi: 0, status: 'playing', time: 0, duration: 360, rate: 2 });
    renderScreen();
    expect(document.querySelector('.ui-lead .ui-door-line').textContent, 'at the speed it plays').toBe('Volume One\u00a0· 3\u00a0min left');
    fireEvent.click(screen.getByRole('button', { name: 'Pause: The Wide Path · Part 1' }));
    expect(player.toggle).toHaveBeenCalledTimes(1);
  });

  // FIXA (REVIEW-listen 1): the mini bar hides on this root, so the card is the way to the full player, and a failed
  // start says why here as the bar's line 2 would.
  it('while something is in the player, the card opens the full player and says why a start failed', () => {
    setPlayerState({ queue: [savedTrack], qi: 0, status: 'playing', time: 48, duration: 120 });
    const asked = vi.fn();
    const off = onFullPlayerRequest(asked);
    try {
      renderScreen();
      fireEvent.click(screen.getByRole('button', { name: /^Open the player: The Wide Path, Part 1/ }));
      expect(asked).toHaveBeenCalledTimes(1);
      cleanup();
      setPlayerState({ queue: [savedTrack], qi: 0, status: 'paused', failed: 'signal', time: 48, duration: 120 });
      renderScreen();
      expect(screen.getByText('You’re offline. Your place is kept.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Open the player: The Wide Path, Part 1, You’re offline. Your place is kept' })).toBeTruthy();
    } finally { off(); }
  });

  it('with nothing in the player, the card has nothing to open: its words play the newest recording, as a row does', () => {
    renderScreen();
    expect(screen.queryByRole('button', { name: /^Open the player/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Listen: The Narrow Path/ }));
    expect(player.playTrack).toHaveBeenCalledWith(recentTrack);
  });

  it('the Continue title says a Bible chapter once ("Genesis 1"), and a letter’s part', () => {
    expect(continueTitle({ title: 'Genesis 1', partLabel: 'Chapter 1' })).toBe('Genesis 1');
    expect(continueTitle({ title: 'The Wide Path', partLabel: 'Part 2' })).toBe('The Wide Path · Part 2');
    expect(continueTitle({ title: 'The Narrow Path', partLabel: null })).toBe('The Narrow Path');
    // a song's label is its sounds, take and songwriter: the card's second line names who made it
    expect(continueTitle({ key: 'song:aaaaaaaaaaa1', title: 'I AM', partLabel: 'Rock · Take 2 · Yah’s Beats' })).toBe('I AM');
  });

  it('drops one recent row without clearing the whole trail', () => {
    installGlobals({ recent: [recentTrack, savedTrack] });
    renderScreen();
    fireEvent.click(screen.getByRole('button', { name: 'Remove The Wide Path from recently played' }));
    expect(globalThis.AudioLibraryStore.removeRecent).toHaveBeenCalledWith(savedTrack.url);
    expect(globalThis.AudioLibraryStore.clearRecent).not.toHaveBeenCalled();
  });
});

// s18.8 (n101): Clear history emptied the list at one tap; now a 5 s Undo puts it back.
describe('AudioLibraryScreen -- Clear history has an Undo', () => {
  it('Clear history offers Undo, and Undo restores the cleared rows', () => {
    installGlobals({ recent: [recentTrack, savedTrack] });
    const gone = [recentTrack, savedTrack];
    globalThis.AudioLibraryStore.clearRecent = vi.fn(() => gone);
    globalThis.AudioLibraryStore.restoreRecent = vi.fn();
    renderScreen();
    fireEvent.click(screen.getByRole('button', { name: 'Clear recently played' }));
    const toast = document.getElementById('vot-toast-history-cleared');
    expect(toast.textContent).toBe('Recently played clearedUndo');
    fireEvent.click(toast.querySelector('.vot-undo-btn'));
    expect(globalThis.AudioLibraryStore.restoreRecent).toHaveBeenCalledWith(gone);
  });
});

describe('AudioLibraryScreen -- the offline line counts what is on the phone (RC.2)', () => {
  const setOnline = (v) => Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => v });
  const offlineWith = (n) => {
    setOnline(false);
    globalThis.OfflineAudio = {
      available: () => true, subscribe: () => () => {}, getVersion: () => 0, news: () => null, statusOf: () => 'none',
      items: () => Array.from({ length: n }, (_, i) => ({ url: 'https://example.test/' + i + '.mp3', bytes: 1, savedAt: i })),
      pending: () => ({ busy: 0 }), totalBytes: () => n,
    };
  };
  afterEach(() => { delete globalThis.OfflineAudio; setOnline(true); });
  const line = () => document.querySelector('.offline-note').textContent;

  it('with nothing saved, it says so instead of promising recordings that still play', () => {
    offlineWith(0);
    renderScreen();
    expect(line()).toBe('You’re offline. No recordings are saved on this phone yet.');
  });

  it('counts the recordings that do still play', () => {
    offlineWith(2);
    renderScreen();
    expect(line()).toBe('You’re offline. 2 recordings on this phone still play.');
    cleanup();
    const keptSongs = vi.spyOn(SongKeep, 'keptIds').mockReturnValue(['a']);
    renderScreen();
    expect(line()).toBe('You’re offline. 2 recordings and 1 song on this phone still play.');
    keptSongs.mockRestore();
    cleanup();
    offlineWith(1);
    renderScreen();
    expect(line()).toBe('You’re offline. 1 recording on this phone still plays.');
  });
});

describe('AudioLibraryScreen -- the Downloads line speaks the dl-rework queue', () => {
  /* The Listen root's "On this phone > Downloads" line is the Downloads strip's first line (stripModel), so the
     rework's queue (batch counts, the will-try-again list) reaches the three-tab Listen screen. */
  const store = (over) => {
    globalThis.OfflineAudio = {
      available: () => true, subscribe: () => () => {}, getVersion: () => 0, news: () => null, statusOf: () => 'none',
      items: () => [], pending: () => ({ busy: 0, failed: [] }), totalBytes: () => 0, later: () => [],
      ...over,
    };
  };
  afterEach(() => { delete globalThis.OfflineAudio; });
  const sub = () => document.querySelector('.listen-downloads').textContent;

  it('counts a running batch with the bytes left', () => {
    store({
      pending: () => ({ busy: 3, failed: [] }), left: () => ({ count: 27, bytes: 191_000_000 }),
      batch: () => ({ done: 3, total: 30 }),
    });
    renderScreen();
    expect(sub()).toContain('Downloading\u00a0· 3 of 30 recordings\u00a0· 191\u00a0MB left');
  });

  it('names what did not download yet when only the will-try-again list is left', () => {
    store({ pending: () => ({ busy: 0, failed: [{ url: 'a' }, { url: 'b' }] }), left: () => ({ count: 0, bytes: 0 }) });
    renderScreen();
    expect(sub()).toContain('Didn’t download yet\u00a0· 2 recordings');
  });

  it('with nothing on its way, says what is on the phone', () => {
    store({ items: () => [savedTrack], totalBytes: () => 5 * 1024 * 1024 });
    renderScreen();
    expect(sub()).toContain('1 recording\u00a0· ');
  });
});

describe('AudioLibraryScreen -- the read-along badge', () => {
  /* Songs of the Letters (L2): one row under the Volumes, the real count once the catalog is in. */
  it('offers Songs of the Letters as a row that names its songs and opens the hub', () => {
    const load = vi.fn(() => Promise.resolve(true));
    globalThis.SongCatalog = { loaded: false, subscribe: () => () => {}, getVersion: () => 0, load, familiesFor: () => [] };
    globalThis.songCountLabel = (n) => n.toLocaleString('en-US') + (n === 1 ? ' song' : ' songs');
    const onOpenSongs = vi.fn();
    const first = renderScreen({ onOpenSongs });
    expect(load).toHaveBeenCalledTimes(1);                        // the hub warms the catalog a tap before Songs
    let row = screen.getByRole('button', { name: /Songs of the Letters/ });
    expect(row.textContent).toContain('Made by the flock');
    first.unmount();

    globalThis.SongCatalog = { loaded: true, subscribe: () => () => {}, getVersion: () => 1, load, familiesFor: () => Array.from({ length: 1082 }, () => ({})) };
    renderScreen({ onOpenSongs });
    row = screen.getByRole('button', { name: /Songs of the Letters/ });
    expect(row.textContent).toContain('1,082 songs\u00a0· made by the flock');   // the Songs page's own number: a song in several versions is one
    fireEvent.click(row);
    expect(onOpenSongs).toHaveBeenCalledTimes(1);
    delete globalThis.SongCatalog;
    delete globalThis.songCountLabel;
  });
});
