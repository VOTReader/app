/* book-category: OT/NT classification, by the canon list (data/canon-books.js). It read index.html's OT_BOOK_IDS, which is
   empty until the Bible's text has landed: a link tapped in the first seconds said "Psalm 122:1 · New Testament". */
import { describe, it, expect, afterEach } from 'vitest';
import { bookCategory } from './book-category.js';

/** @type {any} */
const g = globalThis;

const OT_39 = ['genesis', 'exodus', 'leviticus', 'numbers', 'deuteronomy', 'joshua', 'judges', 'ruth', '1samuel', '2samuel', '1kings', '2kings', '1chronicles', '2chronicles', 'ezra', 'nehemiah', 'esther', 'job', 'psalms', 'proverbs', 'ecclesiastes', 'songofsolomon', 'isaiah', 'jeremiah', 'lamentations', 'ezekiel', 'daniel', 'hosea', 'joel', 'amos', 'obadiah', 'jonah', 'micah', 'nahum', 'habakkuk', 'zephaniah', 'haggai', 'zechariah', 'malachi'];

afterEach(() => { delete g.OT_BOOK_IDS; });

describe('bookCategory', () => {
  it('knows the 39 books of the Old Testament before the Bible is on the page', () => {
    g.OT_BOOK_IDS = new Set();
    expect(OT_39).toHaveLength(39);
    for (const book of OT_39) expect(bookCategory(book)).toBe('Old Testament');
  });

  it('classifies the NT books, both Matthews and an unknown id as New Testament', () => {
    for (const book of ['matthew', 'matthew-plain', 'mark', 'luke', 'john', 'acts', 'romans', 'revelation', 'Genesis', '']) {
      expect(bookCategory(book)).toBe('New Testament');
    }
  });
});
