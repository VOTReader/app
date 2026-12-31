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
import { wordsPicked } from '../../utils/passage-link.js';

const STUBBED = [
  'ReactDOM', 'ScreenLayout', 'StickyChapterNav', 'HomeBtn', 'NavButtons', 'LibraryNav',
  'useMarkAsRead', 'useModalRegistry', 'OT_BOOK_IDS', 'HighlightableText', 'bibleHlKey',
  'LinkIcon', 'TRANSLATION_OPTIONS', 'BIBLE_KJV', 'BIBLE_BSB', 'BIBLE_EBR',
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

  /* Any translation may be the one he searched in (Corbin 2026-12-31), and its text may not be here yet: until it is, a BSB reader
     goes on in the BSB, where he was shown the NKJV. */
  it('the Bible he found it in is still on its way: his own stands until it is here', () => {
    globalThis.TRANSLATION_OPTIONS = [...globalThis.TRANSLATION_OPTIONS, { id: 'bsb', label: 'BSB', desc: 'x' }, { id: 'ebr', label: 'EBR', desc: 'x' }];
    globalThis.BIBLE_BSB = { exodus: { 20: [{ n: 13, text: 'Do not murder.' }, { n: 14, text: 'Do not commit adultery.' }] } };
    const anchor = { type: 'verse', verses: [13], edition: 'ebr' };
    const { rerender } = render(at(20, anchor, { translation: 'bsb' }));
    expect(verse(13)).toContain('Do not murder.');
    expect(row()).toBeNull();
    globalThis.BIBLE_EBR = { exodus: { 20: [{ n: 13, text: 'Thou shalt not commit murder.' }] } };
    rerender(at(20, anchor, { translation: 'bsb' }));
    expect(verse(13)).toContain('Thou shalt not commit murder.');
    expect(row().textContent).toContain('Shown in EBR, as you searched');
    expect(row().querySelector('button').textContent).toBe('Read in BSB');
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

/* Corbin 12-29: "open at the words you shared and the VOTReader app, so the shared to person gets the app and the highlighted
   portion". The link says which characters of the verse, and of which Bible (use-shared-passage-link.js). */
describe('BibleChapterView — the words somebody sent', () => {
  const had = [globalThis.CSS, globalThis.Highlight];
  beforeEach(() => {
    globalThis.HighlightableText = ({ text, hlKey }) => <span data-hl-key={hlKey}>{text}</span>;
    globalThis.Highlight = class extends Set { constructor(...words) { super(words); } };
    globalThis.CSS = { highlights: new Map(), supports: () => true };
  });
  afterEach(() => { [globalThis.CSS, globalThis.Highlight] = had; });
  const lit = () => [...(globalThis.CSS.highlights.get('vot-landing') || [])].map(String);
  const sent = (start, words, ed, more = {}) => ({ type: 'verse', verses: [13], edition: ed, over: 'nkjv', sent: { key: 'bible:exodus:20:13', ...wordsPicked(start, [words].flat(), { ed, ...more }) } });

  it('are lit in the Bible he reads too, and stay so until he taps', () => {
    render(at(20, sent(10, 'not murder', 'nkjv')));
    act(() => { vi.advanceTimersByTime(60000); });
    expect(lit()).toEqual(['not murder.']);
    expect(row()).toBeNull();
    fireEvent.click(document.querySelector('#v-14'));
    expect(lit()).toEqual([]);
  });

  it('of another Bible show the chapter in that one for this visit, and go with it', () => {
    render(at(20, sent(11, 'not kill', 'kjv')));
    expect(lit()).toEqual(['not kill.']);
    expect(row().textContent).toContain('Shown in KJV, as it was shared');
    fireEvent.click(row().querySelector('button'));
    expect(verse(13)).toContain('You shall not murder.');
    expect(lit()).toEqual([]);
  });

  it('wait for a Bible that is still on its way: the same characters of the NKJV are other words', () => {
    const kjv = globalThis.BIBLE_KJV, anchor = sent(11, 'not kill', 'kjv');
    delete globalThis.BIBLE_KJV;
    const { rerender } = render(at(20, anchor));
    act(() => { vi.advanceTimersByTime(500); });
    expect(lit()).toEqual([]);
    globalThis.BIBLE_KJV = kjv;
    rerender(at(20, anchor));
    expect(lit()).toEqual(['not kill.']);
  });

  it('go on into the next verse, without its number', () => {
    render(at(20, { ...sent(14, ['murder', 'You shall not'], 'nkjv', { endKey: 'bible:exodus:20:14' }), verses: [13, 14] }));
    expect(lit()).toEqual(['murder.', 'You shall not']);
  });

  // A psalm's title comes with the KJV's lines, over verse 1: a new verse 1 stood under it, without the line beside it and without its marks.
  it('are in the same verse 1 when its psalm gets a title over it', async () => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ books: {}, titles: { psalms: ['', '', 'A Psalm of David.'] } }) }));
    globalThis.BIBLE_KJV = { psalms: { 3: [{ n: 1, text: 'LORD, how are they increased that trouble me!' }] } };
    const third = { num: 3, title: '', sections: [{ heading: null, verses: [{ n: 1, text: 'LORD, how they have increased who trouble me!' }] }] };
    const words = { key: 'bible:psalms:3:1', ...wordsPicked(0, ['LORD'], { ed: 'kjv' }) };
    try {
      render(<BibleChapterView book={{ id: 'psalms', title: 'Psalms', chapters: [third] }} chapter={third} translation="nkjv" theme="dark" markAsReadEnabled={false}
        onNavigate={() => {}} surpriseAnchor={{ type: 'verse', verses: [1], edition: 'kjv', over: 'nkjv', sent: words }} />);
      const one = document.querySelector('#v-1'), title = () => document.querySelector('.psalm-title');
      expect(title()).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(100); });
      expect(title().textContent).toBe('A Psalm of David.');
      expect(document.querySelector('#v-1')).toBe(one);
      expect(one.hasAttribute('data-led-to')).toBe(true);
      expect(lit()).toEqual(['LORD,']);
    } finally { delete globalThis.fetch; }
  });

  it('are of that chapter and that landing alone', () => {
    const anchor = sent(10, 'not murder', 'nkjv'), { rerender } = render(at(20, anchor));
    rerender(at(21, anchor));
    expect(lit()).toEqual([]);
    cleanup();
    render(at(20, { ...anchor, landed: true }));
    expect(lit()).toEqual([]);
    cleanup();
    render(<OnStrip active={false}>{at(20, anchor)}</OnStrip>);
    expect(lit()).toEqual([]);
  });
});
