/* ═══════════════════════════════════════════════════════════════════════
   JournalInsertSheet — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { cutAtWord } from '../../utils/cut-at-word.js';
import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { foldLower } from '../../utils/fold-accents.js';
import { findInList } from '../../utils/list-find.js';
import { placeNamed } from '../../utils/made-place.js';
import { UiIcon } from '../components/UiIcon.jsx';
import { ListSearch } from '../components/LibraryList.jsx';
import { SheetHandle } from '../components/SheetHandle.jsx';
import { bookmarkWords } from '../screens/BookmarksScreen.jsx';
import { openJournalLinkPicker } from '../../utils/journal-link-picker.js';
import { NOT_IN_A_NOTEBOOK } from '../../data/notebook-label.js';
import { countOf } from '../../utils/download-tree.js';
import { noteSourceLabel } from '../../utils/note-source.js';
import { _bookmarkSourceLabel, bookmarkPlace, bookmarkSaid, saidAt } from '../../utils/bookmark-source.js';
import { useMarkedCorpora } from '../../hooks/use-journal-studies.js';

/** The note picker lists the newest this many (a long list is slow to draw). */
var NOTE_PICKER_CAP = 200;

export function JournalInsertSheet(props) {
  var useState = React.useState;

  var onClose = props.onClose;
  var onInsertBlock = props.onInsertBlock;
  var onInsertImage = props.onInsertImage;
  var onRecordAudio = props.onRecordAudio;
  var excludeJournalId = props.excludeJournalId;

  var _mode = useState('menu');
  var mode = _mode[0]; var setMode = _mode[1];

  var _q = useState('');
  var query = _q[0]; var setQuery = _q[1];

  // Journal block-picker state: which entry the user drilled into.
  var _drilled = useState(null);
  var drilledEntry = _drilled[0]; var setDrilledEntry = _drilled[1];
  var trapRef = useFocusTrap(true);
  useMarkedCorpora();   // a mark made in a Bible study has its part's name in the lists below

  function close() { try { onClose && onClose(); } catch (_e) { /* helper may throw on malformed data; treat as missing */ } }

  function emitBlock(block) {
    if (!block) { close(); return; }
    try { onInsertBlock && onInsertBlock(block); }
    catch (e) { console.warn('JournalInsertSheet emitBlock failed', e); }
    close();
  }

  // ── Block constructors ────────────────────────────────────
  function insertDivider() { emitBlock(JournalHelpers.newBlock('divider')); }
  function insertBodyText() { emitBlock(JournalHelpers.newBlock('p', { text: '' })); }

  // ── Card / Excerpt via LinkPicker ────────────────────────
  function openCardPicker() { if (window.__openLinkPickerForTarget) close(); openJournalLinkPicker('card', onInsertBlock); }
  function openExcerptPicker() { if (window.__openLinkPickerForTarget) close(); openJournalLinkPicker('excerpt', onInsertBlock); }

  function pickBookmark() { setQuery(''); setMode('pick-bookmark'); }
  function pickNote() { setQuery(''); setMode('pick-note'); }
  function pickJournal() { setQuery(''); setMode('pick-journal'); }
  function pickNotebook() { setQuery(''); setMode('pick-notebook'); }

  function chooseNotebook(nbId) {
    if (!nbId) { close(); return; }
    emitBlock(JournalHelpers.newBlock('notebook-card', { notebookId: nbId }));
  }

  function pickImage() { close(); try { onInsertImage && onInsertImage(); } catch (e) { console.warn('pickImage failed', e); } }
  function pickAudio() { close(); try { onRecordAudio && onRecordAudio(); } catch (e) { console.warn('pickAudio failed', e); } }

  function chooseBookmark(b) {
    if (!b || !b.id) { close(); return; }
    // A card names one record, and a page can hold several of an older version's: the one he searched for (the page's own name
    // is every one's), else one the row is called by (it shows two spaces as one), and of those the one the list opens at.
    const recs = (b.ids || []).map((id) => BookmarkStore.own(id)).filter(Boolean).sort(newestFirst);
    const some = recs.filter((r) => String(r.label).replace(/\s+/g, ' ').trim() === b.label);
    const first = (query && !filterByText([b], (r) => _bookmarkSourceLabel(r.hlKey)).length
      && bookmarkPlace({ hlKey: b.hlKey, places: recs.map((r) => ({ id: r.id, key: r.hlKey, said: r.label + '\n' + r.text, his: bookmarkSaid(r) })) }, query))
      || (b.places || []).map((p) => some.find((r) => r.hlKey === p.key)).find(Boolean) || some[0] || b;
    emitBlock(JournalHelpers.newBlock('bookmark-card', { bookmarkId: first.id }));
  }
  function chooseNote(n) {
    if (!n || !n.groupId) { close(); return; }
    emitBlock(JournalHelpers.newBlock('note-card', { noteGroupId: n.groupId }));
  }
  function chooseJournal(e) {
    if (!e || !e.id) { close(); return; }
    setQuery('');
    setDrilledEntry(e);
    setMode('pick-journal-block');
  }

  function chooseWholeEntry(e) {
    if (!e || !e.id) { close(); return; }
    emitBlock(JournalHelpers.newBlock('journal-card', { entryId: e.id }));
  }

  function chooseEntryBlock(sourceEntry, block) {
    if (!sourceEntry || !block) { close(); return; }
    var embedded = JournalHelpers.embedBlockFromJournal(sourceEntry, block);
    if (embedded) emitBlock(embedded);
    else close();
  }

  // mock v2 l-jins: ten tiles in four groups, all in one view (no scrolling).
  function tile(icon, label, onClick) {
    return (
      <button type="button" className="jrn-ins-tile" onClick={onClick}>
        <UiIcon name={icon} size="sm" />
        <span>{label}</span>
      </button>
    );
  }

  function renderMenu() {
    return (
      <div className="jrn-ins-groups">
        <div className="jrn-ins-label">From what you read</div>
        <div className="jrn-ins-tiles">
          {tile('note', 'Letter or chapter', openCardPicker)}
          {tile('quote', 'Excerpt', openExcerptPicker)}
        </div>
        <div className="jrn-ins-label">From your notes and marks</div>
        <div className="jrn-ins-tiles">
          {tile('mark', 'Bookmark', pickBookmark)}
          {tile('pen', 'Note', pickNote)}
          {tile('journal', 'Journal entry', pickJournal)}
          {tile('list', 'Notebook', pickNotebook)}
        </div>
        <div className="jrn-ins-label">Photo and voice</div>
        <div className="jrn-ins-tiles">
          {tile('img', 'Photo', pickImage)}
          {tile('mic', 'Voice note', pickAudio)}
        </div>
        <div className="jrn-ins-label">Text</div>
        <div className="jrn-ins-tiles">
          {tile('plus', 'Paragraph', insertBodyText)}
          {tile('minus', 'Divider', insertDivider)}
        </div>
      </div>
    );
  }

  // ── Pickers with search (the lists' own field) ─
  function searchPill() {
    return <ListSearch value={query} onChange={setQuery} placeholder={mode === 'pick-journal' ? 'Search journal'
      : mode === 'pick-bookmark' ? 'Search bookmarks'
      : mode === 'pick-notebook' ? 'Search notebooks'
      : 'Search notes'} />;
  }

  /** `keysOf`: where an item was made, so that "jn 3:30" finds it, as the list of bookmarks does (LibraryList.jsx useMadeList). */
  function filterByText(items, getText, keysOf) {
    const named = keysOf && placeNamed(query);
    // accents off on both sides (i18n-text-n4)
    return findInList(items, query, function(item) { return foldLower(getText(item) || ''); }, named ? { words: () => '', is: (i) => keysOf(i).some(named.is), said: named.said } : undefined);
  }

  /** What a part of malformed data says when it is read: nothing. @param {() => any} say */
  function said(say) { try { return say() || ''; } catch (_e) { return ''; } }

  /** One thing to choose: its name, and what is known of it. */
  function pick(key, name, about, onClick, more, style) {
    return (
      <button key={key} type="button" className={'jrn-picker-item' + (more || '')} onClick={onClick}>
        <span className="jrn-picker-text">
          <span className="jrn-picker-label" style={style}>{name}</span>
          <span className="jrn-picker-cat">{about}</span>
        </span>
      </button>
    );
  }
  function picks(rows, none, more) {
    return <div className="jrn-picker-results">{rows.length ? rows : <div className="jrn-picker-empty">{none}</div>}{more}</div>;
  }
  /** A list with its search field; `any`: there is something to search. */
  function found(rows, any, noneYet, more) {
    return <>{searchPill()}{picks(rows, any ? 'No matches.' : noneYet, more)}</>;
  }
  function newestFirst(a, b) { return (b.updated || b.created || 0) - (a.updated || a.created || 0); }

  function renderBookmarkPicker() {
    // A copy: all() is the store's live cache, and its next save would persist this order.
    var bms = BookmarkStore.all().slice().sort(newestFirst);
    return found(filterByText(bms, function(b) {
      return [b.label, b.thought, _bookmarkSourceLabel(b.hlKey)].concat((b.places || []).map(saidAt)).filter(Boolean).join('\n');
    }, (b) => [b.hlKey, ...(b.places || []).map((p) => p.key)]).map(function(b) {
      var words = bookmarkWords(b, _bookmarkSourceLabel(b.hlKey));
      return pick(b.id, words.name, words.where, function() { chooseBookmark(b); });
    }), bms.length, 'No bookmarks yet.');
  }

  function renderNotePicker() {
    var notes = NoteStore.list().sort(newestFirst);
    var source = function(n) { return said(function() { return noteSourceLabel(n); }); };
    var filtered = filterByText(notes, function(n) { return (n.body || '') + ' ' + normalizeExcerptDisplay(n.fullText) + ' ' + source(n); }, (n) => n.keys || []);
    return found(filtered.slice(0, NOTE_PICKER_CAP).map(function(n) {
      var words = n.body || normalizeExcerptDisplay(n.fullText), head = cutAtWord(words, n.body ? 60 : 80);
      return pick(n.groupId, head === words ? head || 'Note' : head + '…', source(n),
        function() { chooseNote(n); }, '', { fontStyle: 'italic', textTransform: 'none', fontFamily: 'var(--font-body)' });
    }), notes.length, 'No notes yet.',
    // id-datasafe 129: the list stops at NOTE_PICKER_CAP; say so, and how to reach the rest.
    filtered.length > NOTE_PICKER_CAP && (
      <div className="jrn-picker-empty jrn-picker-cap">{'Showing ' + NOTE_PICKER_CAP + ' of ' + filtered.length + ' notes. Search to find the others.'}</div>
    ));
  }

  function renderJournalPicker() {
    var entries = JournalStore.all().filter(function(e) { return e.id !== excludeJournalId; });
    var name = function(e) { return said(function() { return JournalHelpers.entryDisplayTitle(e); }); };
    var preview = function(e, most) { return said(function() { return JournalHelpers.previewText(e, most); }); };
    return found(filterByText(entries, function(e) { return said(function() { return JournalHelpers.searchText(e); }) || name(e); }).map(function(e) {
      var words = preview(e, 80);
      return pick(e.id, name(e) || 'Untitled', said(function() { return JournalHelpers.shortDate(e.created); }) + (words ? ' · ' + words : ''), function() { chooseJournal(e); });
    }), entries.length, 'No other journal entries yet.');
  }

  // ── Per-block picker (drilled into one journal entry) ─────
  function renderJournalBlockPicker() {
    var e = drilledEntry;
    if (!e) return null;
    var fresh = JournalStore.get(e.id) || e;
    return (
      <>
        <div className="jrn-blockpick-header">
          <div className="jrn-blockpick-title">{JournalHelpers.entryDisplayTitle(fresh) || 'Untitled'}</div>
          <div className="jrn-blockpick-date">{said(function() { return JournalHelpers.shortDate(fresh.created); })}</div>
        </div>
        {/* Whole-entry option pinned at the top */}
        <div className="jrn-picker-results" style={{ paddingBottom: 0 }}>
          {pick('whole', 'The whole entry', 'Adds a card that opens it', function() { chooseWholeEntry(fresh); }, ' jrn-blockpick-whole')}
        </div>
        <div className="jrn-ins-label">Or one part of it</div>
        {picks((fresh.blocks || []).filter(JournalHelpers.isEmbeddableBlock).map(function(b) {
          var what = b.type === 'image' ? 'Photo' : b.type === 'audio' ? 'Voice note' : '';
          var more = what ? [b.duration && JournalHelpers.formatDuration(b.duration), b.caption].filter(Boolean).join(' \xB7 ') : JournalHelpers.describeBlock(b);
          return pick(b.id, what || 'Words', more, function() { chooseEntryBlock(fresh, b); });
        }), 'This entry has nothing in it yet.')}
      </>
    );
  }

  // ── Notebook picker: Not in a notebook + every user notebook ──
  function renderNotebookPicker() {
    // One note list per render, counted into every notebook at once: each row used to re-list (and
    // re-sort) every note to count its own (sweep W69). A note lists a notebook once however often
    // its ids repeat it, as the old indexOf test did.
    /** @type {Map<string, number>} */
    var counts = new Map();
    NoteStore.list().forEach(function(n) {
      var ids = n.notebookIds || [];
      new Set(ids.length ? ids : ['uncategorized']).forEach(function(id) { counts.set(id, (counts.get(id) || 0) + 1); });
    });
    var rows = [{ id: 'uncategorized', name: NOT_IN_A_NOTEBOOK }].concat(NotebookStore.list());
    var q = foldLower(query.trim());
    // The unfiled bucket also answers to its id ("uncategorized", its name until product-8), so "uncat" finds it.
    if (q) rows = rows.filter(function(nb) { return foldLower(nb.name || '').indexOf(q) >= 0 || (nb.id === 'uncategorized' && nb.id.indexOf(q) >= 0); });
    return <>{searchPill()}{picks(rows.map(function(nb) { return pick(nb.id, nb.name, countOf(counts.get(nb.id) || 0, 'note'), function() { chooseNotebook(nb.id); }); }), 'No notebooks match.')}</>;
  }

  function titleStr() {
    if (mode === 'pick-bookmark') return 'Choose a bookmark';
    if (mode === 'pick-note') return 'Choose a note';
    if (mode === 'pick-journal') return 'Choose a journal entry';
    if (mode === 'pick-journal-block') return 'Choose what to add';
    if (mode === 'pick-notebook') return 'Choose a notebook';
    return 'Insert';
  }

  function body() {
    if (mode === 'pick-bookmark') return renderBookmarkPicker();
    if (mode === 'pick-note')     return renderNotePicker();
    if (mode === 'pick-journal')  return renderJournalPicker();
    if (mode === 'pick-journal-block') return renderJournalBlockPicker();
    if (mode === 'pick-notebook') return renderNotebookPicker();
    return renderMenu();
  }

  function back() {
    setQuery('');
    if (mode === 'pick-journal-block') { setDrilledEntry(null); setMode('pick-journal'); }
    else setMode('menu');
  }

  return (
    <div className="note-sheet-overlay" onClick={function(e) { if (e.target === e.currentTarget) close(); }}>
      <div className="note-sheet jrn-insert-sheet" ref={trapRef} role="dialog" aria-modal="true" aria-labelledby="journal-insert-title" onClick={function(e) { e.stopPropagation(); }} style={{ maxWidth: '480px' }}>
        {/* the grabber (rule 13); its x is hidden here, the header keeps the one Close */}
        <SheetHandle onClose={close} />
        <div className="note-sheet-header">
          {mode !== 'menu' && (
            <button type="button" className="note-sheet-menu-btn jrn-ins-back" onClick={back} aria-label="Back"><UiIcon name="back" /></button>
          )}
          <span className="note-sheet-title" id="journal-insert-title" style={{ flex: 1 }}>{titleStr()}</span>
          <button type="button" className="note-sheet-menu-btn jrn-ins-close" onClick={close} aria-label="Close"><UiIcon name="x" /></button>
        </div>
        {body()}
      </div>
    </div>
  );
}
