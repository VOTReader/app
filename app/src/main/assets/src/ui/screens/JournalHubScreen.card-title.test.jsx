/* A journal card with no title takes its title from the entry's preview; the card then said it twice. A recovered
   recording read "[Voice recording] [Voice recording] Voice · 0:42", and a short untitled note its words twice. */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { JournalHubScreen, JournalCardMenu } from './JournalHubScreen.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import * as ReactDOM from 'react-dom';
/** @type {any} */ (globalThis).ReactDOM = ReactDOM;
/** @type {any} */ (globalThis).JournalCardMenu = JournalCardMenu;

// The praying hands (two UTF-16 code units) start at index 49, so a 50-character title cut lands between them.
const EMOJI = 'Thanks for every small mercy in this long week and'.slice(0, 49) + '\u{1F64F} and for the people who carried us.';
const LONE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const LONG = 'Grace for today, and strength for the road ahead of us, and rest in the evening once the work is done.';
const ENTRIES = [
  { id: 'rec', title: '', created: 1720000000000, updated: 1720000000000, tags: [],
    blocks: [{ id: 'a1', type: 'audio', mediaId: 'm1', duration: 42, samples: null }] },
  { id: 'short', title: '', created: 1720000100000, updated: 1720000100000, tags: [],
    blocks: [{ id: 'p1', type: 'p', text: 'Grace for today.' }] },
  { id: 'named', title: 'Morning prayer', created: 1720000200000, updated: 1720000200000, tags: [],
    blocks: [{ id: 'p2', type: 'p', text: 'A short first paragraph.' }] },
  { id: 'long', title: '', created: 1720000300000, updated: 1720000300000, tags: [],
    blocks: [{ id: 'p3', type: 'p', text: LONG }] },
  { id: 'dots', title: '', created: 1720000400000, updated: 1720000400000, tags: [],
    blocks: [{ id: 'p4', type: 'p', text: 'Wait for it…' }] },
  { id: 'emoji', title: '', created: 1720000500000, updated: 1720000500000, tags: [],
    blocks: [{ id: 'p5', type: 'p', text: EMOJI }] },
  { id: 'lines', title: '', created: 1720000600000, updated: 1720000600000, tags: [],
    blocks: [{ id: 'p6', type: 'p', text: 'Praying for\nMom’s knee\nthe new house' }] },
  { id: 'lake', title: '', created: 1720000700000, updated: 1720000700000, tags: [],
    blocks: [{ id: 'i1', type: 'image', mediaId: 'm2', caption: 'The lake at dawn' }] },
  { id: 'trip', title: 'The trip', created: 1720000800000, updated: 1720000800000, tags: [],
    blocks: [{ id: 'i2', type: 'image', mediaId: 'm3', caption: 'Unloading the boat' }] },
];

beforeEach(() => {
  modalRegistry._reset();
  window.ScreenLayout = ({ children, navChildren }) => <div><div>{navChildren}</div>{children}</div>;
  window.LibraryNav = () => null;
  window.JournalStore = {
    subscribe: () => () => {}, getVersion: () => 1, get: (id) => ENTRIES.find((e) => e.id === id) || null,
    all: () => ENTRIES.slice(), togglePin: vi.fn(), remove: vi.fn(), associatedDataSummary: () => null, collectAllMediaIds: () => [],
  };
  window.JournalHelpers = JournalHelpers;
});
afterEach(() => {
  cleanup();
  modalRegistry._reset();
  delete window.ScreenLayout; delete window.LibraryNav; delete window.JournalStore; delete window.JournalHelpers;
});

/** The open control of the card whose title is `title`. */
const card = (container, title) => Array.from(container.querySelectorAll('.jrn-card-open'))
  .find((c) => c.querySelector('.jrn-card-title').textContent === title);

describe('a journal card says its words once', () => {
  it('a recording with no title: the title says "Voice note" and no preview repeats it', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    const c = card(container, 'Voice note');
    expect(c).toBeTruthy();
    expect(c.querySelector('.jrn-card-preview')).toBeNull();
    expect(c.querySelector('.jrn-card-attachments').textContent).toBe('Voice note · 0:42');
  });
  it('a photo with a caption: the caption is the title of an entry without one, and else stands under the title', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    expect(card(container, 'The lake at dawn').querySelector('.jrn-card-preview')).toBeNull();
    expect(card(container, 'The trip').querySelector('.jrn-card-preview').textContent).toBe('Unloading the boat');
  });
  it('a short untitled note shows its words once; a titled one keeps its preview', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    expect(card(container, 'Grace for today.').querySelector('.jrn-card-preview')).toBeNull();
    expect(card(container, 'Morning prayer').querySelector('.jrn-card-preview').textContent).toBe('A short first paragraph.');
  });
  it('a long untitled note (over 50 characters): the title is its first words, the preview goes on from there', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    const title = 'Grace for today, and strength for the road ahead…';   // never "ahead o…"
    expect(JournalHelpers.entryDisplayTitle(ENTRIES[3])).toBe(title);
    const c = card(container, title);
    expect(c).toBeTruthy();
    const preview = c.querySelector('.jrn-card-preview').textContent;
    expect(preview).toBe('…of us, and rest in the evening once the work is done.');
    expect(preview).not.toContain('Grace for today');
  });
  it('a short untitled note ending in its own "…": the title shows it all and there is no preview', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    const c = card(container, 'Wait for it…');
    expect(c).toBeTruthy();
    expect(c.querySelector('.jrn-card-preview')).toBeNull();
  });
  it('a note written in lines: its first line is the title, the other lines are the preview', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    expect(card(container, 'Praying for').querySelector('.jrn-card-preview').textContent).toBe('Mom’s knee the new house');
  });
  it('a cut never splits an emoji: no half of one in the title or the preview', () => {
    expect(EMOJI.codePointAt(49)).toBe(0x1F64F);
    const title = JournalHelpers.entryDisplayTitle(ENTRIES[5]);
    expect(LONE.test(title)).toBe(false);
    expect(title).toBe('Thanks for every small mercy in this long week…');   // the word the emoji stands in goes with it
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    const preview = card(container, title).querySelector('.jrn-card-preview').textContent;
    expect(LONE.test(preview)).toBe(false);
    expect(preview).toContain('\u{1F64F}');
    const p = JournalHelpers.previewText({ blocks: [{ type: 'p', text: 'x'.repeat(159) + '\u{1F64F}' + ' tail' }] }, 160);
    expect(LONE.test(p)).toBe(false);
  });
});
