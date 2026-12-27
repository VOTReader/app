/* The Search page on a stand-in engine, for its tests: what the engine answers is each test's, the page is real. */
import { vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { SrchGroup } from '../components/SrchGroup.jsx';
// @ts-ignore -- no node types in this tsconfig
import { readFileSync } from 'node:fs';
// @ts-ignore -- no node types in this tsconfig
import { resolve, dirname } from 'node:path';
// @ts-ignore -- no node types in this tsconfig
import { fileURLToPath } from 'node:url';
import { SearchScreen } from './SearchScreen.jsx';
import { srchSortCanonical, SRCH_CANONICAL_BOOK_INDEX } from '../../utils/search.js';

const INDEX_HTML = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'index.html'), 'utf-8');
/** index.html's table of the collections search names (SRCH_GROUP_META). @returns {Record<string, any>} */
export function groupMeta() {
  const start = INDEX_HTML.indexOf('const SRCH_GROUP_META = {');
  return new Function('return ' + INDEX_HTML.slice(INDEX_HTML.indexOf('{', start), INDEX_HTML.indexOf('};', start) + 1))();
}

/** `n` letters of a collection, best first: titles v7-0, v7-1 ... @param {string} volumeId @param {number} n @param {number} [from] */
export const letters = (volumeId, n, from = 0) => Array.from({ length: n }, (_, i) => ({
  score: 1000 - from - i, doc: { kind: 'letter', volumeId, letterId: volumeId + '-' + (from + i), letterNum: from + i, title: volumeId + '-' + (from + i), text: 'text of ' + volumeId + '-' + (from + i) } }));
/** `n` verses of a chapter, best first. @param {number} n @param {string} [bookId] @param {number} [ch] */
export const verses = (n, bookId = 'john', ch = 1) => Array.from({ length: n }, (_, i) => ({
  score: 500 - i, doc: { kind: 'verse', corpus: 'scriptures', volumeId: 'bible', bookId, chapterNum: ch, verseNum: i + 1, ref: bookId + ' ' + ch + ':' + (i + 1), text: 'verse ' + (i + 1) } }));

const noop = () => {};
/** @param {any} [more] @returns {any} */
export const props = (more) => ({
  query: '', onQueryChange: noop, settings: {}, onSettingsChange: noop, onSelect: noop, onBack: noop,
  searchScope: null, searchContext: null, onToggleScope: noop, onCommand: noop, ...more,
});
/** @returns {any} */
export const engine = () => /** @type {any} */ (window).VotSearchMini;
/** Every search finds this. @param {any} r */
export const finds = (r) => { engine().search = vi.fn(() => Promise.resolve({ parsed: { kind: 'text' }, parsedTerms: [], results: [], ...r })); };
/** Every search answers by its query, at once or when what `f` promises comes. @param {(q: string, o: any) => any} f */
export const answers = (f) => { engine().search = vi.fn(async (q, o) => ({ parsed: { kind: 'text' }, parsedTerms: [], results: [], ...(await f(q, o)) })); };
/** The typing rests, the search runs and answers. @param {number} [ms] */
export const settle = async (ms = 900) => {
  act(() => { vi.advanceTimersByTime(ms); });
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
};
/** Search opened, then `q` typed and answered. @param {any} p @param {string} q @param {number} [ms] */
export const typeIn = async (p, q, ms) => {
  const r = render(<SearchScreen {...p} />);
  r.rerender(<SearchScreen {...p} query={q} />);
  await settle(ms);
  return r;
};

/** @returns {HTMLInputElement} */
export const box = () => /** @type {HTMLInputElement} */ (document.querySelector('input.search-input'));
export const texts = (/** @type {string} */ sel) => [...document.querySelectorAll(sel)].map((e) => String(e.textContent).replace(/\u00a0/g, ' '));
export const cards = () => texts('.stub-card');
/** The page's own lines, in order. */
export const lines = () => texts('.srch-line');
export const status = () => String(/** @type {Element} */ (document.querySelector('[role="status"]')).textContent);
export const tabs = () => texts('.srch-corpus-btn');
/** Each section of All, or the section under a tab: its label, its way to all, its cards. */
export const sections = () => [...document.querySelectorAll('.srch-cards.is-few')].map((c) => {
  const head = /** @type {Element} */ (c.previousElementSibling);
  const all = head.querySelector('button');
  return [String((head.querySelector('h2') || head).textContent), all ? String(all.textContent) : '', ...[...c.querySelectorAll('.stub-card')].map((x) => String(x.textContent))];
});
export const click = (/** @type {string} */ sel, /** @type {string} */ text = '') => {
  const el = [...document.querySelectorAll(sel)].find((x) => String(x.textContent).replace(/\u00a0/g, ' ').includes(text));
  if (!el) throw new Error('nothing to click: ' + sel + ' ' + text);
  fireEvent.click(el);
};
export const order = () => { const b = document.querySelector('.srch-list-head .ui-tool'); return b ? b.textContent : null; };
export const pickOrder = (/** @type {string} */ name) => { click('.srch-list-head .ui-tool'); click('.select-sheet-option', name); };

/** The globals the page reads (index.html, bundle-d) and an engine that finds nothing. */
export function setUp() {
  vi.useFakeTimers();
  const g = /** @type {any} */ (globalThis);
  g.ScreenLayout = ({ navChildren, children }) => <div className="screen-scroll">{navChildren}{children}</div>;
  g.SrchCard = ({ entry, where, lite, also, why, isDirect, onSelect }) => (isDirect
    ? <button type="button" className="stub-direct" onClick={() => onSelect(entry)}>{entry.__label + ' | ' + entry.__sub}</button>
    : (
      <button type="button" className="stub-card" data-where={where} data-lite={String(!!lite)} data-why={String(why)} onClick={() => onSelect(entry)}>
        {(entry.doc.title || entry.doc.ref) + (also && also.length ? ' + ' + also.map((/** @type {any} */ a) => a.doc.title).join(' + ') : '') + (entry.known ? ' (' + entry.known + ')' : '')}
      </button>
    ));
  g.SrchGroup = SrchGroup;
  g.SRCH_GROUP_META = groupMeta();
  g.SRCH_KIND_LABEL = {};
  g.srchGroupKey = (/** @type {any} */ d) => d.volumeId;
  g.srchSortCanonical = srchSortCanonical;
  g.SRCH_CANONICAL_BOOK_INDEX = SRCH_CANONICAL_BOOK_INDEX;
  g.ConfirmStrip = ConfirmStrip;
  g.SRCH_QUICK_PICKS = { volumes: 'Peace|Healing|The Sabbath|Christmas|The rapture|Dinosaurs|Two robes', scriptures: 'Psalm 91|Armor of God|Giants' };
  const w = /** @type {any} */ (window);
  w.VotSearchMini = {
    getState: () => ({ ready: true }), init: () => Promise.resolve(), suggest: () => [], fuzzyBookSuggest: () => null,
    parse: (/** @type {string} */ q) => ({ kind: 'ref-bible', q }),
  };
  finds({});
  w.VotSearchData = { BOOK_DISPLAY: {}, SYNONYM_MAP: {} };
  w.getRecentSearches = () => [];
}
export function tearDown() {
  cleanup();
  vi.useRealTimers();
  document.body.classList.remove('scroll-restoring');
  const w = /** @type {any} */ (window);
  for (const k of ['VotSearchMini', 'VotSearchData', 'getRecentSearches', 'addRecentSearch', 'removeRecentSearch', 'clearRecentSearches',
    'HistoryStore', 'BookmarkStore', 'NoteStore', 'JournalStore', 'AnnotationStore', 'SongCatalog', 'findSongFamilies']) delete w[k];
}
