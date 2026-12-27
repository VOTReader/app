/* The sheet for the chosen words and Google's search bar (Corbin 12-26: "I'd like the app to bump up when google search
   comes up, so that it doesn't cover any UI elements"). google-bar.test.js has the room and its rules; here is when the sheet
   makes it and gives it back. Real measures, on Chrome 158: D:\Swarm lane vot-overhaul, notes-1226/bar/device.md. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, screen, fireEvent } from '@testing-library/react';
import { SelectionToolbar } from './SelectionToolbar.jsx';
import { barRoom, keptAway, makeRoom } from './google-bar.js';
import { snapSelectionRange } from '../../renderer/annotation-engine.jsx';

const V = ['There was a man of the Pharisees named Nicodemus.', 'This man came to Jesus by night.', 'Jesus answered and said to him.'];
const g = /** @type {any} */ (globalThis);
const toolbar = () => /** @type {HTMLElement | null} */ (screen.queryByRole('toolbar'));
const verse = (/** @type {number} */ n) => /** @type {HTMLElement} */ (document.querySelector('[data-hl-key="bible:john:3:' + n + '"]'));
const col = () => /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
const sel = () => /** @type {Selection} */ (window.getSelection());

const Reader = () => (
  <>
    <div className="screen-layout reader">
      <nav className="top-nav" />
      <div className="screen-scroll" tabIndex={-1}>
        {V.map((t, i) => <span key={i} className="verse"><span className="verse-num">{i + 1} </span><span data-hl-key={'bible:john:3:' + (i + 1)}>{t}</span> </span>)}
      </div>
      <div className="note-card"><p>Born again: born of water and of the Spirit.</p></div>
    </div>
    <SelectionToolbar onLinkRequest={() => {}} onNoteRequest={() => {}} />
  </>
);
function finger(/** @type {Element} */ on, type = 'pointerdown', pointerType = 'touch') {
  const e = new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerType });
  if (e.pointerType !== pointerType) Object.defineProperty(e, 'pointerType', { value: pointerType });
  act(() => { on.dispatchEvent(e); });
}
/** A hold as Chrome plays it: the finger is down, Chrome chooses the word, and sends its contextmenu in the same moment. */
function hold(/** @type {Element} */ el, from = 0, to = 5, pointerType = 'touch') {
  finger(el, 'pointerdown', pointerType);
  const t = /** @type {Text} */ (el.firstChild);
  act(() => { sel().setBaseAndExtent(t, from, t, to); fireEvent.contextMenu(el, { clientX: 5, clientY: 5 }); });
}
const changed = () => act(() => { document.dispatchEvent(new Event('selectionchange')); });
const wait = (/** @type {number} */ ms) => act(() => new Promise((r) => { setTimeout(r, ms); }));

beforeEach(() => {
  Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { platform: 'Android', brands: [{ brand: 'Chromium', version: '158' }, { brand: 'Google Chrome', version: '158' }] } });
  g.HL_COLORS = ['yellow', 'green'];
  g.HighlightStore = { get: () => [] };
  g.snapSelectionRange = snapSelectionRange;
  g.AnnotationStore = { get: () => [], getByGroup: () => [], subscribe: () => () => {} };
  g.NoteStore = { get: () => null };
});
afterEach(() => {
  cleanup();
  sel().removeAllRanges();
  document.dispatchEvent(new Event('selectionchange'));
  makeRoom(false);
  document.documentElement.removeAttribute('style');
  delete /** @type {any} */ (navigator).userAgentData;
  for (const k of ['HL_COLORS', 'HighlightStore', 'AnnotationStore', 'NoteStore', 'snapSelectionRange', 'StateStore']) delete g[k];
});

describe('the sheet stands clear of Google’s bar', () => {
  it('the room is there before the sheet is, so the sheet rises once', () => {
    render(<Reader />);
    const made = vi.fn();
    const set = vi.spyOn(document.documentElement.style, 'setProperty').mockImplementation((name, px) => { made(name, px, !!toolbar()); });
    hold(verse(1));
    set.mockRestore();
    expect(made.mock.calls).toEqual([['--google-sheet', '70px', false], ['--google-bar', '0px', false]]);
    expect(toolbar()).not.toBeNull();
  });

  it('it goes with the sheet, however that goes', async () => {
    render(<Reader />);
    hold(verse(1));
    sel().removeAllRanges();
    changed();
    await wait(400);
    expect(toolbar()).toBeNull();
    expect(barRoom()).toBe(0);
  });

  it('+ keeps it: the button stays under the finger', () => {
    render(<Reader />);
    hold(verse(1), 0, V[0].length);
    fireEvent.click(screen.getByRole('button', { name: /^Add the next verse/ }));
    expect(String(sel())).toContain(V[1]);
    expect(barRoom()).toBe(70);
  });

  it('a mouse’s right-click makes none', () => {
    render(<Reader />);
    hold(verse(1), 0, 5, 'mouse');
    expect(toolbar()).not.toBeNull();
    expect(barRoom()).toBe(0);
  });

  it('a tap in the room itself reached the page, so no bar lies there: the sheet comes down', () => {
    render(<Reader />);
    hold(verse(1));
    const sheet = /** @type {HTMLElement} */ (toolbar());
    fireEvent.click(sheet, { clientY: window.innerHeight - 71 });
    expect(barRoom()).toBe(70);
    fireEvent.click(sheet, { clientY: window.innerHeight - 20 });
    expect(barRoom()).toBe(0);
    expect(toolbar()).not.toBeNull();
  });

  it('a word held in a footnote’s card: the card makes room, no sheet comes, and Android’s own menu stays', () => {
    render(<Reader />);
    const p = /** @type {Element} */ (document.querySelector('.note-card p'));
    finger(p);
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => { sel().setBaseAndExtent(/** @type {Node} */ (p.firstChild), 0, /** @type {Node} */ (p.firstChild), 4); p.dispatchEvent(e); });
    expect(e.defaultPrevented).toBe(false);
    expect(toolbar()).toBeNull();
    expect(barRoom()).toBe(70);
    sel().removeAllRanges();
    changed();
    expect(barRoom()).toBe(0);
  });
});

describe('Chrome widens the held word itself', () => {
  // The words stand in the middle of the glass (jsdom draws nothing).
  beforeEach(() => {
    const box = /** @type {any} */ ({ left: 20, right: 60, width: 40, top: 300, bottom: 328, height: 28, x: 20, y: 300 });
    /** @type {any} */ (Range.prototype).getClientRects = () => [box];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(/** @this {Element} */ function () {
      return /** @type {any} */ (this.matches('.screen-scroll') ? { left: 0, right: 400, width: 400, top: 0, bottom: 700, height: 700 } : { left: 0, right: 0, width: 0, top: 0, bottom: 0, height: 0 });
    });
  });
  afterEach(() => { delete /** @type {any} */ (Range.prototype).getClientRects; vi.restoreAllMocks(); });

  it('the sheet stays, and is for the new words', async () => {
    render(<Reader />);
    hold(verse(1), 12, 15);
    changed();
    await wait(200);
    const t = /** @type {Text} */ (verse(1).firstChild);
    act(() => { sel().setBaseAndExtent(t, 12, t, 32); });
    changed();
    expect(toolbar()?.classList.contains('is-adjusting')).toBe(false);
    await wait(600);
    expect(toolbar()?.classList.contains('is-adjusting')).toBe(false);
    expect(barRoom()).toBe(70);
  });

  it('in another browser a change under the sheet still hides it till the words are still', async () => {
    delete /** @type {any} */ (navigator).userAgentData;
    render(<Reader />);
    hold(verse(1), 12, 15);
    changed();
    await wait(200);
    const t = /** @type {Text} */ (verse(1).firstChild);
    act(() => { sel().setBaseAndExtent(t, 12, t, 32); });
    changed();
    expect(toolbar()?.classList.contains('is-adjusting')).toBe(true);
  });
});

describe('the bar kept away', () => {
  beforeEach(() => {
    g.StateStore = { get: () => ({ settings: { googleBar: false } }), subscribe: () => () => {} };
    // Chrome keeps the words as the focus moves; jsdom lets them go.
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(/** @this {HTMLElement} */ function (o) {
      const { anchorNode: a, anchorOffset: i, focusNode: f, focusOffset: j } = sel();
      focus.call(this, o);
      if (a && f) sel().setBaseAndExtent(a, i, f, j);
    });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('the column takes the focus in the hold, the sheet 300 ms after: at once, the bar came', async () => {
    render(<Reader />);
    hold(verse(1));
    expect(toolbar()).not.toBeNull();
    expect(barRoom()).toBe(0);
    expect(keptAway()).toBe(true);
    expect(document.activeElement).toBe(col());
    await wait(200);
    expect(document.activeElement).toBe(col());
    await wait(200);
    expect(document.activeElement).toBe(toolbar());
    expect(String(sel()), 'the words are chosen still').toBe('There');
    expect(keptAway(), 'and for as long as they are').toBe(true);
  });

  it('... and again after a handle was dragged under it', async () => {
    render(<Reader />);
    hold(verse(1));
    await wait(400);
    act(() => { fireEvent.contextMenu(verse(1), { clientX: 5, clientY: 5 }); });
    expect(document.activeElement).toBe(col());
    await wait(400);
    expect(document.activeElement).toBe(toolbar());
    expect(keptAway()).toBe(true);
  });

  it('nothing is left on the column once they are let go', async () => {
    render(<Reader />);
    hold(verse(1));
    sel().removeAllRanges();
    changed();
    await wait(400);
    expect(toolbar()).toBeNull();
    expect(keptAway()).toBe(false);
    expect(col().hasAttribute('inputmode')).toBe(false);
  });
});

/* Firefox on Android (162): it sends contextmenu first and chooses the held word after it. The page chose the word itself and
   cancelled the event, so the words stood without handles, 5 holds of 5. */
describe('Firefox on Android chooses the held word itself, with its handles', () => {
  beforeEach(() => {
    delete /** @type {any} */ (navigator).userAgentData;
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0');
  });
  afterEach(() => { vi.restoreAllMocks(); });
  const menu = (/** @type {Element} */ on) => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }); act(() => { on.dispatchEvent(e); }); return e; };

  it('its event is left alone, the lift raises the sheet, and the focus stays, or the handles would go with it', async () => {
    render(<Reader />);
    finger(verse(1));
    expect(menu(verse(1)).defaultPrevented).toBe(false);
    expect(String(sel()), 'nothing chosen by the page').toBe('');
    const t = /** @type {Text} */ (verse(1).firstChild);
    act(() => { sel().setBaseAndExtent(t, 0, t, 5); });
    changed();
    finger(verse(1), 'pointerup');
    await wait(400);
    expect(toolbar()).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
    expect(String(sel())).toBe('There');
  });

  it('a mouse’s right-click is the page’s, as ever', () => {
    render(<Reader />);
    finger(verse(1), 'pointerdown', 'mouse');
    const t = /** @type {Text} */ (verse(1).firstChild);
    act(() => { sel().setBaseAndExtent(t, 0, t, 5); });
    expect(menu(verse(1)).defaultPrevented).toBe(true);
    expect(toolbar()).not.toBeNull();
  });
});
