/* ═══════════════════════════════════════════════════════════════════════
   LinksScreen — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

/* ── Helpers ─────────────────────────────────────────────────────── */

/* Human-readable category label for a link endpoint.
   Mirrors the logic in LinkCard inside index.html so the two surfaces
   stay in sync. */
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { UiIcon } from '../components/UiIcon.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { EmptyState, Notice, UiButton } from '../components/UiParts.jsx';
import { foldLower } from '../../utils/fold-accents.js';
import { Found, ListLine, ListNone, ListSearch, MADE_SORTS, MadeList, keepOrder, keptOrder, useListView, useMadeList } from '../components/LibraryList.jsx';
import { removeLinkWithUndo } from '../../utils/annotation-undo.js';
import { sayPlaceGone } from '../../utils/place-gone.js';
import { psalmName } from '../../utils/chapter-name.js';
import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { verseKeyParts } from '../../utils/hl-keys.js';

export function _linkEndpointCategory(ep) {
  if (!ep) return '';
  if (ep.type === 'bible') return (typeof bookCategory === 'function') ? bookCategory(ep.bookId) : 'Bible';
  if (ep.type === 'study') return 'Matthew Study Bible';
  if (ep.type === 'study-letter') return ep.collection || 'Bible Study';
  if (ep.type === 'letter') return ep.collection || 'Letter';
  if (ep.type === 'wtlb') return ep.collection || 'Words To Live By';
  if (ep.type === 'blessed') return 'The Blessed';
  if (ep.type === 'holy-days') return 'Holy Days';
  return '';   // a journal entry's name says it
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

/** An end's name as its row says it. @param {any} ep */
const endName = (ep) => psalmName(ep && ep.label) || '(no longer here)';

/* ── LinkRow (mock v2 l-links): From and To, each opening its own end; a door to My Web; ONE menu ── */
/**
 * @param {{ key?: any, lnk: any, typed?: string | string[], onNavigateSource: any, onNavigateTarget: any, onMenu: any }} props typed: the search it was found by
 */
export function LinkRow({ lnk, typed = '', onNavigateSource, onNavigateTarget, onMenu }) {
  var src = lnk.source;
  var tgt = lnk.target;
  var date = (typeof relativeDate === 'function') ? relativeDate(lnk.created) : '';
  var half = function(ep, word, open) {
    var label = endName(ep);
    var cat = _linkEndpointCategory(ep);
    var preview = normalizeExcerptDisplay(ep && (ep.text || ep.preview));
    return (
      <button type="button" className="link-half" onClick={function() { if (open) open(lnk); }} aria-label={word + ': ' + label + ', open it'}>
        <span className="link-half-word"><span>{word}</span>{cat && <span className="link-half-cat">{cat}</span>}</span>
        <span className="link-half-title"><Found text={label} typed={typed} /></span>
        {preview && <span className="link-half-quote"><Found text={(typed && nearFound(preview, typed, 100)) || preview} typed={typed} /></span>}
      </button>
    );
  };
  return (
    <div className="link-row" data-place={lnk.id} onContextMenu={function(e) { e.preventDefault(); if (onMenu) onMenu(lnk); }}>
      {half(src, 'From', onNavigateSource)}
      <div className="link-join" aria-hidden="true"><span><UiIcon name="link" size="sm" /></span></div>
      {half(tgt, 'To', onNavigateTarget)}
      <div className="link-foot">
        <span className="link-foot-date">{date}</span>
        {/* intuit-fix #26: the gold "See in My Web" that sat here was the loudest thing on the card; it is in the ⋯ */}
        <button type="button" className="ui-row-menu" onClick={function() { if (onMenu) onMenu(lnk); }} aria-label={'Link options: ' + [src, tgt].map(function(ep) { return endName(ep); }).join(' and ')} title="Link options" aria-haspopup="dialog">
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
  var from = endName(lnk.source);
  var to = endName(lnk.target);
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

/** A link's two ends as places. A chapter's end has its book and chapter; its key is the block or verse it was made on; a
    typed range's is its first verse, and says the last beside it. @param {any} lnk */
function linkKeys(lnk) {
  return [lnk.source, lnk.target].map(function(ep) { return !ep || !ep.key ? '' : ep.verseEnd && verseKeyParts(ep.key) ? ep.key + '-' + ep.verseEnd : ep.key; });
}

/* ── LinksScreen ─────────────────────────────────────────────────── */
export function LinksScreen(props) {
  var onBack = props.onBack;
  var onNavigateToSource = props.onNavigateToSource;
  var onNavigateToTarget = props.onNavigateToTarget;

  // Subscribe to LinkStore — index re-renders on any link mutation.
  var linkVer = useStoreVersion(LinkStore);

  var useState = React.useState;
  var useMemo = React.useMemo;

  var _v = useListView('links-index', { searchQuery: '', sortMode: keptOrder('links'), shelf: '', gone: false });
  var searchQuery = _v[0].searchQuery, sortMode = _v[0].sortMode, setView = _v[1];

  var _as = useState(null);
  var actionTarget = _as[0];
  var setActionTarget = _as[1];

  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the store version: all() is the live array
  var allLinks = useMemo(function() { return LinkStore.all().slice(); }, [linkVer]);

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
  // The notice's own: only the links it speaks of, which stand anywhere in a long list.
  var goneOnly = _v[0].gone && !searchQuery && brokenLinks.length > 0;
  var made = useMadeList({
    rows: allLinks, typed: searchQuery, sort: sortMode, shelf: _v[0].shelf, ends: 2, keysOf: linkKeys,
    timeOf: function(lnk) { return lnk.created || 0; }, textOf: function(lnk) { return _epSearchText(lnk.source) + '\n' + _epSearchText(lnk.target); },
    only: goneOnly ? function(lnk) { return brokenLinks.includes(lnk); } : null, deps: [goneOnly && brokenLinks],
  });
  var displayLinks = made.shown;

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
      onNavigateToSource(endpoint, { sourceLetterTitle: label || 'Links', lit: true });
    }
  };

  var onNavigateSource = function(lnk) {
    navigateToEndpoint(lnk.source, 'Links');
  };

  var onNavigateTarget = function(lnk) {
    if (!lnk.target) { sayPlaceGone(); return; }
    if (typeof onNavigateToTarget === 'function') {
      onNavigateToTarget(lnk.target, { sourceLetterTitle: 'Links', lit: true });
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
              text="Select some words while you read, tap Link, then choose the other passage."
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
                text={brokenLinks.length === 1
                  ? 'What it linked to was deleted. Delete it in its menu.'
                  : 'What they linked to was deleted. Delete each in its menu.'}
                actions={brokenLinks.length === allLinks.length ? [] : [{
                  label: goneOnly ? 'Show all' : brokenLinks.length === 1 ? 'Show it' : 'Show them',
                  onClick: function() { setView({ gone: !goneOnly, shelf: '' }); },
                }]} />
            )}
            <ListLine count={displayLinks.length} of={allLinks.length} noun="link" sort={sortMode} options={MADE_SORTS}
              onSort={function(id) { keepOrder('links', id); setView({ sortMode: id }); }} shelves={made.shelves} shelf={made.on} onShelf={function(id) { setView({ shelf: id }); }} />
            {displayLinks.length === 0
              ? <ListNone noun="links" typed={searchQuery} made={made} onEverywhere={function() { setView({ shelf: '' }); }} />
              : (
                <MadeList name="links-index" items={made.items} keyOf={function(lnk) { return lnk.id; }}
                  list={function(rows) { return <div className="notes-index-list">{rows}</div>; }}
                  row={function(lnk) {
                    return <LinkRow key={lnk.id} lnk={lnk} typed={made.marks} onNavigateSource={onNavigateSource} onNavigateTarget={onNavigateTarget}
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
