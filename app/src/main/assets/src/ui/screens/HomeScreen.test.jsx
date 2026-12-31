// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* HomeScreen — the READ tab's root, the kept mockup (12-22): the mark and three icons in the bar, the two titles, and one
   column of cards, all alike and all in the reader's own order: Continue reading (or where to start), the plan while one
   runs, the four doors, Scripture Web, The Garden, Surprise me. */

import 'fake-indexeddb/auto';   // the plan tests save runs in ReadingPlanStore (IDB); a failed save's toast would leak
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, renderHook, cleanup, fireEvent, screen, act } from '@testing-library/react';
import { HomeScreen, continueEntry, continueLabel, continueWhere, readTileOrder, READ_TILES } from './HomeScreen.jsx';
import { useReadProgress } from '../../hooks/useMarkAsRead.js';
import { HistoryStore } from '../../stores/history-store.js';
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
    get: () => ['volumes', 'scriptures', 'studies', 'answers', 'resume', 'web', 'garden', 'surprise', 'listening', 'library', 'settings', 'history'],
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

const cards = () => [...document.querySelectorAll('.home-tile')];
const doorNames = () => cards().map((t) => (t.querySelector('.ui-door-name, .home-half-name') || t).textContent);
const LETTER = { type: 'letter', letterId: 'chosen-by-god', letterTitle: 'Chosen by God', letterNum: 1, volumeScreen: 'vot-one-index', ts: 2 };

describe('HomeScreen — the Read root', () => {
  it('a tap on the mark copies the app\'s link and says so; a refused clipboard shows the link', async () => {
    setupGlobals();
    const writeText = vi.fn(() => Promise.resolve()), said = vi.fn();
    vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
    vi.stubGlobal('showToast', said);
    try {
      renderHome();
      const mark = screen.getByRole('button', { name: 'Copy VOTReader link' });
      await act(async () => { fireEvent.click(mark); });
      expect(writeText).toHaveBeenCalledWith('https://votreader.github.io/app/');
      expect(said).toHaveBeenCalledWith(expect.objectContaining({ text: 'VOTReader link copied' }));
      writeText.mockImplementation(() => Promise.reject(new Error('no')));
      await act(async () => { fireEvent.click(mark); });
      expect(said).toHaveBeenCalledTimes(1);
      expect([...document.querySelectorAll('textarea, input')].some((f) => f.value === 'https://votreader.github.io/app/')).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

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

  it('reads top to bottom: the titles, the four doors, the Volumes first, then Continue reading, Scripture Web, The Garden, Surprise me; no Listen, no Today', () => {
    setupGlobals();
    const { container } = renderHome({ history: [LETTER], onContinue: vi.fn(), onGarden: vi.fn() });
    expect([...container.querySelectorAll('.home-head > p')].map((p) => p.textContent)).toEqual(['The Volumes of Truth', '&', 'The Scriptures of Truth']);
    expect([...container.querySelectorAll('.home-root button')].map((b) => (b.querySelector('.ui-door-name, .home-half-name') || b).textContent))
      .toEqual(['The Volumes of Truth', 'The Bible', 'Studies', 'Answers Only God Can Give', 'Chosen by God', 'Scripture Web', 'The Garden', 'Surprise me', 'Change the order of the cards']);
    expect(container.querySelector('.is-primary, .ui-progress'), 'every card alike: nothing filled (Corbin 12-22: "too prominent too gaudy")').toBeNull();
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

  it('keeps the cards in the saved order, ignores the ids that left Home, and adds any it lacks', () => {
    expect(readTileOrder(['history', 'studies', 'library', 'garden', 'volumes'])).toEqual(['studies', 'garden', 'volumes', ...READ_TILES.filter((id) => !['studies', 'garden', 'volumes'].includes(id))]);
    expect(readTileOrder(null)).toEqual([...READ_TILES]);
  });

  it('Alt+arrow moves a card past the next one on the page, stores it and says so', () => {
    setupGlobals();
    HomeOrderStore.set = vi.fn();
    renderHome({ history: [LETTER], onContinue: vi.fn() });
    fireEvent.keyDown(document.querySelector('.home-now'), { key: 'ArrowDown', altKey: true });   // from the half that has the focus: its row goes
    expect(HomeOrderStore.set).toHaveBeenCalledTimes(1);
    expect(HomeOrderStore.set.mock.calls[0][0].slice(3, 7)).toEqual(['answers', 'web', 'resume', 'garden']);
    expect(screen.getByRole('status').textContent).toBe('Continue reading moved down.');
    expect(doorNames().slice(3, 6)).toEqual(['Answers Only God Can Give', 'Scripture Web', 'Chosen by God']);
  });

  it('moves a door without Alt or a hold: the list after the doors, up and down, and Done', () => {
    setupGlobals();
    HomeOrderStore.set = vi.fn();
    const { container } = renderHome();
    expect(container.querySelector('[data-tile][aria-describedby]'), 'no card says how to drag it: this door is how').toBeNull();
    const door = screen.getByRole('button', { name: 'Change the order of the cards' });
    fireEvent.click(door);
    expect(screen.getByRole('button', { name: 'Move The Volumes of Truth up' }).getAttribute('aria-disabled')).toBe('true');
    const up = screen.getByRole('button', { name: 'Move The Bible up' });
    up.focus();
    fireEvent.click(up);
    const two = (ids) => ids.filter((id) => id === 'scriptures' || id === 'volumes');
    expect(two(readTileOrder(HomeOrderStore.set.mock.calls[0][0]))).toEqual(['scriptures', 'volumes']);
    expect(two([...container.querySelectorAll('.home-tile')].map((t) => t.getAttribute('data-tile')))).toEqual(['scriptures', 'volumes']);
    expect(screen.getByText('The Bible moved up.')).toBeTruthy();
    expect(document.activeElement).toBe(up);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('group', { name: 'Order of the cards' })).toBeNull();
    expect(document.activeElement).toBe(door);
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

/* Hold a card and carry it (use-hold-to-move.js), any of them (Corbin 12-22: "All elements should be draggable"): the order is
   saved under the ids Home does not show too, and the click that ends a drag opens nothing. */
describe('HomeScreen — hold a card to move it', () => {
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
    const doors = cards();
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
    expect(HomeOrderStore.set.mock.calls).toEqual([[['scriptures', 'studies', 'volumes', 'answers', 'resume', 'web', 'garden', 'surprise', 'listening', 'library', 'settings', 'history']]]);
    expect(doorNames()).toEqual(['The Bible', 'Studies', 'The Volumes of Truth', 'Answers Only God Can Give', 'Scripture Web', 'Surprise me']);
    expect(doors.every((d) => !d.style.transform && !d.classList.contains('is-lifted'))).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
  });

  const press = (type, y) => { const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: y, button: 0 }); Object.defineProperty(e, 'pointerId', { value: 1 }); return e; };
  it('every card can be carried: Continue reading to the bottom, Surprise me to the top', () => {
    setupGlobals();
    let saved = HomeOrderStore.get();
    HomeOrderStore.get = () => saved; HomeOrderStore.set = (o) => { saved = o; };
    const onContinue = vi.fn(), onSurprise = vi.fn();
    renderHome({ history: [LETTER], onContinue, onSurprise, onGarden: vi.fn() });
    const place = () => cards().forEach((d, i) => { d.getBoundingClientRect = () => ({ top: i * 80, height: 70, left: 0, width: 300, bottom: i * 80 + 70, right: 300 }); });
    const carry = (el, from, to) => {
      place();
      act(() => { el.dispatchEvent(press('pointerdown', from)); });
      act(() => { vi.advanceTimersByTime(500); });
      act(() => { document.dispatchEvent(press('pointermove', to)); });
      act(() => { document.dispatchEvent(press('pointerup', to)); });
      act(() => { el.click(); });
      act(() => { vi.advanceTimersByTime(700); });
    };
    carry(cards()[4], 4 * 80 + 30, 900);
    expect(doorNames()).toEqual(['The Volumes of Truth', 'The Bible', 'Studies', 'Answers Only God Can Give', 'Scripture Web', 'The Garden', 'Surprise me', 'Chosen by God']);
    carry(cards()[6], 6 * 80 + 30, 10);
    expect(doorNames()).toEqual(['Surprise me', 'The Volumes of Truth', 'The Bible', 'Studies', 'Answers Only God Can Give', 'Scripture Web', 'The Garden', 'Chosen by God']);
    expect(onContinue).not.toHaveBeenCalled(); expect(onSurprise).not.toHaveBeenCalled();
    expect(saved.filter((id) => !READ_TILES.includes(id)), 'the ids Home does not show keep their own places').toEqual(['listening', 'library', 'settings', 'history']);
  });

  it('held at the bottom of the screen a card takes the page along, and stays under the finger', () => {
    setupGlobals();
    const Bare = globalThis.ScreenLayout;
    globalThis.ScreenLayout = (p) => <div className="screen-scroll"><Bare {...p} /></div>;
    renderHome({ history: [LETTER], onContinue: vi.fn() });
    const page = document.querySelector('.screen-scroll');
    page.getBoundingClientRect = () => ({ top: 56, bottom: 456, height: 400, left: 0, right: 300, width: 300 });
    cards().forEach((d, i) => { d.getBoundingClientRect = () => ({ top: 60 + i * 80 - page.scrollTop, height: 70, left: 0, width: 300, bottom: 130 + i * 80 - page.scrollTop, right: 300 }); });
    const card = cards()[0];
    act(() => { card.dispatchEvent(press('pointerdown', 90)); });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(page.scrollTop, 'a card only lifted leaves the page alone').toBe(0);
    act(() => { document.dispatchEvent(press('pointermove', 300)); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(page.scrollTop, 'in the middle too').toBe(0);
    act(() => { document.dispatchEvent(press('pointermove', 450)); });
    act(() => { vi.advanceTimersByTime(500); });
    const went = page.scrollTop;
    expect(went).toBeGreaterThan(30);
    expect(card.style.transform).toBe('translateY(' + (360 + went) + 'px) scale(1.02)');
    act(() => { document.dispatchEvent(press('pointerup', 450)); });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(page.scrollTop, 'let go, it stands still').toBe(went);
  });
});

describe('HomeScreen — Surprise me', () => {
  const NAME = 'Surprise me: open any chapter or letter';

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
    expect(screen.getByRole('status').textContent).toContain('tap Surprise me again');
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

/* The reader's own two cards (12-22): his newest place, never a plan, and the plan beside it. Both as quiet as the doors. */
describe('HomeScreen — Continue reading, and the plan', () => {
  afterEach(() => { delete globalThis.COL_BY_INDEX_SC; delete globalThis.READ_VERSION_ID; delete globalThis.ReadingStatsStore; delete globalThis.readingMinutes; delete window.ReadingPlanStore; localStorage.clear(); });

  it('continues the newest place in one tap, named by its title and place', () => {
    setupGlobals();
    globalThis.COL_BY_INDEX_SC = new Map([['vot-one-index', { label: 'Volume One', readKey: 'volume-one' }]]);
    const onContinue = vi.fn();
    const { container } = renderHome({ history: [LETTER, { ...LETTER, letterTitle: 'Older', ts: 1 }], onContinue, onStartHere: vi.fn() });
    const card = container.querySelector('.home-now');
    expect(card.textContent).toBe('Continue readingChosen by GodVolume One · Letter 1');   // nothing recorded: no guess at what is left
    fireEvent.click(card);
    expect(onContinue).toHaveBeenCalledWith(LETTER);
    expect(container.textContent).not.toContain('Start here');
  });

  it('goes on with the page he was reading, not the one a link in it opened', () => {
    setupGlobals();
    globalThis.COL_BY_INDEX_SC = new Map([['vot-one-index', { label: 'Volume One', readKey: 'volume-one' }]]);
    const onContinue = vi.fn();
    const john = { type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: 3, ts: 5, aside: true };
    renderHome({ history: [{ ...john, chapterNum: 4 }, john, LETTER], onContinue });
    fireEvent.click(document.querySelector('.home-now'));
    expect(onContinue).toHaveBeenCalledWith(LETTER);
    cleanup();
    renderHome({ history: [john], onContinue });   // the page it was opened from is gone from the History
    expect(document.querySelector('.home-now').textContent).toContain('John 3');
    expect(continueEntry([john, { ...john, chapterNum: 2 }]), 'looks and nothing else: the newest').toBe(john);
  });

  // My Anger Runs Deep left Volume Seven (12-23): "Continue reading" led its last reader to "This letter is no longer available".
  it('passes over a letter the app has no more, and with nothing else read says where to begin', () => {
    setupGlobals();
    globalThis.COL_BY_INDEX_SC = new Map([['vot-one-index', { label: 'Volume One', readKey: 'volume-one' }]]);
    const gone = { type: 'letter', letterId: 'my-anger-runs-deep', letterTitle: 'My Anger Runs Deep', volumeScreen: 'vot-seven-index', ts: 9 };
    const onContinue = vi.fn();
    renderHome({ history: [gone, LETTER], onContinue });
    expect(document.querySelector('.home-now').textContent).toContain('Chosen by God');
    fireEvent.click(document.querySelector('.home-now'));
    expect(onContinue).toHaveBeenCalledWith(LETTER);
    cleanup();
    renderHome({ history: [gone], onContinue, onStartHere: vi.fn() });
    expect(document.querySelector('.home-now').textContent).toContain('Start here');
  });

  it('says what is left, from the read tracker\'s own record', () => {
    setupGlobals();
    globalThis.COL_BY_INDEX_SC = new Map([['vot-one-index', { label: 'Volume One', readKey: 'volume-one' }]]);
    globalThis.READ_VERSION_ID = 'v1';
    globalThis.readingMinutes = (words) => Math.round(words / 230);
    const records = { 'v1:volume-one:chosen-by-god': { b: 10, c: [0, 1, 2, 3], w: 600, tw: 1500, t: 1 } };
    globalThis.ReadingStatsStore = { getProgress: (k) => records[k] || null, measuredWpm: () => null };
    const { container } = renderHome({ history: [LETTER], onContinue: vi.fn() });
    expect(container.querySelector('.home-now .home-half-more').textContent).toBe('Volume One · Letter 1 · 4 min left');
    records['v1:volume-one:chosen-by-god'] = { b: 2, c: [0, 1], t: 1 };
    cleanup();
    expect(renderHome({ history: [LETTER], onContinue: vi.fn() }).container.querySelector('.home-now').textContent, 'all of it read: the letter after it').toContain('Honor Not the Day of the Dead');
  });

  it('a chapter read to its end goes on with the next one', () => {
    setupGlobals();
    const onContinue = vi.fn();
    const john = { type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: 15, ts: 5, done: true };
    renderHome({ history: [john, LETTER], onContinue });
    const card = document.querySelector('.home-now');
    expect(card.textContent).toContain('John 16');
    fireEvent.click(card);
    expect(onContinue).toHaveBeenCalledWith({ type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: 16, next: true });
    // Inside a place it stays in it: after Revelation comes a letter, which is not the Bible's to offer.
    const bible = (e) => e.type === 'chapter';
    expect(continueEntry([{ ...john, bookId: 'revelation', bookTitle: 'Revelation', chapterNum: 22 }], bible)).toMatchObject({ bookId: 'revelation', chapterNum: 22 });
  });

  /* 2026-12-27: finish a letter, leave the app on it and open it again, or follow a note under its last line and come Back:
     the visit that made said nothing of the end, and Continue offered the letter he had just read. */
  it('a page he has just read is not offered again when he only comes back to it; begun again, or read long ago, it is', () => {
    const visit = (chapterNum, more) => ({ type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum, ...more });
    const read = visit(15, { done: true }), back = visit(15), note = visit(1);
    const goesOnWith = (...visits) => continueEntry(visits).chapterNum;
    expect(goesOnWith(back, read), 'the app opened again on it').toBe(16);
    expect(goesOnWith(back, note, read), 'Back from a note').toBe(16);
    expect(goesOnWith(back, note, note, note, note, note, note, back, note, note, note, read), 'and from one after another').toBe(16);
    expect(goesOnWith(back, note, note, note, note, note, note, note, note, read), 'read some time ago, opened now').toBe(15);
    expect(goesOnWith(back, visit(16, { done: true }), read), 'the page after it is just read too').toBe(17);
    globalThis.READ_VERSION_ID = 'v1';
    globalThis.ReadingStatsStore = { getProgress: (k) => (k === 'v1:john:15' ? { b: 10, c: [0, 1], t: 1 } : null), measuredWpm: () => null };
    expect(goesOnWith(back, read), 'part way through it once more').toBe(15);
    expect(goesOnWith(read), 'what the tracker holds of it from before').toBe(16);
  });

  it('a page a link opened is over once it is read, however long he stayed on it: the page he left for it', () => {
    const visit = (bookId, chapterNum, more) => ({ type: 'chapter', bookId, bookTitle: bookId, chapterNum, ...more });
    const john = visit('john', 3), look = visit('mark', 1, { aside: true }), stayed = visit('mark', 1, { aside: false });
    const goesOnWith = (...visits) => { const e = continueEntry(visits); return e.bookId + ' ' + e.chapterNum; };
    expect(goesOnWith(stayed, look, john), 'not read to its end').toBe('mark 1');
    expect(goesOnWith({ ...stayed, done: true }, look, john)).toBe('john 3');
    expect(goesOnWith(stayed, { ...look, done: true }, john), 'marked as read first, stayed on after').toBe('john 3');
    expect(goesOnWith(look, { ...stayed, done: true }, look, john), 'the app opened again on it').toBe('john 3');
    expect(goesOnWith(visit('mark', 2), { ...stayed, done: true }, look, john), 'a page turned from there').toBe('mark 2');
    expect(goesOnWith(visit('mark', 1, { done: true }), john), 'opened by himself').toBe('mark 2');
    const luke = visit('luke', 1, { aside: false, done: true });
    expect(goesOnWith(luke, { ...luke, aside: true }, stayed, look, john), 'a link in the page a link opened').toBe('mark 1');
    expect(goesOnWith({ ...stayed, done: true }, luke, { ...luke, aside: true }, stayed, look, john), 'and that one read as well').toBe('john 3');
    expect(goesOnWith({ ...stayed, done: true }, look), 'the page he left is not in the History').toBe('mark 2');
    const again = visit('mark', 1, { done: true });
    expect(goesOnWith(again, stayed, look, john), 'opened again by Continue, and read there').toBe('john 3');
    expect(goesOnWith(again, luke, { ...luke, aside: true }, stayed, look, john), 'with a look from it between').toBe('john 3');
    expect(goesOnWith(again, visit('acts', 1), stayed, look, john), 'picked by himself after another page').toBe('mark 2');
    expect(goesOnWith(again, look, john), 'picked by himself after a look').toBe('mark 2');
  });

  /* 2026-12-27: Undo took the mark away alone, and Continue still went on to the page after the one he had not read. */
  it('Undo on a page marked as read puts Continue back on it, also where the mark was made on an earlier visit', () => {
    HistoryStore._resetForTests({ forceLoaded: true });
    const open = () => HistoryStore.add({ type: 'chapter', bookId: 'jonah', bookTitle: 'Jonah', chapterNum: 1 });
    const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
    const goesOnWith = () => continueEntry(HistoryStore.list()).chapterNum;
    for (const again of [() => {}, open]) {
      open();
      act(() => result.current.markRead('jonah', 1));
      again();   // the app closed on it and opened again
      expect(goesOnWith()).toBe(2);
      act(() => result.current.unmarkRead('jonah', 1));
      expect(goesOnWith()).toBe(1);
    }
  });

  it('a study part just read goes on with the next one too, and stays while he is part way through it once more', () => {
    const part = (more) => ({ type: 'study-chapter', studyId: 'purity', studySlug: 'purity', studyTitle: 'Purity', studyChapterId: 'purity-ch1', ...more });
    expect(continueEntry([part(), part({ done: true })]).studyChapterId).toBe('purity-ch2');
    globalThis.ReadingStatsStore = { getProgress: (k) => (k === 'v1:bible-study-purity:purity-ch1' ? { b: 10, c: [0, 1], t: 1 } : null), measuredWpm: () => null };
    expect(continueEntry([part(), part({ done: true })]).studyChapterId).toBe('purity-ch1');
  });

  it('before any reading it says where to begin, which opens the first letter', () => {
    setupGlobals();
    const onStartHere = vi.fn();
    const { container } = renderHome({ history: [], onContinue: vi.fn(), onStartHere });
    expect(container.querySelector('.home-now').textContent).toBe('Start hereChosen by GodVolume One · Letter 1');
    fireEvent.click(container.querySelector('.home-now'));
    expect(onStartHere).toHaveBeenCalledTimes(1);
  });

  it('with History switched off there is no card', () => {
    setupGlobals();
    renderHome({ historyEnabled: false, history: [LETTER], onContinue: vi.fn(), onStartHere: vi.fn() });
    expect(document.querySelector('.home-now')).toBeNull();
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
  it('a running plan is the other half of the row, and opens the plan; a Bible plan never wakes the Volumes', async () => {
    await withPlan();
    const { container } = renderHome({ history: [LETTER], onContinue: vi.fn() });
    expect(container.querySelector('.home-now').textContent).toMatch(/^Continue readingChosen by God/);
    expect(container.querySelector('.home-now').textContent).not.toMatch(/Bible in a Year|Genesis/);
    const plan = container.querySelector('.home-plan');
    expect(plan.textContent).toMatch(/^Reading planGenesis 1-3Day 1 · The Bible · \d+ min$/);
    expect(plan.parentElement).toBe(container.querySelector('.home-now').parentElement);
    expect(cards().filter((c) => c.querySelector('.home-half')).length, 'one card to carry').toBe(1);
    expect(container.querySelector('.home-now').compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(plan);
    expect(openPlans).toHaveBeenCalledWith([{ v: 'plan', id: 'r1' }]);
    expect(window.__loadVotCorpus).not.toHaveBeenCalled();
  });

  it('with nothing else read the plan has the row alone: no Start here beside it', async () => {
    await withPlan();
    const { container } = renderHome({ history: [], onStartHere: vi.fn() });
    expect(doorNames()[4]).toBe('Genesis 1-3');
    expect(container.querySelectorAll('.home-half').length).toBe(1);
    expect(container.querySelector('.home-now')).toBeNull();
    expect(container.textContent).not.toContain('Start here');
    fireEvent.click(container.querySelector('.home-plan'));
    expect(openPlans).toHaveBeenCalledWith([{ v: 'plan', id: 'r1' }]);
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
    try {
      expect(continueLabel({ type: 'letter', letterTitle: 'Impasse', letterNum: 31, volumeScreen: 'wtlb-two-index' }))
        .toEqual({ title: 'Impasse', place: 'Words To Live By: Part Two · Entry 31' });
      expect(continueLabel({ type: 'letter', letterTitle: 'Regarding the Sabbath', letterNum: 63, volumeScreen: 'answers-home' }))
        .toEqual({ title: 'Regarding the Sabbath', place: 'Answers Only God Can Give' });
      expect(continueLabel({ type: 'letter', letterTitle: 'Chosen by God', letterNum: 1, volumeScreen: 'vot-one-index' }))
        .toEqual({ title: 'Chosen by God', place: 'Volume One · Letter 1' });
      expect(continueLabel({ type: 'study-chapter', studySlug: 'purity', studyTitle: 'Purity', chapterNum: 2, chapterTitle: 'The Narrow Gate' }))
        .toEqual({ title: 'The Narrow Gate', place: 'Purity · Part 2' });
      expect(continueLabel({ type: 'study-chapter', studySlug: 'purity', studyTitle: 'Purity', chapterNum: 2, chapterTitle: null }))
        .toEqual({ title: 'Part 2', place: 'Purity' });
      expect(continueLabel({ type: 'study-chapter', studyId: 'more-than-a-man', studyChapterId: 'more-than-a-man-ch5', studyTitle: 'YAHUSHUA More Than a Man: YahuShua Is The Fulfillment of All Messianic Prophecy', chapterNum: 5, chapterTitle: 'Section Five: The Characteristics of YahuShua The Messiah' }))
        .toEqual({ title: 'The Characteristics of YahuShua The Messiah', place: 'YAHUSHUA More Than a Man · Section Five' });
    } finally {
      delete globalThis.COL_BY_INDEX_SC;
    }
  });

});
