/* Five rules of the Bible's pages that a later hand could take out without seeing why they stand there. jsdom lays nothing out,
   so they are held as written (each was seen in Chrome and in Safari's engine, 2026-12-26). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** @param {string} selector @returns {string} what its own rule says */
const rule = (selector) => {
  const at = CSS.indexOf('\n    ' + selector + ' {');
  expect(at, selector).toBeGreaterThan(-1);
  return CSS.slice(CSS.indexOf('{', at) + 1, CSS.indexOf('}', at));
};

describe('the Bible’s pages', () => {
  it('a compared verse holds the edition names a screen reader hears: outside it they made the sheet itself scroll, and its head went', () => {
    expect(rule('.sc-compare-row')).toMatch(/position:\s*relative/);
  });

  it('Greek takes its stops and commas from the face its letters come from, but in the two sans fonts', () => {
    expect(rule('html:not([style*="sans-serif"]) [lang="el"]')).toMatch(/font-family:\s*serif/);
  });

  it('the space between a title and its verse has no width: it hung at the row’s far end, and the reading light drew it there', () => {
    expect(rule('.vl')).toMatch(/white-space:\s*pre-wrap;\s*font-size:\s*0/);
  });

  it('the gutter a verse’s number stands in stops growing before it takes the room of the words, in all its four places', () => {
    expect(CSS).toMatch(/--verse-gut:\s*min\(1\.8rem,\s*10vw\)/);
    expect(CSS.match(/var\(--verse-gut\)/g)).toHaveLength(4);
  });

  it('the mark beside a chapter’s name stands at its last word, also when the name takes two lines', () => {
    expect(rule('.hero-title-pick > span')).toMatch(/position:\s*relative.*display:\s*inline-block/);
    expect(rule('.hero-title-pick .ui-i')).toMatch(/position:\s*absolute;\s*left:\s*calc\(100%/);
  });
});
