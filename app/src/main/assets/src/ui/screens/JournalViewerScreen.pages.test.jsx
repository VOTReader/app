/* An entry read like a page of a notebook: the places written in it open, and its end turns to the page before and after. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { JournalViewerScreen } from './JournalViewerScreen.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';

const w = /** @type {any} */ (window);
const day = (/** @type {number} */ d) => new Date(new Date().getFullYear(), 9, d, 19, 0).getTime();
const page = (/** @type {string} */ id, /** @type {string} */ title, /** @type {number} */ created, /** @type {number} */ updated, text = 'Words.') =>
  ({ id, title, created, updated, tags: [], blocks: [{ id: 'b' + id, type: 'p', text }] });
const WORDS = 'Read **Isaiah 40:31** and Ps 23:1 aloud; at 9:30 we stopped.';
const PAGES = [page('a', 'First', day(1), day(30)), page('b', 'Second', day(2), day(2), WORDS), page('c', '', day(3), day(3), 'No title here')];

beforeEach(() => {
  w.ScreenLayout = (/** @type {any} */ { children }) => <div>{children}</div>;
  // as the store gives them: by the last change
  w.JournalStore = { subscribe: () => () => {}, getVersion: () => 1, get: (/** @type {string} */ id) => PAGES.find((e) => e.id === id) || null, all: () => PAGES.slice().sort((x, y) => y.updated - x.updated) };
  w.JournalHelpers = JournalHelpers;
});
afterEach(() => { cleanup(); for (const k of ['ScreenLayout', 'JournalStore', 'JournalHelpers']) delete w[k]; });

const cards = () => [...document.querySelectorAll('.jrn-turn .bottom-nav-card')].map((c) => c.textContent);

describe('an entry, read', () => {
  it('a place written in it opens, and the words stay letter for letter', () => {
    const go = vi.fn();
    render(<JournalViewerScreen entryId="b" onBack={() => {}} onEdit={() => {}} onNavigateToLink={go} />);
    expect(/** @type {HTMLElement} */ (document.querySelector('.jrn-p')).textContent).toBe(WORDS.replace(/\*/g, ''));
    expect([...document.querySelectorAll('.written-ref')].map((r) => r.textContent)).toEqual(['Isaiah 40:31', 'Ps 23:1']);
    fireEvent.click(screen.getByText('Isaiah 40:31'));
    fireEvent.keyDown(screen.getByText('Ps 23:1'), { key: 'Enter' });
    expect(go.mock.calls.map((c) => c[0])).toEqual([{ type: 'bible', bookId: 'isaiah', chapter: 40, verse: 31 }, { type: 'bible', bookId: 'psalms', chapter: 23, verse: 1 }]);
    expect(go.mock.calls[0][1]).toEqual({ sourceLetterTitle: 'Journal · Second' });
  });
  it('its end turns to the pages beside it, by the day they were written', () => {
    const open = vi.fn();
    render(<JournalViewerScreen entryId="b" onBack={() => {}} onEdit={() => {}} onTurnTo={open} />);
    expect(cards()).toEqual(['Earlier · Oct 1First', 'Later · Oct 3No title here']);
    fireEvent.click(screen.getByText('First'));
    expect(open).toHaveBeenCalledWith('a');
  });
  it('a page turned to is read from its title: the focus is no longer on the card at its foot', () => {
    w.ScreenLayout = (/** @type {any} */ { children }) => <div className="screen-layout">{children}</div>;
    const Journal = () => { const [id, setId] = React.useState('a'); return <JournalViewerScreen entryId={id} onBack={() => {}} onEdit={() => {}} onTurnTo={setId} />; };
    render(<Journal />);
    const later = /** @type {HTMLElement} */ (document.querySelector('.bottom-nav-card.next'));
    later.focus();
    fireEvent.click(later);
    expect(/** @type {HTMLElement} */ (document.activeElement).tagName + ' ' + /** @type {HTMLElement} */ (document.activeElement).textContent).toBe('H1 Second');
  });
  it('the first page has only a later one', () => {
    render(<JournalViewerScreen entryId="a" onBack={() => {}} onEdit={() => {}} onTurnTo={() => {}} />);
    expect(cards()).toEqual(['Later · Oct 2Second']);
  });
});
