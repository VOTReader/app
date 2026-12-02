// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* MyProgressScreen — the dashboard's render contract over stubbed stores.
   ──────────────────────────────────────────────────────────────────────
   The aggregation math lives in utils/progress-stats.js (tested there);
   these cases pin the SCREEN's behavior: the summary sentence and rows, the
   historyEnabled=false row suppression, the markAsRead-off note, the
   zero-data empty states, and the most-annotated list. Real tallyGroup /
   mostAnnotatedSources / countReadFor are wired in ([[dont-over-mock]]);
   only buildProgressGroups is stubbed so the reading rows don't need a
   full 66-book corpus fixture. */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { MyProgressScreen, _fmtWords } from './MyProgressScreen.jsx';
import { tallyGroup, countReadFor, mostAnnotatedSources } from '../../utils/progress-stats.js';
import { countTextWords } from '../../utils/word-count.js';
import { onIdle } from '../../utils/on-idle.js';

const STUBBED = [
  'ScreenLayout', 'LibraryNav',
  'NoteStore', 'LinkStore', 'BookmarkStore', 'JournalStore',
  'JournalStatsStore', 'ReadingStreakStore', 'AnnotationStore',
  'ReadingStatsStore', 'JournalMediaStore', 'countTextWords',
  'buildProgressGroups', 'tallyGroup', 'countReadFor', 'mostAnnotatedSources',
  'findEntryContext', 'BIBLE_BOOK_LIST', 'AudioLibraryStore',
  // Cross-bundle now: the screen ships in bundle-g and reads these from the
  // window slots bundle-d fills (see src/ui/_entry-g.js), so the test installs
  // the REAL implementations as globals rather than importing them for it.
  'onIdle',
];

const mkStore = (over = {}) => ({ subscribe: () => () => {}, getVersion: () => 0, ...over });

function setupGlobals(over = {}) {
  globalThis.ScreenLayout = ({ children }) => <div data-testid="layout">{children}</div>;
  globalThis.LibraryNav = () => null;
  globalThis.onIdle = onIdle;
  globalThis.NoteStore = mkStore({ count: () => over.notes || 0 });
  globalThis.LinkStore = mkStore({ all: () => new Array(over.links || 0).fill({}) });
  globalThis.BookmarkStore = mkStore({ count: () => over.bookmarks || 0 });
  globalThis.JournalStore = mkStore({
    count: () => over.journal || 0,
    // .all() only when entries are given — its ABSENCE is the guard path
    // the pre-stats tests pin (Journaling section hidden).
    ...(over.entries ? { all: () => over.entries } : {}),
  });
  globalThis.JournalStatsStore = mkStore({ get: () => ({ currentStreak: over.streak || 0 }) });
  globalThis.ReadingStreakStore = mkStore({
    get: () => ({ currentStreak: over.readStreak || 0 }),
    recomputeFromLoad: () => {},
  });
  globalThis.AnnotationStore = mkStore({ all: () => over.ann || {} });
  // ReadingStatsStore only when asked — absent-store tests double as the
  // hide-not-zero guard contract for the new hero cells + day bars.
  if (over.stats) {
    globalThis.ReadingStatsStore = mkStore({
      get: () => ({ totalWordsRead: over.stats.words || 0 }),
      measuredWpm: () => (over.stats.wpm == null ? null : over.stats.wpm),
      wordsForDays: (n) => over.stats.days
        || Array.from({ length: n }, (_, i) => ({ date: 'd' + i, words: 0 })),
    });
  }
  // Listening Library — absent unless a test asks, so its ABSENCE stays the
  // guard path the zero-data hero assertions above depend on.
  if (over.listening) {
    globalThis.AudioLibraryStore = mkStore({
      getPlays: () => over.listening.plays || 0,
      getCompletions: () => over.listening.completions || 0,
      saved: () => new Array(over.listening.saved || 0).fill({}),
    });
  }
  if (over.media) globalThis.JournalMediaStore = { list: () => Promise.resolve(over.media) };
  if (over.entries) globalThis.countTextWords = countTextWords;
  globalThis.buildProgressGroups = () => over.groups || [];
  globalThis.tallyGroup = tallyGroup;
  globalThis.countReadFor = countReadFor;
  globalThis.mostAnnotatedSources = mostAnnotatedSources;
  globalThis.BIBLE_BOOK_LIST = [{ id: 'psalms', title: 'Psalms' }];
}

afterEach(() => {
  cleanup();
  STUBBED.forEach((k) => { delete globalThis[k]; });
});

const noop = () => {};
const renderScreen = (props = {}) => render(
  <MyProgressScreen
    onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop}
    theme="dark" onThemeChange={noop}
    settings={{ markAsRead: true }}
    readItems={{}}
    historyCount={0}
    historyEnabled={true}
    {...props}
  />,
);

const GROUP = {
  id: 'nt', label: 'New Testament',
  genres: [{ label: 'Gospels', books: [{ id: 'mark', label: 'Mark', total: 16 }] }],
};

/* The redesign (2026-09-25): the grid of stat boxes became one summary sentence and label / value
   rows (.prg-fact) in the section each fact belongs to. `fact` reads a row's value by its label. */
const fact = (container, label) => {
  const row = [...container.querySelectorAll('.prg-fact')].find((r) => r.querySelector('.ui-row-title').textContent === label);
  return row ? row.querySelector('.ui-row-value').textContent : null;
};
// The filled screen keeps the sentence for a screen reader (the tiles say it to the eye); a new profile is the
// empty state's title and line (mock v2 l-prog, rule 15).
// The three tiles (mock v2 l-prog): a tile's number by its words.
const tile = (container, words) => {
  const t = [...container.querySelectorAll('.prg-tile')].find((n) => n.querySelector('span').textContent === words);
  return t ? t.querySelector('b').textContent : null;
};
const summaryOf = (container) => {
  const s = container.querySelector('.prg-summary');
  if (s) return s.textContent;
  return container.querySelector('.ui-empty-title').textContent + '. ' + container.querySelector('.ui-empty-text').textContent;
};

describe('MyProgressScreen — summary + empty states (brand-new user)', () => {
  /* n117 (A08.3): a new profile was the sentence and then a page of zero rows saying the same thing ten
     times. It is now one line and one action: the sentence, and a button that opens the first letter. */
  it('a new profile is one line and one action: no zero rows, a Start button', () => {
    setupGlobals();
    const onStartReading = vi.fn();
    const { container, getByRole } = renderScreen({ onStartReading });
    expect(summaryOf(container)).toBe('Nothing read yet. The chapters and letters you read are counted here.');
    expect(container.querySelectorAll('.prg-fact').length).toBe(0);
    expect(container.querySelector('.prg-section')).toBeNull();
    expect(container.textContent).not.toContain('Loading your library');
    fireEvent.click(getByRole('button', { name: 'Start with Volume One, Letter 1' }));
    expect(onStartReading).toHaveBeenCalledTimes(1);
  });

  it('a new profile with Mark as Read off still says so', () => {
    setupGlobals();
    const { container } = renderScreen({ settings: { markAsRead: false } });
    expect(container.textContent).toContain('Mark as read is off');
  });

  // product-settings-n2 (audit 11-23): the streak still records with Mark as read off, so the note says so.
  // product-5: a plan's own reading is still ticked with it off (screen-routes _markAsReadAt), so it says that too.
  it('the off note says the streak and a plan\'s reading still count, not that nothing is recorded', () => {
    setupGlobals();
    const { container } = renderScreen({ settings: { markAsRead: false } });
    expect(container.querySelector('.prg-note').textContent).toBe('Mark as read is off, so only a reading plan\u2019s chapters and letters are ticked. Your reading streak still counts. You can turn it on in Settings.');
    expect(container.textContent).not.toMatch(/isn’t being recorded/);
  });

  /* product-5 (audit 11-23, X-hidden-decisions "the same switch on the Progress screen"): the off note told the
     reader to go to Settings and gave no way to turn it on here. With a handler it is one tap, on a new profile too. */
  it('the off note turns Mark as read on from Progress itself', () => {
    setupGlobals({ notes: 1 });
    const onEnableMarkAsRead = vi.fn();
    const { container, getByRole } = renderScreen({ settings: { markAsRead: false }, onEnableMarkAsRead });
    const note = /** @type {HTMLElement} */ (container.querySelector('.prg-note'));
    expect(note.textContent).not.toContain('in Settings');
    fireEvent.click(getByRole('button', { name: 'Turn on Mark as read' }));
    expect(onEnableMarkAsRead).toHaveBeenCalledTimes(1);
  });
  it('a new profile with Mark as read off gets the same button', () => {
    setupGlobals();
    const onEnableMarkAsRead = vi.fn();
    const { getByRole } = renderScreen({ settings: { markAsRead: false }, onEnableMarkAsRead });
    fireEvent.click(getByRole('button', { name: 'Turn on Mark as read' }));
    expect(onEnableMarkAsRead).toHaveBeenCalledTimes(1);
  });
  it('no button while Mark as read is on', () => {
    setupGlobals({ notes: 1 });
    const { queryByRole } = renderScreen({ onEnableMarkAsRead: () => {} });
    expect(queryByRole('button', { name: 'Turn on Mark as read' })).toBeNull();
  });

  it('one kept thing (a note) brings the rows back, zeros included', () => {
    setupGlobals({ notes: 1 });
    const { container, queryByRole } = renderScreen({ onStartReading: () => {} });
    expect(tile(container, 'chapters and letters read')).toBe('0');
    expect(fact(container, 'Notes')).toBe('1');
    expect(queryByRole('button', { name: 'Start with Volume One, Letter 1' })).toBeNull();
  });

  it('fills the sentence and the rows from readItems + reading streak + journal stats + journal count', () => {
    setupGlobals({ streak: 6, journal: 4, readStreak: 12 });
    const { container } = renderScreen({ readItems: { 'v1:mark:1': 1, 'v1:mark:2': 1 } });
    expect(summaryOf(container)).toBe('2 chapters and letters read, a 12-day reading streak and 4 journal entries.');
    expect(tile(container, 'chapters and letters read')).toBe('2');
    // intuit-fix #71: two "days in a row" on one screen said which is which
    expect(tile(container, 'days reading in a row')).toBe('12');
    expect(fact(container, 'Days writing in a row')).toBe('6');
    expect(fact(container, 'Entries')).toBe('4');
  });

  /* Sweep v054: the article was hard-coded 'a ', so a streak read aloud as "eight", "eleven",
     "eighteen" or "eighty-..." printed "a 8-day reading streak". The article follows the spoken number. */
  it.each([
    [8, 'an'], [11, 'an'], [18, 'an'], [80, 'an'], [84, 'an'], [89, 'an'], [800, 'an'], [8000, 'an'], [11000, 'an'],
    [2, 'a'], [7, 'a'], [12, 'a'], [19, 'a'], [28, 'a'], [100, 'a'], [111, 'a'], [180, 'a'], [1100, 'a'], [1800, 'a'],
  ])('says "%s-day" with the article its spoken number takes (%s)', (n, article) => {
    setupGlobals({ readStreak: n });
    const { container } = renderScreen();
    const lead = article.charAt(0).toUpperCase() + article.slice(1);
    expect(summaryOf(container)).toBe(lead + ' ' + n + '-day reading streak.');
  });

  it('says only what is true: one reading, no one-day "streak", no entries', () => {
    setupGlobals({ readStreak: 1 });
    const { container } = renderScreen({ readItems: { 'v1:mark:1': 1 } });
    expect(summaryOf(container)).toBe('1 chapter or letter read.');
    expect(tile(container, 'day reading in a row')).toBe('1');
  });

  it('a day that counted with nothing finished says the 1-day streak, never "Nothing read yet" (U01.2)', () => {
    setupGlobals({ readStreak: 1 });
    const { container } = renderScreen();
    expect(summaryOf(container)).toBe('A 1-day reading streak.');
  });

  it('draws no gold-outlined stat boxes any more', () => {
    setupGlobals({ stats: { words: 100, wpm: 214 } });
    const { container } = renderScreen();
    expect(container.querySelector('.prg-hero, .prg-stat, .settings-card')).toBeNull();
  });
});

describe('_fmtWords — compact hero count', () => {
  it('renders exact counts with separators below 10k', () => {
    expect(_fmtWords(0)).toBe('0');
    expect(_fmtWords(9999)).toBe('9,999');
  });
  it('renders one-decimal k from 10k, dropping trailing .0', () => {
    expect(_fmtWords(10000)).toBe('10k');
    expect(_fmtWords(12440)).toBe('12.4k');
  });
  it('renders one-decimal M from 1M', () => {
    expect(_fmtWords(1234567)).toBe('1.2M');
    // Sweep low (mw9): 999,950-999,999 rounded to "1000k".
    expect(_fmtWords(999949)).toBe('999.9k');
    expect(_fmtWords(999950)).toBe('1M');
    expect(_fmtWords(999999)).toBe('1M');
  });
});

describe('MyProgressScreen — reading measurement rows', () => {
  it('draws no Words read row (mock v2 l-prog: the tile and each bar carry the words) and hides Reading pace while measuredWpm is null', () => {
    setupGlobals({ stats: { words: 12440, wpm: null } });
    const { container } = renderScreen();
    expect(fact(container, 'Words read')).toBeNull();
    expect(fact(container, 'Reading pace')).toBeNull();
  });

  it('shows the measured pace once a pace exists', () => {
    setupGlobals({ stats: { words: 100, wpm: 214 } });
    const { container } = renderScreen();
    expect(fact(container, 'Reading pace')).toBe('214 words a minute');
  });

  it('hides every measured row, never shows a 0, when ReadingStatsStore is absent', () => {
    setupGlobals();
    const { container } = renderScreen();
    expect(fact(container, 'Words read')).toBeNull();
    expect(fact(container, 'Reading pace')).toBeNull();
    expect(fact(container, 'Time spent reading')).toBeNull();
    expect(fact(container, 'Read more than once')).toBeNull();
  });
});

describe('MyProgressScreen — last-14-days bars', () => {
  it('renders 14 bars with heights keyed to each day (zero days get no inline height)', () => {
    const days = Array.from({ length: 14 }, (_, i) => ({ date: 'd' + i, words: 0 }));
    days[12] = { date: 'd12', words: 500 };  // 14-day max → 100%
    days[13] = { date: 'd13', words: 250 };  // half → 50%
    setupGlobals({ stats: { words: 750, wpm: null, days } });
    const { container } = renderScreen();
    const wrap = container.querySelector('.prg-days-wrap');
    expect(wrap.getAttribute('aria-label')).toBe('Words read, last 14 days');
    const bars = [...wrap.querySelectorAll('.prg-days-bar')];
    expect(bars).toHaveLength(14);
    expect(bars[12].style.height).toBe('100%');
    expect(bars[13].style.height).toBe('50%');
    expect(bars[0].style.height).toBe('');
    const summaries = [...wrap.querySelectorAll('.sr-only')].map((el) => el.textContent);
    expect(summaries[0]).toContain('d12: 500 words');
    expect(summaries[0]).toContain('d13: 250 words');
    // intuit-fix #71: the week's words are said once, on the tile above; the chart's head names only its span
    expect(wrap.querySelector('.prg-days-head').textContent).toBe('Last 14 days');
    expect(tile(container, 'words read this week')).toBe('750');
    expect(container.textContent.match(/words? (read )?this week/g)).toHaveLength(1);
  });

  it('renders no bars at all when ReadingStatsStore is absent', () => {
    setupGlobals();
    const { container } = renderScreen();
    expect(container.querySelector('.prg-days-wrap')).toBeNull();
  });
});

describe('MyProgressScreen — journaling section', () => {
  const flush = async () => act(async () => {});

  it('sums words written over p/h2/quote blocks only', async () => {
    setupGlobals({ entries: [
      { blocks: [
        { type: 'p', text: 'one two three' },
        { type: 'quote', text: 'four five' },
        { type: 'letter-card', text: 'quoted excerpt never counted' },
      ] },
      { blocks: [{ type: 'h2', text: 'six' }] },
    ] });
    const { container } = renderScreen();
    await flush();
    expect(fact(container, 'Words written')).toBe('6');
  });

  it('shows voice-memo minutes from audio durations, ignoring images', async () => {
    setupGlobals({ entries: [], media: [
      { type: 'audio', duration: 150 },
      { type: 'audio', duration: 90 },
      { type: 'image' },
    ] });
    const { container } = renderScreen();
    await flush();
    expect(fact(container, 'Voice notes')).toBe('4 min');
  });

  it('omits the voice-memo row entirely at 0 minutes', async () => {
    setupGlobals({ entries: [], media: [{ type: 'image' }] });
    const { container } = renderScreen({ historyCount: 1 });
    await flush();
    expect(container.textContent).toContain('Words written');
    expect(container.textContent).not.toContain('Voice notes');
  });

  it('hides the written-words row (not the section) when the word counter and media store are absent', () => {
    setupGlobals();
    const { container } = renderScreen({ historyCount: 1 });
    expect(container.textContent).not.toContain('Words written');
    expect(fact(container, 'Entries')).toBe('0');   // entries and streak always answer
  });
});

describe('MyProgressScreen — reading section', () => {
  it('renders one bar row per group with the tally and a clamped width', () => {
    setupGlobals({ groups: [GROUP] });
    const { container } = renderScreen({ readItems: { 'v1:mark:1': 1, 'v1:mark:2': 1, 'v1:mark:3': 1, 'v1:mark:4': 1 } });
    const row = container.querySelector('.prg-row');
    expect(row.textContent).toContain('New Testament');
    expect(row.textContent).toContain('4 of 16');
    expect(container.querySelector('.prg-bar-fill').style.width).toBe('25%');
  });

  it('shows the explanatory note INSTEAD of bars when Mark as Read is off', () => {
    setupGlobals({ groups: [GROUP] });
    const { container } = renderScreen({ settings: { markAsRead: false } });
    expect(container.textContent).toContain('Mark as read is off');
    expect(container.querySelector('.prg-bar')).toBeNull();
  });

  it('skips groups whose corpus total is still 0 (lazy corpus not yet loaded)', () => {
    const empty = { id: 'studies', label: 'Studies', genres: [{ label: 'x', books: [] }] };
    setupGlobals({ groups: [GROUP, empty] });
    const { container } = renderScreen({ historyCount: 1 });
    const labels = [...container.querySelectorAll('.prg-row .prg-row-label')].map((n) => n.textContent);
    expect(labels).toEqual(['New Testament']);
  });

  // Sweep low (mw9): a failed corpus load left "Loading your library…" up for good, with no retry.
  it('a failed corpus load says so and offers Try again, which re-runs only the failed loader', () => {
    setupGlobals();
    const corpus = (error) => ({ error, loaded: false, subscribe: () => () => {}, getVersion: () => 1 });
    const loadVot = vi.fn(() => Promise.resolve());
    const loadBible = vi.fn(() => Promise.resolve());
    Object.assign(window, { __votCorpus: corpus(true), __bibleCorpus: corpus(false), __loadVotCorpus: loadVot, __loadBibleCorpus: loadBible });
    try {
      const { container, getByRole } = renderScreen({ historyCount: 1 });
      expect(container.textContent).not.toContain('Loading your library…');
      expect(container.textContent).toContain('Couldn’t load your library.');
      const votBefore = loadVot.mock.calls.length, bibleBefore = loadBible.mock.calls.length;
      fireEvent.click(getByRole('button', { name: 'Try again' }));
      expect(loadVot.mock.calls.length).toBe(votBefore + 1);
      // h1104-19: it says it is an explicit retry, or the loader's gap after a failure swallows a quick tap
      expect(loadVot.mock.calls[votBefore][0]).toBe(true);
      expect(loadBible.mock.calls.length).toBe(bibleBefore);
    } finally {
      ['__votCorpus', '__bibleCorpus', '__loadVotCorpus', '__loadBibleCorpus'].forEach((k) => { delete window[k]; });
    }
  });
});

describe('MyProgressScreen — historyEnabled', () => {
  it('shows the reading-history row when history is enabled', () => {
    setupGlobals();
    const { container } = renderScreen({ historyCount: 7, historyEnabled: true });
    expect(container.querySelector('.prg-history-row').textContent).toContain('7 visits');
  });

  it('hides the reading-history row when the user disabled history', () => {
    setupGlobals();
    const { container } = renderScreen({ historyCount: 7, historyEnabled: false });
    expect(container.querySelector('.prg-history-row')).toBeNull();
  });
});

describe('MyProgressScreen — library counts + most annotated', () => {
  it('lists the four library counts from their stores', () => {
    setupGlobals({ notes: 3, links: 2, bookmarks: 1, ann: {
      'bible:psalms:23:1': [{ id: 'a', groupId: 'a', kind: 'highlight' }],
    } });
    const { container } = renderScreen();
    const rows = [...container.querySelectorAll('[aria-labelledby="prg-h-library"] .prg-fact')].map((r) => r.textContent);
    expect(rows).toEqual(['Notes3', 'Highlights1', 'Bookmarks1', 'Links2']);
  });

  it('renders the most-annotated list through the real aggregator (title + collection + count)', () => {
    setupGlobals({ ann: {
      'bible:psalms:23:1': [{ id: 'a1', groupId: 'g1', kind: 'highlight' }, { id: 'a2', groupId: 'g2', kind: 'note' }],
      'bible:psalms:23:2': [{ id: 'a3', groupId: 'g1', kind: 'highlight' }],
      'journal:e1:0': [{ id: 'j1', groupId: 'j1', kind: 'highlight' }],
    } });
    const { container } = renderScreen();
    const rows = [...container.querySelectorAll('.prg-src-row')];
    expect(rows.length).toBe(1); // the journal key never surfaces
    expect(rows[0].querySelector('.ui-row-title').textContent).toBe('Psalms');
    expect(rows[0].querySelector('.ui-row-meta').textContent).toBe('Scripture');
    expect(rows[0].textContent).toContain('2 marks');
  });
});

/* Listening (2026-08-09). The dashboard subscribed to eight stores and not
   the Listening Library, so hours of listening reported nothing. Three
   different acts, three cells — and no cell may invent a number. */
describe('MyProgressScreen — listening block', () => {
  const listenRows = (container) => {
    const block = container.querySelector('.prg-listening');
    if (!block) return null;
    return [...block.querySelectorAll('.prg-fact')].map((r) => ({
      label: r.querySelector('.ui-row-title').textContent,
      value: r.querySelector('.ui-row-value').textContent,
    }));
  };

  it('reports plays, completions and saves from the library store', () => {
    setupGlobals({ listening: { plays: 12, completions: 5, saved: 3 } });
    const { container } = renderScreen();
    expect(listenRows(container)).toEqual([
      { label: 'Recordings played', value: '12' },
      { label: 'Heard to the end', value: '5' },
      { label: 'Saved', value: '3' },
    ]);
  });

  it('counts finished recordings separately from started ones', () => {
    // Twenty starts, one finish: the block must not conflate the two.
    setupGlobals({ listening: { plays: 20, completions: 1, saved: 0 } });
    const { container } = renderScreen();
    const rows = listenRows(container);
    expect(rows[0]).toEqual({ label: 'Recordings played', value: '20' });
    expect(rows[1]).toEqual({ label: 'Heard to the end', value: '1' });
  });

  it('hides the whole block for a reader who has never played anything', () => {
    setupGlobals({ listening: { plays: 0, completions: 0, saved: 0 } });
    const { container } = renderScreen();
    expect(listenRows(container)).toBeNull();
  });

  it('hides the block entirely when the library store is absent', () => {
    setupGlobals();
    const { container } = renderScreen({ historyCount: 1 });
    expect(listenRows(container)).toBeNull();
    // …and the reading rows are untouched by its absence.
    expect(tile(container, 'chapters and letters read')).toBe('0');
  });

  it('omits a single row whose reader the store cannot answer', () => {
    setupGlobals();
    globalThis.AudioLibraryStore = mkStore({ getPlays: () => 4 });   // no saved(), no getCompletions()
    const { container } = renderScreen();
    expect(listenRows(container)).toEqual([{ label: 'Recordings played', value: '4' }]);
  });
});

/* ── Milestones removed 2026-10-05 ("Gut milestones for now") ──────────────
   The strip, its "Next" row and the "View all milestones" link are gone. The
   streaks and counts are plain progress and stay. */
describe('MyProgressScreen — no milestones', () => {
  it('renders no milestone section, row or link, and keeps the reading facts', () => {
    setupGlobals();
    globalThis.ReadingStatsStore = mkStore({
      get: () => ({ totalWordsRead: 120000, totalCompletions: 12, rereads: 1, milestonesUnlocked: ['read-first'] }),
      measuredWpm: () => null,
      wordsForDays: (n) => Array.from({ length: n }, (_, i) => ({ date: 'd' + i, words: 0 })),
    });
    const { container } = renderScreen();
    expect(container.querySelector('#prg-h-milestones')).toBeNull();
    expect(container.querySelector('.prg-milestones, .prg-milestone, .prg-next, .prg-milestones-all')).toBeNull();
    expect(container.textContent).not.toMatch(/milestone/i);
    expect(container.textContent).toMatch(/Reading/);
  });
});

/* Sweep W69: the mark count, the most-annotated list and the journal word count walked the whole
   library in render, and the screen renders several times on open (voice minutes, word stats) and
   on every bump of the eight stores it watches. Each is computed once per version of its stores. */
describe('MyProgressScreen — large libraries', () => {
  it('walks the annotations and the journal once per store version, not on every render', () => {
    setupGlobals({
      ann: { 'bible:psalms:23:1': [{ id: 'a', groupId: 'a', kind: 'highlight' }] },
      entries: [{ blocks: [{ type: 'p', text: 'one two three' }] }],
    });
    let annWalks = 0, jrnWalks = 0;
    const annAll = globalThis.AnnotationStore.all, jrnAll = globalThis.JournalStore.all;
    globalThis.AnnotationStore.all = () => { annWalks++; return annAll(); };
    globalThis.JournalStore.all = () => { jrnWalks++; return jrnAll(); };
    const at = (n) => (
      <MyProgressScreen onBack={noop} onSearch={noop} onHistory={noop} onSettings={noop} theme="dark" onThemeChange={noop}
        settings={{ markAsRead: true }} readItems={{}} historyCount={n} historyEnabled={true} />
    );
    const { container, rerender } = render(at(0));
    for (let n = 1; n <= 3; n++) rerender(at(n));
    expect(annWalks).toBe(1);
    expect(jrnWalks).toBe(1);
    expect(fact(container, 'Highlights')).toBe('1');
    expect(fact(container, 'Words written')).toBe(_fmtWords(3));
    expect(container.querySelectorAll('.prg-src-row').length).toBe(1);
  });
});

/* ds5 s11.1 (idea sweep 2026-10-22): only the reading streak was re-checked on open, so an app
   left running past midnight showed a broken journal streak as unbroken until a reload. */
describe('MyProgressScreen — both streaks are re-checked on open (ds5 s11.1)', () => {
  it('recomputes the journal streak beside the reading streak', () => {
    setupGlobals();
    const journal = vi.fn();
    const reading = vi.fn();
    /** @type {any} */ (globalThis).JournalStatsStore.recomputeFromLoad = journal;
    /** @type {any} */ (globalThis).ReadingStreakStore.recomputeFromLoad = reading;
    renderScreen();
    expect(reading).toHaveBeenCalledTimes(1);
    expect(journal).toHaveBeenCalledTimes(1);
  });
});

// mw18 S7: plans in My Progress: a line per running plan, the plans finished, and coverage with an item in two
// plans counted once.
describe('MyProgressScreen — reading plans', () => {
  afterEach(() => { delete globalThis.ReadingPlanStore; });

  it('a line per plan with its day and counts, finished plans with their dates, coverage counted once', async () => {
    const { ReadingPlanStore } = await import('../../stores/reading-plan-store.js');
    const { startCatalogPlan } = await import('../../data/plan-catalog.js');
    const { tickItem, todayKey } = await import('../../data/plan-engine.js');
    localStorage.clear();
    ReadingPlanStore._resetForTests({ forceLoaded: true });
    globalThis.ReadingPlanStore = ReadingPlanStore;
    const today = todayKey(new Date());
    ReadingPlanStore.put(tickItem(startCatalogPlan('bible-year', null, new Date()), 'proverbs:1', today, 1));
    ReadingPlanStore.put({ ...tickItem(startCatalogPlan('proverbs', null, new Date()), 'proverbs:1', today, 1), status: 'finished', finished: today });
    setupGlobals();
    const { container } = renderScreen({ historyEnabled: false });
    const sec = container.querySelector('[aria-labelledby="prg-h-plans"]');
    expect(sec.textContent).toContain('Bible in a Year');
    // 2310: the plan's one status (planStatus), not 'Day N of M'.
    expect(sec.querySelector('.prg-row-tally').textContent).toBe('On track');
    expect(sec.textContent).toMatch(/On track.*1 of 1,189 chapters/);
    expect(sec.querySelector('.prg-history-row').textContent).toMatch(/Proverbs in 31 days.*Started .* · finished .* · 1 day/);
    // Proverbs 1-31 sit in both plans: 1,189 chapters in all, proverbs:1 read once.
    expect(sec.querySelector('.ui-label-aside').textContent).toBe('1 of 1,189 read');
  });

  it('a plan read through before its start date: started on its first read, never after it finished', async () => {
    const { ReadingPlanStore } = await import('../../stores/reading-plan-store.js');
    const { startCatalogPlan } = await import('../../data/plan-catalog.js');
    const { tickItem, todayKey } = await import('../../data/plan-engine.js');
    const { finishDate } = await import('../../utils/plan-runs-view.js');
    const { finishedLine } = await import('./ReadingPlansScreen.jsx');
    localStorage.clear();
    ReadingPlanStore._resetForTests({ forceLoaded: true });
    globalThis.ReadingPlanStore = ReadingPlanStore;
    const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(12, 0, 0, 0); return d; };
    // Made two days ago to start in three days; read on each of the last three days and finished today.
    let run = startCatalogPlan('proverbs', null, day(-2), { startOn: todayKey(day(3)) });
    expect(run.start).toBe(todayKey(day(3)));
    [-2, -1, 0].forEach((n, i) => { run = tickItem(run, 'proverbs:' + (i + 1), todayKey(day(n)), day(n).getTime()); });
    run = { ...run, status: 'finished', finished: todayKey(day(0)) };
    ReadingPlanStore.put(run);
    setupGlobals();
    const { container } = renderScreen({ historyEnabled: false });
    const row = container.querySelector('[aria-labelledby="prg-h-plans"] .prg-history-row').textContent;
    const now = new Date();
    expect(row).not.toContain('Started ' + finishDate(todayKey(day(3)), now));
    expect(row).toContain('Started ' + finishDate(todayKey(day(-2)), now) + ' · finished ' + finishDate(todayKey(day(0)), now) + ' · 3 days');
    // Past plans says the same length.
    expect(finishedLine(run)).toBe('3 days · finished ' + finishDate(todayKey(day(0)), now));
  });
});
