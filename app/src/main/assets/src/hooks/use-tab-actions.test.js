/* useTabActions - what can be done with tabs, on real state: every close and its Undo, the last tab, a tab just opened. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTabActions } from './use-tab-actions.js';
import { tabActionCount } from './use-navigate-to-link.js';
import { useReadingDwell } from './use-reading-dwell.js';
import { _resetToasts } from '../utils/toast.js';

// useReadingDwell reads ReadingStreakStore as a global (the same idiom as use-reading-dwell.test.js).
vi.mock('../stores/reading-streak-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get ReadingStreakStore() { return /** @type {any} */ (globalThis).ReadingStreakStore; } }; });

const G = /** @type {any} */ (globalThis);
const tab = (/** @type {string} */ id, over = {}) => ({ id, screen: 'letter', letterId: id, ...over });
const strip = (/** @type {string} */ ids) => ids.split('').map((c) => tab(c));
const mount = (/** @type {any[]} */ tabs, active = 0) => {
  const cancelDwell = vi.fn();
  const h = renderHook(() => {
    const [list, setTabs] = React.useState(tabs); const [idx, setActiveTabIdx] = React.useState(active);
    return { list, idx, setTabs, cancelDwell, ...useTabActions({ tabState: { tabs: list, activeTabIdx: idx, setTabs, setActiveTabIdx }, cancelDwell }) };
  });
  const does = (/** @type {(r: any) => void} */ f) => { act(() => { f(h.result.current); }); act(() => { vi.advanceTimersByTime(0); }); };
  return { does, cancelDwell, ids: () => h.result.current.list.map((/** @type {any} */ t) => t.id).join(''), on: () => h.result.current.list[h.result.current.idx].id, now: () => h.result.current };
};
const notice = () => { const t = document.querySelector('.vot-toast.show'); return t ? String(t.textContent) : ''; };
const press = () => { act(() => { /** @type {HTMLElement} */ (document.querySelector('.vot-toast.show .vot-undo-btn')).click(); }); act(() => { vi.advanceTimersByTime(0); }); };

beforeEach(async () => {
  vi.useFakeTimers();
  G.tabContentKey = (/** @type {any} */ t) => [t.screen, t.letterId, t.searchQuery].join('|');
  G.tabLabel = (/** @type {any} */ t) => ({ title: t.customTitle || 'Page ' + (t.letterId || t.screen), subtitle: '' });
});
afterEach(() => { _resetToasts(); vi.useRealTimers(); document.body.innerHTML = ''; delete G.tabContentKey; delete G.tabLabel; });

describe('where the study notes are shown', () => {
  it('a new tab keeps the view of the tab it was opened from; so does the Home that stands in for the last one', () => {
    const t = mount([tab('a'), tab('b', { mode: 'inline', showStudy: false })], 1);
    t.does((r) => r.openNewTab());
    expect(t.now().list[2]).toMatchObject({ screen: 'home', mode: 'inline', showStudy: false });
    t.does((r) => r.switchToTab(1));
    t.does((r) => r.closeAllTabs());
    expect(t.now().list).toHaveLength(1);
    expect(t.now().list[0]).toMatchObject({ screen: 'home', mode: 'inline', showStudy: false });
  });
  it('a tab saved before there was a choice opens the next one at the end of the chapter, as before', () => {
    const t = mount([tab('a')], 0);
    t.does((r) => r.openNewTab());
    expect(t.now().list[1]).toMatchObject({ mode: 'pdf', showStudy: true });
  });
});

describe('the place of a closed tab', () => {
  it('is where it stood when it was closed, whichever way it went', () => {
    const at600 = (/** @type {any} */ t) => ({ ...t, scrollPositions: { here: 600 } });
    for (const close of [(/** @type {any} */ r) => r.closeTab(1), (/** @type {any} */ r) => r.closeOtherTabs(0), (/** @type {any} */ r) => r.closeAllTabs()]) {
      const h = renderHook(() => {
        const [tabs, setTabs] = React.useState(strip('abc')); const [activeTabIdx, setActiveTabIdx] = React.useState(1);
        return { tabs, activeTabIdx, ...useTabActions({ tabState: { tabs, activeTabIdx, setTabs, setActiveTabIdx }, cancelDwell: vi.fn(), withLivePlace: at600 }) };
      });
      act(() => { close(h.result.current); });
      act(() => { h.result.current.restoreClosedTab(); });
      expect(h.result.current.tabs.map((/** @type {any} */ t) => t.id + (t.scrollPositions ? t.scrollPositions.here : ''))).toEqual(['a', 'b600', 'c']);
      expect(h.result.current.activeTabIdx).toBe(1);
      h.unmount();
    }
  });
});

describe('what was read in a closed tab', () => {
  const p = (/** @type {number} */ y, /** @type {number} */ at) => ({ y, at });
  it('is left with one that stays: the pages read, not the lists, the latest of each, beside its own places', () => {
    const t = mount([tab('a', { scrollPositions: { 'letter-x': p(10, 1) } }),
      tab('b', { scrollPositions: { 'letter-x': p(700, 9), 'john-3': p(400, 5), 'volumes-home': p(50, 9), 'wtlb-one-index': p(50, 9), 'answers-group-answers-group-5': p(60, 9), 'plan:r1:6/genesis-16': p(80, 9) }, placesLeft: { 'study-purity-1': p(90, 2) } }),
      tab('c', { scrollPositions: { 'john-3': p(200, 8) } })], 1);
    t.does((r) => r.closeOtherTabs(0));
    expect(t.now().list[0].scrollPositions).toEqual({ 'letter-x': p(10, 1) });
    expect(t.now().list[0].placesLeft).toEqual({ 'study-purity-1': p(90, 2), 'john-3': p(200, 8), 'letter-x': p(700, 9), 'plan:r1:6/genesis-16': p(80, 9) });
    expect(t.on()).toBe('a');
  });
  it('is left with the Home that stands in for the last one, and goes on from a new tab that Back closes', () => {
    const t = mount([tab('a', { scrollPositions: { 'letter-x': p(700, 9) } })], 0);
    t.does((r) => r.closeAllTabs());
    expect(t.now().list[0]).toMatchObject({ screen: 'home', placesLeft: { 'letter-x': p(700, 9) } });
    const u = mount([tab('a')], 0);
    u.does((r) => r.openNewTab());
    u.does((r) => r.leaveNewTab());
    expect(u.ids()).toBe('a');
    expect(u.now().list[0].placesLeft).toBeUndefined();
  });
});

describe('closing one tab', () => {
  it('says which one, and Undo puts it back in its place', () => {
    const t = mount(strip('abc'), 0);
    t.does((r) => r.closeTab(1));
    expect(t.ids()).toBe('ac');
    expect(notice()).toBe('“Page b” closed.Undo');
    press();
    expect(t.ids()).toBe('abc');
    expect(t.on()).toBe('a');
    expect(notice()).toBe('');
  });
  it('the tab on screen stays the same one, whichever side the close was on', () => {
    for (const [i, on] of /** @type {const} */ ([[0, 'b'], [2, 'b']])) { const t = mount(strip('abc'), 1); t.does((r) => r.closeTab(i)); expect(t.on()).toBe(on); expect(t.cancelDwell).not.toHaveBeenCalled(); }
  });
  it('closing the one on screen shows its neighbour, and Undo brings it back on screen', () => {
    const t = mount(strip('abc'), 2);
    t.does((r) => r.closeTab(2));
    expect(t.on()).toBe('b'); expect(t.cancelDwell).toHaveBeenCalled();
    press();
    expect(t.ids()).toBe('abc'); expect(t.on()).toBe('c');
  });
  it('Undo after going to another tab does not take the reader away from it', () => {
    const t = mount(strip('abcd'), 1);
    t.does((r) => r.closeTab(1)); expect(t.on()).toBe('c');
    t.does((r) => r.switchToTab(0));
    press();
    expect(t.ids()).toBe('abcd'); expect(t.on()).toBe('a');
  });
  it('closes come back newest first, each in its place, and only the last five are held (n170)', () => {
    const t = mount(strip('abcde'), 0);
    t.does((r) => r.closeTab(1)); t.does((r) => r.closeTab(2)); t.does((r) => r.closeTab(0));   // b, d, a
    expect(t.ids()).toBe('ce');
    press(); expect(t.ids()).toBe('ace'); expect(notice()).toBe('Tab reopened.Reopen another');
    press(); expect(t.ids()).toBe('acde');
    press(); expect(t.ids()).toBe('abcde'); expect(notice()).toBe('');
    t.does((r) => r.restoreClosedTab()); expect(t.ids()).toBe('abcde');
    const u = mount(strip('abcdefgh'), 7);
    for (let i = 0; i < 7; i++) u.does((r) => r.closeTab(0));
    for (let i = 0; i < 6; i++) u.does((r) => r.restoreClosedTab());
    expect(u.ids()).toBe('cdefgh');
  });
});

describe('the last tab', () => {
  it('closing it leaves Home in its place, and Undo takes that Home away again', () => {
    const t = mount([tab('a')]);
    t.does((r) => r.closeTab(0));
    expect(t.now().list).toHaveLength(1);
    expect(t.now().list[0]).toMatchObject({ screen: 'home', letterId: null });
    expect(t.now().list[0].id).not.toBe('a');
    press();
    expect(t.ids()).toBe('a'); expect(t.on()).toBe('a');
  });
  it('a Home that was used stays beside what comes back', () => {
    const t = mount([tab('a')]);
    t.does((r) => r.closeTab(0));
    act(() => { t.now().setTabs((/** @type {any[]} */ l) => l.map((x) => ({ ...x, screen: 'library' }))); });
    press();
    expect(t.now().list.map((/** @type {any} */ x) => x.screen)).toEqual(['letter', 'library']);
    expect(t.now().list[t.now().idx].screen).toBe('letter');
  });
});

describe('closing many', () => {
  const pin = (/** @type {string} */ id) => tab(id, { pinned: true });
  it('all: pinned tabs stay, the rest come back with one Undo', () => {
    const t = mount([pin('p'), tab('a'), tab('b')], 2);
    t.does((r) => r.closeAllTabs());
    expect(t.ids()).toBe('p'); expect(notice()).toBe('2 tabs closed.Undo');
    press();
    expect(t.ids()).toBe('pab'); expect(t.on()).toBe('b');
  });
  it('all, with none pinned: Home, and every tab back with one Undo', () => {
    const t = mount(strip('abc'), 1);
    t.does((r) => r.closeAllTabs());
    expect(t.now().list.map((/** @type {any} */ x) => x.screen)).toEqual(['home']);
    press();
    expect(t.ids()).toBe('abc'); expect(t.on()).toBe('b');
  });
  it('the others: this one and the pinned stay, and this one is on screen', () => {
    const t = mount([pin('p'), tab('a'), tab('b'), tab('c')], 0);
    t.does((r) => r.closeOtherTabs(2));
    expect(t.ids()).toBe('pb'); expect(t.on()).toBe('b'); expect(t.cancelDwell).toHaveBeenCalled();
    press();
    expect(t.ids()).toBe('pabc');
  });
  it('nothing to close: nothing happens and nothing is said', () => {
    const t = mount([pin('p'), tab('a')], 1);
    t.does((r) => r.closeOtherTabs(1));
    expect(t.ids()).toBe('pa'); expect(notice()).toBe(''); expect(t.cancelDwell).not.toHaveBeenCalled();
  });
  it('duplicates: one tab for each page, the one on screen if it is among them, with a copy\'s pin and name', () => {
    const t = mount([tab('1', { letterId: 'x' }), tab('2', { letterId: 'y' }), tab('3', { letterId: 'x', pinned: true, customTitle: 'Sabbath' }), tab('4', { letterId: 'x' })], 3);
    t.does((r) => r.deduplicateTabs());
    expect(t.ids()).toBe('24'); expect(t.on()).toBe('4');
    expect(t.now().list[1]).toMatchObject({ pinned: true, customTitle: 'Sabbath' });
    expect(notice()).toBe('2 duplicates closed.Undo');
    press();
    expect(t.ids()).toBe('1234'); expect(t.on()).toBe('4');
  });
  it('a tab that shows something else on the same screen is no duplicate: an open notebook stays', async () => {
    G.tabContentKey = (await import('../utils/tabs.js')).tabContentKey;
    const notes = (/** @type {string} */ id, /** @type {any} */ view) => ({ id, screen: 'notes-index', views: view ? { 'notes-index': view } : {} });
    const t = mount([notes('1', { drilledNbId: 'devotional', searchQuery: '' }), notes('2', null), notes('3', { drilledNbId: null, searchQuery: '' })], 1);
    t.does((r) => r.deduplicateTabs());
    expect(t.ids()).toBe('12');
  });
  it('searches for different words are different pages (sweep v38)', () => {
    const s = (/** @type {string} */ id, /** @type {string} */ q) => ({ id, screen: 'search', searchQuery: q });
    const t = mount([s('1', 'grace'), s('2', 'mercy'), s('3', 'grace')], 1);
    t.does((r) => r.deduplicateTabs());
    expect(t.ids()).toBe('12');
  });
});

describe('fifty tabs, the most there can be', () => {
  const many = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => tab('t' + i));
  it('a new one is refused, and it says so', () => {
    const t = mount(many(50));
    expect(t.now().MAX_TABS).toBe(50);
    t.does((r) => r.openNewTab());
    expect(t.now().list).toHaveLength(50); expect(notice()).toMatch(/50 tabs, the most/);
  });
  it('an Undo that would go past it waits until there is room (lw-data-20)', () => {
    const t = mount(many(50));
    t.does((r) => r.closeTab(0)); t.does((r) => r.openNewTab());
    t.does((r) => r.restoreClosedTab());
    expect(t.now().list).toHaveLength(50); expect(notice()).toMatch(/50 tabs, the most/);
    t.does((r) => r.closeTab(49)); t.does((r) => r.restoreClosedTab()); t.does((r) => r.closeTab(49)); t.does((r) => r.restoreClosedTab());
    expect(t.now().list).toHaveLength(50);
  });
});

describe('a tab just opened', () => {
  it('Back closes it and returns to the tab it came from', () => {
    const t = mount(strip('abc'), 1);
    t.does((r) => r.openNewTab());
    expect(t.now().list).toHaveLength(4); expect(t.now().idx).toBe(3); expect(t.now().list[3].screen).toBe('home');
    let to; t.does((r) => { to = r.leaveNewTab(); });
    expect(to).toBe('letter'); expect(t.ids()).toBe('abc'); expect(t.on()).toBe('b');
  });
  it('once something was opened in it, or another tab looked at, Back is not answered here', () => {
    const used = mount(strip('ab'));
    used.does((r) => r.openNewTab());
    act(() => { used.now().setTabs((/** @type {any[]} */ l) => l.map((x, i) => (i === 2 ? { ...x, screen: 'library' } : x))); });
    act(() => { used.now().setTabs((/** @type {any[]} */ l) => l.map((x, i) => (i === 2 ? { ...x, screen: 'home' } : x))); });
    let to; used.does((r) => { to = r.leaveNewTab(); }); expect(to).toBeNull(); expect(used.now().list).toHaveLength(3);
    const seen = mount(strip('ab'));
    seen.does((r) => r.openNewTab()); seen.does((r) => r.switchToTab(0)); seen.does((r) => r.switchToTab(2));
    seen.does((r) => { to = r.leaveNewTab(); }); expect(to).toBeNull();
    const plain = mount([{ id: 'h', screen: 'home' }]);
    plain.does((r) => { to = r.leaveNewTab(); }); expect(to).toBeNull();
  });
});

describe('moving, pinning, naming, going', () => {
  it('a moved tab lands in its place and the one on screen stays on screen', () => {
    const t = mount(strip('abcde'), 2);
    t.does((r) => r.reorderTabs(0, 3)); expect(t.ids()).toBe('bcdae'); expect(t.on()).toBe('c');
    t.does((r) => r.reorderTabs(1, 4)); expect(t.ids()).toBe('bdaec'); expect(t.on()).toBe('c');
    t.does((r) => r.reorderTabs(4, 0)); expect(t.ids()).toBe('cbdae'); expect(t.on()).toBe('c');
    t.does((r) => r.reorderTabs(1, 9)); t.does((r) => r.reorderTabs(-1, 0)); expect(t.ids()).toBe('cbdae');
  });
  it('a pinned tab goes behind the pinned ones at the front; unpinned it stays where it is', () => {
    const t = mount([tab('p', { pinned: true }), ...strip('abc')], 3);
    t.does((r) => r.togglePinTab(2)); expect(t.ids()).toBe('pbac'); expect(t.on()).toBe('c');
    t.does((r) => r.togglePinTab(3)); expect(t.ids()).toBe('pbca'); expect(t.on()).toBe('c');
    t.does((r) => r.togglePinTab(0)); expect(t.ids()).toBe('pbca'); expect(t.now().list[0].pinned).toBe(false);
    t.does((r) => r.togglePinTab(9)); expect(t.ids()).toBe('pbca');
  });
  it('a name is kept trimmed; an empty one takes it off', () => {
    const t = mount(strip('ab'));
    t.does((r) => r.renameTab(1, '  My place ')); expect(t.now().list[1].customTitle).toBe('My place');
    t.does((r) => r.renameTab(1, '   ')); expect('customTitle' in t.now().list[1]).toBe(false);
    t.does((r) => r.renameTab(9, 'x')); expect(t.ids()).toBe('ab');
  });
  it('switchToTab cancels the dwell and stays inside the list', () => {
    const t = mount(strip('abc'));
    t.does((r) => r.switchToTab(99)); expect(t.on()).toBe('c'); expect(t.cancelDwell).toHaveBeenCalled();
    t.does((r) => r.switchToTab(-2)); expect(t.on()).toBe('a');
  });
});

// W39 (refuter round 2): closing the only tab swaps in a fresh Home tab at the same
// index, count and place, so a Bible jump waiting for its corpus is told by the
// action itself (use-navigate-to-link.js noteTabAction) and drops.
it('every action drops a pending Bible jump (W39)', () => {
  const t = mount(strip('abcdefg'), 1);
  for (const f of /** @type {Array<(r: any) => void>} */ ([(r) => r.openNewTab(), (r) => r.leaveNewTab(), (r) => r.switchToTab(1), (r) => r.reorderTabs(0, 2), (r) => r.togglePinTab(1), (r) => r.renameTab(0, 'x'), (r) => r.deduplicateTabs(), (r) => r.closeTab(0), (r) => r.closeOtherTabs(0), (r) => r.closeAllTabs(), (r) => r.closeTab(0)])) {
    const before = tabActionCount(); t.does(f); expect([String(f), tabActionCount() > before]).toEqual([String(f), true]);
  }
});

// Sweep v098, with the real dwell hook: read a letter for under the 20 s dwell, close its tab with the x, and no
// reading day lands; a tab closed in the background leaves the letter on screen its day.
describe('closing the page on screen stops it counting towards today', () => {
  /** @type {any} */ let saved;
  beforeEach(() => { saved = G.ReadingStreakStore; });
  afterEach(() => { G.ReadingStreakStore = saved; });
  const reader = () => renderHook(() => {
    const [tabs, setTabs] = React.useState([tab('home'), tab('letter')]); const [activeTabIdx, setActiveTabIdx] = React.useState(1);
    const dwell = useReadingDwell({ dwellMs: 20000, initialActiveReadKey: null });
    return { tabs, activeTabIdx, ...dwell, ...useTabActions({ tabState: { tabs, activeTabIdx, setTabs, setActiveTabIdx }, cancelDwell: dwell.cancelDwell }) };
  });
  it.each([[1, 'home', 0], [0, 'letter', 1]])('closing tab %i leaves %s, %i reading days', (i, left, days) => {
    const recordReadingDay = vi.fn(); G.ReadingStreakStore = { recordReadingDay };
    const { result } = reader();
    act(() => { result.current.setActiveReadKey('vol:letters'); });
    act(() => { vi.advanceTimersByTime(5000); });
    act(() => { result.current.closeTab(/** @type {number} */ (i)); });
    expect(result.current.tabs.map((t) => t.id)).toEqual([left]);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(recordReadingDay).toHaveBeenCalledTimes(/** @type {number} */ (days));
  });
});
