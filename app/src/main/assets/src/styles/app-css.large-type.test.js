import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const css = readFileSync('app/src/main/assets/app.css', 'utf8');
const clampOf = (/** @type {string} */ name) => {
  const m = new RegExp(name + ':\\s*clamp\\(([\\d.]+), calc\\(([\\d.]+) - \\(var\\(--font-scale, 1\\) - 1\\.3\\) \\* ([\\d.]+)\\), ([\\d.]+)\\)').exec(css);
  if (!m) throw new Error(name + ' is not a clamp over --font-scale');
  const [least, from, by, most] = m.slice(1).map(Number);
  return (/** @type {number} */ scale) => +Math.min(most, Math.max(least, from - (scale - 1.3) * by)).toFixed(3);
};

/* Large type reads like a page (12-24): the rows close up as the letters grow, and nothing moves up to 130 %. */
describe('app.css — the leading of the words read', () => {
  it('is 1.85 up to 130 %, 1.56 from 190 % (a highlight\'s rows never overlap)', () => {
    const lh = clampOf('--lh-read');
    expect([0.8, 1, 1.15, 1.3].map(lh)).toEqual([1.85, 1.85, 1.85, 1.85]);
    expect([1.6, 2, 3].map(lh)).toEqual([1.7, 1.56, 1.56]);
  });
  it('a poem: one row is as tall as ever, the rows of one line close up past 130 %', () => {
    const row = clampOf('--lh-row');
    expect([1, 1.3].map(row)).toEqual([1.9, 1.9]);
    expect([1.8, 3].map(row)).toEqual([1.56, 1.56]);
    expect(css).toContain('padding:calc((1.9 - var(--lh-row)) * 0.5em) 0;');
  });
  it('beside the page a note\'s card is narrow: its actions stay one to a line, and only a card on the page makes two columns', () => {
    const rules = css.split('\n').filter((l) => l.includes('.vot-large-text') && l.includes('.note-acts:has(> :nth-child(4))'));
    expect(rules).toHaveLength(2);
    rules.forEach((l) => expect(l).toContain('.vot-large-text :is(.note-card:not(.rail), .footnote-list-more) .note-acts'));
  });
  it('a long name in the verse sheet\'s title ("1 Thessalonians 5") is held to the width of the screen', () => {
    expect(css).toContain('.vot-large-text .verse-sheet .ui-sheet-title { font-size: min(var(--ts-sheet), 13vw); }');
    expect(css).toContain('.vot-large-text .chapter-letters .ui-row-title { font-size: min(var(--ts-headline), 10vw); }');
  });
  /* 12-27: at 180 % on a phone "36,028,797,018,963,968" stood as "6,028,797,018,963,968": the row cuts what is wider than it is. */
  it('the longest number of a chart, 12.13 em of it, is held to the width of its row', () => {
    const rule = (/** @type {string} */ sel) => (css.split(sel + ' {')[1] || '').split('}')[0];
    expect(rule('.letter-para.is-figure-row')).toContain('container-type:inline-size');
    expect(12.13 * Number(/font-size:min\(1em, ([\d.]+)cqw\)/.exec(rule('.letter-para.is-figure-row .bold-italic'))?.[1])).toBeLessThan(100);
  });
  it('no page spaces every letter at large text: only the spaced capitals are held to 1 px', () => {
    expect(css).not.toMatch(/\.screen-scroll \*\s*\{[^}]*letter-spacing/);
    expect(css).toContain('.vot-large-text { --track-label: min(0.04em, 1px); }');
  });
});
