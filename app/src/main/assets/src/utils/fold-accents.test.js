import { describe, it, expect } from 'vitest';
import { foldAccents, foldLower } from './fold-accents.js';

describe('foldAccents (heart-2)', () => {
  it('takes accents off and keeps the length', () => {
    for (const [a, b] of [['Jesús', 'Jesus'], ['unigénito', 'unigenito'], ['corazón', 'corazon'], ['ÉL', 'EL'], ['niño', 'nino']]) {
      expect(foldAccents(a)).toBe(b);
    }
  });
  it('keeps what has no one-unit base letter: Æ, a lone combining mark, Hebrew with points', () => {
    for (const s of ['Ænon', 'e\u0301', 'שָׁלוֹם', '¹⁶For', '“quote”', 'a😀b']) expect(foldAccents(s).length).toBe(s.length);
    expect(foldAccents('Ænon')).toBe('Ænon');
    expect(foldAccents('“quote”')).toBe('“quote”');
  });
  it('a capital İ is one letter in what is found too: "istanbul" finds İstanbul, and the marks after it stand right', () => {
    expect(foldLower('İstanbul’da İman')).toBe("istanbul'da iman");
  });
  it('foldLower lowercases', () => { expect(foldLower('Unigénito')).toBe('unigenito'); expect(foldLower(null)).toBe(''); });
});

describe('foldAccents — junk and plain text', () => {
  it('null, undefined and non-strings fold to their plain string', () => {
    expect(foldAccents(/** @type {any} */ (null))).toBe('');
    expect(foldAccents(/** @type {any} */ (undefined))).toBe('');
    expect(foldAccents(/** @type {any} */ (123))).toBe('123');
    expect(foldLower(/** @type {any} */ (undefined))).toBe('');
    expect(foldLower(/** @type {any} */ (42))).toBe('42');
  });
  it('plain ASCII passes through untouched, and a cached fold repeats', () => {
    expect(foldAccents('plain ascii text')).toBe('plain ascii text');
    expect(foldAccents('')).toBe('');
    expect(foldAccents('caf\u00e9')).toBe('cafe');
    expect(foldAccents('caf\u00e9')).toBe('cafe');
  });
});
