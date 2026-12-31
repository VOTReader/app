// @ts-nocheck — free-var globals stubbed per test; only render-affecting props passed
/* BibleChapterView — a verse found in its KJV wording opens in the KJV for this visit (search200 idea A, 2026-10-22,
   PICKS.md A). The search anchor names the edition (`edition: 'kjv'`); the chapter shows it, under one row beneath
   "‹ Back to results": "Shown in KJV, as you searched" and "Read in <the reader's edition>". The saved edition is not
   touched: the row's button, another chapter or the next visit read the reader's own again. A loaded recording still
   wins (the words follow the voice). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LibraryNav } from '../components/LibraryNav.jsx';
import { BibleChapterView } from './BibleChapterView.jsx';
import { OnStrip } from '../pager/test-utils.jsx';

const STUBBED = [
  'ReactDOM', 'ScreenLayout', 'StickyChapterNav', 'HomeBtn', 'NavButtons', 'LibraryNav',
  'useMarkAsRead', 'useModalRegistry', 'OT_BOOK_IDS', 'HighlightableText', 'bibleHlKey',
  'LinkIcon', 'TRANSLATION_OPTIONS', 'BIBLE_KJV',
];
let priorScrollIntoView;

beforeEach(() => {
  vi.useFakeTimers();
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children, navChildren }) => <div className="screen-scroll">{navChildren}{children}</div>;
  globalThis.StickyChapterNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.LibraryNav = LibraryNav;
  globalThis.useMarkAsRead = () => {};
  globalThis.useModalRegistry = () => {};
  globalThis.OT_BOOK_IDS = new Set();
  globalThis.HighlightableText = ({ text }) => <span>{text}</span>;
  globalThis.bibleHlKey = (bid, ch, n) => `bible:${bid}:${ch}:${n}`;
  globalThis.LinkIcon = () => null;
  globalThis.TRANSLATION_OPTIONS = [
    { id: 'nkjv', label: 'NKJV', desc: 'x' },
    { id: 'rnkjv', label: 'NKJV-R', desc: 'x', base: 'nkjv' },
    { id: 'kjv', label: 'KJV', desc: 'x' },
  ];
  globalThis.BIBLE_KJV = { exodus: { 20: [{ n: 13, text: 'Thou shalt not kill.' }, { n: 14, text: 'Thou shalt not commit adultery.' }] } };
  priorScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.scrollTo = () => {};
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  STUBBED.forEach((k) => { delete globalThis[k]; });
  if (priorScrollIntoView === undefined) delete Element.prototype.scrollIntoView;
  else Element.prototype.scrollIntoView = priorScrollIntoView;
  delete Element.prototype.scrollTo;
});

const CH = (num) => ({ num, title: `Ch ${num}`, sections: [{ heading: null, verses: [
  { n: 13, text: 'You shall not murder.' }, { n: 14, text: 'You shall not commit adultery.' },
] }] });
const EXODUS = { id: 'exodus', title: 'Exodus', chapters: [CH(19), CH(20), CH(21)] };
const RESULTS = { title: 'results', volumeLabel: null, plain: true };
const at = (num, anchor, extra = {}) => (
  <BibleChapterView book={EXODUS} chapter={EXODUS.chapters[num - 19]} translation="nkjv" theme="dark"
    markAsReadEnabled={false} onNavigate={() => {}} surpriseAnchor={anchor} backHint={RESULTS} onTapThroughBack={() => {}} {...extra} />
);
const verse = (n) => document.querySelector('#v-' + n).textContent;
const row = () => document.querySelector('.visit-ed-row');
const line = () => document.querySelector('.hero-eyebrow').textContent.replace(/\s+/g, ' ');

describe('BibleChapterView — the KJV for this visit (idea A)', () => {
  it('opens in the KJV under one row beneath Back to results, which reads the reader’s edition again', () => {
    render(at(20, { type: 'verse', verses: [13], edition: 'kjv' }));
    expect(verse(13)).toContain('Thou shalt not kill.');
    expect(row()).not.toBeNull();
    expect(row().closest('.back-hint-row')).not.toBeNull();
    expect(row().textContent).toContain('Shown in KJV, as you searched');
    const btn = row().querySelector('button');
    expect(btn.textContent).toBe('Read in NKJV');
    fireEvent.click(btn);
    expect(verse(13)).toContain('You shall not murder.');
    expect(row()).toBeNull();
  });

  it('names the reader’s own edition on the button (a restored-name reader reads NKJV-R)', () => {
    render(at(20, { type: 'verse', verses: [13], edition: 'kjv' }, { translation: 'rnkjv' }));
    expect(row().querySelector('button').textContent).toBe('Read in NKJV-R');
  });

  it('the visit ends where another Bible is picked while the page is away, in Settings', () => {
    const anchor = { type: 'verse', verses: [13], edition: 'kjv', over: 'nkjv', landed: true };
    render(at(20, anchor));
    expect(row(), 'the same Bible as before').not.toBeNull();
    cleanup();
    render(at(20, anchor, { translation: 'rnkjv' }));
    expect(verse(13)).toContain('You shall not murder.');
    expect(row()).toBeNull();
  });

  it('the visit ends with the chapter: the next one, and this one again, read the reader’s edition', () => {
    const anchor = { type: 'verse', verses: [13], edition: 'kjv' };
    const { rerender } = render(at(20, anchor));
    expect(verse(13)).toContain('Thou shalt not kill.');
    rerender(at(21, anchor));
    expect(row()).toBeNull();
    rerender(at(20, anchor));
    expect(verse(13)).toContain('You shall not murder.');
  });

  it('no edition on the anchor (or the reader’s own) is no visit', () => {
    const { rerender } = render(at(20, { type: 'verse', verses: [13] }));
    expect(verse(13)).toContain('You shall not murder.');
    expect(row()).toBeNull();
    rerender(at(20, { type: 'verse', verses: [13], edition: 'kjv' }, { translation: 'kjv' }));
    expect(row()).toBeNull();
  });

  /* search200 resume1 walk: "the way of the slothful" opened Proverbs 15 in the KJV ten verses above 15:19. The landing
     centred the verse at 150 ms; the KJV arrived after it (a lazy edition) and the row and the new words moved it off. */
  it('a KJV that arrives after the landing centres the landed verse again, once', () => {
    const kjv = globalThis.BIBLE_KJV;
    delete globalThis.BIBLE_KJV;
    const calls = [];
    Element.prototype.scrollIntoView = function (o) { calls.push([this.id, o && o.block]); };
    const anchor = { type: 'verse', verses: [13], edition: 'kjv' };
    const { rerender } = render(at(20, anchor));
    vi.advanceTimersByTime(200);
    expect(verse(13)).toContain('You shall not murder.');
    const landed = calls.length;
    globalThis.BIBLE_KJV = kjv;
    rerender(at(20, anchor));
    expect(verse(13)).toContain('Thou shalt not kill.');
    expect(calls.slice(landed)).toEqual([['v-13', 'center']]);
    rerender(at(20, anchor));
    expect(calls.length).toBe(landed + 1);
  });

  // Read on from the verse, then Back from Settings, another tab and back, or the app opened again: the visit's words threw the page back to the verse.
  it.each([['at once', false], ['late', true]])('a chapter that comes back where it was read to is shown in the KJV, and stays there: its words come %s', (_when, late) => {
    const calls = [], kjv = globalThis.BIBLE_KJV;
    Element.prototype.scrollIntoView = function () { calls.push(this.id); };
    const anchor = { type: 'verse', verses: [13], edition: 'kjv', landed: true };
    if (late) delete globalThis.BIBLE_KJV;
    const { rerender } = render(at(20, anchor));
    act(() => { vi.advanceTimersByTime(200); });
    globalThis.BIBLE_KJV = kjv;
    rerender(at(20, anchor));
    act(() => { vi.advanceTimersByTime(4500); });
    expect(verse(13)).toContain('Thou shalt not kill.');
    expect(row().textContent).toContain('Shown in KJV, as you searched');
    expect(calls).toEqual([]);
  });

  it('a page beside the one being read never takes the visit', () => {
    render(<OnStrip active={false}>{at(20, { type: 'verse', verses: [13], edition: 'kjv' })}</OnStrip>);
    expect(verse(13)).toContain('You shall not murder.');
    expect(row()).toBeNull();
  });
});

/* FIXC (REVIEW-readers 3): a translation picked during a KJV visit did nothing (the visit held the page, and picking
   the reader's own edition changed no setting). A pick ends the visit and shows what was picked. Corbin 11-16: the
   chapter header carries no translation picker (only Listen); picking is the ⋯ menu's "Bible translation". */
describe('BibleChapterView — a translation picked during the visit shows at once', () => {
  it('the header has no translation picker, with or without a writer', () => {
    render(at(20, { type: 'verse', verses: [13], edition: 'kjv' }, { onTranslation: vi.fn() }));
    expect(document.querySelector('.hero .rd-trans-pill')).toBeNull();
    expect(document.querySelector('.hero [aria-haspopup="dialog"]')).toBeNull();
  });

  /* Corbin 12-31: its name stands in the line over the chapter's, only the letters: the Bible the page is really in. */
  it('the ⋯ menu\'s "Bible translation" (vot:translation-pick) leaves it too, and the line over the name goes along', () => {
    render(at(20, { type: 'verse', verses: [13], edition: 'kjv' }));
    expect(line()).toBe('The Bible · KJV');
    act(() => { document.dispatchEvent(new CustomEvent('vot:translation-pick')); });
    expect(verse(13)).toContain('You shall not murder.');
    expect(line()).toBe('The Bible · NKJV');
  });

  // Settings and Back draw the chapter anew, and it was in the KJV again.
  it('left for the reader’s own edition, by the row or by the menu, it stays left; found again, it opens in the KJV', () => {
    const byRow = () => fireEvent.click(row().querySelector('button'));
    const byMenu = () => act(() => { document.dispatchEvent(new CustomEvent('vot:translation-pick')); });
    for (const leave of [byRow, byMenu]) {
      const anchor = { type: 'verse', verses: [13], edition: 'kjv' };
      render(at(20, anchor)).unmount();
      const page = render(at(20, { ...anchor, landed: true }));
      expect(verse(13), 'only looked away').toContain('Thou shalt not kill.');
      leave();
      page.unmount();
      const again = render(at(20, { ...anchor, landed: true }));
      expect(row()).toBeNull();
      expect(verse(13)).toContain('You shall not murder.');
      again.unmount();
      const found = render(at(20, { type: 'verse', verses: [13], edition: 'kjv', landed: true }));
      expect(verse(13)).toContain('Thou shalt not kill.');
      found.unmount();
    }
  });
});
