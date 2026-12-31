// @ts-nocheck -- drives the REAL AudioPlayer singleton through a fake media element.
/* Songs of the Letters on the bar and the desk (songs-U2: L3 + L5).
   The bar's song skin (picture final-08), the desk's song mode (final-04),
   the song → letter arm of textKeyOf, and the lyrics card. Same harness as
   AudioManagerSheet.test: the real player store, a FakeAudio element, the
   real catalog module with the test fixture adopted. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as ReactDOM from 'react-dom';

import { AudioPlayer, AUDIO_TOAST_ID } from '../../utils/audio-player.js';
import { adoptSongCatalog, _resetSongCatalogForTests } from '../../utils/song-catalog.js';
import { SONG_FIXTURE, TAKES_FIXTURE, VERBATIM_FIXTURE } from '../../utils/song-catalog.fixture.js';
import { AudioPlayerBar } from './AudioPlayerBar.jsx';
import { textKeyOf, hasTextDestination } from './AudioShelf.jsx';
import { _resetSongLyricsForTests, lyricLineAt } from './SongParts.jsx';
import { SongRows } from './SongRows.jsx';
import { songLine } from '../../utils/song-places.js';
import { songById } from '../../utils/song-catalog.js';

/* What the app worked out itself: e0e0e0e0e0e1 sings the first line of its letter's three at second 5 and the third at 12 (shortTimes). */
vi.mock('../../utils/song-times-table.js', () => ({ SUNG_LINES: '4ODgDU-ACc', SUNG_INSIDE: '' }));

class FakeAudio extends EventTarget {
  constructor() {
    super();
    FakeAudio.last = this;
    this._src = ''; this.currentTime = 0; this.duration = 0; this.paused = true; this.error = null;
    this.preload = ''; this.defaultPlaybackRate = 1; this.playbackRate = 1;
  }
  get src() { return this._src; }
  set src(v) { this._src = v; this.currentTime = 0; }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
  load() {}
  removeAttribute(name) { if (name === 'src') this._src = ''; }
}

const el = () => FakeAudio.last;
const emit = (type) => act(() => { el().dispatchEvent(new Event(type)); });
const at = (seconds) => act(() => { el().currentTime = seconds; el().dispatchEvent(new Event('timeupdate')); });

const LYRICS = {
  aaaaaaaaaaa1: { v: 1, id: 'aaaaaaaaaaa1', synced: true, lines: [{ t: 'Come, love awaits you', s: 10, e: 14 }, { t: 'The door is open wide', s: 15, e: 19 }] },
  aaaaaaaaaaa2: { v: 1, id: 'aaaaaaaaaaa2', synced: false, lines: [{ t: 'Plain words one', s: 10, e: 14 }, { t: 'Plain words two', s: 15, e: 19 }] },
};

const PLAIN = LYRICS.aaaaaaaaaaa2;

function library() {
  const saved = new Set();
  const listeners = new Set();
  let version = 0;
  const notify = () => { version++; for (const cb of listeners) cb(); };
  return {
    subscribe: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    getVersion: () => version,
    isSaved: (t) => !!t && saved.has(t.key),
    toggleSaved: vi.fn((t) => { if (saved.has(t.key)) saved.delete(t.key); else saved.add(t.key); notify(); }),
    isSongSaved: (id) => saved.has('song:' + id),
    toggleSongSaved: vi.fn((id) => { if (saved.has('song:' + id)) saved.delete('song:' + id); else saved.add('song:' + id); notify(); }),
    getPlaybackRate: () => 1, setPlaybackRate: vi.fn(),
    recordPlayed: vi.fn(), recordSongPlayed: vi.fn(), countPlay: vi.fn(), countCompletion: vi.fn(),
  };
}

const realFetch = globalThis.fetch;

function catalog(patch = {}) {
  return { ...SONG_FIXTURE, songs: SONG_FIXTURE.songs.map((s) => (patch[s.id] ? { ...s, ...patch[s.id] } : s)) };
}

beforeEach(() => {
  globalThis.fetch = vi.fn((url) => {
    const m = String(url).match(/\/songs\/lyrics\/([0-9a-f]{12})\.json$/);
    const body = m && LYRICS[m[1]];
    return body ? Promise.resolve({ ok: true, json: () => Promise.resolve(body) }) : Promise.reject(new TypeError('offline'));
  });
  globalThis.Audio = FakeAudio;
  globalThis.AudioPlayer = AudioPlayer;   // the song lists hear it as it stands on the page (usePlayerShape)
  globalThis.ReactDOM = ReactDOM;
  globalThis.AudioLibraryStore = library();
  globalThis.COL_BY_KEY = new Map([['wtlb1', { volKey: 'wtlb1', label: 'Words to Live By, Part One', letterScreen: 'wtlb1-entry' }]]);
  globalThis.colLetterArr = () => [{ id: 'come-love-awaits-you', title: 'Come, Love Awaits You' }];
  globalThis.AUDIO_MANIFEST = { 'vol1:letter-a': [['idA', 'B']] };
  window.__openAudioText = vi.fn();
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
  _resetSongCatalogForTests();
  _resetSongLyricsForTests();
  adoptSongCatalog(catalog({ aaaaaaaaaaa2: { lyr: 1 } }));
  AudioPlayer.stop();
  AudioPlayer.setRepeat('off');
});

afterEach(() => {
  cleanup();
  AudioPlayer.stop();
  for (const k of ['Audio', 'AudioPlayer', 'AudioLibraryStore', 'COL_BY_KEY', 'colLetterArr', 'AUDIO_MANIFEST']) delete globalThis[k];
  delete window.__openAudioText;
  globalThis.fetch = realFetch;
  _resetSongCatalogForTests();
});

const playFamilyA = () => act(() => { AudioPlayer.playSongs({ filter: { family: 'fam-a' } }); });

describe('the mini-player song skin (final-08, player brief picture 03)', () => {
  it('shows the cover, the title, the version, a FILLED play/pause, next and close; no slider, a 3 px line instead', () => {
    playFamilyA();
    render(<AudioPlayerBar />);
    const bar = document.querySelector('.audio-bar');
    expect(bar.className).toContain('is-song');
    expect(bar.querySelector('.audio-bar-cover img').getAttribute('src')).toBe('https://votreader.github.io/songs/thumbs/256/aaaaaaaaaaa1.webp');
    expect(bar.querySelector('.audio-bar-title').textContent).toBe('Come, Love Awaits You');
    expect(bar.querySelector('.audio-bar-line2').textContent).toBe('Loading…');   // buffering
    emit('playing');
    expect(bar.querySelector('.audio-bar-line2').textContent).toBe('hmarie777 · Country');
    expect(within(bar).getByRole('button', { name: 'Pause' }).className).toContain('audio-bar-play');
    expect(bar.querySelector('.audio-bar-seek')).toBeNull();
    expect(bar.querySelector('.audio-bar-line')).not.toBeNull();
    expect(bar.querySelector('.audio-bar-pull')).toBeNull();                     // the pull tab is gone (brief 3a)
    expect(within(bar).queryByRole('button', { name: 'Back 10 seconds' })).toBeNull();   // songs: Play / Next / Close
    fireEvent.click(within(bar).getByRole('button', { name: 'Next song' }));
    expect(AudioPlayer.getState().qi).toBe(1);
    fireEvent.click(within(bar).getByRole('button', { name: 'Stop and close player' }));
    expect(AudioPlayer.getState().status).toBe('idle');
  });

  it('on the last song with repeat off, Next is disabled as on the desk: a tap no longer ends the session', () => {
    playFamilyA();
    render(<AudioPlayerBar />);
    emit('playing');
    const bar = () => document.querySelector('.audio-bar');
    const n = AudioPlayer.getState().queue.length;
    act(() => { for (let i = 1; i < n; i++) AudioPlayer.next(); });
    emit('playing');
    expect(AudioPlayer.getState().qi).toBe(n - 1);
    const next = within(bar()).getByRole('button', { name: 'Next song' });
    expect(next.disabled).toBe(true);
    fireEvent.click(next);
    expect(AudioPlayer.getState().status).not.toBe('idle');
    act(() => { AudioPlayer.setRepeat('all'); });
    expect(within(bar()).getByRole('button', { name: 'Next song' }).disabled).toBe(false);
  });

  it('offline and paused, a song says it is not on this phone and dims its play', () => {
    playFamilyA();
    emit('playing');
    act(() => { AudioPlayer.toggle(); });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    render(<AudioPlayerBar />);
    expect(document.querySelector('.audio-bar-line2').textContent).toBe('Not on this phone');
    expect(document.querySelector('.audio-bar-play').className).toContain('is-unavailable');
  });

  it('the bar hears the signal go and come back by itself, with no player event (K2)', () => {
    playFamilyA();
    emit('playing');
    act(() => { AudioPlayer.toggle(); });
    render(<AudioPlayerBar />);
    expect(document.querySelector('.audio-bar-line2').textContent).toBe('hmarie777 · Country');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(document.querySelector('.audio-bar-line2').textContent).toBe('Not on this phone');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(document.querySelector('.audio-bar-line2').textContent).toBe('hmarie777 · Country');
  });

  it('offline, a song KEPT on this phone never says it is not on it (K1)', async () => {
    const { SongKeep } = await import('../../utils/song-keep.js');
    globalThis.OfflineSongsStore = { all: async () => [{ id: 'aaaaaaaaaaa1', blob: new Blob([new Uint8Array(4)]), bytes: 4, sha256: '', keptAt: 1 }], get: async () => null, put: async () => {}, delete: async () => {} };
    if (!globalThis.indexedDB) globalThis.indexedDB = {};
    SongKeep._reset();
    await SongKeep.ready();
    try {
      playFamilyA();
      emit('playing');
      act(() => { AudioPlayer.toggle(); });
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
      render(<AudioPlayerBar />);
      expect(document.querySelector('.audio-bar-line2').textContent).toBe('hmarie777 · Country');
      expect(document.querySelector('.audio-bar-play').className).not.toContain('is-unavailable');
    } finally { delete globalThis.OfflineSongsStore; SongKeep._reset(); }
  });

  it('a reading has the book mark and Back 15 in place of Next, and no slider either', () => {
    act(() => { AudioPlayer.playLetter({ volKey: 'vol1', letter: { id: 'letter-a', title: 'The Wide Path' }, collectionLabel: 'Volume One' }); });
    render(<AudioPlayerBar />);
    const bar = document.querySelector('.audio-bar');
    expect(bar.className).not.toContain('is-song');
    expect(bar.querySelector('.audio-bar-mark svg')).not.toBeNull();
    expect(bar.querySelector('.audio-bar-cover')).toBeNull();
    expect(bar.querySelector('.audio-bar-seek')).toBeNull();
    expect(bar.querySelector('.audio-bar-play')).not.toBeNull();
    expect(within(bar).getByRole('button', { name: 'Back 10 seconds' })).toBeTruthy();
    expect(within(bar).queryByRole('button', { name: 'Next song' })).toBeNull();
  });
});

const openDesk = () => {
  render(<AudioPlayerBar />);
  fireEvent.click(document.querySelector('.audio-bar-summary'));
  return screen.getByRole('dialog');
};
/** The line that is lit. */
const lit = (desk) => { const n = desk.querySelector('.sp-text .is-now'); return n ? n.textContent : null; };
const playing = () => { const s = AudioPlayer.getState(); return s.queue[s.qi].key; };
const settled = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

describe('a song\'s page, the player while it plays (SongPlayer)', () => {
  it('says the song and its letter above the cover; who made it, how it sounds and how many versions under it; no Speed', () => {
    playFamilyA();
    const desk = openDesk();
    expect(within(desk).getByRole('heading', { level: 2 }).textContent).toBe('Come, Love Awaits You');
    expect(desk.querySelector('.sp-card[data-d="0"] img').getAttribute('src')).toBe('https://votreader.github.io/songs/thumbs/256/aaaaaaaaaaa1.webp');
    expect(desk.querySelector('.sp-name .sp-steady > :not([aria-hidden])').textContent).toBe('hmarie777');
    expect(desk.querySelector('.sp-what').textContent).toMatch(/^Country · \d+:\d\d2\u00a0versions$/);
    expect(desk.querySelector('.sp-people')).toBeNull();   // two versions: both covers are in sight already
    fireEvent.click(within(desk).getByRole('button', { name: 'Words to Live By, Part One · 1' }));
    expect(window.__openAudioText).toHaveBeenCalledWith({ key: 'wtlb1:come-love-awaits-you', title: 'Come, Love Awaits You' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(AudioPlayer.getState().status).not.toBe('idle');   // the song plays on over the letter
  });

  it('the head\'s star saves the version playing, and says so', () => {
    playFamilyA();
    const desk = openDesk();
    const star = () => desk.querySelector('.np-star');
    expect(star().getAttribute('aria-label')).toBe('Save Come, Love Awaits You');
    fireEvent.click(star());
    expect(globalThis.AudioLibraryStore.toggleSongSaved).toHaveBeenCalledWith('aaaaaaaaaaa1');
    expect(globalThis.AudioLibraryStore.toggleSaved).not.toHaveBeenCalled();     // a song, not a recording
    expect(star().getAttribute('aria-label')).toBe('Remove Come, Love Awaits You from Saved');
  });

  it('the transport is Shuffle · Previous · Pause · Next · Repeat, and repeat cycles off → all → one', () => {
    playFamilyA();
    emit('playing');
    const desk = openDesk();
    const names = Array.from(desk.querySelectorAll('.np-transport button')).map((n) => n.getAttribute('aria-label'));
    expect(names).toEqual(['Shuffle', 'Previous song', 'Pause', 'Next song', 'Repeat: off']);
    fireEvent.click(within(desk).getByRole('button', { name: 'Repeat: off' }));
    expect(AudioPlayer.getState().repeat).toBe('all');
    fireEvent.click(within(desk).getByRole('button', { name: 'Repeat: all songs' }));
    expect(AudioPlayer.getState().repeat).toBe('one');
    expect(within(desk).getByRole('switch', { name: 'Shuffle' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(within(desk).getByRole('switch', { name: 'Shuffle' }));
    expect(AudioPlayer.getState().shuffle).toBe(true);
    expect(within(desk).getByRole('switch', { name: 'Shuffle' }).getAttribute('aria-checked')).toBe('true');
  });

  it('the cover beside it plays the next version at the line being sung', async () => {
    LYRICS.aaaaaaaaaaa2 = { v: 1, id: 'aaaaaaaaaaa2', synced: true, lines: [{ t: 'Come, love awaits you', s: 30, e: 34 }, { t: 'The door is open wide', s: 41, e: 45 }] };
    adoptSongCatalog(catalog({ aaaaaaaaaaa2: { lyr: 2 } }));
    try {
      playFamilyA();
      const desk = openDesk();
      await settled();
      at(16);
      expect(lit(desk)).toBe('The door is open wide');
      fireEvent.click(within(desk).getByRole('button', { name: /^Next version: / }));
      await settled();
      expect(playing()).toBe('song:aaaaaaaaaaa2');
      expect(AudioPlayer.getState().time).toBeCloseTo(40.85, 2);
      expect(lit(desk)).toBe('The door is open wide');   // while it loads, too: not the line before
      at(41);
      expect(lit(desk)).toBe('The door is open wide');
    } finally { LYRICS.aaaaaaaaaaa2 = PLAIN; }
  });

  it('sung on the letter’s lines, a paragraph that is the last one’s next line stands right under it', async () => {
    const para = (/** @type {string} */ v, more = {}) => ({ type: 'para', segments: [{ t: 'text', v }], ...more });
    globalThis.colLetterArr = () => [{ id: 'the-open-door', title: 'The Open Door', blocks: [para('Come, love awaits you.'), para('The door is open wide.', { tight: true })] }];
    adoptSongCatalog(catalog({ aaaaaaaaaaa1: { src: { c: 'h', k: 'letter', id: 'wtlb1:the-open-door' } } }));
    playFamilyA();
    const desk = openDesk();
    await settled();
    expect([...desk.querySelectorAll('.sp-text p')].map((p) => [p.textContent, p.classList.contains('is-tight')])).toEqual([['Come, love awaits you.', false], ['The door is open wide.', true]]);
  });

  it('a version whose times were not proved begins at its beginning, and no line of it is ever lit', async () => {
    playFamilyA();
    const desk = openDesk();
    await settled();
    at(16);
    fireEvent.click(within(desk).getByRole('button', { name: /^Next version: / }));
    expect(await within(desk).findByText('Plain words one')).toBeTruthy();
    expect(playing()).toBe('song:aaaaaaaaaaa2');
    expect(AudioPlayer.getState().time).toBe(0);
    at(11);
    expect(lit(desk)).toBeNull();
  });

  const toast = () => (document.getElementById(AUDIO_TOAST_ID) || { textContent: '' }).textContent;
  const sung = (/** @type {Element} */ desk) => [...desk.querySelectorAll('.sp-text .is-sung')].map((n) => n.textContent);

  it('words without times do not look as if a tap went to them, and a tap says so', async () => {
    adoptSongCatalog(catalog({ aaaaaaaaaaa1: { lyr: 2 }, aaaaaaaaaaa2: { lyr: 1 } }));
    playFamilyA();
    const desk = openDesk();
    await settled();
    expect(sung(desk)).toEqual(['Come, love awaits you', 'The door is open wide']);
    fireEvent.click(within(desk).getByRole('button', { name: /^Next version: / }));
    const line = await within(desk).findByText('Plain words one');
    expect(sung(desk)).toEqual([]);
    at(3);
    fireEvent.click(line);
    expect(toast()).toBe('This song can’t jump to a line yet');
    expect(el().currentTime).toBe(3);
  });

  it('a line of the letter that this version leaves out is quiet, and a tap on it says so instead of doing nothing', async () => {
    const para = (/** @type {string} */ v) => ({ type: 'para', segments: [{ t: 'text', v }] });
    globalThis.colLetterArr = () => [{ id: 'the-wide-door', title: 'The Wide Door', blocks: [para('Come, love awaits you.'), para('Nobody is sent away.'), para('The door is open wide.')] }];
    adoptSongCatalog(catalog({ aaaaaaaaaaa1: { src: { c: 'h', k: 'letter', id: 'wtlb1:the-wide-door' } } }));
    playFamilyA();
    const desk = openDesk();
    const line = await within(desk).findByText('Nobody is sent away.');
    expect(sung(desk)).toEqual(['Come, love awaits you.', 'The door is open wide.']);
    at(3);
    fireEvent.click(line);
    expect(toast()).toBe('Not sung in this version');
    expect(el().currentTime).toBe(3);
  });

  it('a song that came without words has its letter’s, by the app’s own times: the lines it sings can be tapped, and the others say they are not sung', async () => {
    const para = (/** @type {string} */ v) => ({ type: 'para', segments: [{ t: 'text', v }] });
    globalThis.colLetterArr = () => [{ id: 'the-narrow-gate', title: 'The Narrow Gate', blocks: [para('Come, love awaits you.'), para('The door is open wide.'), para('Nobody is sent away.')] }];
    adoptSongCatalog({ ...SONG_FIXTURE, songs: [{ ...SONG_FIXTURE.songs[0], id: 'e0e0e0e0e0e1', f: 'the-narrow-gate', t: 'The Narrow Gate', w: 'only', k: 'letter', vs: true, lyr: 0, src: { c: 'h', k: 'letter', id: 'wtlb1:the-narrow-gate' } }] });
    act(() => { AudioPlayer.playSongs({ filter: { family: 'the-narrow-gate' } }); });
    const desk = openDesk();
    expect(sung(desk)).toEqual(['Come, love awaits you.', 'Nobody is sent away.']);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    el().duration = 60;
    emit('durationchange');
    at(12.5);
    expect(lit(desk)).toBe('Nobody is sent away.');
    fireEvent.click(within(desk).getByText('The door is open wide.'));
    expect(toast()).toBe('Not sung in this version');
    expect(el().currentTime).toBe(12.5);
    fireEvent.click(within(desk).getByText('Come, love awaits you.'));
    expect(el().currentTime).toBeCloseTo(4.85, 2);
  });

  it('"2 versions" lays all of them out by who made them; one plays, the sheet stays; a song\'s versions can all be played', async () => {
    playFamilyA();
    const desk = openDesk();
    fireEvent.click(within(desk).getByRole('button', { name: /versions$/ }));
    const sheet = document.querySelector('.sp-versions');
    const tiles = within(sheet).getAllByRole('radio');
    expect(tiles).toHaveLength(2);
    expect(tiles.map((t) => t.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    fireEvent.click(tiles[1]);
    await settled();
    expect(playing()).toBe('song:aaaaaaaaaaa2');
    expect(document.querySelector('.sp-versions')).not.toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Play all 2' }));
    expect(AudioPlayer.getState().queue.map((t) => t.key)).toEqual(['song:aaaaaaaaaaa2', 'song:aaaaaaaaaaa1']);
  });

  it('the menu votes, opens Up next and the sleep timer, and shares', () => {
    playFamilyA();
    const desk = openDesk();
    fireEvent.click(within(desk).getByRole('button', { name: 'More for Come, Love Awaits You' }));
    const sheet = document.querySelector('.song-menu-sheet');
    expect(within(sheet).getByRole('switch', { name: 'I like it' })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: /^Up next/ })).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: /^Share/ })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Sleep timer/ }));
    expect(document.querySelector('.song-menu-sheet')).toBeNull();
    expect(screen.getByRole('dialog', { name: /Sleep/ })).toBeTruthy();
  });

  it('the sung line is lit, the box follows it, and a tap on a line plays from it', async () => {
    const calls = [];
    const prev = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = function (o) { calls.push([this.className, o && o.top]); };
    try {
      playFamilyA();
      const desk = openDesk();
      expect(await within(desk).findByText('Come, love awaits you')).toBeTruthy();
      at(11);
      expect(lit(desk)).toBe('Come, love awaits you');
      expect(calls.filter((c) => c[0] === 'sp-words').length).toBe(1);
      el().duration = 100;
      emit('durationchange');
      fireEvent.click(within(desk).getByText('The door is open wide'));
      expect(el().currentTime).toBeCloseTo(14.85, 2);   // a breath before it, and it is lit
      expect(lit(desk)).toBe('The door is open wide');
    } finally { HTMLElement.prototype.scrollTo = prev; }
  });

  it('(so-lyrbox) a finger in the words holds them still for a few seconds; scrolled, they take the page, and a tap on the name brings the cover back', async () => {
    const calls = [];
    const prev = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = function (o) { calls.push(o && o.top); };
    const now = vi.spyOn(Date, 'now');
    let clock = 1000000;
    now.mockImplementation(() => clock);
    try {
      playFamilyA();
      const desk = openDesk();
      await within(desk).findByText('Come, love awaits you');
      at(11);
      expect(calls.length).toBe(1);
      const box = desk.querySelector('.sp-words');
      fireEvent.touchStart(box, { touches: [{ clientX: 100, clientY: 600 }] });
      clock += 1000;
      at(16);
      expect(calls.length).toBe(1);                       // the hand has it
      expect(lit(desk)).toBe('The door is open wide');    // still lit
      clock += 6000;
      at(11);
      expect(calls.length).toBe(2);                       // let go: it follows again
      fireEvent.touchMove(box, { touches: [{ clientX: 100, clientY: 560 }] });
      expect(desk.querySelector('.sp').classList.contains('is-reading')).toBe(true);
      fireEvent.click(within(desk).getByRole('button', { name: 'Come, Love Awaits You. Show the cover' }));
      expect(desk.querySelector('.sp').classList.contains('is-reading')).toBe(false);
    } finally { HTMLElement.prototype.scrollTo = prev; now.mockRestore(); }
  });

  /* n3-10 (sweep 2): the player tells the page the time once a second, and the light moved only then, up to a second
     late on a line. While a song plays, the page reads the element's own clock each frame (getPreciseTime). Into a gap
     too (sweep 2026-10-13): "between lines" (-1) is an answer, not a reason to use the page's older time. */
  it('(n3-10) the light reaches the next line, and leaves the last one, between the player’s once-a-second updates', async () => {
    const rafPrev = globalThis.requestAnimationFrame;
    const cafPrev = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
    const frames = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
    try {
      playFamilyA();
      emit('playing');
      const desk = openDesk();
      expect(await within(desk).findByText('Come, love awaits you')).toBeTruthy();
      await frames(40);
      at(14);
      await frames(40);
      expect(lit(desk)).toBe('Come, love awaits you');
      el().readyState = 4;                         // a playing element has its metadata (getPreciseTime reads it then)
      el().currentTime = 15.3;                       // no timeupdate yet: the page's clock still says 14
      await frames(60);
      expect(lit(desk)).toBe('The door is open wide');
      at(20);
      el().currentTime = 21.5;                       // past the last line's breath; the page's clock still says 20
      await frames(60);
      expect(lit(desk)).toBeNull();
    } finally {
      globalThis.requestAnimationFrame = rafPrev;
      globalThis.cancelAnimationFrame = cafPrev;
    }
  });

  it('a song without words has none; an instrumental says so', async () => {
    act(() => { AudioPlayer.playSongs({ filter: { family: 'fam-b' } }); });
    let desk = openDesk();
    await settled();
    expect(desk.querySelector('.sp-text')).toBeNull();
    expect(desk.querySelector('.sp-count')).toBeNull();   // one version: nothing beside it
    cleanup();
    AudioPlayer.stop();
    adoptSongCatalog(catalog({ bbbbbbbbbbb1: { dl: 'instrumental' } }));
    act(() => { AudioPlayer.playSongs({ filter: { family: 'fam-b' } }); });
    desk = openDesk();
    expect(desk.querySelector('.sp-words').textContent).toContain('Instrumental');
  });

  it('a song a friend sent waits with a Play on its cover', async () => {
    act(() => { AudioPlayer.holdSong('aaaaaaaaaaa2', { filter: { family: 'fam-a' } }); });
    const desk = openDesk();
    expect(playing()).toBe('song:aaaaaaaaaaa2');
    expect(AudioPlayer.getState().status).toBe('paused');
    fireEvent.click(desk.querySelector('.sp-card .sp-card-hit[aria-label="Play"]'));
    await settled();
    expect(AudioPlayer.getState().status).toBe('loading');
    expect(desk.querySelector('.sp-play')).toBeNull();
  });

  /* Two songs of two letters, sung by the same two people: x1, x2 and y1, y2 by Ann, x3 and y3 by Ben. */
  const two = () => {
    const src = (/** @type {string} */ f) => ({ k: 'letter', id: 'wtlb1:' + f, c: 'h' });
    const as = (/** @type {string} */ id, f, cr) => ({ ...SONG_FIXTURE.songs[0], id, f, cr, t: 'Song ' + f, v: 'Folk', fs: '2026-01-01', src: src(f) });
    const ids = { x1: 'eeeeeeeeeee1', x2: 'eeeeeeeeeee2', x3: 'eeeeeeeeeee3', y1: 'fffffffffff1', y2: 'fffffffffff2', y3: 'fffffffffff3' };
    adoptSongCatalog({ ...SONG_FIXTURE, songs: Object.entries(ids).map(([k, id]) => as(id, k[0], k[1] === '3' ? 'Ben' : 'Ann')),
      families: ['x', 'y'].map((f) => ({ ...SONG_FIXTURE.families[0], id: f, t: 'Song ' + f, src: src(f), feat: ids[f + '1'], vfeat: ids[f + '1'], n: 3 })) });
    return ids;
  };
  const face = (/** @type {any} */ desk, /** @type {RegExp} */ name) => within(desk.querySelector('.sp-tile').parentElement).getByRole('radio', { name });

  it('a person’s cover plays a version of the song that is on, also when another song of theirs was heard before it', async () => {
    const ids = two();
    act(() => { AudioPlayer.playSongs({ ids: [ids.x2, ids.y3] }); });
    const desk = openDesk();
    act(() => { AudioPlayer.next(); });
    await settled();
    expect(playing()).toBe('song:' + ids.y3);
    expect(desk.querySelector('.sp-title').textContent).toBe('Song y');
    fireEvent.click(face(desk, /^Ann/));
    await settled();
    expect(playing()).toBe('song:' + ids.y1);
  });

  it('with no signal a person’s cover stands for the version of theirs that is on the phone, and plays it', async () => {
    const { SongKeep } = await import('../../utils/song-keep.js'), { NetStatus } = await import('../../utils/net-status.js');
    const ids = two();
    const recs = new Map([ids.y2, ids.y3].map((id) => [id, { id, blob: new Blob([new Uint8Array(4)]), bytes: 4, sha256: '', keptAt: 1 }]));
    globalThis.OfflineSongsStore = { all: async () => [...recs.values()], get: async (id) => recs.get(id) || null, put: async () => {}, delete: async () => {} };
    if (!globalThis.indexedDB) globalThis.indexedDB = {};
    SongKeep._reset();
    await SongKeep.ready();
    try {
      act(() => { AudioPlayer.playSongs({ ids: [ids.y3] }); });
      const desk = openDesk();
      act(() => { NetStatus.reportFailure(); });
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
      expect(face(desk, /^Ann/).classList.contains('is-off')).toBe(false);
      fireEvent.click(face(desk, /^Ann/));
      await settled();
      expect(playing()).toBe('song:' + ids.y2);
    } finally { NetStatus._reset(); delete globalThis.OfflineSongsStore; SongKeep._reset(); }
  });

  it('with no signal a song beside it plays the version that is on the phone', async () => {
    const { SongKeep } = await import('../../utils/song-keep.js'), { NetStatus } = await import('../../utils/net-status.js');
    const both = SONG_FIXTURE.songs.find((s) => s.id === 'ccccccccccc2');
    adoptSongCatalog({ ...SONG_FIXTURE, songs: SONG_FIXTURE.songs.map((s) => (s.id === 'ccccccccccc1' ? { ...both, id: s.id } : s)),
      families: SONG_FIXTURE.families.map((f) => (f.id === 'fam-c' ? { ...f, t: 'Come, Love Awaits You' } : f)) });
    const recs = new Map(['aaaaaaaaaaa1', 'ccccccccccc1'].map((id) => [id, { id, blob: new Blob([new Uint8Array(4)]), bytes: 4, sha256: '', keptAt: 1 }]));
    globalThis.OfflineSongsStore = { all: async () => [...recs.values()], get: async (id) => recs.get(id) || null, put: async () => {}, delete: async () => {} };
    if (!globalThis.indexedDB) globalThis.indexedDB = {};
    SongKeep._reset();
    await SongKeep.ready();
    try {
      act(() => { AudioPlayer.playSongs({ ids: ['aaaaaaaaaaa1'] }); });
      const desk = openDesk();
      act(() => { NetStatus.reportFailure(); });
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
      fireEvent.click(within(within(desk).getByRole('group', { name: 'Another song with this name' })).getByRole('button', { name: /^Play / }));
      await settled();
      expect(playing()).toBe('song:ccccccccccc1');
    } finally { NetStatus._reset(); delete globalThis.OfflineSongsStore; SongKeep._reset(); }
  });

  it('with no signal a version that is not on the phone is dim, and a tap on it leaves what plays', async () => {
    const { NetStatus } = await import('../../utils/net-status.js');
    try {
      playFamilyA();
      const desk = openDesk();
      act(() => { NetStatus.reportFailure(); });
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
      expect(desk.querySelector('.sp-card[data-d="1"]').classList.contains('is-off')).toBe(true);
      expect(desk.querySelector('.sp-card[data-d="0"]').classList.contains('is-off')).toBe(false);   // it plays
      fireEvent.click(within(desk).getByRole('button', { name: /^Next version: / }));
      expect(playing()).toBe('song:aaaaaaaaaaa1');
      expect(document.getElementById('vot-toast-song-offline').textContent).toContain('isn’t on this phone');
    } finally { NetStatus._reset(); }
  });
});

describe('one letter that several people sing, each by a title of their own (12-27: "those versions weren\'t actually selectable")', () => {
  const LETTERS = [{ id: 'i-am', num: 10, title: 'And He Shall Be Called I AM' }], raf = globalThis.requestAnimationFrame;
  beforeEach(() => { globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16); });   // jsdom's own frames count from another start
  afterEach(() => { globalThis.requestAnimationFrame = raf; });
  /** Open the page of a song that plays with the others of its letter, as the letter's own button does. */
  const open = async (/** @type {string} */ id, more = {}) => {
    globalThis.COL_BY_KEY = new Map([['one', { volKey: 'one', kind: 'letter', label: 'Volume One', letterScreen: 'letter' }]]);
    globalThis.colLetterArr = () => LETTERS;
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(LYRICS.aaaaaaaaaaa1) }));
    adoptSongCatalog({ ...TAKES_FIXTURE, version: 'page', ...more });
    act(() => { AudioPlayer.playSongs({ ids: ['ddd000000001', 'ccc000000001', 'bbb000000001', 'aaa000000001', 'aaa000000002'], startId: id }); });
    const desk = openDesk();
    await settled();
    return desk;
  };
  const seen = (/** @type {any} */ desk, /** @type {string} */ at) => desk.querySelector(at + ' .sp-steady > :not([aria-hidden])').textContent;
  const title = (/** @type {any} */ desk) => seen(desk, '.sp-title');
  const under = (/** @type {any} */ desk) => [seen(desk, '.sp-name'), desk.querySelector('.sp-what > span').textContent];

  it('the page counts all of them, the whole letter first; each goes by its own name, its letter under it, and says when it is a part', async () => {
    const desk = await open('ddd000000001');
    expect(title(desk)).toBe('And He Shall Be Called I AM');
    expect(desk.querySelector('.sp-from').textContent).toBe('Volume One · 10');   // its own name is the letter's: which one it is
    expect(under(desk)).toEqual(['Name not known', 'Country · 11:40']);           // all of it: nothing to say
    expect(desk.querySelector('.sp-count').textContent).toBe('5\u00a0versions');
    fireEvent.click(within(desk).getByRole('button', { name: 'Next version: I am The I AM..., YahuShua & The Volumes of Truth, Folk, 8:03, Part of the letter' }));
    await settled();
    expect(playing()).toBe('song:ccc000000001');
    await waitFor(() => { expect(title(desk)).toBe('I am The I AM...'); });   // the covers have moved
    expect(desk.querySelector('.sp-from').textContent).toBe('And He Shall Be Called I AM');
    expect(under(desk)).toEqual(['YahuShua & The Volumes of Truth', 'Folk · 8:03 · Part of the letter']);
    expect(await within(desk).findByRole('button', { name: /^Previous version: And He Shall Be Called I AM, / })).toBeTruthy();
    expect([...desk.querySelectorAll('.sp-tile, .sp-chip')].map((x) => x.getAttribute('aria-label'))).toEqual(
      ['Name not known', 'YahuShua & The Volumes of Truth', 'SteadfastRepetition0776', 'Yah’s Beats, 2 versions']);
  });

  it('"5 versions" has them by name, the parts under that word, and is called as the letter is', async () => {
    const desk = await open('ddd000000001');
    fireEvent.click(within(desk).getByRole('button', { name: /versions$/ }));
    const sheet = document.querySelector('.sp-versions');
    expect(within(sheet).getByRole('heading', { name: 'And He Shall Be Called I AM' })).toBeTruthy();
    const said = [...sheet.querySelectorAll('.sp-who, .ui-label, .sp-tile')].map((x) => (x.matches('.sp-tile') ? [...x.querySelectorAll('.sp-tile-name, .sp-tile-more')].map((y) => y.textContent).join(' | ') : x.textContent));
    expect(said).toEqual(['Name not known', 'And He Shall Be Called I AM | Country · 11:40', 'Part of the letter',
      'YahuShua & The Volumes of Truth', 'I am The I AM... | Folk · 8:03', 'SteadfastRepetition0776', 'I Am The Amen | Pop · 8:00', 'Yah’s Beats', 'I AM | Rock · 3:22', 'I AM | Metal · 3:59']);
    fireEvent.click(within(sheet).getAllByRole('radio')[3]);
    await settled();
    expect(playing()).toBe('song:aaa000000001');
    expect(AudioPlayer.getState().queue.map((t) => t.key.slice(5, 9))).toEqual(['ddd0', 'ccc0', 'bbb0', 'aaa0', 'aaa0']);   // it stands in the queue: nothing changes places
  });

  it('a tap on the person who is playing already shows the versions, where that person made several', async () => {
    const desk = await open('aaa000000001');
    const tile = (/** @type {RegExp} */ name) => within(desk).getByRole('radio', { name });
    fireEvent.click(tile(/^Yah’s Beats, 2 versions/));
    expect(playing()).toBe('song:aaa000000001');
    expect(document.querySelector('.sp-versions')).toBeTruthy();
    cleanup();
    const one = await open('ccc000000001');
    fireEvent.click(within(one).getByRole('radio', { name: /^YahuShua & The Volumes of Truth/ }));
    expect(document.querySelector('.sp-versions')).toBeNull();
  });

  const nextUp = (/** @type {any} */ desk) => (desk.querySelector('.sp-next') || { textContent: null }).textContent;

  it('says what Next will bring: its name, or by the same name who made it, or how it sounds and how long it is', async () => {
    const desk = await open('ddd000000001');
    const said = [];
    for (let i = 0; i < 5; i++) {
      said.push(nextUp(desk));
      if (i < 4) fireEvent.click(within(desk).getByRole('button', { name: 'Next song' }));
    }
    expect(said).toEqual(['Next: I am The I AM...', 'Next: I Am The Amen', 'Next: I AM', 'Next: Metal · 3:59', null]);
    act(() => { AudioPlayer.setRepeat('all'); });
    expect(nextUp(desk)).toBe('Next: And He Shall Be Called I AM');
    fireEvent.click(desk.querySelector('.sp-next'));
    expect(screen.getByRole('dialog', { name: 'Up next' })).toBeTruthy();
    cleanup();
    AudioPlayer.stop();
    AudioPlayer.setRepeat('off');
    expect(nextUp(await open('ddd000000001', { songs: TAKES_FIXTURE.songs.map((s) => ({ ...s, f: 'i-am', t: 'I AM' })), version: 'same' }))).toBe('Next: YahuShua & The Volumes of Truth');
  });

  it('says it on a bar that is only restored yet too, with Repeat all round to the first', async () => {
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: false }));
    adoptSongCatalog({ ...TAKES_FIXTURE, version: 'restored' });
    act(() => { AudioPlayer.holdSong('ccc000000001', { ids: ['ddd000000001', 'ccc000000001', 'bbb000000001'] }); });
    expect(AudioPlayer.getState()).toMatchObject({ restoring: true, status: 'paused' });
    const desk = openDesk();
    await waitFor(() => expect(nextUp(desk)).toBe('Next: I Am The Amen'));
    cleanup();
    act(() => { AudioPlayer.holdSong('bbb000000001', { ids: ['ddd000000001', 'ccc000000001', 'bbb000000001'] }); });
    const last = openDesk();
    act(() => { AudioPlayer.setRepeat('all'); });
    await waitFor(() => expect(nextUp(last)).toBe('Next: And He Shall Be Called I AM'));
    act(() => { AudioPlayer.setRepeat('off'); });
    expect(nextUp(last)).toBeNull();
  });

  it('with no signal, what Next will bring is the next one on this phone', async () => {
    const { SongKeep } = await import('../../utils/song-keep.js'), { NetStatus } = await import('../../utils/net-status.js');
    const kept = vi.spyOn(SongKeep, 'isKept').mockImplementation((id) => id === 'bbb000000001');
    try {
      const desk = await open('ddd000000001');
      act(() => { NetStatus.reportFailure(); });
      expect(nextUp(desk)).toBe('Next: I Am The Amen');
      kept.mockReturnValue(false);
      act(() => { NetStatus._reset(); NetStatus.reportFailure(); });
      expect(nextUp(desk)).toBeNull();
    } finally { kept.mockRestore(); NetStatus._reset(); }
  });

  it('Up next tells two of the same name apart by how they sound', async () => {
    const desk = await open('bbb000000001');
    fireEvent.click(desk.querySelector('.sp-next'));
    expect([...document.querySelectorAll('.np-upnext-list .audio-manager-queue-main')].map((r) => r.querySelector('strong').textContent + ' | ' + r.querySelector('small').textContent)).toEqual(['I AM | Yah’s Beats · Rock · 3:22', 'I AM | Yah’s Beats · Metal · 3:59']);
  });

  it('after the words: what is not a version of it, by whose words they are, and the other song of its name', async () => {
    const desk = await open('aaa000000001');
    expect([...desk.querySelectorAll('.sp-beside')].map((g) => [g.previousElementSibling.textContent, ...[...g.querySelectorAll('.ui-row')].map((r) => r.querySelector('.ui-row-title').textContent + ' | ' + r.querySelector('.ui-row-meta').textContent.replaceAll('\u00a0', ' '))])).toEqual([
      ['More from this letter', 'YO SOY | EscrituraModerna · Spanish', 'The Letter, Read | Taylor · Spoken'],
      ['With words from this letter', 'You Are | Yah’s Beats · Pop'],
      ['Inspired by this letter', 'I AM | hmarie777 · Folk'],
    ]);
  });

  it('one title for all of them stands once, and whole ones alone have no word about parts', async () => {
    const songs = TAKES_FIXTURE.songs.map((s) => ({ ...s, pt: 0, f: 'i-am', t: 'I AM' }));
    const desk = await open('ddd000000001', { songs, version: 'one' });
    expect(desk.querySelector('.sp-title').textContent).toBe('I AM');
    fireEvent.click(within(desk).getByRole('button', { name: /versions$/ }));
    const sheet = document.querySelector('.sp-versions');
    expect(within(sheet).getByRole('heading', { name: 'I AM' })).toBeTruthy();
    expect(sheet.textContent).not.toContain('Part of the letter');
    expect(sheet.querySelector('.sp-tile-name').textContent).toBe('Rock');
  });
});

describe('a song row\'s ⋯: Play next / Add to queue (pl-l2 L3)', () => {
  it('lines the song up after the one playing, and says so', () => {
    playFamilyA();
    const before = AudioPlayer.getState().queue.length;
    const song = songById('bbbbbbbbbbb1');
    render(<SongRows rows={[songLine([song])]} label="Songs" />);
    fireEvent.click(screen.getByRole('button', { name: 'More for Lead Me To That Place' }));
    // W3d: the row's menu is the song sheet (listen.html au-songmenu).
    const sheet = screen.getByRole('dialog', { name: 'Lead Me To That Place' });
    expect(within(sheet).getByRole('button', { name: 'Add to Up next' })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Play next' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const st = AudioPlayer.getState();
    expect(st.queue).toHaveLength(before + 1);
    expect(st.queue[st.qi + 1].key).toBe('song:bbbbbbbbbbb1');
    expect(document.getElementById('vot-toast-audio').textContent).toBe('Playing next: Lead Me To That Place');
  });
});

// PL-LISTEN (REVIEW-listen 11): offline, a song not kept cannot play (its row's play is off), yet its menu still
// lined it up in Up next, where it failed or was skipped when its turn came.
describe('a song row\'s menu with no signal', () => {
  it('offers no Play next or Up next for a song that is not on the phone; Save stays', async () => {
    const { NetStatus } = await import('../../utils/net-status.js');
    try {
      const song = songById('bbbbbbbbbbb1');
      render(<SongRows rows={[songLine([song])]} label="Songs" />);
      act(() => { NetStatus.reportFailure(); });
      fireEvent.click(screen.getByRole('button', { name: 'More for Lead Me To That Place' }));
      const sheet = screen.getByRole('dialog', { name: 'Lead Me To That Place' });
      expect(within(sheet).queryByRole('button', { name: 'Play next' })).toBeNull();
      expect(within(sheet).queryByRole('button', { name: 'Add to Up next' })).toBeNull();
      expect(within(sheet).getByRole('group', { name: 'Your vote on Lead Me To That Place' })).toBeTruthy();
    } finally { NetStatus._reset(); }
  });
});

describe('textKeyOf: a song\'s text is the letter it came from', () => {
  it('only at medium or high confidence, never the song key itself', () => {
    expect(textKeyOf({ key: 'song:aaaaaaaaaaa1' })).toBe('wtlb1:come-love-awaits-you');
    expect(hasTextDestination({ key: 'song:aaaaaaaaaaa1' })).toBe(true);
    expect(textKeyOf({ key: 'song:ccccccccccc1' })).toBeNull();   // a low link
    expect(textKeyOf({ key: 'song:bbbbbbbbbbb1' })).toBeNull();   // no letter
    expect(hasTextDestination({ key: 'song:bbbbbbbbbbb1' })).toBe(false);
    expect(textKeyOf({ key: 'song:ffffffffffff' })).toBeNull();   // not in the catalog
  });
});

describe('lyricLineAt', () => {
  const lines = [{ s: 10, e: 14 }, { s: 15, e: 19 }, { s: 40, e: 44 }];
  it('finds the line being sung, and none before the first or in a long gap', () => {
    expect(lyricLineAt(lines, 5)).toBe(-1);
    expect(lyricLineAt(lines, 12)).toBe(0);
    expect(lyricLineAt(lines, 14.5)).toBe(0);    // a breath between lines keeps the last one
    expect(lyricLineAt(lines, 16)).toBe(1);
    expect(lyricLineAt(lines, 30)).toBe(-1);     // an instrumental break
    expect(lyricLineAt(lines, 41)).toBe(2);
  });
});

/* The verbatim gate (Corbin 2026-09-25): the desk never says a song's words are the letter's unless it sings them.
   Golden: "Born Again" (Rock, hmarie777) sings wholly new lyrics. */
describe('the full player: the verbatim gate', () => {
  beforeEach(() => {
    LYRICS['620080f78d26'] = { v: 1, id: '620080f78d26', synced: false, lines: [{ t: 'New words of the song', s: 1, e: 4 }] };
    LYRICS['179aabfb6748'] = { v: 1, id: '179aabfb6748', synced: false, lines: [{ t: 'Come, love awaits you', s: 1, e: 4 }] };
    globalThis.COL_BY_KEY = new Map([
      ['three', { volKey: 'three', label: 'Volume Three', letterScreen: 'three-letter' }],
      ['wtlb1', { volKey: 'wtlb1', label: 'Words to Live By, Part One', letterScreen: 'wtlb1-entry' }],
    ]);
    globalThis.colLetterArr = (col) => (col.volKey === 'three' ? [{ id: 'born-again', title: 'Born Again' }] : [{ id: 'come-love-awaits-you', title: 'Come, Love Awaits You' }]);
    _resetSongCatalogForTests();
    adoptSongCatalog(VERBATIM_FIXTURE);
  });
  afterEach(() => { delete LYRICS['620080f78d26']; delete LYRICS['179aabfb6748']; });

  it('(golden) "Born Again": inspired by its letter, and its words are the ones that were heard', async () => {
    act(() => { AudioPlayer.playSongs({ filter: { family: 'born-again' } }); });
    const desk = openDesk();
    expect(await within(desk).findByText('New words of the song')).toBeTruthy();
    fireEvent.click(within(desk).getByRole('button', { name: 'Inspired by Volume Three · 1' }));
    expect(window.__openAudioText).toHaveBeenCalledTimes(1);
  });

  it('a song of the letter’s own words names the letter alone', () => {
    act(() => { AudioPlayer.playSongs({ filter: { family: 'come-love-awaits-you' } }); });
    expect(within(openDesk()).getByRole('button', { name: 'Words to Live By, Part One · 1' })).toBeTruthy();
  });
});
