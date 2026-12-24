/* A line typed out as the text has it keeps that text first, letter by letter (typed-line.js; Corbin 2026-12-24). */
import { describe, it, expect } from 'vitest';
import { lineHolders } from './typed-line.js';

const TEXTS = ['the lord is my shepherd i shall not want', 'he makes me to lie down', 'the lord is my strength', 'my s is a shepherdess', 'the lord is my shep only | the lord is my shield',
  // a verse's own words, its KJV wording, its modern one
  ...['live by faith', 'live by faith in hope'].map((x) => ['we walk', ...Array(12).fill('|'), 'we go', ...Array(12).fill('|'), 'we ' + x].join(' ')), 'and we live by faith alone'];
const words = [...new Set(TEXTS.join(' ').split(' '))];
const num = (/** @type {string} */ w) => words.indexOf(w);
/** @type {number[]} */ const toks = [], from = [], to = [];
for (const t of TEXTS) { from.push(toks.length); toks.push(...t.split(' ').map(num)); to.push(toks.length); }
const S = { words, toks, from, to };
const next = (/** @type {number} */ sid) => (sid === 0 ? 1 : undefined);   // the second goes on from the first
const held = (/** @type {string} */ q) => {
  const run = q.split(' '), last = String(run.pop());
  return Object.fromEntries([...lineHolders(S, run.map((w) => /** @type {[number, number]} */ ([num(w), -1])), last, num('|'), next)].map(([sid, h]) => [sid, [h.at, h.whole, h.on]]));
};

describe('lineHolders', () => {
  it('every text that says the words in a row, the last as far as it is typed', () => {
    expect(held('the lord is my s')).toEqual({ 0: [0, false, false], 2: [0, false, false], 4: [0, false, false] });
    expect(held('the lord is my shepherd')).toEqual({ 0: [0, true, false] });
    expect(held('lord is my st')).toEqual({ 2: [1, false, false] });
    expect(held('the lord is his')).toEqual({});
  });
  it('a place where the last word is whole before one where it only begins so', () => {
    expect(held('the lord is my shep')).toEqual({ 0: [0, false, false], 4: [0, true, false] });
  });
  it('a modern wording holds the line only when no text says it otherwise', () => {
    expect(Object.keys(held('we live by fai'))).toEqual(['7']);
    expect(Object.keys(held('we live by faith i'))).toEqual(['6']);
  });
  it('a verse said to its end goes on in the next', () => {
    expect(held('i shall not want he makes m')).toEqual({ 0: [5, false, true] });
    expect(held('not want he makes'), 'its last two words are no line of it').toEqual({});
  });
});
