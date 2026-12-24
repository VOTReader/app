// @ts-nocheck
/* ov3-write: the end of a letter or a chapter says what he wrote about it, and the ⋯ menu begins an entry about it. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { JournalHere, JournalHereMenu } from './JournalHere.jsx';
import { readJournal } from '../../utils/journal-here.js';
import { pageMenu } from '../../utils/page-menu.js';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { PageContext } from '../pager/page-context.js';

const g = globalThis, card = { type: 'chapter-card', bookId: 'john', chapter: 15 }, from = { sourceLetterTitle: 'John 15' };
let list;
beforeEach(() => {
  list = [];
  g.JournalHelpers = JournalHelpers;
  g.JournalStore = { all: () => list.slice(), isReady: () => true, subscribe: () => () => {}, getVersion: () => 1 };
  readJournal();
});
afterEach(() => { cleanup(); delete g.JournalStore; delete g.JournalHelpers; });
const fill = (n) => { list = Array.from({ length: n }, (_, i) => ({ id: 'e' + i, title: 'Entry ' + i, blocks: [card], created: new Date(2024, i, 2).getTime(), updated: 1 })); };
const rows = (el) => [...el.querySelectorAll('.ui-row-title')].map((x) => x.textContent);

describe('In your journal', () => {
  it('nothing written, nothing drawn', () => {
    expect(render(<JournalHere card={card} from={from} onNavigateToLink={() => {}} alone />).container.innerHTML).toBe('');
  });
  it('his entries, newest first, each opened with this page as the way back', () => {
    fill(2);
    const go = vi.fn(), write = vi.fn(), { container } = render(<JournalHere card={card} from={from} onNavigateToLink={go} onWriteInJournal={write} alone />);
    expect(rows(container)).toEqual(['Entry 1', 'Entry 0']);
    fireEvent.click(screen.getByText('Entry 0'));
    expect(go).toHaveBeenCalledWith({ type: 'journal', entryId: 'e0' }, from);
    fireEvent.click(screen.getByText('New entry'));
    expect(write).toHaveBeenCalledWith(card, from);
  });
  it('three of many, the rest a tap away; four are shown', () => {
    fill(6);
    const { container } = render(<JournalHere card={card} from={from} onNavigateToLink={() => {}} />);
    expect(rows(container)).toHaveLength(3);
    fireEvent.click(screen.getByText('Show all 6 entries'));
    expect(rows(container)).toHaveLength(6);
    cleanup(); fill(4);
    expect(rows(render(<JournalHere card={{ ...card }} from={from} onNavigateToLink={() => {}} />).container)).toHaveLength(4);
  });
  it('the menu goes on with the entry begun here today; New entry begins one all the same', () => {
    fill(1);
    const write = vi.fn();
    render(<PageContext.Provider value={{ active: true }}><JournalHere card={card} from={from} onNavigateToLink={() => {}} onWriteInJournal={write} /><JournalHereMenu card={card} from={from} onWriteInJournal={write} /></PageContext.Provider>);
    pageMenu()[0].onSelect();
    expect(write).toHaveBeenLastCalledWith(card, from, undefined);
    list = [{ ...list[0], id: 'today', created: Date.now() }];
    pageMenu()[0].onSelect();
    expect(write).toHaveBeenLastCalledWith(card, from, 'today');
    fireEvent.click(screen.getByText('New entry'));
    expect(write).toHaveBeenLastCalledWith(card, from);
  });
  it('a page without a card (Hidden Manna) has neither the list nor the menu row; a page beside has no menu row', () => {
    fill(2);
    const both = (c, active) => render(<PageContext.Provider value={{ active }}><JournalHere card={c} from={from} onNavigateToLink={() => {}} /><JournalHereMenu card={c} from={from} onWriteInJournal={() => {}} /></PageContext.Provider>).container;
    expect(both(null, true).innerHTML).toBe(''); expect(pageMenu()).toBeNull(); cleanup();
    both(card, false); expect(pageMenu()).toBeNull(); cleanup();
    both(card, true); expect(pageMenu().map((i) => i.label)).toEqual(['Write in your journal']);
  });
});
