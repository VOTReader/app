/* An open search comes back after an app update's reload: what is kept, how long, and the hook that does both ends. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { keepSearch, takeSearch, searchCameBack } from './search-after-update.js';
import { useSearch } from '../hooks/use-search.js';

beforeEach(() => { sessionStorage.clear(); searchCameBack(); });
afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });

describe('the record', () => {
  const rec = { q: 'come out of', origin: { screen: 'home' }, scope: null, context: null };
  it('is taken once, and says Search came back once', () => {
    keepSearch(rec);
    expect(takeSearch()).toEqual(rec);
    expect(takeSearch()).toBeNull();
    expect(searchCameBack()).toBe(true);
    expect(searchCameBack()).toBe(false);
  });
  it('is nothing when old, or not a record', () => {
    keepSearch(rec);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 61 * 1000);
    expect(takeSearch()).toBeNull();
    sessionStorage.setItem('vot:search-after-update', '{');
    expect(takeSearch()).toBeNull();
    expect(searchCameBack()).toBe(false);
  });
});

/** The app's side of the hook: a screen, and the tab's own fields. */
function mount(/** @type {string} */ start, /** @type {any} */ fields = {}) {
  const setScreen = vi.fn();
  const set = /** @type {any} */ ({});
  const noop = () => {};
  const tabField = (/** @type {string} */ k) => [k in fields ? fields[k] : null, (set[k] = set[k] || vi.fn())];
  const r = renderHook(() => useSearch(/** @type {any} */ ({ tabField, screen: start, setScreen, setBookId: noop, setChapterNum: noop, setLetterId: noop, setStudyId: noop, setStudyChapterId: noop, setSurpriseAnchor: noop, setFromSearch: noop, setFromSurprise: noop, setGenreId: noop, setSearchLanding: noop, setFromWtlb: noop, setFromMatthewCh: noop, handleSurprise: noop, goSettings: noop, goHome: noop })));
  return { ...r, setScreen, set };
}

describe('across the reload', () => {
  it('a search being typed opens again with its words', () => {
    void React;
    const before = mount('search', { searchQuery: 'come out of', searchOrigin: { screen: 'home' } });
    act(() => { window.dispatchEvent(new Event('vot:before-update-reload')); });
    before.unmount();
    const after = mount('home');
    expect(after.setScreen).toHaveBeenCalledWith('search');
    expect(after.set.searchQuery).toHaveBeenCalledWith('come out of');
    expect(after.set.searchOrigin).toHaveBeenCalledWith({ screen: 'home' });
    after.unmount();
  });
  it('a reload anywhere else opens no search', () => {
    const before = mount('home', { searchQuery: 'an old search' });
    act(() => { window.dispatchEvent(new Event('vot:before-update-reload')); });
    before.unmount();
    const after = mount('home');
    expect(after.setScreen).not.toHaveBeenCalled();
    after.unmount();
  });
});
