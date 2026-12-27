// @ts-nocheck — free-var globals stubbed per test (bundle-d module contract)

/* nav-index — the four exports the picker actually calls at pick time.
   ─────────────────────────────────────────────────────────────────────
   C2-D [D6]. nav-index.js sat at 36.6% lines with three of its seven
   exports tested; these are the other four, and they are the ones whose
   output gets WRITTEN DOWN. navItemToEndpoint / buildSourceEndpoint
   produce the objects LinkStore persists forever, so a wrong `key` shape
   is not a rendering glitch — it is a saved link that never resolves
   again. refToNavItem and contentDocToNavItem make what a tap in the search
   becomes (over the whole corpus: link-search.corpus.test.js).

   Stubs are the same free-global corpus shims the sibling suite uses. */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  refToNavItem, contentDocToNavItem, navItemOf, navItemPreview, navItemToEndpoint, buildSourceEndpoint,
} from './nav-index.js';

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

  it('a chapter named whole is linked at its first verse, which bears its one icon; else it is the chapter, to choose a verse in', () => {
    for (const [r, label] of /** @type {[any, string][]} */ ([[ref(), 'Genesis 1'], [ref({ chapterEnd: 2 }), 'Genesis 1-2'], [ref({ verseStart: 1, chapterEnd: 2, verseEnd: 1 }), 'Genesis 1:1-2:1']])) {
      expect(to(r, true)).toMatchObject({ verse: 1, label, key: 'bible:genesis:1:1', preview: 'In the beginning' });
      expect(to(r, true), label).not.toHaveProperty('verseEnd');
    }
    expect(to(ref()).verse).toBeFalsy();
  });

  it('a range that begins further down and goes on into the next chapter runs to the end of its own', () => {
    GENESIS.chapters[0].sections[0].verses.push({ n: 3, text: 'Let there be light' });
    expect(to(ref({ verseStart: 2, chapterEnd: 2, verseEnd: 1 }))).toMatchObject({ verse: 2, verseEnd: 3, label: 'Genesis 1:2-2:1' });
    GENESIS.chapters[0].sections[0].verses.pop();
  });

  it('a book is no one place', () => {
    expect(refToNavItem({ kind: 'ref-book', bookId: 'genesis', bookTitle: 'Genesis' })).toBeNull();
  });

  it('Matthew is the Bible’s, and the Study Bible’s from its own row', () => {
    const m = ref({ bookId: 'matthew', bookTitle: 'Matthew', chapter: 5, verseStart: 3 });
    expect(refToNavItem(m)).toMatchObject({ kind: 'bible-chapter', bookId: 'matthew-plain', verse: 3 });
    expect(refToNavItem({ ...m, study: true })).toMatchObject({ kind: 'study-chapter', screen: 'matthew-ch', category: 'Study Bible', verse: 3 });
  });

  it('a letter by its number is that letter of that Volume; one that is not there is nothing', () => {
    g.COLLECTIONS[0].searchVolId = 'v1';
    expect(refToNavItem({ kind: 'ref-letter', volumeId: 'v1', letterNum: 1, letterId: 'the-wide-path' })).toMatchObject({ kind: 'letter', letterId: 'the-wide-path', volKey: 'one' });
    expect(refToNavItem({ kind: 'ref-letter', volumeId: 'v1', letterNum: 99, letterId: '' })).toBeNull();
  });
});

describe('a passage found whole', () => {
  it('is its range of verses', () => {
    const it0 = contentDocToNavItem({ kind: 'passage', volumeId: 'bible', bookId: 'genesis', chapterNum: 1, verseNum: 1, verseEnd: 2, ref: 'Genesis 1:1-2' });
    expect(navItemToEndpoint(it0)).toMatchObject({ verse: 1, verseEnd: 2, label: 'Genesis 1:1-2', key: 'bible:genesis:1:1' });
  });
});

/* ── navItemPreview ───────────────────────────────────────────────── */

describe('navItemPreview — the row subtitle', () => {
  it('shows the verse text when the item names a verse', () => {
    expect(navItemPreview({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, verse: 2 }))
      .toBe('And the earth was without form');
  });

  // kept with the link: what its card quotes while the Bible has not been read into the page
  it('shows all of the words of a range', () => {
    expect(navItemPreview({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1, verse: 1, verseEnd: 2 }))
      .toBe('In the beginning And the earth was without form');
  });

  it('falls back to the first section heading for a whole chapter', () => {
    expect(navItemPreview({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1 }))
      .toBe('The Beginning');
  });

  it('returns empty rather than undefined when there is no heading', () => {
    expect(navItemPreview({ kind: 'bible-chapter', bookId: 'genesis', chapter: 2 })).toBe('');
  });

  it('reads a study chapter out of MATTHEW, not the Bible corpus', () => {
    expect(navItemPreview({ kind: 'study-chapter', bookId: 'matthew', chapter: 5, verse: 3 }))
      .toBe('Blessed are the poor in spirit');
    expect(navItemPreview({ kind: 'study-chapter', bookId: 'matthew', chapter: 5 }))
      .toBe('The Sermon on the Mount');
  });

  it('survives a corpus that has not loaded yet', () => {
    g._allBooks = () => ({});
    g._matthew = () => null;
    expect(navItemPreview({ kind: 'bible-chapter', bookId: 'genesis', chapter: 1 })).toBe('');
    expect(navItemPreview({ kind: 'study-chapter', bookId: 'matthew', chapter: 5 })).toBe('');
    expect(navItemPreview({ kind: 'letter', letterId: 'x' })).toBe('');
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

  /* 49 of the 72 study chapters begin with a heading, a picture or a prophecy. A key that named one of those had no icon at
     its end, or one on every paragraph of the first prophecy (29 in Section Eight of "More Than a Man"). */
  it('names a whole chapter by its first words where a heading, a picture or a prophecy stands first', () => {
    const chapter = (...blocks) => navItemToEndpoint({ kind: 'study-letter-chapter', studyId: 's', studyChapterId: 'c', label: 'C' }, () => ({ blocks })).key;
    expect(chapter({ type: 'study-image' }, { type: 'heading', text: 'The Lamb' }, para())).toBe('letter:c:2');
    const words = { blocks: [para(), para()] };
    expect(chapter({ type: 'prophecy-group', label: 'YahuShua Is the Lamb of God', ot: { label: 'Foretold', ...words }, nt: words })).toBe('letter:c:0:ot:0');
    expect(chapter({ type: 'prophecy-group', label: 'YahuShua Is the Lamb of God', intro: [para({ bid: 4 })], ot: words })).toBe('letter:c:0:intro:4');
  });

  it('gives no whole-entry target while the entry is not at hand (the picker loads it first)', () => {
    g.colLetterArr = () => [];
    expect(navItemToEndpoint({ kind: 'letter', letterId: 'the-wide-path', volKey: 'one', collection: 'Volume One', label: 'The Wide Path' })).toBeNull();
    expect(navItemToEndpoint({ kind: 'wtlb-entry', entryId: 'e1', label: 'L' })).toBeNull();
    expect(navItemToEndpoint({ kind: 'study-letter-chapter', studyId: 's', studyChapterId: 'c', label: 'C' })).toBeNull();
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

  it('gives a study chapter a :0 verse slot when no verse was picked', () => {
    expect(navItemToEndpoint({ kind: 'study-chapter', bookId: 'matthew', chapter: 5, label: 'Matthew 5' }).key)
      .toBe('study:matthew-5:0');
    expect(navItemToEndpoint({ kind: 'study-chapter', bookId: 'matthew', chapter: 5, verse: 3, label: 'Matthew 5:3' }).key)
      .toBe('study:matthew-5:3');
  });

  it('gives a non-Matthew study chapter the LETTER key shape (LetterView renders it)', () => {
    const ep = navItemToEndpoint({
      kind: 'study-letter-chapter', studyId: 'the-trinity', studyChapterId: 'trinity-ch1',
      collection: 'Bible Studies', label: 'Chapter 1',
    }, TOP0);
    expect(ep.type).toBe('study-letter');
    expect(ep.key).toBe('letter:trinity-ch1:0');
    expect(ep.letterId).toBe('trinity-ch1');
    expect(ep.screen).toBe('bible-study-chapter');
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

  it('splits the study key\'s fused "<book>-<chapter>" segment', () => {
    const ep = buildSourceEndpoint('study:matthew-5:3', null);
    expect(ep.bookId).toBe('matthew');
    expect(ep.chapter).toBe(5);
    expect(ep.verse).toBe(3);
    expect(ep.screen).toBe('matthew-ch');
    expect(ep.label).toBe('study:matthew-5:3');   // falls back to the key, not to ''
  });

  // several verses chosen in the text: the shape VersePickerScreen keeps for a chosen range, so every verse is marked on arrival
  it('keeps the last verse of a key that covers several', () => {
    expect(buildSourceEndpoint('bible:john:3:16-18', 'John 3:16-18')).toMatchObject({ key: 'bible:john:3:16-18', chapter: 3, verse: 16, verseEnd: 18 });
    expect(buildSourceEndpoint('study:matthew-5:3-5', 'Matthew 5:3-5')).toMatchObject({ chapter: 5, verse: 3, verseEnd: 5 });
    expect('verseEnd' in buildSourceEndpoint('study:matthew-5:12-s0', null)).toBe(false);   // a study note, not a range
  });

  it('reads a study verse of 0 as "no verse", not verse zero', () => {
    expect(buildSourceEndpoint('study:matthew-5:0', null).verse).toBeNull();
  });

  it('spreads the excerpt only when a selection was actually made', () => {
    g.findEntryContext = () => ({ kind: 'letter', screen: 'vot-one-letter', collection: 'Volume One', title: 'The Wide Path' });
    const withSel = buildSourceEndpoint('letter:the-wide-path:0', null, 10, 24, 'a quoted phrase');
    expect(withSel).toMatchObject({ start: 10, end: 24, text: 'a quoted phrase' });
    const without = buildSourceEndpoint('letter:the-wide-path:0', null);
    expect('start' in without).toBe(false);

    // Every branch spreads the excerpt the same way (annotation-selection-3):
    // bible and study used to skip it, so Link on a Bible/Study-verse
    // selection persisted a source endpoint with no start/end/text at all.
    const bibleSel = buildSourceEndpoint('bible:john:3:16', 'John 3:16', 10, 24, 'a quoted phrase');
    expect(bibleSel).toMatchObject({ start: 10, end: 24, text: 'a quoted phrase' });
    const studySel = buildSourceEndpoint('study:matthew-5:3', 'Matthew 5:3', 10, 24, 'a quoted phrase');
    expect(studySel).toMatchObject({ start: 10, end: 24, text: 'a quoted phrase' });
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

  it('a source endpoint maps its collection back to the volKey', () => {
    g.findEntryContext = (id, hint) => (hint === 'letter'
      ? { kind: 'letter', screen: 'vot-one-letter', collection: 'Volume One', title: 'The Wide Path' } : null);
    expect(buildSourceEndpoint('letter:the-wide-path:3', null)).toMatchObject({ type: 'letter', letterId: 'the-wide-path', volKey: 'one' });
    // a collection the registry does not know carries no volKey rather than a wrong one
    g.findEntryContext = () => ({ kind: 'letter', screen: 's', collection: 'Nowhere', title: 'T' });
    expect(buildSourceEndpoint('letter:x:0', null).volKey).toBeUndefined();
  });
});
