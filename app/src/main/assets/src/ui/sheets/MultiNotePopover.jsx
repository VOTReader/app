/* ═══════════════════════════════════════════════════════════════════════
   MultiNotePopover: which of the notes on one place, Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The app's sheet (ActionSheet): each note's words with the dot of its color,
   when, and its notebooks. A tap opens the note. It was a small box of its own
   beside the tap (12-24).
   ═══════════════════════════════════════════════════════════════════════ */

import { inQuotes, normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { relativeDate } from '../../utils/dates.js';
import { ActionSheet } from '../components/SelectField.jsx';
import { NoteDot, noteColor } from '../components/NoteRow.jsx';

/** @param {{ payload: { groupIds: string[] } | null, onClose: () => void, onPick: (groupId: string) => void }} props */
export function MultiNotePopover({ payload, onClose, onPick }) {
  const notes = (payload ? payload.groupIds : []).map((gid) => NoteStore.get(gid)).filter(Boolean);
  if (!notes.length) return null;
  return (
    <ActionSheet open onClose={onClose} title={notes.length + (notes.length === 1 ? ' note here' : ' notes here')} portal className="multinote-sheet"
      actions={notes.map((n) => ({
        id: n.groupId,
        lead: <span className="ui-row-lead"><NoteDot color={noteColor(n)} /></span>,
        label: n.body || (n.fullText ? inQuotes(normalizeExcerptDisplay(n.fullText)) : 'Empty note'),
        sub: [relativeDate(n.updated || n.created), ...(n.notebookIds || []).map((/** @type {string} */ id) => NotebookStore.get(id)).filter(Boolean).map((/** @type {any} */ nb) => nb.name)].join(' · '),
        keepOpen: true,   // onPick closes it as it opens the note
        onSelect: () => onPick(n.groupId),
      }))} />
  );
}
