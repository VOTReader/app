// @ts-nocheck
/* His tabs: opened, moved, closed and put back, saved as he goes, and as they were after a reload, a crash or an update. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, render } from '@testing-library/react';
import { useTabActions } from './use-tab-actions.js';
import { tabActionCount } from './use-navigate-to-link.js';
import { useReadingDwell } from './use-reading-dwell.js';
import { _resetToasts } from '../utils/toast.js';
import { useTabs, DEFAULT_TAB } from './use-tabs.js';
import { useTabTitleMemo } from './use-tab-title-memo.js';
import { _validateTabState, useSavedState } from './use-saved-state.js';
import { StateStore } from '../stores/state-store.js';
import { JournalStore } from '../stores/journal-store.js';
import { RESUME_STATE_KEY, RESUME_STATE_MAX_AGE_MS, usePersistedState, takeResumeRecord, markSavedStateRead } from './use-persisted-state.js';
import { mergeStateStore } from '../stores/store-merge.js';
import { unlessAside, useNewTabClick } from './use-new-tab-click.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { setPageEngine, turnPage } from '../utils/page-turn.js';
import { setReadingHost } from '../utils/reading-list.js';
import { _resetHistoryEntries, noteOwnBack } from './use-history-sync.js';
import { COL_BY_LETTER_SC } from '../data/scripture-resolution.js';
import { scrollKeyForTab } from '../utils/tabs.js';

const own = vi.hoisted(() => (/** @type {any} */ real, /** @type {string} */ k) => (k in globalThis ? /** @type {any} */ (globalThis)[k] : real[k]));
vi.mock('../stores/reading-streak-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get ReadingStreakStore() { return own(real, 'ReadingStreakStore'); } }; });

describe('what he does with a tab', () => {
  // useReadingDwell reads ReadingStreakStore as a global.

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
    it('the others: this one and the pinned stay, and this one is on screen', () => {
      const t = mount([pin('p'), tab('a'), tab('b'), tab('c')], 0);
      t.does((r) => r.closeOtherTabs(2));
      expect(t.ids()).toBe('pb'); expect(t.on()).toBe('b'); expect(t.cancelDwell).toHaveBeenCalled();
      press();
      expect(t.ids()).toBe('pabc');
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
  });

  describe('fifty tabs, the most there can be', () => {
    const many = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => tab('t' + i));
    it('a new one is refused, and it says so', () => {
      const t = mount(many(50));
      expect(t.now().MAX_TABS).toBe(50);
      t.does((r) => r.openNewTab());
      expect(t.now().list).toHaveLength(50); expect(notice()).toMatch(/50 tabs/);
    });
    it('an Undo that would go past it waits until there is room (lw-data-20)', () => {
      const t = mount(many(50));
      t.does((r) => r.closeTab(0)); t.does((r) => r.openNewTab());
      t.does((r) => r.restoreClosedTab());
      expect(t.now().list).toHaveLength(50); expect(notice()).toMatch(/50 tabs/);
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
});

describe('each tab its own', () => {
  // Two-tab seed so "only the active tab is written" is observable. Distinct
  // sentinel screens per tab so a cross-tab write shows up immediately.
  const twoTabSaved = () => ({
    saved: {
      tabs: [
        { screen: 'tab-zero-screen', bookId: 'genesis' },
        { screen: 'tab-one-screen', bookId: 'exodus' },
      ],
      activeTabIdx: 0,
    },
  });

  describe('useTabs — INVARIANT 1: setter identity stability', () => {
    it('the same cached setter still writes to the CURRENTLY ACTIVE tab after a switch', () => {
      // Identity stability is worthless if the stable closure is stale — via
      // _uatRef.current it must reach the new active tab, not the old one.
      const { result } = renderHook(() => useTabs(twoTabSaved()));
      const screenSetter = result.current.tabField('screen')[1];
      act(() => { result.current.setActiveTabIdx(1); });
      act(() => { screenSetter('written-to-tab-one'); });
      expect(result.current.tabs[1].screen).toBe('written-to-tab-one');
      expect(result.current.tabs[0].screen).toBe('tab-zero-screen');
    });
  });

  describe('useTabs — behavioral correctness', () => {
    it('tabField setter writes ONLY the active tab (other tabs untouched)', () => {
      const { result } = renderHook(() => useTabs(twoTabSaved()));
      act(() => { result.current.tabField('bookId')[1]('leviticus'); });
      expect(result.current.tabs[0].bookId).toBe('leviticus');
      expect(result.current.tabs[1].bookId).toBe('exodus');
    });

    it('seeds tab 0 from legacy single-screen saved state when saved.tabs is absent', () => {
      const { result } = renderHook(() =>
        useTabs({ saved: { screen: 'legacy-screen', bookId: 'ruth', chapterNum: 2 } }));
      expect(result.current.tabs).toHaveLength(1);
      expect(result.current.tabs[0].screen).toBe('legacy-screen');
      expect(result.current.tabs[0].bookId).toBe('ruth');
      expect(result.current.tabs[0].chapterNum).toBe(2);
      // Unspecified fields fall back to the DEFAULT_TAB shape.
      expect(result.current.tabs[0].mode).toBe(DEFAULT_TAB.mode);
      expect(result.current.tabs[0].scrollPositions).toEqual({});
    });

    it('merges saved.tabs entries over DEFAULT_TAB (missing fields defaulted, extras kept)', () => {
      const { result } = renderHook(() => useTabs(twoTabSaved()));
      expect(result.current.tabs[0].screen).toBe('tab-zero-screen');
      expect(result.current.tabs[0].mode).toBe(DEFAULT_TAB.mode); // defaulted
      expect(result.current.tabs[1].bookId).toBe('exodus');
    });
  });

  // W40 (sweep 2026-10-13): journalEntryId was one App()-wide useState while the
  // journal screens are per tab, so tab A's journal viewer showed the entry last
  // opened in tab B. It is a tab field now, like every other nav-position field.
  describe('useTabs — W40 journalEntryId is per tab', () => {
    it('an entry opened in one tab does not show in another', () => {
      const { result } = renderHook(() => useTabs(twoTabSaved()));
      act(() => { result.current.tabField('journalEntryId')[1]('entry-A'); });
      expect(result.current.tabField('journalEntryId')[0]).toBe('entry-A');
      act(() => { result.current.setActiveTabIdx(1); });
      expect(result.current.tabField('journalEntryId')[0]).toBeNull();
      act(() => { result.current.tabField('journalEntryId')[1]('entry-B'); });
      act(() => { result.current.setActiveTabIdx(0); });
      expect(result.current.tabField('journalEntryId')[0]).toBe('entry-A');
    });
  });
});

describe('a saved index past the tabs', () => {
  const wedged = () => ({
    saved: {
      tabs: [{ screen: 'home', bookId: null }],
      activeTabIdx: 3,          // persisted past the end of a one-tab array
    },
  });

  describe('navigation-tabs-5 — activeTabIdx persisted past the restored tab count', () => {
    it('activeTabIdx is clamped to the restored tab array, not to 998', () => {
      const { result } = renderHook(() => useTabs(wedged()));
      expect(result.current.tabs).toHaveLength(1);
      expect(result.current.activeTabIdx).toBe(0);
    });

    it('a tab-field write after the desync is NOT dropped: setScreen must move the visible tab', () => {
      const { result } = renderHook(() => useTabs(wedged()));
      // The reader sees tabs[0] (the read-side fallback) …
      expect(result.current.activeTab.screen).toBe('home');
      // … taps into Settings …
      act(() => { result.current.tabField('screen')[1]('settings'); });
      // … and the write must land somewhere visible. Today it matches no index
      // in updateActiveTab's map and the screen stays 'home' forever.
      expect(result.current.activeTab.screen).toBe('settings');
    });
  });
});

describe("a tab's name", () => {
  let _orig;
  beforeEach(() => { _orig = window.describeTab; });
  afterEach(() => { window.describeTab = _orig; });

  describe('useTabTitleMemo', () => {
    it('does NOT overwrite a stored label when the live lookup is unresolved (corpus not loaded)', () => {
      window.describeTab = vi.fn(() => ({ title: 'Reading', subtitle: 'Scripture', resolved: false }));
      const updateActiveTab = vi.fn();
      renderHook(() => useTabTitleMemo({
        activeTab: { screen: 'bible-ch', title: 'Psalms 23', subtitle: 'Old Testament' },
        updateActiveTab,
      }));
      expect(updateActiveTab).not.toHaveBeenCalled();
    });
  });
});

describe('read at the start', () => {
  /** Run _validateTabState on a fresh copy of the input and return the result. */
  function validate(/** @type {Record<string, any>} */ input) {
    return _validateTabState({ ...input });
  }

  describe('_validateTabState — 13 coercion rules', () => {
    // ── Rule 1: matthew-ch / bible-ch require chapterNum ─────────────
    describe('Rule 1: matthew-ch / bible-ch + no chapterNum → home', () => {
      it('coerces matthew-ch without chapterNum to home', () => {
        expect(validate({ screen: 'matthew-ch' }).screen).toBe('home');
        expect(validate({ screen: 'matthew-ch', chapterNum: null }).screen).toBe('home');
      });
      it('passes matthew-ch + chapterNum through unchanged', () => {
        expect(validate({ screen: 'matthew-ch', chapterNum: 1 }).screen).toBe('matthew-ch');
      });
      it('passes bible-ch + chapterNum through unchanged', () => {
        expect(validate({ screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' }).screen).toBe('bible-ch');
      });
    });

    // ── Rule 2: vot-(legacy-volume)-letter require letterId ──────────
    describe('Rule 2: vot-X-letter (volumes one/three..seven/timothy/flock/rebuke) + no letterId → home', () => {
      const screens = [
        'vot-one-letter', 'vot-three-letter', 'vot-four-letter', 'vot-five-letter',
        'vot-six-letter', 'vot-seven-letter', 'vot-timothy-letter', 'vot-flock-letter',
        'vot-rebuke-letter',
      ];
      for (const screen of screens) {
        it(`coerces ${screen} without letterId to home`, () => {
          expect(validate({ screen }).screen).toBe('home');
        });
        it(`passes ${screen} + letterId through unchanged`, () => {
          expect(validate({ screen, letterId: 'the-wide-path' }).screen).toBe(screen);
        });
      }
    });

    // ── Rule 3: vot-letter (Volume Two) requires letterId ────────────
    describe('Rule 3: vot-letter (Volume Two) + no letterId → home', () => {
      it('coerces vot-letter without letterId to home', () => {
        expect(validate({ screen: 'vot-letter' }).screen).toBe('home');
      });
    });

    // ── Rule 4: hm-letter: the letter it showed left the app (corpus 90) ───────────
    describe('Rule 4: a tab left open on hm-letter → home', () => {
      it('opens home, with or without its letter', () => {
        expect(validate({ screen: 'hm-letter' }).screen).toBe('home');
        expect(validate({ screen: 'hm-letter', letterId: 'woe-to-dallas' }).screen).toBe('home');
      });
    });

    // ── Rule 5: wtlb / blessed / holy-days entries require letterId ──
    describe('Rule 5: wtlb-one/two-entry / blessed-entry / holy-days-entry + no letterId → home', () => {
      const screens = ['wtlb-one-entry', 'wtlb-two-entry', 'blessed-entry', 'holy-days-entry', 'answers-entry'];
      for (const screen of screens) {
        it(`coerces ${screen} without letterId to home`, () => {
          expect(validate({ screen }).screen).toBe('home');
        });
        it(`passes ${screen} + letterId through unchanged`, () => {
          expect(validate({ screen, letterId: 'matters-of-the-heart' }).screen).toBe(screen);
        });
      }
    });

    // ── Answers: the retired subject and A–Z screens (AOGCG Browse stage, answers-retired.js) ──
    describe('a retired Answers screen reopens where its topics live now', () => {
      it('a subject tab that lost its id opens the landing, not Home', () => {
        expect(validate({ screen: 'answers-subject' }).screen).toBe('answers-home');
      });
      it('a subject that is one of the site\'s groups opens that group\'s shelf', () => {
        expect(validate({ screen: 'answers-subject', letterId: 'walking-with-god' })).toMatchObject({ screen: 'answers-group', letterId: '10' });
        expect(validate({ screen: 'answers-subject', letterId: 'churches-and-doctrines-of-men' })).toMatchObject({ screen: 'answers-group', letterId: '4' });
      });
      it('a shelf keeps its key; one without a known key opens the landing', () => {
        expect(validate({ screen: 'answers-group', letterId: '5' })).toMatchObject({ screen: 'answers-group', letterId: '5' });
        expect(validate({ screen: 'answers-group', letterId: 'other' }).screen).toBe('answers-group');
        expect(validate({ screen: 'answers-group', letterId: '13' }).screen).toBe('answers-home');
        expect(validate({ screen: 'answers-group' }).screen).toBe('answers-home');
      });
    });

    // ── Rule 6: garden-view requires gardenPage ──────────────────────
    describe('Rule 6: garden-view + no gardenPage → home', () => {
      it('passes garden-view + gardenPage through unchanged (including 0? — implementation uses != null)', () => {
        expect(validate({ screen: 'garden-view', gardenPage: 1 }).screen).toBe('garden-view');
        // gardenPage === 0 is non-null per `gardenPage == null` check, so passes
        expect(validate({ screen: 'garden-view', gardenPage: 0 }).screen).toBe('garden-view');
      });
    });

    // ── Rule 8: matthew-idx / bible-idx require bookId ───────────────
    describe('Rule 8: matthew-idx / bible-idx + no bookId → home', () => {
      it('passes matthew-idx + bookId through unchanged', () => {
        expect(validate({ screen: 'matthew-idx', bookId: 'matthew' }).screen).toBe('matthew-idx');
      });
      it('passes bible-idx + bookId through unchanged', () => {
        expect(validate({ screen: 'bible-idx', bookId: 'genesis' }).screen).toBe('bible-idx');
      });
    });

    // ── Rule 10: scripture-genre requires genreId ────────────────────
    describe('Rule 10: scripture-genre + no genreId → scriptures-home', () => {
      it('coerces a genreId no genre has (s21.2) to scriptures-home, once SCRIPTURE_GENRES exists', () => {
        /** @type {any} */ (globalThis).SCRIPTURE_GENRES = { ot: [{ id: 'law' }], nt: [{ id: 'gospels' }] };
        try {
          expect(validate({ screen: 'scripture-genre', genreId: 'retired-genre' }).screen).toBe('scriptures-home');
          expect(validate({ screen: 'scripture-genre', genreId: 'gospels' }).screen).toBe('scripture-genre');
        } finally { delete /** @type {any} */ (globalThis).SCRIPTURE_GENRES; }
      });
      it('passes scripture-genre + genreId through unchanged', () => {
        expect(validate({ screen: 'scripture-genre', genreId: 'gospels' }).screen).toBe('scripture-genre');
      });
    });

    // ── Rule 11: bible-study-chapter requires studyId AND studyChapterId
    describe('Rule 11: bible-study-chapter + missing studyId or studyChapterId → studies-home', () => {
      it('coerces missing both to studies-home', () => {
        expect(validate({ screen: 'bible-study-chapter' }).screen).toBe('studies-home');
      });
      it('passes complete bible-study-chapter through unchanged', () => {
        expect(validate({ screen: 'bible-study-chapter', studyId: 'matthew-study', studyChapterId: 'ch-1' }).screen).toBe('bible-study-chapter');
      });
    });

    // ── Rule 12: bible-study-index requires studyId ──────────────────
    describe('Rule 12: bible-study-index + no studyId → studies-home', () => {
      it('passes bible-study-index + studyId through unchanged', () => {
        expect(validate({ screen: 'bible-study-index', studyId: 'matthew-study' }).screen).toBe('bible-study-index');
      });
    });

    // ── Rule 13: journal-viewer/editor without their entry → journal-home ─────────
    describe('Rule 13: a journal entry reopens as it was; journal-home when it is gone', () => {
      it('an entry being written or read when the page reloads is open again', () => {
        const get = vi.spyOn(JournalStore, 'get').mockImplementation((id) => (id === 'j_1' ? /** @type {any} */ ({ id }) : null));
        expect(validate({ screen: 'journal-editor', journalEntryId: 'j_1' }).screen).toBe('journal-editor');
        expect(validate({ screen: 'journal-viewer', journalEntryId: 'j_1' }).screen).toBe('journal-viewer');
        expect(validate({ screen: 'journal-editor', journalEntryId: 'j_gone' }).screen).toBe('journal-home');
        get.mockRestore();
      });
      it('coerces journal-viewer without its entry to journal-home', () => {
        expect(validate({ screen: 'journal-viewer' }).screen).toBe('journal-home');
        expect(validate({ screen: 'journal-viewer', letterId: 'some-id' }).screen).toBe('journal-home');
      });
    });

    // ── Pass-through cases ────────────────────────────────────────────
    describe('Valid screens pass through unchanged', () => {
      const validInputs = [
        { screen: 'home' },
        { screen: 'scriptures-home' },
        { screen: 'volumes-home' },
        { screen: 'studies-home' },
        { screen: 'journal-home' },
        { screen: 'library' },
        { screen: 'search', searchQuery: 'living water' },   // its words, scope and place are the tab's (12-22)
        { screen: 'settings' },
        { screen: 'history' },
        { screen: 'notes-index' },
        { screen: 'bookmarks-index' },
        { screen: 'highlights-index' },
        { screen: 'links-index' },
        { screen: 'matthew-ch', chapterNum: 1 },
        { screen: 'bible-ch', chapterNum: 1, bookId: 'genesis' },
        { screen: 'vot-letter', letterId: 'x' },
        { screen: 'matthew-idx', bookId: 'matthew' },
        { screen: 'bible-idx', bookId: 'genesis' },
        { screen: 'scripture-genre', genreId: 'gospels' },
        { screen: 'bible-study-chapter', studyId: 's', studyChapterId: 'c' },
        { screen: 'bible-study-index', studyId: 's' },
        { screen: 'garden-view', gardenPage: 1 },
      ];
      for (const input of validInputs) {
        it(`passes ${JSON.stringify(input)} through unchanged`, () => {
          const out = validate(input);
          expect(out.screen).toBe(input.screen);
        });
      }
    });

    // ── Mutation contract ─────────────────────────────────────────────
    describe('mutation contract', () => {
      it('handles unknown screen strings — passes through unchanged', () => {
        // No rule matches → screen preserved verbatim. Defensive against
        // future screens added at the producer side before this function
        // is updated. (Tests guard the "default = passthrough" invariant.)
        expect(validate({ screen: 'some-new-screen' }).screen).toBe('some-new-screen');
      });
    });

    // ── Q5.6: FIELD PRESERVATION (silent write-loss guard) ───────────
    // The validator only touches `screen`. Every other field — bookId,
    // letterId, studyId, chapterNum, custom future fields — must survive
    // unchanged. A bug here is a silent data-loss: the user's saved
    // reading position dropped because the validator over-mutated.
    describe('field preservation when screen is coerced (silent write-loss guard)', () => {
      it('preserves unknown / custom fields (forward-compat)', () => {
        // The validator must not strip fields it doesn't recognize.
        // A producer that adds a new persisted field shouldn't lose it
        // just because the validator hasn't been updated yet.
        const input = /** @type {any} */ ({
          screen: 'bible-idx',  // no bookId → home
          customFutureField: 'preserve me',
          nestedObject: { value: 42 },
          anArray: [1, 2, 3],
        });
        const out = _validateTabState(input);

        expect(out.screen).toBe('home');
        expect(out.customFutureField).toBe('preserve me');
        expect(out.nestedObject).toEqual({ value: 42 });
        expect(out.anArray).toEqual([1, 2, 3]);
      });
    });

    // ── Q5.6: tabs[] processing (per-tab validation) ─────────────────
    describe('per-tab validation — every entry in s.tabs[] gets the same rules', () => {
      it('two tabs in the same array get independently validated', () => {
        const tabs = [
          { screen: 'matthew-ch', chapterNum: 1 },           // valid
          { screen: 'bible-ch' },                            // stale (no chapterNum)
          { screen: 'garden-view' },                         // no page
          { screen: 'journal-viewer', letterId: 'irrelevant' }, // no entry
        ];

        const out = tabs.map(t => _validateTabState({ ...t }));

        expect(out[0].screen).toBe('matthew-ch');   // passed
        expect(out[1].screen).toBe('home');         // coerced
        expect(out[2].screen).toBe('home');         // coerced
        expect(out[3].screen).toBe('journal-home'); // coerced
      });
    });

    // ── Q5.6: useSavedState (the actual hook) ────────────────────────
    describe('useSavedState — load + validate StateStore (vot-state)', () => {
      beforeEach(() => {
        localStorage.clear();
        try { sessionStorage.clear(); } catch (_e) { /* jsdom always has it */ }
        // W2.3b: useSavedState now reads via StateStore. Reset its state
        // machine + force loaded so the hook's sync useMemo read sees the
        // seeded cache without going through async hydration.
        StateStore._resetForTests({ forceLoaded: true });
      });

      it('coerces stale screens at BOTH top-level AND inside tabs[]', () => {
        // The critical silent-loss case: a tab persisted on a screen that
        // cannot be drawn again should be coerced to 'home', but
        // its OTHER fields must survive.
        StateStore._cache = /** @type {any} */ ({
          screen: 'garden-view',  // top-level stale
          bookId: 'genesis',
          tabs: [
            { screen: 'matthew-ch', chapterNum: 1 },                       // valid
            { screen: 'garden-view', bookId: 'preserve-me' },              // stale → home
            { screen: 'journal-viewer', letterId: 'preserve-me-too' },     // stale → journal-home
          ],
        });

        const { result } = renderHook(() => useSavedState());

        // Top-level coerced.
        expect(result.current.screen).toBe('home');
        expect(result.current.bookId).toBe('genesis');  // preserved

        // Per-tab coerced.
        expect(result.current.tabs[0].screen).toBe('matthew-ch');
        expect(result.current.tabs[1].screen).toBe('home');
        expect(result.current.tabs[1].bookId).toBe('preserve-me');     // preserved
        expect(result.current.tabs[2].screen).toBe('journal-home');
        expect(result.current.tabs[2].letterId).toBe('preserve-me-too'); // preserved
      });

      it('E4: the crash-recover flag coerces screen + every tab to home, then clears it', () => {
        try {
          sessionStorage.setItem('vot-crash-recover', '1');
          sessionStorage.setItem('vot-crash-count', '2');
          sessionStorage.setItem('vot-crash-first-ms', String(Date.now()));
        } catch (_e) { /* jsdom always has it */ }
        StateStore._cache = /** @type {any} */ ({
          screen: 'bible-ch', chapterNum: 5, bookId: 'genesis',
          tabs: [
            { screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' },
            { screen: 'matthew-ch', chapterNum: 3 },
          ],
        });

        const { result } = renderHook(() => useSavedState());

        // The crashing screen is the persisted one — coerce top-level + every tab.
        expect(result.current.screen).toBe('home');
        expect(result.current.tabs[0].screen).toBe('home');
        expect(result.current.tabs[1].screen).toBe('home');
        // One-shot: the recover flag + counters are consumed.
        expect(sessionStorage.getItem('vot-crash-recover')).toBeNull();
        expect(sessionStorage.getItem('vot-crash-count')).toBeNull();
      });

      it('ov3-mail: Send feedback on the crash panel opens that page on the tab he was on, and says where it crashed', () => {
        sessionStorage.setItem('vot-crash-recover', 'write');
        sessionStorage.setItem('vot-mail-crash', 'TypeError: x');
        StateStore._cache = /** @type {any} */ ({ screen: 'bible-ch', activeTabIdx: 1,
          tabs: [{ screen: 'home' }, { screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' }] });
        const { result } = renderHook(() => useSavedState());
        expect(result.current.tabs.map((/** @type {any} */ t) => t.screen)).toEqual(['home', 'write']);
        expect(sessionStorage.getItem('vot-mail-crash')).toBe('TypeError: x · bible-ch genesis 5');
        sessionStorage.removeItem('vot-mail-crash');
      });

      it('returns {} when localStorage[vot-state] is malformed JSON', () => {
        localStorage.setItem('vot-state', '{not valid json{{');

        const { result } = renderHook(() => useSavedState());

        expect(result.current).toEqual({});
      });

      it('does NOT throw when tabs is not an array (e.g. legacy data)', () => {
        localStorage.setItem('vot-state', JSON.stringify({
          screen: 'home',
          tabs: 'not-an-array',  // legacy data shape
        }));

        // The hook's `if (Array.isArray(s.tabs)) s.tabs.forEach(...)`
        // guard is what makes this safe — verify it works.
        expect(() => renderHook(() => useSavedState())).not.toThrow();
      });

      // A page a search or a shared link opened keeps its landing in the tab. The app threw the reader back to it on
      // every start, the update's own reload among them, however far they had read since.
      it('a tab read on from its landing opens where it was left; one never opened still lands', () => {
        localStorage.setItem('vot-scrollheal-1', '1');
        const verse = { type: 'verse', verses: [1] }, words = { type: 'excerpt', text: 'the sea', letterId: 'ensign', find: { terms: ['sea'], label: 'sea' } };
        StateStore._cache = /** @type {any} */ ({ screen: 'home', tabs: [
          { screen: 'matthew-ch', bookId: 'matthew', chapterNum: 24, surpriseAnchor: verse, scrollPositions: { 'matthew-24': { y: 6568 } } },
          { screen: 'vot-letter', letterId: 'ensign', surpriseAnchor: words, scrollPositions: { 'letter-ensign': { y: 900 } } },
          { screen: 'bible-ch', bookId: 'john', chapterNum: 3, surpriseAnchor: verse, scrollPositions: {} },
        ] });
        const { result } = renderHook(() => useSavedState());
        expect(result.current.tabs.map((t) => t.surpriseAnchor)).toEqual([{ ...verse, landed: true }, { ...words, landed: true }, verse]);
      });

      it('so does a verse opened from a plan\'s page: its place is kept under the plan, and its own when Search opened it there', () => {
        const verse = { type: 'verse', verses: [16] };
        const day = { sourceScreen: 'reading-plans', destSnapshot: { screen: 'bible-ch', bookId: 'genesis', chapterNum: 16 } };
        const link = { sourceScreen: 'bible-ch', sourceBookId: 'genesis', sourceChapterNum: 16, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3 } };
        const look = { screen: 'bible-ch', bookId: 'john', chapterNum: 3, listId: 'plan:r1:6', listAt: 'genesis:16', surpriseAnchor: verse, fromLetterStack: [day] };
        const side = { ...look, fromLetterStack: [day, link] };
        localStorage.setItem('vot-scrollheal-1', '1');
        StateStore._cache = /** @type {any} */ ({ screen: 'home', tabs: [
          { ...side, scrollPositions: { 'plan:r1:6/side/john-3': { y: 900 } } },
          { ...side, scrollPositions: { 'john-3': { y: 40 } } },
          { ...look, scrollPositions: { 'john-3': { y: 900 } } },
          { ...look, scrollPositions: { 'plan:r1:6/genesis-16': { y: 900 } } },
        ] });
        const { result } = renderHook(() => useSavedState());
        expect(result.current.tabs.map((t) => t.surpriseAnchor)).toEqual([{ ...verse, landed: true }, verse, { ...verse, landed: true }, verse]);
      });

      // ── One-time scroll-memory heal (2026-06-05) ─────────────────────
      // A prior bug let a stale verse surpriseAnchor survive onto WTLB /
      // Blessed / Holy-Days entries, where the scroll-memory effect then
      // early-returned and the content-swap carryover scroll got saved as
      // the entry's "position" — so it restored to the bottom forever. The
      // hook clears every tab's scrollPositions ONCE (flag-gated) so already-
      // corrupted installs start clean; the Effect-3 fix stops new corruption.
      describe('scroll-memory heal (vot-scrollheal-1)', () => {
        it('clears top-level + every tab scrollPositions once, and sets the flag', () => {
          StateStore._cache = /** @type {any} */ ({
            screen: 'home',
            scrollPositions: { 'wtlb-x': { y: 600 } },
            tabs: [
              { screen: 'wtlb-two-entry', letterId: 'a', scrollPositions: { 'wtlb-a': { y: 715 } } },
              { screen: 'home', scrollPositions: { 'letter-b': { y: 40 } } },
            ],
          });

          const { result } = renderHook(() => useSavedState());

          expect(result.current.scrollPositions).toEqual({});
          expect(result.current.tabs[0].scrollPositions).toEqual({});
          expect(result.current.tabs[1].scrollPositions).toEqual({});
          // other fields untouched
          expect(result.current.tabs[0].letterId).toBe('a');
          // flag set so it never re-runs
          expect(localStorage.getItem('vot-scrollheal-1')).toBe('1');
        });
      });
    });
  });

  /* ── the update reload record (2026-09-11) ──
     usePersistedState writes the union to sessionStorage on the update's reload event
     (see its header: an IDB put issued one call before location.reload() may never land).
     This is the READ side of that record: a fresh one wins over the store, is applied
     through the same validation as any persisted state, and is cleared so a second boot
     never replays it. The mount write in usePersistedState then makes it durable. */
  describe('useSavedState — the update reload record is read first, applied, and cleared', () => {
    beforeEach(() => {
      // The same reset as the load suite above, not sessionStorage alone: these tests
      // used to inherit localStorage and the StateStore from whatever ran before, and
      // 'a fresh record wins' passed only when an earlier test had already set the
      // scroll-heal flag (--sequence.shuffle --sequence.seed=1234 ran it first, and the
      // one-time heal wiped the record's scroll positions).
      localStorage.clear();
      sessionStorage.clear();
      StateStore._resetForTests({ forceLoaded: true });
      // Stated, not inherited: an install that can hold an update record ran the
      // June one-time heal long ago. The heal itself has its own tests above.
      localStorage.setItem('vot-scrollheal-1', '1');
    });

    it('a fresh record wins over the store and is consumed', () => {
      StateStore._cache = /** @type {any} */ ({ tabs: [{ screen: 'home' }], activeTabIdx: 0, theme: 'dark' });
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: {
        tabs: [{ screen: 'bible-ch', chapterNum: 5, bookId: 'genesis', scrollPositions: { 'genesis-5': { y: 900, pct: 0.3, anchorKey: 'genesis:5:7', anchorOff: 12 } } }],
        activeTabIdx: 0, theme: 'light',
      } }));
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs[0].screen).toBe('bible-ch');
      expect(result.current.tabs[0].scrollPositions['genesis-5']).toEqual({ y: 900, pct: 0.3, anchorKey: 'genesis:5:7', anchorOff: 12 });
      expect(result.current.theme).toBe('light');
      expect(sessionStorage.getItem(RESUME_STATE_KEY), 'consumed on read').toBeNull();
    });

    it('a record older than the max age is ignored and cleared — the store is the truth again', () => {
      StateStore._cache = /** @type {any} */ ({ tabs: [{ screen: 'home' }], activeTabIdx: 0 });
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now() - RESUME_STATE_MAX_AGE_MS - 1, state: { tabs: [{ screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' }] } }));
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs[0].screen).toBe('home');
      expect(sessionStorage.getItem(RESUME_STATE_KEY)).toBeNull();
    });

    /* Corbin 2027-01-01: a tab he comes back to after days opens where he was. Safari loses the last write of a page
       that goes, so the place stands in the record alone; it counts while nobody else has written since. */
    it.each([['nobody wrote since: the record', 'genesis', 'bible-ch'], ['another tab wrote since: the store', 'exodus', 'home']])('an old record with its base, %s', (_what, last, screen) => {
      const base = { tabs: [{ screen: 'home' }], activeTabIdx: 0, lastReadChapters: { genesis: 1 } };
      StateStore._cache = /** @type {any} */ ({ ...structuredClone(base), lastReadChapters: { [last]: 1 } });
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now() - 12 * 86400000, base, state: {
        ...base, tabs: [{ screen: 'bible-ch', chapterNum: 5, bookId: 'genesis' }],
      } }));
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs[0].screen).toBe(screen);
      expect(sessionStorage.getItem(RESUME_STATE_KEY)).toBeNull();
    });

    /* Every pagehide now leaves a record (usePersistedState contract 8), so another
       tab's writes can land between this tab's leave and its boot. The record is
       unioned with the store: its session fields win, and no read mark is lost —
       taken whole, the mount write's 3-way merge would read a mark missing from the
       record as a delete. */
    it('the record is unioned with the store: its screen wins, and a read mark only the store holds is kept', () => {
      StateStore._cache = /** @type {any} */ ({
        tabs: [{ screen: 'home' }], activeTabIdx: 0,
        readItems: { 'v1:volume-one:the-wide-path': 1, 'v1:volume-one:christmas': 1 },
        lastReadChapters: { genesis: 3 },
      });
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: {
        tabs: [{ screen: 'answers-home' }], activeTabIdx: 0,
        readItems: { 'v1:volume-one:the-wide-path': 2, 'wtlb:regarding-pride': 1 },
        lastReadChapters: { genesis: 5 },
      } }));
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs[0].screen).toBe('answers-home');
      expect(result.current.readItems).toEqual({
        'v1:volume-one:the-wide-path': 2,              // the higher count
        'v1:volume-one:christmas': 1,                  // only the store had it: kept
        'wtlb:regarding-pride': 1,                     // only the record had it: kept
      });
      expect(result.current.lastReadChapters, 'where I was last: the leaving tab').toEqual({ genesis: 5 });
    });

    /* n4-05 (sweep 2): unioned with no ancestor, a read mark cleared in ANOTHER tab
       (gone from the store, still in this tab's record because this tab never learned
       of the clear) came back. The record now carries the union this tab last saw
       land on disk as its base: a key in the base and the record but not the store
       was deleted elsewhere and stays deleted; a key new since the base is kept. */
    it('a read mark another tab cleared stays cleared; one this tab added since its last landed write is kept', () => {
      StateStore._cache = /** @type {any} */ ({
        tabs: [{ screen: 'home' }], activeTabIdx: 0,
        readItems: { 'v1:volume-one:christmas': 1 },                 // the other tab cleared the-wide-path
      });
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(),
        base: { readItems: { 'v1:volume-one:the-wide-path': 1, 'v1:volume-one:christmas': 1 } },
        state: {
          tabs: [{ screen: 'answers-home' }], activeTabIdx: 0,
          readItems: { 'v1:volume-one:the-wide-path': 1, 'v1:volume-one:christmas': 1, 'wtlb:regarding-pride': 1 },
        } }));
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs[0].screen, 'session fields: the record still wins').toBe('answers-home');
      expect(result.current.readItems).toEqual({
        'v1:volume-one:christmas': 1,
        'wtlb:regarding-pride': 1,                     // added by this tab since its base: kept though the store lacks it
      });
    });

    it('refuter F1: over a store that did not load (hydration timed out, it serves {}), the base is not used: nothing reads as deleted', () => {
      const gs = vi.spyOn(StateStore, 'getState').mockReturnValue('degraded');
      StateStore._cache = /** @type {any} */ ({});
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(),
        base: { readItems: { a: 1, b: 1, c: 1 } },
        state: { tabs: [{ screen: 'home' }], activeTabIdx: 0, readItems: { a: 1, b: 1, c: 1, d: 1 } } }));
      const { result } = renderHook(() => useSavedState());
      expect(result.current.readItems).toEqual({ a: 1, b: 1, c: 1, d: 1 });
      gs.mockRestore();
    });
  });

  /* W41 (sweep 2026-10-13): when vot-state loads slowly, App mounts once on defaults
     and HydrationGate remounts it when the store lands. That throwaway first mount
     used to spend the one-shot flags: the crash-recover flag (and the crash counters,
     so "Reset to Home" was not offered again) and the scroll-heal flag, neither of
     which had touched the real record. Only a mount over the loaded store consumes them. */
  describe('useSavedState — W41: a mount before vot-state loads spends no one-shot flag', () => {
    beforeEach(() => {
      localStorage.clear();
      try { sessionStorage.clear(); } catch (_e) { /* jsdom always has it */ }
      StateStore._resetForTests({ forceLoaded: true });
    });

    it('keeps the crash-recover flag and counters for the loaded mount, which coerces the real record', () => {
      sessionStorage.setItem('vot-crash-recover', '1');
      sessionStorage.setItem('vot-crash-count', '3');
      sessionStorage.setItem('vot-crash-first-ms', String(Date.now()));
      const gs = vi.spyOn(StateStore, 'getState').mockReturnValue('pending');
      StateStore._cache = /** @type {any} */ ({});
      const first = renderHook(() => useSavedState());
      expect(first.result.current.screen).toBe('home');                 // defaults: home anyway
      expect(sessionStorage.getItem('vot-crash-recover')).toBe('1');
      expect(sessionStorage.getItem('vot-crash-count')).toBe('3');
      gs.mockRestore();
      // the store lands; the remount reads the crashing screen
      StateStore._cache = /** @type {any} */ ({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 5,
        tabs: [{ screen: 'bible-ch', bookId: 'genesis', chapterNum: 5 }] });
      const second = renderHook(() => useSavedState());
      expect(second.result.current.screen).toBe('home');
      expect(second.result.current.tabs[0].screen).toBe('home');
      expect(sessionStorage.getItem('vot-crash-recover')).toBeNull();
      expect(sessionStorage.getItem('vot-crash-count')).toBeNull();
    });

    it('leaves the scroll heal to the loaded mount, which heals the real record', () => {
      const gs = vi.spyOn(StateStore, 'getState').mockReturnValue('degraded');
      StateStore._cache = /** @type {any} */ ({});
      renderHook(() => useSavedState());
      expect(localStorage.getItem('vot-scrollheal-1')).toBeNull();
      gs.mockRestore();
      StateStore._cache = /** @type {any} */ ({ screen: 'home',
        tabs: [{ screen: 'wtlb-two-entry', letterId: 'a', scrollPositions: { 'wtlb-a': { y: 715 } } }] });
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs[0].scrollPositions).toEqual({});
      expect(localStorage.getItem('vot-scrollheal-1')).toBe('1');
    });
  });
});

describe('written as he goes', () => {
  /** Build a full 8-value union with overridable fields. */
  function makeState(overrides) {
    return {
      tabs: [{ id: 't1', screen: 'home' }],
      activeTabIdx: 0,
      theme: 'dark',
      lastReadChapters: {},
      lastReadLetterMap: {},
      activeReadKey: null,
      settings: { fontStyle: 'modern', fontScale: '1.0' },
      readItems: {},
      ...overrides,
    };
  }

  /** Union whose tabs carry a searchQuery — the per-keystroke shape. */
  function withQuery(q) {
    return makeState({ tabs: [{ id: 't1', screen: 'search', searchQuery: q }] });
  }

  let setSpy;

  beforeEach(() => {
    vi.useFakeTimers();
    setSpy = vi.spyOn(StateStore, 'set').mockImplementation(() => {});
    // Every case here is App over a store that has loaded (what HydrationGate
    // guarantees on a normal boot). A mount over an unloaded store writes nothing
    // (header item 9): storage-dataloss-1005.test.jsx covers that.
    vi.spyOn(StateStore, 'getState').mockReturnValue('loaded');
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete /** @type {any} */ (StateStore)._lastWrite;   // n4-05 tests stand in a write promise
    // Restore jsdom's default visibility for the next test file / case.
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    // The export flush bridge is hook-owned; never leak a registration.
    delete /** @type {any} */ (window).__flushPersistState;
    delete /** @type {any} */ (window).__freezePersistState;
    // ds5 s04.1's module flag: a throwing read left last would hold every later mount's writes.
    markSavedStateRead(false);
  });

  /* ═══════════════════════════════════════════════════════════════════
     A) Rapid successive unions coalesce to ONE trailing write
     ═══════════════════════════════════════════════════════════════════ */

  describe('usePersistedState — debounce coalescing', () => {
    it('20 rapid tab unions (per-keystroke shape) inside the window produce ONE trailing write', () => {
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      expect(setSpy).toHaveBeenCalledTimes(1); // mount write

      for (let i = 1; i <= 20; i++) {
        rerender(withQuery('q'.repeat(i)));
      }
      // Inside the debounce window: still only the mount write.
      expect(setSpy).toHaveBeenCalledTimes(1);

      act(() => { vi.advanceTimersByTime(300); });
      // Exactly ONE coalesced trailing write, carrying the LATEST union.
      expect(setSpy).toHaveBeenCalledTimes(2);
      expect(setSpy.mock.calls[1][0].tabs[0].searchQuery).toBe('q'.repeat(20));
    });
  });

  /* ═══════════════════════════════════════════════════════════════════
     B/C/D) Guaranteed flush — hide, close, unmount (no write ever lost)
     ═══════════════════════════════════════════════════════════════════ */

  describe('usePersistedState — flush-on-hide / close / unmount', () => {
    it('visibilitychange→hidden flushes the pending union and clears the timer', () => {
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      rerender(withQuery('hide-me'));
      expect(setSpy).toHaveBeenCalledTimes(1); // pending, not yet written

      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });

      expect(setSpy).toHaveBeenCalledTimes(2);
      expect(setSpy.mock.calls[1][0].tabs[0].searchQuery).toBe('hide-me');

      // The pending timer was cleared — no duplicate trailing write.
      act(() => { vi.advanceTimersByTime(1000); });
      expect(setSpy).toHaveBeenCalledTimes(2);
    });

    it('pagehide flushes the pending union (tab close / WebView destroy)', () => {
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      rerender(withQuery('close-me'));
      expect(setSpy).toHaveBeenCalledTimes(1);

      act(() => { window.dispatchEvent(new Event('pagehide')); });

      expect(setSpy).toHaveBeenCalledTimes(2);
      expect(setSpy.mock.calls[1][0].tabs[0].searchQuery).toBe('close-me');
      act(() => { vi.advanceTimersByTime(1000); });
      expect(setSpy).toHaveBeenCalledTimes(2); // no duplicate
    });

    it('unmount flushes the pending union (App teardown strands nothing)', () => {
      const { rerender, unmount } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      rerender(withQuery('unmount-me'));
      expect(setSpy).toHaveBeenCalledTimes(1);

      unmount();

      expect(setSpy).toHaveBeenCalledTimes(2);
      expect(setSpy.mock.calls[1][0].tabs[0].searchQuery).toBe('unmount-me');
    });
  });

  /* ═══════════════════════════════════════════════════════════════════
     E/F) Boot-script-critical fields bypass the debounce (FOUC guard)
     ═══════════════════════════════════════════════════════════════════ */

  describe('usePersistedState — boot-critical immediacy (lsShim / index.html:73)', () => {
    it('theme change writes IMMEDIATELY, no debounce wait', () => {
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      rerender(makeState({ theme: 'light' }));
      expect(setSpy).toHaveBeenCalledTimes(2); // synchronous, before any timer advance
      expect(setSpy.mock.calls[1][0].theme).toBe('light');
    });
  });

  /* ═══════════════════════════════════════════════════════════════════
     G) window.__flushPersistState — the Export-tap race closer
     ───────────────────────────────────────────────────────────────────
     buildV3Manifest / buildExportPayload read vot-state STRAIGHT FROM IDB
     (the durable truth) after a whenSaved() barrier. A union still inside
     the 250ms debounce window has NOT initiated a StateStore.set, so no
     write is in flight and whenSaved() cannot cover it — a change made
     within 250ms of tapping Export would be missing from the ONLY backup.
     The hook therefore publishes its flush on window.__flushPersistState
     (module-scope state can't cross the bundle-b/bundle-d IIFE boundary —
     the same reason navHandoff is window-backed); SettingsScreen calls it
     synchronously before building the manifest. These tests pin the
     bridge contract: registered on mount, unregistered on unmount,
     synchronous flush, no-op when idle, no duplicate write, boot-critical
     path untouched.
     ═══════════════════════════════════════════════════════════════════ */

  describe('usePersistedState — export flush bridge (window.__flushPersistState)', () => {
    it('synchronously flushes a pending debounced union (the Export-tap race), with no duplicate trailing write', () => {
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      rerender(withQuery('typed-just-before-export'));
      expect(setSpy).toHaveBeenCalledTimes(1); // pending inside the debounce window

      // What SettingsScreen does before buildV3Manifest — no timer advance.
      act(() => { /** @type {any} */ (window).__flushPersistState(); });

      expect(setSpy).toHaveBeenCalledTimes(2);
      expect(setSpy.mock.calls[1][0].tabs[0].searchQuery).toBe('typed-just-before-export');

      // The pending timer was cleared — no duplicate trailing write.
      act(() => { vi.advanceTimersByTime(1000); });
      expect(setSpy).toHaveBeenCalledTimes(2);
    });
  });

  /* ── the update reload: a synchronous, patched write (2026-09-10) ──
     sw-register owns the reload, so the record can be written right before it. The
     debounce serves crashes and tab kills and stays; this is the one caller that may
     not wait 250 ms, and it needs to fold the live scroll position in without a render
     in between (a document does not re-render after pagehide, and the takeover's
     reload() is one call away). */
  describe('usePersistedState — window.__flushPersistState(patch)', () => {
    it('writes the LATEST union through the patch at once, even with nothing pending', () => {
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      setSpy.mockClear();
      act(() => { rerender(withQuery('abc')); });
      act(() => { vi.advanceTimersByTime(300); });     // the debounced write has happened; nothing pending
      expect(setSpy).toHaveBeenCalledTimes(1);
      const flush = /** @type {any} */ (window).__flushPersistState;
      act(() => { flush((u) => ({ ...u, tabs: [{ ...u.tabs[0], scrollPositions: { k: { y: 900 } } }] })); });
      expect(setSpy, 'a patched flush is a write, pending or not').toHaveBeenCalledTimes(2);
      const written = setSpy.mock.calls[1][0];
      expect(written.tabs[0].searchQuery, 'patched on top of the latest union, not a stale one').toBe('abc');
      expect(written.tabs[0].scrollPositions).toEqual({ k: { y: 900 } });
    });
  });

  /* ── the reload record (2026-09-11): the union survives the update's reload in
     sessionStorage. StateStore.set is asynchronous by construction (a Web Lock, an IDB
     read, the 3-way merge, then the put) and a document one call from location.reload()
     is not owed its completion — a self-initiated reload may abort the transaction, and a
     restore that depends on the browser finishing it during unload is a manufactured
     survivor (Orchestrator's ruling, 2026-09-11). So the reload's flush ALSO writes the union to
     sessionStorage, synchronously, and the next boot takes that record first
     (useSavedState → takeResumeRecord), applies it, and clears it. IDB stays the durable
     path for every other write; the record is a same-tab, two-minute bridge. */
  describe('usePersistedState — the reload record (sessionStorage)', () => {
    beforeEach(() => { sessionStorage.clear(); });

    it('flush(patch, { reload: true }) writes the patched union to sessionStorage the moment it returns, and still to the store', () => {
      renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      setSpy.mockClear();
      const flush = /** @type {any} */ (window).__flushPersistState;
      act(() => { flush((u) => ({ ...u, tabs: [{ ...u.tabs[0], scrollPositions: { k: { y: 900 } } }] }), { reload: true }); });
      const raw = sessionStorage.getItem(RESUME_STATE_KEY);
      expect(raw, 'no await, no timer: the record is there when flush returns').toBeTruthy();
      const rec = JSON.parse(/** @type {string} */ (raw));
      expect(typeof rec.at).toBe('number');
      expect(rec.state.tabs[0].scrollPositions).toEqual({ k: { y: 900 } });
      expect(rec.state.theme).toBe('dark');
      expect(setSpy, 'IDB is still written — the record is a bridge, not a replacement').toHaveBeenCalledTimes(1);
      expect(setSpy.mock.calls[0][0].tabs[0].scrollPositions).toEqual({ k: { y: 900 } });
    });

    /* lw-data-8b (hub review of lw-data-8): text size 1.0 -> 1.3 -> 1.0, and a reload while the 1.3 write is still in
       flight. The landed base said 1.0, the record says 1.0, so the boot read "unchanged here" and took the disk's
       1.3 when that write landed after all: the middle value. With a write in flight the base leaves out what that
       write changed (lw-data-15 #6: field by field, a settings key at a time), so it is this window's own. */
    it('lw-data-8b: a setting flipped and flipped back, reloaded while the first write is in flight, boots on the last value', async () => {
      let n = 0;
      setSpy.mockImplementation(() => { /** @type {any} */ (StateStore)._lastWrite = Promise.resolve(++n); });
      const never = new Promise(() => {});
      const saved = vi.spyOn(StateStore, 'whenSaved').mockImplementation(() => (n <= 1 ? Promise.resolve(true) : /** @type {any} */ (never)));
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState({ readItems: { a: 1 } }) });
      await act(async () => {});                                                    // the mount write lands
      rerender(makeState({ readItems: { a: 1 }, settings: { fontStyle: 'modern', fontScale: '1.3' } }));   // in flight
      await act(async () => {});
      rerender(makeState({ readItems: { a: 1 } }));                                 // flipped back
      act(() => { /** @type {any} */ (window).__flushPersistState(undefined, { reload: true }); });
      const rec = JSON.parse(/** @type {string} */ (sessionStorage.getItem(RESUME_STATE_KEY)));
      expect(rec.base.readItems, 'the read maps keep their base (n4-05)').toEqual({ a: 1 });
      expect('fontScale' in rec.base.settings, 'the key the in-flight write changed is this window\'s own').toBe(false);
      expect(rec.base.settings.fontStyle, 'a key no write in flight touched keeps its base').toBe('modern');
      expect(rec.base.theme, 'so does a field no write in flight touched').toBe('dark');
      // The next boot, with the in-flight 1.3 write landed after all:
      const disk = makeState({ readItems: { a: 1 }, settings: { fontStyle: 'modern', fontScale: '1.3' } });
      expect(mergeStateStore(rec.base, rec.state, disk, { noGuard: true }).settings.fontScale).toBe('1.0');
      saved.mockRestore();
    });

    it('a write that never lands is never a base (null: the boot unions as before)', async () => {
      setSpy.mockImplementation(() => { /** @type {any} */ (StateStore)._lastWrite = Promise.resolve(); });
      const saved = vi.spyOn(StateStore, 'whenSaved').mockImplementation(() => Promise.resolve(false));
      renderHook((p) => usePersistedState(p), { initialProps: makeState({ readItems: { a: 1 } }) });
      await act(async () => {});
      act(() => { /** @type {any} */ (window).__flushPersistState(undefined, { reload: true }); });
      expect(JSON.parse(/** @type {string} */ (sessionStorage.getItem(RESUME_STATE_KEY))).base).toBe(null);
      saved.mockRestore();
    });

    it('takeResumeRecord() hands the state back once and clears the record', () => {
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: { tabs: [{ id: 'z' }], activeTabIdx: 0 } }));
      const rec = takeResumeRecord();
      expect(rec && rec.state.tabs[0].id).toBe('z');
      expect(sessionStorage.getItem(RESUME_STATE_KEY), 'consumed: a second boot never replays it').toBeNull();
      expect(takeResumeRecord()).toBeNull();
    });

    it('a record older than the max age is dropped, not applied', () => {
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now() - RESUME_STATE_MAX_AGE_MS - 1, state: { tabs: [] } }));
      expect(takeResumeRecord()).toBeNull();
      expect(sessionStorage.getItem(RESUME_STATE_KEY)).toBeNull();
    });

    it('a malformed record, or one whose state is not an object, is dropped — null never impersonates a state', () => {
      sessionStorage.setItem(RESUME_STATE_KEY, '{not json');
      expect(takeResumeRecord()).toBeNull();
      expect(sessionStorage.getItem(RESUME_STATE_KEY)).toBeNull();
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: null }));
      expect(takeResumeRecord()).toBeNull();
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: 'tabs' }));
      expect(takeResumeRecord()).toBeNull();
      sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ state: { tabs: [] } }));   // no timestamp: age unknown → not applied
      expect(takeResumeRecord()).toBeNull();
      expect(takeResumeRecord(), 'nothing stored → null (JSON.parse(null) is null too; the guard is explicit, not incidental)').toBeNull();
    });

    /* Contract 8 (2026-09-24): a reader who changed screens and reloaded inside the
       debounce window came back to the PREVIOUS screen — pagehide flushed into an
       asynchronous store write the unload aborted. Every leave now also writes the
       synchronous record. setSpy mocks StateStore.set, which is exactly an aborted put:
       nothing reaches the store. */
    const record = () => {
      const raw = sessionStorage.getItem(RESUME_STATE_KEY);
      return raw ? JSON.parse(raw).state : null;
    };
    const answers = () => makeState({ tabs: [{ id: 't1', screen: 'answers-home' }] });

    it('pagehide inside the debounce window leaves the record with the screen just opened', () => {
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      act(() => { rerender(answers()); });                 // pending: the 250 ms window
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      expect(record() && record().tabs[0].screen, 'the reload must reopen the screen the reader was on').toBe('answers-home');
      expect(setSpy.mock.calls[setSpy.mock.calls.length - 1][0].tabs[0].screen, 'and the store is still written').toBe('answers-home');
    });

    it('the import freeze clears a record an earlier pagehide left, so the boot after the import reads the restore', () => {
      renderHook((p) => usePersistedState(p), { initialProps: answers() });
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      expect(record()).not.toBeNull();
      act(() => { /** @type {any} */ (window).__freezePersistState(true); });
      expect(sessionStorage.getItem(RESUME_STATE_KEY)).toBeNull();
    });

    it('round trip: a screen change, a reload inside the window whose store write never lands, and the next boot opens that screen', () => {
      StateStore._resetForTests({ forceLoaded: true });
      StateStore._cache = /** @type {any} */ (makeState());               // the store still says Home
      localStorage.setItem('vot-scrollheal-1', '1');
      const { rerender, unmount } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      act(() => { rerender(answers()); });
      act(() => { window.dispatchEvent(new Event('pagehide')); });        // StateStore.set is mocked: aborted
      unmount();
      const { result } = renderHook(() => useSavedState());
      expect(result.current.tabs[0].screen).toBe('answers-home');
    });

    it('a sessionStorage that throws does not stop the store write — the reload must still happen', () => {
      renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      setSpy.mockClear();
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
      try {
        act(() => { /** @type {any} */ (window).__flushPersistState((u) => u, { reload: true }); });
      } finally { spy.mockRestore(); }
      expect(setSpy).toHaveBeenCalledTimes(1);
    });
  });

  /* ── contract 7 (v04-01 / v04-02, improvement sweep 2026-09-22): the restore / wipe freeze.
     An import REPLACES vot-state and Clear All deletes it; the page reloads 0.6-5 s later.
     The React state this sink writes is still the PRE-import state, and a scroll, a tap or
     the reload's own pagehide used to write it over the restore (the 3-way merge then
     deleted restored readItems). Frozen, the sink writes nothing until the reload; the path
     that does not reload thaws it and re-arms what was rendered meanwhile. */
  describe('usePersistedState — window.__freezePersistState (the restore / wipe freeze)', () => {
    const freezeBridge = () => /** @type {any} */ (window).__freezePersistState;

    it('frozen, a pending union is dropped and nothing rendered afterwards is written — boot-critical fields included', () => {
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      setSpy.mockClear();
      act(() => { rerender(withQuery('scrolled-before-the-import')); });   // pending in the 250 ms window
      act(() => { freezeBridge()(true); });
      act(() => { rerender(withQuery('scrolled-after-the-import')); });
      act(() => { rerender(makeState({ theme: 'light' })); });          // would bypass the debounce
      act(() => { vi.advanceTimersByTime(1000); });
      expect(setSpy, 'no stale union may land over the restore').not.toHaveBeenCalled();
    });

    it('frozen, every flush is a no-op: hidden, pagehide, beforeunload, the bridge (patched, reload) and unmount', () => {
      sessionStorage.clear();
      const { rerender, unmount } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      setSpy.mockClear();
      act(() => { freezeBridge()(true); });
      act(() => { rerender(withQuery('stale')); });
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      act(() => { window.dispatchEvent(new Event('beforeunload')); });
      act(() => { /** @type {any} */ (window).__flushPersistState(); });
      act(() => { /** @type {any} */ (window).__flushPersistState((u) => ({ ...u, activeReadKey: 'x' }), { reload: true }); });
      expect(sessionStorage.getItem(RESUME_STATE_KEY), 'no resume record either: the next boot must read the restore').toBeNull();
      unmount();
      expect(setSpy).not.toHaveBeenCalled();
    });

    it('thawed (the import did not reload), the union rendered while frozen is re-armed on the debounce, not lost', () => {
      const { rerender } = renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      setSpy.mockClear();
      act(() => { freezeBridge()(true); });
      act(() => { rerender(withQuery('typed-while-frozen')); });
      act(() => { freezeBridge()(false); });
      expect(setSpy).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(300); });
      expect(setSpy).toHaveBeenCalledTimes(1);
      expect(setSpy.mock.calls[0][0].tabs[0].searchQuery).toBe('typed-while-frozen');
    });
  });

  /* ds5 s04.1: a vot-state read that throws handed App {} - the same as an empty store - and the
     mount write then put those defaults over the reader's real tabs and settings. A failed read
     holds this mount's writes (as header item 9 does for an unloaded store). */
  describe('usePersistedState — a failed saved-state read writes nothing (ds5 s04.1)', () => {
    it('the mount after a throwing read leaves the store untouched', () => {
      const get = vi.spyOn(StateStore, 'get').mockImplementation(() => { throw new Error('corrupt record'); });
      const { result } = renderHook(() => useSavedState());
      expect(result.current).toEqual({});
      renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      expect(setSpy).not.toHaveBeenCalled();
      get.mockRestore();
    });

    it('a later mount whose read works writes again', () => {
      const get = vi.spyOn(StateStore, 'get').mockImplementation(() => { throw new Error('corrupt record'); });
      renderHook(() => useSavedState());
      get.mockReturnValue(/** @type {any} */ ({ theme: 'light' }));
      get.mockImplementation(() => /** @type {any} */ ({ theme: 'light' }));
      renderHook(() => useSavedState());
      renderHook((p) => usePersistedState(p), { initialProps: makeState() });
      expect(setSpy).toHaveBeenCalledTimes(1);
      get.mockRestore();
    });
  });
});

describe('a place opened in a new tab', () => {
  /** @type {any} */ let now;
  /** @type {string[]} */ let drawn;
  const arm = vi.fn(); const cancelDwell = vi.fn();
  function App({ on = true, max = 50, start = [{ id: 'a', screen: 'library' }], withLivePlace = (/** @type {any} */ t) => t }) {
    const [tabs, setTabs] = React.useState(/** @type {any[]} */ (start)); const [activeTabIdx, setActiveTabIdx] = React.useState(0);
    useNewTabClick({ tabState: { tabs, activeTabIdx, setTabs, setActiveTabIdx }, switchToTab: setActiveTabIdx, cancelDwell, withLivePlace, max, on });
    const [plays, setPlays] = React.useState(0);
    now = { tabs, activeTabIdx, plays };
    const t = tabs[activeTabIdx]; drawn.push(t.screen + (t.letterId || ''));
    const go = (/** @type {any} */ patch) => setTabs((p) => p.map((x, i) => (i === activeTabIdx ? { ...x, ...(typeof patch === 'function' ? patch(x) : patch) } : x)));
    setReadingHost({ tab: () => t, patch: go });
    return <div>
      <button id="letter" onClick={() => { unlessAside(arm)('vol:x'); go({ screen: 'vot-letter' }); go({ letterId: 'x' }); }}><svg><path /></svg></button>
      <button id="verse" onClick={() => { navHandoff.set('pendingScrollHlKey', 'letter:x:3'); go({ screen: 'vot-letter', letterId: 'x' }); }}>A verse</button>
      <button id="home" onClick={() => { navHandoff.set('openAtTop', 'home'); go({ screen: 'home' }); }}>Read</button>
      <button id="change" onClick={() => go({ plansAt: 'change' })}>Change plan</button>
      <button id="play" onClick={() => setPlays((n) => n + 1)}>Play</button>
      <button id="next" onClick={() => go({ letterId: 'y', scrollPositions: { y: 0 } })}>Next</button>
      <button id="turn" onClick={() => turnPage('next')}>Next letter</button>
      <button id="back" onClick={() => { noteOwnBack(); go({ screen: 'library', letterId: null }); }}>Back to the list</button>
      <button id="back-inside" onClick={() => { noteOwnBack(); go({ fromLetterStack: [] }); }}>Back to the line</button>
      <button id="tab" onClick={() => setTabs((p) => [...p, { id: 'new', screen: 'home' }])}>New tab</button>
      <p id="words">Words</p><a id="link" href="#x">Site</a>
      <p><a href="#" onClick={(e) => { e.preventDefault(); go({ screen: 'vot-letter', letterId: 'y' }); }}>From <i id="source">a letter</i></a></p>
    </div>;
  }
  const mouse = (/** @type {string} */ sel, /** @type {string} */ type, over = {}) => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, ...over });
    act(() => { /** @type {Element} */ (document.querySelector(sel)).dispatchEvent(e); });
    act(() => { vi.advanceTimersByTime(20); });
    return e;
  };
  const notice = () => document.querySelector('.vot-toast.show')?.textContent || '';

  beforeEach(() => { /** @type {any} */ (globalThis).COL_BY_LETTER_SC = COL_BY_LETTER_SC; vi.useFakeTimers(); drawn = []; arm.mockClear(); cancelDwell.mockClear(); navHandoff._resetForTests(); });
  afterEach(() => { _resetToasts(); setPageEngine(null); setReadingHost(null); _resetHistoryEntries(); vi.useRealTimers(); });

  describe('a place opened in a new tab', () => {
    it('by Ctrl, by ⌘ and by the wheel\'s button: this tab stays, and the page under the reader is never drawn as another', () => {
      render(<App />);
      mouse('#letter', 'click', { ctrlKey: true });
      mouse('#letter path', 'click', { metaKey: true });
      mouse('#letter', 'auxclick', { button: 1 });
      expect(now.tabs.map((/** @type {any} */ t) => t.screen)).toEqual(['library', 'vot-letter', 'vot-letter', 'vot-letter']);
      expect(now.tabs[0]).toEqual({ id: 'a', screen: 'library' });
      expect(new Set(now.tabs.map((/** @type {any} */ t) => t.id)).size).toBe(4);
      expect(now.activeTabIdx).toBe(0);
      expect(new Set(drawn)).toEqual(new Set(['library']));
      expect(arm).not.toHaveBeenCalled();   // a page nobody has seen is no resume place
    });
    it('a place that opens at a line opens in front: what waits for the next page is that page\'s, not this one\'s', () => {
      render(<App />);
      mouse('#verse', 'click', { ctrlKey: true });
      expect(now.tabs.map((/** @type {any} */ t) => t.screen)).toEqual(['library', 'vot-letter']);
      expect(now.activeTabIdx).toBe(1);
      expect(new Set(drawn)).toEqual(new Set(['library', 'vot-letterx']));
      expect(cancelDwell).toHaveBeenCalledTimes(1);
      expect(notice()).toBe('');
    });
    it('Back in it finds this page where it stands: scrolling reaches the tab only when the page is left', () => {
      const start = [{ id: 'a', screen: 'vot-letter', letterId: 'w', scrollPositions: { w: 40 } }];
      render(<App start={start} withLivePlace={(t) => ({ ...t, scrollPositions: { ...t.scrollPositions, w: 2800 } })} />);
      mouse('#verse', 'click', { ctrlKey: true });
      expect(now.tabs[1]).toMatchObject({ letterId: 'x', scrollPositions: { w: 2800 } });
      expect(now.tabs[0]).toBe(start[0]);
    });
    // The slide tells the app of the page two frames later, when the click is long over: the page turned here, in this tab.
    it('the card of the next page does not turn this one: that page opens in its tab, at its top', () => {
      const slide = vi.fn(() => true);
      setPageEngine({ turn: slide });
      const next = scrollKeyForTab(/** @type {any} */ ({ screen: 'vot-letter', letterId: 'the-seventh-day' }));
      render(<App start={[{ id: 'a', screen: 'vot-letter', letterId: 'the-wide-path', scrollPositions: { [next]: { y: 900 } } }]} />);
      mouse('#turn', 'click', { ctrlKey: true });
      expect(now.tabs.map((/** @type {any} */ t) => t.letterId)).toEqual(['the-wide-path', 'the-seventh-day']);
      expect(now.tabs[1].scrollPositions[next].y).toBe(0);
      expect(now.activeTabIdx).toBe(0);
      expect(slide).not.toHaveBeenCalled();
      mouse('#turn', 'click');
      expect(slide).toHaveBeenCalledWith('next');
    });
  });

  describe('what stays as it was', () => {
    it('a click without the key goes there in this tab', () => {
      render(<App />);
      mouse('#letter', 'click');
      expect(now.tabs).toEqual([{ id: 'a', screen: 'vot-letter', letterId: 'x' }]);
      expect(arm).toHaveBeenCalledTimes(1);
      expect(notice()).toBe('');
    });
    it('a real link, bare words and the right button are the browser\'s', () => {
      render(<App />);
      expect(mouse('#link', 'click', { ctrlKey: true }).defaultPrevented).toBe(false);
      expect(mouse('#words', 'mousedown', { button: 1 }).defaultPrevented).toBe(false);
      expect(mouse('#letter', 'mousedown', { button: 1 }).defaultPrevented).toBe(true);
      mouse('#letter', 'auxclick', { button: 2 });
      expect(now.tabs).toEqual([{ id: 'a', screen: 'library' }]);
    });
    it('with no room for a tab it opens here; with Tabs off in Settings nothing is changed', () => {
      const full = render(<App max={1} />);
      mouse('#letter', 'click', { ctrlKey: true });
      expect(now.tabs).toEqual([{ id: 'a', screen: 'vot-letter', letterId: 'x' }]);
      full.unmount();
      render(<App on={false} />);
      mouse('#letter', 'click', { ctrlKey: true });
      expect(now.tabs).toEqual([{ id: 'a', screen: 'vot-letter', letterId: 'x' }]);
    });
  });
});
