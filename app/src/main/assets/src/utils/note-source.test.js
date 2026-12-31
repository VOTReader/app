/* note-source — hlKey → human label + nav endpoint (2026-07-30).
   ────────────────────────────────────────────────────────────────
   The Notes index renders every note through noteSourceLabel and navigates
   through noteSourceNav, so a silent break here shows up as mislabeled or
   dead notes rather than a crash — exactly the kind of rot a test catches
   and a smoke walk does not.

   The module reads findEntryContext / JournalStore /
   JournalHelpers as bare globals (typeof-guarded), the way the bundle IIFE
   provides them. Each test opts into the globals it needs so the
   fallback paths stay exercised too.

   Key shapes, which the label/nav split hinges on:
     bible:<bookId>:<chapter>:<verse>   — 4 parts
     study:<bookId>-<chapter>:<verse>   — 3 parts, chapter FUSED into p[1]
     letter|wtlb|blessed|holy-days:<id>:<blockIdx>
     journal:<entryId>:<blockIdx>
*/

import { describe, it, expect, afterEach } from 'vitest';
import { _bookTitle } from './bookmark-source.js';
import { _verseRangeLabel, markSourceLabel, noteSourceLabel, noteSourceNav, noteSourceSegments } from './note-source.js';

const g = /** @type {any} */ (globalThis);

afterEach(() => {
  delete g.findEntryContext;
  delete g.JournalStore;
  delete g.JournalHelpers;
});

describe('_verseRangeLabel — contiguous runs collapse', () => {
  it('collapses a run and keeps the stragglers ([1,2,3,5] -> "1-3, 5")', () => {
    expect(_verseRangeLabel([1, 2, 3, 5])).toBe('1-3, 5');
  });

  it('sorts numerically and dedups before collapsing', () => {
    // Out of order with a repeat — a string sort would give "1, 10-11, 2".
    expect(_verseRangeLabel([11, 2, 10, 2, 1])).toBe('1-2, 10-11');
  });

  it('a single verse is bare, not a range', () => {
    expect(_verseRangeLabel([7])).toBe('7');
  });

  it('empty in, empty out', () => {
    expect(_verseRangeLabel([])).toBe('');
  });

  it('fully contiguous collapses to one range', () => {
    expect(_verseRangeLabel([4, 5, 6, 7])).toBe('4-7');
  });
});

describe('_bookTitle', () => {
  /* The app opened on Notes said "Matthew Plain 5:3" and "1corinthians 13:4" until a page of the Bible was read (12-24). */
  it('names every book before the Bible is in', () => {
    expect(['matthew-plain', '1corinthians', 'songofsolomon', '3john', 'philemon'].map(_bookTitle)).toEqual(['Matthew', '1 Corinthians', 'Song of Solomon', '3 John', 'Philemon']);
    expect(noteSourceLabel({ keys: ['bible:matthew-plain:5:3', 'bible:matthew-plain:5:4'] })).toBe('Matthew 5:3-4');
  });

  it('an id that is no book of the Bible is title-cased, each hyphen segment', () => {
    expect(['matthew', '1-corinthians'].map(_bookTitle)).toEqual(['Matthew', '1 Corinthians']);
  });
});

describe('noteSourceLabel', () => {
  it('a bible note labels book + chapter + collapsed verses', () => {
    const note = { keys: ['bible:genesis:1:1', 'bible:genesis:1:2', 'bible:genesis:1:3', 'bible:genesis:1:5'] };
    expect(noteSourceLabel(note)).toBe('Genesis 1:1-3, 5');
  });

  it('a note spanning two chapters joins the segments with " · "', () => {
    const note = { keys: ['bible:john:3:16', 'bible:john:4:1', 'bible:john:4:2'] };
    expect(noteSourceLabel(note)).toBe('John 3:16 · John 4:1-2');
  });

  it('a study key carries its chapter FUSED into the id and still labels correctly', () => {
    const note = { keys: ['study:matthew-22:37', 'study:matthew-22:38'] };
    expect(noteSourceLabel(note)).toBe('Matthew 22:37-38 (Study Bible)');
  });

  it('verse 0 is dropped from the range (filter(Boolean)) — a whole-chapter key labels bare', () => {
    // A key with no verse parses to 0 and is filtered out; the label is the
    // bare chapter, with no ":0" and no dangling colon (sweep v087).
    expect(noteSourceLabel({ keys: ['bible:psalms:23:'] })).toBe('Psalm 23');
  });

  it('a study chapter-panel key ("panel-s0") labels the bare chapter, no dangling colon (sweep v087)', () => {
    // parseInt('panel-s0') is NaN, which filter(Boolean) drops — the row read
    // "Matthew 22:" before.
    expect(noteSourceLabel({ keys: ['study:matthew-22:panel-s0'] })).toBe('Matthew 22 (Study Bible)');
    // A panel key alongside a verse key still labels the verse.
    expect(noteSourceLabel({ keys: ['study:matthew-22:panel-s0', 'study:matthew-22:37'] })).toBe('Matthew 22:37 (Study Bible)');
  });

  it('a letter note resolves its title through findEntryContext', () => {
    g.findEntryContext = (id, kind) => (id === 'the-wide-path' && kind === 'letter' ? { title: 'The Wide Path' } : null);
    expect(noteSourceLabel({ keys: ['letter:the-wide-path:2'] })).toBe('The Wide Path');
  });

  it('a letter note says its id in words when the letter is not in the app', () => {
    g.findEntryContext = () => null;
    expect(noteSourceLabel({ keys: ['letter:unknown-letter:0'] })).toBe('Unknown Letter');
  });

  it('wtlb / blessed / holy-days route through the same title path', () => {
    g.findEntryContext = (id) => ({ title: 'Matters of the Heart:' + id });
    expect(noteSourceLabel({ keys: ['wtlb:matters:1'] })).toBe('Matters of the Heart:matters');
    expect(noteSourceLabel({ keys: ['blessed:b1:0'] })).toBe('Matters of the Heart:b1');
    expect(noteSourceLabel({ keys: ['holy-days:hd1:0'] })).toBe('Matters of the Heart:hd1');
  });

  it('a journal note prefixes "Journal · " and uses the display title', () => {
    g.JournalStore = { get: (id) => (id === 'e1' ? { id: 'e1', title: 'Morning' } : null) };
    g.JournalHelpers = { entryDisplayTitle: (e) => e.title };
    expect(noteSourceLabel({ keys: ['journal:e1:0'] })).toBe('Journal · Morning');
  });

  it('a journal note whose entry is gone degrades to "Journal Entry"', () => {
    g.JournalStore = { get: () => null };
    expect(noteSourceLabel({ keys: ['journal:deleted:0'] })).toBe('Journal Entry');
  });

  it('an untitled journal entry shows "Untitled", not empty', () => {
    g.JournalStore = { get: () => ({ id: 'e2', title: '' }) };
    g.JournalHelpers = { entryDisplayTitle: () => '' };
    expect(noteSourceLabel({ keys: ['journal:e2:0'] })).toBe('Journal · Untitled');
  });

  it('no keys -> "Note"; an unknown kind falls through to the raw first key', () => {
    expect(noteSourceLabel({})).toBe('Note');
    expect(noteSourceLabel({ keys: [] })).toBe('Note');
    expect(noteSourceLabel({ keys: ['garden:img-7:0'] })).toBe('garden:img-7:0');
  });
});

describe('markSourceLabel', () => {
  it('a highlight from a verse through its study note into the next names both verses', () => {
    expect(markSourceLabel(['study:matthew-5:22', 'study:matthew-5:22-s0', 'study:matthew-5:23'])).toBe('Matthew 5:22-23 (Study Bible)');
  });

  it('one over study notes alone goes by the first note', () => {
    expect(markSourceLabel(['study:matthew-11:panel-s4', 'study:matthew-11:panel-s5'])).toBe('Matthew 11 (study notes)');
    expect(markSourceLabel(['study:matthew-5:12-s0', 'study:matthew-5:12-s1'])).toBe('Matthew 5:12 (study note)');
  });
});

describe('noteSourceNav', () => {
  it('a bible key becomes a numeric bible endpoint', () => {
    expect(noteSourceNav({ keys: ['bible:genesis:1:5'] })).toEqual({
      type: 'bible', key: 'bible:genesis:1:5', bookId: 'genesis', chapter: 1, verse: 5,
    });
  });

  it('a study key splits the fused book-chapter back apart', () => {
    expect(noteSourceNav({ keys: ['study:matthew-22:37'] })).toEqual({
      type: 'study', key: 'study:matthew-22:37', bookId: 'matthew', chapter: 22, verse: 37,
    });
  });

  it('a letter key carries the resolved screen from findEntryContext', () => {
    g.findEntryContext = () => ({ screen: 'volume-one-letter' });
    expect(noteSourceNav({ keys: ['letter:the-wide-path:2'] })).toEqual({
      type: 'letter', key: 'letter:the-wide-path:2',
      letterId: 'the-wide-path', entryId: 'the-wide-path', screen: 'volume-one-letter',
    });
  });

  it('screen is null when no findEntryContext global is present (nav still resolves)', () => {
    expect(noteSourceNav({ keys: ['wtlb:matters:1'] })).toEqual({
      type: 'wtlb', key: 'wtlb:matters:1', letterId: 'matters', entryId: 'matters', screen: null,
    });
  });

  it('a journal key always targets the viewer screen', () => {
    expect(noteSourceNav({ keys: ['journal:e1:3'] })).toEqual({
      type: 'journal', key: 'journal:e1:3', entryId: 'e1', screen: 'journal-viewer',
    });
  });

  it('returns null for no keys, an unknown kind, and a malformed study key', () => {
    expect(noteSourceNav({})).toBeNull();
    expect(noteSourceNav({ keys: [] })).toBeNull();
    expect(noteSourceNav({ keys: ['garden:img-7:0'] })).toBeNull();
    // 'study:matthew:37' has no -<chapter> to split, so the guard fails and
    // the function falls through to null rather than inventing a chapter.
    expect(noteSourceNav({ keys: ['study:matthew:37'] })).toBeNull();
  });
});

/* noteSourceSegments — the per-segment sibling of label+nav.
   noteSourceLabel flattens a multi-chapter note into one string and
   noteSourceNav only ever resolves keys[0], so every segment past the first
   was dead text on the row. This returns one tappable entry per chapter-group
   (same grouping the label is built from) with verseEnd filled in so the whole
   span flash-highlights on arrival. Both older functions keep their exact
   signatures — the 25 assertions above must not need a single edit. */
describe('noteSourceSegments', () => {
  it('a single-key bible note yields ONE segment matching the label', () => {
    const note = { keys: ['bible:genesis:1:5'] };
    expect(noteSourceSegments(note)).toEqual([{
      label: 'Genesis 1:5',
      nav: { type: 'bible', key: 'bible:genesis:1:5', bookId: 'genesis', chapter: 1, verse: 5 },
    }]);
    // Label parity with the flat string the row used to show.
    expect(noteSourceSegments(note).map(s => s.label).join(' · ')).toBe(noteSourceLabel(note));
  });

  it('a multi-chapter note yields ONE segment per chapter-group, each navigable', () => {
    const note = { keys: ['bible:john:3:16', 'bible:john:4:1', 'bible:john:4:2'] };
    const segs = noteSourceSegments(note);
    expect(segs.map(s => s.label)).toEqual(['John 3:16', 'John 4:1-2']);
    // Second segment was unreachable before — the row always went to keys[0].
    expect(segs[1].nav).toEqual({
      type: 'bible', key: 'bible:john:4:1', bookId: 'john', chapter: 4, verse: 1, verseEnd: 2,
    });
    expect(segs.map(s => s.label).join(' · ')).toBe(noteSourceLabel(note));
  });

  it('verseEnd is populated for a range so the WHOLE span flash-highlights', () => {
    const segs = noteSourceSegments({
      keys: ['bible:psalms:121:5', 'bible:psalms:121:6', 'bible:psalms:121:7', 'bible:psalms:121:8'],
    });
    expect(segs[0].nav).toMatchObject({ verse: 5, verseEnd: 8 });
    // A single-verse group carries no verseEnd (nothing to span).
    expect(noteSourceSegments({ keys: ['bible:psalms:23:1'] })[0].nav.verseEnd).toBeUndefined();
  });

  it('a study note splits the fused book-chapter the same way noteSourceNav does', () => {
    const segs = noteSourceSegments({ keys: ['study:matthew-22:37', 'study:matthew-22:38'] });
    expect(segs).toEqual([{
      label: 'Matthew 22:37-38 (Study Bible)',
      nav: { type: 'study', key: 'study:matthew-22:37', bookId: 'matthew', chapter: 22, verse: 37, verseEnd: 38 },
    }]);
  });

  it('a whole-chapter key navigates to the chapter with no verse anchor', () => {
    const segs = noteSourceSegments({ keys: ['bible:psalms:23:'] });
    expect(segs[0].label).toBe('Psalm 23');
    // No NaN verse — verseAnchorFor gets nothing and simply opens the chapter.
    expect(segs[0].nav).toEqual({ type: 'bible', key: 'bible:psalms:23:', bookId: 'psalms', chapter: 23 });
  });

  it('a study chapter-panel key yields a bare-chapter tap target with no dangling colon (sweep v087)', () => {
    const note = { keys: ['study:matthew-22:panel-s0'] };
    const segs = noteSourceSegments(note);
    expect(segs).toEqual([{
      label: 'Matthew 22 (Study Bible)',
      nav: { type: 'study', key: 'study:matthew-22:panel-s0', bookId: 'matthew', chapter: 22 },
    }]);
    // The tap target's label and the row label stay the same string.
    expect(segs.map(s => s.label).join(' · ')).toBe(noteSourceLabel(note));
  });

  it('letter / wtlb / journal notes yield ONE segment reusing label + nav verbatim', () => {
    g.findEntryContext = () => ({ title: 'The Wide Path', screen: 'volume-one-letter' });
    const letter = { keys: ['letter:the-wide-path:2', 'letter:the-wide-path:5'] };
    expect(noteSourceSegments(letter)).toEqual([{
      label: noteSourceLabel(letter),
      nav: noteSourceNav(letter),
    }]);

    g.JournalStore = { get: () => ({ id: 'e1', title: 'Morning' }) };
    g.JournalHelpers = { entryDisplayTitle: (e) => e.title };
    const jrn = { keys: ['journal:e1:0'] };
    expect(noteSourceSegments(jrn)).toEqual([{ label: 'Journal · Morning', nav: noteSourceNav(jrn) }]);
  });

  it('no keys / unknown kind / malformed study key yield [] — noteSourceNav null semantics', () => {
    expect(noteSourceSegments({})).toEqual([]);
    expect(noteSourceSegments({ keys: [] })).toEqual([]);
    expect(noteSourceSegments({ keys: ['garden:img-7:0'] })).toEqual([]);
    expect(noteSourceSegments({ keys: ['study:matthew:37'] })).toEqual([]);
  });
});
