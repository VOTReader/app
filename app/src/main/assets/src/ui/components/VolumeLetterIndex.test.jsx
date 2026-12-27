// @ts-nocheck — free-var globals stubbed per test (bundle-d component contract)
/* VolumeLetterIndex — the "N min" reading-time chip on letter rows.
   ──────────────────────────────────────────────────────────────────
   The chip estimates from the row's OWN letter object (Format A blocks
   or Format B paragraphs) via the shared word-count module, at the
   user's measured pace when ReadingStatsStore has one (230-wpm default
   otherwise). Contracts pinned here: the estimate itself, the measured-
   pace override, the absent-counter guard (no chip, no crash), and the
   entry rows (Words To Live By) keep their chip too. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { VolumeLetterIndex } from './VolumeLetterIndex.jsx';
import { setReadingHost } from '../../utils/reading-list.js';
import { _forgetViewsForTests } from '../../utils/tab-view.js';
import { countItemWords, readingMinutes } from '../../utils/word-count.js';

const GLOBALS = ['countItemWords', 'readingMinutes', 'ReadingStatsStore'];

function setupCounters() {
  globalThis.countItemWords = countItemWords;
  globalThis.readingMinutes = readingMinutes;
}

afterEach(() => {
  cleanup();
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const words = (n) => Array.from({ length: n }, () => 'w').join(' ');
// Format A letter — 460 words at the 230-wpm default → 2 min.
const LETTER_A = {
  id: 'the-wide-path', num: 1, title: 'The Wide Path', date: '3/28/05',
  blocks: [{ type: 'para', segments: [{ t: 'text', v: words(460) }] }],
};
// Format B entry — paragraphs shape resolves through the same counter.
const ENTRY_B = {
  id: 'matters-of-the-heart', num: 11, title: 'Matters of the Heart', date: '',
  paragraphs: [{ align: 'justify', text: words(230) }],
};

const renderIndex = (props = {}) => render(
  <VolumeLetterIndex
    volumeTitle="Volume One"
    letters={[LETTER_A]}
    onSelect={() => {}}
    currentLetter={null}
    isRead={() => false}
    markAsReadEnabled={false}
    {...props}
  />
);

describe('VolumeLetterIndex — "N min" reading-time chip', () => {
  it('renders the chip from the letter word count at the default pace', () => {
    setupCounters();
    renderIndex();
    expect(document.querySelector('.idx-min-chip').textContent).toBe('2 min read');
  });

  it('counts Format B paragraph entries through the same shared counter', () => {
    setupCounters();
    renderIndex({ letters: [ENTRY_B, LETTER_A].map((l) => ({ ...l, date: '' })) });
    expect(document.querySelector('.idx-min-chip').textContent).toBe('1 min read');
  });

  it('uses the measured pace when ReadingStatsStore has one', () => {
    setupCounters();
    globalThis.ReadingStatsStore = { measuredWpm: () => 100 };
    renderIndex();
    expect(document.querySelector('.idx-min-chip').textContent).toBe('5 min read');
  });

  it('renders no chip when the word counters are absent (guard path)', () => {
    renderIndex();
    expect(document.querySelector('.idx-min-chip')).toBeNull();
  });

  /* Words To Live By: 149 rows said "1 min" each. */
  it('a time nearly every entry takes is said once, over the list; a row says only what differs', () => {
    setupCounters();
    const many = Array.from({ length: 19 }, (_, i) => ({ ...ENTRY_B, id: 'e' + i, num: i + 1 }));
    const long = { ...ENTRY_B, id: 'long', num: 20, paragraphs: [{ align: 'justify', text: words(690) }] };
    globalThis.ReadingStatsStore = { measuredWpm: () => null, getProgress: (k) => (k === 'k:e3' ? { b: 4, c: [0, 1], w: 100, tw: 230, t: 1 } : null) };
    const { container } = renderIndex({ letters: [...many, long], noun: 'entry', progressKeyFor: (id) => 'k:' + id });
    expect(container.querySelector('.ui-label-aside').textContent).toBe('20 entries · about 1 min read\u00a0each');
    expect([...container.querySelectorAll('.sty-row .ui-row-value')].map((v) => v.textContent)).toEqual(['43% read · 1 min left', '3 min read']);
  });

  it('where the times differ, each entry row keeps its own, at its end', () => {
    setupCounters();
    const { container } = renderIndex({ letters: [ENTRY_B, { ...ENTRY_B, id: 'c', num: 12, paragraphs: [{ align: 'justify', text: words(690) }] }], noun: 'entry' });
    expect(container.querySelector('.ui-label-aside').textContent).toBe('2 entries');
    const row = document.querySelector('.ui-group .sty-row');
    expect(row.querySelector('.ui-row-over')).toBeNull();
    expect(row.querySelector('.ui-row-num').textContent).toBe('Entry 11');
    // no dates in this list: the time stands at the row's end, and the row is one line
    expect(row.querySelector('.ui-row-meta')).toBeNull();
    expect(row.querySelector('.ui-row-value').textContent).toBe('1 min read');
  });
});

describe('VolumeLetterIndex — what has been read', () => {
  it('is not marked: no "29 of 29 read", no check beside a letter, no bar (Corbin 12-22)', () => {
    for (const isRead of [() => true, (id) => id === 'the-wide-path']) {
      const { container } = renderIndex({ markAsReadEnabled: true, isRead });
      expect(container.querySelector('.ui-row-mark')).toBeNull();
      expect(container.querySelector('.ui-progress')).toBeNull();
      expect(container.querySelector('.ui-label-aside').textContent).toMatch(/^\d+ letters?$/);
      expect(container.textContent).not.toMatch(/\bread\b/i);
      cleanup();
    }
  });
});

describe('VolumeLetterIndex — the kit page (vot-ui 2026-11-15)', () => {
  const B = { id: 'b', num: 2, title: 'The Seventh Day', date: '4/18/05' };
  it('a row is its number in the gutter, the name, and one line: "date in words · time"', () => {
    const { container } = renderIndex({ letters: [LETTER_A] });
    const row = container.querySelector('.ui-group .sty-row');
    expect(row.querySelector('.ui-row-over')).toBeNull();
    expect(row.querySelector('.ui-row-title').textContent).toBe('The Wide Path');
    expect(row.querySelector('.ui-row-meta').textContent).toMatch(/^March\u00a028,\u00a02005/);
    expect(row.querySelector('.ui-row-num').textContent).toBe('Letter 1');
    expect(row.querySelector('.ui-row-num .sr-only').textContent).toBe('Letter ');
  });
  it('the preface keeps the column and has no number in it; past 99 the column is three digits wide', () => {
    const { container } = renderIndex({ letters: [LETTER_A], preface: { id: 'p', title: 'Preface to it' } });
    const row = container.querySelector('.ui-group .sty-row');
    expect(row.querySelector('.ui-row-text').classList.contains('has-num')).toBe(true);
    expect(row.querySelector('.ui-row-num')).toBeNull();
    expect(row.querySelector('.ui-row-meta').textContent).toMatch(/^Preface/);
    expect(container.querySelector('.ui-group').classList.contains('is-num-3')).toBe(false);
    cleanup();
    const long = Array.from({ length: 120 }, (_, i) => ({ ...LETTER_A, id: 'l' + i, num: i + 1 }));
    expect(renderIndex({ letters: long }).container.querySelector('.ui-group').classList.contains('is-num-3')).toBe(true);
  });
  it('nothing read, or all of it: no card, for the first row already says where to start', () => {
    const picked = [];
    const { container } = renderIndex({ letters: [LETTER_A, B], onSelect: (id) => picked.push(id) });
    expect(container.querySelector('.sty-next')).toBeNull();
    container.querySelector('.ui-group .sty-row').click();
    expect(picked).toEqual(['the-wide-path']);
    cleanup();
    expect(renderIndex({ letters: [LETTER_A, B], markAsReadEnabled: true, isRead: () => true }).container.querySelector('.sty-next')).toBeNull();
  });
  it('one read: the card says Up next', () => {
    const { container } = renderIndex({ letters: [LETTER_A, B], markAsReadEnabled: true, isRead: (id) => id === 'the-wide-path' });
    expect(container.querySelector('.sty-next').textContent).toContain('Up next');
    expect(container.querySelector('.sty-next').textContent).toContain('The Seventh Day');
  });
  it('the preface opens through onSelectPreface and its meta line starts "Preface"', () => {
    const got = [];
    const { container } = renderIndex({ preface: { id: 'pre', title: 'To the Reader' }, onSelectPreface: (id) => got.push(id) });
    const first = container.querySelector('.ui-group .sty-row');
    expect(first.querySelector('.ui-row-meta').textContent).toMatch(/^Preface/);
    first.click();
    expect(got).toEqual(['pre']);
  });
  it('the letter the reader is in is the current row', () => {
    const { container } = renderIndex({ letters: [LETTER_A, B], currentLetter: 'b' });
    expect(container.querySelector('.sty-row[aria-current="true"] .ui-row-title').textContent).toBe('The Seventh Day');
  });
});

describe('VolumeLetterIndex — smart-resume progress chip ([26])', () => {
  it('weights the percentage and time-left by words, not paragraph count', () => {
    /** @type {any} */ (globalThis).ReadingStatsStore = {
      measuredWpm: () => null,
      getProgress: () => ({ b: 4, c: [0, 1], w: 100, tw: 1000, t: 1 }),
    };
    setupCounters();
    const { container } = renderIndex({ progressKeyFor: (id) => 'v1:vol:' + id });
    expect(container.querySelector('.idx-min-chip').textContent).toBe('10% read · 4 min left');
  });

  it('an in-progress letter shows "N% read · M min left" instead of the cold total', () => {
    /** @type {any} */ (globalThis).ReadingStatsStore = {
      measuredWpm: () => null,
      getProgress: (key) => key === 'v1:vol:the-wide-path' ? { b: 10, c: [0, 1, 2, 3, 4, 5], t: 1 } : null,
    };
    try {
      setupCounters();
      const { container } = renderIndex({ progressKeyFor: (id) => 'v1:vol:' + id });
      const chip = container.querySelector('.idx-min-chip');
      expect(chip.classList.contains('in-progress')).toBe(true);
      expect(chip.textContent).toMatch(/^60% read · \d+ min left$/);
    } finally { delete /** @type {any} */ (globalThis).ReadingStatsStore; }
  });

  it('no frontier (or a complete one) falls back to the cold "N min" chip', () => {
    /** @type {any} */ (globalThis).ReadingStatsStore = {
      measuredWpm: () => null,
      getProgress: () => ({ b: 5, c: [0, 1, 2, 3, 4], t: 1 }),   // fully credited
    };
    try {
      setupCounters();
      const { container } = renderIndex({ progressKeyFor: (id) => 'k:' + id });
      const chip = container.querySelector('.idx-min-chip');
      expect(chip.classList.contains('in-progress')).toBe(false);
      expect(chip.textContent).toMatch(/^\d+ min read$/);
    } finally { delete /** @type {any} */ (globalThis).ReadingStatsStore; }
  });
});

// In Safari a reload of a volume's contents put the reader where he had stood, then brought in the letter he had last read (2026-12-27).
it("the reader's row comes on the screen while it is news: a list he comes back to stands where he left it", () => {
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
  const moves = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
  const letters = [LETTER_A, { ...LETTER_A, id: 'letter-b', num: 2 }];
  const visit = (props) => { moves.mockClear(); renderIndex({ letters, ...props }).unmount(); return moves.mock.calls.length; };
  setReadingHost({ tab: () => ({ id: 't1' }), patch: () => {} });
  try {
    expect(visit({ currentLetter: LETTER_A.id })).toBe(1);
    expect(visit({ currentLetter: LETTER_A.id })).toBe(0);
    expect(visit({ currentLetter: 'letter-b' })).toBe(1);
    expect(visit({ currentLetter: 'letter-b', volumeTitle: 'Volume Two' })).toBe(1);
  } finally { moves.mockRestore(); setReadingHost(null); _forgetViewsForTests(); }
});

// He taps letter 10, reads on to 19 and goes Back: the place he left the list at was put back over the row, or under it, by the engine.
it('after a place that is being put back, the list goes to the letter he is in now', () => {
  vi.useFakeTimers();
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
  const moves = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
  document.body.classList.add('scroll-restoring');
  try {
    renderIndex({ currentLetter: LETTER_A.id });
    vi.advanceTimersByTime(400);   // a slow phone
    expect(moves).not.toHaveBeenCalled();
    document.body.classList.remove('scroll-restoring');
    vi.advanceTimersByTime(1000);
    expect(moves.mock.calls).toEqual([[{ block: 'center', behavior: 'instant' }]]);   // it stands there: a glide of fifteen letters ran on under his finger
  } finally { document.body.classList.remove('scroll-restoring'); moves.mockRestore(); vi.useRealTimers(); }
});
