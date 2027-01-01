/* excerpt-display tests — display-normalization of stored collapsed
   poetry excerpts ("loins,And become…"). One shared transform feeds every
   surface that renders stored user-captured text (NoteSheet, NoteRow,
   MultiNotePopover, HighlightsScreen, JournalInsertSheet pickers, the
   journal note/letter cards, BookmarkCreateSheet) plus the two write-time
   sites that bake annotation text into new note records — a regression
   here re-collapses ALL of them at once. */

import { describe, it, expect } from 'vitest';
import { normalizeExcerptDisplay } from './excerpt-display.js';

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
