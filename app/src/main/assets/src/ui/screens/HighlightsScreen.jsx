/* ═══════════════════════════════════════════════════════════════════════
   HighlightsScreen — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

/* Free globals, not imports: this screen ships in bundle-d (the lazy Personal
   Study bundle-g until lz1) and reads normalizeExcerptDisplay from the window slots
   bundle-d fills — one copy of each law, and no second module state.
   mark-kinds.js is the exception: pure, stateless, a few lines (v05-04). */
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { isCountedMark } from '../../utils/mark-kinds.js';
import { keyReadingPlace } from '../../utils/hl-keys.js';
import { dotLine } from '../../utils/dot-line.js';
import { useCorporaVersion } from '../../hooks/use-store-version.js';
import { foldLower } from '../../utils/fold-accents.js';
import { findInList } from '../../utils/list-find.js';
import { ListSearch, ListLine, useListView } from '../components/LibraryList.jsx';
import { LongList } from '../components/LongList.jsx';
import { Chip, EmptyState, Segmented, UiButton } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { uncoveredLine } from '../../renderer/mark-overlap.js';
import { copyNow } from '../../utils/copy-share.js';
import { snapshotGroups, offerUndoRemoved } from '../../utils/annotation-undo.js';

/* The screen's CSS is app.css's "W2 LIBRARY FAMILY: Highlights" block (the UI pass moved it out of the old injected
   sheet, so the static sheet's tooling sees it). */

/* Canonical palette order + display hex (mirrors HL_COLORS). 'cyan'
   is a legacy alias for teal kept so old marks still resolve. */
export var _HL_COLOR_ORDER = ['yellow', 'green', 'pink', 'red', 'orange', 'blue', 'purple', 'teal', 'brown', 'gray'];
export var _HL_COLOR_HEX = {
  yellow: '#ffd700', green: '#76ff03', pink: '#ff4081', red: '#f44336',
  orange: '#ff9100', blue: '#2196f3', purple: '#ba68c8', teal: '#00bcd4',
  brown: '#8d6e63', gray: '#9e9e9e', cyan: '#00bcd4'
};
export function _hlColorHex(c) { return _HL_COLOR_HEX[c] || '#ffd700'; }

/* Reading order of two hlKeys from one view (sweep v067). Every key format ends in its block,
   verse or paragraph (utils/hl-keys.js), so the parts compare one by one, numbers as
   numbers ('9' before '10', '12' before '12-s0' before '13'). A prophecy group's cards render
   intro, ot, nt, vot (ProphecyGroup.jsx), which is not alphabetical, so they compare by that.
   A letter or WTLB key's number is its block's id (address stage), which an inserted block
   leaves out of reading order: two keys of one entry compare by where their blocks sit today
   (keyReadingPlace), and by the key only when the entry or the block is not at hand. */
var _CARD_ORDER = ['intro', 'ot', 'nt', 'vot'];
/** The entry a key names, from the corpus (data/scripture-resolution.js findEntryContext, a global). @param {string} id @param {string} kind */
function _entryOf(id, kind) {
  var ctx = typeof findEntryContext === 'function' ? findEntryContext(id, kind) : null;
  return ctx ? ctx.entry : null;
}
/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function _hlKeyOrder(a, b) {
  var pa = a.split(':'), pb = b.split(':');
  if (pa[0] === pb[0] && pa[1] === pb[1]) {
    var qa = keyReadingPlace(a, _entryOf), qb = keyReadingPlace(b, _entryOf);
    if (qa && qb) {
      for (var j = 0; j < qa.length && j < qb.length; j++) if (qa[j] !== qb[j]) return qa[j] - qb[j];
      if (qa.length !== qb.length) return qa.length - qb.length;
    }
  }
  for (var i = 0; i < pa.length && i < pb.length; i++) {
    if (pa[i] === pb[i]) continue;
    var ca = _CARD_ORDER.indexOf(pa[i]), cb = _CARD_ORDER.indexOf(pb[i]);
    if (ca >= 0 && cb >= 0) return ca - cb;
    return pa[i].localeCompare(pb[i], 'en', { numeric: true });
  }
  return pa.length - pb.length;
}

/* Flatten AnnotationStore into one row per groupId. */
export function _collectMarks() {
  if (typeof AnnotationStore === 'undefined') return [];
  var data = AnnotationStore.all() || {};
  var groups = {}; // groupId -> aggregate
  Object.keys(data).forEach(function(hlKey) {
    var arr = data[hlKey] || [];
    for (var i = 0; i < arr.length; i++) {
      var a = arr[i];
      // A note made with "No color (icon only)" marks no text: it is a note (Notes lists it), not a mark (A06.4).
      if (!isCountedMark(a)) continue;
      var gid = a.groupId || a.id;
      var g = groups[gid];
      if (!g) {
        g = groups[gid] = {
          groupId: gid, kind: a.kind, color: a.color || 'yellow',
          hlKey: hlKey, created: a.created || 0, updated: a.updated || a.created || 0,
          segs: []
        };
      }
      g.segs.push({ key: hlKey, start: a.start || 0, text: a.text || '', created: a.created || 0 });
      if ((a.created || 0) < g.created || g.created === 0) { g.created = a.created || 0; g.hlKey = hlKey; }
      if ((a.updated || a.created || 0) > g.updated) g.updated = a.updated || a.created || 0;
    }
  });
  return Object.keys(groups).map(function(gid) {
    var g = groups[gid];
    /* One selection's segments share `created` (SelectionToolbar adds them in one loop), and
       `start` is an offset inside each segment's own container, so it orders only segments
       that share a key; across keys the order is the keys' reading order (sweep v067). */
    g.segs.sort(function(x, y) {
      return (x.created - y.created) || (x.key === y.key ? x.start - y.start : _hlKeyOrder(x.key, y.key));
    });
    g.text = normalizeExcerptDisplay(g.segs.map(function(s) { return s.text; }).join(' ').replace(/\s+/g, ' ').trim());
    return g;
  });
}

/** A colour's hex at a given strength, for the mark drawn behind the words. @param {string} hex @param {number} alpha */
function _tint(hex, alpha) {
  var n = parseInt(hex.slice(1), 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
}

/** The three kinds by their one name each (X-hidden-decisions: Highlighter, Underline, Wavy). */
export var KIND_NAME = { highlight: 'Highlighter', underline: 'Underline', squiggle: 'Wavy underline' };

/* One row (mock v2 l-high): a colour bar, the words drawn in their own mark (a highlighter behind them, an
   underline or a squiggle under them), then "place · when". The whole row opens the place. */
export function HighlightRow(props) {
  var m = props.mark;
  var sourceLabel = props.source || ((typeof _bookmarkSourceLabel === 'function') ? _bookmarkSourceLabel(m.hlKey) : m.hlKey);
  var date = (typeof relativeDate === 'function') ? relativeDate(m.updated || m.created) : '';
  var hex = _hlColorHex(m.color);
  // A line and a swatch read the theme's palette token (light: the hue at 3:1 on parchment), the hex its fallback.
  var line = _HL_COLOR_HEX[m.color] ? 'var(--hl-' + (m.color === 'cyan' ? 'teal' : m.color) + ', ' + hex + ')' : hex;
  var kind = m.kind === 'underline' || m.kind === 'squiggle' ? m.kind : 'highlight';
  /** @type {any} */
  var markStyle = kind === 'highlight'
    ? { background: _tint(hex, 0.24) }
    : { textDecorationLine: 'underline', textDecorationStyle: kind === 'squiggle' ? 'wavy' : 'solid', textDecorationColor: line };
  var open = function() { if (props.onNavigate) props.onNavigate(m); };
  var row = (
    <button type="button" className={'hlx-row is-' + kind} onClick={open}
      aria-label={KIND_NAME[kind] + ': ' + (m.text || '') + ' · ' + sourceLabel}>
      <span className="hlx-swatch" style={{ background: line }} aria-hidden="true" />
      <span className="hlx-body">
        {m.text && <span className="hlx-text"><span className="hlx-mark" style={markStyle}>{m.text}</span></span>}
        <span className="hlx-meta">{dotLine([sourceLabel], date)}</span>
      </span>
    </button>
  );
  // intuit-fix #25: the row's ⋯, as on Notes, Bookmarks, Links and Journal rows (only where the list hands one in)
  if (!props.onMenu) return row;
  return (
    <div className="hlx-row-wrap" data-place={m.groupId}>
      {row}
      <button type="button" className="hlx-row-menu" aria-haspopup="dialog" aria-label={'Highlight options: ' + sourceLabel}
        onClick={function() { props.onMenu(m); }}><UiIcon name="more" /></button>
    </div>
  );
}

/** Copy a highlight's words, in quotes, and say so. @param {string} text */
function copyMarkWords(text) {
  var show = /** @type {any} */ (globalThis).showToast;
  copyNow('\u201c' + String(text || '').replace(/^\u201c|\u201d$/g, '') + '\u201d').then(function(r) {
    if (typeof show === 'function') show({ id: 'vot-toast-copy', className: 'vot-toast', text: r === 'copied' ? 'Copied' : 'Couldn’t copy' });
  });
}

export function HighlightsScreen(props) {
  var useState = React.useState;
  var useMemo = React.useMemo;

  var onBack = props.onBack;
  var onNavigateToSource = props.onNavigateToSource;

  // Subscribe to AnnotationStore — highlights are AnnotationStore entries
  // with kind=highlight or kind=underline.
  var annVer = useStoreVersion(AnnotationStore);

  // Newest first until the reader turns it; the filters are by type (all/highlight/underline/squiggle) and by color.
  var _v = useListView('highlights-index', { sortNewest: true, query: '', typeFilter: 'all', colorFilter: /** @type {string | null} */ (null) });
  var view = _v[0]; var setView = _v[1];
  var sortNewest = view.sortNewest, query = view.query, typeFilter = view.typeFilter, colorFilter = view.colorFilter;
  var setQuery = function(q) { setView({ query: q }); };
  var _mn = useState(null); var menuMark = _mn[0]; var setMenuMark = _mn[1];
  var _tr = useState(null); var toRemove = _tr[0]; var setToRemove = _tr[1];

  /* One walk of the store and one source label per mark per store version (sweep W69): a fresh
     _collectMarks() per render kept both memos below from ever holding, and the search and every
     row resolved each label again (a corpus or journal lookup). */
  var corpora = useCorporaVersion();
  var marks = useMemo(_collectMarks, [annVer]);
  var sourceOf = useMemo(function() {
    var m = new Map();
    marks.forEach(function(mk) {
      var t = (typeof _bookmarkSourceLabel === 'function') ? (_bookmarkSourceLabel(mk.hlKey) || '') : '';
      m.set(mk, { text: t, lower: foldLower(t + ' ' + (mk.text || '')) });
    });
    return m;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- named again when the letters land (corpora)
  }, [marks, corpora]);

  // Distinct colors present, in palette order — drives the filter dots.
  // intuit-fix #25: the kind row shows only when the marks hold more than one kind (the colour row already did this)
  var presentKinds = useMemo(function() {
    var seen = {};
    marks.forEach(function(m) { seen[m.kind === 'underline' || m.kind === 'squiggle' ? m.kind : 'highlight'] = 1; });
    return Object.keys(seen);
  }, [marks]);

  var presentColors = useMemo(function() {
    var seen = {};
    marks.forEach(function(m) { seen[m.color === 'cyan' ? 'teal' : m.color] = 1; });
    return _HL_COLOR_ORDER.filter(function(c) { return seen[c]; });
  }, [marks]);

  var sorted = useMemo(function() {
    var list = findInList(marks, query, function(m) { return sourceOf.get(m).lower; }).slice();
    if (typeFilter !== 'all') {
      list = list.filter(function(m) { return m.kind === typeFilter; });
    }
    if (colorFilter) {
      list = list.filter(function(m) {
        return (m.color === 'cyan' ? 'teal' : m.color) === colorFilter;
      });
    }
    // Always sort by date. A deterministic tiebreak (hlKey, then text)
    // means the Newest/Oldest toggle ALWAYS visibly reverses order even
    // when several marks share a timestamp (the old bug: same-ms test
    // data made the sort look like it "did nothing").
    list.sort(function(a, b) {
      var ad = a.updated || a.created || 0;
      var bd = b.updated || b.created || 0;
      if (ad !== bd) return sortNewest ? (bd - ad) : (ad - bd);
      var ak = (a.hlKey || '') + '|' + (a.text || '');
      var bk = (b.hlKey || '') + '|' + (b.text || '');
      if (ak === bk) return 0;
      var cmp = ak < bk ? -1 : 1;
      return sortNewest ? cmp : -cmp;
    });
    return list;
  }, [marks, sourceOf, sortNewest, query, typeFilter, colorFilter]);

  function navigate(m) {
    var ep = (typeof _bookmarkSourceEndpoint === 'function') ? _bookmarkSourceEndpoint(m.hlKey) : null;
    if (ep && onNavigateToSource) onNavigateToSource(Object.assign({}, ep, { text: m.segs[0].text }), { sourceLetterTitle: 'Highlights' });
  }

  // s19.5: an empty filtered list names what filtered it and offers the way back.
  var TYPE_WORDS = { highlight: 'highlighter marks', underline: 'underlines', squiggle: 'squiggles' };
  function filterWords() {
    var parts = [];
    if (colorFilter) parts.push(colorFilter);
    parts.push(typeFilter !== 'all' ? TYPE_WORDS[typeFilter] || typeFilter : 'highlights');
    var words = parts.join(' ');
    return query.trim() ? '“' + query.trim() + '” in ' + words : words;
  }
  function showAll() { setView({ query: '', typeFilter: 'all', colorFilter: null }); }

  var TYPES = [{ id: 'all', label: 'All' }, { id: 'highlight', label: 'Highlighter' }, { id: 'underline', label: 'Underline' }, { id: 'squiggle', label: 'Wavy' }];

  // intuit-fix #25: the row ⋯. Remove asks first and then offers Undo, as the chip in the text does (hub 03:28); a mark that holds a note
  // goes with its note (Notes), so here it says so instead of offering Remove.
  function removeMark(m) {
    var gone = snapshotGroups([m.groupId]);
    AnnotationStore.removeGroup(m.groupId);
    offerUndoRemoved(gone, 'Highlight removed');
  }
  /* held4 #32: a highlight that holds a note says where its note is ("Its note is in Notes, in the notebook Prayer.");
     the note's own Delete offers to keep the highlight or remove both. */
  function noteWhere(gid) {
    var n = NoteStore.get(gid);
    var nb = typeof NotebookStore !== 'undefined' && NotebookStore && typeof NotebookStore.get === 'function'
      ? ((n && n.notebookIds) || []).map(function(id) { var b = NotebookStore.get(id); return b ? b.name : null; }).filter(Boolean) : [];
    return 'Its note is in Notes' + (nb.length ? ', in the notebook' + (nb.length > 1 ? 's ' : ' ') + nb.join(', ') : '') + '.';
  }
  var menuHasNote = !!(menuMark && typeof NoteStore !== 'undefined' && NoteStore && typeof NoteStore.get === 'function' && NoteStore.get(menuMark.groupId));
  var menuActions = menuMark ? [
    { id: 'open', icon: 'book', label: 'Open in the text', onSelect: function() { var m = menuMark; setMenuMark(null); navigate(m); } },
    { id: 'copy', icon: 'copy', label: 'Copy the words', onSelect: function() { var m = menuMark; setMenuMark(null); copyMarkWords(m.text); } },
  ].concat(menuHasNote ? [] : [
    { id: 'remove', icon: 'trash', label: 'Remove highlight', danger: true, onSelect: function() { var m = menuMark; setMenuMark(null); setToRemove(m); } },
  ]) : [];

  return (
    <ScreenLayout utility={{ title: 'Highlights', onBack: onBack, backLabel: props.backLabel }}>
      <div className="hlx-screen lib-screen">
        {marks.length === 0 ? (
          <EmptyState icon="marker" title="No highlights yet"
            text="Select some words while you read, then tap a color. Everything you highlight is listed here."
            action={props.onStartReading ? { label: 'Start reading', onClick: props.onStartReading } : null} />
        ) : (
          <>
            <ListSearch placeholder="Search highlights" value={query} onChange={setQuery} />
            {(presentKinds.length > 1 || typeFilter !== 'all') && (
              <Segmented label="Kind" className="hlx-kinds" options={TYPES} value={typeFilter} onChange={function(t) { setView({ typeFilter: t }); }} />
            )}
            {presentColors.length > 1 && (
              <div className="hlx-colors" role="group" aria-label="Color">
                <Chip on={colorFilter === null} label="Any color" onClick={function() { setView({ colorFilter: null }); }}>Any</Chip>
                {presentColors.map(function(c) {
                  var name = c.charAt(0).toUpperCase() + c.slice(1);
                  return (
                    <button key={c} type="button" className="hlx-color" role="switch" aria-checked={colorFilter === c} aria-label={name} title={name}
                      onClick={function() { setView({ colorFilter: colorFilter === c ? null : c }); }}><span style={{ background: _hlColorHex(c) }} /></button>
                  );
                })}
              </div>
            )}
            <ListLine count={sorted.length} of={marks.length} noun="highlight" sort={sortNewest ? 'newest' : 'oldest'}
              onSort={function(id) { setView({ sortNewest: id === 'newest' }); }} />
            {sorted.length === 0 ? (
              <div className="lib-none">
                <p className="hlx-none-text">Nothing matches {filterWords()}.</p>
                <UiButton kind="text" small className="hlx-show-all" onClick={showAll}>Show all</UiButton>
              </div>
            ) : (
              <LongList name="highlights-index" items={sorted} keyOf={function(m) { return m.groupId; }}
                list={function(rows) { return <div className="hlx-list ui-group">{rows}</div>; }}
                row={function(m) { return <HighlightRow key={m.groupId} mark={m} source={sourceOf.get(m).text} onNavigate={navigate} onMenu={setMenuMark} />; }} />
            )}
          </>
        )}
        <ActionSheet open={!!menuMark} onClose={function() { setMenuMark(null); }} portal className="ui-row-sheet"
          title={menuMark ? menuMark.text : ''} sub={menuMark && sourceOf.get(menuMark) ? sourceOf.get(menuMark).text : undefined}
          actions={menuActions}>
          {menuHasNote ? <p className="hlx-sheet-note">{noteWhere(menuMark.groupId)} Delete the note there to keep this highlight or remove both.</p> : null}
        </ActionSheet>
        <ActionSheet open={!!toRemove} onClose={function() { setToRemove(null); }} portal title="Remove this highlight?"
          sub={toRemove ? ['The words stay in the text.', uncoveredLine([toRemove.groupId], AnnotationStore)].filter(Boolean).join(' ') : ''}
          confirm={{ label: 'Remove', danger: true, onConfirm: function() { var m = toRemove; setToRemove(null); if (m) removeMark(m); } }} />
      </div>
    </ScreenLayout>
  );
}
