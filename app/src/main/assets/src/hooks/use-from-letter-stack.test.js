/* useFromLetterStack tests — the "‹ Back to …" back-stack state machine.
   ──────────────────────────────────────────────────────────────────────
   This hook is the ONE place the cross-screen back pill exists, and until
   now it had no test file of its own. Every other pill test asserts a
   CALLER's behaviour (use-tap-through's push shape, use-android-back's
   step-3b parity), so the machine itself — the 50-cap, the source restore,
   the prune effect, `_destMatches`' nullish don't-care semantics, and the
   backHint/backActive split — was unguarded.

   Silent-failure modes worth guarding:

     A) The 50-entry cap. An uncapped stack grows forever inside a
        PERSISTED tabField (use-tabs.js:83), so a runaway push path bloats
        every saved tab.

     B) tapThroughBack's source restore. It restores SEVEN nav fields, each
        guarded on `!== undefined`. A missed field lands the user on the
        right screen with the wrong content loaded.

     C) The prune effect. It evicts the top entry once the user has
        navigated away from the recorded destination (single-shot pill).
        Too eager → the pill vanishes on arrival; too lax → a stale pill
        offers a jump the user never asked for. Entries with NO destSnapshot
        are exempt (the multi-level letter→letter chain depends on it).

     D) `_destMatches` treats BOTH null and undefined as "don't care". A
        strict `=== undefined` check once silently pruned the Notes-index
        flow. Old persisted tabs deserialize WITHOUT journalEntryId (the
        7th field), so that leniency is load-bearing again.

     E) backHint vs backActive. History pushes `silent` entries: no pill,
        but back must still return to History. Collapsing the two would
        either resurrect a filed bug or show the pill the owner asked us to
        remove.
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useFromLetterStack, reopenFootnoteOf } from './use-from-letter-stack.js';
import { clearSuppressNextHistoryPush, isHistoryPushSuppressed } from './use-history-sync.js';
import { anchorAfterBack } from '../utils/scroll-key.js';
import { navHandoff } from '../utils/nav-handoff.js';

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
  /** @param {any} from @param {any} destSnapshot */
  const follow = (from, destSnapshot) => {
    const h = setup(from);
    act(() => { h.result.current.pushFromLetter(entry({ sourceScreen: from.screen, sourceBookId: from.bookId, sourceChapterNum: from.chapterNum, destSnapshot })); });
    return h;
  };

  // No page opens, so nothing the annotation pass watches changes: the jump stayed in its slot, and the next
  // highlight made on the page threw the reader there.
  it('asks for the pass that scrolls to its mark; a link to another page has the page it opens', () => {
    follow(john, { ...john, letterId: null });
    expect(heard).toHaveBeenCalledTimes(1);
    follow(john, { ...john, chapterNum: 4 });
    follow({ screen: 'links' }, john);
    follow(john, null);
    expect(heard).toHaveBeenCalledTimes(1);
  });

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

    // Romans 5:8, read on a link's card in John 3:30, led to John 3:16: Back stood at John 3:8.
    it('a sheet over a card is of the card\u2019s passage, not of this page: back where it was', () => {
      expect(back(john, { sourceSheet: { parts: [{ bookId: 'romans', chapter: 5, verse: 8 }] } })).toBe(700);
    });

    // He read on to the next chapter, so this page was left at its end: "Back to John 3:16" opened it at verse 36.
    it('does so from a page turned to since, and ends the page’s own restore first', () => {
      const at = /** @type {number[]} */ ([]);
      col.className = 'screen-scroll';
      col.addEventListener('vot:landing', () => at.push(col.scrollTop), { once: true });
      expect(back(john, { turned: 1 })).toBe(700);
      expect(at).toEqual([2400]);
    });

    // John 3:10's link opened John 4; he turned back to John 3 and read on. The page is there already, so none is restored.
    it('does so from the link’s own page, turned back to: the place use-scroll-memory kept as he left it', () => {
      const leftAt = ['john-3', { y: 700 }], onPage = { ...john, letterId: null }, sourceSheet = { parts: [{ bookId: 'john', chapter: 3, verse: 10 }] };
      expect(back(onPage, { sourceSheet, turned: 1, leftAt })).toBe(700);
      expect(back(onPage, { sourceSheet, turned: 1, leftAt: ['john-4', { y: 700 }] })).toBe(2400);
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

  it('a link followed on a page only looked at opens one more look, though that page ends on the screen', () => {
    /** @type {any} */ (globalThis).__scrollEl = col;
    const letter = { screen: 'vot-letter', letterId: 'the-wide-path' }, proverbs = { screen: 'bible-ch', bookId: 'proverbs', chapterNum: 3 };
    const h = setup(john);
    act(() => { h.result.current.pushFromLetter(entry({ destSnapshot: letter })); h.rerender(letter); });
    col.innerHTML = '<div class="reading-end"></div>';
    act(() => { h.result.current.pushFromLetter(entry({ destSnapshot: proverbs })); h.rerender(proverbs); });
    expect(h.result.current.fromLetterStack.map((e) => !!e.midway)).toEqual([true, true]);
    expect(h.result.current.aside).toBe(true);
    col.innerHTML = '';
  });

  it('a chapter picked in the title\u2019s list at the end of a page only looked at is his next to read; in its middle, a look (review of batch 51)', () => {
    /** @type {any} */ (globalThis).__scrollEl = col;
    const romans8 = { screen: 'bible-ch', bookId: 'romans', chapterNum: 8 }, romans12 = { ...romans8, chapterNum: 12 };
    for (const end of [true, false]) {
      const h = setup(john);
      act(() => { h.result.current.pushFromLetter(entry({ destSnapshot: romans8 })); h.rerender(romans8); });
      expect(h.result.current.aside).toBe(true);
      col.innerHTML = end ? '<div class="reading-end"></div>' : '';
      act(() => { h.result.current.pushFromLetter(entry({ destSnapshot: romans12, picked: true })); h.rerender(romans12); });
      expect(h.result.current.aside).toBe(end ? null : true);
      expect(h.result.current.fromLetterStack.some((e) => 'picked' in e), 'only says how it was opened, is not kept').toBe(false);
      col.innerHTML = '';
    }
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

  it('such a page stays the one he reads when he has been as long on another tab\u2019s', () => {
    vi.useFakeTimers();
    try {
      /** @type {any} */ (globalThis).__scrollEl = col;
      const h = setup(john);
      const lasts = () => act(() => { vi.advanceTimersByTime(185000); });
      act(() => { h.result.current.pushFromLetter(entry()); });
      const first = h.result.current.fromLetterStack;
      lasts();
      act(() => { h.result.current.setFromLetterStack([]); });
      act(() => { h.result.current.pushFromLetter(entry()); });   // the other tab has a stack of its own
      expect(h.result.current.aside).toBe(true);
      lasts();
      act(() => { h.result.current.setFromLetterStack(first); });
      expect(h.result.current.aside, 'Continue named the page he had left').toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it('a page turned to from there is reading on, and so is the first one when he turns back to it', () => {
    const landed = 'bible/john/3';   // what the first turn leaves on the entry (utils/reading-list.js wayAfterTurn)
    expect(follow(john, { landed, turned: 1 }).aside).toBeNull();
    expect(follow(john, { landed, turned: 0 }).aside, 'Continue named the page he had only glanced at').toBeNull();
  });
});

describe('useFromLetterStack — a link to another place of the same page', () => {
  it('is a step of its own (use-history-sync), as often as one is followed; a page opened is none', () => {
    const psalm = { screen: 'bible-ch', bookId: 'psalms', chapterNum: 119, letterId: null }, letter = { screen: 'vot-letter', letterId: 'the-wide-path' };
    const h = setup(psalm);
    const follow = (/** @type {any} */ destSnapshot) => act(() => { h.result.current.pushFromLetter(entry({ sourceScreen: 'bible-ch', sourceBookId: 'psalms', sourceChapterNum: 119, destSnapshot })); });
    expect(h.result.current.inPage).toBe(0);
    follow(psalm);
    expect(h.result.current.inPage).toBe(1);
    follow(psalm);
    expect(h.result.current.inPage).toBe(2);
    act(() => { h.result.current.tapThroughBack(); });
    expect(h.result.current.inPage).toBe(1);
    act(() => { h.result.current.pushFromLetter(entry({ sourceScreen: 'bible-ch', sourceBookId: 'psalms', sourceChapterNum: 119, destSnapshot: letter })); h.rerender(letter); });
    expect(h.result.current.inPage).toBe(0);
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

  it('under the cap it just appends', () => {
    const { result } = setup();
    act(() => { result.current.pushFromLetter(entry({ sourceLetterTitle: 'A' })); });
    act(() => { result.current.pushFromLetter(entry({ sourceLetterTitle: 'B' })); });
    expect(result.current.fromLetterStack.map((e) => e.sourceLetterTitle)).toEqual(['A', 'B']);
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

  it("is a Back: the page it returns to adds no entry for the browser's", () => {
    const { result } = setup();
    act(() => { result.current.tapThroughBack(); });
    expect(isHistoryPushSuppressed(), 'nothing to go back to').toBe(false);
    act(() => { result.current.pushFromLetter(entry()); });
    act(() => { result.current.tapThroughBack(); });
    expect(isHistoryPushSuppressed()).toBe(true);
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

  it('skips a field the entry never captured (undefined ≠ "restore null")', () => {
    const { result, setters } = setup();
    // A legacy persisted entry: no journal field at all.
    act(() => { result.current.pushFromLetter({ sourceScreen: 'vot-letter', sourceLetterId: 'x' }); });
    act(() => { result.current.tapThroughBack(); });
    expect(setters.setLetterId).toHaveBeenCalledWith('x');
    expect(setters.setJournalEntryId).not.toHaveBeenCalled();
    expect(setters.setBookId).not.toHaveBeenCalled();
  });

  it('clears the one-shot pendingHighlight slot', () => {
    const { result } = setup();
    navHandoff.set('pendingHighlight', { excerpt: 'stale' });
    act(() => { result.current.pushFromLetter(entry()); });
    act(() => { result.current.tapThroughBack(); });
    expect(navHandoff.peek('pendingHighlight')).toBeNull();
  });

  it('an empty stack is a no-op (no setter fires)', () => {
    const { result, setters } = setup();
    act(() => { result.current.tapThroughBack(); });
    expect(setters.setScreen).not.toHaveBeenCalled();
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

  // reading-flow hunt 2026-11-04: a Bible study's chapter is a LetterView page whose id is the
  // CHAPTER's (studyChapterId); the app's letterId is whatever letter was open before. Grace and
  // the Law, Part 7, footnote 8 opens a Volume Seven letter: Back did not reopen the footnote, and
  // the hand-off named the earlier letter, whose footnote 8 then opened the next time it was read.
  it('hands a Bible study chapter its own footnote back, never the letter read before it', () => {
    const { result } = setup();
    act(() => { result.current.pushFromLetter({ sourceScreen: 'bible-study-chapter', sourceLetterId: 'keep-the-passover', sourceStudyId: 'grace-and-the-law', sourceStudyChapterId: 'grace-and-the-law-ch7', sourceFootnote: '8' }); });
    act(() => { result.current.tapThroughBack(); });
    expect(navHandoff.peek('reopenFootnote')).toEqual({ page: 'grace-and-the-law-ch7', note: { num: '8' } });
    navHandoff.clear('reopenFootnote');
  });
});

describe('reopenFootnoteOf', () => {
  it('names the page the footnote lives on, or nothing', () => {
    expect(reopenFootnoteOf({ sourceScreen: 'vot-seven-letter', sourceLetterId: 'proclaim', sourceFootnote: '2' })).toEqual({ page: 'proclaim', note: { num: '2' } });
    expect(reopenFootnoteOf({ sourceScreen: 'bible-study-chapter', sourceLetterId: 'x', sourceStudyChapterId: 'purity-ch1', sourceFootnote: '3' })).toEqual({ page: 'purity-ch1', note: { num: '3' } });
    expect(reopenFootnoteOf({ sourceScreen: 'bible-study-chapter', sourceLetterId: 'x', sourceStudyChapterId: null, sourceFootnote: '3' })).toBeNull();
    expect(reopenFootnoteOf({ sourceScreen: 'vot-seven-letter', sourceLetterId: null, sourceFootnote: '2' })).toBeNull();
    expect(reopenFootnoteOf({ sourceScreen: 'vot-seven-letter', sourceLetterId: 'proclaim', sourceFootnote: null })).toBeNull();
    expect(reopenFootnoteOf(null)).toBeNull();
    // a passage's card, and the Matthew study's, whose page is its chapter
    const passage = { ref: 'John 3:16', site: null };
    expect(reopenFootnoteOf({ sourceScreen: 'wtlb-one-letter', sourceLetterId: 'the-way', sourceNote: passage })).toEqual({ page: 'the-way', note: passage });
    expect(reopenFootnoteOf({ sourceScreen: 'matthew-ch', sourceLetterId: 'x', sourceChapterNum: 5, sourceNote: passage })).toEqual({ page: 'matthew-5', note: passage });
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

  it('outlives a friend\'s link opened while he writes in it', () => {
    const h = opened();
    h.rerender({ screen: 'journal-editor', journalEntryId: 'eB' });
    h.rerender({ screen: 'garden-view', journalEntryId: 'eB', navOrigin: { screen: 'journal-editor', journalEntryId: 'eB' } });
    h.rerender({ screen: 'journal-editor', journalEntryId: 'eB' });
    h.rerender(at('eB'));
    expect(h.result.current.backHint.title).toBe('Entry A');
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

  it('a letter that opens the web keeps its entry (navOrigin), down its returnOrigin chain too', () => {
    const letterDest = { screen: 'vot-seven-letter', bookId: null, chapterNum: null, letterId: 'punishment', studyId: null, studyChapterId: null };
    const at = { screen: 'vot-seven-letter', letterId: 'punishment' };
    const origin = { ...at, bookId: null, chapterNum: null, studyId: null, studyChapterId: null, returnOrigin: null };
    const { result, rerender } = setup(at);
    act(() => { result.current.pushFromLetter(entry({ destSnapshot: letterDest, sourceLetterTitle: 'Answers' })); });
    rerender({ screen: 'scripture-web', navOrigin: origin });
    expect(result.current.fromLetterStack, 'the web open').toHaveLength(1);
    rerender({ screen: 'audio-library', navOrigin: { screen: 'scripture-web', returnOrigin: origin } });
    expect(result.current.fromLetterStack, 'a detour from the detour').toHaveLength(1);
    rerender(at);  // goNavOrigin, twice
    expect(result.current.backHint).toEqual({ title: 'Answers', volumeLabel: null });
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

  /* A topic of Answers sends him to a study of several parts: he can read nothing of it without opening one, and that lost the way
     back to the topic ("Back to Studies"). */
  it('a study a link opened keeps its way back under its parts, one after the other, and not under another study\'s', () => {
    const contents = { screen: 'bible-study-index', studyId: 's' }, part = (/** @type {string} */ id, studyId = 's') => ({ screen: 'bible-study-chapter', studyId, studyChapterId: id });
    const { result, rerender } = setup(contents);
    act(() => { result.current.pushFromLetter(entry({ sourceLetterTitle: 'Regarding The Trinity', destSnapshot: { ...contents, bookId: null, chapterNum: null, letterId: null, studyChapterId: null } })); });
    for (const at of [part('1'), part('2')]) {
      rerender(at);
      expect([result.current.fromLetterStack.length, result.current.backActive], at.studyChapterId).toEqual([1, false]);
    }
    rerender(contents);
    expect(result.current.backHint).toMatchObject({ title: 'Regarding The Trinity' });
    rerender(part('1', 'another'));
    expect(result.current.fromLetterStack).toHaveLength(0);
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

  it('a search opened somewhere else does not hold the entry', () => {
    const { result, rerender } = setup({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
    act(() => { result.current.pushFromLetter(entry({ destSnapshot: bibleDest })); });
    const elsewhere = { screen: 'bible-ch', bookId: 'john', chapterNum: 4, letterId: null, studyId: null, studyChapterId: null };
    rerender({ screen: 'search', searchOrigin: elsewhere });
    expect(result.current.fromLetterStack).toHaveLength(0);
  });

  it('NEVER prunes an entry without a destSnapshot (the letter→letter chain)', () => {
    const { result, rerender } = setup({ screen: 'vot-letter', letterId: 'a' });
    act(() => { result.current.pushFromLetter(entry({ destSnapshot: null })); });
    rerender({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 9 });
    expect(result.current.fromLetterStack).toHaveLength(1);
    expect(result.current.backHint).not.toBeNull();
  });
});

// ── D) _destMatches nullish semantics ───────────────────────────────────

describe('useFromLetterStack — _destMatches null-vs-undefined don’t-care', () => {
  it('an explicitly null field is "don’t care", not "must be null"', () => {
    // destSnapshot nulls bookId while the user IS on a book — must still match.
    const { result, rerender } = setup({ screen: 'vot-letter', letterId: 'wide-path', bookId: 'john' });
    act(() => {
      result.current.pushFromLetter(entry({
        destSnapshot: { screen: 'vot-letter', bookId: null, chapterNum: null, letterId: 'wide-path', studyId: null, studyChapterId: null },
      }));
    });
    rerender({ screen: 'vot-letter', letterId: 'wide-path', bookId: 'john' });
    expect(result.current.backHint).not.toBeNull();
  });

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

  it('a field with a REAL value still has to match', () => {
    const { result, rerender } = setup({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
    act(() => {
      result.current.pushFromLetter(entry({
        destSnapshot: { screen: 'bible-ch', bookId: 'genesis', chapterNum: 3, letterId: null, studyId: null, studyChapterId: null },
      }));
    });
    rerender({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
    expect(result.current.fromLetterStack).toHaveLength(0);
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

  it('falls back to the literal "previous" when no title was captured', () => {
    const { result } = setup({ screen: 'vot-letter' });
    act(() => { result.current.pushFromLetter(entry({ sourceLetterTitle: null })); });
    expect(result.current.backHint.title).toBe('previous');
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

  it('opening a DIFFERENT journal entry prunes the pill', () => {
    const { result, rerender } = setup({ screen: 'journal-viewer', journalEntryId: 'e9' });
    act(() => { result.current.pushFromLetter(entry({ destSnapshot: journalDest })); });
    expect(result.current.fromLetterStack).toHaveLength(1);
    rerender({ screen: 'journal-viewer', journalEntryId: 'other-entry' });
    expect(result.current.fromLetterStack).toHaveLength(0);
    expect(result.current.backHint).toBeNull();
  });
});

// ── G) item 12 branches: uncaptured fields, per-field dest mismatches, backAt ──

describe('useFromLetterStack — tapThroughBack skips fields never captured (item 12)', () => {
  it('an entry with no sourceLetterId restores the screen but never touches the letter', () => {
    const { result, setters } = setup();
    act(() => { result.current.pushFromLetter({ sourceScreen: 'vot-letter' }); });
    act(() => { result.current.tapThroughBack(); });
    expect(setters.setLetterId).not.toHaveBeenCalled();
    expect(setters.setScreen).toHaveBeenCalledWith('vot-letter');
  });

  it('an entry with no sourceScreen restores the letter but never touches the screen', () => {
    const { result, setters } = setup();
    act(() => { result.current.pushFromLetter({ sourceLetterId: 'wide-path' }); });
    act(() => { result.current.tapThroughBack(); });
    expect(setters.setLetterId).toHaveBeenCalledWith('wide-path');
    expect(setters.setScreen).not.toHaveBeenCalled();
  });
});

describe('useFromLetterStack — every recorded dest field must match (item 12)', () => {
  it('a different letterId prunes the entry', () => {
    const { result, rerender } = setup({ screen: 'vot-letter', letterId: 'a' });
    act(() => {
      result.current.pushFromLetter(entry({
        destSnapshot: { screen: 'vot-letter', bookId: null, chapterNum: null, letterId: 'a', studyId: null, studyChapterId: null },
      }));
    });
    expect(result.current.fromLetterStack).toHaveLength(1);
    rerender({ screen: 'vot-letter', letterId: 'b' });
    expect(result.current.fromLetterStack).toHaveLength(0);
    expect(result.current.backActive).toBe(false);
  });

  it('a different studyId prunes the entry', () => {
    const { result, rerender } = setup({ screen: 'bible-study-chapter', studyId: 's1', studyChapterId: 'c1' });
    act(() => {
      result.current.pushFromLetter(entry({
        destSnapshot: { screen: 'bible-study-chapter', bookId: null, chapterNum: null, letterId: null, studyId: 's1', studyChapterId: 'c1' },
      }));
    });
    expect(result.current.fromLetterStack).toHaveLength(1);
    rerender({ screen: 'bible-study-chapter', studyId: 's2', studyChapterId: 'c1' });
    expect(result.current.fromLetterStack).toHaveLength(0);
  });

  it('a different studyChapterId prunes the entry', () => {
    const { result, rerender } = setup({ screen: 'bible-study-chapter', studyId: 's1', studyChapterId: 'c1' });
    act(() => {
      result.current.pushFromLetter(entry({
        destSnapshot: { screen: 'bible-study-chapter', bookId: null, chapterNum: null, letterId: null, studyId: 's1', studyChapterId: 'c1' },
      }));
    });
    expect(result.current.fromLetterStack).toHaveLength(1);
    rerender({ screen: 'bible-study-chapter', studyId: 's1', studyChapterId: 'c2' });
    expect(result.current.fromLetterStack).toHaveLength(0);
  });
});

describe('useFromLetterStack — backAt: the pill for another place (TABS3, item 12)', () => {
  it('an empty stack has no pill anywhere', () => {
    const { result } = setup({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
    expect(result.current.backAt({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 })).toEqual({ backHint: null, backActive: false });
  });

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

  it('a silent top at its place is a live back target with no pill', () => {
    const { result } = setup({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
    act(() => {
      result.current.pushFromLetter(entry({
        sourceScreen: 'history', sourceLetterTitle: 'History', silent: true,
        destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3, letterId: null, studyId: null, studyChapterId: null },
      }));
    });
    expect(result.current.backAt({})).toEqual({ backHint: null, backActive: true });
  });

  it('the hint carries the captured title and volume, with the "previous" fallback', () => {
    const { result } = setup({ screen: 'vot-letter' });
    act(() => { result.current.pushFromLetter(entry({ sourceLetterTitle: 'Faith', sourceVolumeLabel: 'Volume Two' })); });
    expect(result.current.backAt({}).backHint).toEqual({ title: 'Faith', volumeLabel: 'Volume Two' });
    act(() => { result.current.pushFromLetter(entry({ sourceLetterTitle: null, sourceVolumeLabel: null })); });
    expect(result.current.backAt({}).backHint).toEqual({ title: 'previous', volumeLabel: null });
  });
});
