// @ts-nocheck
/* The Garden's pages, in order and in memory. */
import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gardenCacheKey, gardenPreload, gardenImageCache, gardenCrawled, gardenTierLimits, gardenClearCache, GARDEN_TOTAL } from './garden.js';
import { loadGlobals } from '../../../../../../tools/gen-reading-index.mjs';
import { COL_BY_KEY, COLLECTIONS, findEntryContext } from '../data/scripture-resolution.js';
import { blockReadText } from './segment-dom-text.js';
import { excerptLanding } from './excerpt-landing.js';

describe('its pictures', () => {
  // The decoded-image cache, its LRU and the crawled set are MODULE state, shared
  // by every test in this file. Each test starts from an empty Garden and arranges
  // the pages it asserts on; none may lean on what an earlier test preloaded (a
  // shuffled run, --sequence.shuffle --sequence.seed=11, caught three that did).
  beforeEach(() => {
    gardenClearCache();
    gardenCrawled.clear();
  });

  describe('gardenPreload LRU + crawled set (PF5)', () => {
    it('bounds the live decoded-image cache to the per-tier cap (PERF-2)', () => {
      const stdCap = gardenTierLimits('standard').cap;
      const N = 18;
      for (let p = 1; p <= N; p++) gardenPreload(p, 'standard');
      // resident decoded bitmaps never exceed the STANDARD cap (the ~700 MB unbounded-crawl fix)
      expect(Object.keys(gardenImageCache).length).toBeLessThanOrEqual(stdCap);
      // the most-recent page stays resident; the oldest was evicted (LRU order)
      expect(gardenImageCache[gardenCacheKey(N, 'standard')]).toBeTruthy();
      expect(gardenImageCache[gardenCacheKey(1, 'standard')]).toBeUndefined();
    });
  });

  describe('gardenClearCache — memory-trim purge (gap-garden-viewer-and-image-cache-4)', () => {
    it('a page preloaded again after the purge is fetched fresh (not treated as still resident)', () => {
      gardenPreload(9, 'native');
      gardenClearCache();
      gardenPreload(9, 'native');
      expect(gardenImageCache[gardenCacheKey(9, 'native')]).toBeTruthy();
    });
  });
});

describe('its pages', () => {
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
});
