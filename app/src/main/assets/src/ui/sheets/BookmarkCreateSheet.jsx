/* ═══════════════════════════════════════════════════════════════════════
   BookmarkCreateSheet — Cluster D (esbuild bundle-d.js)
   The sheet Edit opens on a bookmark (its name, Delete). A new bookmark is made on the tap (ChapterBookmarkBtn).
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { _bookmarkSourcePlace, _bookmarkSourceNumber } from '../../utils/bookmark-source.js';
import { useKeptName } from '../../hooks/use-kept-name.js';

/* r-bm (mock v2 readers): a letter's sheet says where it is, "Volume One · Letter 1"; anything without a letter
   number (a chapter, a study, a Holy Days entry) keeps its own name there. */
function whereLine(pending) {
  var num = pending.hlKey ? _bookmarkSourceNumber(pending.hlKey) : '';
  var place = num ? _bookmarkSourcePlace(pending.hlKey) : '';
  return place ? place + ' \u00b7 ' + num : (pending.sourceLabel || '');
}

/**
 * @param {{ pending: any, onConfirm: any, onCancel: any, onDelete?: any, onOpen?: any }} props
 */
export function BookmarkCreateSheet({ pending, onConfirm, onCancel, onDelete, onOpen }) {
  var useState = React.useState;
  var useEffect = React.useEffect;
  var useRef = React.useRef;

  var labelRef = useRef(null);
  var trapRef = useFocusTrap(!!pending);

  var _label = useState((pending && pending.currentLabel) || '');
  var label = _label[0]; var setLabel = _label[1];

  // Inline delete-confirm state (tap-confirm strip, never instant)
  var _confirmDel = useState(false);
  var confirmingDelete = _confirmDel[0]; var setConfirmingDelete = _confirmDel[1];

  // The label the sheet opened with: Save is on only for a change (a no-op write would only bump 'updated').
  // Seeded with the SAME value the label state starts from: the re-sync effect below only fires after the first
  // paint, and an unseeded ref left Save enabled (comparing against '') until then.
  var initialRef = useRef((pending && pending.currentLabel) || '');

  // Re-sync local state if a different `pending` arrives (back-to-back opens). Names extracted to satisfy
  // react-hooks/exhaustive-deps's "no complex expressions in dep array".
  var pendingEditId = pending && pending.editId;
  var pendingHlKey = pending && pending.hlKey;
  useEffect(function() {
    if (!pending) return;
    setLabel(pending.currentLabel || '');
    initialRef.current = pending.currentLabel || '';
    setConfirmingDelete(false);
    // Focus the label input on mount: straight to editing.
    var focusTimer = setTimeout(function() {
      if (labelRef.current) {
        labelRef.current.focus();
        labelRef.current.select();
      }
    }, 60);
    // A sheet closed (or re-targeted) within the 60 ms takes its focus call along (leak hunt 2026-11-01).
    return function() { clearTimeout(focusTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effect intent is re-sync ONLY when pending switches identity (editId/hlKey are the mode + instance keys). pending itself reads other fields at fire-time but tracking it would re-fire on every parent re-render. setLabel/setConfirmingDelete are tuple-unpacked useState setters (identity-stable).
  }, [pendingEditId, pendingHlKey]);

  // Left without an answer, the name typed stays; Cancel leaves the one it had.
  var answered = useKeptName(pendingEditId, label, function(id, name) { BookmarkStore.update(id, { label: name }); });
  function cancel() { answered(true); onCancel(); }

  // canSave drives both the visual disabled state and the keyboard-shortcut guard: the label differs from what we
  // opened with (whitespace-tolerant) and is not empty.
  var canSave = label.trim().length > 0 && label.trim() !== initialRef.current.trim();

  if (!pending) return null;

  function commit() {
    // The "thought" free-text feature was removed (owner call, 2026-07-12);
    // an existing thought on a legacy record passes through untouched so an
    // edit never destroys old data. The record's own words (`text`) are left alone too.
    answered();
    onConfirm({ editId: pending.editId, label: label.trim(), thought: pending.currentThought || '' });
  }

  function handleDelete() {
    if (!confirmingDelete) { setConfirmingDelete(true); return; }
    answered();
    if (typeof onDelete === 'function') onDelete(pending.editId);
  }

  function handleOpen() {
    if (typeof onOpen === 'function') onOpen(pending.editId);
  }

  return (
    <div className="link-picker-overlay" onClick={onCancel}>
      <div
        className="link-picker-sheet rd-form-sheet bkm-create-sheet"
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bookmark-create-title"
        onClick={function(e) { e.stopPropagation(); }}
      >
        {/* r-bm (the UI pass, mock v2 readers): a title, where it is, a name field, a line on where it is
            kept, then Cancel | Save in words at the foot. */}
        <div className="ui-sheet-head">
          <h2 className="ui-sheet-title" id="bookmark-create-title">Edit bookmark</h2>
          {whereLine(pending) && <div className="ui-sheet-sub bkm-create-source">{whereLine(pending)}</div>}
          {pending.opensAt && <div className="ui-sheet-sub bkm-create-opens">{pending.opensAt}</div>}
        </div>
        <div className="bkm-create-body">
          <div className="ui-field is-square rd-field">
          <input
            ref={labelRef}
            className="bkm-create-label-input"
            type="text"
            value={label}
            onChange={function(e) { setLabel(e.target.value); }}
            onKeyDown={function(e) {
              if (e.key === 'Enter') { e.preventDefault(); if (canSave) commit(); }
              else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
            }}
            placeholder="A short name for this place"
            aria-label="Bookmark name"
            maxLength={200}
          />
            {label && (
              <button type="button" className="rd-field-clear" aria-label="Clear the name"
                onClick={function() { setLabel(''); if (labelRef.current) labelRef.current.focus(); }}><UiIcon name="x" size="sm" /></button>
            )}
          </div>

          {/* Open + Delete (tap-confirm). `pending.atSource`: the reader is already on the bookmarked passage (the
              inline icon in dom-bookmarks.js), where Open would do nothing, so it is not drawn. */}
          <div className="bkm-create-edit-actions">
            {!pending.atSource && (
              <button
                className="bkm-create-edit-btn"
                onClick={handleOpen}
                title="Open this passage"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
                <span>Open</span>
              </button>
            )}
            {!confirmingDelete && (
              <button
                className="bkm-create-edit-btn bkm-create-edit-btn-danger"
                onClick={handleDelete}
                title="Delete this bookmark"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                </svg>
                <span>Delete</span>
              </button>
            )}
            {confirmingDelete && (
              <ConfirmStrip
                className="bkm-create-edit-confirm"
                question="Delete this bookmark?"
                onCancel={function() { setConfirmingDelete(false); }}
                onConfirm={handleDelete}
              />
            )}
          </div>
        </div>
        <div className="ui-btn-row rd-foot">
          <button type="button" className="ui-btn" onClick={cancel} aria-label="Cancel">Cancel</button>
          <button
            type="button"
            className="ui-btn is-primary navpick-confirm-green"
            onClick={canSave ? commit : undefined}
            disabled={!canSave}
            aria-label="Save changes"
            title={canSave ? 'Save changes' : 'No changes to save'}
          >Save</button>
        </div>
      </div>
    </div>
  );
}
