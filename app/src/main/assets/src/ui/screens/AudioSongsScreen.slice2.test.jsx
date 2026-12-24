// @ts-nocheck -- classic-global screen contract is isolated here.
/* songs-sort slice 2 (Corbin 2026-11-27; pictures lanes/vot-ui/out/songs-sort/sheet-1..3, hub 18:02): the Playlists
   group on the catalog's basis (bs) with Not sorted yet last, By maker, a volume's chips, the keep sheet (one of each
   or every version, grow), kept playlists by name in Kept, and Share's ?songs= link. Counts come from the catalog. */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within, act } from '@testing-library/react';
import { webcrypto } from 'node:crypto';

const { player } = vi.hoisted(() => ({
  player: {
    subscribe: () => () => {}, getVersion: () => 0,
    getState: () => ({ queue: [], qi: 0, status: 'idle', time: 0, duration: 0 }),
    toggle: vi.fn(), playSongs: vi.fn(() => true), playLetter: vi.fn(),
  },
}));
vi.mock('../../utils/audio-player.js', () => ({ AudioPlayer: player }));
const { shareSpy } = vi.hoisted(() => ({ shareSpy: vi.fn(async () => 'copied-instead') }));
vi.mock('../../utils/copy-share.js', async (orig) => ({ ...(await orig()), shareAndSay: shareSpy }));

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
  /* The flaky first run (lw-engine-3, 2026-12-02): song-keep's availability() needs crypto.subtle (it hashes what it
     keeps). The hook's fast mode runs a file in a vmThreads context whose crypto is jsdom's, with no subtle, so
     availability() said 'none', no Keep button drew, and "Keep all" was not found; the full run (forks) has Node's
     crypto, so the retry passed. Give the screen a crypto with subtle in either pool. */
  if (!globalThis.crypto || !globalThis.crypto.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true, writable: true });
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
/** A row of a group by its title. */
function rowOf(group, title) {
  const g = [...document.querySelectorAll('.ui-group-wrap, section, .ui-group')].find((el) => el.querySelector('.ui-group-label, .section-label')?.textContent?.startsWith(group)) || document;
  return [...g.querySelectorAll('.ui-row')].find((r) => r.querySelector('.ui-row-title')?.textContent === title);
}

beforeEach(() => { _resetSongCatalogForTests(); adoptSongCatalog(SORTED); NetStatus._reset?.(); shareSpy.mockClear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); globalThis.fetch = realFetch; });

describe('the sets on the catalog\'s basis, Word first (Corbin 2026-12-02)', () => {
  it('the Lord’s Word only, then the flock’s own words with By maker; Not sorted yet is not offered', async () => {
    await install();
    renderScreen([{ k: 'hub' }]);
    const titles = (sel) => [...document.querySelectorAll(sel + ' .ui-row-title')].map((t) => t.textContent);
    // Here the one spoken song is in the maker's own words (inspired), so Spoken word has nothing to offer.
    expect(titles('.songs-word-rows')).toEqual(['The Letters, sung']);
    expect(titles('.songs-set-row')).toEqual([]);
    expect(titles('.songs-sets')).toEqual(['About a Letter', 'Inspired by the Letters', 'By songwriter']);
    expect(leads('unsorted').length).toBeGreaterThan(0);
    expect(screen.queryByText('Not sorted yet')).toBeNull();
  });

  it('a maker\'s songs read closest to the Word first, under the hub\'s section names', async () => {
    await install();
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'set:maker:Sky' }]);
    const sky = SongCatalog.songsInSet('maker:Sky');
    expect(sky.length).toBeGreaterThan(0);
    expect([...document.querySelectorAll('.songs-section .ui-label')].map((h) => h.textContent)).toEqual(['The Lord’s Word only']);
    cleanup();
    adoptSongCatalog({ ...SORTED, version: 'sorted.2', songs: SORTED.songs.map((s) => (s.id === 'bbbbbbbbbbb1' ? { ...s, cr: 'Sky' } : s)) });
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'set:maker:Sky' }]);
    expect([...document.querySelectorAll('.songs-section .ui-label')].map((h) => h.textContent)).toEqual(['The Lord’s Word only', 'In the flock’s own words']);
    expect([...document.querySelectorAll('.songs-row .ui-row-title')].map((t) => t.textContent)).toEqual(['The Letter', 'Lead Me To That Place']);
  });

  it('a shared link to a maker the catalog no longer names says so and leads on to the songs, not a bare page', async () => {
    await install();
    renderScreen([{ k: 'hub' }, { k: 'list', v: 'set:maker:Nobody By This Name' }]);
    expect(screen.getByText('No songs under this name')).toBeTruthy();
    expect(screen.getByText('Browse the songs')).toBeTruthy();
  });

  it('By maker lists each maker the catalog names, most songs first, and opens their songs', async () => {
    await install();
    const onPush = renderScreen([{ k: 'hub' }, { k: 'list', v: 'makers' }]);
    const makers = SongCatalog.songMakers();
    expect([...document.querySelectorAll('.songs-set-row .ui-row-title')].map((t) => t.textContent)).toEqual(makers.map((m) => m.name));
    // Corbin 2026-11-29: no maker was asked, so the page says nothing about what a maker has said
    expect(document.querySelector('.songs-screen').textContent).not.toMatch(/has said|may carry|agreed|permission/i);
    fireEvent.click(document.querySelector('.songs-set-row'));
    expect(onPush).toHaveBeenLastCalledWith({ k: 'list', v: 'set:maker:' + makers[0].name });
  });
});

describe('a volume\'s chips', () => {
  it('All, the Letter\'s words and About the Letter, each with its count; a chip replaces the frame', async () => {
    await install();
    const replace = vi.fn();
    render(<AudioSongsScreen route={[{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }]} onPush={vi.fn()} onReplaceTop={replace} onBack={vi.fn()} rootBackLabel="Home" />);
    const chips = [...document.querySelectorAll('.songs-set-chips .ui-chip')];
    expect(chips.map((c) => c.firstChild.textContent)).toEqual(['All', 'The Letter’s words', 'About the Letter']);
    expect(chips.map((c) => c.querySelector('.songs-chip-n')?.textContent || '')).toEqual(['', String(leads('col:wtlb1:words').length), String(leads('col:wtlb1:about').length)]);
    expect(chips[0].getAttribute('role')).toBe('radio');   // one of them at a time; TalkBack says which is checked
    expect(chips[0].getAttribute('aria-checked')).toBe('true');
    fireEvent.click(chips[2]);
    expect(replace).toHaveBeenLastCalledWith({ k: 'list', v: 'col:wtlb1', sp: 'about' });
  });

  it('on a chip, Play all and Keep follow it', async () => {
    await install();
    renderScreen([{ k: 'list', v: 'col:wtlb1', sp: 'about' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Play all' }));
    expect(player.playSongs).toHaveBeenLastCalledWith(expect.objectContaining({ ids: ids(leads('col:wtlb1:about')) }));
    expect(screen.getByRole('button', { name: new RegExp('^Download all ' + Parts.songCountLabel(leads('col:wtlb1:about').length)) })).toBeTruthy();
  });
});

describe('the keep sheet and kept playlists', () => {
  it('every version with the grow switch off: records the choice and keeps every version', async () => {
    await install();
    const keepSpy = vi.spyOn(SongKeep, 'keep').mockResolvedValue(undefined);
    renderScreen([{ k: 'list', v: 'set:words' }]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Download all / })); });
    const sheet = screen.getByRole('dialog', { name: 'Download to this phone' });
    const every = leads('words', false);
    if (every.length > leads('words').length) fireEvent.click(within(sheet).getByRole('button', { name: /^Every version/ }));
    fireEvent.click(within(sheet).getByRole('switch', { name: /Download new songs too/ }));
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: new RegExp('^Download ' + Parts.songCountLabel(every.length) + ' · ') })); });
    expect(library.setSongSet).toHaveBeenCalledWith('words', { all: every.length > leads('words').length, grow: false });
    expect(keepSpy).toHaveBeenCalledTimes(1);
    expect([...keepSpy.mock.calls[0][0]].sort()).toEqual(ids(every).sort());   // in reading order on the page
    expect(keepSpy.mock.calls[0][1]).toBe('keep-set-words');
  });

  it('Kept lists kept playlists by name with how far they have got; Forget leaves the songs', async () => {
    const words = ids(leads('words'));
    await install({ kept: words });
    library.sets = [{ k: 'words', all: false, grow: true, at: 1 }, { k: 'col:wtlb1:about', all: false, grow: false, at: 1 }];
    const onPush = renderScreen([{ k: 'list', v: 'kept' }]);
    const row = rowOf('Playlists', 'The Letters, sung');
    expect(row.querySelector('.ui-row-meta').textContent).toMatch(new RegExp('^All ' + words.length + ' on this phone'));
    expect(rowOf('Playlists', 'Words to Live By, Part One · About the Letter')).toBeTruthy();
    fireEvent.click(row.querySelector('.ui-row-main'));
    expect(onPush).toHaveBeenLastCalledWith({ k: 'list', v: 'set:words' });
    fireEvent.click(within(row).getByRole('button', { name: /^Remove The Letters, sung/ }));
    expect(library.removeSongSet).toHaveBeenCalledWith('words');
    expect(store.delete).not.toHaveBeenCalled();
  });

  it('Share sends the link that opens the app on this playlist', async () => {
    await install();
    renderScreen([{ k: 'list', v: 'set:maker:Sky' }]);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Share' })); });
    expect(shareSpy).toHaveBeenLastCalledWith(expect.stringMatching(/ · Songs of the Letters\nhttps:\/\/votreader\.github\.io\/app\/songs\?songs=maker:Sky$/));
  });

  it('a song is shared from its page and from its menu; the link opens that very version, first on its page (12-23)', async () => {
    await install();
    const fam = SONG_FIXTURE.families.find((f) => SongCatalog.versionsOf(SongCatalog.familyById(f.id)).length > 1);
    const [first, second] = SongCatalog.versionsOf(SongCatalog.familyById(fam.id));
    const link = (s) => fam.t + ' · Songs of the Letters\nhttps://votreader.github.io/app/song-' + fam.id + '?songs=col:' + fam.col + '&song=' + s.id;
    const share = async () => { await act(async () => { fireEvent.click(document.querySelector('.song-page .songs-share-btn')); }); };
    renderScreen([{ k: 'hub' }, { k: 'song', v: fam.id }]);
    await share();
    expect(shareSpy).toHaveBeenLastCalledWith(link(first));
    cleanup();
    renderScreen([{ k: 'hub' }, { k: 'song', v: second.id }]);
    expect(document.querySelector('.song-page h1').textContent).toBe(fam.t);
    await share();
    expect(shareSpy).toHaveBeenLastCalledWith(link(second));
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(player.playSongs).toHaveBeenLastCalledWith(expect.objectContaining({ startId: second.id }));
    cleanup();
    globalThis.ReactDOM = await import('react-dom');
    render(<Parts.SongMenuSheet song={second} title={fam.t} onClose={() => {}} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Share' })); });
    expect(shareSpy).toHaveBeenLastCalledWith(link(second));
  });
});
