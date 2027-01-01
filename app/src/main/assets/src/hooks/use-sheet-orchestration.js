/* Which note, chip, notebook picker or bookmark sheet is open; the window bridges that open them (__openNote,
   __showAnnChip, __showMultiNote, __openBookmarkPopover, __bookmarkEdit); and closing them when the page changes. In
   bundle-b. The link picker and the links' sidebar are use-link-picker-orchestration.js, spread into the answer here.
   Nothing is stored. */

import { useLinkPickerOrchestration } from './use-link-picker-orchestration.js';
import { BookmarkStore } from '../stores/bookmark-store.js';

/** The box being written in keeps its caret: what this returns puts it back. @returns {() => void} */
function caretKeeper() {
  const box = /** @type {HTMLTextAreaElement | null} */ (document.activeElement);
  if (!box || !/^(TEXTAREA|INPUT)$/.test(box.tagName)) return () => {};
  const { selectionStart: from, selectionEnd: to } = box;   // null in a box that has none (a date, a slider)
  return () => { if (from != null) box.setSelectionRange(from, to); };
}

/**
 * See the header. App() takes every slot and its setter.
 * @param {{
 * screen: string,
 * letterId: string | null,
 * bookId: string | null,
 * chapterNum: number | null,
 * studyId: string | null,
 * studyChapterId: string | null,
 * }} args
 * @returns {any}
 */
export function useSheetOrchestration({
  screen, letterId, bookId, chapterNum, studyId, studyChapterId,
}) {
  // ── State slots ────────────────────────────────────────────────────────
  const [annChip, setAnnChip] = React.useState(null);                  // { x, y, hlKey, groupId } or null
  // Link-picker / link-sidebar sub-domain — extracted to its own cohesive
  // hook (see use-link-picker-orchestration.js); spread into the return below
  // so App()'s destructure is unchanged.
  const linkPicker = useLinkPickerOrchestration();
  const [noteSheetTarget, setNoteSheetTarget] = React.useState(null);  // { groupId, startInEditMode, freshGroup } or null
  const [notebookPickerTarget, setNotebookPickerTarget] = React.useState(null); // groupId or null
  const [multiNotePayload, setMultiNotePayload] = React.useState(null); // { groupIds, x, y } or null
  const [bookmarkPopoverPayload, setBookmarkPopoverPayload] = React.useState(null); // the bookmark's id or null
  const [bookmarkCreatePending, setBookmarkCreatePending] = React.useState(null);   // { editId, hlKey, sourceLabel, currentLabel, … } or null

  // ── Opening and closing ──
  // freshGroup: true ONLY when the caller made the mark for this note. Then throwing the unsaved note away takes the
  // mark too; a mark that was there before stays.
  const openNoteSheet = React.useCallback((groupId, startInEditMode, freshGroup) => {
    setNoteSheetTarget({ groupId, startInEditMode: !!startInEditMode, freshGroup: !!freshGroup });
    setAnnChip(null);
  }, []);
  const closeNoteSheet = React.useCallback(() => setNoteSheetTarget(null), []);
  // What floats over the page: put away as another opens (below).
  const closeSheets = React.useCallback(() => {
    setNoteSheetTarget(null);
    setAnnChip(null);
    setMultiNotePayload(null);
    setBookmarkPopoverPayload(null);
  }, []);

  // ── Window bridges ──
  React.useEffect(() => { window.__openNote = openNoteSheet; return () => { delete window.__openNote; }; }, [openNoteSheet]);
  React.useEffect(() => { window.__showAnnChip = (x, y, hlKey, groupId) => setAnnChip({ x, y, hlKey, groupId }); return () => { delete window.__showAnnChip; }; }, []);
  React.useEffect(() => { window.__showMultiNote = (groupIds, x, y) => setMultiNotePayload({ groupIds, x, y }); return () => { delete window.__showMultiNote; }; }, []);
  React.useEffect(() => { window.__openBookmarkPopover = (id) => setBookmarkPopoverPayload(id); return () => { delete window.__openBookmarkPopover; }; }, []);
  // Bridge for the bookmark menu's Edit to open BookmarkCreateSheet. Looks up
  // the bookmark and builds the `pending` shape with editId + currentLabel
  // populated so the sheet renders preloaded.
  React.useEffect(() => {
    window.__bookmarkEdit = (bkmId) => {
      if (!bkmId) return;
      const bkm = BookmarkStore.get(bkmId);
      if (!bkm) return;
      // Source label reuses the BookmarksScreen helper for consistency.
      const sourceLabel = (typeof _bookmarkSourceLabel === 'function')
        ? _bookmarkSourceLabel(bkm.hlKey)
        : '';
      setBookmarkCreatePending({
        editId: bkm.id,
        hlKey: bkm.hlKey,
        sourceLabel: sourceLabel,
        currentLabel: bkm.label || ''
      });
    };
    return () => { delete window.__bookmarkEdit; };
  }, []);

  // ── Another page: close what floats over it ──
  // Else the toolbar would stand there with words of the page before, and a note over one it does not belong to.
  React.useEffect(() => {
    // A page that opens ready to write has its caret by now, and clearing the chosen words takes it: in Safari nothing
    // could then be deleted.
    const keepCaret = caretKeeper();
    if (typeof window.__hideSelectionToolbar === 'function') window.__hideSelectionToolbar();
    keepCaret();
    closeSheets();
  }, [closeSheets, screen, letterId, bookId, chapterNum, studyId, studyChapterId]);

  // And as a link is followed (navigateToLink), which may lead to a place on this page.
  const closeForLink = () => { linkPicker.closeLinkSidebar(); closeSheets(); };

  // ── Return ─────────────────────────────────────────────────────────────
  return {
    annChip, setAnnChip, closeForLink,
    ...linkPicker, // linkSidebarKey/openLinkSidebar/linkPickerSource/openLinkPicker/… (use-link-picker-orchestration.js)
    noteSheetTarget, setNoteSheetTarget, openNoteSheet, closeNoteSheet,
    notebookPickerTarget, setNotebookPickerTarget,
    multiNotePayload, setMultiNotePayload,
    bookmarkPopoverPayload, setBookmarkPopoverPayload,
    bookmarkCreatePending, setBookmarkCreatePending,
  };
}
