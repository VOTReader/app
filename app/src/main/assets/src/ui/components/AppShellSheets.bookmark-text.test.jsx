// @ts-nocheck
/* W48: a bookmark keeps the words it was made on (`text`), so applyDOMBookmarks can follow them after an edit: a
   rename writes the name and nothing else. Real AppShellSheets; every sheet but the bookmark one is a stub. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { AppShellSheets } from './AppShellSheets.jsx';
import { ErrorBoundary } from '../../components/ErrorBoundary.jsx';

const G = /** @type {any} */ (globalThis);
G.ErrorBoundary = ErrorBoundary;
G.useModalRegistry = () => {};
G.SelectionToolbar = () => null;
G.AnnotationActionChip = () => null;
G.LinkSidebar = () => null;
G.LinkPicker = () => null;
G.VersePickerScreen = () => null;
G.LetterExcerptPickerScreen = () => null;
G.NotebookPickerSheet = () => null;
G.MultiNotePopover = () => null;
G.BookmarkPopover = () => null;
G.NoteSheet = () => null;
/** Saves what the real sheet would send for this pending bookmark. */
G.BookmarkCreateSheet = ({ pending, onConfirm }) => (
  <button onClick={() => onConfirm({ editId: pending.editId, label: 'L', thought: pending.currentThought })}>save</button>
);

afterEach(() => { cleanup(); delete G.BookmarkStore; });

let api;
function Harness() {
  const [bookmarkCreatePending, setBookmarkCreatePending] = React.useState(null);
  api = { setBookmarkCreatePending };
  const noop = () => {};
  return (
    <AppShellSheets
      openLinkPicker={noop} openNoteSheet={noop} closeNoteSheet={noop}
      annChip={null} setAnnChip={noop}
      linkSidebarKey={null} closeLinkSidebar={noop} navigateToLink={noop}
      linkPickerSource={null} closeLinkPicker={noop} linkPickerMode={null} linkPickerOnPickRef={{ current: null }}
      linkRefineRequest={null} setLinkRefineRequest={noop}
      lastLinkCreated={null} setLastLinkCreated={noop}
      noteSheetTarget={null} setNoteSheetTarget={noop}
      notebookPickerTarget={null} setNotebookPickerTarget={noop}
      multiNotePayload={null} setMultiNotePayload={noop}
      bookmarkPopoverPayload={null} setBookmarkPopoverPayload={noop}
      bookmarkCreatePending={bookmarkCreatePending} setBookmarkCreatePending={setBookmarkCreatePending}
    />
  );
}

describe('AppShellSheets renames a bookmark (W48)', () => {
  it('writes the name and the old thought, and leaves the words it was made on alone', () => {
    G.BookmarkStore = { update: vi.fn() };
    render(<Harness />);
    act(() => { api.setBookmarkCreatePending({ editId: 'b1', hlKey: 'bible:psalms:23:1:4-15', currentLabel: 'Mine', currentThought: 'T' }); });
    fireEvent.click(screen.getByText('save'));
    expect(G.BookmarkStore.update).toHaveBeenCalledWith('b1', { label: 'L', thought: 'T' });
    expect(screen.queryByText('save')).toBeNull();
  });
});
