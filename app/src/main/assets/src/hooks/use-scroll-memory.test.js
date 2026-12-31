/* useScrollMemory tests — exact-position capture across navigation.
   ─────────────────────────────────────────────────────────────────
   The scroll-memory contract: every screen restores EXACTLY where the
   user left it. The silent-failure mode this file guards:

     The steady-state capture is a 120 ms idle-debounced scroll listener.
     Nothing used to flush at NAVIGATION time, so leaving a screen within
     the debounce window (tap "next letter" mid-momentum-scroll, or right
     after stopping) lost the final position — the pending timeout fired
     AFTER scrollKeyRef had moved to the new screen, so the old screen's
     saved position stayed at the last COMPLETED capture (drifts either
     direction depending on the un-captured scrolling).

   The fix under test: a live per-scroll-event position stash
   (liveScrollRef — ref write, no re-render) committed for the OLD key by
   the restore layout effect at nav time, before the new screen restores.

   Harness notes: the hook reads the bare lexical global __scrollEl and
   (for letter screens) COL_BY_LETTER_SC — both seeded on globalThis here.
   jsdom dispatches real 'scroll' Events; el dims are defineProperty'd
   (jsdom has no layout). updateActiveTab mutates a shared tab object
   (identity-stable across rerenders per the hook's HARD INVARIANT).
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useScrollMemory, SCROLL_DISK_MS, SCROLL_RUN_DISK_MS } from './use-scroll-memory.js';
import { usePersistedState } from './use-persisted-state.js';
import { StateStore } from '../stores/state-store.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { lendPlace } from '../utils/scroll-place.js';
import { landingMade } from '../utils/scroll-key.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_LETTER_SC() { return /** @type {any} */ (globalThis).COL_BY_LETTER_SC; } }; });

/** @type {any} */ let el;
/** @type {any} */ let tab;
/** @type {any} */ let tab2;
/** @type {any[]} */ let tabsArr;
let activeIdxForUpdater = 0;

// Identity-stable across rerenders (HARD INVARIANT: flushScrollToActiveTab
// is useCallback([updateActiveTab])). Mirrors useTabs' updateActiveTab:
// applies the patch to the tab the harness considers active.
const updateActiveTab = (patchOrFn) => {
  const t = tabsArr[activeIdxForUpdater];
  const patch = typeof patchOrFn === 'function' ? patchOrFn(t) : patchOrFn;
  Object.assign(t, patch);
};

function makeScrollEl() {
  const e = document.createElement('div');
  Object.defineProperty(e, 'scrollHeight', { value: 2000, configurable: true });
  Object.defineProperty(e, 'clientHeight', { value: 600, configurable: true });
  document.body.appendChild(e);   // in the document, as the app's is: the hook listens at the document (hooks-3)
  return e;
}

/** Scroll the container to y and fire the real scroll event. */
function scrollTo(y) {
  el.scrollTop = y;
  el.dispatchEvent(new Event('scroll'));
}

/** A scroll the reader's finger drives: the touch, then the scroll (lw-engine-1c tells it from autoscroll's). */
function fingerScroll(y) {
  el.dispatchEvent(new Event('touchstart'));
  scrollTo(y);
}

/** Fire the mount/nav restore's one-frame rAF re-apply (fake timers defer
    it past our simulated scrolls; in a real browser it lands ~16 ms after
    the nav, before any human scroll). Call before scrolling whenever the
    test later advances timers. */
/** heart-3: a scroll pause no longer writes tab state, so a test that reads what a settled scroll recorded commits
    it the way the app does when the reader leaves: the page goes hidden (call inside act). */
function hidePage() {
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
}

function settleRestoreRaf() {
  act(() => { vi.advanceTimersByTime(20); });
}

const baseProps = (over = {}) => ({
  screen: 'test-letter', bookId: null, chapterNum: null,
  letterId: 'alpha', studyId: null, studyChapterId: null,
  activeTab: tab, activeTabIdx: 0, updateActiveTab,
  surpriseAnchor: null,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers();
  el = makeScrollEl();
  /** @type {any} */ (globalThis).__scrollEl = el;
  // Letter screens resolve their key prefix through COL_BY_LETTER_SC.
  /** @type {any} */ (globalThis).COL_BY_LETTER_SC = new Map([['test-letter', { kind: 'letter' }]]);
  tab = { scrollPositions: {} };
  tab2 = { scrollPositions: {} };
  tabsArr = [tab, tab2];
  activeIdxForUpdater = 0;
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
  delete (/** @type {any} */ (globalThis).__scrollEl);
  delete (/** @type {any} */ (globalThis).COL_BY_LETTER_SC);
});

describe('useScrollMemory — steady-state debounced capture', () => {
  it('a settled scroll is committed when the page hides (heart-3: the pause itself writes no state)', () => {
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(900); vi.advanceTimersByTime(150); hidePage(); });
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 900 });
  });
});

describe('heart-3: a scroll pause renders nothing; the place is committed when it is read or must survive', () => {
  it('three scroll pauses make no tab-state write; the nav away makes one, with the exact place', () => {
    const spy = vi.fn(updateActiveTab);
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ updateActiveTab: spy }) });
    settleRestoreRaf();
    spy.mockClear();
    for (const y of [400, 800, 1200]) act(() => { scrollTo(y); vi.advanceTimersByTime(150); });
    expect(spy).not.toHaveBeenCalled();                  // pre-fix: 3 (each one an App render)
    rerender(baseProps({ updateActiveTab: spy, letterId: 'beta' }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 1200 });
  });

  it('hiding the page folds the live record into the persisted union; pagehide asks for the session record', () => {
    const flush = vi.fn();
    /** @type {any} */ (window).__flushPersistState = flush;
    try {
      renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
      settleRestoreRaf();
      act(() => { scrollTo(900); vi.advanceTimersByTime(150); hidePage(); });
      expect(flush).toHaveBeenCalledTimes(1);
      const [patch, opts] = flush.mock.calls[0];
      expect(opts).toBeUndefined();                      // hidden is not leaving (usePersistedState contract 8)
      const out = patch({ activeTabIdx: 1, tabs: [{ scrollPositions: {} }, { scrollPositions: { x: 1 } }] });
      expect(out.tabs[1].scrollPositions['letter-alpha']).toMatchObject({ y: 900 });
      expect(out.tabs[0].scrollPositions['letter-alpha']).toBeUndefined();
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      expect(flush).toHaveBeenCalledTimes(2);
      expect(flush.mock.calls[1][1]).toEqual({ reload: true });
    } finally {
      delete (/** @type {any} */ (window).__flushPersistState);
    }
  });

  it('a tab switch that skipped goTabs commits the unsaved place into the tab being LEFT', () => {
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const left = tab;
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ setTabs }) });
    settleRestoreRaf();
    act(() => { scrollTo(700); vi.advanceTimersByTime(150); });
    activeIdxForUpdater = 1;
    rerender(baseProps({ setTabs, letterId: 'delta', activeTab: tab2, activeTabIdx: 1 }));   // the Undo toast's Reopen
    expect(setTabs).toHaveBeenCalledTimes(1);
    const now = tabsArr.find((t) => t !== tab2);
    expect(now).not.toBe(left);                           // a new object for the left tab
    expect(now.scrollPositions['letter-alpha']).toMatchObject({ y: 700 });
    expect(tab2.scrollPositions['letter-alpha']).toBeUndefined();
  });

  it('a tab switch after goTabs flushed writes nothing more, and a closed tab takes nothing', () => {
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const { result, rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ setTabs }) });
    settleRestoreRaf();
    act(() => { scrollTo(700); result.current.flushScrollToActiveTab(); });   // goTabs
    activeIdxForUpdater = 1;
    rerender(baseProps({ setTabs, letterId: 'delta', activeTab: tab2, activeTabIdx: 1 }));
    expect(setTabs).not.toHaveBeenCalled();
    act(() => { scrollTo(300); });                                            // dirty on tab2 ...
    tabsArr = [tab];                                                          // ... which is then closed
    activeIdxForUpdater = 0;
    rerender(baseProps({ setTabs, letterId: 'alpha', activeTab: tab, activeTabIdx: 0 }));
    expect(setTabs).toHaveBeenCalledTimes(1);
    expect(tabsArr).toEqual([tab]);
    expect(tab.scrollPositions['letter-delta']).toBeUndefined();
  });
});

describe('heart-3 review: the place reaches the disk between commit points, and Undo into the same index', () => {
  /* The real usePersistedState beside the hook, over real React tab state: what reaches StateStore.set. */
  function useHarness() {
    const [tabs, setTabs] = React.useState(() => [{ letterId: 'alpha', scrollPositions: {} }]);
    const idx = 0;
    const update = React.useCallback((/** @type {any} */ p) => setTabs((prev) => prev.map((t, i) => (i !== idx ? t : { ...t, ...(typeof p === 'function' ? p(t) : p) }))), []);
    const renders = React.useRef(0);
    renders.current++;
    usePersistedState({ tabs, activeTabIdx: idx, theme: 'dark', lastReadChapters: {}, lastReadLetterMap: {}, activeReadKey: null, settings: {}, readItems: {} });
    useScrollMemory({ ...baseProps(), letterId: tabs[idx].letterId, activeTab: tabs[idx], activeTabIdx: idx, updateActiveTab: update, setTabs, tabs });
    return { tabs, renders };
  }
  /** @type {any} */ let setSpy;
  beforeEach(() => {
    setSpy = vi.spyOn(StateStore, 'set').mockImplementation(() => {});
    vi.spyOn(StateStore, 'getState').mockReturnValue('loaded');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete (/** @type {any} */ (window).__flushPersistState);
    delete (/** @type {any} */ (window).__freezePersistState);
  });
  const lastWritten = () => setSpy.mock.calls[setSpy.mock.calls.length - 1][0].tabs[0].scrollPositions['letter-alpha'];

  it('reading with no hide: the place is on disk within SCROLL_DISK_MS, and no pause renders', () => {
    const { result } = renderHook(() => useHarness());
    settleRestoreRaf();
    act(() => { vi.advanceTimersByTime(1000); });
    const renders = result.current.renders.current;
    act(() => { fingerScroll(900); vi.advanceTimersByTime(150); });
    act(() => { fingerScroll(1300); vi.advanceTimersByTime(150); });
    expect(result.current.renders.current).toBe(renders);                // no React commit for a pause
    expect(result.current.tabs[0].scrollPositions['letter-alpha']).toBeUndefined();
    act(() => { vi.advanceTimersByTime(SCROLL_DISK_MS); });
    expect(lastWritten()).toMatchObject({ y: 1300 });                    // pre-review: nothing reached the store
    expect(result.current.renders.current).toBe(renders);                // a disk write, still no render
  });

  it('two throttled writes while reading on: the disk follows the reader, not the first place', () => {
    renderHook(() => useHarness());
    settleRestoreRaf();
    act(() => { vi.advanceTimersByTime(1000); });
    act(() => { fingerScroll(900); vi.advanceTimersByTime(150); });
    act(() => { vi.advanceTimersByTime(SCROLL_DISK_MS); });
    expect(lastWritten()).toMatchObject({ y: 900 });
    act(() => { fingerScroll(1300); vi.advanceTimersByTime(150); });
    act(() => { vi.advanceTimersByTime(SCROLL_DISK_MS); });
    expect(lastWritten()).toMatchObject({ y: 1300 });                    // pre-fix: still 900
  });

  it('autoscroll (events every 50 ms, never a pause): the moving place still reaches the disk (lw-check-1)', () => {
    const { result } = renderHook(() => useHarness());
    settleRestoreRaf();
    act(() => { vi.advanceTimersByTime(1000); });
    const renders = result.current.renders.current;
    const before = setSpy.mock.calls.length;
    let y = 400;
    // A scroll event every 50 ms with no finger: the 120 ms settle never fires.
    const run = (/** @type {number} */ ms) => { for (let t = 0; t < ms; t += 50) act(() => { scrollTo(y += 10); vi.advanceTimersByTime(50); }); };
    run(SCROLL_RUN_DISK_MS + 500);
    expect(setSpy.mock.calls.length).toBe(before + 1);                   // pre-fix: no write at all
    const written = lastWritten().y;
    expect(written).toBeGreaterThan(400);
    expect(written).toBeLessThanOrEqual(y);
    expect(result.current.renders.current).toBe(renders);                // a disk write, still no render
  });

  it('a run with no finger writes every SCROLL_RUN_DISK_MS, not every SCROLL_DISK_MS (lw-engine-1c)', () => {
    renderHook(() => useHarness());
    settleRestoreRaf();
    act(() => { vi.advanceTimersByTime(1000); });
    const before = setSpy.mock.calls.length;
    let y = 400;
    const run = (/** @type {number} */ ms) => { for (let t = 0; t < ms; t += 50) act(() => { scrollTo(y += 10); vi.advanceTimersByTime(50); }); };
    run(SCROLL_DISK_MS * 3);
    expect(setSpy.mock.calls.length).toBe(before);                       // a 3 s cadence would have written 3 times
    run(2 * SCROLL_RUN_DISK_MS - SCROLL_DISK_MS * 3 + 500);
    expect(setSpy.mock.calls.length).toBe(before + 2);
  });

  it('a finger during a run brings the write back to SCROLL_DISK_MS (lw-engine-1c)', () => {
    renderHook(() => useHarness());
    settleRestoreRaf();
    act(() => { vi.advanceTimersByTime(1000); });
    const before = setSpy.mock.calls.length;
    for (let t = 0; t < 1000; t += 50) act(() => { scrollTo(400 + t); vi.advanceTimersByTime(50); });
    act(() => { fingerScroll(1700); vi.advanceTimersByTime(150); });
    act(() => { vi.advanceTimersByTime(SCROLL_DISK_MS); });
    expect(setSpy.mock.calls.length).toBe(before + 1);                   // not 15 s later
    expect(lastWritten()).toMatchObject({ y: 1700 });
  });

  it('a hover (pointermove, no button) is not a finger (lw-engine-1c)', () => {
    renderHook(() => useHarness());
    settleRestoreRaf();
    act(() => { vi.advanceTimersByTime(1000); });
    const before = setSpy.mock.calls.length;
    const hover = new Event('pointermove'); Object.defineProperty(hover, 'buttons', { value: 0 });
    act(() => { el.dispatchEvent(hover); scrollTo(900); vi.advanceTimersByTime(150); });
    act(() => { vi.advanceTimersByTime(SCROLL_DISK_MS); });
    expect(setSpy.mock.calls.length).toBe(before);
  });

  it('hiding the page: the place is in the union StateStore gets', () => {
    renderHook(() => useHarness());
    settleRestoreRaf();
    act(() => { scrollTo(700); });
    act(() => { hidePage(); });
    expect(lastWritten()).toMatchObject({ y: 700 });
  });

  it('Undo reopening a closed tab into the SAME index files the shown tab\'s place into the shown tab', () => {
    const A = { letterId: 'zeta', scrollPositions: {} };
    const X = { letterId: 'alpha', scrollPositions: {} };
    const B = { letterId: 'beta', scrollPositions: {} };
    tabsArr = [A, X, B];
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const props = (/** @type {any} */ t, /** @type {any[]} */ all) => baseProps({ setTabs, tabs: all, activeTab: t, activeTabIdx: 1, letterId: t.letterId });
    activeIdxForUpdater = 1;
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: props(X, tabsArr) });
    settleRestoreRaf();
    tabsArr = [A, B];                                  // X closed: B slides into index 1 and shows
    rerender(props(B, tabsArr));
    act(() => { scrollTo(700); vi.advanceTimersByTime(150); });   // read B
    tabsArr = [A, X, B];                               // Undo: X back at index 1, the index does not change
    rerender(props(X, tabsArr));
    const b = tabsArr.find((t) => t.letterId === 'beta');
    const x = tabsArr.find((t) => t.letterId === 'alpha');
    expect(b.scrollPositions['letter-beta']).toMatchObject({ y: 700 });   // pre-review: B {}
    expect(x.scrollPositions['letter-beta']).toBeUndefined();             // pre-review: X held B's place
    expect(X.scrollPositions['letter-beta']).toBeUndefined();
  });

  it('closing the shown tab files its unsaved place nowhere, not into the tab that slides in', () => {
    const A = { letterId: 'zeta', scrollPositions: {} };
    const X = { letterId: 'alpha', scrollPositions: {} };
    const B = { letterId: 'beta', scrollPositions: {} };
    tabsArr = [A, X, B];
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const props = (/** @type {any} */ t, /** @type {any[]} */ all) => baseProps({ setTabs, tabs: all, activeTab: t, activeTabIdx: 1, letterId: t.letterId });
    activeIdxForUpdater = 1;
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: props(X, tabsArr) });
    settleRestoreRaf();
    act(() => { scrollTo(500); });
    tabsArr = [A, B];
    rerender(props(B, tabsArr));
    expect(B.scrollPositions['letter-alpha']).toBeUndefined();
    expect(tabsArr.every((t) => !t.scrollPositions['letter-alpha'])).toBe(true);
  });

  it('the closed tab itself takes the place it stands at, so Undo opens it there (it came back where it was before)', () => {
    const X = { id: 'x', letterId: 'alpha', scrollPositions: { 'letter-alpha': { y: 1768 } } };
    const spare = { id: 's', letterId: 'zeta', scrollPositions: {} };
    tabsArr = [X];
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const props = (/** @type {any} */ t, /** @type {any[]} */ all) => baseProps({ setTabs, tabs: all, activeTab: t, activeTabIdx: 0, letterId: t.letterId });
    activeIdxForUpdater = 0;
    const { rerender, result } = renderHook((p) => useScrollMemory(p), { initialProps: props(X, tabsArr) });
    settleRestoreRaf();
    expect(result.current.withLivePlace(X), 'nothing scrolled since').toBe(X);
    act(() => { scrollTo(600); });
    const kept = result.current.withLivePlace(X);
    expect(kept.scrollPositions['letter-alpha']).toMatchObject({ y: 600 });
    expect(result.current.withLivePlace(spare), 'not the tab on screen').toBe(spare);
    tabsArr = [spare];                                 // the last tab closed: a Home in its place
    rerender(props(spare, tabsArr));
    settleRestoreRaf();
    tabsArr = [kept];                                  // Undo: it takes that Home's place
    rerender(props(kept, tabsArr));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(600);
    expect(tabsArr[0].scrollPositions['letter-zeta'], 'a switch: the Home\'s place is not filed into it').toBeUndefined();
  });

  it('a tab a search opened and he read on in, closed and put back, opens where he had read to, not at the verse', () => {
    const X = { id: 'x', screen: 'test-letter', letterId: 'alpha', scrollPositions: {}, surpriseAnchor: { type: 'section', letterId: 'alpha', verses: [105] } };
    tabsArr = [X];
    activeIdxForUpdater = 0;
    const { result } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ setTabs: vi.fn(), tabs: tabsArr, activeTab: X, activeTabIdx: 0, letterId: 'alpha' }) });
    settleRestoreRaf();
    expect(result.current.withLivePlace(X), 'nothing read yet').toBe(X);
    act(() => { scrollTo(600); });
    const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60000);   // long after the glide to the verse
    try { expect(result.current.withLivePlace(X).surpriseAnchor).toMatchObject({ landed: true }); } finally { later.mockRestore(); }
  });

  it('a page scrolled by the tour, then forgotten: the tab put back gains no place from it', () => {
    const X = { id: 'x', letterId: 'alpha', scrollPositions: { 'letter-beta': { y: 900 } } };
    tabsArr = [X];
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const props = (/** @type {any} */ t) => baseProps({ setTabs, tabs: tabsArr, activeTab: t, activeTabIdx: 0, letterId: t.letterId });
    activeIdxForUpdater = 0;
    const { rerender, result } = renderHook((p) => useScrollMemory(p), { initialProps: props(X) });
    settleRestoreRaf();
    act(() => { scrollTo(273); });
    act(() => { result.current.forgetLivePlace(); });
    const back = { ...X, letterId: 'beta' };
    tabsArr = [back];
    rerender(props(back));
    settleRestoreRaf();
    expect(tabsArr[0].scrollPositions['letter-alpha'], 'the tour\'s scroll').toBeUndefined();
    expect(tabsArr[0].scrollPositions['letter-beta'], 'his own place').toMatchObject({ y: 900 });
    expect(el.scrollTop).toBe(900);
  });

  // lw-check-fix-11 (review 12-06 MED 1): the tests above use a different letter per tab, so the key changed with the
  // tab and the restore ran. Two tabs on the SAME letter keep the key and the index across a close: the restore has to
  // follow the tab itself, or the tab that slides in shows (and then writes over its own) the closed tab's place.
  it('closing the shown tab when the next one is on the same letter: the next tab opens at ITS place and keeps it', () => {
    const A = { letterId: 'zeta', scrollPositions: {} };
    const X = { letterId: 'alpha', scrollPositions: { 'letter-alpha': { y: 200 } } };
    const B = { letterId: 'alpha', scrollPositions: { 'letter-alpha': { y: 900 } } };
    tabsArr = [A, X, B];
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const props = (/** @type {any} */ t, /** @type {any[]} */ all) => baseProps({ setTabs, tabs: all, activeTab: t, activeTabIdx: 1, letterId: t.letterId });
    activeIdxForUpdater = 1;
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: props(X, tabsArr) });
    settleRestoreRaf();
    expect(el.scrollTop).toBe(200);
    tabsArr = [A, B];                                  // X closed from the overview: B slides into index 1
    rerender(props(B, tabsArr));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(900);                    // pre-fix: 200, X's place
    act(() => { hidePage(); });                        // the next disk write
    expect(B.scrollPositions['letter-alpha']).toMatchObject({ y: 900 });   // pre-fix: X's 200 over B's own
  });

  it.each(['its card', 'closing the other'])('two tabs on the same letter, this one never scrolled, come to by %s: it stays at its top, also after another page', (how) => {
    const A = { letterId: 'alpha', screen: 'letter', scrollPositions: {} };
    const B = { letterId: 'alpha', screen: 'letter', scrollPositions: {} };
    tabsArr = [A, B];
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const show = (/** @type {number} */ i, /** @type {any} */ over = {}) => { activeIdxForUpdater = i; return { ...baseProps({ setTabs, tabs: tabsArr, activeTab: tabsArr[i], activeTabIdx: i, letterId: 'alpha', ...over }) }; };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: show(0) });
    settleRestoreRaf();
    act(() => { scrollTo(700); vi.advanceTimersByTime(200); });
    rerender(show(1)); settleRestoreRaf();
    expect(tabsArr[0].scrollPositions['letter-alpha']).toMatchObject({ y: 700 });
    const on = how === 'its card' ? 1 : 0;
    if (!on) { tabsArr = [{ ...tabsArr[1], placesLeft: { 'letter-alpha': { y: 700, at: Date.now() } } }]; rerender(show(on)); settleRestoreRaf(); }
    expect(el.scrollTop).toBe(0);
    rerender(show(on, { screen: 'search', letterId: null })); settleRestoreRaf();
    rerender(show(on)); settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
  });

  it('Undo reopening a closed tab on the same letter into the same index: it opens at its own place', () => {
    const A = { letterId: 'zeta', scrollPositions: {} };
    const X = { letterId: 'alpha', scrollPositions: { 'letter-alpha': { y: 200 } } };
    const B = { letterId: 'alpha', scrollPositions: { 'letter-alpha': { y: 900 } } };
    tabsArr = [A, B];
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const props = (/** @type {any} */ t, /** @type {any[]} */ all) => baseProps({ setTabs, tabs: all, activeTab: t, activeTabIdx: 1, letterId: t.letterId });
    activeIdxForUpdater = 1;
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: props(B, tabsArr) });
    settleRestoreRaf();
    expect(el.scrollTop).toBe(900);
    tabsArr = [A, X, B];                               // Undo: X back at index 1
    rerender(props(X, tabsArr));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(200);                    // pre-fix: 900, B's place
    act(() => { hidePage(); });
    expect(X.scrollPositions['letter-alpha']).toMatchObject({ y: 200 });
    expect(B.scrollPositions['letter-alpha']).toMatchObject({ y: 900 });
  });

  it('a scroll saved into the shown tab (a new tab object, no switch) does not run the restore again', () => {
    const X = { letterId: 'alpha', scrollPositions: { 'letter-alpha': { y: 200 } } };
    tabsArr = [X];
    const setTabs = vi.fn((fn) => { tabsArr = fn(tabsArr); });
    const props = (/** @type {any} */ t, /** @type {any[]} */ all) => baseProps({ setTabs, tabs: all, activeTab: t, activeTabIdx: 0, letterId: t.letterId });
    activeIdxForUpdater = 0;
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: props(X, tabsArr) });
    settleRestoreRaf();
    act(() => { scrollTo(650); vi.advanceTimersByTime(150); });
    const X2 = { ...X, scrollPositions: { 'letter-alpha': { y: 400 } } };   // a stale record arrives in a new object
    tabsArr = [X2];
    rerender(props(X2, tabsArr));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(650);                    // the reader's place, not yanked to the record
  });

  it('the shown tab moved in the row (an earlier one closed, a drag, a pin) stays where the reader is', () => {
    const A = { id: 'a', letterId: 'zeta', scrollPositions: {} };
    const X = { id: 'x', letterId: 'alpha', scrollPositions: { 'letter-alpha': { y: 200 } } };
    const props = (/** @type {any[]} */ all) => baseProps({ setTabs: vi.fn(), tabs: all, activeTab: X, activeTabIdx: all.indexOf(X), letterId: X.letterId });
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: props([A, X]) });
    settleRestoreRaf();
    act(() => { scrollTo(650); vi.advanceTimersByTime(150); });
    rerender(props([X]));                              // A closed from the overview: X is first now
    settleRestoreRaf();
    expect(el.scrollTop).toBe(650);                    // pre-fix: 200, where he was the last time the place was saved
    rerender(props([A, X]));                           // Undo
    settleRestoreRaf();
    expect(el.scrollTop).toBe(650);
  });

});

describe('hooks-3: no poll for the scroll container', () => {
  it('a container that mounts after the hook is heard from its first scroll, with no timer run', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    const fresh = makeScrollEl();
    /** @type {any} */ (globalThis).__scrollEl = fresh;   // a new screen's ScreenLayout ref
    el = fresh;
    act(() => { scrollTo(700); });                      // scrolled inside the old 300 ms poll gap
    rerender(baseProps({ letterId: 'beta' }));          // and left at once
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 700 });
  });
  it('scrolls of other scrollers (a sheet, a list) are not the screen position', () => {
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    const other = makeScrollEl();
    other.scrollTop = 1200;
    act(() => { other.dispatchEvent(new Event('scroll')); vi.advanceTimersByTime(150); });
    expect(tab.scrollPositions['letter-alpha']).toBeUndefined();
  });
  it('sets no interval', () => {
    const spy = vi.spyOn(globalThis, 'setInterval');
    const { unmount } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    expect(spy).not.toHaveBeenCalled();
    unmount();
    spy.mockRestore();
  });
});

describe('useScrollMemory — exact capture at navigation (the next-letter drift bug)', () => {
  it('commits the EXACT last-scrolled position when navigating inside the debounce window', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });

    // Settle once at 900 so a STALE capture exists (the pre-fix value).
    settleRestoreRaf();
    act(() => { scrollTo(900); vi.advanceTimersByTime(150); });
    // Keep scrolling to 1500, then navigate BEFORE the 120 ms debounce fires —
    // the tap-next-mid-scroll race.
    act(() => { scrollTo(1500); });
    rerender(baseProps({ letterId: 'beta' }));

    // The position must be the exact 1500 the user left, not the stale 900.
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 1500 });
  });

  it('round-trips next-letter-then-back to the exact pixel', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });

    act(() => { scrollTo(1500); });          // reading alpha at 1500, still settling
    rerender(baseProps({ letterId: 'beta' })); // tap "next letter"
    expect(el.scrollTop).toBe(0);             // beta: no saved position → top

    act(() => { scrollTo(333); });            // glance at beta
    rerender(baseProps({ letterId: 'alpha' })); // back to alpha

    expect(el.scrollTop).toBe(1500);          // EXACTLY as left
    expect(tab.scrollPositions['letter-beta']).toMatchObject({ y: 333 });

    // The orphaned pending debounce + restore rAF must not corrupt either key.
    act(() => { vi.advanceTimersByTime(300); });
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 1500 });
    expect(tab.scrollPositions['letter-beta']).toMatchObject({ y: 333 });
  });

  it('does not write a stale stash under a screen the user never scrolled', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });

    act(() => { scrollTo(1500); });
    rerender(baseProps({ letterId: 'beta' }));  // alpha committed via stash
    // No scroll on beta (jsdom's programmatic restore fires no scroll event,
    // so the stash still says letter-alpha). Navigate again:
    rerender(baseProps({ letterId: 'gamma' }));

    // beta was never scrolled — alpha's stashed 1500 must NOT leak onto it.
    expect(tab.scrollPositions['letter-beta']).toBeUndefined();
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 1500 });
  });

  it('skips the nav-time commit on a tab SWITCH (tab paths flush explicitly)', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });

    act(() => { scrollTo(700); });             // pending, un-captured
    activeIdxForUpdater = 1;                   // harness: tab 2 becomes active
    rerender(baseProps({ letterId: 'delta', activeTab: tab2, activeTabIdx: 1 }));

    // The old tab's position must not be written into the NEW tab.
    expect(tab2.scrollPositions['letter-alpha']).toBeUndefined();
  });
});

describe('useScrollMemory — restore', () => {
  it('restores a saved position synchronously on nav-key change', () => {
    tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(1234);
  });

  it('scrolls to top when no position is saved', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(800); vi.advanceTimersByTime(150); });
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(0);
  });

  it('supports the legacy plain-number saved shape', () => {
    tab.scrollPositions['letter-beta'] = 555;
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(555);
  });

  it('lifts content-visibility (body.scroll-restoring) across one PAINTED frame on a non-top restore', () => {
    tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf(); // clear the mount-time rAF first
    rerender(baseProps({ letterId: 'beta' }));
    // Synchronously during the restore: real-geometry force is ON.
    expect(document.body.classList.contains('scroll-restoring')).toBe(true);
    // Still held after the FIRST frame — the force must survive a painted
    // frame so contain-intrinsic-size:auto memoizes the real sizes.
    settleRestoreRaf();
    expect(document.body.classList.contains('scroll-restoring')).toBe(true);
    // Released on the second frame.
    settleRestoreRaf();
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
    expect(el.scrollTop).toBe(1234);
  });

  it('retries the restore until lazy content renders tall enough (cold-boot race)', () => {
    // Cold boot: the saved position exists but the chapter content hasn't
    // rendered yet (lazy corpus still loading), so the container is too short
    // and `scrollTop = target` clamps to ~0. The effect must keep re-applying
    // until the page is tall enough — otherwise the chapter reopens at the top.
    tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5 };
    // Start SHORT (content not rendered): maxScroll = 700 - 600 = 100 < 1234.
    Object.defineProperty(el, 'scrollHeight', { value: 700, configurable: true });
    // jsdom doesn't clamp scrollTop to the scrollable range — emulate the
    // browser clamp so the "clamped while short" assertion is meaningful.
    let _top = 0;
    Object.defineProperty(el, 'scrollTop', {
      configurable: true,
      get() { return _top; },
      set(v) { _top = Math.min(v, Math.max(0, el.scrollHeight - el.clientHeight)); },
    });
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    // Content not rendered → clamped short, force still held, retry pending.
    expect(el.scrollTop).toBeLessThan(1234);
    expect(document.body.classList.contains('scroll-restoring')).toBe(true);
    act(() => { vi.advanceTimersByTime(100); }); // several frames, still short
    expect(el.scrollTop).toBeLessThan(1234);
    // Lazy corpus renders → the container becomes tall enough.
    Object.defineProperty(el, 'scrollHeight', { value: 2000, configurable: true });
    act(() => { vi.advanceTimersByTime(200); }); // a retry frame now lands it
    expect(el.scrollTop).toBe(1234);             // EXACTLY the saved position
    expect(document.body.classList.contains('scroll-restoring')).toBe(false); // force released
  });

  it('a page shorter now than the place is deep moves under his finger at once', () => {
    let _top = 0;
    Object.defineProperty(el, 'scrollTop', { configurable: true, get() { return _top; }, set(v) { _top = Math.min(v, Math.max(0, el.scrollHeight - el.clientHeight)); } });
    tab.scrollPositions['letter-beta'] = { y: 1460, pct: 1, anchorKey: null, anchorOff: 0 };   // the page ends at 1400
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(1400);
    act(() => { el.dispatchEvent(new Event('touchmove', { bubbles: true })); scrollTo(1300); vi.advanceTimersByTime(200); });
    expect(el.scrollTop).toBe(1300);
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
  });

  it('a finger on a page whose words are not drawn yet does not lose the place', () => {
    tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5, anchorKey: 'beta:9', anchorOff: 0 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    act(() => { el.dispatchEvent(new Event('touchmove', { bubbles: true })); vi.advanceTimersByTime(100); });
    expect(document.body.classList.contains('scroll-restoring')).toBe(true);   // still looking for it
    expect(el.scrollTop).toBe(1234);
  });

  it('retries the restore until the scroll container mounts (cold-boot: __scrollEl null)', () => {
    // The real cold-boot failure: the restore runs while the lazy-corpus loading
    // view is up, so the chapter's scroll container (__scrollEl) hasn't mounted
    // yet. The saved position IS known — the effect must keep retrying until the
    // container appears, not give up (Hebrews reopened at the top otherwise).
    tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5 };
    /** @type {any} */ (globalThis).__scrollEl = null; // container not mounted yet
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    // No container → can't restore yet, but the force is held and a retry pends.
    expect(document.body.classList.contains('scroll-restoring')).toBe(true);
    act(() => { vi.advanceTimersByTime(100); }); // frames pass, still no container
    // The chapter mounts → its ScreenLayout ref sets __scrollEl (tall enough).
    /** @type {any} */ (globalThis).__scrollEl = el;
    act(() => { vi.advanceTimersByTime(100); });
    expect(el.scrollTop).toBe(1234);            // retry lands it once the container appears
    expect(document.body.classList.contains('scroll-restoring')).toBe(false); // released
  });

  describe('a link lands on the page while its old place is still being put back (Safari draws its first frames late)', () => {
    /** @type {any} */ let resized, watched;
    beforeEach(() => {
      watched = 0;
      globalThis.ResizeObserver = /** @type {any} */ (class { constructor(cb) { resized = () => { if (watched) cb(); }; } observe() { watched++; } disconnect() { watched = 0; } });
      el.appendChild(document.createElement('div'));   // what the hold watches
    });
    afterEach(() => { delete (/** @type {any} */ (globalThis)).ResizeObserver; });
    /** The landing: announced on the column, then the scroll (utils/landing-mark.js). */
    const landAt = (/** @type {number} */ y, on = el) => { on.dispatchEvent(new Event('vot:landing')); el.scrollTop = y; };
    const reopen = () => {
      tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5 };
      const { rerender, unmount } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
      settleRestoreRaf();
      rerender(baseProps({ letterId: 'beta' }));
      return unmount;
    };

    it('the page stays where the link landed, and the restore still lets go of it', () => {
      reopen();
      expect(el.scrollTop).toBe(1234);
      landAt(300);   // before the frame that puts the place back once more
      settleRestoreRaf(); settleRestoreRaf();
      expect(el.scrollTop).toBe(300);
      expect(document.body.classList.contains('scroll-restoring')).toBe(false);
      expect([watched, el.style.overflowAnchor], 'nothing holds it there').toEqual([0, '']);
    });

    it('and once the place is held, the landing ends the hold, also one where the page already stands', () => {
      reopen();
      settleRestoreRaf(); settleRestoreRaf();
      expect([watched, el.style.overflowAnchor]).toEqual([1, 'none']);
      landAt(1234);
      expect([watched, el.style.overflowAnchor]).toEqual([0, '']);
      el.scrollTop = 1230;   // the text above it drawn anew
      resized();
      expect(el.scrollTop).toBe(1230);
    });

    it('it listens for as long as the page is there', () => {
      const add = vi.spyOn(document, 'addEventListener'), remove = vi.spyOn(document, 'removeEventListener');
      const of = (/** @type {any} */ spy) => spy.mock.calls.filter((/** @type {any[]} */ c) => c[0] === 'vot:landing').map((/** @type {any[]} */ c) => c[1]);
      const unmount = reopen();
      settleRestoreRaf();
      expect(of(add)).toHaveLength(1);
      expect(of(remove)).toHaveLength(0);
      unmount();
      expect(of(remove)).toEqual(of(add));
      add.mockRestore(); remove.mockRestore();
    });

    it('also while the restore still waits for the page to be tall enough', () => {
      Object.defineProperty(el, 'scrollHeight', { value: 700, configurable: true });
      reopen();
      settleRestoreRaf();
      Object.defineProperty(el, 'scrollHeight', { value: 2000, configurable: true });
      landAt(300);
      act(() => { vi.advanceTimersByTime(200); });
      expect(el.scrollTop).toBe(300);
      expect(document.body.classList.contains('scroll-restoring')).toBe(false);
    });

    it('a landing in another column (a page beside, a sheet) leaves his place alone', () => {
      reopen();
      const beside = makeScrollEl();
      el.scrollTop = 0;   // the content swapped under it
      beside.dispatchEvent(new Event('vot:landing'));
      settleRestoreRaf(); settleRestoreRaf();
      expect(el.scrollTop).toBe(1234);
    });
  });

  it('does not force real geometry for a to-top restore (no saved position)', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
  });

  it('clears the restore force on cleanup when a rapid re-nav cancels the rAF', () => {
    tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5 };
    const { rerender, unmount } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(document.body.classList.contains('scroll-restoring')).toBe(true);
    unmount(); // cleanup path — must not strand the body class
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
  });
});

describe('useScrollMemory — content anchor (reflow-proof restore)', () => {
  // jsdom has no layout engine, so getBoundingClientRect / elementFromPoint are
  // stubbed. Rects are made SCROLL-AWARE (top shifts with el.scrollTop) so the
  // content-coordinate math behaves like a real browser.
  function stubContainerRect(top = 0) {
    Object.defineProperty(el, 'getBoundingClientRect', {
      configurable: true,
      value: () => /** @type {any} */ ({ top, left: 0, width: 400, height: 600, bottom: top + 600, right: 400 }),
    });
  }
  function addAnchor(key, contentY) {
    const a = document.createElement('div');
    a.setAttribute('data-hl-key', key);
    el.appendChild(a);
    // Sits at content-Y `contentY`: its viewport top = contentY - scrollTop.
    a.getBoundingClientRect = () => /** @type {any} */ ({ top: contentY - el.scrollTop, left: 0, width: 400, height: 40, bottom: contentY - el.scrollTop + 40, right: 400 });
    return a;
  }

  // 2026-12-27, Chrome on a computer: the app opened again on a letter left in the middle with the wheel turning lost the
  // place in 16 of 29 openings. The move came between the words being drawn and the frame that would have put them there.
  it.each([['named by its words', { anchorKey: 'v', anchorOff: 10 }], ['kept by its depth alone', { anchorKey: null, anchorOff: 0 }]])('a hand already moving when the page is drawn does not lose a place %s', (_how, by) => {
    stubContainerRect(0);
    let top = 0, room = 0;   // nothing drawn yet: nothing to scroll
    Object.defineProperty(el, 'scrollTop', { configurable: true, get: () => top, set(v) { top = Math.min(v, room); } });
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => el.clientHeight + room });
    tab.scrollPositions['letter-beta'] = { y: 510, pct: 0.3, ...by };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    const move = () => { el.dispatchEvent(new Event('wheel', { bubbles: true })); };
    act(() => { move(); vi.advanceTimersByTime(100); });
    expect(el.scrollTop).toBe(0);
    act(() => { room = 1400; addAnchor('v', 500); move(); vi.advanceTimersByTime(100); });
    expect(el.scrollTop).toBe(510);
    act(() => { move(); scrollTo(570); vi.advanceTimersByTime(300); });   // and from there it is his
    expect(el.scrollTop).toBe(570);
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
  });

  /* 12-31: Home's Continue tapped as the app opened, on a slow line: the restore gave up a second and a half into
     "Loading…", and the letter opened at its top. The page may also say it could not load, and be asked again. */
  it('a page whose words come late is put at its place as they come, however long "Loading…" or its Try again stood', async () => {
    stubContainerRect(0);
    tab.scrollPositions['letter-beta'] = { y: 900, pct: 0.3, anchorKey: 'v', anchorOff: 10 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    const says = document.createElement('div');
    says.className = 'route-fallback sc-sheet-loading';
    el.appendChild(says);
    rerender(baseProps({ letterId: 'beta' }));
    act(() => { vi.advanceTimersByTime(4000); });
    says.className = 'route-fallback';
    act(() => { vi.advanceTimersByTime(20000); });
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);   // nothing holds the page meanwhile
    says.remove();
    addAnchor('v', 500);
    await act(async () => {});
    expect(el.scrollTop).toBe(510);   // before anything is painted
    act(() => { vi.advanceTimersByTime(100); });
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
  });

  it('the app put away while the page still says "Loading…" keeps the place he had in it', () => {
    stubContainerRect(0);
    tab.scrollPositions['letter-alpha'] = { y: 900, pct: 0.3, anchorKey: 'v', anchorOff: 10 };
    const says = document.createElement('div');
    says.className = 'sc-sheet-loading';
    el.appendChild(says);
    const { unmount } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    act(() => { vi.advanceTimersByTime(4000); hidePage(); });
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 900, anchorKey: 'v', anchorOff: 10 });
    unmount();
  });

  it('restores to the content ANCHOR, not the drifted pixel y, when the element is present', () => {
    stubContainerRect(0);
    addAnchor('v', 500);
    // Saved: a drifted pixel y (9999) but a precise anchor 10px into verse "v".
    tab.scrollPositions['letter-beta'] = { y: 9999, pct: 1, anchorKey: 'v', anchorOff: 10 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(510); // anchorContentTop(500) + anchorOff(10) — ignores y=9999
  });

  it('adapts when the anchor has REFLOWED to a new position (the whole point)', () => {
    stubContainerRect(0);
    addAnchor('v', 800); // same verse now sits lower (e.g. larger font above it)
    tab.scrollPositions['letter-beta'] = { y: 500, pct: 0.3, anchorKey: 'v', anchorOff: 10 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(810); // follows the verse to 800 (+10), NOT the stale 500
  });

  it('falls back to the saved pixel y when the anchor element is absent', () => {
    tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5, anchorKey: 'gone', anchorOff: 0 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(1234); // pixel fallback applied immediately
    act(() => { vi.advanceTimersByTime(2000); }); // past the retry deadline
    expect(document.body.classList.contains('scroll-restoring')).toBe(false); // force released
  });

  it('captures the topmost visible verse via binary search (skips notes/sticky chrome)', () => {
    stubContainerRect(0); // container top 0, height 600
    addAnchor('v1', 0);      // scrolled above the viewport
    addAnchor('v2', 1000);   // the upcoming verse (a tall study note fills 40..1000)
    addAnchor('v3', 2000);
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    // Viewport top at content-Y 970 — v1 is fully above; v2 starts 30px below.
    act(() => { scrollTo(970); vi.advanceTimersByTime(150); hidePage(); }); // scroll → debounced flush
    const saved = tab.scrollPositions['letter-alpha'];
    expect(saved.anchorKey).toBe('v2');     // nearest verse, not the note at the exact top
    expect(saved.anchorOff).toBe(-30);      // v2 starts 30px below the viewport top
  });

  /* The phone turned on its side. Safari 27 keeps the place itself as the lines fall anew, and its scroll comes BEFORE the
     resize: taken for the reader's own, it moved him from the sixth paragraph of a letter to the first (12-23). */
  describe('the phone turned on its side', () => {
    /** @type {any} */ let verse;
    const wide = (/** @type {number} */ w) => Object.defineProperty(document.documentElement, 'clientWidth', { value: w, configurable: true });
    beforeEach(() => {
      wide(390); stubContainerRect(0);
      verse = addAnchor('v6', 0); verse.at = 1970;
      const above = /** @type {any} */ (addAnchor('v5', 0)); el.insertBefore(above, verse);
      above.getBoundingClientRect = () => ({ top: 100 - el.scrollTop, left: 0, width: 390, height: 400, bottom: 500 - el.scrollTop, right: 390 });
      verse.getBoundingClientRect = () => ({ top: verse.at - el.scrollTop, left: 0, width: 390, height: 900, bottom: verse.at + 900 - el.scrollTop, right: 390 });
      renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
      settleRestoreRaf();
      act(() => { scrollTo(2000); vi.advanceTimersByTime(150); });
    });
    afterEach(() => { delete (/** @type {any} */ (document.documentElement)).clientWidth; });

    it('the page stays at its words, whether the browser scrolled first or not', () => {
      act(() => { wide(844); verse.at = 1300; scrollTo(1330); window.dispatchEvent(new Event('resize')); });
      expect(el.scrollTop).toBe(1330);
    });
    it('nor is the place read anew between the turn and its resize', () => {
      act(() => { scrollTo(2010); wide(844); verse.at = 1300; vi.advanceTimersByTime(150); window.dispatchEvent(new Event('resize')); });
      expect(el.scrollTop).toBe(1340);
    });
    it('and turned back it is where it was', () => {
      act(() => { wide(844); verse.at = 1300; scrollTo(1330); window.dispatchEvent(new Event('resize')); });
      act(() => { wide(390); verse.at = 1970; scrollTo(1980); window.dispatchEvent(new Event('resize')); vi.advanceTimersByTime(150); hidePage(); });
      expect(el.scrollTop).toBe(2000);
      expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 2000, anchorKey: 'v6', anchorOff: 30 });
    });
  });

  /* A verse's sheet moves the page to keep the verse above it, and back when it closes. Killed, reloaded or left with the
     sheet still up, he came back to the moved line (12-24). */
  describe('a page a sheet has moved', () => {
    const HIS = { y: 2000, anchorKey: 'v6', anchorOff: 30 };
    beforeEach(() => {
      stubContainerRect(0);
      const verse = addAnchor('v6', 0);
      verse.getBoundingClientRect = () => /** @type {any} */ ({ top: 1970 - el.scrollTop, left: 0, width: 390, height: 900, bottom: 2870 - el.scrollTop, right: 390 });
      renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
      settleRestoreRaf();
      act(() => { scrollTo(2000); vi.advanceTimersByTime(150); lendPlace(el, 2300); scrollTo(2100); });
    });
    const kept = () => { act(() => hidePage()); return tab.scrollPositions['letter-alpha']; };

    it('keeps the line he had, on the way and once it is there', () => {
      expect(kept()).toMatchObject(HIS);
      act(() => { scrollTo(2300); vi.advanceTimersByTime(1500); });
      expect(kept()).toMatchObject(HIS);
    });
    it('a second verse chosen under the same sheet keeps the first line', () => {
      act(() => { scrollTo(2300); vi.advanceTimersByTime(1500); lendPlace(el, 2450); scrollTo(2450); vi.advanceTimersByTime(1500); });
      expect(kept()).toMatchObject(HIS);
    });
    it('and is his own again once he scrolls, even while it was still on its way', () => {
      act(() => { scrollTo(2150); vi.advanceTimersByTime(1500); });
      expect(kept()).toMatchObject({ y: 2150, anchorOff: 180 });
      act(() => { lendPlace(el, 2300); scrollTo(2300); vi.advanceTimersByTime(1500); scrollTo(2400); vi.advanceTimersByTime(150); });
      expect(kept()).toMatchObject({ y: 2400, anchorOff: 430 });
    });
    it('or when the page stays there for the voice', () => {
      act(() => { scrollTo(2300); vi.advanceTimersByTime(1500); lendPlace(el); });
      expect(kept()).toMatchObject({ y: 2300, anchorOff: 330 });
    });
  });

  it('keeps a list by its row (data-place), as a page of text by its verse', () => {
    stubContainerRect(0);
    for (const [name, y] of /** @type {[string, number][]} */ ([['best|0', 0], ['v7|3', 900]])) {
      const row = addAnchor('x', y);
      row.removeAttribute('data-hl-key');
      row.setAttribute('data-place', name);
    }
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(912); vi.advanceTimersByTime(150); hidePage(); });
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 912, anchorKey: 'v7|3', anchorOff: 12 });
  });

  it('goes by the next row when the one at the top shares its name with another (two songs of one title)', () => {
    stubContainerRect(0);
    for (const [name, y] of /** @type {[string, number][]} */ ([['Duty', 0], ['Mercy', 100], ['Duty', 900], ['Sabbath Peace', 960]])) {
      const row = addAnchor('x', y);
      row.removeAttribute('data-hl-key');
      row.setAttribute('data-place', name);
    }
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(912); vi.advanceTimersByTime(150); hidePage(); });
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 912, anchorKey: 'Sabbath Peace', anchorOff: -48 });
  });

  /* What a screen draws late (Progress counts the letters read, a list lays its chips out twice) moved the place: he came
     back to Progress at 304 instead of 893, and to Words To Live By 84 px further on at every reload (12-22). */
  describe('the place is held while the page is still being drawn', () => {
    /** @type {any} */ let resized, watched;
    beforeEach(() => {
      watched = 0;
      globalThis.ResizeObserver = /** @type {any} */ (class { constructor(cb) { resized = () => { if (watched) cb(); }; } observe() { watched++; } disconnect() { watched = 0; } });
    });
    afterEach(() => { delete (/** @type {any} */ (globalThis)).ResizeObserver; });
    /** A list whose row sits at `y` now, on a page `height` high. */
    const draw = (row, y, height) => {
      row.at = y;
      Object.defineProperty(el, 'scrollHeight', { value: height, configurable: true });
    };
    const land = () => {
      stubContainerRect(0);
      const row = /** @type {any} */ (addAnchor('x', 0));
      row.removeAttribute('data-hl-key'); row.setAttribute('data-place', '25|Mature Faith');
      row.getBoundingClientRect = () => ({ top: row.at - el.scrollTop, left: 0, width: 400, height: 40, bottom: row.at - el.scrollTop + 40, right: 400 });
      draw(row, 916, 2000);
      tab.scrollPositions['letter-beta'] = { y: 1000, pct: 0.5, anchorKey: '25|Mature Faith', anchorOff: 0, anchorH: 40 };
      const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
      settleRestoreRaf();
      rerender(baseProps({ letterId: 'beta' }));
      settleRestoreRaf(); settleRestoreRaf();
      expect(el.scrollTop).toBe(916);
      return row;
    };

    it('what comes in above him does not move his row', () => {
      const row = land();
      draw(row, 1000, 2084);
      resized();
      expect(el.scrollTop).toBe(1000);
    });

    it('nor do rows that change places, though nothing changes its size', async () => {
      const row = land();
      const other = addAnchor('y', 0);
      row.at = 400;
      el.insertBefore(row, other);
      await act(async () => {});
      expect(el.scrollTop).toBe(400);
      document.dispatchEvent(new Event('touchstart'));
      row.at = 700;
      el.appendChild(row);
      await act(async () => {});
      expect(el.scrollTop, 'his hand is on it').toBe(400);
    });

    it('the browser does not move the page meanwhile, and does again once his hand is on it', () => {
      land();
      expect(el.style.overflowAnchor).toBe('none');
      document.dispatchEvent(new Event('touchstart'));
      expect(el.style.overflowAnchor).toBe('');
    });

    it('his hand on the page ends it', () => {
      const row = land();
      document.dispatchEvent(new Event('touchstart'));
      draw(row, 1000, 2084);
      resized();
      expect(el.scrollTop).toBe(916);
    });

    it('so does a landing that took the page elsewhere', () => {
      const row = land();
      el.scrollTop = 300;
      draw(row, 1000, 2084);
      resized();
      expect(el.scrollTop).toBe(300);
    });
  });

  it('a list drawn without the row he left at (it was deleted) goes to the pixel, and lets go of the page', () => {
    stubContainerRect(0);
    const row = addAnchor('x', 300);
    row.removeAttribute('data-hl-key'); row.setAttribute('data-place', 'Prayer');
    tab.scrollPositions['letter-beta'] = { y: 700, pct: 0.5, anchorKey: 'Steadfast', anchorOff: 0, anchorH: 40 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    act(() => { vi.advanceTimersByTime(400); });
    expect(el.scrollTop).toBe(700);
    el.scrollTop = 900;
    act(() => { vi.advanceTimersByTime(400); });
    expect(el.scrollTop).toBe(900);
  });

  /* s04.4: the anchor query ran on every scroll event. It runs on a screen's first scroll and when a scroll settles;
     between, the carried anchor moves with the scroll, so a nav mid-scroll still commits the exact place. */
  it('measures the anchor once per scroll, not per event, and a nav mid-scroll still commits the exact place', () => {
    stubContainerRect(0);
    addAnchor('v1', 0);
    addAnchor('v2', 1000);
    addAnchor('v3', 2000);
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    const real = el.querySelectorAll.bind(el);
    let queries = 0;
    el.querySelectorAll = (sel) => { if (sel.startsWith('[data-hl-key]')) queries++; return real(sel); };
    act(() => { for (let y = 900; y <= 990; y += 10) scrollTo(y); });
    expect(queries).toBe(1);                       // the first event measures; nine more carry it
    act(() => { vi.advanceTimersByTime(150); });   // settles: measured afresh, saved
    expect(queries).toBe(2);
    expect(tab.scrollPositions['letter-alpha']).toBeUndefined();   // heart-3: the settle measures into the stash, writes no tab state
    act(() => { scrollTo(995); scrollTo(1000); });  // a new scroll, then the nav before it settles
    expect(queries).toBe(2);
    rerender(baseProps({ letterId: 'beta' }));
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 1000, anchorKey: 'v2', anchorOff: 0 });
  });

  /* restore-anchor-top-of-letter-1 (2026-09-11). A record captured at the TOP of a letter
     still carries an anchor: the FIRST paragraph, with a large NEGATIVE offset that bakes
     in everything above it (hero, meta). The header's height at boot is not its height
     at capture (the title's web font swaps in; a pill row mounts), and anchorTop(boot) +
     anchorOff(saved) then lands the reader that difference DOWN a page they left at the
     top — 99 px in a Verifier rehearsal arm. Above the first content element the pixel y
     describes the place exactly; the anchor is for positions INSIDE the content. */
  it('a record saved at the TOP (first paragraph, negative offset) comes back at 0 when the header is taller at boot', () => {
    stubContainerRect(0);
    addAnchor('p1', 699);   // the first paragraph sits 99 px lower than when the record was saved
    tab.scrollPositions['letter-beta'] = { y: 0, pct: 0, anchorKey: 'p1', anchorOff: -600 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(0);   // pre-fix: 699 - 600 = 99
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);   // and the one-frame re-apply agrees
  });

  it('a record saved a little way into the header keeps its pixel y, not the anchor arithmetic', () => {
    stubContainerRect(0);
    addAnchor('p1', 699);
    tab.scrollPositions['letter-beta'] = { y: 60, pct: 0, anchorKey: 'p1', anchorOff: -540 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(60);   // pre-fix: 699 - 540 = 159
  });

  it('control: a negative offset on a LATER element is a gap between paragraphs — the anchor still wins', () => {
    // Green before and after: it bounds the fix. A rule of "any negative offset → pixel y"
    // would restore the stale 1988 here instead of following the reflowed paragraph.
    stubContainerRect(0);
    addAnchor('p1', 100);
    addAnchor('p5', 2300);   // reflowed: it sat at 2000 when the record was saved
    tab.scrollPositions['letter-beta'] = { y: 1988, pct: 0.9, anchorKey: 'p5', anchorOff: -12 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(2288);
  });

  // sweep mw13: paragraphs inside a COLLAPSED prophecy card (display:none) have an
  // all-zero rect, which the binary search read as 'above the viewport' and so
  // converged on the first paragraph after the card, far below the reader.
  function addHidden(key) {
    const a = document.createElement('div');
    a.setAttribute('data-hl-key', key);
    el.appendChild(a);
    a.getBoundingClientRect = () => /** @type {any} */ ({ top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 });
    return a;
  }

  it('capture skips paragraphs of a collapsed card and keeps the verse the reader is on', () => {
    stubContainerRect(0);
    for (let i = 0; i < 10; i++) addAnchor('v' + i, i * 100);
    for (let i = 10; i < 20; i++) addHidden('v' + i);
    for (let i = 20; i < 30; i++) addAnchor('v' + i, 1000 + (i - 20) * 100);
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(520); vi.advanceTimersByTime(150); hidePage(); });
    const saved = tab.scrollPositions['letter-alpha'];
    expect(saved.anchorKey).toBe('v5');   // pre-fix: v20, the paragraph after the card
    expect(saved.anchorOff).toBe(20);
  });

  it('capture past the last laid-out paragraph goes by that one, never by the hidden ones below it', () => {
    stubContainerRect(0);
    addAnchor('v0', 0);
    addHidden('v1');
    addHidden('v2');
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(300); vi.advanceTimersByTime(150); hidePage(); });
    // 40 px tall at the top: 300 px down is past its end, with the rest of the page still to come.
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 300, anchorKey: 'v0', anchorOff: 300, anchorH: 40, anchorTail: el.scrollHeight - 40 });
  });

  it('a place past the text waits for the page to be long enough, and lands at the same share of it', () => {
    stubContainerRect(0);
    addAnchor('v0', 0);                               // the text ends at 40; it ended at 40 when the place was saved too
    const tall = Object.getOwnPropertyDescriptor(el, 'scrollHeight');
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 640 });
    tab.scrollPositions['letter-beta'] = { y: 900, pct: 1, anchorKey: 'v0', anchorOff: 900, anchorH: 40, anchorTail: 1500 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    act(() => { vi.advanceTimersByTime(100); });
    expect(document.body.classList.contains('scroll-restoring')).toBe(true);   // the footnotes are not drawn yet
    if (tall) Object.defineProperty(el, 'scrollHeight', tall); else Object.defineProperty(el, 'scrollHeight', { configurable: true, value: 1540 });
    act(() => { vi.advanceTimersByTime(100); });
    expect(el.scrollTop).toBe(900);
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
  });

  describe('the phone turned on its side', () => {
    afterEach(() => { delete /** @type {any} */ (document.documentElement).clientWidth; });
    /** The verses at `step` px each, and the window at `width`. */
    function layOut(width, step) {
      Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: width });
      [...el.children].forEach((a, i) => { a.getBoundingClientRect = () => /** @type {any} */ ({ top: i * step - el.scrollTop, left: 0, width, height: step, bottom: (i + 1) * step - el.scrollTop, right: width }); });
    }
    const turn = (width, step) => act(() => { layOut(width, step); window.dispatchEvent(new Event('resize')); el.dispatchEvent(new Event('scroll', { bubbles: true })); vi.advanceTimersByTime(150); });

    it('keeps the verse at the top, and turned back it is the exact place again', () => {
      stubContainerRect(0);
      for (let i = 0; i < 12; i++) addAnchor('v' + i, 0);
      layOut(400, 200);
      renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
      settleRestoreRaf();
      act(() => { scrollTo(1050); vi.advanceTimersByTime(150); });   // v5, a quarter of it gone
      turn(900, 90);
      expect(el.scrollTop).toBe(473);                                // v5 at 450, a quarter of 90 gone
      act(() => { hidePage(); });
      expect(tab.scrollPositions['letter-alpha']).toMatchObject({ anchorKey: 'v5', anchorOff: 50, anchorH: 200 });
      turn(400, 200);
      expect(el.scrollTop).toBe(1050);
    });

    it('a scroll since then is a place of its own', () => {
      stubContainerRect(0);
      for (let i = 0; i < 12; i++) addAnchor('v' + i, 0);
      layOut(400, 200);
      renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
      settleRestoreRaf();
      act(() => { scrollTo(1050); vi.advanceTimersByTime(150); });
      turn(900, 90);
      act(() => { scrollTo(720); vi.advanceTimersByTime(150); });    // v8's first line
      turn(400, 200);
      expect(el.scrollTop).toBe(1600);
    });

    it('a new height alone (the keyboard, the browser\'s bar) moves nothing', () => {
      stubContainerRect(0);
      for (let i = 0; i < 12; i++) addAnchor('v' + i, 0);
      layOut(400, 200);
      renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
      settleRestoreRaf();
      act(() => { scrollTo(1050); vi.advanceTimersByTime(150); });
      turn(400, 190);
      expect(el.scrollTop).toBe(1050);
    });
  });

  it('restore ignores an anchor that is hidden now (collapsed card) and uses the pixel y', () => {
    stubContainerRect(0);
    addAnchor('p1', 100);
    addHidden('p7');
    tab.scrollPositions['letter-beta'] = { y: 1500, pct: 0.5, anchorKey: 'p7', anchorOff: 12 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(1500);   // pre-fix: 0 - 0 + scrollTop + 12, a place the reader never was
  });

  it('a card collapsed above the first paragraph does not hide the top-of-page rule', () => {
    stubContainerRect(0);
    addHidden('c1');        // a collapsed prophecy card opens the chapter
    addAnchor('p1', 699);   // the first laid-out paragraph, 99 px lower than at capture
    tab.scrollPositions['letter-beta'] = { y: 0, pct: 0, anchorKey: 'p1', anchorOff: -600 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(0);
  });
});

describe('useScrollMemory — journal viewer/editor keys are PER-ENTRY', () => {
  // The bare screen-name key made every journal entry share ONE scroll slot:
  // opening entry B force-restored entry A's offset (a nonsense position the
  // restore loop then re-applied against the user's finger — the Android
  // "scroll keeps jerking me back" report, 2026-07-14).
  it('saves under journal-viewer-<entryId>, not one shared journal-viewer slot', () => {
    renderHook((p) => useScrollMemory(p), {
      initialProps: baseProps({ screen: 'journal-viewer', letterId: null, journalEntryId: 'e1' }),
    });
    settleRestoreRaf();
    act(() => { scrollTo(700); vi.advanceTimersByTime(150); hidePage(); });
    expect(tab.scrollPositions['journal-viewer-e1']).toMatchObject({ y: 700 });
    expect(tab.scrollPositions['journal-viewer']).toBeUndefined();
  });

  it('entry→entry nav restores EACH entry to its own offset (re-fires on journalEntryId)', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), {
      initialProps: baseProps({ screen: 'journal-viewer', letterId: null, journalEntryId: 'e1' }),
    });
    settleRestoreRaf();
    act(() => { scrollTo(700); vi.advanceTimersByTime(150); });

    // Open a DIFFERENT entry (screen unchanged — only the entry id moves).
    rerender(baseProps({ screen: 'journal-viewer', letterId: null, journalEntryId: 'e2' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0); // e2 was never scrolled — starts at top, NOT e1's 700

    act(() => { scrollTo(300); vi.advanceTimersByTime(150); });
    rerender(baseProps({ screen: 'journal-viewer', letterId: null, journalEntryId: 'e1' }));
    settleRestoreRaf();
    act(() => { vi.advanceTimersByTime(100); });
    expect(el.scrollTop).toBe(700); // back on e1 → e1's own offset
    expect(tab.scrollPositions['journal-viewer-e2']).toMatchObject({ y: 300 });
  });

  it('the editor key is per-entry too', () => {
    renderHook((p) => useScrollMemory(p), {
      initialProps: baseProps({ screen: 'journal-editor', letterId: null, journalEntryId: 'e9' }),
    });
    settleRestoreRaf();
    act(() => { scrollTo(450); vi.advanceTimersByTime(150); hidePage(); });
    expect(tab.scrollPositions['journal-editor-e9']).toMatchObject({ y: 450 });
  });
});

describe('useScrollMemory — one journal entry, read and written', () => {
  const at = (screen, id) => baseProps({ screen, letterId: null, journalEntryId: id });
  it('Edit and Done keep the page where it stands, whatever place the other view held', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: at('journal-editor', 'e1') });
    settleRestoreRaf();
    act(() => { scrollTo(120); vi.advanceTimersByTime(150); });
    rerender(at('journal-viewer', 'e1'));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(120);
    act(() => { scrollTo(700); vi.advanceTimersByTime(150); });
    rerender(at('journal-editor', 'e1'));   // it was left at 120 when it was last written
    settleRestoreRaf();
    expect(el.scrollTop).toBe(700);
  });
  it('from the line he is at now, not the one the tab was told of last', () => {
    // As App draws it: the tab in hand is the one from before the turn, without the scrolling since.
    const drawn = (screen) => ({ ...at(screen, 'e1'), activeTab: { ...tab } });
    tab.scrollPositions = { 'journal-viewer-e1': { y: 40, pct: 0, anchorKey: null, anchorOff: 0 }, 'journal-editor-e1': { y: 990, pct: 0, anchorKey: null, anchorOff: 0 } };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: drawn('journal-viewer') });
    settleRestoreRaf();
    act(() => { scrollTo(500); vi.advanceTimersByTime(150); });
    rerender(drawn('journal-editor'));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(500);
    act(() => { scrollTo(300); vi.advanceTimersByTime(150); });
    rerender(drawn('journal-viewer'));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(300);
  });
  it('at once: the fields he writes in do not carry the name of the words he was at, and nothing looks for it', () => {
    const box = (/** @type {any} */ e, /** @type {() => number} */ top, /** @type {number} */ height) => Object.defineProperty(e, 'getBoundingClientRect', { configurable: true, value: () => ({ top: top(), left: 0, width: 400, height, bottom: top() + height, right: 400 }) });
    const p1 = document.createElement('p'); p1.setAttribute('data-hl-key', 'journal:e1:b'); el.appendChild(p1);
    box(el, () => 0, 600); box(p1, () => 80 - el.scrollTop, 1900);
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: at('journal-viewer', 'e1') });
    settleRestoreRaf();
    act(() => { scrollTo(500); vi.advanceTimersByTime(150); });
    p1.remove();
    rerender(at('journal-editor', 'e1'));
    act(() => { vi.advanceTimersByTime(100); });
    expect(el.scrollTop).toBe(500);
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
  });
  it('at once too where he has not moved since the app was opened again', () => {
    tab.scrollPositions = { 'journal-viewer-e1': { y: 500, pct: 0, anchorKey: 'journal:e1:b', anchorOff: 420 } };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: { ...at('journal-viewer', 'e1') } });
    settleRestoreRaf();
    act(() => { vi.advanceTimersByTime(3000); });
    rerender(at('journal-editor', 'e1'));
    act(() => { vi.advanceTimersByTime(100); });
    expect(el.scrollTop).toBe(500);
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
  });
  it('...at its beginning too: Done does not go to where it was once written', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: at('journal-editor', 'e1') });
    settleRestoreRaf();
    act(() => { scrollTo(1200); vi.advanceTimersByTime(150); });
    const turn = (/** @type {string} */ screen, id = 'e1') => { rerender({ ...at(screen, id), activeTab: { ...tab } }); settleRestoreRaf(); return el.scrollTop; };
    turn('journal-viewer');
    act(() => { scrollTo(0); vi.advanceTimersByTime(150); });
    expect([turn('journal-editor'), turn('journal-viewer'), turn('journal-editor')]).toEqual([0, 0, 0]);
    // and an entry that was never scrolled where it is read
    tab.scrollPositions = { 'journal-editor-e3': { y: 900 } };
    expect(['journal-viewer', 'journal-editor', 'journal-viewer'].map((s) => turn(s, 'e3'))).toEqual([0, 0, 0]);
  });
  it('another entry still opens at its own place', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: at('journal-viewer', 'e1') });
    settleRestoreRaf();
    act(() => { scrollTo(700); vi.advanceTimersByTime(150); });
    rerender(at('journal-editor', 'e2'));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
  });
});

describe('useScrollMemory — index screens key per book / study / genre (sweep v119)', () => {
  // The bare screen name made every book's chapter grid share ONE slot: Psalms'
  // 150-chapter grid left scrolled down restored its offset onto Genesis's grid.
  // Same for each study's index and each genre's book list.
  const idx = (over) => baseProps({ letterId: null, ...over });

  it('a book chapter grid opens at the top after another book was scrolled, and each book keeps its own place', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), {
      initialProps: idx({ screen: 'bible-idx', bookId: 'psalms' }),
    });
    settleRestoreRaf();
    act(() => { scrollTo(900); vi.advanceTimersByTime(150); });

    rerender(idx({ screen: 'scriptures-home', bookId: 'psalms' }));
    settleRestoreRaf();
    rerender(idx({ screen: 'bible-idx', bookId: 'genesis' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0); // Genesis was never scrolled, NOT Psalms' 900

    act(() => { scrollTo(200); vi.advanceTimersByTime(150); });
    rerender(idx({ screen: 'bible-idx', bookId: 'psalms' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(900);
    expect(tab.scrollPositions['bible-idx-psalms']).toMatchObject({ y: 900 });
    expect(tab.scrollPositions['bible-idx-genesis']).toMatchObject({ y: 200 });
    expect(tab.scrollPositions['bible-idx']).toBeUndefined();
  });

  it('a list of the reader’s own opens at the top from the Library, and where it was on the way back from a passage', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: idx({ screen: 'highlights-index' }) });
    settleRestoreRaf();
    act(() => { scrollTo(700); vi.advanceTimersByTime(150); });
    rerender(baseProps({ screen: 'v2-letter', letterId: 'the-wide-path' }));
    settleRestoreRaf();
    rerender(idx({ screen: 'highlights-index' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(700);

    rerender(idx({ screen: 'library' }));
    settleRestoreRaf();
    rerender(idx({ screen: 'highlights-index' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0); // the newest is in sight
  });

  it('Settings opens at its top, and where it was when he comes back to it', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: idx({ screen: 'settings' }) });
    settleRestoreRaf();
    act(() => { scrollTo(300); vi.advanceTimersByTime(150); });
    tab.views = { settings: { open: [], find: '' } };   // About is on its way back there
    rerender(idx({ screen: 'about' }));
    settleRestoreRaf();
    rerender(idx({ screen: 'settings' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(300);

    tab.views = {};   // he left it for Home
    rerender(idx({ screen: 'home' }));
    settleRestoreRaf();
    rerender(idx({ screen: 'settings' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
  });

  it('Home by the Read tab or a Home button opens at its top, and Back to it still finds the place', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: idx({ screen: 'library' }) });
    rerender(idx({ screen: 'home' }));
    settleRestoreRaf();
    act(() => { scrollTo(230); vi.advanceTimersByTime(150); });
    rerender(idx({ screen: 'scriptures-home' }));
    settleRestoreRaf();
    rerender(idx({ screen: 'home' }));                 // Back
    settleRestoreRaf();
    expect(el.scrollTop).toBe(230);

    rerender(idx({ screen: 'library' }));
    settleRestoreRaf();
    navHandoff.set('openAtTop', 'home');               // the Read tab, a Home button
    rerender(idx({ screen: 'home' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
    rerender(idx({ screen: 'scriptures-home' }));      // on from the top without a scroll
    settleRestoreRaf();
    rerender(idx({ screen: 'home' }));                 // and Back: the top it was left at, not the 230 before it
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
  });

  describe('a page read to its end', () => {
    // One paragraph 100 down, the end of the text 1500 down, the cards after it: the last line comes in sight at 900.
    beforeEach(() => {
      const at = (/** @type {number} */ y, /** @type {number} */ h) => () => ({ top: y - el.scrollTop, bottom: y + h - el.scrollTop, left: 0, right: 300, width: 300, height: h });
      el.innerHTML = '<p data-hl-key="v"></p><div class="reading-end"></div>';
      el.firstChild.getBoundingClientRect = at(100, 1400);
      el.lastChild.getBoundingClientRect = at(1500, 0);
      el.getBoundingClientRect = () => ({ top: 0, bottom: 600, left: 0, right: 300, width: 300, height: 600 });
    });
    const place = (/** @type {number} */ y) => ({ y, pct: 0.5, anchorKey: 'v', anchorOff: y - 100, anchorH: 1400 });
    const john = { screen: 'bible-ch', bookId: 'john', chapterNum: 2 };
    const open = (/** @type {any} */ from, /** @type {number} */ y, /** @type {any} */ over = {}) => {
      tab.scrollPositions['john-2'] = place(y);
      const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: idx(from) });
      settleRestoreRaf();
      Object.assign(tab, over);
      rerender(idx(john));
      settleRestoreRaf();
      return rerender;
    };
    const grid = { screen: 'bible-idx', bookId: 'john' };

    it('opens at its top from its contents, and that is its place from then on', () => {
      const rerender = open(grid, 1200);
      expect(el.scrollTop).toBe(0);
      rerender(idx({ screen: 'settings' }));
      settleRestoreRaf();
      expect(tab.scrollPositions['john-2']).toMatchObject({ y: 0, anchorKey: null });
    });

    it('half read, it opens where he was', () => {
      open(grid, 700);
      expect(el.scrollTop).toBe(700);
    });

    it('a link in another page opens it at its top, and so does a result he taps', () => {
      open({ screen: 'test-letter', letterId: 'alpha' }, 1200, { fromLetterStack: [{ sourceScreen: 'test-letter' }] });
      expect(el.scrollTop).toBe(0);
      delete tab.fromLetterStack;
      open({ screen: 'search' }, 1200, { fromSearch: true, searchLanding: 'bible-ch:john:2' });
      expect(el.scrollTop).toBe(0);
    });

    it('Back, Continue reading and the History return to it just as he left it', () => {
      tab.fromLetterStack = [{ sourceScreen: 'bible-ch' }];
      open({ screen: 'studies-home' }, 1200, { fromLetterStack: [] });          // Back from the list its link opened
      expect(el.scrollTop).toBe(1200);
      // The rows of the History, and every Continue: Home's, a place's own, the button in the bar of a contents page.
      for (const sourceScreen of ['home', 'history', 'library', 'volumes-home', 'scriptures-home', 'studies-home', 'bible-idx', 'vot-one-index']) {
        tab.fromLetterStack = [];
        open({ screen: sourceScreen }, 1200, { fromLetterStack: [{ sourceScreen, silent: true, resume: true }] });
        expect(el.scrollTop, sourceScreen).toBe(1200);
      }
      delete tab.fromLetterStack;
      open({ screen: 'settings' }, 1200);
      expect(el.scrollTop).toBe(1200);
    });
  });

  it('a page opens where he was in it last, in whichever tab, one since closed too; Back goes by this tab', () => {
    const p = (/** @type {number} */ y, /** @type {number} */ at) => ({ y, pct: 0.3, anchorKey: null, anchorOff: 0, at });
    tab.scrollPositions = { 'letter-beta': p(100, 1) };
    tab.placesLeft = { 'letter-beta': p(500, 5) };
    tab2.scrollPositions = { 'letter-beta': p(900, 9), 'vot-index': p(300, 9) };
    const at = (/** @type {any} */ over) => ({ ...baseProps(over), tabs: [tab, tab2] });
    const { rerender } = renderHook((q) => useScrollMemory(q), { initialProps: at({ screen: 'history' }) });
    const go = (/** @type {any} */ over) => { rerender(at(over)); settleRestoreRaf(); return el.scrollTop; };
    expect(go({ letterId: 'beta' })).toBe(900);
    go({ screen: 'settings' });
    expect(tab.scrollPositions['letter-beta'], 'it is this tab\'s own from now on').toMatchObject({ y: 900 });
    expect(go({ screen: 'vot-index' }), 'a list is each tab\'s own').toBe(0);
    delete tab2.scrollPositions['letter-beta']; tab.scrollPositions['letter-beta'] = p(100, 1);
    expect(go({ letterId: 'beta' })).toBe(500);
    tab.fromLetterStack = [{ sourceScreen: 'test-letter' }];
    go({ letterId: 'gamma' });
    tab.scrollPositions['letter-beta'] = p(100, 1);
    tab.fromLetterStack = [];
    expect(go({ letterId: 'beta' }), 'Back').toBe(100);
  });

  it('each step of the way back knows where its page was left, one that a link further on opened again too', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    const go = (/** @type {string} */ letterId, /** @type {any[]} */ way) => {
      tab.fromLetterStack = way;
      rerender(baseProps({ letterId })); settleRestoreRaf();
      rerender(baseProps({ letterId }));   // the tab's new record drawn, as App does
      return el.scrollTop;
    };
    const from = (/** @type {string} */ id) => ({ sourceScreen: 'test-letter', sourceLetterId: id });
    const back = () => tab.fromLetterStack.slice(0, -1);
    scrollTo(1200);                                       // at the letter's end, its related topics
    go('beta', [from('alpha')]);
    scrollTo(300);
    go('alpha', [...tab.fromLetterStack, from('beta')]);  // the topic quotes the letter
    scrollTo(80);
    tab = tabsArr[0] = JSON.parse(JSON.stringify(tab));   // (kept with the tab, whatever a reload brings back)
    rerender(baseProps({ letterId: 'alpha' }));
    expect(go('beta', back())).toBe(300);
    expect(go('alpha', back())).toBe(1200);
    go('beta', [from('alpha')]);
    go('gamma', []);                                      // by another door: nothing is undone
    expect(go('alpha', [])).toBe(1200);
  });

  it('a result on the very page Search was opened from takes nothing: Back past the results finds the page where it was left', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    const go = (/** @type {any} */ over, /** @type {any} */ more) => { Object.assign(tab, more); rerender(baseProps(over)); settleRestoreRaf(); rerender(baseProps(over)); return el.scrollTop; };
    for (const [letterId, y] of /** @type {[string, number][]} */ ([['alpha', 1200], ['gamma', 0]])) {   // read on, and just opened
      go({ letterId }, {});
      if (y) scrollTo(y);
      go({ screen: 'search' }, { searchOrigin: { screen: 'test-letter', letterId } });
      for (const at of [300, 80]) {                         // two results, one after the other
        go({ letterId }, { fromSearch: true });
        scrollTo(at);
        go({ screen: 'search' }, { fromSearch: false });
      }
      expect(go({ letterId }, { searchOrigin: null }), letterId).toBe(y);
    }
  });

  it('a page left without a scroll keeps its place, marked as where he has just been', () => {
    tab.scrollPositions['letter-alpha'] = { y: 700, pct: 0.5, anchorKey: null, anchorOff: 0, at: 5 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 700, at: Date.now() });
  });

  it('a screen left with the keyboard up gives the next one its whole height before its place is put back', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: idx({ screen: 'search' }) });
    document.documentElement.style.setProperty('--kb-page', '294px');
    let height;
    Object.defineProperty(el, 'scrollTop', { configurable: true, get: () => 0, set: () => { height = document.documentElement.style.getPropertyValue('--kb-page'); } });
    rerender(idx({ screen: 'scriptures-home' }));
    expect(height).toBe('');
  });

  it('a Home button that led nowhere new leaves no mark on a later Back', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: idx({ screen: 'library' }) });
    rerender(idx({ screen: 'home' }));
    settleRestoreRaf();
    act(() => { scrollTo(230); vi.advanceTimersByTime(150); });
    navHandoff.set('openAtTop', 'home');               // already Home: nothing to open
    rerender(idx({ screen: 'scriptures-home' }));
    settleRestoreRaf();
    rerender(idx({ screen: 'home' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(230);
  });

  it('the app opened on Home opens at its top; opened on a page, at the place', () => {
    tab.scrollPositions = { home: { y: 230, pct: 0.2, anchorKey: null, anchorOff: 0 }, library: { y: 300, pct: 0.2, anchorKey: null, anchorOff: 0 } };
    const home = renderHook((p) => useScrollMemory(p), { initialProps: idx({ screen: 'home' }) });
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
    home.unmount();
    renderHook((p) => useScrollMemory(p), { initialProps: idx({ screen: 'library' }) });
    settleRestoreRaf();
    expect(el.scrollTop).toBe(300);
  });

  it('the Journal shows an entry just written, at the top, however far down the list "New entry" was tapped', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: idx({ screen: 'journal-home' }) });
    settleRestoreRaf();
    act(() => { scrollTo(700); vi.advanceTimersByTime(150); });
    rerender(idx({ screen: 'journal-viewer', journalEntryId: 'old' }));
    settleRestoreRaf();
    rerender(idx({ screen: 'journal-home' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(700);   // read one, and back where it was

    rerender(idx({ screen: 'journal-editor', journalEntryId: 'new' }));
    settleRestoreRaf();
    rerender(idx({ screen: 'journal-home' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
  });

  it('each study index keeps its own place', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), {
      initialProps: idx({ screen: 'bible-study-index', studyId: 'purity' }),
    });
    settleRestoreRaf();
    act(() => { scrollTo(650); vi.advanceTimersByTime(150); });

    rerender(idx({ screen: 'bible-study-index', studyId: 'faith' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
    expect(tab.scrollPositions['bible-study-index-purity']).toMatchObject({ y: 650 });
  });

  it('each genre page keeps its own place (genreId is threaded in)', () => {
    const { rerender } = renderHook((p) => useScrollMemory(p), {
      initialProps: idx({ screen: 'scripture-genre', genreId: 'law' }),
    });
    settleRestoreRaf();
    act(() => { scrollTo(500); vi.advanceTimersByTime(150); });

    rerender(idx({ screen: 'scripture-genre', genreId: 'prophets' }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
    expect(tab.scrollPositions['scripture-genre-law']).toMatchObject({ y: 500 });
  });

  it('a sticky genreId changing under another screen re-fires no restore there', () => {
    tab.scrollPositions['genesis-1'] = { y: 700, pct: 0.5, anchorKey: null, anchorOff: 0 };
    const { rerender } = renderHook((p) => useScrollMemory(p), {
      initialProps: idx({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1, genreId: 'law' }),
    });
    settleRestoreRaf();
    expect(el.scrollTop).toBe(700);
    el.scrollTop = 1100; // the reader moved on; no flush yet
    rerender(idx({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1, genreId: null }));
    settleRestoreRaf();
    expect(el.scrollTop).toBe(1100);
  });
});

describe('useScrollMemory — scrollPositions LRU bound (Wave 0)', () => {
  // The map grew MONOTONICALLY forever: every screen ever scrolled added a
  // key, and the whole tabs array (scrollPositions included) is persisted to
  // localStorage on every nav by usePersistedState — an unbounded vot-state
  // blob. The bound keeps the N most-recently-touched keys; keys are strings
  // ('letter-x', 'genesis-3'), never integer-like, so JS object insertion
  // order IS the LRU order. The restore READ path is untouched (protect-list
  // invariant) — pruning only ever drops the coldest keys.

  it('prunes to the most recent keys when the map overflows (coldest dropped)', async () => {
    const { SCROLL_POSITIONS_MAX } = await import('./use-scroll-memory.js');
    for (let i = 0; i < SCROLL_POSITIONS_MAX; i++) tab.scrollPositions['cold-' + i] = { y: i, pct: 0, anchorKey: null, anchorOff: 0 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(500); vi.advanceTimersByTime(150); hidePage(); }); // flush adds key #101
    const keys = Object.keys(tab.scrollPositions);
    expect(keys.length).toBe(SCROLL_POSITIONS_MAX);
    expect(keys).toContain('letter-alpha');          // the fresh write survives
    expect(keys).not.toContain('cold-0');            // the coldest is dropped
    expect(keys).toContain('cold-' + (SCROLL_POSITIONS_MAX - 1)); // hottest cold key kept
  });

  it('re-touching an existing key refreshes its recency (LRU, not FIFO)', async () => {
    const { SCROLL_POSITIONS_MAX } = await import('./use-scroll-memory.js');
    // letter-alpha inserted FIRST (coldest), then MAX cold keys on top — the
    // map is one OVER the bound, so the flush's re-touch of alpha must evict
    // cold-0 (now coldest) instead of alpha.
    tab.scrollPositions['letter-alpha'] = { y: 1, pct: 0, anchorKey: null, anchorOff: 0 };
    for (let i = 0; i < SCROLL_POSITIONS_MAX; i++) tab.scrollPositions['cold-' + i] = { y: i, pct: 0, anchorKey: null, anchorOff: 0 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(500); vi.advanceTimersByTime(150); hidePage(); }); // re-touches alpha
    const keys = Object.keys(tab.scrollPositions);
    expect(keys.length).toBe(SCROLL_POSITIONS_MAX);
    expect(keys).toContain('letter-alpha');          // refreshed, NOT evicted
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 500 });
    expect(keys).not.toContain('cold-0');            // eviction falls to the next-coldest
  });

  it('the nav-time commit prunes too, and the pruned record keeps the anchor shape (restore invariant)', async () => {
    const { SCROLL_POSITIONS_MAX } = await import('./use-scroll-memory.js');
    for (let i = 0; i < SCROLL_POSITIONS_MAX; i++) tab.scrollPositions['cold-' + i] = { y: i, pct: 0, anchorKey: null, anchorOff: 0 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(1500); });            // pending stash for letter-alpha
    rerender(baseProps({ letterId: 'beta' })); // nav-time commit writes alpha → overflow
    const keys = Object.keys(tab.scrollPositions);
    expect(keys.length).toBe(SCROLL_POSITIONS_MAX);
    // The committed record carries the full { y, pct, anchorKey, anchorOff }
    // shape — the content-anchor restore contract survives pruning intact.
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 1500 });
    expect(tab.scrollPositions['letter-alpha']).toHaveProperty('anchorKey');
    expect(tab.scrollPositions['letter-alpha']).toHaveProperty('anchorOff');
    expect(keys).not.toContain('cold-0');
  });

  it('a RETAINED key still restores exactly after pruning (read path untouched)', async () => {
    const { SCROLL_POSITIONS_MAX } = await import('./use-scroll-memory.js');
    tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5, anchorKey: null, anchorOff: 0 };
    for (let i = 0; i < SCROLL_POSITIONS_MAX - 1; i++) tab.scrollPositions['cold-' + i] = { y: i, pct: 0, anchorKey: null, anchorOff: 0 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(1234); // exact restore, unchanged by the LRU layer
  });
});

/* ── the update reload (2026-09-10): the LIVE position, written before reload() ──
   The debounced path lands 120 ms + 250 ms after the last scroll event; a reader
   scrolling at the instant a new worker claims the page would come back that much
   short. sw-register dispatches `vot:before-update-reload` right before reload(); the
   hook answers by reading __scrollEl NOW and handing the record to
   window.__flushPersistState as a patch on the active tab — no render, no timer. */
describe('useScrollMemory — vot:before-update-reload', () => {
  it('writes the live scroller position into the active tab synchronously, through the persist flush', () => {
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    const flush = vi.fn();
    /** @type {any} */ (window).__flushPersistState = flush;
    try {
      scrollTo(900);                                   // no idle wait: the debounce has NOT fired
      expect(tab.scrollPositions['letter-alpha']).toBeUndefined();
      act(() => { window.dispatchEvent(new Event('vot:before-update-reload')); });
      // Hooks mounted by earlier cases in this file are still listening (no RTL
      // auto-cleanup here); the one under test registered last and answers last.
      expect(flush).toHaveBeenCalled();
      const call = flush.mock.calls[flush.mock.calls.length - 1];
      const patch = call[0];
      expect(typeof patch).toBe('function');
      // The reload option is what makes usePersistedState write the union to
      // sessionStorage as well as IDB — the IDB put alone may never land (its header).
      expect(call[1], 'the flush is asked to survive the reload').toEqual({ reload: true });
      const union = { tabs: [{ id: 'a', scrollPositions: { other: { y: 5 } } }, { id: 'b', scrollPositions: {} }], activeTabIdx: 0, theme: 'dark' };
      const out = patch(union);
      expect(out.theme).toBe('dark');
      expect(out.tabs[1]).toBe(union.tabs[1]);          // the other tab untouched
      expect(out.tabs[0].scrollPositions.other).toEqual({ y: 5 });
      const rec = out.tabs[0].scrollPositions['letter-alpha'];
      expect(rec && rec.y, 'the record is the scroller as it stands at the event, not the last debounced value').toBe(900);
      expect(typeof rec.pct).toBe('number');
    } finally {
      delete /** @type {any} */ (window).__flushPersistState;
    }
  });

  it('without a persist flush published it still commits through updateActiveTab (nothing is silently dropped)', () => {
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    delete /** @type {any} */ (window).__flushPersistState;
    scrollTo(640);
    act(() => { window.dispatchEvent(new Event('vot:before-update-reload')); });
    expect(tab.scrollPositions['letter-alpha'] && tab.scrollPositions['letter-alpha'].y).toBe(640);
  });
});

/* W2-01 (Songs walk 2026-09-25): the Songs screens are ONE routed screen whose frames (hub, a list, a song page)
   ride the tab's audioColKey. With one scroll key for the whole stack, a song page pushed from a list scrolled to
   2398 px opened at the bottom of the page (the list's offset, clamped), cover, title and PLAY off screen. Each
   frame of the stack is its own scroll place: a new frame opens at the top, Back puts the list where it was. */
describe('useScrollMemory — the Songs screens scroll per frame (W2-01)', () => {
  const SONGS = 'audio-library-songs';
  const route = (frames) => 'songs:' + JSON.stringify(frames);
  const HUB = { k: 'hub' };
  const LIST = { k: 'list', v: 'col:wtlb1' };

  it('a list of recordings opens at the top however far another was scrolled, and where it was left when it is opened again', () => {
    const at = (key, scr = 'audio-library-collection') => { tab.audioColKey = key; rerender(baseProps({ screen: scr, letterId: null })); };
    tab.audioColKey = 'one';
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'audio-library-collection', letterId: null }) });
    settleRestoreRaf();
    act(() => { scrollTo(1520); });
    at('one', 'audio-library-volumes');
    at('two');
    expect(el.scrollTop).toBe(0);
    at('two', 'audio-library-volumes');
    at('one');
    expect(el.scrollTop).toBe(1520);
  });

  it('a song page pushed over a scrolled list opens at the top, and Back puts the list where it was', () => {
    tab.audioColKey = route([HUB, LIST]);
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: SONGS, letterId: null }) });
    settleRestoreRaf();
    act(() => { scrollTo(1398); });
    tab.audioColKey = route([HUB, LIST, { k: 'song', v: 'elect-and-precious' }]);
    rerender(baseProps({ screen: SONGS, letterId: null }));
    expect(el.scrollTop).toBe(0);
    act(() => { scrollTo(120); });
    tab.audioColKey = route([HUB, LIST]);
    rerender(baseProps({ screen: SONGS, letterId: null }));
    expect(el.scrollTop).toBe(1398);
  });

  it('a song page entered again (pushed, not returned to) opens at the top, not where it was last left', () => {
    tab.audioColKey = route([HUB, LIST]);
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: SONGS, letterId: null }) });
    settleRestoreRaf();
    const song = route([HUB, LIST, { k: 'song', v: 'elect-and-precious' }]);
    tab.audioColKey = song;
    rerender(baseProps({ screen: SONGS, letterId: null }));
    act(() => { scrollTo(527); });
    tab.audioColKey = route([HUB, LIST]);
    rerender(baseProps({ screen: SONGS, letterId: null }));
    tab.audioColKey = song;
    rerender(baseProps({ screen: SONGS, letterId: null }));
    expect(el.scrollTop).toBe(0);
  });

  it('a list opened from the scrolled hub opens at the top', () => {
    tab.audioColKey = route([HUB]);
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: SONGS, letterId: null }) });
    settleRestoreRaf();
    act(() => { scrollTo(900); });
    tab.audioColKey = route([HUB, { k: 'readings' }]);
    rerender(baseProps({ screen: SONGS, letterId: null }));
    expect(el.scrollTop).toBe(0);
  });

  it('the hub remembering its Find words is the same place: no restore fires while typing', () => {
    tab.audioColKey = route([HUB]);
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: SONGS, letterId: null }) });
    settleRestoreRaf();
    act(() => { scrollTo(300); });
    tab.audioColKey = route([{ k: 'hub', q: 'consider my love' }]);
    rerender(baseProps({ screen: SONGS, letterId: null }));
    expect(el.scrollTop).toBe(300);
  });
});

// ── item 12 branches: key derivation, Songs places, anchor/flush edges ──

describe('useScrollMemory — every screen keys its own place (item 12)', () => {
  it('index screens with no item id key the bare slot', () => {
    tab.scrollPositions['bible-idx-'] = { y: 311 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'bible-idx', bookId: null, letterId: null }) });
    expect(el.scrollTop).toBe(311);
    tab.scrollPositions['bible-study-index-'] = { y: 312 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'bible-study-index', studyId: null, letterId: null }) });
    expect(el.scrollTop).toBe(312);
    tab.scrollPositions['scripture-genre-'] = { y: 313 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'scripture-genre', genreId: null, letterId: null }) });
    expect(el.scrollTop).toBe(313);
  });

  it('a study chapter keys per study+chapter, nulls included', () => {
    tab.scrollPositions['study-s1-c2'] = { y: 321 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'bible-study-chapter', studyId: 's1', studyChapterId: 'c2', letterId: null }) });
    expect(el.scrollTop).toBe(321);
    tab.scrollPositions['study--'] = { y: 322 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'bible-study-chapter', studyId: null, studyChapterId: null, letterId: null }) });
    expect(el.scrollTop).toBe(322);
  });

  it('journal and Answers screens key per entry/shelf, nulls included', () => {
    tab.scrollPositions['journal-viewer-'] = { y: 332 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'journal-viewer', journalEntryId: null, letterId: null }) });
    expect(el.scrollTop).toBe(332);
    tab.scrollPositions['answers-group-g5'] = { y: 333 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'answers-group', letterId: 'g5' }) });
    expect(el.scrollTop).toBe(333);
    tab.scrollPositions['answers-group-'] = { y: 334 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'answers-group', letterId: null }) });
    expect(el.scrollTop).toBe(334);
  });

  it('collection kinds prefix the key: holy-days and the rest keep their kind', () => {
    const cols = /** @type {any} */ (globalThis).COL_BY_LETTER_SC;
    cols.set('test-holy', { kind: 'holy-days' });
    cols.set('test-wtlb', { kind: 'wtlb' });
    tab.scrollPositions['holyday-h1'] = { y: 341 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'test-holy', letterId: 'h1' }) });
    expect(el.scrollTop).toBe(341);
    tab.scrollPositions['wtlb-w1'] = { y: 342 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'test-wtlb', letterId: 'w1' }) });
    expect(el.scrollTop).toBe(342);
  });
});

describe('useScrollMemory — unreadable Songs stacks read as the hub (item 12)', () => {
  const SONGS = 'audio-library-songs';

  it('a non-string, malformed, empty or non-array stack all land on the hub place', () => {
    tab.scrollPositions['audio-library-songs|hub'] = { y: 432 };
    tab.audioColKey = 42;
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: SONGS, letterId: null }) });
    expect(el.scrollTop).toBe(432);
    tab.audioColKey = 'songs:{not json';
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: SONGS, letterId: null }) });
    expect(el.scrollTop).toBe(432);
    tab.audioColKey = 'songs:[]';
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: SONGS, letterId: null }) });
    expect(el.scrollTop).toBe(432);
    tab.audioColKey = 'songs:{}';
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: SONGS, letterId: null }) });
    expect(el.scrollTop).toBe(432);
  });

  it('frames without a kind read as "?" in the place path', () => {
    tab.scrollPositions['audio-library-songs|?:x>?>song'] = { y: 433 };
    tab.audioColKey = 'songs:[{"v":"x"},null,{"k":"song"}]';
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: SONGS, letterId: null }) });
    expect(el.scrollTop).toBe(433);
  });
});

describe('useScrollMemory — flush and restore edges (item 12)', () => {
  it('a tab with no scrollPositions map yet gets one on first flush', () => {
    tabsArr[1] = {};
    activeIdxForUpdater = 1;
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ activeTab: tabsArr[1], activeTabIdx: 1 }) });
    settleRestoreRaf();
    act(() => { scrollTo(900); vi.advanceTimersByTime(150); hidePage(); });
    expect(tabsArr[1].scrollPositions['letter-alpha']).toMatchObject({ y: 900 });
  });

  it('a laid-out screen with no anchor elements saves pixels only', () => {
    /** @type {any} */ (el).getBoundingClientRect = () => ({ top: 0, bottom: 600, height: 600, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON: () => ({}) });
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(800); vi.advanceTimersByTime(150); hidePage(); });
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 800, anchorKey: null });
  });

  it('flushing with no scroller mounted writes nothing', () => {
    const { result } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(500); });
    /** @type {any} */ (globalThis).__scrollEl = null;
    act(() => { result.current.flushScrollToActiveTab(); });
    expect(tab.scrollPositions['letter-alpha']).toBeUndefined();
  });

  it('a saved record whose y is not a number restores to the top', () => {
    tab.scrollPositions['letter-beta'] = { y: 'later', pct: 0.5 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(640); vi.advanceTimersByTime(150); });
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(0);
  });

  it('the settle frame tolerates the scroller unmounting first', () => {
    tab.scrollPositions['letter-beta'] = { y: 1234, pct: 0.5 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    rerender(baseProps({ letterId: 'beta' }));
    expect(el.scrollTop).toBe(1234);   // landed synchronously
    /** @type {any} */ (globalThis).__scrollEl = null;
    settleRestoreRaf();                // settle frame: no scroller, no throw
    settleRestoreRaf();                // release frame
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
    expect(el.scrollTop).toBe(1234);
  });

  it('a restore that never gets a scroller gives up at the deadline and releases the force', () => {
    tab.scrollPositions['letter-beta'] = { y: 500, pct: 0.3, anchorKey: 'v1', anchorOff: 0 };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    /** @type {any} */ (globalThis).__scrollEl = null;
    rerender(baseProps({ letterId: 'beta' }));
    expect(document.body.classList.contains('scroll-restoring')).toBe(true);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(document.body.classList.contains('scroll-restoring')).toBe(false);
  });

  it('the scroll listener follows the scroller when it is swapped, and detaches on null', () => {
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    const el2 = makeScrollEl();
    /** @type {any} */ (globalThis).__scrollEl = el2;
    act(() => { vi.advanceTimersByTime(300); });   // the re-poll re-attaches
    el.scrollTop = 111;
    el.dispatchEvent(new Event('scroll'));
    act(() => { vi.advanceTimersByTime(150); });
    expect(tab.scrollPositions['letter-alpha']).toBeUndefined();   // old scroller is deaf
    el2.scrollTop = 222;
    el2.dispatchEvent(new Event('scroll'));
    act(() => { vi.advanceTimersByTime(150); hidePage(); });
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 222 });
    /** @type {any} */ (globalThis).__scrollEl = null;
    act(() => { vi.advanceTimersByTime(300); });   // detach: nothing to attach to
    el2.scrollTop = 333;
    el2.dispatchEvent(new Event('scroll'));
    act(() => { vi.advanceTimersByTime(150); });
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 222 });
  });

  it('hiding the page flushes at once; showing it does not', () => {
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    act(() => { scrollTo(900); });   // stash only — debounce still pending
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(tab.scrollPositions['letter-alpha']).toBeUndefined();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(tab.scrollPositions['letter-alpha']).toMatchObject({ y: 900 });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('the reload flush defaults to tab 0 when the union names no active tab', () => {
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps() });
    settleRestoreRaf();
    const flush = vi.fn();
    /** @type {any} */ (window).__flushPersistState = flush;
    try {
      scrollTo(450);
      act(() => { window.dispatchEvent(new Event('vot:before-update-reload')); });
      const call = flush.mock.calls[flush.mock.calls.length - 1];
      const out = call[0]({ tabs: [{ id: 'a', scrollPositions: {} }, { id: 'b', scrollPositions: {} }] });
      expect(out.tabs[0].scrollPositions['letter-alpha'].y).toBe(450);
      expect(out.tabs[1].scrollPositions['letter-alpha']).toBeUndefined();
    } finally {
      delete /** @type {any} */ (window).__flushPersistState;
    }
  });

  it('a surprise anchor suppresses restore only on the chapter screens that consume it', () => {
    tab.scrollPositions['genesis-3'] = { y: 700 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 3, letterId: null, surpriseAnchor: { type: 'verse' } }) });
    expect(el.scrollTop).toBe(0);   // the anchor positions the verse instead
    tab.scrollPositions['matthew-9'] = { y: 701 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 9, letterId: null, surpriseAnchor: { type: 'verse' } }) });
    expect(el.scrollTop).toBe(0);
    tab.scrollPositions['letter-alpha'] = { y: 702 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ surpriseAnchor: { type: 'verse' } }) });
    expect(el.scrollTop).toBe(702);   // stale anchor off-chapter: restore still runs
  });

  it('a landing made before restores the place read to since, on the chapter screens too', () => {
    tab.scrollPositions['genesis-3'] = { y: 700 };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 3, letterId: null, surpriseAnchor: { type: 'verse', landed: true } }) });
    expect(el.scrollTop).toBe(700);
  });

  // Settings opened a second after a search's result, the page still gliding to its verse: Back stood where the glide had
  // been, or at the place read to another day.
  it('a page left on its way to the line it was opened at has no place read to: Back takes it to that line', () => {
    const page = { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null };
    const anchor = { type: 'verse', verses: [16] };
    const setOut = () => el.dispatchEvent(new Event('vot:landing'));
    const anchorOnBack = (/** @type {() => void} */ meanwhile) => {
      tab.scrollPositions = { 'john-3': { y: 1500 } };   // read another day
      const { rerender, unmount } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ ...page, surpriseAnchor: anchor }) });
      act(meanwhile);
      rerender(baseProps({ ...page, screen: 'settings', surpriseAnchor: anchor }));
      unmount();
      return landingMade({ ...tab, ...page, surpriseAnchor: anchor }, new Map()).surpriseAnchor;
    };
    const made = { ...anchor, landed: true };
    expect(anchorOnBack(() => {})).toBe(anchor);                                                                  // not set out yet
    expect(anchorOnBack(() => { setOut(); scrollTo(400); vi.advanceTimersByTime(60); scrollTo(900); })).toBe(anchor);   // on its way
    expect(anchorOnBack(() => { setOut(); scrollTo(900); vi.advanceTimersByTime(700); })).toBe(anchor);            // the menu, opened, stopped it there (Safari)
    expect(anchorOnBack(() => { setOut(); scrollTo(900); vi.advanceTimersByTime(3100); })).toEqual(made);         // it has stood a while
    expect(anchorOnBack(() => { setOut(); scrollTo(400); fingerScroll(450); })).toEqual(made);                    // his hand is on it
    expect(anchorOnBack(() => { setOut(); for (let i = 0; i < 40; i++) { scrollTo(10 * i); vi.advanceTimersByTime(100); } })).toEqual(made);   // a run that never pauses
  });

  it('...nor has one he was in just before the search, left before it set out for the line', () => {
    const page = { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null };
    const anchor = { type: 'verse', verses: [16] };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps(page) });
    act(() => { scrollTo(3000); vi.advanceTimersByTime(200); });
    for (const at of [{ screen: 'search' }, { surpriseAnchor: anchor }, { screen: 'settings', surpriseAnchor: anchor }]) rerender(baseProps({ ...page, ...at }));
    expect(tab.scrollPositions['john-3'].y).toBe(3000);
    expect(landingMade({ ...tab, ...page, surpriseAnchor: anchor }, new Map()).surpriseAnchor).toBe(anchor);
  });

  // John 3:1 from Search: the page stands at its top and is never scrolled. Another tab and back opened it at verse 28, read to last week.
  it('...and one whose line stands on the first screen has its place there, for another tab as for Back', () => {
    const page = { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null };
    const anchor = { type: 'verse', verses: [1] };
    const a = { id: 'a', ...page, surpriseAnchor: anchor, scrollPositions: { 'john-3': { y: 4200 } } }, b = { id: 'b', screen: 'test-letter', letterId: 'alpha', scrollPositions: {} };
    const leave = (/** @type {number} */ after) => {
      /** @type {any[]} */ let list = [a, b];
      const setTabs = vi.fn((fn) => { list = fn(list); });
      const from = { ...a, screen: 'search', surpriseAnchor: null };
      const { rerender, unmount } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ ...page, screen: 'search', tabs: [from, b], setTabs, activeTab: from }) });
      rerender(baseProps({ ...page, tabs: list, setTabs, activeTab: a, surpriseAnchor: anchor }));
      act(() => { el.dispatchEvent(new Event('vot:landing')); vi.advanceTimersByTime(after); });
      rerender(baseProps({ tabs: list, setTabs, activeTab: b, activeTabIdx: 1 }));
      unmount();
      return list[0];
    };
    const read = leave(5000);
    expect([read.scrollPositions['john-3'].y, read.surpriseAnchor]).toEqual([0, { ...anchor, landed: true }]);
    expect(leave(400).surpriseAnchor, 'on its way there').toBe(anchor);
  });

  it('...nor is where the app was put away on the way a place read to', () => {
    const page = { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null };
    const anchor = { type: 'verse', verses: [16] };
    renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ ...page, surpriseAnchor: anchor }) });
    act(() => { el.dispatchEvent(new Event('vot:landing')); scrollTo(400); vi.advanceTimersByTime(60); hidePage(); });
    expect(landingMade({ ...tab, ...page, surpriseAnchor: anchor }, new Map()).surpriseAnchor).toBe(anchor);
    act(() => { vi.advanceTimersByTime(5000); hidePage(); });
    expect(landingMade({ ...tab, ...page, surpriseAnchor: anchor }, new Map()).surpriseAnchor).toEqual({ ...anchor, landed: true });
  });

  it('a letter found by its title goes to no line: moved by the find bar alone, it keeps its place', () => {
    const anchor = { type: 'excerpt', top: true, letterId: 'alpha' };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'search' }) });
    rerender(baseProps({ surpriseAnchor: anchor }));
    act(() => { vi.advanceTimersByTime(4000); scrollTo(540); vi.advanceTimersByTime(200); });
    rerender(baseProps({ screen: 'settings', surpriseAnchor: anchor }));
    expect(Object.values(tab.scrollPositions).filter((r) => r.y === 540).map((r) => r.onWay)).toEqual([undefined]);
  });

  // It stood where he had left it, half way down, and then ran up through the text to the title (12-31).
  it('a letter found by its title opens at its title, not first where it was left', () => {
    tab.scrollPositions['letter-alpha'] = { y: 700 };
    const anchor = { type: 'excerpt', top: true, letterId: 'alpha' };
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'search', letterId: null }) });
    rerender(baseProps({ surpriseAnchor: anchor }));
    expect(el.scrollTop).toBe(0);
    settleRestoreRaf();
    expect(el.scrollTop).toBe(0);
    // left from its first screen, it is found there again
    rerender(baseProps({ screen: 'settings', surpriseAnchor: anchor }));
    expect(tab.scrollPositions['letter-alpha'].y).toBe(0);
  });

  it('...and a letter opened by a row that names it, or with the title of another one, where it was left', () => {
    tab.scrollPositions['letter-alpha'] = { y: 700 };
    for (const surpriseAnchor of [null, { type: 'excerpt', top: true, letterId: 'beta' }, { type: 'excerpt', top: true, letterId: 'alpha', landed: true }]) {
      const { rerender, unmount } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ screen: 'search', letterId: null }) });
      rerender(baseProps({ surpriseAnchor }));
      settleRestoreRaf();
      expect(el.scrollTop).toBe(700);
      unmount();
    }
  });

  it('leaving a tab read on from its landing marks the landing made', () => {
    const anchor = { type: 'verse', verses: [16] };
    const at = { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null };
    /** @type {any[]} */ let list = [{ id: 'a', ...at, surpriseAnchor: anchor, scrollPositions: { 'john-3': { y: 900 } } }, { id: 'b', screen: 'test-letter', letterId: 'alpha', scrollPositions: {} }];
    const setTabs = vi.fn((fn) => { list = fn(list); });
    const { rerender } = renderHook((p) => useScrollMemory(p), { initialProps: baseProps({ ...at, tabs: list, setTabs, activeTab: list[0], surpriseAnchor: anchor }) });
    expect(setTabs).not.toHaveBeenCalled();
    rerender(baseProps({ tabs: list, setTabs, activeTab: list[1], activeTabIdx: 1 }));
    expect(list[0].surpriseAnchor).toEqual({ ...anchor, landed: true });
    expect(list[1].surpriseAnchor).toBeUndefined();
  });
});
