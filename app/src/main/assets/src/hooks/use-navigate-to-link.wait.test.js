/* useNavigateToLink — a letter link tapped before the letters load (s03.2, n141). It said nothing and did nothing;
   a re-tap worked. It now says it is loading, and once the letters land it finds the entry's screen and finishes the
   jump, unless the reader moved meanwhile. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useNavigateToLink } from './use-navigate-to-link.js';
import { _bookmarkSourceEndpoint } from '../utils/bookmark-source.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { _resetToasts } from '../utils/toast.js';
import { WAIT_TOAST_ID } from '../utils/wait-notice.js';

vi.mock('../data/scripture-resolution.js', async (importOriginal) => {
  const real = /** @type {any} */ (await importOriginal());
  return { ...real, findEntryContext: (id, kind) => (/** @type {any} */ (globalThis).__testFec ? /** @type {any} */ (globalThis).__testFec(id, kind) : null) };
});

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
  window.navHandoff = navHandoff;
  navHandoff._resetForTests();
});
afterEach(() => {
  navHandoff._resetForTests();
  delete window.__loadVotCorpus;
  delete window.loadBibleStudies;
  delete window.__studyPlace;
  delete (/** @type {any} */ (globalThis).__testFec);
});

describe('useNavigateToLink — a letter link before the letters load (s03.2)', () => {
  it('says it is loading, then finishes the jump on the entry’s screen', async () => {
    let land;
    window.__loadVotCorpus = vi.fn(() => new Promise((res) => { land = res; }));
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'letter', letterId: 'v3-l17', key: 'letter:v3-l17', screen: null }); });
    expect(toast().textContent).toBe('Loading the letters…');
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
    expect(toast().textContent).toContain('Couldn’t load the letters');
  });

  it('a mark or a bookmark on a letter that left the app says so, and the reader stays where he is (matthew-15)', async () => {
    window.__loadVotCorpus = vi.fn(() => Promise.resolve());
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink(_bookmarkSourceEndpoint('letter:woe-to-dallas:3')); });
    await flush();
    expect(toast().textContent).toBe('That place is no longer in the app.');
    expect(p.setScreen).not.toHaveBeenCalled();
  });

  it('so does a link to it, though a link keeps the screen its end had: it went Home without a word', async () => {
    window.__loadVotCorpus = vi.fn(() => Promise.resolve());
    const p = makeParams({ screen: 'bible-ch', bookId: 'romans', chapterNum: 8 });
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'letter', letterId: 'left-the-app', key: 'letter:left-the-app:3', screen: 'left-the-app-letter' }); });
    await flush();
    expect(toast().textContent).toBe('That place is no longer in the app.');
    expect(p.setScreen).not.toHaveBeenCalled();
    expect(p.pushFromLetter).not.toHaveBeenCalled();
  });

  it('says so when the letters cannot load', async () => {
    window.__loadVotCorpus = vi.fn(() => Promise.reject(new Error('offline')));
    const p = makeParams();
    const { result } = renderHook(() => useNavigateToLink(p));
    act(() => { result.current.navigateToLink({ type: 'wtlb', letterId: 'w1', screen: null }); });
    await flush();
    expect(toast().textContent).toContain('Couldn’t load the letters');
    expect(p.setScreen).not.toHaveBeenCalled();
  });
});
