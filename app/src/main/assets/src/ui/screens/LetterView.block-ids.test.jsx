// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract), as LetterView.closing.test.jsx does
/* address stage (Corbin 2026-12-15, the rebuild's item 1): a mark hangs on its block's permanent id,
 * never on the block's position. A corpus edit that inserts a block at the top of an entry used to
 * slide every mark below it onto other words (c62, 'Regarding Spiritual Gifts'; stores/mark-shifts.js
 * exists only to repair that). Here a block goes in at the top of a fixture letter and a fixture
 * Words To Live By entry that hold marks further down: every mark's key still names a block holding
 * the very words it was made on, at the offsets it was made at, and no shift table entry exists for
 * either entry. Asserted on real renders: the block a key names is the element the annotation engine
 * paints (data-hl-key). */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LetterView } from './LetterView.jsx';
import { WtlbEntryView } from './WtlbEntryView.jsx';
import { LibraryNav } from '../components/LibraryNav.jsx';
import { Segments } from '../components/Segments.jsx';
import { renderTextWithScripRefs } from '../../utils/render-text.jsx';
import { segmentRenderText } from '../../utils/segment-dom-text.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { MARK_SHIFTS } from '../../stores/mark-shifts.js';

const seen = vi.hoisted(() => ({ props: [] }));
vi.mock('../components/ReadAlongHighlight.jsx', () => ({ ReadAlongHighlight: (p) => { seen.props.push(p); return null; } }));

const GLOBALS = ['ReactDOM', 'ScreenLayout', 'StickyChapterNav', 'HomeBtn', 'NavButtons', 'LibraryNav',
  'FootnoteSheet', 'FootnoteListSection', 'useMarkAsRead', 'useModalRegistry', 'Segments', 'ProphecyGroup', 'ProphecyExpandToggle',
  'StaticSubtree', 'renderTextWithScripRefs', 'segmentRenderText', 'useFocusTrap', 'SheetHandle'];
let realAudio;
beforeEach(() => {
  realAudio = { hasAudio: AudioPlayer.hasAudio, playLetter: AudioPlayer.playLetter, prewarm: AudioPlayer.prewarm };
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children, navChildren }) => <div>{navChildren}{children}</div>;
  globalThis.StickyChapterNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.LibraryNav = LibraryNav;
  globalThis.FootnoteSheet = () => null;
  globalThis.FootnoteListSection = () => null;
  globalThis.useMarkAsRead = () => {};
  globalThis.useModalRegistry = () => {};
  globalThis.useFocusTrap = () => {};
  globalThis.SheetHandle = () => null;
  globalThis.Segments = Segments;
  globalThis.renderTextWithScripRefs = renderTextWithScripRefs;
  globalThis.segmentRenderText = segmentRenderText;
  globalThis.ProphecyGroup = () => null;
  globalThis.ProphecyExpandToggle = () => null;
  globalThis.StaticSubtree = ({ children }) => <>{children}</>;
  window.navHandoff = { peek: () => null, clear: () => {} };
  AudioPlayer.hasAudio = () => false;
  AudioPlayer.playLetter = () => {};
  AudioPlayer.prewarm = () => {};
});
afterEach(() => {
  cleanup();
  Object.assign(AudioPlayer, realAudio);
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const WORDS = [
  'Thus says The Lord: the first paragraph, as published.',
  'Hear, O My people, and be wise in your hearts.',
  'For the day draws near, and none shall stand who will not bend.',
  'Return to Me, and I shall return to you.',
  'Says The Lord.',
];
const para = (text, bid) => ({ type: 'para', ...(bid == null ? {} : { bid }), segments: [{ t: 'text', v: text }] });
/** The letter as published, each block with the id the block-id tool gave it (its index then). */
const LETTER_V1 = { id: 'fx-block-ids', title: 'Fixture', blocks: WORDS.map((w, i) => para(w, i)) };
/** The same letter after a corpus edit put a new block at the top: the tool gave it the next free id. */
const LETTER_V2 = { ...LETTER_V1, blocks: [para('A new opening the site added above the rest.', 5), ...LETTER_V1.blocks] };

const ENTRY_V1 = { id: 'fx-block-ids-wtlb', num: 1, title: 'Fixture entry', paragraphs: WORDS.map((w, i) => ({ align: 'justify', text: w, bid: i })) };
const ENTRY_V2 = { ...ENTRY_V1, paragraphs: [{ align: 'justify', text: 'A new opening the site added above the rest.', bid: 5 }, ...ENTRY_V1.paragraphs] };

/** Marks a reader made on v1, below the top block: the key the screen gave the block, and the words. */
function marksOn(container, words) {
  return words.map((w) => {
    const el = [...container.querySelectorAll('[data-hl-key][data-hl-dom]')].find((e) => e.textContent.includes(w));
    const at = el.textContent.indexOf(w);
    return { key: el.getAttribute('data-hl-key'), start: at, end: at + w.length, text: w };
  });
}
/** The words each mark's key names now, at the offsets it was made at. */
function wordsUnder(container, marks) {
  return marks.map((m) => {
    const el = container.querySelector(`[data-hl-key="${m.key}"]`);
    return el ? el.textContent.slice(m.start, m.end) : null;
  });
}

const renderLetter = (letter) => render(<LetterView letter={{ footnotes: {}, nkjv: {}, prevLetter: null, nextLetter: null, ...letter }}
  volKey="one" theme="dark" markAsReadEnabled={false} onNavigate={() => {}} onHome={() => {}} />).container;
const renderEntry = (entry) => render(<WtlbEntryView entry={{ prevEntry: null, nextEntry: null, ...entry }}
  partLabel="Words To Live By: Part One" volKey="wtlb-one" theme="dark" markAsReadEnabled={false} onNavigate={() => {}} onHome={() => {}} />).container;

const MARKED = ['be wise in your hearts', 'none shall stand', 'I shall return to you', 'Says The Lord.'];

describe('a block inserted at the top moves no mark (block ids)', () => {
  it('a letter: every mark below the new block stays on its words', () => {
    const marks = marksOn(renderLetter(LETTER_V1), MARKED);
    expect(wordsUnder(renderLetter(LETTER_V1), marks)).toEqual(MARKED);
    cleanup();
    expect(wordsUnder(renderLetter(LETTER_V2), marks)).toEqual(MARKED);
    expect(MARK_SHIFTS['letter:' + LETTER_V1.id + ':']).toBeUndefined();
  });

  it('a Words To Live By entry: every mark below the new paragraph stays on its words', () => {
    const marks = marksOn(renderEntry(ENTRY_V1), MARKED);
    cleanup();
    expect(wordsUnder(renderEntry(ENTRY_V2), marks)).toEqual(MARKED);
    expect(MARK_SHIFTS['wtlb:' + ENTRY_V1.id + ':']).toBeUndefined();
  });

  it('the new block gets its own key, which no older mark can carry', () => {
    const c = renderLetter(LETTER_V2);
    expect(c.querySelector('[data-hl-key="letter:fx-block-ids:5"]').textContent).toContain('A new opening');
    expect(c.querySelector('[data-hl-key="letter:fx-block-ids:0"]').textContent).toBe(WORDS[0]);
  });

  it('the read-along, whose rows name a block by its place, paints the block under its id', () => {
    seen.props.length = 0;
    renderLetter(LETTER_V2);
    const fn = seen.props[seen.props.length - 1].hlKeyFn;
    expect(fn('fx-block-ids', 0)).toBe('letter:fx-block-ids:5');
    expect(fn('fx-block-ids', 1)).toBe('letter:fx-block-ids:0');
    cleanup();
    seen.props.length = 0;
    renderEntry(ENTRY_V2);
    const wf = seen.props[seen.props.length - 1].hlKeyFn;
    expect(wf('fx-block-ids-wtlb', 0)).toBe('wtlb:fx-block-ids-wtlb:5');
    expect(wf('fx-block-ids-wtlb', 4)).toBe('wtlb:fx-block-ids-wtlb:3');
  });

  it('a letter whose blocks carry no ids yet keys them by position, as every build before this one did', () => {
    const c = renderLetter({ ...LETTER_V1, blocks: WORDS.map((w) => para(w)) });
    expect([...c.querySelectorAll('[data-hl-key][data-hl-dom]')].map((e) => e.getAttribute('data-hl-key')))
      .toEqual(WORDS.map((_, i) => 'letter:fx-block-ids:' + i));
  });
});
