/* use-android-back tests — UX1 (surprise-back → Home) + UX2 (search-anchor clear).
   ──────────────────────────────────────────────────────────────────────────
   Renders useAndroidBack with the wide param bag (all setters as spies),
   then drives the installed window.handleAndroidBack() in each scenario. The
   handler reads nav state through useRefMirror refs, so the rendered prop
   values are what it sees. Free globals the handler touches are stubbed.
*/

import { setAnswersFromSearch } from '../utils/answers-from-search.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAndroidBack } from './use-android-back.js';
import { useFromLetterStack } from './use-from-letter-stack.js';
import { modalRegistry } from './use-modal-registry.js';
import { useHistorySync, suppressNextHistoryPush, clearSuppressNextHistoryPush, isHistoryPushSuppressed, pushHistoryEntry, _resetHistoryEntries } from './use-history-sync.js';
import { PlatformBridge } from '../utils/platform-bridge.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('./use-history-sync.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get clearSuppressNextHistoryPush() { return 'clearSuppressNextHistoryPush' in globalThis ? /** @type {any} */ (globalThis).clearSuppressNextHistoryPush : real.clearSuppressNextHistoryPush; }, get suppressNextHistoryPush() { return 'suppressNextHistoryPush' in globalThis ? /** @type {any} */ (globalThis).suppressNextHistoryPush : real.suppressNextHistoryPush; }, get noteOwnBack() { return 'noteOwnBack' in globalThis ? /** @type {any} */ (globalThis).noteOwnBack : real.noteOwnBack; }, get isHistoryPushSuppressed() { return 'isHistoryPushSuppressed' in globalThis ? /** @type {any} */ (globalThis).isHistoryPushSuppressed : real.isHistoryPushSuppressed; } }; });
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_INDEX_SC() { return /** @type {any} */ (globalThis).COL_BY_INDEX_SC; }, get COL_BY_LETTER_SC() { return /** @type {any} */ (globalThis).COL_BY_LETTER_SC; }, get LETTER_SCREEN_SET() { return /** @type {any} */ (globalThis).LETTER_SCREEN_SET; } }; });
vi.mock('../stores/app-flag-stores.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get AboutSeenFlagStore() { return /** @type {any} */ (globalThis).AboutSeenFlagStore; } }; });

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
  it('back from a surprise bible-ch jump goes Home (not the book index)', () => {
    const props = baseProps({ screen: 'bible-ch', fromSurprise: true });
    renderHook(() => useAndroidBack(props));
    const res = window.handleAndroidBack();
    expect(res).toBe('true');
    expect(props.goHome).toHaveBeenCalledTimes(1);
    expect(props.setFromSurprise).toHaveBeenCalledWith(false);
    expect(props.setScreen).not.toHaveBeenCalledWith('bible-idx');
  });

  it('back from a surprise matthew-ch jump goes Home', () => {
    const props = baseProps({ screen: 'matthew-ch', fromSurprise: true });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.goHome).toHaveBeenCalledTimes(1);
    expect(props.setFromSurprise).toHaveBeenCalledWith(false);
    expect(props.setScreen).not.toHaveBeenCalledWith('matthew-idx');
  });

  it('back from a surprise letter jump goes Home', () => {
    const props = baseProps({ screen: 'vot-one-letter', fromSurprise: true });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.goHome).toHaveBeenCalledTimes(1);
    expect(props.setFromSurprise).toHaveBeenCalledWith(false);
    expect(props.setScreen).not.toHaveBeenCalledWith('vot-one-index');
  });

  it('a NON-surprise bible-ch still backs to the book index', () => {
    const props = baseProps({ screen: 'bible-ch', bookId: 'genesis' });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.goHome).not.toHaveBeenCalled();
    expect(props.setScreen).toHaveBeenCalledWith('bible-idx');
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

  it('back-to-search from a matthew-ch verse hit clears the surprise anchor', () => {
    const props = baseProps({ screen: 'matthew-ch', fromSearch: true });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.setScreen).toHaveBeenCalledWith('search');
    expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
  });
});

describe('useAndroidBack — UX3 index-screen origin + safe fallthrough', () => {
  // The Listen and Library tab roots go to Read (the layout pass, 2026-11-10), whatever opened them.
  for (const root of ['audio-library', 'library']) {
    it(`back from the ${root} root goes to Read (Home)`, () => {
      const props = baseProps({ screen: root });
      renderHook(() => useAndroidBack(props));
      expect(window.handleAndroidBack()).toBe('true');
      expect(props.goHome).toHaveBeenCalledTimes(1);
      expect(props.goNavOrigin).not.toHaveBeenCalled();
    });
  }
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

  it('a window.__screenBack that returns false lets the normal route proceed', () => {
    const props = baseProps({ screen: 'notes-index' });
    renderHook(() => useAndroidBack(props));
    window.__screenBack = vi.fn(() => false);   // not drilled in — nothing to unwind
    const res = window.handleAndroidBack();
    expect(res).toBe('true');
    expect(props.goNavOrigin).toHaveBeenCalledTimes(1);   // fell through to notes-index → origin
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

  it('matthew-ch with the pill showing pops the tap-through stack (not matthew-idx)', () => {
    const props = baseProps({
      screen: 'matthew-ch',
      backActive: true,
    });
    renderHook(() => useAndroidBack(props));
    const res = window.handleAndroidBack();
    expect(res).toBe('true');
    expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
    expect(props.setScreen).not.toHaveBeenCalledWith('matthew-idx');
  });

  it('bible-ch with NO pill still backs to the book index (regression guard)', () => {
    const props = baseProps({ screen: 'bible-ch', bookId: 'genesis', backActive: false });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.tapThroughBack).not.toHaveBeenCalled();
    expect(props.setScreen).toHaveBeenCalledWith('bible-idx');
  });

  // Item 4b (2026-09-24): the Listening Library's Studies screen opens a study
  // with no recording yet on its INDEX as a tap-through; the index shows the pill.
  it('bible-study-index with the pill showing pops the tap-through stack (not the Studies home)', () => {
    const props = baseProps({
      screen: 'bible-study-index', studyId: 'grace-and-law',
      backActive: true,
    });
    renderHook(() => useAndroidBack(props));
    const res = window.handleAndroidBack();
    expect(res).toBe('true');
    expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
    expect(props.goStudiesHome).not.toHaveBeenCalled();
  });

  it.each(['studies-home', 'blessed-index', 'vot-one-index'])('%s opened from the Matthew study, or by its name in Search, backs to where it was opened from', (screen) => {
    /** @type {any} */ (globalThis).COL_BY_INDEX_SC = new Map([['blessed-index', {}], ['vot-one-index', {}]]);
    const props = baseProps({ screen, backActive: true });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
    expect(props.setScreen).not.toHaveBeenCalled();
  });

  it('bible-study-index with NO pill still backs to the Studies home (regression guard)', () => {
    const props = baseProps({ screen: 'bible-study-index', studyId: 'grace-and-law', backActive: false });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.tapThroughBack).not.toHaveBeenCalled();
    expect(props.goStudiesHome).toHaveBeenCalledTimes(1);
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

  it('back from matthew-idx with fromSearch armed returns to search', () => {
    const props = baseProps({ screen: 'matthew-idx', fromSearch: true });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.setFromSearch).toHaveBeenCalledWith(false);
    expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
    expect(props.setScreen).toHaveBeenCalledWith('search');
    expect(props.goHome).not.toHaveBeenCalled();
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
  // the Study Bible's Matthew: in Studies, however the reader came to it (the Bible lists another)
  it.each([null, 'gospels'])('plain matthew-idx back goes to Studies, not Home or the Bible (genre %s)', (genreId) => {
    const props = baseProps({ screen: 'matthew-idx', genreId });
    renderHook(() => useAndroidBack(props));
    const res = window.handleAndroidBack();
    expect(res).toBe('true');
    expect(props.goStudiesHome).toHaveBeenCalledTimes(1);
    expect(props.goScripturesHome).not.toHaveBeenCalled();
    expect(props.goHome).not.toHaveBeenCalled();
  });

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
  // screens already use (what the pop restores: use-from-letter-stack.test.js).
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

  // Phase 3: History entries are now `silent` (no pill), so backHint is null
  // for them — backActive is what keeps this return path alive.
  it('back from a chapter entered via History defers to the back-pill handler (tapThroughBack)', () => {
    const props = baseProps({
      screen: 'bible-ch', bookId: 'john',
      backActive: true,
    });
    renderHook(() => useAndroidBack(props));
    const res = window.handleAndroidBack();
    expect(res).toBe('true');
    expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
    expect(props.setScreen).not.toHaveBeenCalledWith('bible-idx');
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

  it('with no modal open, Back routes normally (empty registry falls through)', () => {
    const props = baseProps({ screen: 'bible-ch', bookId: 'genesis' });
    renderHook(() => useAndroidBack(props));
    const res = window.handleAndroidBack();
    expect(res).toBe('true');
    expect(props.setScreen).toHaveBeenCalledWith('bible-idx');   // normal route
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

  it('a registered modal dismiss does not strand the flag either', () => {
    const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('library') } });
    const props = baseProps({ screen: 'library' });
    renderHook(() => useAndroidBack(props));
    modalRegistry.register({ id: 'note-sheet', dismiss: vi.fn() });
    const booted = _pushCalls.length;   // the sheet's own entry with it

    suppressNextHistoryPush();
    expect(window.handleAndroidBack()).toBe('true');

    sync.rerender({ k: navKey('home') });
    expect(_pushCalls.length - booted).toBe(1);
  });
});

describe('useAndroidBack — Answers Only God Can Give', () => {
  it('the landing backs to Home, even though it is also the collection\'s index screen', () => {
    /** @type {any} */ (globalThis).COL_BY_INDEX_SC = new Map([['answers-home', { volKey: 'answers' }]]);
    const props = baseProps({ screen: 'answers-home' });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.goHome).toHaveBeenCalledTimes(1);
    expect(props.goVolumesHome).not.toHaveBeenCalled();
  });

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

describe('useAndroidBack — the dismiss-first gates', () => {
  it('a stray window.__closeSheet is not read by Back: sheets reach Back only through the registry (hooks-1)', () => {
    const close = vi.fn();
    /** @type {any} */ (window).__closeSheet = close;
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(close).not.toHaveBeenCalled();
    expect(props.cancelDwell).toHaveBeenCalledTimes(1);   // screen routing ran
    delete /** @type {any} */ (window).__closeSheet;
  });

  it('screen routing cancels any dwell timer first', () => {
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.cancelDwell).toHaveBeenCalledTimes(1);
  });

  it('a letter screen with an empty tap-through stack falls to the collection route', () => {
    const props = baseProps({ screen: 'vot-one-letter' });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.tapThroughBack).not.toHaveBeenCalled();
    expect(props.setScreen).toHaveBeenCalledWith('vot-one-index');
  });
});

describe('useAndroidBack — hub and index screens', () => {
  it.each(['settings', 'history', 'audio-library-studies', 'reading-plans', 'scripture-web', 'my-progress'])('%s backs through goNavOrigin', (screen) => {
    const props = baseProps({ screen });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
  });

  it('about marks itself seen before backing out', () => {
    const props = baseProps({ screen: 'about' });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(/** @type {any} */ (globalThis).AboutSeenFlagStore.set).toHaveBeenCalledTimes(1);
    expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
  });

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

  it.each(['library', 'scriptures-home', 'volumes-home', 'studies-home'])('%s backs to Home', (screen) => {
    const props = baseProps({ screen });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.goHome).toHaveBeenCalledTimes(1);
  });

  it('search backs to its own origin', () => {
    const props = baseProps({ screen: 'search' });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.goSearchOrigin).toHaveBeenCalledTimes(1);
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

  it('unmount removes the installed handler', () => {
    const h = renderHook(() => useAndroidBack(baseProps()));
    expect(typeof window.handleAndroidBack).toBe('function');
    h.unmount();
    expect(window.handleAndroidBack).toBeUndefined();
  });
});

describe('useAndroidBack — chapter and study routes', () => {
  afterEach(() => { delete window.BOOKS; });

  it('plain matthew-ch backs to the Matthew index and clears the chapter', () => {
    const props = baseProps({ screen: 'matthew-ch' });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.setChapterNum).toHaveBeenCalledWith(null);
    expect(props.setScreen).toHaveBeenCalledWith('matthew-idx');
  });

  it('bible-ch entered from WTLB returns to that WTLB screen and consumes the flag', () => {
    const props = baseProps({ screen: 'bible-ch', fromWtlb: 'wtlb-entry' });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.setFromWtlb).toHaveBeenCalledWith(null);
    expect(props.setScreen).toHaveBeenCalledWith('wtlb-entry');
  });

  it('a single-chapter book skips its one-row index and goes to the genre', () => {
    window.BOOKS = { jude: { chapters: [{}] } };
    const props = baseProps({ screen: 'bible-ch', bookId: 'jude', genreId: 'epistles' });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.setScreen).toHaveBeenCalledWith('scripture-genre');
    expect(props.setScreen).not.toHaveBeenCalledWith('bible-idx');
  });

  it('a single-chapter book with no genre goes to the Scriptures hub', () => {
    window.BOOKS = { jude: { chapters: [{}] } };
    const props = baseProps({ screen: 'bible-ch', bookId: 'jude' });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.goScripturesHome).toHaveBeenCalledTimes(1);
  });

  it('a multi-chapter book (corpus loaded) backs to its index', () => {
    window.BOOKS = { genesis: { chapters: [{}, {}] } };
    const props = baseProps({ screen: 'bible-ch', bookId: 'genesis' });
    renderHook(() => useAndroidBack(props));
    window.handleAndroidBack();
    expect(props.setChapterNum).toHaveBeenCalledWith(null);
    expect(props.setScreen).toHaveBeenCalledWith('bible-idx');
  });

  it('plain bible-idx with no genre goes to the Scriptures hub', () => {
    const props = baseProps({ screen: 'bible-idx' });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.goScripturesHome).toHaveBeenCalledTimes(1);
  });

  it('a surprise study chapter backs to Home', () => {
    const props = baseProps({ screen: 'bible-study-chapter', fromSurprise: true });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.setFromSurprise).toHaveBeenCalledWith(false);
    expect(props.goHome).toHaveBeenCalledTimes(1);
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

  it('a collection with no index screen backs to Home', () => {
    /** @type {any} */ (globalThis).COL_BY_LETTER_SC = new Map([['solo-letter', { volKey: 'solo' }]]);
    const props = baseProps({ screen: 'solo-letter' });
    renderHook(() => useAndroidBack(props));
    expect(window.handleAndroidBack()).toBe('true');
    expect(props.goHome).toHaveBeenCalledTimes(1);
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

  it('routes Escape to the back handler with the suppress handshake and consumes it', () => {
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    const e = press();
    expect(suppress).toHaveBeenCalledTimes(1);
    expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
  });

  it('Escape at the root clears the suppress flag and leaves the key alone', () => {
    const props = baseProps({ screen: 'home' });
    renderHook(() => useAndroidBack(props));
    const e = press();
    expect(suppress).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it('Escape with no back handler installed is a root no-op', () => {
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    delete window.handleAndroidBack;
    const e = press();
    expect(clear).toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
  });

  it('other keys and IME composition are ignored', () => {
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    press({ isComposing: true });
    expect(suppress).not.toHaveBeenCalled();
    expect(props.goNavOrigin).not.toHaveBeenCalled();
  });

  it('fullscreen lets the browser exit natively (no dismiss, no nav, no preventDefault)', () => {
    const dismiss = vi.fn();
    modalRegistry.register({ id: 'sheet', dismiss });
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    Object.defineProperty(document, 'fullscreenElement', { value: document.body, configurable: true });
    try {
      const e = press();
      expect(e.defaultPrevented).toBe(false);
      expect(dismiss).not.toHaveBeenCalled();
      expect(props.goNavOrigin).not.toHaveBeenCalled();
    } finally { delete /** @type {any} */ (document).fullscreenElement; }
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
    const props = baseProps({ screen: 'settings' });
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
    expect(document.activeElement).toBe(document.body);   // the next one goes back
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

  it('is not installed on Android, and is removed on unmount', () => {
    PlatformBridge.isAndroid = true;
    try {
      const props = baseProps({ screen: 'settings' });
      const h = renderHook(() => useAndroidBack(props));
      press();
      expect(props.goNavOrigin).not.toHaveBeenCalled();
      h.unmount();
    } finally { PlatformBridge.isAndroid = false; }
    const props2 = baseProps({ screen: 'settings' });
    const h2 = renderHook(() => useAndroidBack(props2));
    h2.unmount();
    press();
    expect(props2.goNavOrigin).not.toHaveBeenCalled();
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

  it('ignores a load-time popstate before history sync is ready (Firefox)', () => {
    delete window.__historyReady;
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    pop();
    expect(suppress).not.toHaveBeenCalled();
    expect(props.goNavOrigin).not.toHaveBeenCalled();
  });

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

  it('Escape with a Back router that throws clears the suppress flag too (mw17 s02.3)', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const props = baseProps({ screen: 'settings' });
    props.goNavOrigin.mockImplementation(() => { throw new Error('router bug'); });
    renderHook(() => useAndroidBack(props));
    expect(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))).not.toThrow();
    expect(suppress).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledTimes(1);
    err.mockRestore();
  });

  it('a place changed by hand after the "#" of the address is no Back (utils/opening.js)', () => {
    const was = location.pathname, props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    history.replaceState({ n: 1 }, '', '/app/#x');   // (a page without a name: nothing to load)
    pushSpy.mockClear();
    pop();
    expect([suppress, props.goNavOrigin, pushSpy].map((f) => f.mock.calls.length)).toEqual([0, 0, 0]);
    history.replaceState({ n: 1 }, '', '/app/');
    pop();
    expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
    history.replaceState(null, '', was);
  });

  it('a navigating back arms suppress and pushes nothing', () => {
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    pop();
    expect(suppress).toHaveBeenCalledTimes(1);
    expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
    expect(clear).not.toHaveBeenCalled();
    expect(pushSpy).not.toHaveBeenCalled();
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

  it('a blocked pushState at root still arms the toast', async () => {
    const { isArmed } = await import('../utils/root-exit-toast.js');
    pushSpy.mockImplementation(() => { throw new Error('sandboxed'); });
    const props = baseProps({ screen: 'home' });
    renderHook(() => useAndroidBack(props));
    expect(() => pop()).not.toThrow();
    expect(isArmed()).toBe(true);
  });

  it('with no back handler installed the press is treated as root', async () => {
    const { isArmed } = await import('../utils/root-exit-toast.js');
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    delete window.handleAndroidBack;
    pop();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(isArmed()).toBe(true);
  });

  it('is not installed on Android', () => {
    PlatformBridge.isAndroid = true;
    try {
      const props = baseProps({ screen: 'settings' });
      renderHook(() => useAndroidBack(props));
      pop();
      expect(suppress).not.toHaveBeenCalled();
    } finally { PlatformBridge.isAndroid = false; }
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

  it('Forward after the page was loaded again is still Forward', () => {
    const go = (/** @type {any} */ state) => window.dispatchEvent(new PopStateEvent('popstate', { state }));
    history.pushState({ n: 4 }, '');   // where the reload left it, two pages back from the last
    renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
    const props = baseProps({ screen: 'settings' });
    renderHook(() => useAndroidBack(props));
    go({ n: 6 });
    expect(props.goNavOrigin).not.toHaveBeenCalled();
    go({ n: 5 });
    expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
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

  it('a Back that closes a sheet on Home adds nothing (Home keeps its exit flow)', () => {
    const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('library') } });
    sync.rerender({ k: navKey('home') });
    const before = pushes;
    renderHook((p) => useAndroidBack(p), { initialProps: baseProps({ screen: 'home' }) });
    modalRegistry.register({ id: 'note-sheet', dismiss: vi.fn() });
    pop();
    expect(pushes).toBe(before);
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

    it('on a link’s page, the menu closed by its own button: Back is still to the chat', () => {
      byLink();
      const props = onPage({ screen: 'bible-ch', bookId: 'john' });
      open('menu')();
      pop();
      expect(props.setScreen).not.toHaveBeenCalled();
      expect(leave).toHaveBeenCalledWith(-1);
    });

    it('one that asks to stay has the next Back too', async () => {
      byLink();
      onPage({ screen: 'bible-ch', bookId: 'john' });
      const ask = vi.fn();
      modalRegistry.register({ id: 'note-sheet', dismiss: ask });
      pop();
      await new Promise((r) => { setTimeout(r, 5); });
      expect(pushes).toBe(2);
      pop();
      expect(ask).toHaveBeenCalledTimes(2);
      expect(leave).not.toHaveBeenCalled();
    });

    it('one closed by its own button leaves its entry for the next: they do not pile up', () => {
      renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
      for (let i = 0; i < 5; i++) open('sheet')();
      expect(pushes).toBe(1);
    });

    it('Chrome on an Android phone hears that Back without an entry (use-back-watch)', () => {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15) Chrome/159.0.0.0 Mobile');
      /** @type {any} */ (window).CloseWatcher = class {};
      renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
      open('sheet');
      expect(pushes).toBe(0);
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

  it('leaving Songs by its origin is a navigation like any other', () => {
    const sync = renderHook(({ k }) => useHistorySync(k), { initialProps: { k: navKey('home') } });
    sync.rerender({ k: navKey('audio-library') });
    sync.rerender({ k: navKey('audio-library-songs') });
    expect(pushes).toBe(2);
    renderHook((p) => useAndroidBack(p), { initialProps: baseProps({ screen: 'audio-library-songs' }) });
    window.__songsBack = vi.fn(() => false); // no frame left: it went to the origin
    pop();
    sync.rerender({ k: navKey('audio-library') });
    expect(pushes).toBe(2); // one entry still left: nothing added, and the flag was consumed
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

    // An entry opened out of Matthew's study has the study's chapter still beside it on the tab. A link in it to its own words takes
    // that away: the address moves, the page does not, and it is one step.
    it('a link that also takes the study from beside the page is one step, not two', () => {
      const beside = at('vot-one-letter', { letterId: 'the-wide-path', bookId: 'matthew', chapterNum: 5 }), alone = at('vot-one-letter', { letterId: 'the-wide-path' });
      const r = app(at('home'));
      r.current.go(beside);
      act(() => {
        r.current.links.pushFromLetter({ sourceScreen: 'vot-one-letter', sourceLetterId: 'the-wide-path', sourceBookId: 'matthew', sourceChapterNum: 5, sourceLetterTitle: 'The Wide Path', destSnapshot: alone });
        r.current.go(alone);
      });
      expect(pushes).toBe(2);
      act(() => pop());
      expect(r.current.nav).toEqual(beside);
      expect(pushes).toBe(2);
      r.current.go(at('settings'));
      expect(pushes).toBe(3);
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

    // The entry is part of what the browser is told (use-history-sync), so this is a page like any other. The flag was
    // cleared for it all the same, and Back added an entry no touch had made: Chrome on a computer passes over those,
    // so the next Back left the app.
    it('from one journal entry back to the one it was opened from adds nothing', () => {
      const r = app(at('journal-home'));
      r.current.go(at('journal-viewer', { journalEntryId: 'a' }));
      act(() => {
        r.current.links.pushFromLetter({ sourceScreen: 'journal-viewer', sourceJournalEntryId: 'a', sourceLetterTitle: 'A', destSnapshot: { screen: 'journal-viewer', journalEntryId: 'b' } });
        r.current.go(at('journal-viewer', { journalEntryId: 'b' }));
      });
      const before = pushes;
      act(() => pop());
      expect(r.current.nav.journalEntryId).toBe('a');
      expect(pushes).toBe(before);
    });
  });
});
