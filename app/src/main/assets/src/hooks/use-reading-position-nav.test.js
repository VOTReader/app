/* P7h — useReadingPositionNav tests.
   ────────────────────────────────────
   useReadingPositionNav owns the reading-cursor coordination helpers:
   setLastReadForVol / selectMatthewCh / selectBibleCh / goToLastRead +
   the prophecy-card-state persistence (ref + saveProphecyCardStates).

   Silent-failure modes worth guarding:

     A) goToLastRead's branch dispatch. Three branches (vol: / bible-study- /
        bare) based on activeReadKey's prefix. A wrong branch routes the
        user to the wrong screen — invisible because each branch
        individually "works" on its own; the prefix discrimination is
        the load-bearing part.

     B) The activeReadKey null/falsy guard. Reading dot button triggers
        goToLastRead unconditionally; without the early return, a null
        activeReadKey would throw on `.startsWith()`.

     C) Prophecy-card lazy-init. The useRef is created with a factory
        function, then the if-check on first render resolves it to
        actual state. If the if-check is removed or the factory throws
        unguarded, the ref permanently holds the function (and every
        prophecy card card spreads `{...somethingNotAnObject}` →
        crashes the chapter render).

     D) saveProphecyCardStates localStorage failures. The try/catch
        swallows quota/access errors silently — non-fatal by design
        (privacy mode, disabled storage). If the catch is removed,
        users in private browsing crash the chapter view.

     E) selectMatthewCh vs selectBibleCh: nearly-identical shape but
        DIFFERENT activeReadKey values ('matthew' vs the current
        bookId) and DIFFERENT screens. Crossed wires here would route
        Matthew chapter clicks to bible-ch (wrong renderer).
*/

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, fireEvent } from '@testing-library/react';
import { useReadingPositionNav } from './use-reading-position-nav.js';
import { useNavHistoryTracking } from './use-nav-history-tracking.js';
import { continueEntry } from '../ui/screens/HomeScreen.jsx';
import { HistoryStore } from '../stores/history-store.js';
import { ProphecyCardsStore } from '../stores/prophecy-cards-store.js';
import { SEARCH_LOOK_MS } from '../utils/search-visit.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return /** @type {any} */ (globalThis).COL_BY_KEY; }, get COL_BY_LETTER_SC() { return /** @type {any} */ (globalThis).COL_BY_LETTER_SC || real.COL_BY_LETTER_SC; } }; });

// ── Global stubs ────────────────────────────────────────────────────────
let _prevCOL_BY_KEY;

beforeEach(() => {
  _prevCOL_BY_KEY = window.COL_BY_KEY;
  window.COL_BY_KEY = new Map([
    ['two', { volKey: 'two', letterScreen: 'vot-letter' }],
    ['one', { volKey: 'one', letterScreen: 'vot-one-letter' }],
  ]);
  // W2.3b: prophecy card state lives in ProphecyCardsStore (IDB-backed).
  // Reset its state machine; forceLoaded skips async hydration.
  ProphecyCardsStore._resetForTests({ forceLoaded: true });
  localStorage.removeItem('vot-prophecy-cards');
});

afterEach(() => {
  window.COL_BY_KEY = _prevCOL_BY_KEY;
  localStorage.removeItem('vot-prophecy-cards');
});

// ── Test helpers ────────────────────────────────────────────────────────
const baseProps = () => ({
  bookId: null,
  screen: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null,
  activeReadKey: null,
  lastReadLetterMap: {},
  lastReadChapters: {},
  setLetterId: vi.fn(),
  setBookId: vi.fn(),
  setChapterNum: vi.fn(),
  setScreen: vi.fn(),
  setGenreId: vi.fn(),
  setActiveReadKey: vi.fn(),
  setLastReadLetterMap: vi.fn(),
  setLastReadChapters: vi.fn(),
  getStudyById: vi.fn(() => null),
  selectStudy: vi.fn(),
  selectStudyChapter: vi.fn(),
});

const setup = (overrides = {}) => {
  const props = { ...baseProps(), ...overrides };
  const { result } = renderHook(() => useReadingPositionNav(props));
  return { result, props };
};

// ── prophecyCardStatesRef + saveProphecyCardStates ──────────────────────

describe('useReadingPositionNav — prophecy card state', () => {
  it('datasafe 10-05: a map read before the store loaded (defaults) is never saved whole', () => {
    ProphecyCardsStore._resetForTests();          // pending: what a degraded boot serves
    const setAll = vi.spyOn(ProphecyCardsStore, 'setAll');
    const { result } = setup();
    result.current.prophecyCardStatesRef.current['chap-1:0:prophecy'] = true;
    act(() => { result.current.saveProphecyCardStates(); });
    expect(setAll).not.toHaveBeenCalled();
    setAll.mockRestore();
  });

  it('lazy-init: ref.current resolves the factory to an empty object on first render', () => {
    const { result } = setup();
    // After first render, .current is the resolved value (object),
    // NOT the factory function.
    expect(typeof result.current.prophecyCardStatesRef.current).toBe('object');
    expect(result.current.prophecyCardStatesRef.current).toEqual({});
  });

  it('hydrates from ProphecyCardsStore on init', () => {
    // Pre-populate the store directly (in IDB-mode 'loaded' state,
    // setOne is a normal write-through).
    ProphecyCardsStore.setAll({ 'chap-1:0:prophecy': true });
    const { result } = setup();
    expect(result.current.prophecyCardStatesRef.current).toEqual({ 'chap-1:0:prophecy': true });
  });

  it('handles empty/corrupt store gracefully — defaults to {}', () => {
    // ProphecyCardsStore's CachedStore handles JSON parse failure via
    // legacy-LS-fallback; here we just verify the empty default case.
    ProphecyCardsStore._cache = /** @type {any} */ ({});
    const { result } = setup();
    expect(result.current.prophecyCardStatesRef.current).toEqual({});
  });

  it('a card closed by hand is still closed when the reader comes back (setAll used to drop false; ProphecyCard opens a card with nothing saved)', () => {
    const first = setup();
    first.result.current.prophecyCardStatesRef.current['chap-1:0:ot'] = false;
    first.result.current.prophecyCardStatesRef.current['chap-1:0:nt'] = true;
    act(() => { first.result.current.saveProphecyCardStates(); });
    expect(ProphecyCardsStore.getAll()).toEqual({ 'chap-1:0:ot': false, 'chap-1:0:nt': true });
    const again = setup();
    expect(again.result.current.prophecyCardStatesRef.current).toEqual({ 'chap-1:0:ot': false, 'chap-1:0:nt': true });
  });

  it('saveProphecyCardStates writes the ref to ProphecyCardsStore', () => {
    const { result } = setup();
    result.current.prophecyCardStatesRef.current['chap-1:0:prophecy'] = true;
    act(() => { result.current.saveProphecyCardStates(); });
    expect(ProphecyCardsStore.getAll()).toEqual({ 'chap-1:0:prophecy': true });
  });

  it('saveProphecyCardStates is identity-stable across renders (useCallback)', () => {
    // Bridge consumers may dep on this — stable identity protects
    // against unnecessary re-bindings.
    const { result, rerender } = renderHook(
      (p) => useReadingPositionNav(p),
      { initialProps: baseProps() }
    );
    const first = result.current.saveProphecyCardStates;
    rerender({ ...baseProps(), bookId: 'changed' });
    expect(result.current.saveProphecyCardStates).toBe(first);
  });
});

// ── setLastReadForVol ───────────────────────────────────────────────────

describe('useReadingPositionNav — setLastReadForVol', () => {
  it('merges (volKey → id) into lastReadLetterMap via setter updater', () => {
    const { result, props } = setup();
    act(() => { result.current.setLastReadForVol('two', 'the-wide-path'); });
    expect(props.setLastReadLetterMap).toHaveBeenCalledTimes(1);
    const updater = props.setLastReadLetterMap.mock.calls[0][0];
    expect(updater({})).toEqual({ two: 'the-wide-path' });
    // Preserves existing keys.
    expect(updater({ one: 'preface' })).toEqual({ one: 'preface', two: 'the-wide-path' });
  });
});

// ── selectMatthewCh ─────────────────────────────────────────────────────

describe('useReadingPositionNav — selectMatthewCh', () => {
  it('sets chapter + screen + activeReadKey with commit-fn', () => {
    const { result, props } = setup();
    act(() => { result.current.selectMatthewCh(5); });
    expect(props.setChapterNum).toHaveBeenCalledWith(5);
    expect(props.setScreen).toHaveBeenCalledWith('matthew-ch');
    expect(props.setActiveReadKey).toHaveBeenCalledWith('matthew', expect.any(Function));
  });

  it("activeReadKey commit-fn writes 'matthew' key into lastReadChapters", () => {
    const { result, props } = setup();
    act(() => { result.current.selectMatthewCh(22); });
    const commitFn = props.setActiveReadKey.mock.calls[0][1];
    commitFn();
    const updater = props.setLastReadChapters.mock.calls[0][0];
    expect(updater({})).toEqual({ matthew: 22 });
    expect(updater({ genesis: 1 })).toEqual({ genesis: 1, matthew: 22 });
  });

  it('does NOT touch setBookId (Matthew screen owns bookId implicitly)', () => {
    const { result, props } = setup();
    act(() => { result.current.selectMatthewCh(5); });
    expect(props.setBookId).not.toHaveBeenCalled();
  });
});

// ── selectBibleCh ───────────────────────────────────────────────────────

describe('useReadingPositionNav — selectBibleCh', () => {
  it('routes to bible-ch using current bookId as activeReadKey', () => {
    const { result, props } = setup({ bookId: 'genesis' });
    act(() => { result.current.selectBibleCh(1); });
    expect(props.setChapterNum).toHaveBeenCalledWith(1);
    expect(props.setScreen).toHaveBeenCalledWith('bible-ch');
    expect(props.setActiveReadKey).toHaveBeenCalledWith('genesis', expect.any(Function));
  });

  it("activeReadKey commit-fn writes the [bookId] key into lastReadChapters", () => {
    const { result, props } = setup({ bookId: 'revelation' });
    act(() => { result.current.selectBibleCh(22); });
    const commitFn = props.setActiveReadKey.mock.calls[0][1];
    commitFn();
    const updater = props.setLastReadChapters.mock.calls[0][0];
    expect(updater({})).toEqual({ revelation: 22 });
  });

  it('reads the LATEST bookId on each call (closure-stale guard)', () => {
    // If selectBibleCh closed over a stale bookId, a rerender wouldn't
    // reflect the user's current book selection. Verify via direct
    // rerender — invoke selectBibleCh AFTER the prop change and assert
    // the latest bookId reached the setActiveReadKey call.
    const props = { ...baseProps(), bookId: 'genesis' };
    const { result, rerender } = renderHook(
      (p) => useReadingPositionNav(p),
      { initialProps: props }
    );
    const propsB = { ...baseProps(), bookId: 'exodus' };
    rerender(propsB);
    act(() => { result.current.selectBibleCh(3); });
    expect(propsB.setActiveReadKey).toHaveBeenCalledWith('exodus', expect.any(Function));
  });
});

// ── selectScriptureBook ────────────────────────────────────────────────
/* 2026-09-24: a book tile tapped before the ~5 MB Bible corpus (BOOKS) landed
   was DROPPED — App's handler only knew how to open a book it could already
   see. The tap now opens the book's index at once (the bible-idx route shows
   "Loading the Bible…" until the text lands); a one-chapter book goes on into its
   chapter once loaded, but only if the reader is still waiting on it. */
describe('useReadingPositionNav — selectScriptureBook', () => {
  const GENRES = {
    ot: [{ id: 'law', books: [{ id: 'genesis' }] }, { id: 'minor', books: [{ id: 'obadiah' }] }],
    nt: [{ id: 'gospels', books: [{ id: 'matthew' }, { id: 'john' }] }],
  };
  let load;
  beforeEach(() => {
    window.SCRIPTURE_GENRES = GENRES;
    delete window.BOOKS;
    load = null;
    window.__loadBibleCorpus = vi.fn(() => new Promise((resolve, reject) => { load = { resolve, reject }; }));
  });
  afterEach(() => {
    delete window.SCRIPTURE_GENRES;
    delete window.BOOKS;
    delete window.__loadBibleCorpus;
  });
  const LOADED = { genesis: { chapters: new Array(50) }, obadiah: { chapters: [{}] }, john: { chapters: new Array(21) } };

  it('loaded: a many-chapter book opens its index, a one-chapter book its chapter, Matthew its study index', () => {
    window.BOOKS = LOADED;
    const { result, props } = setup();
    act(() => { result.current.selectScriptureBook('genesis'); });
    expect(props.setBookId).toHaveBeenLastCalledWith('genesis');
    expect(props.setChapterNum).toHaveBeenLastCalledWith(null);
    expect(props.setScreen).toHaveBeenLastCalledWith('bible-idx');
    act(() => { result.current.selectScriptureBook('obadiah', true); });
    expect(props.setGenreId).toHaveBeenCalledWith(null);
    expect(props.setChapterNum).toHaveBeenLastCalledWith(1);
    expect(props.setScreen).toHaveBeenLastCalledWith('bible-ch');
    act(() => { result.current.selectScriptureBook('matthew'); });
    expect(props.setScreen).toHaveBeenLastCalledWith('matthew-idx');
    expect(window.__loadBibleCorpus).not.toHaveBeenCalled();
  });

  it('NOT loaded: the tap is not dropped — the book opens on its loading view at once, and the load starts', () => {
    const { result, props } = setup({ screen: 'scripture-genre' });
    act(() => { result.current.selectScriptureBook('genesis'); });
    expect(props.setBookId).toHaveBeenCalledWith('genesis');
    expect(props.setChapterNum).toHaveBeenCalledWith(null);
    expect(props.setScreen, 'the bible-idx route shows "Loading the Bible…" until BOOKS lands').toHaveBeenCalledWith('bible-idx');
    expect(window.__loadBibleCorpus).toHaveBeenCalledTimes(1);
  });

  it('NOT loaded, a one-chapter book: once the text lands, a reader still on the loading view goes on into the chapter', async () => {
    const props = { ...baseProps(), screen: 'scripture-genre' };
    const { result, rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
    act(() => { result.current.selectScriptureBook('obadiah'); });
    rerender({ ...props, screen: 'bible-idx', bookId: 'obadiah' });      // App re-rendered onto the loading view
    window.BOOKS = LOADED;
    await act(async () => { load.resolve(); });
    expect(props.setChapterNum).toHaveBeenLastCalledWith(1);
    expect(props.setScreen).toHaveBeenLastCalledWith('bible-ch');
  });

  it('NOT loaded, a one-chapter book: a reader who left the loading view is not yanked back when the text lands', async () => {
    const props = { ...baseProps(), screen: 'scripture-genre' };
    const { result, rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
    act(() => { result.current.selectScriptureBook('obadiah'); });
    rerender({ ...props, screen: 'scripture-genre', bookId: 'obadiah' });   // back out before the load
    window.BOOKS = LOADED;
    await act(async () => { load.resolve(); });
    expect(props.setScreen).toHaveBeenCalledTimes(1);                     // the loading view only
    expect(props.setScreen).not.toHaveBeenCalledWith('bible-ch');
  });

  it('NOT loaded, a failed load leaves the loading view to show its retry, and throws nothing', async () => {
    const props = { ...baseProps(), screen: 'scripture-genre' };
    const { result, rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
    act(() => { result.current.selectScriptureBook('obadiah'); });
    rerender({ ...props, screen: 'bible-idx', bookId: 'obadiah' });
    await act(async () => { load.reject(new Error('offline')); });
    expect(props.setScreen).toHaveBeenCalledTimes(1);
  });

  it('an id that is not a Bible book opens nothing, loaded or not', () => {
    const { result, props } = setup();
    act(() => { result.current.selectScriptureBook('volume-one'); });
    window.BOOKS = LOADED;
    act(() => { result.current.selectScriptureBook('volume-one'); });
    expect(props.setScreen).not.toHaveBeenCalled();
    expect(window.__loadBibleCorpus).not.toHaveBeenCalled();
  });
});

// ── lastReadPlace (mw17 s15.1) ──────────────────────────────────────────

describe('useReadingPositionNav — lastReadPlace names where goToLastRead goes', () => {
  it('a letter, a study chapter, a Bible chapter, Matthew; null when there is nowhere to go', () => {
    expect(setup({ activeReadKey: 'vol:two', lastReadLetterMap: { two: 'the-wide-path' } }).result.current.lastReadPlace())
      .toEqual({ screen: 'vot-letter', letterId: 'the-wide-path' });
    expect(setup({ activeReadKey: 'bible-study-purity', lastReadChapters: { 'bible-study-purity': 'p1' } }).result.current.lastReadPlace())
      .toEqual({ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'p1' });
    expect(setup({ activeReadKey: 'genesis', lastReadChapters: { genesis: 4 } }).result.current.lastReadPlace())
      .toEqual({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 4 });
    expect(setup({ activeReadKey: 'matthew', lastReadChapters: { matthew: 5 } }).result.current.lastReadPlace())
      .toEqual({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5 });
    expect(setup({ activeReadKey: null }).result.current.lastReadPlace()).toBeNull();
    expect(setup({ activeReadKey: 'vol:two', lastReadLetterMap: {} }).result.current.lastReadPlace()).toBeNull();
  });
});

// ── goToLastRead ────────────────────────────────────────────────────────

describe('useReadingPositionNav — goToLastRead (branch dispatch)', () => {
  /* 2026-12-27: Continue pressed on Volume Three's list opened a letter of Volume Two, and Back went to Volume Two's list. */
  it('as every Continue, its way back is the page it was pressed on', () => {
    const pushFromLetter = vi.fn();
    const press = (over) => {
      const { result } = setup({ screen: 'vot-three-index', pushFromLetter, ...over });
      act(() => { result.current.goToLastRead(); });
    };
    press({ activeReadKey: 'vol:two', lastReadLetterMap: { two: 'grafted-in' } });
    expect(pushFromLetter).toHaveBeenLastCalledWith(expect.objectContaining({ sourceScreen: 'vot-three-index', silent: true, destSnapshot: { screen: 'vot-letter', letterId: 'grafted-in' } }));
    press({ screen: 'bible-idx', bookId: 'genesis', activeReadKey: 'isaiah', lastReadChapters: { isaiah: 53 } });
    expect(pushFromLetter).toHaveBeenLastCalledWith(expect.objectContaining({ sourceScreen: 'bible-idx', sourceBookId: 'genesis', destSnapshot: { screen: 'bible-ch', bookId: 'isaiah', chapterNum: 53 } }));
    press({ activeReadKey: 'vol:two' });
    expect(pushFromLetter, 'nowhere to go: nothing to come back from').toHaveBeenCalledTimes(2);
  });

  it('null/falsy activeReadKey → no-op (early return guard)', () => {
    const { result, props } = setup({ activeReadKey: null });
    act(() => { result.current.goToLastRead(); });
    expect(props.setLetterId).not.toHaveBeenCalled();
    expect(props.setScreen).not.toHaveBeenCalled();
    expect(props.selectStudy).not.toHaveBeenCalled();
  });

  it('vol:<volKey> branch → setLetterId(lid) + setScreen(col.letterScreen)', () => {
    const { result, props } = setup({
      activeReadKey: 'vol:two',
      lastReadLetterMap: { two: 'the-wide-path' },
    });
    act(() => { result.current.goToLastRead(); });
    expect(props.setLetterId).toHaveBeenCalledWith('the-wide-path');
    expect(props.setScreen).toHaveBeenCalledWith('vot-letter');
  });

  it('vol: branch is no-op when lastReadLetterMap missing the volKey', () => {
    const { result, props } = setup({
      activeReadKey: 'vol:two',
      lastReadLetterMap: {},
    });
    act(() => { result.current.goToLastRead(); });
    expect(props.setLetterId).not.toHaveBeenCalled();
  });

  it('vol: branch is no-op when COL_BY_KEY misses (stale volKey defensive)', () => {
    const { result, props } = setup({
      activeReadKey: 'vol:nonexistent',
      lastReadLetterMap: { nonexistent: 'x' },
    });
    act(() => { result.current.goToLastRead(); });
    expect(props.setLetterId).not.toHaveBeenCalled();
  });

  it('bible-study-<slug> branch with study + chId → delegates to selectStudyChapter', () => {
    const study = { id: 'purity', slug: 'purity', chapters: [{ id: 'p1' }] };
    const { result, props } = setup({
      activeReadKey: 'bible-study-purity',
      lastReadChapters: { 'bible-study-purity': 'p1' },
      getStudyById: vi.fn(() => study),
    });
    act(() => { result.current.goToLastRead(); });
    expect(props.getStudyById).toHaveBeenCalledWith('purity');
    expect(props.selectStudyChapter).toHaveBeenCalledWith('purity', 'p1');
    expect(props.selectStudy).not.toHaveBeenCalled();
  });

  it('bible-study- branch with study but NO chId → falls back to selectStudy (open at index)', () => {
    const study = { id: 'purity', slug: 'purity', chapters: [{ id: 'p1' }] };
    const { result, props } = setup({
      activeReadKey: 'bible-study-purity',
      lastReadChapters: {},  // no chapter cursor yet
      getStudyById: vi.fn(() => study),
    });
    act(() => { result.current.goToLastRead(); });
    expect(props.selectStudy).toHaveBeenCalledWith('purity');
    expect(props.selectStudyChapter).not.toHaveBeenCalled();
  });

  it('bible-study- branch is no-op when getStudyById returns null', () => {
    const { result, props } = setup({
      activeReadKey: 'bible-study-unknown',
      getStudyById: vi.fn(() => null),
    });
    act(() => { result.current.goToLastRead(); });
    expect(props.selectStudy).not.toHaveBeenCalled();
    expect(props.selectStudyChapter).not.toHaveBeenCalled();
  });

  it('bare key (e.g. "genesis") → bible-ch with chapter from lastReadChapters', () => {
    const { result, props } = setup({
      activeReadKey: 'genesis',
      lastReadChapters: { genesis: 3 },
    });
    act(() => { result.current.goToLastRead(); });
    expect(props.setBookId).toHaveBeenCalledWith('genesis');
    expect(props.setChapterNum).toHaveBeenCalledWith(3);
    expect(props.setScreen).toHaveBeenCalledWith('bible-ch');
  });

  it('bare key "matthew" → matthew-ch (NOT bible-ch — uses study renderer)', () => {
    // Crossed-wires regression target: Matthew bookId routes to
    // matthew-ch (study Bible) NOT bible-ch.
    const { result, props } = setup({
      activeReadKey: 'matthew',
      lastReadChapters: { matthew: 5 },
    });
    act(() => { result.current.goToLastRead(); });
    expect(props.setBookId).toHaveBeenCalledWith('matthew');
    expect(props.setChapterNum).toHaveBeenCalledWith(5);
    expect(props.setScreen).toHaveBeenCalledWith('matthew-ch');
  });

  it('bare-key branch is no-op when lastReadChapters missing the key', () => {
    const { result, props } = setup({
      activeReadKey: 'genesis',
      lastReadChapters: {},
    });
    act(() => { result.current.goToLastRead(); });
    expect(props.setBookId).not.toHaveBeenCalled();
    expect(props.setScreen).not.toHaveBeenCalled();
  });
});

/* ── Catch-all position arm (owner-reported 2026-07-19) ──────────────────
   BEING on a reading screen must make it the resume target — the gap
   cases were tab-switch onto an already-open reading screen and a
   cold-boot restore (no nav selector ran → the dot pointed somewhere
   older). Non-reading screens (home / journal / settings) must NEVER
   touch the cursor — the owner's detour repro. */
describe('useReadingPositionNav — catch-all position arm', () => {
  let _prevColByLetterSc;
  beforeEach(() => {
    _prevColByLetterSc = window.COL_BY_LETTER_SC;
    window.COL_BY_LETTER_SC = new Map([
      ['vot-letter', { volKey: 'two', letterScreen: 'vot-letter' }],
      ['wtlb-entry', { volKey: 'wtlb-one', letterScreen: 'wtlb-entry' }],
    ]);
  });
  afterEach(() => { window.COL_BY_LETTER_SC = _prevColByLetterSc; });

  it('arms the cursor from a bible chapter the tab is sitting on (tab-switch/restore repro)', () => {
    const { props } = setup({ screen: 'bible-ch', bookId: 'proverbs', chapterNum: 2 });
    expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
    const [key, commitFn] = props.setActiveReadKey.mock.calls[0];
    expect(key).toBe('proverbs');
    commitFn(); // the commit writes the chapter cursor
    const updater = props.setLastReadChapters.mock.calls[0][0];
    expect(updater({ psalms: 23 })).toEqual({ psalms: 23, proverbs: 2 });
  });

  it('arms matthew under its fixed key', () => {
    const { props } = setup({ screen: 'matthew-ch', chapterNum: 5 });
    expect(props.setActiveReadKey.mock.calls[0][0]).toBe('matthew');
  });

  it('arms a letter screen under its vol: key via COL_BY_LETTER_SC', () => {
    const { props } = setup({ screen: 'vot-letter', letterId: 'grafted-in' });
    const [key, commitFn] = props.setActiveReadKey.mock.calls[0];
    expect(key).toBe('vol:two');
    commitFn();
    const updater = props.setLastReadLetterMap.mock.calls[0][0];
    expect(updater({})).toEqual({ two: 'grafted-in' });
  });

  it('arms a study chapter under the bible-study-<slug> key', () => {
    const { props } = setup({
      screen: 'bible-study-chapter', studyId: 'more-than-a-man', studyChapterId: 'ch-2',
      getStudyById: vi.fn(() => ({ slug: 'more-than-a-man' })),
    });
    const [key, commitFn] = props.setActiveReadKey.mock.calls[0];
    expect(key).toBe('bible-study-more-than-a-man');
    commitFn();
    const updater = props.setLastReadChapters.mock.calls[0][0];
    expect(updater({})).toEqual({ 'bible-study-more-than-a-man': 'ch-2' });
  });

  // sweep v14: BIBLE_STUDIES is lazy. App() rebuilds getStudyById over _studies() each render, and
  // a cold-boot restore (or a tab switch) onto a study chapter renders before the studies land, so the
  // first arm finds no study. App re-renders when they load (studiesTick); that render must arm, or the
  // dot keeps pointing at an older place and the chapter cursor is never written for this visit.
  describe('a study chapter restored before BIBLE_STUDIES loads (sweep v14)', () => {
    const lazyGetStudyById = (id) => {
      const all = /** @type {any} */ (globalThis).BIBLE_STUDIES || [];
      return all.find((s) => s.id === id) || null;
    };
    afterEach(() => { delete (/** @type {any} */ (globalThis)).BIBLE_STUDIES; });

    it('arms the study chapter once the studies land', () => {
      const props = {
        ...baseProps(),
        screen: 'bible-study-chapter', studyId: 'more-than-a-man', studyChapterId: 'ch-2',
        getStudyById: lazyGetStudyById,
      };
      const { rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
      expect(props.setActiveReadKey).not.toHaveBeenCalled(); // nothing to arm yet
      /** @type {any} */ (globalThis).BIBLE_STUDIES = [{ id: 'more-than-a-man', slug: 'more-than-a-man' }];
      rerender({ ...props }); // App's studiesTick re-render; the place itself is unchanged
      expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
      const [key, commitFn] = props.setActiveReadKey.mock.calls[0];
      expect(key).toBe('bible-study-more-than-a-man');
      commitFn();
      expect(props.setLastReadChapters.mock.calls[0][0]({})).toEqual({ 'bible-study-more-than-a-man': 'ch-2' });
      rerender({ ...props }); // later renders do not re-arm the dwell
      expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
    });

    it('studies landing while on a Bible chapter do not re-arm it (the dwell timer is left alone)', () => {
      const props = { ...baseProps(), screen: 'bible-ch', bookId: 'proverbs', chapterNum: 2, getStudyById: lazyGetStudyById };
      const { rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
      /** @type {any} */ (globalThis).BIBLE_STUDIES = [{ id: 'more-than-a-man', slug: 'more-than-a-man' }];
      rerender({ ...props });
      expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
    });
  });

  it('NEVER arms from non-reading screens — a home/journal/settings detour cannot move the dot', () => {
    for (const screen of ['home', 'journal-viewer', 'journal-editor', 'settings', 'library', 'notes-index', 'search']) {
      const { props } = setup({ screen, bookId: 'proverbs', chapterNum: 2, letterId: 'grafted-in' });
      expect(props.setActiveReadKey).not.toHaveBeenCalled();
    }
  });

  it('does not arm from a half-populated place (screen set, chapter missing)', () => {
    const { props } = setup({ screen: 'bible-ch', bookId: 'proverbs', chapterNum: null });
    expect(props.setActiveReadKey).not.toHaveBeenCalled();
  });

  it('arms once per place — an unrelated re-render does not re-arm', () => {
    const props = { ...baseProps(), screen: 'bible-ch', bookId: 'proverbs', chapterNum: 2 };
    const { rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
    rerender({ ...props, activeReadKey: 'proverbs' }); // unrelated prop churn
    expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
  });

  it('re-arms when the chapter changes (swipe/arrow within the book)', () => {
    const props = { ...baseProps(), screen: 'bible-ch', bookId: 'proverbs', chapterNum: 2 };
    const { rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
    rerender({ ...props, chapterNum: 3 });
    expect(props.setActiveReadKey).toHaveBeenCalledTimes(2);
    expect(props.setActiveReadKey.mock.calls[1][0]).toBe('proverbs');
  });
});

/* search200 UX B1: a search hit is a look, not a read. useSearch names the place a
   hit opens (the searchLanding tab field, declared here); while the reader is still
   on that place with the search breadcrumb live, the arm leaves the cursor alone
   (the index's "current" mark, the resume dot, the streak dwell). Any other reading
   place is reading again: it arms as before and retires the landing. */
describe('useReadingPositionNav — a search landing is not armed (search200 UX B1)', () => {
  let _prevColByLetterSc;
  beforeEach(() => {
    _prevColByLetterSc = window.COL_BY_LETTER_SC;
    window.COL_BY_LETTER_SC = new Map([['vot-letter', { volKey: 'two', letterScreen: 'vot-letter' }]]);
  });
  afterEach(() => { window.COL_BY_LETTER_SC = _prevColByLetterSc; });

  /** A tabField whose searchLanding starts at `landing`; the setter records and stores. */
  const tabFieldWith = (landing) => {
    const store = { searchLanding: landing };
    const setters = {};
    const tf = (key) => {
      if (!setters[key]) setters[key] = vi.fn((v) => { store[key] = typeof v === 'function' ? v(store[key]) : v; });
      return [store[key], setters[key]];
    };
    tf.setters = setters;
    return tf;
  };

  it('the letter a hit opened arms nothing', () => {
    const tabField = tabFieldWith('vot-letter:grafted-in');
    const { props } = setup({ tabField, fromSearch: true, screen: 'vot-letter', letterId: 'grafted-in' });
    expect(props.setActiveReadKey).not.toHaveBeenCalled();
    expect(props.setLastReadLetterMap).not.toHaveBeenCalled();
  });

  it('the chapter a hit opened arms nothing', () => {
    const tabField = tabFieldWith('bible-ch:proverbs:2');
    const { props } = setup({ tabField, fromSearch: true, screen: 'bible-ch', bookId: 'proverbs', chapterNum: 2 });
    expect(props.setActiveReadKey).not.toHaveBeenCalled();
  });

  it('the next chapter is reading again: it arms once and retires the landing', () => {
    const tabField = tabFieldWith('bible-ch:proverbs:2');
    const props = { ...baseProps(), tabField, fromSearch: true, screen: 'bible-ch', bookId: 'proverbs', chapterNum: 2 };
    const { rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
    rerender({ ...props, chapterNum: 3 });
    expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
    expect(props.setActiveReadKey.mock.calls[0][0]).toBe('proverbs');
    expect(tabField.setters.searchLanding).toHaveBeenCalledWith(null);
  });

  it('the same place reached with the search breadcrumb spent (an index pick) is a read', () => {
    const tabField = tabFieldWith('vot-letter:grafted-in');
    const { props } = setup({ tabField, fromSearch: false, screen: 'vot-letter', letterId: 'grafted-in' });
    expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
    expect(tabField.setters.searchLanding).toHaveBeenCalledWith(null);
  });

  it('a screen that is not for reading leaves the landing for the return to the hit', () => {
    const tabField = tabFieldWith('vot-letter:grafted-in');
    setup({ tabField, fromSearch: false, screen: 'search' });
    expect(tabField.setters.searchLanding).not.toHaveBeenCalled();
  });

  it('returns the landing and its setter for useSearch and the routes', () => {
    const tabField = tabFieldWith('vot-letter:grafted-in');
    const { result } = setup({ tabField, fromSearch: true, screen: 'vot-letter', letterId: 'grafted-in' });
    expect(result.current.searchLanding).toBe('vot-letter:grafted-in');
    expect(typeof result.current.setSearchLanding).toBe('function');
  });
});

/* search200 UX B1 review: the look ends when the reader reads. The landing used to
   hold for the whole visit, so a letter found by search and read to the end got no
   resume point (and the routes kept its read tracker off): the same read reached from
   the library counted. Now the reader's own scroll on the page (a drag, a wheel, a
   scroll key, the scrollbar), or staying SEARCH_LOOK_MS on it with the app on screen,
   retires the landing; the place then arms like any other. A tap in and out, or the
   jump to the hit (a scroll with no hand near it), still records nothing. */
describe('useReadingPositionNav — the look ends when the reader reads (search200 UX B1 review)', () => {
  let _prevColByLetterSc; let page; let vis;
  beforeEach(() => {
    _prevColByLetterSc = window.COL_BY_LETTER_SC;
    window.COL_BY_LETTER_SC = new Map([['vot-letter', { volKey: 'two', letterScreen: 'vot-letter' }]]);
    page = document.createElement('div');
    page.className = 'screen-scroll';
    document.body.appendChild(page);
    vis = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
  });
  afterEach(() => {
    window.COL_BY_LETTER_SC = _prevColByLetterSc;
    page.remove();
    Reflect.deleteProperty(document, 'visibilityState');   // the own stub; jsdom's getter is back
    vi.useRealTimers();
  });

  /** The hook on the letter a hit opened, with a live searchLanding tab field (its setter re-renders). */
  const onTheLanding = (over = {}) => {
    const props = { ...baseProps(), fromSearch: true, screen: 'vot-letter', letterId: 'grafted-in', ...over };
    const landing = { current: /** @type {string | null} */ (null) };
    const view = renderHook((p) => {
      const field = React.useState(/** @type {string | null} */ ('vot-letter:grafted-in'));
      landing.current = field[0];
      return useReadingPositionNav({ ...p, tabField: (key) => (key === 'searchLanding' ? field : [null, null]) });
    }, { initialProps: props });
    return { ...view, props, landing };
  };
  /** The arm's cursor write, run the way useReadingDwell runs it. */
  const committedLetter = (props) => {
    const [key, commit] = props.setActiveReadKey.mock.calls[0];
    commit();
    const update = props.setLastReadLetterMap.mock.calls[0][0];
    return { key, map: update({}) };
  };

  it('the reader\'s own scroll ends the look: the letter becomes the resume point', () => {
    const { props, landing } = onTheLanding();
    expect(props.setActiveReadKey, 'the landing itself').not.toHaveBeenCalled();
    act(() => { fireEvent.touchMove(page); fireEvent.scroll(page); });
    expect(landing.current, 'the landing retired').toBe(null);
    expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
    expect(committedLetter(props)).toEqual({ key: 'vol:two', map: { two: 'grafted-in' } });
  });

  it('staying on the page ends the look too (SEARCH_LOOK_MS with the app on screen)', () => {
    vi.useFakeTimers();
    const { props, landing } = onTheLanding();
    act(() => { vi.advanceTimersByTime(SEARCH_LOOK_MS - 1); });
    expect(props.setActiveReadKey, 'still a look').not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(landing.current).toBe(null);
    expect(committedLetter(props).key).toBe('vol:two');
  });

  it('time with the app in the background is not a stay', () => {
    vi.useFakeTimers();
    const { props } = onTheLanding();
    act(() => { vi.advanceTimersByTime(SEARCH_LOOK_MS / 2); });
    act(() => { vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); });
    act(() => { vi.advanceTimersByTime(SEARCH_LOOK_MS * 4); });
    expect(props.setActiveReadKey, 'backgrounded').not.toHaveBeenCalled();
    act(() => { vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); });
    act(() => { vi.advanceTimersByTime(SEARCH_LOOK_MS / 2 - 1); });
    expect(props.setActiveReadKey, 'the two halves are not yet the whole').not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
  });

  it('a tap in and out records nothing: the jump to the hit, a short stay, then away', () => {
    vi.useFakeTimers();
    const { props, landing, rerender } = onTheLanding();
    act(() => { fireEvent.scroll(page); });                        // the jump to the hit: no hand near it
    act(() => { vi.advanceTimersByTime(SEARCH_LOOK_MS - 1000); });
    rerender({ ...props, screen: 'search', letterId: 'grafted-in' });   // back to the results
    act(() => { vi.advanceTimersByTime(SEARCH_LOOK_MS * 2); });
    act(() => { fireEvent.touchMove(page); fireEvent.scroll(page); });  // the results' own scroll
    expect(props.setActiveReadKey).not.toHaveBeenCalled();
    expect(landing.current, 'kept for the return to the same hit').toBe('vot-letter:grafted-in');
  });

  /* 2026-12-27: reading Genesis 3, he looked a verse up: three seconds on the hit, and Continue reading was Isaiah 53, at Home and
     in the Bible. They go by the History, and it was not told that the visit was a look. */
  it('the History knows a look: Continue stays on the page he was reading until he reads the hit, and that is one visit', async () => {
    window.COL_BY_KEY = (await vi.importActual('../data/scripture-resolution.js')).COL_BY_KEY;   // Continue asks where a page stands
    HistoryStore._resetForTests({ forceLoaded: true });
    window.BOOKS = { genesis: { title: 'Genesis', chapters: [{ num: 3 }] }, isaiah: { title: 'Isaiah', chapters: [{ num: 53 }] } };
    let landing = /** @type {string | null} */ (null);
    const genesis = { ...baseProps(), screen: 'bible-ch', bookId: 'genesis', chapterNum: 3, fromSearch: false };
    const { rerender } = renderHook((p) => {
      const [, draw] = React.useState(0);
      const setLanding = (/** @type {any} */ v) => { landing = v; draw((n) => n + 1); };
      const { searchLook } = useReadingPositionNav({ ...p, tabField: (key) => (key === 'searchLanding' ? [landing, setLanding] : [null, null]) });
      useNavHistoryTracking({
        ...p, aside: searchLook || null, _findLetter: () => null, getStudyChapter: () => null,
        addToHistory: (entry, again) => HistoryStore.add(entry, undefined, again),
      });
    }, { initialProps: genesis });
    const goesOnWith = () => { const e = continueEntry(HistoryStore.list()); return e.bookId + ' ' + e.chapterNum; };
    expect(goesOnWith()).toBe('genesis 3');
    landing = 'bible-ch:isaiah:53';
    rerender({ ...genesis, bookId: 'isaiah', chapterNum: 53, fromSearch: true });
    expect(HistoryStore.list()[0], 'it has its row like any visit').toMatchObject({ bookId: 'isaiah', aside: true });
    expect(goesOnWith()).toBe('genesis 3');
    act(() => { fireEvent.touchMove(page); fireEvent.scroll(page); });
    expect(goesOnWith()).toBe('isaiah 53');
    expect(HistoryStore.list().map((e) => [e.bookId, 'aside' in e])).toEqual([['isaiah', false], ['genesis', false]]);
    delete window.BOOKS;
  });

  it('the look ends once: later scrolls on the same place do not arm it again', () => {
    const { props } = onTheLanding();
    act(() => { fireEvent.touchMove(page); fireEvent.scroll(page); });
    act(() => { fireEvent.wheel(page); fireEvent.scroll(page); });
    expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
  });

  it('a peek clone\'s scroll (a swipe toward the next letter) is not the page\'s', () => {
    const { props } = onTheLanding();
    const peek = document.createElement('div'); peek.setAttribute('inert', '');
    const clone = document.createElement('div'); clone.className = 'screen-scroll';
    peek.appendChild(clone); document.body.appendChild(peek);
    act(() => { fireEvent.touchMove(clone); fireEvent.scroll(clone); });
    expect(props.setActiveReadKey).not.toHaveBeenCalled();
    peek.remove();
  });
});
