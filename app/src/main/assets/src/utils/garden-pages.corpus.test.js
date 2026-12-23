// @ts-nocheck -- reads files with node, outside the app's own types
/* The letters the Garden's pages are from (garden-pages.json, made by hand from the printed pages, 2026-12-23): every row
   names a published letter by its own title, and the words it starts at stand in one paragraph of that letter, so "Read"
   opens there. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { loadGlobals } from '../../../../../../tools/gen-reading-index.mjs';
import { COL_BY_KEY, COLLECTIONS, findEntryContext } from '../data/scripture-resolution.js';
import { blockReadText } from './segment-dom-text.js';
import { excerptLanding } from './excerpt-landing.js';
import { GARDEN_TOTAL, gardenLetterAt, gardenSmall } from './garden.js';

const ROOT = join(import.meta.dirname, '..', '..');
/** @type {[number, string, string, string, string][]} */
const ROWS = JSON.parse(readFileSync(join(ROOT, 'garden-pages.json'), 'utf8'));
const NAMES = COLLECTIONS.flatMap((c) => [c.globalName, c.prefaceGlobal]).filter(Boolean);
/** @type {Record<string, any>} */
let corpus = {};
beforeAll(() => { corpus = loadGlobals(NAMES); Object.assign(globalThis, corpus); });
afterAll(() => { for (const k of Object.keys(corpus)) delete (/** @type {any} */ (globalThis))[k]; });

const squash = (/** @type {any} */ s) => String(s || '').replace(/\{\{[^}]+\}\}/g, ' ').replace(/\s+/g, ' ').trim();

describe('garden-pages.json', () => {
  it('names each page once, in order, and never Hidden Manna', () => {
    const pages = ROWS.map((r) => r[0]);
    expect(pages).toEqual([...new Set(pages)].sort((a, b) => a - b));
    expect(pages[0]).toBeGreaterThanOrEqual(1);
    expect(pages[pages.length - 1]).toBeLessThanOrEqual(GARDEN_TOTAL);
    expect(ROWS.filter((r) => r[1] === 'hm')).toEqual([]);
  });

  it('never names two letters in one opening', () => {
    const seen = new Map();
    for (const [page, , id] of ROWS) { const o = Math.ceil(page / 2); expect(seen.get(o) || id, 'page ' + page).toBe(id); seen.set(o, id); }
  });

  it('every letter is there under its title, and the page\'s first words land in it', () => {
    const wrong = [];
    for (const [page, vol, id, title, at] of ROWS) {
      const col = /** @type {any} */ (COL_BY_KEY.get(vol));
      const ctx = col && findEntryContext(id, col.kind);
      if (!ctx || ctx.collection !== col.label || ctx.title !== title) { wrong.push([page, id, ctx && ctx.collection, ctx && ctx.title]); continue; }
      const texts = ctx.entry.blocks ? ctx.entry.blocks.map((/** @type {any} */ b) => squash(blockReadText(b))) : ctx.entry.paragraphs.map((/** @type {any} */ p) => squash(p && p.text));
      if (excerptLanding(squash(at), texts, undefined).index < 0) wrong.push([page, id, 'no such words', at]);
    }
    expect(wrong).toEqual([]);
  });
});

describe('the letter of an opening', () => {
  const letters = [{ page: 8, vol: 'one', id: 'a', title: 'A', at: '' }, { page: 9, vol: 'one', id: 'b', title: 'B', at: '' }];
  it('is that of the words facing the photograph', () => {
    expect([7, 8, 9, 10, 11].map((p) => (gardenLetterAt(letters, p) || { id: '' }).id)).toEqual(['a', 'a', 'b', 'b', '']);
  });
});

describe('a page seen small', () => {
  it('is its own cell of its own sheet, and an opening is its two neighbors', () => {
    expect(gardenSmall(1).backgroundImage).toBe('url(garden-small-1.webp)');
    expect(gardenSmall(24).backgroundImage).toBe('url(garden-small-1.webp)');
    expect(gardenSmall(25).backgroundImage).toBe('url(garden-small-2.webp)');
    expect(gardenSmall(209).backgroundImage).toBe('url(garden-small-9.webp)');
    // where the cell's middle comes to stand, in the element's own widths: 0.5 is the middle of the element
    const middle = (/** @type {number} */ page, /** @type {1 | 2} */ wide) => {
      const s = gardenSmall(page, wide); const [w, h] = s.backgroundSize.split(' ').map(parseFloat); const [x, y] = s.backgroundPosition.split(' ').map(parseFloat);
      const i = (page - 1) % 24;
      const at = (/** @type {number} */ size, /** @type {number} */ pos, /** @type {number} */ cell, /** @type {number} */ of) => (1 - size / 100) * pos / 100 + (cell + 0.5) / of * size / 100;
      return [at(w, x, (i % 8) / wide, 8 / wide), at(h, y, Math.floor(i / 8), 3)];
    };
    for (const page of [1, 8, 9, 17, 24, 133, 209]) for (const m of middle(page, 1)) expect(m).toBeCloseTo(0.5, 6);
    for (const page of [1, 7, 9, 23, 87, 209]) for (const m of middle(page, 2)) expect(m).toBeCloseTo(0.5, 6);
  });
});
