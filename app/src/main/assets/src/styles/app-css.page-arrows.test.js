/* Settings, "Page arrows" beside the words: one on each side, both on the right, both on the left. The two circles stand still at
   the page's top edge, and what is there keeps clear of them. They lay over "Back to Matthew 5" (a tap on its first word turned
   the page) and over the first letters of a study's name (65 of 72 parts with both on the left). jsdom computes no layout: this
   reckons from the numbers in app.css. Seen in Chrome and in Safari's engine, 320 to 1280 px wide, text at 100 to 300 %. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
const BESIDE = 'body:not(.arrows-nav, .arrows-off) .reader';
/** The declarations of the rules with exactly this selector. @param {string} sel */
const rule = (sel) => [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].trim() === sel).map((m) => m[2]).join(';');
/** @param {string} css @param {string} prop */
const value = (css, prop) => (css.split(';').map((d) => d.trim()).find((d) => d.startsWith(prop + ':')) || '').slice(prop.length + 1).trim();
/** px of "1rem" and of "calc(var(--tap) * 2 + 2rem)" @param {string} v @param {number} rem */
const px = (v, rem) => {
  const [, taps, times, rems] = /^(?:calc\((var\(--tap\))(?: \* (\d))? \+ )?([\d.]+)rem\)?$/.exec(v) || [];
  return rems === undefined ? NaN : (taps ? 44 * Number(times || 1) : 0) + Number(rems) * rem;
};

describe('the two arrows beside the words', () => {
  const [above, side] = value(rule('.chapter-nav-sticky'), 'padding').split(' '), gap = value(rule('body.arrows-left .chapter-nav-sticky'), 'gap');
  const SPLIT = rule(BESIDE), LEFT = rule('body.arrows-left .reader'), RIGHT = rule('body.arrows-right .reader');

  it.each([16, 28.8, 48])('the way back and the title band end or begin beside them (1rem = %s px)', (rem) => {
    const one = px(side, rem) + 44, two = one + px(gap, rem) + 44;
    expect(two).toBeGreaterThan(100);
    expect(px(value(SPLIT, '--by-l'), rem)).toBeGreaterThan(one + 4);
    expect(px(value(SPLIT, '--by-r'), rem)).toBeGreaterThan(one + 4);
    expect(px(value(LEFT, '--by-l'), rem)).toBeGreaterThan(two + 4);
    expect(px(value(RIGHT, '--by-r'), rem)).toBeGreaterThan(two + 4);
    expect([value(LEFT, '--by-r'), value(RIGHT, '--by-l')]).toEqual(['1rem', '1rem']);
    const kept = rule(BESIDE + ' :is(.back-hint-row, .mini-title-anchor > .mini-title)');
    expect([value(kept, 'padding-left'), value(kept, 'padding-right')]).toEqual(['var(--by-l)', 'var(--by-r)']);
  });

  it.each([16, 28.8, 48])('the head of a letter or a study begins below them, not its text further below the head (1rem = %s px)', (rem) => {
    const head = rule(BESIDE + ' .hero:not(.back-hint-row ~ *):has(+ .page-wrapper .letter-body)');
    expect(px(value(head, 'padding-top'), rem)).toBeGreaterThan(px(above, rem) + 44 + 4);
    expect(CSS).not.toMatch(/arrows-off\)? \.letter-body/);
  });
});
