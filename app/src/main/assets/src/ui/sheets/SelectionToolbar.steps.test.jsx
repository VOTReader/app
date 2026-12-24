/* Marking a verse without a finger (12-22). Highlight, Note and Copy began only with a finger held on the words and its
   handles dragged: a keyboard could not begin, and TalkBack's double-tap-and-hold (S22) picked one word of the verse,
   raised the toolbar without saying so and left it at the end of the page's order. The door over a reading page
   (ui/components/PassageDoor.jsx) and the toolbar's first row (utils/passage-pick.js) are the way in. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, screen, fireEvent, within } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { PassageDoor } from '../components/PassageDoor.jsx';
import { modalRegistry } from '../../hooks/use-modal-registry.js';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';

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
});
afterEach(() => {
  cleanup();
  const s = window.getSelection(); if (s) s.removeAllRanges();
  for (const k of ['HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'snapSelectionRange']) delete g[k];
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
