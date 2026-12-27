/* ═══════════════════════════════════════════════════════════════════════
   ChapterBookmarkBtn — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { useStoreVersionByName } from '../../hooks/use-store-version.js';
import { showUndoToast } from '../../utils/toast.js';
import { page as twinPage } from '../../utils/twin-letters.js';

/* A bookmark is the whole page (Corbin 2026-12-26: "Bookmarks should be just a letter or a chapter, not a portion of
   either"). One tap saves it under its title; a toast says where it went, with Undo. The lit ribbon opens the
   bookmark's menu. A page an earlier version marked by a line or a paragraph is lit too (BookmarkStore.ofPage), and a letter
   marked in its other copy (utils/twin-letters.js). */
/**
 * Whether the page is bookmarked, and what a press does: adds the bookmark, or opens its menu.
 * @param {{ hlKey: string, label: string } | null} chapterBookmark
 * @returns {{ isBookmarked: boolean, press: () => void } | null}
 */
export function useChapterBookmark(chapterBookmark) {
  // Subscribe to BookmarkStore mutations. Guard with typeof check —
  // BookmarkStore is a cross-bundle global that may not be defined yet
  // in some bundle init orderings (defensive carryover from the legacy
  // pattern; the subscription is a no-op if Store is undefined).
  useStoreVersionByName('BookmarkStore');
  const hlKey = chapterBookmark && chapterBookmark.hlKey;
  if (!hlKey || typeof BookmarkStore === 'undefined') return null;
  const twin = twinPage(hlKey), bkm = BookmarkStore.ofPage(hlKey) || (twin && BookmarkStore.ofPage(twin));

  // The gesture itself; the Safari 7-day gate runs it again once its warning is answered (fix list #1).
  const create = () => {
    const id = (typeof bkmId === 'function') ? bkmId() : ('bkm_' + Date.now());
    BookmarkStore.add({ id, hlKey, label: chapterBookmark.label || 'Bookmark', thought: '', created: Date.now(), updated: Date.now() });
    showUndoToast('vot-toast-bookmark-added', 'Bookmarked. In Yours, under Bookmarks.', () => BookmarkStore.remove(id));
  };
  const press = () => {
    if (bkm) { if (window.__openBookmarkPopover) window.__openBookmarkPopover(bkm.id); return; }
    if (typeof StorageHealth !== 'undefined' && StorageHealth.checkFirstDataCreation(create).shouldBlock) return;
    create();
  };
  return { isBookmarked: !!bkm, press };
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
      onClick={(e) => { e.stopPropagation(); mark.press(); }}
      title={isBookmarked ? "Open bookmark options" : "Bookmark"}
      aria-label={isBookmarked ? "Open bookmark options" : "Bookmark"}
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
