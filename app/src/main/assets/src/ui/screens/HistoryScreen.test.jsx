// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* HistoryScreen — search + resume chips (2026-08-09).
   ═══════════════════════════════════════════════════════════════════════
   Two gaps this pins:

   (1) History was the ONE index screen with no search box while every
       sibling had one — and it holds the most rows of any of them (2,000
       entries, folded into collapsed day/week/month/year groups). A match
       buried inside a collapsed 2019 is the same as no match, so the
       filter runs BEFORE grouping and a query flips every surviving group
       open.

   (2) BACKLOG [26]'s named remainder: a chapter row carries the same
       "N% · M min left" chip its index card shows. Real countItemWords /
       readingMinutes / bookItemsFor are wired in — a stub would let the
       row and the card drift apart, which is the whole point of the
       shared chip helper. */

import { describe, it, expect, afterEach, afterAll, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, within } from '@testing-library/react';
import ReactDOM from 'react-dom';
import { HistoryScreen } from './HistoryScreen.jsx';
import { HistoryEntryCard } from '../components/HistoryEntryCard.jsx';
import { setReadingHost } from '../../utils/reading-list.js';
import { _forgetViewsForTests } from '../../utils/tab-view.js';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { countItemWords, readingMinutes } from '../../utils/word-count.js';
import { bookItemsFor, READ_VERSION_ID } from '../../utils/progress-stats.js';
import { timeAgo } from '../../utils/dates.js';
/* The screen went lazy (bundle-g, landing 23) while ReadingMinChip stayed in
   bundle-d, so these two arrive as window slots. Stubbing them with the REAL
   helpers is what keeps the row and the index card from drifting apart — the
   whole point of the shared chip. */
import { readingChipWpm, readingMinChip } from '../components/ReadingMinChip.jsx';

const GLOBALS = ['ScreenLayout', 'LibraryNav', 'HistoryEntryCard', 'ConfirmStrip',
  'timeAgo', 'WEEKDAY_NAMES', 'MONTH_NAMES', 'MONTH_ABBR', 'COL_BY_INDEX_SC',
  'countItemWords', 'readingMinutes', 'bookItemsFor', 'READ_VERSION_ID',
  'ReadingStatsStore', 'BOOKS', 'LETTERS_V1', 'studyAbbrev',
  'readingChipWpm', 'readingMinChip'];

/** A 3-chapter book whose chapters have real, countable verse text. */
const BOOK = {
  id: 'psalms', title: 'Psalms',
  chapters: [1, 2, 3].map((num) => ({
    num,
    title: 'Psalm ' + num,
    sections: [{ verses: Array.from({ length: 40 }, (_u, i) => ({ n: i + 1, text: 'a word of the psalm sung in the assembly of the upright ' + i })) }],
  })),
};

/** Volume One's letters — Format A, real countable body text (C2-C [C6]). */
const V1_LETTERS = ['the-wide-path', 'the-seventh-day'].map((id, i) => ({
  id, num: i + 1, title: id === 'the-wide-path' ? 'The Wide Path' : 'The Seventh Day',
  blocks: [{ type: 'para', segments: [{ t: 'text', v: Array.from({ length: 400 }, (_u, n) => 'word' + n).join(' ') }] }],
}));

function setupGlobals(over = {}) {
  globalThis.ScreenLayout = ({ children, navChildren }) => (
    <div data-testid="screen-layout">{navChildren}{children}</div>
  );
  globalThis.LibraryNav = () => null;
  // The REAL row + confirm components: the chip lands inside the card, so a
  // stubbed card would make every chip assertion vacuous.
  globalThis.HistoryEntryCard = HistoryEntryCard;
  globalThis.ConfirmStrip = ConfirmStrip;
  globalThis.timeAgo = timeAgo;
  globalThis.WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  globalThis.MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  globalThis.MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // `readKey` is the letter-row half of the chip's key space: it is the id
  // bookItemsFor resolves the collection under AND the middle segment of the
  // tracker's v1:<source>:<item> key (C2-C [C6]).
  globalThis.COL_BY_INDEX_SC = new Map([['vol-one-idx', { label: 'Volume One', readKey: 'volume-one' }]]);
  // Real counters + real corpus resolver — same ones the index cards use.
  globalThis.countItemWords = countItemWords;
  globalThis.readingMinutes = readingMinutes;
  globalThis.bookItemsFor = over.bookItemsFor || bookItemsFor;
  globalThis.READ_VERSION_ID = READ_VERSION_ID;
  globalThis.readingChipWpm = readingChipWpm;
  globalThis.readingMinChip = readingMinChip;
  globalThis.BOOKS = { psalms: BOOK };
  globalThis.LETTERS_V1 = V1_LETTERS;
  // index.html's one-liner: the abbrev table, else a shortened title.
  globalThis.studyAbbrev = (_slug, fallback) => fallback || '';
  if (over.progress) {
    globalThis.ReadingStatsStore = {
      subscribe: () => () => {}, getVersion: () => 0,
      measuredWpm: () => over.wpm || null,
      getProgress: (key) => over.progress[key] || null,
    };
  }
}

afterEach(() => {
  cleanup();
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const DAY = 86400000;
const noop = () => {};
/* The file's clock is a fixed noon (lw-data 12-07): today(n) is "n minutes ago", so from 00:05 to 00:20 the 0610
   fixture's today(5)/today(20) split one row over two days (red at 00:10). The other fixtures here reach up to
   today(250); none may rest on the real clock's time of day.
   Pinned at load, for the fixtures the describes build as they are collected, and again before each test, since two
   describes pin their own day and hand back real timers. */
const NOON = new Date(2026, 9, 15, 12).getTime();
vi.useFakeTimers({ toFake: ['Date'], now: NOON });
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOON }); });
afterAll(() => { vi.useRealTimers(); });
/** Timestamps inside today, so every fixture row lands in the current-day group. */
const today = (minutesAgo) => Date.now() - minutesAgo * 60000;

const chapter = (bookId, bookTitle, num, ts, chapterTitle = null) => ({
  type: 'chapter', key: `ch:${bookId}:${num}`, bookId, bookTitle,
  chapterNum: num, chapterTitle, ts,
});
const letter = (id, title, num, ts, over = {}) => ({
  type: 'letter', key: 'lt:' + id, letterId: id, letterTitle: title,
  letterNum: num, volumeScreen: 'vol-one-idx', ts, ...over,
});
const study = (slug, title, num, ts) => ({
  type: 'study-chapter', key: 'st:' + slug + ':' + num, studyId: slug, studySlug: slug,
  studyTitle: title, studyChapterId: 'c' + num, chapterNum: num, chapterTitle: 'Part ' + num, ts,
});

const renderScreen = (history, props = {}) => render(
  <HistoryScreen
    history={history}
    onBack={noop} onSelect={noop} onSearch={noop} onSettings={noop}
    theme="dark" onThemeChange={noop} onPruneDay={noop}
    {...props}
  />,
);

const searchBox = () => document.querySelector('.lib-search input');
const cardTitles = () => [...document.querySelectorAll('.ui-row-title')].map((t) => t.textContent);
const type = (value) => fireEvent.change(searchBox(), { target: { value } });

describe('HistoryScreen — search', () => {
  const HISTORY = [
    chapter('psalms', 'Psalms', 23, today(5), 'The Lord Is My Shepherd'),
    chapter('psalms', 'Psalms', 1, today(30)),
    letter('the-wide-path', 'The Wide Path', 1, today(60)),
  ];

  it('offers the same search box its sibling index screens have', () => {
    setupGlobals();
    renderScreen(HISTORY);
    const box = searchBox();
    expect(box).toBeTruthy();
    expect(box.getAttribute('type')).toBe('search');
    expect(box.getAttribute('placeholder')).toBe('Search history');
  });

  it('has no search box at all while there is no history', () => {
    setupGlobals();
    renderScreen([]);
    expect(searchBox()).toBeNull();
    expect(document.body.textContent).toContain('No history yet');
  });

  it('a blank scroll tells who reads in a plan where that reading is', () => {
    setupGlobals();
    renderScreen([]);
    expect(document.body.textContent).not.toContain('in a plan');
    cleanup();
    globalThis.ReadingPlanStore = { get: () => null, all: () => [{ id: 'r1', status: 'running', ticks: {}, tracks: [] }], subscribe: () => () => {} };
    renderScreen([]);
    expect(document.body.textContent).toContain('What you read in a plan is on the plan’s own page.');
    delete globalThis.ReadingPlanStore;
  });

  // n131 (L1.1): the blank scroll's one way on.
  it('the blank scroll offers one button that starts reading', () => {
    setupGlobals();
    const onStartReading = vi.fn();
    const { getByRole } = renderScreen([], { onStartReading });
    fireEvent.click(getByRole('button', { name: 'Start with Volume One, Letter 1' }));
    expect(onStartReading).toHaveBeenCalledTimes(1);
  });

  it('filters rows by title, and reports how many matched', () => {
    setupGlobals();
    renderScreen(HISTORY);
    expect(cardTitles()).toHaveLength(3);
    type('shepherd');
    expect(cardTitles()).toEqual(['Psalm 23']);
    expect(document.querySelector('.history-search-count').textContent).toBe('1 visit match');
  });

  it('matches a book-and-number query the way it is displayed', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('psalms 23');
    expect(cardTitles()).toEqual(['Psalm 23']);
  });

  it('matches letters by their collection label too', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('volume one');
    expect(cardTitles()).toEqual(['The Wide Path']);
  });

  // r3 review: the row says "Entry 31" for Words To Live By, so that is what finds it; an Answers topic shows no
  // number, so none is indexed for it.
  it('finds a Words To Live By row by the number it shows, and an Answers topic by no number', () => {
    setupGlobals();
    globalThis.COL_BY_INDEX_SC = new Map([
      ['vol-one-idx', { label: 'Volume One', readKey: 'volume-one', volKey: 'one', kind: 'letter' }],
      ['wtlb2-idx', { label: 'Words To Live By: Part Two', readKey: 'wtlb2', volKey: 'wtlb2', kind: 'wtlb' }],
      ['answers-idx', { label: 'Answers Only God Can Give', readKey: 'answers', volKey: 'answers', kind: 'wtlb' }],
    ]);
    renderScreen([
      letter('e31', 'Be Still', 31, today(10), { volumeScreen: 'wtlb2-idx' }),
      letter('topic-a', 'A Topic', 412, today(20), { volumeScreen: 'answers-idx' }),
      ...HISTORY,
    ]);
    type('entry 31');
    expect(cardTitles()).toEqual(['Be Still']);
    type('letter 31');
    expect(cardTitles()).toEqual([]);
    type('412');
    expect(cardTitles()).toEqual([]);
    type('letter 1');
    expect(cardTitles()).toEqual(['The Wide Path']);
  });

  it('ignores case and surrounding whitespace', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('   ShEpHeRd  ');
    expect(cardTitles()).toEqual(['Psalm 23']);
  });

  it('says so plainly when nothing matches, instead of rendering a blank screen', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('habakkuk');
    expect(cardTitles()).toEqual([]);
    expect(document.querySelector('.history-search-count').textContent).toBe('Nothing matches');
    // The scroll-is-blank empty state belongs to an EMPTY history, not a
    // filtered one — the reader's trail is still there.
    expect(document.body.textContent).not.toContain('No history yet');
  });

  it('restores every row when the query is cleared', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('shepherd');
    expect(cardTitles()).toHaveLength(1);
    type('');
    expect(cardTitles()).toHaveLength(3);
    expect(document.querySelector('.history-search-count')).toBeNull();
  });
});

describe('HistoryScreen — search reaches inside collapsed groups', () => {
  // Two years back: its year/month/week/day groups are all default-CLOSED.
  const OLD_TS = Date.now() - 730 * DAY;
  const HISTORY = [
    chapter('psalms', 'Psalms', 1, today(5)),
    chapter('psalms', 'Psalms', 23, OLD_TS, 'The Lord Is My Shepherd'),
  ];

  it('leaves the old match hidden while no query is active', () => {
    setupGlobals();
    renderScreen(HISTORY);
    expect(cardTitles()).not.toContain('Psalm 23');
  });

  it('auto-expands the groups holding matches while the query is active', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('shepherd');
    expect(cardTitles()).toEqual(['Psalm 23']);
    // Every ancestor group is open, not merely mounted.
    for (const head of document.querySelectorAll('.history-year-header, .history-month-header, .history-week-header, .history-day-header')) {
      expect(head.getAttribute('aria-expanded')).toBe('true');
    }
  });

  it('drops groups that hold no match rather than showing empty shells', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('shepherd');
    // The current-month section held only the non-matching Psalm 1.
    expect(document.querySelector('.history-current-section')).toBeNull();
  });

  // 12-22: a visit of long ago, opened from its day, came Back to that year shut again and the row out of sight.
  it('names every heading and visit, so his place is kept by the row and not by the pixel (utils/scroll-place.js)', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('ps');
    const names = [...document.querySelectorAll('.history-screen button[aria-expanded], .history-entry-card')].map((el) => el.getAttribute('data-place'));
    expect(names).toHaveLength(7);                       // today and its visit; the year, month, week, day and the old visit
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(7);
    expect(names).toContain('visit ' + OLD_TS);
  });

  it('comes back with the days he opened open, and a search as he left it', () => {
    setReadingHost({ tab: () => ({ id: 't1' }), patch: () => {} });
    try {
      setupGlobals();
      renderScreen(HISTORY);
      const yearHead = () => document.querySelector('.history-year-header');
      for (let i = 0; i < 6; i++) {
        const shut = document.querySelector('.history-year-header[aria-expanded="false"], .history-month-header[aria-expanded="false"], .history-week-header[aria-expanded="false"], .history-day-header[aria-expanded="false"]');
        if (shut) fireEvent.click(shut);
      }
      expect(cardTitles()).toContain('Psalm 23');
      cleanup();
      renderScreen(HISTORY);
      expect(cardTitles()).toContain('Psalm 23');
      type('shepherd');
      fireEvent.click(yearHead());
      expect(cardTitles()).toEqual([]);
      cleanup();
      renderScreen(HISTORY);
      expect(cardTitles()).toEqual([]);                  // the search, and the year he shut in it
      type('');
      expect(cardTitles()).toContain('Psalm 23');       // browsing has its own
    } finally { setReadingHost(null); _forgetViewsForTests(); }
  });

  it('collapses back to the browsing arrangement once the query clears', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('shepherd');
    expect(cardTitles()).toContain('Psalm 23');
    type('');
    expect(cardTitles()).not.toContain('Psalm 23');
  });

  it('still lets a group be collapsed by hand during a search', () => {
    setupGlobals();
    renderScreen(HISTORY);
    type('shepherd');
    fireEvent.click(document.querySelector('.history-year-header'));
    expect(cardTitles()).toEqual([]);
    // …and that collapse belongs to THIS query only.
    type('psalm');
    expect(cardTitles()).toContain('Psalm 23');
  });
});

describe('HistoryScreen — resume chips on chapter rows', () => {
  const chipText = () => [...document.querySelectorAll('.idx-min-chip')].map((c) => c.textContent);

  it('shows no progress for a chapter with no frontier, and never a reading-time estimate', () => {
    setupGlobals({ progress: {} });
    renderScreen([chapter('psalms', 'Psalms', 1, today(5))]);
    expect(chipText()).toEqual([]);   // half-baked 23 (main 66daf0de7): no reading-time estimate
  });

  it('says "Read" for a chapter read to its end, and "N% read" when left part-way: one form, with when', () => {
    setupGlobals({
      progress: { [`${READ_VERSION_ID}:psalms:1`]: { b: 4, c: [1, 2, 3, 4], tw: 400, w: 400 } },
    });
    renderScreen([chapter('psalms', 'Psalms', 1, today(5))]);
    expect(chipText()).toEqual(['Read']);
    expect(document.querySelector('.history-entry-card').textContent).toMatch(/Read.*(ago|now)/i);   // the progress, then when
  });

  it('a visit of today says when in its own line; one of yesterday does not say again what its heading says', () => {
    setupGlobals();
    renderScreen([chapter('psalms', 'Psalms', 1, today(5)), chapter('psalms', 'Psalms', 2, today(5) - 86400000)]);
    const [now, before] = [...document.querySelectorAll('.history-entry-card')];
    expect(now.querySelector('.ui-row-meta').textContent).toMatch(/5.min ago$/);
    expect(document.querySelector('.history-entry-card .ui-row-value')).toBeNull();
    expect(before.textContent).not.toMatch(/ago|yesterday/i);
  });

  it('shows percent read (no minutes left) for a chapter left part-way', () => {
    setupGlobals({
      progress: { [`${READ_VERSION_ID}:psalms:1`]: { b: 10, c: [1, 2, 3, 4, 5, 6], tw: 500, w: 300 } },
    });
    renderScreen([chapter('psalms', 'Psalms', 1, today(5))]);
    const chip = document.querySelector('.idx-min-chip.in-progress');
    expect(chip).toBeTruthy();
    expect(chip.textContent).toBe('60% read');
  });

  it('reads the frontier under the SAME key the index card uses', () => {
    // Keyed for chapter 2; the row for chapter 1 must not borrow it.
    setupGlobals({
      progress: { [`${READ_VERSION_ID}:psalms:2`]: { b: 10, c: [1, 2, 3, 4, 5], tw: 500, w: 250 } },
    });
    renderScreen([chapter('psalms', 'Psalms', 1, today(5)), chapter('psalms', 'Psalms', 2, today(9))]);
    const cards = [...document.querySelectorAll('.ui-row')];
    expect(within(cards[0]).queryByText(/min left/)).toBeNull();
    expect(within(cards[0]).queryByText(/% read/)).toBeNull();
    expect(within(cards[1]).getByText('50% read')).toBeTruthy();
  });

  it('gives an unresolvable book no chip at all', () => {
    setupGlobals({ progress: {} });
    renderScreen([chapter('nowhere', 'Nowhere', 3, today(9))]);
    expect(chipText()).toEqual([]);
  });

  it('renders rows normally when the word counters are absent', () => {
    setupGlobals({ progress: {} });
    delete globalThis.countItemWords;
    renderScreen([chapter('psalms', 'Psalms', 1, today(5))]);
    expect(chipText()).toEqual([]);
    expect(cardTitles()).toHaveLength(1);
  });
});

/* C2-C [C6] — the other half of BACKLOG [26]. Letter rows were the named
   remainder: they live in a different key space (a collection readKey + a
   slug, not a bookId + a number), which is the ONLY reason they had no chip.
   COL_BY_INDEX_SC resolves that key space from the `volumeScreen` every
   letter row already stores. */
describe('HistoryScreen — resume chips on letter rows', () => {
  const chipText = () => [...document.querySelectorAll('.idx-min-chip')].map((c) => c.textContent);

  it('shows no estimate on a letter row with no frontier', () => {
    setupGlobals({ progress: {} });
    renderScreen([letter('the-wide-path', 'The Wide Path', 1, today(5))]);
    expect(chipText()).toEqual([]);   // half-baked 23: no estimate
  });

  it('shows percent-read and time-left for a letter left part-way', () => {
    setupGlobals({
      progress: { [`${READ_VERSION_ID}:volume-one:the-wide-path`]: { b: 10, c: [1, 2, 3, 4], tw: 400, w: 160 } },
    });
    renderScreen([letter('the-wide-path', 'The Wide Path', 1, today(5))]);
    const chip = document.querySelector('.idx-min-chip.in-progress');
    expect(chip).toBeTruthy();
    expect(chip.textContent).toBe('40% read');
  });

  it('reads the frontier under v1:<collection readKey>:<letterId>, not a neighbor', () => {
    setupGlobals({
      progress: { [`${READ_VERSION_ID}:volume-one:the-seventh-day`]: { b: 10, c: [1, 2, 3, 4, 5], tw: 400, w: 200 } },
    });
    renderScreen([
      letter('the-wide-path', 'The Wide Path', 1, today(5)),
      letter('the-seventh-day', 'The Seventh Day', 2, today(9)),
    ]);
    const cards = [...document.querySelectorAll('.ui-row')];
    expect(within(cards[0]).queryByText(/min left/)).toBeNull();
    expect(within(cards[0]).queryByText(/% read/)).toBeNull();
    expect(within(cards[1]).getByText('50% read')).toBeTruthy();
  });

  it('gives a legacy row with no volumeScreen no chip rather than guessing a collection', () => {
    setupGlobals({ progress: {} });
    renderScreen([letter('the-wide-path', 'The Wide Path', 1, today(5), { volumeScreen: undefined })]);
    expect(chipText()).toEqual([]);
    expect(cardTitles()).toEqual(['The Wide Path']);   // the row itself still renders
  });

  it('leaves study-chapter rows chipless — their index has no chip to match', () => {
    setupGlobals({ progress: {} });
    renderScreen([study('the-lamb-of-god', 'The Lamb of God', 3, today(5))]);
    expect(chipText()).toEqual([]);
  });

  it('sweeps each corpus ONCE per render and never for a collapsed group', () => {
    // Auto-expanded day groups must not jank: the item map is built lazily on
    // first touch, per SOURCE, and a group that is not open never asks.
    const calls = [];
    setupGlobals({ progress: {}, bookItemsFor: (id) => { calls.push(id); return bookItemsFor(id); } });
    renderScreen([
      letter('the-wide-path', 'The Wide Path', 1, today(5)),
      letter('the-seventh-day', 'The Seventh Day', 2, today(6)),
      chapter('psalms', 'Psalms', 1, today(7)),
      chapter('psalms', 'Psalms', 2, today(8)),
      // Two years back — its groups are default-CLOSED, so its rows never render.
      chapter('psalms', 'Psalms', 3, Date.now() - 730 * DAY),
    ]);
    expect(calls).toEqual(['volume-one', 'psalms']);
  });
});

/* C2-C [C8] — this screen is FOUR nested accordions (year > month > week >
   day). The chevron rotates for a sighted reader; a screen reader heard
   "Today · 4, button" whether the group was open or shut, on every level. */
describe('HistoryScreen — accordion state is announced', () => {
  const OLD_TS = Date.now() - 730 * DAY;
  const HISTORY = [
    chapter('psalms', 'Psalms', 1, today(5)),
    chapter('psalms', 'Psalms', 23, OLD_TS, 'The Lord Is My Shepherd'),
  ];

  const headers = () => ({
    year: document.querySelector('.history-year-header'),
    month: document.querySelector('.history-month-header'),
    week: document.querySelector('.history-week-header'),
    day: document.querySelector('.history-day-header'),
  });

  it('marks every level with aria-expanded', () => {
    setupGlobals();
    renderScreen(HISTORY);
    const h = headers();
    // Today's day group + the most recent year default open; its month/week
    // follow, so all four levels carry a state and none of them is missing.
    for (const key of ['year', 'month', 'week', 'day']) {
      expect(h[key], key).toBeTruthy();
      expect(h[key].getAttribute('aria-expanded'), key).toMatch(/^(true|false)$/);
    }
  });

  it('flips the announced state with the chevron, on every level', () => {
    setupGlobals();
    renderScreen(HISTORY);
    for (const key of ['year', 'day']) {
      const before = headers()[key].getAttribute('aria-expanded');
      fireEvent.click(headers()[key]);
      const after = headers()[key].getAttribute('aria-expanded');
      expect(after, key).not.toBe(before);
      // …and it still agrees with the chevron the sighted reader sees.
      expect(!!headers()[key].querySelector('.history-chevron.is-open'), key).toBe(after === 'true');
    }
  });

  it('reports the search-time auto-expansion too', () => {
    setupGlobals();
    renderScreen(HISTORY);
    expect(headers().year.getAttribute('aria-expanded')).toBe('true');
    type('shepherd');
    // Every surviving group holds a match and is flung open — say so.
    for (const head of document.querySelectorAll('.history-year-header, .history-month-header, .history-week-header, .history-day-header')) {
      expect(head.getAttribute('aria-expanded')).toBe('true');
    }
  });
});

/* JOURNEY ROW 3 (2026-09-12): a reader's screen must not ask them to clean it. Three "Chosen by God"
   rows at 4 m, 25 m and 31 m ago used to sit under a "Deduplicate (2)" chore button; now the
   same reading on the same calendar day is ONE row carrying how many times it was opened, at its
   newest visit's time, and the button is gone. Collapsed at display time, so a trail written
   before today collapses too and no stored row is touched — the store keeps every visit. */
describe('HistoryScreen — repeats collapse into one row per reading per day', () => {
  /* All within ONE day group: spaced by seconds, not `today(minutes)` — a fixture that reaches 35
     minutes back straddles midnight for the first half-hour of every day (caught 2026-08-10). */
  const now = Date.now();
  // Genesis 1 sits beside the Psalms 1 repeats on purpose: identity is the KEY, and a fold by
  // (type, chapter number) would read "chapter 1 of some book" three times and make it one row
  // (verifier-2's D', 2026-09-12). Genesis is not in this harness's BOOKS, so its row is chipless.
  const REPEATS = [
    chapter('psalms', 'Psalms', 23, now - 1000, 'The Lord Is My Shepherd'),
    chapter('psalms', 'Psalms', 1, now - 2000),
    chapter('psalms', 'Psalms', 1, now - 3000),
    chapter('psalms', 'Psalms', 1, now - 4000),
    chapter('genesis', 'Genesis', 1, now - 5000),
  ];
  const cardLabels = () => [...document.querySelectorAll('.history-entry-label')].map((t) => t.textContent);
  const rowVisits = () => [...document.querySelectorAll('.ui-row')]
    .map((r) => (r.querySelector('.history-entry-visits') || {}).textContent || '');

  it('one row per reading per day, at the newest visit, with no visit count; another book at the same number is its own row', () => {
    setupGlobals();
    renderScreen(REPEATS);
    expect(cardTitles()).toEqual(['Psalm 23', 'Psalm 1', 'Genesis 1']);
    expect(cardLabels()).toEqual(['The Lord Is My Shepherd']);
    expect(rowVisits()).toEqual(['', '', '']);   // half-baked 23: no visit count on a row
    // The day header counts places, then visits (mock v2 l-hist: "1 place · 2 visits").
    expect(document.querySelector('.history-day-count').textContent).toBe('3 places \xB7 5 visits');
    expect(document.querySelector('.history-dedupe-btn'), 'the chore button is gone').toBeNull();
  });

  it('the collapsed row is the NEWEST visit and opens that reading', () => {
    setupGlobals();
    const onSelect = vi.fn();
    renderScreen(REPEATS, { onSelect });
    const rows = [...document.querySelectorAll('.ui-row')];
    expect(rows, 'three rows: the three Psalms 1 visits are one, Genesis 1 is not one of them').toHaveLength(3);
    fireEvent.click(rows[1]);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toMatchObject({ key: 'ch:psalms:1', ts: now - 2000 });
  });

  it('folds inside the year/month tree too: last month\'s repeats of one reading are one row (the older-month site is its own call)', () => {
    // verifier-2's H2 (2026-09-12): every other fixture is today/yesterday, so a fold dropped at the
    // tree site alone passed the file. The 10th of last month at noon is never today or yesterday
    // and never straddles midnight; its year, month and week open by default, its day does not.
    setupGlobals();
    const d = new Date();
    const noon = new Date(d.getFullYear(), d.getMonth() - 1, 10, 12).getTime();
    renderScreen([
      chapter('psalms', 'Psalms', 1, noon),
      chapter('psalms', 'Psalms', 1, noon - 5000),
    ]);
    expect(cardTitles(), 'the day is shut until tapped').toEqual([]);
    fireEvent.click(document.querySelector('.history-day-header'));
    expect(cardTitles()).toEqual(['Psalm 1']);
    expect(rowVisits()).toEqual(['']);
    expect(document.querySelector('.history-day-count').textContent).toBe('1 place \xB7 2 visits');
  });

  it('CONTROL (green on the base tree by design): the same reading on ANOTHER day is its own row — collapse is per calendar day', () => {
    // On a pinned mid-month noon: on a real 1st of the month (or just after midnight) "yesterday" falls in last
    // month's group, which opens shut, and the second row is not shown.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 15, 12) });
    try {
      setupGlobals();
      const at = Date.now();
      const twoDays = [
        chapter('psalms', 'Psalms', 1, at - 1000),
        chapter('psalms', 'Psalms', 1, at - 1000 - 86400000),        // yesterday: default-open, like today
      ];
      renderScreen(twoDays);
      expect(cardTitles()).toEqual(['Psalm 1', 'Psalm 1']);
      expect(document.querySelectorAll('.history-entry-visits')).toHaveLength(0);
    } finally { vi.useRealTimers(); }
  });

  it('a filtering query collapses the same way (the rule is the view\'s, not the button\'s)', () => {
    setupGlobals();
    renderScreen(REPEATS);
    type('chapter 1');
    expect(cardTitles()).toEqual(['Psalm 1', 'Genesis 1']);
    expect(cardLabels(), 'the title has the book').toEqual([]);
    expect(rowVisits()).toEqual(['', '']);
  });
});

/* Yesterday on the 1st (2026-11-01). On the 1st, yesterday belongs to last month (on January 1, to
   last year), so it renders inside the year/month/week tree as a `ymd:` day, and only the
   current-month `cd:` id was default-open: the year, month and week opened, and the day under them
   read "Yesterday" but sat shut. Found the morning the CONTROL row above went red. The clock is
   pinned because on any other date this file never builds the case. */
describe('HistoryScreen — yesterday stays open on the 1st, when it is last month\'s', () => {
  afterEach(() => { vi.useRealTimers(); });

  const dayHeader = (label) => [...document.querySelectorAll('.history-day-header')]
    .find((h) => h.querySelector('.history-day-label').textContent === label);

  it.each([
    ['on the 1st of a month, yesterday in last month', new Date(2026, 10, 1, 12), 'Fri · Oct 30'],
    ['on January 1, yesterday inside last year\'s tree', new Date(2027, 0, 1, 12), 'Wed · Dec 30'],
  ])('%s', (_case, pinned, dayBeforeLabel) => {
    vi.setSystemTime(pinned);
    setupGlobals();
    const t = pinned.getTime();
    renderScreen([
      chapter('psalms', 'Psalms', 1, t - 3600000),   // today, 11:00
      chapter('psalms', 'Psalms', 2, t - DAY),       // yesterday, noon
      chapter('psalms', 'Psalms', 3, t - 2 * DAY),   // the day before, same week
    ]);
    const yest = dayHeader('Yesterday');
    expect(yest, 'yesterday keeps its label').toBeTruthy();
    expect(yest.getAttribute('aria-expanded')).toBe('true');
    expect(cardTitles(), 'today\'s row, then yesterday\'s').toEqual(['Psalm 1', 'Psalm 2']);
    // CONTROL: only yesterday opens; an older day in the same open week stays shut.
    expect(dayHeader(dayBeforeLabel).getAttribute('aria-expanded')).toBe('false');
  });
});

/* Sweep W69: a search opens every group that holds a match, so one letter typed into a 2,000-visit
   history drew nearly all of it at once (a chip each), and every keystroke rebuilt every visit's
   search text. The newest 100 matches draw; "Show all N matches" draws the rest, until the query
   changes. */
describe('HistoryScreen — a broad search in a long history', () => {
  const LONG = Array.from({ length: 250 }, (_, i) => chapter('psalms', 'Psalms', i + 1, today(i + 1)));
  const shown = () => document.querySelectorAll('.ui-row-title').length;
  const more = () => document.querySelector('.history-show-all');

  it('draws the newest 100 matches and offers the rest', () => {
    setupGlobals();
    renderScreen(LONG);
    type('psalms');
    expect(shown()).toBe(100);
    expect(document.querySelector('.history-search-count').textContent).toBe('250 visits match · newest 100 shown');
    expect(cardTitles()[0]).toBe('Psalm 1');   // the newest visit (Psalm 1, a minute ago)
    expect(more().textContent).toBe('Show all 250 matches');
    fireEvent.click(more());
    expect(shown()).toBe(250);
    expect(more()).toBeNull();
    // A new query starts capped again.
    type('psalms 1');
    expect(shown()).toBe(100);
  });

  it('draws everything, with no offer, when the matches fit', () => {
    setupGlobals();
    renderScreen(LONG);
    type('psalms 2');   // 2, 20-29, 200-250 = 62
    expect(shown()).toBe(62);
    expect(more()).toBeNull();
    expect(document.querySelector('.history-search-count').textContent).toBe('62 visits match');
  });

  it('builds each visit\'s search text once, not once per keystroke', () => {
    setupGlobals();
    let reads = 0;
    const counted = LONG.map((e) => { const c = { ...e }; Object.defineProperty(c, 'bookTitle', { get() { reads++; return e.bookTitle; }, enumerable: true }); return c; });
    renderScreen(counted);
    const before = reads;
    for (const q of ['p', 'ps', 'psa', 'psal']) type(q);
    // Building one visit's text reads bookTitle twice; the 100 drawn cards read it again.
    expect(reads - before).toBeLessThanOrEqual(2 * LONG.length + 4 * 100 * 2);
  });
});

describe('HistoryScreen — remove one row (0610)', () => {
  const HISTORY = [
    chapter('psalms', 'Psalms', 23, today(5), 'The Lord Is My Shepherd'),
    chapter('psalms', 'Psalms', 23, today(20), 'The Lord Is My Shepherd'),
    letter('the-wide-path', 'The Wide Path', 1, today(60)),
  ];
  beforeEach(() => { globalThis.ReactDOM = ReactDOM; });
  afterEach(() => { delete globalThis.ReactDOM; });
  const removeBtns = () => [...document.querySelectorAll('.history-entry-card .ui-row-remove, .ui-row.history-entry-card button[aria-label^="Remove "]')];

  it('each row has a Remove button; one tap hands the row (its key and day) to onRemoveVisit, with no confirm (its Undo is the way back)', () => {
    setupGlobals();
    const onRemoveVisit = vi.fn();
    renderScreen(HISTORY, { onRemoveVisit });
    const btns = [...document.querySelectorAll('button[aria-label^="Remove "][aria-label$=" from history"]')];
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['Remove Psalm 23 from history', 'Remove The Wide Path from history']);
    fireEvent.click(btns[0]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();      // hub 11-17: five rows out is not five sheets
    expect(onRemoveVisit).toHaveBeenCalledTimes(1);
    expect(onRemoveVisit.mock.calls[0][0]).toMatchObject({ key: 'ch:psalms:23', ts: HISTORY[0].ts, visits: 2 });
  });

  it('no Remove buttons when the route offers no remove', () => {
    setupGlobals();
    renderScreen(HISTORY);
    expect(document.querySelectorAll('button[aria-label$=" from history"]').length).toBe(0);
    expect(removeBtns().length).toBe(0);
  });
});

describe('History day headers show whether they are folded (fix list #27)', () => {
  it('every day header carries the arrow the year and month headers have, turned when open', () => {
    setupGlobals();
    renderScreen([
      chapter('psalms', 'Psalms', 23, today(5)),
      chapter('psalms', 'Psalms', 1, Date.now() - 2 * DAY),
      letter('the-wide-path', 'The Wide Path', 1, Date.now() - 3 * DAY),
    ]);
    const days = [...document.querySelectorAll('.history-day-header')];
    expect(days.length).toBeGreaterThan(0);
    for (const d of days) {
      const chev = d.querySelector('.history-chevron');
      expect(chev).not.toBeNull();
      expect(chev.getAttribute('aria-hidden')).toBe('true');
      expect(chev.classList.contains('is-open')).toBe(d.getAttribute('aria-expanded') === 'true');
    }
  });
});
