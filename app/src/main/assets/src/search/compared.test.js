/* Words as two Bibles are compared by them (compared.js, 2026-12-31): his Name is one word whichever way it is written, a
   hyphen or a space makes no other word, and a card marks the Name as its text prints it. */
import { describe, it, expect } from 'vitest';
import { asTyped, comparedAs, lineAsCompared, namesIn, printsAs, textAsCompared } from './compared.js';

describe('words as two Bibles are compared', () => {
  it('his Name is one word, and "the" before it is not said', () => {
    for (const line of ['the LORD will keep', 'Yahweh will keep', 'Jehovah will keep', 'YHWH will keep']) expect(lineAsCompared(line)).toEqual(['lord', 'will', 'keep']);
    expect(lineAsCompared('the house of the LORD')).toEqual(['the', 'house', 'of', 'lord']);
    expect(lineAsCompared('Yahweh’s house')).toEqual(lineAsCompared('the LORD’s house'));
  });

  it('the rest reads as search reads every text', () => {
    expect(lineAsCompared('He will keep thy house')).toEqual(lineAsCompared('He will keep your house'));
    expect(comparedAs('—')).toEqual([]);
    expect(comparedAs('water-brooks')).toEqual(['water', 'brooks']);
  });

  it('a text’s words know which printed word each is of', () => {
    const { toks, at } = textAsCompared('As the LORD — my water-brooks keeper'.split(' '));
    expect(toks).toEqual(['as', 'lord', 'my', 'water', 'brooks', 'keeper']);
    expect(at).toEqual([0, 2, 4, 5, 5, 6]);
  });

  it('counts the typed words a text prints as they were typed, each once', () => {
    const typed = asTyped('Yahweh will keep thy beer-sheba, thy gate');
    expect(typed).toEqual(['yahweh', 'will', 'keep', 'thy', 'beer', 'sheba', 'thy', 'gate']);
    expect(asTyped('the fear of the LORD')).toEqual(['fear', 'of', 'lord']);
    expect(printsAs(typed, 'Yahweh will keep thy Beer-sheba and thy gate.'.split(' '))).toBe(8);
    expect(printsAs(typed, 'Yahweh will keep thy Beer Sheba and your gate.'.split(' '))).toBe(7);
    // (a space or a hyphen is no other printing)
    expect(printsAs(asTyped('his mercy endures for ever'), 'For His mercy endures forever.'.split(' '))).toBe(5);
    expect(printsAs(typed, 'The LORD will keep your Beersheba and your gate.'.split(' '))).toBe(3);
    // (nor is a British spelling, or an old one)
    expect(printsAs(asTyped('Honor thy neighbor always'), 'honour thy neighbour alway'.split(' '))).toBe(4);
    // (in his own Bible "the Lord" is the Name as it writes it, and in another it is not)
    const line = asTyped('the lord will keep'), printed = 'Yahweh will keep'.split(' ');
    expect([printsAs(line, printed, true), printsAs(line, printed), printsAs(asTyped('yahweh will keep'), 'The LORD will keep'.split(' '), true)]).toEqual([3, 2, 2]);
  });

  it('marks his Name as the text prints it, only for a line that says it', () => {
    const text = 'Yahweh, is thy keeper, Yahweh is thy shade; praise Yah.';
    expect(namesIn(lineAsCompared('the lord is your keeper'), text)).toEqual(['yahweh']);
    expect(namesIn(lineAsCompared('he is your keeper'), text)).toEqual([]);
  });
});
