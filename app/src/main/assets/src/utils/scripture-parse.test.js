/* Q5.9 — scripture-parse edge cases (multi-strategy verse split).
   ─────────────────────────────────────────────────────────────────
   scripture-parse exports 8 helpers; the highest-value targets are
   the ones with branching strategy fallback chains where a silent
   off-by-one or strategy-priority bug shows up as "the verse markers
   render at the wrong positions" — visible to readers but not
   loud enough to bug-report.

   splitIntoVerses reads a value's EXPLICIT verse markers — no guessing:
     0. Explicit "N. text" markers (longest prefix matching verseNums)
     0b. Unicode superscript markers (²when ³if ⁴then)
     Fallback: single-element array (a marker-less multi-verse value; gated
       out of the data by validateFootnoteMarkers, so degraded-only). The
       old sentence-split + genealogy-comma heuristics were deleted.

   The silent-fail modes:
     - Strategy 0 partial prefix not respected → wrong split at the
       first off-prefix marker (e.g., 2-of-3 markers match, falls
       through to strategy 1 with garbage)
     - Strategy 0b super-prefix-absent assumption wrong → first verse's
       text gets prepended to verse 2's text
     - parseRefRange comma form drops the 'verses' array → genealogy
       verses render in contiguous ranges, hiding the actual sparse set
*/

import { describe, it, expect } from 'vitest';
import { firstVerseOfRef, parseRefRanges, echoVersesForRef, getNotesForVerse, getEchoesForVerse, parseRefRange, splitIntoVerses } from './scripture-parse.js';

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

