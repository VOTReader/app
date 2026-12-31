/* Marking a verse without a finger (12-22). Highlight, Note and Copy began only with a finger held on the words and its
   handles dragged: a keyboard could not begin, and TalkBack's double-tap-and-hold (S22) picked one word of the verse,
   raised the toolbar without saying so and left it at the end of the page's order. The door over a reading page
   (ui/components/PassageDoor.jsx) and the toolbar's first row (utils/passage-pick.js) are the way in. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, screen, fireEvent, within } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { NoteSheet } from './NoteSheet.jsx';
import { PassageDoor } from '../components/PassageDoor.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { openPassage } from '../../utils/passage-pick.js';
import { modalRegistry } from '../../hooks/use-modal-registry.js';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';
import { _resetToasts } from '../../utils/toast.js';

const V = ['There was a man of the Pharisees named Nicodemus.', 'This man came to Jesus by night.', 'Jesus answered and said to him.'];
const KEY = (/** @type {number} */ n) => 'bible:john:3:' + n;
const g = /** @type {any} */ (globalThis);

const page = (keys, inert) => (
  <div className="pager-page" ref={(el) => { if (el && inert) el.setAttribute('inert', ''); }}>
    <div className="screen-scroll">
      {V.map((t, i) => <span key={i} className="verse"><span className="verse-num">{i + 1} </span><span data-hl-key={keys(i + 1)}>{t}</span> </span>)}
    </div>
  </div>
);
const Reader = () => (
  <>
    <div className="screen-layout reader">
      <nav className="top-nav" />
      <PassageDoor kind="bible" />
      {page((n) => 'bible:john:2:' + n, true)}
      {page(KEY, false)}
    </div>
    <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />
  </>
);
const toolbar = () => screen.queryByRole('toolbar');
const words = () => String(window.getSelection());
const step = (/** @type {string} */ name) => within(/** @type {HTMLElement} */ (toolbar())).getByRole('button', { name });
const said = () => /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (toolbar()).querySelector('.sel-steps [aria-live]')).textContent;
const openDoor = () => act(() => { fireEvent.click(screen.getByRole('button', { name: 'Highlight, note or copy a verse' })); });

beforeEach(() => {
  g.HL_COLORS = ['yellow', 'green'];
  g.HighlightStore = { get: () => [] };
  g.snapSelectionRange = snapSelectionRange;
  g.AnnotationStore = { get: () => [], getByGroup: () => [], subscribe: () => () => {} };
  g.NoteStore = { get: () => null };
  g.ConfirmStrip = ConfirmStrip;
});
afterEach(() => {
  cleanup();
  _resetToasts();
  const s = window.getSelection(); if (s) s.removeAllRanges();
  for (const k of ['HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'ConfirmStrip', 'snapSelectionRange', 'hlId']) delete g[k];
  vi.useRealTimers();
});

describe('a verse chosen by keyboard', () => {
  it('the door chooses a whole verse of the page being read, says it, and stands the reader on the steps', () => {
    render(<Reader />);
    expect(toolbar()).toBeNull();
    openDoor();
    expect(said()).toBe('John 3:1: ' + V[0]);
    expect(words(), 'jsdom lets go of the words as the focus moves, as Safari does: they are chosen again').toBe(V[0]);
    expect(document.activeElement).toBe(step('Next verse'));
    expect(step('Previous verse').getAttribute('aria-disabled')).toBe('true');   // the page beside it is no verse before
  });

  it('on to the next, back, and the next as well; each is said, and focus stays', () => {
    render(<Reader />);
    openDoor();
    fireEvent.click(step('Next verse'));
    expect(words()).toBe(V[1]);
    expect(said()).toBe('John 3:2: ' + V[1]);
    expect(document.activeElement).toBe(step('Next verse'));
    fireEvent.click(step('Add the next verse'));
    expect(said()).toBe('John 3:2-3: 2 ' + V[1] + ' 3 ' + V[2]);
    expect(words()).toContain(V[2]);
    expect(step('Next verse').getAttribute('aria-disabled')).toBe('true');
    fireEvent.keyDown(step('Next verse'), { key: 'ArrowUp' });
    expect(words()).toBe(V[0]);
  });

  it('the last one let go again: the button goes with it, and the focus to the one beside it', () => {
    render(<Reader />);
    openDoor();
    fireEvent.click(step('Add the next verse'));
    const less = step('Leave out the last verse');
    less.focus();
    fireEvent.click(less);
    expect(said()).toBe('John 3:1: ' + V[0]);
    expect(words(), 'still chosen after the focus moved').toBe(V[0]);
    expect(less.isConnected).toBe(false);
    expect(document.activeElement).toBe(step('Add the next verse'));
  });

  // 2026-12-27: Safari let go of the words at the first Tab, and the sheet shut before one of its buttons could be reached
  it('on through the sheet from button to button the words stay chosen, and the sheet stays with them', () => {
    vi.useFakeTimers();
    render(<Reader />);
    openDoor();
    fireEvent.click(step('Next verse'));
    for (const name of ['Add the next verse', 'Close', 'Note', 'Copy']) {
      act(() => { step(name).focus(); document.dispatchEvent(new Event('selectionchange')); vi.advanceTimersByTime(600); });
      expect(document.activeElement, name).toBe(step(name));
      expect(words(), name).toBe(V[1]);
    }
  });

  it('and what it asks before Remove waits for an answer', async () => {
    const mark = { id: 'm', groupId: 'g', kind: 'highlight', color: 'yellow', start: 0, end: V[0].length };
    g.HighlightStore.get = g.AnnotationStore.get = (/** @type {string} */ k) => (k === KEY(1) ? [mark] : []);
    render(<Reader />);
    openDoor();
    fireEvent.click(step('Remove highlight'));
    await act(async () => { await new Promise((r) => setTimeout(r, 500)); });
    expect(step('Yes, remove')).toBeTruthy();
    expect(words()).toBe(V[0]);
    await act(async () => { fireEvent.click(step('Cancel')); });
    expect(document.activeElement, 'not at the start of the sheet').toBe(step('Remove highlight'));
  });

  // lane marks 12-27: at the foot of a letter the door chose its first paragraph, off the glass, and marked it unseen
  it('what stands in a closed section (hidden="until-found") is no verse to choose', () => {
    render(<Reader />);
    const first = /** @type {Element} */ (document.querySelector('.screen-layout > :last-child .verse'));
    first.setAttribute('hidden', 'until-found');
    openDoor();
    expect(words()).toBe(V[1]);
    expect(step('Previous verse').getAttribute('aria-disabled')).toBe('true');
    first.removeAttribute('hidden');
  });

  /* 12-31: at the foot of "Come, Love Awaits You" its last stanza runs out under the bar, and half of what the door chose stood behind it. */
  it.each([
    ['with every verse above the glass it takes the last one, and brings it back', (/** @type {number} */ n) => [n * 100 - 900, n * 100 - 860], V[2], [KEY(3)]],
    ['one that begins behind the bar and runs down into the page is brought back whole', (/** @type {number} */ n) => [n * 200 - 580, n * 200 - 400], V[2], [KEY(3)]],
    ['one that begins on the glass stays where it is', (/** @type {number} */ n) => [n * 800 - 1530, n * 800 - 1340], V[1], []],
  ])('%s', (_, at, chosen, back) => {
    const rects = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(/** @this {Element} */ function () {
      const n = +(/:3:(\d)$/.exec(this.getAttribute('data-hl-key') || '') || [])[1];
      const [top, bottom] = n ? at(n) : this.matches('.screen-scroll') ? [0, 700] : [0, 50];
      return /** @type {any} */ ({ top, bottom, left: 0, right: 300, width: 300, height: bottom - top });
    });
    const came = vi.fn();
    Element.prototype.scrollIntoView = /** @this {Element} */ function () { came(this.getAttribute('data-hl-key')); };
    try {
      render(<Reader />);
      openDoor();
      expect(words()).toBe(chosen);
      expect(came.mock.calls.flat()).toEqual(back);
    } finally { rects.mockRestore(); delete /** @type {any} */ (Element.prototype).scrollIntoView; }
  });

  /* access (12-23, TalkBack on the S22): two steps on, Back put the voice on the verse the first press had stood on. */
  it('closed after a step, it leaves the reader on the verse chosen last', async () => {
    render(<Reader />);
    openDoor();
    fireEvent.click(step('Next verse'));
    fireEvent.click(step('Next verse'));
    act(() => { modalRegistry.peek().dismiss('back'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(toolbar()).toBeNull();
    expect(document.activeElement).toBe(document.querySelectorAll('.pager-page:not([inert]) .verse')[2]);
  });

  it('Enter on the verse focus came back to raises it for that verse again', () => {
    render(<Reader />);
    const verse = /** @type {HTMLElement} */ (document.querySelectorAll('.pager-page:not([inert]) .verse')[2]);
    verse.setAttribute('tabindex', '-1');
    verse.focus();
    fireEvent.keyDown(verse, { key: 'Enter' });
    expect(said()).toBe('John 3:3: ' + V[2]);
  });

  // 2026-12-27: the second Enter fell on the verse the focus had come back to: chosen, with no toolbar for it
  it('Enter pressed twice on a color: the second one chooses nothing', async () => {
    Object.assign(g.AnnotationStore, { add: vi.fn(), all: () => ({}) });
    g.hlId = () => 'hl_1';
    render(<Reader />);
    openDoor();
    const yellow = /** @type {HTMLElement} */ (document.querySelector('.sel-color-btn[data-color="yellow"]'));
    fireEvent.keyDown(document.activeElement || document.body, { key: 'Tab' });
    act(() => { yellow.focus(); });
    act(() => { yellow.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(g.AnnotationStore.add).toHaveBeenCalledTimes(1);
    const verse = /** @type {HTMLElement} */ (document.activeElement);
    expect(verse.className).toBe('verse');
    fireEvent.keyDown(verse, { key: 'Enter' });
    expect(words()).toBe('');
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    fireEvent.keyDown(verse, { key: 'Enter' });
    expect(said(), 'a moment later it is asked for').toBe('John 3:1: ' + V[0]);
  });
});

describe('a word chosen by a hold', () => {
  const hold = (/** @type {string} */ pointerType) => {
    const text = /** @type {Text} */ (/** @type {Element} */ (document.querySelector('[data-hl-key="' + KEY(2) + '"]')).firstChild);
    const r = document.createRange();
    r.setStart(text, 5); r.setEnd(text, 8);
    const down = new MouseEvent('pointerdown', { bubbles: true }); Object.defineProperty(down, 'pointerType', { value: pointerType });
    act(() => {
      /** @type {Element} */ (text.parentElement).dispatchEvent(down);
      const s = /** @type {Selection} */ (window.getSelection()); s.removeAllRanges(); s.addRange(r);
      /** @type {Element} */ (text.parentElement).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
  };

  it('takes the voice into the toolbar, which says the word and offers the whole verse', () => {
    render(<Reader />);
    hold('touch');
    const bar = /** @type {HTMLElement} */ (toolbar());
    expect(document.activeElement).toBe(bar);
    expect(words(), 'and the word stays chosen').toBe('man');
    expect(bar.getAttribute('aria-label'), 'the words are in its name: TalkBack leaves a description out').toBe('John 3:2: man. Text selection actions');
    expect(within(bar).queryByRole('status'), 'an empty one is said as "status"').toBeNull();
    const steps = /** @type {Element} */ (bar.querySelector('.sel-steps'));
    expect(steps.className).toBe('sel-steps');   // a finger that held a word sees no row
    fireEvent.pointerDown(step('Whole verse')); fireEvent.pointerUp(step('Whole verse'));   // TalkBack's double-tap is a press like a finger's
    fireEvent.click(step('Whole verse'));
    expect(words()).toBe(V[1]);
    expect(said(), 'the new words, not first the old ones').toBe('John 3:2: ' + V[1]);
    expect(steps.className).toContain('is-open');
    expect(step('Whole verse')).toBeTruthy();   // still there: the focus is on it
  });

  it('on an iPhone the focus stays where it is: Safari lets go of the words, and of their handles, as it moves', () => {
    vi.stubGlobal('CSS', { escape: (/** @type {string} */ s) => s, supports: (/** @type {string} */ p) => p === '-webkit-touch-callout' });
    const moved = vi.spyOn(HTMLElement.prototype, 'focus');
    try {
      render(<Reader />);
      hold('touch');
      expect(toolbar()).not.toBeNull();
      expect(moved).not.toHaveBeenCalled();
      expect(words()).toBe('man');
    } finally { moved.mockRestore(); vi.unstubAllGlobals(); }
  });

  /* access (12-24, Safari's engine with the iPhone's branch on): a tap on a verse raised the sheet and nothing was said. */
  it('on an iPhone what was chosen is said by a line that was in the page before, and once', () => {
    vi.stubGlobal('CSS', { escape: (/** @type {string} */ s) => s, supports: (/** @type {string} */ p) => p === '-webkit-touch-callout' });
    try {
      render(<Reader />);
      const line = /** @type {Element} */ (document.querySelector('[aria-live="polite"]'));
      expect(line.textContent).toBe('');
      hold('touch');
      expect(line.textContent).toBe('John 3:2: man');
      fireEvent.click(step('Next verse'));
      expect(line.isConnected, 'the same line, not a new one').toBe(true);
      expect(line.textContent).toBe('John 3:3: ' + V[2]);
      expect([...document.querySelectorAll('[aria-live]')].filter((e) => e.textContent), 'the steps do not say it again').toEqual([line]);
      act(() => { /** @type {any} */ (modalRegistry.peek()).dismiss('back'); });
      expect(toolbar()).toBeNull();
      expect(line.textContent, 'empty again: the same verse can be said once more').toBe('');
    } finally { vi.unstubAllGlobals(); }
  });

  it('elsewhere there is no such line: the focus goes to the sheet, which says it', () => {
    render(<Reader />);
    expect(document.querySelector('[aria-live]')).toBeNull();
  });

  it('on an iPhone a touch that Safari took for itself raises it too, though no lift is told', () => {
    vi.useFakeTimers();
    vi.stubGlobal('CSS', { escape: (/** @type {string} */ s) => s, supports: (/** @type {string} */ p) => p === '-webkit-touch-callout' });
    try {
      render(<Reader />);
      const text = /** @type {Text} */ (/** @type {Element} */ (document.querySelector('[data-hl-key="' + KEY(2) + '"]')).firstChild);
      const down = new MouseEvent('pointerdown', { bubbles: true }); Object.defineProperty(down, 'pointerType', { value: 'touch' });
      act(() => {
        /** @type {Element} */ (text.parentElement).dispatchEvent(down);
        /** @type {Selection} */ (window.getSelection()).setBaseAndExtent(text, 5, text, 8);
        document.dispatchEvent(new Event('selectionchange'));
        vi.advanceTimersByTime(900);
      });
      expect(toolbar(), 'not under a finger that is still down').toBeNull();
      act(() => { /** @type {Element} */ (text.parentElement).dispatchEvent(new Event('touchcancel', { bubbles: true })); vi.advanceTimersByTime(900); });
      expect(toolbar()).not.toBeNull();
      expect(words()).toBe('man');
    } finally { vi.unstubAllGlobals(); }
  });

  it('a mouse\u2019s selection leaves focus where it was', () => {
    render(<Reader />);
    hold('mouse');
    expect(toolbar()).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
  });
});

/* access (12-24): a letter's paragraph was named by its words alone. Its place first, and the title only on entering. */
describe('a letter\u2019s paragraph', () => {
  const P = ['Thus says The Lord.', 'Walk in My ways.', 'Peace be with you.'];
  const Letter = (/** @type {{ id: string, of?: string[] }} */ { id, of = P }) => (
    <>
      <div className="screen-layout reader">
        <nav className="top-nav" />
        <PassageDoor kind="letter" />
        <div className="screen-scroll">{of.map((t, i) => <p key={i} data-hl-key={'letter:' + id + ':' + i} data-hl-dom="true">{t}</p>)}</div>
      </div>
      <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />
    </>
  );
  const door = () => act(() => { fireEvent.click(screen.getByRole('button', { name: /^Highlight, note or copy/ })); });
  const close = () => act(() => { /** @type {any} */ (modalRegistry.peek()).dismiss('back'); });
  beforeEach(() => { g.findEntryContext = (/** @type {string} */ id) => ({ title: id === 'a' ? 'The Wide Path' : 'Wisdom' }); });
  afterEach(() => { delete g.findEntryContext; });

  it('says its place, and the letter\u2019s title with the first one chosen there', () => {
    const { rerender } = render(<Letter key="a" id="a" />);
    door();
    expect(said()).toBe('Paragraph 1 of 3, The Wide Path: ' + P[0]);
    expect(/** @type {HTMLElement} */ (toolbar()).getAttribute('aria-label')).toBe('Paragraph 1 of 3, The Wide Path: ' + P[0] + ' Text selection actions');
    fireEvent.click(step('Next paragraph'));
    expect(said()).toBe('Paragraph 2 of 3: ' + P[1]);
    fireEvent.click(step('Add the next paragraph'));
    expect(said()).toMatch(/^Paragraphs 2 to 3 of 3: /);
    close();
    door();
    expect(said(), 'chosen anew in the same letter').toBe('Paragraph 1 of 3: ' + P[0]);
    close();
    rerender(<Letter key="b" id="b" />);
    door();
    expect(said(), 'another letter').toBe('Paragraph 1 of 3, Wisdom: ' + P[0]);
    close();
    rerender(<Letter key="b" id="a" />);   // the same page drawn again for the next letter
    door();
    expect(said()).toMatch(/^Paragraph \d of 3, The Wide Path: /);
  });

  it('a study note is named by its verse, not counted among the chapter\u2019s verses', () => {
    render(<><div className="screen-scroll"><p data-hl-key="study:matthew-5:12">Rejoice.</p><p data-hl-key="study:matthew-5:12-s0">A note.</p></div><SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} /></>);
    act(() => { openPassage(document.querySelector('[data-hl-key$="-s0"]')); });
    expect(said()).toBe('Matthew 5:12 (study note): A note.');
  });

  it('a page of one paragraph has no "1 of 1"', () => {
    render(<Letter id="a" of={[P[0]]} />);
    door();
    expect(said()).toBe('The Wide Path: ' + P[0]);
  });
});

describe('a verse with a note', () => {
  /** @param {string[]} keys */
  const withNote = (keys) => {
    const segs = keys.map((key) => ({ key, ann: { id: key, groupId: 'g1', kind: 'highlight', color: 'yellow', text: 'words' } }));
    g.AnnotationStore = { get: () => [], getByGroup: () => segs, subscribe: () => () => {}, getVersion: () => 1 };
    g.NoteStore = { get: (/** @type {string} */ id) => (id === 'g1' ? { groupId: 'g1', color: 'yellow', body: 'Mine', fullText: 'words', keys, notebookIds: [], created: 1, updated: 2 } : null), subscribe: () => () => {}, getVersion: () => 1 };
    g.NotebookStore = { get: () => null };
    const Page = () => { const [open, setOpen] = React.useState(false); React.useEffect(() => setOpen(true), []); return <><Reader />{open && <NoteSheet groupId="g1" startInEditMode={false} onClose={() => setOpen(false)} />}</>; };
    render(<Page />);
  };
  afterEach(() => { delete g.NotebookStore; });

  // A tap on it opens the note alone: Copy, Compare, Related verses and Listen could not be reached from there.
  it('its note\u2019s card names the verses, and the name opens their sheet, as a tap would', () => {
    vi.useFakeTimers();
    withNote([KEY(1), KEY(2)]);
    expect(toolbar()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'John 3:1-2' }), { detail: 1 });
    act(() => { vi.advanceTimersByTime(50); });
    expect(screen.queryByRole('dialog', { name: 'Note' }), 'the card is away').toBeNull();
    expect(words()).toContain(V[0]);
    expect(words()).toContain(V[1]);
    expect(step('Copy')).toBeTruthy();
    expect(document.activeElement, 'not the keyboard\u2019s row of steps').not.toBe(step('Next verse'));
  });

  it('opened from the list of notes, with its verse on no page, the card has no such button', () => {
    withNote(['bible:romans:8:28']);
    expect(screen.getByRole('dialog', { name: 'Note' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Romans 8:28' })).toBeNull();
  });
});
