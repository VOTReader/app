// @ts-nocheck -- classic-global screen contract, as AudioLibraryScreen.test.jsx.
/* THE STUDIES GET A DOORWAY IN THE LISTENING LIBRARY (listening item 4, 2026-09-22).
   The Bible/Letter Studies have recordings (Lamb of God 14 of 16 chapters, Purity 6 of 6, and Tim is recording
   the rest), but the Listening Library's Browse shelf had no way in: the 2026-09-22 walk looked for one and found
   COL_BY_KEY.get('study') false. The hub now carries one "Bible/Letter Studies" row (only once a study has a
   recording), the Studies screen lists every study in its reading order with an honest count and badge, and a
   study opens the same recordings screen a collection does, playing the study's chapters as one queue. */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const { player } = vi.hoisted(() => {
  const player = {
    subscribe: () => () => {},
    getVersion: () => 0,
    getShape: () => '0|',
    getState: () => ({ status: 'idle', queue: [], qi: 0, time: 0, duration: 0, rate: 1 }),
    collectionHasAudio: vi.fn(() => true),
    playableNow: () => true,
    hasAudio: vi.fn((volKey, id) => !!(globalThis.AUDIO_MANIFEST && globalThis.AUDIO_MANIFEST[volKey + ':' + id])),
    renditionsFor: vi.fn((volKey, item) => [{ reader: 'B', tracks: [{ key: volKey + ':' + item.id, url: 'u-' + item.id }] }]),
    sectionsFor: vi.fn(() => null),
    readerLabel: () => 'Read by Benjamin',
    playCollection: vi.fn(),
    playBibleBook: vi.fn(),
    playTrack: vi.fn(),
    toggle: vi.fn(),
  };
  return { player };
});
vi.mock('../../utils/audio-player.js', () => ({ AudioPlayer: player }));

import { AudioLibraryScreen } from './AudioLibraryScreen.jsx';
import { AudioStudiesScreen } from './AudioStudiesScreen.jsx';
import { AudioCollectionScreen } from './AudioCollectionScreen.jsx';
import * as Shelf from '../components/AudioShelf.jsx';
import * as AudioTrack from '../../utils/audio-track.js';
import * as AudioCoverage from '../../utils/audio-coverage.js';
import { AudioSeekSlider } from '../components/AudioSeekSlider.jsx';
import { CoverageBadge } from '../components/CoverageBadge.jsx';

const ch = (study, n, title) => ({ id: study + '-ch' + n, num: n, title });
const STUDIES = [
  { id: 'more-than-a-man', title: 'YAHUSHUA More Than a Man', chapters: [ch('more-than-a-man', 1, 'One'), ch('more-than-a-man', 2, 'Two'), ch('more-than-a-man', 3, 'Three')] },
  { id: 'lamb-of-god', title: 'YahuShua The Messiah, The Lamb of God', chapters: [ch('lamb-of-god', 0, 'Preface'), ch('lamb-of-god', 1, 'I Am The Passover'), ch('lamb-of-god', 2, 'Anointing')] },
  { id: 'purity', title: 'Purity - Bible/Letter Study', chapters: [ch('purity', 1, 'Purity One'), ch('purity', 2, 'Purity Two')] },
];
const MANIFEST = {
  'one:wide-path': [['idWide', 'B']],
  'study:lamb-of-god-ch1': [['l1', 'B']], 'study:lamb-of-god-ch2': [['l2', 'B']],
  'study:purity-ch1': [['p1', 'B']], 'study:purity-ch2': [['p2', 'B']],
};

function installGlobals({ manifest = MANIFEST, studies = STUDIES } = {}) {
  globalThis.ScreenLayout = ({ children, utility }) => <main>{utility ? <h1>{utility.title}</h1> : null}{children}</main>;
  globalThis.LibraryNav = () => null;
  Object.assign(globalThis, Shelf, AudioTrack, AudioCoverage, { AudioSeekSlider, CoverageBadge });
  globalThis.AudioPlayer = player;
  globalThis.COLLECTIONS = [{ volKey: 'one', cardId: 'vot-one-index', label: 'Volume One' }];
  globalThis.COL_BY_KEY = new Map([['one', { letterScreen: 'vot-one-letter' }]]);
  globalThis.AUDIO_MANIFEST = manifest;
  globalThis.BIBLE_AUDIO_MANIFEST = {};
  globalThis.BIBLE_STUDIES = studies;
  globalThis.AudioLibraryStore = {
    subscribe: () => () => {}, getVersion: () => 0, saved: () => [], recent: () => [],
    isSaved: () => false, toggleSaved: vi.fn(), clearRecent: vi.fn(), removeRecent: vi.fn(),
  };
}
const noop = () => {};
const common = { onSearch: noop, onHistory: noop, onSettings: noop, theme: 'dark', onThemeChange: noop };

beforeEach(() => { installGlobals(); player.playCollection.mockClear(); });
afterEach(() => {
  cleanup();
  for (const k of ['ScreenLayout', 'LibraryNav', 'AudioPlayer', 'COLLECTIONS', 'COL_BY_KEY', 'AUDIO_MANIFEST', 'BIBLE_AUDIO_MANIFEST', 'BIBLE_STUDIES', 'AudioLibraryStore']) delete globalThis[k];
});

describe('the Listening Library hub: one doorway for the studies', () => {
  it('shows the Studies door with the honest count, and it opens the studies', () => {
    const onOpenStudies = vi.fn();
    render(<AudioLibraryScreen onBack={noop} onOpenCollection={noop} onOpenVolumes={noop} onOpenSaved={noop} onOpenTrack={noop} onOpenStudies={onOpenStudies} {...common} />);
    const row = /** @type {any} */ (screen.getByRole('button', { name: /^Studies/ }));
    // '2 recorded' read as two CHAPTERS (Codex critique 3): it counts studies with audio.
    expect(row.textContent).toContain('2 of 3 read aloud');
    fireEvent.click(row);
    expect(onOpenStudies).toHaveBeenCalledTimes(1);
  });

  it('keeps the door its place while the studies are still coming, so nothing under it moves', () => {
    installGlobals({ studies: [] });
    render(<AudioLibraryScreen onBack={noop} onOpenCollection={noop} onOpenVolumes={noop} onOpenSaved={noop} onOpenTrack={noop} onOpenStudies={noop} {...common} />);
    expect(screen.getByRole('button', { name: /^Studies/ }).querySelector('.ui-door-line').textContent).toBe('\u00a0');
  });

  it('shows no studies row while no study has a recording (a doorway to nothing to hear)', () => {
    installGlobals({ manifest: { 'one:wide-path': [['idWide', 'B']] } });
    render(<AudioLibraryScreen onBack={noop} onOpenCollection={noop} onOpenVolumes={noop} onOpenSaved={noop} onOpenTrack={noop} onOpenStudies={noop} {...common} />);
    expect(screen.queryByRole('button', { name: /^Studies/ })).toBeNull();
  });
});

describe('the Listening Library hub: Downloads (item 8; downloads brief D3, picture 01)', () => {
  const U = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  function fakeStore(items, available = true) {
    globalThis.OfflineAudio = {
      subscribe: () => () => {}, getVersion: () => 0, available: () => available,
      items: () => items, totalBytes: () => items.reduce((n, i) => n + i.bytes, 0), statusOf: () => 'none', sizeOf: () => null,
    };
  }
  afterEach(() => { delete globalThis.OfflineAudio; });
  const hub = (onOpenOffline) => render(<AudioLibraryScreen onBack={noop} onOpenCollection={noop} onOpenVolumes={noop} onOpenSaved={noop} onOpenTrack={noop} onOpenStudies={noop} onOpenOffline={onOpenOffline} {...common} />);

  it('shows what the phone holds and opens it', () => {
    fakeStore([{ url: U('a'), key: 'one:a', title: 'A', bytes: 18_000_000, savedAt: 1 }, { url: U('b'), key: 'one:b', title: 'B', bytes: 12_000_000, savedAt: 2 }]);
    const onOpenOffline = vi.fn();
    hub(onOpenOffline);
    const row = screen.getByText('Downloads').closest('button');
    expect(row.textContent).toContain('2 recordings\u00a0· 30\u00a0MB');
    fireEvent.click(row);
    expect(onOpenOffline).toHaveBeenCalledTimes(1);
  });

  // Downloads brief section 7 item 15: it was hidden until the first download, so nobody found where they go.
  it('shows before the first download, saying what it is for, and is absent on the web', () => {
    fakeStore([]);
    hub(noop);
    expect(screen.getByText('Downloads')).toBeTruthy();
    expect(screen.getByText('For offline listening')).toBeTruthy();
    cleanup();
    fakeStore([{ url: U('a'), key: 'one:a', title: 'A', bytes: 1, savedAt: 1 }], false);
    hub(noop);
    expect(screen.queryByText('Downloads')).toBeNull();
  });
});

describe('the Studies screen (listen.html au-studies)', () => {
  const titles = (group) => [...screen.getByRole('group', { name: group }).querySelectorAll('.ui-row-title')].map((t) => t.textContent);

  it('With audio first, in reading order, each with its honest count, opening its recordings', () => {
    const onOpenStudy = vi.fn();
    render(<AudioStudiesScreen onBack={noop} onOpenStudy={onOpenStudy} onReadStudy={noop} />);
    expect(screen.getByRole('heading', { name: 'Studies' })).toBeTruthy();
    // a study is named as the Studies list names it: its name, less the "- Bible/Letter Study" its title ends in
    expect(titles('With audio')).toEqual(['Purity', STUDIES[1].title]);   // the order of the Studies page (12-22)
    expect(screen.getAllByText('2 parts · all recorded')).toHaveLength(2);   // the Lamb's preface has no number and is no part
    expect(screen.getByText('2 studies')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open ' + STUDIES[1].title }));
    expect(onOpenStudy).toHaveBeenCalledWith('lamb-of-god');
    fireEvent.click(screen.getByRole('button', { name: 'Play ' + STUDIES[2].title }));
    expect(player.playCollection).toHaveBeenCalledWith({ volKey: 'study', items: STUDIES[2].chapters, collectionLabel: STUDIES[2].title });
  });

  it('says as many parts as the study itself: The Lamb of God has 15 and a preface, 14 of them read (Astra, 12-25)', () => {
    const lamb = { ...STUDIES[1], chapters: Array.from({ length: 16 }, (_, n) => ch('lamb-of-god', n, 'Part ' + n)) };
    const read = Object.fromEntries(lamb.chapters.slice(1, 15).map((c) => ['study:' + c.id, [['x' + c.num, 'B']]]));
    globalThis.BIBLE_STUDIES = [lamb]; globalThis.AUDIO_MANIFEST = read;
    render(<AudioStudiesScreen onBack={noop} onOpenStudy={noop} onReadStudy={noop} />);
    expect(screen.getByText('15 parts · 14 recorded')).toBeTruthy();
  });

  it('the Matthew Study Bible is among them: 28 chapters, all recorded, played as his own reading (matthew-13)', () => {
    globalThis.AUDIO_MANIFEST = { ...MANIFEST, 'bible-tsot-matthew:matthew': [['m1', 'B', 'Chapter 1']] };
    const onOpenStudy = vi.fn();
    render(<AudioStudiesScreen onBack={noop} onOpenStudy={onOpenStudy} onReadStudy={noop} />);
    const row = screen.getByText('28 chapters · all recorded').closest('.ui-row') || document.body;
    expect(row.textContent).toContain('Matthew');
    fireEvent.click(screen.getByRole('button', { name: /^Open .*Matthew/ }));
    expect(onOpenStudy).toHaveBeenCalledWith('matthew-study');
    fireEvent.click(screen.getByRole('button', { name: /^Play .*Matthew/ }));
    expect(player.playBibleBook).toHaveBeenCalledWith(expect.objectContaining({ volKey: 'bible-tsot-matthew', bookId: 'matthew' }));
  });

  // Codex's critique of the built screen (2026-09-23), items 1, 2 and 5: a study with no recording opens to READ.
  it('To read: a study with no recording yet opens to read and never opens an empty recordings page', () => {
    const onOpenStudy = vi.fn();
    const onReadStudy = vi.fn();
    render(<AudioStudiesScreen onBack={noop} onOpenStudy={onOpenStudy} onReadStudy={onReadStudy} />);
    expect(titles('To read')).toEqual([STUDIES[0].title]);
    expect(screen.getByText('1 study')).toBeTruthy();
    const row = screen.getByText(STUDIES[0].title).closest('button');
    expect(row.textContent).toContain('3 chapters');
    expect(row.textContent).not.toContain('recorded');
    fireEvent.click(row);
    expect(onReadStudy).toHaveBeenCalledWith('more-than-a-man');
    expect(onOpenStudy).not.toHaveBeenCalled();
  });
});

describe('a study in the recordings screen', () => {
  it('a text-only part whose name takes two lines starts at the edge, as the line it stands in: a button centers its own', () => {
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'app.css'), 'utf8');
    expect(css.match(/\.audio-collection-text-only-link \{[^}]*\}/)?.[0]).toContain('text-align:left');
  });

  it('lists the recorded chapters, counts the rest, and plays the study as one queue', () => {
    const onOpenText = vi.fn();
    render(<AudioCollectionScreen volKey="study:lamb-of-god" onBack={noop} onOpenText={onOpenText} {...common} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('YahuShua The Messiah, The Lamb of God');
    expect(document.querySelector('.listen-sum').textContent).toBe('Bible/Letter Study · 2 parts');
    // Codex critique 4: the count names what a listener will skip, and each name opens its text.
    const skip = document.querySelector('.audio-collection-text-only');
    expect(skip.textContent).toBe('Text only: Preface');
    fireEvent.click(skip.querySelector('button'));
    expect(onOpenText).toHaveBeenCalledWith(expect.objectContaining({ key: 'study:lamb-of-god-ch0' }));
    // Each row: the chapter's number badge, then its title (the letters' shape).
    const rows = [...document.querySelectorAll('.listen-rec .ui-row-title')];
    expect(rows.map((n) => n.querySelector('.listen-rec-num').textContent)).toEqual(['Part 1, ', 'Part 2, ']);   // the word and the comma are for a voice: "1Chosen by God"
    expect(rows.map((n) => n.lastChild.textContent)).toEqual(['I Am The Passover', 'Anointing']);
    fireEvent.click(screen.getByText('Play all').closest('button'));
    expect(player.playCollection).toHaveBeenCalledWith(expect.objectContaining({ volKey: 'study', items: STUDIES[1].chapters, collectionLabel: STUDIES[1].title }));
  });
});

describe('a study in the recordings screen: many text-only chapters', () => {
  it('counts them instead of naming them past three', () => {
    const big = { id: 'big', title: 'Big Study', chapters: [1, 2, 3, 4, 5, 6].map((n) => ch('big', n, 'Ch ' + n)) };
    installGlobals({ studies: [...STUDIES, big], manifest: { ...MANIFEST, 'study:big-ch1': [['b1', 'B']], 'study:big-ch2': [['b2', 'B']] } });
    render(<AudioCollectionScreen volKey="study:big" onBack={noop} onOpenText={noop} {...common} />);
    expect(document.querySelector('.audio-collection-text-only').textContent).toBe('4 chapters are text only');
  });
});

/* n6-09 (sweep 2, 09-25): loadBibleStudies resolves false on a failed fetch, and the
   screen ignored it: "Loading the studies..." stayed up for good. It now says it
   could not load them and offers Try again, as StudiesHome does. */
describe('the Studies screen when the studies will not load (n6-09)', () => {
  afterEach(() => { delete window.loadBibleStudies; });

  it('says so and offers Try again, which loads them', async () => {
    globalThis.BIBLE_STUDIES = undefined;
    let ok = false;
    window.loadBibleStudies = vi.fn(() => {
      if (ok) globalThis.BIBLE_STUDIES = STUDIES;
      return Promise.resolve(ok);
    });
    render(<AudioStudiesScreen onBack={noop} onOpenStudy={noop} onReadStudy={noop} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/Loading the studies/)).toBeNull();
    expect(screen.getByText(/Couldn.t load the studies/)).toBeTruthy();
    ok = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(window.loadBibleStudies).toHaveBeenCalledTimes(2);
    expect(document.querySelectorAll('.listen-studies .ui-row').length).toBeGreaterThan(0);
  });
});
