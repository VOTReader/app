/* ═══════════════════════════════════════════════════════════════════════
   useUnsavedNotesRestore — a note whose save failed comes back (lw-data-24.12)
   ═══════════════════════════════════════════════════════════════════════
   Two tabs and a newer build: the other tab upgrades the database, this tab's
   connection closes, and a note saved here meets a VersionError and is never
   stored. Its words, its record and its marks wait in the note draft
   (utils/note-draft.js). Once at start, when the note and mark stores have
   loaded (the database answers), the words localStorage lost when the whole
   browser died come back (bringBackNoteDrafts); then restoreUnsavedNotes puts
   back each such note that is not in the database. PARAMS: none. Reads the
   NoteStore / AnnotationStore modules.
   ═══════════════════════════════════════════════════════════════════════ */
import { NoteStore } from '../stores/note-store.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { bringBackNoteDrafts, restoreUnsavedNotes } from '../utils/note-draft.js';

export function useUnsavedNotesRestore() {
  React.useEffect(() => {
    let done = false;
    /** @type {(() => void)[]} */
    const unsubs = [];
    const stop = () => { done = true; for (const u of unsubs.splice(0)) u(); };
    const tryNow = () => {
      if (done || !NoteStore.isReady() || !AnnotationStore.isReady()) return;
      stop();
      void bringBackNoteDrafts().then(() => restoreUnsavedNotes(NoteStore, AnnotationStore));
    };
    unsubs.push(NoteStore.subscribe(tryNow), AnnotationStore.subscribe(tryNow));
    tryNow();
    return stop;
  }, []);
}
