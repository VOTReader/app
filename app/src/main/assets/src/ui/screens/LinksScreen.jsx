/* ═══════════════════════════════════════════════════════════════════════
   LinksScreen — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

/* ── Helpers ─────────────────────────────────────────────────────── */

/* Human-readable category label for a link endpoint.
   Mirrors the logic in LinkCard inside index.html so the two surfaces
   stay in sync. */
import { UiIcon } from '../components/UiIcon.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { EmptyState, Notice, UiButton } from '../components/UiParts.jsx';
import { foldLower } from '../../utils/fold-accents.js';
import { findInList } from '../../utils/list-find.js';
import { ListSearch, ListLine, useListView } from '../components/LibraryList.jsx';
import { LongList } from '../components/LongList.jsx';
import { removeLinkWithUndo } from '../../utils/annotation-undo.js';
import { sayPlaceGone } from '../../utils/place-gone.js';

export function _linkEndpointCategory(ep) {
  if (!ep) return '';
  if (ep.type === 'bible') return (typeof bookCategory === 'function') ? bookCategory(ep.bookId) : 'Bible';
  if (ep.type === 'study') return 'Matthew Study Bible';
  if (ep.type === 'study-letter') return ep.collection || 'Bible Study';
  if (ep.type === 'letter') return ep.collection || 'Letter';
  if (ep.type === 'wtlb') return ep.collection || 'Words To Live By';
  if (ep.type === 'blessed') return 'The Blessed';
  if (ep.type === 'holy-days') return 'Holy Days';
  return ep.type || '';
}

/* W49: the Bible, the VOT letters and the Bible Studies load lazily. Until the
   corpus an endpoint lives in has landed it cannot be checked, and an
   unchecked endpoint counts as fine: a fresh session's Links screen used to
   call every Bible, letter and study link broken and offer to delete it. */
function _bibleLoaded(/** @type {any} */ bookId) {
  if (bookId === 'matthew') return !!((typeof _matthew === 'function') && _matthew());
  return typeof BOOKS !== 'undefined';
}
function _votLoaded() {
  var c = /** @type {any} */ (window).__votCorpus;
  return !c || !!c.loaded;   // no lazy loader (an old shell): the letters are there
}
function _studiesLoaded() { return typeof BIBLE_STUDIES !== 'undefined'; }
var STUDIES_PENDING = 'studies-pending';

/* 'ok' | 'broken' | 'unknown' (its corpus has not landed) | STUDIES_PENDING
   (only the Bible Studies, not loaded yet, can say). Cheap: loaded globals
   only, no fetches. */
export function _endpointState(/** @type {any} */ ep) {
  if (!ep || !ep.type || !ep.key) return 'broken';
  if (ep.type === 'bible') {
    var books = (typeof _allBooks === 'function') ? _allBooks() : {};
    if (ep.bookId && books[ep.bookId]) return 'ok';
    return _bibleLoaded(ep.bookId) ? 'broken' : 'unknown';
  }
  if (ep.type === 'study' || ep.type === 'journal') return _endpointResolvesLoaded(ep) ? 'ok' : 'broken';
  if (typeof findEntryContext !== 'function') return 'ok';   // can't verify: assume OK
  var kind = ep.type === 'letter' ? 'letter' : ep.type === 'wtlb' ? 'wtlb' : ep.type === 'blessed' ? 'blessed' : ep.type === 'holy-days' ? 'holy-days' : null;
  var id = ep.letterId || ep.entryId || (ep.key && ep.key.split(':')[1]) || null;
  if (!id) return 'broken';
  if (findEntryContext(id, kind)) return 'ok';
  // Not found: broken only once every corpus it could live in has landed. A
  // study chapter (and an untyped or letter end) can be in the Bible Studies.
  if (ep.type !== 'study-letter' && !_votLoaded()) return 'unknown';
  if ((ep.type === 'study-letter' || kind === null || kind === 'letter') && !_studiesLoaded()) return STUDIES_PENDING;
  return 'broken';
}

/* "Is this endpoint still navigable?" — false only when it is known broken. */
export function _endpointResolves(/** @type {any} */ ep) {
  return _endpointState(ep) !== 'broken';
}

/* The checks for the endpoints whose corpus is always there or that judge
   their own loading (Matthew, the journal). */
function _endpointResolvesLoaded(/** @type {any} */ ep) {
  if (ep.type === 'study') {
    var M = (typeof _matthew === 'function') ? _matthew() : null;
    if (!M) return true; // matthew may not be loaded yet — don't mark broken
    return !!(M.chapters && M.chapters.find(function(c) { return c.num === ep.chapter; }));
  }
  // Journal endpoints: the entry may have been deleted — verify it exists.
  if (ep.type === 'journal') {
    if (typeof JournalStore === 'undefined') return true; // can't verify
    var jid = ep.entryId || (ep.key && ep.key.split(':')[1]) || null;
    return !!(jid && JournalStore.get(jid));
  }
  return true;
}

/* Re-render the moment a lazy corpus lands (index.html's __makeLazyLoader
   objects), so an "unknown" endpoint is checked for real (W49). */
var LAZY_CORPORA = ['__bibleCorpus', '__matthewCorpus', '__votCorpus'];
function _subscribeCorpora(/** @type {() => void} */ cb) {
  var offs = LAZY_CORPORA.map(function(name) {
    var c = /** @type {any} */ (window)[name];
    return c && typeof c.subscribe === 'function' ? c.subscribe(cb) : null;
  });
  return function() { offs.forEach(function(off) { if (typeof off === 'function') off(); }); };
}
function _corpusSignature() {
  return [_bibleLoaded(null), _bibleLoaded('matthew'), _votLoaded(), _studiesLoaded()].join('|');
}

/* Build a text string for the search index from an endpoint. */
export function _epSearchText(ep) {
  if (!ep) return '';
  return foldLower([ep.label || '', _linkEndpointCategory(ep), ep.text || '', ep.preview || ''].join(' '));
}

/* ── LinkRow (mock v2 l-links): From and To, each opening its own end; a door to My Web; ONE menu ── */
/**
 * @param {{ key?: any, lnk: any, onNavigateSource: any, onNavigateTarget: any, onMenu: any }} props
 */
export function LinkRow({ lnk, onNavigateSource, onNavigateTarget, onMenu }) {
  var src = lnk.source;
  var tgt = lnk.target;
  var date = (typeof relativeDate === 'function') ? relativeDate(lnk.created) : '';
  var half = function(ep, word, open) {
    var label = ep && ep.label ? ep.label : '(no longer here)';
    var cat = _linkEndpointCategory(ep);
    var preview = (ep && (ep.text || ep.preview)) || '';
    return (
      <button type="button" className="link-half" onClick={function() { if (open) open(lnk); }} aria-label={word + ': ' + label + ', open it'}>
        <span className="link-half-word">{word}</span>
        <span className="link-half-title">{label}</span>
        {cat && <span className="link-half-cat">{cat}</span>}
        {preview && <span className="link-half-quote">{preview}</span>}
      </button>
    );
  };
  return (
    <div className="link-row" onContextMenu={function(e) { e.preventDefault(); if (onMenu) onMenu(lnk); }}>
      {half(src, 'From', onNavigateSource)}
      <div className="link-join" aria-hidden="true"><span><UiIcon name="link" size="sm" /></span></div>
      {half(tgt, 'To', onNavigateTarget)}
      <div className="link-foot">
        <span className="link-foot-date">{date}</span>
        {/* intuit-fix #26: the gold "See in My Web" that sat here was the loudest thing on the card; it is in the ⋯ */}
        <button type="button" className="ui-row-menu" onClick={function() { if (onMenu) onMenu(lnk); }} aria-label={'Link options: ' + [src, tgt].map(function(ep) { return ep && ep.label ? ep.label : '(no longer here)'; }).join(' and ')} title="Link options" aria-haspopup="dialog">
          <UiIcon name="more" />
        </button>
      </div>
    </div>
  );
}

/* ── LinkRowActionSheet (mock v2 l-link-menu): the menu names the two places ── */
/** @param {{ lnk: any, onClose: () => void, onNavigateSource: any, onNavigateTarget: any, onMyWeb?: any, onDelete: any }} props */
export function LinkRowActionSheet({ lnk, onClose, onNavigateSource, onNavigateTarget, onMyWeb, onDelete }) {
  if (!lnk) return null;
  var from = lnk.source && lnk.source.label ? lnk.source.label : '(no longer here)';
  var to = lnk.target && lnk.target.label ? lnk.target.label : '(no longer here)';
  var when = (typeof relativeDate === 'function') ? relativeDate(lnk.created) : '';
  /** @type {any[]} */
  var actions = [
    // intuit-fix #85: both ends open the same way, so they wear the same icon
    { id: 'from', icon: 'book', label: 'Open ' + from, onSelect: function() { onNavigateSource(lnk); } },
    { id: 'to', icon: 'book', label: 'Open ' + to, onSelect: function() { onNavigateTarget(lnk); } },
  ];
  if (onMyWeb) actions.push({ id: 'web', icon: 'web', label: 'See in My Web', onSelect: function() { onMyWeb(lnk); } });
  actions.push({ id: 'delete', icon: 'trash', label: 'Delete link', danger: true, onSelect: function() { onDelete(lnk); } });
  return (
    <ActionSheet open={!!lnk} onClose={onClose} portal className="ui-row-sheet"
      title={<>{from} <span className="link-arrow" aria-label="to">→</span> {to}</>}
      sub={when ? 'Linked ' + when.charAt(0).toLowerCase() + when.slice(1) : undefined}
      actions={actions} />
  );
}

/* The orders the sort sheet offers, each a branch of displayLinks' comparator (C2-C [C10]). */
export var LINK_SORTS = Object.freeze([
  { id: 'recent', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'source-az', label: 'From A-Z' },
  { id: 'target-az', label: 'To A-Z' },
]);

/* ── LinksScreen ─────────────────────────────────────────────────── */
export function LinksScreen(props) {
  var onBack = props.onBack;
  var onNavigateToSource = props.onNavigateToSource;
  var onNavigateToTarget = props.onNavigateToTarget;

  // Subscribe to LinkStore — index re-renders on any link mutation.
  React.useSyncExternalStore(
    React.useCallback(function(cb) { return LinkStore.subscribe(cb); }, []),
    function() { return LinkStore.getVersion(); }
  );
  // (props.onHome drives the empty state's one button; historyEnabled is accepted but unused.)

  var useState = React.useState;
  var useMemo = React.useMemo;

  var _v = useListView('links-index', { searchQuery: '', sortMode: 'recent' });
  var searchQuery = _v[0].searchQuery, sortMode = _v[0].sortMode, setView = _v[1];

  // C2-C [C10]: the comparator's four orders are all reachable, from the sort sheet (LINK_SORTS).
  var _as = useState(null);
  var actionTarget = _as[0];
  var setActionTarget = _as[1];

  var allLinks = LinkStore.all();

  var displayLinks = useMemo(function() {
    var filtered = findInList(allLinks, searchQuery, function(lnk) { return _epSearchText(lnk.source) + '\n' + _epSearchText(lnk.target); }).slice();

    filtered.sort(function(a, b) {
      if (sortMode === 'oldest') return (a.created || 0) - (b.created || 0);
      if (sortMode === 'source-az') {
        var la = (a.source && a.source.label) ? a.source.label.toLowerCase() : '';
        var lb = (b.source && b.source.label) ? b.source.label.toLowerCase() : '';
        return la < lb ? -1 : la > lb ? 1 : 0;
      }
      if (sortMode === 'target-az') {
        var ta = (a.target && a.target.label) ? a.target.label.toLowerCase() : '';
        var tb = (b.target && b.target.label) ? b.target.label.toLowerCase() : '';
        return ta < tb ? -1 : ta > tb ? 1 : 0;
      }
      return (b.created || 0) - (a.created || 0);
    });
    return filtered;
  }, [allLinks, searchQuery, sortMode]);

  // W49: an end whose corpus has not landed is unknown, never broken; the
  // check re-runs when a corpus lands (the signature) or the studies load.
  var corpusSig = React.useSyncExternalStore(_subscribeCorpora, _corpusSignature);
  var _st = useState(0);
  var studiesTick = _st[0];
  var setStudiesTick = _st[1];
  var checkKey = corpusSig + '|' + studiesTick;
  var brokenCheck = useMemo(function() {
    var broken = [], needsStudies = false;
    allLinks.forEach(function(lnk) {
      var s = _endpointState(lnk.source), t = _endpointState(lnk.target);
      if (s === 'broken' || t === 'broken') broken.push(lnk);
      else if (s === STUDIES_PENDING || t === STUDIES_PENDING) needsStudies = true;
    });
    return { broken: broken, needsStudies: needsStudies, checkedAt: checkKey };
  }, [allLinks, checkKey]);
  var brokenLinks = brokenCheck.broken;
  var needsStudies = brokenCheck.needsStudies;
  // Only the Bible Studies can say whether these study links still lead
  // somewhere: load them (once per need) and check again.
  React.useEffect(function() {
    if (!needsStudies) return undefined;
    var w = /** @type {any} */ (window);
    var load = typeof w.loadBibleStudies === 'function' ? w.loadBibleStudies : null;
    if (!load) return undefined;
    var live = true;
    // s21.5: a failed load (offline, a bad fetch) leaves the links as
    // "unknown, assume OK" instead of an unhandled rejection.
    var loading;
    try { loading = Promise.resolve(load()); } catch (err) { loading = Promise.reject(err); }
    loading.then(function() { if (live) setStudiesTick(function(n) { return n + 1; }); })
      .catch(function() { /* studies unavailable: nothing is called broken */ });
    return function() { live = false; };
  }, [needsStudies, setStudiesTick]);

  // (Pre-Q3.3f-dead: var sortLabels = {...} — defined but never referenced.)

  var navigateToEndpoint = function(endpoint, label) {
    if (!endpoint) { sayPlaceGone(); return; }
    if (typeof onNavigateToSource === 'function') {
      onNavigateToSource(endpoint, { sourceLetterTitle: label || 'Links' });
    }
  };

  var onNavigateSource = function(lnk) {
    navigateToEndpoint(lnk.source, 'Links');
  };

  var onNavigateTarget = function(lnk) {
    if (!lnk.target) { sayPlaceGone(); return; }
    if (typeof onNavigateToTarget === 'function') {
      onNavigateToTarget(lnk.target, { sourceLetterTitle: 'Links' });
    } else {
      navigateToEndpoint(lnk.target, 'Links');
    }
  };

  var _dl = useState(null);
  var deleting = _dl[0];
  var setDeleting = _dl[1];
  var closeAction = React.useCallback(function() { setActionTarget(null); }, [setActionTarget]);
  var closeDelete = React.useCallback(function() { setDeleting(null); }, [setDeleting]);
  var onMyWeb = props.onOpenMyWeb ? function() { props.onOpenMyWeb(); } : null;

  return (
    <ScreenLayout utility={{ title: 'Links', onBack: onBack }}>
      <div className="links-screen lib-screen">
        {allLinks.length === 0 ? (
          <>
            <EmptyState icon="link" title="No links yet"
              text="Select some words while you read, tap Link, then choose the passage that belongs with them. Your links also draw My Web."
              action={props.onHome ? { label: 'Start reading', onClick: function() { (props.onStartReading || props.onHome)(); } } : null} />
            {onMyWeb ? <div className="links-empty-web"><UiButton kind="text" icon="web" onClick={onMyWeb}>Open My Web</UiButton></div> : null}
          </>
        ) : (
          <>
            <ListSearch placeholder="Search links" value={searchQuery} onChange={function(q) { setView({ searchQuery: q }); }} />
            {/* Broken links: the one notice style (W1 Notice). */}
            {brokenLinks.length > 0 && !searchQuery && (
              <Notice tone="warn" icon="link" className="links-broken"
                title={brokenLinks.length === 1 ? '1 link no longer works' : brokenLinks.length + ' links no longer work'}
                text={(brokenLinks.length === 1
                  ? 'What it linked to was deleted.'
                  : 'What they linked to was deleted.') + ' You can delete it in its menu.'} />
            )}
            <ListLine count={displayLinks.length} of={allLinks.length} noun="link" sort={sortMode} onSort={function(id) { setView({ sortMode: id }); }} options={LINK_SORTS} />
            {displayLinks.length === 0
              ? <p className="lib-none">No links match “{searchQuery.trim()}”.</p>
              : (
                <LongList name="links-index" items={displayLinks} keyOf={function(lnk) { return lnk.id; }}
                  list={function(rows) { return <div className="notes-index-list">{rows}</div>; }}
                  row={function(lnk) {
                    return <LinkRow key={lnk.id} lnk={lnk} onNavigateSource={onNavigateSource} onNavigateTarget={onNavigateTarget}
                      onMenu={setActionTarget} />;
                  }} />
              )}
          </>
        )}

        <LinkRowActionSheet lnk={actionTarget} onClose={closeAction} onNavigateSource={onNavigateSource}
          onNavigateTarget={onNavigateTarget} onMyWeb={onMyWeb} onDelete={setDeleting} />
        <ActionSheet open={!!deleting} onClose={closeDelete} title="Delete this link?" portal
          confirm={{ label: 'Delete', danger: true, onConfirm: function() { if (deleting) removeLinkWithUndo(deleting.id); } }}>
          Both passages stay. Only the link between them goes.
        </ActionSheet>
      </div>
    </ScreenLayout>
  );
}
