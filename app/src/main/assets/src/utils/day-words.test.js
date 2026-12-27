import { describe, it, expect } from 'vitest';
import { MONTHS, dateWords } from './day-words.js';
import { JournalHelpers } from '../data/journal-helpers.js';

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
});
