/* tab-pictures: the pictures a tab has from the version before are still its own at the update. */
import { describe, expect, it, vi } from 'vitest';
import { loadPictures, lookOf, pictureOf } from './tab-pictures.js';

const kept = vi.hoisted(() => ({ rows: /** @type {Record<string, any>} */ ({}) }));
vi.mock('../stores/thumb-store.js', () => ({ idbReadAll: async () => kept.rows, idbAllKeys: async () => [], idbDelete: () => {}, idbPut: () => {} }));

describe('pictures kept until 12-27, under a key that held what the pages before had left in the tab', () => {
  it('stay with the page they show; a tab that has gone on since has none', async () => {
    const left = { bookId: 'john', chapterNum: 3, letterId: 'the-wide-path', gardenPage: 1 };
    const tabs = [
      { id: 'notes', screen: 'notes-index', ...left },
      { id: 'plan', screen: 'reading-plans', plansAt: { stack: [{ v: 'home' }, { v: 'plan', id: 'r1' }] }, ...left },
      { id: 'found', screen: 'search', searchQuery: 'grace', ...left },
      { id: 'moved', screen: 'search', searchQuery: 'mercy', ...left },
      { id: 'home', screen: 'home', gardenPage: 1 },
    ];
    const row = (/** @type {string} */ key) => ({ v: 2, html: '<p>', w: 390, h: 844, key });
    kept.rows = { notes: row('notes-index|john|3|the-wide-path||||1'), plan: row('reading-plans|john|3|the-wide-path||||1'), found: row('search|john|3|the-wide-path||||1||grace'),
      moved: row('search|john|3|the-wide-path||||1||grace'), home: row('home|||||||1') };
    await loadPictures(tabs);
    expect(tabs.filter((t) => pictureOf(t)).map((t) => t.id)).toEqual(['notes', 'plan', 'found', 'home']);
  });
});

describe('what a picture was taken under', () => {
  /* "Section headings" off, and the other tabs' cards went on showing their chapters with them (2026-12-27). */
  it('is every setting that changes the words or the lines of a page, and none that does not', () => {
    const s = { translation: 'nkjv', fontScale: '1', showChapterTitle: true, showSectionHeadings: true, restoredNames: true, showInlineEchoes: true, showLetterSongs: true, autoScrollLpm: 12 };
    for (const change of [{ showSectionHeadings: false }, { showChapterTitle: false }, { restoredNames: false }, { poemLines: true }, { showInlineEchoes: false }, { showLetterSongs: false }, { translation: 'kjv' }]) {
      expect(lookOf({ ...s, ...change }), JSON.stringify(change)).not.toBe(lookOf(s));
    }
    expect(lookOf({ ...s, autoScrollLpm: 20 })).toBe(lookOf(s));
  });
});
