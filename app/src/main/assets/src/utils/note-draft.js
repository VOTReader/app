/* ═══════════════════════════════════════════════════════════════════════
   note-draft — the words of a note being typed outlive a kill (dl4, 2026-11-04)
   ═══════════════════════════════════════════════════════════════════════
   NoteSheet keeps the text being typed in React state until Save. The app's own
   reloads wait for it (utils/update-hold.js), but nothing else did: Android
   killing the app in the background, a closed tab, the reader's own reload or a
   crash took every word typed since the sheet opened. The journal editor has
   kept a synchronous localStorage draft for exactly this since JRNL-1
   (JournalEditorScreen.jsx); this is the note's.

   One key, one draft per note: { v: 1, drafts: { <groupId>: { body, ts } }, gone, era }.
   NoteSheet writes it (localStorage is synchronous, so it survives the death of the page's process) when
   the page is hidden or left, a beat after a key (once in each beat while typing goes on, 2026-12-24: it waited for a pause of
   0.7 s, and who types without one had half a line at risk), and when the sheet goes
   away without Save or Cancel (a crash). Opening the note again offers the words
   back in the editor when they differ from the saved note and are not older than
   its last save. The draft goes once Save's write is on disk, or when the reader
   discards the words or deletes the note; a stale one goes when the note opens.
   Over the quota, other notes' drafts go first, oldest first. The key is in
   cached-store.js LS_SKIP_LIST; Clear All removes it with every vot-* key.

   The key once more, in IndexedDB (2026-12-27): `meta`, under the same name. Chrome puts localStorage on the disk five
   seconds to a minute later, so when the whole browser died the words died with it: of 75 typed into a new note 6 were
   left. The copy follows the key within NOTE_DRAFT_COPY_MS, and at once when words go on purpose or are written while
   the page is hidden; what the database refuses it, localStorage still has. The next start makes one of the two
   (bringBackNoteDrafts); all else asks the key alone. `gone`, when words last went on purpose, says which of them knows
   more: what is missing there was dropped, what is missing in the other was lost. So neither a copy that could not
   follow nor a localStorage from before the discard brings back what he took away. Who changes the key from outside
   (a restored backup, its Undo) lets the copy follow (copyNoteDrafts).

   `era` is another number whenever the key begins anew, as after "Delete all my data" or a restored backup. By it a page
   that still shows words from before does not write them down once more as it goes (writeNoteDraft).

   lw-data-24.12: a Save whose write fails (another tab's newer build upgraded
   the database under this one: VersionError, no retry) keeps in the draft the
   note's record and its marks (`lost`). A note started after that upgrade never
   reached the database, so after the reload there was nothing to open and offer
   the words in. The next start puts such a note back whole (restoreUnsavedNotes);
   one that did reach the database just loses the `lost` part and is offered as
   any draft is. Only a failed save marks a draft so: a crash's or a fenced
   write's draft never makes a note.
   ═══════════════════════════════════════════════════════════════════════ */

import { IDBAdapter } from '../stores/idb-adapter.js';

export const NOTE_DRAFT_KEY = 'vot-note-draft';

/** How long a key waits, at most, until the words are written down; the journal's too (JournalEditorScreen.jsx). */
export const NOTE_DRAFT_DELAY_MS = 250;

/** How long the words wait, at most, until the copy in IndexedDB has them too (header); the journal's save waits as long. */
export const NOTE_DRAFT_COPY_MS = 2000;

/**
 * A draft; `lost` (lw-data-24.12): its save failed, and this is what the note needs to be put back.
 * @typedef {{ body: string, ts: number, lost?: { note: Record<string, any>, segs: { key: string, ann: Record<string, any> }[] } }} NoteDraft
 */

/** @typedef {{ drafts: Record<string, NoteDraft>, gone: number, era: number }} NoteDrafts */

/** @param {string} [text] the key's text as the copy has it; else the key's own @returns {NoteDrafts} */
function _read(text) {
  try {
    const o = JSON.parse(text || localStorage.getItem(NOTE_DRAFT_KEY) || 'null');
    if (o && o.drafts && typeof o.drafts === 'object' && !Array.isArray(o.drafts)) return { drafts: o.drafts, gone: +o.gone || 0, era: +o.era || 0 };
  } catch (_e) { /* unreadable: no drafts */ }
  return { drafts: {}, gone: 0, era: Math.random() };
}

/** Are this page's saves held (cached-store.js)? Another tab deletes, restores or merges, or has done it; or a newer build has the database. */
const _held = () => typeof isStoreWriteFenced === 'function' && isStoreWriteFenced();

/** The words this page wrote down last, with their note, and the era it did that in. */
let written = '', writtenIn = 0;
let copyTimer = 0;
/** Has this page read the copy? Until then it does not write over it: the words of a browser that died may be there alone. */
let copyRead = false;

/** @param {NoteDrafts} all @param {boolean} [now] the copy does not wait: words went on purpose */
function _store(all, now) {
  localStorage.setItem(NOTE_DRAFT_KEY, JSON.stringify({ v: 1, ...all }));
  if (now || document.visibilityState === 'hidden') void _copy();
  else if (!copyTimer) copyTimer = window.setTimeout(_copy, NOTE_DRAFT_COPY_MS);
}

async function _copy() {
  clearTimeout(copyTimer); copyTimer = 0;
  try {
    if (!copyRead) await bringBackNoteDrafts();
    if (copyRead) await IDBAdapter.put('meta', NOTE_DRAFT_KEY, localStorage.getItem(NOTE_DRAFT_KEY));
  } catch (_e) { /* best-effort: localStorage has them */ }
}

/**
 * The key was changed from outside: a restored backup took it away, or its Undo put it back. The copy has that too then, as the later of
 * the two (`gone`): what the disk has of localStorage may be from before. The key itself stays as it is, unless it was taken away (it stands
 * again, empty, to say when) or the database refuses: then the key has to be the later one. Settles once it is done.
 * @returns {Promise<void>}
 */
export async function copyNoteDrafts() {
  clearTimeout(copyTimer); copyTimer = 0;
  const gone = Date.now(), text = () => JSON.stringify({ v: 1, ..._read(), gone });
  const own = () => { try { localStorage.setItem(NOTE_DRAFT_KEY, text()); } catch (_e) { /* no room: the copy alone knows */ } };
  if (!localStorage.getItem(NOTE_DRAFT_KEY)) own();
  try { await IDBAdapter.put('meta', NOTE_DRAFT_KEY, text()); } catch (_e) { own(); }
}

/**
 * At start, once the stores are ready: the key and its copy become one. Of a draft both have, the later words stay; one that
 * only one of them has stays unless the other knows more (`gone`, header). What was typed before this could read the copy stays.
 * @returns {Promise<void>}
 */
export async function bringBackNoteDrafts() {
  try {
    const text = await IDBAdapter.get('meta', NOTE_DRAFT_KEY), own = localStorage.getItem(NOTE_DRAFT_KEY);
    copyRead = true;
    if (text === own) return;
    const copy = _read(text), key = _read(), later = copy.gone > key.gone;
    let changed = later;
    for (const [id, d] of Object.entries(key.drafts)) if (later && !copy.drafts[id] && d.ts <= copy.gone) delete key.drafts[id];
    for (const [id, d] of Object.entries(copy.drafts)) {
      const mine = key.drafts[id];
      if (mine ? d.ts > mine.ts : copy.gone >= key.gone) { key.drafts[id] = d; changed = true; }
    }
    if (changed) _store({ ...key, gone: Math.max(key.gone, copy.gone) }, true);
    else if (own) void _copy();
  } catch (e) { copyRead = /** @type {any} */ (e)?.name === 'DataError'; }   // unread, or no room for its words: both stay as they are; broken for good: it is written over
}

/**
 * This note's draft, or null.
 * @param {string} groupId
 * @returns {{ body: string, ts: number } | null}
 */
export function readNoteDraft(groupId) {
  if (!groupId) return null;
  const d = _read().drafts[groupId];
  return d && typeof d.body === 'string' ? { body: d.body, ts: typeof d.ts === 'number' ? d.ts : 0 } : null;
}

/**
 * Write down the words being typed. Over the quota, other notes' drafts give way,
 * oldest first. Best-effort: false when nothing could be stored.
 * @param {string} groupId
 * @param {string} body
 * @returns {boolean}
 */
export function writeNoteDraft(groupId, body) {
  if (!groupId || typeof body !== 'string') return false;
  const all = _read(), { drafts, gone, era } = all, words = groupId + ' ' + body;
  // The very words this page wrote down last, and the era is over: he has deleted or replaced everything in another tab since, which holds
  // this page's saves. Still showing them, it does not write them down again; what he types here after it, it does, and Save too.
  if (!drafts[groupId] && words === written && era !== writtenIn && _held()) return false;
  const { ts = 0, lost } = drafts[groupId] || {};
  // A note whose save failed stays to be put back while its words change (lw-data-24.12). Within an era `ts` and `gone` only grow, also
  // where the clock is set back: by them bringBackNoteDrafts tells what is later.
  drafts[groupId] = { body, ts: Math.max(Date.now(), gone + 1, ts + 1), ...(lost ? { lost } : {}) };
  const others = Object.keys(drafts).filter((id) => id !== groupId)
    .sort((a, b) => (drafts[a].ts || 0) - (drafts[b].ts || 0));
  for (;;) {
    try { _store(all); written = words; writtenIn = era; return true; }
    catch (_e) {
      if (!others.length) return false;
      delete drafts[/** @type {string} */ (others.shift())];
    }
  }
}

/**
 * Drop this note's draft; with `body`, only while the draft still holds those words
 * (newer words typed since are kept).
 * @param {string} groupId
 * @param {string} [body]
 */
export function clearNoteDraft(groupId, body) {
  written = '';   // the same words typed again are new ones
  try {
    const all = _read();
    const d = all.drafts[groupId];
    if (!d) return;
    if (body !== undefined && d.body !== body) return;
    delete all.drafts[groupId];
    all.gone = Math.max(Date.now(), d.ts || 0, all.gone + 1);
    _store(all, true);
  } catch (_e) { /* best-effort */ }
}

/**
 * A draft worth offering back: other words than the note holds, and not older
 * than its last save (a later save, here or in another tab, is the newer truth).
 * @param {{ body: string, ts: number } | null} draft
 * @param {{ body?: string, updated?: number } | null} note
 * @returns {boolean}
 */
export function noteDraftRecoverable(draft, note) {
  return !!draft && !!note && draft.body !== (note.body || '') && (draft.ts || 0) >= (note.updated || 0);
}

/** A note's words as a list shows them: those of an interrupted sitting, which opening it offers back, else the saved ones.
 * @param {any} note @returns {string} */
export function noteWritten(note) {
  const draft = readNoteDraft(note.groupId);
  return (noteDraftRecoverable(draft, note) && draft?.body) || note.body || '';
}

/**
 * Once the note store's write that carries `body` is on disk, drop the draft holding
 * those words. While the store has not loaded, or its writes are held (Clear All, another
 * tab's import), whenSaved answers for an older write, so the draft stays; the next open
 * finds it older than the saved note and drops it then. A write started meanwhile carries
 * these words too: wait for that one (the journal draft's rule, JournalEditorScreen.jsx).
 * Saved while the writes are held, words that another tab's import dropped are written down again: they are nowhere else.
 * A write that fails (lw-data-24.12) keeps the note's record and, given `marks`, its marks in the draft, so the next
 * start can put back a note that never reached the database.
 * @param {any} store NoteStore
 * @param {string} groupId
 * @param {string} body
 * @param {any} [marks] AnnotationStore
 * @param {() => void} [landed] called once the words are on disk
 */
export function clearNoteDraftWhenSaved(store, groupId, body, marks, landed) {
  if (!store || typeof store.whenSaved !== 'function') return;
  const settled = () => !(typeof store.isReady === 'function' && !store.isReady()) && !_held();
  if (!settled()) {
    if (!readNoteDraft(groupId)) { written = ''; writeNoteDraft(groupId, body); }
    return;
  }
  const wait = () => {
    const last = store._lastWrite;
    store.whenSaved().then((/** @type {boolean} */ ok) => {
      if (!ok) {
        if (store._lastWrite !== last) { wait(); return; }
        _keepLost(store, groupId, body, marks);
        return;
      }
      if (!settled()) return;
      if (store._lastWrite !== last) { wait(); return; }
      clearNoteDraft(groupId, body);
      landed?.();
    }, () => { /* never rejects */ });
  };
  wait();
}

/**
 * The save carrying `body` failed: the draft keeps what the note needs to be put back (its record, its marks).
 * Newer words typed since are their own save's to keep.
 * @param {any} store @param {string} groupId @param {string} body @param {any} marks
 */
function _keepLost(store, groupId, body, marks) {
  try {
    const all = _read();
    const d = all.drafts[groupId];
    const note = typeof store.get === 'function' ? store.get(groupId) : null;
    if (!d || d.body !== body || !note) return;
    const segs = marks && typeof marks.getByGroup === 'function' ? marks.getByGroup(groupId) : [];
    d.lost = {
      note: { ...note },
      segs: (Array.isArray(segs) ? segs : []).map((/** @type {any} */ x) => ({ key: x.key, ann: { ...x.ann } })),
    };
    d.ts++;   // newer than the same words without it (bringBackNoteDrafts)
    _store(all);
  } catch (_e) { /* best-effort: the words are in the draft either way */ }
}

/**
 * At start, once the note and mark stores are loaded: a note whose save failed (lw-data-24.12) and that is not in
 * the database is put back whole (its marks first, then the note with the draft's words); the draft goes once that
 * write is on disk. One that is in the database keeps its draft without the `lost` part (offered when it opens).
 * @param {any} notes NoteStore
 * @param {any} marks AnnotationStore
 * @returns {number} notes put back
 */
export function restoreUnsavedNotes(notes, marks) {
  if (!notes || !marks) return 0;
  if ((typeof notes.isReady === 'function' && !notes.isReady()) || (typeof marks.isReady === 'function' && !marks.isReady()) || _held()) return 0;
  const all = _read();
  const drafts = /** @type {Record<string, any>} */ (all.drafts);
  let put = 0;
  let changed = false;
  for (const groupId of Object.keys(drafts)) {
    const d = drafts[groupId];
    const lost = d && d.lost;
    if (!lost) continue;
    const note = lost && typeof lost.note === 'object' && lost.note ? lost.note : null;
    if (notes.get(groupId) || !note || typeof d.body !== 'string') { delete d.lost; changed = true; continue; }
    for (const x of Array.isArray(lost.segs) ? lost.segs : []) {
      const a = x && x.ann;
      if (!x || typeof x.key !== 'string' || !a || typeof a.id !== 'string' || typeof a.start !== 'number' || typeof a.end !== 'number') continue;
      const have = marks.get(x.key);
      if (Array.isArray(have) && have.some((/** @type {any} */ h) => h && h.id === a.id)) continue;
      marks.add(x.key, a);
    }
    notes.set(groupId, { ...note, groupId, body: d.body });
    put++;
    clearNoteDraftWhenSaved(notes, groupId, d.body, marks);
  }
  if (changed) { try { _store(all); } catch (_e) { /* best-effort */ } }
  return put;
}
