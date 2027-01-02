// @ts-check
/* annotation-undo — a 5 s Undo after a mark or a link is removed (ideas audit A06.6, U06.2).
   The stores are bundle-d window globals, read at call time. */
import { showToast, showUndoToast, hideToast } from './toast.js';
import { countMarks } from './mark-kinds.js';

/** The two lines with an Undo about a mark: one was made, one was taken off. */
const MARK_TOASTS = ['vot-toast-mark-added', 'vot-toast-mark-removed'];

/**
 * What is said of a thing just made. The first one in a Safari tab brings up Safari's question ("Keep what you save here",
 * storage-health.js): it is made by then, as Safari may be closed while the question stands, and the words come with the answer.
 * @param {() => void} say
 */
export function sayMade(say) {
  const health = /** @type {any} */ (globalThis).StorageHealth;
  if (!health || !health.checkFirstDataCreation(say).shouldBlock) say();
}

/** Other words are chosen now. */
export function hideMarkToasts() { MARK_TOASTS.forEach((id) => hideToast(id)); }

/** @returns {any} */
const _ann = () => /** @type {any} */ (globalThis).AnnotationStore;
/** @returns {any} */
const _notes = () => { const n = /** @type {any} */ (globalThis).NoteStore; return n && typeof n.get === 'function' ? n : null; };

/**
 * What removing these groups would lose: every segment, and the note riding on it.
 * @param {Iterable<string>} groupIds
 * @returns {{ gid: string, segs: { key: string, ann: any }[], note: any }[]}
 */
export function snapshotGroups(groupIds) {
  const out = [];
  for (const gid of groupIds) {
    const notes = _notes();
    out.push({ gid, segs: _ann().getByGroup(gid) || [], note: notes ? notes.get(gid) : null });
  }
  return out;
}

/** Put snapshotted groups back as they were. @param {ReturnType<typeof snapshotGroups>} snaps */
export function restoreGroups(snaps) {
  for (const s of snaps) {
    for (const { key, ann } of s.segs) _ann().add(key, ann);
    const notes = _notes();
    if (s.note && notes) notes.restore(s.gid, s.note);
  }
}

/** "Highlight removed · Undo". @param {ReturnType<typeof snapshotGroups>} snaps @param {string} [text] */
export function offerUndoRemoved(snaps, text) {
  if (!snaps.some((s) => s.segs.length || s.note)) return;
  showUndoToast(MARK_TOASTS[1], text || 'Highlight removed', () => restoreGroups(snaps));
}

/** Take these marks off, the notes on them with them, and offer them back. @param {Iterable<string>} groupIds @param {string} [text] */
export function removeGroupsWithUndo(groupIds, text) {
  const snaps = snapshotGroups(groupIds), ann = _ann();
  // the store itself, even a partial one (a screen's test stub has remove without get): the note must go
  const notes = /** @type {any} */ (globalThis).NoteStore;
  for (const { gid } of snaps) {
    if (ann) ann.removeGroup(gid);
    if (notes && typeof notes.remove === 'function') notes.remove(gid);
  }
  offerUndoRemoved(snaps, text);
}

/**
 * held4 #32 (Corbin 11-28, the hub's ruling): whether deleting a note can leave its words highlighted. A note on a
 * no-colour highlight (the icon-only note) has nothing to leave, so its delete takes both.
 * @param {any} note the NoteStore record @param {{ key: string, ann: any }[]} segs its group's segments
 */
export function noteCanKeepHighlight(note, segs) {
  if (!segs || !segs.length) return false;
  const kind = segs[0].ann ? segs[0].ann.kind : 'highlight';
  const color = (note && note.color) || (segs[0].ann && segs[0].ann.color) || 'blank';
  return !((kind === 'highlight' || kind === 'note' || !kind) && color === 'blank');
}

/**
 * held4 #32: delete a note, keeping its highlight (keep) or with it, and offer Undo, which brings back exactly what
 * was there. Kept, the words stay highlighted in the note's colour and style as a plain highlight: the NoteStore
 * record goes and the segments stay (an old 'note'-kind segment becomes a 'highlight', so it still paints). Backups
 * keep their shape: a note and its highlight were always two records on one groupId.
 * @param {string} groupId @param {boolean} keep
 */
export function deleteNoteWithUndo(groupId, keep) {
  const notes = /** @type {any} */ (globalThis).NoteStore || null;
  const ann = _ann();
  const snaps = snapshotGroups([groupId]);
  const segs = snaps[0].segs;
  if (keep && noteCanKeepHighlight(snaps[0].note, segs)) {
    const legacy = segs.some((s) => s.ann && s.ann.kind === 'note');
    if (legacy && ann && typeof ann.convertGroup === 'function') ann.convertGroup(groupId, 'highlight');
    if (notes && typeof notes.remove === 'function') notes.remove(groupId);
    showUndoToast(MARK_TOASTS[1], 'Note deleted', () => {
      // the segments as they were (a converted kind back too), then the note
      if (legacy && ann) { ann.removeGroup(groupId); restoreGroups(snaps); return; }
      if (snaps[0].note && notes && typeof notes.restore === 'function') notes.restore(groupId, snaps[0].note);
    });
    return;
  }
  removeGroupsWithUndo([groupId], noteCanKeepHighlight(snaps[0].note, segs) ? 'Note and highlight deleted' : 'Note deleted');
}

/**
 * "Highlighted · Undo" after a new mark, a new color or another style: Undo takes the new mark off, and each piece the change took
 * off or changed is as it was, its note's color too (12-24: the mark a new color replaced was gone for good). A piece it did not
 * touch is left alone. The reader's first mark says where they are all found.
 * @param {string[]} keys where it happens @param {string} text @param {() => string | void} change does it; a new mark's groupId, or nothing
 */
export function changeMarks(keys, text, change) {
  const ann = _ann(), notes = _notes(), on = () => [...new Set(keys)].flatMap((key) => ann.get(key).map((/** @type {any} */ h) => ({ key, h })));
  const was = on().map(({ key, h }) => ({ key, h: { ...h }, tint: ((notes && notes.get(h.groupId)) || {}).color }));   // recolorGroup writes into the record itself
  const added = change(), now = new Map(on().map(({ h }) => [h.id, h]));
  const lost = was.filter(({ h }) => { const is = now.get(h.id); return !is || is.color !== h.color || is.kind !== h.kind; });
  if (!added && !lost.length) return;
  const first = !lost.length && countMarks(ann.all()) === 1;
  sayMade(() => showUndoToast(MARK_TOASTS[0], text + (first ? '. In Yours, under Highlights.' : ''), () => {
    if (added) ann.removeGroup(added);
    for (const { key, h, tint } of lost) {
      if (now.has(h.id)) ann.update(key, h.id, { color: h.color, kind: h.kind }); else ann.add(key, h);
      if (tint) notes.update(h.groupId, { color: tint });
    }
  }));
}

/** A new note is saved, and where it is found again: its sheet closes, and in the text only a small sign is left. */
export function sayNoteSaved() {
  showToast({ id: 'vot-toast-note-saved', className: 'vot-toast', text: 'Note saved. In Yours, under Notes.' });
}

/** Where a note went that was just put in other notebooks: out of the list it was in, it is out of sight.
 * @param {string[]} names the notebooks it is in now */
export function sayNoteMoved(names) {
  const text = names.length === 1 ? 'Moved to “' + names[0] + '”' : names.length ? 'Now in ' + names.length + ' notebooks' : 'Now in no notebook';
  showToast({ id: 'vot-toast-note-moved', className: 'vot-toast', text });
}

/** Delete a bookmark and offer "Bookmark deleted · Undo": the same record back at its old place (0610), all of them
 * when an earlier version made several on the page.
 * @param {string} id */
export function removeBookmarkWithUndo(id) {
  const store = /** @type {any} */ (globalThis).BookmarkStore;
  if (!store || !id) return;
  const bkm = store.get(id);
  if (!bkm) return;
  const was = [...store.records()];
  store.remove(id);
  showUndoToast('vot-toast-bookmark-removed', 'Bookmark deleted', () => was.forEach((b, i) => { if (b && bkm.ids.includes(b.id)) store.restore(b, i); }));
}

/** Delete a link and offer "Link deleted · Undo": the same record back at its old index (0610).
 * @param {string} id */
export function removeLinkWithUndo(id) {
  const store = /** @type {any} */ (globalThis).LinkStore;
  if (!store || !id) return;
  const all = store.all() || [];
  const index = all.findIndex((l) => !!l && l.id === id);
  if (index < 0) return;
  const rec = all[index];
  store.remove(id);
  showUndoToast('vot-toast-link-removed', 'Link deleted', () => (typeof store.restore === 'function' ? store.restore(rec, index) : store.add(rec)));
}

