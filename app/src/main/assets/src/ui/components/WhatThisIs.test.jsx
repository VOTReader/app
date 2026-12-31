/* What VOTReader is, once, under the first page a link opened (newcomer, 2026-12-22). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import { AboutSeenFlagStore } from '../../stores/app-flag-stores.js';
import { isFirstRunSession } from '../../utils/unasked.js';
import { WhatThisIs } from './WhatThisIs.jsx';
import { EndNav } from './EndNav.jsx';
import { PageContext } from '../pager/page-context.js';

const g = /** @type {any} */ (globalThis);
/** @type {(on: boolean) => void} */
let look = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  delete g.__votUnasked;
  AboutSeenFlagStore.clear();
  g.AboutSeenFlagStore = AboutSeenFlagStore;
  g.IntersectionObserver = class { constructor(cb) { look = (on) => act(() => cb([{ isIntersecting: on }])); } observe() {} disconnect() {} };
});
afterEach(() => { cleanup(); vi.useRealTimers(); AboutSeenFlagStore.clear(); delete g.AboutSeenFlagStore; delete g.IntersectionObserver; delete g.__votUnasked; delete g.__goHome; });
const pass = (ms) => act(() => { vi.advanceTimersByTime(ms); });

describe('WhatThisIs', () => {
  it('says what this is, who made it and where the source is; one tap to what else is here', () => {
    g.__goHome = vi.fn();
    const { container } = render(<WhatThisIs />);
    expect(screen.getByText(/made for personal study by a believer\./)).toBeTruthy();
    expect(container.textContent, 'the app calls nothing official (Corbin 11-18, DECISIONS)').not.toMatch(/official/i);
    expect(container.querySelector('.ws3-link-row .ui-row-title').textContent).toBe('TheVolumesofTruth.com');
    expect(container.querySelector('.ws3-link-row a').getAttribute('href')).toBe('https://www.thevolumesoftruth.com');
    screen.getByText('What else is here').closest('button').click();
    expect(g.__goHome).toHaveBeenCalledTimes(1);
    expect(isFirstRunSession(), 'nothing unasked follows it in this session').toBe(true);
  });

  it('is told once he has had it before him for a second, and stays on that page; no later page has it', () => {
    const { container } = render(<WhatThisIs />);
    look(true); pass(400); look(false); pass(5000);
    expect(AboutSeenFlagStore.is(), 'scrolled past').toBe(false);
    look(true); pass(1000);
    expect(AboutSeenFlagStore.is()).toBe(true);
    expect(container.querySelector('.what-this-is'), 'it does not go from under his eyes').not.toBeNull();
    const next = render(<WhatThisIs />);
    expect(next.container.innerHTML).toBe('');
  });

  it('it is drawn as told here before the flag is set: the page never stands without it for a frame (review of batch 51)', () => {
    const log = /** @type {string[]} */ ([]);
    const off = AboutSeenFlagStore.subscribe(() => log.push('told'));
    render(<React.Profiler id="here" onRender={() => log.push('drawn')}><WhatThisIs /></React.Profiler>);
    log.length = 0;
    look(true); pass(1000);
    off();
    expect(log.slice(0, 2)).toEqual(['drawn', 'told']);
  });

  it('nothing stands under the page’s own row, which comes in late: its rows moved from under the finger', () => {
    const { container } = render(<PageContext.Provider value={/** @type {any} */ ({ ends: { prev: null, next: null } })}><EndNav><p className="own-row">Letters</p></EndNav></PageContext.Provider>);
    const row = /** @type {HTMLElement} */ (container.querySelector('.own-row')), told = /** @type {HTMLElement} */ (container.querySelector('.what-this-is'));
    expect(told.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.nextElementSibling).toBeNull();
  });

  it('whoever met the Welcome page never sees it, and his session is his own', () => {
    AboutSeenFlagStore.set();
    const { container } = render(<WhatThisIs />);
    expect(container.innerHTML).toBe('');
    expect(isFirstRunSession()).toBe(false);
  });
});
