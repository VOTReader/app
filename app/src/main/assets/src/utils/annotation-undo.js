// @ts-check
/* annotation-undo — a 5 s Undo after a mark or a link is removed (ideas audit A06.6, U06.2).
   The stores are bundle-d window globals, read at call time. */
import { showToast, showUndoToast } from './toast.js';
import { countMarks } from './mark-kinds.js';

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
  showUndoToast('vot-toast-mark-removed', text || 'Highlight removed', () => restoreGroups(snaps));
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
  // the store itself, even a partial one (a screen's test stub has remove without get): the note must go
  const notes = /** @type {any} */ (globalThis).NoteStore || null;
  const ann = _ann();
  const snaps = snapshotGroups([groupId]);
  const segs = snaps[0].segs;
  if (keep && noteCanKeepHighlight(snaps[0].note, segs)) {
    const legacy = segs.some((s) => s.ann && s.ann.kind === 'note');
    if (legacy && ann && typeof ann.convertGroup === 'function') ann.convertGroup(groupId, 'highlight');
    if (notes && typeof notes.remove === 'function') notes.remove(groupId);
    showUndoToast('vot-toast-mark-removed', 'Note deleted', () => {
      // the segments as they were (a converted kind back too), then the note
      if (legacy && ann) { ann.removeGroup(groupId); restoreGroups(snaps); return; }
      if (snaps[0].note && notes && typeof notes.restore === 'function') notes.restore(groupId, snaps[0].note);
    });
    return;
  }
  if (ann) ann.removeGroup(groupId);
  if (notes && typeof notes.remove === 'function') notes.remove(groupId);
  const visible = noteCanKeepHighlight(snaps[0].note, segs);
  offerUndoRemoved(snaps, visible ? 'Note and highlight deleted' : 'Note deleted');
}

/** "Highlighted · Undo" after a new mark: Undo takes it off again. The reader's first one says where they are all found.
 * @param {string} groupId @param {string} [text] */
export function offerUndoAdded(groupId, text) {
  const ann = _ann();
  const first = !!ann && typeof ann.all === 'function' && countMarks(ann.all()) === 1;
  showUndoToast('vot-toast-mark-added', (text || 'Highlighted') + (first ? '. In Library, under Highlights.' : ''), () => _ann().removeGroup(groupId));
}

/** A new note is saved, and where it is found again: its sheet closes, and in the text only a small sign is left. */
export function sayNoteSaved() {
  showToast({ id: 'vot-toast-note-saved', className: 'vot-toast', text: 'Note saved. In Library, under Notes.' });
}

/** Where a note went that was just put in other notebooks: out of the list it was in, it is out of sight.
 * @param {string[]} names the notebooks it is in now */
export function sayNoteMoved(names) {
  const text = names.length === 1 ? 'Moved to “' + names[0] + '”' : names.length ? 'Now in ' + names.length + ' notebooks' : 'Now in no notebook';
  showToast({ id: 'vot-toast-note-moved', className: 'vot-toast', text });
}

/** Delete a bookmark and offer "Bookmark deleted · Undo": the same record back at its old place (0610).
 * @param {string} id */
export function removeBookmarkWithUndo(id) {
  const store = /** @type {any} */ (globalThis).BookmarkStore;
  if (!store || !id) return;
  const all = store.all() || [];
  const index = all.findIndex((b) => !!b && b.id === id);
  if (index < 0) return;
  const rec = all[index];
  store.remove(id);
  showUndoToast('vot-toast-bookmark-removed', 'Bookmark deleted', () => store.restore(rec, index));
}

/** Delete a link and offer "Link removed · Undo": the same record back at its old index (0610).
 * @param {string} id */
export function removeLinkWithUndo(id) {
  const store = /** @type {any} */ (globalThis).LinkStore;
  if (!store || !id) return;
  const all = store.all() || [];
  const index = all.findIndex((l) => !!l && l.id === id);
  if (index < 0) return;
  const rec = all[index];
  store.remove(id);
  showUndoToast('vot-toast-link-removed', 'Link removed', () => (typeof store.restore === 'function' ? store.restore(rec, index) : store.add(rec)));
}

/** "Link removed · Undo". @param {any} link */
export function offerUndoLinkRemoved(link) {
  const store = /** @type {any} */ (globalThis).LinkStore;
  if (!link || !store) return;
  showUndoToast('vot-toast-link-removed', 'Link removed', () => store.add(link));
}
