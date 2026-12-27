/* app-css.letter-shapes.test.js — the letters as they are published (c89): the classes LetterView, Segments, the player and the song page
   put on a block or a run do nothing without their rules here. jsdom computes no layout, so this reads app.css's text. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const RULES = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sels: m[1].split(/,(?![^(]*\))/).map((s) => s.trim()), body: m[2] }));
/** @param {string} sel @param {string} prop the last value a rule with exactly this selector gives it */
const value = (sel, prop) => RULES.filter((r) => r.sels.includes(sel)).map((r) => (new RegExp('(?:^|[;\\s])' + prop + ':\\s*([^;]+)').exec(r.body) || [])[1]).filter(Boolean).pop();
/** A size of the ladder, in px. @param {string | undefined} v */
const px = (v) => { const m = /^var\(--fs-(\d+)\)$/.exec(v || ''); return m ? Number(m[1]) : NaN; };

describe('the published shapes of a letter', () => {
  it('a paragraph that is the last one’s next line stands right under it: in the letter, the player, a song’s words, the journal’s sheet', () => {
    for (const sel of ['.letter-para', '.np-words-p', '.sp-text p']) expect(value(sel + ':has(+ .is-tight)', 'margin-bottom'), sel).toBe('0');
    expect(value('.jrn-viewer-blocks .jrn-p.is-tight', 'margin-top')).toBe('-16px');
  });

  it('a poem in roman is not italic; the italic runs in it keep their own', () => {
    expect(value('.poetry-line', 'font-style')).toBe('italic');
    expect(value('.letter-poetry.is-upright .poetry-line', 'font-style')).toBe('normal');
    expect(value('.italic-text', 'font-style')).toBe('italic');
  });

  it('small and large words are smaller and larger than their paragraph or poem, in sizes of the ladder that grow with the text', () => {
    const p = px(value('.letter-para', 'font-size')), poem = px(value('.poetry-line', 'font-size'));
    expect([p, poem]).toEqual([18, 16]);
    expect(px(value('.seg-small', 'font-size'))).toBeLessThan(p);
    expect(px(value('.seg-large', 'font-size'))).toBeGreaterThan(p);
    expect(px(value('.poetry-line .seg-small', 'font-size'))).toBeLessThan(poem);
    expect(px(value('.poetry-line .seg-large', 'font-size'))).toBeGreaterThan(poem);
    // an entry's small paragraph ("The Voice of The Lord"): its lines are boxes with a size of their own, so the size stands on them
    expect(px(value('.entry-line', 'font-size'))).toBe(poem);
    expect(px(value('.seg-small .entry-line', 'font-size'))).toBe(px(value('.poetry-line .seg-small', 'font-size')));
  });

  it('a header line keeps its break; the lines of an addendum’s header, each a box ending in one, do not', () => {
    for (const sel of ['.letter-meta .meta-for', '.letter-meta .meta-note']) expect(value(sel, 'white-space'), sel).toBe('pre-line');
    for (const sel of ['.meta-for', '.meta-note']) expect(value(sel, 'white-space'), sel).toBeUndefined();
    expect(value('.letter-addendum-head', 'white-space')).toBe('normal');
  });

  it('the words begin right under the header wherever the page arrows are set to stand: the circles are beside the title, far above them', () => {
    const forArrows = RULES.filter((r) => r.sels.some((s) => s.includes('.arrows-') && s.includes('.letter-body')));
    expect(forArrows.map((r) => r.sels.join(', ') + ' {' + r.body + '}')).toEqual([]);
  });

  it('a heading inside a letter stands in its own letters, not in capitals', () => {
    expect(value('.letter-heading', 'text-transform')).toBeUndefined();
    expect(px(value('.letter-heading', 'font-size'))).toBeGreaterThan(18);
  });
});
