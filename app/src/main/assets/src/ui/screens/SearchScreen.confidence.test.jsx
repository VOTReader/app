/* search W6 (P11): the page says how sure the search is. result.confidence (search/confidence.js) picks the layout:
   sure and likely as before; weak shows the closest few as equals; none says nothing is close. Mockups: $SWARM/lanes/search200/out/e2e/w6/shots/mock. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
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
const answer = (/** @type {string} */ confidence, /** @type {number} */ n) => vi.fn(() => Promise.resolve({ parsed: { kind: 'text' }, parsedTerms: ['zorbplex', 'quaffnim', 'tleep'], results: spread(n), confidence }));

describe('P11: none, nothing close', () => {
  it('says nothing is close, shows no answers, and keeps the far matches one tap away', async () => {
    /** @type {any} */ (window).VotSearchMini.search = answer('none', 11);
    const r = await typeAndWait(baseProps(), 'zorbplex quaffnim tleep');
    expect(screen.getByRole('heading', { name: 'Nothing close to “zorbplex quaffnim tleep”' })).toBeTruthy();
    expect(r.container.textContent).toContain('No text holds these words. Check the spelling, or try fewer words.');
    expect(r.container.querySelectorAll('.stub-card').length).toBe(0);
    expect(r.container.querySelector('.srch-results-summary')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show 11 distant matches' }));
    expect(r.container.querySelectorAll('.stub-card').length).toBeGreaterThan(0);
    expect(r.container.querySelector('.srch-results-summary')).not.toBeNull();
  });

  it('under a scope chip the one next step is to search everywhere', async () => {
    /** @type {any} */ (window).VotSearchMini.search = answer('none', 4);
    const onToggleScope = vi.fn();
    await typeAndWait({ ...baseProps(), onToggleScope, searchScope: { bookId: 'john' }, searchContext: { label: 'John' } }, 'zorbplex quaffnim tleep');
    expect(screen.getByRole('heading', { name: 'Nothing close to “zorbplex quaffnim tleep” in John' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Search everywhere' }));
    expect(onToggleScope).toHaveBeenCalled();
  });
});

describe('P11: weak, no single winner', () => {
  it('shows the closest three as equals under a plain heading', async () => {
    /** @type {any} */ (window).VotSearchMini.search = answer('weak', 40);
    const r = await typeAndWait(baseProps(), 'my dog ran away from home');
    const head = screen.getByRole('heading', { name: 'Closest by meaning' });
    expect(head.className).not.toContain('sr-only');
    expect(r.container.querySelectorAll('.srch-top-results .stub-card').length).toBe(3);
    expect(r.container.querySelector('.srch-syn-line').textContent).toContain('No text holds all of these words.');
  });
});

describe('P11: sure and likely stay as they were', () => {
  it.each(['sure', 'likely', undefined])('%s: Best Matches, five cards, no band words', async (c) => {
    /** @type {any} */ (window).VotSearchMini.search = answer(/** @type {any} */ (c), 40);
    const r = await typeAndWait(baseProps(), 'jesus wept');
    expect(r.container.querySelectorAll('.srch-top-results .stub-card').length).toBe(5);
    expect(r.container.textContent).not.toContain('Closest by meaning');
    expect(r.container.textContent).not.toContain('Nothing close');
  });
});

/* search W6 (P10b): a near spelling the engine would not guess (most typed words in no text) comes back as nearWords,
   and the empty or nothing-close box offers it: "Did you mean zorbplex faith?", one tap into the box. */
describe('P10: did you mean', () => {
  const near = (/** @type {any[]} */ results, /** @type {string} */ confidence) => vi.fn(() => Promise.resolve({
    parsed: { kind: 'text' }, parsedTerms: ['zorbplex', 'fiath'], results, confidence, corrections: [], nearWords: [{ from: 'fiath', to: 'faith' }],
  }));
  it('nothing found offers the near spelling, one tap into the box', async () => {
    /** @type {any} */ (window).VotSearchMini.search = near([], 'none');
    const onQueryChange = vi.fn();
    const r = await typeAndWait({ ...baseProps(), onQueryChange }, 'zorbplex fiath');
    const box = r.container.querySelector('.search-no-results');
    expect(box.textContent).toContain('Did you mean zorbplex faith?');
    fireEvent.click(screen.getByRole('button', { name: 'zorbplex faith' }));
    expect(onQueryChange).toHaveBeenCalledWith('zorbplex faith');
  });
  it('nothing close offers it too', async () => {
    /** @type {any} */ (window).VotSearchMini.search = near(spread(5), 'none');
    const r = await typeAndWait(baseProps(), 'zorbplex fiath');
    expect(r.container.querySelector('.srch-nothing-close').textContent).toContain('Did you mean zorbplex faith?');
  });
  it('no near spelling, no offer', async () => {
    /** @type {any} */ (window).VotSearchMini.search = answer('none', 0);
    const r = await typeAndWait(baseProps(), 'zorbplex quaffnim tleep');
    expect(r.container.textContent).not.toContain('Did you mean');
  });
});

/* lw-check-7 (TalkBack walk): Search's Back said only "Back"; it says where it goes, as every other bar's does. */
describe('SearchScreen — Back says where it goes (lw-check-7)', () => {
  it('names the place it returns to, Home when it was opened from nowhere', () => {
    const r = render(<SearchScreen {...baseProps()} backLabel="Genesis · Ch. 1" />);
    expect(r.getByRole('button', { name: 'Back to Genesis · Ch. 1' })).toBeTruthy();
    cleanup();
    const r2 = render(<SearchScreen {...baseProps()} />);
    expect(r2.getByRole('button', { name: 'Back to Home' })).toBeTruthy();
  });
});
