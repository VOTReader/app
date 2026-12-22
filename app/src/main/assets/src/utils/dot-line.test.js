/* dotLine: where a small line may break on a narrow phone. */
import { describe, it, expect } from 'vitest';
import { dotLine } from './dot-line.js';

/** The pieces the browser may put on lines of their own. @param {string} s */
const pieces = (s) => s.split(' ');

describe('dotLine', () => {
  it('keeps the dot, a number and a time with the words they belong to', () => {
    expect(pieces(dotLine(['Volume Two', 'Letter 6'], '2 days ago'))).toEqual(['Volume', 'Two\u00a0·', 'Letter\u00a06\u00a0·', '2\u00a0days\u00a0ago']);
    expect(pieces(dotLine(['Newest: Acts 18:10'], 'today'))).toEqual(['Newest:', 'Acts\u00a018:10\u00a0·', 'today']);
  });
  it('leaves out what is empty', () => {
    expect(dotLine(['', null, undefined], 'today')).toBe('today');
    expect(dotLine(['Genesis'])).toBe('Genesis');
  });
});
