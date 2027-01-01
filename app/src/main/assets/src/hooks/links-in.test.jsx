// @ts-nocheck
/* A link opens its page at its words: one in the text, one a friend sent, one in the address, one tapped before the texts are there. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useNavigateToLink, verseAnchorFor } from './use-navigate-to-link.js';
import { StateStore } from '../stores/state-store.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { useTapThrough } from './use-tap-through.js';
import { useGoToRef } from './use-go-to-ref.js';
import { PageContext } from '../ui/pager/page-context.js';
import { openSharedPassage, installSharedPassageHook, _resetSharedPassagePark } from './use-shared-passage-link.js';
import { appWillBeReplaced } from '../components/HydrationGate.jsx';
import { buildSourceEndpoint } from '../utils/nav-index.js';
import { openSharedSongs, openSharedPlace } from './use-shared-songs-link.js';
import { songsFrameOfKey } from '../utils/songs-route.js';
import { usePageAddress } from './use-page-address.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import { useLinkPickerOrchestration } from './use-link-picker-orchestration.js';
import { _bookmarkSourceLabel, _bookmarkSourceEndpoint } from '../utils/bookmark-source.js';
import { _resetToasts } from '../utils/toast.js';
import { WAIT_TOAST_ID } from '../utils/wait-notice.js';

const own = vi.hoisted(() => (/** @type {any} */ real, /** @type {string} */ k) => (k in globalThis ? /** @type {any} */ (globalThis)[k] : real[k]));
vi.mock('../data/letter-linking.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get resolveVotLetter() { return own(real, 'resolveVotLetter'); } }; });
vi.mock('../utils/toast.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get showToast() { return own(real, 'showToast'); } }; });
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get findEntryContext() { return own(real, 'findEntryContext'); } }; });
vi.mock('../components/HydrationGate.jsx', () => ({ appWillBeReplaced: vi.fn(() => false) }));

describe('a link in the app', () => {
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
    it('words somebody sent go along, with the Bible they are of and the reader\'s own', () => {
      const sent = { key: 'bible:john:3:16', start: 4, letters: 18, sums: ['swiz'], ed: 'bsb' }, get = vi.spyOn(StateStore, 'get');
      get.mockReturnValue({ settings: { translation: 'kjv' } });
      expect(verseAnchorFor({ verse: 16, sent })).toEqual({ type: 'verse', verses: [16], sent, edition: 'bsb', over: 'kjv' });
      get.mockReturnValue({});
      expect(verseAnchorFor({ verse: 16, sent }).over).toBe('nkjv');
      get.mockRestore();
    });
  });

  describe('useNavigateToLink — every endpoint kind and the prologue', () => {
    afterEach(() => {
      delete window.__loadVotCorpus;
      delete window.__loadMatthewCorpus;
      vi.restoreAllMocks();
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
});

describe('a letter named on a page', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  // ── Global stubs ────────────────────────────────────────────────────────
  let _prevResolve;

  beforeEach(() => {
    _prevResolve = window.resolveVotLetter;
    // Production hooks call window.navHandoff.* — _entry-b globalizes it in the
    // app; mirror that here, then start each case with empty slots.
    window.navHandoff = navHandoff;
    navHandoff._resetForTests();
    // Default stub: maps a few known (vol, letter) → dest. Tests override
    // per-case for unknowns / study branch / etc.
    window.resolveVotLetter = vi.fn((vol, letter) => {
      if (vol === 'two' && letter === 'The Wide Path') {
        return { id: 'wide-path', screen: 'vot-letter', volKey: 'two', isStudy: false };
      }
      if (vol === 'study-bundle' && letter === 'The Lamb of God') {
        return { id: 'lamb', isStudy: true, studyId: 'lamb-of-god', studyChapterId: 'lamb-1', activeReadKey: 'bible-study-lamb-of-god' };
      }
      return null;
    });
  });

  afterEach(() => {
    window.resolveVotLetter = _prevResolve;
    navHandoff._resetForTests();
  });

  // ── Helpers ─────────────────────────────────────────────────────────────
  const baseProps = () => ({
    screen: 'home',
    bookId: null,
    chapterNum: null,
    letterId: null,
    studyId: null,
    studyChapterId: null,
    pushFromLetter: vi.fn(),
    setScreen: vi.fn(),
    setLetterId: vi.fn(),
    setStudyId: vi.fn(),
    setStudyChapterId: vi.fn(),
    setFromMatthewCh: vi.fn(),
  });

  const setup = (overrides = {}) => {
    const props = { ...baseProps(), ...overrides };
    const { result } = renderHook(() => useTapThrough(props));
    return { result, props };
  };

  // ── goToLetterFromMatthew ───────────────────────────────────────────────

  describe('useTapThrough — goToLetterFromMatthew', () => {
    it('non-study dest: pushes Matthew source + setLetterId + setScreen', () => {
      const { result, props } = setup({ chapterNum: 5 });
      act(() => { result.current.goToLetterFromMatthew('two', 'The Wide Path', 'wide path excerpt'); });

      // pushFromLetter source-context entry: source is matthew chapter 5. The destSnapshot makes its
      // "‹ Back to Matthew 5" pill single-shot (reading-flow hunt 2026-11-04): without one the
      // entry was never pruned, so the pill followed the reader to every later letter, and after
      // Hidden Manna's ‹ it stood on Matthew 5 itself.
      expect(props.pushFromLetter).toHaveBeenCalledWith({
        sourceScreen: 'matthew-ch',
        sourceBookId: 'matthew',
        sourceChapterNum: 5,
        sourceLetterId: null,
        sourceStudyId: null,
        sourceStudyChapterId: null,
        sourceLetterTitle: 'Matthew 5',
        sourceVolumeLabel: null,
        destSnapshot: { screen: 'vot-letter', bookId: null, chapterNum: null, letterId: 'wide-path', studyId: null, studyChapterId: null },
      });
      expect(props.setFromMatthewCh).toHaveBeenCalledWith({ chapterNum: 5 });
      expect(props.setLetterId).toHaveBeenCalledWith('wide-path');
      expect(props.setScreen).toHaveBeenCalledWith('vot-letter');
    });

    // reading-flow hunt 2026-11-04: Back from a card's letter returned to Matthew and left the
    // breadcrumb set; it outranks every later Back from a letter, so Studies > a study chapter >
    // a letter link > Next > Back landed on Matthew instead of the study chapter.
    it('spends the Matthew breadcrumb once the reader is on Matthew again', () => {
      const props = { ...baseProps(), screen: 'vot-letter', fromMatthewCh: { chapterNum: 5 } };
      const { rerender } = renderHook((p) => useTapThrough(p), { initialProps: props });
      expect(props.setFromMatthewCh).not.toHaveBeenCalled();
      rerender({ ...props, screen: 'matthew-ch' });
      expect(props.setFromMatthewCh).toHaveBeenCalledWith(null);
    });
  });

  // ── openInAppLetter ─────────────────────────────────────────────────────

  describe('useTapThrough — openInAppLetter', () => {
    it('study dest: destSnapshot has bible-study-chapter shape + sets study ids', () => {
      const { result, props } = setup({ screen: 'vot-letter', letterId: 'src' });
      act(() => { result.current.openInAppLetter(
        { collection: 'study-bundle', letterTitle: 'The Lamb of God' }
      ); });

      const pushedEntry = props.pushFromLetter.mock.calls[0][0];
      expect(pushedEntry.destSnapshot).toEqual({
        screen: 'bible-study-chapter', bookId: null, chapterNum: null,
        letterId: null, studyId: 'lamb-of-god', studyChapterId: 'lamb-1',
      });
      expect(props.setStudyId).toHaveBeenCalledWith('lamb-of-god');
      expect(props.setStudyChapterId).toHaveBeenCalledWith('lamb-1');
      expect(props.setLetterId).not.toHaveBeenCalled();  // NOT the non-study branch
    });

    // share-fn: a link tapped inside a footnote names it, so Back can open it again.
    it('carries the note the link was tapped in (null when none)', () => {
      const { result, props } = setup({ screen: 'vot-seven-letter', letterId: 'proclaim' });
      act(() => { result.current.openInAppLetter({ collection: 'two', letterTitle: 'The Wide Path' }, { sourceLetterTitle: 'P', sourceNote: { num: '2' } }); });
      act(() => { result.current.openInAppLetter({ collection: 'two', letterTitle: 'The Wide Path' }); });
      expect(props.pushFromLetter.mock.calls.map((c) => c[0].sourceNote)).toEqual([{ num: '2' }, null]);
    });
  });

  // reader-behaviour-n1: a footnote whose link names one part of a study (#PART_2 ...) lands on
  // that part. The registry keys a study by its first chapter, so the link carries the part.
  describe('useTapThrough — openInAppLetter on a named part of a study', () => {
    it('lands on the chapter the link names, and the back pill watches that chapter', () => {
      const props = baseProps();
      const { result } = renderHook(() => useTapThrough(props));
      act(() => { result.current.openInAppLetter({ collection: 'study-bundle', letterTitle: 'The Lamb of God', studyChapterId: 'lamb-3' }, null); });
      expect(props.setStudyId).toHaveBeenCalledWith('lamb-of-god');
      expect(props.setStudyChapterId).toHaveBeenCalledWith('lamb-3');
      expect(props.pushFromLetter.mock.calls[0][0].destSnapshot).toEqual({ screen: 'bible-study-chapter', bookId: null, chapterNum: null, letterId: null, studyId: 'lamb-of-god', studyChapterId: 'lamb-3' });
    });
    it('a link with no part still opens the study at its first chapter, and a letter ignores a stray part', () => {
      const props = baseProps();
      const { result } = renderHook(() => useTapThrough(props));
      act(() => { result.current.openInAppLetter({ collection: 'study-bundle', letterTitle: 'The Lamb of God' }, null); });
      expect(props.setStudyChapterId).toHaveBeenCalledWith('lamb-1');
      act(() => { result.current.openInAppLetter({ collection: 'two', letterTitle: 'The Wide Path', studyChapterId: 'lamb-3' }, null); });
      expect(props.setLetterId).toHaveBeenCalledWith('wide-path');
      expect(props.setStudyChapterId).toHaveBeenCalledTimes(1);
    });
  });
});

describe('a passage named', () => {
  const PART = { ref: 'Isaiah 13:11-12', parsed: { rawBook: 'Isaiah', chapter: 13, verse: 11, verseEnd: 12 } };
  const END = { type: 'bible', bookId: 'isaiah', chapter: 13, verse: 11, verseEnd: 12 };
  let loaded;
  beforeEach(() => {
    vi.useFakeTimers();
    loaded = false;
    globalThis.findBook = () => (loaded ? 'isaiah' : null);
    window.__loadBibleCorpus = vi.fn(async () => {});
  });
  afterEach(() => { vi.useRealTimers(); delete globalThis.findBook; delete window.__loadBibleCorpus; document.body.innerHTML = ''; });
  const notice = () => { const e = document.getElementById('vot-toast-wait'); return e && e.textContent; };

  describe('useGoToRef', () => {
    it('goes at once when the Bible is there', () => {
      loaded = true;
      const onGo = vi.fn();
      renderHook(() => useGoToRef(onGo)).result.current(PART);
      expect(onGo).toHaveBeenCalledWith(END);
      renderHook(() => useGoToRef(onGo)).result.current({ ref: 'Isaiah 13', parsed: { rawBook: 'Isaiah', chapter: 13 } });
      expect(onGo).toHaveBeenLastCalledWith({ type: 'bible', bookId: 'isaiah', chapter: 13 });
    });
    it('a tap before it lands says so, goes once when it does, and a second tap adds nothing', () => {
      const onGo = vi.fn();
      const go = renderHook(() => useGoToRef(onGo)).result.current;
      go(PART); go(PART);
      expect(window.__loadBibleCorpus).toHaveBeenCalledTimes(1);
      expect(notice()).toBe('Loading the Bible…');
      loaded = true;
      vi.advanceTimersByTime(2500);
      expect(onGo.mock.calls).toEqual([[END]]);
    });
    it('gives up aloud after ten seconds', () => {
      const onGo = vi.fn();
      renderHook(() => useGoToRef(onGo)).result.current(PART);
      vi.advanceTimersByTime(11000);
      expect(onGo).not.toHaveBeenCalled();
      expect(notice()).toBe('Couldn’t open Isaiah 13:11-12. Tap again.');
    });
    it('a page turned away from while it waits goes nowhere, though it stays on the strip', () => {
      const onGo = vi.fn();
      let active = true;
      const wrapper = ({ children }) => React.createElement(PageContext.Provider, { value: { active } }, children);
      const { result, rerender } = renderHook(() => useGoToRef(onGo), { wrapper });
      result.current(PART);
      active = false; rerender();
      loaded = true;
      vi.advanceTimersByTime(2500);
      expect(onGo).not.toHaveBeenCalled();
      expect(document.querySelector('#vot-toast-wait.show')).toBeNull();
    });
  });
});

describe('a passage somebody sent', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  /** @type {any} */ (globalThis).buildSourceEndpoint = buildSourceEndpoint;   // bundle-d's global

  function fakeWin(search, extra) {
    const replaced = [];
    const win = {
      location: { search, href: 'https://votreader.github.io/app/' + search + '#top' },
      history: { state: { s: 1 }, replaceState: (st, _t, url) => replaced.push({ st, url }) },
      ...extra,
    };
    return { win, replaced };
  }
  const JOHN = { john: { id: 'john', title: 'John', chapters: [{ num: 1 }, { num: 2 }, { num: 3 }] } };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  afterEach(() => {
    delete /** @type {any} */ (globalThis).BOOKS;
    delete /** @type {any} */ (globalThis).findEntryContext;
    _resetSharedPassagePark();
  });

  describe('openSharedPassage', () => {
    it('opens a shared verse at that verse, silently, and takes ?p= off the address', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const nav = vi.fn();
      const { win, replaced } = fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => Promise.resolve() });
      expect(openSharedPassage(win, nav)).toBe('bible:john:3:16');
      expect(replaced).toEqual([{ st: { s: 1 }, url: '/app/' }]);
      await flush();
      expect(nav).toHaveBeenCalledTimes(1);
      const [ep, meta] = nav.mock.calls[0];
      expect(ep).toMatchObject({ type: 'bible', bookId: 'john', chapter: 3, verse: 16, key: 'bible:john:3:16' });
      expect(meta).toEqual({ silent: true });         // no name of its own: the arrow names the page he was on
    });

    it('&page= is the page as a whole (its own address): where he left off or at its top, no verse of it marked', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const nav = vi.fn();
      openSharedPassage(fakeWin('?p=bible:john:3:1&page=john-3', { __loadBibleCorpus: () => Promise.resolve() }).win, nav);
      await flush();
      expect(nav.mock.calls[0][0]).toMatchObject({ bookId: 'john', chapter: 3, verse: null, key: 'bible:john:3' });
    });

    it('&web= opens the verse’s card on the Scripture Web, or its chapter’s; with no web there the verse itself (share)', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const nav = vi.fn(), web = vi.fn(() => true);
      const go = async (more, extra) => { openSharedPassage(fakeWin('?p=bible:john:3:16' + more, { __loadBibleCorpus: () => Promise.resolve(), requestAnimationFrame: (f) => f(), ...extra }).win, nav); await flush(); };
      await go('&web=verse', { __openScriptureWeb: web });
      expect(web).toHaveBeenLastCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16 } });
      await go('&web=chapter&fbclid=x', { __openScriptureWeb: web });
      expect(web).toHaveBeenLastCalledWith({ book: 'john', chapter: 3 });
      await go('&web=verses:3', { __openScriptureWeb: web });
      expect(web, 'a passage: from that verse on').toHaveBeenLastCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 } });
      web.mockClear();
      await go('&web=verses%3A3&utm_source=x', { __openScriptureWeb: web });
      expect(web, 'an address written anew on its way has its colons as %3A').toHaveBeenLastCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 } });
      expect(nav).not.toHaveBeenCalled();
      await go('&web=verse', {});
      await go('', { __openScriptureWeb: web });
      expect(nav).toHaveBeenCalledTimes(2);
      expect(web).toHaveBeenCalledTimes(1);
    });

    it('ignores a verse in a book or chapter the Bible does not have', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const nav = vi.fn();
      openSharedPassage(fakeWin('?p=bible%3Anotabook%3A1%3A1', { __loadBibleCorpus: () => Promise.resolve() }).win, nav);
      openSharedPassage(fakeWin('?p=bible%3Ajohn%3A99%3A1', { __loadBibleCorpus: () => Promise.resolve() }).win, nav);
      await flush();
      expect(nav).not.toHaveBeenCalled();
    });

    it('waits for the letters before it opens a letter, and opens it on its block', async () => {
      let release;
      const loaded = new Promise((r) => { release = r; });
      const nav = vi.fn();
      /** @type {any} */ (globalThis).findEntryContext = () => null;
      openSharedPassage(fakeWin('?p=letter%3Athe-wide-path%3A3', { __loadVotCorpus: () => loaded }).win, nav);
      await flush();
      expect(nav).not.toHaveBeenCalled();
      /** @type {any} */ (globalThis).findEntryContext = (id) => (id === 'the-wide-path'
        ? { kind: 'letter', screen: 'vot-one-letter', collection: 'one', title: 'The Wide Path' } : null);
      release();
      await flush();
      expect(nav).toHaveBeenCalledTimes(1);
      expect(nav.mock.calls[0][0]).toMatchObject({ type: 'letter', letterId: 'the-wide-path', screen: 'vot-one-letter', key: 'letter:the-wide-path:3' });
    });

    it('hands the words picked in a letter to the landing, which lights them', async () => {
      const slots = new Map();
      const navHandoff = { set: (k, v) => slots.set(k, v) };
      /** @type {any} */ (globalThis).findEntryContext = (id) => (id === 'the-wide-path'
        ? { kind: 'letter', screen: 'vot-one-letter', collection: 'one', title: 'The Wide Path' } : null);
      openSharedPassage(fakeWin('?p=letter%3Athe-wide-path%3A3&r=10-7-a1b2', { __loadVotCorpus: () => Promise.resolve(), navHandoff }).win, vi.fn());
      await flush();
      expect(slots.get('pendingScrollFlash')).toBe('letter:the-wide-path:3');
      expect(slots.get('pendingScrollRange')).toEqual({ start: 10, letters: 7, sums: ['a1b2'] });
    });

    it('the words picked in a chapter go with its verse, and the Bible they are of; one this app does not know is left out', async () => {
      const g = /** @type {any} */ (globalThis), had = g.TRANSLATION_OPTIONS;
      g.BOOKS = JOHN;
      g.TRANSLATION_OPTIONS = [{ id: 'nkjv' }, { id: 'bsb' }];
      const opened = async (/** @type {string} */ more) => {
        const nav = vi.fn();
        openSharedPassage(fakeWin('?p=bible%3Ajohn%3A3%3A16' + more, { __loadBibleCorpus: () => Promise.resolve() }).win, nav);
        await flush();
        return nav.mock.calls[0][0];
      };
      const key = 'bible:john:3:16', endKey = 'bible:john:3:18';
      try {
        expect(await opened('&r=4-9-a1-b2&e=' + endKey)).toMatchObject({ type: 'bible', bookId: 'john', chapter: 3, verse: 16, verseEnd: 18, sent: { key, start: 4, letters: 9, sums: ['a1', 'b2'], endKey, ed: 'nkjv' } });
        expect((await opened('&r=4-9-a1&t=bsb')).sent).toEqual({ key, start: 4, letters: 9, sums: ['a1'], ed: 'bsb' });
        for (const none of ['', '&r=4-9-a1&t=later']) expect((await opened(none)).sent, none).toBeUndefined();
      } finally { g.TRANSLATION_OPTIONS = had; }
    });

    /* n6-01: a Bible or Letter Study chapter reads as LetterView, so it shares as
       letter:<chapterId>:<n>. findEntryContext knows study chapters only once the
       studies are loaded, which a fresh recipient's boot never did: the link
       opened nothing. */
    it('(n6-01) opens a shared study chapter once the studies are loaded, not just the Volumes', async () => {
      const nav = vi.fn();
      let studiesIn = false;
      let releaseStudies;
      const studies = new Promise((r) => { releaseStudies = () => { studiesIn = true; r(undefined); }; });
      /** @type {any} */ (globalThis).findEntryContext = (id) => (studiesIn && id === 'lamb-of-god-ch1'
        ? { kind: 'study-letter', screen: 'bible-study-chapter', collection: 'Bible Studies', title: 'The Lamb of God', studyId: 'lamb-of-god', studyChapterId: 'lamb-of-god-ch1' }
        : null);
      openSharedPassage(fakeWin('?p=letter%3Alamb-of-god-ch1%3A3', {
        __loadVotCorpus: () => Promise.resolve(),
        loadBibleStudies: () => studies,
      }).win, nav);
      await flush();
      expect(nav, 'waits for the studies').not.toHaveBeenCalled();
      releaseStudies();
      await flush();
      expect(nav).toHaveBeenCalledTimes(1);
      expect(nav.mock.calls[0][0]).toMatchObject({ type: 'study-letter', screen: 'bible-study-chapter', studyChapterId: 'lamb-of-god-ch1', key: 'letter:lamb-of-god-ch1:3' });
    });

    /* n6-03: a first-time visitor's first screen is the About welcome, and the jump
       waited silently for the corpus: the passage replaced About seconds later
       with nothing said. It now says so at once, and says so when it cannot open. */
    it('(n6-03) says it is opening the shared passage at once, and says so when it cannot', async () => {
      const toasts = [];
      const showToast = (o) => toasts.push(o.text);
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const nav = vi.fn();
      let release;
      const corpus = new Promise((r) => { release = r; });
      openSharedPassage(fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => corpus, showToast }).win, nav);
      expect(toasts).toEqual([expect.stringMatching(/opening/i)]);
      release();
      await flush();
      expect(nav).toHaveBeenCalledTimes(1);
      expect(toasts).toHaveLength(1);

      toasts.length = 0;
      openSharedPassage(fakeWin('?p=bible%3Ajohn%3A30%3A1', { __loadBibleCorpus: () => Promise.resolve(), showToast }).win, vi.fn());
      await flush();
      expect(toasts).toEqual([expect.stringMatching(/opening/i), expect.stringMatching(/couldn’t find/i)]);
    });

    /* 12-27: a link cut short or misspelled waited for the studies all the same, and where they did not come it said "Couldn’t load". */
    it('a letter that is not there is said at once: only a study’s part waits for the studies', async () => {
      const toasts = [], studies = vi.fn(() => new Promise(() => {}));
      /** @type {any} */ (globalThis).findEntryContext = () => null;
      openSharedPassage(fakeWin('?p=letter%3Athe-wide-pa%3A3', { __loadVotCorpus: () => Promise.resolve(), loadBibleStudies: studies, showToast: (o) => toasts.push(o.text) }).win, vi.fn());
      await flush();
      expect([studies.mock.calls.length, toasts[1]]).toEqual([0, expect.stringMatching(/couldn’t find/i)]);
    });

    it('says it could not load them, not that they are not there, when the connection fails', async () => {
      const toasts = [];
      const nav = vi.fn();
      openSharedPassage(fakeWin('?p=letter%3Athe-wide-path%3A3', { __loadVotCorpus: () => Promise.reject(new Error('offline')), showToast: (o) => toasts.push(o.text) }).win, nav);
      await flush();
      expect(nav).not.toHaveBeenCalled();
      expect(toasts[1]).toMatch(/couldn’t load/i);
    });

    /* The page index.html lays over the app for a link (utils/opening.js). */
    const cover = () => { const o = { kind: 'p', after: [], el: document.createElement('div'), words: null, moved: 0, say: (t, b, fn) => { const d = document.createElement('div'); d.append(t); const btn = document.createElement('button'); btn.textContent = b; btn.onclick = fn; d.append(btn); o.el.replaceChildren(d); }, close: () => { o.el = null; o.after.splice(0).forEach((f) => f()); } }; return o; };
    const winOf = (search, load, extra) => ({ ...fakeWin(search, { __loadBibleCorpus: load, document, setTimeout, requestAnimationFrame: (f) => setTimeout(f, 0), ...extra }) });

    it('under the opening page: no toast, and the address keeps the link until the words are there', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const o = cover(); const showToast = vi.fn(); const nav = vi.fn();
      const { win, replaced } = winOf('?p=bible%3Ajohn%3A3%3A16', () => Promise.resolve(), { __votOpening: o, showToast });
      openSharedPassage(win, nav);
      await flush();
      expect(nav).toHaveBeenCalledTimes(1);
      expect(showToast).not.toHaveBeenCalled();
      expect(replaced).toEqual([]);
      document.dispatchEvent(new Event('vot:landing'));
      await vi.waitFor(() => expect(o.el).toBeNull(), { timeout: 5000 });   // two frames later: longer than 80 ms on a busy machine (12-25)
      expect(replaced, 'and after: marked as opened, not taken off').toEqual([{ st: { s: 1 }, url: undefined }]);
    });

    it('under the opening page: a link that names nothing, or was cut short, says so there and opens the app on a tap', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      for (const q of ['?p=bible%3Ajohn%3A30%3A1', '?p=letter%3Athe-wide']) {
        const o = cover(); const nav = vi.fn();
        const { win, replaced } = winOf(q, () => Promise.resolve(), { __votOpening: o });
        openSharedPassage(win, nav);
        await flush();
        expect(o.el.textContent, q).toMatch(/couldn’t find/i);
        o.el.querySelector('button').click();
        expect(o.el, q).toBeNull();
        expect(replaced).toHaveLength(1);
        expect(nav).not.toHaveBeenCalled();
      }
    });

    it('under the opening page: a load that failed is tried again on a tap', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const o = cover(); const nav = vi.fn();
      const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
      openSharedPassage(winOf('?p=bible%3Ajohn%3A3%3A16', load, { __votOpening: o }).win, nav);
      await flush();
      expect(o.el.textContent).toMatch(/connection/i);
      o.el.querySelector('button').click();
      await flush();
      expect(load).toHaveBeenLastCalledWith(true);
      expect(nav).toHaveBeenCalledTimes(1);
    });

    it('under the opening page: a study whose file will not come opens its own page, which tries again', async () => {
      /** @type {any} */ (globalThis).findEntryContext = () => null;
      const o = cover(); const nav = vi.fn();
      openSharedPassage(winOf('?p=letter%3Apurity-ch2%3A3', null, { __votOpening: o, __loadVotCorpus: () => Promise.resolve(), loadBibleStudies: () => Promise.resolve(false) }).win, nav);
      await flush();
      o.el.querySelector('button').click();
      await flush();
      expect(nav).not.toHaveBeenCalled();
      o.el.querySelector('button').click();
      expect(nav.mock.calls[0][0]).toMatchObject({ type: 'study-letter', studyId: 'purity', studyChapterId: 'purity-ch2', key: 'letter:purity-ch2:3' });
      await vi.waitFor(() => expect(o.el).toBeNull(), { timeout: 5000 });
    });

    it('never reads the reader’s own writing from an address, and leaves such an address alone', () => {
      const nav = vi.fn();
      const { win, replaced } = fakeWin('?p=journal%3Aabc%3A0', {});
      expect(openSharedPassage(win, nav)).toBeNull();
      expect(replaced).toEqual([]);
      expect(nav).not.toHaveBeenCalled();
    });
  });

  /* n6-15: the installed app opens a shared link itself. At a cold start the APK
     boots index.html?p=<key> (openSharedPassage above); when the app is already
     open it asks the running page through window.__votOpenSharedPassage(key). */
  describe('installSharedPassageHook (the APK, app already open)', () => {
    it('opens a key handed in by the app, and says it took it', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const nav = vi.fn();
      const { win, replaced } = fakeWin('', { __loadBibleCorpus: () => Promise.resolve() });
      installSharedPassageHook(win, nav);
      expect(typeof win.__votOpenSharedPassage).toBe('function');
      expect(win.__votOpenSharedPassage('bible:john:3:16')).toBe(true);
      expect(replaced).toEqual([]);                  // nothing on the address to take off
      await flush();
      expect(nav).toHaveBeenCalledTimes(1);
      expect(nav.mock.calls[0][0]).toMatchObject({ type: 'bible', bookId: 'john', chapter: 3, verse: 16 });
      expect(nav.mock.calls[0][1]).toMatchObject({ silent: true });
    });

    it('refuses what is not a public passage key (true only when it opens something)', async () => {
      const nav = vi.fn();
      const { win } = fakeWin('', { __loadBibleCorpus: () => Promise.resolve(), __loadVotCorpus: () => Promise.resolve() });
      installSharedPassageHook(win, nav);
      expect(win.__votOpenSharedPassage('journal:abc:1')).toBe(false);
      expect(win.__votOpenSharedPassage(42)).toBe(false);
      expect(win.__votOpenSharedPassage("bible:john:3:16');x(")).toBe(false);
      await flush();
      expect(nav).not.toHaveBeenCalled();
    });
  });
  /* W41 (sweep 2026-10-13): on a slow start HydrationGate lets App in before every
     store has loaded and remounts it as the late ones land, putting the reader back where
     the saved record says. The first mount took ?p= off the address and opened it, so the
     link was lost with that mount. Now the key stays parked until a FINAL mount (every
     store loaded at its first render, so nothing replaces it) has made the jump. */
  describe('openSharedPassage — W41: the key outlives every mount that is replaced', () => {
    afterEach(() => { vi.mocked(appWillBeReplaced).mockReset(); vi.mocked(appWillBeReplaced).mockReturnValue(false); });

    it('a replaced mount opens it, every later mount opens it again, a final mount settles it', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const nav1 = vi.fn();
      const a = fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => Promise.resolve() });
      expect(openSharedPassage(a.win, nav1, false)).toBe('bible:john:3:16');
      expect(a.replaced).toHaveLength(1);                 // a reload must not replay it
      await flush();
      expect(nav1).toHaveBeenCalledTimes(1);              // the stores may never load: it opens now
      const nav2 = vi.fn();                                // vot-state landed, another store has not
      expect(openSharedPassage(fakeWin('', { __loadBibleCorpus: () => Promise.resolve() }).win, nav2, false)).toBe('bible:john:3:16');
      await flush();
      expect(nav2).toHaveBeenCalledTimes(1);
      const nav3 = vi.fn();                                // the last store landed: the final mount
      expect(openSharedPassage(fakeWin('', { __loadBibleCorpus: () => Promise.resolve() }).win, nav3, true)).toBe('bible:john:3:16');
      await flush();
      expect(nav3).toHaveBeenCalledTimes(1);
      expect(nav3.mock.calls[0][0]).toMatchObject({ type: 'bible', bookId: 'john', chapter: 3, verse: 16 });
      expect(openSharedPassage(fakeWin('', {}).win, vi.fn(), true)).toBeNull(); // settled: nothing left to replay
    });

    it('a final mount on a normal boot opens it once and leaves nothing parked', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const nav = vi.fn();
      openSharedPassage(fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => Promise.resolve() }).win, nav, true);
      await flush();
      expect(nav).toHaveBeenCalledTimes(1);
      expect(openSharedPassage(fakeWin('', {}).win, vi.fn(), true)).toBeNull();
    });

    it('the APK hand-off to a mount that is then replaced is parked for the next one', async () => {
      /** @type {any} */ (globalThis).BOOKS = JOHN;
      const { win } = fakeWin('', { __loadBibleCorpus: () => Promise.resolve() });
      installSharedPassageHook(win, vi.fn(), false);
      expect(win.__votOpenSharedPassage('bible:john:3:16')).toBe(true);
      await flush();
      const nav2 = vi.fn();
      expect(openSharedPassage(fakeWin('', { __loadBibleCorpus: () => Promise.resolve() }).win, nav2, true)).toBe('bible:john:3:16');
      await flush();
      expect(nav2).toHaveBeenCalledTimes(1);
    });
  });
});

describe('a playlist, a plan, a page of the app', () => {
  function fakeWin(search, open) {
    return {
      location: { search, href: 'https://votreader.github.io/app/' + search },
      history: { state: { s: 1 }, replaceState: vi.fn() },
      setTimeout: (fn) => setTimeout(fn, 1),
      __openSongs: open,
    };
  }
  afterEach(() => { vi.useRealTimers(); });

  describe('songsFrameOfKey', () => {
    it('reads sets, makers, volumes and their chips; refuses anything else', () => {
      expect(songsFrameOfKey('words')).toEqual({ k: 'list', v: 'set:words' });
      expect(songsFrameOfKey('maker:Sariah & Eliana')).toEqual({ k: 'list', v: 'set:maker:Sariah & Eliana' });
      expect(songsFrameOfKey('col:wtlb1')).toEqual({ k: 'list', v: 'col:wtlb1' });
      expect(songsFrameOfKey('col:wtlb1:about')).toEqual({ k: 'list', v: 'col:wtlb1', sp: 'about' });
      for (const bad of ['', 'col:wtlb1:bogus', 'col:WT LB', 'col:a:words:x', 'Words!', 'x'.repeat(121), 7, null]) expect(songsFrameOfKey(bad)).toBeNull();
    });
  });

  describe('?songs=', () => {
    it('opens Songs on the playlist over the hub, and takes the parameter out of the address', () => {
      const open = vi.fn();
      const win = fakeWin('?songs=col%3Awtlb1%3Awords&x=1', open);
      expect(openSharedSongs(win)).toBe('col:wtlb1:words');
      expect(open).toHaveBeenCalledWith([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1', sp: 'words' }], '');
      expect(win.history.replaceState).toHaveBeenCalledWith({ s: 1 }, '', '/app/');
    });

    it('&song= opens that song\'s page over the list it is in (an app from before 12-23 opens the list alone)', () => {
      const open = vi.fn();
      const win = fakeWin('?songs=col:wtlb1&song=27009c0316ce&fbclid=x', open);
      openSharedSongs(win);
      expect(open).toHaveBeenCalledWith([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }, { k: 'song', v: '27009c0316ce' }], '');
      expect(win.history.replaceState).toHaveBeenCalledWith({ s: 1 }, '', '/app/');
      openSharedSongs(fakeWin('?songs=col:wtlb1&song=%3Cscript', open));
      expect(open).toHaveBeenLastCalledWith([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }], '');
    });

    it('waits for the songs screen\'s opener when the routes have not drawn yet', async () => {
      const win = fakeWin('?songs=words', undefined);
      openSharedSongs(win);
      const open = vi.fn();
      win.__openSongs = open;
      await vi.waitFor(() => { expect(open).toHaveBeenCalledWith([{ k: 'hub' }, { k: 'list', v: 'set:words' }], ''); });
    });

    it('under the opening page: it goes once the songs are open; a link cut short says so and opens Songs on a tap', async () => {
      const cover = () => { const o = { kind: 'songs', after: [], el: document.createElement('div'), say: (t, b, fn) => { const d = document.createElement('div'); d.append(t); const btn = document.createElement('button'); btn.textContent = b; btn.onclick = fn; d.append(btn); o.el.replaceChildren(d); }, close: () => { o.el = null; o.after.splice(0).forEach((f) => f()); } }; return o; };
      for (const q of ['?songs=words', '?songs=bad%20key!']) {
        const o = cover(); const open = vi.fn();
        const win = { ...fakeWin(q, open), document, __votOpening: o, requestAnimationFrame: (f) => setTimeout(f, 0) };
        openSharedSongs(win);
        if (q.includes('bad')) {
          expect(open).not.toHaveBeenCalled();
          expect(o.el.textContent).toMatch(/couldn’t find/i);
          o.el.querySelector('button').click();
          expect(open).toHaveBeenCalledWith([{ k: 'hub' }], '');
        }
        await vi.waitFor(() => { expect(o.el).toBeNull(); });
        expect(win.history.replaceState).toHaveBeenCalledTimes(1);
        expect(win.history.replaceState).toHaveBeenCalledWith({ s: 1 }, '', undefined);   // the address stays, marked as opened
      }
    });
  });

  describe('?garden= and ?plan=', () => {
    it('each opens by its own door, once, and leaves the address plain', () => {
      const win = { ...fakeWin('?garden=9&fbclid=x'), requestAnimationFrame: (f) => f(), __openGarden: vi.fn(() => true), __openPlan: vi.fn(() => true) };
      openSharedPlace(win);
      expect(win.__openGarden).toHaveBeenCalledWith('9');
      expect(win.history.replaceState).toHaveBeenCalledWith({ s: 1 }, '', '/app/');
      win.location.search = '?plan=volumes:20m';
      openSharedPlace(win);
      expect(win.__openPlan).toHaveBeenCalledWith('volumes:20m');
      expect(win.__openGarden).toHaveBeenCalledTimes(1);
      win.location.search = '?songs=words';
      openSharedPlace(win);
      expect(win.history.replaceState).toHaveBeenCalledTimes(2);
    });

    it('?page= opens the app’s other pages by their own door', () => {
      const doors = { requestAnimationFrame: (/** @type {any} */ f) => f(), __openPage: vi.fn(() => true), __openGarden: vi.fn(() => true) };
      for (const ask of ['?page=settings', '?page=john', '?p=letter:the-wide-path:0&page=the-wide-path']) openSharedPlace({ ...fakeWin(ask), ...doors });
      expect(doors.__openPage.mock.calls, 'a passage’s page is use-shared-passage-link’s').toEqual([['settings'], ['john']]);
      expect(doors.__openGarden).not.toHaveBeenCalled();
    });

    it('a name no page has is said, however it is written', () => {
      for (const name of ['no-such-page', '%E2%80%99', 'Do_This%2C']) {
        const say = vi.fn();
        openSharedPlace({ ...fakeWin('?page=' + name), __openPage: () => false, __votOpening: { el: {}, kind: 'page', after: [], say, close: vi.fn() } });
        expect(say.mock.calls[0].slice(0, 2), name).toEqual([expect.stringMatching(/couldn’t find/i), expect.any(String)]);
      }
    });
  });

  describe('?songs= — junk addresses and giving up', () => {
    it('gives up quietly when the opener never arrives', () => {
      /** @type {any[]} */
      const queued = [];
      const win = fakeWin('?songs=words', undefined);
      win.setTimeout = (/** @type {any} */ fn) => { queued.push(fn); return queued.length; };
      expect(openSharedSongs(win)).toBe('words');
      while (queued.length) queued.shift()();
      expect(win.__openSongs).toBeUndefined();
    });
  });
});

describe('the page in the address', () => {
  const JOHN = { screen: 'bible-ch', bookId: 'john', chapterNum: 3 }, SETTINGS = { screen: 'settings' }, JOURNAL = { screen: 'journal-home' }, HOME = { screen: 'home' };
  const real = location.pathname;
  const at = () => location.pathname.slice(4) + location.search + location.hash;
  let up, browser, win, tops;

  /** The window as the hook reads it: this one, with an address it can be sent to and the places its passages stand at. */
  function page(address, state = null) {
    history.replaceState(state, '', '/app' + address);
    const loc = { get pathname() { return location.pathname; }, get search() { return location.search; }, get hash() { return location.hash; }, get href() { return location.href; }, hostname: 'votreader.github.io', replace: vi.fn() };
    win = {
      location: loc, history, document, navigator: { serviceWorker: null }, __votAsk: '', __votPage: '', __votHush: false,
      matchMedia: () => ({ matches: browser }), setTimeout: (f, ms) => setTimeout(f, ms),
      addEventListener: (t, f, o) => window.addEventListener(t, f, o), removeEventListener: (t, f, o) => window.removeEventListener(t, f, o),
    };
    return win;
  }
  /** The page over the app, until `up()`. */
  function covered(kind) { const after = []; win.__votOpening = { el: {}, kind, after }; up = () => { win.__votOpening.el = null; for (const f of after.splice(0)) f(); }; }
  /** John 3 as it is drawn: a verse every 100 px, 300 px of screen, scrolled to `y`. */
  function drawn(base = 'bible:john:3', n = 30) {
    document.body.innerHTML = '<div id="root"><div class="pager-page is-active"><div class="screen-scroll">' + Array.from({ length: n }, (_, i) => '<p data-hl-key="' + base + ':' + (i + 1) + '"></p>').join('') + '</div></div></div>';
    const box = document.querySelector('.screen-scroll');
    box.getBoundingClientRect = () => ({ top: 0, bottom: 300, height: 300 });
    tops = { y: 0 };
    box.querySelectorAll('p').forEach((p, i) => { p.getBoundingClientRect = () => ({ top: i * 100 - tops.y, bottom: i * 100 + 100 - tops.y, height: 100 }); });
  }
  const scrollTo = (y) => { tops.y = y; document.querySelector('.screen-scroll').dispatchEvent(new Event('scroll')); };
  const blur = () => window.dispatchEvent(new Event('blur'));
  const mount = (nav) => renderHook(({ n }) => usePageAddress(n, win), { initialProps: { n: nav } });

  beforeEach(() => { vi.useFakeTimers(); PlatformBridge.isAndroid = false; browser = true; document.body.innerHTML = ''; delete globalThis.appWillBeReplaced; });
  afterEach(() => { vi.useRealTimers(); PlatformBridge.isAndroid = false; delete globalThis.appWillBeReplaced; history.replaceState(null, '', real); document.body.innerHTML = ''; });

  describe('the address is the page’s', () => {
    it('each page he comes to puts its name in its own entry; Home has none', () => {
      page('/', { n: 1 });
      const { rerender } = mount(JOHN);
      expect([at(), history.state]).toEqual(['/john-3', { n: 1 }]);
      history.pushState({ n: 2 }, ''); rerender({ n: SETTINGS });
      expect([at(), history.state]).toEqual(['/settings', { n: 2 }]);
      history.pushState({ n: 3 }, ''); rerender({ n: HOME });
      expect(at()).toBe('/');
      history.pushState({ n: 4 }, ''); rerender({ n: { screen: 'audio-library-songs', audioColKey: 'songs:' + JSON.stringify([{ k: 'hub' }, { k: 'list', v: 'set:words' }]) } });
      expect(at()).toBe('/songs?songs=words');
    });
    it('after a Back it is said again, with the place that stands there', () => {
      page('/', { n: 1 });
      drawn();
      mount(JOHN);
      history.replaceState({ n: 1 }, '', '/app/john-3#16');
      window.dispatchEvent(new PopStateEvent('popstate', { state: { n: 1 } })); vi.advanceTimersByTime(200);
      expect(at()).toBe('/john-3#16');
      history.replaceState({ n: 1 }, '', '/app/settings');
      window.dispatchEvent(new PopStateEvent('popstate', { state: { n: 1 } })); vi.advanceTimersByTime(200);
      expect(at()).toBe('/john-3');
    });
    it('not in the phone app, nor where nothing would answer to a name, nor while an App stands that will be replaced', () => {
      PlatformBridge.isAndroid = true; page('/', { n: 1 }); mount(JOHN); expect(at()).toBe('/');
      PlatformBridge.isAndroid = false; page('/', { n: 1 }); win.location.hostname = '127.0.0.1'; mount(JOHN); expect(at()).toBe('/');
      globalThis.appWillBeReplaced = () => true; page('/', { n: 1 }); mount(JOHN); expect(at()).toBe('/');
      globalThis.appWillBeReplaced = () => false; page('/', { n: 1 }); win.location.hostname = '127.0.0.1'; win.navigator.serviceWorker = { controller: {} }; mount(JOHN);
      expect(at(), 'a local server with the app’s worker').toBe('/john-3');
    });
  });

  describe('where he is on it', () => {
    it('is written when he turns to the browser, and nothing at the page’s top', () => {
      page('/', { n: 1 }); drawn(); mount(JOHN);
      scrollTo(1550); vi.advanceTimersByTime(1000);
      expect(at(), 'reading on writes nothing: the browser lists every address').toBe('/john-3');
      blur(); expect(at()).toBe('/john-3#17');
      scrollTo(0); blur(); expect(at()).toBe('/john-3');
    });
    it('goes once the passage has left the screen, not before', () => {
      page('/', { n: 1 }); drawn(); mount(JOHN);
      scrollTo(1550); blur();
      scrollTo(1600); vi.advanceTimersByTime(1000); expect(at()).toBe('/john-3#17');
      scrollTo(2300); vi.advanceTimersByTime(300); expect(at()).toBe('/john-3#17');
      vi.advanceTimersByTime(700); expect(at()).toBe('/john-3');
    });
  });

  describe('opened by its address', () => {
    it('a page for reading is asked for as a link to it does: its passage, or the page as a whole', () => {
      for (const [ask, want, kind] of [['?page=john-3#16', '?p=bible:john:3:16', 'p'], ['?page=john-3', '?p=bible:john:3:1&page=john-3', 'p'], ['?page=garden-9', '?garden=9', 'garden'],
        ['?page=The_Wide_Path#3', '?p=letter:the-wide-path:3', 'p']]) {
        page('/x'); win.__votAsk = ask; covered('page');
        const { unmount } = mount(HOME);
        expect([win.__votAsk, win.__votOpening.kind], ask).toEqual([want, kind]);
        unmount();
      }
    });
    it('while it opens the address stays; then it is the page’s, with the passage asked for, and the ask is done', () => {
      page('/john-3#16'); win.__votAsk = '?page=john-3#16'; covered('page');
      const { rerender } = mount(HOME);
      rerender({ n: JOHN });
      expect([at(), history.state]).toEqual(['/john-3#16', null]);
      up();
      expect([at(), history.state, win.__votAsk]).toEqual(['/john-3#16', { n: 0 }, '']);
    });
    it('a link that carried words keeps them in the address until he has read past them, or gone on', () => {
      const link = '/john-3?p=bible:john:3:16&r=4-abc-k3f';
      page(link); covered('p'); drawn(); tops.y = 1400;
      const { rerender } = mount(JOHN); up();
      expect(at()).toBe(link);
      blur(); expect(at(), 'they are on the screen').toBe(link);
      scrollTo(2550); blur(); expect(at()).toBe('/john-3#27');
      history.replaceState({ n: 0 }, '', '/app' + link);
      history.pushState({ n: 1 }, ''); rerender({ n: SETTINGS });
      expect(at()).toBe(link);   // (use-history-sync.js takes the ask off with the entry it makes)
    });
  });

  describe('a page loaded again is the page its address names', () => {
    it('the app came back to another, his last in any window: that page is asked for, at its place', () => {
      page('/john-3#16', { n: 4 }); win.__votPage = 'john-3#16';
      mount(JOURNAL);
      expect(win.location.replace).toHaveBeenCalledWith('/app/?page=john-3#16');
      expect(at(), 'nothing is written meanwhile').toBe('/john-3#16');
    });
    it('the same page: it stays, with its place', () => {
      page('/john-3#16', { n: 4 }); win.__votPage = 'john-3#16'; drawn();
      const { rerender } = mount(JOHN);
      expect([at(), win.location.replace.mock.calls.length]).toEqual(['/john-3#16', 0]);
      history.pushState({ n: 5 }, ''); rerender({ n: JOURNAL });
      expect([at(), win.location.replace.mock.calls.length], 'it is said once').toEqual(['/journal', 0]);
    });
  });

  /* Chrome clears a nearly full phone. The start after it finds an empty library, puts the newest copy back by itself and loads again (data-safety.js). */
  describe('a start the browser has just emptied', () => {
    const emptied = () => { let say; const judged = new Promise((r) => { say = r; }); win.DataSafety = { freshDatabase: () => true, whenJudged: () => judged }; return async (v) => { say(v); await judged; await Promise.resolve(); }; };
    it('the page his address names is not asked for while his library is being put back, and its address stays for the reload', async () => {
      page('/john-3#16', { n: 4 }); win.__votPage = 'john-3#16'; const judge = emptied();
      mount(HOME); blur();
      await judge('restored');
      expect([at(), win.location.replace.mock.calls.length]).toEqual(['/john-3#16', 0]);
    });
  });
});

describe("what a link's end is called", () => {
  let _prev;

  beforeEach(() => {
    _prev = {
      label: window._bookmarkSourceLabel,
      findEntryContext: window.findEntryContext,
      JournalStore: window.JournalStore,
      JournalHelpers: window.JournalHelpers,
    };
    window._bookmarkSourceLabel = _bookmarkSourceLabel;
    window.findEntryContext = () => ({ title: 'The Wide Path' });
    window.JournalStore = { get: (id) => (id ? { id } : null) };
    window.JournalHelpers = { entryDisplayTitle: () => 'My Memo' };
  });

  afterEach(() => {
    window._bookmarkSourceLabel = _prev.label;
    window.findEntryContext = _prev.findEntryContext;
    window.JournalStore = _prev.JournalStore;
    window.JournalHelpers = _prev.JournalHelpers;
    // Clean any bridges a test left on window.
    delete window.__openLinkPickerForTarget;
    delete window.__openLinkSidebar;
  });

  const setup = () => renderHook(() => useLinkPickerOrchestration());

  describe('openLinkPicker — label resolution', () => {
    it('bible key → "Title chap:verse"', () => {
      const { result } = setup();
      act(() => result.current.openLinkPicker('bible:genesis:1:1'));
      expect(result.current.linkPickerSource).toMatchObject({ key: 'bible:genesis:1:1', label: 'Genesis 1:1' });
      act(() => result.current.openLinkPicker('bible:psalms:119:25'));
      expect(result.current.linkPickerSource.label).toBe('Psalm 119:25');   // "Psalms 119:25" stood in the sheet
    });

    it('a study note is named by its verse or its chapter, as the other lists name it, never by its key', () => {
      const { result } = setup();
      act(() => result.current.openLinkPicker({ hlKey: 'study:matthew-16:18-s0', start: 5, end: 13, text: 'The word' }));
      expect(result.current.linkPickerSource).toMatchObject({ key: 'study:matthew-16:18-s0', label: 'Matthew 16:18 (study note)' });
      act(() => result.current.closeLinkPicker());
      act(() => result.current.openLinkPicker('study:matthew-16:panel-s0'));
      expect(result.current.linkPickerSource.label).toBe('Matthew 16 (study notes)');
    });
  });

  describe('openLinkPicker — label fallbacks', () => {
    it('a letter that is not there is named by its id, in words', () => {
      window.findEntryContext = () => null;
      const { result } = setup();
      act(() => result.current.openLinkPicker('letter:not-here:0'));
      expect(result.current.linkPickerSource.label).toBe('Not Here');
    });
  });
});

describe('tapped before the texts are there', () => {
  function makeParams(over) {
    return {
      closeLinkSidebar: vi.fn(), pushFromLetter: vi.fn(),
      screen: 'home', bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null,
      setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(), setLetterId: vi.fn(), setStudyId: vi.fn(),
      setStudyChapterId: vi.fn(), setSurpriseAnchor: vi.fn(), setJournalEntryId: vi.fn(),
      ...over,
    };
  }
  const toast = () => document.getElementById(WAIT_TOAST_ID);
  const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

  beforeEach(() => {
    _resetToasts();
    /** @type {any} */ (globalThis).findEntryContext = (id, kind) => (/** @type {any} */ (globalThis).__testFec ? /** @type {any} */ (globalThis).__testFec(id, kind) : null);
    window.navHandoff = navHandoff;
    navHandoff._resetForTests();
  });
  afterEach(() => {
    navHandoff._resetForTests();
    delete window.__loadVotCorpus;
    delete window.loadBibleStudies;
    delete window.__studyPlace;
    delete (/** @type {any} */ (globalThis).__testFec); delete (/** @type {any} */ (globalThis).findEntryContext);
  });

  describe('useNavigateToLink — a letter link before the letters load (s03.2)', () => {
    it('says it is loading, then finishes the jump on the entry’s screen', async () => {
      let land;
      window.__loadVotCorpus = vi.fn(() => new Promise((res) => { land = res; }));
      const p = makeParams();
      const { result } = renderHook(() => useNavigateToLink(p));
      act(() => { result.current.navigateToLink({ type: 'letter', letterId: 'v3-l17', key: 'letter:v3-l17', screen: null }); });
      expect(toast().textContent).toMatch(/loading/i);
      expect(p.setScreen).not.toHaveBeenCalled();
      /** @type {any} */ (globalThis).__testFec = (id, kind) => (id === 'v3-l17' && kind === 'letter' ? { screen: 'vot-three-letter', id } : null);
      land();
      await flush();
      expect(p.setScreen).toHaveBeenCalledWith('vot-three-letter');
      expect(p.setLetterId).toHaveBeenCalledWith('v3-l17');
      expect(p.closeLinkSidebar).toHaveBeenCalledTimes(1);
      expect(toast().classList.contains('show')).toBe(false);
    });

    it('a link to Part Two\'s Introduction opens the entry by its own id, not the key\'s (words-3)', async () => {
      window.__loadVotCorpus = vi.fn(() => Promise.resolve());
      const p = makeParams();
      const { result } = renderHook(() => useNavigateToLink(p));
      act(() => { result.current.navigateToLink({ type: 'wtlb', entryId: 'wtlb2-introduction', key: 'wtlb:wtlb2-introduction:0', screen: null }); });
      /** @type {any} */ (globalThis).__testFec = (id) => (id === 'wtlb2-introduction' ? { screen: 'wtlb-two-entry', id: 'introduction' } : null);
      await flush();
      expect(p.setScreen).toHaveBeenCalledWith('wtlb-two-entry');
      expect(p.setLetterId).toHaveBeenCalledWith('introduction');
    });

    it('drops the jump when the reader moved while the letters loaded', async () => {
      let land;
      window.__loadVotCorpus = vi.fn(() => new Promise((res) => { land = res; }));
      /** @type {any} */ (globalThis).__testFec = () => ({ screen: 'vot-three-letter' });
      const { result, rerender } = renderHook((p) => useNavigateToLink(p), { initialProps: makeParams() });
      act(() => { result.current.navigateToLink({ type: 'letter', letterId: 'x', screen: null }); });
      const moved = makeParams({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
      rerender(moved);
      land();
      await flush();
      expect(moved.setScreen).not.toHaveBeenCalled();
      expect(toast().classList.contains('show')).toBe(false);
    });

    it('a mark in a Bible study waits for the studies, and opens its chapter where the words stand now (r10)', async () => {
      window.__loadVotCorpus = vi.fn(() => Promise.resolve());
      window.loadBibleStudies = vi.fn(() => {
        /** @type {any} */ (globalThis).__testFec = () => ({ kind: 'study-letter', screen: 'bible-study-chapter', studyId: 'lamb', studyChapterId: 'lamb-ch4' });
        window.__studyPlace = (/** @type {any} */ e) => ({ ...e, key: 'letter:lamb-ch3:20', letterId: 'lamb-ch3', studyChapterId: 'lamb-ch3' });
        return Promise.resolve(true);
      });
      const p = makeParams();
      const { result } = renderHook(() => useNavigateToLink(p));
      act(() => { result.current.navigateToLink({ type: 'letter', letterId: 'lamb-ch4', key: 'letter:lamb-ch4:2', screen: null }); });
      await flush(); await flush();
      expect(p.setScreen).toHaveBeenCalledWith('bible-study-chapter');
      expect(p.setStudyId).toHaveBeenLastCalledWith('lamb');
      expect(p.setStudyChapterId).toHaveBeenLastCalledWith('lamb-ch3');
      expect(navHandoff.peek('pendingScrollHlKey')).toBe('letter:lamb-ch3:20');
    });

    it('says so when the studies cannot load, and never that the place is gone', async () => {
      window.__loadVotCorpus = vi.fn(() => Promise.resolve());
      window.loadBibleStudies = vi.fn(() => Promise.resolve(false));
      const { result } = renderHook(() => useNavigateToLink(makeParams()));
      act(() => { result.current.navigateToLink({ type: 'letter', letterId: 'lamb-ch4', key: 'letter:lamb-ch4:2', screen: null }); });
      await flush(); await flush();
      expect(toast().textContent).toMatch(/couldn’t load/i);
    });

    it('a mark or a bookmark on a letter that left the app says so, and the reader stays where he is (matthew-15)', async () => {
      window.__loadVotCorpus = vi.fn(() => Promise.resolve());
      const p = makeParams();
      const { result } = renderHook(() => useNavigateToLink(p));
      act(() => { result.current.navigateToLink(_bookmarkSourceEndpoint('letter:woe-to-dallas:3')); });
      await flush();
      expect(toast().textContent).toMatch(/no longer/i);
      expect(p.setScreen).not.toHaveBeenCalled();
    });

    it('so does a link to it, though a link keeps the screen its end had: it went Home without a word', async () => {
      window.__loadVotCorpus = vi.fn(() => Promise.resolve());
      const p = makeParams({ screen: 'bible-ch', bookId: 'romans', chapterNum: 8 });
      const { result } = renderHook(() => useNavigateToLink(p));
      act(() => { result.current.navigateToLink({ type: 'letter', letterId: 'left-the-app', key: 'letter:left-the-app:3', screen: 'left-the-app-letter' }); });
      await flush();
      expect(toast().textContent).toMatch(/no longer/i);
      expect(p.setScreen).not.toHaveBeenCalled();
      expect(p.pushFromLetter).not.toHaveBeenCalled();
    });
  });
});
