import { describe, it, expect } from 'vitest';
import { verseBegins, versePieces } from './passage-verses.js';

const JOHN15 = [
  { n: 4, text: 'Abide in Me, and I in you. As the branch cannot bear fruit of itself, unless it abides in the vine.' },
  { n: 5, text: '"I am the vine, you are the branches.' },
  { n: 6, text: 'If anyone does not abide in Me, he is cast out.' },
];

describe('versePieces: a passage parted where its verses begin', () => {
  it('a pick by number, its verses a space apart', () => {
    expect(versePieces(JOHN15[0].text + ' ' + JOHN15[1].text, JOHN15)).toEqual([{ n: 4, text: JOHN15[0].text }, { n: 5, text: JOHN15[1].text }]);
  });
  it('a drag, its verses a line apart, begun and ended in mid-verse', () => {
    expect(versePieces('unless it abides in the vine.\n"I am the vine, you are the branches.\nIf anyone', JOHN15))
      .toEqual([{ n: null, text: 'unless it abides in the vine.' }, { n: 5, text: JOHN15[1].text }, { n: 6, text: 'If anyone' }]);
  });
  it('where its verses begin is kept with it: whatever Bible is read later, or none at hand', () => {
    const kjv = [{ n: 5, text: 'I am the vine, ye are the branches:' }, { n: 6, text: 'If a man abide not in me, he is cast forth.' }];
    const text = 'ye are the branches:\n' + kjv[1].text, begins = verseBegins(text, kjv);
    expect(begins).toEqual([[null, 0], [6, 17]]);
    expect(verseBegins(kjv[1].text, kjv)).toBeUndefined();   // one verse has no numbers
    for (const verses of [JOHN15, null]) expect(versePieces(text, verses, begins)).toEqual([{ n: null, text: 'ye are the branches:' }, { n: 6, text: kjv[1].text }]);
  });
});
