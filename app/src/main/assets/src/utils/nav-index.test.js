// @ts-nocheck
/* nav-index — SESSION-2 (UX-BATCH-2026-07-12) LinkPicker overhaul plumbing.
   ─────────────────────────────────────────────────────────────────
   Pins three things:
   (1) the SIGNATURE-GUARDED memo — the index used to cache forever on first
       build, so a picker opened before a lazy corpus landed permanently
       lost whole corpora (a real latent bug);
   (2) contentDocToNavItem — the MiniSearch-doc → NavItem bridge that powers
       the picker's full-text "In the text" results (incl. the Hidden Manna
       exclusion falling out of the missing nav item);
   (3) buildNavTree — the Browse drill-down grouping. */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildNavIndex, contentDocToNavItem, buildNavTree, readLately } from './nav-index.js';

const g = /** @type {any} */ (window);
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** books.js's own key order, which is the order _allBooks() iterates (Ephesians first, Genesis 27th). */
function booksJsOrder() {
  const src = fs.readFileSync(path.join(HERE, '../data/books.js'), 'utf8');
  return [...src.matchAll(/^ {2}"([a-z0-9]+)": \{/gm)].map((m) => m[1]);
}

/** index.html's BIBLE_BOOK_LIST order: OT then NT, with 'matthew-plain' in Matthew's place. */
function bibleBookListOrder() {
  const html = fs.readFileSync(path.join(HERE, '../../index.html'), 'utf8');
  const block = html.slice(html.indexOf('BIBLE_BOOK_LIST.push('), html.indexOf('OT_BOOK_IDS.clear()'));
  return [...block.matchAll(/BOOKS(?:\.([a-z0-9]+)|\["([a-z0-9-]+)"\])/g)].map((m) => m[1] || m[2]);
}

function stubCorpora({ books = 1 } = {}) {
  const bookSet = { genesis: { id: 'genesis', title: 'Genesis', chapters: [{ num: 1 }, { num: 2 }] } };
  if (books > 1) bookSet.exodus = { id: 'exodus', title: 'Exodus', chapters: [{ num: 1 }] };
  g._allBooks = () => bookSet;
  g._matthew = () => null;
  g.COLLECTIONS = [{ volKey: 'one', kind: 'letter', label: 'Volume One', letterScreen: 'vot-one-letter' }];
  g.colPreface = () => null;
  g.colLetterArr = () => [{ id: 'first-letter', num: 1, title: 'First Letter' }];
  g.bookCategory = () => 'Old Testament';
}

beforeEach(() => { delete g.__NAV_INDEX; delete g.__NAV_INDEX_SIG; });
afterEach(() => {
  ['_allBooks', '_matthew', 'COLLECTIONS', 'colPreface', 'colLetterArr', 'bookCategory',
    'BIBLE_STUDIES', 'BIBLE_BOOK_LIST', '__NAV_INDEX', '__NAV_INDEX_SIG'].forEach((k) => delete g[k]);
});

describe('buildNavIndex — signature-guarded memo', () => {
  it('REBUILDS when a lazy corpus lands instead of serving the stale cache forever', () => {
    stubCorpora({ books: 1 });
    const first = buildNavIndex();
    expect(first.filter((i) => i.kind === 'bible-chapter').length).toBe(2);
    // The Bible corpus "arrives" (more books) — the old cache would have
    // returned the 2-chapter index until an app reload.
    stubCorpora({ books: 2 });
    const second = buildNavIndex();
    expect(second.filter((i) => i.kind === 'bible-chapter').length).toBe(3);
    expect(second.some((i) => i.kind === 'bible-chapter' && i.bookId === 'exodus')).toBe(true);
    // And the memo still memoizes when nothing changed.
    expect(buildNavIndex()).toBe(second);
  });
});

describe('readLately — the pages read, as the picker\'s rows', () => {
  it('newest first, each page once, and nothing for a page the index does not hold', () => {
    stubCorpora();
    g.COLLECTIONS[0].indexScreen = 'vot-one';
    g.BIBLE_STUDIES = [{ slug: 'lamb', title: 'Lamb of God', chapters: [{ id: 'c1', num: 1, title: 'The Lamb' }] }];
    const rows = readLately([
      { type: 'letter', letterId: 'first-letter', volumeScreen: 'vot-one' },
      { type: 'chapter', bookId: 'genesis', chapterNum: 2 },
      { type: 'letter', letterId: 'first-letter', volumeScreen: 'vot-one' },
      { type: 'letter', letterId: 'hidden-manna-letter', volumeScreen: 'hidden-manna' },
      { type: 'study-chapter' },
      { type: 'study-chapter', studyId: 'lamb', studyChapterId: 'c1' },
    ]);
    expect(rows.map((r) => r.label)).toEqual(['First Letter', 'Genesis 2', 'The Lamb']);
  });
});

describe('contentDocToNavItem — MiniSearch doc → NavItem bridge', () => {
  it('maps a Bible verse doc to a chapter+verse item', () => {
    stubCorpora();
    const item = contentDocToNavItem({ kind: 'verse', volumeId: 'bible', bookId: 'genesis', chapterNum: 1, verseNum: 3, ref: 'Genesis 1:3' });
    expect(item).toMatchObject({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, verse: 3, label: 'Genesis 1:3' });
  });

  it('routes a Matthew STUDY verse doc to the study edition', () => {
    stubCorpora();
    const item = contentDocToNavItem({ kind: 'verse', volumeId: 'matthew-study', bookId: 'matthew', chapterNum: 5, verseNum: 9 });
    expect(item).toMatchObject({ kind: 'study-chapter', bookId: 'matthew', chapter: 5, verse: 9, screen: 'matthew-ch' });
  });

  it('resolves a letter doc to its REAL nav item (screen + collection intact)', () => {
    stubCorpora();
    const item = contentDocToNavItem({ kind: 'letter', letterId: 'first-letter', heading: 'Volume One' });
    expect(item).toMatchObject({ kind: 'letter', letterId: 'first-letter', screen: 'vot-one-letter', collection: 'Volume One' });
  });

  it('returns null for a letter with no nav item (Hidden Manna stays unlisted)', () => {
    stubCorpora();
    expect(contentDocToNavItem({ kind: 'letter', letterId: 'woe-to-dallas', heading: 'Hidden Manna' })).toBeNull();
  });
});

describe('buildNavTree — Browse drill-down grouping', () => {
  it('groups books with their chapters and collections with their entries', () => {
    stubCorpora({ books: 2 });
    const tree = buildNavTree();
    expect(tree.bibleBooks.length).toBe(2);
    expect(tree.bibleBooks[0]).toMatchObject({ bookId: 'genesis', title: 'Genesis' });
    expect(tree.bibleBooks[0].chapters.map((c) => c.chapter)).toEqual([1, 2]);
    expect(tree.collections.length).toBe(1);
    expect(tree.collections[0].label).toBe('Volume One');
    expect(tree.collections[0].entries[0]).toMatchObject({ kind: 'letter', letterId: 'first-letter' });
    expect(tree.matthewChapters).toEqual([]);
    expect(tree.studies).toEqual([]);
  });

  it('lists The Holy Bible in canonical order, not in the books.js order _allBooks() iterates', () => {
    const declared = booksJsOrder();
    const canon = bibleBookListOrder();
    expect(canon).toHaveLength(66);
    // The premise: the real books.js order is not canonical. If it ever becomes
    // canonical, this test no longer exercises the sort and should be revisited.
    expect(declared).not.toEqual(canon.filter((id) => id !== 'matthew-plain'));
    stubCorpora();
    const book = (id) => ({ id, title: id, chapters: [{ num: 1 }] });
    // As in the app: { matthew (the study edition), ...BOOKS }, with
    // 'matthew-plain' appended last by __finishBibleInit.
    const all = { matthew: book('matthew') };
    declared.forEach((id) => { all[id] = book(id); });
    all['matthew-plain'] = book('matthew-plain');
    g._allBooks = () => all;
    g.BIBLE_BOOK_LIST = canon.map(book);

    const ids = buildNavTree().bibleBooks.map((b) => b.bookId);
    expect(ids).toEqual(canon);
    expect(ids[0]).toBe('genesis');
    expect(ids.indexOf('matthew-plain')).toBe(ids.indexOf('malachi') + 1);
    expect(ids.indexOf('mark')).toBe(ids.indexOf('matthew-plain') + 1);
    expect(ids[ids.length - 1]).toBe('revelation');
    expect(ids).not.toContain('matthew'); // the study edition keeps its own root
  });
});

describe('buildNavIndex — the rest of the corpus shapes', () => {
  it('fails loudly when the COLLECTIONS registry is missing, instead of indexing nothing', () => {
    stubCorpora();
    delete g.COLLECTIONS;
    expect(() => buildNavIndex()).toThrow();
  });
});

