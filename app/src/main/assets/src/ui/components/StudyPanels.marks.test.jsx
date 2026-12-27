// @ts-nocheck - store globals stubbed per test
/* ov3-keep: the Study Bible's match to its PDF (c73, 2026-10-20) put "Malachi 4:4-6" above two of the scripture notes
   under Matthew 11. A mark on such a note is keyed by its place in the list, so a note on "Eternal Torment" sat on
   "tist (Matthew 11:1" and a highlight on "two-fold fulfillment" showed nowhere. They go back to their words. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { StudyPanels } from './StudyPanels.jsx';
import { InlineNotes } from './InlineNotes.jsx';
import { readFileSync } from 'node:fs';
import { getNotesForVerse } from '../../utils/scripture-parse.js';
import { remapCorpusMarks, _resetCorpusRemap } from '../../stores/corpus-mark-remap.js';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';

const g = globalThis;
const MATTHEW = new Function(readFileSync('app/src/main/assets/src/data/matthew.js', 'utf8') + ';return MATTHEW;')();
const CH11 = MATTHEW.chapters.find((c) => c.num === 11);

let ann;
const store = (get, set) => ({ isReady: () => true, getVersion: () => JSON.stringify(get()).length, all: get, replaceAll: set });
const seg = (row, words) => { const start = row.indexOf(words); return { id: 'h' + start, groupId: 'g' + start, start, end: start + words.length, text: words, color: 'yellow', created: 1 }; };
const rowOf = (words) => { const s = CH11.scriptures.find((x) => x.cite.includes(words)); return s.ref + s.cite; };

beforeEach(() => {
  _resetCorpusRemap();
  g.MATTHEW_NKJV = { 'Isaiah 29:18; 61:1': 'x', 'Malachi 3:1': 'x', 'John 14:27, Philippians 4:7': 'x' };
  g.StaticSubtree = ({ children }) => children;
  g.AnnotationStore = store(() => ann, (d) => { ann = d; });
  g.NoteStore = store(() => ({}), () => {});
  g.BookmarkStore = { ...store(() => [], () => {}), records: () => [] };
  g.LinkStore = store(() => [], () => {});
});
afterEach(() => {
  cleanup();
  ['MATTHEW_NKJV', 'StaticSubtree', 'AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore'].forEach((k) => { delete g[k]; });
});

describe('marks on the Matthew study\'s scripture notes', () => {
  it('under the chapter: the two notes the insert moved take their marks along', () => {
    const two = seg(rowOf('two-fold'), 'two-fold fulfillment'), sheol = seg(rowOf('Regarding Sheol'), 'Eternal Torment');
    ann = { 'study:matthew-11:panel-s3': [two], 'study:matthew-11:panel-s4': [sheol] };
    render(<StudyPanels scriptures={CH11.scriptures} votNotes={[]} hlKeyBase="study:matthew-11:panel" />);
    remapCorpusMarks();
    expect(ann).toEqual({ 'study:matthew-11:panel-s4': [two], 'study:matthew-11:panel-s5': [sheol] });
  });

  it('a mark made on today\'s place stays', () => {
    const two = seg(rowOf('two-fold'), 'two-fold fulfillment');
    ann = { 'study:matthew-11:panel-s4': [two] };
    render(<StudyPanels scriptures={CH11.scriptures} votNotes={[]} hlKeyBase="study:matthew-11:panel" />);
    remapCorpusMarks();
    expect(ann).toEqual({ 'study:matthew-11:panel-s4': [two] });
  });

  it('beside the verse: the same', () => {
    const two = seg(rowOf('two-fold'), 'two-fold fulfillment');
    ann = { 'study:matthew-11:14-s0': [two] };
    render(<InlineNotes {...getNotesForVerse(CH11, 14)} votNotes={[]} hlKeyBase="study:matthew-11:14" />);
    remapCorpusMarks();
    expect(ann).toEqual({ 'study:matthew-11:14-s1': [two] });
  });

  // 2026-12-27: the verse's number and the remark meet with nothing between them: a mark on "Regarding" was one on
  // "23Regarding", and the sign of a note there squeezed the row into two narrow columns.
  it('the verse beside a remark is no part of its first word, under the chapter and beside the verse', () => {
    for (const view of [<StudyPanels key="end" scriptures={CH11.scriptures} votNotes={[]} hlKeyBase="study:matthew-11:panel" />,
      <InlineNotes key="verse" {...getNotesForVerse(CH11, 23)} votNotes={[]} hlKeyBase="study:matthew-11:23" />]) {
      const { container, unmount } = render(view);
      const row = [...container.querySelectorAll('[data-hl-dom]')].find((e) => e.textContent.includes('Regarding Sheol'));
      const at = row.textContent.indexOf('Regarding');
      expect(at).toBeGreaterThan(0);
      expect(snapSelectionRange(row, row.textContent, at, at + 9)).toMatchObject({ start: at, end: at + 9 });
      unmount();
    }
  });
});
