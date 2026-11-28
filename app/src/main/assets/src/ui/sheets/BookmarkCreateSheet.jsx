/* ═══════════════════════════════════════════════════════════════════════
   BookmarkCreateSheet — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { _bookmarkSourcePlace, _bookmarkSourceNumber } from '../../utils/bookmark-source.js';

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
  var isEditMode = !!(pending && pending.editId);

  var _label = useState(
    isEditMode ? (pending.currentLabel || '') : ((pending && pending.defaultLabel) || '')
  );
  var label = _label[0]; var setLabel = _label[1];

  // Inline delete-confirm state (tap-confirm strip, never instant)
  var _confirmDel = useState(false);
  var confirmingDelete = _confirmDel[0]; var setConfirmingDelete = _confirmDel[1];

  // Track the label the sheet opened with so we can gate the Save button
  // on an actual change. In EDIT mode this prevents accidental no-op writes
  // (the user opens, glances, taps ✓ out of habit → silent no-op + 'updated'
  // timestamp bump). In CREATE mode we still want Save tappable on first
  // glance, so this ref just records the auto-derived default; the canSave
  // rule below treats CREATE differently (any non-empty label is fine).
  // Seeded with the SAME value the label state starts from — the re-sync
  // effect below only fires after the first paint, and an unseeded ref left
  // EDIT-mode Save enabled (comparing against '') until then.
  var initialRef = useRef({
    label: isEditMode ? (pending.currentLabel || '') : ((pending && pending.defaultLabel) || '')
  });

  // Re-sync local state if a different `pending` arrives. The two-key
  // dependency captures both mode (editId) and instance (hlKey), so
  // back-to-back opens (e.g. close edit → open create on another spot)
  // both reset cleanly. Names extracted to satisfy
  // react-hooks/exhaustive-deps's "no complex expressions in dep array".
  var pendingEditId = pending && pending.editId;
  var pendingHlKey = pending && pending.hlKey;
  useEffect(function() {
    if (!pending) return;
    if (pending.editId) {
      setLabel(pending.currentLabel || '');
      initialRef.current = { label: pending.currentLabel || '' };
    } else {
      setLabel(pending.defaultLabel || '');
      initialRef.current = { label: pending.defaultLabel || '' };
    }
    setConfirmingDelete(false);
    // Focus the label input on mount so users can immediately refine it
    // in CREATE mode or jump straight to editing in EDIT mode.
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

  // canSave drives both the visual disabled state and the keyboard-shortcut
  // guard. EDIT-mode: only if the label differs from what we opened with
  // (whitespace-tolerant) and is not empty (commit would fall back to the
  // old label: a no-op write). CREATE-mode: a non-empty label is enough — the
  // auto-derived default satisfies this on first render so the fast
  // "highlight → ✓" path stays one tap.
  var canSave;
  if (isEditMode) {
    canSave = label.trim().length > 0 && label.trim() !== initialRef.current.label.trim();
  } else {
    canSave = label.trim().length > 0;
  }

  // Wire Android hardware back to dismiss (same save/restore pattern
  // every overlay in the app uses).
  useEffect(function() {
    if (!pending) return;
    var prev = window.__closeSheet;
    window.__closeSheet = onCancel;
    return function() { window.__closeSheet = prev || null; };
  }, [pending, onCancel]);

  if (!pending) return null;

  function commit() {
    var trimmedLabel = label.trim() || pending.defaultLabel || pending.currentLabel || 'Bookmark';
    // The "thought" free-text feature was removed (owner call, 2026-07-12);
    // an existing thought on a legacy record passes through untouched so an
    // edit never destroys old data.
    // A new bookmark keeps the words it was made on (W48: its icon follows
    // them after an edit); an edit leaves the record's own words alone.
    onConfirm(Object.assign({
      editId: pending.editId || null,
      hlKey: pending.hlKey,
      label: trimmedLabel,
      thought: isEditMode ? (pending.currentThought || '') : ''
    }, !isEditMode && typeof pending.text === 'string' && pending.text ? { text: pending.text } : {}));
  }

  function handleDelete() {
    if (!confirmingDelete) { setConfirmingDelete(true); return; }
    if (typeof onDelete === 'function') onDelete(pending.editId);
  }

  function handleOpen() {
    if (typeof onOpen === 'function') onOpen(pending.editId);
  }

  var title = isEditMode ? 'Edit bookmark' : 'New bookmark';
  var saveTitle = isEditMode ? 'Save changes' : 'Save bookmark';

  return (
    <div className="link-picker-overlay" onClick={onCancel}>
      <div
        className={'link-picker-sheet rd-form-sheet bkm-create-sheet' + (isEditMode ? ' bkm-create-sheet-edit' : '')}
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bookmark-create-title"
        onClick={function(e) { e.stopPropagation(); }}
      >
        {/* r-bm (the UI pass, mock v2 readers): a title, where it is, a name field, a line on where it is
            kept, then Cancel | Save in words at the foot. */}
        <div className="ui-sheet-head">
          <h2 className="ui-sheet-title" id="bookmark-create-title">{title}</h2>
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
              else if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
            }}
            placeholder="A short name for this bookmark…"
            aria-label="Bookmark name"
            maxLength={200}
          />
            {label && (
              <button type="button" className="rd-field-clear" aria-label="Clear the name"
                onClick={function() { setLabel(''); if (labelRef.current) labelRef.current.focus(); }}><UiIcon name="x" size="sm" /></button>
            )}
          </div>
          {!isEditMode && <p className="rd-note">Give it a name you will know it by. It is kept in Library, under Bookmarks.</p>}

          {/* Edit-mode actions: Open Source + Delete (tap-confirm). Only
              rendered when we're editing an existing bookmark.
              `pending.atSource` is set true by callers who know the user is
              already on the bookmarked passage (currently: inline-icon tap
              in dom-bookmarks.js). In that case the Open Source button is
              a no-op so we hide it — keeps the EDIT sheet tighter and
              avoids the dead-action confusion. Future callers from a list
              surface (e.g. BookmarksScreen → row → Edit, if/when wired)
              will leave atSource unset and get the Open button by default. */}
          {isEditMode && (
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
                  <span>Open Source</span>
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
                  question="Delete bookmark?"
                  onCancel={function() { setConfirmingDelete(false); }}
                  onConfirm={handleDelete}
                />
              )}
            </div>
          )}
        </div>
        <div className="ui-btn-row rd-foot">
          <button type="button" className="ui-btn" onClick={onCancel} aria-label="Cancel">Cancel</button>
          <button
            type="button"
            className="ui-btn is-primary navpick-confirm-green"
            onClick={canSave ? commit : undefined}
            disabled={!canSave}
            aria-label={saveTitle}
            title={canSave ? saveTitle : (isEditMode ? 'No changes to save' : 'Add a label')}
          >Save</button>
        </div>
      </div>
    </div>
  );
}
