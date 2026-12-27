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
  it('one verse, or a part of one, has no number', () => {
    expect(versePieces(JOHN15[1].text, JOHN15)).toEqual([{ n: null, text: JOHN15[1].text }]);
    expect(versePieces('bear fruit', JOHN15)).toEqual([{ n: null, text: 'bear fruit' }]);
  });
  it('words of another edition, or no verses at hand: the words as they are', () => {
    expect(versePieces('Remain in me,\nand I in you.', JOHN15)).toEqual([{ n: null, text: 'Remain in me, and I in you.' }]);
    expect(versePieces('Abide in Me', null)).toEqual([{ n: null, text: 'Abide in Me' }]);
    expect(versePieces('', JOHN15)).toEqual([{ n: null, text: '' }]);
  });
  it('where its verses begin is kept with it: whatever Bible is read later, or none at hand', () => {
    const kjv = [{ n: 5, text: 'I am the vine, ye are the branches:' }, { n: 6, text: 'If a man abide not in me, he is cast forth.' }];
    const text = 'ye are the branches:\n' + kjv[1].text, begins = verseBegins(text, kjv);
    expect(begins).toEqual([[null, 0], [6, 17]]);
    expect(verseBegins(kjv[1].text, kjv)).toBeUndefined();   // one verse has no numbers
    for (const verses of [JOHN15, null]) expect(versePieces(text, verses, begins)).toEqual([{ n: null, text: 'ye are the branches:' }, { n: 6, text: kjv[1].text }]);
  });
  it('words that come again in the chapter are counted from the passage\'s own first verse', () => {
    const psalm = [1, 2, 3].map((n) => ({ n, text: 'Praise Him! For His mercy endures forever.' }));
    expect(versePieces(psalm[0].text + ' ' + psalm[1].text, psalm.slice(1)).map((p) => p.n)).toEqual([2, 3]);
  });
});
