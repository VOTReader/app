/* excerpt-choice: the sentence chosen for a reader in a letter a search found, and the places Find goes to. Over every
   letter there is: link-search.corpus.test.js. */
import { describe, it, expect } from 'vitest';
import { landingOf, placesOf, readPlaces, sentenceMeant, sentencesOf } from './excerpt-choice.js';

const said = (/** @type {string} */ text) => sentencesOf(text).map(([a, b]) => text.slice(a, b));

describe('readPlaces', () => {
  it('reads as a reader reads, each letter of it with its place in the textContent', () => {
    const pieces = [{ text: 'Behold,  they are\u00a0scattered.' }, { text: '2', fn: true }, { text: ' Turn' }, { text: '', seam: true }, { text: 'to Me.' }];
    const dom = pieces.map((p) => p.text).join(''), r = readPlaces(pieces);
    expect(r.text).toBe('Behold, they are scattered. Turn to Me.');
    expect(r.to).toHaveLength(r.text.length);
    for (const w of ['scattered', 'Turn', 'Me']) { const at = r.text.indexOf(w); expect(dom.slice(r.to[at], r.to[at + w.length - 1] + 1)).toBe(w); }
  });
  it('a blank line is kept as one, and is a space to what looks for words', () => {
    const r = readPlaces([{ text: 'It is written:\n\nMan shall not live' }]);
    expect([r.text, r.flat]).toEqual(['It is written:\nMan shall not live', 'It is written: Man shall not live']);
  });
});

describe('sentencesOf', () => {
  it('ends a sentence with the marks that close it, and goes on through a pause', () => {
    expect(said('He said, “Come unto Me.” I AM... and shall be! Who is like Me?')).toEqual(['He said, “Come unto Me.”', 'I AM... and shall be!', 'Who is like Me?']);
  });
  it('leaves the reference that stands against a sentence out of it, and starts afresh after a blank line', () => {
    expect(said('All things came to be.(John 1:3) Behold the Lamb')).toEqual(['All things came to be.', 'Behold the Lamb']);
    expect(said('OH MY PEOPLE,\nWHY HAVE YOU')).toEqual(['OH MY PEOPLE,', 'WHY HAVE YOU']);
  });
});

describe('sentenceMeant', () => {
  const text = 'Hear Me. The wide path is broad. Turn from it.';
  it('is the one that says most of the words looked for, among those the place touches', () => {
    const s = /** @type {[number, number]} */ (sentenceMeant(text, 5, 40, ['wide', 'path']));
    expect(text.slice(...s)).toBe('The wide path is broad.');
    expect(sentenceMeant(text, 0, 4, ['turn'])).toEqual([0, 8]);
    expect(sentenceMeant('', 0, 4, [])).toBeNull();
  });
});

describe('the places of a letter', () => {
  const reads = ['The wide path is broad.', 'Turn from the WIDE path, says The Lord’s servant.'].map((t) => readPlaces([{ text: t }]));
  it('typed as they stand, whatever their case or marks', () => {
    expect(placesOf(reads, ' wide  path ')).toEqual([{ i: 0, from: 4, to: 13 }, { i: 1, from: 14, to: 23 }]);
    expect(placesOf(reads, "lord's")).toEqual([{ i: 1, from: 34, to: 40 }]);
    expect(placesOf(reads, 'w')).toEqual([]);
  });
  it('found by a search, or nowhere', () => {
    expect(landingOf(reads, { text: 'WIDE path, says The Lord’s servant.', terms: ['wide'] })).toEqual({ i: 1, from: 14, to: 49 });
    expect(landingOf(reads, { text: 'no such words are in it at all', terms: [] })).toBeNull();
    expect(landingOf(reads, null)).toBeNull();
  });
});
