/* ═══════════════════════════════════════════════════════════════════════
   BookmarkPopover: the menu of this page's bookmark, Cluster D (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   AppShellSheets mounts this in the ALWAYS-PRESENT app shell: the ribbon of a
   bookmarked page, and the plan's bar, open it through
   window.__openBookmarkPopover. It is the app's sheet (ActionSheet), as the
   Bookmarks list's own menu is.

   Free globals (filled before bundle-d's screens render): React, BookmarkStore.
   ═══════════════════════════════════════════════════════════════════════ */

import { relativeDate } from '../../utils/dates.js';
import { removeBookmarkWithUndo } from '../../utils/annotation-undo.js';
import { ActionSheet } from '../components/SelectField.jsx';
import { psalmName } from '../../utils/chapter-name.js';

/** @param {{ id: string, onClose: () => void }} props */
export function BookmarkPopover({ id, onClose }) {
  const [asking, setAsking] = React.useState(false);
  const bkm = BookmarkStore.get(id), gone = !bkm;
  React.useEffect(() => { if (gone) onClose(); }, [gone, onClose]);
  if (!bkm) return null;
  const name = psalmName(bkm.label);
  if (asking) {
    return (
      <ActionSheet key="ask" open onClose={onClose} title="Delete this bookmark?" portal
        confirm={{ label: 'Delete', danger: true, onConfirm: () => { removeBookmarkWithUndo(id); } }}>
        {name + ' is removed from your bookmarks.'}
      </ActionSheet>
    );
  }
  return (
    <ActionSheet key="menu" open onClose={onClose} title={name} sub={relativeDate(bkm.created) || undefined} portal
      actions={[
        /* intuit-fix #58: it opens only on its own page, so there is no Open. */
        { id: 'rename', icon: 'pen', label: 'Rename', onSelect: () => { if (window.__bookmarkEdit) window.__bookmarkEdit(id); } },
        { id: 'delete', icon: 'trash', label: 'Delete bookmark', danger: true, keepOpen: true, onSelect: () => setAsking(true) },
      ]}>
      {/* a record from before 2026-07 may carry a thought: it still shows */}
      {bkm.thought ? <p className="bkm-thought">{bkm.thought}</p> : null}
    </ActionSheet>
  );
}
