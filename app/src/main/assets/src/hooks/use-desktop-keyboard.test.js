/* W4.2 — useDesktopKeyboard tests. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useDesktopKeyboard } from './use-desktop-keyboard.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import { modalRegistry } from './use-modal-registry.js';

/** @param {string} key @param {any} [opts] */
function press(key, opts = {}) {
  const target = opts.target || document;
  const init = { key, bubbles: true, cancelable: true, ...opts };
  delete init.target;
  target.dispatchEvent(new KeyboardEvent('keydown', init));
}

let _hook, _origGoSearch, _origIsAndroid;

// Explicitly unmount after each test — the hook attaches a document-level
// keydown listener, and auto-cleanup isn't unmounting it here, so without
// this the listeners accumulate across tests.
function mount() { _hook = renderHook(() => useDesktopKeyboard()); }

beforeEach(() => {
  _origGoSearch = window.__goSearch;
  _origIsAndroid = PlatformBridge.isAndroid;
  PlatformBridge.isAndroid = false;
  window.__goSearch = vi.fn();
  document.body.innerHTML = '';
});

afterEach(() => {
  if (_hook) { _hook.unmount(); _hook = null; }
  window.__goSearch = _origGoSearch;
  PlatformBridge.isAndroid = _origIsAndroid;
  document.body.innerHTML = '';
});

describe('useDesktopKeyboard — search', () => {
  it('opens search on "/"', () => {
    mount();
    press('/');
    expect(window.__goSearch).toHaveBeenCalledTimes(1);
  });

  it('opens search on Ctrl+F', () => {
    mount();
    press('f', { ctrlKey: true });
    expect(window.__goSearch).toHaveBeenCalledTimes(1);
  });

  it('does not hijack "/" while typing in an input', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    mount();
    press('/', { target: input });
    expect(window.__goSearch).not.toHaveBeenCalled();
  });
});

describe('useDesktopKeyboard — chapter arrows', () => {
  /** A reading page on screen, and the page-turn engine's one call. */
  function mountReader(turns = true) {
    const reader = document.createElement('div');
    reader.className = 'screen-layout reader';
    document.body.appendChild(reader);
    const turn = vi.fn(() => turns);
    /** @type {any} */ (window).__turnPage = turn;
    return turn;
  }
  afterEach(() => { delete /** @type {any} */ (window).__turnPage; });

  it('the arrows turn the page, right to the next and left to the one before', () => {
    const turn = mountReader();
    mount();
    press('ArrowRight');
    press('ArrowLeft');
    expect(turn.mock.calls).toEqual([['next'], ['prev']]);
  });

  it('off the reading pages (the Garden and the web have arrows of their own) nothing turns', () => {
    const turn = mountReader();
    /** @type {any} */ (document.querySelector('.reader')).remove();
    mount();
    press('ArrowRight');
    expect(turn).not.toHaveBeenCalled();
  });

  // W42 (sweep 2026-10-13): the arrows turned the chapter behind an open sheet or
  // menu (a NoteSheet then auto-dismissed, its draft gone) and "/" opened Search
  // behind it; a key a control had already handled ran again here.
  describe('W42: keys meant for something else', () => {
    afterEach(() => { modalRegistry._reset(); });

    it('an open sheet or menu (modal registry) keeps the arrows and "/" from acting behind it', () => {
      const turn = mountReader();
      modalRegistry.register({ id: 'note-sheet', dismiss: vi.fn() });
      mount();
      press('ArrowRight');
      press('/');
      press('f', { ctrlKey: true });
      expect(turn).not.toHaveBeenCalled();
      expect(window.__goSearch).not.toHaveBeenCalled();
    });

    it('a key a control already handled (defaultPrevented) is left alone', () => {
      const turn = mountReader();
      const btn = document.createElement('button');
      document.body.appendChild(btn);
      btn.addEventListener('keydown', (e) => e.preventDefault());
      mount();
      press('ArrowRight', { target: btn });
      press('/', { target: btn });
      expect(turn).not.toHaveBeenCalled();
      expect(window.__goSearch).not.toHaveBeenCalled();
    });

    it.each(['dialog', 'menu', 'radiogroup', 'tablist', 'listbox'])('arrows inside a %s move within it, not the chapter', (role) => {
      const turn = mountReader();
      const group = document.createElement('div');
      group.setAttribute('role', role);
      const item = document.createElement('button');
      group.appendChild(item);
      document.body.appendChild(group);
      mount();
      press('ArrowRight', { target: item });
      expect(turn).not.toHaveBeenCalled();
    });

    it('with nothing open, the arrows still turn the page from a plain button', () => {
      const turn = mountReader();
      const btn = document.createElement('button');
      document.body.appendChild(btn);
      mount();
      press('ArrowRight', { target: btn });
      expect(turn).toHaveBeenCalledTimes(1);
    });
  });
});

describe('useDesktopKeyboard — Android gate', () => {
  it('registers no keydown listener on Android', () => {
    PlatformBridge.isAndroid = true;
    const addSpy = vi.spyOn(document, 'addEventListener');
    mount();
    const keydownAdded = addSpy.mock.calls.some((c) => c[0] === 'keydown');
    expect(keydownAdded).toBe(false);
    addSpy.mockRestore();
  });
});
