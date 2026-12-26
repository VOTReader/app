// @ts-nocheck: stubs IntersectionObserver and reads the data file
/* The row at a chapter's end that leads to the letters that quote it: counted before the reader comes to it, there only
   where there are letters, and it opens the sheet with those alone. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PageContext } from '../pager/page-context.js';
import { ChapterLetters } from './ChapterLetters.jsx';

const load = vi.hoisted(() => ({ file: null }));
vi.mock('../../utils/scripture-web/verse-cites.js', async (real) => ({ ...(await real()), ensureVerseCites: vi.fn(async () => load.file) }));
const { ensureVerseCites } = await import('../../utils/scripture-web/verse-cites.js');
const CITES = new Function(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../data/verse-cites.js'), 'utf8') + ';return VERSE_CITES;')();

let ios, prior;
beforeEach(() => {
  ios = []; load.file = CITES; ensureVerseCites.mockClear();
  prior = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');
  globalThis.IntersectionObserver = class { constructor(cb, opts) { this.cb = cb; this.opts = opts; ios.push(this); } observe() {} disconnect() { this.gone = true; } };
});
afterEach(() => {
  cleanup();
  delete window.VERSE_CITES;
  if (prior) Object.defineProperty(globalThis, 'IntersectionObserver', prior); else delete globalThis.IntersectionObserver;
});
const page = (props, active = true) => <PageContext.Provider value={{ active }}><div className="screen-scroll"><ChapterLetters {...props} /></div></PageContext.Provider>;
const JOHN = { bookId: 'john', chapter: 3, label: 'John 3' };
const row = () => document.querySelector('.ui-row');
const near = (seen = true) => act(async () => { ios[ios.length - 1].cb([{ isIntersecting: seen }]); });

describe('ChapterLetters', () => {
  it('counts them as the end comes near, not before, and opens the letters alone', async () => {
    render(page(JOHN));
    expect(ios[0].opts.root.className).toBe('screen-scroll');
    await near(false);
    expect([ensureVerseCites.mock.calls.length, row()]).toEqual([0, null]);
    await near();
    expect(row().textContent).toBe('Letters and studies that quote John 39');
    expect(row().getAttribute('aria-label'), 'said "John 3 9", like the verse').toBe('Letters and studies that quote John 3, 7 letters, 2 studies');
    expect(ios[0].gone).toBe(true);
    const asked = vi.fn();
    window.addEventListener('vot:verse-sheet', asked, { once: true });
    fireEvent.click(row());
    expect(asked.mock.calls[0][0].detail).toEqual({ tab: 'letters', label: 'John 3', but: '', parts: [{ bookId: 'john', chapter: 3 }] });
  });
  it('in Matthew many are the Study Bible’s own choice for a verse and do not quote it: they are letters for the chapter', () => {
    window.VERSE_CITES = CITES;
    render(page({ bookId: 'matthew-plain', chapter: 24, label: 'Matthew 24' }));
    expect(row().getAttribute('aria-label')).toMatch(/^Letters and studies for Matthew 24, \d+ letters, \d studies$/);
  });
  it('is there at once when the file is already on the page: a page come back to is as long as it was', () => {
    window.VERSE_CITES = CITES;
    render(page(JOHN, false));
    expect(row().textContent).toBe('Letters and studies that quote John 39');
    expect(ios).toEqual([]);
  });
  it('where no letter quotes it, the row says studies, and counts a study once', () => {
    window.VERSE_CITES = CITES;
    render(page({ bookId: 'genesis', chapter: 22, label: 'Genesis 22' }));
    expect(row().getAttribute('aria-label')).toBe('Studies that quote Genesis 22, 1 study');   // three pages of one
  });
  it('no letters, no row; the page beside the one being read asks for nothing; a file that does not come leaves no row', async () => {
    render(page({ bookId: 'genesis', chapter: 5, label: 'Genesis 5' }));
    await near();
    expect(row()).toBeNull();
    cleanup(); ios = [];
    render(page(JOHN, false));
    expect(ios).toEqual([]);
    cleanup();
    load.file = null;
    render(page(JOHN));
    await near();
    expect(row()).toBeNull();
  });
});
