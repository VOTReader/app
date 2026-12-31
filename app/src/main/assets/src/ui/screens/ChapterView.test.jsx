// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)

/* ChapterView — the behaviour, not the labels.
   ─────────────────────────────────────────────────────────────────────
   C2-D [D6]. ChapterView.labels.test.jsx covers the C2-C mislabel fix and
   nothing else; this is the rest of the screen's contract.

   The one that matters most is about THE PAGE BESIDE. This screen is mounted on the reader's strip before it is read
   (ui/pager/ReaderPager.jsx), so every effect and every global claim must wait until it is. `window.__onReadingComplete`
   is a single global slot: a page beside that claims it would hand "reading complete" to the chapter the reader is still
   on. And the note card portals to <body>, so a second page's would put a second fixed-position card there.

   The rest: the surprise-anchor flash and its 4s fade, and the Escape/back registration for the card. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { ChapterView } from './ChapterView.jsx';
import { OnStrip } from '../pager/test-utils.jsx';

const GLOBALS = ['ReactDOM', 'MATTHEW_NKJV', 'ScreenLayout', 'StickyChapterNav', 'LibraryNav', 'HomeBtn', 'NavButtons',
  'ChapterBookmarkBtn', 'HighlightableText', 'LinkIcon', 'InlineEcho',
  'InlineNotes', 'StudyPanels', 'studyHlKey', 'useMarkAsRead',
  'useModalRegistry', 'getNotesForVerse', 'getEchoesForVerse'];

/** What the screen handed each collaborator on the last render. */
let markReadCalls; let modalCalls;
/** jsdom's own scrollIntoView (absent today), restored after each test. */
let priorScrollIntoView;

beforeEach(() => {
  markReadCalls = []; modalCalls = [];
  globalThis.ReactDOM = ReactDOM;
  globalThis.MATTHEW_NKJV = {};
  globalThis.ScreenLayout = (props) => <div data-testid="screen">{props.navChildren}{props.children}</div>;
  globalThis.StickyChapterNav = () => null;
  globalThis.LibraryNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.HighlightableText = ({ text }) => <span>{text}</span>;
  globalThis.LinkIcon = () => null;
  globalThis.InlineEcho = () => null;
  globalThis.InlineNotes = () => null;
  globalThis.StudyPanels = (p) => { globalThis.__panelProps = p; return <div data-testid="panels" />; };
  globalThis.studyHlKey = (id, n) => `study:${id}:${n}`;
  globalThis.useMarkAsRead = (enabled, cb, key) => { markReadCalls.push({ enabled, cb, key }); };
  globalThis.useModalRegistry = (reg) => { modalCalls.push(reg); };
  globalThis.getNotesForVerse = () => ({ scriptures: [], votNotes: [] });
  globalThis.getEchoesForVerse = () => ({ scriptures: [], votNotes: [] });
  // jsdom has no layout, so no scrollIntoView. The surprise-anchor effect
  // calls it on a real element; a no-op is enough to observe the call.
  // RESTORED in afterEach — a permanent prototype assignment would leak into
  // every later test file in the run (the leaked-stub class this repo has
  // already been bitten by once).
  priorScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  GLOBALS.forEach((k) => delete globalThis[k]);
  delete globalThis.__panelProps;
  delete window.__closeSheet;
  if (priorScrollIntoView === undefined) delete Element.prototype.scrollIntoView;
  else Element.prototype.scrollIntoView = priorScrollIntoView;
  vi.useRealTimers();
});

const CH = (num) => ({
  num, title: `Ch ${num}`,
  verses: [{ n: 1, text: 'first verse' }, { n: 2, text: 'second verse' }],
  sections: [{ heading: null, verses: [{ n: 1, text: 'first verse' }] }],
});
const book = (over = {}) => ({ id: 'matthew', title: 'Matthew', chapters: [CH(1), CH(2), CH(3)], ...over });

const renderCh = (props = {}, chapterNum = 2, bk = book(), active = true) => render(
  <OnStrip active={active}><ChapterView
    book={bk}
    chapter={bk.chapters.find((c) => c.num === chapterNum)}
    mode="pdf" theme="dark" markAsReadEnabled={false}
    onNavigate={() => {}} onIndex={() => {}}
    {...props}
  /></OnStrip>,
);

/* ── the page beside the one being read ───────────────────────────── */

describe('ChapterView — beside the page being read it claims nothing', () => {
  it('never claims the reading-complete bridge, even when asked to', () => {
    renderCh({ markAsReadEnabled: true, onMarkRead: () => {}, readTrackKey: 'v1:matthew:2' }, 2, book(), false);
    expect(markReadCalls[0].enabled).toBe(false);
  });

  it('passes the enable flag straight through on the page being read', () => {
    const onMarkRead = () => {};
    renderCh({ markAsReadEnabled: true, onMarkRead, readTrackKey: 'v1:matthew:2' });
    expect(markReadCalls[0]).toMatchObject({ enabled: true, cb: onMarkRead, key: 'v1:matthew:2' });
  });

  it('its card registers nothing and lights nothing until it is read', () => {
    renderCh({}, 2, book(), false);
    expect(modalCalls.some((r) => r.id === 'study-note')).toBe(false);
  });
});

/* ── the surprise anchor ──────────────────────────────────────────── */

describe('ChapterView — the Surprise anchor marks a verse', () => {
  it('marks the anchored verses, and the mark waits for a late look', () => {
    vi.useFakeTimers();
    renderCh({ surpriseAnchor: { type: 'verse', verses: [2] } });
    expect(document.querySelector('#v-2').hasAttribute('data-led-to')).toBe(true);
    expect(document.querySelector('#v-1').hasAttribute('data-led-to')).toBe(false);
    act(() => { vi.advanceTimersByTime(60000); });
    expect(document.querySelectorAll('[data-led-to]')).toHaveLength(1);
  });

  it('scrolls the first anchored verse into view once the DOM has settled', () => {
    vi.useFakeTimers();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    renderCh({ surpriseAnchor: { type: 'verse', verses: [2] } });
    expect(scrollIntoView).not.toHaveBeenCalled();   // not synchronously
    act(() => { vi.advanceTimersByTime(150); });
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
  });

  it('goes to the note a mark opened from Yours is on, where the note stands on the page', () => {
    vi.useFakeTimers();
    const asked = window.navHandoff;
    window.navHandoff = { peek: (k) => (k === 'pendingScrollHlKey' ? 'study:matthew-2:2-s0' : null), clear() {} };
    globalThis.StudyPanels = () => <p data-hl-key="study:matthew-2:panel-s0" data-hl-also="study:matthew-2:2-s0" />;
    try {
      renderCh({ showStudy: true, surpriseAnchor: { type: 'verse', verses: [2] } });
      act(() => { vi.advanceTimersByTime(400); });
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();   // use-dom-annotation-sync goes to the words
      cleanup();
      renderCh({ showStudy: false, surpriseAnchor: { type: 'verse', verses: [2] } });   // study notes off: its verse
      act(() => { vi.advanceTimersByTime(400); });
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    } finally { window.navHandoff = asked; }
  });

  it('ignores an anchor of another kind', () => {
    renderCh({ surpriseAnchor: { type: 'letter', letterId: 'x' } });
    expect(document.querySelector('[data-led-to]')).toBeNull();
  });

  // v01-02 (improvement sweep 2026-09-22): the chapter nav clears the anchor and shows the next
  // chapter in the SAME instance (no key). The cleanup cancelled the 4 s fade and nothing cleared
  // the flash, so it - and the read-along seek built from it - landed on the next chapter's verse 2.
  const at = (bk, num, anchor) => (
    <ChapterView book={bk} chapter={bk.chapters.find((c) => c.num === num)} mode="pdf" theme="dark"
      markAsReadEnabled={false} onNavigate={() => {}} onIndex={() => {}} surpriseAnchor={anchor} />
  );

  it('moving to the next chapter inside the 4 s does not carry the flash there (v01-02)', () => {
    vi.useFakeTimers();
    const bk = book();
    const { rerender } = render(at(bk, 2, { type: 'verse', verses: [2] }));
    expect(document.querySelector('#v-2').hasAttribute('data-led-to')).toBe(true);
    rerender(at(bk, 3, null));
    expect(document.querySelector('[data-led-to]')).toBeNull();
  });

  it('nor when the way it moved left the anchor set (v01-02)', () => {
    vi.useFakeTimers();
    const bk = book();
    const anchor = { type: 'verse', verses: [2] };
    const { rerender } = render(at(bk, 2, anchor));
    rerender(at(bk, 3, anchor));
    expect(document.querySelector('[data-led-to]')).toBeNull();
  });
});

/* ── the note card ────────────────────────────────────────────────── */

describe('ChapterView: at the end, a verse with notes opens them in place', () => {
  // verse 1 has a passage of its own; the letter is on verses 2 and 4, and stands at 2
  const noted = () => {
    const b = book();
    b.chapters[1].verses = [1, 2, 3, 4].map((n) => ({ n, text: 'verse ' + n }));
    b.chapters[1].scriptures = [{ ref: '2:1', cite: 'Psalm 1:1' }];
    b.chapters[1].votNotes = [{ ref: '2:2, 4', vol: 'Volume One', letter: 'A letter' }];
    return b;
  };
  const marks = (c) => [...c.querySelectorAll('.verse-notes-mark')];
  beforeEach(() => {
    sessionStorage.clear();
    globalThis.InlineNotes = (p) => <div data-testid="notes">{[...p.scriptures.map((s) => s.cite), ...p.votNotes.map((n) => n.letter)].join(', ')}</div>;
  });

  it('marks the verses that have a note, the ones that share it too, and no others', () => {
    const { container } = renderCh({ showStudy: true }, 2, noted());
    expect(marks(container).map((m) => m.getAttribute('aria-label'))).toEqual(['1 study note on verse 1', '1 study note on verse 2', '1 study note on verse 4']);
    expect(container.querySelector('#v-3 .verse-notes-mark')).toBeNull();
    expect(container.querySelector('[data-testid="notes"]')).toBeNull();
  });

  it('a tap opens them under the verse, another closes them; Enter does the same', () => {
    const { container } = renderCh({ showStudy: true }, 2, noted());
    fireEvent.click(marks(container)[2]);
    expect(container.querySelector('#v-4').nextElementSibling.textContent).toBe('A letter');
    expect(marks(container)[2].getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(marks(container)[2], { key: 'Enter' });
    expect(container.querySelector('[data-testid="notes"]')).toBeNull();
  });

  it('stay open on the way back from a letter, each chapter with its own', () => {
    const first = renderCh({ showStudy: true }, 2, noted());
    fireEvent.click(marks(first.container)[0]);
    first.unmount();
    expect(renderCh({ showStudy: true }, 2, noted()).container.querySelector('[data-testid="notes"]').textContent).toBe('Psalm 1:1');
    cleanup();
    const other = noted(); Object.assign(other.chapters[0], other.chapters[1], { num: 1 });
    expect(renderCh({ showStudy: true }, 1, other).container.querySelector('[data-testid="notes"]')).toBeNull();
  });

  it('a note that search found is open under its verse and is the place, and its mark closes it', () => {
    vi.useFakeTimers();
    const found = { type: 'verse', verses: [4], note: 'A letter' };
    const { container } = renderCh({ showStudy: true, surpriseAnchor: found }, 2, noted());
    const notes = container.querySelector('#v-4').nextElementSibling;
    expect(notes.textContent).toBe('A letter');
    act(() => { vi.advanceTimersByTime(200); });
    expect(Element.prototype.scrollIntoView.mock.instances).toEqual([notes]);
    expect([...container.querySelectorAll('[data-led-to]')]).toEqual([notes]);
    fireEvent.click(marks(container)[2]);
    expect(container.querySelector('[data-testid="notes"]')).toBeNull();
    cleanup();
    expect(renderCh({ showStudy: true, surpriseAnchor: { ...found, landed: true } }, 2, noted()).container.querySelector('[data-testid="notes"]')).toBeNull();
    cleanup();
    expect(renderCh({ showStudy: true, surpriseAnchor: { type: 'verse', verses: [4] } }, 2, noted()).container.querySelector('[data-testid="notes"]')).toBeNull();
  });

  it('with the notes off the verses carry no mark', () => {
    expect(marks(renderCh({ showStudy: false }, 2, noted()).container)).toEqual([]);
  });
});

describe('ChapterView: Further study opens the pages the app has', () => {
  const links = [
    { label: 'Regarding Marriage', url: 'https://answersonlygodcangive.com/Regarding_Marriage' },
    { label: 'Somewhere else', url: 'https://example.com/page' },
  ];
  const withLinks = () => { const b = book(); b.chapters[1].links = links; return b; };

  it('a topic of Answers is a button that opens it here, with the way back to the chapter', () => {
    const onNavigateToLink = vi.fn();
    const { container } = renderCh({ onNavigateToLink, showStudy: true }, 2, withLinks());
    const rows = [...container.querySelectorAll('.study-link')];
    expect(rows.map((r) => r.tagName)).toEqual(['BUTTON', 'A']);
    fireEvent.click(rows[0]);
    expect(onNavigateToLink).toHaveBeenCalledTimes(1);
    expect(onNavigateToLink.mock.calls[0][0]).toMatchObject({ screen: 'answers-entry', letterId: 'regarding-marriage' });
    expect(onNavigateToLink.mock.calls[0][1]).toEqual({ sourceLetterTitle: 'Matthew 2', sourceVolumeLabel: 'Study Bible', sourceNote: null });
  });

  it('a page the app does not have stays a link to the web', () => {
    const { container } = renderCh({ onNavigateToLink: vi.fn(), showStudy: true }, 2, withLinks());
    expect(container.querySelector('a.study-link').getAttribute('href')).toBe('https://example.com/page');
  });
});

describe('ChapterView: one drawing of a verse, wherever its notes stand', () => {
  it('"At the end" and "In the text" draw the same verses in the same block; only what follows a verse differs', () => {
    globalThis.InlineNotes = () => <div className="inline-notes" />;
    globalThis.InlineEcho = () => <div className="inline-echo" />;
    const bk = book();
    bk.chapters[1].scriptures = [{ ref: '2:1', text: 'Isaiah 7:14' }];
    /** @param {string} mode */
    const drawn = (mode) => {
      const { container, unmount } = renderCh({ mode, showStudy: true, showEchoes: true }, 2, bk);
      const block = container.querySelector('.verses-block');
      const verses = [...block.querySelectorAll(':scope > .verse')].map((v) => [v.id, v.querySelector('.verse-num').textContent, v.textContent.trim()]);
      const after = block.querySelector('#v-1').nextElementSibling;
      unmount();
      return { verses, after: after && after.className };
    };
    const end = drawn('pdf'), text = drawn('inline');
    expect(text.verses).toEqual([['v-1', '1 ', '1 first verse'], ['v-2', '2 ', '2 second verse']]);
    expect(end.verses).toEqual(text.verses);
    expect([end.after, text.after]).toEqual(['verse', 'inline-notes']);
  });
});

describe('ChapterView: a cited scripture opens on the note card', () => {
  const cite = () => act(() => { globalThis.__panelProps.onScriptureClick({ cite: 'John 3:16' }); });
  const card = () => document.querySelector('.note-card.open');
  /** the card's own registration (the chapter's find field registers too, idea 160) */
  const reg = () => modalCalls.filter((r) => r.id === 'study-note').pop();

  it('a passage of Matthew stands in this book\'s words, says so, and opens here (notes-15)', () => {
    globalThis.MATTHEW_NKJV = { 'Matthew 6:12': 'And forgive us our trespasses.' };
    globalThis.splitCompoundRef = (ref) => [{ ref, index: 0, parsed: { rawBook: 'Matthew', chapter: 6, verse: 12 } }];
    globalThis.findBook = () => 'matthew-plain';
    try {
      const onNavigateToLink = vi.fn();
      renderCh({ onNavigateToLink, showStudy: true });
      act(() => { globalThis.__panelProps.onScriptureClick({ cite: 'Matthew 6:12' }); });
      expect(card().querySelector('.note-card-title').textContent).toBe('Matthew 6:12 The Scriptures of Truth');
      expect(card().textContent).toContain('trespasses');
      fireEvent.click([...document.querySelectorAll('.note-act')].find((b) => b.textContent === 'Read chapter'));
      expect(onNavigateToLink.mock.calls[0][0]).toMatchObject({ bookId: 'matthew', chapter: 6, verse: 12 });
    } finally { delete globalThis.splitCompoundRef; delete globalThis.findBook; }
  });

  it('registers with the modal registry so Escape and Back reach it, but only while open', () => {
    renderCh({ showStudy: true });
    expect(reg() && reg().active).toBeFalsy();
    cite();
    expect(reg().active).toBe(true);
    expect(card().getAttribute('aria-label')).toBe('John 3:16');
    act(() => { reg().dismiss(); });
    expect(reg().active).toBe(false);
    expect(card()).toBeNull();
  });

  it('writes no window back slot: Back reaches the card only through the registry (hooks-1)', () => {
    const previousOwner = () => {};
    window.__closeSheet = previousOwner;
    renderCh({ showStudy: true });
    cite();
    expect(card()).not.toBeNull();
    expect(window.__closeSheet).toBe(previousOwner);
    delete window.__closeSheet;
  });

  it('closes the card BEFORE navigating away on "Read chapter"', () => {
    // Leaving it mounted across the navigation would strand a fixed-position card over the destination chapter.
    globalThis.splitCompoundRef = (ref) => [{ ref, index: 0, parsed: { rawBook: 'John', chapter: 3, verse: 16 } }];
    globalThis.findBook = () => 'john';
    try {
      const onNavigateToLink = vi.fn();
      renderCh({ onNavigateToLink, showStudy: true });
      cite();
      fireEvent.click([...document.querySelectorAll('.note-act')].find((b) => b.textContent === 'Read chapter'));
      expect(card()).toBeNull();
      expect(onNavigateToLink).toHaveBeenCalledWith(
        { type: 'bible', bookId: 'john', chapter: 3, verse: 16 },
        { sourceLetterTitle: 'Matthew 2', sourceVolumeLabel: 'Study Bible', sourceNote: { ref: expect.any(String) } },
      );
      cleanup();
      renderCh({ onNavigateToLink: null, showStudy: true });   // a host with nowhere to go offers none
      cite();
      expect([...document.querySelectorAll('.note-act')].map((b) => b.textContent)).not.toContain('Read chapter');
    } finally { delete globalThis.splitCompoundRef; delete globalThis.findBook; }
  });
});

/* ── the reader's marks on notes drawn after the page was ──────────── */

describe('ChapterView: notes drawn after the page ask for the reader\'s marks', () => {
  it('when the notes change places, come back, or open at a verse, and not before', () => {
    sessionStorage.clear();
    let asked = 0;
    const count = () => { asked++; };
    window.addEventListener('vot-hl-dom', count);
    const bk = book(), props = { theme: 'dark', markAsReadEnabled: false, onIndex: () => {} };
    bk.chapters[1] = { ...bk.chapters[1], scriptures: [{ ref: '2:1', cite: 'Isaiah 1:1' }] };
    const page = (over) => <ChapterView book={bk} chapter={bk.chapters[1]} mode="pdf" showStudy {...props} {...over} />;
    try {
      const r = render(page());
      expect(asked).toBe(0);   // the page's own pass paints what it opened with
      r.rerender(page({ mode: 'inline' })); expect(asked).toBe(1);
      r.rerender(page()); expect(asked).toBe(2);
      r.rerender(page({ showStudy: false })); expect(asked).toBe(3);
      r.rerender(page()); expect(asked).toBe(4);
      fireEvent.click(document.querySelector('#v-1 .verse-notes-mark')); expect(asked).toBe(5);
      r.rerender(page()); expect(asked).toBe(5);
    } finally { window.removeEventListener('vot-hl-dom', count); }
  });
});
