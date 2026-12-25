// @ts-nocheck: findBook stubbed per test
/* use-go-to-ref.test.js: a tapped passage opens once the Bible is there, never dropped, never in silence (s14.3). */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useGoToRef, warmBible } from './use-go-to-ref.js';
import { PageContext } from '../ui/pager/page-context.js';

const PART = { ref: 'Isaiah 13:11-12', parsed: { rawBook: 'Isaiah', chapter: 13, verse: 11, verseEnd: 12 } };
const END = { type: 'bible', bookId: 'isaiah', chapter: 13, verse: 11, verseEnd: 12 };
let loaded;
beforeEach(() => {
  vi.useFakeTimers();
  loaded = false;
  globalThis.findBook = () => (loaded ? 'isaiah' : null);
  window.__loadBibleCorpus = vi.fn(async () => {});
});
afterEach(() => { vi.useRealTimers(); delete globalThis.findBook; delete window.__loadBibleCorpus; document.body.innerHTML = ''; });
const notice = () => { const e = document.getElementById('vot-toast-wait'); return e && e.textContent; };

describe('useGoToRef', () => {
  it('goes at once when the Bible is there', () => {
    loaded = true;
    const onGo = vi.fn();
    renderHook(() => useGoToRef(onGo)).result.current(PART);
    expect(onGo).toHaveBeenCalledWith(END);
    renderHook(() => useGoToRef(onGo)).result.current({ ref: 'Isaiah 13', parsed: { rawBook: 'Isaiah', chapter: 13 } });
    expect(onGo).toHaveBeenLastCalledWith({ type: 'bible', bookId: 'isaiah', chapter: 13 });
  });
  it('a tap before it lands says so, goes once when it does, and a second tap adds nothing', () => {
    const onGo = vi.fn();
    const go = renderHook(() => useGoToRef(onGo)).result.current;
    go(PART); go(PART);
    expect(window.__loadBibleCorpus).toHaveBeenCalledTimes(1);
    expect(notice()).toBe('Loading the Bible…');
    loaded = true;
    vi.advanceTimersByTime(2500);
    expect(onGo.mock.calls).toEqual([[END]]);
  });
  it('of two passages tapped while it waits, the later opens', () => {
    const onGo = vi.fn();
    const go = renderHook(() => useGoToRef(onGo)).result.current;
    go(PART); go({ ref: 'Isaiah 40:31', parsed: { rawBook: 'Isaiah', chapter: 40, verse: 31 } });
    loaded = true;
    vi.advanceTimersByTime(2500);
    expect(onGo.mock.calls).toEqual([[{ type: 'bible', bookId: 'isaiah', chapter: 40, verse: 31 }]]);
  });
  it('gives up aloud after ten seconds', () => {
    const onGo = vi.fn();
    renderHook(() => useGoToRef(onGo)).result.current(PART);
    vi.advanceTimersByTime(11000);
    expect(onGo).not.toHaveBeenCalled();
    expect(notice()).toBe('Couldn’t open Isaiah 13:11-12. Tap again.');
  });
  it('a card closed while it waits goes nowhere', () => {
    const onGo = vi.fn();
    const { result, unmount } = renderHook(() => useGoToRef(onGo));
    result.current(PART);
    unmount();
    loaded = true;
    vi.advanceTimersByTime(2500);
    expect(onGo).not.toHaveBeenCalled();
  });
  it('a page turned away from while it waits goes nowhere, though it stays on the strip', () => {
    const onGo = vi.fn();
    let active = true;
    const wrapper = ({ children }) => React.createElement(PageContext.Provider, { value: { active } }, children);
    const { result, rerender } = renderHook(() => useGoToRef(onGo), { wrapper });
    result.current(PART);
    active = false; rerender();
    loaded = true;
    vi.advanceTimersByTime(2500);
    expect(onGo).not.toHaveBeenCalled();
    expect(document.querySelector('#vot-toast-wait.show')).toBeNull();
  });
  it('warmBible is safe where there is no loader', () => {
    delete window.__loadBibleCorpus;
    expect(warmBible()).toBeNull();
  });
});
