/* Overlap precedence — annotation-engine.
   ─────────────────────────────────────────────────────────────────
   When annotations overlap, the most-recent VISIBLE one wins in the
   overlap slice (clean override, NO alpha blend), the older one stays
   stored + painted everywhere it isn't overridden, and a note's icon
   marker survives even where its highlight is fully covered. A BLANK
   annotation has no paint to win with, so it never suppresses a color
   beneath it (blank is transparent — the layer below shows).

   Covered: the pure helpers (annVisible / annAbove / coveredSubRanges /
   renderSubRanges) + BOTH render paths (HighlightableText React sweep-line
   and applyDOMHighlights imperative DOM). renderer/ is outside the coverage-
   measured scope, so these are assertion-only (no coverage-floor effect). */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { marksWholeVerse } from '../utils/whole-verse.js';
import {
  annVisible,
  annAbove,
  coveredSubRanges,
  renderSubRanges,
  HighlightableText,
  applyDOMHighlights,
  applyNoteIcons,
  findNoteIconInsertionPoint,
  applyActiveNoteState,
  StaticSubtree,
  noteNotebookColor,
  annDomSig,
  snapRangeToWords,
  blockBoundaryOffsets,
  snapSelectionRange,
} from './annotation-engine.jsx';
import { AnnotationStore } from '../stores/annotation-store.js';
import { NoteStore } from '../stores/note-store.js';

describe('snapRangeToWords (A2 + sticky word/punctuation snap)', () => {
  it('walks start left out of the middle of a word', () => {
    // "hello world", start mid-"world" → snaps to the word boundary (index 6)
    expect(snapRangeToWords('hello world', 8, 11).start).toBe(6);
  });
  it('walks end RIGHT out of the middle of a word', () => {
    // "hello world", end mid-"world" (index 8) → snaps right to the word end (11)
    expect(snapRangeToWords('hello world', 0, 8).end).toBe(11);
  });
  it('expands BOTH ends of a mid-word selection to whole words', () => {
    // "the quick brown" — start mid-"quick", end mid-"brown" → "quick brown"
    expect(snapRangeToWords('the quick brown', 5, 12)).toEqual({ start: 4, end: 15 });
  });
  it('treats a STRAIGHT ASCII apostrophe as a word char (A2 fix)', () => {
    // "don't" with ASCII '. Start mid-word must walk left THROUGH the apostrophe
    // to the word start, not stop at it. start=4 ('t') → 0.
    expect(snapRangeToWords("don't stop", 4, 5).start).toBe(0);
  });
  it('treats the typographic apostrophe U+2019 as a word char too', () => {
    expect(snapRangeToWords('don’t stop', 4, 5).start).toBe(0);
  });
  it('keeps a hyphenate ("self-control") whole', () => {
    expect(snapRangeToWords('self-control now', 2, 9)).toEqual({ start: 0, end: 12 });
  });
  it('leaves a start already at a boundary untouched', () => {
    expect(snapRangeToWords('hello world', 6, 11).start).toBe(6);
  });
  it('trims a trailing comma the drag overshot ("Love," → "Love")', () => {
    // end lands after the comma (index 5); the comma is non-word, so it trims back.
    expect(snapRangeToWords('Love, joy', 0, 5)).toEqual({ start: 0, end: 4 });
  });
  it('trims a trailing colon and period too ("ways..." / "Lord:")', () => {
    expect(snapRangeToWords('His ways...', 0, 11)).toEqual({ start: 0, end: 8 });
    expect(snapRangeToWords('the Lord:', 0, 9)).toEqual({ start: 0, end: 8 });
  });
  it('trims leading whitespace + punctuation so a mark begins on a word', () => {
    expect(snapRangeToWords('  “word', 0, 7)).toEqual({ start: 3, end: 7 });
  });
  it('collapses an all-punctuation/whitespace selection to start===end (caller bails)', () => {
    const r = snapRangeToWords('... , ;', 0, 7);
    expect(r.start).toBe(r.end);
  });
  it('clamps out-of-range offsets', () => {
    expect(snapRangeToWords('abc', -5, 99)).toEqual({ start: 0, end: 3 });
  });
  it('ANN-2: never leaves an endpoint mid-codepoint (emoji trims as a boundary)', () => {
    // 'ab😀cd' — the emoji is a surrogate PAIR at indices 2-3, a non-word boundary.
    // A start of 3 (the low surrogate) must never splitText mid-glyph; the trim
    // now drops the whole emoji and lands on the next word "cd" (indices 4-6).
    const r = snapRangeToWords('ab😀cd', 3, 5);
    expect(r).toEqual({ start: 4, end: 6 });
    const cc = 'ab😀cd'.charCodeAt(r.start);
    expect(cc >= 0xDC00 && cc <= 0xDFFF).toBe(false); // not a lone trailing surrogate
  });

  // Line-break seams: on the imperative DOM path a poetry block flattens two
  // on-screen lines into one textContent run with NO separating character
  // ("…captiveThat…"). The `boundaries` set marks those seams so the
  // expand-outward step can't swallow the next line's first word — the
  // owner-reported "highlight jumps tracks".
  it('does NOT expand the END across a hard line boundary ("captive" | "That")', () => {
    const text = 'Take your every thought captiveThat you may be fully set apart';
    const boundaries = new Set([31]);                 // break sits before "That"
    expect(snapRangeToWords(text, 0, 31, boundaries).end).toBe(31);
    // Proof the guard is load-bearing: without it the end leaks through "That".
    expect(snapRangeToWords(text, 0, 31).end).toBe(35);
  });
  it('does NOT expand the START backward across a hard line boundary ("from" | "This")', () => {
    const text = 'fromThis world in word';                // "from" | "This world…"
    const boundaries = new Set([4]);                        // break before "This"
    expect(snapRangeToWords(text, 4, 22, boundaries).start).toBe(4);
    expect(snapRangeToWords(text, 4, 22).start).toBe(0);    // pre-fix leaks into "from"
  });
  it('still snaps a partial word that does NOT cross a boundary', () => {
    const boundaries = new Set([100]);                      // far away — no effect
    expect(snapRangeToWords('the quick brown', 5, 12, boundaries)).toEqual({ start: 4, end: 15 });
  });
  it('preserves a selection deliberately dragged PAST the boundary (only auto-expand stops)', () => {
    // End starts mid-"That" (already across the seam) → expansion within line 2
    // to the word end is still allowed; the boundary only blocks crossing INTO it.
    const text = 'captiveThat you';
    const boundaries = new Set([7]);
    expect(snapRangeToWords(text, 0, 9, boundaries).end).toBe(11);
  });
});

describe('blockBoundaryOffsets + snapSelectionRange (poetry / <br> line-break seams)', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('finds a seam between each poetry-line block div (LetterView shape)', () => {
    document.body.innerHTML =
      '<div data-hl-key="k" data-hl-dom>' +
        '<div class="poetry-line">Beloved, stand apart from</div>' +
        '<div class="poetry-line">This world in word and by deed;</div>' +
        '<div class="poetry-line">Take your every thought captive</div>' +
        '<div class="poetry-line">That you may be fully set apart...</div>' +
      '</div>';
    const b = blockBoundaryOffsets(document.querySelector('[data-hl-key="k"]'));
    expect(b.has(25)).toBe(true);   // before "This"
    expect(b.has(56)).toBe(true);   // before "Take"
    expect(b.has(87)).toBe(true);   // before "That"
  });

  it('finds a seam at each <br> soft break (WtlbEntryView shape)', () => {
    document.body.innerHTML =
      '<div data-hl-key="k" data-hl-dom>' +
        'Take your every thought captive<br><br>That you may be fully set apart...' +
      '</div>';
    const b = blockBoundaryOffsets(document.querySelector('[data-hl-key="k"]'));
    expect(b.has(31)).toBe(true);   // break before "That"
  });

  it('returns an EMPTY set for a plain inline paragraph (paragraphs must not change)', () => {
    document.body.innerHTML = '<p data-hl-key="k" data-hl-dom>Hello <em>brave</em> world</p>';
    expect(blockBoundaryOffsets(document.querySelector('[data-hl-key="k"]')).size).toBe(0);
  });

  it('snapSelectionRange stops the highlight at the line break (regression: "Set Apart")', () => {
    document.body.innerHTML =
      '<div data-hl-key="k" data-hl-dom>' +
        'Take your every thought captive<br><br>That you may be fully set apart...' +
      '</div>';
    const c = document.querySelector('[data-hl-key="k"]');
    const text = c.textContent;                       // "…captiveThat…"
    const snapped = snapSelectionRange(c, text, 0, 31);
    expect(snapped.end).toBe(31);
    expect(text.slice(snapped.start, snapped.end)).toBe('Take your every thought captive');
    expect(snapRangeToWords(text, 0, 31).end).toBe(35); // the unguarded snap still leaks
  });

  it('the verses a study note is on are no part of a mark on its words', () => {
    for (const [tag, words] of [['scripture-ref-tag', 'scripture-ref-text'], ['inline-note-tag', 'inline-note-cite'], ['vot-note-ref', 'vot-note-vol'], ['inline-vot-ref', 'inline-vot-vol']]) {
      document.body.innerHTML = '<div data-hl-key="k" data-hl-dom><span class="' + tag + '">16:18</span><span class="' + words + '">The word is a translation</span></div>';
      const c = document.querySelector('[data-hl-key="k"]'), text = c.textContent;   // "16:18The word"
      const marked = (start, end) => { const r = snapSelectionRange(c, text, start, end); return text.slice(r.start, r.end); };
      expect(marked(5, 13), tag + ', its first words').toBe('The word');
      expect(marked(7, 13), tag + ', from the middle of its first word').toBe('The word');
      expect(marked(0, text.length), tag + ', the whole note').toBe('The word is a translation');
      expect(marked(0, 5), tag + ' alone').toBe('16:18');
    }
  });

  it('snapSelectionRange degrades to the plain snap when the container is null', () => {
    expect(snapSelectionRange(null, 'hello world', 0, 8).end).toBe(11);
  });
});

/** Minimal annotation factory. */
const ann = (o) => ({
  id: o.id,
  groupId: o.groupId || o.id,
  kind: o.kind || 'highlight',
  color: o.color,
  start: o.start,
  end: o.end,
  created: o.created || 0,
  text: o.text || '',
});

// ── Pure helper: annVisible ────────────────────────────────────
describe('annVisible', () => {
  it('a colored highlight is visible', () => {
    expect(annVisible(ann({ id: 'a', color: 'yellow', start: 0, end: 3 }))).toBe(true);
  });
  it('a blank highlight is NOT visible', () => {
    expect(annVisible(ann({ id: 'a', color: 'blank', start: 0, end: 3 }))).toBe(false);
  });
  it('a legacy kind:note (aliases to blank) is NOT visible', () => {
    expect(annVisible(ann({ id: 'a', kind: 'note', color: 'yellow', start: 0, end: 3 }))).toBe(false);
  });
  it('a colored underline is visible', () => {
    expect(annVisible(ann({ id: 'a', kind: 'underline', color: 'blue', start: 0, end: 3 }))).toBe(true);
  });
  it('null/undefined is not visible', () => {
    expect(annVisible(null)).toBe(false);
    expect(annVisible(undefined)).toBe(false);
  });
});

// ── Pure helper: annAbove (recency order) ──────────────────────
describe('annAbove', () => {
  it('a more-recently created annotation is above an older one', () => {
    const newer = ann({ id: 'a', created: 200, start: 0, end: 1 });
    const older = ann({ id: 'b', created: 100, start: 0, end: 1 });
    expect(annAbove(newer, older)).toBe(true);
    expect(annAbove(older, newer)).toBe(false);
  });
  it('equal created falls back to a stable id tiebreak', () => {
    const z = ann({ id: 'z', created: 100, start: 0, end: 1 });
    const a = ann({ id: 'a', created: 100, start: 0, end: 1 });
    expect(annAbove(z, a)).toBe(true);
    expect(annAbove(a, z)).toBe(false);
  });
});

// ── Pure helper: coveredSubRanges ──────────────────────────────
describe('coveredSubRanges', () => {
  it('returns [] for a non-overlapped annotation', () => {
    const a = ann({ id: 'a', color: 'blue', start: 0, end: 10, created: 1 });
    expect(coveredSubRanges(a, [a])).toEqual([]);
  });
  it('a staggered older annotation is covered only where the newer visible one sits', () => {
    const blue = ann({ id: 'blue', color: 'blue', start: 5, end: 30, created: 1 });
    const yellow = ann({ id: 'yellow', color: 'yellow', start: 0, end: 12, created: 2 });
    expect(coveredSubRanges(blue, [blue, yellow])).toEqual([[5, 12]]);
    expect(coveredSubRanges(yellow, [blue, yellow])).toEqual([]); // nothing newer covers yellow
  });
  it('a newer BLANK annotation does NOT cover an older color (blank is transparent)', () => {
    const blue = ann({ id: 'blue', color: 'blue', start: 0, end: 10, created: 1 });
    const blank = ann({ id: 'blank', color: 'blank', start: 0, end: 5, created: 2 });
    expect(coveredSubRanges(blue, [blue, blank])).toEqual([]);
  });
  it('a blank annotation itself has nothing to suppress', () => {
    const blank = ann({ id: 'blank', color: 'blank', start: 0, end: 5, created: 2 });
    const blue = ann({ id: 'blue', color: 'blue', start: 0, end: 10, created: 1 });
    expect(coveredSubRanges(blank, [blank, blue])).toEqual([]);
  });
  it('an OLDER annotation never suppresses a newer one (recency, not position)', () => {
    const newer = ann({ id: 'n', color: 'yellow', start: 0, end: 10, created: 5 });
    const older = ann({ id: 'o', color: 'blue', start: 0, end: 10, created: 1 });
    expect(coveredSubRanges(newer, [newer, older])).toEqual([]);
  });
  it('merges overlapping newer ranges into one covered span', () => {
    const base = ann({ id: 'base', color: 'blue', start: 0, end: 20, created: 1 });
    const y1 = ann({ id: 'y1', color: 'yellow', start: 2, end: 8, created: 2 });
    const y2 = ann({ id: 'y2', color: 'pink', start: 6, end: 14, created: 3 });
    expect(coveredSubRanges(base, [base, y1, y2])).toEqual([[2, 14]]);
  });
});

// ── Pure helper: renderSubRanges ───────────────────────────────
describe('renderSubRanges', () => {
  it('a single full-paint range when there is no overlap', () => {
    const a = ann({ id: 'a', color: 'blue', start: 3, end: 9, created: 1 });
    expect(renderSubRanges(a, [a])).toEqual([{ s: 3, e: 9, suppress: false }]);
  });
  it('splits an older annotation into suppress + paint around a newer overlap', () => {
    const blue = ann({ id: 'blue', color: 'blue', start: 5, end: 30, created: 1 });
    const yellow = ann({ id: 'yellow', color: 'yellow', start: 0, end: 12, created: 2 });
    expect(renderSubRanges(blue, [blue, yellow])).toEqual([
      { s: 5, e: 12, suppress: true },
      { s: 12, e: 30, suppress: false },
    ]);
  });
  it('a fully-covered older annotation is entirely suppressed', () => {
    const blue = ann({ id: 'blue', color: 'blue', start: 0, end: 10, created: 1 });
    const yellow = ann({ id: 'yellow', color: 'yellow', start: 0, end: 10, created: 2 });
    expect(renderSubRanges(blue, [blue, yellow])).toEqual([{ s: 0, e: 10, suppress: true }]);
  });
});

// ── React path: HighlightableText ──────────────────────────────
describe('HighlightableText overlap precedence', () => {
  let store;
  beforeEach(() => {
    store = {};
    window.AnnotationStore = {
      get: (k) => store[k] || [],
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
    window.NoteStore = {
      _notes: {},
      get: (gid) => window.NoteStore._notes[gid] || null,
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
  });
  afterEach(() => {
    cleanup();
    delete window.AnnotationStore;
    delete window.NoteStore;
  });

  it('newest visible wins in the overlap; the older is suppressed to hl-blank there but still paints elsewhere', () => {
    store['k'] = [
      ann({ id: 'blue', color: 'blue', start: 0, end: 11, created: 1 }),
      ann({ id: 'yellow', color: 'yellow', start: 0, end: 5, created: 2 }),
    ];
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    // Yellow (newest) paints in the [0,5] overlap.
    expect(container.querySelector('mark.hl-yellow[data-hl-id="yellow"]')).not.toBeNull();
    // Blue still paints in its non-overlapped [5,11] tail.
    expect(container.querySelector('mark.hl-blue[data-hl-id="blue"]')).not.toBeNull();
    // ...and is suppressed to hl-blank in the overlap (clean override, not a blend).
    expect(container.querySelector('mark.hl-blank[data-hl-id="blue"]')).not.toBeNull();
    // No single mark blends both colors.
    expect(container.querySelector('mark.hl-blue.hl-yellow')).toBeNull();
  });

  it('a note keeps its hl-note marker even where its highlight is fully covered', () => {
    window.NoteStore._notes['blue'] = { groupId: 'blue', text: 'memo' };
    store['k'] = [
      ann({ id: 'blue', color: 'blue', start: 0, end: 5, created: 1 }), // the note
      ann({ id: 'yellow', color: 'yellow', start: 0, end: 5, created: 2 }), // fully covers it
    ];
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    const noteMark = container.querySelector('mark.hl-note[data-hl-id="blue"]');
    expect(noteMark).not.toBeNull();
    expect(noteMark.classList.contains('hl-blank')).toBe(true); // paint dropped
    expect(noteMark.classList.contains('hl-blue')).toBe(false);
    expect(container.querySelector('mark.hl-yellow[data-hl-id="yellow"]')).not.toBeNull();
  });

  it('a newer BLANK note does not suppress an older color (blank is transparent)', () => {
    window.NoteStore._notes['blanknote'] = { groupId: 'blanknote', text: 'memo' };
    store['k'] = [
      ann({ id: 'blue', color: 'blue', start: 0, end: 5, created: 1 }),
      ann({ id: 'blanknote', color: 'blank', start: 0, end: 5, created: 2 }),
    ];
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    expect(container.querySelector('mark.hl-blue[data-hl-id="blue"]')).not.toBeNull();
  });

  const painted = (/** @type {string} */ text, /** @type {any} */ a, /** @type {any} */ props = {}) => {
    store['k'] = [ann({ id: 'm', color: 'blue', created: 1, ...a })];
    const { container } = render(<HighlightableText text={text} hlKey="k" {...props} />);
    return [...container.querySelectorAll('mark.hl-blue')].map((m) => m.textContent).join('');
  };
  it('a mark on every word of a verse is drawn to the signs at its ends, though they are others now', () => {
    // a Greek verse that got its full stop; a closing quotation mark the publisher's file has
    expect(painted('καὶ εἶπεν αὐτῷ.', { start: 0, end: 14, text: 'καὶ εἶπεν αὐτῷ' })).toBe('καὶ εἶπεν αὐτῷ.');
    cleanup();
    expect(painted('“I am the Lord.”', { start: 0, end: 14, text: 'I am the Lord.' })).toBe('“I am the Lord.”');
  });
  it('a mark that leaves a word out keeps to its own words', () => {
    expect(painted('καὶ εἶπεν αὐτῷ.', { start: 4, end: 14, text: 'εἶπεν αὐτῷ' })).toBe('εἶπεν αὐτῷ');
    cleanup();
    // a psalm's title stands before the verse and is no part of the mark
    expect(painted('A Psalm of David. The LORD is my shepherd', { start: 18, end: 41, text: 'The LORD is my shepherd' })).toBe('The LORD is my shepherd');
  });
});

// ── DOM path: applyDOMHighlights ───────────────────────────────
describe('applyDOMHighlights overlap precedence', () => {
  let store;
  beforeEach(() => {
    store = {};
    window.AnnotationStore = { get: (k) => store[k] || [] };
    window.NoteStore = { _notes: {}, get: (gid) => window.NoteStore._notes[gid] || null };
  });
  afterEach(() => {
    document.body.innerHTML = '';
    delete window.AnnotationStore;
    delete window.NoteStore;
  });

  const setup = (text) => {
    document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>' + text + '</span>';
    return document.querySelector('[data-hl-key="k"]');
  };

  it('newest visible wins cleanly in the overlap; older suppressed there, painted elsewhere; text intact', () => {
    store['k'] = [
      ann({ id: 'blue', color: 'blue', start: 0, end: 11, created: 1 }),
      ann({ id: 'yellow', color: 'yellow', start: 0, end: 5, created: 2 }),
    ];
    const c = setup('Hello world');
    applyDOMHighlights();
    expect(c.querySelector('mark.hl-yellow[data-hl-id="yellow"]')).not.toBeNull();
    expect(c.querySelector('mark.hl-blue[data-hl-id="blue"]')).not.toBeNull();
    expect(c.querySelector('mark.hl-blank[data-hl-id="blue"]')).not.toBeNull();
    expect(c.textContent).toBe('Hello world');
  });

  it('keeps the note marker (hl-note + first-segment) when the highlight is fully covered', () => {
    window.NoteStore._notes['blue'] = { groupId: 'blue', text: 'memo' };
    store['k'] = [
      ann({ id: 'blue', color: 'blue', start: 0, end: 5, created: 1 }),
      ann({ id: 'yellow', color: 'yellow', start: 0, end: 5, created: 2 }),
    ];
    const c = setup('Hello world');
    applyDOMHighlights();
    const noteMark = c.querySelector('mark.hl-note[data-hl-id="blue"]');
    expect(noteMark).not.toBeNull();
    expect(noteMark.classList.contains('hl-blank')).toBe(true);
    expect(noteMark.classList.contains('first-segment')).toBe(true);
  });

  it('leaves non-overlapping annotations untouched (one full-paint mark each, nothing suppressed)', () => {
    store['k'] = [
      ann({ id: 'a', color: 'yellow', start: 0, end: 5, created: 1 }),
      ann({ id: 'b', color: 'blue', start: 6, end: 11, created: 2 }),
    ];
    const c = setup('Hello world');
    applyDOMHighlights();
    expect(c.querySelectorAll('mark.hl-blank').length).toBe(0);
    expect(c.querySelector('mark.hl-yellow[data-hl-id="a"]')).not.toBeNull();
    expect(c.querySelector('mark.hl-blue[data-hl-id="b"]')).not.toBeNull();
  });

  // A7: the DOM path now clamps stored offsets to the current text length (and
  // drops empties) exactly like the React path, so a corpus edit that shortened
  // the text can't make the two paths diverge or leave a stray/oversize mark.
  it('A7: clamps an offset that runs past the end (no oversize mark, text intact)', () => {
    store['k'] = [ann({ id: 'over', color: 'yellow', start: 6, end: 999, created: 1 })];
    const c = setup('Hello world');
    applyDOMHighlights();
    const m = c.querySelector('mark.hl-yellow[data-hl-id="over"]');
    expect(m).not.toBeNull();
    expect(m.textContent).toBe('world');        // clamped to [6, 11]
    expect(c.textContent).toBe('Hello world');  // no duplication / loss
  });

  it('A7: drops an annotation whose range is entirely past the end', () => {
    store['k'] = [ann({ id: 'gone', color: 'blue', start: 50, end: 99, created: 1 })];
    const c = setup('Hello world');
    applyDOMHighlights();
    expect(c.querySelector('mark[data-hl-id="gone"]')).toBeNull(); // clamped→empty→dropped
    expect(c.textContent).toBe('Hello world');
  });
});

// ── DUAL-RENDER EQUIVALENCE (U11) ──────────────────────────────
/* The flagship invariant: the React sweep-line (HighlightableText) and the
   imperative DOM overlay (applyDOMHighlights) MUST produce VISUALLY EQUIVALENT
   annotation DOM — identical per-CHARACTER paint + tap-winner. (A3: NOT
   byte-identical structure — the two paths emit a different NUMBER of <mark>
   elements, e.g. 9 vs 7, because they split overlaps differently; signature()
   below checks only the rendered paint/tap result, which is what matters.)
   Until now every render-path test used exactly 2 annotations and asserted each
   path in isolation — "they're identical" was an untested claim. This
   parameterizes a 3+-overlap set through BOTH paths and asserts the per-CHARACTER
   signature is equal:

     { color: innermost-covering-mark's color class,
       id:    innermost-covering-mark's data-hl-id  (== the elementFromPoint
              tap winner — folds in the U19 tap-z-order sub-item),
       note:  any covering mark carries hl-note }

   Both paths nest oldest→outermost, newest→innermost, so the innermost mark
   at any char is the same annotation on both — this signature would DIVERGE
   the moment the two paths drift (the thing U8 must not break). */
describe('dual-render equivalence: HighlightableText ≡ applyDOMHighlights (U11)', () => {
  let store;
  beforeEach(() => {
    store = {};
    window.AnnotationStore = {
      get: (k) => store[k] || [],
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
    window.NoteStore = {
      _notes: {},
      get: (gid) => window.NoteStore._notes[gid] || null,
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
  });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    delete window.AnnotationStore;
    delete window.NoteStore;
  });

  const COLOR_RX = /\bhl-(yellow|green|pink|red|orange|blue|purple|teal|brown|gray|cyan|blank)\b/;
  /** Per-character signature over a container's annotation DOM: the innermost
      covering mark's color + id, and whether any covering mark has a note. */
  const signature = (container) => {
    const out = [];
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const marks = [];
      let p = /** @type {any} */ (node.parentNode);
      while (p && p !== container) { if (p.tagName === 'MARK') marks.push(p); p = p.parentNode; }
      const inner = marks[0] || null;             // closest MARK ancestor = newest = painted = tap target
      const color = inner ? ((inner.className.match(COLOR_RX) || [])[0] || null) : null;
      const id = inner ? inner.getAttribute('data-hl-id') : null;
      const note = marks.some((m) => m.classList.contains('hl-note'));
      const t = node.nodeValue;
      for (let i = 0; i < t.length; i++) out.push({ color, id, note });
    }
    return out;
  };

  const renderReact = (text, hlKey) => {
    const { container } = render(<HighlightableText text={text} hlKey={hlKey} />);
    return container.querySelector('[data-hl-key="' + hlKey + '"]');
  };
  const renderDom = (text, hlKey) => {
    document.body.innerHTML = '<span id="domc" data-hl-key="' + hlKey + '" data-hl-dom>' + text + '</span>';
    const c = document.getElementById('domc');
    applyDOMHighlights();
    return c;
  };

  // text indices: H0 e1 l2 l3 o4 ,5 _6 w7 o8 r9 l10 d11 !12 _13 G14 o15 o16 d17 _18 d19 a20 y21 .22
  const TEXT = 'Hello, world! Good day.';

  const runScenario = (name, anns, noteGroups) => {
    it(name, () => {
      store['k'] = anns;
      window.NoteStore._notes = {};
      (noteGroups || []).forEach((g) => { window.NoteStore._notes[g] = { groupId: g, text: 'memo' }; });

      const reactC = renderReact(TEXT, 'k');
      const domC = renderDom(TEXT, 'k');

      // text is never lost or duplicated by either path
      expect(reactC.textContent).toBe(TEXT);
      expect(domC.textContent).toBe(TEXT);

      const sigReact = signature(reactC);
      const sigDom = signature(domC);
      expect(sigReact.length).toBe(TEXT.length);
      expect(sigDom.length).toBe(TEXT.length);
      // The whole point: per-character equivalence across both render paths.
      expect(sigReact).toEqual(sigDom);
    });
  };

  // The canonical 3-way staggered overlap.
  const A = ann({ id: 'A', color: 'yellow', start: 0,  end: 20, created: 1 });
  const B = ann({ id: 'B', color: 'blue',   start: 5,  end: 15, created: 2 });
  const C = ann({ id: 'C', color: 'pink',   start: 8,  end: 12, created: 3 });
  // A 4th, OLDEST annotation fully covered by the triple stack — carries a note.
  const N = ann({ id: 'N', color: 'green',  start: 8,  end: 12, created: 0 });
  // A mixed-kind variant (underline) to prove kind-class parity too.
  const U = ann({ id: 'U', kind: 'underline', color: 'red', start: 3, end: 18, created: 4 });

  runScenario('3-way color overlap', [A, B, C]);
  runScenario('3-way + a note on a fully-covered annotation', [A, B, C, N], ['N']);
  runScenario('overlap with a noted, non-covered top annotation', [A, B, C], ['C']);
  runScenario('4-way overlap mixing an underline kind', [A, B, C, U]);
  runScenario('staggered overlap with a blank (transparent) newest', [
    A, B, ann({ id: 'BL', color: 'blank', start: 8, end: 12, created: 9 }),
  ]);

  it('the triple-overlap centre [8,12] resolves to the SAME tap winner (C) on both paths', () => {
    store['k'] = [A, B, C];
    const sigReact = signature(renderReact(TEXT, 'k'));
    const sigDom = signature(renderDom(TEXT, 'k'));
    // char 8..11 are the triple overlap; newest (C) is the innermost = the
    // elementFromPoint tap target on BOTH render paths (U19 z-order fold-in).
    for (let i = 8; i < 12; i++) {
      expect(sigReact[i].id).toBe('C');
      expect(sigDom[i].id).toBe('C');
      expect(sigReact[i].color).toBe('hl-pink');
      expect(sigDom[i].color).toBe('hl-pink');
    }
  });
});

// ── F1+F2: keyed re-render fan-out (the 176→1 regression lock) ──
describe('HighlightableText — F1+F2 keyed re-render fan-out', () => {
  beforeEach(() => {
    AnnotationStore._resetForTests({ forceLoaded: true });
    NoteStore._resetForTests({ forceLoaded: true });
    /** @type {any} */ (window).AnnotationStore = AnnotationStore;
    /** @type {any} */ (window).NoteStore = NoteStore;
  });
  afterEach(() => {
    cleanup();
    AnnotationStore._resetForTests({ forceLoaded: true });
    NoteStore._resetForTests({ forceLoaded: true });
    delete (/** @type {any} */ (window)).AnnotationStore;
    delete (/** @type {any} */ (window)).NoteStore;
  });

  // HighlightableText calls AnnotationStore.get(hlKey) once per render, so a
  // re-render is observable as a fresh get(key). getSnapshot reads
  // getVersionForKey (not get), so only real RE-RENDERS land in the spy.
  it('adding an annotation to one verse re-renders ONLY that verse, not its sibling', () => {
    render(
      <div>
        <HighlightableText text="alpha alpha" hlKey="k:A" />
        <HighlightableText text="beta beta" hlKey="k:B" />
      </div>
    );
    const getSpy = vi.spyOn(AnnotationStore, 'get');
    act(() => { AnnotationStore.add('k:A', { id: 'x1', start: 0, end: 5 }); });
    const reRead = getSpy.mock.calls.map((c) => c[0]);
    expect(reRead).toContain('k:A');     // the edited verse re-rendered
    expect(reRead).not.toContain('k:B'); // the sibling did NOT (was all-verses on the old global counter)
    getSpy.mockRestore();
  });

  it('a cross-key replaceAll re-renders EVERY verse (bulk-op correctness)', () => {
    render(
      <div>
        <HighlightableText text="alpha alpha" hlKey="k:A" />
        <HighlightableText text="beta beta" hlKey="k:B" />
      </div>
    );
    const getSpy = vi.spyOn(AnnotationStore, 'get');
    act(() => {
      AnnotationStore.replaceAll({
        'k:A': [{ id: 'y1', groupId: 'y1', kind: 'highlight', color: 'yellow', start: 0, end: 5, text: 'alpha', created: 1, updated: 1 }],
      });
    });
    const reRead = getSpy.mock.calls.map((c) => c[0]);
    expect(reRead).toContain('k:A');
    expect(reRead).toContain('k:B'); // bulk op bumps _crossKeyVersion → both re-render
    getSpy.mockRestore();
  });
});

// ── A1+A5: inline note icon on the React verse path ──
describe('HighlightableText — A1+A5 inline note icon', () => {
  beforeEach(() => {
    /** @type {any} */ (window).AnnotationStore = {
      get: (k) => (k === 'k:v' ? [{ id: 'a1', groupId: 'g1', kind: 'highlight', color: 'yellow', start: 0, end: 5 }] : []),
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
    /** @type {any} */ (window).NoteStore = {
      _notes: { g1: { groupId: 'g1', body: 'a note' } },
      get: (gid) => window.NoteStore._notes[gid] || null,
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
  });
  afterEach(() => {
    cleanup();
    delete (/** @type {any} */ (window)).AnnotationStore;
    delete (/** @type {any} */ (window)).NoteStore;
  });

  it('renders the note icon INLINE, immediately after the highlighted phrase', () => {
    const { container } = render(<HighlightableText text="hello world" hlKey="k:v" />);
    const icon = container.querySelector('.hl-note-icon');
    const mark = container.querySelector('mark.hl-note');
    expect(icon).not.toBeNull();
    expect(mark).not.toBeNull();
    expect(icon.getAttribute('data-group-id')).toBe('g1');
    // phrase-end, not verse-end: the icon is the mark's very next sibling, with
    // the rest of the verse (" world") following it.
    expect(mark.nextElementSibling).toBe(icon);
    expect(container.textContent).toContain('world');
  });

  it('renders NO icon when the group has no NoteStore entry', () => {
    /** @type {any} */ (window).NoteStore._notes = {};
    const { container } = render(<HighlightableText text="hello world" hlKey="k:v" />);
    expect(container.querySelector('.hl-note-icon')).toBeNull();
    // ...but the highlight mark itself still renders.
    expect(container.querySelector('mark')).not.toBeNull();
  });

  it('clicking the icon opens the note', () => {
    const opened = [];
    /** @type {any} */ (window).__openNote = (gid) => opened.push(gid);
    const { container } = render(<HighlightableText text="hello world" hlKey="k:v" />);
    fireEvent.click(container.querySelector('.hl-note-icon'));
    expect(opened).toEqual(['g1']);
    delete (/** @type {any} */ (window)).__openNote;
  });
});

// ── A4: per-container signature scopes the re-apply ──
describe('applyDOMHighlights — A4 signature skip', () => {
  let store;
  beforeEach(() => {
    store = {};
    window.AnnotationStore = { get: (k) => store[k] || [] };
    window.NoteStore = { _notes: {}, get: (gid) => window.NoteStore._notes[gid] || null };
  });
  afterEach(() => {
    document.body.innerHTML = '';
    delete window.AnnotationStore;
    delete window.NoteStore;
  });
  const setup = (text) => {
    document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>' + text + '</span>';
    return document.querySelector('[data-hl-key="k"]');
  };

  it('annDomSig folds the DOM-affecting fields; empty → "", changes on any field', () => {
    expect(annDomSig([])).toBe('');
    const a = [ann({ id: 'x', color: 'yellow', start: 0, end: 5, created: 1 })];
    expect(annDomSig(a)).toBe(annDomSig(a.slice()));               // deterministic
    expect(annDomSig(a)).not.toBe(annDomSig([ann({ id: 'x', color: 'blue', start: 0, end: 5, created: 1 })]));   // color
    expect(annDomSig(a)).not.toBe(annDomSig([ann({ id: 'x', color: 'yellow', start: 0, end: 6, created: 1 })])); // end
  });

  it('a re-apply with the SAME annotations skips (does not re-create the marks)', () => {
    store['k'] = [ann({ id: 'a', color: 'yellow', start: 0, end: 5, created: 1 })];
    const c = setup('Hello world');
    applyDOMHighlights();
    const mark = c.querySelector('mark.hl-yellow[data-hl-id="a"]');
    expect(mark).not.toBeNull();
    expect(c.getAttribute('data-hl-sig')).not.toBe('');
    mark.setAttribute('data-sentinel', '1'); // a re-process would replace this node
    applyDOMHighlights();                     // unchanged anns → skip
    expect(c.querySelector('mark[data-hl-id="a"]').getAttribute('data-sentinel')).toBe('1');
  });

  it('a re-apply after an annotation CHANGE re-processes (sentinel gone, new paint)', () => {
    store['k'] = [ann({ id: 'a', color: 'yellow', start: 0, end: 5, created: 1 })];
    const c = setup('Hello world');
    applyDOMHighlights();
    c.querySelector('mark[data-hl-id="a"]').setAttribute('data-sentinel', '1');
    store['k'] = [ann({ id: 'a', color: 'blue', start: 0, end: 5, created: 1 })]; // recolor → sig changes
    applyDOMHighlights();
    const m = c.querySelector('mark[data-hl-id="a"]');
    expect(m.classList.contains('hl-blue')).toBe(true);
    expect(m.getAttribute('data-sentinel')).toBeNull();
  });

  it('a re-apply after a NOTE is toggled on the group re-processes (hl-note appears)', () => {
    store['k'] = [ann({ id: 'a', color: 'yellow', groupId: 'g', start: 0, end: 5, created: 1 })];
    const c = setup('Hello world');
    applyDOMHighlights();
    expect(c.querySelector('mark.hl-note')).toBeNull();
    window.NoteStore._notes['g'] = { groupId: 'g', text: 'memo' }; // note-ness → sig changes
    applyDOMHighlights();
    expect(c.querySelector('mark.hl-note[data-hl-id="a"]')).not.toBeNull();
  });

  it('clearing the annotations re-processes once (marks removed), then skips', () => {
    store['k'] = [ann({ id: 'a', color: 'yellow', start: 0, end: 5, created: 1 })];
    const c = setup('Hello world');
    applyDOMHighlights();
    expect(c.querySelector('mark.hl-dom')).not.toBeNull();
    store['k'] = [];                       // removed
    applyDOMHighlights();
    expect(c.querySelector('mark.hl-dom')).toBeNull();
    expect(c.getAttribute('data-hl-sig')).toBe('');
    expect(c.textContent).toBe('Hello world');
  });
});

describe('HighlightableText — ANN1 multi-verse note paints one icon (the last verse)', () => {
  beforeEach(() => {
    /** @type {any} */ (window).AnnotationStore = {
      get: (k) => [{ id: 'a_' + k, groupId: 'g1', kind: 'highlight', color: 'yellow', start: 0, end: 5 }],
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
    /** @type {any} */ (window).NoteStore = {
      // one note spanning two verses, anchored in document order
      get: (gid) => (gid === 'g1' ? { groupId: 'g1', body: 'a note', keys: ['k:v1', 'k:v2'] } : null),
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
  });
  afterEach(() => {
    cleanup();
    delete (/** @type {any} */ (window)).AnnotationStore;
    delete (/** @type {any} */ (window)).NoteStore;
  });

  it('the EARLIER spanned verse renders NO note icon', () => {
    const { container } = render(<HighlightableText text="hello" hlKey="k:v1" />);
    expect(container.querySelector('.hl-note-icon')).toBeNull();
  });
  it('the LAST spanned verse renders exactly one note icon', () => {
    const { container } = render(<HighlightableText text="world" hlKey="k:v2" />);
    expect(container.querySelectorAll('.hl-note-icon').length).toBe(1);
  });
});

describe('ANN4 — applyNoteIcons normalizes the imperative container', () => {
  afterEach(() => {
    document.querySelectorAll('[data-hl-dom]').forEach((c) => c.remove());
  });

  it('a note over passages that stand on two pages now has its sign on each: the page beside is drawn too (r10)', () => {
    const page = (words) => '<div class="screen-scroll">' + words.map((w, i) => '<p data-hl-dom data-hl-key="letter:' + w + ':' + i + '"><mark class="hl-mark hl-note hl-yellow" data-group-id="gn">' + w + '</mark></p>').join('') + '</div>';
    const host = document.createElement('div');
    host.innerHTML = page(['one', 'two']) + page(['three']);
    document.body.appendChild(host);
    applyNoteIcons();
    expect([...host.querySelectorAll('.hl-note-icon')].map((i) => i.closest('p').getAttribute('data-hl-key'))).toEqual(['letter:two:1', 'letter:three:0']);
    host.remove();
  });

  it('heals fragmented adjacent text nodes (no accumulation across passes)', () => {
    const c = document.createElement('p');
    c.setAttribute('data-hl-dom', '');
    c.setAttribute('data-hl-key', 'letter:x:0');
    c.innerHTML = '<mark class="hl-mark hl-note hl-yellow" data-group-id="gn">noted</mark>';
    // Simulate a prior icon insertion's splitText leftovers: two ADJACENT text
    // nodes after the mark (the exact fragmentation ANN4 must heal).
    c.appendChild(document.createTextNode(' tail'));
    c.appendChild(document.createTextNode('more'));
    document.body.appendChild(c);

    applyNoteIcons();

    // After the normalize, no two text nodes sit directly adjacent — the ' tail'
    // and 'more' fragments merged. (Without the ANN4 normalize they'd stay split,
    // and would keep splitting further on each note toggle.)
    let adjacentTextPairs = 0;
    const kids = Array.from(c.childNodes);
    for (let i = 1; i < kids.length; i++) {
      if (kids[i].nodeType === 3 && kids[i - 1].nodeType === 3) adjacentTextPairs++;
    }
    expect(adjacentTextPairs).toBe(0);
    expect(c.textContent).toContain('tailmore'); // text preserved, just merged
    expect(c.querySelectorAll('.hl-note-icon').length).toBe(1); // icon still painted
  });
});

/* [11b] Notebook color tags on inline note ICONS — the icon (organization
   chrome) takes the first colored notebook's color; the highlight keeps the
   user's own marking color. Both render paths + the pure lookup pinned. */
describe('noteNotebookColor + icon tinting [11b]', () => {
  beforeEach(() => {
    window.NoteStore = {
      _notes: {},
      get: (gid) => window.NoteStore._notes[gid] || null,
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
    window.NotebookStore = {
      _nbs: {},
      get: (id) => window.NotebookStore._nbs[id] || null,
      subscribe: () => () => {},
      getVersion: () => 0,
    };
    window.AnnotationStore = {
      get: () => [],
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
  });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    delete window.NoteStore;
    delete window.NotebookStore;
    delete window.AnnotationStore;
  });

  it('lookup: first COLORED notebook wins; uncolored skipped; no stores/none -> null', () => {
    window.NotebookStore._nbs = { a: { id: 'a', name: 'A' }, b: { id: 'b', name: 'B', color: 'teal' } };
    window.NoteStore._notes['g1'] = { groupId: 'g1', notebookIds: ['a', 'b'] };
    expect(noteNotebookColor('g1')).toBe('teal');
    window.NoteStore._notes['g2'] = { groupId: 'g2', notebookIds: ['a'] };
    expect(noteNotebookColor('g2')).toBe(null);
    expect(noteNotebookColor('missing')).toBe(null);
    delete window.NotebookStore;
    expect(noteNotebookColor('g1')).toBe(null);
  });

  it('imperative path: applyNoteIcons tints the icon svg with the notebook color', () => {
    window.NotebookStore._nbs = { nb1: { id: 'nb1', name: 'Study', color: 'purple' } };
    window.NoteStore._notes['gn'] = { groupId: 'gn', notebookIds: ['nb1'] };
    const c = document.createElement('p');
    c.setAttribute('data-hl-dom', '');
    c.setAttribute('data-hl-key', 'letter:x:0');
    c.innerHTML = '<mark class="hl-mark hl-note hl-yellow" data-group-id="gn">noted</mark> tail';
    document.body.appendChild(c);
    applyNoteIcons();
    const svg = /** @type {SVGElement} */ (c.querySelector('.hl-note-icon svg'));
    expect(svg).not.toBeNull();
    expect(svg.style.stroke, 'the color the notebook has in a chapter and in Notes').toBe('var(--nb-purple, var(--hl-purple))');
  });

  it('imperative path: NO notebook color leaves the svg stroke untinted (class-driven as before)', () => {
    window.NoteStore._notes['gn'] = { groupId: 'gn', notebookIds: [] };
    const c = document.createElement('p');
    c.setAttribute('data-hl-dom', '');
    c.setAttribute('data-hl-key', 'letter:x:0');
    c.innerHTML = '<mark class="hl-mark hl-note hl-yellow" data-group-id="gn">noted</mark> tail';
    document.body.appendChild(c);
    applyNoteIcons();
    const svg = /** @type {SVGElement} */ (c.querySelector('.hl-note-icon svg'));
    expect(svg).not.toBeNull();
    expect(svg.style.stroke).toBe('');
  });

  it('React path: HighlightableText renders the icon svg with the notebook stroke', () => {
    window.AnnotationStore.get = (k) => (k === 'k' ? [
      ann({ id: 'g1', color: 'blue', start: 0, end: 5, created: 1 }),
    ] : []);
    window.NotebookStore._nbs = { nb1: { id: 'nb1', name: 'Study', color: 'teal' } };
    window.NoteStore._notes['g1'] = { groupId: 'g1', text: 'memo', notebookIds: ['nb1'] };
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    const svg = /** @type {SVGElement} */ (container.querySelector('.hl-note-icon svg'));
    expect(svg).not.toBeNull();
    expect(svg.style.stroke).toBe('var(--nb-teal, var(--hl-teal))');
  });
});

/* RC.13 (UX sweep 2026-10-22): a highlight cut into pieces by an older mark under part of it showed gaps between its
   pieces (sel/21: the blank older mark kept its padding, and every piece kept its own padding and rounding), and the
   note icon after "teacher" wrapped alone onto the next line (sel/39: Chrome breaks before an inline-block even after a
   word joiner, so only a nowrap wrapper keeps it). Now each run reads as one box, and the icon keeps its last word. */
describe('RC.13 one highlight, one box; the note icon stays with its word', () => {
  const TEXT = 'draw short, Timothy, and soon all things must come';
  const marks = (root, id) => [...root.querySelectorAll('mark[data-hl-id="' + id + '"]')];
  const has = (el, cls) => el.classList.contains(cls);
  let store;
  beforeEach(() => {
    store = {};
    window.AnnotationStore = {
      get: (k) => store[k] || [],
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
    window.NoteStore = {
      _notes: {},
      get: (gid) => window.NoteStore._notes[gid] || null,
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
  });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    delete window.AnnotationStore;
    delete window.NoteStore;
  });
  const overlap = () => [
    ann({ id: 'y', color: 'yellow', start: 12, end: 19, created: 1 }),   // "Timothy", the older mark
    ann({ id: 'g', color: 'green', start: 0, end: 45, created: 2 }),     // "draw short, ... things must"
  ];
  const domSetup = () => {
    document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>' + TEXT + '</span>';
    return /** @type {HTMLElement} */ (document.querySelector('[data-hl-key="k"]'));
  };
  const expectOneBox = (g) => {
    expect(g.length).toBe(3);
    expect(has(g[0], 'hl-cont-l')).toBe(false);
    expect(has(g[0], 'hl-cont-r')).toBe(true);
    expect(has(g[1], 'hl-cont-l') && has(g[1], 'hl-cont-r')).toBe(true);
    expect(has(g[2], 'hl-cont-l')).toBe(true);
    expect(has(g[2], 'hl-cont-r')).toBe(false);
  };

  it('React path: the inner seams of a cut highlight are marked as continuing; the blank older mark stays blank', () => {
    store.k = overlap();
    const { container } = render(<HighlightableText text={TEXT} hlKey="k" />);
    expectOneBox(marks(container, 'g'));
    const y = marks(container, 'y');
    expect(y.length).toBe(1);
    expect(has(y[0], 'hl-blank')).toBe(true);
    expect(container.textContent).toBe(TEXT);
  });

  it('letters path: the same pieces carry the same continuation classes', () => {
    store.k = overlap();
    const c = domSetup();
    applyDOMHighlights();
    expectOneBox(marks(c, 'g'));
    expect(has(marks(c, 'y')[0], 'hl-blank')).toBe(true);
    expect(c.textContent).toBe(TEXT);
  });

  it('React path: the note icon and the last word sit in one nowrap wrapper; the text is unchanged', () => {
    store.k = [ann({ id: 'g', color: 'green', start: 12, end: 45, created: 2 })];   // "Timothy, ... things must"
    window.NoteStore._notes.g = { groupId: 'g', body: 'memo' };
    const { container } = render(<HighlightableText text={TEXT} hlKey="k" />);
    const keep = container.querySelector('.hl-keep');
    expect(keep).not.toBeNull();
    expect(keep.querySelector('.hl-note-icon')).not.toBeNull();
    expect(keep.textContent).toBe('must');
    const g = marks(container, 'g');
    expect(g.map((m) => m.textContent)).toEqual(['Timothy, and soon all things ', 'must']);
    expect(has(g[0], 'hl-cont-r') && has(g[1], 'hl-cont-l')).toBe(true);
    expect(container.textContent).toBe(TEXT);
  });

  it('React path: the phrase\u2019s closing punctuation stands before the icon; the text is unchanged', () => {
    store.k = [ann({ id: 'g', color: 'green', start: 5, end: 10, created: 2 }), ann({ id: 'h', color: 'blue', start: 12, end: 19, created: 3 })];   // "short", "Timothy"
    window.NoteStore._notes.g = { groupId: 'g', body: 'memo' };
    window.NoteStore._notes.h = { groupId: 'h', body: 'memo' };
    const { container } = render(<HighlightableText text={TEXT} hlKey="k" />);
    expect([...container.querySelectorAll('.hl-keep')].map((k) => k.textContent)).toEqual(['short,', 'Timothy,']);
    expect(marks(container, 'g').map((m) => m.textContent)).toEqual(['short']);
    expect(container.textContent).toBe(TEXT);
  });

  it('React path: a one-word highlight goes into the wrapper whole', () => {
    store.k = [ann({ id: 'g', color: 'green', start: 12, end: 19, created: 2 })];   // "Timothy"
    window.NoteStore._notes.g = { groupId: 'g', body: 'memo' };
    const { container } = render(<HighlightableText text={TEXT} hlKey="k" />);
    const keep = container.querySelector('.hl-keep');
    expect(keep.textContent).toBe('Timothy,');   // with the comma that closes it, before the icon
    expect(marks(container, 'g').map((m) => m.textContent)).toEqual(['Timothy']);
  });

  it('letters path: applyNoteIcons wraps the last word and the icon, again and again without nesting', () => {
    store.k = [ann({ id: 'g', color: 'green', start: 12, end: 45, created: 2 })];
    window.NoteStore._notes.g = { groupId: 'g', body: 'memo' };
    const c = domSetup();
    applyDOMHighlights();
    applyNoteIcons();
    applyNoteIcons();
    const keeps = c.querySelectorAll('.hl-keep');
    expect(keeps.length).toBe(1);
    expect(keeps[0].textContent).toBe('must');
    expect(keeps[0].querySelectorAll('.hl-note-icon').length).toBe(1);
    expect(c.querySelectorAll('.hl-note-icon').length).toBe(1);
    const g = marks(c, 'g');
    expect(g.map((m) => m.textContent)).toEqual(['Timothy, and soon all things ', 'must']);
    expect(has(g[0], 'hl-cont-r') && has(g[1], 'hl-cont-l')).toBe(true);
    expect(c.textContent).toBe(TEXT);
  });

  it('letters path: a repaint after an edit leaves no wrapper behind', () => {
    store.k = [ann({ id: 'g', color: 'green', start: 12, end: 45, created: 2 })];
    window.NoteStore._notes.g = { groupId: 'g', body: 'memo' };
    const c = domSetup();
    applyDOMHighlights();
    applyNoteIcons();
    store.k = [ann({ id: 'g', color: 'blue', start: 12, end: 45, created: 2 })];   // recolor: a new signature
    applyDOMHighlights();
    expect(c.querySelectorAll('.hl-keep').length).toBe(0);
    expect(c.querySelectorAll('mark').length).toBe(1);
    expect(c.textContent).toBe(TEXT);
    applyNoteIcons();
    expect(c.querySelectorAll('.hl-keep').length).toBe(1);
  });
});

/* votreader-tests-7 item 11: branch edges the overlap suites never reached —
   legacy/squiggle kinds, unplaceable anchors, multi-note badges, icon
   insertion points, signature fallbacks. */
describe('annotation-engine branch edges (tests-7 item 11)', () => {
  let store;
  beforeEach(() => {
    store = {};
    /** @type {any} */ (window).marksWholeVerse = marksWholeVerse;
    window.AnnotationStore = {
      get: (k) => store[k] || [],
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
    window.NoteStore = {
      _notes: {},
      get: (gid) => window.NoteStore._notes[gid] || null,
      subscribe: () => () => {},
      getVersion: () => 0,
      getVersionForKey: () => 0,
    };
  });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    delete window.AnnotationStore;
    delete window.NoteStore;
    delete (/** @type {any} */ (window)).__openNote;
    delete (/** @type {any} */ (window)).__showMultiNote;
    delete (/** @type {any} */ (window)).__activeNoteGroup;
  });

  it('snapRangeToWords passes non-string/empty text through untouched', () => {
    expect(snapRangeToWords(null, 2, 5)).toEqual({ start: 2, end: 5 });
    expect(snapRangeToWords(undefined, 0, 3)).toEqual({ start: 0, end: 3 });
    expect(snapRangeToWords('', 1, 2)).toEqual({ start: 1, end: 2 });
    expect(snapRangeToWords(/** @type {any} */ (42), 1, 2)).toEqual({ start: 1, end: 2 });
  });

  it('snapRangeToWords never leaves start on a lone trailing surrogate (collapsed range)', () => {
    // start===end===3 sits on the low surrogate of the emoji at indices 2-3.
    expect(snapRangeToWords('ab😀', 3, 3)).toEqual({ start: 2, end: 3 });
  });

  it('blockBoundaryOffsets returns empty for a null / non-element container and skips comment nodes', () => {
    expect(blockBoundaryOffsets(null).size).toBe(0);
    expect(blockBoundaryOffsets(/** @type {any} */ (document.createTextNode('x'))).size).toBe(0);
    document.body.innerHTML = '<div data-hl-key="k">a<!-- seam? -->b<br>c</div>';
    const b = blockBoundaryOffsets(document.querySelector('[data-hl-key="k"]'));
    expect([...b]).toEqual([2]); // only the <br> seam; the comment adds nothing
  });

  it('coveredSubRanges keeps DISJOINT newer ranges separate (no merge across a gap)', () => {
    const base = ann({ id: 'base', color: 'blue', start: 0, end: 20, created: 1 });
    const y1 = ann({ id: 'y1', color: 'yellow', start: 2, end: 5, created: 2 });
    const y2 = ann({ id: 'y2', color: 'pink', start: 10, end: 14, created: 3 });
    expect(coveredSubRanges(base, [base, y1, y2])).toEqual([[2, 5], [10, 14]]);
  });

  it('React path: legacy kind note aliases to a blank hl-note mark; squiggle paints; missing kind defaults', () => {
    store['k'] = [
      ann({ id: 'leg', kind: 'note', color: 'yellow', start: 0, end: 5, created: 1 }),
      ann({ id: 'sq', kind: 'squiggle', color: 'red', start: 6, end: 11, created: 2 }),
      { id: 'bare', groupId: 'bare', color: 'green', start: 0, end: 5, created: 3, text: '' },
    ];
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    const leg = container.querySelector('mark[data-hl-id="leg"]');
    expect(leg.classList.contains('hl-blank')).toBe(true);
    expect(leg.classList.contains('hl-note')).toBe(true);
    expect(leg.getAttribute('data-kind')).toBe('note');
    const sq = container.querySelector('mark[data-hl-id="sq"]');
    expect(sq.classList.contains('hl-squiggle')).toBe(true);
    expect(sq.classList.contains('hl-red')).toBe(true);
    expect(container.querySelector('mark[data-hl-id="bare"]').getAttribute('data-kind')).toBe('highlight');
  });

  // A mark kept in another translation (2026-12-24): the verse keeps it, its words are never painted over others.
  const KJV = 'For God so loved the world, that he gave his only begotten Son.';
  const marksOf = (/** @type {Element} */ c) => [...c.querySelectorAll('mark')].map((m) => [m.getAttribute('data-hl-id'), m.className.replace(/hl-mark |hl-cont-[lr]| hl-note| (first|last)-segment/g, '').trim(), m.textContent]);

  it('React path: words this translation does not have: a dotted line under the verse, in the mark’s color, whatever its style', () => {
    store['bible:john:3:16'] = [ann({ id: 'a', kind: 'highlight', color: 'green', start: 90, end: 109, created: 1, text: 'should not perish' })];
    const { container, rerender } = render(<HighlightableText text={KJV} hlKey="bible:john:3:16" />);
    expect(marksOf(container)).toEqual([['a', 'hl-underline hl-green hl-approx', KJV]]);
    expect(store['bible:john:3:16'][0]).toMatchObject({ kind: 'highlight', start: 90, end: 109, text: 'should not perish' });   // as it was kept
    rerender(<HighlightableText text="whoever believes should not perish" hlKey="bible:john:3:16" />);
    expect(marksOf(container)).toEqual([['a', 'hl-green', 'should not perish']]);
  });

  it('React path: a verse marked whole is painted whole, in its own style', () => {
    store['bible:john:3:16'] = [{ ...ann({ id: 'a', kind: 'squiggle', color: 'blue', start: 0, end: 20, created: 1, text: 'God loved the world.' }), whole: 1 }];
    const { container } = render(<HighlightableText text={KJV} hlKey="bible:john:3:16" />);
    expect(marksOf(container)).toEqual([['a', 'hl-squiggle hl-blue hl-whole', KJV]]);
  });

  it('React path: whole only where the Bible on the page has that verse under the number', () => {
    store['bible:hebrews:13:8'] = [{ ...ann({ id: 'a', kind: 'highlight', color: 'blue', start: 0, end: 60, created: 1, text: 'Jesus Christ is the same yesterday, today, and forever.' }), whole: 'nkjv' }];
    const { container, rerender } = render(<HighlightableText text="Jesus Christ the same yesterday, and to day, and for ever." hlKey="bible:hebrews:13:8" edition="kjv" />);
    expect(marksOf(container)[0][1]).toBe('hl-blue hl-whole');
    rerender(<HighlightableText text="Remember them which haue the ouersight of you." hlKey="bible:hebrews:13:8" edition="gnv" />);
    expect(marksOf(container)[0][1]).toBe('hl-underline hl-blue hl-approx');
  });

  it('React path: a psalm’s title stands over its first verse, so a mark from another Bible begins after it', () => {
    const WEB = 'A Psalm by David. Yahweh is my shepherd; I shall lack nothing.', words = WEB.slice(18), lines = { cuts: [0, 18, 17], title: true, arrange: (/** @type {any[]} */ ps) => ps.map((p) => p[1]) };
    const mark = ann({ id: 'a', kind: 'highlight', color: 'green', start: 18, end: 59, created: 1, text: 'The LORD is my shepherd; I shall not want' });
    const drawn = (/** @type {string} */ key, /** @type {any} */ a) => { store[key] = [a]; const { container } = render(<HighlightableText text={WEB} hlKey={key} edition="web" lines={lines} />); const m = marksOf(container); cleanup(); return m.map((x) => [x[1], x[2]]); };
    expect(drawn('bible:psalms:23:1', { ...mark, whole: 'nkjv' }), 'the whole verse').toEqual([['hl-green hl-whole', words]]);
    expect(drawn('bible:psalms:23:1', { ...mark, text: 'I shall not want' }), 'some of its words').toEqual([['hl-underline hl-green hl-approx', words]]);
    expect(drawn('bible:song-of-solomon:1:2', { ...mark, whole: 1 }).map((x) => x[1]).join(''), 'who speaks is no title').toBe(WEB);
  });

  it('React path: a dotted line hides no mark that stands on its own words, older or newer', () => {
    const mine = { color: 'yellow', start: 0, end: 7, text: 'For God' };
    store['bible:john:3:16'] = [ann({ ...mine, id: 'old', created: 1 }), ann({ id: 'gone', color: 'green', start: 90, end: 109, created: 2, text: 'should not perish' })];
    const { container } = render(<HighlightableText text={KJV} hlKey="bible:john:3:16" />);
    expect(/** @type {Element} */ (container.querySelector('mark[data-hl-id="old"]')).className).toContain('hl-yellow');
    expect([...container.querySelectorAll('mark[data-hl-id="gone"]')].every((m) => /hl-green hl-approx/.test(m.className))).toBe(true);
  });

  it('React path: an unplaceable mark with no color and no note shows nothing', () => {
    store['k'] = [ann({ id: 'gone', color: 'blank', start: 0, end: 5, created: 1, text: 'ZZZ nowhere' })];
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    expect(container.querySelector('mark')).toBeNull();
    expect(container.textContent).toBe('Hello world');
  });

  it('React path: an unplaceable NOTE stays reachable as a whole-verse approx blank', () => {
    window.NoteStore._notes['gone'] = { groupId: 'gone', text: 'memo' };
    store['k'] = [ann({ id: 'gone', color: 'blank', start: 0, end: 5, created: 1, text: 'ZZZ nowhere' })];
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    const m = container.querySelector('mark.hl-approx[data-hl-id="gone"]');
    expect(m).not.toBeNull();
    expect(m.classList.contains('hl-blank')).toBe(true);
    // the keep wrapper splits the last word into its own piece of the same mark
    const joined = [...container.querySelectorAll('mark.hl-approx[data-hl-id="gone"]')].map((x) => x.textContent).join('');
    expect(joined).toBe('Hello world');
    expect(container.querySelector('.hl-note-icon')).not.toBeNull();
  });

  it('React path: empty text renders nothing', () => {
    const { container } = render(<HighlightableText text="" hlKey="k" />);
    expect(container.textContent).toBe('');
    expect(container.querySelector('[data-hl-key]')).toBeNull();
  });

  it('React path: two notes ending on one segment collapse to one badge icon that opens the multi sheet', () => {
    window.NoteStore._notes['g1'] = { groupId: 'g1', text: 'one' };
    window.NoteStore._notes['g2'] = { groupId: 'g2', text: 'two' };
    store['k'] = [
      ann({ id: 'a1', groupId: 'g1', color: 'yellow', start: 0, end: 5, created: 1 }),
      ann({ id: 'a2', groupId: 'g2', start: 0, end: 5, created: 2 }),
    ];
    const multi = [];
    (/** @type {any} */ (window)).__showMultiNote = (gids, x, y) => multi.push([gids, x, y]);
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    const icons = container.querySelectorAll('.hl-note-icon');
    expect(icons.length).toBe(1);
    expect(icons[0].classList.contains('hl-note-icon-badge')).toBe(true);
    expect(icons[0].getAttribute('data-count')).toBe('2');
    expect(icons[0].getAttribute('data-group-ids')).toBe('g1,g2');
    expect(icons[0].getAttribute('title')).toBe('2 notes here');
    fireEvent.click(icons[0]);
    expect(multi.length).toBe(1);
    expect(multi[0][0]).toEqual(['g1', 'g2']);
  });

  it('React path: a multi icon without the multi handler falls back to opening the first note', () => {
    window.NoteStore._notes['g1'] = { groupId: 'g1', text: 'one' };
    window.NoteStore._notes['g2'] = { groupId: 'g2', text: 'two' };
    store['k'] = [
      ann({ id: 'a1', groupId: 'g1', start: 0, end: 5, created: 1 }),
      ann({ id: 'a2', groupId: 'g2', start: 0, end: 5, created: 2 }),
    ];
    const opened = [];
    (/** @type {any} */ (window)).__openNote = (gid) => opened.push(gid);
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    fireEvent.click(container.querySelector('.hl-note-icon'));
    expect(opened).toEqual(['g1']);
  });

  it('React path: a note on a whitespace-only segment still gets its icon (no last word)', () => {
    window.NoteStore._notes['g1'] = { groupId: 'g1', text: 'memo' };
    store['k'] = [ann({ id: 'a1', groupId: 'g1', color: 'yellow', start: 5, end: 6, created: 1 })];
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    expect(container.querySelector('.hl-note-icon')).not.toBeNull();
    expect(container.textContent).toBe('Hello world');
  });

  it('React path: a plain segment ending mid-word carries the no-break marker', () => {
    store['k'] = [ann({ id: 'a', color: 'yellow', start: 5, end: 10, created: 1 })];
    const { container } = render(<HighlightableText text="Helloworld" hlKey="k" />);
    expect(container.querySelector('span[data-no-break-after="1"]')).not.toBeNull();
    expect(container.textContent).toBe('Helloworld');
  });

  it('React path: equal-created equal-id annotations sort stably (tie keeps both marks)', () => {
    store['k'] = [
      ann({ id: 'same', color: 'yellow', start: 0, end: 5, created: 1 }),
      ann({ id: 'same', color: 'blue', start: 0, end: 5, created: 1 }),
    ];
    const { container } = render(<HighlightableText text="Hello world" hlKey="k" />);
    expect(container.querySelectorAll('mark[data-hl-id="same"]').length).toBe(2);
  });

  it('DOM path: legacy note + squiggle + missing kind paint like the React path', () => {
    store['k'] = [
      ann({ id: 'leg', kind: 'note', color: 'yellow', start: 0, end: 5, created: 1 }),
      ann({ id: 'sq', kind: 'squiggle', color: 'red', start: 6, end: 11, created: 2 }),
      { id: 'bare', groupId: 'bare', color: 'green', start: 0, end: 5, created: 3, text: '' },
    ];
    document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>Hello world</span>';
    const c = document.querySelector('[data-hl-key="k"]');
    applyDOMHighlights();
    const leg = c.querySelector('mark[data-hl-id="leg"]');
    expect(leg.classList.contains('hl-blank')).toBe(true);
    expect(leg.classList.contains('hl-note')).toBe(true);
    expect(c.querySelector('mark[data-hl-id="sq"]').classList.contains('hl-squiggle')).toBe(true);
    expect(c.querySelector('mark[data-hl-id="bare"]').getAttribute('data-kind')).toBe('highlight');
    expect(c.textContent).toBe('Hello world');
  });

  it('DOM path: a stored text re-anchors the mark onto its words; one that is nowhere is a dotted line where it stood', () => {
    store['k'] = [
      ann({ id: 'moved', color: 'yellow', start: 0, end: 5, created: 1, text: 'world' }),
      ann({ id: 'stuck', color: 'blue', start: 0, end: 5, created: 2, text: 'ZZZ nowhere' }),
    ];
    document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>Hello world</span>';
    const c = document.querySelector('[data-hl-key="k"]');
    applyDOMHighlights();
    expect(c.querySelector('mark[data-hl-id="moved"]').textContent).toBe('world');
    const stuck = c.querySelector('mark[data-hl-id="stuck"]');
    expect(stuck.textContent).toBe('Hello');
    expect(stuck.className.split(' ')).toEqual(expect.arrayContaining(['hl-underline', 'hl-approx', 'hl-blue']));   // no blue box over words he never marked
    expect(c.textContent).toBe('Hello world');
  });

  it('DOM path: the dotted line stands on whole words, and under the block when its text ends before the mark', () => {
    document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>He said come home.</span>';
    const c = document.querySelector('[data-hl-key="k"]'), dotted = () => [...c.querySelectorAll('.hl-approx')].map((m) => m.textContent).join('');
    store['k'] = [ann({ id: 'cut', color: 'blue', start: 4, end: 10, created: 1, text: 'zzz gone' })];
    applyDOMHighlights();
    expect(dotted()).toBe('said come');
    store['k'] = [ann({ id: 'past', color: 'blue', start: 40, end: 52, created: 1, text: 'zzz gone too' })];
    applyDOMHighlights();
    expect(dotted()).toBe('He said come home.');
  });

  it('DOM path: a second annotation of one group does not steal first-segment', () => {
    window.NoteStore._notes['g'] = { groupId: 'g', text: 'memo' };
    store['k'] = [
      ann({ id: 'a1', groupId: 'g', color: 'yellow', start: 0, end: 5, created: 1 }),
      ann({ id: 'a2', groupId: 'g', color: 'yellow', start: 6, end: 11, created: 2 }),
    ];
    document.body.innerHTML = '<span data-hl-key="k" data-hl-dom>Hello world</span>';
    const c = document.querySelector('[data-hl-key="k"]');
    applyDOMHighlights();
    expect(c.querySelectorAll('mark.first-segment').length).toBe(1);
    expect(c.querySelector('mark.first-segment').getAttribute('data-hl-id')).toBe('a1');
  });

  it('annDomSig tolerates records missing kind/color/created', () => {
    const bare = [{ id: 'x', start: 0, end: 1, groupId: 'g' }];
    expect(annDomSig(bare)).toContain('x');
    expect(annDomSig(bare)).not.toBe(annDomSig([{ id: 'x', start: 0, end: 1, groupId: 'g', kind: 'squiggle' }]));
  });

  it('findNoteIconInsertionPoint: after the mark, its word and the word\u2019s closing punctuation, never past a line or into a footnote', () => {
    /** @type {(html: string) => string} what stands before the icon's place, after the mark */
    const past = (html) => {
      document.body.innerHTML = html;
      const mark = document.getElementById('m');
      const at = findNoteIconInsertionPoint(mark);
      if (at === mark) return '';
      const r = document.createRange(); r.setStartAfter(mark); r.setEndAfter(at);
      return r.toString();
    };
    const line = (/** @type {string} */ rest) => '<div data-hl-key="k">So <mark id="m">among men</mark>' + rest + '</div>';
    expect(past('<p><mark id="m">noted</mark>, tail</p>')).toBe('');   // no container
    expect(past(line(' and more'))).toBe('');
    expect(past(line('. Then'))).toBe('.');
    expect(past(line('.\u201d Then'))).toBe('.\u201d');
    expect(past(line('kind, more'))).toBe('kind,');                      // an old mark that ends inside a word
    expect(past(line('<em>.</em> Then'))).toBe('.');
    expect(past(line('.<sup class="fn-ref">3</sup> Then'))).toBe('.');
    expect(past(line('<br>Then'))).toBe('');
    expect(past('<div data-hl-key="k"><div><mark id="m">captive</mark></div><div>That day</div></div>')).toBe('');
    expect(past(line(',<br>Has touched'))).toBe(',');                    // the line ends behind the comma, not at the mark
    expect(past('<div data-hl-key="k"><div><mark id="m">My chest</mark><em>,</em></div><div>Has touched</div></div>')).toBe(',');
  });

  it('applyNoteIcons: two groups ending together badge into one icon that opens the multi sheet', () => {
    document.body.innerHTML =
      '<p data-hl-dom data-hl-key="letter:x:0">' +
      // nested marks share one charEnd, so both groups land on one target
      '<mark class="hl-mark hl-note hl-yellow" data-group-id="g1">no<mark class="hl-mark hl-note" data-group-id="g2">ted</mark></mark> tail</p>';
    const c = document.querySelector('[data-hl-dom]');
    const multi = [];
    (/** @type {any} */ (window)).__showMultiNote = (gids) => multi.push(gids);
    applyNoteIcons();
    const icons = c.querySelectorAll('.hl-note-icon');
    expect(icons.length).toBe(1);
    expect(icons[0].classList.contains('hl-note-icon-badge')).toBe(true);
    expect(icons[0].getAttribute('data-count')).toBe('2');
    expect(icons[0].getAttribute('data-group-ids')).toBe('g1,g2');
    expect(icons[0].getAttribute('title')).toBe('2 notes here');
    fireEvent.click(icons[0]);
    expect(multi).toEqual([['g1', 'g2']]);
  });

  it('applyNoteIcons: a lone icon without the multi handler opens its note; a mark at the very end still gets one', () => {
    document.body.innerHTML =
      '<p data-hl-dom data-hl-key="letter:x:0">' +
      '<mark class="hl-mark hl-note hl-yellow" data-group-id="g1">noted</mark></p>';
    const c = document.querySelector('[data-hl-dom]');
    const opened = [];
    (/** @type {any} */ (window)).__openNote = (gid) => opened.push(gid);
    applyNoteIcons();
    const icon = c.querySelector('.hl-note-icon');
    expect(icon).not.toBeNull();
    expect(icon.getAttribute('title')).toBe('Open note');
    fireEvent.click(icon);
    expect(opened).toEqual(['g1']);
  });

  it('applyNoteIcons: an icon after a trailing space gets no keep wrapper', () => {
    document.body.innerHTML =
      '<p data-hl-dom data-hl-key="letter:x:0">' +
      '<mark class="hl-mark hl-note hl-yellow" data-group-id="g1">noted </mark>tail</p>';
    const c = document.querySelector('[data-hl-dom]');
    applyNoteIcons();
    expect(c.querySelector('.hl-note-icon')).not.toBeNull();
    expect(c.querySelector('.hl-keep')).toBeNull();
  });

  // 2026-12-27: the lines of a poem meet with nothing between them, and the word was looked for over the seam: a note on
  // "And" took "closely" out of the line above, and the two lines stood as five.
  it('applyNoteIcons: the first word of a line is kept with its icon in its own line', () => {
    document.body.innerHTML =
      '<div data-hl-dom data-hl-key="letter:x:0"><div class="poetry-line">Listen closely</div>' +
      '<div class="poetry-line"><mark class="hl-mark hl-note hl-yellow" data-group-id="g1">And</mark> take My words to heart,</div></div>' +
      '<p data-hl-dom data-hl-key="wtlb:x:1">Listen closely<br><mark class="hl-mark hl-note hl-yellow" data-group-id="g2">And</mark> take</p>';
    applyNoteIcons();
    expect([...document.querySelectorAll('.poetry-line')].map((l) => l.textContent)).toEqual(['Listen closely', 'And take My words to heart,']);
    expect([...document.querySelectorAll('.hl-keep')].map((k) => k.textContent)).toEqual(['And', 'And']);
    expect(document.querySelectorAll('.hl-keep .hl-note-icon')).toHaveLength(2);
  });

  it('applyNoteIcons: works in a data-hl-dom container with no data-hl-key', () => {
    document.body.innerHTML =
      '<p data-hl-dom><mark class="hl-mark hl-note hl-yellow" data-group-id="g1">noted</mark> tail</p>';
    const c = document.querySelector('[data-hl-dom]');
    applyNoteIcons();
    const icon = c.querySelector('.hl-note-icon');
    expect(icon).not.toBeNull();
    expect(icon.getAttribute('data-hl-key')).toBe('');
  });

  it('applyNoteIcons: a split mark without an id leaves no continuation twin behind', () => {
    document.body.innerHTML =
      '<p data-hl-dom data-hl-key="letter:x:0"><span>' +
      '<mark class="hl-mark hl-note hl-yellow" data-group-id="g1">two words</mark>' +
      '</span> tail</p>';
    const c = document.querySelector('[data-hl-dom]');
    applyNoteIcons();
    expect(c.querySelector('.hl-note-icon')).not.toBeNull();
    expect(c.textContent).toContain('two words');
    expect(c.querySelectorAll('mark.hl-cont-r').length).toBe(0);
  });

  it('applyActiveNoteState: no active group is a no-op; a group lights its marks and icons', () => {
    document.body.innerHTML =
      '<mark class="hl-note is-active" data-group-id="g1">x</mark>' +
      '<span class="hl-note-icon" data-group-id="g1"></span>';
    applyActiveNoteState();
    expect(document.querySelector('mark.is-active')).toBeNull(); // cleared, none re-lit
    (/** @type {any} */ (window)).__activeNoteGroup = 'g1';
    applyActiveNoteState();
    expect(document.querySelector('mark.is-active')).not.toBeNull();
    expect(document.querySelector('.hl-note-icon.is-active')).not.toBeNull();
  });

  it('StaticSubtree renders once and ignores later children', () => {
    const { container, rerender } = render(
      <StaticSubtree><span>first</span></StaticSubtree>
    );
    expect(container.textContent).toBe('first');
    rerender(<StaticSubtree><span>second</span></StaticSubtree>);
    expect(container.textContent).toBe('first');
  });
});
