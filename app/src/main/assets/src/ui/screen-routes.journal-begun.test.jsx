// @ts-nocheck
/* ov3-write: an entry begun from a letter or a chapter ("Write in your journal") goes back to that page; one begun in the
   Journal goes back to the list; one opened to be changed goes back to its page. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildScreenRoutes } from './screen-routes.jsx';
import { navHandoff } from '../utils/nav-handoff.js';

beforeEach(() => { window.navHandoff = navHandoff; globalThis.JournalEditorScreen = () => null; });
afterEach(() => { navHandoff.take('journalNewEntry'); delete window.navHandoff; delete globalThis.JournalEditorScreen; delete window.__journalEditorBack; });

const make = (stack = []) => {
  const p = { screen: 'journal-editor', journalEntryId: 'e1', fromLetterRef: { current: stack }, tapThroughBack: vi.fn(), goJournalViewer: vi.fn(), setScreen: vi.fn(),
    navigateToLink: vi.fn(), beginJournalWith: vi.fn((_c, open) => open('e1')), settings: {}, isRead: () => false, lastReadChapters: {}, readHistory: [] };
  buildScreenRoutes(p);
  return p;
};
const viewer = (id) => ({ destSnapshot: { screen: 'journal-viewer', journalEntryId: id } });

describe('Back from the journal editor', () => {
  it('a new entry begun on a page: back to that page', () => {
    const p = make([viewer('e1')]);
    navHandoff.set('journalNewEntry', 'e1');
    window.__journalEditorBack();
    expect(p.tapThroughBack).toHaveBeenCalledTimes(1);
    expect(p.setScreen).not.toHaveBeenCalled();
  });
  it('a new entry begun in the Journal: to the list, whatever way back lies under it', () => {
    const p = make([viewer('another')]);
    navHandoff.set('journalNewEntry', 'e1');
    window.__journalEditorBack();
    expect(p.setScreen).toHaveBeenCalledWith('journal-home');
    expect(p.tapThroughBack).not.toHaveBeenCalled();
  });
  it('a new entry with nothing in it, after the app was loaded again: where it was begun, not a page that says it is gone', () => {
    localStorage.setItem('vot-journal-new-entry-stats', 'e1');   // begun, and not a word saved yet; the slot in memory is gone
    try {
      const p = make([viewer('e1')]);
      window.__journalEditorBack();
      expect(p.tapThroughBack).toHaveBeenCalledTimes(1);
      const q = make([]);
      window.__journalEditorBack();
      expect(q.setScreen).toHaveBeenCalledWith('journal-home');
      expect(q.goJournalViewer).not.toHaveBeenCalled();
    } finally { localStorage.removeItem('vot-journal-new-entry-stats'); }
  });
  it('an entry opened to be changed: to the entry', () => {
    const p = make([viewer('e1')]);
    window.__journalEditorBack();
    expect(p.goJournalViewer).toHaveBeenCalledWith('e1');
  });
});
