// @ts-nocheck
/* Back: the phone's, the browser's, Escape and the app's own button. It never leaves the app from inside it, closes what is open first, goes where he came from, and the next one still has a place to go. */
import { describe, it, expect, beforeEach, afterEach, vi, afterAll } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { setAnswersFromSearch } from '../utils/answers-from-search.js';
import { useAndroidBack } from './use-android-back.js';
import { useFromLetterStack } from './use-from-letter-stack.js';
import { modalRegistry, useModalRegistry } from './use-modal-registry.js';
import { useHistorySync, suppressNextHistoryPush, clearSuppressNextHistoryPush, isHistoryPushSuppressed, pushHistoryEntry, _resetHistoryEntries, noteHistoryPop, noteOwnBack } from './use-history-sync.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import { useInnerBack } from './use-inner-back.js';
import { anchorAfterBack } from '../utils/scroll-key.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { useDocumentTitle } from './use-document-title.js';
import { searchBackActive } from '../utils/search-visit.js';

const own = vi.hoisted(() => (/** @type {any} */ real, /** @type {string} */ k) => (k in globalThis ? /** @type {any} */ (globalThis)[k] : real[k]));
vi.mock('./use-history-sync.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get clearSuppressNextHistoryPush() { return own(real, 'clearSuppressNextHistoryPush'); }, get suppressNextHistoryPush() { return own(real, 'suppressNextHistoryPush'); }, get noteOwnBack() { return own(real, 'noteOwnBack'); }, get isHistoryPushSuppressed() { return own(real, 'isHistoryPushSuppressed'); } }; });
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_INDEX_SC() { return own(real, 'COL_BY_INDEX_SC'); }, get COL_BY_LETTER_SC() { return own(real, 'COL_BY_LETTER_SC'); }, get LETTER_SCREEN_SET() { return own(real, 'LETTER_SCREEN_SET'); } }; });
vi.mock('../stores/app-flag-stores.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get AboutSeenFlagStore() { return own(real, 'AboutSeenFlagStore'); } }; });

describe('where Back goes', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  beforeEach(() => {
    modalRegistry._reset(); // module-level singleton — clear between runs (NAV1)
    /** @type {any} */ (globalThis).LETTER_SCREEN_SET = new Set(['vot-one-letter', 'vot-letter']);
    /** @type {any} */ (globalThis).COL_BY_LETTER_SC = new Map([
      ['vot-one-letter', { indexScreen: 'vot-one-index', volKey: 'one' }],
    ]);
    /** @type {any} */ (globalThis).COL_BY_INDEX_SC = new Map();
    /** @type {any} */ (globalThis).AboutSeenFlagStore = { set: vi.fn() };
    /** @type {any} */ (window).navHandoff = { clear: vi.fn() };
    // vitest.setup stubs __closeSheet as a no-op FUNCTION, which the handler's
    // first guard would treat as an open sheet and short-circuit. Null it.
    /** @type {any} */ (window).__closeSheet = null;
  });
  afterEach(() => {
    delete window.handleAndroidBack;
    delete window.__screenBack;
    vi.restoreAllMocks();
  });
  // what stands in for the letters and the history's own functions here is not there for the groups below
  afterAll(() => { for (const k of ['COL_BY_INDEX_SC', 'COL_BY_LETTER_SC', 'LETTER_SCREEN_SET', 'AboutSeenFlagStore', 'suppressNextHistoryPush', 'clearSuppressNextHistoryPush', 'noteOwnBack', 'isHistoryPushSuppressed', 'navHandoff', '__historyReady', 'BOOKS']) delete (/** @type {any} */ (globalThis))[k]; });

  function baseProps(overrides) {
    return {
      screen: 'home', bookId: null, genreId: null,
      fromSearch: false, fromStudies: false, fromMatthewCh: null, studyId: null, fromWtlb: null, fromSurprise: false,
      journalEntryId: null,
      tapThroughBack: vi.fn(), backActive: false,
      setScreen: vi.fn(), setChapterNum: vi.fn(), setStudyChapterId: vi.fn(),
      setFromSearch: vi.fn(), setFromStudies: vi.fn(),
      setFromWtlb: vi.fn(), setFromMatthewCh: vi.fn(), setFromSurprise: vi.fn(),
      setSurpriseAnchor: vi.fn(),
      cancelDwell: vi.fn(), goNavOrigin: vi.fn(), goHome: vi.fn(), goSearchOrigin: vi.fn(),
      goScripturesHome: vi.fn(), goStudiesHome: vi.fn(), goVolumesHome: vi.fn(), goJournalViewer: vi.fn(),
      getStudyById: vi.fn(),
      ...overrides,
    };
  }

  describe('useAndroidBack — UX1 surprise-back', () => {
    it('back from a surprise letter jump goes Home', () => {
      const props = baseProps({ screen: 'vot-one-letter', fromSurprise: true });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.goHome).toHaveBeenCalledTimes(1);
      expect(props.setFromSurprise).toHaveBeenCalledWith(false);
      expect(props.setScreen).not.toHaveBeenCalledWith('vot-one-index');
    });
  });

  describe('useAndroidBack — UX2 search-anchor clear', () => {
    it('back-to-search from a bible-ch verse hit clears the surprise anchor', () => {
      const props = baseProps({ screen: 'bible-ch', fromSearch: true });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.setScreen).toHaveBeenCalledWith('search');
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
      expect(props.goHome).not.toHaveBeenCalled();
    });
  });

  describe('useAndroidBack — UX3 index-screen origin + safe fallthrough', () => {
    for (const idx of ['notes-index', 'links-index', 'bookmarks-index', 'highlights-index', 'journal-home', 'audio-library-volumes', 'audio-library-collection', 'audio-library-saved', 'audio-library-offline']) {
      it(`back from ${idx} restores navOrigin (not a hardcoded Library)`, () => {
        const props = baseProps({ screen: idx });
        renderHook(() => useAndroidBack(props));
        const res = window.handleAndroidBack();
        expect(res).toBe('true');
        expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
        expect(props.setScreen).not.toHaveBeenCalledWith('library');
      });
    }

    it('a registered window.__screenBack consumes the press (drilled-in level) — no parent skip', () => {
      const props = baseProps({ screen: 'notes-index' });
      renderHook(() => useAndroidBack(props));
      const interceptor = vi.fn(() => true);
      window.__screenBack = interceptor;
      const res = window.handleAndroidBack();
      expect(res).toBe('true');
      expect(interceptor).toHaveBeenCalledTimes(1);
      expect(props.goNavOrigin).not.toHaveBeenCalled();   // did NOT skip out to the parent
      expect(props.setScreen).not.toHaveBeenCalledWith('library');
    });

    it('at the root (home), Back returns "false" so the platform exits / shows the root toast', () => {
      const props = baseProps({ screen: 'home' });
      renderHook(() => useAndroidBack(props));
      const res = window.handleAndroidBack();
      expect(res).toBe('false');
      expect(props.goHome).not.toHaveBeenCalled();
    });

    it('an unlisted (non-home) screen falls back to Home instead of exiting the app', () => {
      const props = baseProps({ screen: 'some-future-screen' });
      renderHook(() => useAndroidBack(props));
      const res = window.handleAndroidBack();
      expect(res).toBe('true');
      expect(props.goHome).toHaveBeenCalledTimes(1);
    });
  });

  describe('useAndroidBack — "Back to …" pill parity on chapter tap-throughs', () => {
    // Library/deep-link tap-throughs land on bible-ch / matthew-ch and show the
    // cross-screen back-pill. Hardware-back must
    // match the pill: call tapThroughBack (the pill's own handler), not the
    // chapter-index route.
    // The gate is `backActive`, not `backHint` — a History-pushed entry is
    // `silent` (no pill) but is still a live back target, and back from a
    // History-entered chapter must still return to History.

    it('bible-ch with the pill showing pops the tap-through stack (not bible-idx)', () => {
      const props = baseProps({
        screen: 'bible-ch', bookId: 'genesis',
        backActive: true,
      });
      renderHook(() => useAndroidBack(props));
      const res = window.handleAndroidBack();
      expect(res).toBe('true');
      expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
      expect(props.setScreen).not.toHaveBeenCalledWith('bible-idx');
      expect(props.goScripturesHome).not.toHaveBeenCalled();
    });

    it('bible-ch with NO pill still backs to the book index (regression guard)', () => {
      const props = baseProps({ screen: 'bible-ch', bookId: 'genesis', backActive: false });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.tapThroughBack).not.toHaveBeenCalled();
      expect(props.setScreen).toHaveBeenCalledWith('bible-idx');
    });

    it.each(['studies-home', 'blessed-index', 'vot-one-index'])('%s opened from the Matthew study, or by its name in Search, backs to where it was opened from', (screen) => {
      /** @type {any} */ (globalThis).COL_BY_INDEX_SC = new Map([['blessed-index', {}], ['vot-one-index', {}]]);
      const props = baseProps({ screen, backActive: true });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
      expect(props.setScreen).not.toHaveBeenCalled();
    });

    it('the pill wins over a stale fromSearch on bible-ch (pill is the user intent)', () => {
      const props = baseProps({
        screen: 'bible-ch', fromSearch: true,
        backActive: true,
      });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
      expect(props.setScreen).not.toHaveBeenCalledWith('search');
    });
  });

  describe('useAndroidBack — P1-13 fromSearch consumed on index backs', () => {
    // fromSearch is armed by handleSearchSelect for EVERY result kind — including
    // ref-book, which lands on bible-idx / matthew-idx. Pre-fix those index
    // branches never consumed the flag, so a later chapter-level Back teleported
    // into a long-stale search session. The index branches now consume it first.
    it('back from bible-idx with fromSearch armed returns to search (not the genre hub)', () => {
      const props = baseProps({ screen: 'bible-idx', fromSearch: true, genreId: 'the-law' });
      renderHook(() => useAndroidBack(props));
      const res = window.handleAndroidBack();
      expect(res).toBe('true');
      expect(props.setFromSearch).toHaveBeenCalledWith(false);
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
      expect(props.setScreen).toHaveBeenCalledWith('search');
      expect(props.setScreen).not.toHaveBeenCalledWith('scripture-genre');
      expect(props.goScripturesHome).not.toHaveBeenCalled();
    });

    it('fromSearch beats fromStudies on matthew-idx (most recent intent wins)', () => {
      const props = baseProps({ screen: 'matthew-idx', fromSearch: true, fromStudies: true });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.setScreen).toHaveBeenCalledWith('search');
      expect(props.goStudiesHome).not.toHaveBeenCalled();
    });
  });

  describe('useAndroidBack — a book\'s chapters go back to where the book is listed', () => {
    it('matthew-idx back from a study still goes to Studies (regression guard)', () => {
      const props = baseProps({ screen: 'matthew-idx', fromStudies: true });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.setFromStudies).toHaveBeenCalledWith(false);
      expect(props.goStudiesHome).toHaveBeenCalledTimes(1);
      expect(props.goScripturesHome).not.toHaveBeenCalled();
    });

    it('bible-idx back with an active genre returns to scripture-genre (regression guard)', () => {
      const props = baseProps({ screen: 'bible-idx', genreId: 'the-law' });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.setScreen).toHaveBeenCalledWith('scripture-genre');
      expect(props.goScripturesHome).not.toHaveBeenCalled();
    });
  });

  describe('useAndroidBack — P1-12 History tap-through return path', () => {
    // History onSelect routes through navigateToLink, which pushes a
    // { sourceScreen: 'history' } entry onto the fromLetter stack. Back from
    // the destination must unwind it — the same machinery the Library index
    // screens already use (what the pop restores: below).
    it('back from a letter entered via History pops the stack, not to the letter\'s list', () => {
      const props = baseProps({ backActive: true, screen: 'vot-one-letter' });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
      expect(props.setScreen).not.toHaveBeenCalled();
    });

    // PR #70 review, found 1: Home > Continue reading (a silent entry the F5 detour rule keeps while the reader is
    // away) > Search > a hit > Back went to Home. An entry that is not live (backActive false) is not Back's to pop.
    it('a kept, not-live entry is left alone: Back from a search hit goes to the results', () => {
      const props = baseProps({ screen: 'vot-one-letter', fromSearch: true, backActive: false });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.tapThroughBack).not.toHaveBeenCalled();
      expect(props.setScreen).toHaveBeenCalledWith('search');
    });
  });

  describe('useAndroidBack — journal-viewer back mirrors the viewer’s one pill', () => {
    // Before Phase 3 hardware back went to the journal hub whatever the pill said, stranding anyone who arrived from a
    // notebook note.
    it('with a live back target, pops the tap-through stack', () => {
      const props = baseProps({ screen: 'journal-viewer', journalEntryId: 'e2', backActive: true });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
      expect(props.setScreen).not.toHaveBeenCalledWith('journal-home');
    });

    it('without one, falls back to the journal hub (regression guard)', () => {
      const props = baseProps({ screen: 'journal-viewer', journalEntryId: 'e2' });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.setScreen).toHaveBeenCalledWith('journal-home');
    });
  });

  describe('useAndroidBack — NAV1 modal registry consumes hardware-back', () => {
    it('an open registered modal is dismissed by Back and does NOT navigate the screen underneath', () => {
      // bible-ch WOULD route to bible-idx — prove the registered modal wins first.
      const props = baseProps({ screen: 'bible-ch', bookId: 'genesis' });
      renderHook(() => useAndroidBack(props));
      const dismiss = vi.fn();
      modalRegistry.register({ id: 'note-sheet', dismiss });
      const res = window.handleAndroidBack();
      expect(res).toBe('true');
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(props.setScreen).not.toHaveBeenCalled();   // did NOT dismiss-AND-navigate
      expect(props.goHome).not.toHaveBeenCalled();
    });

    it('dismisses the TOPMOST modal when several are registered (z-order)', () => {
      const props = baseProps({ screen: 'home' });
      renderHook(() => useAndroidBack(props));
      const lower = vi.fn(), upper = vi.fn();
      modalRegistry.register({ id: 'a', dismiss: lower });
      modalRegistry.register({ id: 'b', dismiss: upper });   // b registered last = topmost
      window.handleAndroidBack();
      expect(upper).toHaveBeenCalledTimes(1);
      expect(lower).not.toHaveBeenCalled();
    });
  });

  describe('useAndroidBack — history-push suppress flag (navigation-tabs-2)', () => {
    // handleAndroidBack has several branches that consume the press (return
    // "true") without touching any of the 8 fields useHistorySync watches:
    // the modal-registry dismiss, the tabs-overview
    // close and window.__screenBack. Escape/popstate (W1.5(c)/(d)) arm suppressNextHistoryPush()
    // BEFORE calling handleAndroidBack, expecting useHistorySync's effect to
    // consume it — but that effect is gated on the nav-key dependency array,
    // so it never runs when the key doesn't move, and the flag strands onto
    // whatever real navigation happens next, silently eating its pushState.
    const _origPushState = history.pushState;
    let _pushCalls = [];

    beforeEach(() => {
      _pushCalls = [];
      history.pushState = function (state, title, url) {
        _pushCalls.push({ state, title, url });
        return _origPushState.call(history, state, title, url);
      };
      PlatformBridge.isAndroid = false;
      delete window.__historyReady;
      clearSuppressNextHistoryPush();
      _resetHistoryEntries();
    });
    afterEach(() => {
      history.pushState = _origPushState;
    });

    function navKey(screen) {
      return {
        screen, bookId: null, chapterNum: null, letterId: null,
        studyId: null, studyChapterId: null, genreId: null, gardenPage: null,
      };
    }

    it('Back in a tab just opened goes to the tab it came from; when that one is on Home too the flag is cleared', () => {
      const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
      const booted = _pushCalls.length;
      const leaveNewTab = vi.fn(() => 'home');
      renderHook(() => useAndroidBack({ ...baseProps({ screen: 'home' }), leaveNewTab }));
      suppressNextHistoryPush();
      expect(window.handleAndroidBack()).toBe('true');
      expect(leaveNewTab).toHaveBeenCalledTimes(1);
      // A LATER, real navigation must push its entry
      sync.rerender({ k: navKey('library') });
      expect(_pushCalls.length).toBe(booted + 1);
    });

    it('Back on Home in any other tab still leaves the app', () => {
      const leaveNewTab = vi.fn(() => null);
      renderHook(() => useAndroidBack({ ...baseProps({ screen: 'home' }), leaveNewTab }));
      expect(window.handleAndroidBack()).toBe('false');
    });
  });

  describe('useAndroidBack — Answers Only God Can Give', () => {
    it('the landing opened from the Or ask row of Search backs to Search, not Home (PL-SEARCH 2)', () => {
      setAnswersFromSearch('why is the sky');
      try {
        const props = baseProps({ screen: 'answers-home' });
        renderHook(() => useAndroidBack(props));
        expect(window.handleAndroidBack()).toBe('true');
        expect(props.setScreen).toHaveBeenCalledWith('search');
        expect(props.goHome).not.toHaveBeenCalled();
      } finally { setAnswersFromSearch(null); }
    });

    it.each(['answers-group', 'answers-media', 'answers-saved'])('%s steps back to the landing', (screen) => {
      const props = baseProps({ screen });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.setScreen).toHaveBeenCalledWith('answers-home');
    });

    it('a topic opened from a list unwinds to that list by the tap-through stack', () => {
      /** @type {any} */ (globalThis).LETTER_SCREEN_SET = new Set(['answers-entry']);
      const props = baseProps({ backActive: true, screen: 'answers-entry' });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
    });
  });

  describe('useAndroidBack — hub and index screens', () => {
    it('Songs pops its own stack when the screen registered one', () => {
      const songsBack = vi.fn();
      window.__songsBack = songsBack;
      try {
        const props = baseProps({ screen: 'audio-library-songs' });
        renderHook(() => useAndroidBack(props));
        expect(window.handleAndroidBack()).toBe('true');
        expect(songsBack).toHaveBeenCalledTimes(1);
        expect(props.goNavOrigin).not.toHaveBeenCalled();
      } finally { delete window.__songsBack; }
    });

    it('Songs leaves by its origin when no Songs stack is registered', () => {
      const props = baseProps({ screen: 'audio-library-songs' });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
    });

    it('the journal editor returns to the viewer of the entry being edited', () => {
      const props = baseProps({ screen: 'journal-editor', journalEntryId: 'e5' });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.goJournalViewer).toHaveBeenCalledWith('e5');
    });

    it('a tab kept on one group of books shows the Bible\'s page, and Back leaves it at once, for Home', () => {
      const props = baseProps({ screen: 'scripture-genre', genreId: 'major-prophets' });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.goHome).toHaveBeenCalledTimes(1);
      expect(props.goScripturesHome).not.toHaveBeenCalled();
    });

    it('a collection index screen and the garden both back to Volumes', () => {
      /** @type {any} */ (globalThis).COL_BY_INDEX_SC = new Map([['vot-one-index', {}]]);
      for (const screen of ['vot-one-index', 'garden-view']) {
        const props = baseProps({ screen });
        const h = renderHook(() => useAndroidBack(props));
        expect(window.handleAndroidBack()).toBe('true');
        expect(props.goVolumesHome).toHaveBeenCalledTimes(1);
        h.unmount();
      }
    });

    // walk #76: the Garden has a door on Home too; Back goes where the reader came in, through the app's one helper.
    it('the garden backs through goGardenBack when the app gives one', () => {
      const goGardenBack = vi.fn();
      const props = { ...baseProps({ screen: 'garden-view' }), goGardenBack };
      const h = renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(goGardenBack).toHaveBeenCalledTimes(1);
      expect(props.goVolumesHome).not.toHaveBeenCalled();
      h.unmount();
    });
  });

  describe('useAndroidBack — chapter and study routes', () => {
    afterEach(() => { delete window.BOOKS; });

    it('a single-chapter book skips its one-row index and goes to the genre', () => {
      window.BOOKS = { jude: { chapters: [{}] } };
      const props = baseProps({ screen: 'bible-ch', bookId: 'jude', genreId: 'epistles' });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.setScreen).toHaveBeenCalledWith('scripture-genre');
      expect(props.setScreen).not.toHaveBeenCalledWith('bible-idx');
    });

    it('a multi-chapter book (corpus loaded) backs to its index', () => {
      window.BOOKS = { genesis: { chapters: [{}, {}] } };
      const props = baseProps({ screen: 'bible-ch', bookId: 'genesis' });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.setChapterNum).toHaveBeenCalledWith(null);
      expect(props.setScreen).toHaveBeenCalledWith('bible-idx');
    });

    it('a study chapter from search returns to search and clears the anchor', () => {
      const props = baseProps({ screen: 'bible-study-chapter', fromSearch: true });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.setFromSearch).toHaveBeenCalledWith(false);
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
      expect(props.setScreen).toHaveBeenCalledWith('search');
    });

    it('a chapter of a multi-chapter study backs to the study index', () => {
      const getStudyById = vi.fn(() => ({ chapters: [{}, {}] }));
      const props = baseProps({ screen: 'bible-study-chapter', studyId: 'st1', getStudyById });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(getStudyById).toHaveBeenCalledWith('st1');
      expect(props.setStudyChapterId).toHaveBeenCalledWith(null);
      expect(props.setScreen).toHaveBeenCalledWith('bible-study-index');
    });

    it('W37: studies that load after the first render still route a multi-chapter chapter back to its index', () => {
      // App() builds getStudyById over _studies() each render; at the first render the
      // study corpus has not loaded, so that render's lookup finds nothing. The mount-only
      // handler kept it, and every back from a study chapter went to the Studies home.
      const props = baseProps({ screen: 'home', studyId: null, getStudyById: () => null });
      const h = renderHook((p) => useAndroidBack(p), { initialProps: props });
      const loaded = vi.fn((id) => (id === 'st1' ? { chapters: [{}, {}] } : null));
      h.rerender({ ...props, screen: 'bible-study-chapter', studyId: 'st1', getStudyById: loaded });
      window.handleAndroidBack();
      expect(loaded).toHaveBeenCalledWith('st1');
      expect(props.setStudyChapterId).toHaveBeenCalledWith(null);
      expect(props.setScreen).toHaveBeenCalledWith('bible-study-index');
      expect(props.goStudiesHome).not.toHaveBeenCalled();
    });

    it('a one-chapter (or unknown) study backs straight to the Studies home', () => {
      for (const study of [{ chapters: [{}] }, null]) {
        const props = baseProps({ screen: 'bible-study-chapter', studyId: 'st1', getStudyById: () => study });
        const h = renderHook(() => useAndroidBack(props));
        window.handleAndroidBack();
        expect(props.goStudiesHome).toHaveBeenCalledTimes(1);
        expect(props.setScreen).not.toHaveBeenCalledWith('bible-study-index');
        h.unmount();
      }
    });
  });

  describe('useAndroidBack — letter screens via the COLLECTIONS registry', () => {
    it('a letter opened from a Matthew chapter returns there', () => {
      const props = baseProps({ screen: 'vot-one-letter', fromMatthewCh: 5 });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.setFromMatthewCh).toHaveBeenCalledWith(null);
      expect(props.setScreen).toHaveBeenCalledWith('matthew-ch');
    });

    it('a letter opened from search returns to search and clears the anchor', () => {
      const props = baseProps({ screen: 'vot-one-letter', fromSearch: true });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.setFromSearch).toHaveBeenCalledWith(false);
      expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
      expect(props.setScreen).toHaveBeenCalledWith('search');
    });

    it('a letter opened from a study returns to the study chapter', () => {
      const props = baseProps({ screen: 'vot-one-letter', fromStudies: true });
      renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      expect(props.setFromStudies).toHaveBeenCalledWith(false);
      expect(props.setScreen).toHaveBeenCalledWith('bible-study-chapter');
    });
  });

  describe('useAndroidBack — W1.5(c) Escape key (web only)', () => {
    let suppress, clear;
    beforeEach(() => {
      PlatformBridge.isAndroid = false;
      suppress = vi.fn(); clear = vi.fn();
      /** @type {any} */ (globalThis).__origClear = /** @type {any} */ (globalThis).clearSuppressNextHistoryPush;
      /** @type {any} */ (globalThis).noteOwnBack = suppress;
      /** @type {any} */ (globalThis).clearSuppressNextHistoryPush = clear;
    });
    afterEach(() => {
      delete /** @type {any} */ (globalThis).noteOwnBack;
      /** @type {any} */ (globalThis).clearSuppressNextHistoryPush = /** @type {any} */ (globalThis).__origClear;
      delete /** @type {any} */ (globalThis).__origClear;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      document.body.innerHTML = '';
    });

    function press(init) {
      const e = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, ...init });
      document.dispatchEvent(e);
      return e;
    }

    it('a page stays; the Garden, which fills the window, is left with the suppress handshake', () => {
      const props = baseProps({ screen: 'settings', goGardenBack: vi.fn() });
      const { rerender } = renderHook((p) => useAndroidBack(p), { initialProps: props });
      expect(press().defaultPrevented).toBe(false);
      expect(suppress).not.toHaveBeenCalled();
      expect(props.goNavOrigin).not.toHaveBeenCalled();
      rerender({ ...props, screen: 'garden-view' });
      expect(press().defaultPrevented).toBe(true);
      expect(suppress).toHaveBeenCalledTimes(1);
      expect(props.goGardenBack).toHaveBeenCalledTimes(1);
    });

    it('the player beside the page closes after what lies over it, and is nothing to Back', () => {
      const player = vi.fn(), sheet = vi.fn(), props = baseProps({ screen: 'settings' });
      modalRegistry.register({ id: 'player', dismiss: player, beside: true });
      modalRegistry.register({ id: 'sheet', dismiss: sheet });
      renderHook(() => useAndroidBack(props));
      press();
      expect([sheet.mock.calls.length, player.mock.calls.length]).toEqual([1, 0]);
      modalRegistry.unregister('sheet');
      window.handleAndroidBack();
      expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
      expect(player).not.toHaveBeenCalled();
      press();
      expect(player).toHaveBeenCalledTimes(1);
    });

    // W42 (sweep 2026-10-13): Escape in the listening desk's typed-speed field
    // (it cancels the typing and preventDefaults) also closed the whole desk here.
    it('W42: an Escape a control already handled dismisses nothing and navigates nowhere', () => {
      const dismiss = vi.fn();
      modalRegistry.register({ id: 'listening-desk', dismiss });
      const props = baseProps({ screen: 'settings' });
      renderHook(() => useAndroidBack(props));
      const field = document.createElement('input');
      document.body.appendChild(field);
      field.addEventListener('keydown', (ev) => ev.preventDefault());
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true }));
      expect(dismiss).not.toHaveBeenCalled();
      expect(suppress).not.toHaveBeenCalled();
      expect(props.goNavOrigin).not.toHaveBeenCalled();
    });

    it('an open modal is dismissed alone — never dismiss-AND-navigate', () => {
      const dismiss = vi.fn();
      modalRegistry.register({ id: 'sheet', dismiss });
      const props = baseProps({ screen: 'garden-view' });
      renderHook(() => useAndroidBack(props));
      const e = press();
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(e.defaultPrevented).toBe(true);
      expect(suppress).not.toHaveBeenCalled();
      expect(props.goNavOrigin).not.toHaveBeenCalled();
    });

    it.each([
      ['an input', () => document.createElement('input')],
      ['a textarea', () => document.createElement('textarea')],
      ['a contenteditable', () => { const d = document.createElement('div'); d.contentEditable = 'true'; d.tabIndex = 0; Object.defineProperty(d, 'isContentEditable', { value: true }); return d; }],
    ])('a focused %s keeps Escape for itself (blur, not navigate)', (_label, make) => {
      const el = make();
      document.body.appendChild(el);
      el.focus();
      expect(document.activeElement).toBe(el);
      const props = baseProps({ screen: 'settings' });
      renderHook(() => useAndroidBack(props));
      press();
      expect(suppress).not.toHaveBeenCalled();
      expect(props.goNavOrigin).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(document.body);
      el.remove();
    });

    it('a search field with words in it is left to the browser, which empties it; empty, it is left', () => {
      const el = Object.assign(document.createElement('input'), { type: 'search', value: 'mercy' });
      document.body.appendChild(el);
      el.focus();
      renderHook(() => useAndroidBack(baseProps({ screen: 'settings' })));
      expect(press().defaultPrevented).toBe(false);
      expect(document.activeElement).toBe(el);
      el.value = '';
      press();
      expect(document.activeElement).toBe(document.body);
      el.remove();
    });
  });

  describe('useAndroidBack — W1.5(d) popstate + root double-tap exit (web only)', () => {
    let suppress, clear, pushSpy, goSpy, entries;
    beforeEach(async () => {
      PlatformBridge.isAndroid = false;
      entries = 9;   // the window's, the ones before the app included
      vi.spyOn(history, 'length', 'get').mockImplementation(() => entries);
      goSpy = vi.spyOn(history, 'go').mockImplementation(() => {});
      const toast = await import('../utils/root-exit-toast.js');
      toast._reset();
      let armed = false;
      suppress = vi.fn(() => { armed = true; }); clear = vi.fn(() => { armed = false; });
      /** @type {any} */ (globalThis).__origSuppress = /** @type {any} */ (globalThis).suppressNextHistoryPush;
      /** @type {any} */ (globalThis).__origClear = /** @type {any} */ (globalThis).clearSuppressNextHistoryPush;
      /** @type {any} */ (globalThis).suppressNextHistoryPush = /** @type {any} */ (globalThis).noteOwnBack = suppress;
      /** @type {any} */ (globalThis).clearSuppressNextHistoryPush = clear;
      /** @type {any} */ (globalThis).isHistoryPushSuppressed = () => armed;
      _resetHistoryEntries();
      pushSpy = vi.spyOn(history, 'pushState');
      window.__historyReady = true;
    });
    afterEach(async () => {
      (await import('../utils/root-exit-toast.js'))._reset();
      /** @type {any} */ (globalThis).suppressNextHistoryPush = /** @type {any} */ (globalThis).__origSuppress;
      delete /** @type {any} */ (globalThis).noteOwnBack;
      /** @type {any} */ (globalThis).clearSuppressNextHistoryPush = /** @type {any} */ (globalThis).__origClear;
      delete /** @type {any} */ (globalThis).__origSuppress; delete /** @type {any} */ (globalThis).__origClear;
      delete /** @type {any} */ (globalThis).isHistoryPushSuppressed;
      delete window.__historyReady;
    });

    const pop = () => window.dispatchEvent(new PopStateEvent('popstate', { state: null }));

    it('a Back router that throws clears the suppress flag and keeps the app mounted (mw17 s02.3)', async () => {
      const { isArmed } = await import('../utils/root-exit-toast.js');
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      const props = baseProps({ screen: 'settings' });
      props.goNavOrigin.mockImplementation(() => { throw new Error('router bug'); });
      renderHook(() => useAndroidBack(props));
      expect(() => pop()).not.toThrow();
      expect(suppress).toHaveBeenCalledTimes(1);
      expect(clear).toHaveBeenCalledTimes(1);    // the next real navigation pushes its entry
      expect(pushSpy).toHaveBeenCalledTimes(1);  // the popped entry is put back: the app stays
      expect(isArmed()).toBe(false);             // not treated as a Back at the root
      expect(err).toHaveBeenCalled();
      err.mockRestore();
    });

    /* Chrome's own Back leaves over every entry the app added; Safari's took them one by one, a press and a message each: after six
       pages, thirteen presses at Home, "Press back again to exit" on every other one (2026-12-27, a real window). */
    it('first back at root pushes a replacement entry and arms the exit toast; the second leaves, over every page he has read', async () => {
      const { isArmed } = await import('../utils/root-exit-toast.js');
      const popTo = (n) => window.dispatchEvent(new PopStateEvent('popstate', { state: { n } }));
      renderHook(() => useAndroidBack(baseProps({ screen: 'home' })));
      for (let i = 0; i < 6; i++) pushHistoryEntry();
      pushSpy.mockClear();
      popTo(5);
      expect(clear).toHaveBeenCalledTimes(1);
      expect(pushSpy).toHaveBeenCalledTimes(1);
      expect(isArmed()).toBe(true);
      expect(goSpy).not.toHaveBeenCalled();
      popTo(5);
      expect(pushSpy).toHaveBeenCalledTimes(1); // no second replacement
      expect(isArmed()).toBe(false);
      expect(goSpy).toHaveBeenCalledExactlyOnceWith(-6);   // five entries of the app, and the page it stands on
    });

    it('nothing to leave to (the app on an iPhone\'s Home Screen): a Back at Home says nothing; an Android phone closes it', async () => {
      const { isArmed } = await import('../utils/root-exit-toast.js');
      renderHook(() => useAndroidBack(baseProps({ screen: 'home' })));
      entries = 2;   // the app's own, and the replacement
      pop();
      expect(isArmed()).toBe(false);
      expect(pushSpy).toHaveBeenCalledTimes(1);   // the app stays
      const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) Chrome/159.0.0.0 Mobile');
      pop();
      expect(isArmed()).toBe(true);
      ua.mockRestore();
    });
  });

  describe('useAndroidBack + useHistorySync — W38 browser Back never runs out on a non-home screen (web only)', () => {
    // The browser's Back only reaches the app while the page has an entry above its own
    // to pop; at the page's own entry it leaves the PWA. Forward navs push one entry each,
    // but a boot onto a restored screen pushed none, and a Back that only closed something
    // (a sheet, the tabs overview, a notebook level, a songs frame) used up an entry that
    // belonged to a screen. So Back left the app while the reader was still screens deep.
    const _orig = history.pushState;
    let pushes = 0, at = 0;   // at: the number of the entry the page stands on
    beforeEach(() => {
      pushes = at = 0;
      history.pushState = function (state, title, url) { pushes++; at = state.n; return _orig.call(history, state, title, url); };
      PlatformBridge.isAndroid = false;
      delete window.__historyReady;
      clearSuppressNextHistoryPush();
      _resetHistoryEntries();
    });
    afterEach(() => {
      history.pushState = _orig;
      delete window.__historyReady;
      delete window.__songsBack;
    });

    const navKey = (screen) => ({
      screen, bookId: null, chapterNum: null, letterId: null,
      studyId: null, studyChapterId: null, genreId: null, gardenPage: null,
    });
    /** Back over `n` entries: the page stands on an earlier one, whose state the browser hands over. */
    const pop = (n = 1) => { at = Math.max(0, at - n); window.dispatchEvent(new PopStateEvent('popstate', { state: at ? { n: at } : null })); };

    it('booting onto a restored screen seeds one entry; booting on Home seeds none', () => {
      const a = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
      expect(pushes).toBe(0);
      a.unmount();
      // the app's real mount after a throwaway first one, now on the restored screen
      const b = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('bible-ch') } });
      expect(pushes).toBe(1);
      b.unmount();
      renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('bible-ch') } });
      expect(pushes).toBe(1); // once per page
    });

    it('a deep boot backs one level at a time all the way Home, never out of the app', () => {
      const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('bible-ch') } });
      expect(pushes).toBe(1);
      const props = baseProps({ screen: 'bible-ch', bookId: 'genesis' });
      const back = renderHook((p) => useAndroidBack(p), { initialProps: props });

      pop(); // uses the seeded entry; the app routes bible-ch -> bible-idx
      expect(props.setScreen).toHaveBeenCalledWith('bible-idx');
      sync.rerender({ k: navKey('bible-idx') });
      back.rerender({ ...props, screen: 'bible-idx' });
      expect(pushes).toBe(2); // no entry left on a non-home screen: one more for its Back

      pop(); // bible-idx -> the Scriptures home
      expect(props.goScripturesHome).toHaveBeenCalledTimes(1);
      sync.rerender({ k: navKey('scriptures-home') });
      back.rerender({ ...props, screen: 'scriptures-home' });
      expect(pushes).toBe(3);

      pop(); // -> Home: the root needs no extra entry (its own exit flow takes over)
      sync.rerender({ k: navKey('home') });
      expect(pushes).toBe(3);
    });

    it('entries the reader already has are used first: no extra entry while one is left', () => {
      const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
      sync.rerender({ k: navKey('bible-idx') });
      sync.rerender({ k: navKey('bible-ch') });
      expect(pushes).toBe(2);
      const props = baseProps({ screen: 'bible-ch', bookId: 'genesis' });
      renderHook((p) => useAndroidBack(p), { initialProps: props });
      pop();
      sync.rerender({ k: navKey('bible-idx') });
      expect(pushes).toBe(2);
    });

    it('a Back over two entries at once (the list behind a long press on Back) uses two: the next one stays in the app', () => {
      const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
      sync.rerender({ k: navKey('bible-idx') });
      sync.rerender({ k: navKey('bible-ch') });
      renderHook((p) => useAndroidBack(p), { initialProps: baseProps({ screen: 'bible-ch', bookId: 'genesis' }) });
      pop(2);   // the app goes one page back, and both entries are used
      sync.rerender({ k: navKey('bible-idx') });
      expect(pushes).toBe(3);
    });

    it('the browser\'s Forward changes nothing, and Back goes on from the page he is on', () => {
      const go = (/** @type {any} */ state) => window.dispatchEvent(new PopStateEvent('popstate', { state }));
      const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
      const states = ['library', 'bible-idx', 'bible-ch'].map((s) => { sync.rerender({ k: navKey(s) }); return history.state; });
      const props = baseProps({ screen: 'bible-ch', bookId: 'genesis' });
      const back = renderHook((p) => useAndroidBack(p), { initialProps: props });
      go(states[1]);
      expect(props.setScreen).toHaveBeenLastCalledWith('bible-idx');
      sync.rerender({ k: navKey('bible-idx') });
      back.rerender({ ...props, screen: 'bible-idx' });

      go(states[2]);
      expect(props.goScripturesHome).not.toHaveBeenCalled();
      expect(props.setScreen).toHaveBeenCalledTimes(1);
      go(states[1]);
      expect(props.goScripturesHome).toHaveBeenCalledTimes(1);
      expect(pushes, 'nothing was added on the way').toBe(3);
    });

    // A link is a step of the browser's inside a page too (inPage), so its Back needs no word that no page changed.
    it.each([
      ['a chapter', { screen: 'bible-ch', bookId: 'john', chapterNum: 3 }, {}],
      ['a letter', { screen: 'vot-one-letter', letterId: 'the-wide-path' }, {}],
      ['a letter the study opened, whose chapter the link takes from beside it', { screen: 'vot-one-letter', letterId: 'the-wide-path' }, { bookId: 'matthew', chapterNum: 5 }],
      ['a journal entry', { screen: 'journal-viewer', journalEntryId: 'e1' }, {}],
    ])('a link inside %s has an entry of its own, which its Back uses', (_name, page, beside) => {
      const there = { screen: 'home', bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, journalEntryId: null, ...page };
      const { result } = renderHook(() => {
        const [nav, setNav] = React.useState({ ...there, ...beside }), [stack, setStack] = React.useState(/** @type {any[]} */ ([]));
        const set = (/** @type {string} */ k) => (/** @type {any} */ v) => setNav((n) => ({ ...n, [k]: v }));
        const setters = { setScreen: set('screen'), setBookId: set('bookId'), setChapterNum: set('chapterNum'), setLetterId: set('letterId'), setStudyId: set('studyId'), setStudyChapterId: set('studyChapterId'), setJournalEntryId: set('journalEntryId') };
        const from = useFromLetterStack({ tabField: (/** @type {string} */ k) => (k === 'fromLetterStack' ? [stack, setStack] : [null, () => {}]), ...nav, ...setters });
        useHistorySync({ ...nav, genreId: null, gardenPage: null, inPage: from.inPage });
        useAndroidBack(baseProps({ ...nav, ...setters, ...from }));
        return { nav, stack, follow: () => { from.pushFromLetter({ sourceScreen: nav.screen, sourceBookId: nav.bookId, sourceChapterNum: nav.chapterNum, sourceLetterId: nav.letterId, sourceStudyId: null, sourceStudyChapterId: null, sourceJournalEntryId: nav.journalEntryId, destSnapshot: there }); setNav(there); } };
      });
      const own = pushes;
      act(() => { result.current.follow(); }); act(() => { result.current.follow(); });
      expect(pushes).toBe(own + 2);
      act(() => { pop(); });
      expect(result.current.stack.length).toBe(1);
      act(() => { pop(); });
      expect([result.current.stack, result.current.nav]).toEqual([[], { ...there, ...beside }]);
      expect([pushes, isHistoryPushSuppressed()], 'the page keeps its own entry, and the next page is not taken for a Back').toEqual([own + 2, false]);
    });

    it('a Back that only closes a sheet gives the screen back the entry it used', () => {
      const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
      sync.rerender({ k: navKey('library') });
      expect(pushes).toBe(1);
      const props = baseProps({ screen: 'library' });
      renderHook((p) => useAndroidBack(p), { initialProps: props });
      const dismiss = vi.fn();
      modalRegistry.register({ id: 'note-sheet', dismiss });
      pop();
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(props.goNavOrigin).not.toHaveBeenCalled();
      expect(pushes).toBe(2);
    });

    // 2026-12-31: Safari, Firefox and any browser on a computer. Home as the app opens and the page a friend's link opened have
    // no entry of the app's, so the Back meant for the menu or the sheet over them was the browser's own, and left.
    describe('what is open over a page that has no entry has one, for the Back that closes it', () => {
      /** @type {any} */ let leave;
      beforeEach(() => { modalRegistry._reset(); history.replaceState(null, ''); leave = vi.spyOn(history, 'go').mockImplementation(() => {}); });
      afterEach(() => { modalRegistry._reset(); delete /** @type {any} */ (window).__votOpening; delete /** @type {any} */ (window).CloseWatcher; vi.restoreAllMocks(); });
      const open = (/** @type {string} */ id) => { const dismiss = vi.fn(() => modalRegistry.unregister(id)); modalRegistry.register({ id, dismiss }); return dismiss; };
      const onPage = (/** @type {any} */ over) => { const props = baseProps(over); renderHook((p) => useAndroidBack(p), { initialProps: props }); return props; };
      /** The page a link opened, on John 3. */
      const byLink = () => {
        const w = /** @type {any} */ (window);
        w.__votOpening = { el: document.createElement('div') };
        const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: { ...navKey('bible-ch'), bookId: 'john', chapterNum: 3 } } });
        w.__votOpening.el = null;
        return sync;
      };

      it('at Home, a card over a sheet: one Back each', () => {
        renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
        onPage({ screen: 'home' });
        const sheet = open('sheet'), card = open('card');
        expect(pushes).toBe(2);
        pop();
        expect(card).toHaveBeenCalledWith('back');
        expect(sheet).not.toHaveBeenCalled();
        pop();
        expect(sheet).toHaveBeenCalledWith('back');
        expect(pushes).toBe(2);
      });

      it('on a link’s page: Back closes the menu, the next Back is to the chat', () => {
        byLink();
        const props = onPage({ screen: 'bible-ch', bookId: 'john' }), menu = open('menu');
        expect(pushes).toBe(1);
        pop();
        expect(menu).toHaveBeenCalledWith('back');
        expect(pushes, 'no entry put under the link’s page').toBe(1);
        expect(props.setScreen).not.toHaveBeenCalled();
        expect(leave).not.toHaveBeenCalled();
      });

      it('one closed by its own button leaves its entry for the next: they do not pile up', () => {
        renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
        for (let i = 0; i < 5; i++) open('sheet')();
        expect(pushes).toBe(1);
      });
    });

    it('popping a Songs frame keeps the screen an entry and does not strand the push flag', () => {
      const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
      sync.rerender({ k: navKey('audio-library-songs') });
      expect(pushes).toBe(1);
      renderHook((p) => useAndroidBack(p), { initialProps: baseProps({ screen: 'audio-library-songs' }) });
      window.__songsBack = vi.fn(() => true); // a frame popped; the screen stays
      pop();
      expect(window.__songsBack).toHaveBeenCalledTimes(1);
      expect(pushes).toBe(2);
      // the next real navigation still pushes its own entry
      sync.rerender({ k: navKey('settings') });
      expect(pushes).toBe(3);
    });

    // A step of the way back that opens no page: a link to a verse further down the chapter. It had no entry of its own, so its
    // Back used the page's; and the flag armed for a page that never moved took the next page's entry too. Opened on John 3,
    // the app was gone at the second Back, with "Back to John" over the chapter.
    describe('with the way back of the links', () => {
      const at = (screen, over = {}) => ({ screen, bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, journalEntryId: null, ...over });
      /** The three hooks as the app joins them, the place and the way back being the tab's. */
      const app = (start, way = []) => renderHook(() => {
        const [nav, go] = React.useState(start);
        const [stack, setStack] = React.useState(way);
        const set = (k) => (v) => go((n) => ({ ...n, [k]: v }));
        const setters = { setScreen: set('screen'), setBookId: set('bookId'), setChapterNum: set('chapterNum'), setLetterId: set('letterId'), setStudyId: set('studyId'), setStudyChapterId: set('studyChapterId'), setJournalEntryId: set('journalEntryId') };
        const links = useFromLetterStack({ tabField: (key) => (key === 'fromLetterStack' ? [stack, setStack] : [null, () => {}]), ...nav, ...setters });
        useHistorySync({ ...nav, genreId: null, gardenPage: null, inPage: links.inPage });
        useAndroidBack({ ...baseProps(), ...nav, ...links, ...setters });
        return { nav, go: (to) => act(() => go(to)), links };
      }).result;
      const john3 = at('bible-ch', { bookId: 'john', chapterNum: 3 });
      const inJohn3 = { sourceScreen: 'bible-ch', sourceBookId: 'john', sourceChapterNum: 3, sourceLetterTitle: 'John 3:2', destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3 } };

      it('a link inside one page is a step of its own: its Back leaves the pages their entries', () => {
        const r = app(at('home'));
        r.current.go(at('bible-idx', { bookId: 'john' }));
        r.current.go(john3);
        expect(pushes).toBe(2);
        act(() => r.current.links.pushFromLetter(inJohn3));
        expect(pushes).toBe(3);
        act(() => pop());
        expect(r.current.links.backActive).toBe(false);
        expect(r.current.nav).toEqual(john3);
        act(() => pop());
        expect(r.current.nav.screen).toBe('bible-idx');
        expect(pushes, 'nothing was added on the way').toBe(3);
        r.current.go(at('settings'));
        expect(pushes, 'and the next page he opens has its entry').toBe(4);
      });

      it('opened again on that page, both Backs stay in the app', () => {
        const r = app(john3, [inJohn3]);
        expect(pushes).toBe(1);
        act(() => pop());
        expect(r.current.links.backActive).toBe(false);
        expect(pushes, 'the page he is still on has an entry for its Back').toBe(2);
        act(() => pop());
        expect(r.current.nav.screen).toBe('bible-idx');
      });

      // A page a friend's link opened has no entry of its own: its Back goes back to the chat. A link followed in it is his own step.
      it('in a page a friend’s link opened, a link has its own Back; the friend’s link has none, also to the page he had open', () => {
        const w = /** @type {any} */ (window);
        try {
          w.__votOpening = { el: document.createElement('div') };
          const r = app(at('home'));
          r.current.go(john3);
          act(() => r.current.links.pushFromLetter(inJohn3));   // a second link of his, to the chapter now open
          expect(pushes).toBe(0);
          w.__votOpening.el = null;
          act(() => r.current.links.pushFromLetter(inJohn3));
          expect(pushes).toBe(1);
          act(() => pop());
          expect(r.current.nav).toEqual(john3);
        } finally { delete w.__votOpening; }
      });
    });
  });
});

describe("the browser's entries", () => {
  const _origPushState = history.pushState;
  let _pushCalls = [];

  beforeEach(() => {
    _pushCalls = [];
    // Spy on pushState — jsdom implements it but lets us count calls.
    history.pushState = function(state, title, url) {
      _pushCalls.push({ state, title, url });
      return _origPushState.call(history, state, title, url);
    };
    // Clear the Android guard between tests (U14: the hook now reads
    // PlatformBridge.isAndroid, not window.AndroidBridge — default to web).
    PlatformBridge.isAndroid = false;
    delete window.AndroidBridge;
    delete window.__historyReady;
    // Defensively clear any stranded suppress flag from a prior test, and the
    // W38 entry count + once-per-page boot seed.
    clearSuppressNextHistoryPush();
    _resetHistoryEntries();
  });

  /** Build a standard nav-key with sensible defaults. */
  function nav(overrides) {
    return {
      screen: 'home',
      bookId: null,
      chapterNum: null,
      letterId: null,
      studyId: null,
      studyChapterId: null,
      genreId: null,
      gardenPage: null,
      journalEntryId: null,
      ...overrides,
    };
  }

  describe('the page a link opened (newcomer, 12-22)', () => {
    it('keeps the link\'s address; the next page has the app\'s plain one, and Back finds the link\'s again', () => {
      const real = location.pathname + location.search;
      history.replaceState({}, '', '/app/?p=letter%3Athe-wide-path%3A3');
      const { rerender } = renderHook((k) => useHistorySync(k), { initialProps: nav({ letterId: 'the-wide-path' }) });
      expect(location.search).toBe('?p=letter%3Athe-wide-path%3A3');
      rerender(nav({ letterId: 'the-seventh-day' }));
      expect(location.pathname + location.search).toBe('/app/');
      expect(_pushCalls).toHaveLength(1);
      history.replaceState(null, '', real);
    });
  });

  describe('useHistorySync — initial mount', () => {
    it('W38: a first mount on a restored (non-home) screen seeds exactly one entry for its Back', () => {
      renderHook(() => useHistorySync(nav({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 })));
      expect(_pushCalls.length).toBe(1);
    });
  });

  describe('useHistorySync — nav-key changes', () => {
    it('pushes on a journal entry-to-entry link (mw17 s03.1: the screen stays journal-viewer)', () => {
      const { rerender } = renderHook(({ k }) => useHistorySync(k), {
        initialProps: { k: nav({ screen: 'journal-viewer', journalEntryId: 'a' }) },
      });
      rerender({ k: nav({ screen: 'journal-viewer', journalEntryId: 'b' }) });
      expect(_pushCalls.length).toBe(2); // the W38 boot seed + this nav
    });

    it('a link to another place of the same page has an entry for its Back, which leaves the page its own', () => {
      const psalm = { screen: 'bible-ch', bookId: 'psalms', chapterNum: 119 };
      const { rerender } = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: nav(psalm) } });
      expect(_pushCalls.length).toBe(1);   // the app opened on it: the W38 boot seed
      rerender({ k: nav({ ...psalm, inPage: 1 }) });
      expect(_pushCalls.length).toBe(2);
      noteHistoryPop(_pushCalls[0].state); suppressNextHistoryPush();   // Back
      rerender({ k: nav(psalm) });
      expect(_pushCalls.length).toBe(2);
      expect(isHistoryPushSuppressed(), 'the next page is not taken for a Back').toBe(false);
    });

    it('does NOT push when no nav-key field changed (StrictMode safety / re-render no-op)', () => {
      const { rerender } = renderHook(({ k }) => useHistorySync(k), {
        initialProps: { k: nav({ screen: 'home' }) },
      });
      // Re-render with structurally identical key — should not push.
      rerender({ k: nav({ screen: 'home' }) });
      rerender({ k: nav({ screen: 'home' }) });
      expect(_pushCalls).toEqual([]);
    });
  });

  describe('useHistorySync — suppressNextHistoryPush', () => {
    it('a link somebody sent: the way to its words adds no entry, so Back goes back to the chat (12-22)', () => {
      /** @type {any} */ (window).__votOpening = { el: document.createElement('div'), after: [] };
      try {
        const { rerender } = renderHook((p) => useHistorySync(p), { initialProps: nav({ screen: 'about' }) });
        rerender(nav({ screen: 'vot-one-letter', letterId: 'the-wide-path' }));
        expect(_pushCalls.length).toBe(0);
        /** @type {any} */ (window).__votOpening.el = null;   // he stands on the words
        rerender(nav({ screen: 'home' }));
        expect(_pushCalls.length).toBe(1);
      } finally { delete /** @type {any} */ (window).__votOpening; }
    });
  });

  describe("useHistorySync: a Back by the app's own button (\"Back to ...\") or Escape", () => {
    const PSALM = nav({ screen: 'bible-ch', bookId: 'psalms', chapterNum: 119 });
    const JOHN = nav({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
    const LINKED = { ...PSALM, inPage: 1 };   // a link to another place of the same page
    /** @type {any} */ let back;
    beforeEach(() => { back = vi.spyOn(history, 'back').mockImplementation(() => {}); });
    afterEach(() => { back.mockRestore(); });
    /** @param {any} first */
    const begin = (first) => {
      const { rerender } = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: first } });
      return (/** @type {any} */ k) => rerender({ k });
    };
    const entry = (/** @type {number} */ i) => _pushCalls[i].state;

    it.each([['another page', JOHN], ['another place of the page', LINKED]])("steps back over the entry of a link to %s, which the browser's Back would have used", (_name, there) => {
      const go = begin(PSALM);   // its own entry, 1: the boot seed
      go(there);
      noteOwnBack(); go(PSALM);
      expect(_pushCalls.length, 'none for the way back').toBe(2);
      expect(back).toHaveBeenCalledTimes(1);
      expect(noteHistoryPop(entry(0)), 'the popstate of it is not a Back').toBe(true);
      expect(noteHistoryPop(null), 'the next one is').toBe(false);
    });

    it('leaves one entry: a page needs it for its Back, and Home to say "Press back again to exit"', () => {
      const go = begin(PSALM);
      noteOwnBack(); go(nav({ screen: 'bible-home' }));
      noteOwnBack(); go(nav());
      expect(back).not.toHaveBeenCalled();
      expect(_pushCalls.length).toBe(1);
    });

    it.each([['one popstate', [0]], ['two', [1, 0]]])('two at once, answered by %s', (_name, pops) => {
      const go = begin(PSALM);
      go(JOHN); go(LINKED);
      noteOwnBack(); go(JOHN); noteOwnBack(); go(PSALM);
      expect(back).toHaveBeenCalledTimes(2);
      pops.forEach((i) => expect(noteHistoryPop(entry(i))).toBe(true));
      expect(noteHistoryPop(null)).toBe(false);
    });

    it("on the page a chat's link opened, the next Back is to the chat, whichever way he came back to it", () => {
      const w = /** @type {any} */ (window), o = w.__votOpening = { el: document.createElement('div'), after: [] };
      try {
        const go = begin(nav({ screen: 'about' }));
        go(PSALM); o.el = /** @type {any} */ (null);
        go(JOHN);
        noteHistoryPop(null); suppressNextHistoryPush(); go(PSALM);
        expect(_pushCalls.length, "the browser's Back: no entry put under the page").toBe(1);
        go(LINKED);
        noteOwnBack(); go(PSALM);
        expect(back).toHaveBeenCalledTimes(1);
      } finally { delete w.__votOpening; }
    });
  });

  describe('useHistorySync: a link opened in the window the app already has (break2)', () => {
    const opened = (/** @type {number} */ index) => {
      const w = /** @type {any} */ (window), o = w.__votOpening = { el: document.createElement('div'), after: /** @type {any[]} */ ([]) };
      w.navigation = { currentEntry: { index } };
      try {
        const { rerender } = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: nav({ screen: 'home' }) } });
        rerender({ k: nav({ screen: 'bible-ch' }) });
        expect(_pushCalls.length).toBe(0);   // the words are still on their way: a reload then asks for them again
        o.el = /** @type {any} */ (null); o.after.forEach((fn) => fn());
        return _pushCalls.length;
      } finally { delete w.__votOpening; delete w.navigation; }
    };
    it('the app is behind it: Back has an entry of its own to use', () => { expect(opened(2)).toBe(1); });
    it('a chat is behind it: Back goes back there', () => { expect(opened(0)).toBe(0); });
    // 2026-12-27: Back from the link's words went Home, and a reload there (an update, a page the phone had put away) went
    // to the link's words again, every time. A mark alone would do for that, but then the same link, tapped again from
    // there, did nothing: index.html's head takes the link off a marked address that names one.
    it('the page under the link\'s has the plain address: a reload after Back stays there, and the same link opens again', async () => {
      const real = location.pathname + location.search;
      history.replaceState(null, '', '/app/?p=bible%3Ajohn%3A3%3A16');
      try {
        expect(opened(2)).toBe(1);
        expect(location.search).toBe('');
        await new Promise((r) => { window.addEventListener('popstate', r, { once: true }); history.back(); });
        expect(location.pathname + location.search).toBe('/app/');
      } finally { history.replaceState(null, '', real); }
    });
  });

  describe('useHistorySync — Android guard', () => {
    it('does NOT push on Android (PlatformBridge.isAndroid)', () => {
      PlatformBridge.isAndroid = true;
      try {
        const { rerender } = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: nav({ screen: 'home' }) } });
        rerender({ k: nav({ screen: 'library' }) });
        rerender({ k: nav({ screen: 'notes-index' }) });
        expect(_pushCalls).toEqual([]);
      } finally { PlatformBridge.isAndroid = false; }
    });
  });
});

describe('a page inside a page', () => {
  const w = /** @type {any} */ (window);
  const nav = (/** @type {string} */ screen) => ({ screen, bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, genreId: null, gardenPage: null });
  let pushes = 0, leave = /** @type {any} */ (null);
  const pop = () => act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { n: history.state.n - 1 } })); });

  beforeEach(() => {
    _resetHistoryEntries(); modalRegistry._reset(); history.replaceState(null, ''); pushes = 0;
    const push = history.pushState.bind(history);
    vi.spyOn(history, 'pushState').mockImplementation((...a) => { pushes++; push(...a); });
    leave = vi.spyOn(history, 'go').mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); modalRegistry._reset(); _resetHistoryEntries(); delete w.__votOpening; delete w.__historyReady; delete w.__screenBack; });

  /** A screen with pages inside it, `at` of them open. */
  function pages(/** @type {string} */ screen, at = 0) {
    return renderHook(() => {
      const [depth, setDepth] = React.useState(at);
      useInnerBack(depth ? () => setDepth(depth - 1) : null, depth);
      useHistorySync(nav(screen));
      useAndroidBack(/** @type {any} */ ({ screen, goNavOrigin: () => {}, goHome: () => {}, cancelDwell: () => {}, setScreen: () => {}, getStudyById: () => null }));
      return { depth, open: () => setDepth((d) => d + 1), up: () => setDepth((d) => d - 1) };
    }).result;
  }

  describe('a page inside a page has a Back of its own in the browser', () => {
    // 2026-12-31: a friend's plan link, "Pace", and Back: the app was gone.
    it('on the page a link opened: Back is that page, and the next one the chat', () => {
      w.__votOpening = { el: document.createElement('div') };
      const r = pages('reading-plans');
      w.__votOpening.el = null;
      expect(pushes).toBe(0);
      act(() => r.current.open());
      expect(pushes).toBe(1);
      pop();
      expect(r.current.depth).toBe(0);
      expect(leave).not.toHaveBeenCalled();
      expect(pushes, 'no entry put under the link’s page').toBe(1);
    });

    it('a sheet over it: the sheet, the page, one Back each', () => {
      w.__votOpening = { el: document.createElement('div') };
      const r = pages('reading-plans');
      w.__votOpening.el = null;
      act(() => r.current.open());
      const dismiss = vi.fn(() => modalRegistry.unregister('sheet'));
      modalRegistry.register({ id: 'sheet', dismiss });
      expect(pushes).toBe(2);
      pop();
      expect(dismiss).toHaveBeenCalled();
      expect(r.current.depth).toBe(1);
      pop();
      expect(r.current.depth).toBe(0);
      expect(leave).not.toHaveBeenCalled();
    });

    it('two deep: each opens with its own, so no Back has to put one back', () => {
      const r = pages('settings');
      const own = pushes;
      act(() => r.current.open()); act(() => r.current.open());
      expect(pushes).toBe(own + 2);
      pop(); pop();
      expect(r.current.depth).toBe(0);
      expect(pushes).toBe(own + 2);
    });
  });
});

describe('the way back from a link', () => {
  let _prevHandoff;
  beforeEach(() => {
    // Production hooks call window.navHandoff.* — _entry-b globalizes it in
    // the app; mirror that here (tapThroughBack clears 'pendingHighlight').
    _prevHandoff = window.navHandoff;
    window.navHandoff = navHandoff;
    navHandoff._resetForTests();
    clearSuppressNextHistoryPush();
  });
  afterEach(() => {
    window.navHandoff = _prevHandoff;
    navHandoff._resetForTests();
  });

  /** The 7 tracked nav fields, all at their "nowhere" value. */
  const NAV = {
    screen: 'home', bookId: null, chapterNum: null, letterId: null,
    studyId: null, studyChapterId: null, journalEntryId: null,
  };

  /**
   * Render the hook with a real (useState-backed) tabField so pushes and pops
   * actually round-trip, and spy setters so the source-restore is observable.
   * `rerender(navOverrides)` moves the app's nav position — which is what the
   * prune effect and backHint react to.
   */
  function setup(nav = {}) {
    const setters = {
      setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(),
      setLetterId: vi.fn(), setStudyId: vi.fn(), setStudyChapterId: vi.fn(),
      setJournalEntryId: vi.fn(), setSurpriseAnchor: vi.fn(),
    };
    const { result, rerender } = renderHook(
      (navProps) => {
        const [stack, setStack] = React.useState([]);
        // searchOrigin (useSearch's) and navOrigin (App's) are tabFields, read-only
        // here: a rerender's `searchOrigin` / `navOrigin` stands for them (null
        // when no detour is open).
        const { searchOrigin = null, navOrigin = null, fromSearch = false, scrollPositions, ...nav } = navProps;
        const tabField = (key) => {
          if (key === 'searchOrigin') return [searchOrigin, () => {}];
          if (key === 'navOrigin') return [navOrigin, () => {}];
          if (key === 'fromSearch') return [fromSearch, () => {}];
          if (key === 'surpriseAnchor') return [null, setters.setSurpriseAnchor];
          if (key === 'scrollPositions') return [scrollPositions, () => {}];
          if (key !== 'fromLetterStack') throw new Error('unexpected tabField: ' + key);
          return [stack, setStack];
        };
        return useFromLetterStack({ tabField, ...NAV, ...nav, ...setters });
      },
      { initialProps: nav },
    );
    return { result, rerender: (n = {}) => rerender(n), setters };
  }

  /** A full source-context entry, as the push paths build it. */
  const entry = (over = {}) => ({
    sourceScreen: 'notes-index', sourceBookId: null, sourceChapterNum: null,
    sourceLetterId: null, sourceStudyId: null, sourceStudyChapterId: null,
    sourceJournalEntryId: null, sourceLetterTitle: 'Notes',
    sourceVolumeLabel: null, destSnapshot: null, ...over,
  });

  // ── a result Search opened on the very page he came from ─────────────────

  describe('useFromLetterStack — a result of Search on the page a plan or a link opened', () => {
    // A plan's John 1, John 1:45 found by Search: Back went to the plan's list, past the results.
    it('Back goes to the results first; from the page itself, and after a link followed since, the way back is as it was', () => {
      const john = { screen: 'bible-ch', bookId: 'john', chapterNum: 1 };
      const { result, rerender } = setup(john);
      act(() => { result.current.pushFromLetter(entry({ sourceScreen: 'reading-plans', destSnapshot: john })); });
      expect(result.current.backActive).toBe(true);
      act(() => { result.current.setFromLetterStack((way) => way.map((e) => ({ ...e, searched: true }))); });   // as use-search.js opens a result
      rerender({ ...john, fromSearch: true, searchOrigin: john });
      expect([result.current.backActive, result.current.backHint]).toEqual([false, null]);
      act(() => { result.current.pushFromLetter(entry({ sourceScreen: 'bible-ch', destSnapshot: john })); });
      expect(result.current.backActive).toBe(true);
      act(() => { result.current.tapThroughBack(); });
      expect(result.current.backActive).toBe(false);
      rerender(john);                                       // back on the page Search was opened from
      expect([result.current.backActive, result.current.fromLetterStack.length]).toEqual([true, 1]);
    });
  });

  // ── a link to a passage of the page he is on ─────────────────────────────

  describe('useFromLetterStack — a link to a passage of the same page', () => {
    const john = { screen: 'bible-ch', bookId: 'john', chapterNum: 3 };
    const heard = vi.fn();
    beforeEach(() => { heard.mockClear(); window.addEventListener('vot-hl-dom', heard); });
    afterEach(() => { window.removeEventListener('vot-hl-dom', heard); });

    // The page never changed, so no restore ran: "Back to John 3:16" took its line away and left him at verse 36.
    describe('Back', () => {
      const col = document.createElement('div');
      beforeEach(() => { vi.useFakeTimers(); col.scrollTop = 700; /** @type {any} */ (globalThis).__scrollEl = col; });
      afterEach(() => { vi.useRealTimers(); delete (/** @type {any} */ (globalThis).__scrollEl); });
      /** Follow a link, land at 2400, go Back: where the page stands. @param {any} dest @param {any} [over] @param {any} [tab] */
      const back = (dest, over, tab) => {
        const h = setup({ ...john, ...tab });
        act(() => { h.result.current.pushFromLetter(entry({ sourceScreen: 'bible-ch', sourceBookId: 'john', sourceChapterNum: 3, destSnapshot: dest, ...over })); });
        col.scrollTop = 2400;
        act(() => { h.result.current.tapThroughBack(); vi.runAllTimers(); });
        return col.scrollTop;
      };

      it('puts the page back where the link was followed', () => {
        expect(back(john)).toBe(700);
      });

      // A friend's link to the chapter he had open: the app opens under one page (utils/opening.js) and takes the link before
      // the chapter is back at his line, so the place read was the top, and Back threw him there.
      it('the app opened by such a link: back to the line the tab has kept', () => {
        const w = /** @type {any} */ (window);
        w.__votOpening = { el: document.createElement('div') };
        col.scrollTop = 0;
        try { expect(back(john, null, { scrollPositions: { 'john-3': { y: 900 } } })).toBe(900); } finally { delete w.__votOpening; }
      });

      it('leaves a page that opened to its own restore, and a verse’s sheet to its own way back', () => {
        expect(back({ ...john, chapterNum: 4 })).toBe(2400);
        expect(back(john, { sourceSheet: { parts: [{ bookId: 'john', chapter: 3, verse: 16 }] } })).toBe(2400);
      });

      // "Letters" of a word in a footnote's card led to the letter he was in: Back left him at the passage.
      it('a sheet over a letter keeps no verse of that page: back where it was', () => {
        const letter = { screen: 'vot-one-letter', letterId: 'a', bookId: null, chapterNum: null };
        expect(back(letter, { sourceScreen: 'vot-one-letter', sourceLetterId: 'a', sourceBookId: null, sourceChapterNum: null, sourceSheet: { parts: [{ verse: 16 }] } }, letter)).toBe(700);
      });

      // He read on to the next chapter, so this page was left at its end: "Back to John 3:16" opened it at verse 36.
      it('does so from a page turned to since, and ends the page’s own restore first', () => {
        const at = /** @type {number[]} */ ([]);
        col.className = 'screen-scroll';
        col.addEventListener('vot:landing', () => at.push(col.scrollTop), { once: true });
        expect(back(john, { turned: 1 })).toBe(700);
        expect(at).toEqual([2400]);
      });
    });
  });

  // ── A) the 50-entry cap ─────────────────────────────────────────────────

  describe('useFromLetterStack — a link followed from the middle of a page', () => {
    afterEach(() => { delete (/** @type {any} */ (globalThis).__scrollEl); });

    const col = document.createElement('div');
    const john = { screen: 'bible-ch', bookId: 'john', chapterNum: 3 };
    /** @param {any} from @param {any} [over] */
    const follow = (from, over) => {
      /** @type {any} */ (globalThis).__scrollEl = col;
      const h = setup(from);
      act(() => { h.result.current.pushFromLetter(entry(over)); });
      return h.result.current;
    };

    it('the page it opens is an aside; not from a page read to its end, nor from a list', () => {
      expect(follow(john).aside).toBe(true);
      expect(follow({ screen: 'highlights-index' }).aside).toBeNull();
      col.innerHTML = '<div class="reading-end"></div>';   // no layout here: its end is in sight
      expect(follow(john).aside).toBeNull();
      col.innerHTML = '';
    });

    it('a look that lasts three minutes on the screen is reading, told from a page he opened himself; time in the background is not', () => {
      vi.useFakeTimers();
      const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      try {
        /** @type {any} */ (globalThis).__scrollEl = col;
        const h = setup(john);
        act(() => { h.result.current.pushFromLetter(entry()); });
        act(() => { vi.advanceTimersByTime(600000); });
        expect(h.result.current.aside).toBe(true);
        seen.mockReturnValue('visible');
        act(() => { vi.advanceTimersByTime(170000); });
        expect(h.result.current.aside).toBe(true);
        act(() => { vi.advanceTimersByTime(15000); });
        expect(h.result.current.aside).toBe(false);
      } finally { seen.mockRestore(); vi.useRealTimers(); }
    });

    it('a page turned to from there is reading on, and so is the first one when he turns back to it', () => {
      const landed = 'bible/john/3';   // what the first turn leaves on the entry (utils/reading-list.js wayAfterTurn)
      expect(follow(john, { landed, turned: 1 }).aside).toBeNull();
      expect(follow(john, { landed, turned: 0 }).aside, 'Continue named the page he had only glanced at').toBeNull();
    });
  });

  describe('useFromLetterStack — pushFromLetter', () => {
    it('caps the stack at 50, keeping the MOST RECENT entries', () => {
      const { result } = setup();
      act(() => {
        for (let i = 0; i < 55; i++) {
          result.current.pushFromLetter(entry({ sourceLetterTitle: 'L' + i, sourceScreen: 'vot-letter' }));
        }
      });
      expect(result.current.fromLetterStack).toHaveLength(50);
      // The 5 oldest were dropped, not the 5 newest.
      expect(result.current.fromLetterStack[0].sourceLetterTitle).toBe('L5');
      expect(result.current.fromLetterStack[49].sourceLetterTitle).toBe('L54');
    });
  });

  // ── B) tapThroughBack's source restore ──────────────────────────────────

  describe('useFromLetterStack — tapThroughBack', () => {
    it('pops the top and restores all SEVEN captured nav fields', () => {
      const { result, setters } = setup();
      act(() => {
        result.current.pushFromLetter(entry({
          sourceScreen: 'bible-study-chapter',
          sourceBookId: 'john', sourceChapterNum: 3, sourceLetterId: 'wide-path',
          sourceStudyId: 'purity', sourceStudyChapterId: 'ch1',
          sourceJournalEntryId: 'e7',
        }));
      });
      act(() => { result.current.tapThroughBack(); });

      expect(setters.setBookId).toHaveBeenCalledWith('john');
      expect(setters.setChapterNum).toHaveBeenCalledWith(3);
      expect(setters.setLetterId).toHaveBeenCalledWith('wide-path');
      expect(setters.setStudyId).toHaveBeenCalledWith('purity');
      expect(setters.setStudyChapterId).toHaveBeenCalledWith('ch1');
      expect(setters.setJournalEntryId).toHaveBeenCalledWith('e7');
      expect(setters.setScreen).toHaveBeenCalledWith('bible-study-chapter');
      expect(result.current.fromLetterStack).toHaveLength(0);
    });

    it('the verse a link landed on goes with its page: Back opens the chapter where it was left', () => {
      const { result, rerender, setters } = setup();
      const back = (destSnapshot, anchor) => {
        rerender(destSnapshot);
        act(() => { result.current.pushFromLetter(entry({ sourceScreen: 'bible-ch', sourceBookId: 'acts', sourceChapterNum: 2, destSnapshot })); });
        act(() => { result.current.tapThroughBack(); });
        return setters.setSurpriseAnchor.mock.calls.pop()[0](anchor);
      };
      const nine = { type: 'verse', verses: [9] };
      // Acts 2, left for Ruth 2:9: the 9 is Ruth's, and Acts opened at its own verse 9
      expect(back({ screen: 'bible-ch', bookId: 'ruth', chapterNum: 2 }, nine)).toBe(null);
      // left for a letter, which lands by other means: the 9 is still Acts's own, made before
      expect(back({ screen: 'letter', letterId: 'christmas' }, nine)).toEqual({ ...nine, landed: true });
      expect(back({ screen: 'letter', letterId: 'christmas' }, { type: 'excerpt', letterId: 'christmas', text: 'x' })).toBe(null);
      expect(back({ screen: 'letter', letterId: 'christmas' }, null)).toBe(null);
    });

    // share-fn (Corbin 2026-10-25, "back returns to the footnote"): a page opened from inside a
    // footnote hands the letter its footnote back, for LetterView to open again.
    it('hands back the footnote the tap-through left from; an entry with none hands back nothing', () => {
      const { result } = setup();
      act(() => { result.current.pushFromLetter({ sourceScreen: 'vot-seven-letter', sourceLetterId: 'proclaim', sourceFootnote: '2' }); });
      act(() => { result.current.tapThroughBack(); });
      expect(navHandoff.peek('reopenFootnote')).toEqual({ page: 'proclaim', note: { num: '2' } });
      navHandoff.clear('reopenFootnote');
      act(() => { result.current.pushFromLetter({ sourceScreen: 'vot-seven-letter', sourceLetterId: 'proclaim', sourceFootnote: null }); });
      act(() => { result.current.tapThroughBack(); });
      expect(navHandoff.peek('reopenFootnote')).toBeNull();
    });

    it('a verse opened from another’s sheet on the same page: Back is at the first one again', () => {
      const at = { bookId: 'john', chapterNum: 3 }, sourceSheet = { tab: 'related', parts: [{ bookId: 'john', chapter: 3, verse: 16, verseEnd: 16 }] };
      const entry = { sourceScreen: 'bible-ch', sourceBookId: 'john', sourceChapterNum: 3, sourceSheet, destSnapshot: { screen: 'bible-ch', ...at } };
      expect(anchorAfterBack({ type: 'verse', verses: [36] }, entry)).toEqual({ type: 'verse', verses: [16] });
      expect(anchorAfterBack({ type: 'verse', verses: [25] }, { ...entry, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 11 } })).toBeNull();
      const card = { ...entry, sourceSheet: { ...sourceSheet, parts: [{ bookId: 'romans', chapter: 5, verse: 8 }] } };
      expect(anchorAfterBack({ type: 'verse', verses: [16] }, card), 'a sheet over a card: no verse of this page').toBeNull();
      const plain = { ...entry, sourceBookId: 'matthew-plain', sourceChapterNum: 5, sourceSheet: { parts: [{ bookId: 'matthew', chapter: 5, verse: 8 }] }, destSnapshot: { screen: 'bible-ch', bookId: 'matthew-plain', chapterNum: 5 } };
      expect(anchorAfterBack(null, plain)).toEqual({ type: 'verse', verses: [8] });
    });
  });

  // ── B2) between journal entries ─────────────────────────────────────────
  describe('useFromLetterStack — the journal\'s own way back', () => {
    const at = (/** @type {string} */ id) => ({ screen: 'journal-viewer', journalEntryId: id });
    /** Entry eA's card opened eB. */
    const opened = () => {
      const h = setup(at('eB'));
      act(() => { h.result.current.pushFromLetter(entry({ sourceScreen: 'journal-viewer', sourceJournalEntryId: 'eA', sourceLetterTitle: 'Entry A', destSnapshot: at('eB') })); });
      expect(h.result.current.backHint.title).toBe('Entry A');
      return h;
    };

    it('outlives writing in the entry, and a notebook opened from it', () => {
      const h = opened();
      h.rerender({ screen: 'journal-editor', journalEntryId: 'eB' });
      expect(h.result.current.backActive, 'the editor has its own Back').toBe(false);
      h.rerender(at('eB'));
      expect(h.result.current.backHint.title).toBe('Entry A');
      h.rerender({ screen: 'notes-index', journalEntryId: 'eB', navOrigin: at('eB') });
      h.rerender(at('eB'));
      expect(h.result.current.backHint.title).toBe('Entry A');
      act(() => { h.result.current.tapThroughBack(); });
      expect(h.setters.setJournalEntryId).toHaveBeenCalledWith('eA');
    });

    it('goes when he opens the entry from the Journal, or writes in another', () => {
      const h = opened();
      h.rerender({ screen: 'journal-home', journalEntryId: 'eB' }); h.rerender(at('eB'));
      expect(h.result.current.backHint).toBeNull();
      const other = opened();
      other.rerender({ screen: 'journal-editor', journalEntryId: 'eC' });
      expect(other.result.current.fromLetterStack).toHaveLength(0);
    });
  });

  // ── C) the prune effect ─────────────────────────────────────────────────

  describe('useFromLetterStack — prune effect', () => {
    const bibleDest = { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null, studyId: null, studyChapterId: null };

    it('keeps the entry while the recorded destination still matches', () => {
      const { result, rerender } = setup({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
      act(() => { result.current.pushFromLetter(entry({ destSnapshot: bibleDest })); });
      rerender({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
      expect(result.current.fromLetterStack).toHaveLength(1);
      expect(result.current.backHint).toEqual({ title: 'Notes', volumeLabel: null });
    });

    it('pops the entry once the user navigates off the recorded destination', () => {
      const { result, rerender } = setup({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
      act(() => { result.current.pushFromLetter(entry({ destSnapshot: bibleDest })); });
      rerender({ screen: 'bible-ch', bookId: 'john', chapterNum: 4 });  // next chapter
      expect(result.current.fromLetterStack).toHaveLength(0);
      expect(result.current.backHint).toBeNull();
      expect(result.current.backActive).toBe(false);
    });

    // The hub's seam walk, F5 (2026-10-22): the web's Open in reader, then Search
    // from the verse, then a hit. The entry used to go the moment Search opened.
    it('a search detour from the destination keeps the entry; back at the destination it is live again', () => {
      const at = { screen: 'bible-ch', bookId: 'john', chapterNum: 3 };
      const origin = { ...at, letterId: null, studyId: null, studyChapterId: null };
      const { result, rerender } = setup(at);
      act(() => { result.current.pushFromLetter(entry({ destSnapshot: bibleDest, sourceLetterTitle: 'The Scripture Web' })); });
      rerender({ screen: 'search', searchOrigin: origin });
      expect(result.current.fromLetterStack, 'Search open').toHaveLength(1);
      expect(result.current.backActive, 'Back on Search goes by its own origin').toBe(false);
      rerender({ screen: 'vot-two-letter', letterId: 'letter-5', searchOrigin: origin });
      expect(result.current.fromLetterStack, 'a hit open').toHaveLength(1);
      expect(result.current.backHint, 'no pill on the hit').toBeNull();
      rerender({ screen: 'search', searchOrigin: origin });
      rerender(at);  // goSearchOrigin: back where Search was opened, its origin cleared
      expect(result.current.fromLetterStack).toHaveLength(1);
      expect(result.current.backHint).toEqual({ title: 'The Scripture Web', volumeLabel: null });
      expect(result.current.backActive).toBe(true);
    });

    /* "volume 3" opened from Search (2026-12-23): a letter read from its contents, then Back, and Back again to the results. */
    it.each([
      ['a volume’s contents', 'vot-three-index', [{ screen: 'vot-three-letter', letterId: 'a' }]],
      ['the studies', 'studies-home', [{ screen: 'bible-study-index', studyId: 's' }, { screen: 'bible-study-chapter', studyId: 's', studyChapterId: 'c' }]],
      ['Answers (from a plan)', 'answers-home', [{ screen: 'answers-saved' }, { screen: 'answers-media' }, { screen: 'answers-group', letterId: 'end' }, { screen: 'answers-entry', letterId: 'a' }]],
    ])('%s opened from Search keeps its way back under what is opened there', (_name, contents, inside) => {
      const { result, rerender } = setup({ screen: contents });
      act(() => { result.current.pushFromLetter(entry({ sourceScreen: 'search', sourceLetterTitle: 'Search', destSnapshot: { screen: contents } })); });
      for (const at of inside) {
        rerender(at);
        expect([result.current.fromLetterStack.length, result.current.backActive], at.screen).toEqual([1, false]);
      }
      rerender({ screen: contents });
      expect(result.current.backHint).toMatchObject({ title: 'Search' });
      rerender({ screen: 'vot-four-letter', letterId: 'b' });
      expect(result.current.fromLetterStack, 'a letter of another volume').toHaveLength(0);
    });

    /* 2026-12-27: with a part of that study open, Settings (Search, History, Highlights) looked for the study's own page among the
       places its Back goes to, found the part, and the way back to the topic was gone. */
    it.each([
      ['a study\'s part', { screen: 'bible-study-index', studyId: 's' }, { screen: 'bible-study-chapter', studyId: 's', studyChapterId: 'c' }],
      ['a study from the list of studies', { screen: 'studies-home' }, { screen: 'bible-study-index', studyId: 's' }],
      ['a volume\'s letter', { screen: 'vot-three-index' }, { screen: 'vot-three-letter', letterId: 'a' }],
      ['a journal entry being written', { screen: 'journal-viewer', journalEntryId: 'j' }, { screen: 'journal-editor', journalEntryId: 'j' }],
    ])('what is opened over %s keeps the way back of the page it was opened from', (_name, contents, at) => {
      const { result, rerender } = setup(contents);
      act(() => { result.current.pushFromLetter(entry({ sourceLetterTitle: 'Regarding The Trinity', destSnapshot: contents })); });
      rerender(at);
      for (const over of [
        { screen: 'settings', navOrigin: at },
        { screen: 'my-progress', navOrigin: { screen: 'settings', returnOrigin: at } },
        { screen: 'search', searchOrigin: at },
        { screen: 'vot-four-letter', letterId: 'a-hit', searchOrigin: at },
      ]) {
        rerender(over);
        expect([result.current.fromLetterStack.length, result.current.backActive], over.screen).toEqual([1, false]);
        rerender(at);
      }
      rerender(contents);
      expect(result.current.backHint).toMatchObject({ title: 'Regarding The Trinity' });
      rerender({ screen: 'settings', navOrigin: { screen: 'vot-four-letter', letterId: 'b', studyId: 's' } });
      expect(result.current.fromLetterStack, 'opened over a letter of another volume').toHaveLength(0);
    });
  });

  // ── D) _destMatches nullish semantics ───────────────────────────────────

  describe('useFromLetterStack — _destMatches null-vs-undefined don’t-care', () => {
    it('a MISSING field is "don’t care" too — old tabs have no journalEntryId', () => {
      // Exactly the shape a tab persisted before the 7th field landed.
      const { result, rerender } = setup({ screen: 'journal-viewer', journalEntryId: 'e9' });
      act(() => {
        result.current.pushFromLetter(entry({
          destSnapshot: { screen: 'journal-viewer', bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null },
        }));
      });
      rerender({ screen: 'journal-viewer', journalEntryId: 'e9' });
      expect(result.current.fromLetterStack).toHaveLength(1);
      expect(result.current.backHint).not.toBeNull();
    });
  });

  // ── E) backHint / backActive + the journal round-trip ───────────────────

  describe('useFromLetterStack — backHint vs backActive', () => {
    it('a silent entry renders NO pill but stays a live back target', () => {
      const { result, rerender } = setup({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
      act(() => {
        result.current.pushFromLetter(entry({
          sourceScreen: 'history', sourceLetterTitle: 'History', silent: true,
          destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null, studyId: null, studyChapterId: null },
        }));
      });
      rerender({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
      expect(result.current.backHint).toBeNull();      // no pill — the History exception
      expect(result.current.backActive).toBe(true);    // …but Back still returns there
    });

    it('a non-silent entry renders the pill and reports the volume label', () => {
      const { result } = setup({ screen: 'vot-letter' });
      act(() => { result.current.pushFromLetter(entry({ sourceLetterTitle: 'Faith', sourceVolumeLabel: 'Volume Two' })); });
      expect(result.current.backHint).toEqual({ title: 'Faith', volumeLabel: 'Volume Two' });
      expect(result.current.backActive).toBe(true);
    });
  });

  describe('useFromLetterStack — journal destSnapshot round-trip', () => {
    // The owner's report: tapping a journal-sourced note in a notebook opened
    // the entry with no way back. The snapshot recorded letterId = entryId
    // while the nav branch nulled letterId, so the prune effect popped the
    // entry on the very next render. journalEntryId being TRACKED is what
    // makes this survive.
    const journalDest = { screen: 'journal-viewer', bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, journalEntryId: 'e9' };

    // navigateToLink pushes AND sets the nav in one batch, so the prune effect
    // first runs with the app already at the destination. The harness renders
    // the push separately, so it starts nav at journal-viewer/e9 — the state
    // the effect actually sees in production.
    it('push → land on the entry → pill shows → tap restores the notebook', () => {
      const { result, rerender, setters } = setup({ screen: 'journal-viewer', journalEntryId: 'e9' });
      act(() => {
        result.current.pushFromLetter(entry({
          sourceScreen: 'notes-index', sourceLetterTitle: 'Devotional',
          sourceJournalEntryId: null, destSnapshot: journalDest,
        }));
      });
      expect(result.current.fromLetterStack).toHaveLength(1);   // NOT pruned
      expect(result.current.backHint).toEqual({ title: 'Devotional', volumeLabel: null });

      act(() => { result.current.tapThroughBack(); });
      expect(setters.setScreen).toHaveBeenCalledWith('notes-index');
      expect(setters.setJournalEntryId).toHaveBeenCalledWith(null);
      expect(setters.setLetterId).toHaveBeenCalledWith(null);
      rerender({ screen: 'notes-index' });
      expect(result.current.backHint).toBeNull();               // single-shot
    });
  });

  // ── G) item 12 branches: uncaptured fields, per-field dest mismatches, backAt ──

  describe('useFromLetterStack — backAt: the pill for another place (TABS3, item 12)', () => {
    it('a legacy top (no destSnapshot) is live at any place', () => {
      const { result } = setup({ screen: 'home' });
      act(() => { result.current.pushFromLetter(entry({ destSnapshot: null })); });
      const at = result.current.backAt({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
      expect(at.backHint).toEqual({ title: 'Notes', volumeLabel: null });
      expect(at.backActive).toBe(true);
    });

    it('a recorded top is live only at its own place — the place overrides where we are', () => {
      const { result } = setup({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
      act(() => {
        result.current.pushFromLetter(entry({
          destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null, studyId: null, studyChapterId: null },
        }));
      });
      // Another chapter is not where it is live, unless the turn there hands it on (reading-list.js wayAfterTurn)…
      expect(result.current.backAt({ chapterNum: 4 })).toEqual({ backHint: null, backActive: false });
      const carried = entry({ turned: 1, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 4 } });
      expect(result.current.backAt({ chapterNum: 4 }, carried)).toEqual({ backHint: { title: 'Notes', volumeLabel: null, turned: true }, backActive: true });
      // …and turning back to the destination brings it again.
      const here = result.current.backAt({});
      expect(here.backHint).toEqual({ title: 'Notes', volumeLabel: null });
      expect(here.backActive).toBe(true);
    });
  });
});

describe('what is open over the page', () => {
  beforeEach(() => {
    modalRegistry._reset();
  });

  describe('modalRegistry imperative API — basic ops', () => {
    it('peek() returns the last-registered entry (topmost-by-insertion)', () => {
      modalRegistry.register({ id: 'a', dismiss: () => {} });
      modalRegistry.register({ id: 'b', dismiss: () => {} });
      expect(modalRegistry.peek()?.id).toBe('b');

      modalRegistry.register({ id: 'c', dismiss: () => {} });
      expect(modalRegistry.peek()?.id).toBe('c');

      modalRegistry.unregister('c');
      expect(modalRegistry.peek()?.id).toBe('b');
    });
  });

  describe('useModalRegistry hook — basic lifecycle', () => {
    it('toggles registration when active flips', () => {
      const { rerender, unmount } = renderHook(
        ({ active }) => useModalRegistry({ id: 'toggler', dismiss: () => {}, active }),
        { initialProps: { active: false } }
      );
      expect(modalRegistry.openIds()).toEqual([]);

      rerender({ active: true });
      expect(modalRegistry.openIds()).toEqual(['toggler']);

      rerender({ active: false });
      expect(modalRegistry.openIds()).toEqual([]);

      unmount();
      expect(modalRegistry.openIds()).toEqual([]);
    });
  });

  describe('useModalRegistry hook — dismiss callback freshness (ref-mirror)', () => {
    it('peek().dismiss reads the LATEST dismiss prop, not the mount-time value', () => {
      let calls = [];
      const { rerender } = renderHook(
        ({ tag }) => useModalRegistry({
          id: 'fresh',
          dismiss: () => calls.push(tag),
        }),
        { initialProps: { tag: 'first' } }
      );

      rerender({ tag: 'second' });
      rerender({ tag: 'third' });

      // The dispatcher would call peek().dismiss when Escape fires.
      // The wrapped callback reads dismissRef.current — should hit 'third'.
      modalRegistry.peek().dismiss();
      expect(calls).toEqual(['third']);
    });
  });
});

describe("the page's name", () => {
  let _origDescribe;

  beforeEach(() => {
    _origDescribe = window.describeTab;
    document.title = 'initial';
  });

  afterEach(() => {
    window.describeTab = _origDescribe;
  });

  describe('useDocumentTitle', () => {
    it('prefixes the screen label for a content screen', () => {
      window.describeTab = vi.fn(() => ({ title: 'Genesis 1', subtitle: 'Old Testament' }));
      renderHook(() => useDocumentTitle({ activeTab: { screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 } }));
      expect(document.title).toBe('Genesis 1 — VOTReader');
    });

    it('is said again after a Back that only closed something: the browser shows the name of the entry it went back to', () => {
      vi.useFakeTimers();
      try {
        window.describeTab = vi.fn((t) => ({ title: t.name }));
        const { rerender, unmount } = renderHook((/** @type {any} */ activeTab) => useDocumentTitle({ activeTab }), { initialProps: { name: 'Exodus 4' } });
        const back = () => { document.title = 'Exodus — VOTReader'; window.dispatchEvent(new PopStateEvent('popstate')); };
        back(); vi.advanceTimersByTime(200);
        expect(document.title).toBe('Exodus 4 — VOTReader');
        back(); rerender({ name: 'Exodus' }); vi.advanceTimersByTime(200);   // one that moved the page
        expect(document.title).toBe('Exodus — VOTReader');
        back(); unmount(); document.title = 'initial'; vi.advanceTimersByTime(200);
        expect(document.title).toBe('initial');
      } finally { vi.useRealTimers(); }
    });
  });
});

describe('searchBackActive agrees with the system back on every state', () => {
  beforeEach(() => {
    modalRegistry._reset();
    /** @type {any} */ (window).navHandoff = { clear: vi.fn() };
    /** @type {any} */ (window).__closeSheet = null;
  });
  afterEach(() => {
    delete window.handleAndroidBack;
    vi.restoreAllMocks();
  });

  const SCREENS = ['bible-ch', 'matthew-ch', 'bible-study-chapter', 'vot-letter', 'wtlb-one-entry',
    'blessed-entry', 'holy-days-entry', 'answers-entry'];
  const states = [];
  for (const screen of SCREENS) {
    for (let bits = 0; bits < 64; bits++) {
      states.push({
        screen,
        fromSearch: !!(bits & 1), fromSurprise: !!(bits & 2),
        fromWtlb: (bits & 4) ? 'wtlb-one-entry' : null,
        fromMatthewCh: (bits & 8) ? { chapterNum: 5 } : null,
        backActive: !!(bits & 16),
        fromSearchIndex: !!(bits & 32),
      });
    }
  }

  it('across ' + states.length + ' states, the handler goes to the results exactly when the predicate says so', () => {
    const disagree = [];
    for (const s of states) {
      const setScreen = vi.fn();
      const props = {
        screen: s.screen, bookId: 'genesis', genreId: null,
        fromSearch: s.fromSearch, fromStudies: false, fromMatthewCh: s.fromMatthewCh, studyId: null,
        fromWtlb: s.fromWtlb, fromSurprise: s.fromSurprise, fromSearchIndex: s.fromSearchIndex,
        journalEntryId: null,
        tapThroughBack: vi.fn(), backActive: s.backActive,
        setScreen, setBookId: vi.fn(), setChapterNum: vi.fn(), setLetterId: vi.fn(),
        setStudyId: vi.fn(), setStudyChapterId: vi.fn(), setJournalEntryId: vi.fn(),
        setFromLetterStack: vi.fn(), setFromSearch: vi.fn(), setFromStudies: vi.fn(),
        setFromWtlb: vi.fn(), setFromMatthewCh: vi.fn(), setFromSurprise: vi.fn(),
        setSurpriseAnchor: vi.fn(), setFromSearchIndex: vi.fn(),
        cancelDwell: vi.fn(), goNavOrigin: vi.fn(), goHome: vi.fn(), goSearchOrigin: vi.fn(),
        goScripturesHome: vi.fn(), goStudiesHome: vi.fn(), goVolumesHome: vi.fn(), goJournalViewer: vi.fn(),
        getStudyById: vi.fn(),
      };
      const { unmount } = renderHook(() => useAndroidBack(props));
      window.handleAndroidBack();
      unmount();
      const wentToResults = setScreen.mock.calls.some((c) => c[0] === 'search');
      if (wentToResults !== searchBackActive(s)) disagree.push({ ...s, handler: wentToResults });
    }
    expect(disagree).toEqual([]);
  });
});

/* Track D (1): round 1's "Back to results" skipped the index. A book-level hit
   ("Open book") lands on the book's chapter index, whose back goes to the
   results; a chapter picked there went straight back to the results too, past the
   index the reader had just used. The reader's back retraces the path instead:
   chapter -> that index -> results. (fromSearchIndex: the chapter was picked from
   an index during the search trail; useSearch resets it on every hit.) */
describe('a chapter picked from the index a search opened backs to that index first', () => {
  beforeEach(() => {
    modalRegistry._reset();
    /** @type {any} */ (window).navHandoff = { clear: vi.fn() };
    /** @type {any} */ (window).__closeSheet = null;
  });
  afterEach(() => {
    delete window.handleAndroidBack;
    delete /** @type {any} */ (globalThis).BOOKS;
    vi.restoreAllMocks();
  });

  const back = (over) => {
    const props = {
      screen: 'bible-ch', bookId: 'romans', genreId: null,
      fromSearch: true, fromStudies: false, fromMatthewCh: null, studyId: null,
      fromWtlb: null, fromSurprise: false, fromSearchIndex: true,
      journalEntryId: null,
      fromLetterRef: { current: [] }, tapThroughBack: vi.fn(), backActive: false,
      setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(), setLetterId: vi.fn(),
      setStudyId: vi.fn(), setStudyChapterId: vi.fn(), setJournalEntryId: vi.fn(),
      setFromLetterStack: vi.fn(), setFromSearch: vi.fn(), setFromStudies: vi.fn(),
      setFromWtlb: vi.fn(), setFromMatthewCh: vi.fn(), setFromSurprise: vi.fn(),
      setSurpriseAnchor: vi.fn(), setFromSearchIndex: vi.fn(),
      cancelDwell: vi.fn(), goNavOrigin: vi.fn(), goHome: vi.fn(), goSearchOrigin: vi.fn(),
      goScripturesHome: vi.fn(), goStudiesHome: vi.fn(), goVolumesHome: vi.fn(), goJournalViewer: vi.fn(),
      getStudyById: vi.fn(),
      ...over,
    };
    const { unmount } = renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    unmount();
    return props;
  };

  it('a Bible chapter: back goes to its book index, keeping the search for the back from the index', () => {
    const p = back({});
    expect(p.setScreen).toHaveBeenCalledWith('bible-idx');
    expect(p.setScreen).not.toHaveBeenCalledWith('search');
    expect(p.setChapterNum).toHaveBeenCalledWith(null);
    expect(p.setFromSearchIndex).toHaveBeenCalledWith(false);
    expect(p.setFromSearch).not.toHaveBeenCalledWith(false);
  });
});
