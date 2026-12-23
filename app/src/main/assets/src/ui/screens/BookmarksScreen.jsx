/* ═══════════════════════════════════════════════════════════════════════
   BookmarksScreen — Cluster G (bundle-d since lz1; lazy bundle-g before)
   ═══════════════════════════════════════════════════════════════════════
   My Bookmarks is a screen a reader opens on purpose, never on boot, so it
   travelled with the other Personal Study screens in lazy bundle-g rather
   than costing every launch its parse (lanes/myweb/out/perf-report-2026-09-22.md
   §6) until lz1 (2026-10-13) folded bundle-g into bundle-d. Two pieces of
   this file could not come along then and live in the app shell's own
   files, where the always-present shell can always reach them:
   BookmarkPopover (ui/sheets/BookmarkPopover.jsx) and the two hlKey
   derivations (utils/bookmark-source.js).

   Which is why the screen still asks for those derivations the way every
   lazy bundle once asked bundle-d for a shared law — as a free global at
   call time, through the two guards below. BookmarkRow and its action sheet have no
   reader outside this file, so they ride with the screen.
   ═══════════════════════════════════════════════════════════════════════ */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { ActionSheet } from '../components/SelectField.jsx';
import { _bookmarkSourcePlace, _bookmarkSourceNumber } from '../../utils/bookmark-source.js';
import { ListRow, EmptyState } from '../components/UiParts.jsx';
import { Found, ListLine, ListNone, ListSearch, MADE_SORTS, MadeList, keepOrder, keptOrder, useListView, useMadeList } from '../components/LibraryList.jsx';
import { removeBookmarkWithUndo } from '../../utils/annotation-undo.js';
import { opensAtLine } from '../components/bookmark-place.js';
import { dotLine } from '../../utils/dot-line.js';
import { useCorporaVersion } from '../../hooks/use-store-version.js';
import { foldLower } from '../../utils/fold-accents.js';
import { sayPlaceGone } from '../../utils/place-gone.js';
import { psalmName } from '../../utils/chapter-name.js';

/* The bundle-d slots, guarded so that rendering this screen alone (a test,
   or a host without bundle-d's slots) degrades to the raw key rather
   than throwing. */
function srcLabel(hlKey) {
  return (typeof _bookmarkSourceLabel === 'function') ? _bookmarkSourceLabel(hlKey) : String(hlKey || 'Bookmark');
}
function srcEndpoint(hlKey) {
  return (typeof _bookmarkSourceEndpoint === 'function') ? _bookmarkSourceEndpoint(hlKey) : null;
}

/** Where a bookmark is, beyond its name: "Volume One" for a letter, "Studies", "Journal" (bookmark-source.js,
    imported: it is one bundle with this screen). */
function srcPlace(hlKey) {
  return _bookmarkSourcePlace(hlKey);
}

/**
 * A bookmark's name, said once (bug: the card repeated it): the reader's label, or the place's own name when the
 * label is that name or empty.
 * @param {any} bkm @param {string} source @returns {{ name: string, where: string }}
 */
export function bookmarkWords(bkm, source) {
  var label = psalmName(bkm.label).trim();
  var same = !label || label.toLowerCase() === String(source || '').trim().toLowerCase();
  // A Bible place says its testament only when its own name is the row's title: after "Psalm 23:1" it told a reader
  // nothing and was cut off ("Old Testa…").
  var place = !same && /^bible:/.test(String(bkm.hlKey)) ? '' : srcPlace(bkm.hlKey);
  return { name: same ? (source || label || 'Bookmark') : label, where: dotLine([same ? '' : source, place, _bookmarkSourceNumber(bkm.hlKey)]) };
}

/* ── BookmarkRow (mock v2 l-book): the bookmark icon, the name once, then where it is and when; ONE menu ── */
/**
 * @param {{ key?: any, bkm: any, source?: string, typed?: string | string[], onNavigate: any, onMenu: any }} props
 */
export function BookmarkRow({ bkm, source = '', typed = '', onNavigate, onMenu }) {
  var sourceLabel = source || srcLabel(bkm.hlKey);
  var words = bookmarkWords(bkm, sourceLabel);
  var date = (typeof relativeDate === 'function') ? relativeDate(bkm.updated || bkm.created) : '';
  // feat-audit 2: a bookmark below a page's top says where it opens, on its own line above the place and date.
  var opens = opensAtLine(bkm);
  var rest = dotLine([words.where], date);   // wraps whole (.bkm-row in app.css): neither the place nor the date is cut
  var thought = String(bkm.thought || '').trim();
  return (
    <ListRow noLead className="bkm-row" title={<Found text={words.name} typed={typed} />}
      meta={thought || opens ? <>{thought ? <span className="bkm-row-thought"><Found text={thought} typed={typed} /></span> : null}{opens ? <span className="bkm-row-opens">{opens}</span> : null}{rest}</> : rest}
      onClick={function() { if (onNavigate) onNavigate(bkm); }}
      menu={{ label: 'Bookmark options: ' + words.name, onClick: function() { if (onMenu) onMenu(bkm); } }} />
  );
}

/* ── BookmarkRowActionSheet (mock v2 l-book-menu): Open, Rename, Delete bookmark in plain words; Rename and Delete
   each open their own sheet (rule 13: no menu inside a menu). ── */
export function BookmarkRowActionSheet({ bkm, onClose, onNavigate, onRename, onDelete }) {
  if (!bkm) return null;
  var source = srcLabel(bkm.hlKey);
  var words = bookmarkWords(bkm, source);
  var thought = bkm.thought && String(bkm.thought).trim();
  return (
    <ActionSheet open={!!bkm} onClose={onClose} title={words.name} sub={words.where || undefined} portal className="ui-row-sheet"
      actions={[
        { id: 'open', icon: 'book', label: 'Open', onSelect: function() { onNavigate(bkm); } },
        { id: 'rename', icon: 'pen', label: 'Rename', onSelect: function() { onRename(bkm); } },
        { id: 'delete', icon: 'trash', label: 'Delete bookmark', danger: true, onSelect: function() { onDelete(bkm); } },
      ]}>
      {thought ? <p className="bkm-thought">{thought}</p> : null}
    </ActionSheet>
  );
}

/* The orders the sort sheet offers (C2-C [C10]): the ones of all he made, and by the name he gave it. */
export var BOOKMARK_SORTS = Object.freeze([...MADE_SORTS, { id: 'label-az', label: 'Name A-Z' }]);

/* ── BookmarksScreen ─────────────────────────────────────────── */
export function BookmarksScreen(props) {
  var onBack = props.onBack;
  var onNavigateToSource = props.onNavigateToSource;

  // Subscribe to BookmarkStore — re-renders when any bookmark mutates.
  var bkmVer = useStoreVersion(BookmarkStore);

  var useState = React.useState;
  var useMemo = React.useMemo;

  // C2-C [C10]: all four orders the comparator has are reachable, now from the sort sheet.
  var _v = useListView('bookmarks-index', { searchQuery: '', sortMode: keptOrder('bookmarks', BOOKMARK_SORTS), shelf: '' });
  var searchQuery = _v[0].searchQuery, sortMode = _v[0].sortMode, setView = _v[1];

  var _as = useState(null);
  var actionTarget = _as[0];
  var setActionTarget = _as[1];
  var _rn = useState(null);
  var renaming = _rn[0];
  var setRenaming = _rn[1];
  var _rv = useState('');
  var renameValue = _rv[0];
  var setRenameValue = _rv[1];
  var _dl = useState(null);
  var deleting = _dl[0];
  var setDeleting = _dl[1];
  var closeAction = React.useCallback(function() { setActionTarget(null); }, [setActionTarget]);
  var closeRename = React.useCallback(function() { setRenaming(null); }, [setRenaming]);
  var closeDelete = React.useCallback(function() { setDeleting(null); }, [setDeleting]);

  /* One list and one source label per bookmark per store version (sweep W69): a fresh slice per
     render kept the memo below from ever holding, and the search and every row each resolved the
     label again (a corpus or journal lookup). */
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the store version: all() is the live array
  var allBookmarks = useMemo(function() { return BookmarkStore.all().slice(); }, [bkmVer]);
  var corpora = useCorporaVersion();
  var sourceOf = useMemo(function() {
    var m = new Map();
    allBookmarks.forEach(function(bkm) { var t = srcLabel(bkm.hlKey); m.set(bkm, { text: t, find: foldLower([bkm.label, t, bkm.thought].filter(Boolean).join('\n')) });   /* n163: the reader's own thought too */ });
    return m;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- named again when the letters land (corpora)
  }, [allBookmarks, corpora]);

  // Fix list #17: Name sorts by the name the row shows (a bookmark with no label shows its place's name), numbers as numbers.
  var named = function(bkm) { return bookmarkWords(bkm, sourceOf.get(bkm).text).name; };
  var made = useMadeList({
    rows: allBookmarks, typed: searchQuery, sort: sortMode, shelf: _v[0].shelf, deps: [sourceOf],
    keysOf: function(bkm) { return [bkm.hlKey]; }, timeOf: function(bkm) { return bkm.updated || bkm.created || 0; }, textOf: function(bkm) { return sourceOf.get(bkm).find; },
    by: sortMode === 'label-az' ? function(a, b) { return named(a).localeCompare(named(b), undefined, { numeric: true, sensitivity: 'base' }); } : null,
  });
  var displayBookmarks = made.shown;

  var navigateToBookmark = function(bkm) {
    var endpoint = srcEndpoint(bkm.hlKey);
    if (!endpoint) { sayPlaceGone(); return; }
    if (typeof onNavigateToSource === 'function') {
      onNavigateToSource(Object.assign({}, endpoint, { text: bkm.text || '' }), { sourceLetterTitle: 'Bookmarks' });
    }
  };

  var saveRename = function() {
    var v = renameValue.trim();
    if (!v || !renaming) return false;
    BookmarkStore.update(renaming.id, { label: v });
    return true;
  };

  return (
    <ScreenLayout utility={{ title: 'Bookmarks', onBack: onBack, backLabel: props.backLabel }}>
      <div className="bkm-screen lib-screen">
        {/* One empty-state pattern (rule 15): how it fills (the bar's bookmark button), one button, no search box. */}
        {allBookmarks.length === 0 ? (
          <EmptyState icon="mark" title="No bookmarks yet"
            text="Tap the bookmark at the top of any letter or chapter, and you find that place here."
            action={props.onHome ? { label: 'Start reading', onClick: function() { (props.onStartReading || props.onHome)(); } } : null} />
        ) : (
          <>
            <ListSearch placeholder="Search bookmarks" value={searchQuery} onChange={function(q) { setView({ searchQuery: q }); }} />
            <ListLine count={displayBookmarks.length} of={allBookmarks.length} noun="bookmark" sort={sortMode} options={BOOKMARK_SORTS}
              onSort={function(id) { keepOrder('bookmarks', id); setView({ sortMode: id }); }} shelves={made.shelves} shelf={made.on} onShelf={function(id) { setView({ shelf: id }); }} />
            {displayBookmarks.length === 0
              ? <ListNone noun="bookmarks" typed={searchQuery} made={made} onEverywhere={function() { setView({ shelf: '' }); }} />
              : (
                <MadeList name="bookmarks-index" items={made.items} keyOf={function(bkm) { return bkm.id; }}
                  list={function(rows) { return <div className="ui-group bkm-list" role="group" aria-label="Bookmarks">{rows}</div>; }}
                  row={function(bkm) { return <BookmarkRow key={bkm.id} bkm={bkm} source={sourceOf.get(bkm).text} typed={made.marks} onNavigate={navigateToBookmark} onMenu={setActionTarget} />; }} />
              )}
          </>
        )}

        <BookmarkRowActionSheet
          bkm={actionTarget}
          onClose={closeAction}
          onNavigate={navigateToBookmark}
          onRename={function(bkm) { setRenameValue(bkm.label || srcLabel(bkm.hlKey)); setRenaming(bkm); }}
          onDelete={setDeleting}
        />
        <ActionSheet open={!!renaming} onClose={closeRename} title="Rename bookmark" portal
          confirm={{ label: 'Save', onConfirm: saveRename, disabled: !renameValue.trim() }}>
          <label className="ui-field is-square lib-name">
            <input type="text" autoFocus onFocus={function(e) { e.target.select(); }} value={renameValue} placeholder="Bookmark name" aria-label="Bookmark name" maxLength={200}
              onChange={function(e) { setRenameValue(e.target.value); }} />
          </label>
        </ActionSheet>
        <ActionSheet open={!!deleting} onClose={closeDelete} title="Delete this bookmark?" portal
          confirm={{ label: 'Delete', danger: true, onConfirm: function() { if (deleting) removeBookmarkWithUndo(deleting.id); } }}>
          {deleting ? bookmarkWords(deleting, srcLabel(deleting.hlKey)).name + ' is removed from your bookmarks.' : null}
        </ActionSheet>
      </div>
    </ScreenLayout>
  );
}
