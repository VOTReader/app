// @ts-nocheck
/* A poem's lines are layout only: the verse keeps its characters, its key and its marks, wherever its lines begin. */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import ReactDOM from 'react-dom';
import { render, renderHook, cleanup, act } from '@testing-library/react';
import { HighlightableText } from '../../renderer/annotation-engine.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';

const TEXT = 'A Psalm of David. The LORD is my shepherd; I shall not want.', KEY = 'bible:psalms:23:1', CODE = 'TA18A25';
const mark = (words, over = {}) => { const start = TEXT.indexOf(words); AnnotationStore.add(KEY, { id: words, groupId: words, kind: 'highlight', color: 'gold', start, end: start + words.length, text: words, created: 1, ...over }); };
let mod;
beforeEach(async () => { vi.resetModules(); globalThis.ReactDOM = ReactDOM; globalThis.AnnotationStore = AnnotationStore; globalThis.NoteStore = NoteStore; AnnotationStore.replaceAll({}); mod = await import('./VerseLines.jsx'); });
afterEach(() => { cleanup(); delete globalThis.fetch; });

describe('the lines of a verse', () => {
  it('leave its characters as they are, with and without marks', () => {
    const lines = mod.linesFrom(CODE, 1, TEXT);
    const { container, rerender } = render(<HighlightableText text={TEXT} hlKey={KEY} lines={lines} />);
    const words = () => container.querySelector('[data-hl-key]').textContent;
    expect(words()).toBe(TEXT);
    act(() => { mark('David. The LORD'); mark('shepherd; I'); });
    rerender(<HighlightableText text={TEXT} hlKey={KEY} lines={lines} />);
    expect(words()).toBe(TEXT);
    const marked = (id) => [...container.querySelectorAll('mark[data-group-id="' + id + '"]')].map((m) => m.textContent).join('');
    expect(marked('David. The LORD')).toBe('David. The LORD');
    expect(marked('shepherd; I')).toBe('shepherd; I');
  });

  it('begin where the file says; the space between two lines stands in the break', () => {
    const { container } = render(<HighlightableText text={TEXT} hlKey={KEY} lines={mod.linesFrom(CODE, 1, TEXT)} />);
    expect([...container.querySelectorAll('.vl')].map((v) => v.textContent)).toEqual(['', ' ', ' ']);
    expect(container.querySelector('.verse-title').textContent).toBe('A Psalm of David.');
    expect(container.querySelector('.verse-num-at').dataset.n).toBe('1');
    expect(container.querySelector('.verse-num-at').getAttribute('aria-hidden')).toBe('true');
  });

  it('have one number, whoever speaks in them, and marks leave no second one behind (HNV, Song of Solomon 1:4)', () => {
    const text = 'Take me away with you. Friends We will be glad. Beloved They are right to love you.';
    const { container } = render(<HighlightableText text={text} hlKey={KEY} lines={mod.linesFrom('A+T23A8+T17A8', 4, text)} />);
    const all = () => container.querySelectorAll('.verse-num-at').length;
    expect([...container.querySelectorAll('.verse-title')].map((t) => t.textContent)).toEqual(['Friends', 'Beloved']);
    expect(all()).toBe(0);
    act(() => AnnotationStore.add(KEY, { id: 'm', groupId: 'm', kind: 'highlight', color: 'gold', start: 31, end: 38, text: text.slice(31, 38), created: 1 }));
    expect(container.querySelectorAll('mark').length).toBeGreaterThan(0);
    act(() => AnnotationStore.replaceAll({}));
    expect(all()).toBe(0);
    expect(container.querySelector('[data-hl-key]').textContent).toBe(text);
  });

  it('name who speaks above his line, no letter of it in the verse, and number a verse after its first speaker', () => {
    const text = 'We will be glad. They are right.';
    const draw = (code) => render(<HighlightableText text={text} hlKey={KEY} lines={mod.linesFrom(code, 4, text)} />).container;
    const mid = draw('A+<Beloved>A17');
    expect(mid.querySelector('[data-hl-key]').textContent).toBe(text);
    expect([...mid.querySelectorAll('.verse-said')].map((e) => e.dataset.said)).toEqual(['Beloved']);
    expect(mid.querySelectorAll('.verse-num-at').length).toBe(0);
    cleanup();
    const first = draw('+<Friends>AA17');
    expect(first.querySelector('[data-hl-key]').textContent).toBe(text);
    expect(first.querySelectorAll('.verse-num-at').length).toBe(1);
    const said = first.querySelector('.verse-said'), num = first.querySelector('.verse-num-at');
    expect(said.dataset.said).toBe('Friends');
    expect(said.compareDocumentPosition(num) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mod.linesFrom('+<Friends>AA17', 4, text).title).toBe(true);
  });

  it('a line that would begin inside a word leaves the verse a paragraph', () => {
    expect(mod.linesFrom('TA19A24', 1, TEXT)).toBe(null);
    expect(mod.linesFrom('TA18A2500', 1, TEXT)).toBe(null);
  });
});

describe('a verse whose reader has not asked for lines (Poetry in lines, off)', () => {
  const draw = (code, text, n = 1) => { const lines = mod.linesFrom(code, n, text, false); return { lines, box: render(<HighlightableText text={text} hlKey={KEY} lines={lines} />).container }; };

  it('runs on as it always did', () => {
    expect(mod.linesFrom('AB17+A25', 1, 'He makes me to lie down in green pastures; He leads me beside the still waters.', false)).toBe(null);
    expect(mod.linesFrom('P', 1, TEXT, false)).toBe(null);
  });

  it('has its title above it, the number at its first words, and the rest in one run', () => {
    const { lines, box } = draw(CODE, TEXT);
    expect(lines).toMatchObject({ title: true, gap: false, run: true });
    expect(box.querySelector('.verse-title').textContent).toBe('A Psalm of David.');
    expect([...box.querySelectorAll('.vl')].map((v) => v.textContent)).toEqual(['', ' ']);
    expect(box.querySelectorAll('.verse-num-at').length).toBe(1);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(TEXT);
  });

  it('keeps every letter under its marks', () => {
    const { lines, box } = draw(CODE, TEXT);
    act(() => { mark('David. The LORD'); mark('shepherd; I'); });
    expect(lines.cuts.sort((a, b) => a - b)).toEqual([0, 17, 18]);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(TEXT);
    expect([...box.querySelectorAll('mark[data-group-id="shepherd; I"]')].map((m) => m.textContent).join('')).toBe('shepherd; I');
  });

  it('says who speaks, each on a row of his own', () => {
    const text = 'Take me away with you. Friends We will be glad. Beloved They are right to love you.';
    const { box } = draw('A+T23A8+T17A8', text, 4);
    expect([...box.querySelectorAll('.verse-title')].map((t) => t.textContent)).toEqual(['Friends', 'Beloved']);
    expect(box.querySelectorAll('.vl-gap').length).toBe(0);
    expect(box.querySelector('[data-hl-key]').textContent).toBe(text);
    cleanup();
    const said = draw('A+<Beloved>A17', 'We will be glad. They are right.', 4).box;
    expect([...said.querySelectorAll('.verse-said')].map((e) => e.dataset.said)).toEqual(['Beloved']);
  });

  it('is laid anew when the reader asks for lines, and back', () => {
    const verses = new Map([[1, CODE]]);
    expect(mod.linesOf(verses, 1, TEXT, false).cuts.length).toBe(3);
    expect(mod.linesOf(verses, 1, TEXT, true).cuts.length).toBe(5);
    expect(mod.linesOf(verses, 1, TEXT, false)).toBe(mod.linesOf(verses, 1, TEXT, false));
  });
});

describe('the lines of a chapter', () => {
  const file = { books: { psalms: [null, null, '1' + CODE] } };
  const chapter = () => renderHook(({ n }) => mod.useChapterLines('nkjv', 'psalms', n), { initialProps: { n: 3 } });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

  /** A line so slow that the chapter is drawn first; the lines come when `come` is called. */
  const slow = () => { let come; globalThis.fetch = vi.fn(() => new Promise((r) => { come = () => r({ ok: true, json: async () => file }); })); return () => act(async () => { come(); await new Promise((r) => setTimeout(r, 0)); }); };
  const outOfSight = (is) => act(async () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => is }); document.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => setTimeout(r, 0)); });
  afterEach(() => { delete document.hidden; vi.restoreAllMocks(); });

  it('that come late are laid at once where nobody is reading yet', async () => {
    const come = slow(), page = chapter();
    expect(page.result.current).toBe(null);
    await come();
    expect(mod.linesOf(page.result.current, 1, TEXT).cuts).toEqual(expect.arrayContaining([0, 17, 18, 42, 43]));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['he has touched the page', () => window.dispatchEvent(new Event('pointerdown'))],
    ['he has had the chapter before him a while', () => { const now = performance.now(); vi.spyOn(performance, 'now').mockReturnValue(now + 60000); }],
  ])('that come late are not laid under his eyes (%s), but when he leaves the app', async (_why, reads) => {
    const come = slow(), page = chapter();
    reads();
    await come();
    page.rerender({ n: 3 });
    expect(page.result.current).toBe(null);
    await outOfSight(true);
    expect(page.result.current.has(1)).toBe(true);
  });

  it('that come late are laid when the page is turned: turned back, it stands in lines', async () => {
    const come = slow();
    const page = renderHook(({ active }) => mod.useChapterLines('nkjv', 'psalms', 3, active), { initialProps: { active: true } });
    window.dispatchEvent(new Event('pointerdown'));
    await come();
    expect(page.result.current).toBe(null);
    page.rerender({ active: false });
    await settle();
    page.rerender({ active: true });
    expect(page.result.current.has(1)).toBe(true);
  });

  it('that come late are laid by whoever keeps the reader\'s place, who is told whether he has moved', async () => {
    const come = slow(), lay = vi.fn((change) => change());
    renderHook(() => mod.useChapterLines('nkjv', 'psalms', 3, true, lay));
    await come();
    expect(lay).toHaveBeenCalledTimes(1);
    expect(lay.mock.calls[0][1]).toBe(false);
  });

  it('are asked for again after a failure, at the next chapter', async () => {
    globalThis.fetch = vi.fn(async () => { throw new Error('no signal'); });
    const page = chapter();
    await settle();
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => file }));
    page.rerender({ n: 2 });
    await settle();
    page.rerender({ n: 3 });
    expect(page.result.current.has(1)).toBe(true);
  });

  it('come with the title that stands above a Psalm of the KJV, no part of its verse 1', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ books: {}, titles: { psalms: ['', '', 'A Psalm of David.'] } }) }));
    const page = renderHook(({ n }) => mod.useChapterLines('kjv', 'psalms', n), { initialProps: { n: 1 } });
    await settle();
    page.rerender({ n: 3 });
    expect(mod.titleOf(page.result.current)).toBe('A Psalm of David.');
    expect(mod.linesOf(page.result.current, 1, 'LORD, how are they increased that trouble me!')).toBe(null);
    page.rerender({ n: 1 });
    expect(mod.titleOf(page.result.current)).toBe('');
    expect(mod.titleOf(null)).toBe('');
  });

  describe('come before the text is drawn, on both its ways', () => {
    const INDEX = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../index.html'), 'utf8');
    const LOADER = INDEX.match(/<script>\s*(window\.__makeLazyLoader = function[\s\S]*?)<\/script>/)[1];
    const GLOBALS = ['BOOKS', 'BOOKS_RESTORED', 'MATTHEW_PLAIN'];
    /** The page's own loader; `runs`: the Bible's script has come and run. */
    const loader = () => {
      new Function(LOADER)();
      mod.textWaitsForLines(window);
      const seen = [];
      window.__bibleCorpus.subscribe(() => seen.push('told'));
      window.__loadBibleCorpus().then(() => seen.push('promised'));
      return { seen, runs: () => { for (const g of GLOBALS) window[g] = {}; document.head.querySelector('script[src="dist/bundle-a-bible.js"]').onload(); } };
    };
    afterEach(() => { vi.useRealTimers(); for (const g of [...GLOBALS, '__makeLazyLoader', '__bibleCorpus', '__loadBibleCorpus', '__matthewCorpus', '__loadMatthewCorpus', '__votCorpus', '__loadVotCorpus']) delete window[g]; document.head.innerHTML = ''; });

    it('the corpus says it is here, and the promise is kept, once the lines are here too', async () => {
      const come = slow(), { seen, runs } = loader();
      runs();
      await settle();
      expect(seen).toEqual([]);
      expect(window.__bibleCorpus.loaded).toBe(false);
      await come();
      expect(seen.sort()).toEqual(['promised', 'told']);
      expect(window.__bibleCorpus.loaded).toBe(true);
    });

    it('the app asks the loader for that, and for another edition\'s text too', () => {
      const entry = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../_entry-d.js'), 'utf8');
      expect(entry).toMatch(/^textWaitsForLines\(window\);$/m);
      expect(entry).toMatch(/const loadTranslation = .*loadText\(code\)\.then\(\(\) => linesBeside\(code\)\)/);
    });

    it('but the text waits for no lines that cannot be had', async () => {
      globalThis.fetch = vi.fn(async () => { throw new Error('no signal'); });
      const { seen, runs } = loader();
      runs();
      await settle();
      expect(seen.sort()).toEqual(['promised', 'told']);
    });

    it('nor longer than their time', async () => {
      vi.useFakeTimers();
      slow();
      const { seen, runs } = loader();
      runs();
      await vi.advanceTimersByTimeAsync(300);
      expect(seen).toEqual([]);
      await vi.advanceTimersByTimeAsync(200);
      expect(seen.sort()).toEqual(['promised', 'told']);
    });
  });

  it('an edition whose publisher marks none asks for no file', () => {
    globalThis.fetch = vi.fn();
    renderHook(() => mod.useChapterLines('ylt', 'psalms', 23));
    expect(fetch).not.toHaveBeenCalled();
  });
});
