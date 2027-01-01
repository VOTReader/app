// @ts-nocheck
/* A passage written in a letter opens as that passage. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs, { readFileSync } from 'node:fs';
import path, { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { firstVerseOfRef, parseRefRanges, echoVersesForRef, getNotesForVerse, getEchoesForVerse, parseRefRange, splitIntoVerses } from './scripture-parse.js';
import { writtenRefs } from './written-refs.js';
import { buildNavIndex, contentDocToNavItem, buildNavTree, readLately, refToNavItem, navItemOf, navItemPreview, navItemToEndpoint, buildSourceEndpoint } from './nav-index.js';
import { splitFormatBInline } from './format-b-inline.js';
import { readPlaces, sentenceMeant, sentencesOf } from './excerpt-choice.js';
import { normalizeExcerptDisplay } from './excerpt-display.js';
import { excerptLanding } from './excerpt-landing.js';
import { partsOf, relatedVerses } from './verse-about.js';

describe('firstVerseOfRef', () => {
  it('extracts the first verse from a chapter:verse ref', () => {
    expect(firstVerseOfRef('5:7')).toBe(7);
    expect(firstVerseOfRef('22:1-10')).toBe(1);
  });
});

describe('parseRefRanges', () => {
  it('parses mixed comma-separated ranges and singles', () => {
    expect(parseRefRanges('5-7, 9, 11-12')).toEqual([
      { start: 5, end: 7 },
      { start: 9, end: 9 },
      { start: 11, end: 12 },
    ]);
  });
});

describe('echoVersesForRef', () => {
  it('returns the END of every range AFTER the first', () => {
    // For "5-7, 9, 11-12", first range is [5,7]; echo verses are 9 and 12.
    expect(echoVersesForRef('5-7, 9, 11-12')).toEqual([9, 12]);
  });
});

describe('parseRefRange', () => {
  it('normalizes en/em-dash ranges to a parsed range (U12 defense-in-depth)', () => {
    expect(parseRefRange('5:3–7')).toEqual({ start: 3, end: 7 }); // en-dash
    expect(parseRefRange('12:18—20')).toEqual({ start: 18, end: 20 }); // em-dash
  });

  it('expands a mixed range-and-comma ref (s36.1)', () => {
    expect(parseRefRange('Matthew 5:3-4, 6, 8')).toEqual({ start: 3, end: 8, verses: [3, 4, 6, 8] });
    expect(parseRefRange('5:3, 5-7')).toEqual({ start: 3, end: 7, verses: [3, 5, 6, 7] });
  });
});

describe('splitIntoVerses — multi-strategy chain', () => {
  // ── Strategy 0: explicit "N. text" markers ─────────────────────
  describe('Strategy 0 — explicit "N. text" markers', () => {
    it('splits text with sequential N. markers', () => {
      // Production refs always carry a chapter prefix ("Book Ch:Vs-Vs");
      // parseRefRange requires the `:` and rejects bare ranges. We use
      // '5:1-3' as the canonical 3-verse form.
      const result = splitIntoVerses('1. text one 2. text two 3. text three', '5:1-3');
      expect(result).toEqual([
        { vNum: 1, text: 'text one' },
        { vNum: 2, text: 'text two' },
        { vNum: 3, text: 'text three' },
      ]);
    });
  });

  // ── Strategy 0b: Unicode superscript markers ────────────────────
  describe('Strategy 0b — Unicode superscript markers', () => {
    it('splits text with superscript prefixes', () => {
      // MATTHEW_NKJV / bolls.life format: "text ²when ³if" with ref 5:1-3
      // → 3 segments, first one has implicit verse-1 prefix.
      const result = splitIntoVerses('first verse text ²second ³third', '5:1-3');
      expect(result).toEqual([
        { vNum: 1, text: 'first verse text' },
        { vNum: 2, text: 'second' },
        { vNum: 3, text: 'third' },
      ]);
    });
  });

  // ── Strategy 1: sentence-boundary split ─────────────────────────
  describe('marker-less fallback (guessing heuristics removed)', () => {
    it('returns a single-element fallback when a multi-verse value has no markers', () => {
      // The old sentence-split / genealogy-comma heuristics were deleted (they
      // produced the white / mis-numbered footnote renders the data
      // normalization replaced). A marker-less multi-verse value now degrades
      // to the whole block under its start verse; real footnote data is gated
      // to always carry markers (validateFootnoteMarkers in validate-schemas.js).
      const result = splitIntoVerses(
        'First sentence here. Second sentence here. Third sentence here.',
        '5:1-3'
      );
      expect(result).toEqual([
        { vNum: 1, text: 'First sentence here. Second sentence here. Third sentence here.' },
      ]);
    });
  });

  // ── Comma-form refs ────────────────────────────────────────────
  describe('Comma-form refs (sparse verse list)', () => {
    it('uses the explicit verses[] array for marker matching', () => {
      // Ref "5:1, 3, 5" → verses [1, 3, 5]. Text has markers for those
      // specific verses (not 2, 4) → should split on the verses array.
      const result = splitIntoVerses('1. first 3. third 5. fifth', '5:1, 3, 5');
      expect(result).toEqual([
        { vNum: 1, text: 'first' },
        { vNum: 3, text: 'third' },
        { vNum: 5, text: 'fifth' },
      ]);
    });
  });

  describe('chapter-only refs (whole-chapter text from lookupVersesFromBooks)', () => {
    it('splits a sequential "1. … N." run so verse numbers render gold', () => {
      expect(splitIntoVerses('1. alpha 2. beta 3. gamma', '1 Kings 22')).toEqual([
        { vNum: 1, text: 'alpha' },
        { vNum: 2, text: 'beta' },
        { vNum: 3, text: 'gamma' },
      ]);
    });
  });
});

describe('getNotesForVerse', () => {
  const chapter = {
    scriptures: [
      { ref: '5-7', id: 's1' },
      { ref: '9', id: 's2' },
      { ref: '11-12, 14', id: 's3' },
    ],
    votNotes: [
      { ref: '7', id: 'n1' },
      { ref: '5-6, 9', id: 'n2' },
    ],
  };

  it('anchors on the last verse of the first range', () => {
    expect(getNotesForVerse(chapter, 7)).toEqual({
      scriptures: [{ ref: '5-7', id: 's1' }],
      votNotes: [{ ref: '7', id: 'n1' }],
    });
    expect(getNotesForVerse(chapter, 9)).toEqual({
      scriptures: [{ ref: '9', id: 's2' }],
      votNotes: [],
    });
    expect(getNotesForVerse(chapter, 12).scriptures).toEqual([{ ref: '11-12, 14', id: 's3' }]);
  });
});

describe('getEchoesForVerse', () => {
  const chapter = {
    scriptures: [
      { ref: '5-7, 9, 11-12', id: 's1' },
      { ref: '9', id: 's2' },
    ],
    votNotes: [
      { ref: '5-6, 9', id: 'n1' },
      { ref: '7', id: 'n2' },
    ],
  };

  it('matches the end of every range after the first', () => {
    expect(getEchoesForVerse(chapter, 9)).toEqual({
      scriptures: [{ ref: '5-7, 9, 11-12', id: 's1' }],
      votNotes: [{ ref: '5-6, 9', id: 'n1' }],
    });
    expect(getEchoesForVerse(chapter, 12).scriptures).toEqual([{ ref: '5-7, 9, 11-12', id: 's1' }]);
  });
});

describe('as the reader writes it', () => {
  /** What is found: the words as he wrote them, and where they lead. @param {string} t */
  const found = (t) => writtenRefs(t).map((r) => t.slice(r.at, r.to) + ' > ' + [r.go.bookId, r.go.chapter, r.go.verse, r.go.verseEnd].filter((x) => x != null).join(' '));

  describe('writtenRefs: the places in his own words', () => {
    it('a name written whole, with a verse, a range or neither', () => {
      expect(found('Read Isaiah 40:31 and John 3:16-18.')).toEqual(['Isaiah 40:31 > isaiah 40 31', 'John 3:16-18 > john 3 16 18']);
      expect(found('Psalm 23 this morning, psalm 91 tonight')).toEqual(['Psalm 23 > psalms 23', 'psalm 91 > psalms 91']);
      expect(found('Genesis 1–3, then Song of Songs 2:4')).toEqual(['Genesis 1–3 > genesis 1', 'Song of Songs 2:4 > songofsolomon 2 4']);
      expect(found('(1 John 4:8) and II Timothy 1:7, 1 Cor. 13:4–7')).toEqual(['1 John 4:8 > 1john 4 8', 'II Timothy 1:7 > 2timothy 1 7', '1 Cor. 13:4–7 > 1corinthians 13 4 7']);
      expect(found('Matthew 5:3; Jude 3')).toEqual(['Matthew 5:3 > matthew 5 3', 'Jude 3 > jude 1 3']);
    });
    it('a short name only with a verse', () => {
      expect(found('Rom 8:28, Ps 23:1, Isa. 40:31ff')).toEqual(['Rom 8:28 > romans 8 28', 'Ps 23:1 > psalms 23 1', 'Isa. 40:31ff > isaiah 40 31']);
      expect(found('On Mar 3 Dan 4 came')).toEqual([]);
    });
    it('words that only look like one are left alone', () => {
      expect(found('Is 9:30 too early? mark 7 boxes, my job 2, chapter 3, at 10:30')).toEqual([]);
      expect(found('Genesis 51, John 3:1666, Philemon 40:2, 12/23/2026')).toEqual([]);
    });
  });
});

describe('the index', () => {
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
});

describe('where a link goes', () => {
  const g = /** @type {any} */ (window);

  const GENESIS = {
    id: 'genesis', title: 'Genesis',
    chapters: [
      { num: 1, sections: [{ heading: 'The Beginning', verses: [{ n: 1, text: 'In the beginning' }, { n: 2, text: 'And the earth was without form' }] }] },
      { num: 2, sections: [{ heading: null, verses: [{ n: 1, text: 'Thus the heavens were finished' }] }] },
    ],
  };
  const MATTHEW = {
    id: 'matthew', title: 'Matthew',
    chapters: [{ num: 5, title: 'The Sermon on the Mount', verses: [{ n: 3, text: 'Blessed are the poor in spirit' }] }],
  };

  const STUBS = ['_allBooks', '_matthew', 'COLLECTIONS', 'colPreface', 'colLetterArr',
    'bookCategory', 'bibleHlKey', 'findEntryContext',
    'BIBLE_STUDIES', '__NAV_INDEX', '__NAV_INDEX_SIG'];

  beforeEach(() => {
    delete g.__NAV_INDEX; delete g.__NAV_INDEX_SIG;
    g._allBooks = () => ({ genesis: GENESIS, matthew: MATTHEW });
    g._matthew = () => MATTHEW;
    g.COLLECTIONS = [{ volKey: 'one', kind: 'letter', label: 'Volume One', letterScreen: 'vot-one-letter' }];
    g.colPreface = () => null;
    g.colLetterArr = () => [{ id: 'the-wide-path', num: 1, title: 'The Wide Path', blocks: [para()] }];
    g.bookCategory = () => 'Old Testament';
    g.bibleHlKey = (b, c, v) => `bible:${b}:${c}:${v}`;
    g.findEntryContext = () => null;
  });

  afterEach(() => { STUBS.forEach((k) => delete g[k]); });

  /** A paragraph with words in it. */
  const para = (more) => ({ type: 'para', segments: [{ t: 'text', v: 'Peoples of the earth' }], ...more });

  /** An entry whose blocks carry no ids yet: its first block is id 0. */
  const TOP0 = () => ({ blocks: [para()] });

  /* ── What a tap in the search becomes ─────────────────────────────── */

  describe('a reference typed whole', () => {
    const ref = (more) => ({ kind: 'ref-bible', bookId: 'genesis', bookTitle: 'Genesis', chapter: 1, ...more });
    const to = (r, whole) => { const it = refToNavItem(r, whole); return it && navItemToEndpoint(it); };

    it('a verse is that verse, a range the range', () => {
      expect(to(ref({ verseStart: 2 }))).toMatchObject({ type: 'bible', bookId: 'genesis', chapter: 1, verse: 2, label: 'Genesis 1:2', key: 'bible:genesis:1:2' });
      expect(to(ref({ verseStart: 1, verseEnd: 2 }))).toMatchObject({ verse: 1, verseEnd: 2, label: 'Genesis 1:1-2', key: 'bible:genesis:1:1' });
    });

    it('a letter by its number is that letter of that Volume; one that is not there is nothing', () => {
      g.COLLECTIONS[0].searchVolId = 'v1';
      expect(refToNavItem({ kind: 'ref-letter', volumeId: 'v1', letterNum: 1, letterId: 'the-wide-path' })).toMatchObject({ kind: 'letter', letterId: 'the-wide-path', volKey: 'one' });
      expect(refToNavItem({ kind: 'ref-letter', volumeId: 'v1', letterNum: 99, letterId: '' })).toBeNull();
    });
  });

  /* ── navItemPreview ───────────────────────────────────────────────── */

  describe('navItemPreview — the row subtitle', () => {
    it('shows the verse text when the item names a verse', () => {
      expect(navItemPreview({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, verse: 2 }))
        .toBe('And the earth was without form');
    });
  });

  /* ── navItemToEndpoint ────────────────────────────────────────────── */

  describe('navItemToEndpoint — the object LinkStore keeps forever', () => {
    it('keys a verse pick through bibleHlKey and a chapter pick through the bible: shape', () => {
      const verse = navItemToEndpoint({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, verse: 2, label: 'Genesis 1:2' });
      expect(verse.type).toBe('bible');
      expect(verse.key).toBe('bible:genesis:1:2');
      expect(verse.verse).toBe(2);
      expect(verse.preview).toBe('And the earth was without form');
      g.BIBLE_KJV = { genesis: { 1: [{ n: 2, text: 'And the earth was without form, and void' }] } };
      g.StateStore = { get: () => ({ settings: { translation: 'kjv' } }) };
      try { expect(navItemPreview({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, verse: 2 })).toBe('And the earth was without form, and void'); }
      finally { delete g.BIBLE_KJV; delete g.StateStore; }

      const chapter = navItemToEndpoint({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, label: 'Genesis 1' });
      expect(chapter.key).toBe('bible:genesis:1');
      expect(chapter.verse).toBeNull();      // explicit null, never undefined
    });

    /* W51: a picked range ("Genesis 1:1-2") kept only its first verse, so the
       link opened on verse 1 alone; the endpoint now carries verseEnd, which
       use-navigate-to-link's verseAnchorFor already spans. */
    it('keeps the end of a picked verse range (Bible and Matthew study)', () => {
      const range = navItemToEndpoint({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, verse: 1, verseEnd: 2, label: 'Genesis 1:1-2' });
      expect(range).toMatchObject({ key: 'bible:genesis:1:1', verse: 1, verseEnd: 2 });
      const study = navItemToEndpoint({ kind: 'study-chapter', bookId: 'matthew', chapter: 5, verse: 3, verseEnd: 12, label: 'Matthew 5:3-12' });
      expect(study).toMatchObject({ key: 'study:matthew-5:3', verse: 3, verseEnd: 12 });
      // A single verse or a chapter carries no verseEnd at all.
      expect(navItemToEndpoint({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, verse: 2, verseEnd: null, label: 'Genesis 1:2' })).not.toHaveProperty('verseEnd');
      expect(navItemToEndpoint({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, label: 'Genesis 1' })).not.toHaveProperty('verseEnd');
    });

    /* Address stage (Corbin's ruling 2026-12-15: a stored key is never written from a position
       fallback). A whole-entry target's key names the entry's first block by its id: after a block
       went in at the top (bid 7 at place 0), ':0' would name the old first block, now second. */
    it('names a whole-entry target\'s top block by its id, never by its place', () => {
      g.COLLECTIONS = [
        { volKey: 'one', kind: 'letter', label: 'Volume One', letterScreen: 'vot-one-letter' },
        { volKey: 'wtlb1', kind: 'wtlb', label: 'Words To Live By: Part One', letterScreen: 'wtlb-one-entry' },
      ];
      g.colLetterArr = (col) => (col.volKey === 'one'
        ? [{ id: 'the-wide-path', num: 1, title: 'The Wide Path', blocks: [para({ bid: 7 }), para()] }]
        : [{ id: 'devotion', num: 1, title: 'Devotion', paragraphs: [{ text: 'new', bid: 12 }, { text: 'old' }] }]);
      g.BIBLE_STUDIES = [{ slug: 'the-trinity', chapters: [{ id: 'trinity-ch1', blocks: [para({ bid: 3 })] }] }];
      expect(navItemToEndpoint({ kind: 'letter', letterId: 'the-wide-path', volKey: 'one', collection: 'Volume One', label: 'The Wide Path' }).key)
        .toBe('letter:the-wide-path:7');
      expect(navItemToEndpoint({ kind: 'wtlb-entry', entryId: 'devotion', volKey: 'wtlb1', collection: 'Words To Live By: Part One', label: 'Devotion' }).key)
        .toBe('wtlb:devotion:12');
      expect(navItemToEndpoint({ kind: 'study-letter-chapter', studyId: 'the-trinity', studyChapterId: 'trinity-ch1', label: 'Chapter 1' }).key)
        .toBe('letter:trinity-ch1:3');
      // An entry with no ids yet: its first block is id 0, as every build before this one wrote.
      expect(navItemToEndpoint({ kind: 'letter', letterId: 'x', label: 'X' }, TOP0).key).toBe('letter:x:0');
    });

    it('gives letters and the three entry kinds their own type but a shared key shape', () => {
      expect(navItemToEndpoint({ kind: 'letter', letterId: 'the-wide-path', screen: 'vot-one-letter', collection: 'Volume One', label: 'The Wide Path' }, TOP0))
        .toMatchObject({ type: 'letter', key: 'letter:the-wide-path:0', letterId: 'the-wide-path' });
      for (const [kind, type] of [['wtlb-entry', 'wtlb'], ['blessed-entry', 'blessed'], ['holy-days-entry', 'holy-days']]) {
        const ep = navItemToEndpoint({ kind, entryId: 'e1', screen: 's', collection: 'c', label: 'L' }, TOP0);
        expect(ep.type).toBe(type);
        expect(ep.key).toBe('wtlb:e1:0');    // WtlbEntryView's key space for all three
      }
    });

    it('keys a block-shaped Holy Days entry letter:, the space LetterView paints it in', () => {
      expect(navItemToEndpoint({ kind: 'holy-days-entry', entryId: 'unleavened', screen: 'holy-days-entry', collection: 'Regarding The Holy Days', label: 'Unleavened' }, TOP0))
        .toMatchObject({ type: 'holy-days', key: 'letter:unleavened:0', entryId: 'unleavened' });
      // The same id in WTLB One stays wtlb: ("devotion" is in both).
      expect(navItemToEndpoint({ kind: 'wtlb-entry', entryId: 'devotion', screen: 'wtlb-one-entry', collection: 'WTLB', label: 'Devotion' }, TOP0).key)
        .toBe('wtlb:devotion:0');
    });

    it('returns null for a kind it does not know, instead of a half-built endpoint', () => {
      expect(navItemToEndpoint({ kind: 'something-new' })).toBeNull();
    });
  });

  /* ── buildSourceEndpoint ──────────────────────────────────────────── */

  describe('buildSourceEndpoint — where the link was made FROM', () => {
    it('parses a bible hlKey back into its parts', () => {
      expect(buildSourceEndpoint('bible:genesis:1:2', 'Genesis 1:2'))
        .toEqual({ type: 'bible', key: 'bible:genesis:1:2', bookId: 'genesis', chapter: 1, verse: 2, label: 'Genesis 1:2' });
    });

    // several verses chosen in the text: the shape VersePickerScreen keeps for a chosen range, so every verse is marked on arrival
    it('keeps the last verse of a key that covers several', () => {
      expect(buildSourceEndpoint('bible:john:3:16-18', 'John 3:16-18')).toMatchObject({ key: 'bible:john:3:16-18', chapter: 3, verse: 16, verseEnd: 18 });
      expect(buildSourceEndpoint('study:matthew-5:3-5', 'Matthew 5:3-5')).toMatchObject({ chapter: 5, verse: 3, verseEnd: 5 });
      expect('verseEnd' in buildSourceEndpoint('study:matthew-5:12-s0', null)).toBe(false);   // a study note, not a range
    });

    it('carries studyId + studyChapterId when the source turns out to be a study chapter', () => {
      // The id-collision case the kind-hint exists for: a bare id can live in
      // more than one collection, and a source that loses its studyId cannot be
      // navigated back to.
      g.findEntryContext = (id, hint) => (hint === 'letter'
        ? { kind: 'study-letter', studyId: 'the-trinity', studyChapterId: id, screen: 'bible-study-chapter', collection: 'Bible Studies', title: 'Chapter 1' }
        : null);
      const ep = buildSourceEndpoint('letter:trinity-ch1:0', null);
      expect(ep.type).toBe('study-letter');
      expect(ep.studyId).toBe('the-trinity');
      expect(ep.studyChapterId).toBe('trinity-ch1');
      expect(ep.label).toBe('Chapter 1');
    });
  });

  /* ── w3 (My Web stream, 2026-10-18): every Volumes endpoint names its volKey ──
     23 letter ids live in more than one collection (Holy Days repeats letters
     from the Volumes; WTLB and The Blessed share entry ids), and the label alone
     is display text. An endpoint that carries the collection's volKey lands on
     the right letter of the right Volume on My Web's top rail (item 25). RED
     first: neither the nav items nor the endpoints carried it. */
  describe('w3: the endpoint carries its collection\'s volKey', () => {
    it('a picked letter keeps the volKey of the collection it was listed under', () => {
      const letter = navItemOf('one', 'the-wide-path');
      expect(letter.volKey).toBe('one');
      expect(navItemToEndpoint(letter)).toMatchObject({ type: 'letter', letterId: 'the-wide-path', collection: 'Volume One', volKey: 'one' });
      const entry = navItemToEndpoint({ kind: 'holy-days-entry', entryId: 'e1', screen: 's', collection: 'Holy Days', volKey: 'holydays', label: 'L' }, TOP0);
      expect(entry.volKey).toBe('holydays');
    });
  });
});

describe('splitFormatBInline', () => {
  it('captures an _italic_ span that closes AFTER a soft line break (the bug)', () => {
    // This is the shape that rendered literal underscores on screen: the closing
    // marker sits after \n\n, so the old per-line `.*?` parse never paired it.
    expect(splitFormatBInline('_a\n\nb_')).toEqual(['', '_a\n\nb_', '']);
  });

  it('captures {{ref:…}} and {{nav:…}} markers', () => {
    expect(splitFormatBInline('see {{ref:John 3:16}} now')).toEqual(['see ', '{{ref:John 3:16}}', ' now']);
    expect(splitFormatBInline('{{nav:esther:7}}')).toEqual(['', '{{nav:esther:7}}', '']);
  });

  it('captures a [From "…" ~ Volume N] attribution', () => {
    expect(splitFormatBInline('~ [From "Grafted In" ~ Volume 3]'))
      .toEqual(['~ ', '[From "Grafted In" ~ Volume 3]', '']);
  });
});

describe('the words chosen', () => {
  const said = (/** @type {string} */ text) => sentencesOf(text).map(([a, b]) => text.slice(a, b));

  describe('readPlaces', () => {
    it('reads as a reader reads, each letter of it with its place in the textContent', () => {
      const pieces = [{ text: 'Behold,  they are\u00a0scattered.' }, { text: '2', fn: true }, { text: ' Turn' }, { text: '', seam: true }, { text: 'to Me.' }];
      const dom = pieces.map((p) => p.text).join(''), r = readPlaces(pieces);
      expect(r.text).toBe('Behold, they are scattered. Turn to Me.');
      expect(r.to).toHaveLength(r.text.length);
      for (const w of ['scattered', 'Turn', 'Me']) { const at = r.text.indexOf(w); expect(dom.slice(r.to[at], r.to[at + w.length - 1] + 1)).toBe(w); }
    });
  });

  describe('sentencesOf', () => {
    it('ends a sentence with the marks that close it, and goes on through a pause', () => {
      expect(said('He said, “Come unto Me.” I AM... and shall be! Who is like Me?')).toEqual(['He said, “Come unto Me.”', 'I AM... and shall be!', 'Who is like Me?']);
    });
  });

  describe('sentenceMeant', () => {
    const text = 'Hear Me. The wide path is broad. Turn from it.';
    it('is the one that says most of the words looked for, among those the place touches', () => {
      const s = /** @type {[number, number]} */ (sentenceMeant(text, 5, 40, ['wide', 'path']));
      expect(text.slice(...s)).toBe('The wide path is broad.');
      expect(sentenceMeant(text, 0, 4, ['turn'])).toEqual([0, 8]);
      expect(sentenceMeant('', 0, 4, [])).toBeNull();
    });
  });
});

describe('normalizeExcerptDisplay', () => {
  it('re-inserts the missing space at collapsed poetry line joins (the reported string)', () => {
    const stored = 'Therefore gird up your loins,And become the man of God you aspire to be;Stand firm for My cause and do not waver;Draw very close and receive of Me…';
    expect(normalizeExcerptDisplay(stored)).toBe(
      'Therefore gird up your loins, And become the man of God you aspire to be; Stand firm for My cause and do not waver; Draw very close and receive of Me…'
    );
  });

  it('never splits dotted abbreviations', () => {
    expect(normalizeExcerptDisplay('the U.S.A. endures')).toBe('the U.S.A. endures');
  });
});

describe('the words landed on', () => {
  const TEXTS = [
    'Beloved, the wide path is crowded and its gate is broad.',
    '',   // a heading: nothing to land on
    'But the still small voice spoke to him in the cave, and he listened.',
  ];

  describe('excerptLanding', () => {
    it('lands on the block whose text holds the head', () => {
      expect(excerptLanding('still small voice spoke to him in the cave, and he listened. But', TEXTS)).toEqual({ index: 2, off: 8 });
    });

    it('an excerpt that opens with the previous block\'s last words lands on the block holding its TAIL', () => {
      const r = excerptLanding('gate is broad. But the still small voice spoke to him', TEXTS);
      expect(r.index).toBe(2);
      expect(r.off).toBe(TEXTS[2].indexOf('small voice spoke to him'));
    });

    // search sr11 (2026-10-15, bench t411 "men - section one"): the excerpt ran from a section heading into the
    // next block's date line, a line the topic also opens with, and the 24-char tail landed the reader on that first
    // date line, 141 blocks above the heading.
    it('an excerpt straddling two blocks lands on the pair it straddles, on the side holding the marked words', () => {
      const date = '8/19/10 From The Lord, Our God and Savior The Word of The Lord Spoken to Timothy';
      const texts = ['I Am Calling You Out', date, '"Thus says The Lord God: Beloved children, I am calling you out."',
        '~ [From “Adorn Yourself with The Word of God” ~ Letters to The Lord\'s Little Flock]',
        'Come Out of the Churches of Men - Section One', date, '"Thus says The Lord God: Beloved children."'];
      const ex = 'Men - Section One 8/19/10 From The Lord, Our God';
      expect(excerptLanding(ex, texts, ['men', '-', 'section', 'one', 'ones'])).toEqual({ index: 4, off: texts[4].indexOf('Men - Section One') });
      // the marked words on the date line's side: the block after the heading, at its start
      expect(excerptLanding(ex, texts, ['lord', 'god'])).toEqual({ index: 5, off: 0 });
    });

    // sweep W33 (2026-10-13): the pieces were folded and the words were not, so "word." and a straight "god's"
    // (the text has God’s) counted nothing, and the sentence holding fewer of them landed it.
    it('the marked words count however they are typed: punctuation, either apostrophe, accents', () => {
      const texts = ['It was told of old in the law.', 'It is God’s word to the naïve and the blasé.'];
      const ex = 'told of old in the law. It is God’s word to the naïve';
      expect(excerptLanding(ex, texts, ['law', "god's", 'word.']).index).toBe(1);
      expect(excerptLanding(ex, texts, ['law', 'naive', 'blase']).index).toBe(1);
      // a word in curly single quotes is still the word, not the word with an apostrophe on it
      const quoted = ['He went down to the river.', 'And He said, ‘Hear Me.’ And they heard.'];
      expect(excerptLanding('down to the river. And He said, ‘Hear Me', quoted, ['river', 'hear', 'me']).index).toBe(1);
    });

    it('nothing holds it: -1', () => {
      expect(excerptLanding('zebra crossing at dawn', TEXTS)).toEqual({ index: -1, off: -1 });
      expect(excerptLanding('', TEXTS)).toEqual({ index: -1, off: -1 });
    });
  });
});

describe('passages about a verse', () => {
  const FILE = resolve(dirname(fileURLToPath(import.meta.url)), '../data/verse-related.js');
  const DATA = new Function(readFileSync(FILE, 'utf8') + '; return VERSE_RELATED;')();
  const at = (/** @type {string} */ key) => relatedVerses(DATA, partsOf([key]));
  const labels = (/** @type {any[]} */ rows) => rows.map((r) => r.label);

  describe('relatedVerses', () => {
    it('John 3:16: the nearest first, each named as the app names a verse', () => {
      const rows = at('bible:john:3:16');
      expect(labels(rows).slice(0, 3)).toContain('Romans 5:8');
      expect(rows.length).toBeLessThanOrEqual(8);
      expect(rows[0]).toMatchObject({ bookId: expect.any(String), chapter: expect.any(Number), verse: expect.any(Number) });
    });

    it('every passage in the file stands in the Bible, and one that crosses a chapter says so', () => {
      let crossing = 0;
      DATA.books.forEach((/** @type {string} */ b, /** @type {number} */ i) => DATA.verses[i].forEach((/** @type {number} */ n, /** @type {number} */ c) => {
        for (const r of relatedVerses(DATA, [{ bookId: b, chapter: c + 1, verse: 1, verseEnd: 1 }])) {
          const lens = DATA.verses[DATA.books.indexOf(r.bookId)];
          expect(r.verse >= 1 && r.verseEnd >= r.verse && r.verseEnd <= lens[r.chapter - 1], b + ' ' + (c + 1) + ' of ' + n + ' -> ' + r.label).toBe(true);
          if (/:\d+-\d+:/.test(r.label)) crossing++;
        }
      }));
      expect(crossing).toBeGreaterThan(0);
    });
  });
});
