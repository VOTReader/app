/* The web's keys (G2): / and Ctrl+K open the go-to from anywhere on the screen but a text field,
   ahead of the app's own "/ opens Search"; Enter or Space choose the line at the centre and [ ]
   step through the lines at the chosen verse, while the web itself has the keyboard; Escape and
   Android Back close the go-to first, one layer a press; the help text names the keys. The go-to
   is a stub here (goto.test.jsx drives the real one through these keys). */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { useWebKeys, WEB_KEYS_HELP, MY_WEB_KEYS_HELP } from './use-web-keys.js';
import { modalRegistry } from '../../hooks/use-modal-registry.js';
import { END_GUTTER, verseToX } from '../../utils/scripture-web/geometry.js';
import { focusState } from '../../utils/scripture-web/focus-state.js';

afterEach(() => { cleanup(); document.body.innerHTML = ''; });

const goToStub = (over = {}) => ({
  button: {}, box: null, isOpen: false,
  open: vi.fn(), close: vi.fn(), selectCentre: vi.fn(() => true), step: vi.fn(() => true), back: vi.fn(() => true),
  forward: vi.fn(() => true), ...over,
});

function mountKeys(over = {}) {
  const p = {
    graph: null, guideOpen: false, emptyShown: false, listOpen: false, detail: null, tip: null,
    closeGuide: vi.fn(), dismissEmpty: vi.fn(), closeCards: vi.fn(),
    camRef: { current: null }, camVRef: { current: null }, lastRailRef: { current: 'bottom' }, focusRef: { current: focusState() },
    viewRef: { current: { W: 0, H: 0, DPR: 1 } }, modeRef: { current: 'canonical' }, personalRef: { current: null },
    zoomCapFor: () => 1e9, yFrameFor: () => null, resetView: vi.fn(), onBack: vi.fn(), trailBack: vi.fn(() => false), dropHover: vi.fn(),
    setAnnounce: vi.fn(), schedule: vi.fn(), cancelFly: vi.fn(), goTo: goToStub(), ...over,
  };
  const hook = renderHook((props) => useWebKeys(props), { initialProps: p });
  return { p, hook, keys: () => hook.result.current };
}

/**
 * A keydown as React hands the root one: on the root itself, or bubbled up from a child.
 * @param {string} key
 * @param {{ onChild?: boolean, ctrlKey?: boolean, shiftKey?: boolean }} [opts]
 */
function rootKey(key, { onChild = false, ...mods } = {}) {
  const root = document.createElement('div');
  const child = document.createElement('button');
  root.appendChild(child);
  return {
    key, ...mods, target: onChild ? child : root, currentTarget: root,
    preventDefault: vi.fn(), stopPropagation: vi.fn(),
  };
}

/** A real keydown on the page, with the app's own document listener after it ("/ opens Search"
 * unless something took the key first, use-desktop-keyboard.js). */
function pageKey(key, target = document.body, mods = {}) {
  let searched = false;
  const app = (e) => { if (!e.defaultPrevented) searched = true; };
  document.addEventListener('keydown', app);
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods });
  target.dispatchEvent(e);
  document.removeEventListener('keydown', app);
  return { e, appSearched: searched };
}

describe('/ and Ctrl+K open the go-to', () => {
  it('from the page, ahead of the app\'s own Search', () => {
    const { p } = mountKeys();
    const { e, appSearched } = pageKey('/');
    expect(p.goTo.open).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
    expect(appSearched, 'the app did not also open its Search').toBe(false);
    pageKey('k', document.body, { ctrlKey: true });
    pageKey('K', document.body, { metaKey: true });
    expect(p.goTo.open).toHaveBeenCalledTimes(3);
  });

  it('never from a text field, nor when the go-to is up already, nor with no go-to (My Web)', () => {
    const { p, hook } = mountKeys();
    const field = document.body.appendChild(document.createElement('input'));
    const { e, appSearched } = pageKey('/', field);
    expect(p.goTo.open).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
    expect(appSearched).toBe(true);
    pageKey('k', document.body.appendChild(document.createElement('textarea')), { ctrlKey: true });
    pageKey('/', document.body.appendChild(document.createElement('select')));
    expect(p.goTo.open).not.toHaveBeenCalled();
    hook.rerender({ ...p, goTo: goToStub({ isOpen: true }) });
    pageKey('/');
    hook.rerender({ ...p, goTo: goToStub({ button: null }) });
    const mine = pageKey('/');
    expect(mine.e.defaultPrevented, 'My Web: / is the app\'s again').toBe(false);
    expect(mine.appSearched).toBe(true);
  });

  it('a plain k is a k, and the listener goes with the screen', () => {
    const { p, hook } = mountKeys();
    pageKey('k');
    pageKey('/', document.body, { altKey: true });
    expect(p.goTo.open).not.toHaveBeenCalled();
    hook.unmount();
    expect(pageKey('/').e.defaultPrevented).toBe(false);
    expect(p.goTo.open).not.toHaveBeenCalled();
  });
});

describe('Enter, Space, [ and ] on the web', () => {
  it('Enter and Space choose the line at the centre; [ steps back and ] on', () => {
    const { p, keys } = mountKeys();
    for (const k of ['Enter', ' ']) {
      const e = rootKey(k);
      keys().onKeyDown(e);
      expect(e.preventDefault).toHaveBeenCalled();
    }
    expect(p.goTo.selectCentre).toHaveBeenCalledTimes(2);
    keys().onKeyDown(rootKey('['));
    keys().onKeyDown(rootKey(']'));
    keys().onKeyDown(rootKey(']'));
    expect(p.goTo.step.mock.calls).toEqual([[-1], [1], [1]]);
  });

  it('Backspace goes back along the trail (journey.back, which nothing called: review of 2026-10-18)', () => {
    const { p, keys } = mountKeys();
    const e = rootKey('Backspace');
    keys().onKeyDown(e);
    expect(p.goTo.back).toHaveBeenCalledTimes(1);
    expect(e.preventDefault).toHaveBeenCalled();
    keys().onKeyDown(rootKey('Backspace', { onChild: true }));
    expect(p.goTo.back, 'a field or a button keeps its own Backspace').toHaveBeenCalledTimes(1);
  });

  it('Shift+Backspace goes on along the trail again, the way the reader came back (2026-11-03)', () => {
    const { p, keys } = mountKeys();
    const e = rootKey('Backspace', { shiftKey: true });
    keys().onKeyDown(e);
    expect(p.goTo.forward).toHaveBeenCalledTimes(1);
    expect(p.goTo.back).not.toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it('they are the web\'s only while the web has the keyboard: a button keeps its own Enter', () => {
    const { p, keys } = mountKeys();
    const e = rootKey('Enter', { onChild: true });
    keys().onKeyDown(e);
    keys().onKeyDown(rootKey(']', { onChild: true }));
    keys().onKeyDown(rootKey('Enter', { ctrlKey: true }));
    expect(p.goTo.selectCentre).not.toHaveBeenCalled();
    expect(p.goTo.step).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });
});

describe('Escape and Back close the go-to first', () => {
  it('one layer a press: the go-to, then the panel, then the web', () => {
    const { p, hook, keys } = mountKeys({ detail: { kind: 'arc', index: 1 }, goTo: goToStub({ isOpen: true }),
      camRef: { current: { x: 100, ppv: 8, total: 31102, y: 0 } }, viewRef: { current: { W: 800, H: 600, DPR: 1 } } });
    keys().onKeyDown(rootKey('Escape'));
    expect(p.goTo.close).toHaveBeenCalledTimes(1);
    expect(p.closeCards).not.toHaveBeenCalled();
    hook.rerender({ ...p, goTo: goToStub() });
    keys().onKeyDown(rootKey('Escape'));
    expect(p.closeCards).toHaveBeenCalledTimes(1);
    hook.rerender({ ...p, detail: null, goTo: goToStub() });
    keys().onKeyDown(rootKey('Escape'));
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });

  it('the go-to alone keeps Android Back on the web', () => {
    const { p } = mountKeys({ goTo: goToStub({ isOpen: true }) });
    const top = modalRegistry.peek();
    expect(top && top.id).toBe('scripture-web-overlay');
    top.dismiss();
    expect(p.goTo.close).toHaveBeenCalledTimes(1);
  });

  /* 2026-11-03 ("back a couple to a different link"): on a trail stop with a stop before it, the
     system Back steps back along the trail, as a browser goes back a page; Escape still closes. */
  it('on a trail stop, the system Back steps back along the trail; Escape closes the panel', () => {
    const trailBack = vi.fn(() => true);
    const { p } = mountKeys({ detail: { kind: 'verse', verse: 300 }, trailBack });
    const top = modalRegistry.peek();
    top.dismiss('back');
    expect(trailBack).toHaveBeenCalledTimes(1);
    expect(p.closeCards, 'the panel stays: it shows the stop before').not.toHaveBeenCalled();
    top.dismiss('escape');
    expect(trailBack, 'Escape is no step back').toHaveBeenCalledTimes(1);
    expect(p.closeCards).toHaveBeenCalledTimes(1);
    // nowhere to step back to: the system Back closes, as it always has
    const none = mountKeys({ detail: { kind: 'verse', verse: 300 }, trailBack: vi.fn(() => false) });
    modalRegistry.peek().dismiss('back');
    expect(none.p.closeCards).toHaveBeenCalledTimes(1);
  });
});

describe('the help text (G2)', () => {
  it('names the keys', () => {
    for (const w of [/arrow keys/i, /plus and minus/i, /\b0\b/, /Enter or Space/, /\[ and \]/, /slash|\//i, /Control\+K/, /Backspace/, /Shift\+Backspace/, /Escape/]) {
      expect(WEB_KEYS_HELP).toMatch(w);
    }
  });
  /* w4 quality hunt: My Web read the canon's help, which promised Enter, [ ] and Go to; there
     Enter does nothing and / is the app's Search */
  it("My Web's names its own keys, and none it lacks", () => {
    for (const w of [/arrow keys/i, /plus and minus/i, /\b0\b/, /Escape/, /Search/]) expect(MY_WEB_KEYS_HELP).toMatch(w);
    for (const w of [/Enter or Space/, /\[ and \]/, /Go to/, /Control\+K/, /Backspace/]) expect(MY_WEB_KEYS_HELP).not.toMatch(w);
  });
});

describe("the keys stop at the canon's ends", () => {
  it("ArrowRight at the canon's end stops with its last verse at the view's gutter, as a drag does", () => {
    const cam = { x: 31000, ppv: 2, total: 31102, y: 0 };
    const { keys } = mountKeys({ camRef: { current: cam }, viewRef: { current: { W: 3200, H: 1800, DPR: 2 } } });
    for (let i = 0; i < 20; i++) keys().onKeyDown(rootKey('ArrowRight'));
    expect((31102 - cam.x) * cam.ppv + 3200 / 2).toBeCloseTo(3200 * (1 - END_GUTTER), 6);
  });
});

/* The buttons and the keys zoomed about the middle of the view: with the whole web in sight one press took
   John 3:16, which stands at 84 % of its width, off the screen, and the reader was in the Psalms */
describe('plus and minus keep what is chosen where it is', () => {
  const W = 1000, JOHN = 26137;
  const web = (range, detail = null, ppv = 0.03) => {
    const cam = { x: 15551, ppv, total: 31102, y: 0 };
    const m = mountKeys({ detail, camRef: { current: cam }, viewRef: { current: { W, H: 600, DPR: 1 } }, focusRef: { current: focusState({ range }) } });
    return { cam, at: (v) => verseToX(cam, W, v + 0.5), press: (key) => m.keys().onKeyDown(rootKey(key)) };
  };
  it('a verse, a chapter by its middle, and of two connected verses the nearer', () => {
    for (const [range, detail, kept] of /** @type {any[]} */ ([[[JOHN, JOHN], { kind: 'verse' }, JOHN], [[JOHN - 10, JOHN + 10], null, JOHN],
      [null, { kind: 'arc', from: 5800, to: 25600, far: 'to' }, 5800], [null, { kind: 'arc', from: 5800, to: 25600, far: 'from' }, 25600]])) {
      const { cam, at, press } = web(range, detail);
      const x = at(kept);
      press('+');
      expect(cam.ppv).toBeCloseTo(0.048, 6);
      expect(at(kept)).toBeCloseTo(x, 6);
      press('+');
      press('-');
      expect(at(kept)).toBeCloseTo(x, 6);
    }
  });
  // and so on My Web, on the rail the keys move: + twice took John 3:16 off the Bible with its link's card still open
  it('on My Web a link\'s or a note\'s foot on that rail, the nearer of two, and an opened stretch\'s middle', () => {
    const personal = { votRail: null, graph: { aRail: [0, 0], bRail: [1, 0], aPos: [JOHN, 900], bPos: [150, 25600] }, underlay: { versePos: [5800], votPos: [300] } };
    for (const [focus, rail, kept] of /** @type {any[]} */ ([[{ arc: 0 }, 'bottom', JOHN], [{ arc: 0 }, 'top', 150], [{ arc: 1 }, 'bottom', 25600],
      [{ arc: 0, underlay: true }, 'bottom', 5800], [{ arc: 0, underlay: true }, 'top', 300], [{ shelf: { rail: 0, lo: JOHN - 10, hi: JOHN + 10 } }, 'bottom', JOHN]])) {
      const cam = { x: 15551, ppv: 0.03, total: 31102, y: 0 }, top = { x: 200, ppv: 2, total: 500, y: 0 }, on = rail === 'top' ? top : cam;
      const m = mountKeys({ modeRef: { current: 'personal' }, lastRailRef: { current: rail }, personalRef: { current: personal }, camRef: { current: cam }, camVRef: { current: top },
        viewRef: { current: { W, H: 600, DPR: 1 } }, focusRef: { current: focusState(focus) } });
      const x = verseToX(on, W, kept + 0.5), zoom = on.ppv;
      m.keys().onKeyDown(rootKey('+'));
      expect(on.ppv).toBeGreaterThan(zoom);
      expect(verseToX(on, W, kept + 0.5), rail + ' ' + kept).toBeCloseTo(x, 6);
    }
  });
  it('nothing chosen, or out of sight, or a card with no one place: the middle of the view stays', () => {
    for (const [range, detail, ppv] of /** @type {any[]} */ ([[null, null, 0.03], [[JOHN, JOHN], null, 1], [null, { kind: 'letter' }, 0.03]])) {
      const { cam, press } = web(range, detail, ppv);
      press('+');
      expect(cam.x).toBeCloseTo(15551, 6);
    }
  });
});

/* s26.2 (idea sweep 2026-10-22): Ctrl+= / Ctrl+- / Ctrl+0 zoomed and reset the web, and Alt+Left
   panned it, so the browser's own page zoom and Back never ran. A key held with Ctrl, Cmd or Alt is
   the browser's; the plain keys are the web's as before. */
describe("the browser's own chords pass through", () => {
  it('Ctrl+=, Ctrl+-, Ctrl+0, Cmd+= and Alt+Left move nothing and are not taken', () => {
    const cam = { x: 15000, ppv: 2, total: 31102, y: 0 };
    const { keys, p } = mountKeys({ camRef: { current: cam }, viewRef: { current: { W: 3200, H: 1800, DPR: 2 } } });
    /** @type {Array<[string, Record<string, boolean>]>} */
    const chords = [['=', { ctrlKey: true }], ['-', { ctrlKey: true }], ['0', { ctrlKey: true }],
      ['=', { metaKey: true }], ['ArrowLeft', { altKey: true }]];
    for (const [key, mods] of chords) {
      const e = rootKey(key, mods);
      keys().onKeyDown(e);
      expect(e.preventDefault, key).not.toHaveBeenCalled();
    }
    expect(cam).toEqual({ x: 15000, ppv: 2, total: 31102, y: 0 });
    expect(p.resetView).not.toHaveBeenCalled();
    // the plain keys still drive the web
    const plain = rootKey('=');
    keys().onKeyDown(plain);
    expect(plain.preventDefault).toHaveBeenCalled();
    expect(cam.ppv).toBeGreaterThan(2);
  });
});

describe('the arrow at the top left is the phone\'s own Back', () => {
  it('goes one step back along the path, and leaves only when nothing is over the web', () => {
    const trailBack = vi.fn(() => true);
    const { p, hook, keys } = mountKeys({ detail: { kind: 'verse' }, trailBack });
    keys().goBack();
    expect(trailBack).toHaveBeenCalledTimes(1);
    expect(p.closeCards).not.toHaveBeenCalled();
    expect(p.onBack, 'not out of the web from the middle of a path').not.toHaveBeenCalled();
    // the path's first verse: its panel goes, and then the web
    hook.rerender({ ...p, trailBack: vi.fn(() => false) });
    keys().goBack();
    expect(p.closeCards).toHaveBeenCalledTimes(1);
    hook.rerender({ ...p, detail: null, trailBack: vi.fn(() => false) });
    keys().goBack();
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });

  /* Chrome on a phone spends the first Back on leaving full screen, and the web makes it a Back of its own: with the
     menu or the tabs open over it the reader was out of the web, the tabs still up, or lost the card under them. */
  it('closes what is over the web and not the web\'s own (the menu, the tabs), as the phone\'s Back and Escape do', () => {
    const { p, keys } = mountKeys({ detail: { kind: 'verse' }, camRef: { current: { x: 100, ppv: 8, total: 31102, y: 0 } }, viewRef: { current: { W: 800, H: 600, DPR: 1 } } });
    const dismiss = vi.fn();
    modalRegistry.register({ id: 'tab-switcher', dismiss });
    try {
      keys().goBack();
      keys().onKeyDown(rootKey('Escape'));
      expect(dismiss.mock.calls).toEqual([['back'], ['escape']]);
      expect([p.closeCards.mock.calls.length, p.trailBack.mock.calls.length, p.onBack.mock.calls.length], 'nothing under it').toEqual([0, 0, 0]);
    } finally { modalRegistry.unregister('tab-switcher'); }
  });

  it('puts the go-to away first, and a line named under the pointer does not hold it', () => {
    const goTo = goToStub({ isOpen: true });
    const { p, hook, keys } = mountKeys({ goTo });
    keys().goBack();
    expect(goTo.close).toHaveBeenCalledTimes(1);
    expect(p.onBack).not.toHaveBeenCalled();
    hook.rerender({ ...p, goTo: goToStub(), tip: { info: {} } });
    keys().goBack();
    expect(p.onBack).toHaveBeenCalledTimes(1);
  });
});
