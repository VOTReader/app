/* ═══════════════════════════════════════════════════════════════════════
   JournalHubScreen — Cluster B (esbuild bundle-b.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { useCorporaVersion, useStoreVersion, useStoreVersionByName } from '../../hooks/use-store-version.js';
import { useJournalStudies } from '../../hooks/use-journal-studies.js';
import { UiIcon } from '../components/UiIcon.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { EmptyState } from '../components/UiParts.jsx';
import { Found, ListLine, ListNone, ListSearch, MadeList, SORT_OPTIONS, keepOrder, keptOrder, useListView, useMadeList } from '../components/LibraryList.jsx';
import { canPrint, canShareFiles, canShareText, copyNow, printPage, shareText, shareWithFiles } from '../../utils/copy-share.js';
import { cardText } from '../../utils/entry-cards.js';
import { inQuotes } from '../../utils/share-ending.js';
import { MEMOS_RECOVERED_EVENT } from '../../utils/native-memo-recovery.js';
import { takeInHand } from '../../utils/memo-draft.js';
import { clearJournalDraft } from '../../utils/journal-drafts.js';

/* The entry menu (mock v2 l-jmenu) and the three-step delete kept as one sheet with a step bar (l-jdel). Owner call
   2026-07-28: the triple confirm alone gates an entry delete; the type-DELETE ritual is reserved for the Settings
   erase-all wipe. `startStep` 1 opens straight on Delete's first step (the viewer's Delete). */
/** lw-data-3: say how a Copy as text or Share went (a Share the phone took is its own feedback). @param {string} r */
function sayCopyShare(r) {
  var show = /** @type {any} */ (globalThis).showToast;
  var text = r === 'copied' ? 'Copied' : r === 'copied-instead' ? 'Copied. Paste it where you want to share it.'
    : r === 'failed' ? 'Couldn’t copy' : r === 'share-failed' ? 'Couldn’t share'
    : r === 'no-print' ? 'Couldn’t print here. Share it, and print it from there.' : '';
  if (text && typeof show === 'function') show({ id: 'vot-toast-copy', className: 'vot-toast', text: text });
}

/** The entry as text (title, date, body, each card with its link): JournalHelpers.entryAsText. @param {any} entry @param {'copy' | 'share'} action */
function entryText(entry, action) {
  return JournalHelpers.entryAsText(entry, (b) => cardText(b, action), inQuotes);
}

/** The entry's photos as files for the share sheet. @param {any} entry @returns {Promise<File[]>} */
function photoFiles(entry) {
  var ids = (entry.blocks || []).filter(function(b) { return b.type === 'image' && b.mediaId; }).map(function(b) { return b.mediaId; });
  if (!ids.length || typeof JournalMediaStore === 'undefined') return Promise.resolve([]);
  return Promise.all(ids.map(function(id) { return JournalMediaStore.get(id).catch(function() { return null; }); })).then(function(found) {
    return found.filter(function(m) { return m && m.blob; }).map(function(m, i) {
      var type = m.blob.type || m.mime || 'image/jpeg';
      return new File([m.blob], 'photo-' + (i + 1) + '.' + type.replace(/^image\//, '').replace('jpeg', 'jpg'), { type: type });
    });
  });
}

const DELETE_STEPS = [
  null,
  { ask: 'This deletes the whole entry.', go: 'Continue' },
  { ask: 'You can’t get it back.', go: 'Continue' },
  { ask: 'Delete it now?', go: 'Delete entry' },
];

export function JournalCardMenu(props) {
  var entry = props.entry;
  var _step = React.useState(props.startStep || 0);
  var step = _step[0]; var setStep = _step[1];
  // The photos are read as the menu opens: a share sheet answers the tap itself, not what comes after a wait.
  const [photos, setPhotos] = React.useState(/** @type {File[]} */ ([]));
  React.useEffect(function() {
    var live = true;
    if (entry) photoFiles(entry).then(function(files) { if (live && canShareFiles(files)) setPhotos(files); });
    return function() { live = false; };
  }, [entry]);
  if (!entry) return null;
  function close() { setStep(0); props.onClose && props.onClose(); }
  var title = JournalHelpers.entryDisplayTitle(entry) || 'Untitled';
  var when = JournalHelpers.shortDate(entry.created || entry.updated) + ' \xB7 ' + JournalHelpers.shortTime(entry.created || entry.updated);
  var actions = [
    !props.hideOpen ? { id: 'open', icon: 'book', label: 'Open', onSelect: function() { props.onOpen(); } } : null,
    { id: 'edit', icon: 'pen', label: 'Edit', onSelect: function() { props.onEdit(); } },
    { id: 'copy', icon: 'copy', label: 'Copy as text', onSelect: function() { copyNow(entryText(entry, 'copy')).then(sayCopyShare); } },
    canShareText() ? { id: 'share', icon: 'share', label: 'Share', onSelect: function() {
      shareText(entryText(entry, 'share')).then(function(r) { if (r === 'failed') sayCopyShare('share-failed'); else sayCopyShare(r); });
    } } : null,
    photos.length ? { id: 'share-photos', icon: 'img', label: photos.length === 1 ? 'Share with the photo' : 'Share with the photos', onSelect: function() {
      shareWithFiles(entryText(entry, 'share'), photos).then(function(r) { if (r === 'failed') sayCopyShare('share-failed'); });
    } } : null,
    // From the entry itself, for what is printed is the page on the screen; the menu has to be off it first.
    props.hideOpen && canPrint() ? { id: 'print', icon: 'pdf', label: 'Print or save as PDF', onSelect: function() { setTimeout(function() { printPage(title, function() { sayCopyShare('no-print'); }); }, 80); } } : null,
    { id: 'pin', icon: 'pin', label: entry.pinned ? 'Unpin' : 'Pin to the top', onSelect: function() { props.onTogglePin(); } },
    { id: 'del', icon: 'trash', label: 'Delete entry', danger: true, keepOpen: true, onSelect: function() { setStep(1); } },
  ].filter(Boolean);
  var summary = step > 0 ? JournalStore.associatedDataSummary(entry.id) : null;
  var st = DELETE_STEPS[step];
  return step === 0 ? (
    <ActionSheet id="journal-card-menu" open onClose={close} title={title} sub={when} actions={actions} portal className="jrn-entry-sheet ui-row-sheet" />
  ) : (
    <ActionSheet id="journal-card-menu" open onClose={close} title="Delete this entry?" portal className="jrn-del-sheet"
      confirm={{ label: st.go, danger: true, onConfirm: function() {
        if (step < 3) { setStep(step + 1); return false; }
        props.onDelete();
        return true;
      } }}>
      <div className="jrn-del-steps" role="progressbar" aria-label="Delete steps" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step}>
        <i className="is-on" /><i className={step >= 2 ? 'is-on' : ''} /><i className={step >= 3 ? 'is-on' : ''} />
      </div>
      <div className="ui-group is-inset jrn-del-entry">
        <div className="ui-row no-lead"><span className="ui-row-text"><span className="ui-row-title">{title}</span><span className="ui-row-meta">{when}</span></span></div>
      </div>
      <p className="jrn-tripledel-question">
        {'Step ' + step + ' of 3. ' + st.ask + (summary ? ' ' + summary.charAt(0).toUpperCase() + summary.slice(1) + ' in it are deleted too.' : '')}
      </p>
    </ActionSheet>
  );
}

/** A page stays where it was written: mending a word in March's does not make it December's. What he worked on last is an order of its own. */
const JOURNAL_SORTS = Object.freeze([...SORT_OPTIONS, { id: 'edited', label: 'Last edited' }]);
/** @param {any} e */
const writtenAt = (e) => e.created || e.updated || 0;
/** @param {any} e */
const editedAt = (e) => e.updated || e.created || 0;

/** This many pinned entries stand on top; the others are a tap away, so a long row of them never hides the last days. */
const PINS_SHOWN = 3;

export function JournalHubScreen(props) {
  var useState = React.useState;

  var onBack = props.onBack;
  var onOpenEntry = props.onOpenEntry;
  var onEditEntry = props.onEditEntry;
  var onCreateEntry = props.onCreateEntry;

  // Subscribe to JournalStore — hub re-renders on any entry mutation.
  useStoreVersion(JournalStore);

  var _v = useListView('journal-home', { query: '', sort: keptOrder('journal', JOURNAL_SORTS), pins: false });
  var query = _v[0].query, sort = _v[0].sort, allPins = _v[0].pins, setView = _v[1];   // pins: every pinned entry is shown
  function setQuery(q) { setView({ query: q }); }

  var _menuEntry = useState(null);
  var menuEntry = _menuEntry[0]; var setMenuEntry = _menuEntry[1];

  var allEntries = JournalStore.all();
  useJournalStudies(allEntries);

  // ─── Unclaimed recordings (journal-3 clause (b)) ───────────
  // Skipping the prune is only half of "never deleted, and always visible".
  // A record nothing references and nothing shows is preserved and invisible,
  // which the user cannot tell apart from lost. This is where the whole set
  // can be seen at once, which is also why recovery lives here rather than on
  // the block that is missing its bytes: one path, with everything in view.
  var _unclaimed = useState([]);
  var unclaimed = _unclaimed[0]; var setUnclaimed = _unclaimed[1];
  var _discarding = useState(null);
  var discarding = _discarding[0]; var setDiscarding = _discarding[1];

  var storeVersion = JournalStore.getVersion();
  // MED 4: voice memos the app let go are taken in a few seconds after boot; the list is read again when they land.
  var _recovered = useState(0);
  var recoveredRuns = _recovered[0]; var setRecoveredRuns = _recovered[1];
  React.useEffect(function() {
    function onRecovered() { setRecoveredRuns(function(n) { return n + 1; }); }
    window.addEventListener(MEMOS_RECOVERED_EVENT, onRecovered);
    return function() { window.removeEventListener(MEMOS_RECOVERED_EVENT, onRecovered); };
  }, [setRecoveredRuns]);
  React.useEffect(function() {
    var cancelled = false;
    if (typeof JournalMediaStore === 'undefined' || !JournalMediaStore.unclaimed) return undefined;
    // marker AND unreferenced — the marker alone is not authoritative, since
    // it is written in one transaction and cleared in another.
    // lw-data-18: Discard deletes the bytes, so "unreferenced" must be read from a loaded journal AND the disk: a
    // journal not loaded yet (or unreadable) shows the empty default in memory, and a sibling tab's newer entries are
    // on disk only. A disk read that fails offers nothing.
    if (typeof JournalStore.isReady === 'function' && !JournalStore.isReady()) { setUnclaimed([]); return undefined; }
    var onDisk = typeof JournalStore.mediaIdsOnDisk === 'function' ? JournalStore.mediaIdsOnDisk() : Promise.resolve([]);
    onDisk
      .then(function(disk) { return JournalMediaStore.unclaimed(JournalStore.collectAllMediaIds().concat(disk || [])); })
      .then(function(rows) { if (!cancelled) setUnclaimed((rows || []).filter(function(r) { return !takeInHand(r.id); })); })
      .catch(function() { if (!cancelled) setUnclaimed([]); /* a failed read must not take the hub down, nor offer a guess */ });
    return function() { cancelled = true; };
  }, [storeVersion, recoveredRuns, setUnclaimed]);

  function recoverUnclaimed(rec) {
    setUnclaimed(function(list) { return list.filter(function(r) { return r.id !== rec.id; }); });
    // Asked again at the tap: another window may have deleted it since the list was built.
    JournalMediaStore.get(rec.id).then(function(is) { if (is) putInEntry(is); }).catch(function() { setRecoveredRuns(function(n) { return n + 1; }); /* not read: it stays kept, and listed */ });
  }
  function putInEntry(rec) {
    // No samples: the waveform degrades to a flat bar. Inventing samples would
    // draw a picture of audio nobody has measured.
    var e = JournalStore.add({
      title: '',
      blocks: [{ type: 'audio', mediaId: rec.id, duration: rec.duration || 0, samples: null }],
    });
    // W16 refuter: an entry with content like any other, so it counts once (every
    // delete or exit prune of a counted entry takes one back).
    try { JournalStatsStore.recordNewEntry((e && e.created) || Date.now()); } catch (_e) { /* stats are best-effort */ }
    if (JournalStore.linkMediaWhenSaved) JournalStore.linkMediaWhenSaved([rec.id]);   // the marker clears once the new entry is on disk
  }

  function discardUnclaimed(rec) {
    setDiscarding(null);
    // lw-data-22: the row leaves only once the bytes are gone, or an entry holds the memo (it is attached, not unclaimed);
    // a failed read or delete leaves it on the list, since nothing was deleted.
    var drop = function() { setUnclaimed(function(list) { return list.filter(function(r) { return r.id !== rec.id; }); }); };
    // lw-data-18 (refuter): asked again at the tap, from the disk: a sibling tab may have attached it since the list
    // was built. Held by an entry, or the disk cannot say: nothing is deleted.
    var onDisk = typeof JournalStore.mediaIdsOnDisk === 'function' ? JournalStore.mediaIdsOnDisk() : Promise.resolve([]);
    onDisk.then(function(disk) {
      if ((disk || []).indexOf(rec.id) >= 0 || JournalStore.collectAllMediaIds().indexOf(rec.id) >= 0) { drop(); return undefined; }
      return Promise.resolve(JournalMediaStore.delete(rec.id)).then(drop);
    }).catch(function() { /* kept: a failed read never deletes, and the row stays */ });
  }

  function renderUnclaimed() {
    if (!unclaimed.length) return null;
    var n = unclaimed.length;
    return (
      <div className="jrn-unclaimed">
        <div className="jrn-unclaimed-head">
          {n === 1
            ? '1 voice note was saved but is not in any entry.'
            : n + ' voice notes were saved but are not in any entry.'}
        </div>
        {unclaimed.map(function(rec) {
          var when = (typeof JournalHelpers !== 'undefined' && JournalHelpers.longDate)
            ? JournalHelpers.longDate(rec.created) : '';
          var len = (typeof JournalHelpers !== 'undefined' && JournalHelpers.formatDuration)
            ? JournalHelpers.formatDuration(rec.duration || 0) : '';
          return (
            <div className="jrn-unclaimed-row" key={rec.id}>
              <span className="jrn-unclaimed-when">{when}{len ? ' · ' + len : ''}</span>
              {discarding === rec.id ? (
                <ConfirmStrip
                  className="jrn-unclaimed-confirm"
                  question="Delete this voice note?"
                  yesLabel="Yes, delete"
                  onCancel={function() { setDiscarding(null); }}
                  onConfirm={function() { discardUnclaimed(rec); }}
                />
              ) : (
                <span className="jrn-unclaimed-actions">
                  <button type="button" className="ui-btn is-primary is-small" onClick={function() { recoverUnclaimed(rec); }}>Put it in an entry</button>
                  <button type="button" className="ui-btn is-small" onClick={function() { setDiscarding(rec.id); }}>Delete</button>
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  function deleteEntry(id) { JournalStore.remove(id); clearJournalDraft(id); }
  function togglePin(id) { JournalStore.togglePin(id); }

  // ─── Entry card render ─────────────────────────────────────
  function renderCard(entry) {
    var title = JournalHelpers.entryDisplayTitle(entry);
    var preview = JournalHelpers.previewText(entry, 160);
    // An untitled entry takes its title from this same preview: say it once ("[Voice note]", a short note). A
    // longer note's title is its first words cut short ("Grace for today and…"): the preview goes on from there.
    if (preview && title && !(entry.title && entry.title.trim())) {
      // A title that shows the whole text (a short note, even one ending in its own "…") leaves nothing to preview.
      var whole = title === JournalHelpers.previewText(entry, 1e9);
      var head = title.slice(-1) === '…' ? title.slice(0, -1) : title;   // whole when the title is the reader's first line
      var full = JournalHelpers.previewText(entry, head.length + 160);
      if (whole) preview = '';
      else if (full.indexOf(head) === 0) {
        // A title cut inside a word: the preview starts at that word ("…of us"), never halfway through it.
        var cut = head.length;
        var sp = full.lastIndexOf(' ', cut);
        if (/\S/.test(full.charAt(cut)) && /\S/.test(full.charAt(cut - 1)) && sp > 0) cut = sp + 1;
        var rest = full.slice(cut).trim();
        preview = rest ? (head === title ? '' : '…') + rest : '';
      }
    }
    // id-datasafe 121: in a search the card shows the words around the hit, marked: all he typed, the place it names, or one word of it.
    var snip = /** @type {any} */ (null);
    if (searchQ) {
      var looks = Array.isArray(made.marks) ? made.marks.map(typedWords) : [searchQ].concat(searchQ.split(' ').filter(function(w) { return !foundSpans(title, w).length; }));
      looks.concat(looks[0].replace(/psalms (?=\d)/g, 'psalm ')).some(function(w) { return !!(w && (snip = JournalHelpers.searchSnippet(entry, w, 120))); });
    }
    var attachments = JournalHelpers.attachmentSummary(entry);
    var moodClass = entry.mood ? entry.mood : '';
    var when = sort === 'edited' ? editedAt(entry) : writtenAt(entry);

    // W36: the options button is a SIBLING of the role=button open control.
    // Nested inside it, Enter on the button bubbled to the card's onKeyDown and
    // opened the entry, and a role=button's children are presentational, so a
    // screen reader lost the button. A click anywhere on the card still opens.
    return (
      <div
        key={entry.id}
        data-place={entry.id}
        className={'jrn-card' + (entry.pinned ? ' pinned' : '')}
        onClick={function(e) {
          const t = /** @type {Element} */ (e.target);
          if (t.closest && t.closest('.jrn-card-menu-btn')) return;
          onOpenEntry && onOpenEntry(entry.id);
        }}
      >
        <div
          className="jrn-card-open"
          role="button"
          tabIndex={0}
          onKeyDown={function(e) {
            if (e.target !== e.currentTarget) return;
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenEntry && onOpenEntry(entry.id); }
          }}
        >
          <h3 className={'jrn-card-title' + (title ? '' : ' untitled')}><Found text={title || 'Untitled'} typed={made.marks} /></h3>
          {snip ? (
            <p className="jrn-card-preview jrn-card-snippet">
              {snip.where && <span className="jrn-card-hit-where">{snip.where === 'excerpt' ? 'In an excerpt: ' : snip.where === 'caption' ? 'In a caption: ' : 'In a tag: '}</span>}
              {snip.before}<mark className="lib-found">{snip.hit}</mark>{snip.after}
            </p>
          ) : preview && <p className="jrn-card-preview">{preview}</p>}
          {entry.tags && entry.tags.length > 0 && (
            <div className="jrn-tags">
              {entry.tags.slice(0, 4).map(function(t, i) {
                return <span key={i} className="jrn-tag">{'#' + t}</span>;
              })}
            </div>
          )}
          {/* Mock v2 l-jrn: the time under the words, the one the list goes by. A05.3: a time from an edit says so. */}
          <span className="jrn-card-date">
            {moodClass && moodClass !== 'none' ? <span className={'jrn-card-mood ' + moodClass} aria-hidden="true" /> : null}
            {entry.pinned && (
              <svg className="jrn-card-pin-inline" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-label="Pinned" role="img">
                <path d="M9 4.5 L19.5 15 M15 3.5 a1.5 1.5 0 0 1 0 2.1 L13 7.5 l1.8 4.6 -2 2 -8.4 -8.4 2-2 4.6 1.8 1.9-1.9 a1.5 1.5 0 0 1 2.1 0z" />
                <path d="M8 12 L3 19" />
              </svg>
            )}
            {(sort === 'edited' && editedAt(entry) - writtenAt(entry) > 60000 ? 'Edited ' : '') + JournalHelpers.shortDate(when)}
            <span className="jrn-card-time">{' \xB7 ' + JournalHelpers.shortTime(when)}</span>
            {attachments.length > 0 && <>{' \xB7 '}<span className="jrn-card-attachments">{attachments.map(function(a, i) { return <React.Fragment key={i}>{i > 0 && ' \xB7 '}<span>{a.label}</span></React.Fragment>; })}</span></>}
          </span>
        </div>
        <button
          className="jrn-card-menu-btn"
          onClick={function(e) { e.stopPropagation(); setMenuEntry(entry); }}
          aria-label={'Entry options: ' + (title || 'Untitled')}
          aria-haspopup="dialog"
          aria-expanded={!!(menuEntry && menuEntry.id === entry.id)}
          title="Options"
        >
          <UiIcon name="more" />
        </button>
      </div>
    );
  }

  // ─── The list ───────────────────────────────────────────────
  // W36: search reads the whole entry (JournalHelpers.searchText), built once
  // per entry per store version: each keystroke re-renders on the same version
  // and reuses it; any entry mutation bumps the version and rebuilds lazily, and
  // so does a book that has just come (a card is found by its letter's name), and
  // a note, bookmark or notebook that changed (Undo on "Bookmark deleted", pressed here).
  var names = useCorporaVersion() + '.' + useStoreVersionByName('NoteStore') + '.' + useStoreVersionByName('BookmarkStore') + '.' + useStoreVersionByName('NotebookStore');
  var searchCacheRef = React.useRef(/** @type {{ v: string, map: Map<string, string> }} */ ({ v: '', map: new Map() }));
  function entrySearchText(e) {
    var c = searchCacheRef.current, v = storeVersion + ' ' + names;
    if (c.v !== v) { c.v = v; c.map = new Map(); }
    var t = c.map.get(e.id);
    if (t === undefined) { t = JournalHelpers.searchText(e); c.map.set(e.id, t); }
    return t;
  }

  // What he pinned stands over the rest, in the list's own order, and a search looks through them all alike.
  var searchQ = typedWords(query), timeOf = sort === 'edited' ? editedAt : writtenAt;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the store version: all() is the live array
  var rest = React.useMemo(function() { return searchQ ? allEntries : allEntries.filter(function(e) { return !e.pinned; }); }, [storeVersion, !searchQ]);
  var pins = searchQ ? [] : allEntries.filter(function(e) { return e.pinned; }).sort(function(a, b) { return sort === 'oldest' ? timeOf(a) - timeOf(b) : timeOf(b) - timeOf(a); });
  var made = useMadeList({
    rows: rest, typed: query, sort: sort === 'edited' ? 'newest' : sort, timeOf: timeOf, textOf: entrySearchText,
    keysOf: function(entry) { return ['journal:' + entry.id]; }, deps: [sort, names],
  });

  function renderEntries() {
    // One empty-state pattern (n118, rule 15): an empty list shows its how-to and one button, no search or sort.
    if (!allEntries.length) {
      return (
        <EmptyState icon="journal" title="No entries yet"
          text="Write what you are learning, with photos and voice notes."
          action={onCreateEntry ? { label: 'Write your first entry', icon: 'pen', onClick: function() { onCreateEntry(); } } : null} />
      );
    }
    var headed = made.items !== made.shown;   // the list under them has headings: so do they
    var cut = !allPins && pins.length > PINS_SHOWN + 1;
    return (
      <>
        <ListSearch className="jrn-search" placeholder="Search entries" label="Search journal entries" value={query} onChange={setQuery} />
        <ListLine count={pins.length + made.shown.length} of={allEntries.length} noun="entry" sort={sort} options={JOURNAL_SORTS}
          onSort={function(id) { keepOrder('journal', id); setView({ sort: id }); }} />
        {pins.length > 0 ? (
          <div className="jrn-list jrn-pins">
            {headed ? <h2 className="ui-label-row lib-head"><span className="ui-label">Pinned</span> <span className="ui-label-aside">{pins.length}</span></h2> : null}
            {(cut ? pins.slice(0, PINS_SHOWN) : pins).map(renderCard)}
            {cut ? <button type="button" className="ui-link jrn-pins-all" onClick={function() { setView({ pins: true }); }}>{'Show all ' + pins.length + ' pinned'}</button> : null}
          </div>
        ) : null}
        {made.shown.length > 0 ? (
          <MadeList name="journal-hub" items={made.items} keyOf={function(entry) { return entry.id; }} row={renderCard}
            list={function(rows) { return <div className="jrn-list">{rows}</div>; }} />
        ) : searchQ ? <ListNone noun="entries" typed={query} made={made} onEverywhere={function() {}} /> : null}
      </>
    );
  }

  // The pill shows wherever the empty state's own button does not (mock v2 l-jrn0: the button is in the middle).
  var showPill = !!onCreateEntry && allEntries.length > 0;

  return (
    <ScreenLayout utility={{ title: 'Journal', onBack: onBack, backLabel: 'Back to ' + (props.backLabel || 'Yours') }}>
      <div className="jrn-hub lib-screen">
        {renderUnclaimed()}
        {renderEntries()}
        {showPill ? (
          <button className="jrn-fab jrn-fab-newentry" onClick={function() {
            setView({ query: '', sort: 'newest' });   // Back shows the list with the new entry in it, on top
            onCreateEntry();
          }} aria-label="New entry">
            <UiIcon name="pen" />
            <span className="jrn-fab-newentry-label">New entry</span>
          </button>
        ) : null}
        {menuEntry && (
          <JournalCardMenu
            entry={menuEntry}
            onClose={function() { setMenuEntry(null); }}
            onOpen={function() { onOpenEntry && onOpenEntry(menuEntry.id); }}
            onEdit={function() { onEditEntry ? onEditEntry(menuEntry.id) : (onOpenEntry && onOpenEntry(menuEntry.id)); }}
            onTogglePin={function() { togglePin(menuEntry.id); }}
            onDelete={function() { deleteEntry(menuEntry.id); }}
          />
        )}
      </div>
    </ScreenLayout>
  );
}
