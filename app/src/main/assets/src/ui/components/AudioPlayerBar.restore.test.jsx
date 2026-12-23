// @ts-nocheck -- drives the REAL AudioPlayer through a fake media element.
/* AudioPlayerBar — the bar a cold boot paints (sweep v021).
   ─────────────────────────────────────────────────────────────────────────
   A boot restore puts the bar up PAUSED over ONE placeholder track that stands
   in for a queue nobody has rebuilt yet (`restoring`). The bar read that
   placeholder as a lone recording: Next hidden, prev called Restart. So a
   listener coming back to chapter 5 of a book could not skip to chapter 6. The
   desk has refused that reading since 2026-08-10; this is the bar's half.

   The restore runs at module evaluation, so this file re-imports the player AND
   the bar after writing the snapshot (one fresh module graph, so the bar reads
   the player that restored). AudioPlayerBar.test.jsx keeps the shared singleton
   and its static imports; that is why these cases live in their own file. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as ReactDOM from 'react-dom';

class FakeAudio extends EventTarget {
  constructor() {
    super();
    FakeAudio.last = this;
    this._src = '';
    this.currentTime = 0;
    this.duration = 0;
    this.paused = true;
    this.error = null;
    this.preload = '';
    this.defaultPlaybackRate = 1;
    this.playbackRate = 1;
  }
  get src() { return this._src; }
  set src(v) { this._src = v; this.currentTime = 0; }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event('pause')); } }
  load() {}
  removeAttribute(name) { if (name === 'src') this._src = ''; }
}

const MANIFEST = {
  'vol1:preface': [['idPreface', 'B']],
  'vol1:letter-a': [['idA1', 'B', 'Part 1'], ['idA2', 'B', 'Part 2']],
  'vol1:letter-c': [['idC', 'T']],
};
const ITEMS = [
  { id: 'preface', title: 'A Word of Warning' },
  { id: 'letter-a', title: 'The Wide Path' },
  { id: 'letter-c', title: 'The Seventh Day' },
];
const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';

/** The snapshot a session paused on The Wide Path, Part 2, leaves behind. */
const SNAPSHOT = {
  v: 1, mode: 'collection', volKey: 'vol1', label: 'Volume One', qi: 2, key: 'vol1:letter-a', time: 123,
  track: { title: 'The Wide Path', sub: 'Volume One', readerCode: 'B', partLabel: 'Part 2', url: URL_OF('idA2'), key: 'vol1:letter-a' },
};

let AudioPlayer;
let AudioPlayerBar;

/** Boot with SNAPSHOT saved: a fresh player restores it at evaluation, and a fresh bar reads that player. */
async function boot() {
  localStorage.setItem('vot-audio-pos', JSON.stringify(SNAPSHOT));
  vi.resetModules();
  ({ AudioPlayer } = await import('../../utils/audio-player.js'));
  ({ AudioPlayerBar } = await import('./AudioPlayerBar.jsx'));
}

const line2 = () => document.querySelector('.audio-bar-line2').textContent;

beforeEach(() => {
  FakeAudio.last = null;
  globalThis.Audio = FakeAudio;
  globalThis.ReactDOM = ReactDOM;
  globalThis.AUDIO_MANIFEST = MANIFEST;
  globalThis.COL_BY_KEY = new Map([['vol1', { volKey: 'vol1', label: 'Volume One' }]]);
  globalThis.colPreface = () => ITEMS[0];
  globalThis.colLetterArr = () => ITEMS.slice(1);
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
  modalRegistry._reset();
});

afterEach(() => {
  cleanup();
  if (AudioPlayer) AudioPlayer.stop();
  modalRegistry._reset();
  const arbiter = globalThis.__votAudioArbiter;
  if (typeof arbiter === 'function') document.removeEventListener('play', arbiter, true);
  for (const k of ['__votAudioArbiter', 'Audio', 'ReactDOM', 'AUDIO_MANIFEST', 'COL_BY_KEY', 'colPreface', 'colLetterArr']) delete globalThis[k];
  localStorage.removeItem('vot-audio-pos');
});

describe('AudioPlayerBar — a boot-restored bar is not a queue of one (sweep v021)', () => {
  it('reads Resume at its place, and claims no "1 of 1" (brief 3g)', async () => {
    await boot();
    render(<AudioPlayerBar />);
    expect(AudioPlayer.getState().restoring).toBe(true);
    expect(AudioPlayer.getState().queue).toHaveLength(1);    // the placeholder
    // The real queue's length is unknown until the rebuild, so the bar names no place in it.
    expect(line2()).toBe('Continue · 2:03');
    expect(screen.getByRole('button', { name: 'Play' })).toBeTruthy();
  });

  it('Play rebuilds the real queue at the saved recording, and the bar counts its place in it', async () => {
    await boot();
    render(<AudioPlayerBar />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });

    const st = AudioPlayer.getState();
    expect(st.restoring).toBe(false);
    expect(st.queue).toHaveLength(4);
    expect(st.qi).toBe(2);
    expect(FakeAudio.last.src).toBe(URL_OF('idA2'));
    expect(document.querySelector('.audio-bar-title').textContent).toBe('The Wide Path · Part 2');
    expect(line2()).toBe('1 of 2 · Volume One');   // the volume's first letter after its preface, as its list numbers it
  });

  it('Up next is the whole queue before the first Play, and a row of it plays', async () => {
    await boot();
    render(<AudioPlayerBar />);
    fireEvent.click(document.querySelector('.audio-bar-summary'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    fireEvent.click(document.querySelector('[aria-label^="Up next"]'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const sheet = document.querySelector('.np-upnext-sheet');
    expect([...sheet.querySelectorAll('.np-upnext-list strong')].map((e) => e.textContent)).toEqual(['The Seventh Day']);
    expect(sheet.textContent).toContain('1 left');
    expect(sheet.textContent).toContain('Earlier (2)');
    expect(sheet.querySelector('.np-grip:not(.is-spacer), .np-row-x')).toBeNull();   // nothing to edit until it is rebuilt
    expect(sheet.textContent).not.toContain('Clear Up next');
    const st = AudioPlayer.getState();
    expect(st.restoring).toBe(true);                                                  // a look moves nothing
    expect(st.queue).toHaveLength(1);
    expect(st.time).toBe(123);
    fireEvent.click(sheet.querySelector('.np-upnext-list .audio-manager-queue-main'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(AudioPlayer.getState().qi).toBe(3);
    expect(AudioPlayer.getState().time).toBe(0);
    expect(FakeAudio.last.src).toBe(URL_OF('idC'));
    expect(sheet.querySelector('.np-upnext-list strong')).toBeNull();
  });

  it('a bar nobody opens loads no corpus', async () => {
    delete globalThis.AUDIO_MANIFEST;
    globalThis.__loadVotCorpus = vi.fn(async () => { globalThis.AUDIO_MANIFEST = MANIFEST; });
    try {
      await boot();
      render(<AudioPlayerBar />);
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      expect(globalThis.__loadVotCorpus).not.toHaveBeenCalled();
      fireEvent.click(document.querySelector('.audio-bar-summary'));
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      expect(globalThis.__loadVotCorpus).toHaveBeenCalled();
      expect(document.querySelector('[aria-label="Up next, 1 left"]')).toBeTruthy();
    } finally { delete globalThis.__loadVotCorpus; }
  });

  it('a study goes on into its next chapter after a restart', async () => {
    globalThis.AUDIO_MANIFEST = { 'study:ch1': [['idS1', 'T']], 'study:ch2': [['idS2', 'T']], 'study:ch3': [['idS3', 'T']] };
    globalThis.loadBibleStudies = vi.fn(async () => { globalThis.BIBLE_STUDIES = [{ id: 's', title: 'S', chapters: ['ch1', 'ch2', 'ch3'].map((id) => ({ id, title: id })) }]; return true; });
    const saved = SNAPSHOT;
    try {
      localStorage.setItem('vot-audio-pos', JSON.stringify({ ...saved, volKey: 'study', label: 'S', key: 'study:ch2', startKey: 'study:ch1', startReader: undefined, qi: 1,
        track: { ...saved.track, key: 'study:ch2', title: 'ch2', sub: 'S', partLabel: null, url: URL_OF('idS2') } }));
      vi.resetModules();
      ({ AudioPlayer } = await import('../../utils/audio-player.js'));
      const seen = await AudioPlayer.peekRestored();
      expect(seen.queue.map((t) => t.key)).toEqual(['study:ch1', 'study:ch2', 'study:ch3']);
      expect(seen.qi).toBe(1);
      expect(AudioPlayer.placeOf(seen.queue[1])).toEqual({ at: 2, of: 3 });
    } finally { delete globalThis.BIBLE_STUDIES; delete globalThis.loadBibleStudies; }
  });
});
