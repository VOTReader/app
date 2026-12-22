// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)

/* ChapterView — the behaviour, not the labels.
   ─────────────────────────────────────────────────────────────────────
   C2-D [D6]. ChapterView.labels.test.jsx covers the C2-C mislabel fix and
   nothing else; this is the rest of the screen's contract.

   The one that matters most is about THE PAGE BESIDE. This screen is mounted on the reader's strip before it is read
   (ui/pager/ReaderPager.jsx), so every effect and every global claim must wait until it is. `window.__onReadingComplete`
   is a single global slot: a page beside that claims it would hand "reading complete" to the chapter the reader is still
   on. And the scripture sheet portals to <body>, so a second page's would put a second fixed-position sheet there.

   The rest: the surprise-anchor flash and its 4s fade, and the Escape/back registration for the sheet. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { ChapterView } from './ChapterView.jsx';
import { OnStrip } from '../pager/test-utils.jsx';

const GLOBALS = ['ScreenLayout', 'StickyChapterNav', 'LibraryNav', 'HomeBtn', 'NavButtons',
  'ChapterBookmarkBtn', 'HighlightableText', 'LinkIcon', 'BookmarkIcon', 'InlineEcho',
  'InlineNotes', 'ScriptureSheet', 'StudyPanels', 'studyHlKey', 'useMarkAsRead',
  'useModalRegistry', 'getNotesForVerse', 'getEchoesForVerse'];

/** What the screen handed each collaborator on the last render. */
let markReadCalls; let modalCalls; let sheetProps;
/** jsdom's own scrollIntoView (absent today), restored after each test. */
let priorScrollIntoView;

beforeEach(() => {
  markReadCalls = []; modalCalls = []; sheetProps = null;
  globalThis.ScreenLayout = (props) => <div data-testid="screen">{props.navChildren}{props.children}</div>;
  globalThis.StickyChapterNav = () => null;
  globalThis.LibraryNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.HighlightableText = ({ text }) => <span>{text}</span>;
  globalThis.LinkIcon = () => null;
  globalThis.BookmarkIcon = () => null;
  globalThis.InlineEcho = () => null;
  globalThis.InlineNotes = () => null;
  globalThis.StudyPanels = (p) => { globalThis.__panelProps = p; return <div data-testid="panels" />; };
  globalThis.ScriptureSheet = (p) => { sheetProps = p; return <div data-testid="sheet" />; };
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

  it('does not mount a second scripture sheet into the document', () => {
    renderCh({}, 2, book(), false);
    expect(document.querySelector('[data-testid="sheet"]')).toBeNull();
    cleanup();
    renderCh();
    expect(document.querySelector('[data-testid="sheet"]')).not.toBeNull();
  });
});

/* ── the surprise anchor ──────────────────────────────────────────── */

describe('ChapterView — the Surprise anchor flashes a verse, then lets go', () => {
  it('marks the anchored verses and clears the flash after 4s', () => {
    vi.useFakeTimers();
    renderCh({ surpriseAnchor: { type: 'verse', verses: [2] } });
    expect(document.querySelector('#v-2').className).toContain('verse-surprise');
    expect(document.querySelector('#v-1').className).not.toContain('verse-surprise');
    act(() => { vi.advanceTimersByTime(4000); });
    expect(document.querySelector('#v-2').className).not.toContain('verse-surprise');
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

  it('ignores an anchor of another kind', () => {
    renderCh({ surpriseAnchor: { type: 'letter', letterId: 'x' } });
    expect(document.querySelector('.verse-surprise')).toBeNull();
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
    expect(document.querySelector('#v-2').className).toContain('verse-surprise');
    rerender(at(bk, 3, null));
    expect(document.querySelector('.verse-surprise')).toBeNull();
  });

  it('nor when the way it moved left the anchor set (v01-02)', () => {
    vi.useFakeTimers();
    const bk = book();
    const anchor = { type: 'verse', verses: [2] };
    const { rerender } = render(at(bk, 2, anchor));
    rerender(at(bk, 3, anchor));
    expect(document.querySelector('.verse-surprise')).toBeNull();
  });
});

/* ── the scripture sheet ──────────────────────────────────────────── */

describe('ChapterView — the scripture sheet is dismissible by every route', () => {
  it('registers with the modal registry so Escape reaches it, but only while open', () => {
    // the sheet's own registration (the chapter's find field registers too, idea 160)
    const sheet = () => modalCalls.filter((r) => r.id === 'scripture-sheet').pop();
    renderCh({ showStudy: true });
    const reg = sheet();
    expect(reg.id).toBe('scripture-sheet');
    expect(reg.active).toBe(false);         // no active ref yet
    act(() => { globalThis.__panelProps.onScriptureClick('John 3:16'); });
    const open = sheet();
    expect(open.active).toBe(true);
    act(() => { open.dismiss(); });
    expect(sheet().active).toBe(false);
  });

  it('writes no window back slot: Back reaches the sheet only through the registry (hooks-1)', () => {
    const previousOwner = () => {};
    window.__closeSheet = previousOwner;
    renderCh({ showStudy: true });
    act(() => { globalThis.__panelProps.onScriptureClick('John 3:16'); });
    expect(sheetProps.activeRef).toBe('John 3:16');
    expect(window.__closeSheet).toBe(previousOwner);
    delete window.__closeSheet;
  });

  it('closes the sheet BEFORE navigating away on "Go to Scripture"', () => {
    // Leaving the sheet mounted across the navigation would strand a
    // fixed-position panel over the destination chapter.
    const onNavigateToLink = vi.fn();
    renderCh({ onNavigateToLink, showStudy: true });
    act(() => { globalThis.__panelProps.onScriptureClick('John 3:16'); });
    expect(sheetProps.activeRef).toBe('John 3:16');
    act(() => { sheetProps.onGoToRef({ type: 'bible', key: 'bible:john:3:16' }); });
    expect(sheetProps.activeRef).toBeNull();
    expect(onNavigateToLink).toHaveBeenCalledWith(
      { type: 'bible', key: 'bible:john:3:16' },
      { sourceLetterTitle: 'Matthew 2', sourceVolumeLabel: 'Study Bible' },
    );
  });

  it('offers no Go-to-Scripture at all when the host gave it nowhere to go', () => {
    renderCh({ onNavigateToLink: null });
    expect(sheetProps.onGoToRef).toBeNull();
  });
});
