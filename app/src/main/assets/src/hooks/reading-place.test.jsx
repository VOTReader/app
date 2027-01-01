// @ts-nocheck
/* Continue reading and the History: which page is the one he is reading, and which he only looked at. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, fireEvent, render } from '@testing-library/react';
import { useReadingPositionNav } from './use-reading-position-nav.js';
import { useNavHistoryTracking } from './use-nav-history-tracking.js';
import { continueEntry } from '../ui/screens/HomeScreen.jsx';
import { HistoryStore } from '../stores/history-store.js';
import { ProphecyCardsStore } from '../stores/prophecy-cards-store.js';
import { SEARCH_LOOK_MS, isSearchLook } from '../utils/search-visit.js';
import { useMarkAsRead } from './useMarkAsRead.js';
import { useHistory } from './use-history.js';
import { useSurprise } from './use-surprise.js';
import { usePageTurns } from './use-page-turns.js';
import { useReadingDwell } from './use-reading-dwell.js';
import { useScrollMemory } from './use-scroll-memory.js';
import { DEFAULT_TAB } from './use-tabs.js';
import { registerReadingList, openPatch, openReadingList } from '../utils/reading-list.js';
import { scrollKeyForTab, tabContentKey } from '../utils/tabs.js';
import { placeOfKey } from '../utils/reading-order.js';
import { COL_BY_LETTER_SC } from '../data/scripture-resolution.js';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { newRun } from '../data/plan-engine.js';
import '../ui/components/PlanMode.jsx';
import { useTour } from './use-tour.js';
import { useFromLetterStack } from './use-from-letter-stack.js';
import { TourController } from '../utils/tour-controller.js';
import { TOUR_LETTER } from '../utils/tour-steps.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { viewsOver } from '../utils/tab-view.js';

const own = vi.hoisted(() => (/** @type {any} */ real, /** @type {string} */ k) => (k in globalThis ? /** @type {any} */ (globalThis)[k] : real[k]));
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return own(real, 'COL_BY_KEY'); }, get COL_BY_LETTER_SC() { return own(real, 'COL_BY_LETTER_SC'); }, get COLLECTIONS() { return own(real, 'COLLECTIONS'); }, get _studies() { return own(real, '_studies'); }, get colLetterArr() { return own(real, 'colLetterArr'); }, get colPreface() { return own(real, 'colPreface'); } }; });

describe('the page he reads', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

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
    setBookId: vi.fn(),
    setChapterNum: vi.fn(),
    setScreen: vi.fn(),
    setGenreId: vi.fn(),
    setActiveReadKey: vi.fn(),
    setLastReadLetterMap: vi.fn(),
    setLastReadChapters: vi.fn(),
    getStudyById: vi.fn(() => null),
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

    it('a card closed by hand is still closed when the reader comes back (setAll used to drop false; ProphecyCard opens a card with nothing saved)', () => {
      const first = setup();
      first.result.current.prophecyCardStatesRef.current['chap-1:0:ot'] = false;
      first.result.current.prophecyCardStatesRef.current['chap-1:0:nt'] = true;
      act(() => { first.result.current.saveProphecyCardStates(); });
      expect(ProphecyCardsStore.getAll()).toEqual({ 'chap-1:0:ot': false, 'chap-1:0:nt': true });
      const again = setup();
      expect(again.result.current.prophecyCardStatesRef.current).toEqual({ 'chap-1:0:ot': false, 'chap-1:0:nt': true });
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

  // ── selectBibleCh ───────────────────────────────────────────────────────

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
  });

  // ── lastReadPlace (mw17 s15.1) ──────────────────────────────────────────

  describe('useReadingPositionNav — lastReadPlace, the page read last', () => {
    it('a letter, a study chapter, a Bible chapter, Matthew (matthew-ch, NOT bible-ch)', () => {
      expect(setup({ activeReadKey: 'vol:two', lastReadLetterMap: { two: 'the-wide-path' } }).result.current.lastReadPlace())
        .toEqual({ screen: 'vot-letter', letterId: 'the-wide-path' });
      expect(setup({ activeReadKey: 'bible-study-purity', lastReadChapters: { 'bible-study-purity': 'p1' } }).result.current.lastReadPlace())
        .toEqual({ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'p1' });
      expect(setup({ activeReadKey: 'genesis', lastReadChapters: { genesis: 4 } }).result.current.lastReadPlace())
        .toEqual({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 4 });
      expect(setup({ activeReadKey: 'matthew', lastReadChapters: { matthew: 5 } }).result.current.lastReadPlace())
        .toEqual({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5 });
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

    it('arms a letter screen under its vol: key via COL_BY_LETTER_SC', () => {
      const { props } = setup({ screen: 'vot-letter', letterId: 'grafted-in' });
      const [key, commitFn] = props.setActiveReadKey.mock.calls[0];
      expect(key).toBe('vol:two');
      commitFn();
      const updater = props.setLastReadLetterMap.mock.calls[0][0];
      expect(updater({})).toEqual({ two: 'grafted-in' });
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
    });

    it('NEVER arms from non-reading screens — a home/journal/settings detour cannot move the dot', () => {
      for (const screen of ['home', 'journal-viewer', 'journal-editor', 'settings', 'library', 'notes-index', 'search']) {
        const { props } = setup({ screen, bookId: 'proverbs', chapterNum: 2, letterId: 'grafted-in' });
        expect(props.setActiveReadKey).not.toHaveBeenCalled();
      }
    });

    it('arms once per place — an unrelated re-render does not re-arm', () => {
      const props = { ...baseProps(), screen: 'bible-ch', bookId: 'proverbs', chapterNum: 2 };
      const { rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
      rerender({ ...props, activeReadKey: 'proverbs' }); // unrelated prop churn
      expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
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

    it('the next chapter is reading again: it arms once and retires the landing', () => {
      const tabField = tabFieldWith('bible-ch:proverbs:2');
      const props = { ...baseProps(), tabField, fromSearch: true, screen: 'bible-ch', bookId: 'proverbs', chapterNum: 2 };
      const { rerender } = renderHook((p) => useReadingPositionNav(p), { initialProps: props });
      rerender({ ...props, chapterNum: 3 });
      expect(props.setActiveReadKey).toHaveBeenCalledTimes(1);
      expect(props.setActiveReadKey.mock.calls[0][0]).toBe('proverbs');
      expect(tabField.setters.searchLanding).toHaveBeenCalledWith(null);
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

    /* 2026-12-27: reading Genesis 3, he looked a verse up: three seconds on the hit, and Continue reading was Isaiah 53, at Home and
       in the Bible. They go by the History, and it was not told that the visit was a look. */
    it.each([['fromSearch'], ['fromSurprise']])('the History knows a look (%s): Continue stays on the page he was reading until he reads the one opened, and that is one visit', async (by) => {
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
      rerender({ ...genesis, bookId: 'isaiah', chapterNum: 53, [by]: true });
      expect(HistoryStore.list()[0], 'it has its row like any visit').toMatchObject({ bookId: 'isaiah', aside: true });
      expect(goesOnWith()).toBe('genesis 3');
      act(() => { fireEvent.touchMove(page); fireEvent.scroll(page); });
      expect(goesOnWith()).toBe('isaiah 53');
      expect(HistoryStore.list().map((e) => [e.bookId, 'aside' in e])).toEqual([['isaiah', false], ['genesis', false]]);
      delete window.BOOKS;
    });
  });
});

describe('a letter found by search', () => {
  const PLACE = { screen: 'vot-letter', bookId: null, chapterNum: null, letterId: 'grafted-in', studyId: null, studyChapterId: null };
  const DONE = { words: 900, activeMs: 95000, coverage: 0.96 };

  let prev;
  beforeEach(() => {
    prev = { COL_BY_KEY: window.COL_BY_KEY, COL_BY_LETTER_SC: window.COL_BY_LETTER_SC };
    window.COL_BY_KEY = new Map([['two', { volKey: 'two', letterScreen: 'vot-letter' }]]);
    window.COL_BY_LETTER_SC = new Map([['vot-letter', { volKey: 'two', letterScreen: 'vot-letter' }]]);
    window.__onReadingComplete = null;
  });
  afterEach(() => {
    window.COL_BY_KEY = prev.COL_BY_KEY;
    window.COL_BY_LETTER_SC = prev.COL_BY_LETTER_SC;
    window.__onReadingComplete = null;
    vi.useRealTimers();
  });

  /** The letter a hit opened: App's landing and arm, the routes' tracker gate, the view's bridge. */
  function Reader({ app, onMarkRead }) {
    const field = React.useState('vot-letter:grafted-in');
    const { searchLanding } = useReadingPositionNav({
      ...app, ...PLACE, fromSearch: true,
      tabField: (key) => (key === 'searchLanding' ? field : [null, null]),
    });
    const look = isSearchLook({ ...PLACE, fromSearch: true, searchLanding });
    useMarkAsRead(look ? false : true, onMarkRead, 'v1:volume-two:grafted-in');
    return <div className="screen-scroll" data-testid="page" />;
  }

  const mount = () => {
    const app = {
      activeReadKey: null, lastReadLetterMap: {}, lastReadChapters: {},
      setLetterId: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(), setScreen: vi.fn(), setGenreId: vi.fn(),
      setActiveReadKey: vi.fn(), setLastReadLetterMap: vi.fn(), setLastReadChapters: vi.fn(),
      getStudyById: () => null, selectStudy: vi.fn(), selectStudyChapter: vi.fn(),
    };
    const onMarkRead = vi.fn();
    const view = render(<Reader app={app} onMarkRead={onMarkRead} />);
    return { ...view, app, onMarkRead, page: view.getByTestId('page') };
  };
  /** The tracker's completion: it fires the bridge if a reading view holds it. */
  const complete = () => act(() => { if (window.__onReadingComplete) window.__onReadingComplete(DONE); });

  describe('a letter found by search and then read counts', () => {
    it('scrolled by the reader, then finished: a read and the resume point', () => {
      const { app, onMarkRead, page } = mount();
      expect(window.__onReadingComplete, 'the look: the tracker is off').toBe(null);
      act(() => { fireEvent.touchMove(page); fireEvent.scroll(page); });
      complete();
      expect(onMarkRead).toHaveBeenCalledWith(DONE);
      expect(app.setActiveReadKey.mock.calls.map((c) => c[0])).toEqual(['vol:two']);
    });

    it('a page that fits the screen is read without a scroll: the stay, then finished', () => {
      vi.useFakeTimers();
      const { app, onMarkRead } = mount();
      act(() => { vi.advanceTimersByTime(SEARCH_LOOK_MS); });
      complete();
      expect(onMarkRead).toHaveBeenCalledWith(DONE);
      expect(app.setActiveReadKey).toHaveBeenCalledTimes(1);
    });

    it('a tap in and out still records nothing', () => {
      vi.useFakeTimers();
      const { app, onMarkRead, page, unmount } = mount();
      act(() => { fireEvent.scroll(page); });                         // the jump to the hit
      act(() => { vi.advanceTimersByTime(SEARCH_LOOK_MS - 2000); });
      complete();
      unmount();
      expect(onMarkRead).not.toHaveBeenCalled();
      expect(app.setActiveReadKey).not.toHaveBeenCalled();
    });
  });
});

describe('what the History says', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  // ── Global stubs ────────────────────────────────────────────────────────
  // The hook reads MATTHEW / BOOKS / COL_BY_LETTER_SC as bare-name globals
  // (cross-bundle pattern documented in the hook header). In jsdom,
  // `window === globalThis`, so writing to `window.X` exposes the value as
  // a bare name AND keeps the typecheck clean (globals.generated.d.ts has
  // a `Window { [key: string]: any }` index signature but no parallel
  // augmentation on `globalThis`). vitest.setup.js's bridge stubs use the
  // same pattern for the same reason.
  let _prevMATTHEW, _prevBOOKS, _prevCOL_BY_LETTER_SC;

  beforeEach(() => {
    _prevMATTHEW = window.MATTHEW;
    _prevBOOKS = window.BOOKS;
    _prevCOL_BY_LETTER_SC = window.COL_BY_LETTER_SC;

    window.MATTHEW = {
      chapters: [
        { num: 1, title: 'Matthew Ch 1' },
        { num: 5, title: 'The Sermon on the Mount' },
        { num: 22, title: 'The Greatest Commandment' },
      ],
    };
    window.BOOKS = {
      genesis: {
        title: 'Genesis',
        chapters: [
          { num: 1, title: 'In the Beginning' },
          { num: 2, title: 'The Garden' },
        ],
      },
      psalms: {
        title: 'Psalms',
        chapters: [
          { num: 23, title: 'The Lord is my Shepherd' },
        ],
      },
    };
    // Map<letterScreen, { volKey, indexScreen }>
    window.COL_BY_LETTER_SC = new Map([
      ['vol-two-letter', { volKey: 'two', indexScreen: 'vol-two-idx' }],
      ['wtlb1-letter', { volKey: 'wtlb1', indexScreen: 'wtlb1-idx' }],
    ]);
  });

  afterEach(() => {
    window.MATTHEW = _prevMATTHEW;
    window.BOOKS = _prevBOOKS;
    window.COL_BY_LETTER_SC = _prevCOL_BY_LETTER_SC;
  });

  // ── Helpers ─────────────────────────────────────────────────────────────
  // Sane defaults so each test only needs to override the props it cares
  // about. addToHistory is always a fresh vi.fn() per test (created at
  // renderHook time below).
  const baseProps = () => ({
    screen: 'home',
    bookId: null,
    chapterNum: null,
    letterId: null,
    studyId: null,
    studyChapterId: null,
    addToHistory: vi.fn(),
    _findLetter: vi.fn(() => null),
    getStudyById: vi.fn(() => null),
    getStudyChapter: vi.fn(() => null),
  });

  describe('useNavHistoryTracking — a page a link opened', () => {
    it('from the middle of another is recorded as an aside; any other visit says nothing of it', () => {
      const visit = (/** @type {any} */ aside) => {
        const props = { ...baseProps(), screen: 'matthew-ch', chapterNum: 5, aside };
        renderHook(() => useNavHistoryTracking(props));
        return props.addToHistory.mock.calls[0][0];
      };
      expect(visit(true).aside).toBe(true);
      expect(visit(null)).not.toHaveProperty('aside');
    });

    it('a look that became reading is recorded once more, as one he stayed on, and only once', () => {
      const props = { ...baseProps(), screen: 'matthew-ch', chapterNum: 5 };
      const h = renderHook((/** @type {any} */ p) => useNavHistoryTracking({ ...props, ...p }), { initialProps: { aside: true } });
      h.rerender({ aside: true });
      expect(props.addToHistory).toHaveBeenCalledTimes(1);
      h.rerender({ aside: false }); h.rerender({ aside: false }); h.rerender({ aside: true });
      expect(props.addToHistory).toHaveBeenCalledTimes(2);
      expect(props.addToHistory.mock.calls[1][0].aside).toBe(false);
      expect(props.addToHistory.mock.calls.map((/** @type {any[]} */ c) => !!c[1]), 'the second tells the same visit anew').toEqual([false, true]);
    });

    /* 2026-12-27: past three minutes on it, Mark as read sent Continue on to the page after the one the link had opened, or
       (marked first, read on after) left it on that page, read to its end; the page he had left in its middle was gone. */
    it('Continue: a look, then the page he stays on, and once that is read the page he left for it', () => {
      HistoryStore._resetForTests({ forceLoaded: true });
      window.BOOKS = { john: { title: 'John', chapters: [{ num: 3 }] }, mark: { title: 'Mark', chapters: [{ num: 1 }] } };
      const john = { bookId: 'john', chapterNum: 3, aside: null }, mark = { bookId: 'mark', chapterNum: 1, aside: true };
      const h = renderHook((/** @type {any} */ p) => useNavHistoryTracking({ ...baseProps(), screen: 'bible-ch', addToHistory: (e) => HistoryStore.add(e), ...p }), { initialProps: john });
      const goesOnWith = () => { const e = continueEntry(HistoryStore.list()); return e.bookId + ' ' + e.chapterNum; };
      h.rerender(mark);
      expect(goesOnWith()).toBe('john 3');
      h.rerender({ ...mark, aside: false });
      expect(goesOnWith()).toBe('mark 1');
      HistoryStore.finish('mark', 1);
      expect(goesOnWith()).toBe('john 3');
    });
  });

  describe('useNavHistoryTracking — bible-ch branch', () => {
    it('records a chapter entry with the book title + chapter title from BOOKS', () => {
      const props = { ...baseProps(), screen: 'bible-ch', bookId: 'genesis', chapterNum: 2 };
      renderHook(() => useNavHistoryTracking(props));

      expect(props.addToHistory).toHaveBeenCalledTimes(1);
      expect(props.addToHistory).toHaveBeenCalledWith({
        type: 'chapter',
        bookId: 'genesis',
        bookTitle: 'Genesis',
        chapterNum: 2,
        chapterTitle: 'The Garden',
      });
    });
  });

  describe('useNavHistoryTracking — letter branch', () => {
    it('records a letter entry when COL_BY_LETTER_SC + _findLetter both hit', () => {
      const _findLetter = vi.fn((volKey) => {
        if (volKey === 'two') return { id: 'the-wide-path', title: 'The Wide Path', num: 1 };
        return null;
      });
      const props = {
        ...baseProps(),
        screen: 'vol-two-letter',
        letterId: 'the-wide-path',
        _findLetter,
      };
      renderHook(() => useNavHistoryTracking(props));

      expect(_findLetter).toHaveBeenCalledWith('two');
      expect(props.addToHistory).toHaveBeenCalledTimes(1);
      expect(props.addToHistory).toHaveBeenCalledWith({
        type: 'letter',
        letterId: 'the-wide-path',
        letterTitle: 'The Wide Path',
        letterNum: 1,
        volumeScreen: 'vol-two-idx',
      });
    });
  });

  describe('useNavHistoryTracking — bible-study-chapter branch', () => {
    it('records the study visit even when a STALE letterId lingers from a prior letter (owner report 2026-08-09)', () => {
      // The real app never clears letterId on study navigation, so after any
      // letter visit it is non-null forever. The old `else if (letterId)`
      // branch ordering swallowed the study screen: COL_BY_LETTER_SC has no
      // 'bible-study-chapter' entry, so NOTHING recorded and the study branch
      // was unreachable. This is why "several attempts" (all aimed at lazy
      // corpus timing) never fixed it.
      const study = { id: 'purity', slug: 'purity', title: 'Purity', chapters: [] };
      const chapter = { id: 'ch1', num: 1, title: 'Chapter One' };
      const props = {
        ...baseProps(),
        screen: 'bible-study-chapter',
        letterId: 'the-wide-path',        // stale from an earlier letter visit
        studyId: 'purity',
        studyChapterId: 'ch1',
        getStudyById: vi.fn(() => study),
        getStudyChapter: vi.fn(() => chapter),
      };
      renderHook(() => useNavHistoryTracking(props));

      expect(props.addToHistory).toHaveBeenCalledTimes(1);
      expect(props.addToHistory).toHaveBeenCalledWith(expect.objectContaining({ type: 'study-chapter', studyId: 'purity' }));
    });
  });

  describe('useNavHistoryTracking — late-arriving lazy corpus (RED)', () => {
    it('records the bible chapter once BOOKS finishes loading under a stable nav state', () => {
      const addToHistory = vi.fn();
      const props = {
        ...baseProps(), addToHistory,
        screen: 'bible-ch', bookId: 'genesis', chapterNum: 1,
      };
      const saved = window.BOOKS;
      window.BOOKS = undefined;             // cold boot: saved-tab restore beats the corpus
      const { rerender } = renderHook((p) => useNavHistoryTracking(p), { initialProps: props });
      expect(addToHistory).not.toHaveBeenCalled();

      window.BOOKS = saved;                 // corpus lands; App re-renders (corpus version bump)
      rerender({ ...props });
      expect(addToHistory).toHaveBeenCalledWith({
        type: 'chapter', bookId: 'genesis', bookTitle: 'Genesis', chapterNum: 1, chapterTitle: 'In the Beginning',
      });
    });

    it('records the study chapter once the STUDIES lookups start resolving', () => {
      const addToHistory = vi.fn();
      const getStudyById = vi.fn(() => null);      // corpus not up yet
      const getStudyChapter = vi.fn(() => null);
      const props = {
        ...baseProps(), addToHistory, getStudyById, getStudyChapter,
        screen: 'bible-study-chapter', studyId: 's1', studyChapterId: 'c1',
      };
      const { rerender } = renderHook((p) => useNavHistoryTracking(p), { initialProps: props });
      expect(addToHistory).not.toHaveBeenCalled();

      rerender({
        ...props,
        getStudyById: vi.fn(() => ({ title: 'Lamb of God', slug: 'lamb-of-god' })),
        getStudyChapter: vi.fn(() => ({ title: 'The Passover', num: 3 })),
      });
      expect(addToHistory).toHaveBeenCalledWith({
        type: 'study-chapter', studyId: 's1', studyChapterId: 'c1',
        studyTitle: 'Lamb of God', studySlug: 'lamb-of-god', chapterTitle: 'The Passover', chapterNum: 3,
      });
    });
  });
});

describe('the History kept', () => {
  beforeEach(() => {
    localStorage.clear();
    // W2.3b: HistoryStore (IDB-backed) is the source of truth. Tests
    // bypass async hydration via forceLoaded — without this, IDB-mode
    // pending state would return a fresh [] from copyDefault on every
    // useSyncExternalStore getSnapshot call, triggering an infinite
    // re-render loop.
    HistoryStore._resetForTests({ forceLoaded: true });
  });

  describe('useHistory — addToHistory (the gate)', () => {
    it('does NOT record when historyEnabled = false (gate guard)', () => {
      const { result } = renderHook(() => useHistory(false));

      act(() => {
        result.current.addToHistory({ type: 'chapter', bookId: 'matthew', chapterNum: 5 });
      });

      expect(result.current.readHistory).toEqual([]);
    });

    it('caps the history at 2000 entries (silent eviction at the tail)', () => {
      // The cap is a documented behavior — tail entries get evicted
      // silently when adding past 2000. This test verifies the cap kicks
      // in: length stays at 2000, the new entry is at index 0, and the
      // last surviving entry is the original seed[1998] (since the prepend
      // pushed seed[1999] off the tail).
      const seed = Array.from({ length: 2000 }, (_, i) => ({
        type: 'chapter',
        bookId: 'matthew',
        chapterNum: 1,
        key: 'ch:matthew:1',
        ts: i,  // ts: 0..1999; seed[0] is OLDEST by ts (but at front of array)
      }));
      HistoryStore._cache = /** @type {any} */ (seed);

      const { result } = renderHook(() => useHistory(true));
      expect(result.current.readHistory.length).toBe(2000);

      act(() => {
        result.current.addToHistory({ type: 'chapter', bookId: 'matthew', chapterNum: 99 });
      });

      // Cap held + newest entry at front.
      expect(result.current.readHistory.length).toBe(2000);
      expect(result.current.readHistory[0].chapterNum).toBe(99);
      // The prepend + slice(0, 2000) drops the LAST seeded entry from
      // the original tail. Last surviving = seed[1998] (ts: 1998).
      expect(result.current.readHistory[1999].ts).toBe(1998);
    });

    it('persists each add to HistoryStore', () => {
      const { result } = renderHook(() => useHistory(true));

      act(() => {
        result.current.addToHistory({ type: 'chapter', bookId: 'matthew', chapterNum: 5 });
      });

      // W2.3b: persistence is now IDB-backed via HistoryStore; the
      // assertion shifts from "LS has the entry" to "store has it."
      const persisted = HistoryStore.list();
      expect(persisted.length).toBe(1);
      expect(persisted[0].bookId).toBe('matthew');
    });
  });

  describe('useHistory — Hidden Manna stays out of every list (hm1)', () => {
    it('filters Hidden Manna visits already stored, without deleting them', () => {
      const seed = [
        { type: 'letter', letterId: 'woe-to-dallas', letterTitle: 'Woe to Dallas', volumeScreen: null, key: 'lt:woe-to-dallas', ts: 3 },
        { type: 'letter', letterId: 'the-wide-path', letterTitle: 'The Wide Path', volumeScreen: 'vol-two-idx', key: 'lt:the-wide-path', ts: 2 },
        { type: 'chapter', bookId: 'matthew', chapterNum: 5, key: 'ch:matthew:5', ts: 1 },
      ];
      HistoryStore._cache = /** @type {any} */ (seed);
      const { result, rerender } = renderHook(() => useHistory(true));
      expect(result.current.readHistory.map((e) => e.key)).toEqual(['lt:the-wide-path', 'ch:matthew:5']);
      const first = result.current.readHistory;
      rerender();
      expect(result.current.readHistory).toBe(first);            // a stable snapshot (no render loop)
      expect(HistoryStore.list()).toHaveLength(3);                // stored records untouched
    });
  });
});

describe('Surprise me', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  let _prevMATTHEW, _prevBBL, _prev_studies, _prevCOLLECTIONS, _prevCOL_BY_KEY, _prevColLetterArr, _prevColPreface;
  let _prevRandom, _prevGetRandomValues;

  beforeEach(() => {
    _prevMATTHEW = window.MATTHEW;
    _prevBBL = window.BIBLE_BOOK_LIST;
    _prev_studies = window._studies;
    _prevCOLLECTIONS = window.COLLECTIONS;
    _prevCOL_BY_KEY = window.COL_BY_KEY;
    _prevColLetterArr = window.colLetterArr;
    _prevColPreface = window.colPreface;
    _prevRandom = Math.random;
    _prevGetRandomValues = window.crypto && window.crypto.getRandomValues;
    window.MATTHEW = { chapters: [{ num: 1 }, { num: 5 }] };
    window.BIBLE_BOOK_LIST = [{ id: 'genesis', chapters: [{ num: 1 }] }];
    window._studies = () => [
      { id: 's-ok', chapters: [{ id: 'ok-1' }] },
      { id: 's-locked', locked: true, chapters: [{ id: 'x' }] },
      { id: 's-empty', chapters: [] },
    ];
    window.COLLECTIONS = [
      { volKey: 'two', surpriseType: 'letter', letterScreen: 'vot-letter' },
      { volKey: 'no-surprise' /* no surpriseType — filtered */ },
    ];
    window.COL_BY_KEY = new Map([['two', { volKey: 'two', letterScreen: 'vot-letter' }]]);
    window.colLetterArr = (col) => col?.volKey === 'two' ? [{ id: 'wide' }] : [];
    window.colPreface = () => null; // no preface in baseline; specific tests opt in.
  });

  afterEach(() => {
    window.MATTHEW = _prevMATTHEW;
    window.BIBLE_BOOK_LIST = _prevBBL;
    window._studies = _prev_studies;
    window.COLLECTIONS = _prevCOLLECTIONS;
    window.COL_BY_KEY = _prevCOL_BY_KEY;
    window.colLetterArr = _prevColLetterArr;
    window.colPreface = _prevColPreface;
    Math.random = _prevRandom;
    if (window.crypto && _prevGetRandomValues) {
      window.crypto.getRandomValues = _prevGetRandomValues;
    }
  });

  const baseProps = () => ({
    setSurpriseAnchor: vi.fn(),
    setFromSurprise: vi.fn(),
    setBookId: vi.fn(),
    setChapterNum: vi.fn(),
    setScreen: vi.fn(),
    setLetterId: vi.fn(),
    setStudyId: vi.fn(),
    setStudyChapterId: vi.fn(),
    setSearchLanding: vi.fn(),
  });

  // Force _randomIndex to deterministically return `idx` for any pool. Stubs
  // both crypto.getRandomValues (the production path) AND Math.random (the
  // fallback) so the test passes regardless of which branch runs.
  //
  // Pool order for baseline setup: [matthew × 2, bible × 1, study × 1, col × 1] = 5
  // items (locked + empty studies filtered, no-surprise collection filtered).
  const setRandomIndex = (idx, poolLen) => {
    // crypto path: rejection-sample acceptCeiling for the given pool size;
    // idx is < poolLen ≤ acceptCeiling, so idx is always in the accept zone.
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues = (buf) => { buf[0] = idx; return buf; };
    }
    // Math.random fallback: floor(idx/poolLen * poolLen) === idx.
    Math.random = () => idx / poolLen;
  };

  describe('useSurprise — branch dispatch', () => {
    it('bible branch: setBookId(bookId) + chapter + screen=bible-ch', () => {
      const props = baseProps();
      const { result } = renderHook(() => useSurprise(props));
      setRandomIndex(2, 5);  // 3rd item: bible genesis ch 1
      act(() => { result.current.handleSurprise(); });
      expect(props.setBookId).toHaveBeenCalledWith('genesis');
      expect(props.setChapterNum).toHaveBeenCalledWith(1);
      expect(props.setScreen).toHaveBeenCalledWith('bible-ch');
    });

    it('study branch: the study and its part, as a look', () => {
      const props = baseProps();
      const { result } = renderHook(() => useSurprise(props));
      setRandomIndex(3, 5);  // 4th item: study s-ok / ok-1
      act(() => { result.current.handleSurprise(); });
      expect(props.setStudyChapterId).toHaveBeenCalledWith('ok-1');
      expect(props.setSearchLanding).toHaveBeenCalledWith('bible-study-chapter:s-ok:ok-1');
    });

    it('col-letter branch: the letter, as a look (his place moves once he reads it)', () => {
      const props = baseProps();
      const { result } = renderHook(() => useSurprise(props));
      setRandomIndex(4, 5);  // 5th item: col two / wide
      act(() => { result.current.handleSurprise(); });
      expect(props.setLetterId).toHaveBeenCalledWith('wide');
      expect(props.setFromSurprise).toHaveBeenCalledWith(true); // UX1: flagged on every branch
      expect(props.setScreen).toHaveBeenCalledWith('vot-letter');
      expect(props.setSearchLanding).toHaveBeenCalledWith('vot-letter:wide');
    });
  });

  describe('useSurprise — pool filtering', () => {
    it('locked + empty studies are filtered from the pool', () => {
      // s-locked + s-empty are excluded; only s-ok shows up. With 5 items
      // total, the study slot is exactly index 3 — if filter were broken,
      // index 3 would be a locked/empty entry and call selectStudyChapter
      // with wrong ids.
      const props = baseProps();
      const { result } = renderHook(() => useSurprise(props));
      setRandomIndex(3, 5);
      act(() => { result.current.handleSurprise(); });
      expect(props.setStudyChapterId).toHaveBeenCalledWith('ok-1');
      expect(props.setSearchLanding).toHaveBeenCalledWith('bible-study-chapter:s-ok:ok-1');
    });

    /* s05.3: the cold-start tap said nothing and picked nothing; a second tap worked. */
    it('a cold-start tap says it is loading, then makes the pick once the readings land', async () => {
      window.MATTHEW = undefined;
      window.BIBLE_BOOK_LIST = undefined;
      window._studies = () => [];
      window.COLLECTIONS = [];
      window.__loadBibleCorpus = vi.fn(async () => {
        window.BIBLE_BOOK_LIST = [{ id: 'genesis', chapters: [{ num: 1 }] }];
      });
      const props = baseProps();
      const { result } = renderHook(() => useSurprise(props));
      act(() => { result.current.handleSurprise(); });
      expect(document.getElementById('vot-toast-wait').textContent).toBe('Loading the readings…');
      expect(props.setScreen).not.toHaveBeenCalled();
      await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
      expect(props.setBookId).toHaveBeenCalledWith('genesis');
      expect(props.setScreen).toHaveBeenCalledWith('bible-ch');
      expect(document.getElementById('vot-toast-wait').classList.contains('show')).toBe(false);
      delete window.__loadBibleCorpus;
    });
  });
});

describe('a plan that loads late', () => {
  const S = /** @type {any} */ (ReadingPlanStore); /** @type {any} */ (globalThis).ReadingPlanStore = ReadingPlanStore;
  const run = { ...newRun({ id: 'r1', plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: [1, 2, 3, 4].map((n) => ({ k: 'genesis:' + n, w: 500 })) }], pace: { mode: 'days', n: 2 } }, new Date(2026, 11, 22)) };
  const inPlan = () => ({ ...DEFAULT_TAB, screen: 'reading-plans', ...openPatch({ ...DEFAULT_TAB, screen: 'reading-plans' }, 'plan:r1:0', /** @type {any} */ (placeOfKey('genesis:2'))) });
  const app = (/** @type {any} */ first) => renderHook(() => { const [tab, setTab] = React.useState(first); const at = usePageTurns({ activeTab: tab, updateActiveTab: (p) => setTab((/** @type {any} */ t) => ({ ...t, ...(typeof p === 'function' ? p(t) : p) })) }); return { tab, at, setTab }; });

  describe('a tab in a plan, on a start where the plans load late', () => {
    beforeEach(() => { S._resetForTests(); S._state = 'degraded'; });

    it('is in its plan once they have loaded', () => {
      const early = app(inPlan());
      expect([early.result.current.tab.listId, early.result.current.at.inList]).toEqual(['plan:r1:0', false]);
      S._rebaseAndPromote([run]);
      const again = app(early.result.current.tab);
      expect([again.result.current.tab.listId, again.result.current.at.inList]).toEqual(['plan:r1:0', true]);
    });

    it('has left it when the reader went elsewhere meanwhile, or the plan is not there', () => {
      const early = app(inPlan());
      act(() => early.result.current.setTab((/** @type {any} */ t) => ({ ...t, screen: 'home', navOrigin: null, fromLetterStack: [] })));
      expect(early.result.current.tab.listId).toBe(null);
      const waits = app(inPlan());
      S._rebaseAndPromote([]);
      expect(app(waits.result.current.tab).result.current.tab.listId).toBe(null);
    });
  });
});

describe('a page in a plan', () => {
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
    it.each(['inList', 'aside'])('%s: leaves Continue reading where it was, and the day still counts', (how) => {
      const setKey = vi.fn(); const setLast = vi.fn();
      renderHook(() => useReadingPositionNav(/** @type {any} */ ({ ...nav, [how]: true, activeReadKey: 'exodus', lastReadLetterMap: {}, lastReadChapters: { exodus: 4 }, setActiveReadKey: setKey, setLastReadChapters: setLast, setLastReadLetterMap: setLast, getStudyById: () => null })));
      expect(setKey).toHaveBeenCalledTimes(1); expect(setKey.mock.calls[0][2]).toBe(true); expect(setLast).not.toHaveBeenCalled();
      const d = renderHook(() => useReadingDwell({ dwellMs: 1000, initialActiveReadKey: 'exodus' }));
      act(() => d.result.current.setActiveReadKey('list:genesis-16', null, true)); expect(d.result.current.activeReadKey).toBe('exodus');
      act(() => d.result.current.setActiveReadKey('genesis')); expect(d.result.current.activeReadKey).toBe('genesis');
    });
  });
});

describe('the tour', () => {
  const HERE = { screen: 'about', letterId: 'the-holy-spirit', views: { about: { page: 'do' } } };
  /** @type {any} */ let before;
  beforeEach(() => { before = window.navHandoff; window.navHandoff = navHandoff; TourController._resetForTests(); });
  afterEach(() => { window.navHandoff = before; TourController._resetForTests(); });

  /** An app of one tab, on the page About. */
  function app() {
    return renderHook(() => {
      const [tab, setTab] = React.useState(/** @type {any} */ ({ id: 't', fromLetterStack: [], ...HERE }));
      const put = (/** @type {string} */ k) => (/** @type {any} */ v) => setTab((/** @type {any} */ t) => ({ ...t, [k]: typeof v === 'function' ? v(t[k]) : v }));
      const nothing = () => {};
      // as the app does (use-page-turns.js): a page of About he is done with is let go
      const over = viewsOver(tab);
      React.useEffect(() => { if (over) put('views')({}); }, [over]);
      const way = useFromLetterStack({
        tabField: (k) => [tab[k] || null, put(k)], screen: tab.screen, letterId: tab.letterId,
        bookId: null, chapterNum: null, studyId: null, studyChapterId: null, journalEntryId: null,
        setScreen: put('screen'), setLetterId: put('letterId'),
        setBookId: nothing, setChapterNum: nothing, setStudyId: nothing, setStudyChapterId: nothing, setJournalEntryId: nothing,
      });
      useTour({
        goHome: () => put('screen')('home'), goScripturesHome: () => put('screen')('scriptures-home'),
        goJournalHub: () => put('screen')('journal-home'),
        setScreen: put('screen'), setLetterId: put('letterId'), pushFromLetter: way.pushFromLetter,
        tabState: { tabs: [tab], activeTabIdx: 0, setTabs: (/** @type {any[]} */ ts) => setTab(ts[0]), setActiveTabIdx: nothing,
          updateActiveTab: (/** @type {any} */ fn) => setTab((/** @type {any} */ t) => ({ ...t, ...fn(t) })) },
        withLivePlace: (/** @type {any} */ t) => t, forgetLivePlace: nothing,
      });
      return { tab, way };
    }).result;
  }

  describe('useTour, a task done by hand', () => {
    it('on the sample letter: he only looks at it, and Back is the list he came from, on his own letter', () => {
      const at = app();
      act(() => TourController.show('highlight'));
      expect(at.current.tab).toMatchObject({ screen: TOUR_LETTER.screen, letterId: TOUR_LETTER.id });
      expect(at.current.tab.views).toEqual({});
      act(() => TourController.take());
      expect(at.current.tab.screen).toBe(TOUR_LETTER.screen);
      expect(at.current.way.aside).toBe(true);          // History's row says so, and Continue passes it over
      expect(at.current.way.backActive).toBe(true);
      expect(at.current.way.backHint).toBe(null);       // no line of words comes over the line under his finger
      act(() => at.current.way.tapThroughBack());
      expect(at.current.tab).toMatchObject({ ...HERE, fromLetterStack: [] });
    });

    it('Done puts him back, with no way back left over', () => {
      const at = app();
      act(() => TourController.show('highlight'));
      act(() => TourController.next());
      expect(at.current.tab).toMatchObject({ ...HERE, fromLetterStack: [] });
    });
  });
});
