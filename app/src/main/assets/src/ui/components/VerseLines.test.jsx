// @ts-nocheck
/* A poem's lines are layout only: the verse keeps its characters, its key and its marks, wherever its lines begin. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, renderHook, cleanup, act } from '@testing-library/react';
import { HighlightableText } from '../../renderer/annotation-engine.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';

const TEXT = 'A Psalm of David. The LORD is my shepherd; I shall not want.', KEY = 'bible:psalms:23:1', CODE = 'TA18A25';
const mark = (words, over = {}) => { const start = TEXT.indexOf(words); AnnotationStore.add(KEY, { id: words, groupId: words, kind: 'highlight', color: 'gold', start, end: start + words.length, text: words, created: 1, ...over }); };
let mod;
beforeEach(async () => { vi.resetModules(); globalThis.AnnotationStore = AnnotationStore; globalThis.NoteStore = NoteStore; AnnotationStore.replaceAll({}); mod = await import('./VerseLines.jsx'); });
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

  it('a line that would begin inside a word leaves the verse a paragraph', () => {
    expect(mod.linesFrom('TA19A24', 1, TEXT)).toBe(null);
    expect(mod.linesFrom('TA18A2500', 1, TEXT)).toBe(null);
  });
});

describe('the lines of a chapter', () => {
  const file = { books: { psalms: [null, null, '1' + CODE] } };
  const chapter = () => renderHook(({ n }) => mod.useChapterLines('nkjv', 'psalms', n), { initialProps: { n: 3 } });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

  it('are those it was drawn with: lines that come later wait for the next chapter', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => file }));
    const page = chapter();
    await settle();
    page.rerender({ n: 3 });
    expect(page.result.current).toBe(null);
    page.rerender({ n: 2 });
    page.rerender({ n: 3 });
    expect(mod.linesOf(page.result.current, 1, TEXT).cuts).toEqual(expect.arrayContaining([0, 17, 18, 42, 43]));
    expect(fetch).toHaveBeenCalledTimes(1);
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

  it('an edition whose publisher marks none asks for no file', () => {
    globalThis.fetch = vi.fn();
    renderHook(() => mod.useChapterLines('ylt', 'psalms', 23));
    expect(fetch).not.toHaveBeenCalled();
  });
});
