/* FootnoteListSection.test.jsx: the list at a page's end. A tap opens a note where it stands; the reader's own folding is kept. */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { FootnoteListSection } from './FootnoteListSection.jsx';
import { setReadingHost } from '../../utils/reading-list.js';
import { _forgetViewsForTests } from '../../utils/tab-view.js';
import { captureAnchor } from '../../utils/scroll-place.js';
import { splitCompoundRef } from '../../data/scripture-resolution.js';
import { translationLines } from '../../../../../../../tools/translation-lines.js';

/** @type {Record<string, any>} */
const NOTES = {
  1: { type: 'scripture', ref: 'John 3:16' },
  2: { type: 'scripture', ref: 'Matthew 19:14 (CJB)' },
  3: { type: 'note', text: 'A word on the word, as in Acts 17:30.' },
  4: { type: 'scripture', ref: 'Joel 2:28, Acts 2:17' },
};
const VERSES = {
  'John 3:16': 'For God so loved the world.', 'Matthew 19:14 (CJB)': 'Let the children come.',
  'Joel 2:28, Acts 2:17': 'Joel 2:28 — And it shall come. | Acts 2:17 — In the last days.',
};
const w = /** @type {any} */ (globalThis);
/** @type {any[]} */
let before;
beforeAll(async () => {   // a classic script: the reference parser's book names
  before = [w.VotSearchData, w.splitCompoundRef, w.TRANSLATION_OPTIONS];
  // @ts-ignore: it has no types
  await import('../../../search-data.js');
  w.splitCompoundRef = splitCompoundRef;
  w.TRANSLATION_OPTIONS = translationLines();
});
afterAll(() => { [w.VotSearchData, w.splitCompoundRef, w.TRANSLATION_OPTIONS] = before; });
let pages = 0;
const mount = ({ footnotes = NOTES, page = 'p' + (pages += 1) } = {}) => {
  const did = { onRef: vi.fn(), onSeeInText: vi.fn(), onGoToRef: vi.fn(), onInAppLink: vi.fn() };
  const r = render(
    <div className="screen-scroll">
      <p>Words<span className="fn-ref" data-fn-num="1">1</span></p>
      <FootnoteListSection page={page} footnotes={footnotes} lookup={(ref) => VERSES[ref] || null} {...did} />
    </div>);
  return { ...r, ...did, page, rows: [...r.container.querySelectorAll('.footnote-list-item')] };
};
const isOpen = (row) => row.hasAttribute('data-open');
const head = (row) => row.querySelector('.footnote-list-head');
const words = (row) => row.querySelector('.footnote-list-words');
const acts = (row) => [...row.querySelectorAll('.note-act')].map((b) => b.textContent);
const press = (row, label) => fireEvent.click([...row.querySelectorAll('.note-act')].find((b) => b.textContent === label));
/** @type {any[]} */
let tabs = [];
let at = 0;
beforeEach(() => {
  _forgetViewsForTests();
  tabs = [{ id: 't1' }, { id: 't2' }]; at = 0;
  setReadingHost({ tab: () => tabs[at], patch: (p) => { tabs = tabs.map((t, i) => (i === at ? { ...t, ...(typeof p === 'function' ? p(t) : p) } : t)); } });
});
afterEach(() => { cleanup(); setReadingHost(null); document.getSelection().removeAllRanges(); });

describe('FootnoteListSection', () => {
  it('folded, a note is its number, its name and its words; only an edition that is not the NKJV is named', () => {
    const { rows } = mount();
    expect(rows.map((r) => [head(r).textContent, words(r).textContent])).toEqual([
      ['1John 3:16', 'For God so loved the world.'],
      ['2Matthew 19:14 CJB', 'Let the children come.'],
      ['3', 'A word on the word, as in Acts 17:30.'],
      ['4Joel 2:28, Acts 2:17', 'Joel 2:28And it shall come.Acts 2:17In the last days.'],
    ]);
    // one control a note while it is folded: nothing to land on by keyboard that is out of sight
    rows.forEach((r) => expect(r.querySelectorAll('button, a, [role="link"], [tabindex]')).toHaveLength(1));
  });
  it('a tap anywhere on a folded note opens it in place; its name folds it, its words never do', () => {
    const { rows } = mount();
    fireEvent.click(words(rows[1]));
    expect(rows.map(isOpen)).toEqual([false, true, false, false]);
    fireEvent.click(words(rows[0]));
    expect(rows.map(isOpen)).toEqual([true, true, false, false]);   // each on its own
    fireEvent.click(words(rows[1]));
    expect(isOpen(rows[1])).toBe(true);
    fireEvent.click(head(rows[1]).querySelector('.footnote-list-name'));
    expect(rows.map(isOpen)).toEqual([true, false, false, false]);
  });
  it('the arrow is the control: it says which note, and whether it is open', () => {
    const { rows, getByRole } = mount();
    const fold = getByRole('button', { name: 'Footnote 1, John 3:16' });
    expect(rows[0].querySelector('.footnote-list-name').getAttribute('aria-hidden')).toBe('true');   // said once, by the arrow
    expect(fold.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(fold);
    expect(fold.getAttribute('aria-expanded')).toBe('true');
    expect(isOpen(rows[0])).toBe(true);
    fireEvent.click(fold);
    expect(isOpen(rows[0])).toBe(false);
    expect(getByRole('button', { name: 'Footnote 3' })).toBeTruthy();
  });
  it('open, it has what the card has, and the way to its number where the text has one', () => {
    const { rows, onSeeInText, onRef } = mount();
    expect(acts(rows[0])).toEqual([]);
    rows.forEach((r) => fireEvent.click(r));
    expect(acts(rows[0])).toEqual(expect.arrayContaining(['Read chapter', 'Compare', 'In the text']));
    expect(acts(rows[1])).not.toContain('In the text');
    press(rows[0], 'In the text');
    expect(onSeeInText).toHaveBeenCalledWith('1');
    expect(isOpen(rows[0])).toBe(true);
    fireEvent.click(rows[2].querySelector('.fn-note-ref'));   // a reference inside a note's words
    expect(onRef).toHaveBeenCalledWith('Acts 17:30');
    expect(rows[3].querySelectorAll('button.note-card-passage')).toHaveLength(2);   // each passage opens its own chapter
  });
  it('"Expand all" opens every note, then collapses them; one note has no such button', () => {
    const { rows, container } = mount();
    const all = () => container.querySelector('.footnote-list-all');
    fireEvent.click(rows[0]);
    expect(all().textContent).toBe('Expand all');
    fireEvent.click(all());
    expect(rows.every(isOpen)).toBe(true);
    expect(all().textContent).toBe('Collapse all');
    fireEvent.click(all());
    expect(rows.some(isOpen)).toBe(false);
    cleanup();
    const one = mount({ footnotes: { 1: NOTES[1] } });
    expect(one.getByRole('heading').textContent).toBe('Footnote');
    expect(one.container.querySelector('.footnote-list-all')).toBeNull();
    cleanup();
    expect(mount({ footnotes: {} }).container.querySelector('.footnote-list')).toBeNull();
  });
  it('coming back to the page finds the notes as they were left; another page has its own', () => {
    const { rows, page } = mount();
    fireEvent.click(rows[2]);
    cleanup();
    expect(mount({ page }).rows.map(isOpen)).toEqual([false, false, true, false]);
    cleanup();
    expect(mount().rows.some(isOpen)).toBe(false);
  });
  // A reader deep in the opened footnotes came back from a reload (an update, Chrome dropping the page while the phone
  // was locked) to a list folded shut and a place a thousand px away (12-22).
  it('a reload finds them as they were left too, and another tab has its own', () => {
    vi.useFakeTimers();
    try {
      const { rows, page } = mount();
      fireEvent.click(rows[2]); fireEvent.click(rows[0]);
      vi.advanceTimersByTime(400);
      cleanup(); tabs = JSON.parse(JSON.stringify(tabs)); _forgetViewsForTests();
      expect(mount({ page }).rows.map(isOpen)).toEqual([true, false, true, false]);
      cleanup(); at = 1;
      expect(mount({ page }).rows.some(isOpen)).toBe(false);
    } finally { vi.useRealTimers(); }
  });
  it('keeps the last few pages only, and nothing for a list folded shut', () => {
    vi.useFakeTimers();
    try {
      for (let i = 0; i < 30; i++) { fireEvent.click(mount({ page: 'many-' + i }).rows[1]); cleanup(); }
      vi.advanceTimersByTime(400);
      expect(Object.keys(tabs[0].views.footnotes)).toHaveLength(12);
      expect(Object.keys(tabs[0].views.footnotes)).toContain('many-29');
      fireEvent.click(head(mount({ page: 'many-29' }).rows[1]).querySelector('.footnote-list-name'));
      vi.advanceTimersByTime(400);
      expect(Object.keys(tabs[0].views.footnotes)).not.toContain('many-29');
    } finally { vi.useRealTimers(); }
  });
  it('a place in the footnotes is kept by the note, not by the letter\'s last paragraph', () => {
    const { container, rows } = mount();
    const box = (/** @type {Element} */ el, top, height) => { el.getBoundingClientRect = () => /** @type {any} */ ({ top, bottom: top + height, height, width: 300, left: 0, right: 300 }); };
    const col = container.querySelector('.screen-scroll');
    box(col, 0, 600);
    rows.forEach((r, i) => box(r, i * 200 - 250, 200));   // the second one is at the top, 50 px of it gone
    expect(captureAnchor(col)).toMatchObject({ anchorKey: 'footnote 2', anchorOff: 50 });
  });
  it('a click that ends a selection copies; it opens nothing. A copied verse names itself', () => {
    const { rows } = mount();
    document.getSelection().selectAllChildren(words(rows[0]));
    fireEvent.click(rows[0]);
    expect(isOpen(rows[0])).toBe(false);
    expect(rows[1].querySelector('.note-card-words').getAttribute('data-copy-ref')).toContain('Matthew 19:14');
    expect(rows[2].querySelector('.note-card-words').hasAttribute('data-copy-ref')).toBe(false);
  });
  it('only a note that would hide something is cut', () => {
    const tall = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function () { return this.textContent.startsWith('For God') ? 300 : 0; });
    const { rows } = mount();
    const cut = () => rows.map((r) => words(r).hasAttribute('data-long'));
    expect(cut()).toEqual([true, false, false, false]);
    fireEvent.click(rows[1]); fireEvent.click(head(rows[1]));
    expect(cut()).toEqual([true, false, false, false]);
    tall.mockRestore();
  });
  it('nothing is measured through the motion of a note opening or folding, and a second tap takes it over', () => {
    /** @type {any} */
    let sized = null;
    /** @type {any[]} */
    const moves = [];
    const proto = /** @type {any} */ (Element.prototype);
    vi.stubGlobal('ResizeObserver', class { constructor(cb) { sized = cb; } observe() {} disconnect() {} });
    proto.animate = () => { const a = { playState: 'running', cancel() { a.playState = 'idle'; } }; moves.push(a); return a; };
    const { rows } = mount();
    const tall = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(300);
    fireEvent.click(rows[0]);
    tall.mockReturnValue(0);
    sized();   // the words inside have just been set another way
    expect(words(rows[1]).hasAttribute('data-long')).toBe(true);
    fireEvent.click(head(rows[0]));
    expect(moves.map((a) => a.playState)).toEqual(['idle', 'idle', 'running', 'running']);
    moves.forEach((a) => { a.playState = 'finished'; });
    sized();
    expect(words(rows[1]).hasAttribute('data-long')).toBe(false);
    delete proto.animate; tall.mockRestore(); vi.unstubAllGlobals();
  });
  it('the words changing size (a late font, another text size) measures again', () => {
    /** @type {any} */
    let sized = null;
    const seen = [];
    vi.stubGlobal('ResizeObserver', class { constructor(cb) { sized = cb; } observe(el) { seen.push(el); } disconnect() {} });
    const { rows } = mount();
    expect(seen).toEqual(rows.map((r) => words(r).firstElementChild));   // not the box the cut resizes: that would never settle
    const tall = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(300);
    sized();
    expect(rows.every((r) => words(r).hasAttribute('data-long'))).toBe(true);
    tall.mockRestore(); vi.unstubAllGlobals();
  });
});
