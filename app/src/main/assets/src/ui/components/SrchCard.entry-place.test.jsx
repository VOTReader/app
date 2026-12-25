/* intuit-fix #82: a Words To Live By (or Blessed, Holy Days) result said where it was filed as "Words To Live By: Part
   One 71": a bare number after the collection's name. Letters already say "· Letter 7"; entries say "· Entry 71". The
   index's ref is left as it is (a cached index on a phone keeps the old one), so the card words it. */
import { describe, it, expect } from 'vitest';
import { cardHeads } from './SrchCard.jsx';

describe('cardHeads: where an entry is filed', () => {
  it('names the entry number', () => {
    expect(cardHeads({ kind: 'wtlb', title: 'Devotion', ref: 'Words To Live By: Part One 71' }).locLine).toBe('Words To Live By: Part One \u00b7 Entry 71');
    expect(cardHeads({ kind: 'blessed', title: 'The Meek', ref: 'Blessed Are They 3' }).locLine).toBe('Blessed Are They \u00b7 Entry 3');
    expect(cardHeads({ kind: 'holy-day', title: 'Passover', ref: 'The Holy Days 2' }).locLine).toBe('The Holy Days \u00b7 Letter 2');
  });
  it('leaves letters, answers and a ref with no number alone', () => {
    expect(cardHeads({ kind: 'letter', title: 'A Letter', ref: 'Volume One \u00b7 Letter 7' }).locLine).toBe('Volume One \u00b7 Letter 7');
    expect(cardHeads({ kind: 'wtlb', title: 'Devotion', ref: 'Words To Live By: Part One' }).locLine).toBe('Words To Live By: Part One');
    expect(cardHeads({ kind: 'answers', title: 'Topic', ref: 'Answers Only God Can Give' }).locLine).toBe('Answers Only God Can Give');
  });
});
