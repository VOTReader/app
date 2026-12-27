/* google-bar.js: the room the app makes for Google's search bar, and the way the bar is kept away.
   What the bar does was measured on a real Android Chrome (158, D:\Swarm lane vot-overhaul, notes-1226/bar/device.md). jsdom
   has no such bar, so what is pinned here is what the app does about it, and that elsewhere it does nothing at all. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { barRoom, hasGoogleBar, keptAway, makeRoom, scrolled, wordsHeld } from './google-bar.js';

const g = /** @type {any} */ (globalThis);
const root = document.documentElement;
const CHROME = ['Not:A-Brand', 'Chromium', 'Google Chrome'];
/** The browser's own name for itself. @param {string[] | null} brands @param {string} [platform] */
const browser = (brands, platform = 'Android') => {
  Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: brands ? { platform, mobile: true, brands: brands.map((brand) => ({ brand, version: '158' })) } : undefined });
};
const setting = (/** @type {any} */ settings) => { g.StateStore = { get: () => ({ settings }) }; };
/** @type {HTMLElement} */ let col;
/** @type {Text} */ let text;
const choose = (from = 0, to = 5) => /** @type {Selection} */ (window.getSelection()).setBaseAndExtent(text, from, text, to);
const edit = () => /** @type {any} */ (col.style).webkitUserModify;

beforeEach(() => {
  browser(CHROME);
  document.body.innerHTML = '<div class="screen-scroll" tabindex="-1"><p>For God so loved the world</p></div><div class="note-card"><i></i></div>';
  col = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
  text = /** @type {Text} */ (/** @type {HTMLElement} */ (col.firstChild).firstChild);
  choose();
});
afterEach(() => {
  /** @type {Selection} */ (window.getSelection()).removeAllRanges();
  document.dispatchEvent(new Event('selectionchange'));
  makeRoom(false);
  root.removeAttribute('style');
  delete g.StateStore;
  delete /** @type {any} */ (navigator).userAgentData;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('which browser has the bar', () => {
  it('Google’s own Chrome on Android, and no other', () => {
    expect(hasGoogleBar()).toBe(true);
    for (const other of [['Chromium', 'Microsoft Edge'], ['Chromium', 'Samsung Internet'], ['Chromium', 'Brave'], ['Chromium', 'Android WebView'], null]) {
      browser(other);
      expect(hasGoogleBar(), String(other)).toBe(false);
    }
    browser(CHROME, 'Windows');
    expect(hasGoogleBar(), 'the same Chrome on a computer').toBe(false);
  });

  it.each([[true], [false]])('elsewhere nothing changes, whatever the setting says (%s)', (googleBar) => {
    browser(['Chromium', 'Samsung Internet']);
    setting({ googleBar });
    const heard = vi.spyOn(document, 'addEventListener'), heardCol = vi.spyOn(col, 'addEventListener');
    wordsHeld(col);
    wordsHeld(null);
    scrolled(Infinity, col);
    expect(barRoom()).toBe(0);
    expect(keptAway()).toBe(false);
    expect(root.getAttribute('style')).toBe(null);
    expect(col.outerHTML).toBe('<div class="screen-scroll" tabindex="-1"><p>For God so loved the world</p></div>');
    expect(heard).not.toHaveBeenCalled();
    expect(heardCol).not.toHaveBeenCalled();
  });
});

describe('the room', () => {
  const px = () => ['--google-sheet', '--google-bar'].map((name) => root.style.getPropertyValue(name));
  it('is 70 px from the hold on, at the foot of the words’ sheet, and is given back', () => {
    wordsHeld(col);
    expect(barRoom()).toBe(70);
    expect(px(), 'the sheet lies over all the rest there').toEqual(['70px', '0px']);
    expect(keptAway()).toBe(false);
    makeRoom(false);
    expect(barRoom()).toBe(0);
    expect(px()).toEqual(['0px', '0px']);
  });

  it('is under everything at the foot when no sheet is: words elsewhere, or a sheet that stands beside its words', () => {
    wordsHeld(null);
    expect(px()).toEqual(['0px', '70px']);
    wordsHeld(col);
    expect(px(), 'a verse held next').toEqual(['70px', '0px']);
    wordsHeld(col, true);
    expect(px(), 'a window with room').toEqual(['0px', '70px']);
  });

  it('is counted in the page’s own px when Chrome’s page zoom makes those bigger', () => {
    vi.spyOn(window, 'outerWidth', 'get').mockReturnValue(412);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(275);   // 150 %
    makeRoom(true);
    expect(barRoom()).toBe(47);
  });

  it('is not made for more than 1000 characters, where Chrome has no bar', () => {
    text.data = 'x'.repeat(1400);
    choose(0, 1001);
    wordsHeld(col);
    expect(barRoom()).toBe(0);
    choose(0, 1000);
    wordsHeld(col);
    expect(barRoom()).toBe(70);
    choose(0, 1001);
    wordsHeld(col);   // the handle dragged on
    expect(barRoom()).toBe(0);
  });

  it('goes when a finger that came down since scrolls the page; not at the page’s own glide, not for the card’s own text', () => {
    const before = performance.now();
    wordsHeld(col);
    scrolled(before, col);
    expect(barRoom(), 'the app brings the words into sight').toBe(70);
    const after = performance.now() + 1;
    scrolled(after, document.querySelector('.note-card i'));
    expect(barRoom(), 'the card scrolls to what a tap opened in it').toBe(70);
    scrolled(after, col);
    expect(barRoom()).toBe(0);
  });

  it('a second word held while the sheet is up: the page’s glide to that one leaves it, too', async () => {
    wordsHeld(col);
    await new Promise((r) => { setTimeout(r, 5); });
    const pressed = performance.now();
    await new Promise((r) => { setTimeout(r, 5); });
    wordsHeld(col);
    scrolled(pressed, col);
    expect(barRoom()).toBe(70);
  });
});

describe('the bar kept away (the setting is off)', () => {
  beforeEach(() => setting({ googleBar: false }));

  it('makes the column a text that can be edited, and no room', () => {
    wordsHeld(col);
    expect(keptAway()).toBe(true);
    expect(barRoom()).toBe(0);
    expect(edit(), 'not read-write-plaintext-only: that one loses the end handle at a line’s end').toBe('read-write');
    expect(col.getAttribute('inputmode'), 'no keyboard').toBe('none');
    expect(col.style.caretColor).toBe('transparent');
    expect(document.activeElement).toBe(col);
    expect(col.hasAttribute('contenteditable'), 'the app’s own code looks for that one').toBe(false);
  });

  it('nobody can write in it', () => {
    wordsHeld(col);
    const e = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: 'x' });
    /** @type {HTMLElement} */ (col.firstChild).dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it('stays while the words change, and leaves no trace once they are let go', () => {
    wordsHeld(col);
    choose(4, 7);
    document.dispatchEvent(new Event('selectionchange'));
    expect(edit()).toBe('read-write');
    wordsHeld(col);   // the lift after a drag
    /** @type {Selection} */ (window.getSelection()).removeAllRanges();
    document.dispatchEvent(new Event('selectionchange'));
    expect(keptAway()).toBe(false);
    expect(edit()).toBeFalsy();
    expect(col.style.length).toBe(0);
    expect(col.hasAttribute('inputmode')).toBe(false);
    const e = new InputEvent('beforeinput', { bubbles: true, cancelable: true });
    col.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it('moves to the column the next words are in', () => {
    const other = document.createElement('div');
    other.tabIndex = -1;
    document.body.appendChild(other);
    wordsHeld(col);
    wordsHeld(other);
    expect(edit()).toBeFalsy();
    expect(/** @type {any} */ (other.style).webkitUserModify).toBe('read-write');
    /** @type {Selection} */ (window.getSelection()).removeAllRanges();
    document.dispatchEvent(new Event('selectionchange'));
    expect(/** @type {any} */ (other.style).webkitUserModify).toBeFalsy();
  });

  it('a footnote’s card makes room all the same: Android’s menu there would offer Cut and Paste', () => {
    wordsHeld(null);
    expect(keptAway()).toBe(false);
    expect(barRoom()).toBe(70);
  });
});
