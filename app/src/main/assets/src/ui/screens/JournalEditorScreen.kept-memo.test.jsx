// @ts-nocheck — test constructs partial JournalEntry / block literals
/* lw-data-13 — a voice memo still recording when the page reloaded (an update's lazy-ask reload, a kill) is kept
   as an unlinked record naming its entry (utils/memo-draft.js). The editor of that entry offers it back where
   it was recorded: Add it puts it in the entry, Discard (after a confirm) deletes it. Another entry's take, or
   one an entry already holds, is not offered here. */

import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { JournalEditorScreen } from './JournalEditorScreen.jsx';
import { JournalStore } from '../../stores/journal-store.js';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { createPressDrag } from '../../utils/press-drag.js';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { saveWhenRoom, holdTake, letTakeGo } from '../../utils/memo-draft.js';
import { MEMOS_RECOVERED_EVENT } from '../../utils/native-memo-recovery.js';

vi.mock('../../data/journal-helpers.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalHelpers() { return 'JournalHelpers' in globalThis ? /** @type {any} */ (globalThis).JournalHelpers : real.JournalHelpers; } }; });
vi.mock('../../stores/journal-stats-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStatsStore() { return /** @type {any} */ (globalThis).JournalStatsStore; } }; });
vi.mock('../../stores/journal-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStore() { return 'JournalStore' in globalThis ? /** @type {any} */ (globalThis).JournalStore : real.JournalStore; } }; });
vi.mock('../../utils/storage-health.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get StorageHealth() { return /** @type {any} */ (globalThis).StorageHealth; } }; });

const entry = (id, mediaId) => ({ id, title: 'T', blocks: [{ id: 'b1', type: 'p', text: 'words' }].concat(mediaId ? [{ id: 'b2', type: 'audio', mediaId, duration: 3 }] : []),
  mood: null, tags: [], notebookIds: [], pinned: false, created: 1, updated: 2 });

let rows;
beforeEach(() => {
  cleanup();
  localStorage.clear();
  letTakeGo('m7');
  JournalStore._resetForTests({ forceLoaded: true });
  globalThis.JournalStore = JournalStore;
  globalThis.JournalHelpers = JournalHelpers;
  globalThis.createPressDrag = createPressDrag;
  rows = [];
  globalThis.JournalMediaStore = {
    compressImage: vi.fn(), put: vi.fn(), delete: vi.fn(() => Promise.resolve()), markLinked: vi.fn(() => Promise.resolve()),
    // the store's own AND: marked and referenced by no entry
    get: vi.fn((id) => Promise.resolve(rows.find((r) => r.id === id) || null)),
    unclaimed: vi.fn((refs) => Promise.resolve(rows.filter((r) => !(refs || []).includes(r.id)))),
  };
  globalThis.showToast = () => {};
  globalThis.StorageHealth = { onWriteFailure: () => {}, onWriteSuccess: () => {} };
  globalThis.ScreenLayout = ({ navChildren, children }) => React.createElement('div', null, navChildren, children);
  globalThis.LibraryNav = () => null;
  globalThis.ConfirmStrip = ConfirmStrip;
  globalThis.JournalImageBlock = () => null;
  globalThis.JournalAudioBlock = () => null;
  globalThis.JournalBlockView = () => null;
  globalThis.JournalInsertSheet = () => null;
  globalThis.JournalRecordingSheet = () => null;
});

// The last exit save is still being written when the tests are done. In the hook's fast mode the stand-ins above are gone
// by then, and the late write threw into a run whose tests had all passed: the hook ran the whole suite again.
// The exit save links its recordings after the last test: the file waits for each link too, or its answer comes to a page that is gone.
const linkMedia = JournalStore.linkMediaWhenSaved, links = /** @type {Promise<any>[]} */ ([]);
JournalStore.linkMediaWhenSaved = (/** @type {any[]} */ ...a) => { const p = linkMedia.apply(JournalStore, a); links.push(p); return p; };
afterAll(async () => { cleanup(); await JournalStore.whenSaved(); await Promise.allSettled(links); JournalStore.linkMediaWhenSaved = linkMedia; });

const flush = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });
/** The journal on the disk was asked (a tap on Add it or Delete), and what came of it: `then`. */
const asked = (/** @type {() => void} */ then) => act(async () => { await waitFor(then, { timeout: 5000 }); await new Promise((r) => setTimeout(r, 30)); });

describe('lw-data-13 — the editor offers back a take kept while it recorded', () => {
  it('offers it in its own entry, with its length; Add it puts it in the entry', async () => {
    JournalStore.replaceAll({ list: [entry('j1')] });
    rows = [{ id: 'm7', type: 'audio', duration: 4, created: 5, unlinked: true, draftFor: 'j1' }];
    render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
    await flush();
    expect(screen.getByText('The voice note you were recording is still here (0:04).')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add it' }));
    await asked(() => expect(globalThis.JournalMediaStore.get).toHaveBeenCalled());
    expect(screen.queryByText(/was kept/)).toBeNull();
    cleanup();                                                 // the exit save
    const audio = JournalStore.get('j1').blocks.filter((b) => b.type === 'audio');
    expect(audio.map((b) => b.mediaId)).toEqual(['m7']);
    expect(audio[0].duration).toBe(4);
  });

  it('Delete asks first, then deletes the audio', async () => {
    JournalStore.replaceAll({ list: [entry('j1')] });
    rows = [{ id: 'm7', type: 'audio', duration: 4, created: 5, unlinked: true, draftFor: 'j1' }];
    render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Yes, delete'));
    await waitFor(() => expect(globalThis.JournalMediaStore.delete).toHaveBeenCalledWith('m7'));
    expect(screen.queryByText(/was kept/)).toBeNull();
  });

  /* review of batch 50: the finished note waits for room, and only its first second stands in the store. */
  it('a take waiting for room is offered once it is saved, whole', async () => {
    JournalStore.replaceAll({ list: [entry('j1')] });
    rows = [{ id: 'm7', type: 'audio', duration: 1, created: 5, unlinked: true, draftFor: 'j1' }];
    let room = false;
    globalThis.JournalMediaStore.put = vi.fn((rec) => { if (!room) return Promise.reject(new Error('full')); rows = [rec]; return Promise.resolve(rec.id); });
    vi.useFakeTimers();
    try {
      saveWhenRoom({ ...rows[0], duration: 8 });
      render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
      await flush();
      expect(screen.queryByText(/still here/)).toBeNull();
      room = true;
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(screen.getByText('The voice note you were recording is still here (0:08).')).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });

  /* review of batch 50: a first note was saved while he recorded a second, and the second's piece was offered too, after he
     had discarded it. Added, it stood there as "This recording is missing". */
  it('a take being recorded is not offered when the list is read again, nor once it is discarded', async () => {
    JournalStore.replaceAll({ list: [entry('j1')] });
    render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
    await flush();
    rows = [{ id: 'first', type: 'audio', duration: 4, created: 5, unlinked: true, draftFor: 'j1' }, { id: 'running', type: 'audio', duration: 1, created: 6, unlinked: true, draftFor: 'j1' }];
    holdTake('running');
    await act(async () => { window.dispatchEvent(new CustomEvent(MEMOS_RECOVERED_EVENT)); });
    await flush();
    expect(screen.getAllByText(/still here/).map((e) => e.textContent)).toEqual(['The voice note you were recording is still here (0:04).']);
  });

  it('Add it, when another window has deleted it since: nothing goes in', async () => {
    JournalStore.replaceAll({ list: [entry('j1')] });
    rows = [{ id: 'm7', type: 'audio', duration: 4, created: 5, unlinked: true, draftFor: 'j1' }];
    render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
    await flush();
    rows = [];
    fireEvent.click(screen.getByRole('button', { name: 'Add it' }));
    await asked(() => expect(globalThis.JournalMediaStore.get).toHaveBeenCalled());
    expect(screen.queryByText(/still here/)).toBeNull();
    cleanup();
    expect(JournalStore.get('j1').blocks.map((b) => b.type)).toEqual(['p']);
  });

  it('Delete, when another window has put it in an entry since: the entry keeps its recording', async () => {
    JournalStore.replaceAll({ list: [entry('j1')] });
    rows = [{ id: 'm7', type: 'audio', duration: 4, created: 5, unlinked: true, draftFor: 'j1' }];
    const disk = vi.spyOn(JournalStore, 'mediaIdsOnDisk').mockResolvedValue(['m7']);
    render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByText('Yes, delete'));
    await asked(() => expect(disk).toHaveBeenCalled());
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled();
    expect(screen.queryByText(/still here/)).toBeNull();
    disk.mockRestore();
  });

  it('another entry\'s take, a take with no entry, and one an entry already holds are not offered here', async () => {
    JournalStore.replaceAll({ list: [entry('j1'), entry('j2', 'm9')] });
    rows = [
      { id: 'm8', type: 'audio', duration: 4, created: 5, unlinked: true, draftFor: 'j2' },
      { id: 'm6', type: 'audio', duration: 4, created: 5, unlinked: true },
      { id: 'm9', type: 'audio', duration: 4, created: 5, unlinked: true, draftFor: 'j1' },
    ];
    render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
    await flush();
    expect(screen.queryByText(/was kept/)).toBeNull();
  });

  /* Refuter round 2: Finish + Save, then a kill before the entry save lands. The entry's
     crash-recovery copy (JRNL-1) holds the audio block; the stored entry does not, and the
     take still carries draftFor. Offering it there invited deleting the audio on screen. */
  it('a take the recovered entry on screen already holds is not offered (no Discard of a block in view)', async () => {
    JournalStore.replaceAll({ list: [entry('j1')] });
    localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts: { j1: {
      title: 'T', mood: null, ts: 999, n: 'x',
      blocks: [{ id: 'b1', type: 'p', text: 'words' }, { id: 'b2', type: 'audio', mediaId: 'm7', duration: 4 }] } } }));
    rows = [{ id: 'm7', type: 'audio', duration: 4, created: 5, unlinked: true, draftFor: 'j1' }];
    render(<JournalEditorScreen entryId="j1" onBack={() => {}} />);
    await flush();
    expect(screen.queryByText(/was kept/)).toBeNull();
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled();
    const link = vi.spyOn(JournalStore, 'linkMediaWhenSaved');
    cleanup();                                                 // the exit save links what the recovered entry holds
    await flush();
    expect(link.mock.calls.flat(2)).toContain('m7');
    link.mockRestore();
  });
});
