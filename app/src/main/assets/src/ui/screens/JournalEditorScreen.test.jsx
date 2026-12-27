// @ts-nocheck — test constructs partial JournalEntry / block literals
/* AUDIT-PLAN J1/J2/J4 — JournalEditorScreen data-safety on background-kill.
   ──────────────────────────────────────────────────────────────────────
   The editor auto-saves on a 1.2s debounce and otherwise only flushes on a
   real React unmount. On Android the WebView is OOM-killed while backgrounded
   WITHOUT firing unmount, so the debounced edits — and a freshly-inserted media
   block (whose blob is already durable in IDB) — were silently lost, and the
   orphaned blob was then deleted by the boot sweep. Two fixes are pinned here:

     J2  a pagehide + visibilitychange:hidden listener flushes the LATEST
         title/blocks to JournalStore synchronously (survives the kill).
     J1  inserting a media block persists its entry reference IMMEDIATELY
         (not after the 1.2s debounce), closing the orphan window.

   Integration-style: drives the REAL JournalStore (forceLoaded in-memory cache;
   _save's IDB write is a no-op here and harmless). Only the far-boundary UI
   chrome (ScreenLayout/LibraryNav/sub-blocks/sheets) is stubbed — the recording
   sheet stub exposes onSave so the media-insert path can be exercised. No timers
   are advanced, so any persisted data MUST have come from the synchronous flush
   / immediate-save paths, not the debounce. */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { JournalEditorScreen, restoreJournalDrafts } from './JournalEditorScreen.jsx';
import { clearJournalDraft } from '../../utils/journal-drafts.js';
import { JournalAudioBlock } from './JournalViewerScreen.jsx';
import { JournalStore } from '../../stores/journal-store.js';
import { setRemoteWriteFence, isStoreWriteFenced } from '../../stores/cached-store.js';
import { IDBAdapter } from '../../stores/idb-adapter.js';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { createPressDrag } from '../../utils/press-drag.js';
import { navHandoff } from '../../utils/nav-handoff.js';
import { modalRegistry } from '../../hooks/use-modal-registry.js';
import { holdUpdateReload, updateHolds } from '../../utils/update-hold.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../../data/journal-helpers.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalHelpers() { return 'JournalHelpers' in globalThis ? /** @type {any} */ (globalThis).JournalHelpers : real.JournalHelpers; } }; });
vi.mock('../../stores/journal-stats-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStatsStore() { return 'JournalStatsStore' in globalThis ? /** @type {any} */ (globalThis).JournalStatsStore : real.JournalStatsStore; } }; });
vi.mock('../../stores/journal-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalStore() { return 'JournalStore' in globalThis ? /** @type {any} */ (globalThis).JournalStore : real.JournalStore; } }; });

/** The bar's ⋯, Move or delete parts: a text part shows its × and its handle only then. */
function arrange() {
  fireEvent.click(document.querySelector('button[aria-label="Entry options"]'));
  fireEvent.click([...document.querySelectorAll('button')].find((b) => /Move or delete parts/.test(b.textContent || '')));
}

beforeEach(() => {
  localStorage.clear();
  JournalStore._resetForTests({ forceLoaded: true });

  // Bare-name globals the screen reads (in prod, _entry-* Object.assigns these
  // onto window). Real store + helpers; far-boundary UI chrome stubbed.
  globalThis.JournalStore = JournalStore;
  globalThis.JournalHelpers = JournalHelpers;
  globalThis.createPressDrag = createPressDrag; // the shared drag lifecycle

  globalThis.JournalMediaStore = { compressImage: vi.fn(), put: vi.fn(), delete: vi.fn() };
  globalThis.showToast = () => {};
  globalThis.ScreenLayout = ({ utility, children }) => React.createElement('div', null, utility && utility.lead, utility && utility.actions, utility && utility.menu, children);
  globalThis.LibraryNav = () => null;
  globalThis.ConfirmStrip = () => null;
  globalThis.JournalImageBlock = () => null;
  globalThis.JournalAudioBlock = () => null;
  globalThis.JournalBlockView = () => null;
  // Insert sheet exposes the "record audio" action; recording sheet exposes onSave.
  globalThis.JournalInsertSheet = ({ onRecordAudio }) =>
    React.createElement('button', { 'data-testid': 'open-rec', onClick: onRecordAudio }, 'rec');
  globalThis.JournalRecordingSheet = ({ onSave }) =>
    React.createElement('button', { 'data-testid': 'rec-save', onClick: () => onSave({ mediaId: 'm_test', duration: 3, samples: null }) }, 'save');
});

afterEach(() => {
  cleanup();
  // Tests may flip document.visibilityState; restore it.
  try { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); } catch (_e) { /* jsdom */ }
});

describe('JournalEditorScreen — the day of an entry', () => {
  it('a new day is kept, the words and their edit date stay, and what is typed after it does not undo it', () => {
    const entry = JournalStore.add({ title: 'Sabbath', blocks: [JournalHelpers.newBlock('p', { text: 'first' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    fireEvent.change(document.querySelector('.date-pick input'), { target: { value: '2024-03-09' } });
    const moved = JournalStore.get(entry.id);
    expect(JournalHelpers.longDate(moved.created)).toBe('March 9, 2024');
    expect(moved.updated).toBe(entry.updated + 1);
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'first and more' } });
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    const saved = JournalStore.get(entry.id);
    expect(saved.blocks[0].text).toBe('first and more');
    expect(JournalHelpers.longDate(saved.created)).toBe('March 9, 2024');
  });
});

describe('JournalEditorScreen — background-kill data safety', () => {
  it('J2 — flushes the latest title + body text to JournalStore on pagehide (no timer advance)', () => {
    const entry = JournalStore.add({ title: 'orig', blocks: [JournalHelpers.newBlock('p', { text: 'first' })] });

    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);

    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'edited title' } });
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'edited body' } });

    // The 1.2s debounce has NOT fired. Simulate the app being backgrounded.
    act(() => { window.dispatchEvent(new Event('pagehide')); });

    const saved = JournalStore.get(entry.id);
    expect(saved.title).toBe('edited title');
    expect(saved.blocks.find((b) => b.type === 'p').text).toBe('edited body');
  });

  it('J2 — flushes on visibilitychange when the document becomes hidden', () => {
    const entry = JournalStore.add({ title: 'orig', blocks: [JournalHelpers.newBlock('p', { text: 'x' })] });

    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'hidden-save' } });

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });

    expect(JournalStore.get(entry.id).title).toBe('hidden-save');
  });

  it('J2 — a still-VISIBLE visibilitychange does NOT flush (only hidden does)', () => {
    const entry = JournalStore.add({ title: 'orig', blocks: [JournalHelpers.newBlock('p', { text: 'x' })] });

    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'should-not-persist-yet' } });

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });

    // Visible → no flush; the debounce hasn't fired either, so IDB still has 'orig'.
    expect(JournalStore.get(entry.id).title).toBe('orig');
  });

  it('J1 — persists a newly inserted audio block IMMEDIATELY, without the 1.2s debounce', () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: '' })] });

    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);

    fireEvent.click(document.querySelector('.jrn-ebar-insert'));            // openInsertSheet
    fireEvent.click(document.querySelector('[data-testid="open-rec"]')); // handleInsertAudio → showRec
    fireEvent.click(document.querySelector('[data-testid="rec-save"]')); // onRecordingSaved → insert + immediate save

    // No timer advance: the block must already be durable via the immediate-save path.
    const saved = JournalStore.get(entry.id);
    expect(saved.blocks.some((b) => b.type === 'audio' && b.mediaId === 'm_test')).toBe(true);
  });

  // JRNL-1 — the in-memory cache flush (J2) is NOT durable: JournalStore.update -> _save
  // is fire-and-forget, so a background-kill before the IDB write lands still loses the
  // edits. A synchronous localStorage draft survives the kill and is recovered on re-open.
  it('JRNL-1 — writes a synchronous localStorage draft of the latest edits on background-hide', () => {
    const entry = JournalStore.add({ title: 'orig', blocks: [JournalHelpers.newBlock('p', { text: 'first' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'edited title' } });
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'edited body' } });
    act(() => { window.dispatchEvent(new Event('pagehide')); });

    const draft = JSON.parse(localStorage.getItem('vot-journal-draft')).drafts[entry.id];
    expect(draft.title).toBe('edited title');
    expect(draft.blocks.find((b) => b.type === 'p').text).toBe('edited body');
  });

  it('JRNL-1 — on open, recovers a draft whose NEWER edits never reached the store (the kill case)', () => {
    const entry = JournalStore.add({ title: 'orig', blocks: [JournalHelpers.newBlock('p', { text: 'old body' })] });
    // A draft a prior backgrounded session wrote, that a kill prevented from persisting:
    // NEWER than the entry's last durable save, DIFFERENT content.
    localStorage.setItem('vot-journal-draft', JSON.stringify({
      entryId: entry.id,
      title: 'recovered title',
      blocks: [JournalHelpers.newBlock('p', { text: 'recovered body' })],
      mood: null,
      ts: (entry.updated || 0) + 5000,
    }));

    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);

    expect(document.querySelector('.jrn-editor-title').value).toBe('recovered title');
    expect(document.querySelector('.jrn-block-textarea').value).toBe('recovered body');
  });

  it('a draft already on disk never comes back over what was written since, in another window', () => {
    const entry = JournalStore.add({ title: '', blocks: [JournalHelpers.newBlock('p', { text: 'written since' })] });
    localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts: { [entry.id]: {
      title: '', blocks: [JournalHelpers.newBlock('p', { text: 'as it was' })], mood: null, ts: entry.updated + 5000, n: 'x', durable: true } } }));
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    expect(document.querySelector('.jrn-block-textarea').value).toBe('written since');
  });

  it('what another window wrote into the entry comes into the open page, and stays through the next save and Undo', () => {
    vi.useFakeTimers();
    try {
      const entry = JournalStore.add({ title: '', blocks: [JournalHelpers.newBlock('p', { text: 'Mine.' })] });
      render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      const texts = () => [...document.querySelectorAll('.jrn-block-textarea')].map((t) => t.value);
      const stored = () => JournalStore.get(entry.id).blocks.map((b) => b.text);
      // a save's merge brought it into this window's store
      const data = JournalStore._load();
      data.list = data.list.map((e) => ({ ...e, title: 'Named there', blocks: [...e.blocks, JournalHelpers.newBlock('p', { text: 'Theirs.' })] }));
      fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'Mine, more.' } });
      act(() => { vi.advanceTimersByTime(1300); });
      expect(stored()).toEqual(['Mine, more.', 'Theirs.']);
      expect(texts()).toEqual(['Mine, more.', 'Theirs.']);
      expect(document.querySelector('.jrn-editor-title').value).toBe('Named there');
      fireEvent.click(document.querySelector('button[aria-label="Undo"]'));
      act(() => { vi.advanceTimersByTime(1300); });
      expect(texts()).toEqual(['Mine.', 'Theirs.']);
      expect(stored()).toEqual(['Mine.', 'Theirs.']);
      fireEvent.click(document.querySelector('button[aria-label="Redo"]'));
      expect(texts()).toEqual(['Mine, more.', 'Theirs.']);
    } finally { vi.useRealTimers(); }
  });

  it('JRNL-1 — discards a STALE draft (older than the last save) and keeps the stored content', () => {
    const entry = JournalStore.add({ title: 'current title', blocks: [JournalHelpers.newBlock('p', { text: 'current body' })] });
    // OLDER than the entry's last durable save → the store was saved more recently; ignore + consume.
    localStorage.setItem('vot-journal-draft', JSON.stringify({
      entryId: entry.id, title: 'stale', blocks: [JournalHelpers.newBlock('p', { text: 'stale body' })], mood: null,
      ts: (entry.updated || 0) - 5000,
    }));

    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);

    expect(document.querySelector('.jrn-editor-title').value).toBe('current title');
    expect(localStorage.getItem('vot-journal-draft')).toBeNull();
  });
});

// Refuter, 2026-12-27: a tab opened while another one restores is held from its start (utils/other-tabs.js), so no save of
// its own ever told it what is on the disk. An entry only open there left a draft all the same: it put the entry back after
// the other tab had deleted it, and its old words over those written there since.
describe('JournalEditorScreen — in a tab held from its start', () => {
  const part = (id, text) => ({ id, type: 'p', text });
  const entry = (...blocks) => ({ id: 'j_1', title: 'A', blocks, mood: null, created: 1, updated: 2 });
  const words = () => (JournalStore.get('j_1') || { blocks: [] }).blocks.map((b) => b.text);
  /** This tab loaded, with these entries on the disk. */
  const load = async (list, gone) => {
    setRemoteWriteFence(false);
    await JournalStore.whenSaved();   // an earlier test's save
    await IDBAdapter.put('vot-journal', 'v', { list, gone });
    JournalStore._resetForTests();
    await JournalStore._hydrate();
  };
  /** The entry stands open in the held tab and `typed` is written there, one after the other; then the tab is loaded again,
   *  with what the other tab left on the disk. */
  const held = async (typed, left) => {
    await load([entry(part('b_1', 'a body'))]);
    setRemoteWriteFence(true);
    const page = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
    await act(async () => { await JournalStore.whenSaved(); });
    for (const value of [null, ...typed]) {
      if (value !== null) fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value } });
      await act(async () => { window.dispatchEvent(new Event('pagehide')); await JournalStore.whenSaved(); });
    }
    page.unmount();
    await load(left);
    restoreJournalDrafts();
    await JournalStore.whenSaved();
  };
  beforeEach(() => { globalThis.isStoreWriteFenced = isStoreWriteFenced; });
  afterEach(() => { setRemoteWriteFence(false); delete globalThis.isStoreWriteFenced; });

  it('an entry only open there: deleted in the other tab it stays deleted, and what was written there stays', async () => {
    await held([], []);
    expect(JournalStore.get('j_1')).toBeFalsy();
    await held([], [entry(part('b_1', 'a body, and there'))]);
    expect(words()).toEqual(['a body, and there']);
    expect(JournalStore.get('j_1').updated).toBe(2);
  });

  it('words typed there and taken back are nothing new either', async () => {
    await held(['a body, and more', 'a body'], []);
    expect(JournalStore.get('j_1')).toBeFalsy();
    await held(['a body, and more', 'a body'], [entry(part('b_1', 'a body, and there'))]);
    expect(words()).toEqual(['a body, and there']);
    expect(JournalStore.get('j_1').updated).toBe(2);
  });

  it('an entry closed there and opened again keeps its draft, the only copy of those words: the browser may die now', async () => {
    await load([entry(part('b_1', 'a body'))]);
    setRemoteWriteFence(true);
    const first = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'a body, and more' } });
    await act(async () => { first.unmount(); });
    const again = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
    await act(async () => { await JournalStore.whenSaved(); });
    const onDisk = localStorage.getItem('vot-journal-draft');
    again.unmount();
    localStorage.setItem('vot-journal-draft', onDisk || '');   // it died with the page open: nothing was written after that
    await load([entry(part('b_1', 'a body'))]);
    restoreJournalDrafts();
    expect(words()).toEqual(['a body, and more']);
  });

  it('one tab: the last words had reached the draft alone when the app was closed; a word corrected in them then stands there once', async () => {
    localStorage.clear();
    await load([entry(part('b_1', 'a body'))]);
    localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts: { j_1: { title: 'A', blocks: [part('b_1', 'a body, by the river')], mood: null, was: { title: 'A', blocks: [part('b_1', 'a body')] }, ts: Date.now(), n: 'x.1.the-page-before' } } }));
    const page = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
    await act(async () => { restoreJournalDrafts(); await JournalStore.whenSaved(); });
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'a body, by the sea' } });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await JournalStore.whenSaved(); });
    expect(document.querySelector('.jrn-block-textarea').value).toBe('a body, by the sea');
    expect(words()).toEqual(['a body, by the sea']);
    page.unmount();
  });

  // The second refuter, 2026-12-27: the other tab's start puts the draft of the held one into the library. What was
  // corrected in either after that stood there twice, and what was deleted in the other one came back.
  describe('once the other tab\'s start has put its words into the library', () => {
    let library, page;
    const type = (value) => fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value } });
    const hide = () => act(async () => { window.dispatchEvent(new Event('pagehide')); await JournalStore.whenSaved(); });
    const write = async (value) => { type(value); await hide(); };
    const heard = () => act(async () => { window.dispatchEvent(new StorageEvent('storage', { key: 'vot-journal-draft', newValue: localStorage.getItem('vot-journal-draft') })); });
    /** The entry stands open in the held tab. */
    const open = async (list = [entry(part('b_1', 'a body'))]) => {
      localStorage.clear();   // a page of its own
      await load(list);
      if (!list.length) JournalStore.add(entry(part('b_1', '')));   // begun there: on no disk
      setRemoteWriteFence(true);
      page = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
      library = { list };
    };
    /** What `run` does in the other tab, whose journal is the library as it stands on the disk. */
    const there = async (run) => {
      const held = JournalStore, store = { isReady: () => true, _lastWrite: 1, whenSaved: async () => true, deletedAt: () => 0, cameIn: held.cameIn,
        get: (id) => library.list.find((e) => e.id === id) || null,
        add: (e) => { library.list = [...library.list, { ...e, updated: Date.now() }]; },
        update: (id, words) => { library.list = library.list.map((e) => (e.id === id ? { ...e, ...words, updated: Date.now() } : e)); } };
      const other = () => { globalThis.JournalStore = store; globalThis.isStoreWriteFenced = () => false; };
      const here = () => { globalThis.JournalStore = held; globalThis.isStoreWriteFenced = isStoreWriteFenced; };
      other();
      try { await run({ other, here, store }); await act(async () => { await Promise.resolve(); }); } finally { here(); }
      await heard();
    };
    const taken = (meanwhile) => there(async ({ other, here, store }) => {
      let saved;
      store.whenSaved = () => new Promise((res) => { saved = res; });
      restoreJournalDrafts();
      if (meanwhile) { here(); await meanwhile(); other(); }
      await act(async () => { saved(true); });
    });
    const corrected = (from, to) => there(async ({ store }) => { store.update('j_1', { blocks: store.get('j_1').blocks.map((b) => ({ ...b, text: b.text.replace(from, to) })) }); });
    const deleted = () => there(async () => { library = { list: [], gone: { j_1: Date.now() } }; localStorage.removeItem('vot-journal-draft'); });
    /** The held tab is loaded again, as its banner asks. @returns the entry's words then */
    const again = async () => {
      await hide();
      page.unmount();
      await load(library.list, library.gone);
      restoreJournalDrafts();
      await JournalStore.whenSaved();
      return words();
    };

    for (const [entryIs, list, was] of [['an entry of the library', undefined, 'a body, '], ['a new one', [], '']]) {
      it(`${entryIs}: a word corrected in the held tab stands there once`, async () => {
        await open(list);
        await write(was + 'by the river');
        await taken();
        await write(was + 'by the sea');
        expect(await again()).toEqual([was + 'by the sea']);
      });

      it(`${entryIs}: a word corrected in the other tab stands there once, and so does one written on in the held one`, async () => {
        await open(list);
        await write(was + 'by the river');
        await taken();
        await corrected('river', 'sea');
        expect(await again()).toEqual([was + 'by the sea']);
        await open(list);
        await write(was + 'by the river');
        await taken();
        await corrected('by', 'near');
        await write(was + 'by the river in May');
        expect(await again()).toEqual([was + 'near the river in May']);
      });

      it(`${entryIs}: written on in the held tab while the other one saved it: corrected words stand there once`, async () => {
        await open(list);
        await write(was + 'by the rivver');
        await taken(() => write(was + 'by the river, and'));
        await write(was + 'by the river, and we sang');
        expect(await again()).toEqual([was + 'by the river, and we sang']);
      });

      it(`${entryIs}: deleted in the other tab it stays deleted; written on in the held one after that, it is there`, async () => {
        await open(list);
        await write(was + 'by the river');
        await taken();
        await deleted();
        expect(await again()).toEqual([]);
        await open(list);
        await write(was + 'by the river');
        await taken();
        await write(was + 'by the river, and more');   // and that the other tab did not show when it was deleted there
        await deleted();
        expect(await again()).toEqual([]);
        await open(list);
        await write(was + 'by the river');
        await taken();
        await deleted();
        await new Promise((r) => { setTimeout(r, 5); });
        await write(was + 'by the river, and more');
        expect(await again()).toEqual([was + 'by the river, and more']);
      });
    }

    it('the other tab writes in another entry then, which drops the draft of this one: a corrected word stands there once', async () => {
      await open();
      await write('a body, by the river');
      await taken();
      await there(async () => { localStorage.removeItem('vot-journal-draft'); });
      await write('a body, by the sea');
      expect(await again()).toEqual(['a body, by the sea']);
    });

    it('closed there with Done and opened again, a corrected word stands there once', async () => {
      await open();
      await write('a body, by the river');
      page.unmount();
      await taken();
      page = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
      await write('a body, by the sea');
      expect(await again()).toEqual(['a body, by the sea']);
    });

    it('another entry written in the held tab then, which drops the draft of this one: a corrected word stands there once', async () => {
      await open([entry(part('b_1', 'a body')), { ...entry(part('b_2', 'another')), id: 'j_2' }]);
      await write('a body, by the river');
      await taken();
      page.unmount();
      page = render(<JournalEditorScreen entryId="j_2" onBack={() => {}} />);
      await write('another, and more');
      page.unmount();
      page = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
      await write('a body, by the sea');
      expect(await again()).toEqual(['a body, by the sea']);
    });

    it('the held tab loaded again while the other one restores, and taken in after that: a corrected word stands there once', async () => {
      await open();
      await write('a body, by the river');
      page.unmount();
      const drafts = JSON.parse(localStorage.getItem('vot-journal-draft'));
      drafts.drafts.j_1.n = 'x.1.the-page-before';
      localStorage.setItem('vot-journal-draft', JSON.stringify(drafts));
      await load(library.list);
      setRemoteWriteFence(true);
      page = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
      expect(document.querySelector('.jrn-block-textarea').value).toBe('a body, by the river');
      await taken();
      await write('a body, by the sea');
      expect(await again()).toEqual(['a body, by the sea']);
    });

    it('put into a library that lacks the entry, it keeps its date, its tags and its pin', async () => {
      await open([{ ...entry(part('b_1', 'a body')), tags: ['prayer'], pinned: true }]);
      await write('a body, by the river');
      library = { list: [] };
      await taken();
      expect(library.list[0]).toMatchObject({ id: 'j_1', created: 1, tags: ['prayer'], pinned: true, blocks: [{ text: 'a body, by the river' }] });
    });

    it('taken in before the hold began, and saved here since: it goes on from what was saved', async () => {
      await open();
      setRemoteWriteFence(false);
      type('a body, by the river');
      await act(async () => { await new Promise((r) => { setTimeout(r, 300); }); });   // in the draft, not saved yet
      await taken();
      await write('a body, by the river, and we sang');
      library = { list: [entry(part('b_1', 'a body, by the river, and we sang'))] };
      setRemoteWriteFence(true);
      await write('a body, by the river, and we prayed');
      expect(await again()).toEqual(['a body, by the river, and we prayed']);
    });

    it('a start whose save failed has put nothing in: every word of the held tab is there', async () => {
      await open();
      await write('a body, by the river');
      await there(async ({ store }) => { const before = library; store.whenSaved = async () => false; restoreJournalDrafts(); library = before; });
      library = { list: [entry(part('b_1', 'a body'))] };
      await write('a body, by the river, and more');
      expect(await again()).toEqual(['a body, by the river, and more']);
    });

    it('an entry changed in the other tab after the draft was written keeps both: that draft was not put in', async () => {
      await open();
      await write('a body, by the river');
      library = { list: [{ ...entry(part('b_1', 'a body'), part('b_2', 'Written there.')), updated: Date.now() + 1000 }] };
      await there(async () => { restoreJournalDrafts(); });
      expect(library.list[0].blocks.map((b) => b.text)).toEqual(['a body', 'Written there.']);
      library.list[0].updated = 3;
      expect(await again()).toEqual(['a body, by the river', 'Written there.']);
    });
  });

  it('new words there are joined to those written in the other tab', async () => {
    await held(['a body, and here'], [entry(part('b_1', 'a body'), part('b_2', 'And there.'))]);
    expect(words()).toEqual(['a body, and here', 'And there.']);
  });

  it('what was put in there without a key, a voice note say, stays too when the editor is left; looking at an entry leaves nothing', async () => {
    const leave = async (put) => {
      await load([entry(part('b_1', 'a body'))]);
      setRemoteWriteFence(true);
      const page = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
      for (const button of put) fireEvent.click(document.querySelector(button));
      page.unmount();
      await load([entry(part('b_1', 'a body, and there'))]);
      restoreJournalDrafts();
      await JournalStore.whenSaved();
      return JournalStore.get('j_1').blocks.map((b) => b.mediaId || b.text).filter(Boolean);
    };
    expect(await leave([])).toEqual(['a body, and there']);
    expect(localStorage.getItem('vot-journal-draft')).toBeNull();
    expect(await leave(['.jrn-ebar-insert', '[data-testid="open-rec"]', '[data-testid="rec-save"]'])).toEqual(['a body, and there', 'm_test']);
  });

  it('one the other tab had deleted before leaves no draft either', async () => {
    await load([entry(part('b_1', 'a body'))]);
    const page = render(<JournalEditorScreen entryId="j_1" onBack={() => {}} />);
    await act(async () => { await JournalStore.whenSaved(); });
    await IDBAdapter.put('vot-journal', 'v', { list: [] });
    await act(async () => { JournalStore.add({ title: 'Another', blocks: [] }); await JournalStore.whenSaved(); });   // this save takes the deletion in
    expect(JournalStore.get('j_1')).toBeFalsy();
    setRemoteWriteFence(true);
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    expect(localStorage.getItem('vot-journal-draft')).toBeNull();
    page.unmount();
  });

  it('so is an entry begun there, which the other tab found in its draft and wrote on in', async () => {
    await load([]);
    setRemoteWriteFence(true);
    const begun = JournalStore.add({ title: '', blocks: [part('b_n', 'Begun here')] });
    render(<JournalEditorScreen entryId={begun.id} onBack={() => {}} />);
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    await load([{ ...begun, blocks: [part('b_n', 'Begun here, and written on there.')], updated: Date.now() }]);
    restoreJournalDrafts();
    await JournalStore.whenSaved();
    expect(JournalStore.get(begun.id).blocks.map((b) => b.text)).toEqual(['Begun here, and written on there.']);
  });
});

/* sweep mw13 (T3 data loss): JRNL-1 kept ONE draft slot for every entry. The WebView is
   killed while entry A is backgrounded, before A's IDB write lands; after the restart the
   reader opens and backgrounds entry B before going back to A, and B's draft overwrote
   A's: A's last words were gone. Drafts are now kept per entry under the same key. */
describe('JournalEditorScreen — JRNL-1 drafts are kept per entry (sweep mw13)', () => {
  let realWhenSaved;
  beforeEach(() => { realWhenSaved = JournalStore.whenSaved; });
  afterEach(() => { JournalStore.whenSaved = realWhenSaved; });
  const p = (text) => [JournalHelpers.newBlock('p', { text })];
  const seedOld = (entry, title, text) => localStorage.setItem('vot-journal-draft', JSON.stringify({
    entryId: entry.id, title, blocks: p(text), mood: null, ts: (entry.updated || 0) + 5000,
  }));
  const hideEdit = (entry, title) => {
    const r = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: title } });
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    r.unmount();
  };

  it("backgrounding entry B before A is reopened keeps A's unrecovered draft", () => {
    const a = JournalStore.add({ title: 'A', blocks: p('a body') });
    const b = JournalStore.add({ title: 'B', blocks: p('b body') });
    seedOld(a, 'A after the kill', 'the words a kill lost'); // a pre-fix single-slot draft
    hideEdit(b, 'B edited');
    render(<JournalEditorScreen entryId={a.id} onBack={() => {}} />);
    expect(document.querySelector('.jrn-editor-title').value).toBe('A after the kill');
    expect(document.querySelector('.jrn-block-textarea').value).toBe('the words a kill lost');
  });

  it("opening an entry consumes only ITS stale draft; another entry's draft stays", () => {
    const a = JournalStore.add({ title: 'A', blocks: p('a body') });
    const b = JournalStore.add({ title: 'B', blocks: p('b body') });
    localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts: {
      [a.id]: { title: 'A lost', blocks: p('a lost'), mood: null, ts: (a.updated || 0) + 5000 },
      [b.id]: { title: 'B stale', blocks: p('b stale'), mood: null, ts: (b.updated || 0) - 5000 },
    } }));
    const rb = render(<JournalEditorScreen entryId={b.id} onBack={() => {}} />);
    expect(document.querySelector('.jrn-editor-title').value).toBe('B');
    rb.unmount();
    const left = JSON.parse(localStorage.getItem('vot-journal-draft')).drafts;
    expect(Object.keys(left)).toEqual([a.id]);
    render(<JournalEditorScreen entryId={a.id} onBack={() => {}} />);
    expect(document.querySelector('.jrn-editor-title').value).toBe('A lost');
  });

  // Refuter r1: the store's MEMORY is no proof the words are on disk. JournalStore.update
  // changes it at once while the IDB write is still in flight (or failing), so a draft
  // judged 'already saved' against it could be dropped and then the kill lost both.
  it("B's background draft keeps A's while A's save has not been confirmed on disk", () => {
    JournalStore.whenSaved = () => new Promise(() => {}); // A's IDB write never lands
    const a = JournalStore.add({ title: 'A', blocks: p('a body') });
    const b = JournalStore.add({ title: 'B', blocks: p('b body') });
    hideEdit(a, 'A edited');   // memory now holds 'A edited'; the draft equals it
    hideEdit(b, 'B edited');
    const left = JSON.parse(localStorage.getItem('vot-journal-draft')).drafts;
    expect(left[a.id].title).toBe('A edited');
    expect(left[b.id].title).toBe('B edited');
  });

  it('a draft whose save is confirmed on disk is marked durable, and the next write drops it', async () => {
    JournalStore.whenSaved = () => Promise.resolve(true);
    const a = JournalStore.add({ title: 'A', blocks: p('a body') });
    const b = JournalStore.add({ title: 'B', blocks: p('b body') });
    hideEdit(a, 'A edited');
    await act(async () => { await Promise.resolve(); });
    expect(JSON.parse(localStorage.getItem('vot-journal-draft')).drafts[a.id].durable).toBe(true);
    JournalStore.whenSaved = () => new Promise(() => {});
    hideEdit(b, 'B edited');
    expect(Object.keys(JSON.parse(localStorage.getItem('vot-journal-draft')).drafts)).toEqual([b.id]);
  });

  it('a failed save, a store that is not loaded, or fenced writes never mark a draft durable', async () => {
    const a = JournalStore.add({ title: 'A', blocks: p('a body') });
    const durable = () => !!JSON.parse(localStorage.getItem('vot-journal-draft')).drafts[a.id].durable;
    JournalStore.whenSaved = () => Promise.resolve(false);
    hideEdit(a, 'A one');
    await act(async () => { await Promise.resolve(); });
    expect(durable()).toBe(false);
    JournalStore.whenSaved = () => Promise.resolve(true);
    const ready = JournalStore.isReady;
    JournalStore.isReady = () => false;
    hideEdit(a, 'A two');
    await act(async () => { await Promise.resolve(); });
    expect(durable()).toBe(false);
    JournalStore.isReady = ready;
    globalThis.isStoreWriteFenced = () => true;
    try {
      hideEdit(a, 'A three');
      await act(async () => { await Promise.resolve(); });
      expect(durable()).toBe(false);
    } finally { delete globalThis.isStoreWriteFenced; }
  });

  // Refuter r2: two hides of A in the same millisecond, the first save lands and the second
  // fails: the first confirmation must not mark the SECOND draft (it named drafts by ts).
  it("a confirmation of an older save never marks a newer draft of the same entry", async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1800000000000);
    const confirm = [];
    JournalStore.whenSaved = () => new Promise((res) => { confirm.push(res); });
    try {
      const a = JournalStore.add({ title: 'A', blocks: p('a body') });
      render(<JournalEditorScreen entryId={a.id} onBack={() => {}} />);
      fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'A one' } });
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'A two' } });
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      await act(async () => { confirm[0](true); confirm[1](false); await Promise.resolve(); });
      const d = JSON.parse(localStorage.getItem('vot-journal-draft')).drafts[a.id];
      expect(d.title).toBe('A two');
      expect(d.durable).toBeFalsy();
    } finally { now.mockRestore(); }
  });

  // Refuter r2: a save the write fence held resolves 'unwritten' yet whenSaved says true, so
  // a fence up at the confirmation leaves the draft unmarked. Refuter r3: a write that started
  // meanwhile is waited for (it writes the whole store), never a reason to give up for good.
  it('a fence up at the confirmation leaves the draft unmarked; a newer write is waited for, then it marks', async () => {
    let fence = false;
    globalThis.isStoreWriteFenced = () => fence;
    const confirm = [];
    JournalStore.whenSaved = () => new Promise((res) => { confirm.push(res); });
    try {
      const a = JournalStore.add({ title: 'A', blocks: p('a body') });
      const other = JournalStore.add({ title: 'O', blocks: p('o') });
      const durable = () => !!JSON.parse(localStorage.getItem('vot-journal-draft')).drafts[a.id].durable;
      const r = render(<JournalEditorScreen entryId={a.id} onBack={() => {}} />);
      fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'A fenced' } });
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      fence = true;                                   // another tab's Clear All / Import holds writes
      await act(async () => { confirm.forEach((res) => res(true)); await Promise.resolve(); });
      expect(durable()).toBe(false);
      fence = false;
      confirm.length = 0;
      fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'A again' } });
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      // W70: an edit made while A's save still waits for its lock rides on that save (next
      // test); this one comes after A's save has run, so it starts a write of its own.
      await act(async () => { await Promise.resolve(/** @type {any} */ (JournalStore)._lastWrite).catch(() => {}); });
      JournalStore.update(other.id, { title: 'O2' }); // a newer write starts before A's is confirmed
      const pending = confirm.splice(0);
      await act(async () => { pending.forEach((res) => res(true)); await Promise.resolve(); });
      expect(durable()).toBe(false);                  // not yet: the newer write is not confirmed
      expect(confirm.length).toBeGreaterThan(0);      // ...and it is being waited for (the chip waits too, id-datasafe 76)
      await act(async () => { confirm.forEach((res) => res(true)); await Promise.resolve(); });
      expect(durable()).toBe(true);
      r.unmount();
    } finally { delete globalThis.isStoreWriteFenced; }
  });

  // Everything deleted in another tab while the entry stood open here, unchanged: leaving this tab wrote a draft that
  // could not be marked, and the next start put the deleted entry back.
  it('an entry open with nothing new in it leaves no draft; new words do', async () => {
    let fence = false;
    globalThis.isStoreWriteFenced = () => fence;
    JournalStore.whenSaved = () => Promise.resolve(true);
    try {
      const a = JournalStore.add({ title: 'A', blocks: p('a body') });
      render(<JournalEditorScreen entryId={a.id} onBack={() => {}} />);
      await act(async () => { await Promise.resolve(); });
      fence = true;                                   // another tab's Clear All
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      expect(localStorage.getItem('vot-journal-draft')).toBeNull();
      fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'A after' } });
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      expect(JSON.parse(localStorage.getItem('vot-journal-draft')).drafts[a.id].title).toBe('A after');
    } finally { delete globalThis.isStoreWriteFenced; }
  });

  // W70: the store folds an edit made while its save waits for the lock into that save, which
  // then writes both. No second write starts, so the draft is marked when that one lands.
  it('an edit folded into the save carrying the draft: marked once that save is confirmed', async () => {
    const confirm = [];
    JournalStore.whenSaved = () => new Promise((res) => { confirm.push(res); });
    const a = JournalStore.add({ title: 'A', blocks: p('a body') });
    const other = JournalStore.add({ title: 'O', blocks: p('o') });
    await act(async () => { await Promise.resolve(/** @type {any} */ (JournalStore)._lastWrite).catch(() => {}); });
    const durable = () => !!JSON.parse(localStorage.getItem('vot-journal-draft')).drafts[a.id].durable;
    const r = render(<JournalEditorScreen entryId={a.id} onBack={() => {}} />);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'A folded' } });
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    const carrier = /** @type {any} */ (JournalStore)._lastWrite;
    JournalStore.update(other.id, { title: 'O2' });  // still queued: folded, no write of its own
    expect(/** @type {any} */ (JournalStore)._lastWrite).toBe(carrier);
    await act(async () => { confirm.splice(0).forEach((res) => res(true)); await Promise.resolve(); });
    expect(durable()).toBe(true);
    r.unmount();
  });

  it('over the quota the oldest other draft gives way first, and the entry on screen is kept', () => {
    JournalStore.whenSaved = () => new Promise(() => {});
    const a = JournalStore.add({ title: 'A', blocks: p('a body') });
    const b = JournalStore.add({ title: 'B', blocks: p('b body') });
    const x = JournalStore.add({ title: 'X', blocks: p('x') });
    localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts: {
      [a.id]: { title: 'A lost', blocks: p('a lost'), mood: null, ts: 1000 },
      [b.id]: { title: 'B lost', blocks: p('b lost'), mood: null, ts: 2000 },
    } }));
    const real = Storage.prototype.setItem;
    // Room for two drafts, not three.
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) {
      if (k === 'vot-journal-draft' && Object.keys(JSON.parse(v).drafts).length > 2) throw new Error('QuotaExceededError');
      return real.call(this, k, v);
    });
    try { hideEdit(x, 'X edited'); } finally { spy.mockRestore(); }
    const left = JSON.parse(localStorage.getItem('vot-journal-draft')).drafts;
    expect(Object.keys(left).sort()).toEqual([b.id, x.id].sort());
    expect(left[x.id].title).toBe('X edited');
  });

  it('the prune of a blank entry removes only its own draft', () => {
    const a = JournalStore.add({ title: 'A', blocks: p('a body') });
    const blank = JournalStore.add();
    localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts: {
      [a.id]: { title: 'A lost', blocks: p('a lost'), mood: null, ts: (a.updated || 0) + 5000 },
      [blank.id]: { title: '', blocks: p(''), mood: null, ts: (blank.updated || 0) + 5000 },
    } }));
    render(<JournalEditorScreen entryId={blank.id} onBack={() => {}} />).unmount();
    expect(JournalStore.get(blank.id)).toBeNull();
    expect(Object.keys(JSON.parse(localStorage.getItem('vot-journal-draft')).drafts)).toEqual([a.id]);
  });
});

describe('JournalEditorScreen — insert never splits (UX-BATCH session 3, item 9)', () => {
  // Pre-fix, inserting with the caret mid-paragraph SPLIT the paragraph at
  // the caret (head/tail slices). The contract now: the new block always
  // lands BELOW the caret's block and the paragraph stays whole.
  it('inserting with the caret mid-paragraph lands the block BELOW — the paragraph stays whole', () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'hello world' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);

    const ta = document.querySelector('.jrn-block-textarea');
    ta.setSelectionRange(5, 5);            // caret between "hello" and " world"
    fireEvent.focus(ta);                   // focusTextarea tracks { idx, caret }

    fireEvent.click(document.querySelector('.jrn-ebar-insert'));
    fireEvent.click(document.querySelector('[data-testid="open-rec"]'));
    fireEvent.click(document.querySelector('[data-testid="rec-save"]'));

    const saved = JournalStore.get(entry.id);
    expect(saved.blocks.map((b) => b.type)).toEqual(['p', 'audio', 'p']); // trailing p keeps writing flowing
    expect(saved.blocks[0].text).toBe('hello world');                     // NOT split into 'hello' / ' world'
    expect(saved.blocks[1].mediaId).toBe('m_test');
    expect(document.activeElement).toBe(ta);                              // who was in the middle of it stays there
    expect(ta.selectionStart).toBe(5);
  });

  it('with the caret at the paragraph\'s end the writing goes on under what was put in', () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'hello world' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const ta = document.querySelector('.jrn-block-textarea');
    act(() => { ta.focus(); });
    ta.setSelectionRange(11, 11);
    fireEvent.select(ta);
    for (let i = 0; i < 2; i++) {   // the second goes under the first, not over it
      fireEvent.click(document.querySelector('.jrn-ebar-insert'));
      fireEvent.click(document.querySelector('[data-testid="open-rec"]'));
      fireEvent.click(document.querySelector('[data-testid="rec-save"]'));
      const all = document.querySelectorAll('.jrn-block-textarea');
      expect(all).toHaveLength(2);
      expect(document.activeElement).toBe(all[1]);
    }
    expect(JournalStore.get(entry.id).blocks.map((b) => b.type)).toEqual(['p', 'audio', 'audio', 'p']);
  });

  it('two parts with no text between them, or one that opens the page: a tap on the space writes a line there', () => {
    const audio = () => JournalHelpers.newBlock('audio', { mediaId: 'm_test', duration: 1 });
    const entry = JournalStore.add({ title: 't', blocks: [audio(), audio(), JournalHelpers.newBlock('p', { text: 'end' }), audio()] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const gaps = document.querySelectorAll('button[aria-label="Write here"]');
    expect(gaps).toHaveLength(2);            // none under the words: they have a last line of their own
    fireEvent.click(gaps[1]);
    const line = document.querySelectorAll('.jrn-block-textarea')[0];
    expect(document.activeElement).toBe(line);
    fireEvent.change(line, { target: { value: 'between' } });
    cleanup();
    expect(JournalStore.get(entry.id).blocks.map((b) => b.text || b.type)).toEqual(['audio', 'between', 'audio', 'end', 'audio']);
  });

  it('inserting between two paragraphs adds NO extra blank paragraph', () => {
    const entry = JournalStore.add({
      title: 't',
      blocks: [JournalHelpers.newBlock('p', { text: 'first' }), JournalHelpers.newBlock('p', { text: 'second' })],
    });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);

    const ta = document.querySelectorAll('.jrn-block-textarea')[0];
    ta.setSelectionRange(2, 2);
    fireEvent.focus(ta);

    fireEvent.click(document.querySelector('.jrn-ebar-insert'));
    fireEvent.click(document.querySelector('[data-testid="open-rec"]'));
    fireEvent.click(document.querySelector('[data-testid="rec-save"]'));

    const saved = JournalStore.get(entry.id);
    expect(saved.blocks.map((b) => b.type)).toEqual(['p', 'audio', 'p']);
    expect(saved.blocks[0].text).toBe('first');
    expect(saved.blocks[2].text).toBe('second'); // the NEXT paragraph is the pre-existing one, untouched
  });

  it('no caret context: appends before a trailing blank paragraph (exactly one, reused)', () => {
    const entry = JournalStore.add({
      title: 't',
      blocks: [JournalHelpers.newBlock('p', { text: 'body' }), JournalHelpers.newBlock('p', { text: '' })],
    });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    // No focus event — activeTextareaRef is empty (picker-style insert).
    fireEvent.click(document.querySelector('.jrn-ebar-insert'));
    fireEvent.click(document.querySelector('[data-testid="open-rec"]'));
    fireEvent.click(document.querySelector('[data-testid="rec-save"]'));

    const saved = JournalStore.get(entry.id);
    expect(saved.blocks.map((b) => b.type)).toEqual(['p', 'audio', 'p']); // reused the blank p — no litter
  });
});

/* sweep v4 / v24 (data loss): onFileChosen belongs to the render in which the photo was
   picked, and the insert ran only after the async compressImage + put chain. insertBlockBelow
   built the new list from that render's `blocks` and set it whole, so anything typed, moved or
   deleted while the photo saved was replaced by the pre-pick snapshot, and the immediate save
   then wrote that snapshot to the store. The insert now builds on the live list. */
describe('JournalEditorScreen — an image insert keeps edits made while it saved (sweep v4/v24)', () => {
  function pickPhotoAndHold() {
    let finish;
    globalThis.JournalMediaStore.compressImage.mockImplementation(() => new Promise((res) => { finish = res; }));
    globalThis.JournalMediaStore.put.mockImplementation(() => Promise.resolve('m_img'));
    const input = document.querySelector('input[type="file"]');
    fireEvent.change(input, { target: { files: [new File(['x'], 'photo.jpg', { type: 'image/jpeg' })] } });
    expect(globalThis.JournalMediaStore.compressImage).toHaveBeenCalledTimes(1);
    // The photo lands later: compressImage, then put, then the insert.
    return async () => {
      await act(async () => {
        finish({ blob: new Blob(['y'], { type: 'image/jpeg' }), width: 10, height: 10 });
        await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      });
    };
  }

  it('text typed into the paragraph while the photo saved survives the insert, on screen and in the store', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'first' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const ta = document.querySelector('.jrn-block-textarea');
    ta.setSelectionRange(5, 5);
    fireEvent.focus(ta);

    const land = pickPhotoAndHold();
    fireEvent.change(ta, { target: { value: 'first, and a sentence typed meanwhile' } });
    await land();

    const saved = JournalStore.get(entry.id);
    expect(saved.blocks.map((b) => b.type)).toEqual(['p', 'image', 'p']);
    expect(saved.blocks[1].mediaId).toBe('m_img');
    expect(saved.blocks[0].text).toBe('first, and a sentence typed meanwhile');
    expect(document.querySelectorAll('.jrn-block-textarea')[0].value).toBe('first, and a sentence typed meanwhile');
  });

  it('who writes on while the photo saves is left where he is: at the end of the words, and in the title', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'first' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const ta = document.querySelector('.jrn-block-textarea'), title = document.querySelector('.jrn-editor-title');
    const at = () => [document.activeElement, document.activeElement.selectionStart];
    act(() => { ta.focus(); ta.setSelectionRange(5, 5); fireEvent.select(ta); });
    let land = pickPhotoAndHold();
    fireEvent.change(ta, { target: { value: 'first, and mo' } });
    act(() => { ta.setSelectionRange(13, 13); });
    await land();
    expect(at()).toEqual([ta, 13]);
    expect(JournalStore.get(entry.id).blocks.map((b) => b.type)).toEqual(['p', 'image', 'p']);

    globalThis.JournalMediaStore.compressImage.mockClear();
    land = pickPhotoAndHold();
    act(() => { title.focus(); });
    fireEvent.change(title, { target: { value: 'the la' } });
    await land();
    expect(at()[0]).toBe(title);
    cleanup();

    globalThis.JournalMediaStore.compressImage.mockClear();   // nothing written meanwhile: on, under the photo
    render(<JournalEditorScreen entryId={JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'first' })] }).id} onBack={() => {}} />);
    const again = document.querySelector('.jrn-block-textarea');
    act(() => { again.focus(); again.setSelectionRange(5, 5); fireEvent.select(again); });
    await pickPhotoAndHold()();
    expect(at()[0]).toBe(document.querySelectorAll('.jrn-block-textarea')[1]);
  });

  it('a block moved while the photo saved keeps its new place after the insert', async () => {
    const entry = JournalStore.add({
      title: 't',
      blocks: [JournalHelpers.newBlock('p', { text: 'A' }), JournalHelpers.newBlock('p', { text: 'B' })],
    });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);

    const land = pickPhotoAndHold();
    arrange();
    act(() => { fireEvent.keyDown(document.querySelectorAll('.jrn-block-drag-btn')[0], { key: 'ArrowDown' }); });
    await land();

    const saved = JournalStore.get(entry.id);
    expect(saved.blocks.map((b) => b.type === 'p' ? b.text : b.type)).toEqual(['B', 'A', 'image', '']);
    // The writing caret still lands in the new trailing paragraph below the photo.
    const tas = document.querySelectorAll('.jrn-block-textarea');
    expect(document.activeElement).toBe(tas[tas.length - 1]);
  });
});

/* 12-27 (a refuter's): photos that landed after he had left the app were in no copy of the library: after Chrome's clearing they stood in no
   entry, though their bytes were there. */
describe('JournalEditorScreen — a photo that lands behind another app goes into the copy', () => {
  afterEach(() => { delete globalThis.DataSafety; delete (/** @type {any} */ (document)).hidden; });

  it('once its entry is on the disk, the editor left or not; in front nothing more is copied', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'first' })] });
    const order = [];
    globalThis.DataSafety = { saveLatest: () => { order.push('copy'); } };
    const link = vi.spyOn(JournalStore, 'linkMediaWhenSaved').mockImplementation(async (ids) => { order.push('on the disk ' + ids.length); return ids; });
    globalThis.JournalMediaStore.compressImage.mockResolvedValue({ blob: new Blob(['y']), width: 1, height: 1 });
    globalThis.JournalMediaStore.put.mockResolvedValue('m_1');
    const land = async (/** @type {boolean} */ behind, /** @type {boolean} */ left) => {
      order.length = 0;
      render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      const input = document.querySelector('input[type="file"]');
      fireEvent.change(input, { target: { files: [new File(['x'], 'p.jpg')] } });
      Object.defineProperty(document, 'hidden', { value: behind, configurable: true });
      if (left) cleanup();
      await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
      cleanup();
      return order.join(', ');
    };
    expect(await land(true, false)).toMatch(/on the disk 1, copy/);
    expect(await land(true, true)).toMatch(/on the disk 1, copy/);
    expect(await land(false, false)).not.toMatch(/copy/);
    link.mockRestore();
  });
});

/* 12-27 (a refuter's): an update reloaded the page while the photo picker stood open, or while the photos were being made smaller, and none
   of them came into the entry, with nothing said. */
describe('JournalEditorScreen — an update waits for a photo', () => {
  const photo = () => [...document.querySelectorAll('.jrn-ebar button')].find((b) => /Photo/.test(b.textContent || ''));
  const input = () => /** @type {HTMLInputElement} */ (document.querySelector('input[type="file"]'));
  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.holdUpdateReload = holdUpdateReload;
    render(<JournalEditorScreen entryId={JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'first' })] }).id} onBack={() => {}} />);
  });
  afterEach(() => { vi.useRealTimers(); delete globalThis.holdUpdateReload; });

  it('from the tap on Photo until the last one picked is in the entry, the editor left meanwhile or not', async () => {
    for (const leave of [false, true]) {
      const done = [];
      globalThis.JournalMediaStore.compressImage.mockImplementation(() => new Promise((res) => { done.push(() => res({ blob: new Blob(['y']), width: 1, height: 1 })); }));
      globalThis.JournalMediaStore.put.mockImplementation(() => Promise.resolve('m_' + leave + done.length));
      fireEvent.pointerDown(photo()); fireEvent.click(photo());
      expect(updateHolds()).toEqual(['photo']);                       // the picker is open
      fireEvent.change(input(), { target: { files: [new File(['x'], '1.jpg'), new File(['x'], '2.jpg')] } });
      fireEvent.pointerDown(document.body);                            // he goes on in the entry
      if (leave) cleanup();
      for (let i = 0; i < 2; i++) { expect(updateHolds()).toEqual(['photo']); await act(async () => { done[i](); await vi.advanceTimersByTimeAsync(1); }); }
      await act(() => vi.advanceTimersByTimeAsync(600));
      expect(updateHolds()).toEqual([]);
      expect(JournalStore.all()[0].blocks.filter((b) => b.type === 'image').length).toBe(leave ? 4 : 2);
    }
  });

  it('and no longer than the picker is open when he picks none', async () => {
    fireEvent.click(photo());
    fireEvent(input(), new Event('cancel'));
    expect(updateHolds()).toEqual([]);
    const there = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    fireEvent.click(photo());                                          // a browser that says nothing about it
    fireEvent.pointerDown(document.body);                              // the picker was slow to come, and stands over the page now
    await act(() => vi.advanceTimersByTimeAsync(60000));
    expect(updateHolds()).toEqual(['photo']);
    there.mockReturnValue(true);
    fireEvent.pointerDown(document.body);
    await act(() => vi.advanceTimersByTimeAsync(9000));
    expect(updateHolds(), 'they may still be on their way').toEqual(['photo']);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(updateHolds()).toEqual([]);
    there.mockRestore();
  });

  it('a touch of the page between the tap on Photo and the photos does not let it go', async () => {
    globalThis.JournalMediaStore.compressImage.mockImplementation(() => Promise.resolve({ blob: new Blob(['y']), width: 1, height: 1 }));
    globalThis.JournalMediaStore.put.mockImplementation(() => Promise.resolve('m_1'));
    fireEvent.click(photo());
    fireEvent.pointerDown(document.body);
    await act(() => vi.advanceTimersByTimeAsync(4000));
    expect(updateHolds()).toEqual(['photo']);
    fireEvent.change(input(), { target: { files: [new File(['x'], '1.jpg')] } });
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(updateHolds()).toEqual([]);
    expect(JournalStore.all()[0].blocks.filter((b) => b.type === 'image').length).toBe(1);
  });
});

/* 12-23: each photo went directly under the paragraph the caret goes back to, so three of them stood last one first.
   What is put in keeps the order it was put in, and several photos can be picked at once. */
describe('JournalEditorScreen — what is put in stands in the order it was put in', () => {
  const pick = async (...names) => {
    globalThis.JournalMediaStore.compressImage.mockImplementation((f) => Promise.resolve({ blob: f, width: 10, height: 10 }));
    globalThis.JournalMediaStore.put.mockImplementation((rec) => (rec.blob.name === 'bad' ? Promise.reject(new Error('decode failed')) : Promise.resolve('m_' + rec.blob.name)));
    await act(async () => {
      fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: names.map((n) => new File(['x'], n, { type: 'image/jpeg' })) } });
      for (let i = 0; i < 30; i++) await Promise.resolve();
    });
  };
  const open = (texts) => {
    const entry = JournalStore.add({ title: 't', blocks: texts.map((text) => JournalHelpers.newBlock('p', { text })) });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    fireEvent.focus(document.querySelector('.jrn-block-textarea'));
    return () => JournalStore.get(entry.id).blocks.map((b) => b.type === 'p' ? b.text : b.mediaId);
  };

  it('three photos, one after another, under the words', async () => {
    const now = open(['words', 'more words']);
    await pick('a'); await pick('b'); await pick('c');
    expect(now()).toEqual(['words', 'm_a', 'm_b', 'm_c', 'more words']);
  });

  it('three picked at once; one that cannot be read is told of and the others stay', async () => {
    const now = open(['words']);
    expect(document.querySelector('input[type="file"]').multiple).toBe(true);
    await pick('a', 'bad', 'c');
    expect(now()).toEqual(['words', 'm_a', 'm_c', '']);
  });

  it('with the caret in an empty paragraph they stand above it, and the writing goes on below them', async () => {
    const now = open(['', 'words']);
    await pick('a'); await pick('b');
    expect(now()).toEqual(['m_a', 'm_b', '', 'words']);
    expect(document.activeElement).toBe(document.querySelectorAll('.jrn-block-textarea')[0]);
    fireEvent.change(document.activeElement, { target: { value: 'below' } });
    await pick('c');
    expect(now()).toEqual(['m_a', 'm_b', 'below', 'm_c', 'words']);
  });
});

/* h1104-16: a photo picked just before leaving. Done or Back while the photo compressed
   and saved unmounted the editor, setBlocks was a no-op, and the stored photo, named by no
   entry, was swept as an orphan at the next launch. It now goes into the stored entry. */
describe('JournalEditorScreen — a photo picked just before leaving is kept (h1104-16)', () => {
  /** Pick a photo whose store write is held until the returned function lands it (or fails it). */
  function pickPhotoHeld() {
    let finish, fail;
    globalThis.JournalMediaStore.compressImage.mockImplementation(() => Promise.resolve({ blob: new Blob(['y'], { type: 'image/jpeg' }), width: 10, height: 10 }));
    globalThis.JournalMediaStore.put.mockImplementation(() => new Promise((res, rej) => { finish = res; fail = rej; }));
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'photo.jpg', { type: 'image/jpeg' })] } });
    const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
    return {
      land: async (mid) => { await flush(); finish(mid); await flush(); },
      failIt: async () => { await flush(); fail(new Error('decode failed')); await flush(); },
    };
  }

  it('Done while the photo saved: the stored entry holds it, above the trailing paragraph', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'words' }), JournalHelpers.newBlock('p', { text: '' })] });
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const photo = pickPhotoHeld();
    unmount();
    await photo.land('m_late');
    const saved = JournalStore.get(entry.id);
    expect(saved.blocks.map((b) => b.type === 'p' ? b.text : b.type)).toEqual(['words', 'image', '']);
    expect(saved.blocks[1].mediaId).toBe('m_late');
  });

  it('a new entry whose only content is that photo is not pruned on exit, and holds the photo', async () => {
    const entry = JournalStore.add();
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const photo = pickPhotoHeld();
    unmount();
    expect(JournalStore.get(entry.id)).not.toBeNull();
    await photo.land('m_first');
    expect(JournalStore.get(entry.id).blocks.some((b) => b.type === 'image' && b.mediaId === 'm_first')).toBe(true);
  });

  it('the photo failing after the exit prunes the entry it kept blank', async () => {
    const entry = JournalStore.add();
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const photo = pickPhotoHeld();
    unmount();
    await photo.failIt();
    expect(JournalStore.get(entry.id)).toBeNull();
  });

  it('the entry deleted meanwhile: nothing is written back', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'words' })] });
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const photo = pickPhotoHeld();
    unmount();
    JournalStore.remove(entry.id);
    await photo.land('m_gone');
    expect(JournalStore.get(entry.id)).toBeNull();
  });
});

/* ────────────────────────────────────────────────────────────────────────
   Wave 0 journal UX fixes (P1-5 / P1-6 / P1-7).

   P1-6  The editor used to register a BARE setShowRec(false) as the modal-
         registry dismiss for the recording sheet — hardware back mid-take
         destroyed the recording without the discard confirm. The sheet now
         registers itself (JournalRecordingSheet), so the editor must not
         register anything for it.

   P1-7  JournalStore.add() fires on the New-Entry tap, so backing out of a
         blank entry left an empty "Untitled" card. The unmount flush now
         PRUNES: blank title + no block content → remove (skipStats), and
         the first-save stats marker + JRNL-1 draft for that entry die too.

   P1-5  Stats were recorded on the New-Entry tap, before a word was
         written. They now wait for the FIRST NON-EMPTY SAVE,
         handed off via the 'vot-journal-new-entry-stats' localStorage
         marker that createAndEditJournal leaves.
   ──────────────────────────────────────────────────────────────────────── */

var JRN_STATS_MARKER_KEY = 'vot-journal-new-entry-stats'; // mirrors JournalEditorScreen.jsx / use-journal-mutations.js

describe('JournalEditorScreen — P1-6: no bare registry dismiss for the recording sheet', () => {
  beforeEach(() => { modalRegistry._reset(); });
  afterEach(() => { modalRegistry._reset(); });

  it('opening the recording sheet registers NOTHING from the editor (the sheet self-registers)', () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'x' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);

    fireEvent.click(document.querySelector('.jrn-ebar-insert'));            // openInsertSheet
    fireEvent.click(document.querySelector('[data-testid="open-rec"]')); // handleInsertAudio → showRec

    // The stubbed JournalRecordingSheet doesn't register itself, so anything
    // here would be the EDITOR's old bare setShowRec(false) — the P1-6 bug.
    expect(modalRegistry.openIds()).not.toContain('journal-recording-sheet');
  });
});

describe('JournalEditorScreen — P1-7: blank entries prune on exit', () => {
  it('a new entry opens with the caret in its text; one opened again does not take the focus', () => {
    const e = JournalStore.add();
    window.navHandoff = navHandoff;
    navHandoff.set('journalNewEntry', e.id);
    const { container, unmount } = render(<JournalEditorScreen entryId={e.id} onBack={() => {}} />);
    expect(document.activeElement).toBe(container.querySelector('.jrn-block-textarea'));
    fireEvent.change(document.activeElement, { target: { value: 'Grace for today.' } });
    unmount();
    const again = render(<JournalEditorScreen entryId={e.id} onBack={() => {}} />);
    expect(again.container.querySelector('.jrn-block-textarea').value).toBe('Grace for today.');
    expect(document.activeElement).toBe(document.body);
    delete window.navHandoff;
  });

  it('backing out of a blank new entry REMOVES it (no empty Untitled card)', () => {
    const entry = JournalStore.add(); // exactly what the New-Entry flow creates
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);

    unmount(); // Done/back without writing a word

    expect(JournalStore.get(entry.id)).toBeNull();
  });

  it('an entry with body text survives the unmount flush', () => {
    const entry = JournalStore.add({ title: '', blocks: [JournalHelpers.newBlock('p', { text: 'real words' })] });
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    unmount();
    expect(JournalStore.get(entry.id)).not.toBeNull();
  });

  it('a TITLE alone is content — the entry is kept', () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: '' })] });
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    unmount();
    expect(JournalStore.get(entry.id)).not.toBeNull();
  });

  it('a plan day note left as it opened is pruned even after Done (Done does not count its title)', () => {
    const entry = JournalStore.add({ title: 'Psalms · Day 3' });
    localStorage.setItem('vot-journal-new-entry-stats', entry.id);
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const done = Array.from(document.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Done');
    fireEvent.click(done);
    unmount();
    expect(JournalStore.get(entry.id)).toBeNull();
    expect(localStorage.getItem('vot-journal-new-entry-stats')).toBeNull();
  });

  // ov3-write: "Write in your journal" opens an entry with the page's card in it.
  describe('an entry begun about a page, with its card', () => {
    const begin = () => {
      const entry = JournalStore.add({ blocks: [JournalHelpers.newBlock('chapter-card', { bookId: 'john', chapter: 15 }), ...JournalHelpers.defaultBlocks()] });
      localStorage.setItem('vot-journal-new-entry-stats', entry.id);
      window.navHandoff = navHandoff;
      navHandoff.set('journalNewEntry', entry.id);
      return entry;
    };
    afterEach(() => { navHandoff.take('journalNewEntry'); delete window.navHandoff; });
    it('the caret is under the card; left without a word it is gone, Done or not', () => {
      const entry = begin();
      const { container, unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      expect(document.activeElement).toBe(container.querySelector('.jrn-block-textarea'));
      expect(document.activeElement.placeholder).toBe('Start writing…');
      expect(container.querySelector('.jrn-saved')).toBeNull();
      fireEvent.click([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Done'));
      unmount();
      expect(JournalStore.get(entry.id)).toBeNull();
      expect(localStorage.getItem('vot-journal-new-entry-stats')).toBeNull();
    });
    it('with a word of his own it is kept, card and all', () => {
      const entry = begin();
      const { container, unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      fireEvent.change(container.querySelector('.jrn-block-textarea'), { target: { value: 'Abide.' } });
      unmount();
      expect(JournalStore.get(entry.id).blocks.map((b) => b.type)).toEqual(['chapter-card', 'p']);
      expect(JournalStore.get(entry.id).blocks[1].text).toBe('Abide.');
    });
    it('gone on with from the same page: the caret stands after its last words, once', () => {
      const entry = JournalStore.add({ blocks: [JournalHelpers.newBlock('chapter-card', { bookId: 'john', chapter: 15 }), JournalHelpers.newBlock('p', { text: 'Abide.' }), JournalHelpers.newBlock('p', { text: 'And bear fruit.' })] });
      window.navHandoff = navHandoff;
      navHandoff.set('journalNewEntry', entry.id);
      navHandoff.set('journalWriteOn', entry.id);
      const { container, unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      expect(document.activeElement).toBe([...container.querySelectorAll('.jrn-block-textarea')].pop());
      expect(document.activeElement.selectionStart).toBe('And bear fruit.'.length);
      unmount();
      expect(JournalStore.get(entry.id).updated).toBe(entry.updated);
      render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      expect(document.activeElement).toBe(document.body);
    });
    it('a card he put in an entry himself is his: opened and left, it stays', () => {
      const entry = JournalStore.add({ blocks: [JournalHelpers.newBlock('chapter-card', { bookId: 'john', chapter: 15 })] });
      render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />).unmount();
      expect(JournalStore.get(entry.id)).not.toBeNull();
    });
  });

  it('an entry that is ONLY a voice memo (no text) is content — kept', () => {
    const entry = JournalStore.add({ title: '', blocks: [JournalHelpers.newBlock('audio', { mediaId: 'm_1', duration: 3 })] });
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    unmount();
    expect(JournalStore.get(entry.id)).not.toBeNull();
  });

  it("the title field says it is optional, as Citation and Caption do (an untitled entry is kept as 'Untitled')", () => {
    const entry = JournalStore.add({ title: '', blocks: [JournalHelpers.newBlock('p', { text: 'x' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    expect(document.querySelector('.jrn-editor-title').getAttribute('placeholder')).toBe('Title (optional)');
  });

  // id-datasafe 178: later text blocks had no placeholder and no name a screen reader could tell apart.
  it('every text block invites more and is named by its place', () => {
    const entry = JournalStore.add({ title: 't', blocks: [
      JournalHelpers.newBlock('p', { text: '' }), JournalHelpers.newBlock('h2', { text: '' }), JournalHelpers.newBlock('p', { text: '' }),
    ] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const tas = [...document.querySelectorAll('.jrn-block-textarea')];
    expect(tas.map((t) => t.getAttribute('aria-label'))).toEqual(['Paragraph 1', 'Heading 1', 'Paragraph 2']);
    expect(tas.map((t) => t.getAttribute('placeholder'))).toEqual(['Start writing…', 'Heading', 'Keep writing…']);
  });

  // id-datasafe 126: a voice memo had no caption field in the editor (only a photo did).
  it('a voice memo takes a caption, saved with the block', () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('audio', { mediaId: 'm_1', duration: 3 })] });
    const { getByLabelText, unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const field = getByLabelText('Voice note caption');
    fireEvent.change(field, { target: { value: 'Morning walk' } });
    fireEvent.blur(field);
    unmount();
    const saved = JournalStore.get(entry.id);
    expect(saved.blocks.find((b) => b.type === 'audio').caption).toBe('Morning walk');
  });

  /* intuit-fix #68: the bar's fourth tool sat half off-screen ("Exc…"), and a voice note's delete was a trash can
     where every other block wears an ×. */
  it('(intuit-fix #68) the bar\'s Excerpt is an icon with its name; every block deletes with the same ×', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'a' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const ex = document.querySelector('.jrn-ebar-excerpt');
    expect(ex.getAttribute('aria-label')).toBe('Excerpt');
    expect(ex.textContent).toBe('');
    arrange();
    const blockX = document.querySelector('.jrn-block-del-btn svg').innerHTML;
    const had = window.JournalMediaStore;
    window.JournalMediaStore = { objectUrl: () => Promise.resolve('blob:memo'), get: () => Promise.resolve(null) };
    try {
      await act(async () => { render(<JournalAudioBlock mediaId="m1" duration={3} editable onRequestDelete={() => {}} />); });
      expect(document.querySelector('.jrn-aud-delete svg').innerHTML).toBe(blockX);
    } finally { window.JournalMediaStore = had; }
  });

  it('the prune clears a stale JRNL-1 draft for the removed entry', () => {
    const entry = JournalStore.add();
    // A background draft for this entry that a kill prevented from saving.
    localStorage.setItem('vot-journal-draft', JSON.stringify({
      entryId: entry.id, title: '', blocks: [JournalHelpers.newBlock('p', { text: '' })], mood: null,
      ts: (entry.updated || 0) + 5000,
    }));
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    unmount();
    expect(JournalStore.get(entry.id)).toBeNull();
    expect(localStorage.getItem('vot-journal-draft')).toBeNull(); // no orphan draft for a dead entry
  });
});

/* v05-05 — opening an old entry must not re-date it. The editor flushes on
   every blur, background (pagehide / visibilitychange:hidden), unmount and
   auto-save tick, and each flush called JournalStore.update unconditionally,
   which stamps `updated` to now. The hub dates and sorts its cards by
   `updated`, so Edit -> Back with no change, or switching apps with the editor
   open, showed a year-old entry with today's date at the top of the list. */
describe('JournalEditorScreen — v05-05: leaving an entry unchanged keeps its date', () => {
  const YEAR_AGO = Date.now() - 365 * 24 * 3600 * 1000;
  const oldEntry = () => JournalStore.add({
    title: 'Old thoughts', created: YEAR_AGO, updated: YEAR_AGO,
    blocks: [JournalHelpers.newBlock('p', { text: 'written last year' })],
  });

  it('Edit -> Back with no change keeps the old date', () => {
    const entry = oldEntry();
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    unmount();
    expect(JournalStore.get(entry.id).updated).toBe(YEAR_AGO);
  });

  it('switching apps with the editor open keeps the old date', () => {
    const entry = oldEntry();
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(JournalStore.get(entry.id).updated).toBe(YEAR_AGO);
  });

  it('leaving the title or a paragraph without typing keeps the old date', () => {
    const entry = oldEntry();
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    fireEvent.blur(document.querySelector('.jrn-editor-title'));
    fireEvent.blur(document.querySelector('.jrn-block-textarea'));
    expect(JournalStore.get(entry.id).updated).toBe(YEAR_AGO);
  });

  it('typing and then undoing it keeps the old date, through the auto-save too', () => {
    vi.useFakeTimers();
    try {
      const entry = oldEntry();
      const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      const ta = document.querySelector('.jrn-block-textarea');
      fireEvent.change(ta, { target: { value: 'written last year!' } });
      fireEvent.change(ta, { target: { value: 'written last year' } });
      act(() => { vi.advanceTimersByTime(1500); });   // the 1.2 s auto-save runs
      unmount();
      expect(JournalStore.get(entry.id).updated).toBe(YEAR_AGO);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a real edit still saves the words and re-dates the entry', () => {
    const entry = oldEntry();
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'and again today' } });
    unmount();
    const saved = JournalStore.get(entry.id);
    expect(saved.blocks.find((b) => b.type === 'p').text).toBe('and again today');
    expect(saved.updated).toBeGreaterThan(YEAR_AGO);
  });

  it('a recovered background draft is still written on Back (its words never reached the store)', () => {
    const entry = oldEntry();
    localStorage.setItem('vot-journal-draft', JSON.stringify({
      entryId: entry.id, title: 'Old thoughts',
      blocks: [JournalHelpers.newBlock('p', { text: 'the words a kill lost' })], mood: null,
      ts: Date.now(),
    }));
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    unmount();
    expect(JournalStore.get(entry.id).blocks.find((b) => b.type === 'p').text).toBe('the words a kill lost');
  });
});

describe('JournalEditorScreen — P1-5: stats wait for the first non-empty save', () => {
  afterEach(() => {
    delete globalThis.JournalStatsStore;
  });

  it('records stats on the FIRST non-empty save, exactly once', () => {
    const entry = JournalStore.add();
    localStorage.setItem(JRN_STATS_MARKER_KEY, entry.id); // the createAndEditJournal handoff
    const recordNewEntry = vi.fn();
    globalThis.JournalStatsStore = { recordNewEntry, recordDeletion: vi.fn() };
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    // The bug: stats recorded at New-Entry tap time. Here, nothing has been
    // written yet, so nothing may have recorded.
    expect(recordNewEntry).not.toHaveBeenCalled();

    const ta = document.querySelector('.jrn-block-textarea');
    fireEvent.change(ta, { target: { value: 'first words' } });
    // pagehide drives the synchronous commitSave flush (no debounce wait) —
    // the same proven J2 path as the data-safety tests above.
    act(() => { window.dispatchEvent(new Event('pagehide')); });

    expect(recordNewEntry).toHaveBeenCalledTimes(1);
    expect(recordNewEntry).toHaveBeenCalledWith(entry.created);
    expect(localStorage.getItem(JRN_STATS_MARKER_KEY)).toBeNull(); // marker consumed

    // A later save (the unmount flush) does NOT re-record.
    cleanup();
    expect(recordNewEntry).toHaveBeenCalledTimes(1);
  });

  it('a blank entry records NO stats — and the prune neither decrements stats nor leaves the marker', () => {
    const entry = JournalStore.add();
    localStorage.setItem(JRN_STATS_MARKER_KEY, entry.id);
    const recordNewEntry = vi.fn(() => []);
    const recordDeletion = vi.fn();
    globalThis.JournalStatsStore = { recordNewEntry, recordDeletion };

    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    unmount(); // back out without writing

    expect(JournalStore.get(entry.id)).toBeNull();
    expect(recordNewEntry).not.toHaveBeenCalled();  // never counted in the first place
    expect(recordDeletion).not.toHaveBeenCalled();  // skipStats — no phantom decrement
    expect(localStorage.getItem(JRN_STATS_MARKER_KEY)).toBeNull();
  });

  it('W16 refuter: an entry whose stats were recorded, then emptied and pruned, gives its count back', () => {
    const entry = JournalStore.add();
    localStorage.setItem(JRN_STATS_MARKER_KEY, entry.id);
    const recordNewEntry = vi.fn();
    const recordDeletion = vi.fn();
    globalThis.JournalStatsStore = { recordNewEntry, recordDeletion };
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const ta = document.querySelector('.jrn-block-textarea');
    fireEvent.change(ta, { target: { value: 'first words' } });
    act(() => { window.dispatchEvent(new Event('pagehide')); });   // saved: counted
    expect(recordNewEntry).toHaveBeenCalledTimes(1);
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: '' } });
    unmount();                                                      // blank again: pruned

    expect(JournalStore.get(entry.id)).toBeNull();
    expect(recordDeletion).toHaveBeenCalledTimes(1);
  });

  it('a marker naming a DIFFERENT entry never triggers recording here', () => {
    const entry = JournalStore.add({ title: 'old entry', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    localStorage.setItem(JRN_STATS_MARKER_KEY, 'j_someone_else_999');
    const recordNewEntry = vi.fn(() => []);
    globalThis.JournalStatsStore = { recordNewEntry, recordDeletion: vi.fn() };

    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const ta = document.querySelector('.jrn-block-textarea');
    fireEvent.change(ta, { target: { value: 'edited body' } });
    act(() => { window.dispatchEvent(new Event('pagehide')); }); // synchronous commitSave

    expect(recordNewEntry).not.toHaveBeenCalled();
    expect(localStorage.getItem(JRN_STATS_MARKER_KEY)).toBe('j_someone_else_999'); // not consumed by us
    localStorage.removeItem(JRN_STATS_MARKER_KEY);
  });
});

/* a11y (axe page-has-heading-one, 2026-09-27): the editor was the one screen
   in the audit walk with no level-one heading, so a screen reader's heading
   list was empty on it. The heading is visually hidden: nothing on screen moves. */
describe('JournalEditorScreen — the screen has a heading', () => {
  it('carries one visually hidden level-one heading', () => {
    const entry = JournalStore.add({ title: 'orig', blocks: [JournalHelpers.newBlock('p', { text: 'first' })] });
    const { container } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const h1s = container.querySelectorAll('h1');
    expect(h1s.length).toBe(1);
    expect(h1s[0].textContent).toBe('Journal entry');
    expect(h1s[0].classList.contains('sr-only')).toBe(true);
  });
});

/* ds5 s20.3 (idea sweep 2026-10-22): the 'Saved' chip said Saved straight after a fire-and-forget
   update, so a write that failed in IndexedDB still showed success. It now waits on whenSaved. */
describe("JournalEditorScreen — the 'Saved' chip waits for the write (ds5 s20.3)", () => {
  let realWhenSaved;
  beforeEach(() => {
    realWhenSaved = JournalStore.whenSaved;
    globalThis.LibraryNav = (props) => props.leftExtras;
  });
  afterEach(() => { JournalStore.whenSaved = realWhenSaved; });
  const chip = () => document.querySelector('.jrn-saved-ind').textContent;

  it("says 'Not saved' when the store's write fails, and 'Saved' once one lands", async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    JournalStore.whenSaved = () => Promise.resolve(false);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'edited' } });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); });
    expect(chip()).toBe('Not saved');
    JournalStore.whenSaved = () => Promise.resolve(true);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'edited again' } });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); });
    expect(chip()).toBe('Saved');
  });

  it('a blank page says nothing of being saved and offers nothing to arrange; its first words bring both', async () => {
    const entry = JournalStore.add({ title: '', blocks: [JournalHelpers.newBlock('p', { text: '' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    expect(document.querySelector('.jrn-saved-ind')).toBe(null);
    const canArrange = () => {
      fireEvent.click(document.querySelector('button[aria-label="Entry options"]'));
      const has = [...document.querySelectorAll('button')].some((b) => /Move or delete parts/.test(b.textContent || ''));
      act(() => { modalRegistry.peek().dismiss(); });
      return has;
    };
    expect(canArrange()).toBe(false);
    expect(document.querySelector('.jrn-block .jrn-grow').getAttribute('data-rep')).toBe('Start writing…');   // the page's own height for its invitation
    JournalStore.whenSaved = () => Promise.resolve(true);
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'In the morning' } });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); });
    expect(chip()).toBe('Saved');
    expect(canArrange()).toBe(true);
  });

  it("the menu calls an entry without a title by its first words, as the list and the opened entry do", () => {
    const entry = JournalStore.add({ title: '', blocks: [JournalHelpers.newBlock('p', { text: 'The lake lay **still**.' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const named = () => {
      fireEvent.click(document.querySelector('button[aria-label="Entry options"]'));
      const name = document.querySelector('.ui-sheet-title').textContent;
      act(() => { modalRegistry.peek().dismiss(); });
      return name;
    };
    expect(named()).toBe('The lake lay still.');
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'The wind rose.' } });
    expect(named()).toBe('The wind rose.');   // as it stands on the page, saved or not
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'By the lake' } });
    expect(named()).toBe('By the lake');
  });

  // lw-check-7 #12 (TalkBack): the chip itself was role=status, so every autosave pause while typing said
  // "Saving… Saved". Only a failure, and the 'Saved' that clears it, are said; the chip stays readable.
  it("says nothing on an ordinary save; says 'Not saved' and the 'Saved' after it", async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const said = () => [...document.querySelectorAll('[role=status]')].map((e) => e.textContent).filter(Boolean).join('|');
    expect(document.querySelector('.jrn-saved-ind').getAttribute('role')).toBe(null);
    JournalStore.whenSaved = () => Promise.resolve(true);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'a' } });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); });
    expect(chip()).toBe('Saved');
    expect(said()).toBe('');
    JournalStore.whenSaved = () => Promise.resolve(false);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'b' } });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); });
    expect(said()).toBe('Not saved');
    JournalStore.whenSaved = () => Promise.resolve(true);
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'c' } });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); });
    expect(said()).toBe('Saved');
  });

  // Refuter b34-r1: an older write landing must not say 'Saved' over a newer edit not yet written.
  it("an older write's answer does not mark a newer, unwritten edit 'Saved'", async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const pending = [];   // the draft logic asks whenSaved too: land every write the first save started
    JournalStore.whenSaved = () => new Promise((res) => { pending.push(res); });
    const landFirst = () => pending.splice(0).forEach((res) => res(true));
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'first' } });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); });
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'second' } });   // debounce pending
    await act(async () => { landFirst(); await Promise.resolve(); await Promise.resolve(); });
    expect(chip()).toBe('Saving…');
  });

  // ds5 b34 re-check (Opus refuter 10-23): the store retries a failed write by itself; once that
  // retry lands, the chip must not keep saying 'Not saved' over a saved entry.
  it("turns 'Not saved' into 'Saved' when the store's own retry lands, with no new edit", async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      JournalStore.whenSaved = () => Promise.resolve(false);
      fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'edited' } });
      await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); await Promise.resolve(); });
      expect(chip()).toBe('Not saved');
      // Let the editor's own debounced save run (and fail) first: only the store's retry is left.
      await act(async () => { vi.advanceTimersByTime(3000); await Promise.resolve(); await Promise.resolve(); });
      expect(chip()).toBe('Not saved');
      // The store's retry: a new write, and it lands.
      /** @type {any} */ (JournalStore)._lastWrite = Promise.resolve();
      JournalStore.whenSaved = () => Promise.resolve(true);
      await act(async () => { vi.advanceTimersByTime(2100); await Promise.resolve(); await Promise.resolve(); });
      expect(chip()).toBe('Saved');
    } finally { vi.useRealTimers(); }
  });

  it("who writes without a pause is saved all the same, never more than two seconds behind; the chip says 'Saved' at the pause", async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      JournalStore.whenSaved = () => Promise.resolve(true);
      for (let i = 1; i <= 30; i++) {   // a key every 0.5 s, for 15 s
        fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'word ' + i } });
        await act(async () => { vi.advanceTimersByTime(500); await Promise.resolve(); });
        if (i === 3) expect(JournalStore.get(entry.id).title).toBe('t');
        if (i > 5) expect(Number(JournalStore.get(entry.id).title.slice(5))).toBeGreaterThanOrEqual(i - 5);
        expect(chip()).toBe('Saving…');
      }
      await act(async () => { vi.advanceTimersByTime(800); await Promise.resolve(); await Promise.resolve(); });
      expect(JournalStore.get(entry.id).title).toBe('word 30');
      expect(chip()).toBe('Saved');
    } finally { vi.useRealTimers(); }
  });

  it('the words are in the draft a beat after a key, before any save; once saved it is durable, so an entry deleted later stays deleted', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const draft = () => (JSON.parse(localStorage.getItem('vot-journal-draft') || '{"drafts":{}}').drafts)[entry.id];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      JournalStore.whenSaved = () => Promise.resolve(true);
      for (let i = 1; i <= 10; i++) {   // a key every 0.1 s
        fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'x'.repeat(i) } });
        await act(async () => { vi.advanceTimersByTime(100); });
        if (i > 3) expect(draft().blocks[0].text.length).toBeGreaterThanOrEqual(i - 3);
      }
      expect(JournalStore.get(entry.id).blocks[0].text).toBe('body');
      expect(draft().durable).toBeUndefined();
      await act(async () => { vi.advanceTimersByTime(1300); await Promise.resolve(); await Promise.resolve(); });
      expect(JournalStore.get(entry.id).blocks[0].text).toBe('x'.repeat(10));
      expect(draft()).toMatchObject({ durable: true });
      unmount();
      JournalStore.remove(entry.id);
      restoreJournalDrafts();
      expect(JournalStore.get(entry.id)).toBeFalsy();
    } finally { vi.useRealTimers(); }
  });

  // 2026-12-27: a page that goes writes no draft of words the disk holds. These it held once, and a save of others is on its way there.
  it('a change taken back as the page goes: the draft has the words as they stand, whatever the save before it does', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    const type = (/** @type {string} */ value) => fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value } });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      JournalStore.whenSaved = () => Promise.resolve(true);
      render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      JournalStore.whenSaved = () => new Promise(() => {});
      type('body, and a slip'); await act(async () => { vi.advanceTimersByTime(1300); await Promise.resolve(); });
      expect(JournalStore.get(entry.id).blocks[0].text).toBe('body, and a slip');
      type('body');
      act(() => { window.dispatchEvent(new Event('pagehide')); });
      const draft = JSON.parse(localStorage.getItem('vot-journal-draft')).drafts[entry.id];
      expect(draft.blocks[0].text).toBe('body');
      expect(draft.durable).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });

  it('a draft says how the page last saw the entry only where that is known to be on the disk: on a full phone the words typed are all there is', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    const draft = () => (JSON.parse(localStorage.getItem('vot-journal-draft') || '{"drafts":{}}').drafts)[entry.id];
    const beat = async (/** @type {number} */ ms) => { await act(async () => { vi.advanceTimersByTime(ms); await Promise.resolve(); await Promise.resolve(); }); };
    const type = (/** @type {string} */ value) => fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value } });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      JournalStore.whenSaved = () => Promise.resolve(true);
      render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      await beat(0);
      type('body, more'); await beat(400);
      expect(draft().was.blocks[0].text).toBe('body');
      await beat(1300);   // saved, and on the disk
      type('body, more, and more'); await beat(400);
      expect(draft().was.blocks[0].text).toBe('body, more');
      JournalStore.whenSaved = () => Promise.resolve(false);
      await beat(1300);   // saved, and not on the disk
      type('body, more, and more, and the last'); await beat(400);
      expect(draft().was).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });

  it('left within a beat of a key: nothing is written down after that, and an entry deleted later stays deleted', async () => {
    const leaveAndDelete = async (/** @type {any} */ entry, /** @type {() => void} */ key) => {
      const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
      try {
        JournalStore.whenSaved = () => Promise.resolve(true);
        key();
        unmount();
        const kept = JournalStore.get(entry.id);
        await act(async () => { vi.advanceTimersByTime(2000); await Promise.resolve(); await Promise.resolve(); });
        if (kept) JournalStore.remove(entry.id);
        restoreJournalDrafts();
        expect(JournalStore.get(entry.id)).toBeFalsy();
        return kept;
      } finally { vi.useRealTimers(); }
    };
    const type = (/** @type {string} */ value) => () => { fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value } }); };
    const written = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    expect((await leaveAndDelete(written, type('the last words'))).blocks[0].text).toBe('the last words');
    // One with only the title it was given goes on leaving, and stays gone.
    const given = JournalStore.add({ title: 'Morning of day 3', blocks: [JournalHelpers.newBlock('p')] });
    localStorage.setItem('vot-journal-new-entry-stats', given.id);
    expect(await leaveAndDelete(given, () => { type('x')(); type('')(); })).toBeFalsy();
  });

  it('left and deleted at once: neither of its two timers comes after that, and no draft of it is written again', async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    const { unmount } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      JournalStore.whenSaved = () => Promise.resolve(true);
      fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'the last words' } });
      unmount();
      expect(JournalStore.get(entry.id).blocks[0].text).toBe('the last words');
      JournalStore.remove(entry.id);
      clearJournalDraft(entry.id);   // as the Journal's list and the opened entry do
      for (const ms of [300, 900, 1500]) {   // past the draft's quarter second, the save's pause, its two seconds
        await act(async () => { vi.advanceTimersByTime(ms); await Promise.resolve(); await Promise.resolve(); });
        expect(localStorage.getItem('vot-journal-draft') || '').not.toContain(entry.id);
      }
      restoreJournalDrafts();
      expect(JournalStore.get(entry.id)).toBeFalsy();
    } finally { vi.useRealTimers(); }
  });

  // id-datasafe 76: before the store loads (or while writes are fenced) a save is only queued,
  // and whenSaved answers true for an older write: the chip must keep 'Saving…' until it settles.
  it("keeps 'Saving…' while the store has not loaded or is fenced, then says 'Saved'", async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const ready = JournalStore.isReady;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      JournalStore.whenSaved = () => Promise.resolve(true);
      JournalStore.isReady = () => false;
      fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'edited' } });
      await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); await Promise.resolve(); });
      expect(chip()).toBe('Saving…');
      await act(async () => { vi.advanceTimersByTime(5000); await Promise.resolve(); await Promise.resolve(); });
      expect(chip()).toBe('Saving…');
      JournalStore.isReady = ready;
      globalThis.isStoreWriteFenced = () => true;
      await act(async () => { vi.advanceTimersByTime(2100); await Promise.resolve(); await Promise.resolve(); });
      expect(chip()).toBe('Saving…');
      delete globalThis.isStoreWriteFenced;
      await act(async () => { vi.advanceTimersByTime(2100); await Promise.resolve(); await Promise.resolve(); });
      expect(chip()).toBe('Saved');
    } finally {
      JournalStore.isReady = ready;
      delete globalThis.isStoreWriteFenced;
      vi.useRealTimers();
    }
  });

  // Refuter r1 (id-datasafe 76): the fence can rise while the write waits on its lock; the write
  // then resolves unwritten and whenSaved says true.
  it("a write the fence stopped while it waited is not 'Saved'", async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const pending = [];
    JournalStore.whenSaved = () => new Promise((res) => { pending.push(res); });
    try {
      fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'edited' } });
      await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); });
      globalThis.isStoreWriteFenced = () => true;
      await act(async () => { pending.splice(0).forEach((res) => res(true)); await Promise.resolve(); await Promise.resolve(); });
      expect(chip()).toBe('Saving…');
    } finally { delete globalThis.isStoreWriteFenced; }
  });

  // Refuter r1 (id-datasafe 76): an entry opened before the store loaded lives only in its queue.
  it("opens on 'Saving…' while the store has not loaded, and says 'Saved' once it has", async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    const ready = JournalStore.isReady;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      JournalStore.whenSaved = () => Promise.resolve(true);
      JournalStore.isReady = () => false;
      render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      expect(chip()).toBe('Saving…');
      JournalStore.isReady = ready;
      await act(async () => { vi.advanceTimersByTime(2100); await Promise.resolve(); await Promise.resolve(); });
      expect(chip()).toBe('Saved');
    } finally {
      JournalStore.isReady = ready;
      vi.useRealTimers();
    }
  });

  it("keeps 'Saving…' while the write is still in flight", async () => {
    const entry = JournalStore.add({ title: 't', blocks: [JournalHelpers.newBlock('p', { text: 'body' })] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    JournalStore.whenSaved = () => new Promise(() => {});
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'edited' } });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await Promise.resolve(); });
    expect(chip()).toBe('Saving…');
  });
});

// A save the unmount flush started can land after the file's globals are gone (with fake-indexeddb the
// write really lands, later on a loaded run). Its durability wait asked the GLOBAL JournalStore whether
// the store had settled, so it threw "JournalStore is not defined" from a .then: an unhandled rejection,
// which fails the whole vitest job (cleanup session, PR #63). The wait now asks the store it captured.
describe('JournalEditorScreen — a durability wait that lands after the globals are gone', () => {
  it('throws nothing when the save lands after JournalStore left the global scope', async () => {
    const entry = JournalStore.add({ title: 'orig', blocks: [JournalHelpers.newBlock('p', { text: 'x' })] });
    /** @type {(ok: boolean) => void} */
    let land = () => {};
    const realWhenSaved = JournalStore.whenSaved;
    JournalStore.whenSaved = () => new Promise((r) => { land = r; });
    const unhandled = [];
    const onUnhandled = (/** @type {any} */ e) => { unhandled.push(e); };
    const proc = /** @type {any} */ (globalThis).process;
    proc.on('unhandledRejection', onUnhandled);
    try {
      const { unmount, getByRole } = render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
      fireEvent.change(getByRole('textbox', { name: 'Entry title' }), { target: { value: 'edited' } });
      act(() => { window.dispatchEvent(new Event('pagehide')); });   // the hide writes a draft and arms its durability wait
      unmount();                       // the flush saves and arms another
      delete globalThis.JournalStore;  // the file's teardown, before the write lands
      await act(async () => { land(true); await new Promise((r) => setTimeout(r, 20)); });
      expect(unhandled.map(String)).toEqual([]);
    } finally {
      proc.off('unhandledRejection', onUnhandled);
      JournalStore.whenSaved = realWhenSaved;
      globalThis.JournalStore = JournalStore;
    }
  });
});

/* The page written on is the page read (2026-12-23): no box, handle or × beside the words. */
describe('JournalEditorScreen — writing on the page', () => {
  const P = (text, id) => ({ id, type: 'p', text });
  const open = (blocks, title = 't') => {
    const entry = JournalStore.add({ title, blocks });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    return entry;
  };
  const areas = () => [...document.querySelectorAll('.jrn-block-textarea')];
  const backspaceAt0 = (ta) => { ta.focus(); ta.setSelectionRange(0, 0); return fireEvent.keyDown(ta, { key: 'Backspace' }); };

  it('text carries no control while it is written; a photo keeps its ×', () => {
    open([P('one', 'a'), { id: 'b', type: 'image', mediaId: 'm' }, P('two', 'c')]);
    expect(document.querySelectorAll('.jrn-block-drag-btn')).toHaveLength(0);
    expect([...document.querySelectorAll('.jrn-block-del-btn')].map((x) => x.closest('[data-block-id]').getAttribute('data-block-id'))).toEqual(['b']);
    arrange();
    expect(document.querySelectorAll('.jrn-block-drag-btn')).toHaveLength(3);
    expect(document.querySelectorAll('.jrn-block-del-btn')).toHaveLength(3);
    expect(areas().every((t) => t.readOnly)).toBe(true);
    fireEvent.click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Done'));   // the bar's Done ends arranging first
    expect(document.querySelectorAll('.jrn-block-drag-btn')).toHaveLength(0);
  });

  it('Backspace before the first letter joins the paragraph to the one above, the caret between them', () => {
    open([P('one ', 'a'), P('two', 'b')]);
    expect(backspaceAt0(areas()[1])).toBe(false);   // taken: the browser does nothing more
    expect(areas().map((t) => t.value)).toEqual(['one two']);
    expect(document.activeElement).toBe(areas()[0]);
    expect(areas()[0].selectionStart).toBe(4);
  });

  it('a paragraph with marks is not joined away (its marks are keyed to it), nor the last line under a photo', () => {
    const marks = vi.spyOn(JournalStore, 'associatedDataSummary').mockReturnValue('1 highlight');
    open([P('one', 'a'), P('two', 'b')]);
    backspaceAt0(areas()[1]);
    expect(areas().map((t) => t.value)).toEqual(['one', 'two']);
    marks.mockRestore();
    cleanup();
    open([{ id: 'x', type: 'image', mediaId: 'm' }, P('', 'y')]);
    backspaceAt0(areas()[0]);
    expect(areas()).toHaveLength(1);
  });

  describe('a tap on the blank paper', () => {
    /** Each part 80 high, 20 apart; the finger takes the focus with it before its click. */
    const paper = (sel, y) => { act(() => { document.activeElement.blur(); fireEvent.click(document.querySelector(sel), { clientY: y }); }); };
    const stand = () => [...document.querySelectorAll('.jrn-block')].forEach((part, i) => {
      for (const el of [part, ...part.querySelectorAll('textarea')]) el.getBoundingClientRect = () => ({ top: 100 * i, bottom: 100 * i + 80 });
    });
    const caret = () => { const on = document.activeElement; return on.value + ' ' + on.selectionStart; };

    it('goes to the words nearest to it, not to the end of the entry; under the page too, where a second tap on New entry lands', () => {
      open([P('one', 'a'), { id: 'q', type: 'quote', text: 'two' }, P('three', 'c')]);
      stand();
      paper('.jrn-blocks', 85);
      expect(caret()).toBe('one 3');
      paper('.jrn-blocks', 95);
      expect(caret()).toBe('two 0');
      paper('[data-block-id="a"]', 81);   // a part's own margin
      expect(caret()).toBe('one 3');
      paper('.jrn-editor', 700);
      expect(caret()).toBe('three 5');
    });

    it('or a press beside the buttons at the bottom takes no caret away: at a desktop\u2019s size a double click on New entry ends there', () => {
      open([P('one', 'a')]);
      const bar = document.querySelector('.jrn-ebar');
      expect(fireEvent.mouseDown(bar), 'kept from taking the focus').toBe(false);
      expect(fireEvent.mouseDown(bar.querySelector('.jrn-ebar-insert')), 'a button takes it').toBe(true);
    });

    it('that ends a selection drawn with the mouse leaves the words selected', () => {
      open([P('one', 'a'), P('two', 'b')]);
      stand();
      areas()[0].focus(); areas()[0].setSelectionRange(1, 3);
      act(() => { fireEvent.click(document.querySelector('.jrn-blocks'), { clientY: 85 }); });
      expect(document.activeElement).toBe(areas()[0]);
      expect([areas()[0].selectionStart, areas()[0].selectionEnd]).toEqual([1, 3]);
    });

    it('under a photo that stands last begins a line there', () => {
      open([P('one', 'a'), { id: 'x', type: 'image', mediaId: 'm' }]);
      stand();
      paper('.jrn-blocks', 90);   // over the photo: the words above it
      expect(caret()).toBe('one 3');
      paper('.jrn-blocks', 300);
      expect(areas().map((t) => t.value)).toEqual(['one', '']);
      expect(document.activeElement).toBe(areas()[1]);
    });
  });

  it('Enter in a heading starts the paragraph under it', () => {
    open([{ id: 'h', type: 'h2', text: 'Hosea' }, P('later', 'p')]);
    fireEvent.change(areas()[0], { target: { value: 'Hos\nea' } });
    expect(areas().map((t) => t.value)).toEqual(['Hos', 'ea', 'later']);
    expect(document.activeElement).toBe(areas()[1]);
  });

  it('the title wraps and holds no line break: Enter goes on to the words, a pasted break is a space', () => {
    const entry = open([P('one', 'a')], 'A long day');
    const t = document.querySelector('.jrn-editor-title');
    expect(t.tagName).toBe('TEXTAREA');
    fireEvent.change(t, { target: { value: 'A long day\n' } });
    expect(t.value).toBe('A long day');
    expect(document.activeElement).toBe(areas()[0]);
    fireEvent.change(t, { target: { value: 'A long\nday by the lake' } });
    fireEvent.blur(t);
    expect(JournalStore.get(entry.id).title).toBe('A long day by the lake');
  });
});
