/* The search visit (search200 UX B1): the reader's own back from a search hit.
   ──────────────────────────────────────────────────────────────────────────
   From a search hit, the reader's ‹ went to the parent index: a letter could
   never get back to its results by the arrows, and a Bible chapter took two
   taps. The system back (Android back / Escape, use-android-back.js) already
   returned to the results. searchBackActive() says when the on-screen ‹ and
   the "Back to results" pill must do the same, so it has to agree with the
   handler on every state: the consistency block below drives the REAL
   handler across the whole matrix of breadcrumbs and compares. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { searchBackActive } from './search-visit.js';
import { useAndroidBack } from '../hooks/use-android-back.js';
import { modalRegistry } from '../hooks/use-modal-registry.js';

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
