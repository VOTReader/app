/* VersePickerScreen — SHEETS-UX 2026-07-12 footer + breadcrumb.
   ─────────────────────────────────────────────────────────────────
   Pins: (1) the step breadcrumb ("Linking from …"); (2) the header no longer
   carries the ambiguous ✓ (which silently cancelled when nothing was
   selected — the old dead-end); (3) the footer primary is DISABLED until a
   selection exists, then enables to "Link these verses" and confirms.
   Reads bare globals, so we stub them. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { VersePickerScreen } from './VersePickerScreen.jsx';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';

function stubGlobals() {
  window._allBooks = () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: [{ n: 1, text: 'In the beginning God created the heavens and the earth.' }, { n: 2, text: 'And the earth was without form.' }] }] } });
  window._matthew = () => null;
  window.snapSelectionRange = (_el, _t, s, e) => ({ start: s, end: e });
  window.buildSourceEndpoint = () => ({ key: 's', label: 'src' });
  window.persistLink = vi.fn(() => ({ id: 'lnk1' }));
}

afterEach(() => {
  cleanup();
  ['_allBooks', '_matthew', 'snapSelectionRange', 'buildSourceEndpoint', 'persistLink'].forEach(k => delete window[k]);
});

const refineRequest = {
  target: { type: 'bible', bookId: 'genesis', chapter: 1, label: 'Genesis 1', key: 'bible:genesis:1' },
  item: { title: 'Genesis' },
};
const baseProps = {
  refineRequest,
  sourceKey: 'bible:john:3:16', sourceLabel: 'John 3:16',
  sourceStart: undefined, sourceEnd: undefined, sourceText: '',
  onClose: () => {}, returnTargetInsteadOfLink: false,
};

describe('VersePickerScreen breadcrumb + footer', () => {
  it('shows the link-flow breadcrumb', () => {
    stubGlobals();
    render(<VersePickerScreen {...baseProps} />);
    expect(screen.getByText(/^Linking from John 3:16/)).toBeTruthy();
  });

  it('has no ambiguous header ✓ (the old silent-cancel dead-end is gone)', () => {
    stubGlobals();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    expect(container.querySelector('.picker-confirm')).toBeNull();
  });

  it('footer starts DISABLED with an instructional label', () => {
    stubGlobals();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const btn = /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toBe('Tap a verse first');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Back' }));
  });

  // Sweep low (mw10): the verse number (the hint's 'tap a verse number to grab the whole verse') took
  // no focus and no key, so a keyboard reader had no way to pick a verse.
  it('a verse number is a keyboard control: Enter picks the whole verse', () => {
    stubGlobals();
    const { container } = render(<VersePickerScreen {...baseProps} onClose={vi.fn()} />);
    const num = /** @type {HTMLElement} */ (container.querySelector('.picker-verse-num'));
    expect(num.getAttribute('role')).toBe('button');
    expect(num.tabIndex).toBe(0);
    expect(num.getAttribute('aria-label')).toMatch(/^Select verse \d+$/);
    fireEvent.keyDown(num, { key: 'Enter' });
    const btn = /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
    expect(btn.disabled).toBe(false);
  });

  it('tapping a verse number enables the footer + confirms the link', () => {
    stubGlobals();
    const onClose = vi.fn();
    const { container } = render(<VersePickerScreen {...baseProps} onClose={onClose} />);
    fireEvent.click(container.querySelector('.picker-verse-num'));
    const btn = /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
    expect(btn.disabled).toBe(false);
    expect(btn.textContent).toMatch(/^Link to /);
    fireEvent.click(btn);
    expect(window.persistLink).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledWith({ id: 'lnk1' });
  });

  it('journal (return-target) mode labels the footer "Add these verses"', () => {
    stubGlobals();
    const onClose = vi.fn();
    const { container } = render(<VersePickerScreen {...baseProps} returnTargetInsteadOfLink={true} onClose={onClose} />);
    fireEvent.click(container.querySelector('.picker-verse-num'));
    const btn = container.querySelector('.picker-footer-btn');
    expect(btn.textContent).toMatch(/^Insert /);
    fireEvent.click(btn);
    // return-target mode hands the refined target back through onClose, no link persisted
    expect(window.persistLink).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

/* ── SESSION-2 (UX-BATCH-2026-07-12): verse filter + selectionchange ── */

describe('VersePickerScreen find + selectionchange', () => {
  it('the verse filter narrows the list live and clears back to the full chapter', () => {
    stubGlobals();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    expect(container.querySelectorAll('.picker-verse-selectable').length).toBe(2);
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'without form' } });
    expect(container.querySelectorAll('.picker-verse-selectable').length).toBe(1);
    expect(container.querySelector('.picker-find-count').textContent).toBe('1 of 2');
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: '' } });
    expect(container.querySelectorAll('.picker-verse-selectable').length).toBe(2);
  });

  // A reader of the Reina-Valera chose in the NKJV, could not find a verse by the words he knows, and his journal got the English.
  it('shows the chapter in the reader\u2019s own Bible, finds a verse by its words, and hands them on', () => {
    stubGlobals();
    window.BIBLE_RVR = { genesis: { 1: [{ n: 1, text: 'En el principio cre\u00f3 Dios los cielos y la tierra.' }, { n: 2, text: 'Y la tierra estaba desordenada y vac\u00eda.' }] } };
    /** @type {any} */ (window).StateStore = { get: () => ({ settings: { translation: 'rvr' } }) };
    try {
      const onClose = vi.fn();
      const { container } = render(<VersePickerScreen {...baseProps} returnTargetInsteadOfLink onClose={onClose} />);
      fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'vacia' } });
      expect([...container.querySelectorAll('.picker-verse-text')].map((v) => v.textContent)).toEqual(['Y la tierra estaba desordenada y vac\u00eda.']);
      fireEvent.click(container.querySelector('.picker-verse-num'));
      fireEvent.click(container.querySelector('.picker-footer-btn'));
      expect(onClose.mock.calls[0][0]).toMatchObject({ key: 'bible:genesis:1:2', text: 'Y la tierra estaba desordenada y vac\u00eda.' });
      expect(onClose.mock.calls[0][0].partial).toBeUndefined();   // the whole verse, by its own length
      fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: '' } });
      fireEvent.click(container.querySelector('.picker-verse-num'));   // with the verse before it: where each begins, for the day he reads another Bible
      fireEvent.click(container.querySelector('.picker-footer-btn'));
      expect(onClose.mock.calls[1][0]).toMatchObject({ verse: 1, verseEnd: 2, begins: [[1, 0], [2, 40]] });
    } finally { delete window.BIBLE_RVR; delete /** @type {any} */ (window).StateStore; }
  });
  it('a verse chosen before his Bible had come is handed on in its words, and whole', () => {
    stubGlobals();
    /** @type {any} */ (window).StateStore = { get: () => ({ settings: { translation: 'rvr' } }) };
    try {
      const onClose = vi.fn(), at = { ...baseProps.refineRequest, target: { ...baseProps.refineRequest.target, verse: 1 } };
      const { container, rerender } = render(<VersePickerScreen {...baseProps} refineRequest={at} returnTargetInsteadOfLink onClose={onClose} />);
      const said = 'En el principio cre\u00f3 Dios los cielos y la tierra, y vio Dios que todo ello era bueno.';
      window.BIBLE_RVR = { genesis: { 1: [{ n: 1, text: said }] } };
      rerender(<VersePickerScreen {...baseProps} refineRequest={at} returnTargetInsteadOfLink onClose={onClose} />);
      fireEvent.click(container.querySelector('.picker-footer-btn'));
      expect(onClose.mock.calls[0][0]).toMatchObject({ key: 'bible:genesis:1:1', text: said });
    } finally { delete window.BIBLE_RVR; delete /** @type {any} */ (window).StateStore; }
  });

  // The Septuagint lacks some verses and has no New Testament (Corbin, 2026-12-27: "We also need the septuagint").
  it('says which verses his Bible has not, on lines that cannot be found or chosen', () => {
    stubGlobals();
    const book = (title, num) => ({ title, chapters: [{ num, verses: [13, 14, 15, 16].map((n) => ({ n, text: 'nkjv ' + n })) }] });
    window._allBooks = () => ({ jeremiah: book('Jeremiah', 33), john: book('John', 3) });
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'nkjv', label: 'NKJV' }, { id: 'kjv', label: 'KJV' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint — in English' }]);
    vi.stubGlobal('BIBLE_LXX', { jeremiah: { 33: [{ n: 13, text: 'lxx 13' }, { n: 16, text: 'lxx 16' }] } });
    vi.stubGlobal('BIBLE_KJV', { john: { 3: [{ n: 16, text: 'kjv 16' }] } });
    vi.stubGlobal('StateStore', { get: () => ({ settings: { translation: 'lxx', bibleBefore: 'kjv' } }) });
    try {
      const onClose = vi.fn(), at = (bookId, chapter, verse) => ({ item: {}, target: { type: 'bible', bookId, chapter, verse, label: 'x', key: 'bible:' + bookId + ':' + chapter } });
      const { container, unmount } = render(<VersePickerScreen {...baseProps} refineRequest={at('jeremiah', 33, 15)} returnTargetInsteadOfLink onClose={onClose} />);
      const lines = () => [...container.querySelectorAll('.picker-verses p')].map((p) => p.textContent);
      expect(lines()).toEqual(['13 lxx 13', '14-15 Not in the Septuagint', '16 lxx 16']);
      expect(container.querySelector('[data-gap~="15"]')).toBe(container.querySelectorAll('.picker-verses p')[1]);   // where it opens
      expect(container.querySelector('.picker-footer-btn').textContent).toBe('Tap a verse first');
      fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'not in' } });
      expect(lines()).toEqual([]);
      fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: '' } });
      container.querySelectorAll('.picker-verse-num').forEach((n) => fireEvent.click(n));
      fireEvent.click(container.querySelector('.picker-footer-btn'));
      expect(onClose.mock.calls[0][0]).toMatchObject({ key: 'bible:jeremiah:33:13-16', text: 'lxx 13 lxx 16', begins: [[13, 0], [16, 5]] });
      unmount();
      const nt = render(<VersePickerScreen {...baseProps} refineRequest={at('john', 3, 16)} />).container;
      expect(nt.querySelector('.picker-verses .is-gap').textContent).toBe('KJV text: the Septuagint has no New Testament');
      expect(nt.querySelector('.is-selected .picker-verse-text').textContent).toBe('kjv 16');
    } finally { vi.unstubAllGlobals(); }
  });

  it('finds a verse by the plain apostrophe a phone types', () => {
    stubGlobals();
    window._allBooks = () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: [{ n: 1, text: 'And he took his father\u2019s flock.' }, { n: 2, text: 'And he went out.' }] }] } });
    const { container } = render(<VersePickerScreen {...baseProps} />);
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: "Father's" } });
    expect(container.querySelector('.picker-find-count').textContent).toBe('1 of 2');
  });

  it('a drag-selection with NO touchend (native handles) still enables the footer', () => {
    // Same WebView reality as the excerpt picker: the long-press selection's
    // touchend arrives non-bubbling and handle drags fire no page touch
    // events — document selectionchange must drive the commit.
    vi.useFakeTimers();
    stubGlobals();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const textNode = container.querySelectorAll('.picker-verse-text')[0].firstChild;
    const getSelectionOrig = window.getSelection;
    window.getSelection = /** @type {any} */ (() => ({
      isCollapsed: false, rangeCount: 1,
      getRangeAt: () => ({
        startContainer: textNode, startOffset: 0,
        endContainer: textNode, endOffset: 16,
        toString: () => 'In the beginning',
      }),
    }));
    try {
      act(() => { document.dispatchEvent(new Event('selectionchange')); });
      act(() => { vi.advanceTimersByTime(200); });
      const btn = /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
      expect(btn.disabled).toBe(false);
      expect(btn.textContent).toMatch(/^Link to /);
    } finally {
      window.getSelection = getSelectionOrig;
      vi.useRealTimers();
    }
  });
});

/* Tapping a verse number takes the whole verse and CLEARS the native selection
   ("so the visual is purely the .is-selected ring"), but the rows never got
   the class, and .is-selected was styled only on a legacy .picker-verse row:
   the verse the footer was about to link showed no mark at all. */
describe('VersePickerScreen marks a whole verse taken by its number', () => {
  it('rings the tapped verse, and only it', () => {
    stubGlobals();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const rows = () => [...container.querySelectorAll('.picker-verse-selectable')];
    expect(rows().some((r) => r.classList.contains('is-selected'))).toBe(false);
    fireEvent.click(container.querySelectorAll('.picker-verse-num')[1]);
    expect(rows().map((r) => r.classList.contains('is-selected'))).toEqual([false, true]);
    // n172: a second number extends to a range; a third starts over on that verse alone
    fireEvent.click(container.querySelectorAll('.picker-verse-num')[0]);
    expect(rows().map((r) => r.classList.contains('is-selected'))).toEqual([true, true]);
    fireEvent.click(container.querySelectorAll('.picker-verse-num')[0]);
    expect(rows().map((r) => r.classList.contains('is-selected'))).toEqual([true, false]);
  });

  it('a later drag-selection takes over: its own highlight is the mark, not a whole-verse ring', () => {
    vi.useFakeTimers();
    stubGlobals();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    fireEvent.click(container.querySelectorAll('.picker-verse-num')[0]);
    const textNode = container.querySelectorAll('.picker-verse-text')[1].firstChild;
    const getSelectionOrig = window.getSelection;
    window.getSelection = /** @type {any} */ (() => ({
      isCollapsed: false, rangeCount: 1,
      getRangeAt: () => ({ startContainer: textNode, startOffset: 4, endContainer: textNode, endOffset: 13, toString: () => 'earth was' }),
    }));
    try {
      act(() => { document.dispatchEvent(new Event('selectionchange')); });
      act(() => { vi.advanceTimersByTime(200); });
      expect(container.querySelector('.picker-verse-selectable.is-selected')).toBeNull();
      expect(container.querySelector('.picker-footer-btn').textContent).toMatch(/^Link to /);
    } finally {
      window.getSelection = getSelectionOrig;
      vi.useRealTimers();
    }
  });
});

/* sweep v6: Chrome's triple-click (and a drag released just past a line end)
   ends the Range at offset 0 of the NEXT <p data-verse>. That boundary names a
   verse the reader took no character of, yet the picker linked it: triple-
   click verse 1, "Link these verses", and the link read "Genesis 1:1-2",
   partial, keyed '…:1-2:0-0'. SelectionToolbar fixed the same shape
   (annotation-selection-8); the picker did not. These run the REAL word
   snapper: it trims a verse's closing '.', which must not make a whole verse
   taken this way read as partial. */
describe('VersePickerScreen: a selection ending at offset 0 of the next verse', () => {
  const V1 = 'In the beginning God created the heavens and the earth.';
  const V2 = 'And the earth was without form.';
  const V3 = 'And God said, Let there be light: and there was light.';

  function stubGlobalsRealSnap() {
    stubGlobals();
    window.snapSelectionRange = snapSelectionRange;
  }

  function selectRange(range) {
    window.getSelection = /** @type {any} */ (() => ({
      isCollapsed: range.collapsed, rangeCount: 1,
      getRangeAt: () => range,
      removeAllRanges: () => {},
      toString: () => range.toString(),
    }));
    act(() => { document.dispatchEvent(new Event('selectionchange')); });
    act(() => { vi.advanceTimersByTime(200); });
  }

  /** @param {HTMLElement} container */
  function confirm(container) {
    const btn = /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    expect(window.persistLink).toHaveBeenCalledTimes(1);
    return window.persistLink.mock.calls[0][1];
  }

  const getSelectionOrig = window.getSelection;
  afterEach(() => { window.getSelection = getSelectionOrig; vi.useRealTimers(); });

  it('a triple-clicked verse links that verse alone, whole', () => {
    vi.useFakeTimers();
    stubGlobalsRealSnap();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const rows = container.querySelectorAll('.picker-verse-selectable');
    const range = document.createRange();
    range.setStart(rows[0].querySelector('.picker-verse-num').firstChild, 0);  // the paragraph's first text node
    range.setEnd(rows[1], 0);                                                  // the NEXT <p data-verse>, offset 0
    selectRange(range);
    const target = confirm(container);
    expect(target.verse).toBe(1);
    expect(target.verseEnd).toBeUndefined();
    expect(target.partial).toBeUndefined();
    expect(target.key).toBe('bible:genesis:1:1');
    expect(target.label).toBe('Genesis 1:1');
  });

  it('a drag from mid-verse released past the line end keeps the end on that verse, at its full length', () => {
    vi.useFakeTimers();
    stubGlobalsRealSnap();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const rows = container.querySelectorAll('.picker-verse-selectable');
    const range = document.createRange();
    range.setStart(rows[0].querySelector('.picker-verse-text').firstChild, 17);  // "God created …"
    range.setEnd(rows[1], 0);
    selectRange(range);
    const target = confirm(container);
    expect(target.verse).toBe(1);
    expect(target.verseEnd).toBeUndefined();
    expect(target.partial).toBe(true);
    expect([target.charStart, target.charEnd]).toEqual([17, V1.length]);
    expect(target.key).toBe('bible:genesis:1:1:17-' + V1.length);
  });

  it('words selected from mid-word to mid-word are kept whole, as they are marked', () => {
    vi.useFakeTimers();
    stubGlobalsRealSnap();
    window._allBooks = () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: [{ n: 1, text: V1 }, { n: 2, text: V2 }] }] } });
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const [v1, v2] = container.querySelectorAll('.picker-verse-text');
    const range = document.createRange();
    range.setStart(v1.firstChild, 19);   // "Go|d created"
    range.setEnd(v2.firstChild, 11);     // "And the ear|th"
    selectRange(range);
    const target = confirm(container);
    expect(target.key).toBe('bible:genesis:1:1-2:17-13');
    expect(target.text).toBe('God created the heavens and the earth.\nAnd the earth');
  });

  it('a drag over all of a verse, its period too, is the whole verse', () => {
    vi.useFakeTimers();
    stubGlobalsRealSnap();
    window._allBooks = () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: [{ n: 1, text: V1 }] }] } });
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const text = container.querySelector('.picker-verse-text').firstChild, range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, V1.length);
    selectRange(range);
    const target = confirm(container);
    expect(target).toMatchObject({ key: 'bible:genesis:1:1', text: V1 });
    expect(target.partial).toBeUndefined();
  });

  it('words chosen past two closing marks kept on one line (VerseLines.jsx quotesKept) are counted by the verse\'s own characters', () => {
    vi.useFakeTimers();
    stubGlobalsRealSnap();
    const said = 'He said, ‘Go in peace.’ ” And he went his way.';
    window._allBooks = () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: [{ n: 1, text: said }] }] } });
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const words = container.querySelector('.picker-verse-text');
    expect([...words.querySelectorAll('.ui-nowrap')].map((s) => s.textContent)).toEqual(['.’ ”']);
    const range = document.createRange();
    range.setStart(words.firstChild, 10);     // "Go in peace"
    range.setEnd(words.lastChild, 7);         // " And he"
    selectRange(range);
    const target = confirm(container);
    expect(said.slice(target.charStart, target.charEnd)).toBe('Go in peace.’ ” And he');
  });

  it('with the list filtered, the end steps back to the previous verse SHOWN, not verse n-1', () => {
    vi.useFakeTimers();
    stubGlobalsRealSnap();
    window._allBooks = () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: [{ n: 1, text: V1 }, { n: 2, text: V2 }, { n: 3, text: V3 }] }] } });
    const { container } = render(<VersePickerScreen {...baseProps} />);
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'god' } });
    const rows = container.querySelectorAll('.picker-verse-selectable');
    expect([...rows].map((r) => r.getAttribute('data-verse'))).toEqual(['1', '3']);
    const range = document.createRange();
    range.setStart(rows[0].querySelector('.picker-verse-num').firstChild, 0);
    range.setEnd(rows[1], 0);   // verse 3's <p>: verse 2 is not on screen
    selectRange(range);
    const target = confirm(container);
    expect(target.verse).toBe(1);
    expect(target.verseEnd).toBeUndefined();
    expect(target.partial).toBeUndefined();
    expect(target.key).toBe('bible:genesis:1:1');
  });

  it('a selection from the very close of a verse to offset 0 of the next takes no word: nothing to link', () => {
    vi.useFakeTimers();
    stubGlobalsRealSnap();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const rows = container.querySelectorAll('.picker-verse-selectable');
    const range = document.createRange();
    range.setStart(rows[0].querySelector('.picker-verse-text').firstChild, V1.length);
    range.setEnd(rows[1], 0);
    selectRange(range);
    const btn = /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
    expect(btn.disabled).toBe(true);
  });

  it('a selection that really reaches into the next verse still spans both', () => {
    vi.useFakeTimers();
    stubGlobalsRealSnap();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const rows = container.querySelectorAll('.picker-verse-selectable');
    const range = document.createRange();
    range.setStart(rows[0].querySelector('.picker-verse-num').firstChild, 0);
    range.setEnd(rows[1].querySelector('.picker-verse-text').firstChild, 9);   // "And the e…" → snaps to "earth"
    selectRange(range);
    const target = confirm(container);
    expect(target.verse).toBe(1);
    expect(target.verseEnd).toBe(2);
    expect(target.partial).toBe(true);
  });
});

/* Sweep v079: the verse filter drops non-matching verses from the DOM, so two
   shown verses can sit side by side with hidden ones between them (3, then 10).
   A drag across that seam stored 3-10, linking verses 4-9 the reader never saw,
   while the preview showed only 3 and 10. The selection now ends at the last
   verse of the unbroken run of shown verses it started in. */
describe('VersePickerScreen drag across a filtered seam (sweep v079)', () => {
  const TEN = [
    'Thy word is a lamp unto my feet.', 'two', 'A lamp shines here.', 'Also a lamp in four.',
    'five', 'six', 'seven', 'eight', 'nine', 'The last lamp of all.',
  ].map((text, i) => ({ n: i + 1, text }));

  function dragAndConfirm(container, fromVerse, toVerse) {
    const textOf = (n) => /** @type {Element} */ (container.querySelector('[data-verse="' + n + '"] .picker-verse-text'));
    const startNode = textOf(fromVerse).firstChild;
    const endNode = textOf(toVerse).firstChild;
    const getSelectionOrig = window.getSelection;
    window.getSelection = /** @type {any} */ (() => ({
      isCollapsed: false, rangeCount: 1,
      getRangeAt: () => ({
        startContainer: startNode, startOffset: 2,
        endContainer: endNode, endOffset: 8,
        toString: () => 'DOM-ADJACENT SELECTION',
      }),
      toString: () => 'DOM-ADJACENT SELECTION',
    }));
    try {
      act(() => { document.dispatchEvent(new Event('selectionchange')); });
      act(() => { vi.advanceTimersByTime(200); });
      const hint = container.querySelector('.picker-selection-hint').textContent;
      fireEvent.click(container.querySelector('.picker-footer-btn'));
      return { hint, target: window.persistLink.mock.calls[0][1] };
    } finally {
      window.getSelection = getSelectionOrig;
    }
  }

  function renderFiltered(q) {
    stubGlobals();
    window._allBooks = () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: TEN }] } });
    const r = render(<VersePickerScreen {...baseProps} />);
    if (q) fireEvent.change(r.container.querySelector('.picker-find-input'), { target: { value: q } });
    return r;
  }

  afterEach(() => { vi.useRealTimers(); });

  it('a drag from shown verse 4 into shown verse 10 links verse 4 alone, not 4-10', () => {
    vi.useFakeTimers();
    // 'lamp' shows 1, 3, 4 and 10: verses 4 and 10 render side by side with 5-9 hidden.
    const { container } = renderFiltered('lamp');
    const { target, hint } = dragAndConfirm(container, 4, 10);
    expect(target.verse).toBe(4);
    expect(target.verseEnd).toBeUndefined();
    expect(target.label).toBe('Genesis 1:4');
    expect(target.key).toBe('bible:genesis:1:4:2-20');
    expect(target.text).toBe('so a lamp in four.');
    expect(hint).toBe('so a lamp in four.');
  });

  it('keeps the shown run the drag started in: 3 -> 10 across 3, 4 | hidden 5-9 | 10 links 3-4', () => {
    vi.useFakeTimers();
    const { container } = renderFiltered('lamp');
    const { target } = dragAndConfirm(container, 3, 10);
    expect(target.verse).toBe(3);
    expect(target.verseEnd).toBe(4);
    expect(target.label).toBe('Genesis 1:3-4');
    expect(target.key).toBe('bible:genesis:1:3-4:2-20');
    expect(target.text, 'the words, without the number beside them').toBe('lamp shines here.\nAlso a lamp in four.');
  });

  it('with no filter every verse is shown, so the same drag spans 3-10 as before', () => {
    vi.useFakeTimers();
    const { container } = renderFiltered('');
    const { target } = dragAndConfirm(container, 3, 10);
    expect(target.verse).toBe(3);
    expect(target.verseEnd).toBe(10);
    expect(target.label).toBe('Genesis 1:3-10');
    expect(target.text).toBe('lamp shines here.\nAlso a lamp in four.\nfive\nsix\nseven\neight\nnine\nThe last');
  });

  it('a kept 3-10 selection that a later filter splits (hidden 5-9 between shown ends) is dropped, not linked (s29.3)', () => {
    vi.useFakeTimers();
    const { container } = renderFiltered('');
    const textOf = (n) => /** @type {Element} */ (container.querySelector('[data-verse="' + n + '"] .picker-verse-text'));
    const startNode = textOf(3).firstChild;
    const endNode = textOf(10).firstChild;
    const getSelectionOrig = window.getSelection;
    window.getSelection = /** @type {any} */ (() => ({
      isCollapsed: false, rangeCount: 1, removeAllRanges: () => {},
      getRangeAt: () => ({ startContainer: startNode, startOffset: 2, endContainer: endNode, endOffset: 8, toString: () => 'X' }),
      toString: () => 'X',
    }));
    try {
      act(() => { document.dispatchEvent(new Event('selectionchange')); });
      act(() => { vi.advanceTimersByTime(200); });
    } finally {
      window.getSelection = getSelectionOrig;
    }
    const btn = () => /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
    expect(btn().disabled).toBe(false);
    // 'lamp' shows 1, 3, 4 and 10: both ends stay in view, 5-9 go
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'lamp' } });
    expect(btn().disabled).toBe(true);
    fireEvent.click(btn());
    expect(window.persistLink).not.toHaveBeenCalled();
  });

  it("with the real word snapper the seam end is the run's last verse whole, as v6's step-back ends", () => {
    vi.useFakeTimers();
    const { container } = renderFiltered('lamp');
    window.snapSelectionRange = snapSelectionRange;   // the real one trims a closing '.', which would make verse 4 partial
    const { target } = dragAndConfirm(container, 3, 10);
    expect(target.verseEnd).toBe(4);
    expect(target.key).toBe('bible:genesis:1:3-4:2-20');
  });
});

/* s29.3: a verse picked, then filtered out of view, was still what the Link
   button linked. A selection the filter hides is dropped. */
describe('VersePickerScreen selection hidden by the filter (s29.3)', () => {
  it('filtering the picked verse out of view clears the selection', () => {
    stubGlobals();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    fireEvent.click(container.querySelectorAll('.picker-verse-num')[0]);   // verse 1
    const btn = () => /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
    expect(btn().disabled).toBe(false);
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'without form' } });   // only verse 2 shows
    expect(btn().disabled).toBe(true);
    fireEvent.click(btn());
    expect(window.persistLink).not.toHaveBeenCalled();
  });

  it('a filter that keeps the picked verse in view keeps the selection', () => {
    stubGlobals();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    fireEvent.click(container.querySelectorAll('.picker-verse-num')[1]);   // verse 2
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'without form' } });
    const btn = /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
    expect(btn.disabled).toBe(false);
  });
});

/* n172 (idea sweep s29.8): a second verse-number tap extends the pick to a range from the first
   (the anchor), either direction; a third tap starts over on that verse alone. */
describe('VersePickerScreen: a second verse number makes a range (n172)', () => {
  const FIVE = [1, 2, 3, 4, 5].map((n) => ({ n, text: 'Verse ' + n + ' text.' }));
  const stubFive = () => {
    stubGlobals();
    window._allBooks = () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: FIVE }] } });
  };
  const nums = (c) => [...c.querySelectorAll('.picker-verse-num')];
  const ringed = (c) => [...c.querySelectorAll('.picker-verse-selectable')]
    .filter((r) => r.classList.contains('is-selected')).map((r) => Number(r.getAttribute('data-verse')));

  it('taps on 2 then 4 pick 2-4 and link it whole as "Genesis 1:2-4"', () => {
    stubFive();
    const onClose = vi.fn();
    const { container } = render(<VersePickerScreen {...baseProps} returnTargetInsteadOfLink={true} onClose={onClose} />);
    fireEvent.click(nums(container)[1]);
    expect(ringed(container)).toEqual([2]);
    fireEvent.click(nums(container)[3]);
    expect(ringed(container)).toEqual([2, 3, 4]);
    expect(container.querySelector('.picker-selection-hint').textContent).toBe('Verse 2 text. Verse 3 text. Verse 4 text.');
    fireEvent.click(container.querySelector('.picker-footer-btn'));
    const t = onClose.mock.calls[0][0];
    expect(t).toMatchObject({ verse: 2, verseEnd: 4, label: 'Genesis 1:2-4', key: 'bible:genesis:1:2-4' });
    expect(t.partial).toBeUndefined();
  });

  it('opens on the verse that was asked for, chosen already ("John 3:16" opened at verse 1 with nothing chosen)', () => {
    stubFive();
    const onClose = vi.fn();
    const asked = { ...refineRequest, target: { ...refineRequest.target, verse: 4, label: 'Genesis 1:4', key: 'bible:genesis:1:4' } };
    const { container } = render(<VersePickerScreen {...baseProps} refineRequest={asked} returnTargetInsteadOfLink={true} onClose={onClose} />);
    expect(ringed(container)).toEqual([4]);
    expect(container.querySelector('.picker-footer-btn').textContent).toBe('Insert Genesis 1:4');
    expect(document.activeElement).toBe(container.querySelector('.picker-footer-btn'));   // for a voice and a keyboard too
    expect(nums(container).slice(2, 4).map((n) => n.getAttribute('aria-label'))).toEqual(['Select verse 3', 'Verse 4, selected']);
    fireEvent.click(container.querySelector('.picker-footer-btn'));
    expect(onClose.mock.calls[0][0]).toMatchObject({ verse: 4, label: 'Genesis 1:4', key: 'bible:genesis:1:4', text: 'Verse 4 text.' });
    fireEvent.click(nums(container)[2]);   // another number widens it
    expect(ringed(container)).toEqual([3, 4]);
  });

  it('names a verse by its book, whatever the row it came by is called ("Genesis 1:4 1:4", "The Beatitudes 5:3")', () => {
    stubFive();
    const onClose = vi.fn();
    const asked = { item: { title: 'Genesis 1:4' }, target: { ...refineRequest.target, verse: 4, label: 'Genesis 1:4', key: 'bible:genesis:1:4' } };
    const { container } = render(<VersePickerScreen {...baseProps} refineRequest={asked} returnTargetInsteadOfLink={true} onClose={onClose} />);
    expect(container.querySelector('.picker-title').textContent).toBe('Genesis 1');
    fireEvent.click(screen.getByRole('button', { name: 'Insert Genesis 1:4' }));
    expect(onClose.mock.calls[0][0].label).toBe('Genesis 1:4');
  });

  it('a range that was asked for is chosen whole, and one verse taken instead keeps nothing of it', () => {
    stubFive();
    const onClose = vi.fn();
    const asked = { ...refineRequest, target: { ...refineRequest.target, verse: 2, verseEnd: 4, label: 'Genesis 1:2-4', key: 'bible:genesis:1:2' } };
    const { container } = render(<VersePickerScreen {...baseProps} refineRequest={asked} returnTargetInsteadOfLink={true} onClose={onClose} />);
    expect(ringed(container)).toEqual([2, 3, 4]);
    fireEvent.click(nums(container)[2]);
    expect(ringed(container)).toEqual([3]);
    fireEvent.click(container.querySelector('.picker-footer-btn'));
    expect(onClose.mock.calls[0][0]).toMatchObject({ verse: 3, label: 'Genesis 1:3', key: 'bible:genesis:1:3' });
    expect(onClose.mock.calls[0][0].verseEnd).toBeUndefined();
  });

  it('works backwards too: 4 then 2 is 2-4', () => {
    stubFive();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    fireEvent.click(nums(container)[3]);
    fireEvent.click(nums(container)[1]);
    expect(ringed(container)).toEqual([2, 3, 4]);
  });

  it('a third tap starts over on that verse alone; tapping the one verse again keeps it', () => {
    stubFive();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    fireEvent.click(nums(container)[0]);
    fireEvent.click(nums(container)[2]);
    expect(ringed(container)).toEqual([1, 2, 3]);
    fireEvent.click(nums(container)[4]);
    expect(ringed(container)).toEqual([5]);
    fireEvent.click(nums(container)[4]);
    expect(ringed(container)).toEqual([5]);
  });

  it('with the list filtered, a range that would take in hidden verses starts over instead', () => {
    stubGlobals();
    window._allBooks = () => ({ genesis: { title: 'Genesis', chapters: [{ num: 1, verses: FIVE.map((v) => ({ ...v, text: (v.n % 2 ? 'odd ' : 'even ') + v.n })) }] } });
    const r = render(<VersePickerScreen {...baseProps} />);
    fireEvent.change(r.container.querySelector('.picker-find-input'), { target: { value: 'odd' } });   // 1, 3, 5 shown
    fireEvent.click(nums(r.container)[0]);   // verse 1
    fireEvent.click(nums(r.container)[1]);   // verse 3: 1-3 would take hidden verse 2
    expect(ringed(r.container)).toEqual([3]);
    expect(/** @type {HTMLButtonElement} */ (r.container.querySelector('.picker-footer-btn')).disabled).toBe(false);
  });

  it('a drag selection is not an anchor: the next number tap picks that verse alone', () => {
    stubFive();
    const { container } = render(<VersePickerScreen {...baseProps} />);
    const texts = container.querySelectorAll('.picker-verse-text');
    const range = document.createRange();
    range.setStart(texts[0].firstChild, 0);
    range.setEnd(texts[1].firstChild, 5);
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(range);
    vi.useFakeTimers();
    try {
      fireEvent.mouseUp(container.querySelector('.picker-body'));
      act(() => { vi.advanceTimersByTime(200); });
    } finally { vi.useRealTimers(); }
    fireEvent.click(nums(container)[3]);
    expect(ringed(container)).toEqual([4]);
  });
});

/* 2026-12-27: the button asks for a tap on a verse, and a tap on the verse did nothing: its small number alone took one. And
   words selected, then let go with a tap, were still what the button linked, with nothing on the page to show it. */
describe('VersePickerScreen: a verse is tapped anywhere, and what the button links is what is marked', () => {
  const g = /** @type {any} */ (globalThis);
  let css, getSelectionOrig, marks;
  beforeEach(() => {
    vi.useFakeTimers();
    stubGlobals();
    css = g.CSS; getSelectionOrig = window.getSelection; marks = new Map();
    g.CSS = { ...css, highlights: marks };
    g.Highlight = class { constructor(...ranges) { this.words = ranges.map(String); } };
  });
  afterEach(() => { cleanup(); g.CSS = css; delete g.Highlight; window.getSelection = getSelectionOrig; vi.useRealTimers(); });
  const words = (c, n) => c.querySelector('[data-verse="' + n + '"] .picker-verse-text');
  const now = (c) => [c.querySelector('.picker-footer-btn').textContent, [...c.querySelectorAll('.is-selected')].map((r) => Number(r.dataset.verse)), marks.has('vot-landing') ? marks.get('vot-landing').words : []];
  const heard = () => { act(() => { document.dispatchEvent(new Event('selectionchange')); }); act(() => { vi.advanceTimersByTime(200); }); };
  /** Words selected, from one verse to another; the test lets go of them. */
  const select = (a, from, b, to) => {
    const range = document.createRange();
    range.setStart(a.firstChild, from);
    range.setEnd(b.firstChild, to);
    const sel = { isCollapsed: false, rangeCount: 1, anchorNode: a.firstChild, getRangeAt: () => range, toString: () => range.toString(), removeAllRanges: () => {} };
    window.getSelection = /** @type {any} */ (() => sel);
    heard();
    return sel;
  };

  it('a tap on its words chooses a verse, a tap on another the verses between them', () => {
    const { container: c } = render(<VersePickerScreen {...baseProps} />);
    expect(c.querySelector('.picker-breadcrumb').textContent).toBe('Linking from John 3:16. Tap a verse, or select words.');
    fireEvent.click(words(c, 2));
    expect(now(c)).toEqual(['Link to Genesis 1:2', [2], []]);
    fireEvent.click(words(c, 1));
    expect(now(c)).toEqual(['Link to Genesis 1:1-2', [1, 2], []]);
  });

  it('the tap that lets go of selected words takes them from the button too, and the next one chooses its verse', () => {
    const { container: c } = render(<VersePickerScreen {...baseProps} />);
    const sel = select(words(c, 1), 0, words(c, 1), 16);
    expect(now(c)).toEqual(['Link to Genesis 1:1', [], ['In the beginning']]);
    const tap = () => { fireEvent.pointerDown(words(c, 2)); sel.isCollapsed = true; fireEvent.click(words(c, 2)); heard(); };
    tap();
    expect(now(c)).toEqual(['Tap a verse first', [], []]);
    tap();
    expect(now(c)).toEqual(['Link to Genesis 1:2', [2], []]);
  });

  it('a selection that goes as the focus comes to a button (Safari, by Tab) or as the button is pressed leaves its words, marked', () => {
    const { container: c } = render(<VersePickerScreen {...baseProps} />);
    const sel = select(words(c, 1), 17, words(c, 2), 13), button = /** @type {HTMLElement} */ (c.querySelector('.picker-footer-btn'));
    const kept = ['Link to Genesis 1:1-2', [], ['God created the heavens and the earth.', 'And the earth']];
    expect(now(c)).toEqual(kept);
    act(() => { button.focus(); });
    Object.assign(sel, { isCollapsed: true, rangeCount: 0 });
    heard();
    expect(now(c)).toEqual(kept);
    fireEvent.pointerDown(button);
    sel.rangeCount = 1;
    heard();
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(window.persistLink.mock.calls[0][1]).toMatchObject({ partial: true, verse: 1, verseEnd: 2, charStart: 17, charEnd: 13 });
  });
});
