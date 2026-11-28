// @ts-check
/* NoteDeleteChoice — the answer to "Delete this note?" (held4 #32, Corbin 11-28 via the hub's ruling).
   Deleting a note used to take the highlight under it too, and the confirm called it a "mark". Now it offers both,
   the lighter one gold: "Delete note" leaves the words highlighted as a plain highlight; "Delete note and highlight"
   removes both. A note on a no-colour highlight has nothing to keep, so it gets the one button. The buttons stack, so
   the long label never wraps a word alone at large text. The caller draws the question (its sheet's title, or
   `question` here when it sits inside another sheet) and runs the delete (deleteNoteWithUndo). */
import { UiButton } from './UiParts.jsx';

/** @param {{ canKeep: boolean, uncovered?: string, question?: string, onKeep: () => void, onBoth: () => void, onCancel: () => void, back?: boolean }} props */
export function NoteDeleteChoice({ canKeep, uncovered = '', question, onKeep, onBoth, onCancel, back = false }) {
  const _id = React.useId();
  // inline (inside the note's own sheet) the phone's Back steps out of the question first, as ConfirmStrip's does
  useModalRegistry({ id: 'note-delete:' + _id, dismiss: onCancel, active: back });
  // uncoveredLine's "The yellow under it shows again." belongs to the button that takes the highlight
  const goes = uncovered ? 'If the highlight goes, ' + uncovered.charAt(0).toLowerCase() + uncovered.slice(1) : '';
  return (
    <div className="ui-confirm note-delete-choice">
      {question || canKeep ? (
        <div className="ui-confirm-text">
          {question ? <p className="ui-confirm-q">{question}</p> : null}
          {canKeep ? <p className="ui-confirm-line">The highlight can stay in the text.</p> : null}
          {canKeep && goes ? <p className="ui-confirm-line">{goes}</p> : null}
        </div>
      ) : null}
      <div className="note-delete-actions">
        <UiButton kind="primary" wide onClick={canKeep ? onKeep : onBoth}>Delete note</UiButton>
        {canKeep ? <UiButton danger wide onClick={onBoth}>Delete note and highlight</UiButton> : null}
        <UiButton kind="text" wide onClick={onCancel}>Cancel</UiButton>
      </div>
    </div>
  );
}
