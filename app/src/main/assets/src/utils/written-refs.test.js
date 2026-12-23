import { describe, it, expect } from 'vitest';
import { writtenRefs } from './written-refs.js';

/** What is found: the words as he wrote them, and where they lead. @param {string} t */
const found = (t) => writtenRefs(t).map((r) => t.slice(r.at, r.to) + ' > ' + [r.go.bookId, r.go.chapter, r.go.verse, r.go.verseEnd].filter((x) => x != null).join(' '));

describe('writtenRefs: the places in his own words', () => {
  it('a name written whole, with a verse, a range or neither', () => {
    expect(found('Read Isaiah 40:31 and John 3:16-18.')).toEqual(['Isaiah 40:31 > isaiah 40 31', 'John 3:16-18 > john 3 16 18']);
    expect(found('Psalm 23 this morning, psalm 91 tonight')).toEqual(['Psalm 23 > psalms 23', 'psalm 91 > psalms 91']);
    expect(found('Genesis 1–3, then Song of Songs 2:4')).toEqual(['Genesis 1–3 > genesis 1', 'Song of Songs 2:4 > songofsolomon 2 4']);
    expect(found('(1 John 4:8) and II Timothy 1:7, 1 Cor. 13:4–7')).toEqual(['1 John 4:8 > 1john 4 8', 'II Timothy 1:7 > 2timothy 1 7', '1 Cor. 13:4–7 > 1corinthians 13 4 7']);
    expect(found('Matthew 5:3; Jude 3')).toEqual(['Matthew 5:3 > matthew 5 3', 'Jude 3 > jude 1 3']);
  });
  it('a short name only with a verse', () => {
    expect(found('Rom 8:28, Ps 23:1, Isa. 40:31ff')).toEqual(['Rom 8:28 > romans 8 28', 'Ps 23:1 > psalms 23 1', 'Isa. 40:31ff > isaiah 40 31']);
    expect(found('On Mar 3 Dan 4 came')).toEqual([]);
  });
  it('words that only look like one are left alone', () => {
    expect(found('Is 9:30 too early? mark 7 boxes, my job 2, chapter 3, at 10:30')).toEqual([]);
    expect(found('Genesis 51, John 3:1666, Philemon 40:2, 12/23/2026')).toEqual([]);
  });
  it('a number before the name that is not the book’s', () => {
    expect(found('verse 1 Genesis 3:4')).toEqual(['Genesis 3:4 > genesis 3 4']);
  });
});
