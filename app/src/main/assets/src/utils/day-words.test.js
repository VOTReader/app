import { describe, it, expect } from 'vitest';
import { MONTHS, dateWords, dayKey } from './day-words.js';
import { JournalHelpers } from '../data/journal-helpers.js';
import { todayKey } from '../data/plan-engine.js';
import { _jrnDateStr } from '../stores/journal-stats-store.js';

const year = new Date().getFullYear();

describe('a day in words', () => {
  it('"Month D, YYYY" in the reader\'s own time, and nothing for no stamp', () => {
    expect(dateWords(new Date(2026, 6, 3).getTime())).toBe('July 3, 2026');
    expect(dateWords(new Date(2026, 6, 3, 23, 59).getTime())).toBe('July 3, 2026');
    expect(dateWords(0)).toBe('');
    expect(dateWords(null)).toBe('');
  });

  it('every month by its name, and by its first three letters in the journal\'s short dates', () => {
    const at = (/** @type {number} */ m, y = year) => new Date(y, m, 14, 12).getTime();
    expect(MONTHS.map((_, m) => dateWords(at(m)))).toEqual(['January', 'February', 'March', 'April', 'May', 'June', 'July',
      'August', 'September', 'October', 'November', 'December'].map((n) => `${n} 14, ${year}`));
    expect(MONTHS.map((_, m) => JournalHelpers.shortDate(at(m)))).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug',
      'Sep', 'Oct', 'Nov', 'Dec'].map((n) => `${n} 14`));
    expect(JournalHelpers.shortDate(at(4, year - 1))).toBe(`May 14, ${year - 1}`);
    expect(JournalHelpers.longDate(at(4))).toBe(`May 14, ${year}`);
    expect(JournalHelpers.shortDate(0) + JournalHelpers.longDate(0)).toBe('');
  });

  it('a stamp that is no date stops nothing: the Journal lists the other entries too', () => {
    for (const bad of ['a word', '1798380000000', NaN, {}]) {
      expect(typeof JournalHelpers.shortDate(/** @type {any} */ (bad))).toBe('string');
      expect(typeof JournalHelpers.longDate(/** @type {any} */ (bad))).toBe('string');
    }
  });
});

describe("a day's key", () => {
  it('is the reader\'s own calendar day from its first minute to its last, two digits each', () => {
    for (const [h, m] of [[0, 0], [12, 0], [23, 59]]) expect(dayKey(new Date(2026, 0, 5, h, m))).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(dayKey(new Date(2028, 1, 29))).toBe('2028-02-29');
  });

  it('is the same day for a plan, for the streaks and for a file name', () => {
    for (let i = 0; i < 800; i++) {
      const d = new Date(2026, 0, 1 + i, i % 24, i % 60), key = dayKey(d);
      expect([todayKey(d), _jrnDateStr(d.getTime())]).toEqual([key, key]);
      const [y, m, day] = key.split('-').map(Number);
      expect([y, m, day]).toEqual([d.getFullYear(), d.getMonth() + 1, d.getDate()]);
    }
  });
});
