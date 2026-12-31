/* search-model.js: SearchScreen's pure helpers, out of the screen (search200 audit n237, s22.3). The screen
   imports them back (and still exports the ones it exported), so nothing it does changes. */
import { describe, it, expect, afterEach } from 'vitest';
import * as M from './search-model.js';
import * as S from './SearchScreen.jsx';
import { translateVerse } from '../../data/translations.js';

afterEach(() => { delete (/** @type {any} */ (globalThis)).VOT_BIBLE; });

describe('search-model', () => {
  it('the screen hands out the same helpers it used to export', () => {
    for (const k of ['expandSnippetTerms', 'typedStopWords', 'letterRefCards', 'searchMemo', 'matchCountLabel', 'groupInSiteOrder', 'correctedQuery']) {
      expect(typeof (/** @type {any} */ (M))[k], k).toBe('function');
      expect((/** @type {any} */ (S))[k], k).toBe((/** @type {any} */ (M))[k]);
    }
  });

  it('isStopTerm: a term every word of which is a stop word', () => {
    const stop = new Set(['is', 'the', 'of']);
    expect(M.isStopTerm('is', stop)).toBe(true);
    expect(M.isStopTerm('of the', stop)).toBe(true);
    expect(M.isStopTerm('faith', stop)).toBe(false);
    expect(M.isStopTerm('is', null)).toBe(false);
  });

  it('markStopWords: both stop lists in one set, kept per tables object', () => {
    const SD = { STOP_WORDS_TRIMMED: ['the'], STOP_WORDS: ['who', 'the'] };
    const s = M.markStopWords(SD);
    expect([...(/** @type {Set<string>} */ (s))].sort()).toEqual(['the', 'who']);
    expect(M.markStopWords(SD)).toBe(s);
    expect(M.markStopWords({})).toBeNull();
    expect(M.markStopWords(null)).toBeNull();
  });

  it('refQuote: nothing for a chapter, a cross-chapter range or a parse that is not a verse', () => {
    expect(M.refQuote(null, 'nkjv')).toBe('');
    expect(M.refQuote({ kind: 'ref-book', bookId: 'john' }, 'nkjv')).toBe('');
    expect(M.refQuote({ kind: 'ref-bible', bookId: 'john', chapter: 3 }, 'nkjv')).toBe('');
    expect(M.refQuote({ kind: 'ref-bible', bookId: 'john', chapter: 3, verseStart: 16, chapterEnd: 4 }, 'nkjv')).toBe('');
  });

  /* search walk item 2 (2026-12-02): "matthew 24:36" showed a passage card with no verse. The parse names
     Matthew by the study edition's id ('matthew'); the plain text lives under 'matthew-plain'. */
  // the card names the Bible under the words (refWords): with the BSB, Acts 8:37 said "NKJV" twice
  it('refQuote: a verse the chosen Bible lacks is quoted without a second "NKJV"', () => {
    const w = /** @type {any} */ (globalThis);
    const had = { r: w.resolveVerseText, t: w.translateVerse };
    w.resolveVerseText = (/** @type {any} */ r) => 'verse ' + r.verse;
    w.translateVerse = translateVerse;
    w.BIBLE_BSB = { acts: { 8: [{ n: 36, text: 'As they traveled along' }, { n: 38, text: 'And he gave orders' }] } };
    try {
      expect(M.refQuote({ kind: 'ref-bible', bookId: 'acts', chapter: 8, verseStart: 37 }, 'bsb')).toBe('verse 37');
      expect(M.refQuote({ kind: 'ref-bible', bookId: 'acts', chapter: 8, verseStart: 36, verseEnd: 38 }, 'bsb')).toBe('As they traveled along verse 37 And he gave orders');
    } finally { w.resolveVerseText = had.r; w.translateVerse = had.t; delete w.BIBLE_BSB; }
  });

  it('refQuote: Matthew quotes the plain Matthew text', () => {
    const g = /** @type {any} */ (globalThis);
    const prev = g.resolveVerseText;
    g.resolveVerseText = (/** @type {any} */ ep) => (ep.bookId === 'matthew-plain' && ep.chapter === 24 && ep.verse === 36 ? 'But of that day and hour no one knows' : '');
    try {
      expect(M.refQuote({ kind: 'ref-bible', bookId: 'matthew', chapter: 24, verseStart: 36 }, 'nkjv')).toBe('But of that day and hour no one knows');
      expect(M.refQuote({ kind: 'named-passage', bookId: 'matthew', chapter: 24, verseStart: 36, label: 'no one knows the day' }, 'nkjv'), 'and a passage found by its name').toBe('But of that day and hour no one knows');
      expect(M.refQuote({ kind: 'named-passage', bookId: 'matthew', chapter: 24, verseStart: 36, verseEnd: 44, label: 'the day and hour' }, 'nkjv'), 'a story, by its first verse').toBe('But of that day and hour no one knows …');
    } finally { g.resolveVerseText = prev; }
  });

  it('refGap: a verse the Septuagint lacks says so on its card; one it has, and one of the New Testament, say nothing', () => {
    const g = /** @type {any} */ (globalThis), had = [g.TRANSLATION_OPTIONS, g.BIBLE_LXX];
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint \u2014 in English (Brenton 1851), Old Testament only' }];
    g.BIBLE_LXX = { psalms: { 14: [{ n: 3, text: 'They are all gone out of the way' }] }, john: {} };
    const at = (/** @type {string} */ bookId, /** @type {number} */ chapter, /** @type {number} */ verseStart) => M.refGap({ kind: 'ref-bible', bookId, chapter, verseStart }, 'lxx');
    try {
      expect([at('psalms', 14, 4), at('psalms', 14, 3), at('john', 3, 16), M.refGap({ kind: 'ref-bible', bookId: 'psalms', chapter: 14 }, 'lxx')]).toEqual(['Not in the Septuagint', '', '', '']);
      for (const q of ['isaiah 7:14 lxx', 'isaiah 7:14 septuagint', 'isaiah 7:14 in the septuagint', 'isaiah 7:14 brenton']) expect(M.editionAsked(q, g.TRANSLATION_OPTIONS), q).toEqual({ id: 'lxx', name: 'LXX' });
    } finally { [g.TRANSLATION_OPTIONS, g.BIBLE_LXX] = had; }
  });

  it('a verse asked for in Greek is quoted in Greek, never in English under that name', () => {
    const g = /** @type {any} */ (globalThis), was = [g.BIBLE_ORIG, g.resolveVerseText];
    g.resolveVerseText = () => 'For God so loved'; g.BIBLE_ORIG = { john: { 3: [{ n: 16, text: 'Οὕτως γὰρ' }] } };
    try { expect(M.refQuote({ kind: 'ref-bible', bookId: 'john', chapter: 3, verseStart: 16 }, 'orig')).toBe('Οὕτως γὰρ'); } finally { [g.BIBLE_ORIG, g.resolveVerseText] = was; }
  });

  it('refWords: whose words the card quotes, the NKJV\u2019s where the edition has no such verse', () => {
    const g = /** @type {any} */ (globalThis);
    const had = [g.TRANSLATION_OPTIONS, g.BIBLE_BSB];
    const at = (/** @type {number} */ a, /** @type {number} */ z) => M.refWords({ kind: 'ref-bible', bookId: 'mark', chapter: 9, verseStart: a, verseEnd: z }, 'bsb');
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV' }, { id: 'bsb', label: 'BSB' }];
    g.BIBLE_BSB = { mark: { 9: [42, 43, 45, 47].map((n) => ({ n, text: 'verse ' + n })) } };
    try {
      expect([at(43, 43), at(44, 44), at(43, 45)]).toEqual(['BSB', 'NKJV', 'BSB; 44 NKJV']);
      expect(at(41, 48)).toBe('BSB; 41 NKJV');   // of the three it quotes
      // on a slow line, or with no signal: refQuote gives the NKJV's words until the edition's file has come, and the card said BSB under them
      delete g.BIBLE_BSB;
      expect(at(43, 43)).toBe('NKJV');
    } finally { [g.TRANSLATION_OPTIONS, g.BIBLE_BSB] = had; }
  });

  it('searchMemo: one key per query and setting, not per tab', () => {
    expect(M.searchMemo('love', {})).toBe(['love', 'nkjv', true, true, ''].join('\u0001'));
    expect(M.searchMemo('love', { searchCorpus: 'volumes' })).toBe(M.searchMemo('love', {}));
    expect(M.searchMemo('love', {}, true)).not.toBe(M.searchMemo('love', {}));
  });

  it('placeLine: a chapter by its own title, a book by its length, nothing for a run or a Bible not loaded', () => {
    const g = /** @type {any} */ (globalThis);
    const had = g.BOOKS;
    try {
      delete g.BOOKS;
      expect(M.placeLine({ kind: 'ref-book', bookId: 'jude' })).toBe('');
      g.BOOKS = { jude: { chapters: [{ num: 1, title: 'Contend for the Faith' }] }, 'matthew-plain': { chapters: [{ num: 1 }, { num: 2, title: 'Wise Men' }] } };
      expect(M.placeLine({ kind: 'ref-book', bookId: 'jude' })).toBe('1 chapter');
      expect(M.placeLine({ kind: 'ref-bible', bookId: 'jude', chapter: 1 })).toBe('Contend for the Faith');
      expect(M.placeLine({ kind: 'named-passage', bookId: 'matthew', chapter: 2 })).toBe('Wise Men');
      expect(M.placeLine({ kind: 'ref-bible', bookId: 'matthew', chapter: 1 })).toBe('');
      expect(M.placeLine({ kind: 'ref-bible', bookId: 'matthew', chapter: 1, chapterEnd: 2 })).toBe('');
    } finally { g.BOOKS = had; if (had === undefined) delete g.BOOKS; }
  });

  it('placeMissing: a chapter or a verse the Bible does not have, and the nearest place that is there', () => {
    const g = /** @type {any} */ (globalThis);
    const had = g.BOOKS;
    const sections = (/** @type {number[]} */ ...ns) => [{ verses: ns.map((n) => ({ n })) }];
    try {
      const at = (/** @type {any} */ p) => M.placeMissing({ kind: 'ref-bible', ...p });
      delete g.BOOKS;
      expect(at({ bookId: 'jude', bookTitle: 'Jude', chapter: 2 })).toBeNull();
      g.BOOKS = { jude: { chapters: [{ num: 1, sections: sections(1, 2, 25) }] }, psalms: { chapters: [{ num: 1, sections: sections(1, 6) }, { num: 2, sections: sections(1, 12) }] } };
      expect(at({ bookId: 'jude', bookTitle: 'Jude', chapter: 2, verseStart: 3 })).toEqual({ say: 'There is no Jude 2. Jude has 1 chapter.', ref: { kind: 'ref-book', bookId: 'jude', bookTitle: 'Jude' } });
      expect(at({ bookId: 'psalms', bookTitle: 'Psalms', chapter: 151 })?.say).toBe('There is no Psalm 151. Psalms has 2 chapters.');
      const verse = at({ bookId: 'psalms', bookTitle: 'Psalms', chapter: 1, verseStart: 7, verseEnd: 9 });
      expect(verse?.say).toBe('There is no Psalm 1:7. Psalm 1 has 6 verses.');
      expect(verse?.ref).toMatchObject({ kind: 'ref-bible', bookId: 'psalms', chapter: 1, verseStart: undefined, verseEnd: undefined });
      expect(at({ bookId: 'psalms', bookTitle: 'Psalms', chapter: 1, verseStart: 6, verseEnd: 9 })).toBeNull();
      expect(M.placeMissing({ kind: 'ref-letter', letterNum: 99 })).toBeNull();
      expect(M.placeMissing(null)).toBeNull();
    } finally { g.BOOKS = had; if (had === undefined) delete g.BOOKS; }
  });

  it('withinBook: a run past the end of its chapter or its book ends there', () => {
    const g = /** @type {any} */ (globalThis), had = g.BOOKS;
    const chapter = (/** @type {number} */ num, /** @type {number} */ last) => ({ num, sections: [{ verses: Array.from({ length: last }, (_, i) => ({ n: i + 1 })) }] });
    try {
      g.BOOKS = { acts: { chapters: [chapter(1, 26), chapter(2, 47)] } };
      const acts = { kind: 'ref-bible', bookId: 'acts', bookTitle: 'Acts' };
      expect(M.withinBook({ ...acts, chapter: 2, verseStart: 38, verseEnd: 99 })).toEqual({ ...acts, chapter: 2, verseStart: 38, verseEnd: 47 });
      expect(M.withinBook({ ...acts, chapter: 2, verseStart: 47, verseEnd: 50 }), 'its last verse alone').toEqual({ ...acts, chapter: 2, verseStart: 47 });
      expect(M.withinBook({ ...acts, chapter: 1, chapterEnd: 9 })).toEqual({ ...acts, chapter: 1, chapterEnd: 2 });
      expect(M.withinBook({ ...acts, chapter: 2, chapterEnd: 3 }), 'its last chapter alone').toEqual({ ...acts, chapter: 2 });
      expect(M.withinBook({ ...acts, chapter: 1, verseStart: 8, chapterEnd: 2, verseEnd: 60 })).toEqual({ ...acts, chapter: 1, verseStart: 8, chapterEnd: 2, verseEnd: 47 });
      for (const p of [{ ...acts, chapter: 2, verseStart: 38, verseEnd: 40 }, { ...acts, chapter: 2, verseStart: 50, verseEnd: 60 }, { ...acts, chapter: 7, chapterEnd: 9 }, { ...acts, chapter: 2 }, { kind: 'text' }, null]) expect(M.withinBook(p)).toBe(p);
      delete g.BOOKS;
      const far = { ...acts, chapter: 2, verseStart: 38, verseEnd: 99 };
      expect(M.withinBook(far), 'a Bible not loaded').toBe(far);
    } finally { g.BOOKS = had; if (had === undefined) delete g.BOOKS; }
  });

  it('matchCountLabel: the count itself, or a round floor when the engine cut it', () => {
    expect([M.matchCountLabel(1290), M.matchCountLabel(1290, true), M.matchCountLabel(437, true), M.matchCountLabel(40, true)]).toEqual(['1,290', '1,200+', '400+', '40+']);
  });
});

describe('the tabs of one search', () => {
  const verse = (/** @type {string} */ bookId, /** @type {number} */ v) => ({ doc: { kind: 'verse', corpus: 'scriptures', volumeId: 'bible', bookId, chapterNum: 15, verseNum: v } });
  const letter = (/** @type {string} */ volumeId, /** @type {string} */ kind) => ({ doc: { kind, corpus: 'volumes', volumeId, letterId: volumeId + kind } });

  it('hereTab: the place Search came from, by its name; none for a place that is neither a book nor a collection', () => {
    expect(M.hereTab({ kind: 'book', bookId: 'matthew-plain', label: 'Matthew' })).toMatchObject({ label: 'Matthew', short: 'Matthew', side: 'scriptures', vol: 'bible' });
    expect(M.hereTab({ kind: 'volume', volumeId: 'wtlb1', label: 'Words To Live By: Part One' })).toMatchObject({ short: 'Words To Live By', side: 'volumes', vol: 'wtlb1' });
    expect(M.hereTab(null)).toBeNull();
    expect(M.hereTab({ kind: 'book', bookId: 'john' })).toBeNull();
  });

  it('tabsOf: each text on its side and in the place he came from, a story in its place on both', () => {
    const story = { place: 1, terms: [], doc: { kind: 'passage', corpus: 'scriptures', bookId: 'luke', chapterNum: 15, verseNum: 11, verseEnd: 32 } };
    const all = [letter('v1', 'letter'), verse('luke', 4), verse('luke', 13), verse('john', 1)];
    const t = M.tabsOf(all, story, M.hereTab({ kind: 'book', bookId: 'luke', label: 'Luke' }));
    expect(t.volumes).toEqual([all[0]]);
    expect(t.scriptures.map((e) => e.doc.kind + ' ' + e.doc.verseNum)).toEqual(['verse 4', 'passage 11', 'verse 13', 'verse 1']);
    expect(t.here.map((e) => e.doc.kind + ' ' + e.doc.verseNum)).toEqual(['verse 4', 'passage 11', 'verse 13']);
    expect(M.tabsOf(all, story, M.hereTab({ kind: 'book', bookId: 'john', label: 'John' })).here).toEqual([all[3]]);
    expect(M.tabsOf(all, null, null).here).toEqual([]);
  });

  it('kindsOf: the kinds of text there are, in one order; none when there is no choice', () => {
    expect(M.kindsOf([letter('answers', 'answers'), letter('v1', 'letter'), letter('v2', 'letter')])).toEqual([{ id: 'letter', label: 'Letters', n: 2 }, { id: 'answers', label: 'Answers', n: 1 }]);
    expect(M.kindsOf([letter('v1', 'letter')])).toEqual([]);
  });

  it('editionAsked: the translation typed with a reference', () => {
    const ED = [['nkjv', 'NKJV', 'New King James Version — default'], ['kjv', 'KJV', 'King James Version 1769 — traditional'], ['ylt', 'YLT', "Young's Literal Translation 1898"], ['rvr', 'RVR1960', 'Reina-Valera 1960'], ['hnv', 'HNV', 'Hebrew Names Version'], ['orig', 'HEB/GK', '']].map(([id, label, desc]) => ({ id, label, desc }));
    for (const q of ['rev 22:12 kjv', 'Rev 22:12 (KJV)', 'psalm 23 king james', 'psalm 23 in the king james version', '1 john 3 16 kjv', 'the 23rd psalm, KJV']) expect(M.editionAsked(q, ED), q).toEqual({ id: 'kjv', name: 'KJV' });
    expect(M.editionAsked('john 3:16 new king james', ED)).toEqual({ id: 'nkjv', name: 'NKJV' });
    expect(M.editionAsked("john 3:16 young's literal", ED)).toEqual({ id: 'ylt', name: 'YLT' });
    for (const q of ['juan 3:16 rvr1960', 'juan 3:16 reina valera']) expect(M.editionAsked(q, ED), q).toEqual({ id: 'rvr', name: 'RVR1960' });
    expect(M.editionAsked('john 3 16 niv', ED)).toEqual({ name: 'NIV' });
    expect(M.editionAsked('john 3:16 hnv', ED.filter((o) => o.id !== 'hnv')), 'one taken out of the app').toEqual({ name: 'HNV' });
    for (const q of ['john 3:16 greek', '1 john 3 16 in greek', 'genesis 1:1-3 in the Hebrew']) expect(M.editionAsked(q, ED), q).toEqual({ id: 'orig', name: 'HEB/GK' });
    for (const q of ['john 3:16', '1 john 3', 'john 3:16 for god so loved', 'kjv', 'psalm 23 orig', 'acts 16 greek', '']) expect(M.editionAsked(q, ED), q).toBeNull();
  });

  it('shortPlace: a collection by its short name beside a suggestion', () => {
    expect([M.shortPlace('wtlb2', {}), M.shortPlace('v3', { v3: { label: 'Volume Three' } }), M.shortPlace('zz', {})]).toEqual(['Words To Live By', 'Volume Three', '']);
  });
});
