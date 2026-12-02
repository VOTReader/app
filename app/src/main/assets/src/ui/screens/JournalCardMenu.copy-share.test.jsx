/* lw-data-3 (feature list #6, the small half): an entry's menu gets Copy as text and Share. Text only: the title,
   the date, the body, the passages it cites (JournalHelpers.entryAsText, pinned in journal-helpers.test.js). Share
   shows only where a share sheet exists (canShareText). Seeded entry only. */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { JournalCardMenu } from './JournalHubScreen.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { modalRegistry } from '../../hooks/use-modal-registry.js';
/** @type {any} */ (globalThis).ReactDOM = ReactDOM;

const g = /** @type {any} */ (globalThis);
const ENTRY = {
  id: 'e1', title: 'Morning Reflection', pinned: false, mood: null, tags: [], notebookIds: [],
  created: new Date(2026, 6, 12, 9).getTime(), updated: new Date(2026, 6, 12, 9).getTime(),
  blocks: [{ id: 'b1', type: 'p', text: 'Read {{ref:John 3:16}} today.' }],
};
const TEXT = 'Morning Reflection\nJuly 12, 2026\n\nRead John 3:16 today.\n\nReference: John 3:16';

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
  it('Copy as text puts the entry on the clipboard as text and says Copied', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setNav('clipboard', { writeText });
    const m = menu();
    fireEvent.click(m.getByText('Copy as text'));
    await vi.waitFor(() => expect(g.showToast).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith(TEXT);
    expect(g.showToast.mock.calls.at(-1)[0].text).toBe('Copied');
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

  it('no Share row where there is no share sheet; Copy as text stays, after Edit', () => {
    delete /** @type {any} */ (navigator).share;
    const m = menu();
    expect(m.queryByText('Share')).toBeNull();
    const l = labels(m);
    expect(l.indexOf('Copy as text')).toBe(l.indexOf('Edit') + 1);
  });
});
