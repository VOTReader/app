// @ts-nocheck — free-var globals stubbed per test (bundle-d)
/* intuit-fix #61: every scripture footnote in the end-of-page list carried two full-width cards (Go to Scripture,
   Show in Scripture Web), each repeating the reference printed just above. The list now gives each footnote one
   line of two small links under its verse; the footnote SHEET keeps its cards. */
import { describe, it, expect, vi, afterEach, beforeAll, afterAll, beforeEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { FootnoteListSection } from './FootnoteListSection.jsx';
import { GoToRefButton } from './GoToRefButton.jsx';
import { parseRefStr, splitCompoundRef, findBook } from '../../data/scripture-resolution.js';

const g = globalThis;
let prevData;
beforeAll(async () => { prevData = window.VotSearchData; await import('../../../search-data.js'); });
afterAll(() => { window.VotSearchData = prevData; });
beforeEach(() => {
  g.parseRefStr = parseRefStr; g.splitCompoundRef = splitCompoundRef; g.findBook = findBook;
  window.BOOKS = { matthew: { id: 'matthew', title: 'Matthew' }, romans: { id: 'romans', title: 'Romans' }, ezekiel: { id: 'ezekiel', title: 'Ezekiel' } };
  g.lookupVersesFromBooks = () => 'Verse text';
  g.ExpandableVerse = () => null;
  g.InAppLinkButton = () => null;
  g._fnTextRedundantWithLink = () => false;
  g.GoToRefButton = GoToRefButton;
  window.__openScriptureWeb = vi.fn(() => true);
});
afterEach(() => {
  cleanup();
  for (const k of ['parseRefStr', 'splitCompoundRef', 'findBook', 'lookupVersesFromBooks', 'ExpandableVerse', 'InAppLinkButton', '_fnTextRedundantWithLink', 'GoToRefButton']) delete g[k];
  delete window.BOOKS; delete window.__openScriptureWeb;
});

const list = (footnotes, onGo = vi.fn()) => render(<FootnoteListSection footnotes={footnotes} nkjv={{}} onInAppLink={() => {}} onGoToRef={onGo} />);

describe('Footnote list: one line of small links, not two cards (intuit-fix #61)', () => {
  it('a one-passage footnote gets "Go to Scripture" and "Show in Scripture Web" on one line, no cards', () => {
    const onGo = vi.fn();
    const { container } = list({ 1: { type: 'scripture', ref: 'Matthew 19:14 (CJB)' } }, onGo);
    expect(container.querySelector('.fn-sheet-link-btn')).toBeNull();
    const acts = container.querySelectorAll('.footnote-list-acts .fn-list-act');
    expect([...acts].map((a) => a.textContent)).toEqual(['Go to Scripture', 'Show in Scripture Web']);
    expect(acts[0].getAttribute('aria-label')).toBe('Go to Matthew 19:14');
    fireEvent.click(acts[0]);
    expect(onGo).toHaveBeenCalledWith({ type: 'bible', bookId: 'matthew', chapter: 19, verse: 14 });
    fireEvent.click(acts[1]);
    expect(window.__openScriptureWeb).toHaveBeenLastCalledWith({ verse: { bookId: 'matthew', chapter: 19, verse: 14 } });
  });

  it('a footnote citing several passages names each one as its own small link', () => {
    const { container } = list({ 1: { type: 'scripture', ref: 'Romans 6:23, Ezekiel 18:4' } });
    expect(container.querySelector('.fn-sheet-link-btn')).toBeNull();
    const gos = [...container.querySelectorAll('.footnote-list-acts .sc-sheet-goto-btn')].map((a) => a.textContent);
    expect(gos).toEqual(['Romans 6:23', 'Ezekiel 18:4']);
    expect(container.querySelector('.footnote-list-acts [data-door="web"]')).not.toBeNull();
  });
});
