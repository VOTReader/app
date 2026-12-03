// @ts-nocheck -- drives the REAL AudioPlayer singleton through a fake media element.
/* Songs of the Letters on the bar and the desk (songs-U2: L3 + L5).
   The bar's song skin (picture final-08), the desk's song mode (final-04),
   the song → letter arm of textKeyOf, and the lyrics card. Same harness as
   AudioManagerSheet.test: the real player store, a FakeAudio element, the
   real catalog module with the test fixture adopted. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AudioPlayer } from '../../utils/audio-player.js';
import { adoptSongCatalog, _resetSongCatalogForTests } from '../../utils/song-catalog.js';
import { SONG_FIXTURE, VERBATIM_FIXTURE } from '../../utils/song-catalog.fixture.js';
import { AudioPlayerBar } from './AudioPlayerBar.jsx';
import { textKeyOf, hasTextDestination } from './AudioShelf.jsx';
import { _resetSongLyricsForTests, lyricLineAt, SongListRow } from './SongParts.jsx';
import { songById } from '../../utils/song-catalog.js';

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
  for (const k of ['Audio', 'AudioLibraryStore', 'COL_BY_KEY', 'colLetterArr', 'AUDIO_MANIFEST']) delete globalThis[k];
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
    expect(bar.querySelector('.audio-bar-line2').textContent).toBe('Country · hmarie777');
    expect(within(bar).getByRole('button', { name: 'Pause' }).className).toContain('audio-bar-play');
    expect(bar.querySelector('.audio-bar-seek')).toBeNull();
    expect(bar.querySelector('.audio-bar-line')).not.toBeNull();
    expect(bar.querySelector('.audio-bar-pull')).toBeNull();                     // the pull tab is gone (brief 3a)
    expect(within(bar).queryByRole('button', { name: 'Back 10 seconds' })).toBeNull();   // songs: Play / Next / Close
    fireEvent.click(within(bar).getByRole('button', { name: 'Next song' }));
    expect(AudioPlayer.getState().qi).toBe(1);
    fireEvent.click(within(bar).getByRole('button', { name: 'Close player' }));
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
    expect(document.querySelector('.audio-bar-line2').textContent).toBe('Country · hmarie777');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(document.querySelector('.audio-bar-line2').textContent).toBe('Not on this phone');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
    act(() => { window.dispatchEvent(new Event('online')); });
    expect(document.querySelector('.audio-bar-line2').textContent).toBe('Country · hmarie777');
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
      expect(document.querySelector('.audio-bar-line2').textContent).toBe('Country · hmarie777');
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

  it('the bar and desk buttons take the reading serif, and the journal button lifts over the bar (W3-07, W3-01)', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const css = readFileSync(resolve(here, '../../../app.css'), 'utf-8');
    expect(css).toContain(':where(.audio-bar, .audio-manager-sheet, .np-sheet) button { font-family: inherit; }');
    const journal = readFileSync(resolve(here, '../../styles/journal-styles.js'), 'utf-8');
    // cz1: the FAB rides the bottom dock, whose player row is the bar plus its pull tab while one is open.
    expect(journal).toContain('.jrn-fab { position: fixed; bottom: calc(16px + max(var(--dock-tabbar, 0px), var(--dock-sys, env(safe-area-inset-bottom, 0px))) + var(--dock-player, 0px));');
  });
});

describe('the full player in song mode (pictures 08-09, pl-l2)', () => {
  const openDesk = () => {
    render(<AudioPlayerBar />);
    fireEvent.click(document.querySelector('.audio-bar-summary'));
    return screen.getByRole('dialog');
  };
  /** The Lyrics view takes the cover's place (picture 09). */
  const openLyrics = (desk) => { fireEvent.click(within(desk).getByRole('button', { name: 'Lyrics' })); return desk; };

  it('heads with the cover, the version chip and From the letter; no Speed', () => {
    playFamilyA();
    const desk = openDesk();
    expect(desk.querySelector('.np-cover img')).not.toBeNull();
    expect(within(desk).getByRole('heading', { level: 2 }).textContent).toBe('Come, Love Awaits You');
    expect(within(desk).getByRole('button', { name: /^Version: / }).textContent).toMatch(/1 of 2/);
    fireEvent.click(within(desk).getByRole('button', { name: /From the letter — Come, Love Awaits You/ }));
    expect(window.__openAudioText).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^Speed/ })).toBeNull();
  });

  it('(W-02) the Song page tool opens the song page, and the player closes; the song plays on', () => {
    window.__openSongs = vi.fn();
    try {
      playFamilyA();
      const desk = openDesk();
      expect(within(desk).queryByRole('button', { name: /^More for / })).toBeNull();   // no ⋯ menu (listen.html au-splayer)
      const page = within(desk).getByRole('button', { name: 'Song page of Come, Love Awaits You' });
      expect(page.querySelector('.np-tool-value').textContent).toBe('Open');
      fireEvent.click(page);
      expect(window.__openSongs).toHaveBeenCalledWith([{ k: 'song', v: 'fam-a' }], '');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(AudioPlayer.getState().status).not.toBe('idle');
    } finally { delete window.__openSongs; }
  });

  it('the Song page tool is disabled where no song page can open', () => {
    playFamilyA();
    const desk = openDesk();
    expect(within(desk).getByRole('button', { name: 'Song page of Come, Love Awaits You' }).disabled).toBe(true);
  });

  it('the head\'s star saves the song playing, and says so', () => {
    playFamilyA();
    const desk = openDesk();
    const star = () => desk.querySelector('.np-star');
    expect(star().getAttribute('aria-label')).toBe('Save Come, Love Awaits You');
    fireEvent.click(star());
    expect(globalThis.AudioLibraryStore.toggleSongSaved).toHaveBeenCalledWith('aaaaaaaaaaa1');
    expect(globalThis.AudioLibraryStore.toggleSaved).not.toHaveBeenCalled();     // a song, not a recording
    expect(star().getAttribute('aria-label')).toBe('Remove Come, Love Awaits You from Saved');
    expect(star().hasAttribute('aria-pressed')).toBe(false);   // the label says it (lw-check-7 #9)
  });

  it('(U 8.6) the player keeps no song on the phone: Downloads is the one place', () => {
    act(() => { AudioPlayer.playSongs({ filter: { family: 'fam-b' } }); });
    const desk = openDesk();
    expect(within(desk).queryByRole('button', { name: /on this phone|needs a connection/ })).toBeNull();
    expect(Array.from(desk.querySelectorAll('.np-tools .np-tool-word')).map((n) => n.textContent)).toEqual(['Lyrics', 'Sleep', 'Up next', 'Song page']);
  });

  it('the Versions card switches to another version from the start and keeps the queue after it', () => {
    playFamilyA();
    at(40);
    const desk = openDesk();
    fireEvent.click(within(desk).getByRole('button', { name: /^Version: / }));
    fireEvent.click(screen.getByRole('button', { name: /^Pop/ }));
    const st = AudioPlayer.getState();
    expect(st.queue[st.qi].key).toBe('song:aaaaaaaaaaa2');
    expect(el().currentTime).toBe(0);
  });

  it('the transport is Shuffle · Previous · Pause · Next · Repeat, and repeat cycles off → all → one', () => {
    playFamilyA();
    emit('playing');
    const desk = openDesk();
    const names = Array.from(desk.querySelectorAll('.np-transport button')).map((n) => n.getAttribute('aria-label'));
    expect(names).toEqual(['Shuffle', 'Previous song', 'Pause', 'Next song', 'Repeat: off']);
    fireEvent.click(within(desk).getByRole('button', { name: 'Repeat: off' }));
    expect(AudioPlayer.getState().repeat).toBe('all');
    fireEvent.click(within(desk).getByRole('button', { name: 'Repeat: the queue' }));
    expect(AudioPlayer.getState().repeat).toBe('one');
    // TalkBack says an aria-pressed button's state on no focus (lw-check-7 #9): Shuffle is a switch; Repeat's label says its mode
    expect(within(desk).getByRole('switch', { name: 'Shuffle' }).getAttribute('aria-checked')).toBe('false');
    expect(desk.querySelector('.np-transport [aria-pressed]')).toBeNull();
    fireEvent.click(within(desk).getByRole('switch', { name: 'Shuffle' }));
    expect(AudioPlayer.getState().shuffle).toBe(true);
    expect(within(desk).getByRole('switch', { name: 'Shuffle' }).getAttribute('aria-checked')).toBe('true');
  });

  it('synced lyrics wash the line being sung; Follow along can be turned off', async () => {
    playFamilyA();
    const desk = openLyrics(openDesk());
    expect(await within(desk).findByText('Come, love awaits you')).toBeTruthy();
    at(11);
    expect(desk.querySelector('.song-lyrics-line.is-now').textContent).toBe('Come, love awaits you');
    at(16);
    expect(desk.querySelector('.song-lyrics-line.is-now').textContent).toBe('The door is open wide');
    fireEvent.click(within(desk).getByRole('button', { name: 'Follows the song' }));
    expect(within(desk).getByRole('button', { name: 'Follow the song' }).getAttribute('aria-pressed')).toBe('false');
    expect(desk.querySelector('.song-lyrics-foot').textContent).toBe('Words from the letter “Come, Love Awaits You” · lyrics transcribed');
  });

  /* so-lyrbox (Corbin 10-24, 'Right Every Wrong'): in the full player the lyrics never moved and a finger could not
     scroll them. The lines box had no height of its own, so the player's body was the scroller and Follow along's
     scrollTo on the box did nothing; the sung line sat below the dock. */
  it('(so-lyrbox) with the lyrics open, the lines box is the scroller and follows the sung line', async () => {
    const calls = [];
    const prev = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = function (o) { calls.push([this.className, o && o.top]); };
    try {
      playFamilyA();
      const desk = openLyrics(openDesk());
      await within(desk).findByText('Come, love awaits you');
      expect(desk.querySelector('.np-body').classList.contains('np-body-lyrics')).toBe(true);
      at(11);
      expect(calls.filter((c) => c[0] === 'song-lyrics-lines').length).toBe(1);
    } finally { HTMLElement.prototype.scrollTo = prev; }
  });

  it('(so-lyrbox) a finger in the lyrics holds Follow along off them for a few seconds', async () => {
    const calls = [];
    const prev = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = function (o) { calls.push(o && o.top); };
    const now = vi.spyOn(Date, 'now');
    let clock = 1000000;
    now.mockImplementation(() => clock);
    try {
      playFamilyA();
      const desk = openLyrics(openDesk());
      await within(desk).findByText('Come, love awaits you');
      at(11);
      expect(calls.length).toBe(1);
      fireEvent.touchStart(desk.querySelector('.song-lyrics-lines'));
      clock += 1000;
      at(16);
      expect(calls.length).toBe(1);                       // the hand has it
      expect(desk.querySelector('.song-lyrics-line.is-now').textContent).toBe('The door is open wide');   // still lit
      clock += 6000;
      at(11);
      expect(calls.length).toBe(2);                       // let go: the box follows again
    } finally { HTMLElement.prototype.scrollTo = prev; now.mockRestore(); }
  });

  /* n3-10 (sweep 2): the player tells the page the time once a second, and the
     wash moved only then, up to a second late on a line. While a song plays, the
     card now reads the element's own clock each frame (getPreciseTime, as the
     read-along does). */
  it('(n3-10) the wash reaches the next line between the player’s once-a-second updates', async () => {
    const rafPrev = globalThis.requestAnimationFrame;
    const cafPrev = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
    try {
      playFamilyA();
      emit('playing');
      const desk = openLyrics(openDesk());
      expect(await within(desk).findByText('Come, love awaits you')).toBeTruthy();
      // CI's order (flaked 10-15, run 38702531793): a frame lands before the page's clock moves, so the card
      // already holds a frame reading (-1 at 0 s) and keeps it until its next frame reads the new time.
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      at(14);
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      expect(desk.querySelector('.song-lyrics-line.is-now').textContent).toBe('Come, love awaits you');
      el().readyState = 4;                         // a playing element has its metadata (getPreciseTime reads it then)
      el().currentTime = 15.3;                       // no timeupdate yet: the page's clock still says 14
      await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
      expect(desk.querySelector('.song-lyrics-line.is-now').textContent).toBe('The door is open wide');
    } finally {
      globalThis.requestAnimationFrame = rafPrev;
      globalThis.cancelAnimationFrame = cafPrev;
    }
  });

  /* Sweep 2026-10-13 (readalong low): the per-frame clock's "between lines" (-1) fell back to the page's
     once-a-second time, which still named the last line, so the wash lingered up to a second into a gap. */
  it('the wash leaves a line when the frame clock reaches a gap, not a second later', async () => {
    const rafPrev = globalThis.requestAnimationFrame;
    const cafPrev = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
    try {
      playFamilyA();
      emit('playing');
      const desk = openLyrics(openDesk());
      expect(await within(desk).findByText('Come, love awaits you')).toBeTruthy();
      at(20);
      el().readyState = 4;
      el().currentTime = 20;
      await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
      expect(desk.querySelector('.song-lyrics-line.is-now').textContent).toBe('The door is open wide');
      el().currentTime = 21.5;                       // past the last line's breath; the page's clock still says 20
      await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
      expect(desk.querySelector('.song-lyrics-line.is-now')).toBeNull();
    } finally {
      globalThis.requestAnimationFrame = rafPrev;
      globalThis.cancelAnimationFrame = cafPrev;
    }
  });

  it('a song whose lyrics are not synced never paints a line', async () => {
    act(() => { AudioPlayer.playSongs({ filter: { family: 'fam-a' }, startId: 'aaaaaaaaaaa2' }); });
    const desk = openLyrics(openDesk());
    expect(await within(desk).findByText('Plain words one')).toBeTruthy();
    at(11);
    expect(desk.querySelector('.song-lyrics-line.is-now')).toBeNull();
    expect(within(desk).queryByRole('button', { name: /^Follows? the song$/ })).toBeNull();
  });

  it('no lyrics hides the card; an instrumental says Instrumental', () => {
    act(() => { AudioPlayer.playSongs({ filter: { family: 'fam-b' } }); });
    let desk = openLyrics(openDesk());
    expect(desk.querySelector('.song-lyrics-card')).toBeNull();
    cleanup();
    AudioPlayer.stop();
    adoptSongCatalog(catalog({ bbbbbbbbbbb1: { dl: 'instrumental' } }));
    act(() => { AudioPlayer.playSongs({ filter: { family: 'fam-b' } }); });
    desk = openLyrics(openDesk());
    expect(desk.querySelector('.song-lyrics-card').textContent).toContain('Instrumental');
  });
});

describe('a song row\'s ⋯: Play next / Add to queue (pl-l2 L3)', () => {
  it('lines the song up after the one playing, and says so', () => {
    playFamilyA();
    const before = AudioPlayer.getState().queue.length;
    const song = songById('bbbbbbbbbbb1');
    render(<SongListRow song={song} title="Lead Me To That Place" onPlay={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'More for Lead Me To That Place' }));
    // W3d: the row's menu is the song sheet (listen.html au-songmenu).
    const sheet = screen.getByRole('dialog', { name: 'Lead Me To That Place' });
    expect(within(sheet).getByRole('button', { name: 'Add to the end of Up next' })).toBeTruthy();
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
      render(<SongListRow song={song} title="Lead Me To That Place" onPlay={() => {}} />);
      act(() => { NetStatus.reportFailure(); });
      fireEvent.click(screen.getByRole('button', { name: 'More for Lead Me To That Place' }));
      const sheet = screen.getByRole('dialog', { name: 'Lead Me To That Place' });
      expect(within(sheet).queryByRole('button', { name: 'Play next' })).toBeNull();
      expect(within(sheet).queryByRole('button', { name: 'Add to the end of Up next' })).toBeNull();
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

  const openDesk = () => {
    render(<AudioPlayerBar />);
    fireEvent.click(document.querySelector('.audio-bar-summary'));
    return screen.getByRole('dialog');
  };
  const openLyrics = (desk) => { fireEvent.click(within(desk).getByRole('button', { name: 'Lyrics' })); return desk; };

  it('(golden) "Born Again": Inspired by the letter (still opens it), lyrics transcribed from the song, no claim', async () => {
    act(() => { AudioPlayer.playSongs({ filter: { family: 'born-again' } }); });
    const desk = openLyrics(openDesk());
    expect(await within(desk).findByText('New words of the song')).toBeTruthy();
    fireEvent.click(within(desk).getByRole('button', { name: 'Hide lyrics' }));
    fireEvent.click(within(desk).getByRole('button', { name: /^Inspired by the letter — Born Again/ }));
    expect(window.__openAudioText).toHaveBeenCalledTimes(1);
  });

  it('(golden) "Born Again": the lyrics footer names the song, not the letter', async () => {
    act(() => { AudioPlayer.playSongs({ filter: { family: 'born-again' } }); });
    const desk = openLyrics(openDesk());
    expect(await within(desk).findByText('New words of the song')).toBeTruthy();
    expect(desk.querySelector('.song-lyrics-foot').textContent).toBe('Lyrics transcribed from the song');
    expect(desk.textContent).not.toMatch(/Words from the letter|From the letter/i);
  });

  it('a verbatim song keeps Open the letter and Words from the letter', async () => {
    act(() => { AudioPlayer.playSongs({ filter: { family: 'come-love-awaits-you' } }); });
    const desk = openLyrics(openDesk());
    expect(await within(desk).findByText('Come, love awaits you')).toBeTruthy();
    expect(desk.querySelector('.song-lyrics-foot').textContent).toBe('Words from the letter “Come, Love Awaits You” · lyrics transcribed');
    fireEvent.click(within(desk).getByRole('button', { name: 'Hide lyrics' }));
    expect(within(desk).getByRole('button', { name: /^From the letter — Come, Love Awaits You/ })).toBeTruthy();
  });
});
