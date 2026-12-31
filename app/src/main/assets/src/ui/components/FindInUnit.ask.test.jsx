/* FindInUnit: Find in this letter (idea 160, Corbin yes 2026-10-23). The ⋯ menu offers "Find in this letter"
   on a unit FindInUnit is mounted in; it opens the same pill with a text field where the search words sit.
   What is typed is found by the same findPlaces and marked with the same highlights; Enter steps on,
   Shift+Enter back, "No matches" is said calmly, × and Escape / Back (the modal registry) close it, and
   nothing of it outlives the unit it was typed in. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { FindInUnit, typedFind } from './FindInUnit.jsx';
import { StudyPanels } from './StudyPanels.jsx';
import { InlineNotes } from './InlineNotes.jsx';
import { findPlaces } from '../../search/snippet.js';
import { pageMenu } from '../../utils/page-menu.js';
import { modalRegistry } from '../../hooks/use-modal-registry.js';

/** @type {any} */ (globalThis).ReactDOM = ReactDOM;
class FakeHighlight { constructor(...ranges) { this.ranges = ranges; } }
const REAL_CSS = globalThis.CSS;

function Host({ anchor = null, unitId = 'vengeance', noun = 'letter' }) {
  const mainRef = React.useRef(null);
  return (
    <div className="screen-scroll">
      <div className="letter-body" ref={mainRef}>
        <p data-hl-key="letter:vengeance:0">I shall bring upon them a flooding rain<sup className="fn-ref">1</sup>, a great deluge.</p>
        <p data-hl-key="letter:vengeance:1">{'and the word went on. '.repeat(12)}</p>
        <p data-hl-key="letter:vengeance:2">nor shall I flood the face of the earth in My anger.</p>
        <p data-hl-key="letter:vengeance:3">{'and the word went on. '.repeat(12)}</p>
        <div data-hl-key="letter:vengeance:4">For that which I pour out shall not<br />Be a flood of water which covers,</div>
        <ol className="footnotes"><li>Genesis 7:17 the flood was forty days</li></ol>
      </div>
      <FindInUnit anchor={anchor} unitId={unitId} mainRef={mainRef} noun={noun} keyPrefix={'letter:' + unitId + ':'} />
    </div>
  );
}
const pill = () => document.querySelector('.find-pill');
const field = () => /** @type {HTMLInputElement | null} */ (document.querySelector('.find-pill-input'));
const count = () => (document.querySelector('.find-pill-count') || {}).textContent;
const marked = (name) => {
  const h = /** @type {any} */ (globalThis.CSS.highlights.get(name));
  return h ? h.ranges.map((r) => r.toString()) : null;
};
/** Pick the ⋯ menu's item, as MoreMenu does on a tap. */
const openFromMenu = () => {
  const items = pageMenu();
  const it = items && items.find((i) => i.key === 'find-in-unit');
  act(() => { it.onSelect(); });
};
const typeIn = (text) => {
  act(() => { fireEvent.change(field(), { target: { value: text } }); });
  act(() => { vi.advanceTimersByTime(200); });
};

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(globalThis, 'CSS', { value: { highlights: new Map() }, writable: true, configurable: true });
  /** @type {any} */ (globalThis).Highlight = FakeHighlight;
  /** @type {any} */ (window).VotSearchMini = { findPlaces };
  Element.prototype.scrollTo = vi.fn();
  /** @type {any} */ (Range.prototype).getBoundingClientRect = () => ({ top: 900, bottom: 920, left: 0, right: 50, width: 50, height: 20 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  Object.defineProperty(globalThis, 'CSS', { value: REAL_CSS, writable: true, configurable: true });
  delete globalThis.Highlight;
  delete /** @type {any} */ (window).VotSearchMini;
  delete /** @type {any} */ (window).VotSearchData;
  delete Element.prototype.scrollTo;
  delete /** @type {any} */ (Range.prototype).getBoundingClientRect;
  /** @type {any} */ (globalThis).__votPageMenu = null;
});

describe('typedFind: what was typed, as the pill\'s find', () => {
  it('a word is its own find, and every word typed is exact (nothing counted apart)', () => {
    expect(typedFind(' Flood ')).toEqual({ terms: ['flood'], label: 'Flood', typed: ['flood'] });
  });
  it('several words lead with their phrase', () => {
    expect(typedFind('flood of  water')).toEqual({ terms: ['flood of water', 'flood', 'of', 'water'], label: 'flood of water', typed: ['flood', 'of', 'water'] });
  });
  it('a small word among real ones is glue; small words alone still count', () => {
    const stop = new Set(['the', 'of', 'a']);
    expect(typedFind('the flood', stop).typed).toEqual(['flood']);
    expect(typedFind('the flood', stop).terms).toEqual(['the flood', 'flood']);
    expect(typedFind('of the', stop).typed).toEqual(['of', 'the']);
  });
  it('nothing to find until a word of two letters', () => {
    expect(typedFind('')).toBeNull();
    expect(typedFind('  f ')).toBeNull();
    expect(typedFind('—')).toBeNull();
  });
});

describe('Find in this letter: the ⋯ menu item', () => {
  it('is offered while the unit is mounted, named for it, and gone once it is not', () => {
    const { unmount } = render(<Host noun="entry" />);
    const items = pageMenu();
    expect(items.map((i) => [i.key, i.label, i.icon])).toEqual([['find-in-unit', 'Find in this entry', 'find']]);
    unmount();
    expect(pageMenu()).toBeNull();
  });

  it('opens the pill with a focused field and no count until a word is typed', () => {
    render(<Host />);
    expect(pill()).toBeNull();
    openFromMenu();
    expect(pill()).not.toBeNull();
    expect(pill().classList.contains('find-pill-ask')).toBe(true);
    expect(document.activeElement).toBe(field());
    expect(field().getAttribute('aria-label')).toBe('Find in this letter');
    expect(count()).toBe('');
    expect(pill().parentElement).toBe(document.body);
  });
});

describe('Find in this letter: the field feeds the same pill', () => {
  it('counts and marks the places with the reader\'s own matching (word starts, the unit\'s blocks only)', () => {
    render(<Host />);
    openFromMenu();
    typeIn('flood');
    // "flooding", "flood", "flood": the footnote list's flood is not the letter's words
    expect(count()).toBe('1 of 3');
    expect(marked('vot-find-current')).toEqual(['flooding']);
    expect(marked('vot-find')).toEqual(['flood', 'flood']);
    expect(marked('vot-find-related')).toEqual([]);
  });

  it('Enter steps to the next place and Shift+Enter back, each one reader write', () => {
    render(<Host />);
    openFromMenu();
    typeIn('flood');
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(count()).toBe('2 of 3');
    fireEvent.keyDown(field(), { key: 'Enter' });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(count()).toBe('1 of 3');
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true });
    expect(count()).toBe('3 of 3');
    expect(Element.prototype.scrollTo).toHaveBeenCalled();
    fireEvent.click(document.querySelector('[aria-label="Previous place"]'));
    expect(count()).toBe('2 of 3');
  });

  it('Enter before the beat has passed finds what the field holds, without stepping past it', () => {
    render(<Host />);
    openFromMenu();
    act(() => { fireEvent.change(field(), { target: { value: 'deluge' } }); });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(count()).toBe('1 of 1');
    expect(marked('vot-find-current')).toEqual(['deluge']);
  });

  it('says "No matches" calmly, marks nothing, and steps nowhere', () => {
    render(<Host />);
    openFromMenu();
    typeIn('flood');
    typeIn('zebra');
    expect(count()).toBe('No matches');
    expect(document.querySelector('.find-pill-none')).not.toBeNull();
    expect(marked('vot-find')).toEqual([]);
    expect(/** @type {HTMLButtonElement} */ (document.querySelector('[aria-label="Next place"]')).disabled).toBe(true);
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(count()).toBe('No matches');
  });

  it('a phrase of the letter\'s own words leads its place', () => {
    /** @type {any} */ (window).VotSearchData = { STOP_WORDS: new Set(['of', 'the', 'a']) };
    render(<Host />);
    openFromMenu();
    typeIn('flood of water');
    expect(count()).toBe('1 of 1');
    // the place where the words run together is the one counted, its run marked whole
    expect(marked('vot-find-current')).toEqual(['flood of water']);
  });

  it('steps a match at a time, however close together they stand', () => {
    render(<Host />);
    openFromMenu();
    typeIn('word');
    expect(count()).toBe('1 of 24');
    expect(marked('vot-find-current')).toEqual(['word']);
    expect(marked('vot-find')).toHaveLength(23);
    // a line of words too, its last one still being typed
    typeIn('word wen');
    expect(count()).toBe('1 of 24');
    expect(marked('vot-find-current')).toEqual(['word went']);
  });

  it('words the page says as typed are found there alone; else each word is, where it stands', () => {
    /** @type {any} */ (window).VotSearchData = { STOP_WORDS: new Set(['of', 'the', 'a', 'be']) };
    render(<Host />);
    openFromMenu();
    typeIn('be a flood');
    expect(count()).toBe('1 of 1');
    expect(marked('vot-find-current')).toEqual(['Be a flood']);
    expect(marked('vot-find')).toEqual([]);
    typeIn('the flood');
    expect(count()).toBe('1 of 3');
  });

  it('words that stand apart are found where they meet, as one', () => {
    render(<Host />);
    openFromMenu();
    typeIn('deluge upon');
    expect(count()).toBe('1 of 1');
    expect(marked('vot-find-current')).toEqual(['upon', 'deluge']);
  });
});

describe('Find in this topic: its folded sections', () => {
  /** A topic's page as AnswersTopic draws it folded: each section behind its button. */
  function FoldHost({ folds = true }) {
    const mainRef = React.useRef(null);
    const [open, setOpen] = React.useState(/** @type {number[]} */ ([]));
    const on = ' and the word went on.'.repeat(10);
    const words = ['', 'the flood came' + on, 'then the flood went' + on, 'and it was dry' + on];
    return (
      <div className="screen-scroll">
        <div ref={mainRef}>
          <p data-hl-key="wtlb:pride:0">an opening line</p>
          {[1, 2, 3].map((k) => (folds ? (
            <React.Fragment key={k}>
              <button type="button" onClick={() => setOpen((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>Show</button>
              <div className="ans-fold" ref={(el) => { if (el && open.includes(k)) el.removeAttribute('hidden'); else if (el) el.setAttribute('hidden', 'until-found'); }}><p data-hl-key={'wtlb:pride:' + k}>{words[k]}</p></div>
            </React.Fragment>
          ) : <p key={k} data-hl-key={'wtlb:pride:' + k}>{words[k]}</p>))}
        </div>
        <FindInUnit anchor={null} unitId="pride" mainRef={mainRef} noun="topic" keyPrefix="wtlb:pride:" />
      </div>
    );
  }
  const shut = () => [...document.querySelectorAll('.ans-fold')].map((f) => f.hasAttribute('hidden'));

  it('one opens for the place in it before the page goes there, and folds again when the find goes on', () => {
    /** @type {boolean[][]} */ const at = [];
    Element.prototype.scrollTo = vi.fn(() => { at.push(shut()); });
    render(<FoldHost />);
    openFromMenu();
    typeIn('flood');
    expect(count()).toBe('1 of 2');
    fireEvent.click(document.querySelector('[aria-label="Next place"]'));
    expect(at).toEqual([[false, true, true], [true, false, true]]);
    expect(shut()).toEqual([true, false, true]);
    fireEvent.click(document.querySelector('.find-pill-done'));
    expect(shut()).toEqual([true, false, true]);   // the one he ended at stays open
  });

  it('the find starts from where he reads: what is closed above it has boxes as if it stood there', () => {
    render(<FoldHost />);
    fireEvent.click(document.querySelectorAll('button')[1]);   // he reads in the second
    const [, , two] = [...document.querySelectorAll('[data-hl-key]')];
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this.matches('.screen-scroll')) return new DOMRect(0, 0, 390, 800);
      return this === two || this.closest('[hidden]') ? new DOMRect(0, 40, 390, 360) : new DOMRect(0, -60, 390, 40);
    });
    try {
      openFromMenu();
      typeIn('flood');
      expect(count()).toBe('2 of 2');
      expect(shut()).toEqual([true, false, true]);
    } finally { box.mockRestore(); }
  });

  it('"Fold sections" switched off under the find: it goes on', () => {
    const r = render(<FoldHost />);
    openFromMenu();
    typeIn('flood');
    r.rerender(<FoldHost folds={false} />);
    act(() => { vi.advanceTimersByTime(200); });
    fireEvent.click(document.querySelector('[aria-label="Next place"]'));
    expect(count()).toBe('2 of 2');
  });
});

describe('Find in this letter: it closes, and leaves nothing behind', () => {
  it('× closes it and takes the marks with it', () => {
    render(<Host />);
    openFromMenu();
    typeIn('flood');
    fireEvent.click(document.querySelector('.find-pill-done'));
    expect(pill()).toBeNull();
    expect(globalThis.CSS.highlights.size).toBe(0);
  });

  // lw-check-7 #11 (TalkBack): Done went with the pill and focus fell to <body> ("Webview, Out of Find in this letter").
  it('Done puts focus on the place it was at, not <body>', () => {
    render(<Host />);
    openFromMenu();
    typeIn('flood');
    act(() => { fireEvent.click(document.querySelector('.find-pill-btn[aria-label="Next place"]')); });
    const done = /** @type {HTMLElement} */ (document.querySelector('.find-pill-done'));
    act(() => { done.focus(); });
    act(() => { fireEvent.click(done); });
    act(() => { vi.advanceTimersByTime(20); });
    const a = document.activeElement;
    expect(a && a.getAttribute('data-hl-key')).toMatch(/^letter:vengeance:/);
    expect(a.textContent).toMatch(/flood/);
  });

  it('Escape / Android Back close it through the modal registry, and only while it is open', () => {
    render(<Host />);
    expect(modalRegistry.isAnyOpen()).toBe(false);
    openFromMenu();
    typeIn('flood');
    expect(modalRegistry.isAnyOpen()).toBe(true);
    act(() => { modalRegistry.peek().dismiss(); });
    expect(pill()).toBeNull();
    expect(modalRegistry.isAnyOpen()).toBe(false);
  });

  it('closing it does not bring back the search pill it replaced', () => {
    const anchor = { type: 'excerpt', text: 'nor shall I flood the face', letterId: 'vengeance', find: { terms: ['deluge'], label: 'deluge' } };
    render(<Host anchor={anchor} />);
    expect(count()).toBe('1 place');   // the sentence landed on does not hold it
    openFromMenu();
    expect(field()).not.toBeNull();
    typeIn('flood');
    fireEvent.click(document.querySelector('.find-pill-done'));
    expect(pill()).toBeNull();
  });

  it('the next unit opens with no field and no pill (no stale find)', () => {
    const { rerender } = render(<Host />);
    openFromMenu();
    typeIn('flood');
    rerender(<Host unitId="other" />);
    expect(pill()).toBeNull();
    expect(globalThis.CSS.highlights.size).toBe(0);
    rerender(<Host unitId="vengeance" />);
    expect(pill()).toBeNull();
  });

  it('a new search landing replaces the typed find with its own pill', () => {
    const { rerender } = render(<Host />);
    openFromMenu();
    typeIn('flood');
    const anchor = { type: 'excerpt', text: 'I shall bring upon them', letterId: 'vengeance', find: { terms: ['deluge'], label: 'deluge' } };
    rerender(<Host anchor={anchor} />);
    expect(field()).toBeNull();
    expect(document.querySelector('.find-pill-word').textContent).toBe('deluge');
  });
});

describe('Find in this chapter of the Study Bible: its notes', () => {
  const g = /** @type {any} */ (globalThis);
  const NOTES = [{ ref: '11:3', vol: 'Volume One', letter: 'The Wide Path', excerpt: 'Hear, therefore, and turn.' }, { ref: '11:5', vol: 'Volume Two', letter: 'Deliverance', excerpt: 'I am He. '.repeat(30) + 'Therefore rejoice.' }];
  const CITES = [{ ref: '11:10', cite: 'Malachi 3:1' }];
  /** The chapter with its notes at the end or in the text. */
  function StudyHost({ Notes }) {
    const mainRef = React.useRef(null);
    return (
      <div className="screen-scroll">
        <div ref={mainRef}>
          <p data-hl-key="study:matthew-11:1">Now it came to pass</p>
          <Notes scriptures={CITES} votNotes={NOTES} onScriptureClick={() => {}} onVotLetterClick={() => {}} hlKeyBase="study:matthew-11:panel" />
        </div>
        <FindInUnit anchor={null} unitId="matthew-11" mainRef={mainRef} noun="chapter" keyPrefix="study:matthew-11:" />
      </div>
    );
  }
  const had = {};
  beforeEach(() => {
    Object.assign(had, { MATTHEW_NKJV: g.MATTHEW_NKJV, resolveVotLetter: g.resolveVotLetter, votNoteVolLabel: g.votNoteVolLabel, StaticSubtree: g.StaticSubtree });
    Object.assign(g, { MATTHEW_NKJV: { 'Malachi 3:1': 'x' }, resolveVotLetter: (/** @type {string} */ _v, /** @type {string} */ l) => ({ id: l, screen: 'one-letter', volKey: 'one' }), votNoteVolLabel: (/** @type {any} */ n) => n.vol, StaticSubtree: (/** @type {any} */ { children }) => children });
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function () { return this.matches('.footnote-list-words') && this.textContent.length > 100 ? 300 : 0; });
  });
  afterEach(() => { vi.restoreAllMocks(); Object.assign(g, had); });

  it.each([['at the end', StudyPanels], ['in the text', InlineNotes]])('%s: a letter\'s words and name, and a passage\'s name, are found', (_where, Notes) => {
    render(<StudyHost Notes={Notes} />);
    openFromMenu();
    typeIn('therefore');
    expect(count()).toBe('1 of 2');
    typeIn('deliverance');
    expect(count()).toBe('1 of 1');
    typeIn('malachi');
    expect(count()).toBe('1 of 1');
  });

  it('a note cut to its first lines opens for the place in it, and folds again when the find goes on', () => {
    render(<StudyHost Notes={StudyPanels} />);
    const open = () => [...document.querySelectorAll('.footnote-list-item')].map((r) => r.hasAttribute('data-open') && !!r.querySelector('[aria-expanded="true"]'));
    openFromMenu();
    typeIn('therefore');
    expect(open()).toEqual([false, false]);
    fireEvent.click(document.querySelector('[aria-label="Next place"]'));
    expect(open()).toEqual([false, true]);
    fireEvent.click(document.querySelector('[aria-label="Next place"]'));
    expect(open()).toEqual([false, false]);
  });
});
