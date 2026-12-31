/* useNavigateToLink — bible nav corpus-await guard (cold-load link race).
   ─────────────────────────────────────────────────────────────────────
   Locks the fix for the reported "links/search don't work until the target
   is loaded" bug: a bible endpoint tapped before bundle-a-bible (BOOKS) has
   loaded must NOT be silently dropped. It navigates immediately when the
   corpus is ready, or awaits __loadBibleCorpus and navigates on resolve —
   never nothing. Also guards that the back-stack push + destSnapshot are
   built without needing the corpus loaded. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useNavigateToLink, verseAnchorFor, noteTabAction } from './use-navigate-to-link.js';
import { StateStore } from '../stores/state-store.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { _resetToasts } from '../utils/toast.js';

function makeParams(over) {
  return {
    closeLinkSidebar: vi.fn(),
    pushFromLetter: vi.fn(),
    screen: 'home', bookId: null, chapterNum: null, letterId: null,
    studyId: null, studyChapterId: null,
    setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(),
    setLetterId: vi.fn(), setStudyId: vi.fn(), setStudyChapterId: vi.fn(),
    setSurpriseAnchor: vi.fn(), setJournalEntryId: vi.fn(), setShowStudy: vi.fn(),
    ...over,
  };
}

beforeEach(() => {
  window.navHandoff = navHandoff;
  navHandoff._resetForTests();
});

afterEach(() => {
  navHandoff._resetForTests();
  // bare-global BOOKS resolves to window.BOOKS in jsdom (globalThis === window)
  delete window.BOOKS;
  delete window.__loadBibleCorpus;
});

describe('useNavigateToLink — bible nav corpus-await', () => {
  it('navigates immediately when BOOKS is already loaded', () => {
    window.BOOKS = { genesis: { title: 'Genesis' } };
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 1, verse: 3 }); });
    expect(p.setScreen).toHaveBeenCalledWith('bible-ch');
    expect(p.setBookId).toHaveBeenCalledWith('genesis');
    expect(p.setChapterNum).toHaveBeenCalledWith(1);
    expect(p.setSurpriseAnchor).toHaveBeenCalledWith({ type: 'verse', verses: [3] });
  });

  // The wheel's button on Home's "Continue John 4", the app just opened: Home was gone and John 4 stood in its place.
  it('a click for a new tab waits for no text, so the place is there when the tab is made', () => {
    window.__loadBibleCorpus = vi.fn(() => new Promise(() => {}));
    let aside = true;
    const p = makeParams({ isAside: () => aside });
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'john', chapter: 4 }); });
    expect(p.setScreen).toHaveBeenCalledWith('bible-ch'); expect(p.setChapterNum).toHaveBeenCalledWith(4);
    p.setScreen.mockClear(); aside = false;
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'john', chapter: 5 }); });
    expect(p.setScreen).not.toHaveBeenCalled();
    window.BOOKS = { john: {} }; aside = true;
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'nahum-2', chapter: 1 }); });
    expect(p.setScreen).not.toHaveBeenCalled();   // no such book
  });

  it('awaits __loadBibleCorpus then navigates when BOOKS is not loaded yet', async () => {
    // BOOKS undefined at tap time — the cold-boot / direct-entry case that
    // used to silently drop the navigation.
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 1 }); });
    // Not dropped — the loader was kicked — but nav is deferred until it resolves.
    expect(window.__loadBibleCorpus).toHaveBeenCalledTimes(1);
    expect(p.setScreen).not.toHaveBeenCalled();
    // Corpus arrives → re-check passes → nav fires.
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.setScreen).toHaveBeenCalledWith('bible-ch');
    expect(p.setBookId).toHaveBeenCalledWith('genesis');
  });

  it('does not navigate to a bogus book even after the corpus loads', async () => {
    window.__loadBibleCorpus = vi.fn(() => Promise.resolve());
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    window.BOOKS = { genesis: { title: 'Genesis' } }; // 'nowhere' is absent
    await act(async () => {
      result.current.navigateToLink({ type: 'bible', bookId: 'nowhere', chapter: 1 });
      await Promise.resolve();
    });
    expect(p.setScreen).not.toHaveBeenCalled(); // no empty-chapter nav
  });

  it('builds the back-stack destSnapshot without needing the corpus loaded', async () => {
    // destSnapshot is pure nav metadata; it must be present so the back-pill
    // can detect "user moved on" even on a pre-load bible jump.
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams({ screen: 'notes-index' });
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 2 }); });
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.pushFromLetter).toHaveBeenCalledTimes(1);
    const entry = p.pushFromLetter.mock.calls[0][0];
    expect(entry.sourceScreen).toBe('notes-index');
    expect(entry.destSnapshot).toEqual(
      expect.objectContaining({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 2 }),
    );
  });

  // W39 (sweep 2026-10-13): the back entry used to be pushed at TAP time while the
  // jump waited for the corpus. The prune effect (useFromLetterStack) saw its
  // destSnapshot (bible-ch) differ from where the reader still was and popped it
  // on the next render, so the jump landed with no way back. And the deferred
  // setters write to whichever tab is active when the corpus lands, so a tab
  // switch in between moved the wrong tab.
  it('W39: a jump that waits for the corpus pushes its back entry with the jump, not at the tap', async () => {
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams({ screen: 'notes-index', activeTabIdx: 0 });
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 2, key: 'hl:genesis:2:1:0-4' }); });
    expect(p.pushFromLetter).not.toHaveBeenCalled(); // nothing for the prune effect to pop
    expect(navHandoff.peek('pendingScrollHlKey')).toBeNull(); // nor a scroll key for some other screen
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.pushFromLetter).toHaveBeenCalledTimes(1);
    expect(p.setScreen).toHaveBeenCalledWith('bible-ch');
    expect(navHandoff.peek('pendingScrollHlKey')).toBe('hl:genesis:2:1');
  });

  it('W39: switching tabs while the corpus loads cancels the jump (it would move the other tab)', async () => {
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams({ screen: 'notes-index', activeTabIdx: 0 });
    const { result, rerender } = renderHook((q) => useNavigateToLink(q), { initialProps: p });
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 2, key: 'hl:x' }); });
    // the reader opens tab 2 (same screen name there, a different tab)
    rerender({ ...p, activeTabIdx: 1 });
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(p.setBookId).not.toHaveBeenCalled();
    expect(p.pushFromLetter).not.toHaveBeenCalled();
    expect(navHandoff.peek('pendingScrollHlKey')).toBeNull();
  });

  it('W39: moving on in the same tab while the corpus loads cancels the jump', async () => {
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams({ screen: 'notes-index', activeTabIdx: 0 });
    const { result, rerender } = renderHook((q) => useNavigateToLink(q), { initialProps: p });
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 2 }); });
    rerender({ ...p, screen: 'vot-one-letter', letterId: 'L12' });
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(p.pushFromLetter).not.toHaveBeenCalled();
  });

  // W39 refuter round 1: tabs carry no id, so index + place alone let a jump into
  // another tab that happened to sit at the same index and place.
  it('W39: closing the tapped tab while the corpus loads cancels the jump (the next tab slides into its index)', async () => {
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams({ screen: 'notes-index', activeTabIdx: 0, tabCount: 2 });
    const { result, rerender } = renderHook((q) => useNavigateToLink(q), { initialProps: p });
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 2, key: 'hl:x' }); });
    // tab 0 closed: tab 1 (also on notes-index) is now index 0
    rerender({ ...p, tabCount: 1 });
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(p.pushFromLetter).not.toHaveBeenCalled();
    expect(navHandoff.peek('pendingScrollHlKey')).toBeNull();
  });

  it('W39: switching to another tab and back while the corpus loads cancels the jump', async () => {
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams({ screen: 'notes-index', activeTabIdx: 0, tabCount: 2 });
    const { result, rerender } = renderHook((q) => useNavigateToLink(q), { initialProps: p });
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 2 }); });
    rerender({ ...p, activeTabIdx: 1 });
    rerender({ ...p, activeTabIdx: 0 });
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(p.pushFromLetter).not.toHaveBeenCalled();
  });

  // W39 refuter round 2: the check compared only the values at the tap and at load.
  it('W39: leaving and coming back to the same place while the corpus loads cancels the jump', async () => {
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams({ screen: 'bookmarks', activeTabIdx: 0, tabCount: 1 });
    const { result, rerender } = renderHook((q) => useNavigateToLink(q), { initialProps: p });
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 2 }); });
    rerender({ ...p, screen: 'home' });
    rerender({ ...p });
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(p.pushFromLetter).not.toHaveBeenCalled();
  });

  it('W39: any tab action while the corpus loads cancels the jump (closing the only tab swaps in a fresh Home tab)', async () => {
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams({ screen: 'home', activeTabIdx: 0, tabCount: 1 });
    const { result, rerender } = renderHook((q) => useNavigateToLink(q), { initialProps: p });
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 2, key: 'hl:x' }); });
    noteTabAction(); // use-tab-actions: the only tab closed, reset to Home (same index, count and place)
    rerender({ ...p });
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(p.pushFromLetter).not.toHaveBeenCalled();
    expect(navHandoff.peek('pendingScrollHlKey')).toBeNull();
  });

  it('W39: re-renders that leave the reader where they tapped do not cancel the jump', async () => {
    let resolveLoad;
    window.__loadBibleCorpus = vi.fn(() => new Promise((res) => { resolveLoad = res; }));
    const p = makeParams({ screen: 'notes-index', activeTabIdx: 0 });
    const { result, rerender } = renderHook((q) => useNavigateToLink(q), { initialProps: p });
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 2 }); });
    rerender({ ...p, closeLinkSidebar: vi.fn() }); // fresh closures, same tab, same place
    window.BOOKS = { genesis: { title: 'Genesis' } };
    await act(async () => { resolveLoad(); await Promise.resolve(); });
    expect(p.setScreen).toHaveBeenCalledWith('bible-ch');
    expect(p.pushFromLetter).toHaveBeenCalledTimes(1);
  });

  it('still routes a matthew bible-endpoint to matthew-ch (not bible-ch)', () => {
    window.BOOKS = { matthew: { title: 'Matthew' } };
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'matthew', chapter: 5 }); });
    expect(p.setScreen).toHaveBeenCalledWith('matthew-ch');
    expect(p.setBookId).toHaveBeenCalledWith('matthew');
  });

  it('a range endpoint (verseEnd) flash-highlights the WHOLE span', () => {
    window.BOOKS = { john: { title: 'John' } };
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 }); });
    expect(p.setSurpriseAnchor).toHaveBeenCalledWith({ type: 'verse', verses: [16, 17, 18] });
  });
});

describe('verseAnchorFor — range → highlight-span math', () => {
  it('single verse → single-entry span; no verse → null', () => {
    expect(verseAnchorFor({ verse: 3 })).toEqual({ type: 'verse', verses: [3] });
    expect(verseAnchorFor({ verse: null })).toBeNull();
    expect(verseAnchorFor({})).toBeNull();
  });
  it('ignores a verseEnd at-or-before the start (malformed range)', () => {
    expect(verseAnchorFor({ verse: 9, verseEnd: 9 })).toEqual({ type: 'verse', verses: [9] });
    expect(verseAnchorFor({ verse: 9, verseEnd: 4 })).toEqual({ type: 'verse', verses: [9] });
  });
  it('words somebody sent go along, with the Bible they are of and the reader\'s own', () => {
    const sent = { key: 'bible:john:3:16', start: 4, letters: 18, sums: ['swiz'], ed: 'bsb' }, get = vi.spyOn(StateStore, 'get');
    get.mockReturnValue({ settings: { translation: 'kjv' } });
    expect(verseAnchorFor({ verse: 16, sent })).toEqual({ type: 'verse', verses: [16], sent, edition: 'bsb', over: 'kjv' });
    get.mockReturnValue({});
    expect(verseAnchorFor({ verse: 16, sent }).over).toBe('nkjv');
    get.mockRestore();
  });
  it('caps an absurd span at 176 verses (Psalm 119 bound)', () => {
    const anchor = verseAnchorFor({ verse: 1, verseEnd: 10000 });
    expect(anchor.verses.length).toBe(176);
    expect(anchor.verses[0]).toBe(1);
    expect(anchor.verses[175]).toBe(176);
  });
});

describe('useNavigateToLink — every endpoint kind and the prologue', () => {
  afterEach(() => {
    delete window.__loadVotCorpus;
    delete window.__loadMatthewCorpus;
    vi.restoreAllMocks();
  });

  it('keeps one stable navigateToLink identity while the body reads fresh params', () => {
    const first = makeParams({ screen: 'home' });
    const { result, rerender } = renderHook((p) => useNavigateToLink(p), { initialProps: first });
    const shell = result.current.navigateToLink;
    const second = makeParams({ screen: 'letter', letterId: 'L9' });
    rerender(second);
    expect(result.current.navigateToLink).toBe(shell);
    act(() => { result.current.navigateToLink({ type: 'journal', entryId: 'e1' }); });
    // the NEW render's params, not the first render's
    expect(first.pushFromLetter).not.toHaveBeenCalled();
    expect(second.pushFromLetter.mock.calls[0][0]).toMatchObject({ sourceScreen: 'letter', sourceLetterId: 'L9' });
  });

  it.each(['letter', 'wtlb', 'blessed', 'holy-days'])('a %s endpoint with no resolved screen bails before any side effect and kicks the VOT corpus', (type) => {
    window.__loadVotCorpus = vi.fn();
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type, letterId: 'x', key: type + ':x', screen: null }); });
    expect(window.__loadVotCorpus).toHaveBeenCalledTimes(1);
    expect(p.closeLinkSidebar).not.toHaveBeenCalled();
    expect(p.pushFromLetter).not.toHaveBeenCalled(); // no junk back-stack entry
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(navHandoff.peek('pendingScrollHlKey')).toBeNull(); // never set
  });

  it('the no-screen bail is safe when the VOT loader is not installed', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    expect(() => act(() => { result.current.navigateToLink({ type: 'letter', letterId: 'x' }); })).not.toThrow();
    expect(p.setScreen).not.toHaveBeenCalled();
  });

  it('stashes the block-container key (char range stripped) for the destination scroll', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'journal', entryId: 'e1', key: 'letter:v2-l7:p3:12-40' }); });
    expect(navHandoff.peek('pendingScrollHlKey')).toBe('letter:v2-l7:p3');
    expect(p.closeLinkSidebar).toHaveBeenCalledTimes(1);
  });

  it('a link’s end (meta.lit) hands over its words, to be shown there; any other opening shows none', () => {
    navHandoff.clear('pendingScrollFlash');
    const { result } = renderHook(() => useNavigateToLink(makeParams()));
    const end = { type: 'letter', letterId: 'v2-l7', screen: 'vot-letter', key: 'letter:v2-l7:p3:12-40', start: 12, text: 'Turn back.' };
    act(() => { result.current.navigateToLink(end); });
    expect(navHandoff.peek('pendingScrollFlash')).toBeNull();
    act(() => { result.current.navigateToLink(end, { lit: true }); });
    const left = () => ['pendingScrollFlash', 'pendingScrollText', 'pendingScrollAt'].map((k) => navHandoff.peek(k));
    expect(left()).toEqual(['letter:v2-l7:p3', 'Turn back.', 12]);
    act(() => { result.current.navigateToLink({ ...end, key: 'letter:v2-l7:0', text: undefined, start: undefined }, { lit: true }); });
    expect(left(), 'the whole of it').toEqual(['letter:v2-l7:0', null, -1]);
    act(() => { result.current.navigateToLink({ type: 'study', bookId: 'matthew', chapter: 5, verse: 1, key: 'study:matthew-5:1' }, { lit: true }); });
    expect(left()[2], 'a verse is a place of its own').not.toBe(-1);
    navHandoff.clear('pendingScrollFlash');
  });

  it('stashes null when the endpoint has no key (footnote tap-throughs)', () => {
    navHandoff.set('pendingScrollHlKey', 'stale');
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'journal', entryId: 'e1' }); });
    expect(navHandoff.peek('pendingScrollHlKey')).toBeNull();
  });

  it('a study endpoint kicks the Matthew corpus and opens matthew-ch at its verse', () => {
    window.__loadMatthewCorpus = vi.fn();
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'study', bookId: 'matthew', chapter: 5, verse: 12 }); });
    expect(window.__loadMatthewCorpus).toHaveBeenCalledTimes(1);
    expect(p.setBookId).toHaveBeenCalledWith('matthew');
    expect(p.setChapterNum).toHaveBeenCalledWith(5);
    expect(p.setScreen).toHaveBeenCalledWith('matthew-ch');
    expect(p.setSurpriseAnchor).toHaveBeenCalledWith({ type: 'verse', verses: [12] });
    expect(p.pushFromLetter.mock.calls[0][0].destSnapshot).toEqual(
      { screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5, letterId: null, studyId: null, studyChapterId: null });
  });

  // 2026-12-27: with "Study notes" Off, a highlight in them opened Matthew 11 at its title and showed nothing.
  it('a mark on a study note shows the notes, off or not; a mark on a verse leaves them as they are', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'study', key: 'study:matthew-11:23', bookId: 'matthew', chapter: 11, verse: 23 }); });
    expect(p.setShowStudy).not.toHaveBeenCalled();
    act(() => { result.current.navigateToLink({ type: 'study', key: 'study:matthew-11:panel-s5', bookId: 'matthew', chapter: 11, verse: null }); });
    act(() => { result.current.navigateToLink({ type: 'study', key: 'study:matthew-11:23-v0', bookId: 'matthew', chapter: 11, verse: 23 }); });
    expect(p.setShowStudy.mock.calls).toEqual([[true], [true]]);
  });

  it('a study chapter endpoint with no verse sets no verse anchor', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'study', bookId: 'matthew', chapter: 5, verse: null }); });
    expect(p.setScreen).toHaveBeenCalledWith('matthew-ch');
    expect(p.setSurpriseAnchor).toHaveBeenCalledWith(null);
  });

  it('a study-letter endpoint opens the Bible-study chapter and clears the letter/book state', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'study-letter', studyId: 'st1', studyChapterId: 'ch3' }); });
    expect(p.setBookId).toHaveBeenCalledWith(null);
    expect(p.setChapterNum).toHaveBeenCalledWith(null);
    expect(p.setLetterId).toHaveBeenCalledWith(null);
    expect(p.setStudyId).toHaveBeenCalledWith('st1');
    expect(p.setStudyChapterId).toHaveBeenCalledWith('ch3');
    expect(p.setScreen).toHaveBeenCalledWith('bible-study-chapter');
    expect(p.pushFromLetter.mock.calls[0][0].destSnapshot).toMatchObject({ screen: 'bible-study-chapter', studyId: 'st1', studyChapterId: 'ch3' });
  });

  it('a study-letter endpoint missing its chapter id matches no branch', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'study-letter', studyId: 'st1' }); });
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(p.pushFromLetter.mock.calls[0][0].destSnapshot).toBeNull();
  });

  it('a journal endpoint routes through setJournalEntryId (never letterId) with a matching snapshot', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'journal', entryId: 'e42', screen: 'journal-viewer' }); });
    expect(p.setJournalEntryId).toHaveBeenCalledWith('e42');
    expect(p.setLetterId).toHaveBeenCalledWith(null);
    expect(p.setLetterId).not.toHaveBeenCalledWith('e42');
    expect(p.setScreen).toHaveBeenCalledWith('journal-viewer');
    expect(p.pushFromLetter.mock.calls[0][0].destSnapshot).toEqual({
      screen: 'journal-viewer', bookId: null, chapterNum: null, letterId: null,
      studyId: null, studyChapterId: null, journalEntryId: 'e42',
    });
  });


  it('a screen-driven endpoint opens that screen with its letterId', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'letter', letterId: 'v2-l7', entryId: 'v2-l7', screen: 'vot-letter' }); });
    expect(p.setLetterId).toHaveBeenCalledWith('v2-l7');
    expect(p.setScreen).toHaveBeenCalledWith('vot-letter');
    expect(p.setStudyId).toHaveBeenCalledWith(null);
    expect(p.pushFromLetter.mock.calls[0][0].destSnapshot).toMatchObject({ screen: 'vot-letter', letterId: 'v2-l7' });
  });

  it('a screen-driven endpoint with only an entryId uses it as the letterId', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'wtlb', entryId: 'w-3', screen: 'wtlb-one-entry' }); });
    expect(p.setLetterId).toHaveBeenCalledWith('w-3');
    expect(p.setScreen).toHaveBeenCalledWith('wtlb-one-entry');
    expect(p.pushFromLetter.mock.calls[0][0].destSnapshot).toMatchObject({ letterId: 'w-3' });
  });

  it('a screen-only endpoint with no id leaves letterId alone', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'collection', screen: 'volumes' }); });
    expect(p.setLetterId).not.toHaveBeenCalled();
    expect(p.setScreen).toHaveBeenCalledWith('volumes');
    expect(p.pushFromLetter.mock.calls[0][0].destSnapshot).toMatchObject({ screen: 'volumes', letterId: null });
  });

  /* aogcg 1b: a letter's answersonlygodcangive.com row names a section (#fragment); the endpoint
     carries the landing it wants, and the destination lands there (WtlbEntryView, type 'section'). */
  it('a study\'s contents page opens with its study, and the way back knows which', () => {
    const p = makeParams({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 25 });
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ screen: 'bible-study-index', studyId: 'state-of-the-dead' }); });
    expect(p.setStudyId).toHaveBeenLastCalledWith('state-of-the-dead');
    expect(p.setScreen).toHaveBeenCalledWith('bible-study-index');
    expect(p.pushFromLetter.mock.calls[0][0].destSnapshot).toMatchObject({ screen: 'bible-study-index', studyId: 'state-of-the-dead' });
  });

  it('a screen-driven endpoint that carries a surpriseAnchor sets it before the screen', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    const anchor = { type: 'section', letterId: 'regarding-pride', anchor: 'For_the_Sake_of_Pride' };
    act(() => { result.current.navigateToLink({ type: 'wtlb', screen: 'answers-entry', letterId: 'regarding-pride', surpriseAnchor: anchor }); });
    expect(p.setSurpriseAnchor).toHaveBeenCalledWith(anchor);
    expect(p.setLetterId).toHaveBeenCalledWith('regarding-pride');
    expect(p.setScreen).toHaveBeenCalledWith('answers-entry');
  });

  it('an explicit null surpriseAnchor clears a stale landing; an endpoint without the field leaves it alone', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'wtlb', screen: 'answers-entry', letterId: 'regarding-pride', surpriseAnchor: null }); });
    expect(p.setSurpriseAnchor).toHaveBeenCalledWith(null);
    p.setSurpriseAnchor.mockClear();
    act(() => { result.current.navigateToLink({ type: 'wtlb', entryId: 'w-3', screen: 'wtlb-one-entry' }); });
    expect(p.setSurpriseAnchor).not.toHaveBeenCalled();
  });

  it('captures the whole source position and the meta overrides into the back-stack entry', () => {
    const p = makeParams({
      screen: 'bible-study-chapter', bookId: 'b', chapterNum: 4, letterId: 'l',
      studyId: 's', studyChapterId: 'sc', journalEntryId: 'j',
    });
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => {
      result.current.navigateToLink({ type: 'journal', entryId: 'e1' },
        { sourceLetterTitle: 'Notes', sourceVolumeLabel: 'Vol 2', silent: 1 });
    });
    expect(p.pushFromLetter.mock.calls[0][0]).toMatchObject({
      sourceScreen: 'bible-study-chapter', sourceLetterId: 'l', sourceBookId: 'b',
      sourceChapterNum: 4, sourceStudyId: 's', sourceStudyChapterId: 'sc',
      sourceJournalEntryId: 'j', sourceLetterTitle: 'Notes',
      sourceVolumeLabel: 'Vol 2', silent: true,
    });
  });

  it('says of a chapter picked in the title\u2019s list that it was picked', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'journal', entryId: 'e1' }, { sourceLetterTitle: 'John 2', picked: true }); });
    expect(p.pushFromLetter.mock.calls[0][0]).toMatchObject({ sourceLetterTitle: 'John 2', picked: true });
  });

  it('says of a page he comes back to that he does', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'journal', entryId: 'e1' }, { sourceLetterTitle: 'Volumes', silent: true, resume: true }); });
    expect(p.pushFromLetter.mock.calls[0][0]).toMatchObject({ sourceLetterTitle: 'Volumes', silent: true, resume: true });
  });

  it('without meta the back-stack entry has null titles and is not silent', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'journal', entryId: 'e1' }); });
    expect(p.pushFromLetter.mock.calls[0][0]).toMatchObject({ sourceLetterTitle: null, sourceVolumeLabel: null, silent: false });
  });

  it('a bible endpoint with no corpus and no loader does not navigate or throw', () => {
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 1 }); });
    expect(p.setScreen).not.toHaveBeenCalled();
    // W39: the back entry goes with the jump; no jump, no junk entry.
    expect(p.pushFromLetter).not.toHaveBeenCalled();
  });

  it('a failed bible corpus load warns instead of throwing or navigating', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.__loadBibleCorpus = vi.fn(() => Promise.reject(new Error('offline')));
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    await act(async () => {
      result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 1 });
      await Promise.resolve(); await Promise.resolve();
    });
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('navigateToLink: bible corpus load failed', expect.any(Error));
  });

  // sweep v059: the sidebar shuts at the tap, and a load that fails (offline,
  // Bible never cached) never reaches goBible, so the bible-ch route's retry
  // view never mounts. Before the fix the only trace was a console warning:
  // the reader saw the sidebar close and nothing open.
  it('v059: a Bible link whose corpus fails to load tells the reader why nothing opened', async () => {
    _resetToasts();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.__loadBibleCorpus = vi.fn(() => Promise.reject(new Error('Failed to load dist/bundle-a-bible.js')));
    const p = makeParams({ screen: 'vot-one-letter', letterId: 'L12', activeTabIdx: 0 });
    const { result } = renderHook(() => useNavigateToLink(p));
    await act(async () => {
      result.current.navigateToLink({ type: 'bible', bookId: 'genesis', chapter: 1 });
      await Promise.resolve(); await Promise.resolve();
    });
    expect(p.closeLinkSidebar).toHaveBeenCalledTimes(1);
    expect(p.setScreen).not.toHaveBeenCalled();
    const toast = document.getElementById('vot-toast-bible-load');
    expect(toast).not.toBeNull();
    expect(toast.classList.contains('show')).toBe(true);
    expect(toast.textContent).toMatch(/Couldn.t load the Bible/);
    await vi.waitFor(() => expect(toast.getAttribute('aria-live')).toBe('assertive'));   // said a beat after it is seen
    _resetToasts();
  });
});

// Corbin 12-26: a bookmark is a whole letter or chapter. Its key names no place on the page, so the page opens as any other does.
describe('useNavigateToLink: a page\'s own key and a place\'s', () => {
  const scrollFor = (endpoint) => {
    window.BOOKS = { john: { title: 'John' } };
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink(endpoint); });
    return navHandoff.peek('pendingScrollHlKey');
  };
  it.each([
    [{ type: 'bible', key: 'bible:john:3', bookId: 'john', chapter: 3, verse: null }, null],
    [{ type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16 }, 'bible:john:3:16'],
    [{ type: 'letter', key: 'letter:the-wide-path', letterId: 'the-wide-path', screen: 'vot-one-letter' }, null],
    [{ type: 'letter', key: 'letter:the-wide-path:4:10-40', letterId: 'the-wide-path', screen: 'vot-one-letter' }, 'letter:the-wide-path:4'],
    [{ type: 'study', key: 'study:matthew-5', bookId: 'matthew', chapter: 5, verse: null }, null],
  ])('%o leaves %s to scroll to', (endpoint, want) => { expect(scrollFor(endpoint)).toBe(want); });
});
