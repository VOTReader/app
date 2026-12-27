// @ts-nocheck
/* MoreMenu — the top bar's ⋯ menu (the redesign, 2026-09-25).
   ─────────────────────────────────────────────────────────────────────
   Pins what the compact bar promises the reader: the three icons that leave
   the bar (Settings, History, the theme switch) are reachable, by name, from
   one menu; the theme and text size change in place; leaving actions close
   it; Escape / Android Back close it through the modal registry (never a
   listener of its own); and with the compact bar off nothing renders. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { MoreMenuBtn, NavMenuContext, stepFontScale } from './MoreMenu.jsx';
import { useFocusTrap } from '../../hooks/use-focus-trap.js';
import { OfflineEditions, editionUrl } from '../../utils/offline-editions.js';

beforeEach(() => { globalThis.ReactDOM = ReactDOM; document.documentElement.requestFullscreen = vi.fn(); });   // jsdom has none
afterEach(() => { cleanup(); delete document.documentElement.requestFullscreen; });

function setup(over = {}) {
  const value = {
    enabled: true, historyEnabled: true, theme: 'dark', fontScale: '1',
    onThemeChange: vi.fn(), onSettings: vi.fn(), onHistory: vi.fn(), onFontScale: vi.fn(),
    ...over,
  };
  const utils = render(
    <NavMenuContext.Provider value={value}>
      <nav className="top-nav"><MoreMenuBtn /></nav>
      <p id="outside">page</p>
    </NavMenuContext.Provider>,
  );
  const btn = () => document.querySelector('.nav-more-btn');
  const menu = () => document.querySelector('.more-menu');
  const open = () => { act(() => { fireEvent.click(btn()); }); };
  const item = (name) => [...document.querySelectorAll('.more-menu [role^="menuitem"]')]
    .find((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === name);
  return { value, utils, btn, menu, open, item };
}

describe('MoreMenuBtn — the compact bar', () => {
  it('renders nothing with the compact bar off (the old icon row is back, untouched)', () => {
    const { btn } = setup({ enabled: false });
    expect(btn()).toBeNull();
  });

  it('is a named button that says it opens a menu, and opens it', () => {
    const { btn, menu, open } = setup();
    expect(btn().getAttribute('aria-label')).toBe('More');
    expect(btn().getAttribute('aria-haspopup')).toBe('menu');
    expect(btn().getAttribute('aria-expanded')).toBe('false');
    open();
    expect(menu()).not.toBeNull();
    expect(menu().getAttribute('role')).toBe('menu');
    expect(btn().getAttribute('aria-expanded')).toBe('true');
    expect(menu().parentElement).toBe(document.body);   // portaled over the page, not inside the bar
  });

  it('no Full screen where the browser has none (Safari on an iPhone): the row did nothing there', () => {
    delete document.documentElement.requestFullscreen;
    const { open, item } = setup();
    open();
    expect(item('Full screen')).toBeUndefined();
    expect(document.activeElement).toBe(item('Smaller text'));
  });

  it('names every action that left the bar: History, the theme, Text size, Settings', () => {
    const { open, item } = setup();
    open();
    for (const name of ['History', 'Dark', 'Light', 'Smaller text', 'Larger text', 'Settings']) {
      expect(item(name), name).toBeTruthy();
    }
    expect(document.activeElement, 'focus lands on the first item').toBe(item('Full screen'));
  });

  it('offers Reading plans when the app wires it (mw18 C8), and opens them', () => {
    const { value, open, item } = setup({ onPlans: vi.fn() });
    open();
    act(() => { fireEvent.click(item('Reading plans')); });
    expect(value.onPlans).toHaveBeenCalled();
  });

  it('leaves out History when History itself is off', () => {
    const { open, item } = setup({ historyEnabled: false });
    open();
    expect(item('History')).toBeUndefined();
    expect(item('Settings')).toBeTruthy();
  });

  it('History and Settings leave the screen: they close the menu, then act', () => {
    const s = setup();
    s.open();
    act(() => { fireEvent.click(s.item('Settings')); });
    expect(s.value.onSettings).toHaveBeenCalledTimes(1);
    expect(s.menu()).toBeNull();
    s.open();
    act(() => { fireEvent.click(s.item('History')); });
    expect(s.value.onHistory).toHaveBeenCalledTimes(1);
    expect(s.menu()).toBeNull();
  });

  it('choosing a theme switches it and closes the menu; the current theme is checked and a no-op; text size keeps it open', () => {
    const s = setup({ theme: 'dark' });
    s.open();
    expect(s.item('Dark').getAttribute('aria-checked')).toBe('true');
    expect(s.item('Light').getAttribute('aria-checked')).toBe('false');
    act(() => { fireEvent.click(s.item('Dark')); });
    expect(s.value.onThemeChange).not.toHaveBeenCalled();
    expect(s.menu(), 'a tap on the current theme still closes it').toBeNull();
    s.open();
    act(() => { fireEvent.click(s.item('Light')); });
    expect(s.value.onThemeChange).toHaveBeenCalledWith('light');
    expect(s.menu(), 'choosing a theme closes the menu').toBeNull();
    s.open();
    act(() => { fireEvent.click(s.item('Larger text')); });
    expect(s.menu(), 'text size keeps it open').not.toBeNull();
  });

  it('a finger on A+ leaves only the look on screen, pinned where it stood; a key keeps the whole menu', () => {
    const s = setup({ fontScale: '1' });
    s.open();
    act(() => { fireEvent.click(s.item('Larger text'), { detail: 0 }); });
    expect(document.querySelector('.is-sizing')).toBeNull();
    act(() => { fireEvent.click(s.item('Larger text'), { detail: 1 }); });
    const look = document.querySelector('.is-sizing');
    expect(look.getAttribute('aria-label')).toBe('Look');
    expect(look.style.getPropertyValue('--pin')).toBe(window.innerHeight + 'px');
  });

  it('text size steps by 10 % in place, shows Standard at 100 %, and stops at the slider limits', () => {
    const s = setup({ fontScale: '1' });
    s.open();
    expect(document.querySelector('.more-menu-step-value').textContent).toBe('Standard');
    act(() => { fireEvent.click(s.item('Larger text')); });
    expect(s.value.onFontScale).toHaveBeenLastCalledWith('1.1');
    act(() => { fireEvent.click(s.item('Smaller text')); });
    expect(s.value.onFontScale).toHaveBeenLastCalledWith('0.9');
    expect(s.menu()).not.toBeNull();
    cleanup();
    const top = setup({ fontScale: '3' });
    top.open();
    // Sweep low (mw10): at the limit the step reads as unavailable but stays focusable (a disabled
    // button dropped the keyboard focus that had just pressed it, and the menu's keys with it).
    const larger = top.item('Larger text');
    expect(larger.disabled).toBe(false);
    expect(larger.getAttribute('aria-disabled')).toBe('true');
    expect(top.item('Smaller text').getAttribute('aria-disabled')).toBe('false');
    act(() => { fireEvent.click(larger); });
    expect(top.value.onFontScale).not.toHaveBeenCalled();
    expect(document.querySelector('.more-menu-step-value').textContent).toBe('300%');
  });

  /* a11y (axe aria-required-children, 2026-09-27): a role=menu may own only
     menu items and groups of them, and the text size's live readout sat inside
     it. The readout the eye sees stays where it is; the announcement comes from
     a visually hidden live region portaled beside the menu instead. */
  it('the text size is announced from outside the menu, and the menu owns no live region', () => {
    const s = setup({ fontScale: '1.1' });
    s.open();
    expect(s.menu().querySelector('[aria-live]')).toBeNull();
    const live = document.querySelector('.more-menu-live');
    expect(live).not.toBeNull();
    expect(s.menu().contains(live)).toBe(false);
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.classList.contains('sr-only')).toBe(true);
    expect(live.textContent).toBe('Text size 110%');
    expect(document.querySelector('.more-menu-step-value').textContent).toBe('110%');
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }); });
  });

  it('an outside press closes it; a press inside does not', () => {
    const s = setup();
    s.open();
    act(() => { fireEvent.pointerDown(s.menu()); });
    expect(s.menu()).not.toBeNull();
    act(() => { fireEvent.pointerDown(document.getElementById('outside')); });
    expect(s.menu()).toBeNull();
  });

  /* Sweep v022 (2026-10-14): the menu closed on ANY scroll event outside it, the app's own included.
     Read-along's follow glides .screen-scroll by writing scrollTop each frame, and a text-size step's
     reflow re-seats it, so with a letter playing the open menu shut on the next sentence and A+ / A-
     closed it after one step. A scroll the reader makes still closes it: a wheel or a touch drag. */
  it('a scroll the app makes (read-along follow, a reflow re-seat) leaves it open', () => {
    const s = setup({ fontScale: '1' });
    const scroller = document.createElement('div');
    scroller.className = 'screen-scroll';
    document.body.appendChild(scroller);
    try {
      s.open();
      act(() => { scroller.scrollTop = 240; fireEvent.scroll(scroller); });    // one frame of the follow glide
      expect(s.menu(), 'the follow glide does not shut the menu').not.toBeNull();
      act(() => { fireEvent.click(s.item('Larger text')); });
      act(() => { fireEvent.scroll(scroller); fireEvent.scroll(document); });  // the reflow's re-seat
      expect(s.menu(), 'a text-size step keeps it open, as the header promises').not.toBeNull();
      expect(s.value.onFontScale).toHaveBeenLastCalledWith('1.1');
    } finally { scroller.remove(); }
  });

  it('a scroll the reader makes outside it closes it: a wheel or a touch drag; one over the menu does not', () => {
    const s = setup();
    s.open();
    act(() => { fireEvent.wheel(s.menu(), { deltaY: 40 }); });
    act(() => { fireEvent.touchMove(s.menu()); });
    expect(s.menu(), 'over the menu itself').not.toBeNull();
    act(() => { fireEvent.wheel(document.getElementById('outside'), { deltaY: 40, ctrlKey: true }); });
    expect(s.menu(), 'a ctrl+wheel zooms (the resize re-anchors it); it is no scroll').not.toBeNull();
    act(() => { fireEvent.wheel(document.getElementById('outside'), { deltaY: 40 }); });
    expect(s.menu(), 'a wheel on the page').toBeNull();
    s.open();
    act(() => { fireEvent.touchMove(document.getElementById('outside')); });
    expect(s.menu(), 'a touch drag on the page').toBeNull();
  });

  it('Escape and Android Back reach it through the modal registry, and focus returns to ⋯', () => {
    const s = setup();
    expect(globalThis.modalRegistry.isAnyOpen()).toBe(false);
    s.open();
    expect(globalThis.modalRegistry.openIds()).toContain('more-menu');
    act(() => { globalThis.modalRegistry.peek().dismiss(); });
    expect(s.menu()).toBeNull();
    expect(globalThis.modalRegistry.isAnyOpen()).toBe(false);
    expect(document.activeElement).toBe(s.btn());
  });

  it('arrow keys move between the items and wrap', () => {
    const s = setup();
    s.open();
    const order = ['Full screen', 'Smaller text', 'Larger text', 'Dark', 'Light', 'History', 'Settings', 'Send feedback'];
    act(() => { fireEvent.keyDown(s.menu(), { key: 'ArrowUp' }); });
    expect(document.activeElement).toBe(s.item('Send feedback'));
    act(() => { fireEvent.keyDown(s.menu(), { key: 'ArrowDown' }); });
    expect(document.activeElement).toBe(s.item(order[0]));
    act(() => { fireEvent.keyDown(s.menu(), { key: 'End' }); });
    expect(document.activeElement).toBe(s.item('Send feedback'));
  });
});

describe('stepFontScale', () => {
  it('steps by 0.1 without drift and clamps to the Settings slider (0.8-3)', () => {
    expect(stepFontScale('1', 1)).toBe('1.1');
    expect(stepFontScale('1.1', 1)).toBe('1.2');
    expect(stepFontScale('0.8', -1)).toBe('0.8');
    expect(stepFontScale('3', 1)).toBe('3');
    expect(stepFontScale('2.95', 1)).toBe('3');
    expect(stepFontScale(undefined, 1)).toBe('1.1');
    expect(stepFontScale('junk', -1)).toBe('0.9');
  });
});

/* cp2 (Corbin 2026-09-27): "Copy link to this letter" — for a reader who wants
   to send the letter, not a quote. On a reading page the site has, the ⋯ menu's
   first item copies that page's link on thevolumesoftruth.com. */
describe('MoreMenuBtn — Copy website link (cp2)', () => {
  const g = globalThis;
  let written;
  let origClipboard;
  beforeEach(() => {
    written = [];
    origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (t) => { written.push(t); return Promise.resolve(); } }, configurable: true, writable: true,
    });
    g.findEntryContext = (id) => ({
      'the-wide-path': { kind: 'letter', screen: 'vot-letter', collection: 'Volume Two', title: 'The Wide Path' },
      'come-love-awaits-you': { kind: 'wtlb', screen: 'wtlb-one-entry', collection: 'Words To Live By: Part One', title: 'Come, Love Awaits You' },
    })[id] || null;
    g.showToast = vi.fn();
  });
  afterEach(() => {
    if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
    else delete navigator.clipboard;
    delete g.findEntryContext; delete g.showToast; delete g.useFocusTrap;
    cleanup();
    pages.splice(0).forEach((d) => d.remove());
  });
  const pages = [];
  const pageOf = (key, html = '') => {
    const d = document.createElement('div');
    d.innerHTML = html || `<div class="page-wrapper" data-copy-key="${key}"></div>`;
    document.body.appendChild(d);
    pages.push(d);
  };
  const next = () => { cleanup(); pages.splice(0).forEach((d) => d.remove()); };
  const linkItem = () => [...document.querySelectorAll('.more-menu [role="menuitem"]')].find((b) => /Copy website link/.test(b.textContent));

  it('on a letter: first, naming the site; it copies the letter\'s link and says what was copied', async () => {
    pageOf('letter:the-wide-path');
    const { open } = setup();
    open();
    const item = linkItem();
    expect(item).toBeTruthy();
    expect(document.querySelector('.more-menu [role="menuitem"]')).toBe(item);
    expect(item.querySelector('.more-menu-item-sub').textContent).toBe('TheVolumesofTruth.com');
    await act(async () => { fireEvent.click(item); });
    expect(written).toEqual(['https://www.thevolumesoftruth.com/The_Wide_Path']);
    expect(g.showToast).toHaveBeenCalledWith(expect.objectContaining({ text: 'Link copied: The Wide Path (Volume Two)' }));
    expect(document.querySelector('.more-menu')).toBeNull();
    expect(document.activeElement).toBe(document.querySelector('.nav-more-btn'));
  });

  it('a Words To Live By entry copies its own section of the Part page', async () => {
    pageOf('wtlb:come-love-awaits-you');
    const { open } = setup();
    open();
    await act(async () => { fireEvent.click(linkItem()); });
    expect(written).toEqual(['https://www.thevolumesoftruth.com/Words_To_Live_By:_Part_One#Come.2C_Love_Awaits_You']);
  });

  it('the Bible (no page on the site), a screen that is no reading page, and a swipe preview offer none', () => {
    pageOf('bible:john:7');
    let s = setup();
    s.open();
    expect(linkItem()).toBeUndefined();
    next();
    s = setup();
    s.open();
    expect(linkItem()).toBeUndefined();
    next();
    pageOf('', '<div class="pager-peek" inert><div data-copy-key="letter:the-wide-path"></div></div>');
    s = setup();
    s.open();
    expect(linkItem()).toBeUndefined();
  });

  it('Share sends the whole page, a Bible chapter too, named under it; with no share sheet it is not there', async () => {
    const shareItem = () => [...document.querySelectorAll('.more-menu [role="menuitem"]')].find((b) => /^Share/.test(b.textContent));
    pageOf('letter:the-wide-path');
    let s = setup();
    s.open();
    expect(shareItem()).toBeUndefined();
    next();
    const sent = [];
    Object.defineProperty(navigator, 'share', { value: (d) => { sent.push(d.text); return Promise.resolve(); }, configurable: true, writable: true });
    try {
      pageOf('letter:the-wide-path');
      s = setup();
      s.open();
      expect(shareItem().querySelector('.more-menu-item-sub').textContent).toBe('The Wide Path');
      await act(async () => { fireEvent.click(shareItem()); });
      next();
      pageOf('', '<div data-copy-key="bible:john:7"><p data-hl-key="bible:john:7:1">After these things</p></div>');
      s = setup();
      s.open();
      await act(async () => { fireEvent.click(shareItem()); });
      expect(sent).toEqual(['https://www.thevolumesoftruth.com/The_Wide_Path', 'John 7\nhttps://votreader.github.io/app/john-7?p=bible:john:7:1']);
      expect(document.querySelector('.more-menu')).toBeNull();
    } finally { delete navigator.share; }
  });

  it('a refused clipboard keeps the link on screen, to copy by hand', async () => {
    g.useFocusTrap = () => ({ current: null });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true, writable: true });
    pageOf('letter:the-wide-path');
    const { open } = setup();
    open();
    await act(async () => { fireEvent.click(linkItem()); });
    const box = document.querySelector('.copy-fallback-text');
    expect(box.value).toBe('https://www.thevolumesoftruth.com/The_Wide_Path');
    expect(document.querySelector('.copy-fallback-help').textContent).toBe('Copy the selected link below, or try again.');
  });
});

describe('MoreMenuBtn — Bible translation (mw17 A02.1)', () => {
  const OPTS = [{ id: 'nkjv', label: 'NKJV', desc: 'New King James Version — the default' }, { id: 'rvr', label: 'Reina-Valera 1960', desc: 'Reina-Valera 1960 — Spanish' }];
  beforeEach(() => { globalThis.TRANSLATION_OPTIONS = OPTS; globalThis.useFocusTrap = useFocusTrap; });
  afterEach(() => { delete globalThis.TRANSLATION_OPTIONS; });

  it('on a Bible chapter it names the current translation and switches it from the picker', () => {
    const onTranslation = vi.fn();
    const { open, item, menu } = setup({ translationHere: true, translation: 'nkjv', onTranslation });
    open();
    const row = [...document.querySelectorAll('.more-menu [role="menuitem"]')].find((b) => /Bible translation/.test(b.textContent));
    expect(row).toBeTruthy();
    expect(row.textContent).toMatch(/New King James Version/);
    act(() => { fireEvent.click(row); });
    expect(menu()).toBeNull();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog && dialog.textContent).toMatch(/Bible translation/);
    const rvr = [...dialog.querySelectorAll('button')].find((b) => /Reina-Valera/.test(b.textContent));
    act(() => { fireEvent.click(rvr); });
    expect(onTranslation).toHaveBeenCalledWith('rvr');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    void item;
  });

  // WEB picked offline and never downloaded: the page reads the NKJV, and the only place on it that names its Bible said WEB.
  it('says whose words are on the page while the picked translation is not on this phone', async () => {
    globalThis.TRANSLATION_OPTIONS = [...OPTS, { id: 'web', label: 'WEB', desc: 'World English Bible — modern' }];
    const sw = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker'), held = new Set();
    Object.defineProperty(navigator, 'serviceWorker', { value: { controller: {} }, configurable: true });
    vi.stubGlobal('caches', { match: async (url) => (held.has(url) ? {} : undefined) });
    const said = async () => {
      cleanup();
      setup({ translationHere: true, translation: 'web', onTranslation: vi.fn() }).open();
      await act(async () => { await OfflineEditions.check(); });
      return [...document.querySelectorAll('.more-menu [role="menuitem"]')].find((b) => /^Bible translation/.test(b.textContent)).querySelector('.more-menu-item-sub').textContent;
    };
    try {
      expect(await said()).toBe('World English Bible · NKJV until it downloads');
      held.add(editionUrl('web'));
      expect(await said()).toBe('World English Bible');
    } finally {
      vi.unstubAllGlobals(); OfflineEditions._reset();
      if (sw) Object.defineProperty(navigator, 'serviceWorker', sw); else delete navigator.serviceWorker;
    }
  });

  it('is not offered off a Bible chapter', () => {
    const { open } = setup({ translationHere: false, translation: 'nkjv', onTranslation: vi.fn() });
    open();
    expect(document.querySelector('.more-menu').textContent).not.toMatch(/Bible translation/);
  });
});

/* id-datasafe 122: a screen's own items (a journal entry's Pin and Delete) head the menu. */
describe('MoreMenuBtn — the screen\'s own items (utils/page-menu.js)', () => {
  afterEach(() => { globalThis.__votPageMenu = null; });

  it('lists them first, closes, then runs the one tapped', () => {
    const onPin = vi.fn();
    // one offerer's list, and (WA6) a second's after it: the slot holds a list per offerer
    globalThis.__votPageMenu = [
      [{ key: 'pin', label: 'Pin entry', onSelect: onPin }],
      [{ key: 'delete', label: 'Delete entry…', danger: true, onSelect: vi.fn() }],
    ];
    const { open, menu, item } = setup();
    open();
    const labels = [...document.querySelectorAll('.more-menu [role="menuitem"]')].map((b) => b.textContent.trim());
    expect(labels.slice(0, 2)).toEqual(['Pin entry', 'Delete entry…']);
    act(() => { fireEvent.click(item('Pin entry')); });
    expect(onPin).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();
  });

  it('Find in this letter (idea 160) heads the menu with its magnifier, and its tap closes the menu', () => {
    const onFind = vi.fn();
    globalThis.__votPageMenu = [[{ key: 'find-in-unit', label: 'Find in this letter', icon: 'find', onSelect: onFind }]];
    const { open, item, menu } = setup();
    open();
    const first = document.querySelector('.more-menu [role="menuitem"]');
    expect(first.textContent.trim()).toBe('Find in this letter');
    expect(first.querySelector('svg')).not.toBeNull();
    act(() => { fireEvent.click(item('Find in this letter')); });
    expect(onFind).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();   // the field it opens takes the focus; the menu does not hand it back to ⋯
    expect(document.activeElement).not.toBe(document.querySelector('.nav-more-btn'));
  });

  it('an Answers topic turned to has the menu it has when opened: its card after Find and the journal, though its part mounts first there', () => {
    globalThis.__votPageMenu = [
      [{ key: 'answers-card', label: 'Share as a card', icon: 'share', onSelect: vi.fn() }],
      [{ key: 'find-in-unit', label: 'Find in this topic', icon: 'find', onSelect: vi.fn() }],
      [{ key: 'journal', label: 'Write in your journal', icon: 'pen', onSelect: vi.fn() }],
    ];
    const { open } = setup();
    open();
    const labels = [...document.querySelectorAll('.more-menu [role="menuitem"]')].map((x) => x.textContent.trim());
    expect(labels.slice(0, 3)).toEqual(['Find in this topic', 'Write in your journal', 'Share as a card']);
  });

  it('shows none on a screen that offers none', () => {
    const { open } = setup();
    open();
    expect(document.querySelector('.more-menu-page-item')).toBeNull();
  });
});

/* REVIEW-readers 9: the transport mounts only on a page with a pager (ScreenLayout), but the row showed on every
   screen with the standard bar: a tap there closed the menu, did nothing, and left the setting quietly on. */
describe('MoreMenuBtn — Auto-scroll is offered only where a page can scroll by itself', () => {
  const mountIn = (reader) => {
    const value = { enabled: true, historyEnabled: true, theme: 'dark', fontScale: '1', onThemeChange: vi.fn(), onSettings: vi.fn(), onHistory: vi.fn(), onFontScale: vi.fn(), autoScroll: false, onAutoScroll: vi.fn() };
    render(
      <NavMenuContext.Provider value={value}>
        <div className={reader ? 'screen-layout reader' : 'screen-layout'}>
          <nav className="top-nav"><MoreMenuBtn /></nav>
          <main className="screen-scroll" />
        </div>
      </NavMenuContext.Provider>,
    );
    act(() => { fireEvent.click(document.querySelector('.nav-more-btn')); });
    return [...document.querySelectorAll('.more-menu [role^="menuitem"]')].find((b) => b.textContent.indexOf('Auto-scroll') === 0);
  };
  it('a reading page: the row is there', () => {
    expect(mountIn(true)).toBeTruthy();
  });
  it('a volume index or any other screen: no row', () => {
    expect(mountIn(false)).toBeUndefined();
  });
});
