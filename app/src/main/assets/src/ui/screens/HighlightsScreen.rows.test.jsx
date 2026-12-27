// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* intuit-fix #25: Highlights put rows of filter chips before the first highlight even when they could filter nothing
   (one kind of mark, one colour), and its rows had no ⋯ while Notes, Bookmarks, Links and Journal rows all do.
   Each chip row shows only when it can narrow the list; each row has a ⋯, which opens the mark's own sheet. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { _bookmarkSourceEndpoint, _bookmarkSourceLabel } from '../../utils/bookmark-source.js';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { HighlightsScreen } from './HighlightsScreen.jsx';

const GLOBALS = ['ScreenLayout', 'LibraryNav', 'AnnotationStore', 'NoteStore', 'relativeDate', '_bookmarkSourceLabel', 'showToast'];
let MARKS;
let removed;

beforeEach(() => {
  removed = [];
  MARKS = {
    'bible:psalms:23:1': [{ id: 'a1', groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'The Lord is my shepherd', created: 100, updated: 100 }],
    'bible:john:3:16': [{ id: 'a2', groupId: 'g2', kind: 'highlight', color: 'yellow', text: 'For God so loved the world', created: 200, updated: 200 }],
  };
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

describe('HighlightsScreen — a verse of the study and the Bible\'s own (matthew-24)', () => {
  it('are two verses, and the study\'s says so', () => {
    globalThis._bookmarkSourceLabel = () => 'Matthew 5:8';
    MARKS = { 'study:matthew-5:8': MARKS['bible:john:3:16'], 'bible:matthew-plain:5:8': MARKS['bible:psalms:23:1'] };
    show();
    expect(document.body.textContent.replace(/\u00a0/g, ' ').match(/Matthew 5:8( \(Study Bible\))?/g).sort()).toEqual(['Matthew 5:8', 'Matthew 5:8 (Study Bible)']);
  });
});

describe('HighlightsScreen — a highlight over several verses (lane marks 12-27)', () => {
  it('is named by all of them, as its note is, and opens where its words begin, whichever verse was marked first in the past', () => {
    const part = (n) => [{ id: 'p' + n, groupId: 'long', kind: 'highlight', color: 'yellow', text: 'verse ' + n, start: 0, created: 300, updated: 300 }];
    MARKS = { 'bible:john:3:16': part(16), 'bible:john:3:14': part(14), 'bible:john:3:15': part(15) };
    globalThis._bookmarkSourceLabel = _bookmarkSourceLabel;
    globalThis._bookmarkSourceEndpoint = _bookmarkSourceEndpoint;
    const onNavigateToSource = vi.fn();
    try {
      show({ onNavigateToSource });
      const row = document.querySelector('.hlx-row');
      expect(row.textContent).toContain('verse 14 verse 15 verse 16');
      expect(row.querySelector('.hlx-meta').textContent.replace(/\u00a0/g, ' ')).toMatch(/John 3:14-16$/);
      fireEvent.click(row);
      expect(onNavigateToSource.mock.calls[0][0]).toMatchObject({ key: 'bible:john:3:14', verse: 14, text: 'verse 14' });
    } finally { delete globalThis._bookmarkSourceEndpoint; }
  });
});

describe('HighlightsScreen — a letter that left the app (matthew-15)', () => {
  it('its marks stay in the list, by name and in their words, and a tap still asks for the place', () => {
    globalThis._bookmarkSourceLabel = _bookmarkSourceLabel;
    globalThis._bookmarkSourceEndpoint = _bookmarkSourceEndpoint;
    MARKS = { 'letter:woe-to-dallas:3': MARKS['bible:john:3:16'] };
    const onNavigateToSource = vi.fn();
    try {
      show({ onNavigateToSource });
      const row = document.querySelector('.hlx-row');
      expect(row.textContent).toContain('For God so loved the world');
      expect(row.querySelector('.hlx-meta').textContent).toContain('Woe To Dallas');
      fireEvent.click(row);
      expect(onNavigateToSource.mock.calls[0][0]).toMatchObject({ key: 'letter:woe-to-dallas:3', letterId: 'woe-to-dallas', screen: null });
    } finally { delete globalThis._bookmarkSourceEndpoint; }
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
  const menus = () => screen.getAllByRole('button', { name: /^Highlight options/ });
  beforeEach(() => { globalThis.__showAnnChip = vi.fn(); globalThis.__openNote = vi.fn(); });
  afterEach(() => { delete globalThis.__showAnnChip; delete globalThis.__openNote; });

  it('opens what a tap on the mark in the text opens', () => {
    show();
    expect(new Set(menus().map((b) => b.getAttribute('aria-label'))).size, 'each says which highlight').toBe(2);
    fireEvent.click(menus()[1]);   // oldest last: Psalm 23, no note
    expect(globalThis.__showAnnChip.mock.calls[0].slice(2)).toEqual(['bible:psalms:23:1', 'g1']);
    expect(globalThis.__openNote).not.toHaveBeenCalled();
  });
  it('a highlight that holds a note says so and opens the note', () => {
    show();
    const rows = [...document.querySelectorAll('.hlx-meta')].map((r) => r.textContent.replace(/\u00a0/g, ' '));
    expect(rows).toEqual(['bible:john:3:16 · With a note', 'bible:psalms:23:1']);
    fireEvent.click(menus()[0]);
    expect(globalThis.__openNote).toHaveBeenCalledWith('g2');
    expect(globalThis.__showAnnChip).not.toHaveBeenCalled();
  });
  it('a highlight given another color today stays where it was marked', () => {
    MARKS['bible:psalms:23:1'][0].updated = 900;
    show();
    expect(document.querySelector('.hlx-row').textContent).toContain('For God so loved the world');
  });
});
