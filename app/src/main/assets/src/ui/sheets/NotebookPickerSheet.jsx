/* Which notebooks a note is in. Ticks are held here and written only by Save; every other way out drops them, and asks
   first when something changed. Making a notebook (Create) happens at once; one is deleted where it is open, in Notes. */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { SheetGrab } from '../components/SheetHandle.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { NOT_IN_A_NOTEBOOK } from '../../data/notebook-label.js';
import { sayNoteMoved } from '../../utils/annotation-undo.js';

/** @param {{ groupId: string, quiet?: boolean, onClose: () => void }} props  quiet: the note's own sheet is open under it, and shows its notebook */
export function NotebookPickerSheet({ groupId, quiet = false, onClose }) {
  // Subscribe to both stores. The note's notebookIds list is in NoteStore;
  // the available notebooks list is in NotebookStore.
  useStoreVersion(NoteStore);
  useStoreVersion(NotebookStore);
  const note = NoteStore.get(groupId);
  const notebooks = NotebookStore.list();
  const [newName, setNewName] = React.useState('');
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(false);
  // The ticks, read from the store once as it opens.
  const [selected, setSelected] = React.useState(
    () => new Set((NoteStore.get(groupId) || {}).notebookIds || [])
  );
  const inputRef = React.useRef(null);

  // Back and Escape go by requestClose, so unsaved ticks are asked about.
  useModalRegistry({ id: 'notebook-picker-sheet', dismiss: () => requestClose() });
  // [13] focus trap — Tab stays inside the picker (mounted = open).
  const trapRef = useFocusTrap(true);

  if (!note) return null;

  // Changed? The ticks against the store. Deleted notebooks are gone from both.
  const storedIds = new Set(note.notebookIds || []);
  const dirty = !!newName.trim() || selected.size !== storedIds.size
    || [...selected].some((id) => !storedIds.has(id));

  const createNotebook = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const nb = NotebookStore.add(trimmed);
    if (nb) {
      // Pre-select the fresh notebook in the BUFFER — committed on Save.
      setSelected((prev) => { const next = new Set(prev); next.add(nb.id); return next; });
      setNewName('');
    }
  };

  const toggle = (nbId) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(nbId)) next.delete(nbId); else next.add(nbId);
      return next;
    });
  };

  const commit = () => {
    // A name still in the field is the notebook he means: Save makes it and files the note there.
    const typed = newName.trim(), made = typed ? NotebookStore.add(typed) : null;
    const picked = made ? new Set([...selected, made.id]) : selected;
    // Written as a difference, and only for notebooks that still exist.
    const list = NotebookStore.list();
    const valid = new Set(list.map((nb) => nb.id));
    const current = new Set(note.notebookIds || []);
    picked.forEach((id) => {
      if (!current.has(id) && valid.has(id)) NoteStore.toggleNotebook(groupId, id);
    });
    current.forEach((id) => {
      if (!picked.has(id)) NoteStore.toggleNotebook(groupId, id);
    });
    if (!quiet) sayNoteMoved(list.filter((nb) => picked.has(nb.id)).map((nb) => nb.name));
    onClose();
  };

  // Single dismissal entry point — ×, backdrop, Escape, Android back.
  function requestClose() {
    if (confirmingDiscard) { setConfirmingDiscard(false); return; }
    if (dirty) { setConfirmingDiscard(true); return; }
    onClose();
  }

  /** An empty ring unpicked, a tick picked. @param {string} key @param {string} name @param {boolean} on @param {() => void} onClick */
  const row = (key, name, on, onClick) => (
    <button key={key} type="button" className={'ui-row is-one no-lead ui-row-press' + (on ? ' checked' : '')} role="checkbox" aria-checked={on} onClick={onClick}>
      <span className="ui-row-title">{name}</span>
      {on ? <span className="ui-row-mark is-tick"><UiIcon name="check" size="sm" /></span> : <span className="ui-row-mark is-tick is-off" aria-hidden="true" />}
    </button>
  );

  // First "Not in a notebook" (a tap takes the note out of all), then each notebook, "New notebook", and Cancel | Save.
  return (
    <div className="nb-picker-overlay" onClick={requestClose}>
      <div className="nb-picker rd-form-sheet rd-nb-sheet" ref={trapRef} role="dialog" aria-modal="true" aria-labelledby="notebook-picker-title" onClick={e => e.stopPropagation()}>
        <SheetGrab onClose={requestClose} />
        <div className="ui-sheet-head">
          <h2 className="ui-sheet-title" id="notebook-picker-title">Notebook</h2>
        </div>
        <div className="ui-group is-inset nb-picker-list">
          {row('none', NOT_IN_A_NOTEBOOK, selected.size === 0, () => setSelected(new Set()))}
          {notebooks.map((nb) => row(nb.id, nb.name, selected.has(nb.id), () => toggle(nb.id)))}
        </div>
        <div className="rd-label">New notebook</div>
        <div className="nb-picker-new">
          <div className="ui-field is-square rd-field">
            <input
              ref={inputRef}
              className="nb-picker-new-input"
              type="text"
              placeholder="Notebook name"
              aria-label="New notebook name"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); createNotebook(); } }}
              maxLength={60}
            />
          </div>
          <button type="button" className="ui-btn nb-picker-new-btn" onClick={createNotebook} disabled={!newName.trim()}>Create</button>
        </div>
        {/* Nothing is written before Save, which is off while nothing changed. Leaving with changes puts the question in the foot. */}
        {confirmingDiscard ? (
          <ConfirmStrip
            className="nb-picker-discard-confirm"
            question="Discard changes?"
            yesLabel="Yes, discard"
            onCancel={() => setConfirmingDiscard(false)}
            onConfirm={onClose}
          />
        ) : (
          <div className="ui-btn-row rd-foot">
            <button type="button" className="ui-btn nb-picker-cancel" onClick={requestClose}>Cancel</button>
            <button type="button" className="ui-btn is-primary nb-picker-save" onClick={commit} disabled={!dirty}
              title={dirty ? 'Save notebook changes' : 'No changes to save'}>Save</button>
          </div>
        )}
      </div>
    </div>
  );
}
