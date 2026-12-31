/* first-letter: reading begins where the Volumes do (Timothy, 2026-12-30: not at Letter 1). */
import { describe, it, expect } from 'vitest';
import { FIRST_LETTER, firstLetterWords } from './first-letter.js';
import { navOfPlace, nextPlace, placeName, prevPlace } from './reading-order.js';

describe('first-letter', () => {
  const place = /** @type {const} */ ({ kind: 'letter', col: FIRST_LETTER.volKey, id: FIRST_LETTER.id });

  it('is the first page of the Volumes in the reading order, with Letter 1 after it', () => {
    expect(prevPlace(place)).toEqual({ kind: 'bible', bookId: 'revelation', chapter: 22 });
    expect(placeName(nextPlace(place))).toEqual({ title: 'Chosen by God', sub: 'Letter 1', collection: 'Volume One' });
    expect(navOfPlace(place)).toMatchObject({ screen: FIRST_LETTER.screen, letterId: FIRST_LETTER.id });
  });

  it('is called what the reading order calls it', () => {
    expect(firstLetterWords()).toEqual({ name: 'A Word of Warning', facts: 'Volume One · Preface' });
  });
});
