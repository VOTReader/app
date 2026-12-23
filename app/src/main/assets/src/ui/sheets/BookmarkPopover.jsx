/* ═══════════════════════════════════════════════════════════════════════
   BookmarkPopover — the tap-an-existing-bookmark menu, Cluster D (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   AppShellSheets mounts this in the ALWAYS-PRESENT app shell: any bookmark
   glyph in a chapter, a letter or the margin opens it through
   window.__openBookmarkPopover, on screens that have nothing to do with My
   Bookmarks. So when the screen left the cold-boot path for the lazy
   bundle-g (2026-09-22 until lz1, 2026-10-13), the popover stayed behind —
   a shell that reaches for a symbol inside a bundle the reader may never
   load is a shell that breaks.

   Free globals (filled before bundle-d's screens render): React,
   BookmarkStore, useFocusTrap, ConfirmStrip (relativeDate is imported).
   ═══════════════════════════════════════════════════════════════════════ */

import { relativeDate } from '../../utils/dates.js';
import { removeBookmarkWithUndo } from '../../utils/annotation-undo.js';
import { showUndoToast } from '../../utils/toast.js';
import { opensAtLine, paragraphOf } from '../components/bookmark-place.js';
import { psalmName } from '../../utils/chapter-name.js';

/* feat-audit 2 (hub ruling 11-28): `here` is the place in view, handed over by the top bar's bookmark
   ({ key, words }; bookmark-place.js). Each bookmark shows where it opens; Move here, shown only where the place
   in view is not the bookmark's own paragraph, moves it there (key and words) with Undo. A margin icon hands
   over no place, so no Move here. */
/** @param {{ bkmIds: string[], x: number, y: number, onClose: () => void, onDeleteDone?: () => void, onNavigate?: any,
 *   here?: { key: string, words: string } | null }} props */
export function BookmarkPopover({ bkmIds, x, y, onClose, onDeleteDone, here }) {
  var useState = React.useState;
  var _ci = useState(null); var confirmingId = _ci[0]; var setConfirmingId = _ci[1];

  var bookmarks = (bkmIds || []).map(function(id) { return BookmarkStore.get(id); }).filter(Boolean);
  var popoverOpen = !!(bkmIds && bkmIds.length && bookmarks.length);
  var trapRef = useFocusTrap(popoverOpen);
  React.useEffect(function() {
    if (bkmIds && bkmIds.length && bookmarks.length === 0) onClose();
  }, [bkmIds, bookmarks.length, onClose]);
  // n6-13: a bookmark near the bottom opened its popover off the screen. Once
  // drawn, it is measured; one that would not fit below the tap opens above it.
  var _ft = useState(null); var fitTop = _ft[0]; var setFitTop = _ft[1];
  React.useLayoutEffect(function() {
    var el = trapRef.current;
    if (!popoverOpen || !el) return;
    var h = el.getBoundingClientRect().height;
    var room = window.innerHeight - 8;
    var next = Math.max(8, y) + h > room ? Math.max(8, Math.min(y - h - 8, room - h)) : null;
    if (next !== fitTop) setFitTop(next);
  }, [popoverOpen, y, bookmarks.length, confirmingId, fitTop, setFitTop, trapRef]);
  if (!popoverOpen) return null;

  function doDelete(bkm) {
    removeBookmarkWithUndo(bkm.id);
    onDeleteDone && onDeleteDone();
    if (bookmarks.length <= 1) onClose();
    else setConfirmingId(null);
  }

  function moveHere(bkm) {
    var before = { hlKey: bkm.hlKey, text: bkm.text };
    BookmarkStore.update(bkm.id, { hlKey: here.key, text: here.words || undefined });
    onClose();
    showUndoToast('vot-toast-bookmark-moved', 'Bookmark moved here.', function() { BookmarkStore.update(bkm.id, before); });
  }

  var popX = Math.max(8, Math.min(x - 80, window.innerWidth - 320));
  var popY = fitTop != null ? fitTop : Math.max(8, y);

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 8800 }} aria-hidden="true" onClick={onClose} />
      <div
        className="bkm-popover"
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-label="Bookmark actions"
        style={{ left: popX, top: popY, zIndex: 8801 }}
        onClick={function(e) { e.stopPropagation(); }}
      >
        {bookmarks.map(function(bkm) {
          var isConfirming = confirmingId === bkm.id;
          var dateStr = relativeDate(bkm.created);
          var hasThought = !!(bkm.thought && bkm.thought.trim().length);
          var opens = opensAtLine(bkm);
          var name = psalmName(bkm.label) || 'no name';   // the first of them is what the voice lands on
          var canMove = !!(here && here.key && here.key !== paragraphOf(bkm.hlKey));

          return (
            <div key={bkm.id} className="bkm-popover-item">
              {!isConfirming && (
                <>
                  <div className="bkm-popover-label">{psalmName(bkm.label) || '(no name)'}</div>
                  {opens && <div className="bkm-popover-opens">{opens}</div>}
                  {dateStr && <div className="bkm-popover-date">{dateStr}</div>}
                  {/* Legacy records may still carry a saved thought — keep
                      DISPLAYING user data; only the add/edit affordance was
                      removed (owner call, 2026-07-12). */}
                  {hasThought && <div className="bkm-popover-thought">{bkm.thought}</div>}
                  <div className="bkm-popover-actions">
                    {/* intuit-fix #58: the popover opens only where its bookmarks are (the top bar's bookmark on a
                        bookmarked chapter, a verse icon carrying more than one), so Open went to the page the reader
                        was on. Edit opens the edit sheet a single bookmark's icon opens, told the reader is there. */}
                    <button className="bkm-popover-btn" aria-label={'Edit bookmark: ' + name} onClick={function() { onClose(); if (window.__bookmarkEdit) window.__bookmarkEdit(bkm.id, { atSource: true }); }}>Edit</button>
                    {canMove && <button className="bkm-popover-btn" aria-label={'Move here: ' + name} onClick={function() { moveHere(bkm); }}>Move here</button>}
                    <button className="bkm-popover-btn bkm-popover-btn-danger" aria-label={'Delete bookmark: ' + name} onClick={function() { setConfirmingId(bkm.id); }}>Delete</button>
                  </div>
                </>
              )}
              {isConfirming && (
                <ConfirmStrip
                  style={{ padding: '8px 10px' }}
                  question="Delete this bookmark?"
                  onCancel={function() { setConfirmingId(null); }}
                  onConfirm={function() { doDelete(bkm); }}
                />
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
