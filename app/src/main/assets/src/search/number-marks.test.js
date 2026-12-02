/* A NUMBER WRITTEN WITH ITS THOUSANDS COMMAS IS MARKED (search W2, the ladder's UX walk, 2026-12-02). "144000" found the
   texts saying "144,000" (the index reads it as one number) and the card marked nothing, and the landing met nothing:
   the marks, the excerpt and the places read the commas out, as the tokenizer does. Fixture text only. */
import { describe, it, expect } from 'vitest';
import { highlightSpans, matchExcerpt, findPlaces } from './snippet.js';

const TEXT = 'Blessed are they. They were the 144,000 sealed out of every tribe of the children of Israel, a great company.';
const marked = (spans) => spans.filter((s) => s.hit).map((s) => s.text);

describe('a number typed without its commas', () => {
  it('marks the number as written, as a word typed (not a lighter related mark)', () => {
    const spans = highlightSpans(TEXT, ['144000'], ['144000']);
    expect(marked(spans)).toEqual(['144,000']);
    expect(spans.find((s) => s.hit).rel).toBeUndefined();
  });
  it('the excerpt and the places open on it', () => {
    expect(matchExcerpt(TEXT, ['144000'])).toMatch(/^144,000 sealed/);
    expect(findPlaces(TEXT, ['144000']).length).toBe(1);
  });
  it('typed with its commas, still marked; a number in a longer one is not', () => {
    expect(marked(highlightSpans(TEXT, ['144,000']))).toEqual(['144,000']);
    expect(marked(highlightSpans('In 1144,0001 and 44,000.', ['144000']))).toEqual([]);
  });
  it('a word beside the number still marks as before', () => {
    expect(marked(highlightSpans(TEXT, ['144000', 'sealed']))).toEqual(['144,000 sealed']);
  });
});
