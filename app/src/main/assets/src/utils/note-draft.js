/* ═══════════════════════════════════════════════════════════════════════
   note-draft — the words of a note being typed outlive a kill (dl4, 2026-11-04)
   ═══════════════════════════════════════════════════════════════════════
   NoteSheet keeps the text being typed in React state until Save. The app's own
   reloads wait for it (utils/update-hold.js), but nothing else did: Android
   killing the app in the background, a closed tab, the reader's own reload or a
   crash took every word typed since the sheet opened. The journal editor has
   kept a synchronous localStorage draft for exactly this since JRNL-1
   (JournalEditorScreen.jsx); this is the note's.

   One key, one draft per note: { v: 1, drafts: { <groupId>: { body, ts } } }.
   NoteSheet writes it (localStorage is synchronous, so it survives a kill) when
   the page is hidden or left, a beat after a key (once in each beat while typing goes on, 2026-12-24: it waited for a pause of
   0.7 s, and who types without one had half a line at risk), and when the sheet goes
   away without Save or Cancel (a crash). Opening the note again offers the words
   back in the editor when they differ from the saved note and are not older than
   its last save. The draft goes once Save's write is on disk, or when the reader
   discards the words or deletes the note; a stale one goes when the note opens.
   Over the quota, other notes' drafts go first, oldest first. The key is in
   cached-store.js LS_SKIP_LIST; Clear All removes it with every vot-* key.

   lw-data-24.12: a Save whose write fails (another tab's newer build upgraded
   the database under this one: VersionError, no retry) keeps in the draft the
   note's record and its marks (`lost`). A note started after that upgrade never
   reached the database, so after the reload there was nothing to open and offer
   the words in. The next start puts such a note back whole (restoreUnsavedNotes);
   one that did reach the database just loses the `lost` part and is offered as
   any draft is. Only a failed save marks a draft so: a crash's or a fenced
   write's draft never makes a note.
   ═══════════════════════════════════════════════════════════════════════ */

export const NOTE_DRAFT_KEY = 'vot-note-draft';

/** How long a key waits, at most, until the words are written down; the journal's too (JournalEditorScreen.jsx). */
export const NOTE_DRAFT_DELAY_MS = 250;

/**
 * A draft; `lost` (lw-data-24.12): its save failed, and this is what the note needs to be put back.
 * @typedef {{ body: string, ts: number, lost?: { note: Record<string, any>, segs: { key: string, ann: Record<string, any> }[] } }} NoteDraft
 */

/** @returns {Record<string, NoteDraft>} */
function _read() {
  try {
    const o = JSON.parse(localStorage.getItem(NOTE_DRAFT_KEY) || 'null');
    if (o && o.drafts && typeof o.drafts === 'object' && !Array.isArray(o.drafts)) return o.drafts;
  } catch (_e) { /* unreadable: no drafts */ }
  return {};
}

/** @param {Record<string, any>} drafts */
function _store(drafts) {
  if (!Object.keys(drafts).length) { localStorage.removeItem(NOTE_DRAFT_KEY); return; }
  localStorage.setItem(NOTE_DRAFT_KEY, JSON.stringify({ v: 1, drafts }));
}

/**
 * This note's draft, or null.
 * @param {string} groupId
 * @returns {{ body: string, ts: number } | null}
 */
export function readNoteDraft(groupId) {
  if (!groupId) return null;
  const d = _read()[groupId];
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
  let drafts;
  try { drafts = _read(); } catch (_e) { return false; }
  const lost = drafts[groupId] && drafts[groupId].lost;
  // A note whose save failed stays to be put back while its words change (lw-data-24.12).
  drafts[groupId] = { body, ts: Date.now(), ...(lost ? { lost } : {}) };
  const others = Object.keys(drafts).filter((id) => id !== groupId)
    .sort((a, b) => (drafts[a].ts || 0) - (drafts[b].ts || 0));
  for (;;) {
    try { _store(drafts); return true; }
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
  try {
    const drafts = _read();
    const d = drafts[groupId];
    if (!d) return;
    if (body !== undefined && d.body !== body) return;
    delete drafts[groupId];
    _store(drafts);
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

/**
 * Once the note store's write that carries `body` is on disk, drop the draft holding
 * those words. While the store has not loaded, or its writes are held (Clear All, another
 * tab's import), whenSaved answers for an older write, so the draft stays; the next open
 * finds it older than the saved note and drops it then. A write started meanwhile carries
 * these words too: wait for that one (the journal draft's rule, JournalEditorScreen.jsx).
 * A write that fails (lw-data-24.12) keeps the note's record and, given `marks`, its marks in the draft, so the next
 * start can put back a note that never reached the database.
 * @param {any} store NoteStore
 * @param {string} groupId
 * @param {string} body
 * @param {any} [marks] AnnotationStore
 */
export function clearNoteDraftWhenSaved(store, groupId, body, marks) {
  if (!store || typeof store.whenSaved !== 'function') return;
  const g = /** @type {any} */ (globalThis);
  const settled = () => !(typeof store.isReady === 'function' && !store.isReady())
    && !(typeof g.isStoreWriteFenced === 'function' && g.isStoreWriteFenced());
  if (!settled()) return;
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
    const drafts = _read();
    const d = drafts[groupId];
    const note = typeof store.get === 'function' ? store.get(groupId) : null;
    if (!d || d.body !== body || !note) return;
    const segs = marks && typeof marks.getByGroup === 'function' ? marks.getByGroup(groupId) : [];
    d.lost = {
      note: { ...note },
      segs: (Array.isArray(segs) ? segs : []).map((/** @type {any} */ x) => ({ key: x.key, ann: { ...x.ann } })),
    };
    _store(drafts);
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
  const g = /** @type {any} */ (globalThis);
  if ((typeof notes.isReady === 'function' && !notes.isReady()) || (typeof marks.isReady === 'function' && !marks.isReady())
    || (typeof g.isStoreWriteFenced === 'function' && g.isStoreWriteFenced())) return 0;
  /** @type {Record<string, any>} */
  let drafts;
  try { drafts = _read(); } catch (_e) { return 0; }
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
  if (changed) { try { _store(drafts); } catch (_e) { /* best-effort */ } }
  return put;
}
