/* LetterExcerptPickerScreen — SHEETS-UX 2026-07-12 footer + breadcrumb.
   ─────────────────────────────────────────────────────────────────
   Pins: (1) the breadcrumb; (2) no header ✓; (3) the footer's honest
   stateful label — "Link the whole letter" with nothing selected (the old
   behaviour was hidden behind an empty ✓ tap) and that it still persists the
   whole-letter link; and since 2026-12-27 (4) the screen a search opens: at the words found, their sentence chosen.
   Reads bare globals, so we stub them. */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { LetterExcerptPickerScreen } from './LetterExcerptPickerScreen.jsx';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';
import { segmentsDomText } from '../../utils/segment-dom-text.js';

function stubGlobals(entry) {
  window.findEntryContext = () => ({ entry: entry || { title: 'The Wide Path', blocks: [{ type: 'para', segments: [{ t: 'text', v: 'Peoples of the earth, hear the word of the Lord.' }] }] } });
  // The reader's own snap (whole words, never across a line), as the app has it.
  window.snapSelectionRange = snapSelectionRange;
  window.buildSourceEndpoint = () => ({ key: 's', label: 'src' });
  window.persistLink = vi.fn(() => ({ id: 'lnk1' }));
}

afterEach(() => {
  cleanup();
  ['findEntryContext', 'snapSelectionRange', 'buildSourceEndpoint', 'persistLink', 'COLLECTIONS'].forEach(k => delete window[k]);
});

/** Stand in a native selection that starts `offset` characters into `textNode`
    and reads `text` (what captureSelectionSync consults). */
function withSelection(textNode, offset, text, fn) {
  const getSelectionOrig = window.getSelection;
  window.getSelection = /** @type {any} */ (() => ({
    isCollapsed: false,
    rangeCount: 1,
    getRangeAt: () => ({ startContainer: textNode, startOffset: offset, toString: () => text }),
  }));
  try { return fn(); } finally { window.getSelection = getSelectionOrig; }
}

const refineRequest = {
  target: { type: 'letter', letterId: 'the-wide-path', key: 'letter:the-wide-path', collection: 'Volume Two' },
  item: { label: 'The Wide Path', collection: 'Volume Two' },
};
const baseProps = {
  refineRequest,
  sourceKey: 'bible:john:3:16', sourceLabel: 'John 3:16',
  sourceStart: undefined, sourceEnd: undefined, sourceText: '',
  onClose: () => {}, returnTargetInsteadOfLink: false,
};

describe('LetterExcerptPickerScreen breadcrumb + footer', () => {
  it('shows the breadcrumb and no header ✓', () => {
    stubGlobals();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    expect(screen.getByText(/^Linking from John 3:16\. /)).toBeTruthy();
    expect(container.querySelector('.picker-confirm')).toBeNull();
  });

  it('with nothing selected the footer explicitly offers the whole letter', () => {
    stubGlobals();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const btn = /** @type {HTMLButtonElement} */ (container.querySelector('.picker-footer-btn'));
    expect(btn.textContent).toBe('Link the whole letter');
    expect(btn.disabled).toBe(false);
  });

  it('tapping the whole-letter footer persists the link + closes', () => {
    stubGlobals();
    const onClose = vi.fn();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} onClose={onClose} />);
    fireEvent.click(container.querySelector('.picker-footer-btn'));
    expect(window.persistLink).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledWith({ id: 'lnk1' });
  });

  it('journal (return-target) mode labels the footer "Insert the whole letter"', () => {
    stubGlobals();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} returnTargetInsteadOfLink={true} />);
    expect(container.querySelector('.picker-footer-btn').textContent).toBe('Add the whole letter');
    // Sweep low (mw9): the empty-selection hint said "link" beside an Insert button.
    const hint = container.querySelector('.picker-breadcrumb').textContent;
    expect(hint).toContain('add the whole letter');
    expect(hint).not.toContain('link');
  });

  it('link mode keeps "link the whole letter" in the hint', () => {
    stubGlobals();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    expect(container.querySelector('.picker-breadcrumb').textContent).toContain('link the whole letter');
  });

  it('asks for the words by the target’s own key, so The Blessed’s Introduction never shows Part One’s (words-3)', () => {
    stubGlobals();
    const asked = window.findEntryContext = vi.fn(window.findEntryContext);
    render(<LetterExcerptPickerScreen {...baseProps} refineRequest={{ target: { type: 'blessed', entryId: 'introduction', key: 'wtlb:blessed-introduction:0', collection: 'The Blessed' }, item: { label: 'Introduction', collection: 'The Blessed' } }} />);
    expect(asked.mock.calls[0]).toEqual(['blessed-introduction', 'wtlb']);
  });

  it('find-in-letter goes from place to place, two in one paragraph as well, and tells a footnote number from the words', () => {
    const words = (v) => ({ t: 'text', v });
    stubGlobals({ title: 'The Wide Path', blocks: [{ type: 'para', segments: [words('By their fruits you shall know them.'), { t: 'fn', v: '2' }, words('And was I speaking?')] }, { type: 'para', segments: [words('I know. You know them.')] }] });
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const ask = (v) => { fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: v } }); return container.querySelector('.picker-find-count').textContent; };
    expect(ask('KNOW')).toBe('1 of 3');
    expect(container.querySelector('.picker-find-hit').getAttribute('data-block-key')).toBe('0');
    fireEvent.click(container.querySelector('[aria-label="Previous match"]'));
    expect(container.querySelector('.picker-find-count').textContent).toBe('3 of 3');
    expect(container.querySelector('.picker-find-hit').getAttribute('data-block-key')).toBe('1');
    expect(ask('them. and was')).toBe('1 of 1');   // the 2 between them is a footnote's
    fireEvent.click(container.querySelector('[aria-label="Clear the search"]'));
    expect(/** @type {HTMLInputElement} */ (container.querySelector('.picker-find-input')).value).toBe('');
  });

  it('find-in-letter finds the plain apostrophe a phone types', () => {
    stubGlobals({ title: 'The Wide Path', blocks: [{ type: 'para', segments: [{ t: 'text', v: 'Hear the Lord\u2019s word, \u201cand live\u201d.' }] }] });
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    for (const typed of ["the lord's word", '"and live"']) {
      fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: typed } });
      expect(container.querySelector('.picker-find-count').textContent, typed).toBe('1 of 1');
    }
  });

  it('find-in-letter counts the places and washes the paragraph where words cannot be marked', () => {
    stubGlobals();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'earth' } });
    expect(container.querySelector('.picker-find-count').textContent).toBe('1 of 1');
    expect(container.querySelector('.picker-letter-block').className).toContain('picker-find-hit');
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'zzz-nowhere' } });
    expect(container.querySelector('.picker-find-count').textContent).toBe('0 found');
    expect(container.querySelector('.picker-selection-hint').textContent, 'what was chosen stays, and stays marked').toContain('of the earth');
    expect(container.querySelector('.picker-letter-block').className).toContain('picker-find-hit');
    // id-datasafe 194: a screen reader hears the count change.
    expect(container.querySelector('.picker-find-count').getAttribute('aria-live')).toBe('polite');
  });

  /* Owner-reported: on Android a long-press selection's touchend is delivered
     NON-BUBBLING by the WebView, and selection-HANDLE drags fire no page touch
     events at all — so the touchend fast path never ran and the footer only
     recognized the selection after a later scroll gesture. The document
     'selectionchange' listener must commit the selection with NO touch/mouse
     event ever reaching the picker body. (RED vs the pre-fix component.) */
  it('a selection made with NO touchend (native handles) still enables the excerpt footer', () => {
    vi.useFakeTimers();
    stubGlobals();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const block = container.querySelector('[data-block-key]');
    const textNode = block.firstChild;
    // Selection-like over "of the earth" inside the real rendered block —
    // captureSelectionSync builds its preRange from real jsdom Ranges.
    const getSelectionOrig = window.getSelection;
    window.getSelection = /** @type {any} */ (() => ({
      isCollapsed: false,
      rangeCount: 1,
      getRangeAt: () => ({ startContainer: textNode, startOffset: 8, toString: () => 'of the earth' }),
    }));
    try {
      expect(container.querySelector('.picker-footer-btn').textContent).toBe('Link the whole letter');
      // ONLY selectionchange — no mouseup, no touchend.
      act(() => { document.dispatchEvent(new Event('selectionchange')); });
      act(() => { vi.advanceTimersByTime(200); }); // past the 150ms debounce
      expect(container.querySelector('.picker-footer-btn').textContent).toBe('Link these words');
      expect(container.querySelector('.picker-selection-hint').textContent).toContain('of the earth');
    } finally {
      window.getSelection = getSelectionOrig;
      vi.useRealTimers();
    }
  });
});

/* THE READER'S TEXT (2026-09-25). An excerpt link stores offsets into a reader
   block, and dom-links.js counts them through the READER's DOM to place the
   link's chain icon. The picker used to draw its own text: segments glued with
   '' ("Lord:Many"), letter-links missing, {{ref:…}} raw, footnote numbers
   dropped, poetry lines joined by "\n", WTLB markup and soft breaks half-kept.
   Every one of those moved the stored offsets off the words that were picked. */
describe('LetterExcerptPickerScreen draws the reader\'s own text', () => {
  const PARA = [
    { t: 'bold-italic', v: 'Thus says The Lord:' },
    { t: 'text', v: 'Behold, by their fruits you shall know them.' },
    { t: 'fn', v: '2' },
    { t: 'text', v: 'And was I speaking only of the false? (' },
    { t: 'letter-link', label: '"Grafted In"' },
    { t: 'text', v: ')' },
    { t: 'italic', v: '({{ref:1 John 1:9}})' },
  ];
  const letter = (blocks) => ({ title: 'The Wide Path', blocks });

  it('a prose block holds exactly the textContent the reader renders, its footnote a superscript', () => {
    stubGlobals(letter([{ type: 'para', segments: PARA }]));
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const block = container.querySelector('[data-block-key="0"]');
    expect(block.textContent).toBe(segmentsDomText(PARA));
    expect(block.textContent).toContain('Thus says The Lord: Behold');
    expect(block.textContent).toContain('("Grafted In") (1 John 1:9)');
    expect(block.textContent).not.toContain('{{ref:');
    expect(block.querySelector('sup.picker-fn').textContent).toBe('2');
  });

  it('a selection across a footnote stores the reader\'s offsets and quotes the words without the number', () => {
    vi.useFakeTimers();
    stubGlobals(letter([{ type: 'heading', text: 'A heading' }, { type: 'para', segments: PARA }]));
    const onClose = vi.fn();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} onClose={onClose} />);
    const block = container.querySelector('[data-block-key="1"]');
    const node = [...block.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.includes('know them'));
    const reader = segmentsDomText(PARA);
    try {
      // A drag from "know" that overshoots into the next word's first letters:
      // the snap takes the whole word, as the reader's toolbar does.
      withSelection(node, node.nodeValue.indexOf('know'), 'know them.2 And was I spea', () => {
        act(() => { document.dispatchEvent(new Event('selectionchange')); });
        act(() => { vi.advanceTimersByTime(200); });
      });
      expect(container.querySelector('.picker-selection-hint').textContent).toBe('know them. And was I speaking');
      fireEvent.click(container.querySelector('.picker-footer-btn'));
    } finally {
      vi.useRealTimers();
    }
    const target = window.persistLink.mock.calls[0][1];
    const [, s, e] = /:(\d+)-(\d+)$/.exec(target.key);
    expect(target.key).toBe('letter:the-wide-path:1:' + s + '-' + e);
    // The offsets address the picked words IN THE READER's text, where
    // dom-links.js will count them.
    expect(reader.slice(Number(s), Number(e))).toBe('know them.2 And was I speaking');
    expect(target.text).toBe('know them. And was I speaking');
  });

  it('draws poetry lines on their own lines without adding a character, and finds across the break', () => {
    const poem = { type: 'poetry', lines: [[{ t: 'text', v: 'Come unto Me,' }], [{ t: 'italic', v: 'all ye that labour.' }]] };
    stubGlobals(letter([poem]));
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const block = container.querySelector('[data-block-key="0"]');
    expect(block.textContent).toBe('Come unto Me,all ye that labour.');   // the reader's lines abut the same way
    expect(block.querySelectorAll('br')).toHaveLength(1);
    fireEvent.change(container.querySelector('.picker-find-input'), { target: { value: 'me, all' } });
    expect(container.querySelector('.picker-find-count').textContent).toBe('1 of 1');
  });

  it('a WTLB paragraph reads as WtlbEntryView renders it: no markup, the reference as a cite, breaks as lines', () => {
    stubGlobals({ title: 'Words To Live By 12', paragraphs: [{ text: 'For it is written:\n\n_Man shall not live by bread alone_ {{ref:Matthew 4:4}}' }] });
    window.COLLECTIONS = [{ volKey: 'wtlb1', label: 'Words To Live By - Part One' }];
    const refine = { target: { type: 'wtlb', entryId: 'w12', key: 'wtlb:w12:0', collection: 'Words To Live By - Part One' }, item: { label: 'Words To Live By 12' } };
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} refineRequest={refine} />);
    const block = container.querySelector('[data-block-key="0"]');
    expect(block.textContent).toBe('For it is written:Man shall not live by bread alone (Matthew 4:4)');
    expect(block.querySelectorAll('br')).toHaveLength(2);
    expect(block.querySelector('sup')).toBeNull();
  });

  it('a Holy Days paragraph shows its reference as the footnote number its route renders', () => {
    stubGlobals({ title: 'Faith', paragraphs: [{ text: 'Walk by faith {{ref:2 Corinthians 5:7}} and not by sight.' }] });
    window.COLLECTIONS = [{ volKey: 'holydays', label: 'Regarding The Holy Days' }];
    const refine = { target: { type: 'letter', letterId: 'faith', key: 'letter:faith:0', collection: 'Regarding The Holy Days' }, item: { label: 'Faith' } };
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} refineRequest={refine} />);
    const block = container.querySelector('[data-block-key="0"]');
    expect(block.textContent).toBe('Walk by faith 1 and not by sight.');
    expect(block.querySelector('sup.picker-fn').textContent).toBe('1');
  });

  it('an Answers paragraph shows its reference inline, as the topic page draws it (U6)', () => {
    stubGlobals({ title: 'Faith', paragraphs: [{ text: 'Walk by faith {{ref:2 Corinthians 5:7}} and not by sight.' }] });
    window.COLLECTIONS = [{ volKey: 'answers', label: 'Answers Only God Can Give' }];
    const refine = { target: { type: 'letter', letterId: 'faith', key: 'letter:faith:0', collection: 'Answers Only God Can Give' }, item: { label: 'Faith' } };
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} refineRequest={refine} />);
    const block = container.querySelector('[data-block-key="0"]');
    expect(block.textContent).toBe('Walk by faith (2 Corinthians 5:7) and not by sight.');
    expect(block.querySelector('sup.picker-fn')).toBeNull();
  });

  it('keeps the find row out of the scrolling body, so ‹ › stay in reach once a hit scrolls the letter', () => {
    stubGlobals();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const find = container.querySelector('.picker-find');
    expect(find).toBeTruthy();
    expect(container.querySelector('.picker-body').contains(find)).toBe(false);
  });
});

/* W50: once text was selected the footer said "Link these words" for good:
   clearing the selection (a tap in the letter) never gave "Link the whole
   letter" back, and the stale excerpt was what got linked. A selection the
   reader collapses in the letter now clears it, except while the footer is
   pressed (some WebViews collapse the selection on that very tap). */
describe('LetterExcerptPickerScreen: back to the whole letter (W50)', () => {
  /** A live stand-in for window.getSelection the test can collapse. */
  function liveSelection(textNode) {
    const state = { collapsed: false, none: false, anchor: textNode };
    window.getSelection = /** @type {any} */ (() => ({
      get isCollapsed() { return state.collapsed; },
      get rangeCount() { return state.none ? 0 : 1; },
      get anchorNode() { return state.anchor; },
      getRangeAt: () => (state.collapsed
        ? { startContainer: state.anchor, startOffset: 0, toString: () => '' }
        : { startContainer: textNode, startOffset: 8, toString: () => 'of the earth' }),
    }));
    return state;
  }
  const settle = () => {
    act(() => { document.dispatchEvent(new Event('selectionchange')); });
    act(() => { vi.advanceTimersByTime(200); });
  };
  const footer = (c) => c.querySelector('.picker-footer-btn');
  let getSelectionOrig;
  beforeEach(() => { vi.useFakeTimers(); stubGlobals(); getSelectionOrig = window.getSelection; });
  afterEach(() => { window.getSelection = getSelectionOrig; vi.useRealTimers(); });

  it('a tap in the letter that clears the selection offers, and links, the whole letter again', () => {
    const onClose = vi.fn();
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} onClose={onClose} />);
    const textNode = container.querySelector('[data-block-key]').firstChild;
    const sel = liveSelection(textNode);
    settle();
    expect(footer(container).textContent).toBe('Link these words');
    sel.collapsed = true;                       // the reader taps the letter
    settle();
    expect(footer(container).textContent).toBe('Link the whole letter');
    expect(container.querySelector('.picker-selection-hint').textContent).toBe('');
    fireEvent.click(footer(container));
    const target = window.persistLink.mock.calls[0][1];
    expect(target.key).toBe('letter:the-wide-path');
    expect(target.partial).toBeUndefined();
  });

  it('a selection that collapses while the footer is pressed still links the excerpt', () => {
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const textNode = container.querySelector('[data-block-key]').firstChild;
    const sel = liveSelection(textNode);
    settle();
    fireEvent.pointerDown(footer(container));
    sel.collapsed = true;                       // the WebView ends the selection on the tap
    settle();
    expect(footer(container).textContent).toBe('Link these words');
    fireEvent.pointerUp(footer(container));
    fireEvent.click(footer(container));
    const target = window.persistLink.mock.calls[0][1];
    expect(target.partial).toBe(true);
    expect(target.text).toBe('of the earth');
  });

  it('a selection that goes as the focus comes to a button (Safari, by Tab) keeps the excerpt', () => {
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const sel = liveSelection(container.querySelector('[data-block-key]').firstChild);
    settle();
    act(() => { footer(container).focus(); });
    Object.assign(sel, { collapsed: true, none: true });
    settle();
    expect(footer(container).textContent).toBe('Link these words');
  });

  it('one that goes with the focus where it was (closed from the phone\'s own bar over it) does not', () => {
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const sel = liveSelection(container.querySelector('[data-block-key]').firstChild);
    settle();
    expect(document.activeElement.getAttribute('aria-label')).toBe('Back');   // where the screen opened
    Object.assign(sel, { collapsed: true, none: true });
    settle();
    expect(footer(container).textContent).toBe('Link the whole letter');
  });

  it('typing in Find (the selection moves out of the letter) keeps the excerpt', () => {
    const { container } = render(<LetterExcerptPickerScreen {...baseProps} />);
    const textNode = container.querySelector('[data-block-key]').firstChild;
    const sel = liveSelection(textNode);
    settle();
    sel.collapsed = true;
    sel.anchor = container.querySelector('.picker-find-bar');
    settle();
    expect(footer(container).textContent).toBe('Link these words');
  });
});

/* A SEARCH OPENS IT AT THE WORDS FOUND (2026-12-27). A letter found by a line in its middle opened at its top with nothing
   chosen, and the line was to be found again by hand. */
describe('LetterExcerptPickerScreen opened from a search', () => {
  const words = (v) => ({ t: 'text', v });
  const LETTER = { title: 'The Wide Path', blocks: [
    { type: 'para', segments: [words('Thus says The Lord: Hear My words. The wide path is broad.')] },
    { type: 'heading', text: 'A heading' },
    { type: 'para', segments: [words('Behold, they are scattered.'), { t: 'fn', v: '2' }, words('Carried away by every wind, they fall. For a thousand years are as a day.')] },
    { type: 'para', segments: [words('Turn from the wide path, says The Lord. Walk with Me.')] },
  ] };
  const at = (place, more) => {
    stubGlobals(LETTER);
    return render(<LetterExcerptPickerScreen {...baseProps} refineRequest={{ ...refineRequest, place }} {...more} />).container;
  };
  const WIND = { text: 'Carried away by every wind, they fall. For a thou', terms: ['carried', 'away', 'every', 'wind'], query: 'carried away by evry wind' };
  const chosen = (c) => c.querySelector('.picker-selection-hint').textContent;
  const buttons = (c) => [...c.querySelectorAll('.picker-footer button')].map((b) => b.textContent);
  const target = () => window.persistLink.mock.calls.at(-1)[1];
  const reader = segmentsDomText(LETTER.blocks[2].segments);
  afterEach(() => { delete (/** @type {any} */ (Range.prototype)).getBoundingClientRect; delete (/** @type {any} */ (Element.prototype)).scrollTo; });

  it('the sentence found is chosen, and one tap links it, stored as if he had dragged over it', () => {
    const onClose = vi.fn(), c = at(WIND, { onClose });
    expect(chosen(c)).toBe('Carried away by every wind, they fall.');
    expect(buttons(c)).toEqual(['Link these words', 'Link the whole letter']);
    expect(document.activeElement?.textContent, 'the button has the focus: no keyboard rises, Enter links').toBe('Link these words');
    fireEvent.click(c.querySelector('.picker-footer-btn'));
    const made = target(), [, s, e] = /:(\d+)-(\d+)$/.exec(made.key);
    expect(made.key).toBe('letter:the-wide-path:2:' + s + '-' + e);
    expect(reader.slice(Number(s), Number(e))).toBe('Carried away by every wind, they fall.');
    expect(made).toMatchObject({ partial: true, blockKey: '2', text: 'Carried away by every wind, they fall.' });
    expect(onClose).toHaveBeenCalledWith({ id: 'lnk1' });
    const node = [...c.querySelector('[data-block-key="2"]').childNodes].find((n) => n.nodeType === 3 && n.nodeValue.includes('Carried'));
    withSelection(node, node.nodeValue.indexOf('Carried'), 'Carried away by every wind, they fall.', () => fireEvent.click(c.querySelector('.picker-footer-btn')));
    expect(target()).toEqual(made);
  });

  it('stands with the words a third down, at once, and nothing moves it when the page is still', () => {
    /** @type {any} */ (Range.prototype).getBoundingClientRect = function () { return { top: this.toString().startsWith('Carried') ? 2000 : 0 }; };
    const to = /** @type {any} */ (Element.prototype).scrollTo = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 });
    try { at(WIND); } finally { delete (/** @type {any} */ (HTMLElement.prototype)).clientHeight; }
    expect(to.mock.calls).toEqual([[{ top: 2000 - 210, behavior: undefined }]]);
  });

  it('beside the words the whole letter can still be linked', () => {
    const c = at(WIND);
    fireEvent.click(c.querySelector('.picker-footer-whole'));
    expect(target().key).toBe('letter:the-wide-path');
    expect(target().partial).toBeUndefined();
  });

  it('a title found opens at the top with nothing chosen', () => {
    for (const place of [null, undefined, { text: 'no such words stand in it at all', terms: ['such'], query: 'x' }]) {
      const c = at(place);
      expect(chosen(c)).toBe('');
      expect(buttons(c)).toEqual(['Link the whole letter']);
      cleanup();
    }
  });

  it('Find holds his words when the letter says them as typed, at the place that opened, and takes the choice along', () => {
    expect(/** @type {any} */ (at(WIND).querySelector('.picker-find-input')).value, 'a slip in them: they stand nowhere').toBe('');
    cleanup();
    const c = at({ text: 'the wide path, says The Lord. Walk with Me.', terms: ['wide', 'path'], query: 'the wide path' });
    expect(/** @type {any} */ (c.querySelector('.picker-find-input')).value).toBe('the wide path');
    expect(c.querySelector('.picker-find-count').textContent).toBe('2 of 2');
    expect(chosen(c)).toBe('Turn from the wide path, says The Lord.');
    fireEvent.click(c.querySelector('[aria-label="Next match"]'));
    expect(c.querySelector('.picker-find-count').textContent).toBe('1 of 2');
    expect(chosen(c)).toBe('The wide path is broad.');
    fireEvent.change(c.querySelector('.picker-find-input'), { target: { value: 'thousand years' } });
    expect(chosen(c)).toBe('For a thousand years are as a day.');
  });

  it('a tap on another paragraph chooses it; one in the paragraph that holds the words changes nothing', () => {
    const c = at(WIND);
    fireEvent.click(c.querySelector('[data-block-key="2"]'));
    expect(chosen(c)).toBe('Carried away by every wind, they fall.');
    fireEvent.click(c.querySelector('[data-block-key="3"]'));
    expect(chosen(c)).toBe('Turn from the wide path, says The Lord. Walk with Me.');
    fireEvent.click(c.querySelector('.picker-footer-btn'));
    expect(target().key).toMatch(/^letter:the-wide-path:3:0-\d+$/);
  });

  it('a paragraph he tapped stays chosen while he looks about with Find, until he steps', () => {
    const c = at(WIND);
    fireEvent.click(c.querySelector('[data-block-key="3"]'));
    fireEvent.change(c.querySelector('.picker-find-input'), { target: { value: 'the wide path' } });
    expect(chosen(c)).toBe('Turn from the wide path, says The Lord. Walk with Me.');
    fireEvent.click(c.querySelector('[aria-label="Next match"]'));
    expect(chosen(c)).toBe('Turn from the wide path, says The Lord.');
  });

  it('the caret moving in the letter does not take away what was chosen for him', () => {
    vi.useFakeTimers();
    const had = window.getSelection;
    try {
      const c = at(WIND);
      window.getSelection = /** @type {any} */ (() => ({ isCollapsed: true, rangeCount: 1, anchorNode: c.querySelector('[data-block-key="0"]').firstChild }));
      act(() => { document.dispatchEvent(new Event('selectionchange')); vi.advanceTimersByTime(200); });
      expect(chosen(c)).toBe('Carried away by every wind, they fall.');
    } finally { window.getSelection = had; vi.useRealTimers(); }
  });

  it('marks the words where the browser can, and their paragraph where it cannot', () => {
    const c = at(WIND);
    expect([...c.querySelectorAll('.picker-find-hit')].map((e) => e.getAttribute('data-block-key'))).toEqual(['2']);
    cleanup();
    const marks = new Map(), g = /** @type {any} */ (globalThis), css = g.CSS;
    g.CSS = { ...css, highlights: marks };
    g.Highlight = class { constructor(...r) { this.words = r.map(String).join(); } };
    try {
      const d = at({ ...WIND, query: 'every wind' });
      expect(d.querySelector('.picker-find-hit')).toBeNull();
      expect(marks.get('vot-landing').words).toBe('Carried away by every wind, they fall.');
      expect(marks.get('vot-find-current').words).toBe('every wind');
      cleanup();
      expect(marks.size, 'and takes its marks along').toBe(0);
    } finally { g.CSS = css; delete g.Highlight; }
  });

  /* A study's headings and the names of its prophecies are in the index, so a search comes to them: the screen showed neither,
     and nothing at all of a section that is all prophecies (eleven of them, "Section Eight" of "More Than a Man"). */
  const SECTION = { title: 'Section Eight', blocks: [
    { type: 'heading', text: 'The Sign of Jonah ({{ref:Matthew 12:39-40}})' },
    { type: 'para', segments: [words('But He answered and said to them. No sign will be given.')] },
    { type: 'prophecy-group', label: 'YahuShua Is the Lamb of God', intro: [{ type: 'para', segments: [words('In this verse.')] }],
      ot: { label: 'The Messiah Would Be the Lamb of God', blocks: [{ type: 'para', segments: [words('And Abraham said. God will provide.')] }, { type: 'poetry', lines: [[words('He was oppressed,')], [words('He was afflicted.')]] }] },
      nt: { label: 'YahuShua Is the Lamb of God', blocks: [{ type: 'para', segments: [words('Behold! The Lamb of God.')] }] } },
    { type: 'heading', text: 'In Closing' },
  ] };
  const study = (place) => {
    stubGlobals(SECTION);
    return render(<LetterExcerptPickerScreen {...baseProps} refineRequest={{ target: { type: 'study-letter', key: 'letter:more-ch8:0:intro:0' }, item: { label: 'Section Eight' }, place }} />).container;
  };

  it("draws a study's headings and prophecies, and links the words of a prophecy by the key its paragraph has on the page", () => {
    const c = study(null);
    expect([...c.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['The Sign of Jonah (Matthew 12:39-40)', 'YahuShua Is the Lamb of God', 'Introduction',
      'The Messiah Would Be the Lamb of God', 'YahuShua Is the Lamb of God', 'In Closing']);
    fireEvent.click(c.querySelector('h3'));
    expect(chosen(c), 'a heading has no key: no link can be kept to it').toBe('');
    fireEvent.click(c.querySelector('[data-block-key="2:ot:0"]'));
    expect(chosen(c)).toBe('And Abraham said. God will provide.');
    fireEvent.click(c.querySelector('.picker-footer-btn'));
    expect(target().key).toBe('letter:more-ch8:2:ot:0:0-35');
  });

  it('a heading or the name of a prophecy found: the first sentence under it is chosen', () => {
    let c = study({ text: 'The Sign of Jonah (Matthew 12:39-40) But He answ', terms: ['sign', 'jonah'], query: 'the sign of jonah' });
    expect(chosen(c)).toBe('But He answered and said to them.');
    cleanup();
    c = study({ text: 'The Messiah Would Be the Lamb of God. YahuShua I', terms: ['messiah', 'lamb', 'god'], query: 'the messiah would be the lamb of god' });
    expect(chosen(c)).toBe('And Abraham said.');
    fireEvent.change(c.querySelector('.picker-find-input'), { target: { value: 'in closing' } });
    expect(chosen(c), 'no words under it: none stay chosen elsewhere').toBe('');
    expect(buttons(c)).toEqual(['Link the whole chapter']);
  });

  it('a selection begun in a heading: the words chosen begin under it, and end where he ended', async () => {
    const c = study(null), heading = /** @type {any} */ (c.querySelector('h3')).firstChild, under = c.querySelector('[data-block-key="1"]');
    const end = /** @type {Text} */ (document.createTreeWalker(/** @type {Element} */ (under), NodeFilter.SHOW_TEXT).nextNode());
    const select = async (/** @type {number} */ to) => {
      act(() => { /** @type {Selection} */ (window.getSelection()).setBaseAndExtent(heading, 4, end, to); });
      await act(async () => { document.dispatchEvent(new Event('selectionchange')); await new Promise((r) => setTimeout(r, 180)); });
    };
    await select(0);
    expect(chosen(c), 'the heading alone, as three quick taps take it').toBe('');
    await select(15);
    expect(chosen(c)).toBe('But He answered');
    fireEvent.click(c.querySelector('.picker-footer-btn'));
    expect(target().key).toBe('letter:more-ch8:1:0-15');
  });

  it('a journal is given the words, or the whole of it', () => {
    const onClose = vi.fn(), c = at(WIND, { onClose, returnTargetInsteadOfLink: true });
    expect(buttons(c)).toEqual(['Add these words', 'Add the whole letter']);
    fireEvent.click(c.querySelector('.picker-footer-btn'));
    expect(onClose.mock.calls[0][0]).toMatchObject({ partial: true, text: 'Carried away by every wind, they fall.' });
    expect(window.persistLink).not.toHaveBeenCalled();
  });

  it('calls each text what the app calls it', () => {
    const noun = (t) => { const c = at(null, { refineRequest: { target: { key: 'letter:x', ...t }, item: {} } }); const b = buttons(c)[0]; cleanup(); return b; };
    expect(noun({ type: 'study-letter' })).toBe('Link the whole chapter');
    expect(noun({ type: 'wtlb', volKey: 'answers' })).toBe('Link the whole topic');
    expect(noun({ type: 'wtlb', volKey: 'wtlb1' })).toBe('Link the whole entry');
    expect(noun({ type: 'holy-days', volKey: 'holydays' })).toBe('Link the whole letter');
  });
});
