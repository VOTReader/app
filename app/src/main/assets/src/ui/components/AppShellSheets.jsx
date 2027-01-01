/* The sheets and popovers for marks, links, notes, notebooks and bookmarks, always mounted here so they stand above
   every screen. Like
   AppShellOverlays it takes all it needs as props. */

import { _bookmarkSourceEndpoint, _bookmarkSourceLabel } from '../../utils/bookmark-source.js';
import { WhatsNewSheet } from './WhatsNewSheet.jsx';
import { VersePickerScreen } from '../sheets/VersePickerScreen.jsx';
import { LetterExcerptPickerScreen } from '../sheets/LetterExcerptPickerScreen.jsx';
import { removeBookmarkWithUndo } from '../../utils/annotation-undo.js';

export function AppShellSheets({
  // Selection toolbar handlers
  openLinkPicker, openNoteSheet, closeNoteSheet,
  // Annotation action chip
  annChip, setAnnChip,
  // Link sidebar
  linkSidebarKey, closeLinkSidebar, navigateToLink,
  // Link picker + refinement screens
  linkPickerSource, closeLinkPicker, linkPickerMode, linkPickerOnPickRef,
  linkRefineRequest, setLinkRefineRequest,
  lastLinkCreated, setLastLinkCreated,
  // Note sheet + notebook picker + multi-note popover
  noteSheetTarget, setNoteSheetTarget,
  notebookPickerTarget, setNotebookPickerTarget,
  multiNotePayload, setMultiNotePayload,
  // Bookmark popover + create sheet
  bookmarkPopoverPayload, setBookmarkPopoverPayload,
  bookmarkCreatePending, setBookmarkCreatePending,
}) {
  // Back and Escape for the sheets App opens by its state. SelectionToolbar registers itself.
  useModalRegistry({
    id: 'annotation-action-chip',
    dismiss: () => setAnnChip(null),
    active: !!annChip,
  });
  useModalRegistry({
    id: 'link-sidebar',
    dismiss: closeLinkSidebar,
    active: !!linkSidebarKey,
  });
  useModalRegistry({
    id: 'verse-picker-screen',
    // null: cancelled
    dismiss: () => setLinkRefineRequest(null),
    active: !!(linkRefineRequest && linkRefineRequest.kind === 'verse' && linkPickerSource),
  });
  useModalRegistry({
    id: 'letter-excerpt-picker',
    dismiss: () => setLinkRefineRequest(null),
    active: !!(linkRefineRequest && linkRefineRequest.kind === 'excerpt' && linkPickerSource),
  });
  // NoteSheet and NotebookPickerSheet register themselves: closing them may have to ask first.
  useModalRegistry({
    id: 'multi-note-popover',
    dismiss: () => setMultiNotePayload(null),
    active: !!multiNotePayload,
  });
  useModalRegistry({
    id: 'bookmark-popover',
    dismiss: () => setBookmarkPopoverPayload(null),
    active: !!bookmarkPopoverPayload,
  });
  useModalRegistry({
    id: 'bookmark-create-sheet',
    dismiss: () => setBookmarkCreatePending(null),
    active: !!bookmarkCreatePending,
  });

  // A crash closes every open sheet and brings the boundary back, so the toolbar returns. Three within ten seconds
  // leave it down, or a sheet that throws at every render would loop.
  const [sheetsEpoch, setSheetsEpoch] = React.useState(0);
  const sheetCrashesRef = React.useRef(/** @type {number[]} */ ([]));
  const recoverSheets = function() {
    const now = Date.now();
    const recent = sheetCrashesRef.current.filter(function(t) { return now - t < 10000; });
    recent.push(now);
    sheetCrashesRef.current = recent;
    if (recent.length >= 3) return;
    setAnnChip(null);
    if (linkSidebarKey) closeLinkSidebar();
    if (linkPickerSource) closeLinkPicker();
    setLinkRefineRequest(null);
    setNoteSheetTarget(null);
    setNotebookPickerTarget(null);
    setMultiNotePayload(null);
    setBookmarkPopoverPayload(null);
    setBookmarkCreatePending(null);
    setSheetsEpoch(function(n) { return n + 1; });
  };

  const refine = linkRefineRequest ? linkRefineRequest.kind : null;
  const RefinePicker = refine === 'verse' ? VersePickerScreen : refine === 'excerpt' ? LetterExcerptPickerScreen : null;

  return (
    // A crash in any sheet ends here, not at the root, and says so with a toast.
    <ErrorBoundary fallback={null} resetKey={sheetsEpoch} onCatch={function() {
      try { recoverSheets(); } catch (_e) { /* recovery must never throw inside a boundary */ }
      try {
        if (typeof showToast === 'function') {
          showToast({
            id: 'vot-toast-sheet-crash',
            className: 'vot-toast',
            // Not 'your data is safe': a note being typed lives in the sheet's state and closes with it (sweep mw12).
            text: 'Something went wrong and that panel closed. What you saved is safe.',
            durationMs: 4500,
            ariaLive: 'assertive',
          });
        }
      } catch (_e) { /* the ack itself must never throw */ }
    }}>
    <>
      {/* up1: "Updated · What's new" and Settings' What's new row open it by a window event */}
      <WhatsNewSheet onNavigate={(to) => navigateToLink(to, { silent: true })} />
      <SelectionToolbar
        onLinkRequest={openLinkPicker}
        onNoteRequest={openNoteSheet}
        onNavigate={navigateToLink}
      />
      {annChip && (
        <AnnotationActionChip
          chip={annChip}
          onClose={() => setAnnChip(null)}
          onNoteRequest={openNoteSheet}
        />
      )}
      {linkSidebarKey && (
        <LinkSidebar
          hlKey={linkSidebarKey}
          onClose={closeLinkSidebar}
          // The passage the links hang off, so the way back reads "Back to John 3:16".
          onNavigate={(endpoint, meta) => navigateToLink(endpoint, meta || {
            sourceLetterTitle: _bookmarkSourceLabel(linkSidebarKey), lit: true,
          })}
        />
      )}
      {linkPickerSource && (
        <LinkPicker
          covered={!!linkRefineRequest}
          sourceKey={linkPickerSource.key} sourceLabel={linkPickerSource.label}
          sourceStart={linkPickerSource.start} sourceEnd={linkPickerSource.end}
          sourceText={linkPickerSource.text}
          onClose={closeLinkPicker}
          onRequestRefine={setLinkRefineRequest}
          lastCreatedLink={lastLinkCreated} onLinkCreated={setLastLinkCreated}
          mode={linkPickerMode}
          onPickTarget={linkPickerMode ? (target, item) => {
            // Card mode ends here, without choosing words; excerpt mode comes back from the pickers.
            if (linkPickerOnPickRef.current) linkPickerOnPickRef.current(target, item);
            closeLinkPicker();
          } : null}
        />
      )}
      {RefinePicker && linkPickerSource && (
        <RefinePicker
          refineRequest={linkRefineRequest}
          sourceKey={linkPickerSource.key} sourceLabel={linkPickerSource.label}
          sourceStart={linkPickerSource.start} sourceEnd={linkPickerSource.end}
          sourceText={linkPickerSource.text}
          returnTargetInsteadOfLink={!!linkPickerMode}
          // Link mode: the new link, or null for Back. Picker mode: the target goes to onPick.
          onClose={(result) => {
            if (linkPickerMode) {
              if (result && linkPickerOnPickRef.current) linkPickerOnPickRef.current(result);
              if (result) { closeLinkPicker(); } else { setLinkRefineRequest(null); }
              return;
            }
            setLinkRefineRequest(null);
            if (result) setLastLinkCreated(result);
          }}
        />
      )}
      {noteSheetTarget && (
        <NoteSheet
          // A new key for another note or for editing, as the sheet reads startInEditMode only when it mounts.
          key={noteSheetTarget.groupId + ':' + (noteSheetTarget.startInEditMode ? 'edit' : 'read')}
          groupId={noteSheetTarget.groupId}
          startInEditMode={noteSheetTarget.startInEditMode}
          freshGroup={noteSheetTarget.freshGroup}
          onClose={closeNoteSheet}
          onOpenNotebookPicker={(gid) => setNotebookPickerTarget(gid)}
          onNavigate={navigateToLink}
        />
      )}
      {notebookPickerTarget && (
        <NotebookPickerSheet
          groupId={notebookPickerTarget}
          quiet={!!noteSheetTarget}
          onClose={() => setNotebookPickerTarget(null)}
        />
      )}
      {multiNotePayload && (
        <MultiNotePopover
          payload={multiNotePayload}
          onClose={() => setMultiNotePayload(null)}
          onPick={(gid) => { setMultiNotePayload(null); setNoteSheetTarget({ groupId: gid, startInEditMode: false }); }}
        />
      )}
      {bookmarkPopoverPayload && (
        <BookmarkPopover
          id={bookmarkPopoverPayload}
          onClose={() => setBookmarkPopoverPayload(null)}
        />
      )}
      {/* BookmarkCreateSheet — a bookmark's name, from Edit (window.__bookmarkEdit). Saving commits to
          BookmarkStore. */}
      {bookmarkCreatePending && (
        <BookmarkCreateSheet
          pending={bookmarkCreatePending}
          onCancel={() => setBookmarkCreatePending(null)}
          onConfirm={(bkm) => {
            BookmarkStore.update(bkm.editId, { label: bkm.label });
            setBookmarkCreatePending(null);
          }}
          onDelete={(editId) => {
            if (editId) removeBookmarkWithUndo(editId);
            setBookmarkCreatePending(null);
          }}
        />
      )}
    </>
    </ErrorBoundary>
  );
}
