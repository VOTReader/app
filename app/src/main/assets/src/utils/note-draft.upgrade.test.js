// @ts-nocheck - real stores over fake-indexeddb, two connections
/* lw-data-24.12 (service-worker review LOW 2): two tabs and a DB_VERSION bump lost a note typed in the held tab.
   The other tab's newer build upgrades the database; the held tab's connection closes (versionchange), so its next
   save meets a VersionError and stops; the reload lands on the new build, where a note started after the upgrade was
   never stored. Its words were still in the draft (note-draft.js), but a draft is offered only when the note opens,
   and a note that was never stored cannot be opened. Now a save that fails keeps the note's record and its marks in
   the draft, and the next start puts back a note that never reached the database. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { IDBAdapter } from '../stores/idb-adapter.js';
import { _resetStoreRegistry } from '../stores/cached-store.js';
import { NoteStore } from '../stores/note-store.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { writeNoteDraft, readNoteDraft, clearNoteDraftWhenSaved, restoreUnsavedNotes, NOTE_DRAFT_KEY } from './note-draft.js';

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
    restoreUnsavedNotes(NoteStore, AnnotationStore);
    expect(NoteStore.get(G)).toMatchObject({ body: 'my words', keys: [KEY], fullText: 'Let there' });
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
