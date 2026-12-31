/* The Bible a verse of a search was found in opens for the visit, whatever the reader's edition, unless it is his own. */
import { describe, it, expect } from 'vitest';
import { foundIn } from './found-in.js';

const verse = (/** @type {any} */ doc = {}, /** @type {any} */ more = {}) => ({ doc: { kind: 'verse', bookId: 'psalms', translation: 'nkjv', ...doc }, ...more });

describe('foundIn', () => {
  it('is the KJV for a verse its KJV wording found, but for who reads the KJV', () => {
    for (const translation of ['nkjv', undefined, 'rnkjv', 'web']) expect(foundIn(verse({ translation }, { kjvWording: true }))).toBe('kjv');
    expect(foundIn(verse({ translation: 'kjv' }, { kjvWording: true }))).toBeNull();
  });

  it('is the translation that words it as typed', () => {
    expect(foundIn(verse({ translation: 'bsb' }, { wording: 'ebr', words: 'Yahweh, will keep thee' }))).toBe('ebr');
  });

  it('is none for a verse of his own Bible, the Study Bible\'s Matthew, and a letter', () => {
    expect(foundIn(verse())).toBeNull();
    expect(foundIn(verse({ bookId: 'matthew' }, { kjvWording: true }))).toBeNull();
    expect(foundIn({ doc: { kind: 'letter' }, kjvWording: true })).toBeNull();
    expect(foundIn(null)).toBeNull();
  });
});
