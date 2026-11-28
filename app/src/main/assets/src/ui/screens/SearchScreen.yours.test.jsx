/* feat-audit 5 (hub ruling 11-28): the Yours card. Under All only, first, and only when something of the reader's
   matches: at most 3 rows, then "All N of yours", which lists them all. A bookmark row is its name, a note or journal
   row its matched line, then where it is. A tap opens the place (bookmark, note) or the entry (journal). */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup, fireEvent } from '@testing-library/react';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
// @ts-ignore -- no node types in this tsconfig
import { readFileSync } from 'node:fs';
// @ts-ignore -- no node types in this tsconfig
import { resolve, dirname } from 'node:path';
// @ts-ignore -- no node types in this tsconfig
import { fileURLToPath } from 'node:url';
import { SearchScreen } from './SearchScreen.jsx';
import { srchSortCanonical, SRCH_CANONICAL_BOOK_INDEX } from '../../utils/search.js';

const INDEX_HTML = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'index.html'), 'utf-8');
function realGroupMeta() {
  const start = INDEX_HTML.indexOf('const SRCH_GROUP_META = {');
  const end = INDEX_HTML.indexOf('};', start);
  return new Function('return ' + INDEX_HTML.slice(INDEX_HTML.indexOf('{', start), end + 1))();
}

describe('SearchScreen: the Yours card', () => {
  const noop = () => {};
  const baseProps = () => ({
    query: '', onQueryChange: noop, settings: {}, onSettingsChange: noop,
    onSelect: noop, onBack: noop, searchScope: null, searchContext: null,
    onToggleScope: noop, onCommand: noop,
  });
  const letters = (/** @type {string} */ g, /** @type {number} */ n, from = 0) => Array.from({ length: n }, (_, i) => (
    { score: 1000 - from - i, doc: { kind: 'letter', title: g + '-' + (from + i), text: 'text of ' + g + '-' + (from + i), g } }));
  const commit = async () => {
    act(() => { vi.advanceTimersByTime(200); });
    for (let i = 0; i < 4; i++) await act(async () => { await Promise.resolve(); });
  };
  const typeIn = async (/** @type {any} */ props, /** @type {string} */ q) => {
    const r = render(<SearchScreen {...props} />);
    r.rerender(<SearchScreen {...props} query={q} />);
    await commit();
    return r;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    const g = /** @type {any} */ (globalThis);
    g.ScreenLayout = ({ navChildren, children }) => <div className="screen-scroll">{navChildren}{children}</div>;
    g.SrchCard = ({ entry, onSelect }) => <button type="button" className="stub-card" onClick={() => onSelect(entry)}>{entry.doc ? entry.doc.title : entry.__label}</button>;
    g.SrchGroup = ({ gkey, items }) => <div className="stub-group" data-key={gkey}>{items.map((e) => e.doc.title).join(',')}</div>;
    g.SRCH_GROUP_META = realGroupMeta();
    g.SRCH_KIND_LABEL = {};
    g.srchGroupKey = (doc) => doc.g;
    g.srchSortCanonical = srchSortCanonical;
    g.SRCH_CANONICAL_BOOK_INDEX = SRCH_CANONICAL_BOOK_INDEX;
    g.ConfirmStrip = ConfirmStrip;
    g.SRCH_QUICK_PICKS = [];
    /** @type {any} */ (window).VotSearchMini = {
      getState: () => ({ ready: true }),
      init: () => Promise.resolve(),
      suggest: () => [],
      fuzzyBookSuggest: () => null,
      search: vi.fn(() => Promise.resolve({ parsed: { kind: 'text', phrase: '' }, parsedTerms: ['creation'], results: letters('v7', 6).concat(letters('v1', 3, 6)) })),
      searchNotes: vi.fn(() => Promise.resolve([])),
    };
    /** @type {any} */ (window).VotSearchData = { BOOK_DISPLAY: {}, SYNONYM_MAP: {} };
    /** @type {any} */ (window).getRecentSearches = () => [];
    g.BookmarkStore = { all: () => [{ id: 'b1', hlKey: 'bible:john:3:16', label: 'Creation morning', created: 90 }] };
    g.NoteStore = { list: () => [
      { groupId: 'n1', body: 'What creation says to me', keys: ['bible:genesis:1:1'], updated: 80 },
      { groupId: 'n2', body: 'Nothing here', keys: ['bible:genesis:1:2'], updated: 70 },
      { groupId: 'n3', body: 'creation again', keys: ['bible:genesis:1:3'], updated: 60 },
    ] };
    g.JournalStore = { all: () => [
      { id: 'j1', title: 'Week one', blocks: [{ type: 'paragraph', text: 'Thinking about creation' }], updated: 50 },
      { id: 'j2', title: 'Creation notes', blocks: [], updated: 40 },
    ] };
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    delete /** @type {any} */ (window).VotSearchMini;
    delete /** @type {any} */ (window).VotSearchData;
    delete /** @type {any} */ (window).getRecentSearches;
    const g = /** @type {any} */ (globalThis); delete g.BookmarkStore; delete g.NoteStore; delete g.JournalStore;
  });

  const rows = () => [...document.querySelectorAll('.srch-yours .ui-row')].map((r) => r.textContent.trim());

  it('under All: first, three rows newest first, then All N of yours, which lists them all', async () => {
    await typeIn(baseProps(), 'creation');
    const card = document.querySelector('.srch-yours');
    expect(card).not.toBeNull();
    const top = document.querySelector('.srch-top-results');
    expect(card.compareDocumentPosition(top) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rows()).toHaveLength(4);
    expect(rows()[0]).toMatch(/^Creation morning/);
    expect(rows()[1]).toMatch(/^What creation says to me/);
    expect(rows()[3]).toBe('All 5 of yours');
    fireEvent.click([...document.querySelectorAll('.srch-yours button')].find((b) => /All 5 of yours/.test(b.textContent)));
    expect(rows()).toHaveLength(5);
    expect(rows()[4]).toMatch(/^Creation notes/);
  });

  it('not under another tab, and not when nothing of the reader’s matches', async () => {
    await typeIn({ ...baseProps(), settings: { searchCorpus: 'volumes' } }, 'creation');
    expect(document.querySelector('.srch-yours')).toBeNull();
    cleanup();
    await typeIn(baseProps(), 'firmament');
    expect(document.querySelector('.srch-yours')).toBeNull();
  });

  it('a note row opens its place; a journal row opens the entry', async () => {
    const onOpenCite = vi.fn(); const onOpenJournal = vi.fn();
    await typeIn({ ...baseProps(), onOpenCite, onOpenJournal }, 'creation');
    const btn = (rx) => [...document.querySelectorAll('.srch-yours button')].find((b) => rx.test(b.textContent));
    fireEvent.click(btn(/What creation says/));
    expect(onOpenCite).toHaveBeenCalledWith(expect.objectContaining({ type: 'bible', bookId: 'genesis', chapter: 1, verse: 1 }));
    fireEvent.click(btn(/All 5/));
    fireEvent.click(btn(/Thinking about creation/));
    expect(onOpenJournal).toHaveBeenCalledWith('j1');
  });
});
