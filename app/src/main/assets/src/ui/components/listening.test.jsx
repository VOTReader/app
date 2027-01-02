// @ts-nocheck -- the real player over an element that makes no sound
/* What he was listening to: closed or emptied by a slip of the finger it comes back, after a restart too; and his songs. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { AudioSongsScreen } from '../screens/AudioSongsScreen.jsx';
import { IDBAdapter } from '../../stores/idb-adapter.js';
import { adoptSongCatalog, _resetSongCatalogForTests } from '../../utils/song-catalog.js';
import { SONG_FIXTURE } from '../../utils/song-catalog.fixture.js';
import { SongKeep } from '../../utils/song-keep.js';
import { _resetSongVotesForTests } from '../../utils/song-votes.js';
import { _resetToasts } from '../../utils/toast.js';
import { tap, memoryDisk } from '../test-utils.js';
Object.defineProperty(window.navigator, 'vendor', { configurable: true, value: 'Google Inc.' });   // jsdom calls itself Apple's

const CLOSE = /^stop and close/i, UNDO = /^undo$/i, OPEN = /listening controls/i, UP_NEXT = /^up next/i, CLEAR = /^clear up next/i, ALL_GONE = /remove all/i;
const LETTERS = ['a-word', 'wide-path', 'seventh-day', 'grafted-in'].map((id) => ({ id, title: id }));
const urlOf = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
const G = {
  ReactDOM, ScreenLayout: ({ children, utility }) => <div>{utility?.menu}{children}</div>, AUDIO_MANIFEST: Object.fromEntries(LETTERS.map(({ id }) => ['one:' + id, [[id, 'B']]])),
  COL_BY_KEY: new Map([['one', { volKey: 'one', label: 'Volume One' }]]), colPreface: () => null, colLetterArr: () => LETTERS,
};
let heard, player;
class Silent extends EventTarget {
  constructor() { super(); heard = this; Object.assign(this, { src: '', currentTime: 0, duration: 300, paused: true, error: null, playbackRate: 1, defaultPlaybackRate: 1 }); }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  load() {}
  removeAttribute() { this.src = ''; }
}
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const names = () => player.getState().queue.map((t) => t.key.slice(4));
const at = () => { const s = player.getState(); return [s.queue[s.qi]?.key.slice(4), s.time]; };

/** The app starts: a fresh player, which looks for what was playing, and its bar. */
async function start() {
  vi.resetModules();
  ({ AudioPlayer: player } = await import('../../utils/audio-player.js'));
  const { AudioPlayerBar } = await import('./AudioPlayerBar.jsx');
  render(<AudioPlayerBar />);
}
async function listen() {
  await act(async () => { player.playCollection({ volKey: 'one', items: LETTERS, collectionLabel: 'Volume One', startId: 'wide-path' }); });
  act(() => { heard.dispatchEvent(new Event('playing')); heard.currentTime = 42; heard.dispatchEvent(new Event('timeupdate')); });
}
async function openUpNext() { tap(OPEN); await tick(); tap(UP_NEXT); await tick(); }

beforeEach(async () => {
  vi.restoreAllMocks(); memoryDisk(); localStorage.clear(); modalRegistry._reset(); _resetToasts();
  Object.assign(globalThis, G, { Audio: Silent });
  await start();
});
afterEach(() => {
  act(() => { player.stop(); }); cleanup(); modalRegistry._reset();
  document.removeEventListener('play', globalThis.__votAudioArbiter, true);
  for (const k of ['__votAudioArbiter', 'Audio', 'AudioPlayer', 'IDBAdapter', 'OfflineSongsStore', 'AudioLibraryStore', ...Object.keys(G)]) delete globalThis[k];
});

describe('the player', () => {
  it('closed by a slip of the finger: Undo goes on at the second he was', async () => {
    await listen();
    tap(CLOSE);
    expect(names()).toEqual([]);
    tap(UNDO); await tick();
    expect(at()).toEqual(['wide-path', 42]);
  });

  it.each([['one taken out of Up next', /^remove seventh/i, ['wide-path', 'grafted-in']], ['Up next emptied', CLEAR, ['wide-path']]])('%s: what plays, plays on, and Undo puts it back in its place', async (_what, act_, left) => {
    await listen(); await openUpNext();
    tap(act_);
    expect([names(), at(), heard.paused]).toEqual([left, ['wide-path', 42], false]);
    tap(UNDO);
    expect([names(), at()]).toEqual([['wide-path', 'seventh-day', 'grafted-in'], ['wide-path', 42]]);
  });

  it('after a restart what comes next is there before he presses Play, and one of it plays', async () => {
    await listen(); act(() => { player.toggle(); });
    cleanup(); await start();
    expect(at()).toEqual(['wide-path', 42]);
    await openUpNext();
    tap(/^play now.*grafted/i); await tick();
    expect([at(), heard.src, heard.paused]).toEqual([['grafted-in', 0], urlOf('grafted-in'), false]);
  });
});

describe('his songs', () => {
  const [first, second] = ['aaaaaaaaaaa1', 'ccccccccccc2'];
  const open = (v) => render(<AudioSongsScreen route={[{ k: 'hub' }, { k: 'list', v }]} onPush={() => {}} onReplaceTop={() => {}} onBack={() => {}} />);
  beforeEach(() => { globalThis.AudioPlayer = player; globalThis.IDBAdapter = IDBAdapter; _resetSongCatalogForTests(); adoptSongCatalog(SONG_FIXTURE); });

  it('those he liked are in their list after a restart', async () => {
    _resetSongVotesForTests();
    await IDBAdapter.put('meta', 'song-votes', { [second]: { v: 1, at: 5 }, [first]: { v: -1, at: 6 } });
    open('liked'); await tick();
    expect([/the letter/i.test(document.body.textContent), /love awaits/i.test(document.body.textContent)]).toEqual([true, false]);
  });

  it('those on the phone leave it all at once, when he has said so twice', async () => {
    const kept = new Map([first, second].map((id) => [id, { id, bytes: 1e6, keptAt: 1 }]));
    globalThis.OfflineSongsStore = { all: async () => [...kept.values()], get: async (k) => kept.get(k) || null, put: async (r) => { kept.set(r.id, r); }, delete: async (k) => { kept.delete(k); } };
    globalThis.AudioLibraryStore = { subscribe: () => () => {}, getVersion: () => 0, songSaved: () => [], songRecent: () => [], isSongSaved: () => false, songKept: () => [...kept.keys()], setSongsKept() {}, songSets: () => [], setSongSet() {}, removeSongSet() {} };
    SongKeep._reset(); await SongKeep.ready();
    open('kept');
    tap(ALL_GONE);
    expect(kept.size).toBe(2);
    tap(ALL_GONE); await tick();
    expect(kept.size).toBe(0);
  });
});
