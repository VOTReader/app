/* lw-data-3 (feature list #6, the small half): an entry's menu gets Copy as text and Share. Text only: the title,
   the date, the body, its cards (JournalHelpers.entryAsText, pinned in journal-helpers.test.js). Share
   shows only where a share sheet exists (canShareText). Seeded entry only. */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { JournalCardMenu } from './JournalHubScreen.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { COL_BY_KEY, findEntryContext } from '../../data/scripture-resolution.js';
import { JournalStore } from '../../stores/journal-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { _bookTitle, _bookmarkWords } from '../../utils/bookmark-source.js';
import { cardText } from '../../utils/entry-cards.js';
import { modalRegistry } from '../../hooks/use-modal-registry.js';
import { passageLinkFor, wordsPicked } from '../../utils/passage-link.js';
/** @type {any} */ (globalThis).ReactDOM = ReactDOM;

const g = /** @type {any} */ (globalThis);
const ENTRY = {
  id: 'e1', title: 'Morning Reflection', pinned: false, mood: null, tags: [], notebookIds: [],
  created: new Date(2026, 6, 12, 9).getTime(), updated: new Date(2026, 6, 12, 9).getTime(),
  blocks: [{ id: 'b1', type: 'p', text: 'Read {{ref:John 3:16}} today.' }],
};
const TEXT = 'Morning Reflection\nJuly 12, 2026\n\nRead John 3:16 today.';

/** @type {PropertyDescriptor | undefined} */ let origClipboard;
/** @type {PropertyDescriptor | undefined} */ let origShare;
beforeEach(() => {
  modalRegistry._reset();
  origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  g.JournalHelpers = JournalHelpers;
  g.showToast = vi.fn();
});
afterEach(() => {
  cleanup();
  modalRegistry._reset();
  if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard); else delete /** @type {any} */ (navigator).clipboard;
  if (origShare) Object.defineProperty(navigator, 'share', origShare); else delete /** @type {any} */ (navigator).share;
  delete g.JournalHelpers; delete g.showToast; delete g.PlatformBridge;
});
/** @param {string} k @param {any} v */
const setNav = (k, v) => Object.defineProperty(navigator, k, { value: v, writable: true, configurable: true });
const menu = () => {
  render(<JournalCardMenu entry={ENTRY} onClose={() => {}} onOpen={() => {}} onEdit={() => {}} onTogglePin={() => {}} onDelete={() => {}} />);
  return within(screen.getByRole('dialog'));
};
const labels = (m) => m.getAllByRole('button').map((b) => b.textContent.trim()).filter(Boolean);

describe("a journal entry's menu: Copy as text and Share", () => {
  it('a card goes out as what it stands for, with the link that opens it (Settings > Sharing decides)', async () => {
    const names = { COL_BY_KEY, findEntryContext, _bookTitle, NoteStore, AnnotationStore: { getByGroup: () => [] }, BookmarkStore: { own: () => null }, LETTERS: [{ id: 'the-holy-spirit', num: 5, title: 'The Holy Spirit', blocks: [{ t: 'x' }] }] };
    Object.assign(g, names);
    const note = vi.spyOn(NoteStore, 'get').mockReturnValue(/** @type {any} */ ({ keys: ['bible:john:3:16'], fullText: 'For God so loved the world', body: 'Read it aloud.' }));
    g.StateStore = { get: () => ({ settings: {} }) };
    const cards = [
      { type: 'letter-card', volKey: 'two', letterId: 'the-holy-spirit' },
      { type: 'chapter-card', bookId: 'exodus', chapter: 12 },
      { type: 'note-card', noteGroupId: 'n1' },
      { type: 'bookmark-card', bookmarkId: 'gone' },
    ];
    expect(cards.map((b) => cardText(b, 'share'))).toEqual([
      'The Holy Spirit\nhttps://votreader.github.io/app/the-holy-spirit?p=letter:the-holy-spirit:0',
      'Exodus 12\nhttps://votreader.github.io/app/exodus-12?p=bible:exodus:12:1',
      'John 3:16\n\u201cFor God so loved the world\u201d\nMy note: Read it aloud.\nhttps://votreader.github.io/app/john-3?p=bible:john:3:16',
      '',
    ]);
    expect(cardText(cards[0], 'copy')).toBe('The Holy Spirit\nhttps://www.thevolumesoftruth.com/The_Holy_Spirit');
    g.StateStore = { get: () => ({ settings: { shareLetters: 'none', shareScripture: 'reference' } }) };
    expect(cards.slice(0, 3).map((b) => cardText(b, 'share').split('\n').pop())).toEqual([
      'The Holy Spirit', 'https://votreader.github.io/app/exodus-12?p=bible:exodus:12:1', 'My note: Read it aloud.']);
    note.mockRestore();
    [...Object.keys(names), 'StateStore'].forEach((n) => { delete g[n]; });
  });

  it('a note or bookmark card in an entry shares a link that opens at its words', () => {
    const names = { COL_BY_KEY, findEntryContext, _bookTitle, _bookmarkWords, NoteStore, BookmarkStore, LETTERS: [{ id: 'the-holy-spirit', num: 5, title: 'The Holy Spirit', blocks: [{ t: 'x' }] }] };
    Object.assign(g, names, { StateStore: { get: () => ({ settings: {} }) }, TRANSLATION_OPTIONS: [{ id: 'bsb', label: 'BSB' }] });
    const note = vi.spyOn(NoteStore, 'get').mockReturnValue(/** @type {any} */ ({ keys: ['bible:john:3:16'], fullText: 'God so loved the', body: '' }));
    g.AnnotationStore = { getByGroup: () => [{ key: 'bible:john:3:16', ann: { start: 4, end: 20, text: 'God so loved the', bible: 'bsb' } }] };
    BookmarkStore._resetForTests({ forceLoaded: true });
    BookmarkStore.replaceAll([{ id: 'r', hlKey: 'letter:the-holy-spirit:4:10-14', label: 'Come', text: 'Come', created: 1, updated: 1 }]);
    expect(cardText({ type: 'note-card', noteGroupId: 'n1' }, 'share')).toContain(passageLinkFor('bible:john:3:16', wordsPicked(4, ['God so loved the'], { ed: 'bsb' })));
    expect(cardText({ type: 'bookmark-card', bookmarkId: 'r' }, 'share')).toContain('&r=10-4-9if8');
    note.mockRestore();
    [...Object.keys(names), 'StateStore', 'AnnotationStore', 'TRANSLATION_OPTIONS'].forEach((n) => { delete g[n]; });
  });

  it('two old bookmarks of one page go out each as itself, not each with what was written on both', () => {
    BookmarkStore._resetForTests({ forceLoaded: true });
    BookmarkStore.replaceAll([{ id: 'a', hlKey: 'letter:the-holy-spirit:4', label: 'My turning point', thought: 'Read with mother', created: 1, updated: 1 }, { id: 'b', hlKey: 'letter:the-holy-spirit:9', label: 'Later', text: 'Come', created: 2, updated: 2 }]);
    const names = { COL_BY_KEY, findEntryContext, _bookTitle, _bookmarkWords, BookmarkStore, LETTERS: [{ id: 'the-holy-spirit', num: 5, title: 'The Holy Spirit', blocks: [{ t: 'x' }] }] };
    Object.assign(g, names, { StateStore: { get: () => ({ settings: {} }) } });
    expect(['a', 'b'].map((id) => cardText({ type: 'bookmark-card', bookmarkId: id }, 'copy'))).toEqual(['My turning point\nRead with mother', '\u201cCome\u201d\nLater'].map((said) => 'The Holy Spirit\n' + said + '\nhttps://www.thevolumesoftruth.com/The_Holy_Spirit'));
    [...Object.keys(names), 'StateStore'].forEach((n) => { delete g[n]; });
  });

  it('Copy as text puts the entry on the clipboard as text and says Copied', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setNav('clipboard', { writeText });
    const m = menu();
    fireEvent.click(m.getByText('Copy as text'));
    await vi.waitFor(() => expect(g.showToast).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith(TEXT);
    expect(g.showToast.mock.calls.at(-1)[0].text).toBe('Copied');
  });

  it('a verse that is a quotation of its own goes out in its own marks alone', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setNav('clipboard', { writeText });
    const entry = { ...ENTRY, blocks: [{ id: 'b1', type: 'verse-block', ref: 'Ephesians 5:31', text: '"For this reason a man shall leave his father and mother."' }] };
    render(<JournalCardMenu entry={entry} onClose={() => {}} onOpen={() => {}} onEdit={() => {}} onTogglePin={() => {}} onDelete={() => {}} />);
    fireEvent.click(screen.getByText('Copy as text'));
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('Morning Reflection\nJuly 12, 2026\n\nEphesians 5:31\n"For this reason a man shall leave his father and mother."'));
  });

  it('Share sends the same text to the share sheet; a cancelled sheet says nothing', async () => {
    const share = vi.fn(() => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })));
    setNav('share', share);
    const m = menu();
    expect(labels(m).indexOf('Share')).toBe(labels(m).indexOf('Copy as text') + 1);
    fireEvent.click(m.getByText('Share'));
    await vi.waitFor(() => expect(share).toHaveBeenCalledWith({ text: TEXT }));
    await Promise.resolve(); await Promise.resolve();
    expect(g.showToast).not.toHaveBeenCalled();
  });

  it('the Android app shares through its own sheet (no navigator.share there)', () => {
    delete /** @type {any} */ (navigator).share;
    g.PlatformBridge = { isAndroid: true, shareText: vi.fn(() => true) };
    fireEvent.click(menu().getByText('Share'));
    expect(g.PlatformBridge.shareText).toHaveBeenCalledWith(TEXT);
  });

  it('the question before an entry is deleted counts one mark as one ("1 bookmark in it are deleted too")', () => {
    g.JournalStore = JournalStore;
    for (const [holds, says] of [['1 bookmark', '1 bookmark in it is deleted too.'], ['2 notes', '2 notes in it are deleted too.'], ['1 note and 1 link', '1 note and 1 link in it are deleted too.'], [null, 'Step 1 of 3.']]) {
      vi.spyOn(JournalStore, 'associatedDataSummary').mockReturnValue(holds);
      fireEvent.click(menu().getByText('Delete entry'));
      expect(document.querySelector('.jrn-tripledel-question').textContent).toContain(says);
      cleanup(); modalRegistry._reset(); vi.mocked(JournalStore.associatedDataSummary).mockRestore();
    }
    delete g.JournalStore;
  });

  it('no Share row where there is no share sheet; Copy as text stays, after Edit', () => {
    delete /** @type {any} */ (navigator).share;
    const m = menu();
    expect(m.queryByText('Share')).toBeNull();
    const l = labels(m);
    expect(l.indexOf('Copy as text')).toBe(l.indexOf('Edit') + 1);
  });

  it('an entry with photos can go out with them, the files at hand when the row is tapped', async () => {
    const blob = new Blob(['x'], { type: 'image/jpeg' });
    g.JournalMediaStore = { get: vi.fn((id) => Promise.resolve(id === 'm1' ? { id, blob } : null)) };
    const share = vi.fn(() => Promise.resolve());
    setNav('share', share);
    setNav('canShare', (d) => d.files.length === 1);
    const entry = { ...ENTRY, blocks: [...ENTRY.blocks, { id: 'b2', type: 'image', mediaId: 'm1' }, { id: 'b3', type: 'image', mediaId: 'lost' }] };
    render(<JournalCardMenu entry={entry} onClose={() => {}} onOpen={() => {}} onEdit={() => {}} onTogglePin={() => {}} onDelete={() => {}} />);
    fireEvent.click(await screen.findByText('Share with the photo'));
    const sent = /** @type {any} */ (share.mock.calls)[0][0];
    expect(sent.text).toContain('Read John 3:16 today.');
    expect(sent.files.map((f) => [f.name, f.type])).toEqual([['photo-1.jpg', 'image/jpeg']]);
    delete g.JournalMediaStore; delete /** @type {any} */ (navigator).canShare;
  });

  it('an iPhone that prints nothing from the Home Screen (iOS 27) is said to; one that does print is not', () => {
    vi.useFakeTimers();
    const was = window.print, title = document.title;
    const press = () => {
      render(<JournalCardMenu entry={ENTRY} hideOpen onClose={() => {}} onOpen={() => {}} onEdit={() => {}} onTogglePin={() => {}} onDelete={() => {}} />);
      fireEvent.click(screen.getByText('Print or save as PDF'));
      vi.advanceTimersByTime(3000);
      cleanup();
    };
    setNav('standalone', true);
    try {
      window.print = () => { window.dispatchEvent(new Event('beforeprint')); window.dispatchEvent(new Event('afterprint')); };
      press();
      expect(g.showToast).not.toHaveBeenCalled();
      window.print = () => {};
      press();
      expect(g.showToast.mock.calls.map((c) => c[0].text)).toEqual(['Couldn’t print here. Share it, and print it from there.']);
      expect(document.title).toBe(title);
    } finally { window.print = was; delete /** @type {any} */ (navigator).standalone; vi.useRealTimers(); }
  });

  it('the entry on the screen can be printed, under its own name; from the list, and in the Android app, there is no such row', () => {
    vi.useFakeTimers();
    const was = window.print, title = document.title;
    let named = '';
    window.print = () => { named = document.title; window.dispatchEvent(new Event('afterprint')); };
    try {
      expect(menu().queryByText('Print or save as PDF')).toBeNull();
      cleanup();
      const open = () => render(<JournalCardMenu entry={ENTRY} hideOpen onClose={() => {}} onOpen={() => {}} onEdit={() => {}} onTogglePin={() => {}} onDelete={() => {}} />);
      open();
      fireEvent.click(screen.getByText('Print or save as PDF'));
      vi.advanceTimersByTime(200);
      expect(named).toBe('Morning Reflection');
      expect(document.title).toBe(title);
      vi.advanceTimersByTime(3000);
      expect(g.showToast).not.toHaveBeenCalled();
      cleanup();
      g.PlatformBridge = { isAndroid: true, shareText: () => true };
      open();
      expect(screen.queryByText('Print or save as PDF')).toBeNull();
    } finally { window.print = was; vi.useRealTimers(); }
  });
});
