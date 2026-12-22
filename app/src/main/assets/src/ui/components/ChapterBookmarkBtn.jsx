/* ═══════════════════════════════════════════════════════════════════════
   ChapterBookmarkBtn — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { useStoreVersionByName } from '../../hooks/use-store-version.js';
import { showUndoToast } from '../../utils/toast.js';
import { placeInView } from './bookmark-place.js';

/* feat-audit 2 (hub ruling 11-28): a bookmark is a place. One tap saves the paragraph in view (bookmark-place.js)
   under the page's own paragraph key, named as the page, its opening words in `text`; a toast says where it went,
   with Undo. No name sheet: that step turned a place into a one-line note and raised the keyboard for one gesture
   (the sheet is the rename sheet now, from Edit). A page holding any bookmark, at its own key or below it (old line
   bookmarks too), lights the ribbon; the tap then opens the popover with them and the place in view, for Move here.
   The top bar never adds a second bookmark to a page that has one. */
/**
 * Whether the page is bookmarked, and what a press does: adds one, or opens the one there.
 * @param {{ hlKey: string, label: string } | null} chapterBookmark
 * @returns {{ isBookmarked: boolean, press: (el: Element | null) => void } | null} press: el is the control pressed; the one there opens beside it
 */
export function useChapterBookmark(chapterBookmark) {
  // Subscribe to BookmarkStore mutations. Guard with typeof check —
  // BookmarkStore is a cross-bundle global that may not be defined yet
  // in some bundle init orderings (defensive carryover from the legacy
  // pattern; the subscription is a no-op if Store is undefined).
  useStoreVersionByName('BookmarkStore');
  const hlKey = chapterBookmark && chapterBookmark.hlKey;
  const existing = (hlKey && typeof BookmarkStore !== 'undefined')
    ? BookmarkStore.getForKeyPrefix(hlKey)
    : [];
  if (!hlKey || typeof BookmarkStore === 'undefined') return null;
  const isBookmarked = existing.length > 0;

  const press = (/** @type {Element | null} */ el) => {
    if (isBookmarked) {
      // The popover near the button: Edit, Delete, and Move here when the paragraph in view is not a bookmark's own.
      const rect = el ? el.getBoundingClientRect() : { left: 0, width: window.innerWidth, bottom: 0 };
      const ids = existing.map(b => b.id);
      const here = placeInView(hlKey) || { key: hlKey, words: '' };
      if (window.__openBookmarkPopover) {
        window.__openBookmarkPopover(ids, rect.left + rect.width / 2, rect.bottom + 4, hlKey, here);
      }
      return;
    }
    if (typeof StorageHealth !== 'undefined' && StorageHealth.checkFirstDataCreation(create).shouldBlock) return;
    create();
  };

  // The gesture itself; the Safari 7-day gate runs it again once its warning is answered (fix list #1).
  const create = () => {
    const here = placeInView(hlKey);
    const now = Date.now();
    const rec = {
      id: (typeof bkmId === 'function') ? bkmId() : ('bkm_' + now),
      hlKey: here ? here.key : hlKey,
      label: chapterBookmark.label || 'Bookmark',
      thought: '',
      created: now,
      updated: now,
      ...(here && here.words ? { text: here.words } : {}),
    };
    BookmarkStore.add(rec);
    showUndoToast('vot-toast-bookmark-added', 'Bookmarked this place. In Library, under Bookmarks.', () => BookmarkStore.remove(rec.id));
  };

  return { isBookmarked, press };
}

/** @param {{ chapterBookmark: { hlKey: string, label: string } | null, room?: boolean }} props
 *    room: on a reading page with nothing to bookmark (the Garden's door) its place is kept, so the icons beside it stand still as the pages turn */
export function ChapterBookmarkBtn({ chapterBookmark, room = false }) {
  const mark = useChapterBookmark(chapterBookmark);
  const isBookmarked = !!mark && mark.isBookmarked;
  if (!mark && !room) return null;
  if (!mark) return <button className="nav-bookmark-btn is-away" disabled aria-hidden="true" tabIndex={-1}>{ribbon()}</button>;
  return (
    <button
      className={"nav-bookmark-btn" + (isBookmarked ? " nav-bookmark-btn-active" : "")}
      onClick={(e) => { e.stopPropagation(); mark.press(e.currentTarget); }}
      title={isBookmarked ? "Open bookmark options" : "Bookmark this place"}
      aria-label={isBookmarked ? "Open bookmark options" : "Bookmark this place"}
    >
      {ribbon()}
    </button>
  );
}

/** The ribbon. Its fill comes and goes with the button's class (app.css), softly: as a page turns, the bar says what the new page has. */
const ribbon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
  </svg>
);
