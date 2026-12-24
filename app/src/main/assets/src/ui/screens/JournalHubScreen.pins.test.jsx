// @ts-nocheck
/* ov3-write: "Pin to the top" put an entry behind a tab of its own and left the list as it was. The pinned ones stand on top
   of the list, three of them and the rest a tap away; a search goes through all entries alike. A month's heading says which
   other months there are, and goes to the one picked, a year down the list, where the rows were not on the page before. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act, within } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { JournalHubScreen } from './JournalHubScreen.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { modalRegistry } from '../../hooks/use-modal-registry.js';

const g = globalThis;
const DAY = 86400000;
let list;
beforeEach(() => {
  modalRegistry._reset();
  g.ReactDOM = ReactDOM;
  g.ScreenLayout = ({ children }) => <div>{children}</div>;
  g.JournalHelpers = JournalHelpers;
  g.JournalStore = { all: () => list.slice(), get: (id) => list.find((e) => e.id === id) || null, subscribe: () => () => {}, getVersion: () => 1, collectAllMediaIds: () => [], togglePin: vi.fn(), remove: vi.fn() };
});
afterEach(() => { cleanup(); modalRegistry._reset(); delete g.JournalStore; delete g.JournalHelpers; delete g.ScreenLayout; delete Element.prototype.scrollIntoView; try { localStorage.clear(); } catch (_e) { /* */ } });

const entries = (n, pinned = [], from = new Date(2024, 0, 2, 12).getTime(), step = 3) => Array.from({ length: n }, (_, i) => ({ id: 'e' + i, title: 'Entry ' + i, pinned: pinned.includes(i), created: from + i * step * DAY, updated: from + i * step * DAY, tags: [], blocks: [{ id: 'p', type: 'p', text: 'words ' + i }] }));
const hub = () => render(<div className="screen-scroll"><JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} onCreateEntry={() => {}} /></div>).container;
const titles = (el) => [...el.querySelectorAll('.jrn-card-title')].map((e) => e.textContent);

describe('the Journal: pinned entries stand on top', () => {
  it('a short journal: first the pinned one, then the days, and no heading', () => {
    list = entries(5, [1]);
    const el = hub();
    expect(titles(el)).toEqual(['Entry 1', 'Entry 4', 'Entry 3', 'Entry 2', 'Entry 0']);
    expect(el.querySelector('.lib-head')).toBeNull();
    expect(el.querySelector('.lib-qline-count').textContent).toBe('5 entries');
  });
  it('many: three of them, newest first, and the rest a tap away', () => {
    list = entries(30, [2, 4, 6, 8, 10]);
    const el = hub(), pins = el.querySelector('.jrn-pins');
    expect(pins.querySelector('.lib-head').textContent).toBe('Pinned 5');
    expect(titles(pins)).toEqual(['Entry 10', 'Entry 8', 'Entry 6']);
    fireEvent.click(within(pins).getByText('Show all 5 pinned'));
    expect(titles(el.querySelector('.jrn-pins'))).toEqual(['Entry 10', 'Entry 8', 'Entry 6', 'Entry 4', 'Entry 2']);
    expect(titles(el)).toHaveLength(30);
  });
  it('a search goes through them all, each once, in the order of the list', () => {
    list = entries(5, [1]);
    const el = hub();
    fireEvent.change(screen.getByLabelText('Search journal entries'), { target: { value: 'words' } });
    expect(titles(el)).toEqual(['Entry 4', 'Entry 3', 'Entry 2', 'Entry 1', 'Entry 0']);
    expect(el.querySelector('.jrn-pins')).toBeNull();
  });
  it('every entry pinned: they are the list', () => {
    list = entries(2, [0, 1]);
    expect(titles(hub())).toEqual(['Entry 1', 'Entry 0']);
  });
});

describe('a month in a long list', () => {
  it('its heading opens the months with how many each holds; the one picked is drawn, comes to the top and has the focus', async () => {
    list = entries(300);
    const went = [];
    Element.prototype.scrollIntoView = function (o) { went.push([this.textContent, o.block]); };
    // Every row 100 high in a column 800 high: the list draws only what is near.
    const real = Element.prototype.getBoundingClientRect, tall = (e) => (e.matches('.jrn-card, .lib-head') ? 100 : parseFloat(e.style.height) || 0);
    Element.prototype.getBoundingClientRect = function () {
      const sc = this.closest('.screen-scroll');
      let y = sc && sc !== this ? -sc.scrollTop : 0;
      if (sc && sc !== this) for (const e of sc.querySelectorAll('.jrn-card, .lib-head, [aria-hidden="true"][style]')) { if (e === this || this.contains(e)) break; y += tall(e); }
      const h = tall(this);
      return { top: y, bottom: y + h, height: h, left: 0, right: 400, width: 400, x: 0, y };
    };
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get() { return this.classList.contains('screen-scroll') ? 800 : 0; } });
    try {
      const el = hub();
      expect(titles(el).length).toBeLessThan(80);
      expect(titles(el)).not.toContain('Entry 31');
      fireEvent.click(el.querySelector('.lib-head-go'));
      const sheet = screen.getByRole('dialog', { name: 'Go to' });
      const april = within(sheet).getByRole('radio', { name: /^April 2024/ });
      expect(april.textContent).toBe('April 202410');
      await act(async () => { fireEvent.click(april); });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(went).toEqual([['April 2024 10', 'start']]);
      expect(document.activeElement.textContent).toBe('April 2024');
      expect(titles(el)).toContain('Entry 39');
    } finally { Element.prototype.getBoundingClientRect = real; delete HTMLElement.prototype.clientHeight; }
  });
});
