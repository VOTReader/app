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
import { startPlan } from '../../data/plan-catalog.js';
import { newRun } from '../../data/plan-engine.js';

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
    onBack={noop} onSearch={noop} onHistory={noop}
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
  return container.querySelector('.ui-empty-title').textContent + '.';
};

describe('MyProgressScreen — summary + empty states (brand-new user)', () => {
  /* n117 (A08.3): a new profile was the sentence and then a page of zero rows saying the same thing ten
     times. It is now one line and one action: the sentence, and a button that opens the first letter. */
  it('a new profile is one line and one action: no zero rows, a Start button', () => {
    setupGlobals();
    const onStartReading = vi.fn();
    const { container, getByRole } = renderScreen({ onStartReading });
    expect(summaryOf(container)).toBe('Nothing read yet.');
    expect(container.querySelectorAll('.prg-fact').length).toBe(0);
    expect(container.querySelector('.prg-section')).toBeNull();
    expect(container.textContent).not.toContain('Loading…');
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
  it('the off note says a plan\'s reading still counts, not that nothing is recorded', () => {
    setupGlobals();
    const { container } = renderScreen({ settings: { markAsRead: false } });
    expect(container.querySelector('.prg-note').textContent).toBe('Mark as read is off. Only what you read in a plan gets a check mark. Turn it on in Settings, under Reading progress.');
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
    expect(summaries[0], 'only the days with words, by name').toBe('750 words in the last 7 days. Yesterday: 500 words. Today: 250 words.');
    // intuit-fix #71: the week's words are said once, on the tile above; the chart's head names only its span
    expect(wrap.querySelector('.prg-days-head').textContent).toBe('Last 14 days');
    expect(tile(container, 'words read this week')).toBe('750');
    expect(container.textContent.match(/words? (read )?this week/g)).toHaveLength(1);
  });

  it('to the voice a day has its name, and the tiles are the sentence above them', () => {
    const days = Array.from({ length: 14 }, (_, i) => ({ date: '2026-12-' + (10 + i), words: i === 2 ? 1 : 0 }));
    setupGlobals({ stats: { words: 1, wpm: null, days } });
    const { container } = renderScreen();
    expect(container.querySelector('.prg-days-wrap .sr-only').textContent).toBe('No words in the last 7 days. Saturday, December 12: 1 word.');
    expect(container.querySelector('.prg-tiles').getAttribute('aria-hidden')).toBe('true');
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
    expect(fact(container, 'Voice notes')).toBe('4\u00a0min');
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
    expect(row.querySelector('.prg-row-head').textContent, 'said with a pause between the two').toBe('New Testament,\u00A04 of 16');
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

  // Sweep low (mw9): a failed corpus load left "Loading…" up for good, with no retry.
  it('a failed corpus load says so and offers Try again, which re-runs only the failed loader', () => {
    setupGlobals();
    const corpus = (error) => ({ error, loaded: false, subscribe: () => () => {}, getVersion: () => 1 });
    const loadVot = vi.fn(() => Promise.resolve());
    const loadBible = vi.fn(() => Promise.resolve());
    Object.assign(window, { __votCorpus: corpus(true), __bibleCorpus: corpus(false), __loadVotCorpus: loadVot, __loadBibleCorpus: loadBible });
    try {
      const { container, getByRole } = renderScreen({ historyCount: 1 });
      expect(container.textContent).not.toContain('Loading…');
      expect(container.textContent).toContain('Couldn’t load the books and letters.');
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

describe('MyProgressScreen — reading plans', () => {
  it('every letter is as many as Reading counts them, and a letter in two plans or two places counts once (12-25)', () => {
    const now = new Date(), plan = (/** @type {string} */ id, /** @type {any[]} */ items) => ({ ...newRun({ plan: 'x', name: id, tracks: [{ kind: 'letters', by: 'count', items }], pace: { mode: 'days', n: 2 } }, now), id });
    const li = (/** @type {string} */ k) => ({ k, w: 9, t: k });
    const runs = [{ ...startPlan('volumes', now), id: 'v' }, plan('Mine', [li('volume-three:unleavened'), li('holy-days:unleavened')])];
    const each = runs[0].tracks[0].items.length;   // 718 on 12-25; the site sync adds a letter as it is published
    setupGlobals();
    globalThis.ReadingPlanStore = mkStore({ all: () => runs, get: (/** @type {string} */ id) => runs.find((r) => r.id === id) });
    try {
      const { container } = renderScreen({ readItems: { 'v1:genesis:1': 1 } });
      expect(container.textContent).toContain(`0 of ${each}`);
      expect(container.textContent).not.toContain(String(each + 16));   // The Holy Days' sixteen, counted twice
      expect(container.textContent).toContain(`0 of ${each} read`);   // both plans together
    } finally { delete globalThis.ReadingPlanStore; }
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
    expect(rows).toEqual(['Notes,\u00A03', 'Highlights,\u00A01', 'Bookmarks,\u00A01', 'Links,\u00A02']);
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
      <MyProgressScreen onBack={noop} onSearch={noop} onHistory={noop} theme="dark" onThemeChange={noop}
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

// mw18 S7: plans in My Progress: a line per running plan, the plans finished, and coverage with an item in two
// plans counted once.
describe('MyProgressScreen — reading plans', () => {
  afterEach(() => { delete globalThis.ReadingPlanStore; });

  it('a line per plan with its day and counts, finished plans with how they went, coverage counted once', async () => {
    const { ReadingPlanStore } = await import('../../stores/reading-plan-store.js');
    const { startPlan, bibleItems } = await import('../../data/plan-catalog.js');
    const { tickItem, todayKey, newRun } = await import('../../data/plan-engine.js');
    localStorage.clear();
    ReadingPlanStore._resetForTests({ forceLoaded: true });
    globalThis.ReadingPlanStore = ReadingPlanStore;
    const today = todayKey(new Date());
    ReadingPlanStore.put(tickItem(startPlan('bible', new Date()), 'proverbs:1', today, 1));
    ReadingPlanStore.put({ ...tickItem(newRun({ plan: 'proverbs', tracks: [{ kind: 'bible', by: 'count', items: bibleItems('proverbs') }], pace: { mode: 'days', n: 31 } }, new Date()), 'proverbs:1', today, 1), status: 'finished', finished: today });
    setupGlobals();
    const { container } = renderScreen({ historyEnabled: false });
    const sec = container.querySelector('[aria-labelledby="prg-h-plans"]');
    expect(sec.querySelector('.prg-row-label').textContent).toBe('The Bible');
    expect(sec.querySelector('.prg-row-tally').textContent).toBe('1 of 1,189 chapters');
    expect(sec.querySelector('.prg-words-note').textContent).toMatch(/^Day 1 of 365 · finishes /);
    expect(sec.querySelector('.prg-history-row').textContent).toMatch(/^Proverbs in 31 days31 chapters in 1 day\u00a0· /);
    // Proverbs 1-31 sit in both plans: 1,189 chapters in all, proverbs:1 read once.
    expect(sec.querySelector('.ui-label-aside').textContent).toBe('1 of 1,189 read');
  });
});
