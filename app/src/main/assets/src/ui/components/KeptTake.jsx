// @ts-check
/* A voice note that is in no entry, offered back as one row with its two buttons: in the Journal (JournalHubScreen) and in the
   entry it was recorded in (JournalEditorScreen). And the question every deletion of a voice note asks. Bundle-d. */

/** @param {{ className: string, onCancel: () => void, onConfirm: () => void }} props */
export function DeleteVoiceNote(props) {
  return <ConfirmStrip question="Delete this voice note?" yesLabel="Yes, delete" {...props} />;
}

/** @param {{ words: string, add: string, onAdd: () => void, onDelete: () => void }} props */
export function KeptTake({ words, add, onAdd, onDelete }) {
  const [asking, ask] = React.useState(false);
  return (
    <div className="jrn-unclaimed-row">
      <span className="jrn-unclaimed-when">{words}</span>
      {asking ? (
        <DeleteVoiceNote className="jrn-unclaimed-confirm" onCancel={() => ask(false)} onConfirm={() => { ask(false); onDelete(); }} />
      ) : (
        <span className="jrn-unclaimed-actions">
          <button type="button" className="ui-btn is-primary is-small" onClick={onAdd}>{add}</button>
          <button type="button" className="ui-btn is-small" onClick={() => ask(true)}>Delete</button>
        </span>
      )}
    </div>
  );
}
