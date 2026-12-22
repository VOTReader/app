/* Search holds still (2026-12-22): a page that says "nothing" waits for the typing to rest, and a meaning model that
   comes late adds under the list instead of swapping it. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { SearchScreen } from './SearchScreen.jsx';
import { srchSortCanonical, SRCH_CANONICAL_BOOK_INDEX } from '../../utils/search.js';

const noop = () => {};
const baseProps = () => ({
  query: '', onQueryChange: noop, settings: {}, onSettingsChange: noop,
  onSelect: noop, onBack: noop, searchScope: null, searchContext: null,
  onToggleScope: noop, onCommand: noop,
});

beforeEach(() => {
  vi.useFakeTimers();
  /** @type {any} */ (globalThis).ScreenLayout = ({ navChildren, children }) => <div>{navChildren}{children}</div>;
  /** @type {any} */ (globalThis).SrchCard = ({ entry, why }) => <div className="stub-card">{(entry.doc && (entry.doc.title || entry.doc.ref)) + (why ? ' [' + why + ']' : '')}</div>;
  /** @type {any} */ (globalThis).SrchGroup = () => null;
  /** @type {any} */ (globalThis).SRCH_GROUP_META = {};
  /** @type {any} */ (globalThis).SRCH_KIND_LABEL = {};
  /** @type {any} */ (globalThis).srchGroupKey = (doc) => doc.g || 'g';
  /** @type {any} */ (globalThis).srchSortCanonical = srchSortCanonical;
  /** @type {any} */ (globalThis).SRCH_CANONICAL_BOOK_INDEX = SRCH_CANONICAL_BOOK_INDEX;
  /** @type {any} */ (globalThis).ConfirmStrip = ConfirmStrip;
  /** @type {any} */ (globalThis).SRCH_QUICK_PICKS = [];
  /** @type {any} */ (window).VotSearchMini = {
    getState: () => ({ ready: true }),
    init: () => Promise.resolve(),
    suggest: () => [],
    fuzzyBookSuggest: () => null,
    snippet: (/** @type {string} */ t) => t.slice(0, 180),
    highlightSpans: (/** @type {string} */ t) => [{ text: t, hit: false }],
    search: () => Promise.resolve({ parsed: { kind: 'text' }, results: [], parsedTerms: [] }),
  };
  /** @type {any} */ (window).VotSearchData = { BOOK_DISPLAY: {}, SYNONYM_MAP: {}, STOP_WORDS_TRIMMED: ['the', 'of', 'what', 'does', 'say', 'about'] };
  /** @type {any} */ (window).getRecentSearches = () => [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete /** @type {any} */ (window).VotSearchMini;
  delete /** @type {any} */ (window).VotSearchData;
  delete /** @type {any} */ (window).getRecentSearches;
});

const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); }); };
const typeAndWait = async (/** @type {any} */ props, /** @type {string} */ q) => {
  const r = render(<SearchScreen {...props} />);
  r.rerender(<SearchScreen {...props} query={q} />);
  act(() => { vi.advanceTimersByTime(200); });
  await flush();
  return r;
};

/** Results across two collections, so a Best Matches row stands over the groups. */
const spread = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => ({
  score: n - i, doc: { kind: 'verse', ref: 'Joshua 15:' + (i + 1), bookId: 'joshua', g: i % 2 ? 'bible' : 'v2', text: 'Jezreel, Jokdeam, Zanoah ' + i },
}));

const doc = (/** @type {string} */ ref, /** @type {string} */ g) => ({ score: 1, doc: { kind: 'verse', ref, g, text: ref } });
const shownRefs = (/** @type {any} */ r) => [...r.container.querySelectorAll('.stub-card')].map((c) => c.textContent);

describe('the page while typing', () => {
  it('a start the engine has texts for shows them, however few letters it has', async () => {
    /** @type {any} */ (window).VotSearchMini.search = vi.fn(() => Promise.resolve({ parsed: { kind: 'text' }, parsedTerms: ['tim'], results: spread(40), confidence: 'none' }));
    const r = await typeAndWait(baseProps(), 'tim');
    expect(shownRefs(r).length).toBe(5);
    expect(r.container.textContent).not.toMatch(/Nothing/);
  });

  it('nothing found is said only once the typing rests, and the next key takes it back', async () => {
    const found = { parsed: { kind: 'text' }, parsedTerms: ['feast'], results: spread(40) };
    /** @type {any} */ (window).VotSearchMini.search = vi.fn((q) => Promise.resolve(q === 'fe' ? { parsed: { kind: 'text' }, parsedTerms: ['fe'], results: [] } : found));
    const r = await typeAndWait(baseProps(), 'fe');
    expect(r.container.querySelector('.search-no-results')).toBeNull();
    r.rerender(<SearchScreen {...baseProps()} query="feast" />);
    act(() => { vi.advanceTimersByTime(900); }); await flush();
    expect(shownRefs(r).length).toBe(5);
    r.rerender(<SearchScreen {...baseProps()} query="fe" />);
    act(() => { vi.advanceTimersByTime(200); }); await flush();
    expect(shownRefs(r).length).toBe(5);
    act(() => { vi.advanceTimersByTime(700); }); await flush();
    expect(r.container.querySelector('.search-no-results')).not.toBeNull();
  });
});

describe('a meaning model that comes late', () => {
  it('leaves the shown list in its order and adds its own texts under it', async () => {
    /** @type {(ok: boolean) => void} */ let ready = () => {};
    const words = ['A 1', 'B 1', 'C 1', 'D 1', 'E 1', 'F 1', 'G 1'].map((x, i) => doc(x, i % 2 ? 'bible' : 'v2'));
    const E = /** @type {any} */ (window).VotSearchMini;
    E.whenMeaningReady = () => new Promise((res) => { ready = res; });
    let asked = 0;
    E.search = vi.fn(() => Promise.resolve(asked++ ? { parsed: { kind: 'text' }, parsedTerms: ['why'], results: [doc('Z 9', 'bible'), ...words] }
      : { parsed: { kind: 'text' }, parsedTerms: ['why'], results: words, meaningLater: true }));
    const r = await typeAndWait(baseProps(), 'why bad things');
    const before = shownRefs(r);
    expect(before).toEqual(['A 1', 'B 1', 'C 1', 'D 1', 'E 1']);
    await act(async () => { ready(true); }); await flush();
    expect(shownRefs(r)).toEqual([...before, 'Z 9']);
    expect(r.container.textContent).toContain('More, by meaning');
  });
});
