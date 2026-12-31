// @ts-nocheck
/* SearchScreen: the page as a reader meets it (2026-12-23). The engine is a stand-in (search-screen.fixture.jsx) and so
   are the cards; what each tab lists, what its lines say, what a tap opens and what a screen reader hears are the page's.
   Its pure parts are tested in search-model.test.js. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { SearchScreen, SEARCH_LIMIT, useImeHideBlur } from './SearchScreen.jsx';
import { openRouteFresh } from '../../hooks/use-route-focus.js';
import { setReadingHost } from '../../utils/reading-list.js';
import { translateVerse } from '../../data/translations.js';
import {
  answers, box, cards, click, engine, finds, letters, lines, order, pickOrder, props, sections, setUp, settle, status, tabs, tearDown, texts, typeIn, verses,
} from './search-screen.fixture.jsx';

beforeEach(setUp);
afterEach(tearDown);

const ONE = { kind: 'volume', volumeId: 'v1', label: 'Volume One' };
const listOpen = () => !!document.querySelector('.srch-suggest-item');
const searches = () => engine().search.mock.calls;

describe('before anything is typed', () => {
  it('the tabs are there from the start, with the place Search was opened from, and what may be typed', () => {
    render(<SearchScreen {...props({ searchContext: ONE })} />);
    expect(tabs()).toEqual(['All', 'Bible', 'Volumes', 'Volume One']);
    expect(document.querySelector('.srch-hint').textContent).toBe('A word, a question, half a verse, or a place such as John 3:16.');
    cleanup();
    render(<SearchScreen {...props()} />);
    expect(tabs(), 'opened from no such place').toEqual(['All', 'Bible', 'Volumes']);
  });

  it('is headed for a screen reader: what is searched, the recent ones, the picks, the doors', () => {
    window.getRecentSearches = () => ['mercy'];
    render(<SearchScreen {...props()} />);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Search everything', 'Recent', 'Try one of these', 'Go to']);
  });

  it('a pick and a recent search are searched as Enter would: the words in the box, no list over the results', async () => {
    let q = '';
    engine().suggest = () => [{ kind: 'word', label: 'Peacemaker', hint: 'Search the word', query: 'peacemaker' }];
    window.getRecentSearches = () => ['mercy seat'];
    const p = props({ onQueryChange: (v) => { q = v; } });
    const r = render(<SearchScreen {...p} />);
    click('.srch-quick-chip', 'Peace');
    expect(q).toBe('Peace');
    r.rerender(<SearchScreen {...p} query={q} />);
    expect(listOpen()).toBe(false);
    r.rerender(<SearchScreen {...p} query="" />);
    click('.srch-recent-go', 'mercy seat');
    expect(q).toBe('mercy seat');
  });

  it('the doors open: a surprise, the reading plans, the songs', () => {
    const p = props({ onCommand: vi.fn(), onOpenPlans: vi.fn(), onOpenSongs: vi.fn() });
    render(<SearchScreen {...p} />);
    expect(texts('.srch-goto .srch-row')).toEqual(['Surprise me', 'Reading plans', 'Songs of the Letters']);
    click('.srch-row', 'Surprise me'); click('.srch-row', 'Reading plans'); click('.srch-row', 'Songs');
    expect(p.onCommand).toHaveBeenCalledWith('random');
    expect(p.onOpenPlans).toHaveBeenCalledTimes(1);
    expect(p.onOpenSongs).toHaveBeenCalledWith('');
  });

  it('the last four searches; one is removed, or all are, once asked; none with history off', () => {
    window.getRecentSearches = () => ['mercy', 'grace', 'hope', 'love', 'faith'];
    window.removeRecentSearch = vi.fn(() => ['grace']);
    window.clearRecentSearches = vi.fn(() => []);
    render(<SearchScreen {...props({ settings: { historyEnabled: true } })} />);
    expect(texts('.srch-recent-q')).toEqual(['mercy', 'grace', 'hope', 'love']);
    fireEvent.click(screen.getByLabelText('Remove recent search mercy'));
    expect(texts('.srch-recent-q'), 'the question stands in the list’s place').toEqual([]);
    fireEvent.click(screen.getByText('Cancel'));
    expect(window.removeRecentSearch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Remove recent search mercy'));
    fireEvent.click(screen.getByText('Yes, remove'));
    expect(window.removeRecentSearch).toHaveBeenCalledWith('mercy');
    expect(texts('.srch-recent-q')).toEqual(['grace']);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all recent searches' }));
    fireEvent.click(screen.getByText('Yes, clear'));
    expect(window.clearRecentSearches).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Recent')).toBeNull();
    cleanup();
    render(<SearchScreen {...props({ settings: { historyEnabled: false } })} />);
    expect(texts('.srch-recent-q')).toEqual([]);
  });

  it('the box says where it searches, has a name of its own and a named clear button', () => {
    const hint = (settings) => { const r = render(<SearchScreen {...props({ settings })} />); const s = box().placeholder; r.unmount(); return s; };
    expect(hint({})).toBe('Search everything');
    expect(hint({ searchCorpus: 'scriptures' })).toBe('Search the Bible');
    expect(hint({ searchCorpus: 'volumes' })).toBe('Search the Volumes');
    const r = render(<SearchScreen {...props()} />);
    expect(screen.getByRole('combobox', { name: 'Search' }).getAttribute('type')).toBe('search');
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
    r.rerender(<SearchScreen {...props()} query="mercy" />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(document.activeElement, 'the box keeps the focus').toBe(box());
  });

  it('a new visit opens on All, not the tab picked last time', () => {
    const onSettingsChange = vi.fn();
    render(<SearchScreen {...props({ settings: { searchCorpus: 'scriptures' }, onSettingsChange })} />);
    expect(onSettingsChange).toHaveBeenCalledWith('searchCorpus', 'all');
  });
});

describe('the search', () => {
  it('asks once, for both sides and every match, whatever tab is on; another tab asks for nothing more', async () => {
    finds({ results: verses(2).concat(letters('v1', 2)) });
    const p = props({ settings: { searchCorpus: 'volumes', translation: 'kjv' }, searchContext: ONE });
    const r = await typeIn(p, 'love');
    expect(searches()).toHaveLength(1);
    expect(searches()[0][0]).toBe('love');
    expect(searches()[0][1]).toMatchObject({ corpus: 'all', translation: 'kjv', allWords: true, asTyped: false });
    expect(searches()[0][1].limit).toBeGreaterThan(SEARCH_LIMIT);
    expect(searches()[0][1].scope).toBeUndefined();
    r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'scriptures', translation: 'kjv' }} query="love" />);
    await settle();
    expect(cards()).toEqual(['john 1:1', 'john 1:2']);
    expect(searches()).toHaveLength(1);
  });

  it('one word is listed whole, several are capped per collection (2026-12-25)', async () => {
    finds({ results: verses(1) });
    await typeIn(props(), 'king ');
    expect(searches().at(-1)[1].perVolume).toBe(0);
    await typeIn(props(), 'king of kings');
    expect(searches().at(-1)[1].perVolume).toBe(SEARCH_LIMIT);
  });

  it('letters in any script count; one letter alone, or none, is no search', async () => {
    await typeIn(props(), '\u05D9\u05D4\u05D5\u05E9\u05E2');
    expect(searches()).toHaveLength(1);
    cleanup();
    await typeIn(props(), 'a');
    expect(searches()).toHaveLength(1);
    cleanup();
    await typeIn(props(), '\u{1F64F}');
    expect(lines()).toEqual(['Type a word, a title or a reference to search.']);
    expect(status()).toBe('Type a word, a title or a reference to search.');
  });

  it('a newer query stops the one it replaces, and a slow older answer cannot take its place', async () => {
    const waiting = {};
    engine().search = vi.fn((q) => new Promise((res) => { waiting[q] = res; }));
    const p = props();
    const r = render(<SearchScreen {...p} />);
    r.rerender(<SearchScreen {...p} query="mercy" />);
    await settle();
    const first = searches()[0][1].signal;
    expect(first.aborted).toBe(false);
    r.rerender(<SearchScreen {...p} query="grace" />);
    expect(first.aborted).toBe(true);
    await settle();
    await act(async () => { waiting.grace({ parsed: { kind: 'text' }, parsedTerms: [], results: letters('v1', 1) }); });
    await act(async () => { waiting.mercy({ parsed: { kind: 'text' }, parsedTerms: [], results: letters('v2', 3) }); });
    expect(cards()).toEqual(['v1-0']);
  });

  it('a line under the tabs while it runs, and one region that says each step', async () => {
    let answer;
    engine().search = vi.fn(() => new Promise((res) => { answer = res; }));
    const p = props();
    const r = render(<SearchScreen {...p} />);
    const region = screen.getByRole('status');
    expect([region.getAttribute('aria-live'), region.getAttribute('aria-atomic'), region.textContent]).toEqual(['polite', 'true', '']);
    r.rerender(<SearchScreen {...p} query="still waters" />);
    await settle();
    expect(document.querySelector('.srch-busy')).not.toBeNull();
    expect(region.textContent).toBe('Searching…');
    await act(async () => { answer({ parsed: { kind: 'text' }, parsedTerms: [], results: letters('v7', 3).concat(verses(1)) }); });
    expect(document.querySelector('.srch-busy')).toBeNull();
    expect(screen.getAllByRole('status'), 'one region, not one a message').toEqual([region]);
    expect(region.textContent).toBe('1 in the Bible, 3 in the Volumes.');
    r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'volumes' }} query="still waters" />);
    expect(region.textContent).toBe('3 matches.');
    // a verdict names the text searched: a key typed since is still to be searched
    r.rerender(<SearchScreen {...p} query="still watersx" />);
    expect(region.textContent).toBe('Searching…');
  });

  it('while the index is built the page says so; a reference and a command are answered all the same', async () => {
    engine().getState = () => ({ ready: false, building: true });
    engine().init = vi.fn((o) => { o.onProgress(5, 10); return new Promise(() => {}); });
    finds({ parsed: { kind: 'command', action: 'home', label: 'Go home' } });
    const p = props({ onCommand: vi.fn(), settings: { translation: 'kjv' } });
    await typeIn(p, '/home');
    expect(engine().init).toHaveBeenCalledWith(expect.objectContaining({ translation: 'kjv' }));
    expect(document.querySelector('.srch-progress').textContent).toBe('Getting search ready…');
    expect(/** @type {any} */ (document.querySelector('.srch-progress-bar-fill')).style.width).toBe('50%');
    expect(p.onCommand).toHaveBeenCalledWith('home');
  });

  // The first visit builds the index for some seconds (Rook, Patch 12-26: a black page): the start page needs none of it.
  it('the start page stands while the index is built, and does not move when it is', async () => {
    let built = () => {};
    engine().getState = () => ({ ready: false, building: true });
    engine().init = vi.fn((o) => { o.onProgress(5, 10); return new Promise((r) => { built = () => r(true); }); });
    const p = props();
    const { container } = render(<SearchScreen {...p} />);
    await settle(0);
    const picks = container.querySelector('.srch-goto'), bar = container.querySelector('.srch-progress');
    expect(picks).toBeTruthy();
    expect(picks.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING, 'the bar is under it').toBeTruthy();
    built();
    await settle(0);
    expect(container.querySelector('.srch-goto')).toBe(picks);
    expect(container.querySelector('.srch-progress')).toBeNull();
  });

  it('an index ready for another edition is built again', async () => {
    Object.assign(engine(), { isCurrent: (o) => o.translation === 'nkjv', init: vi.fn(() => new Promise(() => {})) });
    render(<SearchScreen {...props({ settings: { translation: 'kjv' } })} />);
    await settle(0);
    expect(engine().init).toHaveBeenCalledWith(expect.objectContaining({ translation: 'kjv' }));
  });

  it('a typed command runs once and clears the box before it acts, so coming back cannot run it again', async () => {
    finds({ parsed: { kind: 'command', action: 'home', label: 'Go home' } });
    const onCommand = vi.fn();
    const onQueryChange = vi.fn();
    let host = null;
    const Host = () => {
      const [query, setQuery] = React.useState('');
      const [open, setOpen] = React.useState(true);
      const change = React.useCallback((q) => { onQueryChange(q); setQuery(q); }, []);
      host = { type: setQuery, close: () => setOpen(false), reopen: () => setOpen(true) };
      return open ? <SearchScreen {...props({ onCommand, onQueryChange: change })} query={query} /> : null;
    };
    render(<Host />);
    act(() => host.type('/home'));
    await settle();
    expect(onCommand).toHaveBeenCalledTimes(1);
    const cleared = onQueryChange.mock.calls.findIndex((c) => c[0] === '');
    expect(onQueryChange.mock.invocationCallOrder[cleared]).toBeLessThan(onCommand.mock.invocationCallOrder[0]);
    act(() => host.close());
    act(() => host.reopen());
    await settle();
    expect(onCommand).toHaveBeenCalledTimes(1);
  });

  /* 12-23: the engine holds a text search until its index is there (search-6); the screen dropped it as the index came in
     and asked again 140 ms later. */
  it('a search that waits for the index goes on as it comes: asked once, never dropped', async () => {
    let built, found;
    engine().getState = () => ({ ready: false });
    engine().init = vi.fn(() => new Promise((res) => { built = res; }));
    engine().search = vi.fn(() => new Promise((res) => { found = res; }));
    await typeIn(props(), 'mercy');
    await act(async () => { built(); });
    await settle();
    expect(engine().search).toHaveBeenCalledTimes(1);
    expect(engine().search.mock.calls[0][1].signal.aborted).toBe(false);
    await act(async () => { found({ parsed: { kind: 'text' }, parsedTerms: [], results: verses(2) }); });
    expect(cards()).toEqual(['john 1:1', 'john 1:2']);
  });

  it('one that ended before the index came is asked again when it does', async () => {
    let built;
    engine().getState = () => ({ ready: false });
    engine().init = vi.fn(() => new Promise((res) => { built = res; }));
    engine().search = vi.fn(() => Promise.reject(new Error('no index')));
    await typeIn(props(), 'mercy');
    expect(document.querySelector('.srch-error')).not.toBeNull();
    finds({ results: verses(1) });
    await act(async () => { built(); });
    await settle();
    expect(engine().search).toHaveBeenCalledTimes(1);
    expect(cards()).toEqual(['john 1:1']);
  });

  /* The names the box offers are read once the index is in and nothing is being searched (engine.js whenNamed), and the
     list is made again with them: at the next key where results are drawn already. On a slow start it came over them, and
     the first card went down 64 px under the finger. */
  it('the names come after the first results and move nothing; the next key brings the list with them', async () => {
    let built, found, named;
    let there = false;
    engine().getState = () => ({ ready: false });
    engine().init = vi.fn(() => new Promise((res) => { built = res; }));
    engine().search = vi.fn(() => new Promise((res) => { found = res; }));
    engine().whenNamed = vi.fn(() => new Promise((res) => { named = () => { there = true; res({}); }; }));
    engine().suggest = vi.fn(() => (there ? [{ kind: 'title', label: 'Mercy Seat', hint: 'Volume One', query: 'mercy seat' }] : []));
    const p = props(), r = await typeIn(p, 'mercy');
    await act(async () => { built(); });
    await settle();
    expect(engine().whenNamed, 'the first search still runs').not.toHaveBeenCalled();
    await act(async () => { found({ parsed: { kind: 'text' }, parsedTerms: [], results: verses(1) }); });
    expect(engine().whenNamed).toHaveBeenCalledTimes(1);
    expect(listOpen()).toBe(false);
    await act(async () => { named(); });
    expect([listOpen(), cards()]).toEqual([false, ['john 1:1']]);
    r.rerender(<SearchScreen {...p} query="mercy s" />);
    expect(texts('.srch-suggest-label')).toEqual(['Mercy Seat']);
  });

  it('another edition brings names of its own, and the list is made again with them', async () => {
    let names = { of: 'nkjv' };
    engine().getState = () => ({ ready: true });
    engine().isCurrent = (o) => o.translation === names.of;
    engine().init = vi.fn(async (o) => { names = { of: o.translation }; });
    engine().whenNamed = vi.fn(async () => names);
    engine().suggest = vi.fn(() => [{ kind: 'title', label: 'Names of ' + names.of, hint: '', query: 'mercy seat' }]);
    finds({ results: verses(1) });
    const p = props({ settings: { translation: 'nkjv' } });
    const r = await typeIn(p, 'mercy');
    await settle();
    expect(texts('.srch-suggest-label')).toEqual(['Names of nkjv']);
    r.rerender(<SearchScreen {...p} settings={{ translation: 'kjv' }} query="mercy" />);
    await settle();
    await settle();
    expect(texts('.srch-suggest-label')).toEqual(['Names of kjv']);
  });

  it('left mid-build and mid-search, nothing late reaches the page', async () => {
    let progress, built, found;
    engine().getState = () => ({ ready: false });
    engine().init = vi.fn((o) => { progress = o && o.onProgress; return new Promise((res) => { built = res; }); });
    engine().search = vi.fn(() => new Promise((res) => { found = res; }));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await typeIn(props(), 'mercy');
    r.unmount();
    await act(async () => { if (progress) progress(5, 10); built(); if (found) found({ parsed: null, results: [], parsedTerms: [] }); });
    expect(quiet).not.toHaveBeenCalled();
    quiet.mockRestore();
  });

  it('a search that failed says so', async () => {
    engine().search = vi.fn(() => Promise.reject(new Error('no index')));
    await typeIn(props(), 'mercy');
    expect(document.querySelector('.srch-error').textContent).toBe('Search didn’t work: no index');
    expect(status()).toBe('Search didn’t work: no index');
  });
});

describe('the tabs', () => {
  const both = () => finds({ results: letters('v1', 2).concat(verses(3), letters('v2', 4, 2)), capped: ['bible'] });

  it('each says how many it holds; a count the engine cut is a floor', async () => {
    both();
    await typeIn(props({ searchContext: ONE }), 'love');
    expect(tabs()).toEqual(['All', 'Bible 3+', 'Volumes 6', 'Volume One 2']);
    cleanup();
    finds({ results: letters('v2', 1) });
    await typeIn(props({ searchContext: ONE }), 'zeal');
    expect(tabs(), 'a tab with nothing says no number').toEqual(['All', 'Bible', 'Volumes 1', 'Volume One']);
  });

  it('a tap picks one: a side is a setting, the place he came from its own switch', async () => {
    both();
    const p = props({ searchContext: ONE, onSettingsChange: vi.fn(), onToggleScope: vi.fn() });
    const r = await typeIn(p, 'love');
    click('.srch-corpus-btn', 'Volumes');
    expect(p.onSettingsChange).toHaveBeenLastCalledWith('searchCorpus', 'volumes');
    expect(p.onToggleScope).not.toHaveBeenCalled();
    click('.srch-corpus-btn', 'Volume One');
    expect(p.onToggleScope).toHaveBeenCalledTimes(1);
    r.rerender(<SearchScreen {...p} searchScope={ONE} query="love" />);
    expect(cards(), 'its own texts alone').toEqual(['v1-0', 'v1-1']);
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain('Volume');
    click('.srch-corpus-btn', 'Bible');
    expect(p.onToggleScope).toHaveBeenCalledTimes(2);
    expect(p.onSettingsChange).toHaveBeenLastCalledWith('searchCorpus', 'scriptures');
  });

  it('a book whose verses the one search cut short is searched by itself', async () => {
    const john = { kind: 'book', bookId: 'john', label: 'John' };
    answers((q, o) => (o.scope ? { results: verses(5) } : { results: verses(2).concat(verses(1, 'luke')), capped: ['bible'] }));
    const p = props({ searchContext: john });
    const r = await typeIn(p, 'lord');
    expect(searches()).toHaveLength(1);
    r.rerender(<SearchScreen {...p} searchScope={john} query="lord" />);
    await settle();
    expect(searches()[1][1].scope).toEqual(john);
    expect(cards()).toHaveLength(5);
  });

  it('...and says nothing about the book until that is back; a question is searched there as its topic', async () => {
    const ruth = { kind: 'book', bookId: 'ruth', label: 'Ruth' };
    /** @type {(r: any) => void} */ let back = () => {};
    const own = new Promise((r) => { back = r; });
    answers((q, o) => (o.scope ? own : { results: verses(2), capped: ['bible'], said: 1, parsedTerms: ['love'], asked: { topic: 'love', side: 'scriptures' } }));
    const p = props({ searchContext: ruth });
    const r = await typeIn(p, 'what does the bible say about love');
    r.rerender(<SearchScreen {...p} searchScope={ruth} query="what does the bible say about love" />);
    await settle();
    expect(searches()[1][0]).toBe('love');
    expect(lines().join(' ')).not.toMatch(/Nothing/);
    back({ results: verses(1, 'ruth') });
    await settle();
    expect(cards()).toEqual(['ruth 1:1']);
  });
});

describe('All', () => {
  it('shows the first few of each side, the one that leads first, and the way to all of it', async () => {
    finds({ results: letters('v7', 3).concat(verses(4), letters('v1', 1, 9)) });
    const p = props({ onSettingsChange: vi.fn() });
    await typeIn(p, 'light');
    expect(sections()).toEqual([['The Volumes', 'All 4', 'v7-0', 'v7-1', 'v7-2'], ['The Bible', 'All 4', 'john 1:1', 'john 1:2']]);
    expect([...document.querySelectorAll('.stub-card')].every((c) => c.getAttribute('data-lite') === 'true')).toBe(true);
    expect(order(), 'no order to pick where only the best are shown').toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All 4 in the Bible' }));
    expect(p.onSettingsChange).toHaveBeenLastCalledWith('searchCorpus', 'scriptures');
    cleanup();
    finds({ results: verses(2).concat(letters('v1', 1)) });
    await typeIn(props(), 'lamp');
    expect(sections(), 'a side shown whole has no way on').toEqual([['The Bible', '', 'john 1:1', 'john 1:2'], ['The Volumes', '', 'v1-0']]);
  });

  /* search200 UX B10 2: the same passage word for word took two of the first places. Corbin 10-22: the original first,
     and both surface. */
  it('a reprint folds under its original, the freed place goes to another text, and a text whose name was typed keeps its place', async () => {
    Object.assign(engine(), { snippet: (t) => t });
    const PEACE = 'From everlasting to everlasting I AM, and in this shall you find rest and know peace, says The Lord your God.';
    const hit = (volumeId, kind, title, text = PEACE) => ({ score: 1, doc: { kind, volumeId, letterId: volumeId + title, title, text } });
    const found = [hit('wtlb2', 'wtlb', 'Peace'), hit('v5', 'letter', 'I AM HE'), hit('answers', 'answers', 'Regarding Peace')].concat(letters('v7', 6));
    finds({ parsedTerms: ['rest', 'peace'], results: found });
    await typeIn(props(), 'rest and know peace');
    expect(sections()[0].slice(2)).toEqual(['I AM HE + Peace + Regarding Peace', 'v7-0', 'v7-1', 'v7-2', 'v7-3']);
    cleanup();
    finds({ parsedTerms: ['peace'], results: found });
    await typeIn(props(), 'peace');
    expect(sections()[0][2]).toBe('Peace + I AM HE + Regarding Peace');
  });

  it('...and an Answers topic whose name was typed without its "Regarding", or asked about', async () => {
    Object.assign(engine(), { snippet: (t) => t });
    const DAY = 'For I tell you the truth, ALL have entered in! Yes, you reside in the Day of The Lord, you walk in the Day of Troubles already.';
    const hit = (volumeId, kind, title) => ({ score: 1, doc: { kind, volumeId, letterId: volumeId + title, title, text: DAY } });
    const found = { parsedTerms: ['day', 'lord'], results: [hit('answers', 'answers', 'Regarding the Day of The Lord'), hit('lttlf', 'letter', 'The Valley of Discontent')] };
    finds(found);
    await typeIn(props(), 'day of the lord');
    expect(cards()).toEqual(['Regarding the Day of The Lord + The Valley of Discontent']);
    cleanup();
    finds({ ...found, asked: { topic: 'the day of the lord', side: null } });
    await typeIn(props(), 'what is the day of the lord');
    expect(cards()).toEqual(['Regarding the Day of The Lord + The Valley of Discontent']);
  });

  it('a text is shown once: a Holy Days copy of a letter takes no second place', async () => {
    const copy = (volumeId, kind) => ({ score: 3, doc: { kind, volumeId, letterId: volumeId, title: 'Keep The Passover', text: 'Keep the Passover, says The Lord.' } });
    finds({ results: [copy('v3', 'letter'), copy('holydays', 'holy-day')].concat(verses(2)) });
    await typeIn(props(), 'passover');
    expect(cards()).toEqual(['Keep The Passover + Keep The Passover', 'john 1:1', 'john 1:2']);
  });

  it('a Bible story found whole stands in its place among the verses', async () => {
    const story = { place: 1, terms: [], doc: { kind: 'passage', corpus: 'scriptures', volumeId: 'bible', bookId: 'luke', chapterNum: 15, verseNum: 11, verseEnd: 32, ref: 'Luke 15:11-32', title: '', text: 'A certain man had two sons.' } };
    finds({ results: verses(3), passage: story });
    await typeIn(props(), 'prodigal son');
    expect(sections()).toEqual([['The Bible', '', 'john 1:1', 'Luke 15:11-32', 'john 1:2', 'john 1:3']]);
    expect(tabs()).toEqual(['All', 'Bible 4', 'Volumes']);
  });

  it('last, what else holds the words: the songs, and the study notes and headings', async () => {
    window.findSongFamilies = () => [1, 2];
    const notes = [{ score: 1, doc: { kind: 'heading', volumeId: 'bible', ref: 'Genesis 1:1', title: 'The Creation Week', text: 'x' } }];
    engine().searchNotes = vi.fn(() => Promise.resolve(notes));
    finds({ results: letters('v1', 1) });
    const p = props({ onOpenSongs: vi.fn(), onSelect: vi.fn() });
    const r = await typeIn(p, 'creation');
    expect(engine().searchNotes).toHaveBeenCalledWith('creation', expect.objectContaining({ corpus: 'all', scope: null }));
    const head = [...document.querySelectorAll('h2')].map((h) => h.textContent);
    expect(head.slice(-1)).toEqual(['Also']);
    click('.srch-songs button', '2 songs match “creation”');
    expect(p.onOpenSongs).toHaveBeenCalledWith('creation');
    click('.srch-group-header', 'Study notes and headings');
    click('.stub-card', 'The Creation Week');
    expect(p.onSelect.mock.calls[0][0]).toBe(notes[0]);
    r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'scriptures' }} query="creation" />);
    expect(document.querySelector('.srch-songs'), 'a side is its own texts').toBeNull();
    r.rerender(<SearchScreen {...p} searchContext={ONE} searchScope={ONE} query="creation" />);
    expect([document.querySelector('.srch-songs'), texts('.srch-group-name')], 'and so is the volume he came from').toEqual([null, []]);
  });

  it('the songs are asked for when a search under All has answered, and their row comes with them', async () => {
    let ver = 0, tell = () => {};
    const songs = { loaded: false, error: false, getVersion: () => ver, subscribe: (f) => { tell = f; return () => {}; }, load: vi.fn(() => Promise.resolve(true)) };
    window.SongCatalog = songs;
    window.findSongFamilies = () => (songs.loaded ? [1] : []);
    try {
      finds({ results: letters('v1', 1) });
      const p = props({ onOpenSongs: vi.fn(), settings: { searchCorpus: 'scriptures' } });
      const r = await typeIn(p, 'the wide path');
      expect(songs.load, 'the Bible alone needs no songs').not.toHaveBeenCalled();
      r.rerender(<SearchScreen {...p} settings={{}} query="the wide path" />);
      await settle();
      expect(songs.load).toHaveBeenCalledTimes(1);
      expect(document.querySelector('.srch-songs')).toBeNull();
      act(() => { songs.loaded = true; ver++; tell(); });
      expect(document.querySelector('.srch-songs').textContent).toBe('1 song matches “the wide path”');
    } finally { delete window.SongCatalog; }
  });

  it('a reference has no notes and headings; words no text holds still show those that hold them', async () => {
    const notes = [{ score: 1, doc: { kind: 'heading', volumeId: 'bible', ref: 'Genesis 1:1', title: 'The Creation Week', text: 'x' } }];
    engine().searchNotes = vi.fn(() => Promise.resolve(notes));
    finds({ parsed: { kind: 'ref-bible', bookId: 'john', chapter: 3 } });
    await typeIn(props(), 'john 3');
    expect(engine().searchNotes).not.toHaveBeenCalled();
    cleanup();
    finds({});
    await typeIn(props(), 'creation week');
    expect(lines()[0]).toContain('Nothing for “creation week”.');
    expect(texts('.srch-group-name')).toEqual(['Study notes and headings']);
  });

  /* feat-audit 5 (hub ruling 11-28): what he wrote and marked himself, first and only on All. */
  it('first, his own notes and marks that hold the words: two, then all of them; each opens its place or its entry', async () => {
    window.BookmarkStore = { all: () => [{ id: 'b1', hlKey: 'bible:john:3:16', label: 'Creation morning', created: 90 }] };
    window.NoteStore = { list: () => [{ groupId: 'n1', body: 'What creation says to me', keys: ['bible:genesis:1:1'], updated: 80 }, { groupId: 'n2', body: 'Nothing here', keys: ['bible:genesis:1:2'], updated: 70 }] };
    window.JournalStore = { all: () => [{ id: 'j1', title: 'Week one', blocks: [{ type: 'paragraph', text: 'Thinking about creation' }], updated: 50 }] };
    finds({ results: letters('v7', 2) });
    const p = props({ onOpenCite: vi.fn(), onOpenJournal: vi.fn() });
    const r = await typeIn(p, 'creation');
    expect([...document.querySelectorAll('h2')].map((h) => h.textContent).slice(-2)).toEqual(['Your notes and marks', 'The Volumes']);
    expect(texts('.srch-yours .ui-row-title')).toEqual(['Creation morning', 'What creation says to me', 'Show all 3']);
    click('.srch-yours button', 'What creation says');
    expect(p.onOpenCite).toHaveBeenCalledWith(expect.objectContaining({ type: 'bible', bookId: 'genesis', chapter: 1, verse: 1 }));
    click('.srch-yours button', 'Show all 3');
    click('.srch-yours button', 'Thinking about creation');
    expect(p.onOpenJournal).toHaveBeenCalledWith('j1');
    r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'volumes' }} query="creation" />);
    expect(document.querySelector('.srch-yours')).toBeNull();
  });

  // "the great flood" is a passage's name since 12-27: the note that says so was found the day before
  it('his own stand under the card of a passage opened by its name too', async () => {
    window.NoteStore = { list: () => [{ groupId: 'n1', body: 'The great flood, and the ark', keys: ['bible:genesis:7:1'], updated: 80 }] };
    finds({ parsed: { kind: 'named-passage', bookId: 'genesis', bookTitle: 'Genesis', chapter: 7, label: 'the great flood' }, results: verses(2) });
    await typeIn(props(), 'the great flood');
    expect(texts('.srch-yours .ui-row-title')).toEqual(['The great flood, and the ark']);
  });

  it('where only his own words hold them, the line under those says "Nothing else"', async () => {
    window.NoteStore = { list: () => [{ groupId: 'n1', body: 'Flurb, as Grandpa said it', keys: ['bible:genesis:7:1'], updated: 80 }] };
    finds({ results: [] });
    const r = await typeIn(props(), 'flurb');
    expect(texts('.srch-yours .ui-row-title')).toEqual(['Flurb, as Grandpa said it']);
    expect(texts('.search-no-results')).toEqual(['Nothing else for “flurb”. Try another word for it, or a place such as John 3:16.']);
    expect(document.querySelector('[role=status]').textContent).toContain('Nothing else for “flurb”.');
    window.NoteStore = { list: () => [] };
    r.rerender(<SearchScreen {...props()} query="flurbs" />);
    await settle();
    expect(texts('.search-no-results')[0]).toContain('Nothing for “flurbs”.');
  });

  it('...and under the card of a place typed by its reference, or a book', async () => {
    window.BookmarkStore = { all: () => [{ id: 'b1', hlKey: 'bible:psalms:23:1', label: 'Evening', thought: 'The 23rd psalm again', created: 90 }, { id: 'b2', hlKey: 'bible:genesis:14:1', label: 'Two kings went out against him', created: 80 }] };
    const p = props();
    finds({ parsed: { kind: 'ref-bible', bookId: 'psalms', bookTitle: 'Psalms', chapter: 23 } });
    const r = await typeIn(p, 'the 23rd psalm');
    expect(texts('.srch-yours .ui-row-title')).toEqual(['The 23rd psalm again']);
    finds({ parsed: { kind: 'ref-book', bookId: '2kings', bookTitle: '2 Kings' } });
    r.rerender(<SearchScreen {...p} query="two kings" />);
    await settle();
    expect(texts('.srch-yours .ui-row-title')).toEqual(['Two kings went out against him']);
  });

  /* PL-SEARCH 7; search walk item 3 (2026-12-02): the row is the last search's, and only for words the find pill counts. */
  it('opened from a letter that holds the words, a row finds them in it, on the first place', async () => {
    const at = { letterId: 'v1-0', bookId: null, chapterNum: null };
    engine().findPlaces = vi.fn(() => [{ start: 4, span: 3 }]);
    finds({ parsedTerms: ['wheat'], results: [{ ...letters('v1', 1)[0], placeStart: 0 }] });
    const p = props({ onSelect: vi.fn(), searchContext: { ...ONE, at } });
    const r = await typeIn(p, 'wheat');
    expect(texts('.srch-find-here .ui-row-title')).toEqual(['Find “wheat” in this letter']);
    r.rerender(<SearchScreen {...p} query="wheat and tares" />);
    expect(texts('.srch-find-here .ui-row-title'), 'the words it was found for').toEqual(['Find “wheat” in this letter']);
    click('.srch-find-here button');
    expect(p.onSelect.mock.calls[0][0].doc.letterId).toBe('v1-0');
    expect(p.onSelect.mock.calls[0][0].placeStart).toBeUndefined();
    cleanup();
    engine().findPlaces = () => [];
    await typeIn(p, 'wheat field');
    expect(document.querySelector('.srch-find-here')).toBeNull();
  });
});

describe('a tab of its own', () => {
  it('lists every text of it, ten at a time, and keeps how far it was opened', async () => {
    finds({ results: letters('v7', 24) });
    const p = props({ settings: { searchCorpus: 'volumes' } });
    const r = await typeIn(p, 'the narrow way');
    expect(texts('.srch-count')).toEqual(['24 matches']);
    expect(cards()).toHaveLength(10);
    click('.srch-group-more', 'Show 10 more · 14 left');
    expect(cards()).toHaveLength(20);
    r.unmount();
    render(<SearchScreen {...p} query="the narrow way" />);
    expect(cards(), 'Back finds the list as far as it was opened').toHaveLength(20);
    click('.srch-group-more', 'Show 4 more');
    expect(cards()).toHaveLength(24);
  });

  it('the Volumes narrow by the kind of text', async () => {
    const entries = Array.from({ length: 4 }, (_, i) => ({ score: 5 - i, doc: { kind: 'wtlb', volumeId: 'wtlb1', letterId: 'w' + i, title: 'w' + i, text: 't' + i } }));
    finds({ results: letters('v7', 9).concat(entries) });
    await typeIn(props({ settings: { searchCorpus: 'volumes' } }), 'meekness');
    expect(texts('.srch-kinds .ui-chip')).toEqual(['Letters9', 'Words To Live By4']);
    click('.srch-kinds .ui-chip', 'Words To Live By');
    expect(cards()).toEqual(['w0', 'w1', 'w2', 'w3']);
    expect(texts('.srch-count')).toEqual(['4 matches']);
    click('.srch-kinds .ui-chip', 'Words To Live By');
    expect(texts('.srch-count')).toEqual(['13 matches']);
  });

  it('the texts that say the typed words in a row are a kind of their own, on both sides, and none where all of them do or none', async () => {
    const some = (/** @type {any[]} */ es, n) => es.map((e, i) => (i < n ? { ...e, says: true } : e));
    finds({ results: some(letters('v7', 12), 3).concat(some(verses(12), 2)) });
    const r = await typeIn(props({ settings: { searchCorpus: 'volumes' } }), 'living water');
    expect(texts('.srch-kinds .ui-chip')).toEqual(['Exact words3']);
    click('.srch-kinds .ui-chip', 'Exact words');
    expect(cards()).toEqual(['v7-0', 'v7-1', 'v7-2']);
    r.unmount();
    const b = await typeIn(props({ settings: { searchCorpus: 'scriptures' } }), 'living water');
    expect(texts('.srch-kinds .ui-chip')).toEqual(['Exact words2']);
    b.unmount();
    for (const n of [0, 12]) {
      finds({ results: some(letters('v7', 12), n) });
      const none = await typeIn(props({ settings: { searchCorpus: 'volumes' } }), 'living water');
      expect(texts('.srch-kinds .ui-chip'), String(n)).toEqual([]);
      none.unmount();
    }
  });

  it('the Volumes fold a reprint and a copy under their original, as All does; one kind of text folds nothing', async () => {
    Object.assign(engine(), { snippet: (t) => t });
    const REST = 'From everlasting to everlasting I AM, and in this shall you find rest and know peace, says The Lord your God.';
    const hit = (volumeId, kind, title) => ({ score: 1, doc: { kind, volumeId, letterId: volumeId + title, title, text: REST } });
    finds({ parsedTerms: ['rest'], results: [hit('answers', 'answers', 'Regarding Rest'), hit('v5', 'letter', 'I AM HE'), hit('holydays', 'holy-day', 'I AM HE')].concat(letters('v7', 9)) });
    await typeIn(props({ settings: { searchCorpus: 'volumes' } }), 'know rest');
    expect(cards().slice(0, 2)).toEqual(['I AM HE + Regarding Rest + I AM HE', 'v7-0']);
    click('.srch-kinds .ui-chip', 'Letters');
    expect(cards().slice(0, 2)).toEqual(['I AM HE', 'v7-0']);
  });

  it('Book order: verses from Genesis on; the Volumes by collection, each letter by its number', async () => {
    const V = (bookId, ch) => ({ score: 1, doc: { kind: 'verse', corpus: 'scriptures', volumeId: 'bible', bookId, chapterNum: ch, verseNum: 1, ref: bookId + ' ' + ch, text: 't' + ch } });
    finds({ results: [V('malachi', 3), V('genesis', 15), V('exodus', 6)].concat(letters('v7', 1, 55), letters('v7', 1, 9), letters('v1', 1, 14)) });
    const p = props({ settings: { searchCorpus: 'scriptures' } });
    const r = await typeIn(p, 'covenant');
    expect(order()).toBe('Relevance');
    expect(cards()).toEqual(['malachi 3', 'genesis 15', 'exodus 6']);
    pickOrder('Book order');
    expect(order()).toBe('Book order');
    expect(cards()).toEqual(['genesis 15', 'exodus 6', 'malachi 3']);
    r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'volumes' }} query="covenant" />);
    expect(texts('.srch-group-name')).toEqual(['Volume One', 'Volume Seven']);
    expect(cards()).toEqual(['v1-14', 'v7-9', 'v7-55']);
    pickOrder('Relevance');
    expect(cards()).toEqual(['v7-55', 'v7-9', 'v1-14']);
  });

  /* sr13: Book order on "I am The Lord and I do not change" opened on Genesis 4:9, which holds a few of its words. */
  it('Book order on a passage search lists the close matches, the rest behind a line', async () => {
    const V = (bookId, close) => ({ score: 1, close, doc: { kind: 'verse', corpus: 'scriptures', volumeId: 'bible', bookId, chapterNum: 1, verseNum: 1, ref: bookId, text: bookId } });
    finds({ results: [V('malachi', true), V('james', true), V('genesis', false), V('exodus', false)] });
    const p = props({ settings: { searchCorpus: 'scriptures' } });
    await typeIn(p, 'i am the lord and i do not change');
    pickOrder('Book order');
    expect(cards()).toEqual(['malachi', 'james']);
    click('.srch-group-more', 'Show 2 partial matches');
    expect(cards()).toEqual(['malachi', 'james', 'genesis', 'exodus']);
    expect(screen.getByRole('heading', { name: 'Partial matches' })).toBeTruthy();
    cleanup();
    finds({ results: [V('malachi', false), V('genesis', false)] });
    await typeIn(p, 'nothing holds it close');
    expect(cards(), 'the order is kept with the search').toEqual(['malachi', 'genesis']);
    pickOrder('Book order');
    expect(cards(), 'none close: every one, in order').toEqual(['genesis', 'malachi']);
  });

  it('the order holds while the query is refined and starts over once the box is cleared', async () => {
    finds({ results: verses(3) });
    const p = props({ settings: { searchCorpus: 'scriptures' } });
    const r = await typeIn(p, 'faith');
    pickOrder('Book order');
    r.rerender(<SearchScreen {...p} query="faith works" />);
    await settle();
    expect(order()).toBe('Book order');
    r.rerender(<SearchScreen {...p} query="" />);
    await settle();
    r.rerender(<SearchScreen {...p} query="grace" />);
    await settle();
    expect(order()).toBe('Relevance');
  });

  it('the order sheet stays open while a search runs again under it', async () => {
    finds({ results: verses(3) });
    const p = props({ settings: { searchCorpus: 'scriptures' } });
    const r = await typeIn(p, 'shepherd');
    click('.srch-list-head .ui-tool');
    engine().search = vi.fn(() => new Promise(() => {}));
    r.rerender(<SearchScreen {...p} query="shepherds" />);
    await settle();
    expect(document.querySelectorAll('.select-sheet-option')).toHaveLength(2);
  });
});

describe('a side that does not say the word', () => {
  const RAPTURE = { said: 1, lacks: { scriptures: ['rapture'], volumes: [] }, parsedTerms: ['rapture'] };

  it('says so over the verses about it, which need no word on why, and shows nothing of the other side', async () => {
    finds({ ...RAPTURE, results: verses(3).concat(letters('answers', 3)) });
    const p = props({ settings: { searchCorpus: 'scriptures' }, onSettingsChange: vi.fn() });
    const r = await typeIn(p, 'rapture');
    expect(lines()).toEqual(['No verse has the word “rapture”. These verses are about it.']);
    expect(status()).toBe('No verse has the word “rapture”. These verses are about it. 3 verses.');
    expect(document.querySelector('.stub-card').getAttribute('data-why')).toBe('');
    expect(sections()).toEqual([]);
    expect(cards().some((c) => /answers/.test(c))).toBe(false);
    r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'volumes' }} query="rapture" />);
    expect(lines(), 'the Volumes say it').toEqual([]);
    expect(document.querySelector('.stub-card').getAttribute('data-why')).toBe('undefined');
    expect(sections()).toEqual([]);
  });

  it('beside other words, it shows results for those', async () => {
    finds({ results: verses(2), parsedTerms: ['rapture', 'church'], lacks: { scriptures: ['rapture'], volumes: [] } });
    await typeIn(props({ settings: { searchCorpus: 'scriptures' } }), 'rapture church');
    expect(lines()).toEqual(['No verse has the word “rapture”. Showing results for the other words.']);
  });

  it('a passage found by its name is the Bible’s, whatever its words; the Volumes say when they have none of them', async () => {
    const named = { parsed: { kind: 'named-passage', bookId: 'luke', bookTitle: 'Luke', chapter: 19, verseStart: 1, verseEnd: 10, label: 'zacchaeus' }, said: 1, parsedTerms: ['zacchaeus'], results: verses(2) };
    finds({ ...named, lacks: { scriptures: ['zacchaeus'], volumes: ['zacchaeus'] } });
    const p = props({ settings: { searchCorpus: 'volumes' } });
    const r = await typeIn(p, 'zacchaeus');
    expect(lines()).toEqual(['Nothing in the Volumes has the word “zacchaeus”.']);
    expect(texts('.stub-direct, .stub-card'), 'no card or verse of the Bible').toEqual([]);
    r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'scriptures' }} query="zacchaeus" />);
    expect(lines()).toEqual([]);
  });

  it('with nothing at all it shows the nearest of its own side', async () => {
    const near = { score: 0, meaning: 0.8, doc: { ...verses(1, 'james')[0].doc } };
    Object.assign(engine(), { nearest: vi.fn(() => Promise.resolve([near])), whenMeaningReady: () => Promise.resolve(true) });
    finds({ results: letters('v2', 2), parsedTerms: ['tithing'] });
    await typeIn(props({ settings: { searchCorpus: 'scriptures' } }), 'tithing');
    expect(engine().nearest).toHaveBeenCalledWith('tithing', expect.objectContaining({ corpus: 'scriptures', scope: null }));
    expect(lines()).toEqual(['Nothing for “tithing” in the Bible. These verses are about it.']);
    expect(cards()).toEqual(['james 1:1']);
  });

  it('the place he came from says its name, and asks for the nearest in it', async () => {
    Object.assign(engine(), { nearest: vi.fn(() => Promise.resolve([])) });
    finds({ results: letters('v2', 3) });
    await typeIn(props({ searchContext: ONE, searchScope: ONE }), 'zeal');
    expect(engine().nearest).toHaveBeenCalledWith('zeal', expect.objectContaining({ corpus: 'all', scope: ONE }));
    expect(lines()).toEqual(['Nothing for “zeal” in Volume One.']);
    expect(cards()).toEqual([]);
  });
});

describe('a side whose texts did not load', () => {
  const NO_BIBLE = { without: ['scriptures'], lacks: { scriptures: ['vineyard'], volumes: [] }, parsedTerms: ['vineyard'], said: 1 };
  const empty = () => texts('.ui-empty');

  it('All says so over the other side, and its own tab in place of "No verse has the word"', async () => {
    finds({ ...NO_BIBLE, results: letters('v7', 2) });
    const p = props({ onSettingsChange: vi.fn() });
    const r = await typeIn(p, 'vineyard');
    expect(lines()).toEqual(['Couldn’t load the Bible. Try again.']);
    expect(status()).toBe('Couldn’t load the Bible. Try again. 2 in the Volumes.');
    r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'scriptures' }} query="vineyard" />);
    expect(lines()).toEqual([]);
    expect(empty()).toEqual([expect.stringContaining('Couldn’t load the Bible')]);
    expect(status()).toBe('Couldn’t load the Bible.');
    r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'volumes' }} query="vineyard" />);
    expect(lines(), 'the Volumes were searched').toEqual([]);
    expect(empty()).toEqual([]);
  });

  it('with nothing in the other side either, it does not say that nothing was found', async () => {
    finds({ ...NO_BIBLE, absent: ['vineyard'] });
    await typeIn(props(), 'vineyard');
    expect(lines()).toEqual(['Couldn’t load the Bible. Try again.']);
  });

  it.each([['a tap on "Try again"', () => click('.srch-line button', 'Try again')], ['the signal back', () => window.dispatchEvent(new Event('online'))]])('%s loads it and searches again', async (_how, again) => {
    finds({ ...NO_BIBLE, results: letters('v7', 1) });
    await typeIn(props(), 'vineyard');
    engine().init = vi.fn(() => Promise.resolve(true));
    finds({ results: verses(1), lacks: { scriptures: [], volumes: [] } });
    await act(async () => { again(); });
    await settle();
    expect(engine().init).toHaveBeenCalledTimes(1);
    expect(cards()).toEqual(['john 1:1']);
    expect(lines()).toEqual([]);
  });

  it('a search come back to is run again when its text has come meanwhile', async () => {
    finds({ ...NO_BIBLE, results: letters('v7', 1) });
    (await typeIn(props(), 'vineyard')).unmount();
    let built;
    engine().getState = () => ({ ready: false });
    engine().init = vi.fn(() => new Promise((res) => { built = res; }));
    finds({ results: verses(1), lacks: { scriptures: [], volumes: [] } });
    render(<SearchScreen {...props()} query="vineyard" />);
    await act(async () => { built(); });
    await settle();
    expect(cards()).toEqual(['john 1:1']);
  });
});

describe('the line that says what was searched', () => {
  const said = async (r, q, more) => { finds({ results: letters('v7', 2), ...r }); const x = await typeIn(props(more), q); const out = lines(); return { out, close: x.unmount }; };

  it('a topic taken out of a question, and all the words one tap away', async () => {
    const p = props();
    finds({ results: letters('v7', 2), asked: { topic: 'forgiveness', side: 'scriptures' } });
    const r = await typeIn(p, 'what does the bible say about forgiveness');
    expect(lines()).toEqual(['Showing forgiveness. Search all the words']);
    finds({ results: letters('v7', 2) });
    fireEvent.click(screen.getByRole('button', { name: 'Search all the words' }));
    await settle();
    expect(searches()[0][1].asTyped).toBe(true);
    expect(lines()).toEqual([]);
    r.rerender(<SearchScreen {...p} query="what does the bible say about mercy" />);
    await settle();
    expect(searches()[1][1].asTyped, 'the next question is read as one again').toBe(false);
  });

  it('the letters of a date, or the nearest where none is from it', async () => {
    for (const [dated, line] of [
      [{ label: 'August 2004', exact: true, n: 2 }, 'The 2 letters of August 2004.'],
      [{ label: '2004', exact: true, n: 1 }, 'The letter of 2004.'],
      [{ label: 'September 3, 2011', exact: false, n: 3 }, 'No letter is from September 3, 2011. These are the nearest.'],
    ]) expect((await said({ dated }, 'august 2004').then((x) => { x.close(); return x.out; }))).toEqual([line]);
  });

  it('an everyday word, a slip put right, a word no text holds, a quote no text holds, a near spelling', async () => {
    const all = [
      [{ asked: { topic: 'homosexuality', side: null, from: 'gay' } }, 'gay', 'Showing homosexuality for “gay”. Search “gay” itself'],
      [{ corrections: [{ from: 'sheperd', to: 'shepherd' }] }, 'my Sheperd', 'Showing my shepherd for “my Sheperd”.'],
      [{ absent: ['york'] }, 'new york', 'No text has the word “york”. Showing results for the other words.'],
      [{ absent: ['covid', 'vaccine'] }, 'covid vaccine lies', 'No text has the words “covid” or “vaccine”. Showing results for the other words.'],
      [{ lost: ['zorbplex'] }, 'zorbplex faith', 'No text has the word “zorbplex”. Showing results for the other words.'],
      [{ absent: ['tiene'], lost: ['oidos', 'oiga', 'yque'] }, 'el que tiene oidos oiga yque', 'No text has most of these words. Showing results for the other words.'],
      [{ absent: ['feedback'], parsedTerms: ['feedback'] }, 'feedback', 'No text has the word “feedback”. These are the nearest by meaning.'],
      [{ absent: ['prosecution'], instead: [{ from: 'prosecution', to: 'persecution' }] }, 'christian prosecution', 'No text has the word “prosecution”. Search christian persecution instead.'],
      [{ absent: ['dessert'], instead: [{ from: 'dessert', to: 'desert' }], corrections: [{ from: 'shephard', to: 'shepherd' }] }, 'shephard dessert', 'No text has the word “dessert”. Search shepherd desert instead.'],
      [{ unquoted: 'love thy enemy' }, '"love thy enemy"', 'No exact match for “love thy enemy”. Showing results for its words.'],
      [{ nearWords: [{ from: 'fiath', to: 'faith' }] }, 'zorbplex fiath', 'Did you mean zorbplex faith?'],
      [{}, 'shepherd', undefined],
    ];
    for (const [r, q, line] of all) {
      const { out, close } = await said(r, q);
      expect(out, q).toEqual(line ? [line] : []);
      if (line) expect(status()).toContain(line);
      close();
    }
  });

  it('a word no text holds yet, still being typed, is left be until the typing is done', async () => {
    window.addRecentSearch = () => [];
    engine().suggest = () => [{ kind: 'word', label: 'Photograph', hint: '', query: 'photograph' }];
    finds({ results: letters('v7', 2), lost: ['photosyn'] });
    await typeIn(props(), 'plants photosyn');
    expect(lines()).toEqual([]);
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(lines()).toEqual(['No text has the word “photosyn”. Showing results for the other words.']);
  });

  it('a tap on an offered spelling searches it', async () => {
    const onQueryChange = vi.fn();
    await said({ absent: ['prosecution'], instead: [{ from: 'prosecution', to: 'persecution' }] }, 'christian prosecution', { onQueryChange });
    fireEvent.click(screen.getByRole('button', { name: 'christian persecution' }));
    expect(onQueryChange).toHaveBeenCalledWith('christian persecution');
  });

  it('small words alone say why nothing is listed', async () => {
    const { out } = await said({ results: [], stopWordsOnly: true }, 'the');
    expect(out).toEqual(['“the” is in nearly every verse and letter. Add another word to search.']);
    expect(document.querySelector('.srch-quick-chip')).toBeNull();
  });
});

describe('a place typed', () => {
  const direct = () => texts('.stub-direct');

  it('a verse quotes itself in the reader’s edition, a range its first verses, a chapter its title, a book its length', async () => {
    window.resolveVerseText = (x) => (x.bookId === 'john' && x.chapter === 3 ? ({ 16: 'For God so loved the world', 17: 'For God did not send His Son', 18: 'He who believes' })[x.verse] || '' : '');
    window.BIBLE_KJV = { john: { 3: [{ n: 16, text: 'KJV For God so loved the world' }] } };
    const had = globalThis.BOOKS;
    globalThis.BOOKS = { john: { id: 'john', chapters: [{ num: 1, title: 'The Word' }, { num: 2, title: '' }, { num: 3, title: 'You Must Be Born Again' }, { num: 14 }] } };
    const john = { kind: 'ref-bible', bookId: 'john', bookTitle: 'John', chapter: 3 };
    try {
      for (const [ref, card, settings] of [
        [{ ...john, verseStart: 16 }, 'John 3:16 | For God so loved the world'],
        [{ ...john, verseStart: 16 }, 'John 3:16 | KJV For God so loved the world', { translation: 'kjv' }],
        [{ ...john, verseStart: 16, verseEnd: 18 }, 'John 3:16-18 | For God so loved the world For God did not send His Son He who believes'],
        [john, 'John 3 | You Must Be Born Again'],
        [{ ...john, chapterEnd: 5 }, 'John 3-5 | '],
        [{ ...john, chapter: 14, verseStart: 1, chapterEnd: 16, verseEnd: 33 }, 'John 14:1-16:33 | '],
        [{ kind: 'named-passage', bookId: 'john', bookTitle: 'John', chapter: 9, verseStart: 1, label: 'blind man' }, 'John 9:1 | '],
        [{ kind: 'ref-book', bookId: 'john', bookTitle: 'John' }, 'John | 4 chapters'],
      ]) {
        finds({ parsed: ref });
        const r = await typeIn(props({ settings: settings || {} }), 'x ' + card);
        expect(direct()).toEqual([card]);
        expect(status()).toBe(card.split(' | ')[0] + '.');
        r.unmount();
      }
    } finally {
      delete window.resolveVerseText; delete window.BIBLE_KJV;
      if (had) globalThis.BOOKS = had; else delete globalThis.BOOKS;
    }
  });

  it('typed with its translation, it quotes that one and opens in it; one the app has not says so', async () => {
    const g = /** @type {any} */ (globalThis);
    window.resolveVerseText = () => 'And behold, I am coming quickly';
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV', desc: 'New King James Version' }, { id: 'kjv', label: 'KJV', desc: 'King James Version 1769' }];
    g.BIBLE_KJV = { revelation: { 22: [{ n: 12, text: 'And, behold, I come quickly' }] } };
    const shown = g.SrchCard, said = [];
    g.SrchCard = (/** @type {any} */ p) => { if (p.isDirect) said.push(p.entry.__trans); return shown(p); };
    try {
      for (const [q, card, trans, edition] of [
        ['rev 22:12 kjv', 'And, behold, I come quickly', 'KJV', 'kjv'],
        ['rev 22:12', 'And behold, I am coming quickly', 'NKJV', undefined],
        ['rev 22:12 niv', 'And behold, I am coming quickly', 'NKJV · NIV is not in the app', undefined],
      ]) {
        finds({ parsed: { kind: 'ref-bible', bookId: 'revelation', bookTitle: 'Revelation', chapter: 22, verseStart: 12 } });
        const p = props({ onSelect: vi.fn() }), r = await typeIn(p, q);
        expect([direct()[0], said[said.length - 1]], q).toEqual(['Revelation 22:12 | ' + card, trans]);
        click('.stub-direct');
        expect(p.onSelect.mock.calls[0][0].ref.edition, q).toBe(edition);
        r.unmount();
      }
    } finally { delete window.resolveVerseText; delete g.TRANSLATION_OPTIONS; delete g.BIBLE_KJV; }
  });

  it('a verse typed by the number his own Bible prints is found where the page has it: the WEB’s Romans 14:24', async () => {
    const g = /** @type {any} */ (globalThis), had = g.BOOKS;
    const verses = (...ns) => [{ verses: ns.map((n) => ({ n })) }];
    g.BOOKS = { romans: { id: 'romans', title: 'Romans', chapters: [{ num: 14, sections: verses(22, 23) }, { num: 16, sections: verses(24, 25, 26, 27) }] } };
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'web', label: 'WEB' }];
    g.BIBLE_WEB = { romans: { 14: [23, 24, 25, 26].map((n) => ({ n, text: 'web ' + n })), 16: [{ n: 24, text: 'web 16:24' }] } };
    window.resolveVerseText = (x) => (x.chapter === 14 && x.verse > 23 ? '' : 'nkjv ' + x.verse);
    window.translateVerse = translateVerse;
    try {
      for (const [q, translation, card, said, verse] of [
        ['romans 14:24', 'web', 'Romans 16:25 | web 24', [], { chapter: 16, verseStart: 25 }],
        ['romans 14:24-26', 'web', 'Romans 16:25-27 | web 24 web 25 web 26', [], { chapter: 16, verseStart: 25, verseEnd: 27 }],
        ['romans 14:24 web', 'nkjv', 'Romans 16:25 | web 24', [], { chapter: 16, verseStart: 25, edition: 'web' }],
        ['romans 14:24', 'nkjv', 'Romans 14 | ', ['There is no Romans 14:24. Romans 14 has 23 verses.'], { chapter: 14 }],
      ]) {
        finds({ parsed: { kind: 'ref-bible', bookId: 'romans', bookTitle: 'Romans', chapter: 14, verseStart: 24, ...(/-26/.test(q) ? { verseEnd: 26 } : {}) } });
        const p = props({ settings: { translation }, onSelect: vi.fn() }), r = await typeIn(p, q);
        expect([direct(), lines()], q + ' in the ' + translation).toEqual([[card], said]);
        click('.stub-direct');
        expect(p.onSelect.mock.calls[0][0].ref).toMatchObject(verse);
        r.unmount();
      }
    } finally {
      delete window.resolveVerseText; delete window.translateVerse; delete g.TRANSLATION_OPTIONS; delete g.BIBLE_WEB;
      if (had) g.BOOKS = had; else delete g.BOOKS;
    }
  });

  /* Corbin 2026-12-24: "No cross contamination, except for searching in 'all'". */
  it('its card leads under All and its own tab alone, over the texts that say the words', async () => {
    const shown = async (/** @type {string} */ tab) => {
      finds({ parsed: { kind: 'named-passage', bookId: 'matthew', bookTitle: 'Matthew', chapter: 28, label: 'resurrection' }, results: letters('v1', 2).concat(verses(1)) });
      const r = await typeIn(props({ settings: { searchCorpus: tab } }), 'the resurrection');
      const out = texts('.stub-direct, .stub-card'); r.unmount(); return out;
    };
    const verse = verses(1)[0].doc.ref;
    expect(await shown('volumes')).toEqual(['v1-0', 'v1-1']);
    expect(await shown('scriptures')).toEqual(['Matthew 28 | ', verse]);
    expect((await shown('all')).sort()).toEqual(['Matthew 28 | ', verse, 'v1-0', 'v1-1'].sort());
  });

  it('a verse typed under the Volumes shows the letters that cite it, or that none does; a letter typed under the Bible is not there', async () => {
    const JOHN = { kind: 'ref-bible', bookId: 'john', bookTitle: 'John', chapter: 3, verseStart: 16 };
    window.VERSE_CITES = {};
    try {
      finds({ parsed: JOHN });
      const r = await typeIn(props({ settings: { searchCorpus: 'volumes' } }), 'john 3:16');
      expect(direct()).toEqual([]);
      expect(lines()).toEqual(['Nothing for “john 3:16” in the Volumes.']);
      r.unmount();
      finds({ parsed: { kind: 'ref-letter', volumeId: 'v7', letterNum: 1, label: 'Volume Seven · Letter 1' } });
      await typeIn(props({ settings: { searchCorpus: 'scriptures' } }), 'volume 7 letter 1');
      expect(direct()).toEqual([]);
      expect(lines()).toEqual(['Nothing for “volume 7 letter 1” in the Bible.']);
    } finally { delete window.VERSE_CITES; }
  });

  it('the file of the letters that quote a verse did not come: the Volumes say so and ask again, instead of an empty page', async () => {
    const fails = () => act(async () => { [...document.querySelectorAll('script[src*="verse-cites"]')].pop().dispatchEvent(new Event('error')); });
    finds({ parsed: { kind: 'ref-bible', bookId: 'john', bookTitle: 'John', chapter: 3, verseStart: 16 } });
    const r = await typeIn(props({ settings: { searchCorpus: 'volumes' } }), 'john 3:16');
    await fails();
    expect(texts('.ui-empty-title')).toEqual(['Couldn’t load the letters']);
    expect(status()).toBe('Couldn’t load the letters.');
    click('.ui-empty button', 'Try again');
    expect(texts('.ui-empty-title')).toEqual([]);
    await fails();
    expect(texts('.ui-empty-title'), 'and says it again').toEqual(['Couldn’t load the letters']);
    r.rerender(<SearchScreen {...props({ settings: { searchCorpus: 'all' } })} query="john 3:16" />);
    await settle();
    expect(texts('.ui-empty-title'), 'of the Volumes alone').toEqual([]);
  });

  it('what the box offers is asked for of the tab\u2019s own side', async () => {
    const asked = async (/** @type {string} */ tab) => {
      engine().suggest = vi.fn(() => []);
      const r = await typeIn(props({ settings: { searchCorpus: tab } }), 'a man');
      const o = engine().suggest.mock.calls.at(-1)[1]; r.unmount();
      return [o.side, o.places.some((/** @type {any} */ x) => x.label === 'Volume Three'), o.places.some((/** @type {any} */ x) => x.label === 'The Bible'), o.places.some((/** @type {any} */ x) => x.label === 'Bookmarks')];
    };
    expect(await asked('all')).toEqual(['', true, true, true]);
    expect(await asked('volumes')).toEqual(['volumes', true, false, true]);
    expect(await asked('scriptures')).toEqual(['scriptures', false, true, true]);
  });

  it('one letter is no search yet: the page is as it was with an empty box', async () => {
    await typeIn(props(), 'j');
    expect(screen.getByRole('heading', { level: 2, name: 'Search everything' })).toBeTruthy();
    expect(engine().search).not.toHaveBeenCalled();
    expect(lines()).toEqual([]);
  });

  it('a chapter the Bible does not have is said, and the book is offered', async () => {
    const had = window.BOOKS;
    window.BOOKS = /** @type {any} */ ({ genesis: { id: 'genesis', title: 'Genesis', chapters: [{ num: 1, sections: [{ verses: [{ n: 1, text: 'In the beginning' }] }] }] } });
    finds({ parsed: { kind: 'ref-bible', bookId: 'genesis', bookTitle: 'Genesis', chapter: 99, verseStart: 99 } });
    await typeIn(props(), 'genesis 99:99');
    expect(lines()).toEqual(['There is no Genesis 99. Genesis has 1 chapter.']);
    expect(direct()).toEqual(['Genesis | 1 chapter']);
    window.BOOKS = had;
  });

  it('Enter opens a place typed by its reference, once it is answered; anything with more to choose from stays', async () => {
    const JOHN = { kind: 'ref-bible', bookId: 'john', bookTitle: 'John', chapter: 3, verseStart: 16 };
    const enter = async (/** @type {any} */ found, /** @type {string} */ q) => {
      finds(found);
      const p = props({ onSelect: vi.fn() }), r = await typeIn(p, q);
      fireEvent.keyDown(box(), { key: 'Enter' });
      await settle();
      const opened = p.onSelect.mock.calls.map((/** @type {any[]} */ c) => c[0].__label); r.unmount();
      return opened;
    };
    expect(await enter({ parsed: JOHN }, 'john 3:16')).toEqual(['John 3:16']);
    expect(await enter({ parsed: { kind: 'ref-book', bookId: 'john', bookTitle: 'John' } }, 'john'), 'a book').toEqual([]);
    expect(await enter({ parsed: { ...JOHN, twin: { bookId: '1-john', bookTitle: '1 John' } } }, 'john 3:16'), 'one of two books').toEqual([]);
    expect(await enter({ parsed: JOHN, results: verses(2) }, 'john 3:16'), 'words too').toEqual([]);
    expect(await enter({ results: verses(2) }, 'still waters'), 'words').toEqual([]);
    // pressed before the answer: it opens as that comes, and not when a key was typed since
    const p = props({ onSelect: vi.fn() });
    finds({ parsed: JOHN });
    const r = render(<SearchScreen {...p} query="john 3:17" />);
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(p.onSelect).not.toHaveBeenCalled();
    await settle();
    expect(p.onSelect).toHaveBeenCalledTimes(1);
    r.unmount();
    const typedOn = props({ onSelect: vi.fn() }), r2 = render(<SearchScreen {...typedOn} query="john 3:18" />);
    fireEvent.keyDown(box(), { key: 'Enter' });
    r2.rerender(<SearchScreen {...typedOn} query="john 3:17-18" />);
    await settle();
    expect(typedOn.onSelect).not.toHaveBeenCalled();
  });

  it('a letter that is not there is said, with no card', async () => {
    window.VotSearchData = { BOOK_DISPLAY: {}, SYNONYM_MAP: {}, VOLUME_COLLECTIONS: [{ id: 'v7', screen: 'vot-seven-letter', dataVar: 'T_L7', label: 'Volume Seven' }] };
    window.T_L7 = [{ id: 'a', num: 1, title: 'One' }, { id: 'b', num: 2, title: 'Two' }];
    finds({ parsed: { kind: 'ref-letter', volumeId: 'v7', letterNum: 99, label: 'Volume Seven · Letter 99' } });
    await typeIn(props(), 'volume 7 letter 99');
    expect(lines()).toEqual(['Volume Seven has no Letter 99 (it runs 1 to 2).']);
    expect(direct()).toEqual([]);
    delete window.T_L7;
  });

  it('a page of the app named whole opens it, and Back is asked to come here', async () => {
    finds({ results: letters('v3', 2) });
    const p = props({ onOpenPlace: vi.fn() });
    await typeIn(p, 'volume 3');
    expect(texts('.srch-place-named .ui-row')).toEqual(['Volume ThreeOpen']);
    click('.srch-place-named button');
    expect(p.onOpenPlace).toHaveBeenCalledTimes(1);
    expect(typeof p.onOpenPlace.mock.calls[0][0]).toBe('string');
    cleanup();
    await typeIn(p, 'the third volume of truth');
    expect(document.querySelector('.srch-place-named')).toBeNull();
  });
});

describe('nothing found', () => {
  it('waits for the typing to rest before it says so, and the next key takes it back', async () => {
    answers((q) => ({ results: q === 'feast' ? letters('v1', 2) : [] }));
    const p = props();
    const r = await typeIn(p, 'fe', 200);
    expect(lines()).toEqual([]);
    r.rerender(<SearchScreen {...p} query="feast" />);
    await settle();
    expect(cards()).toHaveLength(2);
    r.rerender(<SearchScreen {...p} query="fe" />);
    await settle(200);
    expect(cards(), 'the list stands meanwhile').toHaveLength(2);
    await settle(700);
    expect(lines()).toEqual(['Nothing for “fe”. Try another word for it, or a place such as John 3:16.']);
  });

  it('offers the picks and Answers, not the recent searches', async () => {
    window.getRecentSearches = () => ['mercy seat'];
    const p = props({ onQueryChange: vi.fn(), onOpenAnswers: vi.fn() });
    await typeIn(p, 'zzqqxx nothing');
    expect(document.querySelector('.srch-recent')).toBeNull();
    click('.srch-quick-chip', 'Armor of God');
    expect(p.onQueryChange).toHaveBeenCalledWith('Armor of God');
    click('.ui-row', 'Answers Only God Can Give');
    expect(p.onOpenAnswers).toHaveBeenCalledWith('zzqqxx nothing');
  });

  it('says a word no text holds, and offers a slip put right or a book’s name', async () => {
    finds({ absent: ['pork'], parsedTerms: ['pork'] });
    let r = await typeIn(props(), 'pork');
    expect(lines()).toEqual(['No text has the word “pork”. Try another word for it, or a place such as John 3:16.']);
    r.unmount();
    finds({ absent: ['dessert'], parsedTerms: ['dessert'], instead: [{ from: 'dessert', to: 'desert' }] });
    r = await typeIn(props(), 'dessert');
    expect(lines()).toEqual(['No text has the word “dessert”. Search desert instead.']);
    r.unmount();
    window.VotSearchData = { BOOK_DISPLAY: { genesis: 'Genesis' }, SYNONYM_MAP: {} };
    engine().fuzzyBookSuggest = (q) => (/^gen/.test(q) ? 'genesis' : null);
    finds({ parsedTerms: ['gensis'] });
    const onQueryChange = vi.fn();
    r = await typeIn(props({ onQueryChange }), 'gensis');
    expect(lines()).toEqual(['Nothing for “gensis”. Did you mean Genesis?']);
    fireEvent.click(screen.getByRole('button', { name: 'Genesis' }));
    expect(onQueryChange).toHaveBeenCalledWith('Genesis');
    r.unmount();
    finds({ absent: ['genetics'], parsedTerms: ['genetics'] });
    await typeIn(props(), 'genetics');
    expect(lines()[0], 'a real word is no slip of a book’s name').not.toContain('Genesis');
  });

  it('offers fewer of the words, when those find something, and the nearest by meaning above the floor', async () => {
    const near = [{ meaning: 0.75, doc: verses(1, 'genesis')[0].doc }, { meaning: 0.69, doc: verses(1, 'job')[0].doc }];
    Object.assign(engine(), { nearest: vi.fn(() => Promise.resolve(near)), knows: (w) => w !== 'photosynthesis' });
    answers((q) => ({ results: q === 'seven trumpets' ? verses(1) : [], parsedTerms: ['seven', 'trumpets', 'photosynthesis'] }));
    const onQueryChange = vi.fn();
    await typeIn(props({ onQueryChange }), '"seven trumpets" +photosynthesis');
    expect(lines()).toEqual(['Nothing for “"seven trumpets" +photosynthesis”. Try fewer words: seven trumpets']);
    expect(screen.getByRole('heading', { name: 'Nearest by meaning' })).toBeTruthy();
    expect(cards()).toEqual(['genesis 1:1']);
    fireEvent.click(screen.getByRole('button', { name: 'seven trumpets' }));
    expect(onQueryChange).toHaveBeenCalledWith('seven trumpets');
    cleanup();
    answers(() => ({ results: [], parsedTerms: ['seven'] }));
    engine().nearest = () => Promise.resolve([]);
    await typeIn(props(), 'seven photosynthesis');
    expect(lines(), 'fewer words that find nothing either are not offered').toEqual(['Nothing for “seven photosynthesis”. Try another word for it, or a place such as John 3:16.']);
  });
});

describe('what is offered as it is typed', () => {
  const SAB = [
    { kind: 'word', label: 'Sabbath', hint: 'Search the word', query: 'sabbath' },
    { kind: 'passage', label: 'Remember the Sabbath day', hint: 'Exodus 20:8', query: 'exodus 20:8' },
    { kind: 'text', label: 'Sabbath Peace', hint: 'Words To Live By', doc: letters('wtlb1', 1)[0].doc },
    { kind: 'place', label: 'Bookmarks', hint: 'Open', go: 'bookmarks-index' },
  ];
  const typed = async (more, q = 'sab') => { engine().suggest = vi.fn(() => SAB); return typeIn(props(more), q); };

  it('a tap opens the thing itself; a word goes in the box', async () => {
    window.addRecentSearch = vi.fn(() => []);
    engine().parse = vi.fn(() => ({ kind: 'ref-bible', bookId: 'exodus' }));
    let q = 'sab';
    const p = { onQueryChange: (v) => { q = v; }, onSelect: vi.fn(), onOpenPlace: vi.fn() };
    const r = await typed(p);
    expect(texts('.srch-suggest-item')).toEqual(['SabbathSearch the word', 'Remember the Sabbath dayExodus 20:8', 'Sabbath PeaceWords To Live By', 'BookmarksOpen']);
    click('.srch-suggest-item', 'Remember');
    expect(p.onSelect).toHaveBeenLastCalledWith({ __direct: true, ref: { kind: 'ref-bible', bookId: 'exodus' } }, [], '', []);
    click('.srch-suggest-item', 'Sabbath Peace');
    expect(p.onSelect).toHaveBeenLastCalledWith({ doc: SAB[2].doc }, [], '', []);
    expect(window.addRecentSearch.mock.calls.map((c) => c[0]), 'kept by name').toEqual(['Remember the Sabbath day', 'Sabbath Peace']);
    click('.srch-suggest-item', 'Bookmarks');
    expect(p.onOpenPlace).toHaveBeenCalledWith('bookmarks-index');
    click('.srch-suggest-item', 'Search the word');
    expect(q).toBe('sabbath');
    r.rerender(<SearchScreen {...props(p)} query={q} />);
    expect(listOpen(), 'a pick is the typing done').toBe(false);
    expect(document.activeElement).not.toBe(box());
  });

  it('stands in the page while the results under it are scrolled or tapped; Enter, Escape and the clear button close it', async () => {
    window.addRecentSearch = vi.fn(() => []);
    finds({ results: letters('v1', 2) });
    const onQueryChange = vi.fn();
    await typed({ onQueryChange });
    act(() => { box().focus(); });
    act(() => { document.querySelector('.screen-scroll').dispatchEvent(new Event('scroll')); box().blur(); });
    expect(listOpen()).toBe(true);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => { box().dispatchEvent(esc); });
    expect([listOpen(), esc.defaultPrevented, onQueryChange.mock.calls.length], 'closed, the words left alone').toEqual([false, true, 0]);
    cleanup();
    await typed({ onQueryChange });
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(onQueryChange, 'the option the arrow is on').toHaveBeenLastCalledWith('sabbath');
    cleanup();
    await typed({});
    act(() => { box().focus(); });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect([listOpen(), document.activeElement === box()], 'closed, and the keyboard put away').toEqual([false, false]);
    expect(window.addRecentSearch).toHaveBeenLastCalledWith('sab');
    expect(box().getAttribute('enterkeyhint')).toBe('search');
  });

  it('is a listbox the box walks with the arrow keys, round from either end', async () => {
    await typed({});
    const options = screen.getAllByRole('option');
    expect([box().getAttribute('aria-expanded'), box().getAttribute('aria-autocomplete'), box().getAttribute('aria-controls')]).toEqual(['true', 'list', screen.getByRole('listbox').id]);
    expect(box().getAttribute('aria-activedescendant')).toBeNull();
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(box().getAttribute('aria-activedescendant')).toBe(options[0].id);
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    expect(box().getAttribute('aria-activedescendant')).toBe(options[3].id);
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(box().getAttribute('aria-activedescendant')).toBe(options[0].id);
  });

  it('leaves out what is typed already, and none is offered for a long line', async () => {
    await typed({}, 'Sabbath ');
    expect(texts('.srch-suggest-label')).toEqual(['Remember the Sabbath day', 'Sabbath Peace', 'Bookmarks']);
    cleanup();
    await typed({}, 'a sabbath rest remains for the people of God');
    expect(listOpen()).toBe(false);
  });

  it('is there while the index is still built, and "/" lists the shortcuts by their plain names', async () => {
    Object.assign(engine(), { getState: () => ({ ready: false, building: true }), init: () => new Promise(() => {}) });
    await typed({});
    expect(listOpen()).toBe(true);
    cleanup();
    engine().suggest = () => [{ kind: 'command', label: 'Open settings', query: '/settings' }, { kind: 'command', label: 'Random verse or letter', query: '/random' }, { kind: 'command', label: 'Clear current search', query: '/clear' }];
    await typeIn(props(), '/');
    expect(texts('.srch-suggest-item')).toEqual(['Surprise me/random', 'Settings/settings']);
  });

  it('is asked with the app’s own pages and what the reader has read', async () => {
    window.HistoryStore = { list: () => [{ key: 'lt:wtlb1-0', ts: 1 }] };
    await typed({ settings: { historyEnabled: true } });
    const o = engine().suggest.mock.calls[0][1];
    expect(o.places.some((x) => x.go === 'history')).toBe(true);
    expect([o.seen(SAB[2].doc), o.seen({ kind: 'letter', letterId: 'z' })]).toEqual([1, 0]);
    expect(o.where({ kind: 'letter', volumeId: 'v3' })).toBe('Volume Three');
    cleanup();
    await typed({ settings: { historyEnabled: false } });
    const off = engine().suggest.mock.calls[0][1];
    expect([off.places.some((x) => x.go === 'history'), off.seen(SAB[2].doc)], 'history off: none of it').toEqual([false, 0]);
  });
});

describe('what the reader has read or marked', () => {
  it('comes a little sooner and says so; nothing with history off', async () => {
    const now = Date.now();
    window.HistoryStore = { list: () => [{ key: 'lt:v1-3', ts: now }] };
    window.BookmarkStore = { records: () => [{ id: 'b', hlKey: 'letter:v1-4:2' }] };
    finds({ results: letters('v1', 12) });
    const r = await typeIn(props({ settings: { searchCorpus: 'volumes', historyEnabled: true } }), 'love');
    expect(cards().slice(0, 4)).toEqual(['v1-0', 'v1-4 (marked)', 'v1-1', 'v1-3 (opened today)']);
    r.unmount();
    await typeIn(props({ settings: { searchCorpus: 'volumes', historyEnabled: false } }), 'loved');
    expect(cards().slice(0, 3), 'a mark is his own, whatever the history').toEqual(['v1-0', 'v1-4 (marked)', 'v1-1']);
  });

  /* A bookmark is a whole chapter since 12-26; the verse an older version made one on is still the verse he marked. */
  it('a verse bookmarked before a bookmark was a whole chapter is marked', async () => {
    window.BookmarkStore = { all: () => [{ id: 'b', hlKey: 'bible:john:3' }], records: () => [null, { id: 'b', hlKey: 'bible:john:3:5' }] };
    finds({ results: verses(12, 'john', 3) });
    await typeIn(props({ settings: { searchCorpus: 'scriptures', historyEnabled: true } }), 'love');
    expect(cards().filter((c) => /marked/.test(c))).toEqual(['john 3:5 (marked)']);
  });
});

describe('what a tapped card hands on', () => {
  it('its words, the search and the small words typed; the search is kept only if it found something', async () => {
    window.VotSearchData = { BOOK_DISPLAY: {}, SYNONYM_MAP: {}, STOP_WORDS_TRIMMED: new Set(['those']), STOP_WORDS: new Set(['those', 'who']) };
    window.addRecentSearch = vi.fn(() => []);
    finds({ parsedTerms: ['those', 'who', 'mourn'], results: letters('v7', 2) });
    const p = props({ onSelect: vi.fn(), settings: { historyEnabled: true } });
    let r = await typeIn(p, 'those who mourn');
    click('.stub-card', 'v7-0');
    expect(p.onSelect).toHaveBeenCalledWith(expect.objectContaining({ doc: expect.objectContaining({ title: 'v7-0' }) }), ['mourn'], 'those who mourn', ['those', 'who']);
    expect(window.addRecentSearch).toHaveBeenCalledWith('those who mourn');
    r.unmount();
    window.addRecentSearch.mockClear();
    finds({});
    r = await typeIn(p, 'zzyzxqw');
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(window.addRecentSearch, 'a dead search is not kept').not.toHaveBeenCalled();
    r.unmount();
    await typeIn(p, 'ἀγάπη'); // any script
    finds({ results: letters('v1', 1) });
    cleanup();
    await typeIn(p, 'ἀγάπη love');
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(window.addRecentSearch).toHaveBeenCalledWith('ἀγάπη love');
  });
});

describe('coming back to a search', () => {
  it('opens on its list at once, without searching again, and as it was left: the tab’s order, what was offered over it', async () => {
    finds({ results: verses(3) });
    engine().suggest = () => [{ kind: 'word', label: 'Rememberance', hint: '', query: 'remembrance' }];
    const p = props({ settings: { searchCorpus: 'scriptures' } });
    const first = await typeIn(p, 'remembered words');
    pickOrder('Book order');
    expect(listOpen()).toBe(true);
    first.unmount();
    const seen = [];
    const Frame = ({ children }) => { React.useLayoutEffect(() => { seen.push([cards().length, listOpen()]); }, []); return children; };
    const back = render(<Frame><SearchScreen {...p} query="remembered words" /></Frame>);
    expect(seen, 'in the first frame').toEqual([[3, true]]);
    expect(order()).toBe('Book order');
    await settle();
    expect(searches()).toHaveLength(1);
    act(() => { box().focus(); });
    fireEvent.keyDown(box(), { key: 'Escape' });
    back.unmount();
    const again = render(<SearchScreen {...p} query="remembered words" />);
    expect(listOpen(), 'closed when it was left closed').toBe(false);
    again.rerender(<SearchScreen {...p} query="remembered word" />);
    expect(listOpen(), 'open again once the query changes').toBe(true);
    again.rerender(<SearchScreen {...p} query="remembered words" />);
    fireEvent.change(box(), { target: { value: 'remembered word' } });
    expect(listOpen(), 'and for the same words typed again').toBe(true);
  });

  it('the meaning that comes late adds under the first texts, whose order stands', async () => {
    let ready;
    const E = engine();
    E.whenMeaningReady = vi.fn(() => new Promise((res) => { ready = res; }));
    const words = letters('v1', 6);
    E.search = vi.fn().mockResolvedValueOnce({ parsed: { kind: 'text' }, parsedTerms: [], results: words, meaningLater: true })
      .mockResolvedValue({ parsed: { kind: 'text' }, parsedTerms: [], results: letters('v9', 1).concat(words), meaningLater: false });
    const p = props();
    const r = await typeIn(p, 'nobody knows when');
    const before = cards();
    await act(async () => { ready(true); });
    await settle(0);
    expect(cards()).toEqual([...before, 'v9-0']);
    expect(screen.getByRole('heading', { name: 'More, by meaning' })).toBeTruthy();
    expect(status()).not.toMatch(/Searching/);
    r.unmount();
    render(<SearchScreen {...p} query="nobody knows when" />);
    expect(cards(), 'kept with the search').toEqual([...before, 'v9-0']);
  });

  /* Corbin 2026-12-31, "The correct search is buried at the bottom": what another Bible words as typed came after the list. */
  describe('what another Bible words as typed, come late', () => {
    const EBR = { score: 1, wording: 'ebr', words: 'He will keep thy life.', doc: { ...verses(1, 'james')[0].doc, ref: 'james 9:9', verseNum: 9, chapterNum: 9 } };
    const found = (/** @type {any[]} */ results, more = {}) => ({ parsed: { kind: 'text' }, parsedTerms: [], results, ...more });
    /** The same search, first without what is late; `ready` brings it. */
    async function late(/** @type {any} */ first) {
      /** @type {Record<string, any>} */ const ready = {};
      const E = engine();
      E.whenMeaningReady = vi.fn(() => new Promise((res) => { ready.meaning = res; }));
      E.whenWordings = vi.fn(() => new Promise((res) => { ready.others = res; }));
      E.search = vi.fn().mockResolvedValueOnce(found(letters('v1', 3), { othersLate: true, ...first }));
      await typeIn(props(), 'he will keep your life');
      return { E, bring: async (/** @type {string} */ what, /** @type {any} */ r) => { E.search.mockResolvedValue(r); await act(async () => { ready[what](true); }); await settle(0); } };
    }

    it('leads the list it belongs in, while he stands at the top', async () => {
      const { E, bring } = await late({});
      expect(cards()).toEqual(['v1-0', 'v1-1', 'v1-2']);
      await bring('others', found([EBR, ...letters('v1', 3)]));
      expect(cards()[0]).toBe('james 9:9');
      expect(cards()).toHaveLength(4);
      expect(E.search).toHaveBeenCalledTimes(2);
    });

    it('once he has scrolled, it comes under the list, which stays', async () => {
      const { bring } = await late({});
      /** @type {HTMLElement} */ (document.querySelector('.screen-scroll')).scrollTop = 300;
      await bring('others', found([EBR, ...letters('v1', 3)]));
      expect(cards()).toEqual(['v1-0', 'v1-1', 'v1-2', 'james 9:9']);
      expect(screen.getByRole('heading', { name: 'More' })).toBeTruthy();
    });

    it('with the meaning late too, each is waited for once', async () => {
      const { E, bring } = await late({ meaningLater: true });
      await bring('others', found([EBR, ...letters('v1', 3)], { meaningLater: true }));
      expect(cards()[0]).toBe('james 9:9');
      expect(E.whenMeaningReady).toHaveBeenCalledTimes(1);
      await bring('meaning', found([EBR, ...letters('v1', 3), ...letters('v9', 1)]));
      expect(E.search).toHaveBeenCalledTimes(3);
      expect(cards()[0]).toBe('james 9:9');
    });
  });

  /* B2; 12-22: a reload, or a tab whose search was not the last one run, is not a new search. */
  it('lands at the top for a new search or another tab, and where he was for one come back to', async () => {
    const proto = Element.prototype;
    const had = Object.getOwnPropertyDescriptor(proto, 'scrollTo');
    const scrollTo = vi.fn();
    proto.scrollTo = scrollTo;
    const at = () => { const c = scrollTo.mock.calls.map((x) => x[0].top); scrollTo.mockClear(); return c; };
    try {
      finds({ results: letters('v1', 3).concat(verses(2)) });
      const p = props();
      const r = await typeIn(p, 'forgive one another');
      expect(at()).toEqual([0]);
      r.rerender(<SearchScreen {...p} settings={{ searchCorpus: 'volumes' }} query="forgive one another" />);
      expect(at(), 'another tab').toEqual([0]);
      document.body.classList.add('scroll-restoring');
      r.rerender(<SearchScreen {...p} query="forgive one seventy" />);
      await settle();
      expect(at(), 'under a restore').toEqual([]);
      document.body.classList.remove('scroll-restoring');
      r.unmount();
      render(<SearchScreen {...p} query="forgive one seventy" />);
      await settle();
      expect(at(), 'a resumed list').toEqual([]);
      cleanup();
      setReadingHost({ tab: () => ({ id: 't', scrollPositions: { search: { y: 1500 } } }), patch: () => {} });
      const q = props({ settings: { searchCorpus: 'volumes' }, onSettingsChange: vi.fn() });
      engine().suggest = () => [{ kind: 'word', label: 'x', hint: '', query: 'x' }];
      const c = render(<SearchScreen {...q} query="come back to me" />);
      await settle();
      expect(q.onSettingsChange, 'the tab he picked').not.toHaveBeenCalled();
      expect(document.activeElement, 'no keyboard').toBe(document.body);
      expect(listOpen(), 'nothing offered over the list').toBe(false);
      expect(at(), 'where he was, once the list is there').toEqual([1500]);
      c.rerender(<SearchScreen {...q} query="come back to me now" />);
      await settle();
      expect(at()).toEqual([0]);
    } finally {
      setReadingHost(null);
      if (had) Object.defineProperty(proto, 'scrollTo', had); else delete proto.scrollTo;
    }
  });
});

/* D3: a tap back into a query the reader has not touched since the screen came takes it whole ("Mercy" and an m read
   "Memrcy" on the APK); the next tap is his own caret. */
describe('the box', () => {
  const sel = () => [box().selectionStart, box().selectionEnd];
  const tapAt = (n) => { box().setSelectionRange(n, n); fireEvent.click(box()); return sel(); };

  it('takes the focus as it mounts, a query it opens on selected whole', () => {
    openRouteFresh('search');
    const r = render(<SearchScreen {...props()} query="love your enemies" />);
    expect(document.activeElement).toBe(box());
    expect(sel()).toEqual([0, 17]);
    r.unmount();
    render(<SearchScreen {...props()} />);
    expect(document.activeElement).toBe(box());
  });

  it('the first tap on a query it came with selects it, the next places the caret; away and back, the same again', () => {
    render(<SearchScreen {...props()} query="love your enemies" />);
    act(() => { box().blur(); });
    expect(tapAt(4)).toEqual([0, 17]);
    expect(tapAt(9)).toEqual([9, 9]);
    act(() => { box().blur(); });
    for (const v of ['hidden', 'visible']) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    }
    delete document.visibilityState;
    expect(tapAt(2)).toEqual([0, 17]);
  });

  it('a query he typed or changed keeps the caret where the tap puts it', () => {
    const r = render(<SearchScreen {...props()} query="mercy" />);
    r.rerender(<SearchScreen {...props()} query="mercy seat" />);
    act(() => { box().blur(); });
    expect(tapAt(5)).toEqual([5, 5]);
  });

  it('Down goes from the box to the first result, and Up back to the box', async () => {
    finds({ results: letters('v1', 2) });
    await typeIn(props({ settings: { searchCorpus: 'volumes' } }), 'love');
    act(() => { box().focus(); });
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(document.activeElement.textContent).toBe('v1-0');
    fireEvent.keyDown(document.activeElement, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(box());
  });
});

/* Leaving Search took up to three presses of Back: the box kept the focus after the keyboard hid. */
describe('useImeHideBlur', () => {
  let vv;
  const view = (h) => { vv.height = h; act(() => { vv.dispatchEvent(new Event('resize')); }); };
  const onHide = vi.fn();
  const Box = () => { const ref = React.useRef(null); useImeHideBlur(ref, onHide); return <input data-testid="b" ref={ref} />; };
  beforeEach(() => {
    vv = new EventTarget(); vv.height = 800; onHide.mockClear();
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true, writable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true, writable: true });
  });
  afterEach(() => { delete window.visualViewport; });

  it('the box lets go, and the page is told, when the keyboard goes down; small changes are no keyboard', () => {
    render(<Box />);
    const b = screen.getByTestId('b');
    b.focus();
    view(750); view(800);
    expect(document.activeElement).toBe(b);
    view(500);
    expect(document.activeElement).toBe(b);
    view(800);
    expect(document.activeElement).not.toBe(b);
    expect(onHide).toHaveBeenCalledTimes(1);
  });

  it('is no trouble where there is no visual viewport', () => {
    delete window.visualViewport;
    expect(() => render(<Box />)).not.toThrow();
  });
});
