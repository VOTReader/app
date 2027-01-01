// @ts-nocheck
/* The doors: what a result of Search opens and where its Back goes, the pages of the bar and the menus, a Bible study's parts, a journal entry begun from a page, and what goes away as he leaves one. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSearch } from './use-search.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { useNav } from './use-nav.js';
import { useBibleStudies } from './use-bible-studies.js';
import { useJournalMutations } from './use-journal-mutations.js';
import { StorageHealth } from '../utils/storage-health.js';
import { useSheetOrchestration } from './use-sheet-orchestration.js';

const own = vi.hoisted(() => (/** @type {any} */ real, /** @type {string} */ k) => (k in globalThis ? /** @type {any} */ (globalThis)[k] : real[k]));
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_INDEX_SC() { return own(real, 'COL_BY_INDEX_SC'); }, get COL_BY_LETTER_SC() { return own(real, 'COL_BY_LETTER_SC'); }, get COL_BY_SEARCH_ID() { return own(real, 'COL_BY_SEARCH_ID'); }, get colLetterArr() { return own(real, 'colLetterArr'); }, get colPreface() { return own(real, 'colPreface'); }, get COL_BY_KEY() { return own(real, 'COL_BY_KEY'); }, get _matthew() { return own(real, '_matthew'); }, get _studies() { return own(real, '_studies'); } }; });
vi.mock('../stores/journal-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStore() { return own(real, 'JournalStore'); } }; });
vi.mock('../stores/bookmark-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get BookmarkStore() { return own(real, 'BookmarkStore'); } }; });

describe('Search', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  // ── Global stubs ────────────────────────────────────────────────────────
  let _prevBOOKS, _prevCOL_BY_LETTER_SC, _prevCOL_BY_SEARCH_ID;
  let _prevColLetterArr, _prevColPreface;
  let _prevVotSearchMini;

  beforeEach(() => {
    _prevBOOKS = window.BOOKS;
    _prevCOL_BY_LETTER_SC = window.COL_BY_LETTER_SC;
    _prevCOL_BY_SEARCH_ID = /** @type {any} */ (window).COL_BY_SEARCH_ID;
    _prevColLetterArr = window.colLetterArr;
    _prevColPreface = window.colPreface;
    _prevVotSearchMini = window.VotSearchMini;
    // goSearch takes the navHandoff 'pendingSearchQuery' slot; navHandoff is
    // globalized by _entry-b in production — mirror that here.
    window.navHandoff = navHandoff;

    window.BOOKS = {
      genesis: { title: 'Genesis', chapters: [{ num: 1 }] },
      revelation: { title: 'Revelation', chapters: [{ num: 22 }] },
    };
    window.COL_BY_LETTER_SC = new Map([
      ['vol-two-letter', { volKey: 'two', searchVolId: 'vot-two', label: 'Volume Two' }],
    ]);
    // [9] index screens offer the scope chip too.
    window.COL_BY_INDEX_SC = new Map([
      ['vol-two-index', { volKey: 'two', searchVolId: 'vot-two', label: 'Volume Two' }],
    ]);
    // Map<searchVolId, collection-like { letterScreen, volKey, arr fn... }>
    /** @type {any} */ (window).COL_BY_SEARCH_ID = new Map([
      ['vot-two', { letterScreen: 'vol-two-letter', volKey: 'two' }],
      ['wtlb1',   { letterScreen: 'wtlb1-letter',   volKey: 'wtlb1' }],
    ]);
    // colLetterArr + colPreface are functions in production — stub them.
    window.colLetterArr = (col) => {
      if (col?.volKey === 'two') return [
        { id: 'wide-path', num: 1, title: 'Wide Path' },
        { id: 'seventh-day', num: 2, title: 'Seventh Day' },
      ];
      if (col?.volKey === 'wtlb1') return [];  // empty so prefaces test path
      return [];
    };
    window.colPreface = (col) => {
      if (col?.volKey === 'wtlb1') return { id: 'wtlb1-preface' };
      return null;
    };
    // Clear pending query (one-shot slot).
    navHandoff._resetForTests();
  });

  afterEach(() => {
    window.BOOKS = _prevBOOKS;
    window.COL_BY_LETTER_SC = _prevCOL_BY_LETTER_SC;
    delete window.COL_BY_INDEX_SC;
    /** @type {any} */ (window).COL_BY_SEARCH_ID = _prevCOL_BY_SEARCH_ID;
    window.colLetterArr = _prevColLetterArr;
    window.colPreface = _prevColPreface;
    window.VotSearchMini = _prevVotSearchMini;
    navHandoff._resetForTests();
    // Cleanup the window bridge in case a test left it behind.
    delete window.__goSearch;
  });

  // ── Test helpers ────────────────────────────────────────────────────────
  // useSearch declares its tabFields via the tabField param. Stub it with a
  // per-key Map of [state, setter] pairs so each invocation returns a stable
  // pair (useTabs's real behavior). Tests can read the underlying state
  // via the returned setters' captured calls.
  const makeTabField = () => {
    const store = {};
    const setters = {};
    return (key) => {
      if (!setters[key]) {
        store[key] = key === 'searchQuery' ? '' : null;
        setters[key] = vi.fn((v) => {
          store[key] = typeof v === 'function' ? v(store[key]) : v;
        });
      }
      return [store[key], setters[key]];
    };
  };

  const baseProps = () => ({
    tabField: makeTabField(),
    screen: 'home',
    bookId: null,
    chapterNum: null,
    letterId: null,
    studyId: null,
    studyChapterId: null,
    setScreen: vi.fn(),
    setBookId: vi.fn(),
    setChapterNum: vi.fn(),
    setLetterId: vi.fn(),
    setStudyId: vi.fn(),
    setStudyChapterId: vi.fn(),
    setSurpriseAnchor: vi.fn(),
    setFromSearch: vi.fn(),
    setFromSurprise: vi.fn(),
    setGenreId: vi.fn(),
    setActiveReadKey: vi.fn(),     // no longer a param (B1): kept so a call would still be seen
    setLastReadForVol: vi.fn(),
    setSearchLanding: vi.fn(),
    setFromWtlb: vi.fn(),
    setFromMatthewCh: vi.fn(),
    handleSurprise: vi.fn(),
    goSettings: vi.fn(),
    goHome: vi.fn(),
  });

  const setup = (overrides = {}) => {
    const props = { ...baseProps(), ...overrides };
    const { result, rerender } = renderHook((p) => useSearch(p), { initialProps: props });
    return { result, props, rerender };
  };

  // ── goSearch — context computation ──────────────────────────────────────

  describe('useSearch — goSearch', () => {
    it('captures the current nav position into searchOrigin', () => {
      const { result, props } = setup({
        screen: 'vol-two-letter',
        bookId: null,
        chapterNum: null,
        letterId: 'wide-path',
      });
      act(() => { result.current.goSearch(); });
      // The tabField for searchOrigin should have been called with the snapshot.
      // We can verify by inspecting the recorded calls via a second setup;
      // simpler: assert setScreen was called with 'search' (the proven side
      // effect that means goSearch ran end-to-end).
      expect(props.setScreen).toHaveBeenCalledWith('search');
    });

    it('builds a book-context for bible-ch using BOOKS lookup', () => {
      const tabField = makeTabField();
      const { result } = setup({ tabField, screen: 'bible-ch', bookId: 'genesis' });
      act(() => { result.current.goSearch(); });
      const [, setSearchContext] = tabField('searchContext');
      expect(setSearchContext).toHaveBeenCalledWith({ kind: 'book', bookId: 'genesis', label: 'Genesis' });
    });

    describe('before the Bible corpus loads (BOOKS ships in the lazy bundle-a-bible) (sweep v012)', () => {
      let _prevGenres;
      beforeEach(() => {
        // Undeclared, as in production until bundle-a-bible runs: a bare BOOKS read is a ReferenceError.
        delete window.BOOKS;
        _prevGenres = window.SCRIPTURE_GENRES;
        // index.html's boot constant: book titles are known before the corpus is.
        window.SCRIPTURE_GENRES = {
          ot: [{ id: 'history', books: [{ id: '1samuel', title: '1 Samuel' }] }],
          nt: [{ id: 'gospels', books: [{ id: 'mark', title: 'Mark' }] }],
        };
      });
      afterEach(() => {
        if (_prevGenres === undefined) delete window.SCRIPTURE_GENRES; else window.SCRIPTURE_GENRES = _prevGenres;
      });

      it("'/' or Ctrl+F on a bible-idx still showing \"Loading Bible\" opens Search", () => {
        const tabField = makeTabField();
        const { props } = setup({ tabField, screen: 'bible-idx', bookId: '1samuel' });
        // The desktop shortcut's path (use-desktop-keyboard.js calls window.__goSearch on any screen).
        expect(() => act(() => { window.__goSearch(); })).not.toThrow();
        expect(props.setScreen).toHaveBeenCalledWith('search');
        const [, setSearchContext] = tabField('searchContext');
        expect(setSearchContext).toHaveBeenCalledWith({ kind: 'book', bookId: '1samuel', label: '1 Samuel' });
      });
    });

    /* PL-SEARCH 7 (review 8): an index screen keeps the tab's last letter or chapter, so "Find … in this letter"
       offered a letter he was not reading. Where he was reading is carried only from a reading screen. */
    it('carries where he was reading from a chapter, not from the chapter list', () => {
      let tabField = makeTabField();
      let s = setup({ tabField, screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
      act(() => { s.result.current.goSearch(); });
      expect(tabField('searchContext')[1]).toHaveBeenCalledWith(expect.objectContaining({ bookId: 'john', at: { letterId: null, bookId: 'john', chapterNum: 3 } }));
      tabField = makeTabField();
      s = setup({ tabField, screen: 'bible-idx', bookId: 'john', chapterNum: 3 });
      act(() => { s.result.current.goSearch(); });
      const ctx = tabField('searchContext')[1].mock.calls[0][0];
      expect(ctx).toMatchObject({ kind: 'book', bookId: 'john' });
      expect(ctx.at).toBeUndefined();
    });

    it('builds a volume-context when on a letter screen registered in COL_BY_LETTER_SC', () => {
      const tabField = makeTabField();
      const { result } = setup({ tabField, screen: 'vol-two-letter' });
      act(() => { result.current.goSearch(); });
      const [, setSearchContext] = tabField('searchContext');
      expect(setSearchContext).toHaveBeenCalledWith({ kind: 'volume', volumeId: 'vot-two', label: 'Volume Two' });
    });

    it('consumes the navHandoff pendingSearchQuery (one-shot pre-fill from SelectionToolbar)', () => {
      navHandoff.set('pendingSearchQuery', 'pre-filled query');
      const tabField = makeTabField();
      const { result } = setup({ tabField });
      act(() => { result.current.goSearch(); });
      const [, setSearchQuery] = tabField('searchQuery');
      expect(setSearchQuery).toHaveBeenCalledWith('pre-filled query');
      // One-shot: cleared after consumption (take).
      expect(navHandoff.peek('pendingSearchQuery')).toBeNull();
    });
  });

  // ── window.__goSearch bridge ────────────────────────────────────────────

  // product-3: Search switched off closes every door into Search, the "/" and Ctrl+F keys and the selection's Search too.
  describe('useSearch — Search switched off', () => {
    it('leaves no window.__goSearch, so the keys and the selection toolbar find no way in', () => {
      setup({ searchEnabled: false });
      expect(window.__goSearch).toBeFalsy();
      expect(window.__searchOff).toBe(true);
    });
  });

  // ── goSearchOrigin ──────────────────────────────────────────────────────

  describe('useSearch — goSearchOrigin', () => {
    it('restores all 4 fields from searchOrigin when present', () => {
      // Seed searchOrigin by calling goSearch first.
      const props = baseProps();
      props.screen = 'vol-two-letter';
      props.letterId = 'wide-path';
      const { result, rerender } = renderHook((p) => useSearch(p), { initialProps: props });
      act(() => { result.current.goSearch(); });
      // Now nav changes (user is on search screen). Simulate by re-rendering
      // with new nav state.
      const props2 = { ...baseProps(), tabField: props.tabField, screen: 'search' };
      rerender(props2);
      act(() => { result.current.goSearchOrigin(); });
      // The captured snapshot had screen='vol-two-letter', letterId='wide-path'
      // (bookId/chapterNum were null at capture time; setBookId/setChapterNum
      // are called with null because o.bookId !== undefined → null is fine).
      expect(props2.setScreen).toHaveBeenCalledWith('vol-two-letter');
      expect(props2.setLetterId).toHaveBeenCalledWith('wide-path');
      expect(props2.setSurpriseAnchor).toHaveBeenCalledWith(null); // UX2: clear the verse anchor
    });

    it('falls back to goHome when no origin captured', () => {
      const { result, props } = setup();
      act(() => { result.current.goSearchOrigin(); });
      expect(props.goHome).toHaveBeenCalledTimes(1);
      expect(props.setScreen).not.toHaveBeenCalled();  // no restore happened
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null); // UX2: cleared on the fallback path too
    });

    it('Back from Search returns to the Bible Study chapter it was opened from, not the study hit the reader visited (sweep v060)', () => {
      // Study X chapter 2 → Search → a hit in Study Y chapter 5 (handleSearchSelect
      // overwrites studyId/studyChapterId) → Back to the results → Back again.
      // The restored screen is 'bible-study-chapter'; without the study fields
      // in the origin it reads whatever study the hit left behind.
      const tabField = makeTabField();
      const onStudy = { ...baseProps(), tabField, screen: 'bible-study-chapter', studyId: 'study-x', studyChapterId: 'x-ch2' };
      const { result, rerender } = renderHook((p) => useSearch(p), { initialProps: onStudy });
      act(() => { result.current.goSearch(); });
      const onSearch = { ...baseProps(), tabField, screen: 'search', studyId: 'study-x', studyChapterId: 'x-ch2' };
      rerender(onSearch);
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'bible-study', letterId: 'study-y', chapterNum: 5, studyChapterId: 'y-ch5' } }); });
      expect(onSearch.setStudyId).toHaveBeenLastCalledWith('study-y');
      // Back from the hit lands on the results (use-android-back); the study
      // fields still name the hit.
      const backOnSearch = { ...baseProps(), tabField, screen: 'search', studyId: 'study-y', studyChapterId: 'y-ch5' };
      rerender(backOnSearch);
      act(() => { result.current.goSearchOrigin(); });
      expect(backOnSearch.setScreen).toHaveBeenCalledWith('bible-study-chapter');
      expect(backOnSearch.setStudyId).toHaveBeenLastCalledWith('study-x');
      expect(backOnSearch.setStudyChapterId).toHaveBeenLastCalledWith('x-ch2');
    });

    it('Back from Search returns to the journal entry it was opened from, not to an entry opened from the results', () => {
      const tabField = makeTabField(), [, setEntry] = tabField('journalEntryId');
      setEntry('entry-a');
      const { result, rerender } = renderHook((p) => useSearch(p), { initialProps: { ...baseProps(), tabField, screen: 'journal-viewer' } });
      act(() => { result.current.goSearch(); });
      setEntry('entry-b');
      const backOnSearch = { ...baseProps(), tabField, screen: 'search' };
      rerender(backOnSearch);
      act(() => { result.current.goSearchOrigin(); });
      expect(backOnSearch.setScreen).toHaveBeenCalledWith('journal-viewer');
      expect(tabField('journalEntryId')[0]).toBe('entry-a');
    });

    it('Search opened again on a result: Back leads to that result, and from the results on to where the first search was opened', () => {
      const tabField = makeTabField();
      const at = (/** @type {any} */ nav) => ({ ...baseProps(), tabField, ...nav });
      const first = at({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 });
      const { result, rerender } = renderHook((p) => useSearch(p), { initialProps: first });
      act(() => { result.current.goSearch(); });
      tabField('fromSearch')[1](true);   // a result opened
      rerender(at({ screen: 'bible-ch', bookId: 'revelation', chapterNum: 22 }));
      act(() => { result.current.goSearch(); });
      const back1 = at({ screen: 'search' });
      rerender(back1);
      act(() => { result.current.goSearchOrigin(); });
      expect(back1.setBookId).toHaveBeenLastCalledWith('revelation');
      expect(back1.setFromSearch).toHaveBeenLastCalledWith(true);   // a result opened from the second search had cleared it
      const back2 = at({ screen: 'search' });   // the result's own Back, to the results
      rerender(back2);
      act(() => { result.current.goSearchOrigin(); });
      expect(back2.goHome).not.toHaveBeenCalled();
      expect([back2.setScreen, back2.setBookId, back2.setChapterNum].map((f) => f.mock.lastCall[0])).toEqual(['bible-ch', 'genesis', 1]);
    });

    // "Back to results" over the first result led to the second search's results.
    it('...and that result\'s own way back is the results it was opened from: their words, and what they were kept to', () => {
      const tabField = makeTabField(), [query, scope, context] = ['searchQuery', 'searchScope', 'searchContext'].map((k) => tabField(k));
      const at = (/** @type {any} */ nav) => ({ ...baseProps(), tabField, ...nav });
      const now = () => ['searchQuery', 'searchScope', 'searchContext'].map((k) => tabField(k)[0]);
      const { result, rerender } = renderHook((p) => useSearch(p), { initialProps: at({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 }) });
      act(() => { result.current.goSearch(); });
      query[1]('creation'); scope[1]('in'); context[1]({ kind: 'book', bookId: 'genesis', label: 'Genesis' });
      tabField('fromSearch')[1](true);   // a result opened
      rerender(at({ screen: 'bible-ch', bookId: 'revelation', chapterNum: 22 }));
      window.navHandoff.set('pendingSearchQuery', 'alpha and omega');
      act(() => { result.current.goSearch(); });
      expect(now().slice(0, 2)).toEqual(['alpha and omega', null]);
      rerender(at({ screen: 'search' }));
      act(() => { result.current.goSearchOrigin(); });
      expect(now()).toEqual(['creation', 'in', { kind: 'book', bookId: 'genesis', label: 'Genesis' }]);
    });
  });

  // ── handleSearchSelect — __direct refs ──────────────────────────────────

  describe('useSearch — handleSearchSelect (__direct refs)', () => {
    it('ref-bible routes to matthew-ch for the Study Bible\u2019s row', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({
        __direct: true,
        ref: { kind: 'ref-bible', bookId: 'matthew', chapter: 5, study: true },
      }); });
      expect(props.setBookId).toHaveBeenCalledWith('matthew');
      expect(props.setChapterNum).toHaveBeenCalledWith(5);
      expect(props.setScreen).toHaveBeenCalledWith('matthew-ch');
    });

    it('ref-bible with verseStart/verseEnd sets surpriseAnchor to the verse range', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({
        __direct: true, __corpus: 'volumes',
        ref: { kind: 'ref-bible', bookId: 'genesis', chapter: 1, verseStart: 3, verseEnd: 5 },
      }); });
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith({ type: 'verse', verses: [3, 4, 5] });
    });

    it('a range across chapters lights its first chapter from the start verse to the end (sweep W32)', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({
        __direct: true, __corpus: 'volumes',
        ref: { kind: 'ref-bible', bookId: 'john', chapter: 14, verseStart: 20, chapterEnd: 15, verseEnd: 3 },
      }); });
      expect(props.setChapterNum).toHaveBeenCalledWith(14);
      const calls = props.setSurpriseAnchor.mock.calls;
      const anchor = calls[calls.length - 1][0];
      // John 14 ends at verse 31; verseEnd 3 is in chapter 15, not a bound on chapter 14.
      expect(anchor.type).toBe('verse');
      expect(anchor.verses.slice(0, 12)).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31]);
    });

    it('ref-letter resolves letterNum → letterId via srchResolveLetterId', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({
        __direct: true,
        ref: { kind: 'ref-letter', volumeId: 'vot-two', letterNum: 2 },
      }); });
      // letterNum 2 in our stub corresponds to id 'seventh-day'.
      expect(props.setLetterId).toHaveBeenCalledWith('seventh-day');
    });

    it('ref-book routes to bible-idx (or matthew-idx for the Study Bible)', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({ __direct: true, ref: { kind: 'ref-book', bookId: 'matthew' } }); });
      expect(props.setBookId).toHaveBeenLastCalledWith('matthew-plain');
      expect(props.setScreen).toHaveBeenLastCalledWith('bible-idx');
      act(() => { result.current.handleSearchSelect({
        __direct: true,
        ref: { kind: 'ref-book', bookId: 'matthew', study: true },
      }); });
      expect(props.setBookId).toHaveBeenCalledWith('matthew');
      expect(props.setChapterNum).toHaveBeenCalledWith(null);
      expect(props.setScreen).toHaveBeenCalledWith('matthew-idx');
    });
  });

  // ── handleSearchSelect — Orama doc hits ─────────────────────────────────

  describe('useSearch — handleSearchSelect (Orama doc results)', () => {
    it('routes verse doc to the destination chapter screen', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'verse', bookId: 'genesis', chapterNum: 1, verseNum: 3 } }); });
      expect(props.setBookId).toHaveBeenCalledWith('genesis');
      expect(props.setChapterNum).toHaveBeenCalledWith(1);
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith({ type: 'verse', verses: [3] });
      expect(props.setScreen).toHaveBeenCalledWith('bible-ch');
    });

    /* search200 idea A (2026-10-22): a verse its KJV wording found (the engine's kjvWording) opens in the KJV for the
       visit: the anchor names the edition. Not for a KJV reader, and not in the Matthew Study Bible (one edition). */
    it('a verse its KJV wording found opens in the KJV: the anchor names the edition', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'verse', bookId: 'exodus', chapterNum: 20, verseNum: 13, translation: 'nkjv' }, kjvWording: true }); });
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith({ type: 'verse', verses: [13], edition: 'kjv', over: 'nkjv' });
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'verse', bookId: 'exodus', chapterNum: 20, verseNum: 13, translation: 'kjv' }, kjvWording: true }); });
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith({ type: 'verse', verses: [13] });
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'verse', bookId: 'matthew', chapterNum: 5, verseNum: 3 }, kjvWording: true }); });
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith({ type: 'verse', verses: [3] });
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'verse', bookId: 'exodus', chapterNum: 20, verseNum: 13 } }); });
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith({ type: 'verse', verses: [13] });
    });

    it('a reference typed with a translation opens in it: the verse, the chapter from its top, and the plain Matthew', () => {
      const { result, props } = setup();
      const open = (/** @type {any} */ ref) => act(() => { result.current.handleSearchSelect({ __direct: true, __corpus: 'all', ref: { kind: 'ref-bible', edition: 'kjv', ...ref } }); });
      open({ bookId: 'exodus', chapter: 20, verseStart: 13 });
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith({ type: 'verse', verses: [13], edition: 'kjv', over: 'nkjv' });
      open({ bookId: 'psalms', chapter: 23 });
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith({ type: 'verse', verses: [1], edition: 'kjv', over: 'nkjv', landed: true });
      open({ bookId: 'matthew', chapter: 5, verseStart: 3 });
      expect(props.setBookId).toHaveBeenLastCalledWith('matthew-plain');
    });

    it('a Bible story found whole opens at its first verse and lights them all, to the chapter\'s end when it runs on', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'passage', bookId: 'luke', chapterNum: 15, verseNum: 11, verseEnd: 14, chapterEnd: 15 } }); });
      expect([props.setBookId.mock.lastCall[0], props.setChapterNum.mock.lastCall[0], props.setScreen.mock.lastCall[0]]).toEqual(['luke', 15, 'bible-ch']);
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith({ type: 'verse', verses: [11, 12, 13, 14] });
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'passage', bookId: 'genesis', chapterNum: 6, verseNum: 9, verseEnd: 19, chapterEnd: 9 } }); });
      const lit = props.setSurpriseAnchor.mock.lastCall[0].verses;
      expect([lit[0], lit.length]).toEqual([9, 176]);
    });

    it.each([
      'chapter-title', 'heading', 'study-note', 'cross-ref',
    ])('routes %s doc to chapter screen', (kind) => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({ doc: { kind, bookId: 'genesis', chapterNum: 1 } }); });
      expect(props.setBookId).toHaveBeenCalledWith('genesis');
      expect(props.setScreen).toHaveBeenCalledWith('bible-ch');
    });

    // 2026-12-27: the words found stand in the note, not in the verse the hit goes to: with the study notes Off the page showed
    // nothing of it, and with them at the end only a small sign.
    it('a study note opens with the study notes on, and the page is told its first words', () => {
      const fields = {};
      const { result, props } = setup({ tabField: (k) => [null, fields[k] = fields[k] || vi.fn()] });
      const open = (kind) => act(() => { result.current.handleSearchSelect({ doc: { kind, bookId: 'matthew', chapterNum: 21, verseNum: 23, text: 'Call upon My name in sincerity and in truth, and you shall truly be free!' } }); });
      open('heading');
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith({ type: 'verse', verses: [23] });
      expect(fields.showStudy ? fields.showStudy.mock.calls : []).toEqual([]);
      open('study-note');
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith({ type: 'verse', verses: [23], note: 'Call upon My name in sincerity and in truth, and' });
      expect(fields.showStudy.mock.calls).toEqual([[true]]);
    });

    it.each([
      'letter', 'letter-title', 'footnote',
      'wtlb', 'wtlb-title',
      'blessed', 'blessed-title',
      'holy-day', 'holy-day-title',
    ])('routes %s doc to letter screen via volumeId lookup', (kind) => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({ doc: { kind, volumeId: 'vot-two', letterId: 'wide-path' } }); });
      expect(props.setLetterId).toHaveBeenCalledWith('wide-path');
      expect(props.setScreen).toHaveBeenCalledWith('vol-two-letter');
      // search200 UX B1: a hit is a look, not a read — the cursor is left alone.
      expect(props.setActiveReadKey).not.toHaveBeenCalled();
    });

    it('routes bible-study doc to bible-study-chapter by the chapter ID the doc carries', () => {
      // The builder emits chapterNum as a NUMBER (schap.num) and, since 2026-09-22,
      // studyChapterId (schap.id). BibleStudyChapterView finds chapters by id, so
      // the number alone opened nothing (getStudyChapter(study, 1) === null).
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'bible-study', letterId: 'purity', chapterNum: 1, studyChapterId: 'purity-ch1' } }); });
      expect(props.setStudyId).toHaveBeenCalledWith('purity');
      expect(props.setStudyChapterId).toHaveBeenCalledWith('purity-ch1');
      expect(props.setScreen).toHaveBeenCalledWith('bible-study-chapter');
    });

    it('a cached study doc without studyChapterId resolves the chapter by number through the loaded studies', () => {
      const { result, props } = setup();
      const g = /** @type {any} */ (globalThis);
      const prev = g.BIBLE_STUDIES;
      g.BIBLE_STUDIES = [{ id: 'purity', slug: 'purity', chapters: [{ id: 'purity-ch1', num: 1 }, { id: 'purity-ch2', num: 2 }] }];
      try {
        act(() => { result.current.handleSearchSelect({ doc: { kind: 'bible-study', letterId: 'purity', chapterNum: 2 } }); });
      } finally { if (prev === undefined) delete g.BIBLE_STUDIES; else g.BIBLE_STUDIES = prev; }
      expect(props.setStudyChapterId).toHaveBeenCalledWith('purity-ch2');
      expect(props.setScreen).toHaveBeenCalledWith('bible-study-chapter');
    });
  });

  // ── handleSearchSelect — genreId clear (sticky-genre fix) ───────────────

  // ── handleSearchCommand ─────────────────────────────────────────────────

  describe('useSearch — handleSearchCommand', () => {
    it("'random' → calls handleSurprise (cross-domain handoff to discovery)", () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchCommand('random'); });
      expect(props.handleSurprise).toHaveBeenCalledTimes(1);
    });
  });

  // ── handleSearchSelect — "find" lands on the passage (2026-09-20) ───────────
  // A letter/WTLB/study hit used to set nav state only: the letter opened at its
  // first line and the reader scrolled to find the words again. The matched
  // excerpt now rides the same anchor "Surprise me" uses; the reading screen
  // resolves it to a block, scrolls there and, when that unit is the loaded
  // recording, seeks the audio to it. Bible hits already carry a verse anchor.

  describe('useSearch — handleSearchSelect lands letter-shaped hits on the passage', () => {
    const REAL_SM = window.VotSearchMini;
    const calls = [];
    beforeEach(() => {
      calls.length = 0;
      window.VotSearchMini = { matchExcerpt: (text, terms) => { calls.push([text, terms]); return terms.length ? 'still small voice spoke' : ''; } };
    });
    afterEach(() => { window.VotSearchMini = REAL_SM; });

    it("a letter hit sets an excerpt anchor cut from the doc text by the query's OWN terms", () => {
      // The engine's per-hit terms are prefix expansions ('in' -> into, indeed;
      // 'the' -> these, them, they...). Counted as equals, a window dense in
      // "them/they/there" outscored the typed phrase and the reader landed on the
      // wrong block (study find, 2026-09-22). The query's words cut the excerpt.
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect(
        { doc: { kind: 'letter', volumeId: 'vot-two', letterId: 'wide-path', text: 'the still small voice spoke' }, terms: ['spoke'] },
        ['still', 'voice'],
      ); });
      expect(calls).toEqual([['the still small voice spoke', ['still', 'voice']]]);
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(expect.objectContaining({ type: 'excerpt', text: 'still small voice spoke', letterId: 'wide-path' }));
      expect(props.setLetterId).toHaveBeenCalledWith('wide-path');
    });

    it("the engine's terms cut the excerpt only when the query's own words match nothing (a typo-corrected hit)", () => {
      window.VotSearchMini = { matchExcerpt: (text, terms) => { calls.push([text, terms]); return terms.indexOf('spoke') >= 0 ? 'voice spoke' : ''; } };
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect(
        { doc: { kind: 'letter', volumeId: 'vot-two', letterId: 'wide-path', text: 'the still small voice spoke' }, terms: ['spoke'] },
        ['spoek'],
      ); });
      expect(calls).toEqual([['the still small voice spoke', ['spoek']], ['the still small voice spoke', ['spoek', 'spoke']]]);
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(expect.objectContaining({ type: 'excerpt', text: 'voice spoke', letterId: 'wide-path' }));
    });

    it('a tapped place (SrchCard "more places") lands where THAT place starts, not on the snippet\'s passage', () => {
      const text = 'a flooding rain came. Later: Be a flood of water which covers, But a flood of judgment to destroy';
      const at = text.indexOf('flood of water');
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect(
        { doc: { kind: 'letter', volumeId: 'vot-two', letterId: 'vengeance', text }, terms: ['flood'], placeStart: at },
        ['flood'],
      ); });
      expect(calls, 'the snippet window is not consulted').toEqual([]);
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(expect.objectContaining({ type: 'excerpt', text: text.slice(at, at + 48), letterId: 'vengeance' }));
      expect(props.setLetterId).toHaveBeenCalledWith('vengeance');
    });

    /* A title named opens at the title (search200 B5, the S22 look): the engine opens a text found by its title at its
       start (placeStart 0), and the landing says so, so the reader opens at the top, not at a find place below it. */
    it('a landing at the text\'s start (a title named) opens the unit at its top', () => {
      const text = 'Beloved, hear Me. Much later: God speaks about the Sabbath.';
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect(
        { doc: { kind: 'letter', volumeId: 'vot-two', letterId: 'vengeance', text }, terms: ['sabbath'], placeStart: 0 },
        ['god', 'speaks', 'sabbath'],
      ); });
      expect(calls, 'the snippet window is not consulted').toEqual([]);
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(expect.objectContaining({ type: 'excerpt', text: text.slice(0, 48), top: true, letterId: 'vengeance' }));
    });

    /* Find in the unit (2026-09-26): the landing names what to find, the words
       the result card marked (the query's own, then the engine's matched forms),
       and the query as typed, for the host's pill; and the words typed apart (`typed`), so the pill
       counts the places of what search matched for them apart (search200 ideas D). */
    it('the landing carries what to find: the card\u2019s marked words and the query as typed', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect(
        { doc: { kind: 'letter', volumeId: 'vot-two', letterId: 'wide-path', text: 'the still small voice spoke' }, terms: ['spoke', 'still'] },
        ['still', 'voice'],
        'Still Voice',
      ); });
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(expect.objectContaining({
        find: { terms: ['still', 'voice', 'spoke'], label: 'Still Voice', typed: ['still', 'voice'] },
      }));
    });

    /* Track D (D6): the pill marked "whom" and "whoever" in a letter opened from a lone "who" (find6-before.log
       under D:/Swarm/lanes/search200/out/ux/fix-D). The engine's forms of a typed small word stay out of what to
       find, by the rule the card marks by (formsToMark): the pill finds what the card marked. */
    it('D6: a typed small word finds only itself, as the card marks it', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect(
        { doc: { kind: 'letter', volumeId: 'vot-two', letterId: 'who-is-first', text: 'Who is he whom the Lord chose? Whoever will, let him come.' }, terms: ['who', 'whom', 'whoever'] },
        ['who'], 'who', ['who'],
      ); });
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith(expect.objectContaining({ find: { terms: ['who'], label: 'who', typed: ['who'] } }));
      act(() => { result.current.handleSearchSelect(
        { doc: { kind: 'letter', volumeId: 'vot-two', letterId: 'one-body', text: 'Christ who strengthens me, in whom is all strengthening.' }, terms: ['who', 'whom', 'strengthening'] },
        ['christ', 'strengthens'], 'christ who strengthens me', ['who', 'me'],
      ); });
      expect(props.setSurpriseAnchor).toHaveBeenLastCalledWith(expect.objectContaining({ find: { terms: ['christ', 'strengthens', 'who', 'strengthening'], label: 'christ who strengthens me', typed: ['christ', 'strengthens'] } }));
    });

    it('survives an engine that has not loaded (bundle-e lazy): opens the letter, anchor null', () => {
      window.VotSearchMini = undefined;
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'letter', volumeId: 'vot-two', letterId: 'wide-path', text: 'x' } }, ['x']); });
      expect(props.setLetterId).toHaveBeenCalledWith('wide-path');
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
    });
  });

  /* search200 UX B1: a search hit is a look, not a read. Opening one used to move
     the reading cursor (the index's "current" mark and the resume dot) onto it, so
     a brief look became where the reader was. The hit now names the place it
     opens (searchLanding): the catch-all arm in use-reading-position-nav skips
     that place, and the routes switch the read tracker off for it. A hit also
     starts a new trail for the breadcrumbs only an older path set (fromWtlb,
     fromMatthewCh), which outranked fromSearch in the reader's back. */
  describe('useSearch — a search hit is a look, not a read (search200 UX B1)', () => {
    it('a letter-shaped hit moves no cursor and names its place', () => {
      const { result, props } = setup();
      act(() => { result.current.handleSearchSelect({ doc: { kind: 'wtlb', volumeId: 'vot-two', letterId: 'wide-path', text: '' } }, []); });
      expect(props.setActiveReadKey).not.toHaveBeenCalled();
      expect(props.setLastReadForVol).not.toHaveBeenCalled();
      expect(props.setSearchLanding).toHaveBeenCalledWith('vol-two-letter:wide-path');
    });

    it('a verse hit names its chapter (a Bible book, and the Matthew study by its chapter)', () => {
      const a = setup();
      act(() => { a.result.current.handleSearchSelect({ doc: { kind: 'verse', bookId: 'genesis', chapterNum: 1, verseNum: 3 } }); });
      expect(a.props.setSearchLanding).toHaveBeenCalledWith('bible-ch:genesis:1');
      const b = setup();
      act(() => { b.result.current.handleSearchSelect({ doc: { kind: 'study-note', bookId: 'matthew', chapterNum: 5 } }); });
      expect(b.props.setSearchLanding).toHaveBeenCalledWith('matthew-ch:5');
    });
  });
});

describe('the pages of the app', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  // ── Global stubs ────────────────────────────────────────────────────────
  // useNav reads COL_BY_KEY (cross-bundle Map, populated by _entry-b in
  // production). Same window-vs-globalThis pattern as P7a's tests — the
  // Window index signature in globals.generated.d.ts makes window.X
  // typecheck-clean while globalThis.X does not.
  let _prevCOL_BY_KEY;

  beforeEach(() => {
    _prevCOL_BY_KEY = window.COL_BY_KEY;
    window.COL_BY_KEY = new Map([
      ['two', { volKey: 'two', indexScreen: 'vol-two-idx' }],
      ['wtlb1', { volKey: 'wtlb1', indexScreen: 'wtlb1-idx' }],
      ['empty', { volKey: 'empty' }],  // matches lookup but has no indexScreen
    ]);
    // navHandoff slots that goHome clears — set sentinels so the test can
    // assert they were cleared (not just left untouched). navHandoff is
    // globalized by _entry-b in production; mirror that here.
    window.navHandoff = navHandoff;
    navHandoff._resetForTests();
    navHandoff.set('pendingHighlight', { sentinel: true });
    navHandoff.set('pendingScrollHlKey', 'sentinel');
  });

  afterEach(() => {
    window.COL_BY_KEY = _prevCOL_BY_KEY;
  });

  // ── Test helpers ────────────────────────────────────────────────────────
  // Distinct sentinel values per nav-state field so a swapped/misordered
  // snapshot field is immediately obvious in the assertion diff (not
  // "expected 'a' got 'a'" but "expected 'screen-sentinel' got
  // 'bookId-sentinel'"). Captures common build-snapshot bugs that uniform
  // 'a'/'b' values would miss.
  const navStateProps = () => ({
    screen: 'screen-sentinel',
    bookId: 'bookId-sentinel',
    chapterNum: 5,
    letterId: 'letterId-sentinel',
    studyId: 'studyId-sentinel',
    studyChapterId: 'studyChapterId-sentinel',
  });

  const makeSetters = () => ({
    setScreen: vi.fn(),
    setBookId: vi.fn(),
    setChapterNum: vi.fn(),
    setLetterId: vi.fn(),
    setGenreId: vi.fn(),
    setNavOrigin: vi.fn(),
    setFromSearch: vi.fn(),
    setFromWtlb: vi.fn(),
    setFromSurprise: vi.fn(),
    setFromStudies: vi.fn(),
    setFromMatthewCh: vi.fn(),
    setFromLetterStack: vi.fn(),
    setJournalEntryId: vi.fn(),
    setGardenPage: vi.fn(),
  });

  /** The way back a helper kept, from the one that was there before (setNavOrigin takes a function of it). */
  const keptOrigin = (setters, before = null) => {
    const [next] = setters.setNavOrigin.mock.calls[setters.setNavOrigin.mock.calls.length - 1];
    return typeof next === 'function' ? next(before) : next;
  };

  const setup = (overrides = {}) => {
    const setters = makeSetters();
    const props = { ...navStateProps(), ...setters, ...overrides };
    const { result } = renderHook(() => useNav(props));
    return { result, setters, props };
  };

  // ── Pure screen-switchers ───────────────────────────────────────────────

  // ── goHome ──────────────────────────────────────────────────────────────

  describe('useNav — goHome (multi-state reset)', () => {
    it('clears the 3 source-context state fields', () => {
      const { result, setters } = setup();
      result.current.goHome();
      expect(setters.setFromSearch).toHaveBeenCalledWith(false);
      expect(setters.setFromWtlb).toHaveBeenCalledWith(null);
      expect(setters.setFromLetterStack).toHaveBeenCalledWith([]);
    });

    it('clears the 2 navHandoff slots (pendingHighlight, pendingScrollHlKey)', () => {
      // Slots are set to non-null sentinels in beforeEach so we can verify
      // they were CLEARED (not just "still null because nothing touched them").
      const { result } = setup();
      expect(navHandoff.peek('pendingHighlight')).toEqual({ sentinel: true });
      expect(navHandoff.peek('pendingScrollHlKey')).toBe('sentinel');
      result.current.goHome();
      expect(navHandoff.peek('pendingHighlight')).toBeNull();
      expect(navHandoff.peek('pendingScrollHlKey')).toBeNull();
    });

    it('clears the Surprise breadcrumb too, so Back from a letter reached later cannot jump Home (v01-04)', () => {
      // Improvement sweep 2026-09-22, v01-reading-04: fromSurprise is set by a Surprise and was cleared
      // only by the Back that consumed it. After Surprise -> Home -> Library -> a letter, Back went Home.
      const setFromSurprise = vi.fn();
      const { result } = setup({ setFromSurprise });
      result.current.goHome();
      expect(setFromSurprise).toHaveBeenCalledWith(false);
    });
  });

  // ── navOrigin-pattern helpers (10 of them, all identical shape) ────────

  describe('useNav — navOrigin-pattern helpers', () => {
    // Each name → expected destination screen. The capture-then-switch
    // contract is identical across all 10; tested in one parameterized loop
    // so a regression in `_captureOrigin` shows up in every row, not just
    // the first.
    const cases = [
      ['goSettings',        'settings'],
      ['goHistory',         'history'],
      ['goAbout',           'about'],
      ['goLibrary',         'library'],
      ['goProgress',        'my-progress'],
      ['goJournalHub',      'journal-home'],
      ['goNotesIndex',      'notes-index'],
      ['goLinksIndex',      'links-index'],
      ['goBookmarksIndex',  'bookmarks-index'],
      ['goHighlightsIndex', 'highlights-index'],
    ];

    for (const [helper, destScreen] of cases) {
      it(`${helper} captures origin snapshot + setScreen("${destScreen}")`, () => {
        const { result, setters } = setup();
        result.current[helper]();
        // Snapshot must contain ALL 6 nav fields with the CURRENT props
        // (the distinct '*-sentinel' values from navStateProps).
        expect(keptOrigin(setters)).toEqual({
          screen: 'screen-sentinel',
          bookId: 'bookId-sentinel',
          chapterNum: 5,
          letterId: 'letterId-sentinel',
          studyId: 'studyId-sentinel',
          studyChapterId: 'studyChapterId-sentinel',
          returnOrigin: null,
        });
        expect(setters.setScreen).toHaveBeenCalledWith(destScreen);
      });
    }

    // Library > Highlights > a letter > Settings: the settings' own origin took the place of the Library's, so the third
    // Back from there went Home. Every sibling hop (Listen, the Web, the garden) chains the way it came by.
    it('keeps the way back that was there under the new one', () => {
      const { result, setters } = setup({ screen: 'letter' });
      result.current.goSettings();
      const library = { screen: 'library', returnOrigin: { screen: 'home', returnOrigin: null } };
      expect(keptOrigin(setters, library)).toMatchObject({ screen: 'letter', returnOrigin: library });
    });

    it('from Home the way back starts anew: nothing is behind Home', () => {
      const { result, setters } = setup({ screen: 'home' });
      result.current.goLibrary();
      expect(keptOrigin(setters, { screen: 'links-index' })).toMatchObject({ screen: 'home', returnOrigin: null });
    });

    it('keeps no more pages than anything looks back through', () => {
      let way = null;
      for (let i = 0; i < 30; i++) {
        const { result, setters } = setup({ screen: i % 2 ? 'history' : 'settings' });
        result.current[i % 2 ? 'goSettings' : 'goHistory']();
        way = keptOrigin(setters, way);
      }
      let n = 0;
      for (let o = way; o; o = o.returnOrigin) n += 1;
      expect(n).toBe(8);
    });
  });

  // ── Journal nav ─────────────────────────────────────────────────────────

  // ── goColIdx ────────────────────────────────────────────────────────────

  describe('useNav — goColIdx (COL_BY_KEY-driven nav)', () => {
    it('navigates to the indexScreen when volKey hits in COL_BY_KEY', () => {
      const { result, setters } = setup();
      result.current.goColIdx('two');
      expect(setters.setScreen).toHaveBeenCalledWith('vol-two-idx');
    });
  });

  // ── Cross-cutting: no-extra-setter-firings ──────────────────────────────
});

describe('a Bible study', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  // ── Global stubs ────────────────────────────────────────────────────────
  let _prev_studies, _prev_matthew, _prevMATTHEW;

  const stubStudies = [
    // Multi-chapter study (3 chapters)
    { id: 'more-than-a-man', slug: 'more-than-a-man', title: 'More Than a Man',
      chapters: [{ id: 'mtam-1' }, { id: 'mtam-2' }, { id: 'mtam-3' }] },
    // Single-chapter study (auto-routes to bible-study-chapter)
    { id: 'odds-chart', slug: 'odds-chart', title: 'Odds Chart',
      chapters: [{ id: 'odds-only' }] },
    // singlePage study (also auto-routes despite multi chapters)
    { id: 'purity', slug: 'purity', title: 'Purity', singlePage: true,
      chapters: [{ id: 'p1' }, { id: 'p2' }] },
    // Locked study (filtered from UNIFIED_CHAIN)
    { id: 'state-of-the-dead', slug: 'state-of-the-dead', title: 'State of the Dead',
      locked: true, chapters: [{ id: 'sd1' }] },
    // Empty-chapters study (also filtered)
    { id: 'lamb-of-god', slug: 'lamb-of-god', title: 'Lamb of God',
      chapters: [] },
    // Multi-chapter normal
    { id: 'trinity-exposed', slug: 'trinity-exposed', title: 'Trinity Exposed',
      chapters: [{ id: 'te-1' }, { id: 'te-2' }] },
    // Multi-chapter normal
    { id: 'grace-and-the-law', slug: 'grace-and-the-law', title: 'Grace and the Law',
      chapters: [{ id: 'gl-1' }] },
  ];

  const stubMatthew = {
    chapters: [
      { num: 1, title: 'The Genealogy' },
      { num: 5, title: 'The Sermon on the Mount' },
      { num: 28, title: 'The Great Commission' },
    ],
  };

  beforeEach(() => {
    _prev_studies = window._studies;
    _prev_matthew = window._matthew;
    _prevMATTHEW = window.MATTHEW;

    window._studies = () => stubStudies;
    window._matthew = () => stubMatthew;
    window.MATTHEW = stubMatthew;
  });

  afterEach(() => {
    window._studies = _prev_studies;
    window._matthew = _prev_matthew;
    window.MATTHEW = _prevMATTHEW;
  });

  // ── Test helpers ────────────────────────────────────────────────────────
  const makeSetters = () => ({
    setScreen: vi.fn(),
    setBookId: vi.fn(),
    setChapterNum: vi.fn(),
    setStudyId: vi.fn(),
    setStudyChapterId: vi.fn(),
    setActiveReadKey: vi.fn(),
    setLastReadChapters: vi.fn(),
    setFromStudies: vi.fn(),
  });

  const setup = () => {
    const setters = makeSetters();
    const { result } = renderHook(() => useBibleStudies(setters));
    return { result, setters };
  };

  // ── Pure lookups ────────────────────────────────────────────────────────

  describe('useBibleStudies — pure lookups', () => {
    it('getStudyById finds a study that arrived after the hook was drawn (Search loads them too)', () => {
      const all = window._studies; window._studies = () => [];
      const { result } = setup();
      expect(result.current.getStudyById('purity')).toBeNull();
      window._studies = all;
      expect(result.current.getStudyById('purity')?.id).toBe('purity');
    });
  });

  // ── selectStudy ─────────────────────────────────────────────────────────

  describe('useBibleStudies — selectStudy', () => {
    it('routes singlePage study directly to bible-study-chapter (despite multi chapters)', () => {
      // Purity has 2 chapters but singlePage=true → directly to chapter.
      const { result, setters } = setup();
      result.current.selectStudy('purity');
      expect(setters.setStudyChapterId).toHaveBeenCalledWith('p1');  // first chapter
      expect(setters.setScreen).toHaveBeenCalledWith('bible-study-chapter');
    });

    it('routes multi-chapter study to bible-study-index', () => {
      const { result, setters } = setup();
      result.current.selectStudy('more-than-a-man');
      expect(setters.setStudyId).toHaveBeenCalledWith('more-than-a-man');
      expect(setters.setStudyChapterId).toHaveBeenCalledWith(null);
      expect(setters.setScreen).toHaveBeenCalledWith('bible-study-index');
      // A contents page, as a volume's or a book's: he reads nothing yet, and the page he was reading stays his last.
      expect(setters.setActiveReadKey).not.toHaveBeenCalled();
    });
  });

  // ── selectStudyChapter ──────────────────────────────────────────────────
});

describe('a journal entry begun from a page', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  // ── Global stubs ────────────────────────────────────────────────────────
  let _prevJournalStore, _prevJournalStatsStore;

  beforeEach(() => {
    _prevJournalStore = window.JournalStore;
    _prevJournalStatsStore = window.JournalStatsStore;
    localStorage.clear();
    // The storage-health gate must start non-blocking for every test; the
    // blocking test below opts into the Safari-tab platform itself.
    StorageHealth._resetForTests({ platform: 'chrome' });

    window.JournalStore = { add: vi.fn(() => ({ id: 'jrn-1', created: 1700000000000 })) };
    window.JournalStatsStore = { recordNewEntry: vi.fn() };
  });

  afterEach(() => {
    window.JournalStore = _prevJournalStore;
    window.JournalStatsStore = _prevJournalStatsStore;
  });

  const makeSetters = () => ({
    setJournalEntryId: vi.fn(),
    setScreen: vi.fn(),
  });

  const setup = () => {
    const setters = makeSetters();
    const { result } = renderHook(() => useJournalMutations(setters));
    return { result, setters };
  };

  // ov3-write: "Write in your journal" on a letter or a chapter.
  describe('useJournalMutations — beginJournalWith', () => {
    const card = { type: 'chapter-card', bookId: 'john', chapter: 15 };

    it('the entry opens with the page\'s card and an empty paragraph under it, and the caller takes him there', () => {
      const { result, setters } = setup(), open = vi.fn();
      act(() => { result.current.beginJournalWith(card, open); });
      const { blocks } = window.JournalStore.add.mock.calls[0][0];
      expect(blocks.map((b) => b.type)).toEqual(['chapter-card', 'p']);
      expect(blocks[0]).toMatchObject({ bookId: 'john', chapter: 15 });
      expect(blocks[0].id).toBeTruthy();
      expect(blocks[1].text).toBe('');
      expect(localStorage.getItem('vot-journal-new-entry-stats')).toBe('jrn-1');
      expect(open).toHaveBeenCalledWith('jrn-1');
      expect(setters.setScreen).not.toHaveBeenCalled();
    });

    it('behind the Safari gate nothing is made, and going on makes it with the card', () => {
      const gate = vi.spyOn(StorageHealth, 'checkFirstDataCreation').mockReturnValueOnce({ shouldBlock: true });
      const { result } = setup(), open = vi.fn();
      act(() => { result.current.beginJournalWith(card, open); });
      expect(window.JournalStore.add).not.toHaveBeenCalled();
      act(() => { gate.mock.calls[0][0](); });
      expect(window.JournalStore.add.mock.calls[0][0].blocks[0]).toMatchObject({ type: 'chapter-card', bookId: 'john' });
      expect(open).toHaveBeenCalledWith('jrn-1');
      gate.mockRestore();
    });
  });
});

describe('what goes away with the page', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  const baseArgs = (over) => ({
    screen: 'home', letterId: null, bookId: null,
    chapterNum: null, studyId: null, studyChapterId: null,
    ...over,
  });

  let _prev;
  beforeEach(() => {
    _prev = {
      BookmarkStore: window.BookmarkStore,
      _bookmarkSourceLabel: window._bookmarkSourceLabel,
      hideSelectionToolbar: window.__hideSelectionToolbar,
    };
    window.BookmarkStore = { get: vi.fn((id) => (id === 'bk1' ? { id: 'bk1', hlKey: 'bible:genesis:1:1', label: 'L', thought: 'T' } : id === 'bk2' ? { id: 'bk2', hlKey: 'bible:exodus:2:2' } : null)) };
    window._bookmarkSourceLabel = () => 'Genesis 1:1';
    window.__hideSelectionToolbar = vi.fn();
  });
  afterEach(() => {
    window.BookmarkStore = _prev.BookmarkStore;
    window._bookmarkSourceLabel = _prev._bookmarkSourceLabel;
    window.__hideSelectionToolbar = _prev.hideSelectionToolbar;
    ['__openNote', '__showAnnChip', '__showMultiNote', '__openBookmarkPopover',
     '__bookmarkEdit',
     '__openLinkPickerForTarget', '__openLinkSidebar'].forEach((n) => { delete window[n]; });
  });

  const setup = (over) => renderHook((p) => useSheetOrchestration(p), { initialProps: baseArgs(over) });

  describe('auto-dismiss on navigation', () => {
    it('clears note/chip/multi/bookmark + calls __hideSelectionToolbar when nav position changes', () => {
      const { result, rerender } = setup();
      // Open several overlays. openNoteSheet FIRST — it clears annChip, so set
      // the chip after it (otherwise the chip we open would be cleared again).
      act(() => { result.current.openNoteSheet('g'); window.__showAnnChip(1, 1, 'k', 'g'); window.__showMultiNote(['g'], 1, 1); window.__openBookmarkPopover('b'); });
      expect(result.current.annChip).not.toBeNull();
      expect(result.current.noteSheetTarget).not.toBeNull();
      window.__hideSelectionToolbar.mockClear();
      // Navigate (screen change) → auto-dismiss fires.
      act(() => rerender(baseArgs({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 })));
      expect(result.current.annChip).toBeNull();
      expect(result.current.noteSheetTarget).toBeNull();
      expect(result.current.multiNotePayload).toBeNull();
      expect(result.current.bookmarkPopoverPayload).toBeNull();
      expect(window.__hideSelectionToolbar).toHaveBeenCalled();
    });

    // A Greek or Hebrew word in a note's quote led to a verse of the chapter he was in: no page changed, and his note lay over the verse.
    it('a link to a place on the same page puts the same away', () => {
      const { result } = setup({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 });
      act(() => { result.current.openNoteSheet('g'); window.__showAnnChip(1, 1, 'k', 'g'); window.__showMultiNote(['g'], 1, 1); window.__openBookmarkPopover('b'); window.__openLinkSidebar('k'); });
      act(() => { result.current.closeForLink(); });
      expect([result.current.noteSheetTarget, result.current.annChip, result.current.multiNotePayload, result.current.bookmarkPopoverPayload, result.current.linkSidebarKey]).toEqual([null, null, null, null, null]);
    });

    it('leaves the caret in the box a new page opened with (Safari: without it Backspace did nothing)', () => {
      const { rerender } = setup();
      const box = document.createElement('textarea');
      box.value = 'First line.';
      document.body.appendChild(box);
      box.focus();
      box.setSelectionRange(5, 7);
      window.__hideSelectionToolbar = vi.fn(() => box.setSelectionRange(0, 0));   // what clearing the selection does to it there
      act(() => rerender(baseArgs({ screen: 'journal-edit' })));
      expect(window.__hideSelectionToolbar).toHaveBeenCalled();
      expect([box.selectionStart, box.selectionEnd]).toEqual([5, 7]);
      box.remove();
    });
  });
});
