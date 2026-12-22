// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* HomeScreen — the READ tab's root, the kept mockup (12-22): the mark and three icons in the bar, the two titles, one card
   (Continue, or where to start), the plan's own card, four doors in the reader's order, Scripture Web, The Garden, Surprise me. */

import 'fake-indexeddb/auto';   // the plan tests save runs in ReadingPlanStore (IDB); a failed save's toast would leak
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import { HomeScreen, continueLabel, continueWhere, readTileOrder, READ_TILES } from './HomeScreen.jsx';
import { slotFor } from '../components/use-hold-to-move.js';
import { NavButtons } from '../components/NavButtons.jsx';
import { ThemeBtn } from '../components/ThemeBtn.jsx';

const GLOBALS = ['ScreenLayout', 'ThemeBtn', 'HomeOrderStore', 'translationLabel', 'NavButtons'];

function setupGlobals() {
  // The stub draws what a root's ScreenLayout draws: the bar's start, then navEnd (the gear), then the page.
  globalThis.ScreenLayout = ({ children, navChildren, navEnd, root }) => (
    <div data-testid="screen-layout" data-root={root ? '1' : '0'}><nav>{navChildren}{navEnd}</nav>{children}</div>
  );
  globalThis.ThemeBtn = () => null;
  globalThis.NavButtons = NavButtons;
  globalThis.HomeOrderStore = {
    get: () => ['volumes', 'scriptures', 'studies', 'listening', 'library', 'settings', 'history'],
    set: () => {},
  };
  globalThis.translationLabel = () => 'NKJV';
}

afterEach(() => {
  cleanup();
  GLOBALS.forEach((k) => { delete globalThis[k]; });
  ['__loadVotCorpus', '__loadBibleCorpus', '__loadMatthewCorpus', 'loadBibleStudies'].forEach((k) => { delete window[k]; });
});

const renderHome = (props = {}) => render(
  <HomeScreen
    onSelect={() => {}}
    onSurprise={() => {}}
    showSurprise={true}
    onSettings={() => {}}
    onSearch={() => {}}
    onScriptureWeb={() => {}}
    historyEnabled={true}
    history={[]}
    translation="nkjv"
    {...props}
  />
);

const doorNames = () => [...document.querySelectorAll('.home-tile .ui-door-name')].map((t) => t.textContent);
const LETTER = { type: 'letter', letterId: 'chosen-by-god', letterTitle: 'Chosen by God', letterNum: 1, volumeScreen: 'vot-one-index', ts: 2 };

describe('HomeScreen — the Read root', () => {
  it('is a root: its bar has the mark (the name is read), Search and the gear; no About and no Back', () => {
    setupGlobals();
    const onSettings = vi.fn(); const onSearch = vi.fn();
    renderHome({ onSettings, onSearch });
    expect(screen.getByTestId('screen-layout').getAttribute('data-root')).toBe('1');
    expect(screen.getByRole('heading', { level: 1, name: 'VOTReader' }).className).toBe('sr-only');
    expect(document.querySelector('nav .app-mark').getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(onSearch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onSettings).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /About/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Back/ })).toBeNull();
  });

  it('reads top to bottom: the titles, one card, the four doors, Scripture Web, The Garden, Surprise me; no Listen, no Today', () => {
    setupGlobals();
    const { container } = renderHome({ history: [LETTER], onContinue: vi.fn(), onGarden: vi.fn() });
    expect([...container.querySelectorAll('.home-head > p')].map((p) => p.textContent)).toEqual(['The Volumes of Truth', '&', 'The Scriptures of Truth']);
    expect([...container.querySelectorAll('.home-root button')].map((b) => (b.querySelector('.ui-door-name') || b).textContent))
      .toEqual(['Continue', 'The Volumes of Truth', 'The Bible', 'Studies', 'Answers Only God Can Give', 'Scripture Web', 'The Garden', 'Surprise me']);
    expect(container.querySelectorAll('.is-primary').length).toBe(1);   // one filled button a screen
    expect(container.textContent).not.toMatch(/Listen|Today|Start a reading plan/);
    expect(container.querySelector('.root-search, .upnext, .root-section')).toBeNull();
  });

  it('a door opens its place; Answers opens a fresh landing', () => {
    setupGlobals();
    const onSelect = vi.fn();
    renderHome({ onSelect });
    fireEvent.click(screen.getByRole('button', { name: /The Volumes of Truth/ }));
    fireEvent.click(screen.getByRole('button', { name: /Answers Only God Can Give/ }));
    expect(onSelect.mock.calls.map((c) => c[0])).toEqual(['volumes', 'answers']);
  });

  it('keeps the four in the saved order, ignores the ids that left Home, and adds any it lacks', () => {
    expect(readTileOrder(['history', 'studies', 'library', 'volumes'])).toEqual(['studies', 'volumes', 'scriptures', 'answers']);
    expect(readTileOrder(null)).toEqual([...READ_TILES]);
  });

  it('Alt+arrow moves a door, stores it and says so', () => {
    setupGlobals();
    HomeOrderStore.set = vi.fn();
    renderHome();
    fireEvent.keyDown(document.querySelectorAll('.home-tile')[1], { key: 'ArrowUp', altKey: true });
    expect(HomeOrderStore.set).toHaveBeenCalledTimes(1);
    expect(readTileOrder(HomeOrderStore.set.mock.calls[0][0]).slice(0, 2)).toEqual(['scriptures', 'volumes']);
    expect(screen.getByRole('status').textContent).toBe('The Bible moved up.');
  });

  it('keeps corpora idle until a destination is approached, even with Surprise enabled', () => {
    setupGlobals();
    window.__loadVotCorpus = vi.fn(() => Promise.resolve());
    window.__loadBibleCorpus = vi.fn(() => Promise.resolve());
    renderHome();
    expect(window.__loadVotCorpus).not.toHaveBeenCalled();
    expect(window.__loadBibleCorpus).not.toHaveBeenCalled();
    fireEvent.focus(screen.getByRole('button', { name: /The Bible/ }));
    expect(window.__loadBibleCorpus).toHaveBeenCalledTimes(1);
    expect(window.__loadVotCorpus).not.toHaveBeenCalled();
  });

  it('Scripture Web and The Garden open from Home, and each is gone without its door', () => {
    setupGlobals();
    const onScriptureWeb = vi.fn(); const onGarden = vi.fn();
    renderHome({ onScriptureWeb, onGarden });
    fireEvent.click(screen.getByRole('button', { name: 'Scripture Web' }));
    fireEvent.click(screen.getByRole('button', { name: 'The Garden' }));
    expect([onScriptureWeb.mock.calls.length, onGarden.mock.calls.length]).toEqual([1, 1]);
    cleanup();
    renderHome({ onScriptureWeb: undefined });
    expect(screen.queryByRole('button', { name: /Scripture Web|The Garden/ })).toBeNull();
  });

  it('Search switched off takes the bar icon with it', () => {
    setupGlobals();
    renderHome({ searchEnabled: false });
    expect(screen.queryByRole('button', { name: /Search/ })).toBeNull();
  });
});

/* Hold a door and carry it (use-hold-to-move.js): the order is saved under the ids Home no longer shows too, and the click
   that ends a drag opens nothing. */
describe('HomeScreen — hold a door to move it', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const boxes = [0, 80, 160, 240].map((top) => ({ top, height: 70 }));

  it('the slot is where the carried card\'s middle is among the others', () => {
    expect(slotFor(boxes, 0, 35)).toBe(0);
    expect(slotFor(boxes, 0, 120)).toBe(1);
    expect(slotFor(boxes, 0, 400)).toBe(3);
    expect(slotFor(boxes, 3, 30)).toBe(0);
  });

  it('held, carried past two and let go: the new order is saved, the retired ids kept, and nothing opens', () => {
    setupGlobals();
    HomeOrderStore.set = vi.fn();
    const onSelect = vi.fn();
    renderHome({ onSelect });
    const doors = [...document.querySelectorAll('.home-tile')];
    doors.forEach((d, i) => { d.getBoundingClientRect = () => ({ top: i * 80, height: 70, left: 0, width: 300, bottom: i * 80 + 70, right: 300 }); });
    const at = (type, y) => { const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: y, button: 0 }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'touch' }); return e; };
    act(() => { doors[0].dispatchEvent(at('pointerdown', 30)); });
    act(() => { vi.advanceTimersByTime(600); });
    expect(doors[0].classList.contains('is-lifted')).toBe(true);
    act(() => { document.dispatchEvent(at('pointermove', 120)); document.dispatchEvent(at('pointermove', 200)); });
    expect(doors[1].style.transform).toBe('translateY(-80px)');
    act(() => { document.dispatchEvent(at('pointerup', 200)); });
    act(() => { doors[0].click(); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(HomeOrderStore.set.mock.calls).toEqual([[['scriptures', 'studies', 'volumes', 'answers', 'listening', 'library', 'settings', 'history']]]);
    expect(doorNames()).toEqual(['The Bible', 'Studies', 'The Volumes of Truth', 'Answers Only God Can Give']);
    expect(doors.every((d) => !d.style.transform && !d.classList.contains('is-lifted'))).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('HomeScreen — Surprise me', () => {
  const NAME = 'Surprise me — open a random chapter or letter';

  it('says what it does: the name opens with the visible caption (label-in-name), and the tooltip is the same string', () => {
    setupGlobals();
    renderHome();
    const btn = screen.getByRole('button', { name: NAME });
    expect(btn.getAttribute('title')).toBe(NAME);
    expect(btn.textContent).toBe('Surprise me');
    expect(NAME.startsWith(btn.textContent)).toBe(true);
  });

  it('is not there when the setting is off', () => {
    setupGlobals();
    renderHome({ showSurprise: false });
    expect(screen.queryByRole('button', { name: NAME })).toBeNull();
    expect(screen.getByRole('button', { name: 'Scripture Web' })).toBeTruthy();
  });

  it('waits for every Surprise source and prevents repeated taps', async () => {
    setupGlobals();
    let finish;
    window.__loadVotCorpus = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    window.__loadBibleCorpus = vi.fn(() => Promise.resolve());
    window.__loadMatthewCorpus = vi.fn(() => Promise.resolve());
    window.loadBibleStudies = vi.fn(() => Promise.resolve());
    const onSurprise = vi.fn();
    renderHome({ onSurprise });
    const button = screen.getByRole('button', { name: NAME });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button.disabled).toBe(true);
    expect(onSurprise).not.toHaveBeenCalled();
    expect(window.loadBibleStudies).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
    expect(onSurprise).toHaveBeenCalledTimes(1);
  });

  it('offers retry after a failed Surprise load', async () => {
    setupGlobals();
    window.__loadVotCorpus = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const onSurprise = vi.fn();
    renderHome({ onSurprise });
    const button = screen.getByRole('button', { name: NAME });
    await act(async () => { fireEvent.click(button); });
    expect(screen.getByRole('status').textContent).toContain('try Surprise me again');
    expect(button.disabled).toBe(false);
    await act(async () => { fireEvent.click(button); });
    expect(onSurprise).toHaveBeenCalledTimes(1);
  });

  it('does not navigate after leaving Home during a Surprise load', async () => {
    setupGlobals();
    let finish;
    window.__loadVotCorpus = () => new Promise((resolve) => { finish = resolve; });
    const onSurprise = vi.fn();
    const view = renderHome({ onSurprise });
    fireEvent.click(screen.getByRole('button', { name: NAME }));
    view.unmount();
    await act(async () => { finish(); });
    expect(onSurprise).not.toHaveBeenCalled();
  });
});

/* C2-C [C8] — the top-nav icon cluster. These three buttons named themselves
   through `title` alone. A title is only a LAST-RESORT fallback in the
   accessible-name computation, is not announced by every assistive
   technology, and never appears at all on touch — which is where this app
   lives. The titles are simultaneously load-bearing CSS selectors
   (`.nav-search-btn[title="Search"]`, `[title="History"]`), so they had to
   stay byte-identical while the labels were added. */
describe('NavButtons — the icon cluster names itself', () => {
  // The REAL ThemeBtn, not the null stub: the fourth icon is part of the
  // cluster contract below (title and label must agree on every one).
  const nav = () => {
    globalThis.ThemeBtn = ThemeBtn;
    return render(
      <div>{NavButtons({ onSettings: () => {}, onHistory: () => {}, onSearch: () => {}, theme: 'dark', onThemeChange: () => {} })}</div>,
    );
  };

  it('gives Settings / History / Search EXPLICIT accessible names', () => {
    setupGlobals();
    const { container } = nav();
    // Asserted as the attribute, not via getByRole: `title` already satisfies
    // a by-name query as the accessible-name computation's last-resort
    // fallback, which is precisely the fragile source this replaces.
    expect(container.querySelector('.settings-gear-btn').getAttribute('aria-label')).toBe('Settings');
    expect(container.querySelector('[title="History"]').getAttribute('aria-label')).toBe('History');
    expect(container.querySelector('[title="Search"]').getAttribute('aria-label')).toBe('Search');
    // …and the names still resolve, from the label now.
    expect(screen.getByRole('button', { name: 'Settings' }).className).toContain('settings-gear-btn');
    expect(screen.getByRole('button', { name: 'History' }).className).toContain('nav-search-btn');
    expect(screen.getByRole('button', { name: 'Search' }).className).toContain('nav-search-btn');
  });

  it('leaves the title strings byte-identical — CSS selects on them', () => {
    setupGlobals();
    const { container } = nav();
    expect(container.querySelector('[title="Settings"]')).toBeTruthy();
    expect(container.querySelector('.nav-search-btn[title="History"]')).toBeTruthy();
    expect(container.querySelector('.nav-search-btn[title="Search"]')).toBeTruthy();
  });

  it('keeps label and title in agreement on all FOUR cluster icons', () => {
    setupGlobals();
    const { container } = nav();
    const btns = [...container.querySelectorAll('button[title]')];
    expect(btns).toHaveLength(4);   // settings, history, search, theme
    for (const btn of btns) {
      expect(btn.getAttribute('aria-label'), btn.getAttribute('title')).toBe(btn.getAttribute('title'));
    }
  });
});

/* The one card (12-22, Corbin's second round): the reader's own newest place, never a plan. The plan has its own quiet card
   and leads only while nothing else has been read. */
describe('HomeScreen — the one card, and the plan beside it', () => {
  afterEach(() => { delete globalThis.COL_BY_INDEX_SC; delete globalThis.READ_VERSION_ID; delete globalThis.ReadingStatsStore; delete globalThis.readingMinutes; delete window.ReadingPlanStore; localStorage.clear(); });

  it('continues the newest place in one tap, named by its title and place', () => {
    setupGlobals();
    globalThis.COL_BY_INDEX_SC = new Map([['vot-one-index', { label: 'Volume One', readKey: 'volume-one' }]]);
    const onContinue = vi.fn();
    const { container } = renderHome({ history: [LETTER, { ...LETTER, letterTitle: 'Older', ts: 1 }], onContinue, onStartHere: vi.fn() });
    const card = container.querySelector('.ui-lead');
    expect(card.textContent).toBe('Continue readingChosen by GodVolume One · Letter 1Continue');
    expect(card.querySelector('.ui-progress')).toBeNull();   // nothing recorded: no bar, no guess
    fireEvent.click(screen.getByRole('button', { name: 'Continue: Chosen by God, Volume One · Letter 1' }));
    expect(onContinue).toHaveBeenCalledWith(LETTER);
    expect(screen.queryByRole('button', { name: /^Begin/ })).toBeNull();
  });

  it('says how far and what is left, from the read tracker\'s own record', () => {
    setupGlobals();
    globalThis.COL_BY_INDEX_SC = new Map([['vot-one-index', { label: 'Volume One', readKey: 'volume-one' }]]);
    globalThis.READ_VERSION_ID = 'v1';
    globalThis.readingMinutes = (words) => Math.round(words / 230);
    const records = { 'v1:volume-one:chosen-by-god': { b: 10, c: [0, 1, 2, 3], w: 600, tw: 1500, t: 1 } };
    globalThis.ReadingStatsStore = { getProgress: (k) => records[k] || null, measuredWpm: () => null };
    const { container, rerender } = renderHome({ history: [LETTER], onContinue: vi.fn() });
    expect(container.querySelector('.ui-lead-facts').textContent).toBe('Volume One · Letter 14 min left');
    expect(container.querySelector('.ui-progress').getAttribute('aria-label')).toBe('40% read');
    records['v1:volume-one:chosen-by-god'] = { b: 2, c: [0, 1], t: 1 };
    cleanup();
    expect(renderHome({ history: [LETTER], onContinue: vi.fn() }).container.querySelector('.ui-lead-facts').textContent).toBe('Volume One · Letter 1Read');
    void rerender;
  });

  it('before any reading it says where to begin, which opens the first letter', () => {
    setupGlobals();
    const onStartHere = vi.fn();
    const { container } = renderHome({ history: [], onContinue: vi.fn(), onStartHere });
    expect(container.querySelector('.ui-lead').textContent).toBe('Start hereChosen by GodVolume One · Letter 1Begin');
    fireEvent.click(screen.getByRole('button', { name: 'Begin: Chosen by God, Volume One, Letter 1' }));
    expect(onStartHere).toHaveBeenCalledTimes(1);
  });

  it('with History switched off there is no card', () => {
    setupGlobals();
    renderHome({ historyEnabled: false, history: [LETTER], onContinue: vi.fn(), onStartHere: vi.fn() });
    expect(document.querySelector('.ui-lead')).toBeNull();
  });

  const openPlans = vi.fn();
  const withPlan = async () => {
    setupGlobals();
    const { ReadingPlanStore } = await import('../../stores/reading-plan-store.js');
    const { startPlan } = await import('../../data/plan-catalog.js');
    const { setPlanHost } = await import('../../utils/plan-mode.js');
    localStorage.clear(); openPlans.mockClear();
    ReadingPlanStore._resetForTests({ forceLoaded: true });
    window.ReadingPlanStore = ReadingPlanStore;
    window.__loadVotCorpus = vi.fn(() => Promise.resolve());
    setPlanHost(/** @type {any} */ ({ openPlans }));
    ReadingPlanStore.put({ .../** @type {any} */ (startPlan('bible', new Date())), id: 'r1' });
  };
  it('a running plan is its own card under Continue, and opens the plan; a Bible plan never wakes the Volumes', async () => {
    await withPlan();
    const { container } = renderHome({ history: [LETTER], onContinue: vi.fn() });
    expect(container.querySelector('.ui-lead-name').textContent).toBe('Chosen by God');
    expect(container.querySelector('.ui-lead').textContent).not.toMatch(/Bible in a Year|Genesis/);
    const plan = container.querySelector('.home-plan');
    expect(plan.textContent).toMatch(/^Reading plan · Day 1Genesis 1-3The Bible · \d+ min$/);
    expect(container.querySelector('.ui-lead').compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(plan);
    expect(openPlans).toHaveBeenCalledWith([{ v: 'home' }, { v: 'plan', id: 'r1' }]);
    expect(window.__loadVotCorpus).not.toHaveBeenCalled();
  });

  it('with nothing else read the plan stands first, alone: no Start here beside it and no second plan card', async () => {
    await withPlan();
    const { container } = renderHome({ history: [], onStartHere: vi.fn() });
    expect(container.querySelector('.ui-lead').textContent).toMatch(/^Your reading planGenesis 1-3The Bible · \d+ minRead$/);
    expect(container.querySelector('.home-plan')).toBeNull();
    expect(container.textContent).not.toContain('Start here');
    fireEvent.click(container.querySelector('.ui-lead button'));
    expect(openPlans).toHaveBeenCalledWith([{ v: 'home' }, { v: 'plan', id: 'r1' }]);
  });

  it('a Bible chapter continues as book and chapter', () => {
    const john = { type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: 3 };
    expect(continueLabel(john)).toEqual({ title: 'John 3', place: '' });
    expect(continueWhere(john, continueLabel(john))).toBe('The Bible');
    expect(continueLabel(null)).toBeNull();
  });

  /* visual2-8 + reader-behaviour-n3 (audit 11-23): Continue (and the Library's Recently read) name a place as the
     History row does: a study visit by its part under the study, an entry collection's number as an Entry, and an
     Answers topic with no number (its number is only its place in the file). */
  it('names a place in History\'s words: study part, Entry N, and no number for an Answers topic', () => {
    globalThis.COL_BY_INDEX_SC = new Map([
      ['vot-one-index', { volKey: 'one', label: 'Volume One', kind: 'letter' }],
      ['wtlb-two-index', { volKey: 'wtlb2', label: 'Words To Live By: Part Two', kind: 'wtlb' }],
      ['answers-home', { volKey: 'answers', label: 'Answers Only God Can Give', kind: 'wtlb' }],
    ]);
    globalThis.studyAbbrev = (_slug, fallback) => fallback || '';
    try {
      expect(continueLabel({ type: 'letter', letterTitle: 'Impasse', letterNum: 31, volumeScreen: 'wtlb-two-index' }))
        .toEqual({ title: 'Impasse', place: 'Words To Live By: Part Two, Entry 31' });
      expect(continueLabel({ type: 'letter', letterTitle: 'Regarding the Sabbath', letterNum: 63, volumeScreen: 'answers-home' }))
        .toEqual({ title: 'Regarding the Sabbath', place: 'Answers Only God Can Give' });
      expect(continueLabel({ type: 'letter', letterTitle: 'Chosen by God', letterNum: 1, volumeScreen: 'vot-one-index' }))
        .toEqual({ title: 'Chosen by God', place: 'Volume One, Letter 1' });
      expect(continueLabel({ type: 'study-chapter', studySlug: 'purity', studyTitle: 'Purity', chapterNum: 2, chapterTitle: 'The Narrow Gate' }))
        .toEqual({ title: 'The Narrow Gate', place: 'Purity, Part 2' });
      expect(continueLabel({ type: 'study-chapter', studySlug: 'purity', studyTitle: 'Purity', chapterNum: 2, chapterTitle: null }))
        .toEqual({ title: 'Part 2', place: 'Purity' });
    } finally {
      delete globalThis.studyAbbrev;
    }
  });

});
