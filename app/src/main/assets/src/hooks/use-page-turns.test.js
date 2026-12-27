// @vitest-environment jsdom
/* A page read in a list (a plan day) is kept apart from ordinary reading: its own saved place, no History row, no change to
   Continue reading; the reading day still counts. And App's hook ends a list nobody can go back to. */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePageTurns } from './use-page-turns.js';
import { useNavHistoryTracking } from './use-nav-history-tracking.js';
import { useReadingPositionNav } from './use-reading-position-nav.js';
import { useReadingDwell } from './use-reading-dwell.js';
import { useScrollMemory } from './use-scroll-memory.js';
import { DEFAULT_TAB } from './use-tabs.js';
import { registerReadingList, openPatch, openReadingList, readingHost } from '../utils/reading-list.js';
import { scrollKeyForTab, tabContentKey } from '../utils/tabs.js';
import { placeOfKey } from '../utils/reading-order.js';
import { COL_BY_LETTER_SC } from '../data/scripture-resolution.js';

/** @type {any} */ (globalThis).COL_BY_LETTER_SC = COL_BY_LETTER_SC;   // the window bridge tabs.js reads

const P = (/** @type {string} */ k) => /** @type {any} */ (placeOfKey(k));
const list = (/** @type {string} */ id) => ({ id, next: () => null, prev: () => null });
beforeEach(() => { registerReadingList('plan', list); });
const inPlan = () => ({ ...DEFAULT_TAB, screen: 'reading-plans', ...openPatch({ ...DEFAULT_TAB, screen: 'reading-plans' }, 'plan:r1:6', P('genesis:16')) });

describe('usePageTurns', () => {
  const run = (/** @type {any} */ first) => renderHook(() => { const [tab, setTab] = React.useState(first); const at = usePageTurns({ activeTab: tab, updateActiveTab: (p) => setTab((/** @type {any} */ t) => ({ ...t, ...(typeof p === 'function' ? p(t) : p) })) }); return { tab, at, setTab }; });
  it('opens a page in a list, and ends the list when the reader reads on elsewhere', () => {
    const h = run({ ...DEFAULT_TAB, screen: 'reading-plans' });
    act(() => openReadingList('plan:r1:6', P('genesis:16')));
    expect(h.result.current.at.inList).toBe(true); expect(h.result.current.at.list.id).toBe('plan:r1:6');
    act(() => h.result.current.setTab((/** @type {any} */ t) => ({ ...t, screen: 'home', fromLetterStack: [] })));
    expect(h.result.current.tab.listId).toBe(null); expect(h.result.current.tab.listAt).toBe(null);
  });
  it('a screen drawn in the very first render already finds the tab', () => {
    const h = renderHook(() => { usePageTurns({ activeTab: { ...DEFAULT_TAB, id: 't9' }, updateActiveTab: () => {} }); return React.useState(() => readingHost() && readingHost().tab().id)[0]; });
    expect(h.result.current).toBe('t9');
  });
  it('the plan\'s page the reader left stays with the tab while he reads, and goes when he reads on elsewhere', () => {
    const plansAt = { stack: [{ v: 'home' }, { v: 'plan', id: 'r1' }], kept: [], draft: null };
    const h = run({ ...DEFAULT_TAB, screen: 'reading-plans', plansAt });
    act(() => openReadingList('plan:r1:6', P('genesis:16')));
    expect(h.result.current.tab.plansAt).toEqual(plansAt);
    act(() => h.result.current.setTab((/** @type {any} */ t) => ({ ...t, screen: 'home', fromLetterStack: [] })));
    expect(h.result.current.tab.plansAt).toBe(null);
  });
  it('the reader starts a new strip for another tab, not for the same one moved in the row', () => {
    const [a, b] = ['a', 'b'].map((id) => ({ ...DEFAULT_TAB, id }));
    const at = (/** @type {any[]} */ tabs, /** @type {any} */ tab) => ({ activeTab: tab, updateActiveTab: () => {}, tabs, activeTabIdx: tabs.indexOf(tab) });
    const h = renderHook((p) => usePageTurns(p).epoch, { initialProps: at([a, b], b) });
    const first = h.result.current;
    h.rerender(at([b], b));                            // the tab before it closed: his page stays drawn as it is
    expect(h.result.current).toBe(first);
    h.rerender(at([a, b], a));
    expect(h.result.current).not.toBe(first);
  });
});

describe('a page in a list keeps to itself', () => {
  const nav = { screen: 'bible-ch', bookId: 'genesis', chapterNum: 16, letterId: null, studyId: null, studyChapterId: null };
  it('its saved place and its tab picture have names of their own', () => {
    const t = inPlan(); const same = { ...DEFAULT_TAB, ...nav };
    expect(scrollKeyForTab(/** @type {any} */ (same))).toBe('genesis-16'); expect(scrollKeyForTab(t)).toBe('plan:r1:6/genesis-16');
    expect(tabContentKey(t)).not.toBe(tabContentKey(/** @type {any} */ (same)));
  });
  it('the scroll memory restores the plan\'s place, not the ordinary one', () => {
    const el = document.createElement('div'); document.body.appendChild(el); /** @type {any} */ (globalThis).__scrollEl = el;
    Object.defineProperty(el, 'scrollHeight', { value: 5000 }); Object.defineProperty(el, 'clientHeight', { value: 500 });
    const tab = { ...inPlan(), scrollPositions: { 'genesis-16': { y: 900 }, 'plan:r1:6/genesis-16': { y: 300 } } };
    renderHook(() => useScrollMemory({ ...nav, activeTab: tab, activeTabIdx: 0, updateActiveTab: () => {}, surpriseAnchor: null, listId: tab.listId }));
    expect(el.scrollTop).toBe(300); el.remove();
  });
  it('a side trip from it keeps to itself too: its place is the trip\'s, not the reader\'s own', () => {
    const from = inPlan(), to = { screen: 'bible-ch', bookId: 'exodus', chapterNum: 3, letterId: null, studyId: null, studyChapterId: null };
    const entry = { sourceScreen: 'bible-ch', sourceBookId: 'genesis', sourceChapterNum: 16, sourceLetterId: null, sourceStudyId: null, sourceStudyChapterId: null, destSnapshot: to };
    const trip = /** @type {any} */ ({ ...from, ...to, fromLetterStack: [entry] });
    expect(scrollKeyForTab(trip)).toBe('plan:r1:6/side/exodus-3');
    const h = renderHook(() => usePageTurns({ activeTab: trip, updateActiveTab: () => {} }));
    expect([h.result.current.sideTrip, h.result.current.under]).toEqual([true, 'plan:r1:6/side']);
    const gone = renderHook(() => usePageTurns({ activeTab: { ...trip, fromLetterStack: [] }, updateActiveTab: () => {} }));
    expect(gone.result.current.under).toBe('');
  });
  it('writes no History row', () => {
    /** @type {any} */ (window).BOOKS = { genesis: { title: 'Genesis', chapters: [{ num: 16, title: 'x' }] } };
    const add = vi.fn(); const args = { ...nav, addToHistory: add, _findLetter: () => null, getStudyById: () => null, getStudyChapter: () => null };
    const h = renderHook((/** @type {any} */ p) => useNavHistoryTracking({ ...args, ...p }), { initialProps: { inList: true } });
    expect(add).not.toHaveBeenCalled(); h.rerender({ inList: false }); expect(add).toHaveBeenCalledTimes(1);
  });
  it.each(['inList', 'aside'])('%s: leaves Continue reading where it was, and the day still counts', (how) => {
    const setKey = vi.fn(); const setLast = vi.fn();
    renderHook(() => useReadingPositionNav(/** @type {any} */ ({ ...nav, [how]: true, activeReadKey: 'exodus', lastReadLetterMap: {}, lastReadChapters: { exodus: 4 }, setActiveReadKey: setKey, setLastReadChapters: setLast, setLastReadLetterMap: setLast, getStudyById: () => null })));
    expect(setKey).toHaveBeenCalledTimes(1); expect(setKey.mock.calls[0][2]).toBe(true); expect(setLast).not.toHaveBeenCalled();
    const d = renderHook(() => useReadingDwell({ dwellMs: 1000, initialActiveReadKey: 'exodus' }));
    act(() => d.result.current.setActiveReadKey('list:genesis-16', null, true)); expect(d.result.current.activeReadKey).toBe('exodus');
    act(() => d.result.current.setActiveReadKey('genesis')); expect(d.result.current.activeReadKey).toBe('genesis');
  });
});
