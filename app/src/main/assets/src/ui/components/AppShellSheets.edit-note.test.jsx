/* "Edit note" in the list of notes, on a note kept without words ("Write your note (optional)"), and then Cancel: the
   note was gone, out of its notebook too, with no question and no Undo. NoteSheet took every note without words that
   opens in its editor for one just made and never saved, which Cancel takes back. Only the opener knows: the tap that
   made the note says so (freshGroup), the list does not (screen-routes.jsx, onEditNote). Real AppShellSheets and
   NoteSheet; the other sheets are stubs (free globals, as in AppShellSheets.crash-reset.test.jsx). */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { AppShellSheets } from './AppShellSheets.jsx';
import { NoteSheet } from '../sheets/NoteSheet.jsx';
import { ErrorBoundary } from '../../components/ErrorBoundary.jsx';

const G = /** @type {any} */ (globalThis);
for (const name of ['SelectionToolbar', 'AnnotationActionChip', 'LinkSidebar', 'LinkPicker', 'VersePickerScreen', 'LetterExcerptPickerScreen',
  'NotebookPickerSheet', 'MultiNotePopover', 'BookmarkCreateSheet', 'BookmarkPopover']) G[name] = () => null;
Object.assign(G, { ErrorBoundary, NoteSheet, HL_COLORS: ['yellow', 'green'], relativeDate: () => 'today' });

const store = (/** @type {any} */ more) => ({ subscribe: () => () => {}, getVersion: () => 1, ...more });
let onClose = vi.fn();
/** The sheet for a note without words, opened as App opens it. @param {any} target */
const open = (target) => render(
  <AppShellSheets noteSheetTarget={target} setNoteSheetTarget={() => {}} closeNoteSheet={onClose} openNoteSheet={() => {}} openLinkPicker={() => {}}
    annChip={null} setAnnChip={() => {}} linkSidebarKey={null} closeLinkSidebar={() => {}} navigateToLink={() => {}}
    linkPickerSource={null} closeLinkPicker={() => {}} linkPickerMode={null} linkPickerOnPickRef={{ current: null }}
    linkRefineRequest={null} setLinkRefineRequest={() => {}} lastLinkCreated={null} setLastLinkCreated={() => {}}
    notebookPickerTarget={null} setNotebookPickerTarget={() => {}} multiNotePayload={null} setMultiNotePayload={() => {}}
    bookmarkPopoverPayload={null} setBookmarkPopoverPayload={() => {}} bookmarkCreatePending={null} setBookmarkCreatePending={() => {}} />);

beforeEach(() => {
  onClose = vi.fn();
  G.NoteStore = store({ get: () => ({ groupId: 'g1', color: 'green', body: '', fullText: 'in the beginning', keys: ['k'], notebookIds: ['nb'], created: 1, updated: 2 }), update: vi.fn(), remove: vi.fn() });
  G.AnnotationStore = store({ getByGroup: () => [{ key: 'k', ann: { id: 'g1', groupId: 'g1', kind: 'highlight', color: 'green', text: 'in the beginning' } }], removeGroup: vi.fn(), recolorGroup: vi.fn(), convertGroup: vi.fn() });
  G.NotebookStore = { get: () => ({ id: 'nb', name: 'Prayer' }) };
  G.NoteDefaultStore = { set: vi.fn(), get: () => ({ style: 'highlight', color: 'blank' }) };
});
afterEach(() => { cleanup(); localStorage.clear(); G.modalRegistry._reset(); });

const editor = () => document.querySelector('.note-sheet-textarea');
/** @type {[string, () => void][]} */
const WAYS = [
  ['Cancel', () => fireEvent.click(/** @type {Element} */ (document.querySelector('.note-sheet-secondary')))],
  ['a tap beside the sheet', () => fireEvent.click(/** @type {Element} */ (document.querySelector('.note-sheet-overlay')))],
  ['Escape or Back', () => act(() => { G.modalRegistry.peek().dismiss(); })],
];

describe('a note without words, opened in its editor', () => {
  it.each(WAYS)('from the list ("Edit note"), then %s: the note stays', (_way, leave) => {
    open({ groupId: 'g1', startInEditMode: true });
    expect(editor()).toBeTruthy();
    leave();
    expect(G.NoteStore.remove).not.toHaveBeenCalled();
    expect(G.AnnotationStore.removeGroup).not.toHaveBeenCalled();
    expect(!editor() || onClose.mock.calls.length === 1).toBe(true);   // back to reading it, or out of the sheet
  });

  it.each(WAYS)('just made on a highlight, then %s: it goes, the highlight stays', (_way, leave) => {
    open({ groupId: 'g1', startInEditMode: true, freshGroup: false });
    leave();
    expect(G.NoteStore.remove).toHaveBeenCalledWith('g1');
    expect(G.AnnotationStore.removeGroup).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
