// @ts-nocheck -- a screen drawn whole, over the real catalog, keep and files modules.
/* Songs, its pages (12-24): the first page, a list with its strip, how it narrows, finding, a reader's own, Download, and a
   frame that names one song. The player and the store of kept songs are stand-ins; the catalog is a small one of its own. */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import * as ReactDOM from 'react-dom';
import { cleanup, fireEvent, render, screen, within, act } from '@testing-library/react';

const { player, opened } = vi.hoisted(() => {
  const st = { queue: [], qi: 0, status: 'idle' }, subs = new Set();
  return {
    opened: { n: 0 },
    player: {
      st, subs, subscribe: (cb) => { subs.add(cb); return () => subs.delete(cb); }, getVersion: () => 0, getShape: () => '', getState: () => st,
      playSongs: vi.fn(() => true), holdSong: vi.fn(() => true), toggle: vi.fn(),
      on(id, status = 'playing') { st.queue = id ? [{ key: 'song:' + id }] : []; st.status = id ? status : 'idle'; subs.forEach((cb) => cb()); },
    },
  };
});
vi.mock('../../utils/audio-player.js', () => ({ AudioPlayer: player, AUDIO_TOAST_ID: 'vot-audio-toast' }));
vi.mock('../components/player-open.js', () => ({ requestFullPlayer: () => { opened.n += 1; return true; }, onFullPlayerRequest: () => () => {} }));

import { AudioSongsScreen, songsFrameTitle } from './AudioSongsScreen.jsx';
import { SongKeep, formatSongBytes } from '../../utils/song-keep.js';
import { SongFiles } from '../../utils/song-files.js';
import { SongVotes } from '../../utils/song-votes.js';
import { SongCatalog, adoptSongCatalog, _resetSongCatalogForTests } from '../../utils/song-catalog.js';
import { TAKES_FIXTURE } from '../../utils/song-catalog.fixture.js';
import { songOfTheDay, songsOf } from '../../utils/song-places.js';
import { NetStatus } from '../../utils/net-status.js';
import { utilityNav } from '../components/RootNav.jsx';
import { seriousViolations } from '../a11y/axe-run.js';

const id = (n) => ('000000000000' + n.toString(16)).slice(-12);
const LETTER = { k: 'letter', id: 'one:first', c: 'h' }, SECOND = { k: 'letter', id: 'two:second', c: 'h' };
const song = (n, f, t, cr, g, o = {}) => ({ id: id(n), f, t, cr, g, st: [g], v: g, d: 100, b: 1e6, sh: 1, lyr: 2, fs: '2026-01-01', bs: 'original', w: 'own', src: { k: 'none' }, ...o });
const word = { bs: 'letter-words', w: 'only', k: 'letter', vs: true };
const RAW = {
  schema: 1, version: 't', generated: '2026-12-24T00:00:00Z', styles: { spanish: 'Spanish' },
  songs: [
    song(1, 'come', 'Come', 'Ann', 'folk', { ...word, src: LETTER }), song(2, 'come', 'Come (take 2)', 'Ann', 'rock', { ...word, src: LETTER }),
    song(3, 'come', 'Come', 'Ben', 'rock', { ...word, src: LETTER }), song(4, 'come', 'Come', null, 'folk', { ...word, src: LETTER }),
    song(5, 'hear', 'Hear', 'Ann', 'rock', { ...word, src: SECOND }), song(6, 'said', 'Said', 'Ben', 'ambient', { ...word, src: SECOND, dv: 'spoken-music' }),
    song(7, 'verse', 'Verse', 'Ann', 'folk', { ...word, bs: 'bible-words', k: 'bible', src: { k: 'bible', id: 'psalms:23', c: 'h' } }),
    song(8, 'mixed', 'Mixed', 'Ben', 'rock', { bs: 'letter-words', bs2: 'inspired', w: 'part', k: 'letter', src: SECOND }),
    song(9, 'home-a', 'Home', 'Ann', 'rock', { fs: '2026-02-02' }), song(10, 'home-b', 'Home', 'Ann', 'folk', { fs: '2026-02-01' }),
    song(11, 'about', 'About it', 'Cid', 'pop', { bs: 'letter-inspired', src: LETTER, lang: 'es' }),
  ],
  families: [['come', 'Come', 'one'], ['hear', 'Hear', 'two'], ['said', 'Said', 'two'], ['verse', 'Verse', 'bible'], ['mixed', 'Mixed', 'two'],
    ['home-a', 'Home', 'originals'], ['home-b', 'Home', 'originals'], ['about', 'About it', 'one']].map(([i, t, col]) => ({ id: i, t, col, src: { k: 'none' } })),
  readings: [],
  zips: { words: { u: 'https://x.org/w.zip', b: 5e8, n: 2 }, originals: { b: 2e9, n: 2, p: [{ u: 'https://x.org/o1.zip', b: 1e9, n: 1 }, { u: 'https://x.org/o2.zip', b: 1e9, n: 1 }] }, 'maker:Ann': { u: 'https://x.org/a.zip', b: 3e8, n: 5 }, 'col:one': { u: 'https://x.org/one.zip', b: 2e8, n: 3 } },
};

let library, kept, hrefs;
async function install(o = {}) {
  kept = new Map((o.kept || []).map((x) => [x, { id: x, bytes: 1e6, keptAt: 1 }]));
  globalThis.ScreenLayout = ({ children, utility, hideTabsBtn }) => <main><nav>{utilityNav(utility)}{hideTabsBtn ? null : 'tabs'}</nav>{children}</main>;
  globalThis.ReactDOM = ReactDOM; globalThis.useModalRegistry = () => {}; globalThis.useFocusTrap = () => null;
  globalThis.COL_BY_KEY = new Map([['one', { label: 'Volume One', arr: [{ id: 'first', title: 'The First' }] }], ['two', { label: 'Volume Two', arr: [{ id: 'other' }, { id: 'second', title: 'The Second' }] }]]);
  globalThis.colLetterArr = (c) => c.arr;
  if (!globalThis.indexedDB) globalThis.indexedDB = {};
  globalThis.OfflineSongsStore = { all: async () => [...kept.values()], get: async (k) => kept.get(k) || null, put: async (r) => { kept.set(r.id, r); }, delete: async (k) => { kept.delete(k); } };
  library = {
    v: 0, subscribe: () => () => {}, getVersion: () => library.v, songSaved: () => o.saved || [], songRecent: () => o.recent || [], isSongSaved: (x) => (o.saved || []).includes(x),
    toggleSongSaved: vi.fn(), songKept: () => o.listed || o.kept || [], setSongsKept: () => {}, songSets: () => o.sets || [], setSongSet: vi.fn(), removeSongSet: vi.fn(),
  };
  globalThis.AudioLibraryStore = library;
  globalThis.AudioPlayer = player;   // the song lists hear it as it stands on the page (usePlayerShape)
  SongKeep._reset(); await SongKeep.ready();
}
const push = vi.fn(), replace = vi.fn(), back = vi.fn();
const draw = (...route) => render(<AudioSongsScreen route={route} onPush={push} onReplaceTop={replace} onBack={back} />);
const list = (v, o = {}) => draw({ k: 'hub' }, { k: 'list', v, ...o });
const b = (name, at = screen) => at.getByRole('button', { name });
const said = (el) => (el ? el.textContent : '').replace(/\u00a0/g, ' ');
const box = (name) => screen.getByRole('checkbox', { name });
const titles = () => [...document.querySelectorAll('.sg-row-title, .sg-card-title')].map((e) => e.textContent);
const headings = () => [...document.querySelectorAll('h2.ui-label')].map((e) => e.textContent);
const line = (title) => [...document.querySelectorAll('.sg-row')].find((r) => r.querySelector('.sg-row-title').textContent === title).querySelectorAll('.sg-row-line');
const lines = (title) => [...line(title)].map(said);

beforeEach(async () => {
  vi.clearAllMocks(); opened.n = 0; player.on(''); _resetSongCatalogForTests(); adoptSongCatalog(RAW); NetStatus._reset?.(); SongFiles._resetForTests();
  hrefs = []; vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { hrefs.push(this.href); });
  await install();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('the first page', () => {
  it('leads with the Lord’s Word only: play it, open it, and a song sung by several, a cover and a name for each person', () => {
    draw({ k: 'hub' });
    fireEvent.click(b('Play The Lord’s Word only'));
    expect(player.playSongs).toHaveBeenCalledWith({ ids: [1, 5, 6, 7].map(id), label: 'The Lord’s Word only', shuffle: false });
    fireEvent.click(b('The Lord’s Word only'));
    expect(push).toHaveBeenLastCalledWith({ k: 'list', v: 'set:only' });
    const faces = within(screen.getByRole('group', { name: 'Versions of Come' })).getAllByRole('button');
    expect(faces.map((f) => f.querySelector('.sg-face-name').textContent + ', ' + f.querySelector('.sg-face-word').textContent)).toEqual(['Ann, 2 versions', 'Ben, Rock', 'Name not known, Folk']);
    fireEvent.click(faces[1]);
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: [id(3)], label: 'Sung by several', startId: id(3) });
    expect(opened.n).toBe(1);
  });

  it('a cover opens its list; a sound nobody made has none; every person has one', () => {
    draw({ k: 'hub' });
    for (const [name, v] of [['Spoken', 'set:spoken'], ['Folk', 'snd:folk'], ['Spanish', 'snd:spanish'], ['Cid', 'set:maker:Cid'], ['Name not known', 'set:noname'], ['About a Letter', 'set:about'], ['All songs', 'set:all'], ['New', 'top:new']]) {
      fireEvent.click(b(name));
      expect(push).toHaveBeenLastCalledWith({ k: 'list', v });
    }
    expect(screen.queryByRole('button', { name: 'Reggae' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/loved|popular|playlists/i);
  });

  it('the songs of each volume have their shelf, before the sounds', () => {
    draw({ k: 'hub' });
    const parts = [...document.querySelectorAll('.sg-part h2')].map((h) => h.textContent);
    expect(parts.slice(0, 3)).toEqual(['The Lord’s Word only', 'Volumes', 'Sounds']);
    fireEvent.click(b('Volume Two'));
    expect(push).toHaveBeenLastCalledWith({ k: 'list', v: 'col:two' });
  });

  it('a shelf stands where it was left when the reader comes back to the page', () => {
    const shelf = (name) => b(name).closest('.sg-rail');
    const page = draw({ k: 'hub' });
    for (const [name, x] of [['Volume Two', 90], ['Cid', 240], [/^Mixed/, 310]]) { shelf(name).scrollLeft = x; fireEvent.scroll(shelf(name)); }
    page.unmount(); draw({ k: 'hub' });
    expect([shelf('Volume Two'), shelf('Cid'), shelf(/^Mixed/)].map((r) => r.scrollLeft)).toEqual([90, 240, 310]);
  });

  it('the star opens the reader’s own songs, the first list with something in it', async () => {
    draw({ k: 'hub' });
    fireEvent.click(b('Your songs'));
    expect(push).toHaveBeenLastCalledWith({ k: 'list', v: 'saved' });
    cleanup(); await install({ recent: [id(9)] }); draw({ k: 'hub' });
    fireEvent.click(b('Your songs'));
    expect(push).toHaveBeenLastCalledWith({ k: 'list', v: 'recent' });
  });

  it('another song of several stands there each day', () => {
    const one = { ...RAW, songs: RAW.songs.concat(song(20, 'hear', 'Hear', 'Ben', 'pop', { ...word, src: SECOND })) };
    adoptSongCatalog(one);
    const on = (d) => songOfTheDay(new Date(2026, 11, d))[0].f;
    expect([on(24), on(25), on(26)]).toEqual(['come', 'hear', 'come']);
  });
});

describe('a list', () => {
  it('its strip is its name and the way to the next; the arrow shows all of them', () => {
    list('snd:folk');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Folk');
    const strip = screen.getByRole('group', { name: 'Sounds' });
    expect(within(strip).getAllByRole('button').map((x) => x.textContent)).toEqual(['Folk', 'Rock', 'Pop', 'Calm', 'Spanish']);
    expect(b('Folk', within(strip)).getAttribute('aria-current')).toBe('page');
    fireEvent.click(b('Rock', within(strip)));
    expect(replace).toHaveBeenLastCalledWith({ k: 'list', v: 'snd:rock' });
    fireEvent.click(b('All: Sounds'));
    fireEvent.click(b(/^Calm/, within(screen.getByRole('dialog', { name: 'Sounds' }))));
    expect(replace).toHaveBeenLastCalledWith({ k: 'list', v: 'snd:ambient' });
  });

  it('the Word first, each part with its count; a row says who made it and where its words are from', () => {
    list('snd:rock');
    expect(headings()).toEqual(['The Lord’s Word only', 'Partly the Word', 'In the flock’s own words']);
    expect(titles()).toEqual(['Come', 'Hear', 'Mixed', 'Home']);
    expect(lines('Come')).toEqual(['Ann and others · 4 versions', 'Volume One · 1']);
    expect(lines('Mixed')).toEqual(['Ben', 'With words from Volume Two · 2']);
  });

  it('a song has one number of versions wherever it stands, the one its page says; what a list plays stays its own', () => {
    list('set:only');
    expect(said(document.querySelector('.sg-card-n'))).toBe('4 versions');
    expect([...document.querySelectorAll('.sg-face-word')].map(said)).toEqual(['2 versions', 'Rock', 'Folk']);
    fireEvent.click(b('Play all'));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: [1, 5, 6, 7].map(id), label: 'The Lord’s Word only', shuffle: false });
    cleanup(); list('snd:folk');
    expect(lines('Come')[0]).toBe('Ann and others · 4 versions');
  });

  it('under one title the Letter sung, read aloud, in Spanish and a song about it are a row each, with the versions its own page has', () => {
    const more = [song(20, 'come', 'Come', 'Ben', 'pop', { src: LETTER }), song(21, 'come', 'Come', 'Eva', 'pop', { ...word, src: LETTER, lang: 'es' }),
      song(22, 'come', 'Come', 'Ann', 'ambient', { ...word, src: LETTER, dv: 'spoken-music' }), song(23, 'come', 'Come', null, 'ambient', { ...word, src: LETTER, dv: 'spoken-music' })];
    adoptSongCatalog({ ...RAW, songs: RAW.songs.concat(more) });
    list('set:only');
    expect(titles().slice(0, 3)).toEqual(['Come', 'Come', 'Come']);
    expect(said(document.querySelector('.sg-card-n'))).toBe('4 versions');
    expect([...document.querySelectorAll('.sg-face-word')].map(said)).toEqual(['2 versions', 'Rock', 'Folk']);
    expect([...document.querySelectorAll('.sg-row')].slice(0, 2).map((r) => [...r.querySelectorAll('.sg-row-line')].map(said))).toEqual([
      ['Eva', 'Volume One · 1 · Spanish'], ['Ann and another · 2 versions · Spoken', 'Volume One · 1']]);
    fireEvent.click(b('Play all'));
    expect(player.playSongs.mock.lastCall[0].ids).toEqual([1, 21, 22, 5, 6, 7].map(id));
    // His own words by that name are none of these, and stand with the flock's.
    cleanup(); list('set:maker:Ben');
    expect([...document.querySelectorAll('.sg-row')].map((r) => said(r.querySelector('.is-quiet')))).toEqual(['Volume One · 1', 'Volume Two · 2', 'With words from Volume Two · 2', 'Inspired by Volume One · 1']);
    // The one that is on lights its own row and no other.
    cleanup(); player.on(id(21)); list('set:only');
    expect([...document.querySelectorAll('.sg-row.is-current .is-quiet')].map(said)).toEqual(['Volume One · 1 · Spanish']);
    expect(document.querySelector('.sg-face.is-current')).toBeNull();
  });

  it('a person’s page counts what they made of a song, not everybody’s', () => {
    list('set:maker:Ann');
    expect(lines('Come')).toEqual(['2 versions', 'Volume One · 1']);
    cleanup(); list('set:maker:Ben');
    expect(lines('Come')).toEqual(['Volume One · 1']);
  });

  it('the Letter sung by another name is in a row of its own: neither says a number its page does not, both show there is more', () => {
    adoptSongCatalog({ ...RAW, songs: RAW.songs.concat(song(20, 'call', 'The Call', 'Cid', 'pop', { ...word, src: LETTER })) });
    list('snd:folk');
    expect(lines('Come')[0]).toBe('Ann and others');
    cleanup(); list('snd:pop');
    expect(lines('The Call')[0]).toBe('Cid');
    expect(line('The Call')[0].closest('.sg-row').querySelectorAll('.sg-edge').length).toBe(2);
  });

  it('one letter by several names: the whole letter first, and a song that sings only a part of it says so', () => {
    globalThis.COL_BY_KEY.get('one').arr.push({ id: 'i-am', title: 'And He Shall Be Called I AM' });
    adoptSongCatalog(TAKES_FIXTURE);
    list('set:only');
    expect(titles().slice(0, 4)).toEqual(['And He Shall Be Called I AM', 'I am The I AM...', 'I Am The Amen', 'I AM']);
    expect(titles().slice(0, 4).map((t) => lines(t)[1])).toEqual(['Volume One · 2', 'Volume One · 2, in part', 'Volume One · 2, in part', 'Volume One · 2, in part']);
  });

  it('one more take without a name is "and another", not "and others"', () => {
    adoptSongCatalog({ ...RAW, songs: RAW.songs.concat(song(20, 'hear', 'Hear', null, 'pop', { ...word, src: SECOND })) });
    list('snd:rock');
    expect(lines('Hear')[0]).toBe('Ann and another · 2 versions');
  });

  it('a tap plays the song among its list and opens its page; the one that is on only opens', () => {
    list('snd:rock');
    fireEvent.click(b(/^Hear/));
    expect(player.playSongs).toHaveBeenCalledWith({ ids: [2, 5, 8, 9].map(id), label: 'Rock', startId: id(5) });
    expect(opened.n).toBe(1);
    act(() => player.on(id(5)));
    fireEvent.click(b(/^Hear/));
    expect(player.playSongs).toHaveBeenCalledTimes(1);
    expect(opened.n).toBe(2);
    expect(b(/^Hear/).getAttribute('aria-current')).toBe('true');
  });

  it('narrows by person and by words, says how many each leaves, and plays what is left', () => {
    list('snd:rock');
    fireEvent.click(b('Everyone'));
    const sheet = screen.getByRole('dialog', { name: 'Person' });
    expect(within(sheet).getAllByRole('button').map((x) => x.textContent).filter((t) => /Ann|Ben|Every/.test(t))).toEqual(['Everyone', 'Ann3', 'Ben2']);
    fireEvent.click(b(/^Ben/, within(sheet)));
    expect(replace).toHaveBeenLastCalledWith({ k: 'list', v: 'snd:rock', by: 'Ben' });
    cleanup(); list('snd:rock', { by: 'Ben' });
    expect(titles()).toEqual(['Come', 'Mixed']);
    fireEvent.click(b('Play all'));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: [3, 8].map(id), label: 'Rock · Ben', shuffle: false });
    fireEvent.click(b('Ben'));
    fireEvent.click(b('Everyone', within(screen.getByRole('dialog'))));
    expect(replace).toHaveBeenLastCalledWith({ k: 'list', v: 'snd:rock' });
  });

  it('the Word’s lists go through the volumes; a song several people made is their card', () => {
    list('set:only');
    expect(headings()).toEqual(['Volume One', 'Volume Two', 'Scripture']);
    expect(titles()).toEqual(['Come', 'Hear', 'Said', 'Verse']);
    expect(screen.getByRole('group', { name: 'Versions of Come' })).toBeTruthy();
    cleanup(); list('set:several');
    expect(titles()).toEqual(['Come']);
  });

  it('sung by several: a Letter is one card, whatever each of them calls it, with everyone who sings it in English', () => {
    globalThis.COL_BY_KEY.get('one').arr.push({ id: 'i-am', title: 'And He Shall Be Called I AM' });
    adoptSongCatalog(TAKES_FIXTURE);
    list('set:several');
    expect(titles()).toEqual(['And He Shall Be Called I AM']);
    expect(said(document.querySelector('.sg-card-n'))).toBe('5 versions');
    expect([...document.querySelectorAll('.sg-face')].map((f) => said(f.querySelector('.sg-face-name')))).toEqual(['Name not known', 'YahuShua & The Volumes of Truth', 'SteadfastRepetition0776', 'Yah’s Beats']);
    expect([...document.querySelectorAll('.sg-face-title')].map(said)).toEqual(['I am The I AM...', 'I Am The Amen', 'I AM']);
    fireEvent.click(b(/^I Am The Amen/));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: ['bbb000000001'], label: 'Sung by several', startId: 'bbb000000001' });
  });

  it('a person’s page says where each song is from, not their name; two of one name say how they sound', () => {
    list('set:maker:Ann');
    expect(lines('Hear')).toEqual(['Volume Two · 2']);
    expect([...document.querySelectorAll('.sg-row')].filter((r) => /Home/.test(r.textContent)).map((r) => r.querySelector('.is-quiet').textContent)).toEqual(['Rock', 'Folk']);
    cleanup(); list('set:originals');
    expect([...document.querySelectorAll('.is-quiet')].map((x) => x.textContent)).toEqual(['Rock', 'Folk']);
  });

  it('New goes by day, with nothing to download', () => {
    list('top:new');
    expect(headings().slice(0, 2).map((h) => h.replace(/, \d+/, ''))).toEqual(['February 2', 'February 1']);
    expect(screen.queryByRole('button', { name: /^Download/ })).toBeNull();
  });

  it('every song is queued by its filter where a list by name would stop at 1,000, and stands in the order it plays', () => {
    const many = Array.from({ length: 1100 }, (_, i) => song(100 + i, 'f' + i, 'Song ' + i, 'Dee', 'pop'));
    adoptSongCatalog({ ...RAW, songs: many, families: many.map((s) => ({ id: s.f, t: s.t })) });
    list('set:all');
    fireEvent.click(b('Shuffle'));
    expect(player.playSongs).toHaveBeenLastCalledWith({ filter: {}, onePerFamily: true, label: 'All songs', shuffle: true });
    expect(titles()[0]).toBe('Song 0');
  });

  it('one letter’s songs stand under its title', () => {
    list('letter:one:first');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The First');
    expect(titles()).toEqual(['Come', 'About it']);
  });

  it('shares by its link, and a song’s menu has Save', () => {
    list('set:maker:Ann');
    expect(b('Share this list')).toBeTruthy();
    fireEvent.click(b('More for Hear'));
    fireEvent.click(b('Save', within(screen.getByRole('dialog', { name: 'Hear' }))));
    expect(library.toggleSongSaved).toHaveBeenCalledWith(id(5));
  });

  it('Share does not slide away with the ways to narrow; a narrowed list has no link to share', () => {
    list('set:only');
    expect(b('Any volume').closest('.sg-ways-row')).toBeTruthy();
    expect(b('Share this list').closest('.sg-ways-row')).toBeNull();
    cleanup(); list('set:only', { vol: 'two' });
    expect(b('Volume Two')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share this list' })).toBeNull();
  });

  it('without a signal what is not on the phone is dim and says so', async () => {
    await install({ kept: [id(5)] });
    act(() => { NetStatus.reportFailure(); });
    list('snd:rock');
    expect(b(/^Mixed/).disabled).toBe(true);
    expect(line('Mixed')[0].textContent).toMatch(/^Not on this /);
    expect(b(/^Hear/).disabled).toBe(false);
  });

  it('without a signal a song is played by its version on the phone, wherever songs are played', async () => {
    await install({ kept: [id(3)] });   // Ben's "Come", a rock song; Ann's leads
    list('snd:rock');
    expect(b(/^Come/).textContent).not.toMatch(/On this/);
    act(() => { NetStatus.reportFailure(); });
    expect(b(/^Come/).disabled).toBe(false);
    fireEvent.click(b('Play all'));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: [3, 5, 8, 9].map(id), label: 'Rock', shuffle: false });
    fireEvent.click(b(/^Come/));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: [3, 5, 8, 9].map(id), label: 'Rock', startId: id(3) });
    cleanup(); list('snd:folk');   // his is no folk song: the one here is not on the phone
    expect(b(/^Come/).disabled).toBe(true);
    cleanup(); draw({ k: 'hub' });
    fireEvent.click(b('Play The Lord’s Word only'));
    expect(player.playSongs).toHaveBeenLastCalledWith({ ids: [3, 5, 6, 7].map(id), label: 'The Lord’s Word only', shuffle: false });
    cleanup(); draw({ k: 'hub' }, { k: 'find', q: 'come' });
    fireEvent.click(document.querySelector('.sg-card-head, .sg-row-main'));
    expect(player.playSongs.mock.lastCall[0].startId).toBe(id(3));
  });

  it('without a signal every song there is, is what is on the phone', async () => {
    const many = Array.from({ length: 1100 }, (_, i) => song(100 + i, 'f' + (i >> 1), 'Song ' + i, 'Dee', 'pop'));
    many.push(...Array.from({ length: 600 }, (_, i) => song(2000 + i, 'g' + i, 'More ' + i, 'Dee', 'pop')));
    adoptSongCatalog({ ...RAW, songs: many, families: [...new Set(many.map((s) => s.f))].map((f) => ({ id: f, t: f })) });
    await install({ kept: [id(101), id(2001)] });
    act(() => { NetStatus.reportFailure(); });
    list('set:all');
    fireEvent.click(b('Shuffle'));
    const asked = player.playSongs.mock.lastCall[0];
    expect([asked.filter, [...asked.ids].sort()]).toEqual([undefined, [id(101), id(2001)]]);
  });
});

describe('a reader’s own songs', () => {
  it('saved ones stand one by one, each under its own name', async () => {
    await install({ saved: [id(2), id(9)] });
    list('saved');
    expect(titles()).toEqual(['Come (take 2)', 'Home']);
    expect(within(screen.getByRole('group', { name: 'Your songs' })).getAllByRole('button').length).toBe(4);
  });

  it('what he liked before is there after a restart, with no song’s menu opened first', async () => {
    const { _resetSongVotesForTests } = await import('../../utils/song-votes.js');
    _resetSongVotesForTests();
    vi.stubGlobal('IDBAdapter', { get: async (_store, key) => (key === 'song-votes' ? { [id(9)]: { v: 1, at: 5 }, [id(1)]: { v: -1, at: 6 } } : null), put: async () => {} });
    list('liked');
    await screen.findByText('Home');
    expect(titles()).toEqual(['Home']);
    vi.unstubAllGlobals();
    _resetSongVotesForTests();
  });

  it('an empty one says how it fills and leads to the songs', () => {
    list('liked');
    expect(screen.getByText('No liked songs yet')).toBeTruthy();
    fireEvent.click(b('Browse the songs'));
    expect(back).toHaveBeenCalled();
    expect(SongVotes.likedIds()).toEqual([]);
  });

  it('on this phone: the playlists by name, how far each has got, Remove on every song, and all of it off again', async () => {
    await install({ kept: [id(1), id(5)], sets: [{ k: 'words', all: false, grow: true, at: 1 }, { k: 'snd:folk', all: true, grow: true, at: 1 }] });
    list('kept');
    const rows = within(screen.getByRole('group', { name: 'Playlists' }));
    expect(said(b(/^The Letters, sung/, rows))).toMatch(/All 2 · 2 MB/);
    expect(b(/^Folk/, rows).textContent).toMatch(/1 of 4/);
    fireEvent.click(b(/^Folk/, rows));
    expect(push).toHaveBeenLastCalledWith({ k: 'list', v: 'snd:folk' });
    expect(screen.getAllByRole('button', { name: /^Remove (Come|Hear) from this/ }).length).toBe(2);
    fireEvent.click(b(/^Remove all from this/));
    await act(async () => { fireEvent.click(b('Yes, remove all')); await new Promise((r) => setTimeout(r, 0)); });
    expect(kept.size).toBe(0);
  });

  it('two versions of one song on the phone are one song, two versions', async () => {
    await install({ kept: [id(1), id(2)] });
    list('kept');
    expect(headings()).toEqual(['1 song · 2 versions']);
    fireEvent.click(b(/^Remove all from this/));
    expect(document.body.textContent).toMatch(/Remove all 2 versions \(/);
    cleanup(); await install({ kept: [id(1), id(5)] }); list('kept');
    expect(headings()).toEqual(['2 songs']);
    cleanup(); list('set:all');
    expect(headings()).toEqual(['8 songs']);
  });

  it('what a backup lists and is not here is offered again', async () => {
    await install({ listed: [id(1), id(5)] });
    list('kept');
    expect(b(/^Download your 2 songs again/)).toBeTruthy();
  });
});

describe('finding', () => {
  it('people and lists by name, a song of just that name first, and the same name told apart', () => {
    draw({ k: 'find', q: 'home' });
    expect(titles()).toEqual(['Home', 'Home']);
    expect([...document.querySelectorAll('.sg-row')].map((r) => r.querySelector('.is-quiet').textContent)).toEqual(['Rock', 'Folk']);
    cleanup(); draw({ k: 'find', q: 'Volume Two' });
    expect(within(screen.getByRole('group', { name: 'Lists' })).getAllByRole('button').map((x) => x.textContent)).toEqual([expect.stringMatching(/Volume Two\s*3 songs/)]);
    cleanup(); draw({ k: 'find', q: 'zzz' });
    expect(document.body.textContent).toMatch(/zzz/);
  });

  it('what is typed is kept in its frame, so Back from a list returns to it', () => {
    vi.useFakeTimers();
    draw({ k: 'hub' }, { k: 'find' });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a song' }), { target: { value: 'ann' } });
    act(() => { vi.advanceTimersByTime(400); });
    expect(replace).toHaveBeenLastCalledWith({ k: 'find', q: 'ann' });
    fireEvent.click(b(/^Ann/, within(screen.getByRole('group', { name: 'People' }))));
    expect(replace).toHaveBeenLastCalledWith({ k: 'find', q: 'ann' });
    expect(push).toHaveBeenLastCalledWith({ k: 'list', v: 'set:maker:Ann' });
  });
});

describe('a list that holds two versions of one song', () => {
  it('those of one name and one person are told apart: by their sound, one read aloud, and else by their length', async () => {
    const own = (n, o) => song(n, 'come', 'Come', 'Eva', 'pop', { ...word, src: LETTER, ...o });
    adoptSongCatalog({ ...RAW, songs: RAW.songs.concat([own(20, { d: 125 }), own(21, { d: 130 }), own(22, { g: 'rock', st: ['rock'] }), own(23, { lang: 'es' }), own(24, { lang: 'es', dv: 'spoken-music' })]) });
    const saved = [20, 21, 22, 23, 24].map(id), rows = () => [...document.querySelectorAll('.sg-row')].map((r) => said(r.querySelector('.sg-row-line')));
    await install({ saved });
    list('saved');
    expect(rows()).toEqual(['Eva · Pop · 2:05', 'Eva · Pop · 2:10', 'Eva · Rock', 'Eva · Pop', 'Eva · Spoken']);
    expect([...document.querySelectorAll('.sg-row .is-quiet')].slice(3).map(said)).toEqual(['Volume One · 1 · Spanish', 'Volume One · 1 · Spanish']);
  });

  it('a tap plays that very row, with every other row before and after it', async () => {
    await install({ saved: [1, 5, 2, 7].map(id) });
    list('saved');
    const rows = [...document.querySelectorAll('.sg-row-main')];
    expect(rows.length).toBe(4);
    fireEvent.click(rows.find((r) => /take 2/.test(r.textContent)));
    const { ids, startId } = player.playSongs.mock.calls[0][0];
    expect(startId).toBe(id(2));
    expect(ids.slice().sort()).toEqual([1, 2, 5, 7].map(id));
  });
});

describe('taking songs along', () => {
  it('a list’s size opens three ways; on the phone it is every version or one of each, and the playlist is remembered', () => {
    const keep = vi.spyOn(SongKeep, 'keep').mockResolvedValue({ ok: true });
    list('set:words');
    fireEvent.click(b(/^Download, /));
    const ask = screen.getByRole('dialog', { name: 'The Letters, sung' });
    expect(said(ask), 'four of the five are versions of one song').toContain('2 songs · 5 versions · 5');
    expect([...ask.querySelectorAll('.ui-row-title')].map((x) => x.textContent)).toEqual([expect.stringMatching(/^On this /), 'MP3 files', 'Everything, or another list']);
    fireEvent.click(b(/^On this /, within(ask)));
    fireEvent.click(b(/^One of each song/));
    fireEvent.click(b(/^Download \d/));
    expect(library.setSongSet).toHaveBeenCalledWith('words', { all: false, grow: true });
    expect(keep).toHaveBeenCalledWith([1, 5].map(id), 'keep-set-words');
  });

  it('a list kept as one of each song is on the phone, there and among the tiles, with no signal too; as every version it is not yet', async () => {
    const words = (o) => install({ kept: [3, 5].map(id), ...o });   // Come by Ben, not the version that leads
    await words({ sets: [{ k: 'words', all: false, grow: false }] });
    list('set:words');
    act(() => { NetStatus.reportFailure(); });
    fireEvent.click(b(/^On this .*, 2(\.0)?\u00a0MB$/));
    const ask = screen.getByRole('dialog', { name: 'The Letters, sung' });
    expect(ask.textContent).toContain('All downloaded');
    expect(ask.textContent).not.toContain('Go online');
    fireEvent.click(b(/^On this /, within(ask)));
    expect(screen.getByRole('dialog').textContent).toMatch(/All 2 on this/);
    cleanup(); NetStatus._reset();
    for (const [o, here] of [[{ sets: [{ k: 'words', all: false }] }, 1], [{}, 1], [{ sets: [{ k: 'words', all: true }] }, 0], [{ kept: [id(5)], sets: [{ k: 'words', all: false }] }, 0]]) {
      await words(o); draw({ k: 'hub' }, { k: 'list', v: 'set:words' });
      expect(screen.queryAllByRole('button', { name: /^On this / }).length, JSON.stringify(o)).toBe(here);
      cleanup();
    }
    await install({ kept: [2, 5, 7, 9, 10].map(id), sets: [{ k: 'maker:Ann', all: false }] }); draw({ k: 'hub' }, { k: 'down' });
    expect(box(/^Ann/).textContent).toMatch(/On this /);
    expect(box(/^Rock/).textContent).toMatch(/MB$/);
  });

  it('a sound has no files, so it offers none; a narrowed list is taken as it is and remembered as nothing', () => {
    const keep = vi.spyOn(SongKeep, 'keep').mockResolvedValue({ ok: true });
    list('snd:rock', { by: 'Ben' });
    fireEvent.click(b(/^Download, /));
    expect(screen.queryByRole('button', { name: /^MP3 files/ })).toBeNull();
    fireEvent.click(b(/^On this /));
    fireEvent.click(b(/^Download \d/));
    expect(library.setSongSet).not.toHaveBeenCalled();
    expect(keep).toHaveBeenCalledWith([3, 8].map(id), 'keep-list-Rock · Ben');
  });

  it('Download ends with the flock\'s own folder of MP3 files', () => {
    draw({ k: 'hub' }, { k: 'down' });
    const out = [...document.querySelectorAll('.sg-down a[target="_blank"]')];
    expect(out.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['All the songs as MP3 filesGoogle Drive', 'https://drive.google.com/drive/folders/1o9TkotyHDYsOqXg7z5Q56ql5oxxgTiIg']]);
  });

  it('Download: everything first, or any lists, each with its size; the foot says what is picked', () => {
    draw({ k: 'hub' }, { k: 'down' });
    const foot = () => said(screen.getByRole('status'));
    expect(box(/^Everything/).textContent).toMatch(/8 songs11 versions/);
    expect(foot()).toMatch(/^Everything8 songs · /);
    fireEvent.click(box(/^Folk/));
    expect(box(/^Everything/).getAttribute('aria-checked')).toBe('false');
    expect(foot()).toMatch(/^Folk3 songs/);
    fireEvent.click(box(/^Volume Two/));
    expect(foot()).toMatch(/^Folk, Volume Two6 songs/);
    fireEvent.click(box(/^Volume Two/));
    fireEvent.click(box(/^Rock/));
    expect(foot()).toMatch(/^Folk, Rock6 songs/);
    const keep = vi.spyOn(SongKeep, 'keep').mockResolvedValue({ ok: true });
    fireEvent.click(b('Download'));
    fireEvent.click(b(/^Download \d/));
    expect(library.setSongSet.mock.calls.map((c) => c[0])).toEqual(['snd:folk', 'snd:rock']);
    expect(keep.mock.calls[0][0].length).toBe(9);
  });

  it('as MP3 files only the lists that have files stand there, and they go to the browser one after another', async () => {
    draw({ k: 'hub' }, { k: 'down' });
    fireEvent.click(screen.getByRole('radio', { name: /^MP3 files/ }));
    expect([...document.querySelectorAll('.sg-tile-name')].map((x) => x.textContent)).toEqual(['Volume One', 'Ann', 'Flock originals']);
    expect(said(box(/^Everything/))).toMatch(/4 MP3sOne version of each · /);
    expect(said(screen.getByRole('status'))).toMatch(/^Everything4 MP3s · /);
    fireEvent.click(b('Download'));
    const sheet = within(screen.getByRole('dialog', { name: 'MP3 files' }));
    expect(sheet.getByText('4 MP3s, one version of each song · ' + formatSongBytes(2.5e9) + ' · 3 zip files')).toBeTruthy();
    expect(sheet.getByText(/not in these files yet/).textContent).toBe('4 songs are not in these files yet.');   // of the lists that have no file (songs-10)
    vi.useFakeTimers();
    fireEvent.click(sheet.getByRole('button', { name: /^Download\u00a0· / }));
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(hrefs).toEqual(['https://x.org/w.zip', 'https://x.org/o1.zip', 'https://x.org/o2.zip']);
    expect(sheet.getByRole('status').textContent).toMatch(/^All 3 files started/);
  });
});

describe('a frame that names one song', () => {
  it('a link opens the list it is in with that very version held on its page', () => {
    draw({ k: 'hub' }, { k: 'song', v: id(3) });
    expect(player.holdSong).toHaveBeenCalledWith(id(3), { ids: [3, 5].map(id), label: 'The Letters, sung' });
    expect(opened.n).toBe(1);
    expect(replace).toHaveBeenCalledWith({ k: 'list', v: 'set:words' });
    expect(player.playSongs).not.toHaveBeenCalled();
  });

  it('an older tab’s song over its list goes back to that list', () => {
    draw({ k: 'hub' }, { k: 'list', v: 'snd:rock' }, { k: 'song', v: 'hear' });
    expect(player.holdSong).toHaveBeenCalledWith(id(5), { ids: [2, 5, 8, 9].map(id), label: 'Rock' });
    expect(back).toHaveBeenCalled();
  });

  it('an older tab’s song page takes nothing off the bar: another version of it opens its page, another song stays as it was', () => {
    for (const route of [[{ k: 'hub' }, { k: 'list', v: 'snd:rock' }, { k: 'song', v: 'come' }], [{ k: 'hub' }, { k: 'song', v: 'come' }], [{ k: 'hub' }, { k: 'song', v: id(3) }]]) {
      for (const [on, status, pages] of [[2, 'paused', 1], [2, 'playing', 1], [9, 'paused', 0]]) {
        opened.n = 0; player.on(id(on), status); draw(...route);
        expect(player.holdSong, JSON.stringify(route)).not.toHaveBeenCalled();
        expect(opened.n, on + ' ' + status).toBe(pages);
        cleanup();
      }
    }
    player.st.queue = [{ key: 'one:first' }]; player.st.status = 'paused';   // a letter, stopped in the middle
    draw({ k: 'hub' }, { k: 'song', v: 'come' });
    expect(player.holdSong).not.toHaveBeenCalled(); expect(opened.n).toBe(0);
    expect(replace).toHaveBeenLastCalledWith({ k: 'list', v: 'set:words' });
  });

  it('a link sent for one version opens that one, whatever is on the bar', () => {
    player.on(id(2), 'paused');
    draw({ k: 'hub' }, { k: 'list', v: 'col:one' }, { k: 'song', v: id(3) });
    expect(player.holdSong.mock.calls[0][0]).toBe(id(3));
    expect(opened.n).toBe(1);
  });

  it('a link to a version taken off since opens its double, or the song’s other version; with none left it says so over the list', () => {
    const off = [song(20, 'come', 'Come', 'Ann', 'folk', { ...word, hid: true, dup: id(21) }), song(21, 'come', 'Come', 'Ann', 'folk', { ...word, hid: true, dup: id(3) }),
      song(22, 'hear', 'Hear', 'Ann', 'rock', { ...word, hid: true }), song(23, 'lost', 'Lost', 'Ann', 'rock', { ...word, hid: true })];
    adoptSongCatalog({ ...RAW, songs: RAW.songs.concat(off), families: RAW.families.concat({ id: 'lost', t: 'Lost', col: 'one', src: { k: 'none' } }) });
    const open = (n) => { player.holdSong.mockClear(); draw({ k: 'hub' }, { k: 'list', v: 'col:one' }, { k: 'song', v: id(n) }); cleanup(); return (player.holdSong.mock.calls[0] || [])[0]; };
    expect([20, 21, 22].map(open)).toEqual([3, 3, 5].map(id));
    expect(document.body.textContent).not.toMatch(/no longer shared/);
    back.mockClear();
    expect(open(23)).toBeUndefined();
    expect(back).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.vot-toast').textContent).toBe('This song is no longer shared.');
  });

  // A link names the volume of the song's letter; the songs of no letter (two in three) name a list that has nothing in it.
  it('a link to a song of no letter has the list of its own kind under it, not an empty page', () => {
    draw({ k: 'hub' }, { k: 'list', v: 'col:originals' }, { k: 'song', v: id(10) });
    expect(player.holdSong).toHaveBeenCalledWith(id(10), { ids: [9, 10].map(id), label: 'Flock originals' });
    expect(opened.n).toBe(1);
    expect(back).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith({ k: 'list', v: 'set:originals' });
    expect(back.mock.invocationCallOrder[0]).toBeLessThan(replace.mock.invocationCallOrder[0]);
  });

  it('a song that is gone leaves its list alone', () => {
    draw({ k: 'hub' }, { k: 'song', v: 'gone' });
    expect(player.holdSong).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith({ k: 'list', v: 'set:all' });
  });

  it('the back pill names the page below', () => {
    expect(['hub', 'find', 'down', 'readings'].map((k) => songsFrameTitle({ k }))).toEqual(['Songs', 'Find a song', 'Download songs', 'Letters read with music']);
    expect(songsFrameTitle({ k: 'list', v: 'set:spoken' })).toBe('Spoken word');
    expect(songsFrameTitle({ k: 'song', v: 'hear' })).toBe('Hear');
  });
});

describe('a long list stays quick', () => {
  it('a song starting or stopping draws its own row again and no other', () => {
    list('snd:rock');
    const nodes = [...document.querySelectorAll('.sg-row')];
    act(() => player.on(id(9)));
    expect([...document.querySelectorAll('.sg-row')]).toEqual(nodes);
    expect(document.querySelectorAll('.sg-row.is-current').length).toBe(1);
    expect(songsOf('snd:rock')).toBe(songsOf('snd:rock'));
  });

  it('the first rows are there at once, the rest come behind them and none is drawn twice', () => {
    vi.useFakeTimers();
    const many = Array.from({ length: 300 }, (_, i) => song(100 + i, 'f' + i, 'Song ' + i, 'Dee', 'pop'));
    adoptSongCatalog({ ...RAW, songs: many, families: many.map((s) => ({ id: s.f, t: s.t })) });
    list('set:all');
    const nodes = [...document.querySelectorAll('.sg-row')];
    expect(nodes.length).toBe(40);
    for (let i = 0; i < 4; i++) act(() => { vi.advanceTimersByTime(30); });
    const now = [...document.querySelectorAll('.sg-row')];
    expect(now.length).toBe(300);
    expect(now.slice(0, 40)).toEqual(nodes);
    expect(now[0]).toBe(nodes[0]);
  });
});

describe('for a screen reader', () => {
  it('no page of Songs, and no sheet over one, has a serious fault (axe)', async () => {
    document.documentElement.lang = 'en'; document.title = 'VOTReader';
    for (const [frame, tap] of [[{ k: 'hub' }], [{ k: 'list', v: 'set:only' }, 'Any volume'], [{ k: 'list', v: 'snd:rock' }, /^Download, /], [{ k: 'list', v: 'makers' }], [{ k: 'find', q: 'home' }], [{ k: 'down' }, 'Download']]) {
      draw(frame);
      expect(await seriousViolations(document), JSON.stringify(frame)).toEqual([]);
      if (tap) { fireEvent.click(b(tap)); expect(await seriousViolations(document), String(tap)).toEqual([]); }
      cleanup();
    }
  });
});

describe('with no connection', () => {
  it('says that songs still play only where there are some on the phone (12-25)', () => {
    const kept = vi.spyOn(SongKeep, 'keptIds').mockReturnValue([]);
    globalThis.NetStatus = NetStatus; NetStatus.reportFailure();
    try {
      draw({ k: 'hub' });
      expect(document.querySelector('.offline-note').textContent).toBe('You\u2019re offline. No songs are on this phone yet.');
      cleanup();
      kept.mockReturnValue(['aaaaaaaaaaa1']);
      draw({ k: 'hub' });
      expect(document.querySelector('.offline-note').textContent).toBe('You\u2019re offline. The songs on this phone still play.');
    } finally { act(() => NetStatus.reportOk()); delete globalThis.NetStatus; kept.mockRestore(); }
  });
});

describe('while the songs are not in', () => {
  it('asks for them, and with none anywhere offers to try again', async () => {
    _resetSongCatalogForTests();
    const fetch0 = globalThis.fetch; globalThis.fetch = vi.fn(() => Promise.reject(new TypeError('offline')));
    draw({ k: 'hub' });
    expect(screen.getByRole('status', { name: 'Loading songs' })).toBeTruthy();
    await act(async () => { await SongCatalog.load(); });
    expect(b('Try again')).toBeTruthy();
    globalThis.fetch = fetch0;
  });
});
