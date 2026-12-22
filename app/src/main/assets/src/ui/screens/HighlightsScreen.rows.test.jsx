// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* intuit-fix #25: Highlights put rows of filter chips before the first highlight even when they could filter nothing
   (one kind of mark, one colour), and its rows had no ⋯ while Notes, Bookmarks, Links and Journal rows all do.
   Each chip row shows only when it can narrow the list; each row has a ⋯ with Open, Copy the words and Remove. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { HighlightsScreen } from './HighlightsScreen.jsx';

const GLOBALS = ['ReactDOM', 'ScreenLayout', 'LibraryNav', 'AnnotationStore', 'NoteStore', 'relativeDate', '_bookmarkSourceLabel', 'showToast'];
let MARKS;
let removed;

beforeEach(() => {
  removed = [];
  MARKS = {
    'bible:psalms:23:1': [{ id: 'a1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'The Lord is my shepherd', created: 100, updated: 100 }],
    'bible:john:3:16': [{ id: 'a2', groupId: 'g2', kind: 'highlight', color: 'yellow', text: 'For God so loved the world', created: 200, updated: 200 }],
  };
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children, navChildren }) => <div>{navChildren}{children}</div>;
  globalThis.LibraryNav = () => null;
  globalThis.relativeDate = () => '';
  globalThis.normalizeExcerptDisplay = normalizeExcerptDisplay;
  globalThis._bookmarkSourceLabel = (hlKey) => hlKey;
  globalThis.showToast = vi.fn();
  globalThis.NoteStore = { get: (g) => (g === 'g2' ? { groupId: 'g2', body: 'a note' } : null), remove: vi.fn() };
  globalThis.AnnotationStore = {
    subscribe: () => () => {}, getVersion: () => 0, all: () => MARKS,
    getByGroup: (g) => Object.entries(MARKS).flatMap(([key, arr]) => arr.filter((a) => a.groupId === g).map((ann) => ({ key, ann }))),
    removeGroup: (g) => { removed.push(g); },
  };
});

afterEach(() => { cleanup(); GLOBALS.forEach((k) => { delete globalThis[k]; }); });

const show = (extra = {}) => render(<HighlightsScreen onBack={() => {}} onNavigateToSource={() => {}} theme="dark" onThemeChange={() => {}} {...extra} />);

describe('HighlightsScreen — filters only when they can filter (intuit-fix #25)', () => {
  it('one kind and one color: neither filter', () => {
    show();
    expect(document.querySelector('.hlx-kinds, .hlx-colors')).toBeNull();
  });
  it('two kinds: the kinds come back', () => {
    MARKS['bible:john:3:16'][0].kind = 'underline';
    show();
    expect(document.querySelector('.hlx-kinds')).not.toBeNull();
    expect(document.querySelector('.hlx-colors')).toBeNull();
  });
});

describe('HighlightsScreen — thousands of highlights', () => {
  it('4,000 highlights: the count says all, the page holds the first ones only, and a search finds the last', () => {
    MARKS = Object.fromEntries(Array.from({ length: 4000 }, (_, i) => ['bible:psalms:' + (1 + i % 150) + ':' + i,
      [{ id: 'a' + i, groupId: 'g' + i, kind: 'highlight', color: 'yellow', text: 'words number ' + i, created: 5000 - i, updated: 5000 - i }]]));
    show();
    expect(document.body.textContent).toContain('4,000 highlights');
    expect(document.querySelectorAll('.hlx-row').length).toBeLessThan(60);
    expect(document.querySelector('.hlx-row').textContent).toContain('words number 0');
    fireEvent.change(document.querySelector('input'), { target: { value: 'number 3999' } });
    expect(document.querySelectorAll('.hlx-row')).toHaveLength(1);
  });
});

describe('HighlightsScreen — a ⋯ on every row (intuit-fix #25)', () => {
  it('each row has Highlight options with Open, Copy the words and Remove', () => {
    show();
    const menus = screen.getAllByRole('button', { name: /^Highlight options/ });
    expect(new Set(menus.map((b) => b.getAttribute('aria-label'))).size, 'each says which highlight').toBe(menus.length);
    expect(menus).toHaveLength(2);
    fireEvent.click(menus[1]);   // oldest last: Psalm 23, no note
    const labels = [...document.querySelectorAll('.action-sheet-item, [role="dialog"] button')].map((b) => b.textContent.trim());
    expect(labels).toEqual(expect.arrayContaining(['Open in the text', 'Copy the words', 'Remove highlight']));
  });
  it('Remove asks first, as the chip in the text does (hub 03:28), then takes the mark away and offers Undo', () => {
    show();
    fireEvent.click(screen.getAllByRole('button', { name: /^Highlight options/ })[1]);
    fireEvent.click(screen.getByText('Remove highlight'));
    expect(removed).toEqual([]);
    expect(screen.getByText('Remove this highlight?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(removed).toEqual(['g1']);
    const toast = document.getElementById('vot-toast-mark-removed');
    expect(toast && toast.textContent).toContain('Highlight removed');
    expect(toast.querySelector('.vot-undo-btn')).not.toBeNull();
  });
  it('a highlight that holds a note sends its removal to the note, not here', () => {
    show();
    fireEvent.click(screen.getAllByRole('button', { name: /^Highlight options/ })[0]);   // newest: John 3:16, has a note
    expect(screen.queryByText('Remove highlight')).toBeNull();
    // held4 #32: it says where its note is and how to remove either (the note's delete offers both)
    expect(document.body.textContent).toContain('Its note is in Notes. Delete the note there to keep this highlight or remove both.');
    expect(document.body.textContent).not.toContain('goes when the note does');
  });
  it('names the notebook its note is in', () => {
    globalThis.NoteStore.get = (g) => (g === 'g2' ? { groupId: 'g2', body: 'a note', notebookIds: ['nb1'] } : null);
    globalThis.NotebookStore = { get: (id) => (id === 'nb1' ? { id: 'nb1', name: 'Prayer' } : null) };
    try {
      show();
      fireEvent.click(screen.getAllByRole('button', { name: /^Highlight options/ })[0]);
      expect(document.body.textContent).toContain('Its note is in Notes, in the notebook Prayer.');
    } finally { delete globalThis.NotebookStore; }
  });
});
