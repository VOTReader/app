// @ts-nocheck
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

vi.mock('../utils/platform-bridge.js', () => ({
  PlatformBridge: { isAndroid: false, setImmersiveMode: vi.fn() },
}));
vi.mock('../utils/toast.js', () => ({ showToast: vi.fn() }));

import { PlatformBridge } from '../utils/platform-bridge.js';
import { showToast } from '../utils/toast.js';
import { FULLSCREEN_GESTURE_EVENT } from '../utils/fullscreen-gesture-event.js';
import { isFullscreenGestureTarget, useFullscreenGesture } from './use-fullscreen-gesture.js';

function mount(props = {}) {
  return renderHook((current) => useFullscreenGesture(current), {
    initialProps: { enabled: true, hintCount: 0, onHintShown: vi.fn(), ...props },
  });
}

function doubleTap(target, x = 20, y = 20) {
  act(() => {
    target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0 }));
    target.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y, button: 0 }));
    target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0 }));
    target.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: x, clientY: y, button: 0 }));
  });
}

beforeEach(() => { document.documentElement.requestFullscreen = vi.fn(); });   // jsdom has none
afterEach(() => {
  cleanup();
  delete document.documentElement.requestFullscreen;
  vi.clearAllMocks();
  PlatformBridge.isAndroid = false;
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
  document.body.replaceChildren();
});

describe('useFullscreenGesture', () => {
  it('enters fullscreen on an open-area double tap and teaches the shortcut for four seconds', () => {
    const onHintShown = vi.fn();
    mount({ onHintShown });
    const prose = document.body.appendChild(document.createElement('p'));
    doubleTap(prose);

    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledWith(true);
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      id: 'vot-toast-fullscreen-hint', durationMs: 4000,
      text: 'Double-tap an empty part of the page to leave full screen.',
    }));
    expect(onHintShown).toHaveBeenCalledWith(1);
  });

  // 12-27: Safari on an iPhone shows no page full screen; two taps there said how to leave a full screen that had not come.
  it('a browser without full screen: two taps ask for nothing, tell nobody and say nothing', () => {
    delete document.documentElement.requestFullscreen;
    const heard = vi.fn();
    document.addEventListener(FULLSCREEN_GESTURE_EVENT, heard);
    const onHintShown = vi.fn();
    mount({ onHintShown });
    doubleTap(document.body.appendChild(document.createElement('p')));
    document.removeEventListener(FULLSCREEN_GESTURE_EVENT, heard);
    expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
    expect(heard).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
    expect(onHintShown).not.toHaveBeenCalled();
  });

  it('returns web fullscreen to regular view without repeating the teaching toast', () => {
    mount();
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: document.documentElement });
    const prose = document.body.appendChild(document.createElement('p'));
    doubleTap(prose);

    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledWith(false);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('keeps Android state across toggles without needing a native readback method', () => {
    PlatformBridge.isAndroid = true;
    mount();
    const prose = document.body.appendChild(document.createElement('p'));
    doubleTap(prose);
    doubleTap(prose);

    expect(PlatformBridge.setImmersiveMode).toHaveBeenNthCalledWith(1, true);
    expect(PlatformBridge.setImmersiveMode).toHaveBeenNthCalledWith(2, false);
  });

  it('Android: going from a reader to a tab screen hands the system bars back (android 9)', () => {
    PlatformBridge.isAndroid = true;
    const view = mount({ screen: 'vot-letter' });
    act(() => { document.dispatchEvent(new Event('vot:fullscreen-toggle')); });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenLastCalledWith(true);
    // another reading page keeps it
    view.rerender({ enabled: true, hintCount: 0, onHintShown: vi.fn(), screen: 'bible-ch' });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledTimes(1);
    // Back to Read: the tab bar would sit on the bottom edge with no way out
    view.rerender({ enabled: true, hintCount: 0, onHintShown: vi.fn(), screen: 'home' });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledTimes(2);
    expect(PlatformBridge.setImmersiveMode).toHaveBeenLastCalledWith(false);
    // and the next toggle enters again, not leaves twice
    view.rerender({ enabled: true, hintCount: 0, onHintShown: vi.fn(), screen: 'vot-letter' });
    act(() => { document.dispatchEvent(new Event('vot:fullscreen-toggle')); });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenLastCalledWith(true);
  });

  it('ignores controls, modal surfaces, and disabled or GardenView calls', () => {
    const button = document.body.appendChild(document.createElement('button'));
    const prose = document.body.appendChild(document.createElement('p'));
    const { rerender } = mount();
    doubleTap(button);
    expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();

    const dialog = document.body.appendChild(document.createElement('div'));
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    doubleTap(prose);
    expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
    dialog.remove();

    rerender({ enabled: false, hintCount: 0, onHintShown: vi.fn() });
    doubleTap(prose);
    expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
  });

  /* Settings hunt (2026-11-04): Settings › Double-Tap / Click Fullscreen turned OFF while the gesture held
     fullscreen forgot the Android state and left the system bars hidden, with the one way out (the double
     tap) gone. A reader who switches it off because fullscreen keeps happening by accident is in fullscreen
     at that moment. Off now hands the screen back; a pause for GardenView (which owns immersive mode
     itself) still does not. */
  it('Android: switching the setting off while fullscreen returns to regular view', () => {
    PlatformBridge.isAndroid = true;
    const { rerender } = mount();
    const prose = document.body.appendChild(document.createElement('p'));
    doubleTap(prose);
    expect(PlatformBridge.setImmersiveMode).toHaveBeenLastCalledWith(true);
    rerender({ enabled: false, hintCount: 1, onHintShown: vi.fn() });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenLastCalledWith(false);
  });

  it('web: switching the setting off while fullscreen leaves fullscreen', () => {
    const { rerender } = mount();
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: document.documentElement });
    rerender({ enabled: false, hintCount: 1, onHintShown: vi.fn() });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledWith(false);
  });

  it('switching it off in regular view, or starting off, changes nothing', () => {
    PlatformBridge.isAndroid = true;
    const { rerender } = mount({ enabled: false });
    rerender({ enabled: true, hintCount: 0, onHintShown: vi.fn() });
    rerender({ enabled: false, hintCount: 0, onHintShown: vi.fn() });
    expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
  });

  it('a pause for GardenView leaves immersive mode to the Garden, and the gesture resumes after it', () => {
    PlatformBridge.isAndroid = true;
    const { rerender } = mount();
    const prose = document.body.appendChild(document.createElement('p'));
    doubleTap(prose);
    rerender({ enabled: true, paused: true, hintCount: 1, onHintShown: vi.fn() });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledTimes(1);   // only the double tap's (true)
    doubleTap(prose);
    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledTimes(1);   // paused: no gesture
    rerender({ enabled: true, paused: false, hintCount: 1, onHintShown: vi.fn() });
    doubleTap(prose);                                                   // the Garden handed back regular view
    expect(PlatformBridge.setImmersiveMode).toHaveBeenLastCalledWith(true);
  });

  /* App() passes onHintShown as an inline arrow, so a dep on it re-ran this
     effect on EVERY App render — tearing down and re-adding both capture-phase
     document listeners each time. Listener churn on the app root is the shape
     of the input-lag class this app has been bitten by before. */
  it('does not resubscribe its document listeners when the caller re-renders', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const { rerender } = mount({ hintCount: 0 });
    const baseline = add.mock.calls.filter(([t]) => t === 'pointerup').length;

    // Exactly what App() does every render: a brand-new arrow identity.
    for (let i = 0; i < 5; i += 1) {
      rerender({ enabled: true, hintCount: 0, onHintShown: () => {} });
    }

    expect(add.mock.calls.filter(([t]) => t === 'pointerup').length).toBe(baseline);
    expect(remove.mock.calls.filter(([t]) => t === 'pointerup').length).toBe(0);
    add.mockRestore();
    remove.mockRestore();
  });

  it('reads the CURRENT hint count and callback despite not depending on them', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = mount({ hintCount: 0, onHintShown: first });
    rerender({ enabled: true, hintCount: 2, onHintShown: second });
    const prose = document.body.appendChild(document.createElement('p'));
    doubleTap(prose);

    expect(second).toHaveBeenCalledWith(3);   // current count, not the mounted 0
    expect(first).not.toHaveBeenCalled();     // stale callback never fires
  });

  /* W46: on desktop a double-click on a word selects it. That second click
     must not also flip the app into fullscreen. Touch keeps its double-tap
     anywhere outside a control. */
  function pointer(type, target, pointerType, x = 20, y = 20) {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    target.dispatchEvent(event);
  }
  function verse(text = 'In the beginning was the Word') {
    const el = document.body.appendChild(document.createElement('p'));
    el.setAttribute('data-hl-key', 'bible:John:1:1');
    el.textContent = text;
    return el;
  }

  it('leaves a desktop double-click on reading text to select the word', () => {
    mount();
    const prose = verse();
    act(() => {
      pointer('pointerdown', prose, 'mouse');
      pointer('pointerup', prose, 'mouse');
      pointer('pointerdown', prose, 'mouse');
      pointer('pointerup', prose, 'mouse');
    });
    expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
  });

  /** The browser selecting a word on the second press; its box is where it is drawn. */
  function selectWord(node, start, end, box) {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    range.getClientRects = () => [box];
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
  }

  it('leaves a desktop double-click that selected the word under the pointer alone anywhere', () => {
    mount();
    const heading = document.body.appendChild(document.createElement('h2'));
    heading.textContent = 'The Hidden Manna';
    act(() => {
      pointer('pointerdown', heading, 'mouse');
      pointer('pointerup', heading, 'mouse');
      pointer('pointerdown', heading, 'mouse');
      selectWord(heading.firstChild, 4, 10, { left: 10, right: 60, top: 10, bottom: 30 });
      pointer('pointerup', heading, 'mouse');
    });
    expect(PlatformBridge.setImmersiveMode).not.toHaveBeenCalled();
    window.getSelection().removeAllRanges();
  });

  /* Chrome answers a double-click on blank margin by selecting the nearest
     word (measured: the chapter heading, 500 px away). That is still the open
     area the reader double-clicked, and the word is let go: its menu rose over
     the page, and auto scroll stood still for it (12-27). */
  it('still toggles when the double-click on the margin selected a word somewhere else, and lets that word go', () => {
    mount();
    const margin = document.body.appendChild(document.createElement('div'));
    const heading = document.body.appendChild(document.createElement('h2'));
    heading.textContent = 'NICODEMUS';
    act(() => {
      pointer('pointerdown', margin, 'mouse');
      pointer('pointerup', margin, 'mouse');
      pointer('pointerdown', margin, 'mouse');
      selectWord(heading.firstChild, 0, 9, { left: 500, right: 640, top: 200, bottom: 230 });
      pointer('pointerup', margin, 'mouse');
    });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledTimes(1);
    expect(String(window.getSelection())).toBe('');
  });

  it('still toggles on a desktop double-click in an open area, and on a touch double-tap on text', () => {
    mount();
    const margin = document.body.appendChild(document.createElement('div'));
    act(() => {
      pointer('pointerdown', margin, 'mouse');
      pointer('pointerup', margin, 'mouse');
      pointer('pointerdown', margin, 'mouse');
      pointer('pointerup', margin, 'mouse');
    });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledTimes(1);

    const prose = verse();
    act(() => {
      pointer('pointerdown', prose, 'touch', 60, 60);
      pointer('pointerup', prose, 'touch', 60, 60);
      pointer('pointerdown', prose, 'touch', 60, 60);
      pointer('pointerup', prose, 'touch', 60, 60);
    });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledTimes(2);
  });

  it('a touch double-tap leaves chosen words alone: it chose none itself', () => {
    mount();
    const heading = document.body.appendChild(document.createElement('h2'));
    heading.textContent = 'NICODEMUS';
    const prose = verse();
    act(() => {
      selectWord(heading.firstChild, 0, 9, { left: 500, right: 640, top: 200, bottom: 230 });
      for (const type of ['pointerdown', 'pointerup', 'pointerdown', 'pointerup']) pointer(type, prose, 'touch', 60, 60);
    });
    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledTimes(1);
    expect(String(window.getSelection())).toBe('NICODEMUS');
  });

  it('stops showing the hint after the first few fullscreen entries', () => {
    const onHintShown = vi.fn();
    mount({ hintCount: 3, onHintShown });
    const prose = document.body.appendChild(document.createElement('p'));
    doubleTap(prose);

    expect(PlatformBridge.setImmersiveMode).toHaveBeenCalledWith(true);
    expect(showToast).not.toHaveBeenCalled();
    expect(onHintShown).not.toHaveBeenCalled();
  });
});

describe('isFullscreenGestureTarget', () => {
  it('accepts plain reading content and rejects obvious interactive surfaces', () => {
    const prose = document.body.appendChild(document.createElement('p'));
    const control = document.body.appendChild(document.createElement('div'));
    control.className = 'custom-control';
    document.body.className = 'history-in-nav';
    expect(isFullscreenGestureTarget(prose)).toBe(true);
    expect(isFullscreenGestureTarget(document.body)).toBe(true);
    expect(isFullscreenGestureTarget(control)).toBe(false);
  });

  /* Review 12-03 LOW 2: section titles became role="heading" (lw-check-6), so no selector caught them and a double
     tap that started on one hid the titles AND toggled fullscreen. The tap that hides them is the title's own. */
  it('a tappable section title (a heading now, not a button) is its own tap, not the fullscreen gesture', () => {
    const h = document.body.appendChild(document.createElement('div'));
    h.className = 'section-heading section-heading-tappable';
    h.setAttribute('role', 'heading'); h.setAttribute('aria-level', '2');
    const inner = h.appendChild(document.createElement('span'));
    expect(isFullscreenGestureTarget(h)).toBe(false);
    expect(isFullscreenGestureTarget(inner)).toBe(false);
  });

  // A verse in Hebrew or Greek takes the keyboard (Enter opens its words, 12-26), and the double tap on it was gone.
  it('a verse the keyboard can stand on is reading text, and a control in it is not', () => {
    const verse = document.body.appendChild(document.createElement('span'));
    verse.className = 'verse';
    verse.tabIndex = 0;
    const words = verse.appendChild(document.createElement('span'));
    const link = verse.appendChild(document.createElement('span'));
    link.setAttribute('role', 'button');
    link.tabIndex = 0;
    expect(isFullscreenGestureTarget(words)).toBe(true);
    expect(isFullscreenGestureTarget(link)).toBe(false);
  });
});
