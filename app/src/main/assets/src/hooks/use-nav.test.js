/* P7b — useNav tests.
   ─────────────────────
   useNav exposes 20 simple nav-chrome helpers. Each is a thin
   "call setters in the right order" function — tests verify the
   call shape (which setters, what values, what order matters).

   Silent-failure modes worth guarding:

     A) The navOrigin snapshot. 8 helpers share `_captureOrigin()` which
        snapshots all 6 nav-state fields. If one field is dropped, the
        Back affordance from that destination would restore an
        incomplete position (e.g., return to home with the book stuck
        on Genesis). Tests assert all 6 fields are in the snapshot.

     B) goHome's cleanup. It clears 5 state fields PLUS 2 window
        data-slot writes. Missing one would leak source-context across
        navigation (e.g. a stale fromSearch flag making the back arrow
        return to a search screen the user no longer wanted). Tested
        as a single integration shape.

     C) Falsy-guard correctness. goJournalViewer/Editor early-return on
        a falsy eid; goColIdx early-returns when the COL_BY_KEY lookup
        misses or the match has no indexScreen. The contract is "no
        setter calls happen" — tested as zero invocations.

     D) navOrigin field-by-field. Tests build props with distinct,
        identifiable values per field so a swapped pair (bookId ↔
        letterId) shows up as a wrong-field-in-snapshot, not as
        "tests pass but production breaks."

   All setters are vi.fn() — useNav's contract is the call shape, not
   end-to-end persistence. In production the setters come from useTabs'
   tabField, whose cached setter-identity invariant and write behavior
   are pinned by use-tabs.test.js (P6k).
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useNav } from './use-nav.js';
import { navHandoff } from '../utils/nav-handoff.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return /** @type {any} */ (globalThis).COL_BY_KEY; } }; });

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

describe('useNav — pure screen-switchers (no navOrigin capture)', () => {
  it('goVolumesHome → setScreen("volumes-home"), nothing else', () => {
    const { result, setters } = setup();
    result.current.goVolumesHome();
    expect(setters.setScreen).toHaveBeenCalledWith('volumes-home');
    expect(setters.setNavOrigin).not.toHaveBeenCalled();
    expect(setters.setBookId).not.toHaveBeenCalled();
  });

  it('goScripturesHome → setScreen + clears bookId, chapterNum, genreId', () => {
    const { result, setters } = setup();
    result.current.goScripturesHome();
    expect(setters.setScreen).toHaveBeenCalledWith('scriptures-home');
    expect(setters.setBookId).toHaveBeenCalledWith(null);
    expect(setters.setChapterNum).toHaveBeenCalledWith(null);
    expect(setters.setGenreId).toHaveBeenCalledWith(null);
    expect(setters.setNavOrigin).not.toHaveBeenCalled();
  });

  it('goMatthewIdx → clear chapterNum + setScreen("matthew-idx")', () => {
    const { result, setters } = setup();
    result.current.goMatthewIdx();
    expect(setters.setChapterNum).toHaveBeenCalledWith(null);
    expect(setters.setScreen).toHaveBeenCalledWith('matthew-idx');
  });

  it('goStudiesHome → setScreen("studies-home"), nothing else', () => {
    const { result, setters } = setup();
    result.current.goStudiesHome();
    expect(setters.setScreen).toHaveBeenCalledWith('studies-home');
    expect(setters.setBookId).not.toHaveBeenCalled();
    expect(setters.setChapterNum).not.toHaveBeenCalled();
  });

  it('goBibleIdx → clear chapterNum + setScreen("bible-idx")', () => {
    const { result, setters } = setup();
    result.current.goBibleIdx();
    expect(setters.setChapterNum).toHaveBeenCalledWith(null);
    expect(setters.setScreen).toHaveBeenCalledWith('bible-idx');
  });
});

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

  it('routes to home + clears bookId + chapterNum', () => {
    const { result, setters } = setup();
    result.current.goHome();
    expect(setters.setScreen).toHaveBeenCalledWith('home');
    expect(setters.setBookId).toHaveBeenCalledWith(null);
    expect(setters.setChapterNum).toHaveBeenCalledWith(null);
  });

  it('clears the Surprise breadcrumb too, so Back from a letter reached later cannot jump Home (v01-04)', () => {
    // Improvement sweep 2026-09-22, v01-reading-04: fromSurprise is set by a Surprise and was cleared
    // only by the Back that consumed it. After Surprise -> Home -> Library -> a letter, Back went Home.
    const setFromSurprise = vi.fn();
    const { result } = setup({ setFromSurprise });
    result.current.goHome();
    expect(setFromSurprise).toHaveBeenCalledWith(false);
  });

  it('clears the Studies and Matthew-chapter breadcrumbs, so Back from Matthew reached later cannot jump into an old study (sweep v093)', () => {
    // Sweep 2026-10-14, v093: a Studies chain entry into the Matthew Study Bible sets fromStudies, and a
    // tap-through from a Matthew chapter sets fromMatthewCh. Home cleared neither, so Studies -> Matthew ->
    // Home -> Scriptures -> Matthew -> Back landed on Studies Home, and a letter reached later went Back to
    // the old Matthew chapter (both flags outrank the index fallback in that Back).
    const setFromStudies = vi.fn();
    const setFromMatthewCh = vi.fn();
    const { result } = setup({ setFromStudies, setFromMatthewCh });
    result.current.goHome();
    expect(setFromStudies).toHaveBeenCalledWith(false);
    expect(setFromMatthewCh).toHaveBeenCalledWith(null);
  });

  it('drops navOrigin (goHome means "really home", not "snapshot for back")', () => {
    const { result, setters } = setup();
    result.current.goHome();
    expect(keptOrigin(setters, { screen: 'library' })).toBeNull();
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

  it('navOrigin snapshot reflects PROP values, not stale captured values (rerender)', () => {
    // If _captureOrigin's closure stales out (e.g., useCallback with
    // wrong deps in a future refactor), the snapshot would record
    // outdated nav state. Rerender with new nav state, then invoke a
    // capturing helper — the snapshot must use the LATEST values.
    const setters = makeSetters();
    const { result, rerender } = renderHook(
      (p) => useNav({ ...p, ...setters }),
      { initialProps: navStateProps() }
    );

    // Rerender with a completely different position.
    rerender({
      screen: 'rerendered-screen',
      bookId: 'rerendered-book',
      chapterNum: 99,
      letterId: 'rerendered-letter',
      studyId: 'rerendered-study',
      studyChapterId: 'rerendered-ch',
    });

    result.current.goSettings();
    expect(keptOrigin(setters)).toEqual({
      screen: 'rerendered-screen',
      bookId: 'rerendered-book',
      chapterNum: 99,
      letterId: 'rerendered-letter',
      studyId: 'rerendered-study',
      studyChapterId: 'rerendered-ch',
      returnOrigin: null,
    });
  });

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

describe('useNav — journal nav (no navOrigin)', () => {
  it('goJournalViewer(eid) → setJournalEntryId(eid) + setScreen("journal-viewer")', () => {
    const { result, setters } = setup();
    result.current.goJournalViewer('entry-123');
    expect(setters.setJournalEntryId).toHaveBeenCalledWith('entry-123');
    expect(setters.setScreen).toHaveBeenCalledWith('journal-viewer');
    expect(setters.setNavOrigin).not.toHaveBeenCalled();
  });

  it('goJournalViewer(null) → no setter calls (falsy-guard)', () => {
    const { result, setters } = setup();
    result.current.goJournalViewer(null);
    expect(setters.setJournalEntryId).not.toHaveBeenCalled();
    expect(setters.setScreen).not.toHaveBeenCalled();
  });

  it('goJournalViewer(undefined) → no setter calls (falsy-guard)', () => {
    const { result, setters } = setup();
    result.current.goJournalViewer(undefined);
    expect(setters.setJournalEntryId).not.toHaveBeenCalled();
    expect(setters.setScreen).not.toHaveBeenCalled();
  });

  it('goJournalViewer("") → no setter calls (empty-string is falsy)', () => {
    const { result, setters } = setup();
    result.current.goJournalViewer('');
    expect(setters.setJournalEntryId).not.toHaveBeenCalled();
    expect(setters.setScreen).not.toHaveBeenCalled();
  });

  it('goJournalEditor(eid) → setJournalEntryId(eid) + setScreen("journal-editor")', () => {
    const { result, setters } = setup();
    result.current.goJournalEditor('entry-456');
    expect(setters.setJournalEntryId).toHaveBeenCalledWith('entry-456');
    expect(setters.setScreen).toHaveBeenCalledWith('journal-editor');
  });

  it('goJournalEditor(null) → no setter calls (falsy-guard)', () => {
    const { result, setters } = setup();
    result.current.goJournalEditor(null);
    expect(setters.setJournalEntryId).not.toHaveBeenCalled();
    expect(setters.setScreen).not.toHaveBeenCalled();
  });
});

// ── goColIdx ────────────────────────────────────────────────────────────

describe('useNav — goColIdx (COL_BY_KEY-driven nav)', () => {
  it('navigates to the indexScreen when volKey hits in COL_BY_KEY', () => {
    const { result, setters } = setup();
    result.current.goColIdx('two');
    expect(setters.setScreen).toHaveBeenCalledWith('vol-two-idx');
  });

  it('is a no-op when volKey misses in COL_BY_KEY (unknown volume)', () => {
    // Guards against stale volKeys from old vot-state payloads — they
    // shouldn't blow up; just silently skip.
    const { result, setters } = setup();
    result.current.goColIdx('nonexistent');
    expect(setters.setScreen).not.toHaveBeenCalled();
  });

  it('is a no-op when the matched collection has no indexScreen', () => {
    // The "empty" entry in beforeEach matches the lookup but has no
    // indexScreen — covers the second half of the if-guard.
    const { result, setters } = setup();
    result.current.goColIdx('empty');
    expect(setters.setScreen).not.toHaveBeenCalled();
  });
});

// ── Cross-cutting: no-extra-setter-firings ──────────────────────────────

describe('useNav — minimality (helpers only call their documented setters)', () => {
  // Verifies that simple helpers don't ALSO call unrelated setters
  // (e.g., a regression where goSettings starts touching gardenPage).
  // The pure-switcher tests above check this per-helper; this is the
  // umbrella sanity check that everything is properly isolated.

  it('goVolumesHome only touches setScreen', () => {
    const { result, setters } = setup();
    result.current.goVolumesHome();
    const fired = Object.entries(setters).filter(([, fn]) => fn.mock.calls.length > 0);
    expect(fired.map(([k]) => k).sort()).toEqual(['setScreen']);
  });

  it('goStudiesHome only touches setScreen', () => {
    const { result, setters } = setup();
    result.current.goStudiesHome();
    const fired = Object.entries(setters).filter(([, fn]) => fn.mock.calls.length > 0);
    expect(fired.map(([k]) => k).sort()).toEqual(['setScreen']);
  });

  it('goSettings only touches setNavOrigin + setScreen', () => {
    const { result, setters } = setup();
    result.current.goSettings();
    const fired = Object.entries(setters).filter(([, fn]) => fn.mock.calls.length > 0);
    expect(fired.map(([k]) => k).sort()).toEqual(['setNavOrigin', 'setScreen']);
  });
});

describe('useNav — goHome without the optional breadcrumb setters (tests-7 item 1)', () => {
  it('goHome still completes when setFromSurprise/setFromStudies/setFromMatthewCh are absent', () => {
    // Older callers do not pass these three setters; the typeof guards must
    // skip them silently while the rest of the goHome cleanup still runs.
    const { result, setters } = setup({
      setFromSurprise: undefined,
      setFromStudies: undefined,
      setFromMatthewCh: undefined,
    });
    expect(() => result.current.goHome()).not.toThrow();
    expect(setters.setFromSearch).toHaveBeenCalledWith(false);
    expect(setters.setFromWtlb).toHaveBeenCalledWith(null);
    expect(setters.setFromLetterStack).toHaveBeenCalledWith([]);
    expect(setters.setScreen).toHaveBeenCalledWith('home');
    expect(setters.setBookId).toHaveBeenCalledWith(null);
    expect(setters.setChapterNum).toHaveBeenCalledWith(null);
  });

  it('goReadingPlans captures origin + switches to reading-plans', () => {
    const { result, setters } = setup();
    result.current.goReadingPlans();
    expect(keptOrigin(setters)).toEqual({
      screen: 'screen-sentinel',
      bookId: 'bookId-sentinel',
      chapterNum: 5,
      letterId: 'letterId-sentinel',
      studyId: 'studyId-sentinel',
      studyChapterId: 'studyChapterId-sentinel',
      returnOrigin: null,
    });
    expect(setters.setScreen).toHaveBeenCalledWith('reading-plans');
  });
});
