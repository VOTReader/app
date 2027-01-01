// @ts-nocheck
/* A reference finds its words, and an id its page: the verse engine and the registry of collections, on a small Bible and on the
collections as shipped. */
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import { parseRefStr, splitCompoundRef, findBook, resolveVerseText, findEntryContext, lookupVersesFromBooks, COLLECTIONS, READING_CHAIN } from './scripture-resolution.js';
import { loadGlobals } from '../../../../../../tools/gen-reading-index.mjs';

describe('on a small Bible', () => {
  const BOOKS = {
    john: {
      id: 'john', title: 'John', chapters: [
        { num: 3, sections: [{ heading: 'New Birth', verses: [
          { n: 16, text: 'For God so loved the world' },
          { n: 17, text: 'For God did not send His Son to condemn' },
          { n: 18, text: 'He who believes is not condemned' },
        ] }] },
      ],
    },
    genesis: {
      id: 'genesis', title: 'Genesis', chapters: [
        { num: 1, sections: [{ heading: '', verses: [{ n: 1, text: 'In the beginning' }] }] },
      ],
    },
    '1corinthians': {
      id: '1corinthians', title: '1 Corinthians', chapters: [
        { num: 13, sections: [{ heading: 'Love', verses: [
          { n: 4, text: 'Love suffers long' }, { n: 5, text: 'does not behave rudely' },
          { n: 6, text: 'does not rejoice in iniquity' }, { n: 7, text: 'bears all things' },
        ] }] },
      ],
    },
    psalms: {
      id: 'psalms', title: 'Psalms', chapters: [
        { num: 23, sections: [{ heading: '', verses: [{ n: 1, text: 'The Lord is my shepherd' }] }] },
      ],
    },
    // Judges BEFORE Jude on purpose: a single-pass startsWith scan would mis-resolve
    // "Jude" to "Judges" ('judges'.startsWith('jude')); the U12 two-pass fix must
    // prefer the exact "Jude" regardless of iteration order.
    judges: { id: 'judges', title: 'Judges', chapters: [{ num: 1, sections: [{ heading: '', verses: [{ n: 1, text: 'After the death of Joshua' }] }] }] },
    jude: { id: 'jude', title: 'Jude', chapters: [{ num: 1, sections: [{ heading: '', verses: [{ n: 3, text: 'contend earnestly for the faith' }] }] }] },
  };

  const MATTHEW = {
    chapters: [
      { num: 5, title: 'The Sermon on the Mount', verses: [
        { n: 3, text: 'Blessed are the poor in spirit' },
      ] },
    ],
  };

  beforeEach(() => {
    window.__ALL_BOOKS = BOOKS;
    window.MATTHEW = MATTHEW;
  });
  afterEach(() => {
    delete window.__ALL_BOOKS;
    delete window.MATTHEW;
    delete window.BIBLE_KJV;
    delete window.LETTERS_V1;
    delete window.LETTERS_V1_PREFACE;
    delete globalThis.BIBLE_STUDIES;
  });

  /* ── parseRefStr ──────────────────────────────────────────────── */
  describe('parseRefStr', () => {
    it('parses a verse range + a translation tag', () => {
      expect(parseRefStr('1 Cor 13:4-7 (NKJV)')).toEqual({ rawBook: '1 Cor', chapter: 13, verse: 4, verseEnd: 7, tag: 'NKJV' });
    });
    it('normalizes en/em-dash ranges to a parsed range — U12', () => {
      expect(parseRefStr('John 3:16–18')).toMatchObject({ verse: 16, verseEnd: 18 }); // en-dash
      expect(parseRefStr('John 3:16—18')).toMatchObject({ verse: 16, verseEnd: 18 }); // em-dash
    });
    // SC4 — user-typed-ref tolerances.
    it('strips abbreviation periods — SC4', () => {
      expect(parseRefStr('Rev. 22:13')).toEqual({ rawBook: 'Rev', chapter: 22, verse: 13, verseEnd: null, tag: null });
      expect(parseRefStr('1 Cor. 13:4')).toMatchObject({ rawBook: '1 Cor', chapter: 13, verse: 4 });
    });
    it('tolerates a trailing verse letter — SC4', () => {
      expect(parseRefStr('John 3:16a')).toMatchObject({ verse: 16, verseEnd: null });
      expect(parseRefStr('John 3:16b-18a')).toMatchObject({ verse: 16, verseEnd: 18 });
    });
  });

  /* ── splitCompoundRef ─────────────────────────────────────────────
     THE shared decomposer: every surface that makes a compound ref tappable
     per-passage goes through it, so "each part individually" behaves the same
     on a sheet, in a journal chip, and on a footnote list. parseRefStr stays
     untouched (its single-object return is pinned four times over). */
  describe('splitCompoundRef', () => {
    const refs = (s) => splitCompoundRef(s).map(p => p.ref);

    it('a comma tail that names its own chapter keeps the book, not the chapter', () => {
      // Live in matthew.js: "Deuteronomy 5:16; Exodus 20:12, 21:17" — the tail is
      // Exodus TWENTY-ONE:17, not verse 21 of chapter 20.
      expect(refs('Deuteronomy 5:16; Exodus 20:12, 21:17'))
        .toEqual(['Deuteronomy 5:16', 'Exodus 20:12', 'Exodus 21:17']);
    });
    it('covers every compound cite shape shipping in matthew.js', () => {
      expect(refs('John 13:33; 14:19; 16:5, 28'))
        .toEqual(['John 13:33', 'John 14:19', 'John 16:5', 'John 16:28']);
      expect(refs('Genesis 39:1-6, 21-23; 41:37-45'))
        .toEqual(['Genesis 39:1-6', 'Genesis 39:21-23', 'Genesis 41:37-45']);
      expect(refs('Matthew 1:1, 6; Luke 3:31')).toEqual(['Matthew 1:1', 'Matthew 1:6', 'Luke 3:31']);
      expect(refs('2 Kings 2:11; Jude 1:9; Revelation 11:3-7'))
        .toEqual(['2 Kings 2:11', 'Jude 1:9', 'Revelation 11:3-7']);
      expect(refs('Psalm 65:7; 89:9; 107:29')).toEqual(['Psalm 65:7', 'Psalm 89:9', 'Psalm 107:29']);
    });
    it('a comma tail that spells out its OWN book gets its own part', () => {
      /* The owner's report: "if 3 different passages from revelation fall under
         one footnote ref, there must be a tap-through link for each one." A
         corpus audit found 35 of 66 compound refs lossy this way — 56 passages
         with no tap target at all — because the comma-tail branch only handled
         BOOKLESS numeric tails. Every string below ships today. */
      expect(refs('Matthew 22:32, Mark 12:27')).toEqual(['Matthew 22:32', 'Mark 12:27']);
      expect(refs('Revelation 12:17, Revelation 14:12')).toEqual(['Revelation 12:17', 'Revelation 14:12']);
      expect(refs('1 John 2:4, Revelation 12:17, Revelation 14:12'))
        .toEqual(['1 John 2:4', 'Revelation 12:17', 'Revelation 14:12']);
      expect(refs('Revelation 1:4, Revelation 1:8, Revelation 11:17'))
        .toEqual(['Revelation 1:4', 'Revelation 1:8', 'Revelation 11:17']);
      expect(refs('Deuteronomy 4:2, Deuteronomy 12:32, Proverbs 30:6, Revelation 22:18'))
        .toEqual(['Deuteronomy 4:2', 'Deuteronomy 12:32', 'Proverbs 30:6', 'Revelation 22:18']);
      expect(refs('2 Peter 2:6, Jude 1:7')).toEqual(['2 Peter 2:6', 'Jude 1:7']);
      expect(refs('Isaiah 42:16, Isaiah 45:2 (NKJV)')).toEqual(['Isaiah 42:16', 'Isaiah 45:2']);
    });
    it('prose that merely contains commas still yields NO parts', () => {
      /* parseRefStr's loose book-prefix fallback will happily read "through the
         144" (out of "…the 144,000…") as a reference, so a lettered tail must
         carry an explicit chapter:verse before it is parsed standalone. This
         exact string ships in matthew.js. */
      expect(refs('These verses have a two-fold fulfillment: First through John the Baptist (Matthew 11:14); then in the Day of The Lord, through the 144,000 (The Volumes of Truth, Volume Three, “The Last Trump”)')).toEqual([]);
      expect(refs('Isaiah 12:2, and later that day')).toEqual(['Isaiah 12:2']);
    });
    it('verses alone after a semicolon are of the chapter before it (More Than a Man: every passage of the reference opens)', () => {
      expect(refs('Mark 14:12-16; 22-26')).toEqual(['Mark 14:12-16', 'Mark 14:22-26']);
      expect(refs('John 11:1-5; 17-27; 32-44')).toEqual(['John 11:1-5', 'John 11:17-27', 'John 11:32-44']);
      expect(refs('Exodus 20:12, 21:17, 19')).toEqual(['Exodus 20:12', 'Exodus 21:17', 'Exodus 21:19']);
      expect(refs('Isaiah 53; 54')).toEqual(['Isaiah 53', 'Isaiah 54']);
      // one number alone there is a chapter, as people write it
      expect(refs('Psalm 22:1; 23')).toEqual(['Psalm 22:1', 'Psalm 23']);
      expect(refs('Isaiah 53; 54-55')).toEqual(refs('Isaiah 53').concat(refs('Isaiah 54-55')));
    });
    it('a cross-chapter span emits ONE part navigating to the start', () => {
      // parseRefStr returns null for this shape outright. No such ref ships
      // today — robustness, so the tap opens the passage rather than dying.
      expect(splitCompoundRef('Revelation 21:1-22:5')).toMatchObject([
        { ref: 'Revelation 21:1', parsed: { chapter: 21, verse: 1, verseEnd: null } },
      ]);
      // as More Than a Man prints it (r10)
      expect(refs('Matthew 16:28-17:1-3')).toEqual(['Matthew 16:28']);
    });
    it('numbered and Roman-numeral books survive the split', () => {
      expect(refs('1 John 4:4')).toEqual(['1 John 4:4']);
      expect(refs('1 Corinthians 16:13; 2 Timothy 1:7')).toEqual(['1 Corinthians 16:13', '2 Timothy 1:7']);
      expect(refs('I Corinthians 16:13; II Timothy 1:7')).toEqual(['I Corinthians 16:13', 'II Timothy 1:7']);
    });
    it('drops ONLY the junk segments — the rest of the compound still works', () => {
      expect(refs('see the gloss; Isaiah 12:2')).toEqual(['Isaiah 12:2']);
      expect(refs('Isaiah 12:2; ; John 3:16')).toEqual(['Isaiah 12:2', 'John 3:16']);
      expect(refs('Isaiah 12:2, and later')).toEqual(['Isaiah 12:2']);
    });
  });

  /* ── findBook ─────────────────────────────────────────────────── */
  describe('findBook', () => {
    it('prefers an EXACT title over a prefix collision (Jude, not Judges) — U12', () => {
      expect(findBook('Jude')).toBe('jude');     // exact beats 'judges'.startsWith('jude')
      expect(findBook('Judges')).toBe('judges');
    });
    it('resolves the Spanish (RVR1960) names, accents or not — es1', () => {
      expect(findBook('Juan')).toBe('john');
      expect(findBook('Salmos')).toBe('psalms');
      expect(findBook('Génesis')).toBe('genesis');
      expect(findBook('1 Corintios')).toBe('1corinthians');
      expect(findBook('Jueces')).toBe('judges');
      expect(findBook('Judas')).toBe('jude');    // the letter, not Judges by prefix
    });
    // SC2 — Roman-numeral ordinals.
    it('normalizes Roman-numeral ordinals — SC2', () => {
      expect(findBook('I Corinthians')).toBe('1corinthians'); // "I " → "1 "
      expect(findBook('I Cor')).toBe('1corinthians');         // roman + abbreviation
    });
    // SC3 — standard abbreviations resolve to the conventional book before the
    // loose prefix fallback can grab a same-prefix neighbour.
    it('resolves standard abbreviations (SC3) — Jud→Jude not Judges', () => {
      expect(findBook('Jud')).toBe('jude');
      expect(findBook('Judg')).toBe('judges');
    });
    it('resolves other standard abbreviations (SC3)', () => {
      expect(findBook('Ps')).toBe('psalms');
      expect(findBook('Gen')).toBe('genesis');
      expect(findBook('1 Cor')).toBe('1corinthians');
    });
  });

  /* ── lookupVersesFromBooks ────────────────────────────────────── */
  describe('lookupVersesFromBooks', () => {
    it('joins a verse range with "N. " markers', () => {
      expect(lookupVersesFromBooks('John 3:16-18')).toBe(
        '16. For God so loved the world 17. For God did not send His Son to condemn 18. He who believes is not condemned'
      );
    });
    it('reads a tagged Matthew ref from the edition\'s plain Matthew ("Matthew 13:15 (KJV)" ships 6 times)', () => {
      window.__ALL_BOOKS = { matthew: { id: 'matthew', title: 'Matthew', chapters: [{ num: 13, sections: [{ verses: [{ n: 15, text: 'NKJV 13:15' }] }] }] }, ...BOOKS };
      window.BIBLE_KJV = { 'matthew-plain': { 13: [{ n: 15, text: 'KJV 13:15' }] } };
      expect(lookupVersesFromBooks('Matthew 13:15 (KJV)')).toBe('KJV 13:15');
    });
    it('a verse the tagged edition has not is no words, never the NKJV\u2019s under its name', () => {
      window.BIBLE_KJV = { john: { 3: [{ n: 15, text: 'kjv 15' }] } };
      expect(lookupVersesFromBooks('John 3:16 (KJV)')).toBeNull();
      expect(lookupVersesFromBooks('Romans 5:8 (KJV)')).toBeNull();
      expect(lookupVersesFromBooks('John 3:15-16 (KJV)')).toBe('kjv 15');
    });
    it('falls back to NKJV when the tagged translation is not loaded', () => {
      expect(lookupVersesFromBooks('John 3:16 (KJV)')).toBe('For God so loved the world');
    });
    it("Matthew is the NKJV's, though the study's own Matthew has loaded beside it", () => {
      const of = (/** @type {string} */ id, /** @type {string} */ text) => ({ id, title: 'Matthew', chapters: [{ num: 3, sections: [{ verses: [{ n: 13, text }] }] }] });
      window.__ALL_BOOKS = { ...BOOKS, matthew: of('matthew', 'Then YahuShua came from Galilee'), 'matthew-plain': of('matthew-plain', 'Then Jesus came from Galilee') };
      expect(lookupVersesFromBooks('Matthew 3:13')).toBe('Then Jesus came from Galilee');
      window.__ALL_BOOKS = { ...BOOKS, matthew: of('matthew', 'Then YahuShua came from Galilee') };
      expect(lookupVersesFromBooks('Matthew 3:13')).toBe('Then YahuShua came from Galilee');
    });
    it('a chapter-only ref returns the WHOLE chapter, verse-numbered (the bare-ref footnote path)', () => {
      expect(lookupVersesFromBooks('John 3')).toBe(
        '16. For God so loved the world 17. For God did not send His Son to condemn 18. He who believes is not condemned'
      );
      // degenerate single-verse chapter renders bare text (no marker needed)
      expect(lookupVersesFromBooks('Genesis 1')).toBe('In the beginning');
    });
    it('SCRIP-3: resolves a compound ref part-by-part, through the SHARED splitter', () => {
      expect(lookupVersesFromBooks('Genesis 1:1; Psalms 23:1')).toBe('In the beginning The Lord is my shepherd');
      // a single ref is unchanged
      expect(lookupVersesFromBooks('John 3:16')).toBe('For God so loved the world');
      /* COMMA compounds now resolve part-by-part too (2026-08-04). This used to
         assert 'Love suffers long' — verse 5's text was simply invisible,
         because a comma list fell through to parseRefStr, which reads the head
         and drops the tail. Decomposition now goes through splitCompoundRef,
         the same splitter the tap targets use, so the buttons and the verse
         text can no longer disagree about what a reference contains. */
      expect(lookupVersesFromBooks('1 Corinthians 13:4,5')).toBe('Love suffers long does not behave rudely');
      // …and the shape the owner reported: a comma tail naming its own book.
      expect(lookupVersesFromBooks('Genesis 1:1, Psalms 23:1')).toBe('In the beginning The Lord is my shepherd');
    });
  });

  /* ── resolveVerseText ─────────────────────────────────────────── */
  describe('resolveVerseText', () => {
    // The card of a link to "John 3:16-18" quoted verse 16 alone under that name.
    it('gives every verse of a range, no more', () => {
      expect(resolveVerseText({ type: 'bible', bookId: 'john', chapter: 3, verse: 16, verseEnd: 17 })).toBe('For God so loved the world For God did not send His Son to condemn');
    });
    it('falls back to preview when the bible verse is missing', () => {
      expect(resolveVerseText({ type: 'bible', bookId: 'john', chapter: 3, verse: 99, preview: 'PV' })).toBe('PV');
      expect(resolveVerseText({ type: 'bible', bookId: 'john', chapter: 3, verse: 98, verseEnd: 99, preview: 'PV' })).toBe('PV');
      expect(resolveVerseText({ type: 'bible', bookId: 'nope', preview: 'PV' })).toBe('PV');
    });
    it('reads a study endpoint verse from MATTHEW', () => {
      expect(resolveVerseText({ type: 'study', chapter: 5, verse: 3 })).toBe('Blessed are the poor in spirit');
    });
  });

  /* ── findEntryContext ─────────────────────────────────────────── */
  describe('findEntryContext', () => {
    beforeEach(() => {
      window.LETTERS_V1 = [{ id: 'wide-path', title: 'The Wide Path' }];
      window.LETTERS_V1_PREFACE = { id: 'warning', title: 'A Word of Warning' };
    });

    it('resolves a letter id to its collection context', () => {
      const ctx = findEntryContext('wide-path');
      expect(ctx).toMatchObject({ kind: 'letter', screen: 'vot-one-letter', collection: 'Volume One', title: 'The Wide Path' });
    });
    it('resolves a bible-study chapter id to a study-letter context', () => {
      globalThis.BIBLE_STUDIES = [{ slug: 's1', title: 'Study One', chapters: [{ id: 'ch1', title: 'Chapter One' }] }];
      const ctx = findEntryContext('xyz-not-a-letter');
      expect(ctx).toBeNull(); // not a letter...
      const studyCtx = findEntryContext('ch1');
      expect(studyCtx).toMatchObject({ kind: 'study-letter', screen: 'bible-study-chapter', studyId: 's1', studyChapterId: 'ch1' });
    });
    describe('a wtlb: key on a Blessed or Holy Days entry (v05-03)', () => {
      // WtlbEntryView paints The Blessed and Holy Days' paragraph entries too, and
      // keys every one wtlb:<id>:<n>. With the wtlb hint only WTLB One / Two /
      // Answers were searched: each such highlight, note and bookmark in the
      // Library was labelled with its slug and opened nothing, retry or not.
      beforeEach(() => {
        window.THE_BLESSED = [{ id: 'blessed-are-those-who-mourn', title: 'Blessed Are Those Who Mourn', paragraphs: [] }];
        window.HOLY_DAYS = [{ id: 'the-passover', title: 'The Passover', paragraphs: [] }];
        window.WTLB_ONE = [{ id: 'matters-of-the-heart', title: 'Matters of the Heart', paragraphs: [] }];
      });
      afterEach(() => { delete window.THE_BLESSED; delete window.HOLY_DAYS; delete window.WTLB_ONE; });

      it('finds a Blessed entry and routes to The Blessed', () => {
        expect(findEntryContext('blessed-are-those-who-mourn', 'wtlb'))
          .toMatchObject({ kind: 'blessed', screen: 'blessed-entry', title: 'Blessed Are Those Who Mourn' });
      });
      it('finds a Holy Days paragraph entry and routes to Holy Days', () => {
        expect(findEntryContext('the-passover', 'wtlb')).toMatchObject({ kind: 'holy-days', screen: 'holy-days-entry', title: 'The Passover' });
      });
    });
    describe('an Answers topic before its lazy corpus has landed', () => {
      // A saved note / bookmark / link on a topic, in a fresh session: the
      // always-loaded title index names it and routes it; entry stays null.
      beforeEach(() => { window.__answersTitles = { 'regarding-pride': 'Regarding Pride' }; delete window.ANSWERS; });
      afterEach(() => { delete window.__answersTitles; });
      it('labels and routes it from the title index (no hint, or the wtlb hint its hl-keys carry)', () => {
        const want = { kind: 'wtlb', screen: 'answers-entry', collection: 'Answers Only God Can Give', title: 'Regarding Pride', id: 'regarding-pride', entry: null };
        expect(findEntryContext('regarding-pride')).toEqual(want);
        expect(findEntryContext('regarding-pride', 'wtlb')).toEqual(want);
      });
      it('the loaded corpus wins: the real entry comes back once it has landed', () => {
        window.ANSWERS = [{ id: 'regarding-pride', title: 'Regarding Pride', paragraphs: [] }];
        expect(findEntryContext('regarding-pride', 'wtlb').entry).toBe(window.ANSWERS[0]);
        delete window.ANSWERS;
      });
    });
  });
});

describe('the registry as shipped', () => {
  const NAMES = COLLECTIONS.flatMap((c) => [c.globalName, c.prefaceGlobal]).filter(Boolean);
  /** @type {Record<string, any>} */
  let corpus = {};
  beforeAll(() => { corpus = loadGlobals(NAMES); Object.assign(globalThis, corpus); });
  afterAll(() => { for (const k of Object.keys(corpus)) delete (/** @type {any} */ (globalThis))[k]; });

  describe('the registry', () => {
    it('lists the collections as the site leads from one to the next', () => {
      expect(READING_CHAIN).toEqual(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'rebuke', 'wtlb1', 'wtlb2', 'blessed', 'flock', 'timothy', 'holydays']);
    });

    it('finds an id two collections share in the one that always had it', () => {
      /** @type {Map<string, any[]>} */
      const held = new Map();
      for (const c of COLLECTIONS) {
        const pre = c.prefaceGlobal && corpus[c.prefaceGlobal];
        for (const e of [...(pre ? [pre] : []), ...(corpus[c.globalName] || [])]) held.set(e.id, [...(held.get(e.id) || []), c]);
      }
      const shared = [...held].filter(([, cols]) => cols.length > 1);
      // two letter collections never share an id: their order in the registry decides nothing
      for (const [id, cols] of shared) expect(cols.filter((c) => c.kind === 'letter').length, id).toBeLessThan(2);
      const found = Object.fromEntries(shared.map(([id]) => [id, /** @type {any} */ (findEntryContext(id, undefined)).screen]));
      expect(found).toMatchObject({ 'devotion': 'vot-flock-letter', 'the-fear-of-the-lord': 'vot-flock-letter', 'ears-to-hear': 'vot-flock-letter' });
      for (const [id, cols] of shared) {
        const first = cols.find((c) => c.kind === 'letter') || cols[0];
        expect(found[id], id).toBe(first.letterScreen);
      }
    });
  });
});
