/* NoteRow — notebook-chip suppression inside a drilled notebook.
   ─────────────────────────────────────────────────────────────────
   Inside a drilled notebook every row belongs to that notebook, so its own
   chip is pure noise; NotesIndexScreen passes hideNotebookId to suppress
   exactly that one while chips for the note's OTHER notebooks still show.
   NoteRow reads bare globals (noteSourceLabel/relativeDate/NotebookStore),
   so we stub them. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { NoteRow } from './NoteRow.jsx';
import { NOTE_DRAFT_KEY, writeNoteDraft } from '../../utils/note-draft.js';
import { noteSourceSegments } from '../../utils/note-source.js';

const NBS = {
  nb1: { id: 'nb1', name: 'Strength' },
  nb2: { id: 'nb2', name: 'Devotional' },
};

function setupGlobals() {
  window.noteSourceLabel = () => 'Psalms 144:2';
  // The REAL segmenter — the row's tap targets must match what the notes
  // index actually resolves, not a hand-rolled shape.
  window.noteSourceSegments = noteSourceSegments;
  window.relativeDate = () => '1w ago';
  window.NotebookStore = { get: (id) => NBS[id] || null };
}

afterEach(() => {
  cleanup();
  delete window.noteSourceLabel;
  delete window.noteSourceSegments;
  delete window.relativeDate;
  delete window.NotebookStore;
});

const note = {
  groupId: 'g1', color: 'yellow', body: 'a thought', fullText: 'anchor text',
  created: 1, updated: 2, notebookIds: ['nb1', 'nb2'],
};

describe('NoteRow notebook chips', () => {
  it('shows every notebook chip by default', () => {
    setupGlobals();
    const { container } = render(<NoteRow note={note} onTap={() => {}} />);
    const chips = [...container.querySelectorAll('.note-row-nb')].map(c => c.textContent);
    expect(chips).toEqual(['Strength', 'Devotional']);
  });

  it('hides ONLY the drilled notebook chip when hideNotebookId is passed', () => {
    setupGlobals();
    const { container } = render(<NoteRow note={note} onTap={() => {}} hideNotebookId="nb1" />);
    const chips = [...container.querySelectorAll('.note-row-nb')].map(c => c.textContent);
    expect(chips).toEqual(['Devotional']);
  });

  it('renders no chip strip at all when the drilled notebook was the only one', () => {
    setupGlobals();
    const solo = { ...note, notebookIds: ['nb1'] };
    const { container } = render(<NoteRow note={solo} onTap={() => {}} hideNotebookId="nb1" />);
    expect(container.querySelector('.note-row-tags')).toBeNull();
  });
});

/* Per-segment tap-through on the source line.
   ────────────────────────────────────────────
   The source line used to be one inert string over a row that always navigated
   to keys[0], so on "John 3:16 · John 4:1-2" the second passage was dead text.
   Each chapter-group is now its own tap target with its own endpoint — and it
   must NOT also fire the row tap. */
describe('NoteRow source segments', () => {
  const multi = {
    ...note,
    keys: ['bible:john:3:16', 'bible:john:4:1', 'bible:john:4:2'],
    notebookIds: [],
  };

  it('renders one tappable element per chapter-group, joined by the same " · "', () => {
    setupGlobals();
    const { container } = render(<NoteRow note={multi} onTap={() => {}} onTapSegment={() => {}} />);
    const segs = [...container.querySelectorAll('.note-row-source-seg')];
    expect(segs.map(s => s.textContent)).toEqual(['John 3:16', 'John 4:1-2']);
    expect(container.querySelector('.note-row-source').textContent).toBe('John 3:16 · John 4:1-2');
  });

  it('a segment tap fires onTapSegment with THAT segment\'s endpoint — and not the row tap', () => {
    setupGlobals();
    const onTap = vi.fn();
    const onTapSegment = vi.fn();
    const { container } = render(<NoteRow note={multi} onTap={onTap} onTapSegment={onTapSegment} />);
    const segs = [...container.querySelectorAll('.note-row-source-seg')];

    segs[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onTapSegment).toHaveBeenCalledTimes(1);
    expect(onTapSegment).toHaveBeenCalledWith(multi, {
      type: 'bible', key: 'bible:john:4:1', bookId: 'john', chapter: 4, verse: 1, verseEnd: 2,
    });
    expect(onTap).not.toHaveBeenCalled();   // stopPropagation — no double-nav

    segs[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onTapSegment).toHaveBeenLastCalledWith(multi, {
      type: 'bible', key: 'bible:john:3:16', bookId: 'john', chapter: 3, verse: 16,
    });
    expect(onTap).not.toHaveBeenCalled();
  });

  it('the row itself still opens the whole note (behavior unchanged)', () => {
    setupGlobals();
    const onTap = vi.fn();
    const onTapSegment = vi.fn();
    const { container } = render(<NoteRow note={multi} onTap={onTap} onTapSegment={onTapSegment} />);
    container.querySelector('.note-row').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onTap).toHaveBeenCalledWith(multi);
    expect(onTapSegment).not.toHaveBeenCalled();
  });

  it('falls back to the flat inert label when no onTapSegment is wired', () => {
    setupGlobals();
    const { container } = render(<NoteRow note={multi} onTap={() => {}} />);
    expect(container.querySelector('.note-row-source-seg')).toBeNull();
    expect(container.querySelector('.note-row-source').textContent).toBe('Psalms 144:2');
  });
});

/** Any interactive element inside another (axe nested-interactive). */
const nestedInteractive = (root) => root.querySelectorAll(
  'button button, button [role="button"], [role="button"] button, [role="button"] [role="button"], '
  + 'button [tabindex="0"], [role="button"] [tabindex="0"]').length;

// Sweep low (mw10): the row was role=button around its segment buttons (axe nested-interactive).
describe('NoteRow — one control per action', () => {
  it('opens the note from its own button; nothing interactive sits inside another', () => {
    setupGlobals();
    const multi = { ...note, keys: ['bible:john:3:16', 'bible:john:4:1', 'bible:john:4:2'], notebookIds: [] };
    const onTap = vi.fn();
    const { container } = render(<NoteRow note={multi} onTap={onTap} onTapSegment={vi.fn()} />);
    const row = container.querySelector('.note-row');
    expect(row.getAttribute('role')).toBeNull();
    expect(row.hasAttribute('tabindex')).toBe(false);
    expect(nestedInteractive(container)).toBe(0);
    const open = /** @type {HTMLButtonElement} */ (container.querySelector('.note-row-open'));
    expect(open.getAttribute('aria-label')).toBe('Open note: John 3:16 · John 4:1-2');
    open.click();
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(onTap).toHaveBeenCalledWith(multi);
  });
});

/* intuit-fix #72: a loose dot by the place said nothing; the colour now draws the bar beside the marked words it
   colours in the text. A note with no words quoted keeps the dot (half-baked 17's hollow ring for No color). */
describe('NoteRow colour (half-baked 17, intuit-fix #72)', () => {
  const bar = (/** @type {Element} */ c) => /** @type {HTMLElement} */ (c.querySelector('.note-row-anchor'));
  it('a coloured note draws its colour as the bar by its marked words, with no loose dot', () => {
    setupGlobals();
    const { container } = render(<NoteRow note={{ ...note, color: 'green' }} onTap={() => {}} />);
    expect(container.querySelector('.note-row-swatch')).toBeNull();
    expect(bar(container).classList.contains('is-marked')).toBe(true);
    expect(/** @type {HTMLElement} */ (container.querySelector('.note-row')).style.getPropertyValue('--note-mark')).not.toBe('');
  });

  it('a note saved with No color keeps the plain bar', () => {
    setupGlobals();
    const { container } = render(<NoteRow note={{ ...note, color: 'blank' }} onTap={() => {}} />);
    expect(container.querySelector('.note-row-swatch')).toBeNull();
    expect(bar(container).classList.contains('is-marked')).toBe(false);
  });

  it('a note with no words quoted keeps the dot (a hollow ring for No color)', () => {
    setupGlobals();
    const { container } = render(<NoteRow note={{ ...note, fullText: '', color: 'blank' }} onTap={() => {}} />);
    const dot = /** @type {HTMLElement} */ (container.querySelector('.note-row-swatch'));
    expect(dot.classList.contains('is-blank')).toBe(true);
    const { container: c2 } = render(<NoteRow note={{ ...note, fullText: '', color: 'green' }} onTap={() => {}} />);
    expect(/** @type {HTMLElement} */ (c2.querySelector('.note-row-swatch')).style.background).not.toBe('');
  });
});

describe('NoteRow, a note whose writing was interrupted', () => {
  const said = (/** @type {any} */ n) => { const { container } = render(<NoteRow note={n} onTap={() => {}} />); return container.querySelector('.note-row-preview')?.textContent; };
  afterEach(() => localStorage.removeItem(NOTE_DRAFT_KEY));

  it('shows the words that opening it offers back', () => {
    setupGlobals();
    writeNoteDraft('g1', 'half a thought');
    expect(said({ ...note, body: '' }), 'never saved').toBe('half a thought');
    cleanup();
    expect(said(note), 'saved before').toBe('half a thought');
    cleanup();
    expect(said({ ...note, updated: Date.now() + 9999 }), 'saved again since, in another window').toBe('a thought');
    cleanup();
    writeNoteDraft('g1', '');
    expect(said(note), 'emptied and not saved').toBe('a thought');
  });
});
