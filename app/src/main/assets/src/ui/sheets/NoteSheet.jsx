import { useStoreVersion } from '../../hooks/use-store-version.js';
import { uncoveredLine } from '../../renderer/mark-overlap.js';
import { marksHere } from './verse-tap.js';
import { noteCanKeepHighlight, deleteNoteWithUndo, sayNoteSaved } from '../../utils/annotation-undo.js';
import { NoteDeleteChoice } from '../components/NoteDeleteChoice.jsx';
import { noteAnchor, shareNote } from '../../utils/share-note.js';
import { noteSourceLabel } from '../../utils/note-source.js';
import { relativeDate } from '../../utils/dates.js';
import { cutAtWord } from '../../utils/cut-at-word.js';
import { SheetGrab } from '../components/SheetHandle.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { MARK_ROOM } from '../components/UiParts.jsx';
import { hasRoom, markBox, useNearWords } from '../components/near.js';
import { Tiles } from '../components/Tiles.jsx';
import { quotesKept } from '../components/VerseLines.jsx';
import { WrittenRefs } from '../components/WrittenRefs.jsx';
import { NOT_IN_A_NOTEBOOK } from '../../data/notebook-label.js';
import { openVerses, versesHere } from '../../utils/passage-pick.js';
import { selectionPlace } from './verse-tap.js';
import { focusHeading } from '../../utils/focus-return.js';
import {
  readNoteDraft, writeNoteDraft, clearNoteDraft, noteDraftRecoverable, clearNoteDraftWhenSaved, NOTE_DRAFT_DELAY_MS,
} from '../../utils/note-draft.js';

/**
 * Tab stays inside. The note deleted, or opened from the list, the focus goes to the verse it is on. A button that went
 * with what it did gives it to the question that came, or to the sheet's name, never to the page behind.
 * @param {string} groupId @param {string} hlKey @param {string} view
 */
function useNoteTrap(groupId, hlKey, view) {
  const on = React.useRef({ hlKey });
  const ref = useFocusTrap(true, { returnFocus: (prev) => (NoteStore.get(groupId) && !prev?.matches('h1, body') ? null : selectionPlace(on.current)) });
  React.useEffect(() => {
    if (ref.current && document.activeElement === document.body) focusHeading(/** @type {HTMLElement} */ ([...ref.current.querySelectorAll('.ui-sheet-title, .ui-confirm-q')].pop()));
  }, [ref, view]);
  return ref;
}

/**
 * @param {{ groupId: any, startInEditMode: any, freshGroup?: any, onClose: any, onOpenNotebookPicker?: any, onNavigate?: any }} props
 */
export function NoteSheet({ groupId, startInEditMode, freshGroup, onClose, onOpenNotebookPicker, onNavigate }) {
  useStoreVersion(NoteStore);
  useStoreVersion(AnnotationStore);
  const note = NoteStore.get(groupId);
  const segs = AnnotationStore.getByGroup(groupId);
  // Words typed here before a crash or a closed tab come back in the editor, unsaved (utils/note-draft.js).
  const [recovered] = React.useState(() => {
    const d = readNoteDraft(groupId);
    return noteDraftRecoverable(d, note) ? d : null;
  });
  const [mode, setMode] = React.useState(startInEditMode || recovered ? 'edit' : 'read');
  const [body, setBody] = React.useState(recovered ? recovered.body : (note ? note.body || '' : ''));
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [showColors, setShowColors] = React.useState(false);
  // Leaving with unsaved words asks first, and remembers where he was going: 'cancel' back to the note, 'close' out of
  // the sheet.
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(/** @type {null | 'cancel' | 'close'} */ (null));
  const textareaRef = React.useRef(/** @type {HTMLTextAreaElement | null} */ (null));
  const middleRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const trapRef = useNoteTrap(groupId, segs[0]?.key, mode + confirmDelete + showColors);   // before the box takes the focus: it remembers what had it
  // Read on a computer it stands by its words, and stays there while it asks; written, or without them on the page, in
  // the middle.
  const byWords = mode === 'read' && hasRoom() && !!markBox(groupId, segs[0]?.key);
  useNearWords(trapRef, byWords, () => markBox(groupId, segs[0]?.key), () => confirmDelete || showColors);

  React.useEffect(() => {
    const ta = textareaRef.current, middle = middleRef.current;
    if (mode !== 'edit' || !ta || !middle) return undefined;
    ta.focus();
    // Move cursor to end so Edit-after-existing-content lands at the tail
    ta.setSelectionRange(ta.value.length, ta.value.length);
    // The box is as tall as its words (four lines at least), so the sheet's middle scrolls: when the keyboard comes up, the
    // end he is writing at stays in sight.
    if (typeof ResizeObserver !== 'function') return undefined;
    let room = middle.clientHeight;
    const ro = new ResizeObserver(() => {
      const more = middle.clientHeight - room;
      room += more;
      if (more > 0) middle.scrollTop -= more;   // the keyboard goes: what went up for it comes down again
      if (document.activeElement !== ta || ta.selectionEnd !== ta.value.length) return;
      ta.style.height = '0';
      const words = ta.scrollHeight;
      ta.style.height = '';
      middle.scrollTop += Math.max(0, ta.getBoundingClientRect().top + words + 6 - middle.getBoundingClientRect().bottom);
    });
    ro.observe(middle);
    ro.observe(ta);   // once the sheet is as tall as it gets, only the box still grows
    return () => ro.disconnect();
  }, [mode]);

  // Back and Escape go by requestClose, or unsaved words would go unasked.
  useModalRegistry({ id: 'note-sheet', dismiss: () => requestClose() });
  // ds2: the text being typed lives only here, so an app update waits until the edit ends.
  useUpdateHold(mode === 'edit', 'note');

  // The words being typed are written down a moment after a key, when the page is hidden, and when the sheet goes
  // without Save or Cancel. Refs, so the listeners read the latest.
  const bodyRef = React.useRef(body); bodyRef.current = body;
  const hadRef = React.useRef(note ? note.body || '' : '');   // the words the editing began with: what the store has besides came from another window
  const modeRef = React.useRef(mode); modeRef.current = mode;
  const discardedRef = React.useRef(false);   // Cancel's discard or Delete: the words go on purpose
  const foundRef = React.useRef(/** @type {{ kind: any, color: string, next: { style: string, color: string } } | null} */ (null));   // the look he found, while he edits
  const keepDraft = React.useCallback(() => {
    if (discardedRef.current || modeRef.current !== 'edit') return;
    const cur = NoteStore.get(groupId);
    if (!cur) return;
    // Unchanged words write nothing, unless a draft is there already: that one follows, or older words would be
    // offered.
    if (bodyRef.current !== hadRef.current || readNoteDraft(groupId)) writeNoteDraft(groupId, bodyRef.current);
  }, [groupId]);
  React.useEffect(() => {
    // A draft with nothing new goes once the store's last write is on disk: after a Save that failed it is the only
    // copy that lasts.
    if (!recovered && note) {
      const stale = readNoteDraft(groupId);
      if (stale) clearNoteDraftWhenSaved(NoteStore, groupId, stale.body);
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') keepDraft(); };
    window.addEventListener('pagehide', keepDraft);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', keepDraft);
      document.removeEventListener('visibilitychange', onVisibility);
      keepDraft();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: keepDraft reads refs; `recovered` and `note` are the opening values
  }, []);
  React.useEffect(() => { if (mode === 'edit') discardedRef.current = false; }, [mode]);
  // The first key starts the beat and the next ones do not put it off: who types without a pause is written down too.
  const beatRef = React.useRef(0);
  React.useEffect(() => {
    if (mode === 'edit' && !beatRef.current) beatRef.current = window.setTimeout(() => { beatRef.current = 0; keepDraft(); }, NOTE_DRAFT_DELAY_MS);
  }, [body, mode, keepDraft]);
  React.useEffect(() => () => { clearTimeout(beatRef.current); beatRef.current = 0; }, []);

  if (!note) return null;   // Note record went missing — close. One whose mark is gone (taken away in another window) still opens
  const color = note.color || 'yellow';
  const anchor = noteAnchor(note, segs);
  const truncatedAnchor = quotesKept(anchor.length > 220 ? cutAtWord(anchor, 220) + '…' : anchor, segs.map((s) => s.key).join(' '), segs[0]?.ann.start);

  // fresh: a note never saved, opened by the tap that made it (freshGroup) or brought back by its draft. Discarding it
  // removes the note (1), and the mark too if that tap made it (2); an older mark stays. 0: Cancel leaves it, as a note
  // may be kept without words.
  const fresh = note.body ? 0
    : startInEditMode && freshGroup !== undefined ? 1 + +freshGroup
    : recovered && note.updated === note.created ? 1 + +(segs[0]?.ann.created > note.created - 1000) : 0;
  const dirty = body.trim() !== hadRef.current.trim();
  const edit = () => { hadRef.current = note.body || ''; setBody(hadRef.current); setMode('edit'); };

  // s29.2: saving an edit of a note that already had words goes back to reading it; a new note closes as before.
  const save = () => {
    const edited = !!(note.body || '').trim();
    const words = NoteStore.joined(groupId, hadRef.current, body);
    // dl4: the words stay written down until the save that carries them is on disk.
    writeNoteDraft(groupId, words);
    // Deleted in another window meanwhile: the words saved here bring the note back, and its mark with it
    // (store-merge.js).
    if (segs[0]) AnnotationStore.convertGroup(groupId, segs[0].ann.kind);
    NoteStore.update(groupId, { body: words });
    // A write that fails keeps the note and its marks in the draft, put back at the next start. "Note saved" is said
    // only once it is.
    clearNoteDraftWhenSaved(NoteStore, groupId, words, AnnotationStore, edited ? undefined : sayNoteSaved);
    if (edited) setMode('read'); else { NoteDefaultStore.set(curStyle, color); onClose(); }
  };

  // The style and the colors change the text at once, so that he sees them on it: Cancel puts back the look he found.
  if (mode !== 'edit') foundRef.current = null;
  else if (!foundRef.current && segs[0]) foundRef.current = { kind: segs[0].ann.kind, color, next: NoteDefaultStore.get() };
  const putLookBack = () => {
    const was = foundRef.current;
    if (!was) return;
    NoteDefaultStore.set(was.next.style, was.next.color);
    if (was.kind === segs[0]?.ann.kind && was.color === color) return;
    AnnotationStore.recolorGroup(groupId, was.color);
    AnnotationStore.convertGroup(groupId, was.kind);
    NoteStore.update(groupId, { color: was.color });
  };

  /** @param {'cancel' | 'close'} intent */
  function performDiscard(intent) {
    discardedRef.current = true;   // the words go on purpose; editing again re-arms the draft (below)
    clearNoteDraft(groupId);
    setConfirmingDiscard(null);
    if (intent === 'cancel' || dirty) putLookBack();   // a tap beside the sheet with nothing typed leaves what he chose
    setBody(note.body || '');
    if (fresh) {
      if (fresh > 1) AnnotationStore.removeGroup(groupId);
      NoteStore.remove(groupId);
      onClose();
      return;
    }
    if (intent === 'close') { onClose(); return; }
    setMode('read');
  }

  /** @param {'cancel' | 'close'} intent */
  function requestCancel(intent) {
    if (dirty) { setConfirmingDiscard(intent); return; }
    performDiscard(intent);
  }

  // The one way out: the small panels first, then the question about unsaved words, then close.
  function requestClose() {
    // the note is gone: nothing to ask
    if (!note) { onClose(); return; }
    if (confirmingDiscard) { setConfirmingDiscard(null); return; }
    if (confirmDelete) { setConfirmDelete(false); return; }
    if (showColors) { setShowColors(false); return; }
    if (mode === 'edit') { requestCancel('close'); return; }
    onClose();
  }

  // The note's current visual style (legacy 'note' kind → 'highlight').
  const _segKind = segs[0]?.ann.kind;
  const curStyle = (_segKind === 'underline' || _segKind === 'squiggle') ? _segKind : 'highlight';

  const recolor = (c) => {
    AnnotationStore.recolorGroup(groupId, c);
    NoteStore.update(groupId, { color: c });
    // Whatever you last set a note to becomes the default for the next note.
    NoteDefaultStore.set(curStyle, c);
    setShowColors(false);
  };

  // A squiggle or a line can't be blank: it becomes yellow.
  const setStyle = (style) => {
    AnnotationStore.convertGroup(groupId, style);
    let c = color;
    if (style !== 'highlight' && c === 'blank') {
      c = 'yellow';
      AnnotationStore.recolorGroup(groupId, c);
      NoteStore.update(groupId, { color: c });
    }
    NoteDefaultStore.set(style, c);
  };

  // Delete offers the note alone (gold; its words stay marked) or the note and its mark, and says so when an older mark
  // under it will come back. Undo brings back what was there.
  const canKeep = noteCanKeepHighlight({ color }, segs);

  /** @param {boolean} keep */
  const remove = (keep) => {
    discardedRef.current = true;   // dl4: a deleted note keeps no draft
    clearNoteDraft(groupId);
    deleteNoteWithUndo(groupId, keep);
    onClose();
  };

  // The note stays open on screen, so a refused share can point the reader at its text (utils/share-note.js).
  const share = () => { void shareNote(note, segs); };

  // The verse's own sheet (Copy, Compare, Listen, …), which a tap on a verse with a note does not open: by its name here.
  const verses = mode === 'edit' ? [] : versesHere(segs.map((s) => s.key));
  const toVerses = (/** @type {any} */ e) => { const tapped = e.detail > 0; onClose(); setTimeout(() => openVerses(verses, tapped), 0); };

  // One sheet. Writing: the place, its words as a quote that stays in sight, the box, Colour, a Notebook row, Cancel |
  // Save. Reading: the quote, the note, "when · notebook", and Edit / Notebook / Share / Delete as worded buttons.
  const nbNames = (note.notebookIds || []).map(id => NotebookStore.get(id)?.name).filter(Boolean);
  const openPicker = () => { onOpenNotebookPicker && onOpenNotebookPicker(groupId); };
  const styleBtn = (id, label, word) => (
    <button key={id} type="button" className={'ui-seg-item sel-style-btn' + (id === 'highlight' ? '' : ' sel-style-btn-' + id) + (curStyle === id ? ' active' : '')} onClick={() => setStyle(id)} aria-label={label} role="radio" aria-checked={curStyle === id}>{word}</button>
  );
  const colours = (
    <div className="rd-colors note-sheet-colors" role="radiogroup" aria-label="Color">
      {curStyle === 'highlight' && (
        <button type="button" className={'sel-color-btn' + (color === 'blank' ? ' active' : '')} data-color="blank"
          onClick={() => recolor('blank')} title="No color, only a small note sign" aria-label="No color, only a small note sign" role="radio" aria-checked={color === 'blank'} />
      )}
      {HL_COLORS.map(c => (
        <button key={c} type="button" className={'sel-color-btn sel-color-' + curStyle + (color === c ? ' active' : '')} data-color={c}
          onClick={() => recolor(c)} title={c} aria-label={c} role="radio" aria-checked={color === c} />
      ))}
    </div>
  );
  const when = relativeDate(note.updated || note.created);
  const where = nbNames.length ? nbNames.join(', ') : NOT_IN_A_NOTEBOOK;

  return (
    <div className="note-sheet-overlay" onClick={requestClose}>
      <div className={'note-sheet rd-form-sheet rd-note-sheet' + (byWords ? ' is-near' : '')} ref={trapRef} role="dialog" aria-modal="true" aria-labelledby="note-sheet-title" onClick={e => e.stopPropagation()}>
        <SheetGrab onClose={requestClose} />
        {mode === 'edit' ? (
          <>
            <div className="ui-sheet-head">
              <h2 className="ui-sheet-title" id="note-sheet-title" aria-label={(note.body ? 'Edit note, ' : 'New note, ') + noteSourceLabel(note)}>{noteSourceLabel(note)}</h2>
            </div>
            <div className="rd-note-middle" ref={middleRef}>
            <div className="rd-quote note-sheet-anchor">{truncatedAnchor}</div>
            <div className="note-sheet-grow" data-rep={body}>
              <textarea
                ref={textareaRef}
                className="note-sheet-textarea"
                value={body}
                onChange={e => setBody(e.target.value)}
                placeholder="Write your note (optional)"
                aria-label="Note text"
              />
            </div>
            {/* intuit-fix #78: the switch and the colours under it change how the marked words look, not only their colour */}
            {segs[0] && <>
            <div className="rd-label">How it looks in the text</div>
            <div className="ui-seg rd-seg" style={MARK_ROOM} role="radiogroup" aria-label="Style">
              {styleBtn('highlight', 'Highlight', 'Highlighter')}
              {styleBtn('underline', 'Underline', 'Underline')}
              {styleBtn('squiggle', 'Wavy underline', 'Wavy')}
            </div>
            {colours}
            </>}
            <div className="ui-group is-inset rd-note-nb">
              <button type="button" className="ui-row is-one no-lead ui-row-press note-edit-nb-row" onClick={openPicker}>
                <span className="ui-row-title">Notebook</span>
                <span className={'ui-row-value' + (nbNames.length ? '' : ' is-none')}>{nbNames.length ? nbNames.join(', ') : 'Not in one'}</span>
                <UiIcon name="chev" size="sm" className="ui-row-chev" />
              </button>
            </div>
            </div>
            {confirmingDiscard ? (
              <ConfirmStrip
                className="note-sheet-discard-confirm"
                question={fresh ? 'Discard this note?' : 'Discard changes?'}
                yesLabel="Yes, discard"
                onCancel={() => setConfirmingDiscard(null)}
                onConfirm={() => performDiscard(confirmingDiscard)}
              />
            ) : (
              <div className="ui-btn-row rd-foot">
                <button type="button" className="ui-btn note-sheet-secondary" onClick={() => requestCancel('cancel')}>Cancel</button>
                <button type="button" className="ui-btn is-primary note-sheet-save" onClick={save}>Save</button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="rd-note-head">
              <button type="button" className="note-sheet-color-hit" onClick={() => setShowColors(v => !v)} title="Change color" aria-label="Change note color" aria-expanded={showColors}>
                <span className="note-sheet-color-dot sel-color-btn" data-color={color} aria-hidden="true" />
              </button>
              <h2 className="ui-sheet-title" id="note-sheet-title">Note</h2>
              <button type="button" className="rd-field-clear rd-note-close" onClick={requestClose} aria-label="Close"><UiIcon name="x" /></button>
            </div>
            <div className="rd-note-middle">
            {showColors && colours}
            <div className="rd-quote note-sheet-anchor">{truncatedAnchor}</div>
            {!!verses.length && <button type="button" className="ui-link rd-note-verse" onClick={toVerses} aria-haspopup="dialog">{noteSourceLabel(note)}<UiIcon name="chev" /></button>}
            {note.body
              ? <div className="note-sheet-body"><WrittenRefs text={note.body} onRef={onNavigate && ((to) => { onClose(); onNavigate(to, { sourceLetterTitle: _bookmarkSourceLabel(segs[0]?.key || note.keys[0]) }); })} /></div>
              : <button type="button" className="ui-btn is-text note-sheet-empty-btn" onClick={edit}><UiIcon name="pen" size="sm" />Write a note</button>}
            <div className="note-sheet-date">{[when, where].filter(Boolean).join(' · ')}</div>
            </div>
            {confirmDelete ? (
              <div className="note-sheet-menu">
                <NoteDeleteChoice question="Delete this note?" canKeep={canKeep} uncovered={canKeep ? uncoveredLine([groupId], marksHere) : ''} back
                  onKeep={() => remove(true)} onBoth={() => remove(false)} onCancel={() => setConfirmDelete(false)} />
              </div>
            ) : (
              <Tiles>
                <button type="button" className="rd-tile" onClick={edit}><UiIcon name="pen" /><span>Edit</span></button>
                <button type="button" className="rd-tile" onClick={openPicker} aria-haspopup="dialog"><UiIcon name="journal" /><span>Notebook</span></button>
                <button type="button" className="rd-tile" onClick={share}><UiIcon name="share" /><span>Share</span></button>
                <button type="button" className="rd-tile is-danger" onClick={() => setConfirmDelete(true)}><UiIcon name="trash" /><span>Delete</span></button>
              </Tiles>
            )}
          </>
        )}
      </div>
    </div>
  );
}
