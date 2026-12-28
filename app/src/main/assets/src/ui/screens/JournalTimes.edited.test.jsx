/* A05.3 + s20.8: journal times said nothing about edits. The hub card showed
   updated||created as if it were when the entry was written, and the viewer
   showed only when it was written. The viewer adds the later day a page was taken up again; the hub card shows the day
   it was written, and in the order "Last edited" the edit, which says so. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { JournalViewerScreen } from './JournalViewerScreen.jsx';
import { JournalHubScreen } from './JournalHubScreen.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';


const YEAR = new Date().getFullYear();   // a day of this year is written without its year
const at = (/** @type {number} */ d, /** @type {number} */ h, /** @type {number} */ m, s = 0) => new Date(YEAR, 9, d, h, m, s).getTime();

function setup(/** @type {any[]} */ entries) {
  const w = /** @type {any} */ (window);
  w.ScreenLayout = ({ children, navChildren }) => <div><div>{navChildren}</div>{children}</div>;
  w.LibraryNav = (opts) => <>{(opts && opts.rightExtras) || null}</>;
  w.JournalStore = {
    subscribe: () => () => {}, getVersion: () => 1,
    get: (id) => entries.find((e) => e.id === id) || null,
    all: () => entries.slice(),
    togglePin: vi.fn(), remove: vi.fn(), associatedDataSummary: () => null, collectAllMediaIds: () => [],
  };
  w.JournalHelpers = JournalHelpers;
}
afterEach(() => {
  cleanup();
  localStorage.removeItem('vot-list-orders');
  const w = /** @type {any} */ (window);
  for (const k of ['ScreenLayout', 'LibraryNav', 'JournalStore', 'JournalHelpers']) delete w[k];
});

const entry = (/** @type {number} */ created, /** @type {number} */ updated) => ({ id: 'e1', title: 'Psalm night', created, updated, blocks: [], tags: [] });
const viewerLine = () => /** @type {HTMLElement} */ (document.querySelector('.jrn-viewer-date')).textContent;
const cardLine = () => /** @type {HTMLElement} */ (document.querySelector('.jrn-card-date')).textContent;

describe('journal times say when an entry was edited (A05.3, s20.8)', () => {
  it('viewer: an evening of writing is one writing', () => {
    setup([entry(at(22, 19, 8), at(22, 19, 12))]);
    render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} />);
    expect(viewerLine()).toBe(`October 22, ${YEAR}\u00a0· 7:08 PM`);
  });
  it('viewer: edited on a later day names that day', () => {
    setup([entry(at(22, 19, 8), at(24, 9, 5))]);
    render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} />);
    expect(viewerLine()).toBe(`October 22, ${YEAR}\u00a0· 7:08 PM\u00a0· Edited ` + JournalHelpers.shortDate(at(24, 9, 5)));
  });
  it('viewer: a save within the minute is not an edit', () => {
    setup([entry(at(22, 19, 8), at(22, 19, 8, 40))]);
    render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} />);
    expect(viewerLine()).toBe(`October 22, ${YEAR}\u00a0· 7:08 PM`);
  });
  it('hub card: the day it was written, whatever was mended since', () => {
    setup([entry(at(22, 19, 8), at(24, 9, 5))]);
    render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} onNewEntry={() => {}} />);
    expect(cardLine()).toBe('Oct 22 · 7:08 PM');
  });
  it('hub card by "Last edited": an edited entry says Edited', () => {
    localStorage.setItem('vot-list-orders', '{"journal":"edited"}');
    setup([entry(at(22, 19, 8), at(24, 9, 5))]);
    render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} onNewEntry={() => {}} />);
    expect(cardLine()).toBe('Edited Oct 24 · 9:05 AM');
  });
  it('hub card: an unedited entry shows when it was written, bare', () => {
    setup([entry(at(22, 19, 8), at(22, 19, 8, 30))]);
    render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} onNewEntry={() => {}} />);
    expect(cardLine()).toBe('Oct 22 · 7:08 PM');
  });
});
