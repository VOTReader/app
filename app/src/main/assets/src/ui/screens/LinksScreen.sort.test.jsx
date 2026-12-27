// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* LinksScreen — the orders of the sort sheet, and finding a link by either of its ends.
   A link stands at both its ends (useMadeList's `ends`): "Isaiah" shows the links that touch Isaiah, by place they
   go by where they start. */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import '../../../search-data.js';
import { render, cleanup, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LinksScreen } from './LinksScreen.jsx';

const GLOBALS = ['ScreenLayout', 'LibraryNav', 'LinkStore', 'relativeDate', 'ConfirmStrip'];

/** created ASC: Acts → Joel oldest, Genesis → Isaiah newest. */
const end = (label, bookId, at, text = '') => ({ type: 'bible', label, bookId, chapter: +at.split(':')[0], key: 'bible:' + bookId + ':' + at, text });
const LINKS = [
  { id: 'l1', created: 100, source: end('Acts 2:17', 'acts', '2:17', 'I will pour out of My Spirit'), target: end('Joel 2:28', 'joel', '2:28') },
  { id: 'l2', created: 200, source: end('Isaiah 40:31', 'isaiah', '40:31'), target: end('Psalms 103:5', 'psalms', '103:5') },
  { id: 'l3', created: 300, source: end('Genesis 1:1', 'genesis', '1:1'), target: end('Isaiah 40:28', 'isaiah', '40:28') },
];

beforeEach(() => {
  localStorage.removeItem('vot-list-orders');
  globalThis.ScreenLayout = ({ children, navChildren }) => (
    <div data-testid="screen-layout">{navChildren}{children}</div>
  );
  globalThis.LibraryNav = () => null;
  globalThis.ReactDOM = ReactDOM;
  globalThis.ConfirmStrip = () => null;
  globalThis.relativeDate = () => '';
  globalThis.LinkStore = {
    subscribe: () => () => {}, getVersion: () => 0,
    all: () => LINKS.slice(), remove: () => {},
  };
});

afterEach(() => {
  cleanup();
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const show = () => render(
  <LinksScreen onBack={() => {}} backLabel="Yours" onSearch={() => {}} onHistory={() => {}} theme="dark" onThemeChange={() => {}} />,
);

it('LinksScreen names the page its Back leads to, as Bookmarks and Highlights do', () => {
  let bar = null; const stub = globalThis.ScreenLayout;
  globalThis.ScreenLayout = (p) => { bar = p.utility; return stub(p); };
  show();
  expect(bar.backLabel).toBe('Yours');
});

const sortBtn = () => document.querySelector('.lib-qline .ui-tool');
const sideLabels = (side) => [...document.querySelectorAll('.link-row')]
  .map((row) => row.querySelectorAll('.link-half-title')[side === 'source' ? 0 : 1].textContent);
const pick = (name) => {
  fireEvent.click(sortBtn());
  fireEvent.click([...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes(name)));
};

describe('LinksScreen — the sort sheet reaches every implemented order', () => {
  it('starts newest-first and says so', () => {
    show();
    expect(sortBtn().getAttribute('aria-label')).toBe('Sort: Newest first');
    expect(sideLabels('source')).toEqual(['Genesis 1:1', 'Isaiah 40:31', 'Acts 2:17']);
  });

  it('oldest-first', () => {
    show();
    pick('Oldest first');
    expect(sideLabels('source')).toEqual(['Acts 2:17', 'Isaiah 40:31', 'Genesis 1:1']);
  });

  it('by place: where each link starts, as it is read', () => {
    globalThis.LinkStore.all = () => [LINKS[0], LINKS[1], LINKS[2], { id: 'l4', created: 400, source: end('Isaiah 9:6', 'isaiah', '9:6'), target: end('Luke 2:11', 'luke', '2:11') }];
    show();
    pick('By place');
    expect(sideLabels('source')).toEqual(['Genesis 1:1', 'Isaiah 9:6', 'Isaiah 40:31', 'Acts 2:17']);
  });
});

describe('LinksScreen — a link is found by either end', () => {
  const type = (value) => fireEvent.change(document.querySelector('input[type="search"]'), { target: { value } });
  it('by a reference, however it is written', () => {
    show();
    type('isa 40');
    expect(sideLabels('source')).toEqual(['Genesis 1:1', 'Isaiah 40:31']);
    expect([...document.querySelectorAll('.lib-found')].map((m) => m.textContent)).toEqual(['Isaiah 40', 'Isaiah 40']);   // the place, and nothing in the other end
    type('joel 2:28');
    expect(sideLabels('source')).toEqual(['Acts 2:17']);
  });
  it('a range by each of its verses', () => {
    globalThis.LinkStore.all = () => [...LINKS, { id: 'l5', created: 500, source: end('Luke 2:11', 'luke', '2:11'), target: { ...end('Romans 8:1-4', 'romans', '8:1'), verse: 1, verseEnd: 4 } }];
    show();
    type('rom 8:3');
    expect(sideLabels('source')).toEqual(['Luke 2:11']);
    type('rom 8:5');
    expect(sideLabels('source')).toEqual([]);
  });
  it('by the words of an end, marked where they stand', () => {
    show();
    type('my spirit');
    expect(sideLabels('source')).toEqual(['Acts 2:17']);
    expect([...document.querySelectorAll('.lib-found')].map((m) => m.textContent)).toEqual(['My Spirit']);
    type('zebra');
    expect(document.querySelector('.lib-none').textContent).toBe('No links match “zebra”.');
  });
  it('an old tab that kept "From A-Z" opens newest first', () => {
    globalThis.LinkStore.all = () => LINKS.slice();
    localStorage.setItem('vot-list-orders', '{"links":"source-az"}');
    show();
    expect(sortBtn().getAttribute('aria-label')).toBe('Sort: Newest first');
  });
});
