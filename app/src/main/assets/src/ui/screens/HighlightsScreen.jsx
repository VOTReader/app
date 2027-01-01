/* normalizeExcerptDisplay is read as a global at call time. */
import { useStoreVersion, useStoreVersionByName } from '../../hooks/use-store-version.js';
import { isCountedMark } from '../../utils/mark-kinds.js';
import { keyOrder } from '../../utils/made-place.js';
import { markSourceLabel } from '../../utils/note-source.js';
import { dotLine } from '../../utils/dot-line.js';
import { useMarkedCorpora } from '../../hooks/use-journal-studies.js';
import { foldLower } from '../../utils/fold-accents.js';
import { Found, ListSearch, ListLine, ListNone, MADE_SORTS, MadeList, keepOrder, keptOrder, useListView, useMadeList } from '../components/LibraryList.jsx';
import { Chip, EmptyState, Segmented, UiButton, whole } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { _HL_COLOR_HEX, _hlColorHex } from '../components/NoteRow.jsx';

/* The screen's CSS: app.css "W2 LIBRARY FAMILY: Highlights". */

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
          created: a.created || 0, updated: a.updated || a.created || 0,
          segs: []
        };
      }
      g.segs.push({ key: hlKey, start: a.start || 0, text: a.text || '', created: a.created || 0 });
      if ((a.created || 0) < g.created || g.created === 0) g.created = a.created || 0;
      if ((a.updated || a.created || 0) > g.updated) g.updated = a.updated || a.created || 0;
    }
  });
  return Object.keys(groups).map(function(gid) {
    var g = groups[gid];
    /* Pieces of one selection share `created`, and `start` counts within a piece's own key: it orders only pieces of
       one key; across keys the keys' reading order does. */
    g.segs.sort(function(x, y) {
      return (x.created - y.created) || (x.key === y.key ? x.start - y.start : keyOrder(x.key, y.key));
    });
    g.keys = g.segs.map(function(s) { return s.key; });
    g.hlKey = g.keys[0];   // where its words begin: what a tap opens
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

/* A bar in the mark's colour, the words drawn in their own mark, then "place · when". The row opens the place. */
export function HighlightRow(props) {
  var m = props.mark;
  var sourceLabel = props.source || markSourceLabel(m.keys || [m.hlKey], window._bookmarkSourceLabel);
  var date = relativeDate(m.created || m.updated);
  var hex = _hlColorHex(m.color);
  // A line and a swatch read the theme's palette token (light: the hue at 3:1 on parchment), the hex its fallback.
  var color = m.color === 'cyan' ? 'teal' : m.color || '';
  var line = _HL_COLOR_HEX[m.color] ? 'var(--hl-' + color + ', ' + hex + ')' : hex;
  var kind = m.kind === 'underline' || m.kind === 'squiggle' ? m.kind : 'highlight';
  /** @type {any} */
  var markStyle = kind === 'highlight'
    ? { background: _tint(hex, 0.24) }
    : { textDecorationLine: 'underline', textDecorationStyle: kind === 'squiggle' ? 'wavy' : 'solid', textDecorationColor: line };
  var open = function() { if (props.onNavigate) props.onNavigate(m); };
  var meta = dotLine([sourceLabel, props.note ? 'With a note' : ''], date);
  var row = (
    <button type="button" className={'hlx-row is-' + kind} onClick={open}
      aria-label={(color ? color[0].toUpperCase() + color.slice(1) + ' ' + KIND_NAME[kind].toLowerCase() : KIND_NAME[kind]) + ': ' + (m.text || '') + ' · ' + meta}>
      <span className="hlx-swatch" style={{ background: line }} aria-hidden="true" />
      <span className="hlx-body">
        {m.text && <span className="hlx-text"><span className="hlx-mark" style={markStyle}><Found text={m.text} typed={props.typed} /></span></span>}
        <span className="hlx-meta">{whole(meta)}</span>
      </span>
    </button>
  );
  // intuit-fix #25: the row's ⋯, as on Notes, Bookmarks, Links and Journal rows (only where the list hands one in)
  if (!props.onMenu) return row;
  return (
    <div className="hlx-row-wrap" data-place={m.groupId}>
      {row}
      <button type="button" className="hlx-row-menu" aria-haspopup="dialog" aria-label={'Highlight options: ' + sourceLabel}
        onClick={function(e) { props.onMenu(m, e.currentTarget); }}><UiIcon name="more" /></button>
    </div>
  );
}

export function HighlightsScreen(props) {
  var useMemo = React.useMemo;

  var onBack = props.onBack;
  var onNavigateToSource = props.onNavigateToSource;

  // Subscribe to AnnotationStore — highlights are AnnotationStore entries
  // with kind=highlight or kind=underline.
  var annVer = useStoreVersion(AnnotationStore);

  // Newest first until the reader turns it; the filters are by type (all/highlight/underline/squiggle), by color and by shelf.
  var _v = useListView('highlights-index', { sort: keptOrder('highlights'), shelf: '', query: '', typeFilter: 'all', colorFilter: /** @type {string | null} */ (null) });
  var view = _v[0]; var setView = _v[1];
  var query = view.query, typeFilter = view.typeFilter, colorFilter = view.colorFilter;
  var setQuery = function(q) { setView({ query: q }); };
  useStoreVersionByName('NoteStore');
  var hasNote = function(m) { return typeof NoteStore !== 'undefined' && !!NoteStore.get(m.groupId); };

  /* One walk of the store and one label per mark, for each version of the store. */
  var corpora = useMarkedCorpora();
  var marks = useMemo(_collectMarks, [annVer]);
  var sourceOf = useMemo(function() {
    var m = new Map();
    marks.forEach(function(mk) {
      var t = markSourceLabel(mk.keys, window._bookmarkSourceLabel);
      m.set(mk, { text: t, lower: foldLower(t + ' ' + (mk.text || '')) });
    });
    return m;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- named again when the letters or the studies land (corpora)
  }, [marks, corpora]);

  // The colours present, in the palette's order, for the dots; the kinds only when there is more than one.
  var presentKinds = useMemo(function() {
    var seen = {};
    marks.forEach(function(m) { seen[m.kind === 'underline' || m.kind === 'squiggle' ? m.kind : 'highlight'] = 1; });
    return Object.keys(seen);
  }, [marks]);

  var presentColors = useMemo(function() {
    var seen = {};
    marks.forEach(function(m) { seen[m.color === 'cyan' ? 'teal' : m.color] = 1; });
    return Object.keys(_HL_COLOR_HEX).filter(function(c) { return seen[c]; });
  }, [marks]);

  var made = useMadeList({
    rows: marks, typed: query, sort: view.sort, shelf: view.shelf, deps: [sourceOf, typeFilter, colorFilter],
    keysOf: function(m) { return m.keys; }, timeOf: function(m) { return m.created || m.updated || 0; }, textOf: function(m) { return sourceOf.get(m).lower; },
    only: function(m) { return (typeFilter === 'all' || m.kind === typeFilter) && (!colorFilter || (m.color === 'cyan' ? 'teal' : m.color) === colorFilter); },
  });
  var sorted = made.shown;

  function navigate(m) {
    var ep = _bookmarkSourceEndpoint(m.hlKey);
    if (ep && onNavigateToSource) onNavigateToSource(Object.assign({}, ep, { text: m.segs[0].text }), { sourceLetterTitle: 'Highlights' });
  }

  // s19.5: an empty filtered list names what filtered it and offers the way back.
  var TYPE_WORDS = { highlight: 'highlighter marks', underline: 'underlines', squiggle: 'wavy underlines' };
  function showAll() { setView({ query: '', typeFilter: 'all', colorFilter: null, shelf: '' }); }

  var TYPES = [{ id: 'all', label: 'All' }, { id: 'highlight', label: 'Highlighter' }, { id: 'underline', label: 'Underline' }, { id: 'squiggle', label: 'Wavy' }];

  /* A row's ⋯ opens what a tap on the mark in the text opens, or its note. */
  function openMenu(m, btn) {
    if (hasNote(m)) { window.__openNote(m.groupId); return; }
    var r = btn.getBoundingClientRect();
    window.__showAnnChip(r.left, r.top, m.hlKey, m.groupId);
  }

  return (
    <ScreenLayout utility={{ title: 'Highlights', onBack: onBack, backLabel: props.backLabel }}>
      <div className="hlx-screen lib-screen">
        {marks.length === 0 ? (
          <EmptyState icon="marker" title="No highlights yet"
            text="Select some words while you read, then tap a color."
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
            <ListLine count={sorted.length} of={marks.length} noun="highlight" sort={view.sort} options={MADE_SORTS}
              onSort={function(id) { keepOrder('highlights', id); setView({ sort: id }); }} shelves={made.shelves} shelf={made.on} onShelf={function(id) { setView({ shelf: id }); }} />
            {sorted.length === 0 ? (
              <ListNone noun={(colorFilter ? colorFilter + ' ' : '') + (TYPE_WORDS[typeFilter] || 'highlights')} typed={query} made={made}>
                <UiButton kind="text" small className="hlx-show-all" onClick={showAll}>Show all</UiButton>
              </ListNone>
            ) : (
              <MadeList name="highlights-index" items={made.items} keyOf={function(m) { return m.groupId; }}
                list={function(rows) { return <div className="hlx-list ui-group">{rows}</div>; }}
                row={function(m) { return <HighlightRow key={m.groupId} mark={m} source={sourceOf.get(m).text} typed={made.marks} note={hasNote(m)} onNavigate={navigate} onMenu={openMenu} />; }} />
            )}
          </>
        )}
      </div>
    </ScreenLayout>
  );
}
