/* A page, and the page after a finished visit, as a History row (utils/next-visit.js). */
import { describe, it, expect } from 'vitest';
import { nextVisit } from './next-visit.js';

const bible = (bookId, chapterNum) => ({ type: 'chapter', bookId, bookTitle: 'x', chapterNum });

describe('nextVisit', () => {
  it('the next chapter, and past a book\'s last the next book', () => {
    expect(nextVisit(bible('john', 15))).toEqual({ type: 'chapter', bookId: 'john', bookTitle: 'John', chapterNum: 16, next: true });
    expect(nextVisit(bible('john', 21))).toMatchObject({ bookId: 'acts', bookTitle: 'Acts', chapterNum: 1 });
    expect(nextVisit(bible('malachi', 4))).toMatchObject({ bookId: 'matthew-plain', bookTitle: 'Matthew', chapterNum: 1 });
  });

  it('the next letter, with the screen its row is opened by', () => {
    expect(nextVisit({ type: 'letter', letterId: 'chosen-by-god', volumeScreen: 'vot-one-index' }))
      .toMatchObject({ type: 'letter', volumeScreen: 'vot-one-index', letterId: expect.any(String), letterTitle: expect.stringMatching(/./) });
  });
});
