// @ts-nocheck: reads the data files with node:fs
/* What stands around a verse (12-22): from the sheet a tap raises, its related verses, the letters that quote it and the
   verse in the other translations, one sheet with three lists. The files the app loads by itself are put on window. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, screen, fireEvent, within } from '@testing-library/react';
import ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SelectionToolbar } from './SelectionToolbar.jsx';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../../data');
const fileGlobal = (/** @type {string} */ name, /** @type {string} */ id) => new Function(readFileSync(DATA + '/' + name, 'utf8') + '; return ' + id + ';')();
const RELATED = fileGlobal('verse-related.js', 'VERSE_RELATED'), CITES = fileGlobal('verse-cites.js', 'VERSE_CITES');
const book = (/** @type {string} */ id, /** @type {string} */ title, /** @type {number} */ num, /** @type {any[]} */ verses) => ({ id, title, chapters: [{ num, sections: [{ verses }] }] });
const BOOKS = {
  john: book('john', 'John', 3, [{ n: 16, text: 'For God so loved the world' }, { n: 17, text: 'For God did not send His Son' }]),
  romans: book('romans', 'Romans', 5, [{ n: 8, text: 'But God demonstrates His own love toward us' }]),
};
const w = /** @type {any} */ (window), g = /** @type {any} */ (globalThis);
const NAMES = ['VERSE_RELATED', 'VERSE_CITES', '__ALL_BOOKS', '__openScriptureWeb', 'HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'SheetHandle', 'useFocusTrap', 'useModalRegistry', 'ReactDOM'];
/** @type {Record<string, PropertyDescriptor | undefined>} */
let saved = {};
/** @type {any} */
let onNavigate;

beforeEach(() => {
  vi.useFakeTimers();
  saved = Object.fromEntries(NAMES.map((n) => [n, Object.getOwnPropertyDescriptor(w, n)]));
  Object.assign(g, {
    VERSE_RELATED: RELATED, VERSE_CITES: CITES, __ALL_BOOKS: BOOKS, ReactDOM, HL_COLORS: ['yellow'], HighlightStore: { get: () => [] },
    AnnotationStore: { get: () => [], getByGroup: () => [], subscribe: () => () => {} }, NoteStore: { get: () => null },
    SheetHandle: (/** @type {any} */ { onClose }) => <button type="button" onClick={onClose}>Close</button>,
    useFocusTrap: () => ({ current: null }), useModalRegistry: () => {},
  });
  onNavigate = vi.fn();
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => {});   // jsdom drops the selection as focus moves
});
afterEach(() => {
  cleanup();
  const s = window.getSelection(); if (s) s.removeAllRanges();
  for (const n of NAMES) { delete g[n]; const d = saved[n]; if (d) Object.defineProperty(w, n, d); }
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The page with a verse on it, tapped. */
function tapped(/** @type {string} */ key, /** @type {string} */ text) {
  render(<><div className="screen-scroll"><div className="verses-block"><span className="verse"><span data-hl-key={key}>{text}</span></span></div></div>
    <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} onNavigate={onNavigate} /></>);
  const el = /** @type {HTMLElement} */ (document.querySelector('[data-hl-key]'));
  const send = (/** @type {string} */ type) => {
    const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 50, clientY: 50, detail: 1 });
    Object.defineProperty(ev, 'pointerType', { value: 'touch' });
    el.dispatchEvent(ev);
  };
  act(() => { send('pointerdown'); send('pointerup'); send('click'); });
  act(() => { vi.advanceTimersByTime(300); });
}
const tile = (/** @type {RegExp} */ name) => within(screen.getByRole('toolbar')).getByRole('button', { name });
const sheet = () => screen.queryByRole('dialog', { name: /^John 3:16$/ });
const inSheet = () => within(/** @type {HTMLElement} */ (sheet()));

describe('the lists around a verse', () => {
  it('Related verses: each written out, and one opens with the verse it was opened from', () => {
    tapped('bible:john:3:16', 'For God so loved the world');
    fireEvent.click(tile(/^Related verses$/));
    expect(screen.queryByRole('toolbar'), 'one sheet at a time').toBeNull();
    const row = inSheet().getByRole('button', { name: /^Romans 5:8/ });
    expect(row.textContent).toContain('But God demonstrates His own love toward us');
    expect(sheet().textContent).toContain('OpenBible.info');
    fireEvent.click(row);
    expect(onNavigate).toHaveBeenCalledWith({ type: 'bible', bookId: 'romans', chapter: 5, verse: 8, verseEnd: 8 }, { sourceLetterTitle: 'John 3:16' });
    expect(sheet()).toBeNull();
  });

  it('the Scripture Web opens on the verse from the foot of that list, where the page has a door', () => {
    const open = vi.fn(() => true);
    w.__openScriptureWeb = open;
    tapped('bible:john:3:16', 'For God so loved the world');
    fireEvent.click(tile(/^Related verses$/));
    fireEvent.click(inSheet().getByRole('button', { name: 'See it in the Scripture Web' }));
    expect(open).toHaveBeenCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16 } });   // to go there: no check
    expect(sheet()).toBeNull();
  });

  it('the tile says how many letters quote it, and the list has as many; with none it cannot be pressed', () => {
    tapped('bible:john:3:16', 'For God so loved the world');
    const n = Number(/^(\d+) letters$/.exec(tile(/letters?$/).textContent || '')?.[1]);
    expect(n).toBeGreaterThan(1);
    fireEvent.click(tile(/letters?$/));
    expect(sheet().querySelectorAll('.verse-sheet-row')).toHaveLength(n);
    cleanup();
    tapped('bible:1-chronicles:1:2', 'Cainan, Mahalalel, Jared');
    expect(/** @type {HTMLButtonElement} */ (tile(/^No letters$/)).disabled).toBe(true);
  });

  it('Compare: the NKJV first, and from one list to another in the same sheet', async () => {
    tapped('bible:john:3:16', 'For God so loved the world');
    fireEvent.click(tile(/^Compare translations$/));
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    const first = /** @type {HTMLElement} */ (sheet().querySelector('.sc-compare-row'));
    expect(first.textContent).toContain('NKJV');
    expect(first.textContent).toContain('For God so loved the world');
    fireEvent.click(inSheet().getByRole('radio', { name: 'Related verses' }));
    expect(inSheet().getByRole('button', { name: /^Romans 5:8/ })).toBeTruthy();
    fireEvent.click(inSheet().getByRole('button', { name: 'Close' }));
    expect(sheet()).toBeNull();
  });
});
