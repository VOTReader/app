/* ═══════════════════════════════════════════════════════════════════════
   BookmarkPopover: the menu of a bookmark that is on this page, Cluster D (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   AppShellSheets mounts this in the ALWAYS-PRESENT app shell: the top bar's
   bookmark on a bookmarked page, and a margin icon that carries more than
   one, open it through window.__openBookmarkPopover. It is the app's sheet
   (ActionSheet), as the Bookmarks list's own menu is; it was a small box of
   its own beside the icon (12-24).

   Free globals (filled before bundle-d's screens render): React, BookmarkStore.
   ═══════════════════════════════════════════════════════════════════════ */

import { relativeDate } from '../../utils/dates.js';
import { removeBookmarkWithUndo } from '../../utils/annotation-undo.js';
import { showUndoToast } from '../../utils/toast.js';
import { opensAtLine, paragraphOf } from '../components/bookmark-place.js';
import { ActionSheet } from '../components/SelectField.jsx';
import { psalmName } from '../../utils/chapter-name.js';

const nameOf = (/** @type {any} */ b) => psalmName(b.label) || 'Bookmark';
/** Where it opens, below a page's top, and when it was made. @param {any} b */
const factsOf = (b) => [opensAtLine(b), relativeDate(b.created)].filter(Boolean).join(' · ');

/* feat-audit 2 (hub ruling 11-28): `here` is the place in view, handed over by the top bar's bookmark
   ({ key, words }; bookmark-place.js). Each bookmark shows where it opens; Move here, shown only where the place
   in view is not the bookmark's own paragraph, moves it there (key and words) with Undo. A margin icon hands
   over no place, so no Move here. Several on one place: the sheet names them, and a tap goes on to that one's menu. */
/** @param {{ bkmIds: string[], onClose: () => void, here?: { key: string, words: string } | null }} props */
export function BookmarkPopover({ bkmIds, onClose, here }) {
  const [picked, setPicked] = React.useState('');
  const [asking, setAsking] = React.useState(false);
  const bookmarks = (bkmIds || []).map((id) => BookmarkStore.get(id)).filter(Boolean);
  const gone = !!(bkmIds && bkmIds.length) && !bookmarks.length;
  React.useEffect(() => { if (gone) onClose(); }, [gone, onClose]);
  if (!bookmarks.length) return null;
  const bkm = bookmarks.length === 1 ? bookmarks[0] : bookmarks.find((b) => b.id === picked);
  if (!bkm) {
    return (
      <ActionSheet key="which" open onClose={onClose} title={bookmarks.length + ' bookmarks here'} portal
        actions={bookmarks.map((b) => ({ id: b.id, icon: 'mark', label: nameOf(b), sub: factsOf(b), keepOpen: true, onSelect: () => setPicked(b.id) }))} />
    );
  }
  if (asking) {
    return (
      <ActionSheet key="ask" open onClose={onClose} title="Delete this bookmark?" portal
        confirm={{ label: 'Delete', danger: true, onConfirm: () => { removeBookmarkWithUndo(bkm.id); } }}>
        {nameOf(bkm) + ' is removed from your bookmarks.'}
      </ActionSheet>
    );
  }
  const moveHere = () => {
    if (!here) return;
    const before = { hlKey: bkm.hlKey, text: bkm.text };
    BookmarkStore.update(bkm.id, { hlKey: here.key, text: here.words || undefined });
    showUndoToast('vot-toast-bookmark-moved', 'Bookmark moved here.', () => { BookmarkStore.update(bkm.id, before); });
  };
  const thought = String(bkm.thought || '').trim();
  return (
    <ActionSheet key={bkm.id} open onClose={onClose} title={nameOf(bkm)} sub={factsOf(bkm) || undefined} portal
      actions={[
        /* intuit-fix #58: it opens only where its bookmarks are, so there is no Open. Edit opens the edit sheet a single
           bookmark's icon opens, told the reader is there. */
        { id: 'edit', icon: 'pen', label: 'Edit', onSelect: () => { if (window.__bookmarkEdit) window.__bookmarkEdit(bkm.id); } },
        ...(here && here.key && here.key !== paragraphOf(bkm.hlKey) ? [{ id: 'move', icon: 'mark', label: 'Move here', onSelect: moveHere }] : []),
        { id: 'delete', icon: 'trash', label: 'Delete bookmark', danger: true, keepOpen: true, onSelect: () => setAsking(true) },
      ]}>
      {/* a record from before 2026-07 may carry a thought: it still shows */}
      {thought ? <p className="bkm-thought">{thought}</p> : null}
    </ActionSheet>
  );
}
