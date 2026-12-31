/* A Continue on a page of one book, one study or one shelf of Answers: the page it opens says which on its way back. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openHistoryEntry } from './open-history-entry.js';
import { ANSWERS_GROUP_SHORT } from './answers-site.js';

const g = /** @type {any} */ (globalThis);
/** What the page opened from `at` calls the way back. */
const wayBack = (/** @type {any} */ at) => {
  const navigateToLink = vi.fn();
  openHistoryEntry(/** @type {any} */ ({
    ...at, navigateToLink, setSurpriseAnchor: vi.fn(), setGenreId: vi.fn(), setActiveReadKey: vi.fn(),
    setLastReadForVol: vi.fn(), setLastReadChapters: vi.fn(), getStudyById: () => null, studyReadKey: (/** @type {string} */ s) => s,
  }), { type: 'chapter', bookId: 'john', chapterNum: 3 });
  return navigateToLink.mock.calls[0][1].sourceLetterTitle;
};

afterEach(() => { delete g.BOOKS; delete g.OT_BOOK_IDS; });

describe('the way back from a Continue', () => {
  // 2026-12-31: the top bar's Continue on Genesis's page: the letter's arrow said "Back to Book".
  it('names the page it was pressed on, whichever book or shelf that was', () => {
    g.BOOKS = { genesis: { id: 'genesis', title: 'Genesis' } };
    g.OT_BOOK_IDS = new Set(['genesis']);
    expect(wayBack({ screen: 'bible-idx', bookId: 'genesis' })).toBe('Genesis');
    expect(wayBack({ screen: 'answers-group', letterId: '3' })).toBe(ANSWERS_GROUP_SHORT[3]);
    expect(wayBack({ screen: 'scriptures-home', bookId: 'genesis' })).toBe('The Bible');
  });
});
