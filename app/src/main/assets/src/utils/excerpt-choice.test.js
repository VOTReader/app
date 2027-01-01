/* excerpt-choice: the sentence chosen for a reader in a letter a search found, and the places Find goes to. Over every
   letter there is: link-search.corpus.test.js. */
import { describe, it, expect } from 'vitest';
import { readPlaces, sentenceMeant, sentencesOf } from './excerpt-choice.js';

const said = (/** @type {string} */ text) => sentencesOf(text).map(([a, b]) => text.slice(a, b));

describe('readPlaces', () => {
  it('reads as a reader reads, each letter of it with its place in the textContent', () => {
    const pieces = [{ text: 'Behold,  they are\u00a0scattered.' }, { text: '2', fn: true }, { text: ' Turn' }, { text: '', seam: true }, { text: 'to Me.' }];
    const dom = pieces.map((p) => p.text).join(''), r = readPlaces(pieces);
    expect(r.text).toBe('Behold, they are scattered. Turn to Me.');
    expect(r.to).toHaveLength(r.text.length);
    for (const w of ['scattered', 'Turn', 'Me']) { const at = r.text.indexOf(w); expect(dom.slice(r.to[at], r.to[at + w.length - 1] + 1)).toBe(w); }
  });
});

describe('sentencesOf', () => {
  it('ends a sentence with the marks that close it, and goes on through a pause', () => {
    expect(said('He said, “Come unto Me.” I AM... and shall be! Who is like Me?')).toEqual(['He said, “Come unto Me.”', 'I AM... and shall be!', 'Who is like Me?']);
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

