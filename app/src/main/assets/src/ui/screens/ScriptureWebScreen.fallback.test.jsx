/* A device that cannot draw the Scripture Web still reads it (A7, 2026-09-22).
   Before: no WebGL2 (or a GPU reset Chrome never restores) put up a dead end,
   "The web can't be drawn right now" with Try again and Go back. Now the same
   graph is read as a list: the reader's last Bible chapter, one card per verse,
   each row a connected passage that opens in the reader.
   The renderer is mocked to return null, which is exactly what createRenderer
   does when getContext('webgl2') fails; the graph is a small exact fixture. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, act, screen } from '@testing-library/react';

const books = [{ id: 'numbers', title: 'Numbers', abbr: 'Num' }, { id: 'john', title: 'John', abbr: 'John' }, { id: 'romans', title: 'Romans', abbr: 'Rom' }];
const FIXTURE = () => {
  const chapterOfVerse = new Uint16Array(67);
  for (let v = 10; v <= 45; v++) chapterOfVerse[v] = 1;
  for (let v = 46; v <= 66; v++) chapterOfVerse[v] = 2;
  return {
    total: 67, count: 4, books, chapters: [[0, 21, 0, 10], [1, 3, 10, 36], [2, 5, 46, 21]], chapterOfVerse,
    from: new Uint16Array([25, 23, 25, 50]), to: new Uint16Array([53, 7, 60, 55]), votes: new Int16Array([90, 80, 20, 10]),
    buckets: [{ off: 0, len: 4, off20: 2, off10: 3, segments: 0, chunks: [] }],
    votEdges: [{ v: 48, key: 'two/a-letter', volKey: 'two', letterId: 'a-letter', title: 'A Letter', at: [{ p: 2, ve: -1 }] }],
    prophecy: [], votLinks: [], densityTiers: [], attribution: '',
  };
};

vi.mock('../../utils/scripture-web/decode.js', async (importOriginal) => {
  const real = await importOriginal();
  return { .../** @type {any} */ (real), decodeGraph: vi.fn(() => FIXTURE()) };
});
vi.mock('../scripture-web/web-renderer.js', async (importOriginal) => {
  const real = await importOriginal();
  return { .../** @type {any} */ (real), createRenderer: vi.fn(() => null) };
});

import { ScriptureWebScreen } from './ScriptureWebScreen.jsx';
import { decodeGraph } from '../../utils/scripture-web/decode.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { _resetFallbackPlace } from '../scripture-web/WebFallbackList.jsx';

const realGetContext = HTMLCanvasElement.prototype.getContext;
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = realGetContext;
  _resetFallbackPlace();   // a followed row sets where the next list opens (n6-05)
  delete window.SCRIPTURE_WEB_DATA;
  delete /** @type {any} */ (globalThis).__swWalk;
  delete /** @type {any} */ (globalThis).HistoryStore;
  delete /** @type {any} */ (HTMLCanvasElement.prototype).clientWidth;
  delete /** @type {any} */ (HTMLCanvasElement.prototype).clientHeight;
});

async function mountWithoutWebGL(navigateToLink = vi.fn(), history = [], start = undefined) {
  for (const [prop, value] of [['clientWidth', 400], ['clientHeight', 700]]) {
    Object.defineProperty(HTMLCanvasElement.prototype, prop, { configurable: true, get() { return value; } });
  }
  /** @type {any} */ (globalThis).HistoryStore = { list: () => history };
  window.SCRIPTURE_WEB_DATA = /** @type {any} */ ({ ok: true, count: 4 });
  const view = render(<ScriptureWebScreen navigateToLink={navigateToLink} onBack={() => {}} start={start}
    settings={{ swGuideSeen: true }} updateSetting={() => {}} />);
  for (let i = 0; i < 60 && !view.container.querySelector('.sw-fallback-list'); i++) {
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  }
  return view;
}

describe('Scripture Web without WebGL2: the web read as a list (A7)', () => {
  it('lists what connects to John 3, one card per verse, instead of a dead end', async () => {
    const { container } = await mountWithoutWebGL();
    const list = container.querySelector('.sw-fallback-list');
    expect(list, 'the fallback is still the old dead end').not.toBeNull();
    expect(list.textContent).toContain('Connections from John 3');
    expect([...container.querySelectorAll('.swf-card-head')].map((h) => h.textContent))
      .toEqual(['Verse 14 · 1 connection', 'Verse 16 · 2 connections']);
    expect([...container.querySelectorAll('.swf-row')].map((r) => r.querySelector('.swf-ref').textContent))
      .toEqual(['Numbers 21:8', 'Romans 5:8', 'Romans 5:15']);
    expect(container.querySelector('.swf-count').textContent).toBe('3 connections');
  });

  it('a row opens that verse in the reader', async () => {
    const nav = vi.fn();
    const { container } = await mountWithoutWebGL(nav);
    const row = [...container.querySelectorAll('.swf-row')].find((r) => r.textContent.includes('Romans 5:8'));
    act(() => { fireEvent.click(row); });
    expect(nav).toHaveBeenCalledTimes(1);
    expect(nav.mock.calls[0][0]).toEqual({ type: 'bible', bookId: 'romans', chapter: 5, verse: 8 });
    // the reader's back pill is labelled with the web, as a jump from the drawn web's is (s22.4)
    expect(nav.mock.calls[0][1]).toEqual({ sourceLetterTitle: 'The Scripture Web' });
  });

  // "Matthew 1:22-23" opened verse 22 marked alone: the drawn web's doors open the whole passage (192a5e6c3), this one had been missed
  it('a row that names a passage opens all of it', async () => {
    const site = (/** @type {number} */ v, /** @type {number} */ ve, /** @type {string} */ part) => ({ v, studyId: 's', chapterId: 'c', key: 'study:s/c', at: [{ p: 4, ve, sub: [part, 0] }] });
    vi.mocked(decodeGraph).mockImplementationOnce(() => /** @type {any} */ (Object.assign(FIXTURE(), {
      prophecy: [{ a: 7, b: 23, studyId: 's', chapterId: 'c', p: 4 }], votEdges: [site(7, 8, 'ot'), site(23, 24, 'nt')] })));
    const nav = vi.fn();
    const { container } = await mountWithoutWebGL(nav);
    const row = [...container.querySelectorAll('.swf-row')].find((r) => r.textContent.includes('Numbers 21:8-9'));
    act(() => { fireEvent.click(row); });
    expect(nav.mock.calls[0][0]).toEqual({ type: 'bible', bookId: 'numbers', chapter: 21, verse: 8, verseEnd: 9 });
  });

  it('opens on the reader’s last Bible chapter and steps through chapters', async () => {
    const { container } = await mountWithoutWebGL(vi.fn(), [{ type: 'chapter', bookId: 'romans', chapterNum: 5 }]);
    expect(container.querySelector('.swf-step-label').textContent).toBe('Romans 5');
    act(() => { fireEvent.click(container.querySelector('[aria-label="Previous chapter"]')); });
    expect(container.querySelector('.swf-step-label').textContent).toBe('John 3');
  });

  // "See it in the Scripture Web" on Romans 5:8 opened the list at John 3, or wherever a row had been followed from
  it('a door in opens the list at what it was opened for', async () => {
    const read = [{ type: 'chapter', bookId: 'john', chapterNum: 3 }], at = (c) => c.querySelector('.swf-step-label').textContent;
    const { container, unmount } = await mountWithoutWebGL(vi.fn(), read);
    act(() => { fireEvent.click(container.querySelector('.swf-row')); });
    unmount();
    const verse = await mountWithoutWebGL(vi.fn(), read, { verse: { bookId: 'romans', chapter: 5, verse: 8 } });
    expect(at(verse.container)).toBe('Romans 5');
    // the chapter they step to from there is kept by Try again, which draws the list anew
    fireEvent.click(verse.container.querySelector('[aria-label="Previous chapter"]'));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(at(verse.container)).toBe('John 3');
    verse.unmount();
    const book = await mountWithoutWebGL(vi.fn(), read, { book: 'numbers', chapter: 21 });
    expect(at(book.container)).toBe('Numbers 21');
    book.unmount();
    // a letter's "Scriptures it quotes": the first chapter it quotes
    expect(at((await mountWithoutWebGL(vi.fn(), read, { letterKey: 'two/a-letter' })).container)).toBe('Romans 5');
  });

  it('keeps Try again, and the way back is at the top, before any connection', async () => {
    const onBack = vi.fn();
    for (const [prop, value] of [['clientWidth', 400], ['clientHeight', 700]]) {
      Object.defineProperty(HTMLCanvasElement.prototype, prop, { configurable: true, get() { return value; } });
    }
    /** @type {any} */ (globalThis).HistoryStore = { list: () => [] };
    window.SCRIPTURE_WEB_DATA = /** @type {any} */ ({ ok: true, count: 4 });
    const { container } = render(<ScriptureWebScreen navigateToLink={vi.fn()} onBack={onBack}
      settings={{ swGuideSeen: true }} updateSetting={() => {}} />);
    for (let i = 0; i < 60 && !container.querySelector('.sw-fallback-list'); i++) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    const buttons = [...container.querySelectorAll('.sw-fallback-list button')];
    expect(buttons.some((b) => b.textContent === 'Try again')).toBe(true);
    const back = container.querySelector('.sw-fallback-list [aria-label="Go back"]');
    expect(buttons.indexOf(back)).toBe(0);
    act(() => { fireEvent.click(back); });
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  /* item 31 (w3, the My Web stream): My Web draws in Canvas2D, but a device without WebGL2 got
     only this list, with no way to the reader's own links; the renderer effect also returned
     before the camera and the canvas size, so nothing could draw there. The list offers My web,
     My web draws its rails with no GL renderer, and Scripture goes back to the list. */
  it('item 31: My web opens from the list and draws without WebGL2; Scripture returns to the list', async () => {
    // a 2D context that takes every call (jsdom has none); the GL path stays null (mocked)
    const fake2d = () => new Proxy(/** @type {any} */ ({}), {
      get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 }) : () => {}),
      set: (t, k, val) => { t[k] = val; return true; },
    });
    HTMLCanvasElement.prototype.getContext = /** @type {any} */ (function (kind) { return kind === '2d' ? fake2d() : null; });
    // the rails' JSON is published only while a walk reads the frame (use-web-renderer walkOn, E3)
    /** @type {any} */ (globalThis).__swWalk = {};
    const { container } = await mountWithoutWebGL();
    const open = [...container.querySelectorAll('.sw-fallback-list button')].find((b) => b.textContent === 'My Web');
    expect(open, 'the list offers My Web').toBeTruthy();
    act(() => { fireEvent.click(open); });
    for (let i = 0; i < 30 && !container.querySelector('.sw-root[data-rails]'); i++) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    expect(container.querySelector('.sw-fallback-list')).toBeNull();
    const root = container.querySelector('.sw-root');
    expect(root, 'My web is up').toBeTruthy();
    expect(/** @type {HTMLCanvasElement} */ (container.querySelector('.sw-canvas-ui')).width, 'the overlay canvas is sized to the frame').toBe(400);
    const rails = JSON.parse(root.getAttribute('data-rails') || 'null');
    expect(rails, 'the frame drew the rails').toBeTruthy();
    expect(rails.bottom.map((b) => b.label)).toEqual(['Numbers', 'John', 'Romans']);
    act(() => { fireEvent.click(screen.getByRole('radio', { name: 'Scripture Web' })); });
    for (let i = 0; i < 30 && !container.querySelector('.sw-fallback-list'); i++) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    expect(container.querySelector('.sw-fallback-list'), 'Scripture without WebGL2 is the list again').toBeTruthy();
  });
});

/* Corbin 2026-10-22 23:5x: "Audio should not play in those two screens" (the Garden and the Scripture Web). Entering
   the web pauses the player where it is, drawn or read as this list; the bar hides over it (app.css cz5). */
describe('ScriptureWebScreen — no audio here', () => {
  it('entering the web pauses the player once', async () => {
    const pause = vi.spyOn(AudioPlayer, 'pauseIfPlaying').mockImplementation(() => {});
    try {
      const view = await mountWithoutWebGL();
      expect(pause).toHaveBeenCalledTimes(1);
      view.unmount();
    } finally {
      pause.mockRestore();
    }
  });
});
