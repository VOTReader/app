// @ts-nocheck
/* Words typed and not saved: they come back after the app, the browser or the database went away, and what was discarded stays gone. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { _resetStoreRegistry } from '../stores/cached-store.js';
import { renderHook } from '@testing-library/react';
import { useUnsavedNotesRestore } from '../hooks/use-unsaved-notes-restore.js';
import { NoteStore } from '../stores/note-store.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { writeNoteDraft, readNoteDraft, clearNoteDraftWhenSaved, restoreUnsavedNotes, NOTE_DRAFT_KEY } from './note-draft.js';

describe('the copy', () => {
  /** The page open now. */ let D, IDB, fences;
  const KEY = 'vot-note-draft', WAIT = 2000;
  const page = async () => {
    for (let i = 0; IDB && i < 200; i++) await new Promise((r) => globalThis.setImmediate(r));   // what the page before had on its way is there
    if (IDB) IDB._resetForTests();
    vi.resetModules();
    ({ IDBAdapter: IDB } = await import('../stores/idb-adapter.js'));
    fences = await import('../stores/cached-store.js');
    fences.setRemoteWriteFence(false);
    D = await import('./note-draft.js');
  };
  /** The page starts again; `disk` is what localStorage has when the whole browser died before this start, null for nothing. */
  const start = async (disk) => {
    if (disk === null) localStorage.removeItem(KEY); else if (disk !== undefined) localStorage.setItem(KEY, disk);
    await page();
    await D.bringBackNoteDrafts();
  };
  /** Another tab beside this page: a module of its own, the same localStorage and database. */
  const tab = async () => { vi.resetModules(); return import('./note-draft.js'); };
  const inCopy = async () => JSON.parse((await IDB.get('meta', KEY)) || '{"drafts":{}}').drafts;
  const copyHas = (want) => vi.waitFor(async () => expect(Object.fromEntries(Object.entries(await inCopy()).map(([id, d]) => [id, d.body]))).toEqual(want));
  const words = (id = 'g1') => (D.readNoteDraft(id) || { body: null }).body;
  const disk = () => localStorage.getItem(KEY);
  const wait = (ms = WAIT) => vi.advanceTimersByTime(ms);
  const seen = (state) => Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  const LOST = { note: { groupId: 'g1', body: 'w' }, segs: [] };

  beforeEach(async () => {
    localStorage.clear();
    await page();
    await IDB.delete('meta', KEY);
    await D.bringBackNoteDrafts();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); seen('visible'); });

  describe('a note\'s words outlive the whole browser', () => {
    it('typed without a pause, the copy has them never more than the wait behind', async () => {
      expect(D.NOTE_DRAFT_COPY_MS).toBe(WAIT);
      const put = vi.spyOn(IDB, 'put');
      for (let ms = 0; ms < 5 * WAIT; ms += 250) { D.writeNoteDraft('g1', 'typed until ' + ms); wait(250); }
      await vi.waitFor(async () => expect(Number((await inCopy()).g1.body.split(' ').pop())).toBeGreaterThanOrEqual(4 * WAIT - 250));
      expect(put.mock.calls.length).toBeLessThanOrEqual(5);      // and not at every beat
    });

    it('after its death the next start has them in localStorage, where the note\'s sheet looks', async () => {
      D.writeNoteDraft('g1', 'the words of the last minute'); wait();
      await copyHas({ g1: 'the words of the last minute' });
      await start(null);
      expect(words()).toBe('the words of the last minute');
    });

    it('older words that localStorage had on the disk give way, newer ones stay', async () => {
      D.writeNoteDraft('g1', 'only the first'); const early = disk();
      D.writeNoteDraft('g1', 'only the first, and what came after'); wait();   // in the same moment, or with the clock set back
      await copyHas({ g1: 'only the first, and what came after' });
      await start(early);
      expect(words()).toBe('only the first, and what came after');

      D.writeNoteDraft('g1', 'newer than the copy');
      await start();
      expect(words()).toBe('newer than the copy');
      await copyHas({ g1: 'newer than the copy' });                            // which has them now too, without another key
    });

    it('a page sent to the background does not wait: Android may end the app there', async () => {
      D.writeNoteDraft('g1', 'half a line');
      seen('hidden');
      D.writeNoteDraft('g1', 'half a line more');
      await copyHas({ g1: 'half a line more' });
    });

    it('what a failed save left to be put back (`lost`) comes along, also where the disk had the same words without it', async () => {
      const before = JSON.stringify({ v: 1, drafts: { g1: { body: 'w', ts: 5 } } });
      localStorage.setItem(KEY, before);
      const store = { isReady: () => true, _lastWrite: 1, whenSaved: async () => false, get: () => LOST.note };
      D.clearNoteDraftWhenSaved(store, 'g1', 'w', { getByGroup: () => [] });
      await vi.waitFor(() => expect(disk()).toContain('lost'));
      wait();
      await vi.waitFor(async () => expect((await inCopy()).g1.lost).toEqual(LOST));
      for (const had of [before, null]) { await start(had); expect(JSON.parse(disk()).drafts.g1.lost).toEqual(LOST); }
    });
  });

  describe('words that went on purpose (saved, discarded, their note deleted) stay gone', () => {
    beforeEach(async () => {
      D.writeNoteDraft('g1', 'not this'); D.writeNoteDraft('g2', 'of another note'); wait();
      await copyHas({ g1: 'not this', g2: 'of another note' });
    });

    it('from the copy at once, not at the next wait', async () => {
      D.clearNoteDraft('g1');                                                  // and the app is closed right away: no timer runs
      await copyHas({ g2: 'of another note' });
      await start(null);
      expect([words('g1'), words('g2')]).toEqual([null, 'of another note']);
    });

    it('where the database refused to forget them: another tab holds this page, or a newer build closed its connection', async () => {
      fences.setRemoteWriteFence(true);
      D.clearNoteDraft('g1'); await vi.advanceTimersByTimeAsync(WAIT);
      await start();
      expect([words('g1'), words('g2')]).toEqual([null, 'of another note']);
      await copyHas({ g2: 'of another note' });                                // and the copy has caught up

      (await IDB.open()).close();
      D.clearNoteDraft('g2'); await vi.advanceTimersByTimeAsync(WAIT);
      await start();
      expect(words('g2')).toBeNull();
    });

    it('and the same note written on again is offered again', async () => {
      D.clearNoteDraft('g1'); vi.setSystemTime(Date.now() - 3600e3);           // the clock set back meanwhile
      D.writeNoteDraft('g1', 'begun anew');
      await start();
      expect(words('g1')).toBe('begun anew');
    });
  });

  describe('everything deleted or replaced in another tab, the note still open here with words not saved', () => {
    beforeEach(async () => {
      globalThis.isStoreWriteFenced = fences.isStoreWriteFenced;
      D.writeNoteDraft('g1', 'half a thought'); wait(); await copyHas({ g1: 'half a thought' });
      localStorage.removeItem(KEY); await IDB.delete('meta', KEY);             // the other tab's deed
      fences.setRemoteWriteFence(true);                                        // and what it does to this page
    });
    afterEach(() => { delete globalThis.isStoreWriteFenced; });
    /** The page goes, as NoteSheet does it, and starts again. */
    const again = async (body) => { D.writeNoteDraft('g1', body); D.writeNoteDraft('g1', body); await start(); wait(); };

    it('they are in neither place after its reload', async () => {
      await again('half a thought');
      expect(disk()).toBeNull();
      expect(await IDB.get('meta', KEY)).toBeUndefined();
    });

    it('what he types there after it is nowhere else, and is kept', async () => {
      D.writeNoteDraft('g1', 'half a thought, and'); await again('half a thought, and the rest');
      expect(words('g1')).toBe('half a thought, and the rest');
    });
  });

  describe('nothing deleted: the page is held by a merge in another tab, or by a newer build, and this note\'s one draft is gone', () => {
    const held = () => { fences.setRemoteWriteFence(true); globalThis.isStoreWriteFenced = fences.isStoreWriteFenced; };
    beforeEach(() => { D.writeNoteDraft('g1', 'half a thought'); });
    afterEach(() => { delete globalThis.isStoreWriteFenced; });

    it('the other tab had the same note open and saved it as it was: what stands here is written down as the page goes', async () => {
      const there = await tab();
      await IDB.put('meta', KEY, JSON.stringify({ v: 1, drafts: { g2: { body: 'only in the copy', ts: 5 } }, gone: 5 }));
      await there.bringBackNoteDrafts(); expect(words('g2')).toBe('only in the copy');   // the start there made one of the two
      there.writeNoteDraft('g1', 'as it was'); there.clearNoteDraft('g1', 'as it was'); held();
      D.writeNoteDraft('g1', 'half a thought');
      expect(words()).toBe('half a thought');
    });

    it('he discarded it here, and then put the same words in again', () => {
      held(); D.clearNoteDraft('g1'); expect(words()).toBeNull();
      D.writeNoteDraft('g1', 'half a thought');
      expect(words()).toBe('half a thought');
    });
  });

  describe('which of the two knows more', () => {
    const HOUR = 3600e3;
    const same = () => vi.waitFor(async () => expect(await IDB.get('meta', KEY)).toBe(disk()));

    it('a clock that ran ahead and is put right: words typed since are not taken for dropped', async () => {
      const now = Date.now(); vi.setSystemTime(now + HOUR);
      D.writeNoteDraft('g1', 'not this'); D.clearNoteDraft('g1'); await same();
      vi.setSystemTime(now); await start(null);
      D.writeNoteDraft('g2', 'the words of this minute'); await start();       // before the copy had them
      expect(words('g2')).toBe('the words of this minute');
    });
  });

  it('words that find no room in localStorage at the start stay in the copy', async () => {
    D.writeNoteDraft('g1', 'before the browser died'); wait(); await copyHas({ g1: 'before the browser died' });
    localStorage.removeItem(KEY); await page();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    await D.bringBackNoteDrafts();
    D.writeNoteDraft('g2', 'x');
    full.mockRestore();
    D.writeNoteDraft('g2', 'room again'); wait();
    await copyHas({ g1: 'before the browser died', g2: 'room again' });
    expect(words('g1')).toBe('before the browser died');
  });

  it('a copy that is broken for good is written over', async () => {
    await IDB.put('meta', KEY, { __votChunks: 1, gen: 'x', n: 2, len: 9 });    // idb-chunks.js: two pieces, and none is there
    await expect(IDB.get('meta', KEY)).rejects.toThrow();
    await start();
    D.writeNoteDraft('g1', 'and on'); wait(); await copyHas({ g1: 'and on' });
  });

  it('a database that refuses, or a copy that cannot be read, changes nothing', async () => {
    vi.spyOn(IDB, 'put').mockRejectedValue(new Error('no database'));
    expect(D.writeNoteDraft('g1', 'kept')).toBe(true);
    await D.copyNoteDrafts();
    // Safari refuses without a word where the disk is full
    for (const bad of [Promise.reject(new Error('no database')), Promise.reject(null), Promise.resolve('{not json'), Promise.resolve({ drafts: 7 }), Promise.resolve(undefined)]) {
      vi.spyOn(IDB, 'get').mockReturnValueOnce(bad);
      await D.bringBackNoteDrafts();
      expect(words()).toBe('kept');
    }
  });
});

describe('a save that failed under an upgrade', () => {
  const G = 'grp-new-note-1';
  const KEY = 'gen-1-5';
  const realOpen = indexedDB.open.bind(indexedDB);
  let opened = [];

  async function freshStores() {
    _resetStoreRegistry();
    for (const s of [NoteStore, AnnotationStore]) { s._resetForTests(); s._backgroundRetryDelays = []; }
    await Promise.all([NoteStore._hydrate(), AnnotationStore._hydrate()]);
  }
  /** The other tab's newer build: opens the database one version up (its upgrade), so this tab's connection closes. */
  async function otherTabUpgrades() {
    const db = await new Promise((resolve, reject) => {
      const req = realOpen(IDBAdapter.DB_NAME, IDBAdapter.DB_VERSION + 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    opened.push(db);
  }
  /** The note typed in the held tab and saved there, the way NoteSheet saves it. */
  function typeAndSaveNewNote(body) {
    AnnotationStore.add(KEY, { id: G, groupId: G, start: 0, end: 9, text: 'Let there', color: 'yellow', kind: 'highlight' });
    NoteStore.set(G, { keys: [KEY], fullText: 'Let there', color: 'yellow' });
    writeNoteDraft(G, body);
    NoteStore.update(G, { body });
    clearNoteDraftWhenSaved(NoteStore, G, body, AnnotationStore);
  }

  beforeEach(async () => {
    IDBAdapter._resetForTests();
    // Whole: a connection left open by the last test closes on this delete's versionchange, and the delete then lands.
    await new Promise((r) => { const q = indexedDB.deleteDatabase(IDBAdapter.DB_NAME); q.onsuccess = q.onerror = () => r(); });
    localStorage.clear();
    opened = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await freshStores();
  });
  afterEach(async () => {
    // A write still on its way would land in the next test's fresh database.
    await Promise.all([NoteStore.whenSaved(), AnnotationStore.whenSaved()]);
    for (const db of opened) { try { db.close(); } catch (_e) { /* closed */ } }
    indexedDB.open = realOpen;
    vi.restoreAllMocks();
  });

  describe('a note typed in a tab whose database another tab upgraded', () => {
    it('fails to save there, and comes back whole on the new build', async () => {
      await otherTabUpgrades();
      typeAndSaveNewNote('my words');
      await vi.waitFor(async () => expect(await NoteStore.whenSaved()).toBe(false));
      // The draft holds the words and what the note needs to be put back.
      await vi.waitFor(() => expect(readNoteDraft(G)).toMatchObject({ body: 'my words' }));
      for (const db of opened) db.close();
      opened = [];

      // The reload: the new build opens the database at the version the other tab made.
      IDBAdapter._resetForTests();
      indexedDB.open = (name, v) => realOpen(name, v === IDBAdapter.DB_VERSION ? IDBAdapter.DB_VERSION + 1 : v);
      await freshStores();
      expect(NoteStore.get(G)).toBeNull();        // never stored
      renderHook(() => useUnsavedNotesRestore());      // as App does at every start
      await vi.waitFor(() => expect(NoteStore.get(G)).toMatchObject({ body: 'my words', keys: [KEY], fullText: 'Let there' }));
      expect(AnnotationStore.getByGroup(G)).toEqual([expect.objectContaining({ key: KEY, ann: expect.objectContaining({ id: G, start: 0, end: 9 }) })]);
      await vi.waitFor(async () => expect(await NoteStore.whenSaved()).toBe(true));
      await vi.waitFor(() => expect(readNoteDraft(G)).toBeNull());
      // On disk, read again from a fresh start.
      IDBAdapter._resetForTests();
      await freshStores();
      expect(NoteStore.get(G)).toMatchObject({ body: 'my words' });
      expect(AnnotationStore.getByGroup(G)).toHaveLength(1);
    });

    it('a note that did reach the database is not written again; its draft is offered when it opens, as before', async () => {
      typeAndSaveNewNote('first words');
      await vi.waitFor(async () => expect(await NoteStore.whenSaved()).toBe(true));
      await vi.waitFor(() => expect(readNoteDraft(G)).toBeNull());
      await otherTabUpgrades();
      writeNoteDraft(G, 'second words');
      NoteStore.update(G, { body: 'second words' });
      clearNoteDraftWhenSaved(NoteStore, G, 'second words', AnnotationStore);
      await vi.waitFor(async () => expect(await NoteStore.whenSaved()).toBe(false));
      for (const db of opened) db.close();
      opened = [];
      IDBAdapter._resetForTests();
      indexedDB.open = (name, v) => realOpen(name, v === IDBAdapter.DB_VERSION ? IDBAdapter.DB_VERSION + 1 : v);
      await freshStores();
      const set = vi.spyOn(NoteStore, 'set');
      restoreUnsavedNotes(NoteStore, AnnotationStore);
      expect(set).not.toHaveBeenCalled();
      expect(NoteStore.get(G)).toMatchObject({ body: 'first words' });
      expect(readNoteDraft(G)).toMatchObject({ body: 'second words' });   // the sheet offers it back (noteDraftRecoverable)
    });

    it('a draft from a save that did not fail (a crash, a fenced write) never makes a note', async () => {
      localStorage.setItem(NOTE_DRAFT_KEY, JSON.stringify({ v: 1, drafts: { [G]: { body: 'words', ts: Date.now() } } }));
      restoreUnsavedNotes(NoteStore, AnnotationStore);
      expect(NoteStore.get(G)).toBeNull();
      expect(AnnotationStore.getByGroup(G)).toEqual([]);
    });

    it('words typed after the failed save are the ones put back', async () => {
      await otherTabUpgrades();
      typeAndSaveNewNote('my words');
      await vi.waitFor(() => expect(JSON.parse(localStorage.getItem(NOTE_DRAFT_KEY)).drafts[G].lost).toBeTruthy());
      writeNoteDraft(G, 'my words, and more');
      expect(JSON.parse(localStorage.getItem(NOTE_DRAFT_KEY)).drafts[G].lost).toBeTruthy();
      for (const db of opened) db.close();
      opened = [];
      IDBAdapter._resetForTests();
      indexedDB.open = (name, v) => realOpen(name, v === IDBAdapter.DB_VERSION ? IDBAdapter.DB_VERSION + 1 : v);
      await freshStores();
      restoreUnsavedNotes(NoteStore, AnnotationStore);
      expect(NoteStore.get(G)).toMatchObject({ body: 'my words, and more' });
    });

    it('nothing is put back while a store has not loaded', () => {
      localStorage.setItem(NOTE_DRAFT_KEY, JSON.stringify({ v: 1, drafts: { [G]: { body: 'w', ts: 1, lost: { note: { groupId: G }, segs: [] } } } }));
      const notes = { isReady: () => false, get: () => null, set: vi.fn() };
      expect(restoreUnsavedNotes(notes, { isReady: () => true, get: () => [], add: vi.fn() })).toBe(0);
      expect(notes.set).not.toHaveBeenCalled();
    });
  });
});
