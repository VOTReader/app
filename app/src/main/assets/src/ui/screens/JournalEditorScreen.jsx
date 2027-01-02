/* The page an entry of the journal is written on. */

/* A draft of the open entry in localStorage, which is written at once: Android can kill the page in the background
   before the store's write lands. Written as the page is hidden, and a beat after a key while a save waits; taken back
   when the entry opens.
   One draft PER ENTRY under the one key: { v: 2, drafts: { <entryId>: { title, blocks, mood, ts } } }; the older single
   { entryId, ... } still reads. A draft gives way to another entry's only once it is `durable`: its save is known to be
   on the disk (JournalStore.whenSaved). The store's memory is no proof. Until then it goes only when there is no room,
   the oldest first. */
import { pickupBuzz } from '../../utils/press-drag.js';
import { BarTextAction, BarMenu } from '../components/RootNav.jsx';
import { IconFrame, UiIcon } from '../components/UiIcon.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { EntryDate } from '../components/EntryDate.jsx';
import { NOTE_DRAFT_DELAY_MS } from '../../utils/note-draft.js';
import { newHistory, recordEdit, stepEdit, placeOfStep, noteCutParts } from '../../utils/edit-history.js';
import { MEMOS_RECOVERED_EVENT } from '../../utils/native-memo-recovery.js';
import { dropMedia, holdEntry, letTakeGo, notInHand, takeUp } from '../../utils/memo-draft.js';
import { openJournalLinkPicker } from '../../utils/journal-link-picker.js';
import { useJournalStudies } from '../../hooks/use-journal-studies.js';
import { usePressOutside } from '../../hooks/use-press-outside.js';
import { KeptTake } from '../components/KeptTake.jsx';
import { JournalPageSheet } from '../sheets/JournalPageSheet.jsx';
import { unitOfKey } from '../components/PlayerWords.jsx';
import { JRN_MARKS } from '../../stores/journal-mark-rekey.js';
import { jrnRawCaret, jrnRenderInline } from './JournalViewerScreen.jsx';
import { JOURNAL_DRAFT_KEY, readJournalDrafts, storeJournalDrafts, clearJournalDraft } from '../../utils/journal-drafts.js';
import { isQuotaError } from '../../utils/disk-full.js';
import { offerMs } from '../../utils/toast.js';

/**
 * The entry being written now: { eid, put(change of its blocks) }. A delete's Undo may come from an editor that has
 * closed, over the same entry opened again.
 */
var _writing = /** @type {{ eid: string, put: (fn: (arr: any[]) => any[]) => void } | null} */ (null);
/**
 * Words typed without a pause are saved at least this often. Only the save outlives a kill of the whole browser: Chrome
 * puts localStorage on the disk many seconds later.
 */
var SAVE_BEHIND_MS = 2000;
/** After 'Not saved', how often and how long the chip looks for the store's own retry (it gives up by about 2 min). */
var SAVED_RETRY_LOOK_MS = 2000;
var SAVED_RETRY_LOOKS = 75;
function _readJournalDraft(eid) {
  var d = readJournalDrafts()[eid];
  return d ? Object.assign({ entryId: eid }, d) : null;
}
/** Content signature for draft-vs-stored comparison (title + blocks + mood only). */
function _journalSig(o) {
  return JSON.stringify([(o && o.title) || '', (o && o.blocks) || [], (o && o.mood) || null]);
}
/** Only a draft as new as the entry's last save, and with other words, is taken back. */
function _journalDraftRecoverable(draft, entry) {
  // One that reached the disk has nothing to give back: what differs was written later, perhaps in another window.
  return !!entry && !draft.durable && (draft.ts || 0) >= (entry.updated || 0) && _journalSig(draft) !== _journalSig(entry);
}
/**
 * A draft's words for its entry, joined with what another window saved there since: taken alone they would overwrite
 * that.
 */
function _draftWords(eid, d) {
  var words = { title: d.title, blocks: d.blocks, mood: d.mood }, merge = d.was && JournalStore.cameIn(eid, d.was);
  return merge ? Object.assign(words, merge(words)) : words;
}
/** This page load: the end of the token of every draft it writes. */
var _journalDraftPage = Math.random().toString(36).slice(2, 10);
/** @param {any} d */
function _draftPage(d) { return String(d.n).split('.')[2]; }
/** By entry, the draft this page took back and goes on from. @type {Record<string, string>} */
var _recovered = {};
/**
 * Of such a draft, the words another tab's start has put into the library (_markJournalDraftDurableWhenSaved).
 * @param {string} eid @param {any} d
 */
function _takenOf(eid, d) { return d && d.was && d.was.taken && (_draftPage(d) === _journalDraftPage || (d.n && d.n === _recovered[eid])) ? d.was : null; }
/**
 * Those words by entry, while another tab's restore holds this one: its store reads and writes nothing then, so `base`
 * stays the same object.
 * @type {Record<string, { was: any, base: any }>}
 */
var _taken = {};
function _heardTaken(drafts) {
  Object.keys(drafts).forEach(function(eid) {
    var was = _takenOf(eid, drafts[eid]);
    if (was) _taken[eid] = { was: was, base: /** @type {any} */ (JournalStore)._base };
  });
}
var _listens = false;
function _listenForTaken() {
  if (_listens) return;
  _listens = true;
  window.addEventListener('storage', function(e) { if (e.key === JOURNAL_DRAFT_KEY && e.newValue) _heardTaken(readJournalDrafts()); });
}
/**
 * Writes this entry's draft; returns its token `n`, '' when nothing could be stored. The token names one write: two can
 * share a millisecond.
 * @param {string} eid @param {string} title @param {any[]} blocks @param {any} mood
 * @param {{ title: string, blocks: any[], taken?: true } | null} [was] the entry as the page last saw it, when that is known to be on the disk
 * @param {number} [at] when the words last changed, if that is not now
 */
var _journalDraftSeq = 0;
function _writeJournalDraft(eid, title, blocks, mood, was, at) {
  var entry = JournalStore.get(eid);
  /** @type {any} */
  var mine = { title: title, blocks: blocks, mood: mood, of: entry ? { created: entry.created, tags: entry.tags, notebookIds: entry.notebookIds, pinned: entry.pinned } : undefined, was: was ? { title: was.title, blocks: was.blocks, taken: was.taken } : undefined, ts: Date.now(), at: at,
    n: Date.now().toString(36) + '.' + (++_journalDraftSeq) + '.' + _journalDraftPage };
  var drafts;
  try { drafts = readJournalDrafts(); } catch (_e) { return ''; }
  Object.keys(drafts).forEach(function(id) { if (id !== eid && drafts[id].durable) delete drafts[id]; });
  drafts[eid] = mine;
  // No room: the oldest other draft goes first, the entry on the screen last.
  var others = Object.keys(drafts).filter(function(id) { return id !== eid; })
    .sort(function(x, y) { return (drafts[x].ts || 0) - (drafts[y].ts || 0); });
  for (;;) {
    try { storeJournalDrafts(drafts); return mine.n; }
    catch (_e) {
      if (others.length) delete drafts[others.shift()];
      else if (mine.was) delete mine.was;
      else return ''; // quota / unavailable — draft recovery is best-effort
    }
  }
}
/**
 * Once the store's latest write is on the disk, the draft named `n` (or whichever the entry has now) is marked durable.
 * That holds only when the store is loaded and its writes are not fenced: else whenSaved answers for an older write. A
 * write begun meanwhile carries these words too, so that one is waited for.
 * `took`: another tab's start has put this draft into the library (restoreJournalDrafts); the page that wrote it goes
 * on from those words (its `was`), or a corrected word would stand there twice and a deleted one come back.
 */
/** @param {any} [store] the store a wait captured: a wait that lands late asks THAT object, not the
 *  global, which a test file's teardown may have removed by then (an unhandled rejection otherwise). */
function _journalStoreSettled(store) {
  if (store === undefined) store = /** @type {any} */ (JournalStore);
  return !(typeof store.isReady === 'function' && !store.isReady())
    && !(typeof isStoreWriteFenced === 'function' && isStoreWriteFenced());
}
function _markJournalDraftDurableWhenSaved(eid, n, took) {
  var store = /** @type {any} */ (JournalStore);
  if (!eid || typeof store.whenSaved !== 'function') return;
  var settled = function() { return _journalStoreSettled(store); };
  if (!settled()) return;
  if (n == null) { var cur = readJournalDrafts()[eid]; if (!cur || !cur.n) return; n = cur.n; }
  var wait = function() {
    var lastWrite = store._lastWrite;
    store.whenSaved().then(function(ok) {
      if (!ok || !settled()) return;
      if (store._lastWrite !== lastWrite) { wait(); return; }
      try {
        var drafts = readJournalDrafts(), d = drafts[eid];
        if (!d || (d.n !== n && !(took && _draftPage(d) === _draftPage(took)))) return; // replaced since: its own write marks it
        if (took) d.was = { title: took.title, blocks: took.blocks, taken: true };
        if (d.n === n) d.durable = true;
        storeJournalDrafts(drafts);
      } catch (_e) { /* best-effort */ }
    }, function() { /* never rejects; nothing to mark */ });
  };
  wait();
}
/**
 * At the start, for every draft whose words are not in the store: they go into their entry, and an entry begun while
 * nothing could be saved is there again. An entry that was on the disk and is gone was deleted, and stays so. After
 * "Delete all my data" the next start, with no draft left, writes the journal's record anew.
 */
export function restoreJournalDrafts() {
  var drafts = readJournalDrafts(), ids = Object.keys(drafts);
  try { if (!ids.length && localStorage.getItem('vot-health-skip') === 'clear-all') JournalStore.allGone(); } catch (_e) { /* no storage */ }
  ids.forEach(function(id) { try {
    if (!_journalStoreSettled()) return;
    var d = drafts[id], entry = JournalStore.get(id);
    if (d.durable || !d.n || !Array.isArray(d.blocks)) return;
    // Nothing new over what was on the disk: whatever became of the entry since is the later word.
    if (d.was && _journalSig(d) === _journalSig({ title: d.was.title, blocks: d.was.blocks, mood: d.mood })) { clearJournalDraft(id); return; }
    var words = _draftWords(id, d), inIt = !entry || _journalSig(d) === _journalSig(entry);
    if (_journalDraftRecoverable(d, entry)) { JournalStore.update(id, words); inIt = true; }
    else if (!entry && JournalStore.deletedAt(id) >= (d.at || d.ts)) { clearJournalDraft(id); return; }
    else if (!entry && (d.title || _blocksHaveContent(d.blocks))) {
      JournalStore.add(Object.assign({ created: d.ts }, d.of, words, { id: id }));   // the backup put in place of everything lacks it: its date, tags and pin too
      if (localStorage.getItem(JRN_NEW_ENTRY_STATS_KEY) === id) { localStorage.removeItem(JRN_NEW_ENTRY_STATS_KEY); JournalStatsStore.recordNewEntry(d.ts); }
    }
    _markJournalDraftDurableWhenSaved(id, d.n, inIt ? d : null);
  } catch (_e) { /* it waits in the draft: never the start of the app */ } });
}
/* Writes only when something changed: the store stamps `updated` at every write, and the Journal dates and sorts its
   cards by it. */
function _saveIfChanged(eid, title, blocks, mood) {
  var stored = JournalStore.get(eid);
  if (stored && _journalSig({ title: title, blocks: blocks, mood: mood }) === _journalSig(stored)) return;
  JournalStore.update(eid, { title: title, blocks: blocks, mood: mood });
}

/* A new entry is counted at its first save with something in it, not when it is made. Until then this mark stands for
   it, in localStorage so that it outlives a kill. use-journal-mutations.js writes the same key. */
var JRN_NEW_ENTRY_STATS_KEY = 'vot-journal-new-entry-stats';

/* Has it any words, or anything that is no text (a photo, a voice note, a card, a divider)? */
function _blocksHaveContent(blocks) {
  var arr = Array.isArray(blocks) ? blocks : [];
  for (var i = 0; i < arr.length; i++) {
    var b = arr[i] || {};
    if (b.type === 'p' || b.type === 'h2' || b.type === 'quote') {
      if ((b.text || '').trim() || (b.cite || '').trim()) return true;
    } else {
      return true;
    }
  }
  return false;
}

/** @param {any[]} blocks @param {any[]} parts */
function _partsNotIn(blocks, parts) {
  return parts.filter(function(p) { return !blocks.some(function(b) { return b.id === p.id; }); });
}

/**
 * The card a new entry opened with (the page it was begun on) is nothing he wrote. An entry nobody has changed since it
 * was made is as old as its last edit. @param {string} eid @returns {Set<string>}
 */
function _begunWith(eid) {
  var ids = new Set();
  try {
    var e = JournalStore.get(eid);
    if (e && e.created && e.created === e.updated && localStorage.getItem(JRN_NEW_ENTRY_STATS_KEY) === eid) {
      e.blocks.forEach(function(b) { if (/-card$/.test(b.type)) ids.add(b.id); });
    }
  } catch (_e) { /* it counts as written, and is kept */ }
  return ids;
}

/** Does it hold anything of his own? @param {any[]} blocks @param {Set<string>} begunWith */
function _holdsHisOwn(blocks, begunWith) { return _blocksHaveContent((blocks || []).filter(function(b) { return !begunWith.has(b.id); })); }

/** Which of Undo ('u') and Redo ('r') has a step to take. @param {import('../../utils/edit-history.js').EditHistory} h */
function _stepsLeft(h) { return (h.past.length ? 'u' : '') + (h.future.length ? 'r' : ''); }

// For a drag that goes wrong: console.warn and DiagnosticLog, so a phone can name itself.
function _jrnDragTrace(msg) {
  try { console.warn('[jrndrag] ' + msg); } catch (_e) { /* ignore */ }
  try {
    if (typeof DiagnosticLog !== 'undefined' && DiagnosticLog && typeof DiagnosticLog.error === 'function') {
      DiagnosticLog.error('jrndrag', msg);
    }
  } catch (_e) { /* ignore */ }
}

/**
 * Brings the caret's line into sight: setting a selection doesn't scroll, and a paragraph can be longer than the
 * screen. The words before the caret, in a box like the field's own, tell how far down it is. @param {any} field @param
 * {number} at
 */
function _showCaret(field, at) {
  var grow = field.parentNode, column = field.closest('.screen-scroll');
  if (!column) return;
  var upTo = grow.cloneNode(false);
  upTo.classList.remove('is-drawn');
  upTo.style.cssText = 'position:absolute;visibility:hidden;margin:0;width:' + field.clientWidth + 'px';
  upTo.dataset.rep = field.value.slice(0, at);
  grow.appendChild(upTo);
  var low = field.getBoundingClientRect().top + upTo.offsetHeight, box = column.getBoundingClientRect();
  upTo.remove();
  var line = parseFloat(getComputedStyle(field).lineHeight) || 0, bar = parseFloat(getComputedStyle(column).scrollPaddingBottom) || 0;
  column.scrollTop += Math.max(low - box.bottom + bar, Math.min(0, low - line - box.top - 8));
}

/** The caret into a field, its line in sight; to `end` the words are selected. @param {any} field @param {number} at @param {number} [end] */
function _putCaret(field, at, end) {
  try { field.focus(); field.setSelectionRange(at, end != null ? end : at); _showCaret(field, at); } catch (_e) { /* DOM access — element may not exist or API unsupported */ }
}

/**
 * A card in the entry being written. A page's card opens the page over the entry (JournalPageSheet); closed, the caret
 * is back.
 * The others do nothing here. @param {{ block: any, still: boolean }} props
 */
function WrittenCard({ block, still }) {
  const [up, setUp] = React.useState(false), left = React.useRef(null);
  var isPage = !still && (block.type === 'chapter-card' || (block.type === 'letter-card' && !block.excerpt && unitOfKey(block.volKey + ':' + block.letterId)));
  var open = function() { setUp(true); };
  React.useEffect(function() {
    var on = /** @type {any} */ (document.activeElement);
    if (!up && left.current != null && on.closest('.jrn-grow')) _showCaret(on, on.selectionEnd);
  }, [up]);
  return (
    <>
      <JournalBlockView block={block} callbacks={isPage ? { onChapterCard: open, onLetterCard: open } : {}} />
      {up ? <JournalPageSheet card={block} left={left} onClose={function() { setUp(false); }} /> : null}
    </>
  );
}

/**
 * A part with marks that nobody is writing in shows its words as they are read, not "**grace** {{ref:John 1:16}}". A
 * tap puts the caret at that word and shows the signs. A screen reader has the field itself.
 */
function DrawnWords({ text }) {
  return (
    <div className="jrn-drawn" aria-hidden="true" onClick={function(e) {
      var box = e.currentTarget, field = box.parentNode.querySelector('textarea'), at = text.length;
      var hit = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
      if (hit && box.contains(hit.startContainer)) {
        var before = document.createRange();
        before.setStart(box, 0); before.setEnd(hit.startContainer, hit.startOffset);
        at = jrnRawCaret(text, before.toString().length);
      }
      field.focus({ preventScroll: true });
      field.setSelectionRange(at, at);
    }}>{jrnRenderInline(text, { still: true })}</div>
  );
}

export function JournalEditorScreen(props) {
  var useState = React.useState;
  var useEffect = React.useEffect;
  var useRef = React.useRef;
  var useMemo = React.useMemo;

  var entryId = props.entryId;
  var onBack = props.onBack;

  // A store that loads late must not remount the app under an open entry: the last save would go into a store that
  // hasn't loaded.
  // An update's reload may: the editor saves as it goes.
  useUpdateHold(true, 'journal', { remountOnly: true });

  // Takes back a draft that never reached the store, by the rule of _journalDraftRecoverable. It is KEPT, in case the
  // page is killed again before its words are saved; an old one is cleared by the effect below.
  var loaded = useMemo(function() {
    var entry = entryId ? JournalStore.get(entryId) : null;
    if (!entryId) return { initial: entry, draftAction: 'none' };
    var draft = _readJournalDraft(entryId);
    if (!draft) return { initial: entry, draftAction: 'none' };
    if (_journalDraftRecoverable(draft, entry)) {
      _recovered[entryId] = draft.n;
      return { initial: Object.assign({}, entry, _draftWords(entryId, draft)), draftAction: 'keep' };
    }
    return { initial: entry, draftAction: 'clear' };
  }, [entryId]);
  var initial = loaded.initial;

  // Not read from the store again at each render: that would overwrite what is being written.
  var _title = useState((initial && initial.title) || '');
  var title = _title[0]; var setTitle = _title[1];

  var _blocks = useState((initial && initial.blocks) || JournalHelpers.defaultBlocks());
  var blocks = _blocks[0]; var setBlocks = _blocks[1];

  var _mood = useState((initial && initial.mood) || null);
  // An old entry's mood is kept through a save; nothing here changes it.
  var mood = _mood[0];

  // Until the store has loaded, an entry lives only in its queue: not 'Saved' yet.
  const [savedLabel, setSavedLabel] = useState(_journalStoreSettled() ? 'Saved' : 'Saving…');
  // The chip is not read aloud, or every pause would say "Saving… Saved". Only a failure, and the 'Saved' after it,
  // are.
  const [savedSaid, setSavedSaid] = useState('');
  const saveFailedRef = useRef(false);
  useEffect(function() {
    if (savedLabel === 'Not saved') { saveFailedRef.current = true; setSavedSaid('Not saved'); }
    else if (savedLabel === 'Saved' && saveFailedRef.current) { saveFailedRef.current = false; setSavedSaid('Saved'); }
  }, [savedLabel]);

  var _showInsert = useState(false);
  var showInsert = _showInsert[0]; var setShowInsert = _showInsert[1];
  var _showEntryMenu = useState(false);   // the bar's ⋯ (mock v2 l-jedit)
  var showEntryMenu = _showEntryMenu[0]; var setShowEntryMenu = _showEntryMenu[1];

  var _showRec = useState(false);
  var showRec = _showRec[0]; var setShowRec = _showRec[1];

  // Escape and Back close the insert sheet. The recording sheet registers itself: it may have to ask first.
  useModalRegistry({
    id: 'journal-insert-sheet',
    dismiss: function() { setShowInsert(false); },
    active: showInsert,
  });

  var _confirmAudioDelete = useState(null);  // idx of audio block awaiting delete confirm
  var confirmAudioDelete = _confirmAudioDelete[0]; var setConfirmAudioDelete = _confirmAudioDelete[1];

  // The block whose delete waits for a yes, or null. A voice note has its own strip (confirmAudioDelete).
  const [confirmDelIdx, setConfirmDelIdx] = useState(null);
  // { idx, start, end } while words are selected: the row with B and I shows.
  const [fmtSel, setFmtSel] = useState(null);
  const [writing, setWriting] = useState('');   // the part the caret is in: it alone shows the signs of its marks
  // A part's handle and × show only while the parts are being arranged (the ⋯ menu).
  const [arranging, setArranging] = useState(false);
  useModalRegistry({ id: 'journal-arrange', dismiss: function() { setArranging(false); }, active: arranging });

  // Moving a part by its handle: utils/press-drag.js with holdMs 0, as the handle takes no other touch. This screen has
  // only the heights, the scrolling at the edges and the drop.
  var _dragIdx = useState(-1);
  var dragIdx = _dragIdx[0]; var setDragIdx = _dragIdx[1];
  var blockRefs = useRef([]);
  var dragIdxRef = useRef(-1);
  var dragTargetRef = useRef(-1);
  var dragCloneRef = useRef(null);
  var dragRectsRef = useRef([]);        // CONTAINER-coordinate rects (viewport + scrollTop) at grab
  var dragScrollerRef = useRef(null);
  var dragFingerOffYRef = useRef(0);
  var dragLastYRef = useRef(0);
  var dragAutoDirRef = useRef(0);       // -1 scroll up / 0 / 1 scroll down (edge autoscroll)
  var dragScrollRafRef = useRef(0);
  var dragZoneRef = useRef({ top: 0, bottom: 800, zone: 110 });  // visible scroll box + zone size, derived per move
  var dragZoneEnterTsRef = useRef(0);   // when the finger entered the current edge zone (speed ramp)
  var dragCtl = useRef(null);           // the shared createPressDrag instance
  // An arrow key on a handle moves its part one place; focus follows it after the render.
  var gripFocusRef = useRef(-1);
  React.useLayoutEffect(function() {
    var i = gripFocusRef.current;
    if (i < 0) return;
    gripFocusRef.current = -1;
    var el = blockRefs.current[i];
    var grip = el && el.querySelector('.jrn-block-drag-btn');
    if (grip && document.activeElement !== grip) grip.focus();
  }, [blocks]);

  // The Undo toast outlives the screen: restore() must know whether the editor is still there (deleteBlock).
  var mountedRef = useRef(true);
  // How many Undos are open, and what leaving the page removed while one was: Undo past Done re-adds the entry from it.
  var undoOpenRef = useRef(0);
  // The Saved chip's pending re-look (awaitRetry / awaitSettled), stopped on unmount.
  var savedLookRef = useRef(/** @type {any} */ (null));
  var prunedRef = useRef(/** @type {{ entry: any, newEntry: boolean, counted: boolean } | null} */ (null));
  // Photos still being made smaller or saved: one on its way keeps a blank entry from being removed (onFileChosen).
  var photosInFlightRef = useRef(0);
  var latePhotoRef = useRef(/** @type {string | null} */ (null));   // the photo now going in (recordEdit keeps what Redo holds)

  // Left in the middle of a drag: one call takes down its listeners, timers and the flying copy.
  useEffect(function() {
    // 'Saving…' until the store has loaded and its write has landed.
    if (!_journalStoreSettled()) showSavedWhenDurable();
    var me = _writing = { eid: entryId, put: function(fn) { setBlocks(fn); scheduleSave(); } };
    var letEntryGo = holdEntry(entryId);
    return function() {
      mountedRef.current = false;
      letEntryGo();
      if (_writing === me) _writing = null;
      if (savedLookRef.current) { clearTimeout(savedLookRef.current); savedLookRef.current = null; }
      if (dragCtl.current) dragCtl.current.destroy();
      if (dragScrollRafRef.current) { clearTimeout(dragScrollRafRef.current); dragScrollRafRef.current = 0; }
      commitSave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only teardown: commitSave reads always-fresh refs (titleRef/blocksRef/entryIdRef), so the unmount flush is never stale; re-running per commitSave identity would re-bind every render for zero gain.
  }, []);

  // Tap anywhere outside the ConfirmStrip fully cancels it.
  usePressOutside(confirmDelIdx !== null, ['.jrn-block-confirm'], function() { setConfirmDelIdx(null); });

  var fileInputRef = useRef(null);
  // { idx, el, caret }: where an insert goes.
  var activeTextareaRef = useRef(null);
  var saveSeqRef = useRef(0);          // ds5 s20.3: which save the 'Saved' chip is waiting on
  var blocksContainerRef = useRef(null);
  var pendingFocusRef = useRef(null);  // { id, caret, end? } to focus after the next render
  var putBelowRef = useRef({ anchor: '', ids: /** @type {string[]} */ ([]) });   // what went in below one paragraph (insertBlockBelow)
  var fmtPressRef = useRef(false);     // a finger is on the B / I row
  var firstRunRef = useRef(true);
  // Set before a photo or voice note goes in: that save must not wait (see the auto-save).
  var immediateSaveRef = useRef(false);
  var beatRef = useRef(0);             // the next draft of the words not saved yet (writeDown)
  var draftRef = useRef('');           // the last one it wrote (its token)
  var behindRef = useRef(0);           // the save that comes though he writes on (saveNow)
  // New photos and recordings keep their `unlinked` mark until the entry that holds them is on the disk.
  var pendingLinkRef = useRef(/** @type {Set<string>} */ (new Set()));
  function linkPendingMedia() {
    if (!pendingLinkRef.current.size || !JournalStore.linkMediaWhenSaved) return;
    JournalStore.linkMediaWhenSaved(Array.from(pendingLinkRef.current)).then(function(linked) {
      linked.forEach(function(id) { pendingLinkRef.current.delete(id); letTakeGo(id); });
      copyBehind(linked);
    });
  }
  // What reached its entry while another app was in front: the copy of the library made as he left lacks it.
  /** @param {string[]} linked */
  function copyBehind(linked) { if (linked.length && document.hidden) DataSafety.saveLatest(); }

  var historyRef = useRef(/** @type {import('../../utils/edit-history.js').EditHistory} */ (null));
  if (!historyRef.current) historyRef.current = newHistory({ title: title, blocks: blocks });
  const [steps, setSteps] = useState('');   // 'u' something to undo, 'r' something to redo
  var cutPartsRef = useRef(/** @type {any[]} */ ([]));
  var toastPartRef = useRef('');            // the part the "Deleted." toast is about

  // The latest state, for cleanups and listeners whose closures are old.
  var titleRef = useRef(title); titleRef.current = title;
  // A new entry that opened with a title (a plan day's note) and was left with nothing else is removed like a blank
  // one.
  var openedTitleRef = useRef(title);
  var blocksRef = useRef(blocks); blocksRef.current = blocks;
  var moodRef = useRef(mood); moodRef.current = mood;
  var entryIdRef = useRef(entryId); entryIdRef.current = entryId;
  // When the entry was made: its streak day.
  var createdRef = useRef((initial && initial.created) || 0);
  // Is this entry in the journal's count? Yes when it had content as it opened, or this editor counted it; not a blank
  // one, nor one still marked as new.
  var begunWithRef = useRef(/** @type {Set<string>} */ (null));
  if (!begunWithRef.current) begunWithRef.current = _begunWith(entryId);
  var countedRef = useRef(!!initial && (!!(initial.title || '').trim() || _holdsHisOwn(initial.blocks, begunWithRef.current)));

  // Saves 1.2 s after the last change, and never more than SAVE_BEHIND_MS behind the keys. That second kind doesn't
  // show in the bar: 'Saved' would blink every two seconds.
  useEffect(function() {
    if (!entryId) return;
    if (firstRunRef.current) {
      // Skip the initial mount — that's just the loaded state, no save needed.
      firstRunRef.current = false;
      return;
    }
    saveSeqRef.current++;   // ds5 b34-r1: a newer edit voids an older write's 'Saved'
    setSavedLabel('Saving…');
    if (immediateSaveRef.current) {
      // A photo or voice note was put in: its entry is saved at once, or a kill would leave a photo no entry names.
      immediateSaveRef.current = false;
      commitSave();
      return;
    }
    if (!beatRef.current) beatRef.current = window.setTimeout(function() { writeDown(); }, NOTE_DRAFT_DELAY_MS);
    if (!behindRef.current) behindRef.current = window.setTimeout(saveNow, SAVE_BEHIND_MS);
    var t = setTimeout(commitSave, 1200);
    return function() { clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- commitSave and saveWords read the always-fresh refs: the latest words whichever render they are called from
  }, [entryId, title, blocks, mood]);

  // The last save, as the page is left.
  useEffect(function() {
    return function() {
      var eid = entryIdRef.current;
      if (!eid) return;
      var t = titleRef.current;
      var bs = blocksRef.current;
      // A new entry left with nothing in it is removed, not saved, with its draft and its mark. skipStats unless it was
      // counted: one that was counted and then emptied gives its count back. Not when the page is only hidden: the
      // editor is still there, and the next letter typed would have no entry.
      var photoComing = photosInFlightRef.current > 0;
      var untouchedNew = false;
      // eslint-disable-next-line react-hooks/exhaustive-deps -- a string set once at mount, not a node: the cleanup wants that first title
      try { untouchedNew = !!(t || '').trim() && t === openedTitleRef.current && localStorage.getItem(JRN_NEW_ENTRY_STATS_KEY) === eid; } catch (_e) { /* best-effort */ }
      if ((!(t || '').trim() || untouchedNew) && !_holdsHisOwn(bs, begunWithRef.current) && !photoComing) {
        // Blank only because a part's Undo is still open? Keep what that Undo needs, and its marks, until the window
        // closes.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- a counter, not a node: its value AT unmount is wanted
        var undoOpen = undoOpenRef.current > 0;
        var newEntry = false;
        try { newEntry = localStorage.getItem(JRN_NEW_ENTRY_STATS_KEY) === eid; } catch (_e) { /* best-effort */ }
        var counted = countedRef.current && !newEntry;
        var gone = undoOpen ? JournalStore.get(eid) : null;
        if (gone) prunedRef.current = { entry: gone, newEntry: newEntry, counted: counted };
        // In an Undo window the count stays until the window closes without one.
        JournalStore.remove(eid, { skipStats: !counted || !!gone, keepMarks: !!gone });
        try {
          if (newEntry) localStorage.removeItem(JRN_NEW_ENTRY_STATS_KEY);
        } catch (_e) { /* marker cleanup is best-effort */ }
        clearJournalDraft(eid);
        letPartsGo();
        return;
      }
      saveWords(eid);
      letPartsGo();
      // While another tab restores, that save reaches no disk, and the draft has only the words up to the last key: not
      // a photo, a voice note or a card put in after it.
      if (!_journalStoreSettled()) keepNew(eid);
      // Everything this entry holds is in that save: its draft goes once it is on disk.
      _markJournalDraftDurableWhenSaved(eid);
      linkPendingMedia();   // and the markers of media it holds (a recovered draft's too, refuter r2)
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- commitSave and saveWords read the always-fresh refs: the latest words whichever render they are called from
  }, []);

  // Saves as the page is hidden: Android can kill it there without an unmount, and a new photo would be left without
  // its entry, which the next start clears away.
  useEffect(function() {
    // The save, and the draft as well: the draft is written at once, the save perhaps too late.
    function onHide() {
      commitSave();
      var eid = entryIdRef.current;
      if (!eid) return;
      noteCutParts(eid, _partsNotIn(blocksRef.current || [], cutPartsRef.current));
      keepNew(eid);
    }
    function onVisibility() { if (document.visibilityState === 'hidden') onHide(); }
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return function() {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only listener attach: onHide calls commitSave + reads entryIdRef/titleRef/blocksRef/moodRef via .current (call-time fresh per the always-fresh-refs pattern above), so the listeners can never capture stale state.
  }, []);

  // Clears a draft that had nothing new. One that was taken back stays (see `loaded`).
  useEffect(function() {
    if (loaded.draftAction === 'clear' && _journalStoreSettled()) clearJournalDraft(entryId);   // in a held tab the store has the words, the disk does not
    // Photos and recordings in a draft taken back may still be marked `unlinked`: the mark goes once the entry is on
    // the disk.
    if (loaded.draftAction === 'keep' && loaded.initial && loaded.initial.blocks) {
      loaded.initial.blocks.forEach(function(b) { if (b && b.mediaId) pendingLinkRef.current.add(b.mediaId); });
    }
    // This page goes on from its words. Without this a start in another tab would put them in again, as if from another
    // window.
    if (loaded.draftAction === 'keep' && _journalStoreSettled()) saveWords(entryId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveWords reads the always-fresh refs
  }, [loaded, entryId]);

  // Counts a new entry (entries, streak) at its first save with something in it, once: the mark is used up. It runs
  // inside the save, so it must never throw.
  function _maybeRecordNewEntryStats(eid, titleNow, blocksNow) {
    try {
      if (!eid) return;
      var marker = localStorage.getItem(JRN_NEW_ENTRY_STATS_KEY);
      if (!marker || marker !== eid) return;
      // Still blank. A plan day's note that opened with a title counts once the title changes or it holds something.
      if ((!(titleNow || '').trim() || titleNow === openedTitleRef.current) && !_holdsHisOwn(blocksNow, begunWithRef.current)) return;
      try { localStorage.removeItem(JRN_NEW_ENTRY_STATS_KEY); } catch (_e) { /* ignore */ }
      JournalStatsStore.recordNewEntry(createdRef.current || Date.now());
      countedRef.current = true;
    } catch (_e) { /* never break a save */ }
  }

  // The entry as this page last saw it in the store. What differs there now came from another window (store-merge.js
  // mergeJournalStore): it is taken into the page, and into Undo's steps, before the page is saved over it.
  var seenRef = useRef(/** @type {any} */ (undefined));
  if (seenRef.current === undefined) seenRef.current = entryId ? JournalStore.get(entryId) : null;
  // The same, once known to be on the disk: only with that can a draft be joined to what another window saves later.
  var keptRef = useRef(/** @type {any} */ (null));
  function keepSeen() {
    var store = /** @type {any} */ (JournalStore), seen = seenRef.current, write = store._lastWrite;   // that store, though the wait lands late
    if (seen && store.whenSaved) store.whenSaved().then(function(ok) { if (ok && store._lastWrite === write && _journalStoreSettled(store)) keptRef.current = seen; });
  }
  useEffect(keepSeen, []);
  function takeIn(eid) {
    var merge = JournalStore.cameIn(eid, seenRef.current);
    if (!merge) return;
    var h = historyRef.current, is = merge({ title: titleRef.current, blocks: blocksRef.current });
    seenRef.current = JournalStore.get(eid);
    h.past = h.past.map(merge); h.future = h.future.map(merge); h.now = is; h.run = null;
    titleRef.current = is.title; blocksRef.current = is.blocks;
    if (mountedRef.current) { setTitle(is.title); setBlocks(is.blocks); }
  }
  function saveWords(eid) {
    takeIn(eid);
    _saveIfChanged(eid, titleRef.current, blocksRef.current, moodRef.current);
    seenRef.current = JournalStore.get(eid);
    keepSeen();
  }

  // While another tab's restore holds this one: its words that a start there has put into the library.
  useEffect(function() { _listenForTaken(); _heardTaken(readJournalDrafts()); }, []);

  /**
   * What the page's words go on from, when that is known to be on the disk. In a tab held by another one's restore:
   * what of them that tab has put there, or what this store last read or wrote there; nothing for an entry the disk
   * never had.
   */
  function goneOnFrom() {
    var base = /** @type {any} */ (JournalStore)._base;
    var taken = _taken[entryIdRef.current];
    if (!base || _journalStoreSettled()) { delete _taken[entryIdRef.current]; return keptRef.current === seenRef.current ? keptRef.current : null; }
    return (taken && taken.base === base && taken.was) || (base.list || []).find(function(e) { return e.id === entryIdRef.current; }) || keptRef.current || { title: '', blocks: [] };
  }
  /** The words on the page into this entry's draft, now. @param {number} [at] when they last changed, if that is not now
   *  @returns {string} its token */
  function writeDown(at) {
    clearTimeout(beatRef.current); beatRef.current = 0;
    return (draftRef.current = _writeJournalDraft(entryIdRef.current, titleRef.current, blocksRef.current, moodRef.current, goneOnFrom(), at));
  }

  /**
   * The page into its draft, unless it holds nothing the disk doesn't: after "Delete all my data" in another tab, such
   * a draft would bring the entry back.
   */
  function keepNew(eid) {
    var kept = goneOnFrom(), last = _readJournalDraft(eid);
    if (kept && _journalSig(kept) === _journalSig({ title: titleRef.current, blocks: blocksRef.current, mood: moodRef.current })
      && (_journalStoreSettled() || !last || last.durable || last.n !== draftRef.current)) return;   // a held tab's draft of words taken back since is written over
    var n = writeDown((JournalStore.get(eid) || {}).updated);   // not when the page is left: an entry deleted elsewhere since they were written stays so
    if (n) _markJournalDraftDurableWhenSaved(eid, n);
  }

  function commitSave() {
    // Saves now. From the refs, so an old listener saves the latest words too.
    if (saveNow()) showSavedWhenDurable();
  }
  function saveNow() {
    clearTimeout(behindRef.current); behindRef.current = 0;
    var eid = entryIdRef.current;
    if (!eid) return false;
    if (beatRef.current) writeDown();
    saveWords(eid);
    _markJournalDraftDurableWhenSaved(eid);   // or an entry deleted later would come back at the next start (restoreJournalDrafts)
    _maybeRecordNewEntryStats(eid, titleRef.current, blocksRef.current);
    linkPendingMedia();
    return true;
  }

  // 'Saved' only once the store's last write is on the disk, 'Not saved' when it failed. The store tries again by
  // itself without telling, so the chip looks for its next write. The newest save's answer counts.
  function showSavedWhenDurable() {
    var seq = ++saveSeqRef.current;
    function ask() {
      // Before the store has loaded, or while its writes are fenced, a save is only queued, and whenSaved answers for
      // an older one.
      if (!_journalStoreSettled()) { setSavedLabel('Saving…'); awaitSettled(); return; }
      var write = JournalStore._lastWrite;
      JournalStore.whenSaved().then(function(ok) {
        if (!mountedRef.current || seq !== saveSeqRef.current) return;
        // The fence can rise while the write waits for its lock, and then it ends unwritten; a write begun meanwhile
        // has these words too.
        if (!_journalStoreSettled()) { setSavedLabel('Saving…'); awaitSettled(); return; }
        if (ok && JournalStore._lastWrite !== write) { ask(); return; }
        setSavedLabel(ok ? 'Saved' : 'Not saved');
        if (ok) takeIn(entryIdRef.current);
        // The draft holds the words from here on, so a kill now loses nothing.
        if (!ok) { writeDown(); awaitRetry(write, 0); }
      });
    }
    function awaitRetry(failed, n) {
      if (n >= SAVED_RETRY_LOOKS) return;   // the store's retries are over by then
      if (!mountedRef.current) return;      // the chip is gone: nothing to look for (leak hunt 2026-11-01)
      savedLookRef.current = setTimeout(function() {
        if (!mountedRef.current || seq !== saveSeqRef.current) return;
        if (JournalStore._lastWrite !== failed) ask(); else awaitRetry(failed, n + 1);
      }, SAVED_RETRY_LOOK_MS);
    }
    function awaitSettled() {
      if (!mountedRef.current) return;
      savedLookRef.current = setTimeout(function() {
        if (!mountedRef.current || seq !== saveSeqRef.current) return;
        if (_journalStoreSettled()) ask(); else awaitSettled();
      }, SAVED_RETRY_LOOK_MS);
    }
    ask();
  }

  function scheduleSave() {
    // Kept for callsite compatibility — the useEffect above does the real work.
    saveSeqRef.current++;   // ds5 b34-r1: a newer edit voids an older write's 'Saved'
    setSavedLabel('Saving…');
  }

  // Undo and Redo (utils/edit-history.js): everything done to the page since it was opened.
  React.useLayoutEffect(function() {
    recordEdit(historyRef.current, { title: title, blocks: blocks }, performance.now(), latePhotoRef.current);
    latePhotoRef.current = null;
    setSteps(_stepsLeft(historyRef.current));
  }, [title, blocks]);
  /** @param {-1 | 1} dir */
  function step(dir) {
    if (dragIdxRef.current >= 0) return;
    var was = historyRef.current.now, is = stepEdit(historyRef.current, dir);
    if (!is) return;
    var to = placeOfStep(was, is, JournalHelpers.fieldText);
    var on = document.activeElement;
    var idx = to && to.caret >= 0 ? is.blocks.findIndex(function(b) { return b.id === to.id; }) : -1;
    blocksRef.current = is.blocks;
    setTitle(is.title); setBlocks(is.blocks);
    setConfirmDelIdx(null); setConfirmAudioDelete(null); setFmtSel(null);
    activeTextareaRef.current = idx >= 0 ? { idx: idx, el: null, caret: to.caret } : null;
    // Who is writing goes on writing where the change was; who is only looking gets the place, and no keyboard.
    pendingFocusRef.current = to && Object.assign({ look: !(on && /^(TEXTAREA|INPUT)$/.test(on.tagName)) || to.caret < 0 }, to);
    scheduleSave();
    if (is.blocks.some(function(b) { return b.id === toastPartRef.current; })) hideToast('vot-toast-undo-journal');
    setSteps(_stepsLeft(historyRef.current));
  }
  function stepKeys(e) {
    var k = (e.ctrlKey || e.metaKey) && !e.altKey ? e.key.toLowerCase() : '';
    if (k !== 'z' && k !== 'y') return;
    e.preventDefault();
    if (e.currentTarget.contains(e.target)) step(k === 'y' || e.shiftKey ? 1 : -1);   // not from a page up over the entry
  }
  // Parts deleted and past their toast: Undo can bring one back until the page is left. Then what belonged to it goes.
  // After a kill the next opening takes the marks (noteCutParts, use-journal-media-sweep.js) and the week's sweep the
  // picture.
  function letPartsGo() {
    var eid = entryIdRef.current;
    var now = (!mountedRef.current && (JournalStore.get(eid) || {}).blocks) || blocksRef.current || [];
    var gone = _partsNotIn(now, cutPartsRef.current);
    cutPartsRef.current = [];
    noteCutParts(eid, []);
    if (!eid) return;
    gone.forEach(function(p) {
      JournalStore.purgeBlockMarks(eid, p.id, now);
      // Its photo or recording, unless it is another entry's, or another entry or part shows it too.
      if ((p.type !== 'image' && p.type !== 'audio') || !p.mediaId || p.sourceJournalId) return;
      if (now.some(function(b) { return b.mediaId === p.mediaId; })) return;
      try {
        // Another tab may have put it in an entry of its own, or still show this one (dropMedia).
        if (!JournalStore.isMediaReferencedElsewhere(p.mediaId, eid)) dropMedia(p.mediaId, true, eid).catch(function() { /* the week's sweep has it */ });
      } catch (_e) { /* best-effort */ }
    });
  }

  // ─── Block mutations ────────────────────────────────────────
  function patchBlock(idx, patch) {
    setBlocks(function(arr) {
      var next = arr.slice();
      next[idx] = Object.assign({}, next[idx], patch);
      return next;
    });
    scheduleSave();
  }
  function deleteBlock(idx) {
    // A deleted part has an Undo toast: 6 s, 20 for a key or TalkBack. Its photo or recording goes only after that, and
    // only if the parts of then don't show it.
    var removedSnap = null;
    var stays = offerMs(6000);       // asked here: in the timer below the press is over, and a key or TalkBack would get a finger's 6 s
    var before = historyRef.current.now;
    setBlocks(function(arr) {
      var next = arr.slice();
      removedSnap = next.splice(idx, 1)[0] || null;
      return next.length === 0 ? JournalHelpers.defaultBlocks() : next;
    });
    setConfirmDelIdx(null);
    setConfirmAudioDelete(null);
    // The caret's part moves up with the rest, or the next insert lands one too low.
    var caretInfo = activeTextareaRef.current;
    if (caretInfo && caretInfo.idx != null && caretInfo.idx >= idx) {
      activeTextareaRef.current = caretInfo.idx === idx ? null : Object.assign({}, caretInfo, { idx: caretInfo.idx - 1 });
    }
    scheduleSave();
    undoOpenRef.current++;          // W16: closed by the last timer below
    // Macrotask so React has flushed the splice above (the tab-close idiom).
    setTimeout(function() {
      var removed = removedSnap;
      if (!removed) { undoOpenRef.current--; return; }
      var expired = false;          // n4-06: past the window the marks are gone; Undo must not bring back a bare block
      // Puts the part back in its place, instead of the empty paragraph that deleting the LAST part left. Both ways
      // back use it.
      var withRestored = function(arr) {
        if ((arr || []).some(function(b) { return b.id === removed.id; })) return arr;   // the bar's Undo was quicker
        var next = (arr || []).slice();
        if (next.length === 1 && next[0] && next[0].type === 'p' && !((next[0].text || '').trim())) next = [];
        next.splice(Math.min(idx, next.length), 0, removed);
        return next;
      };
      var restore = function() {
        if (expired) return;
        hideToast('vot-toast-undo-journal');
        if (mountedRef.current) {
          var past = historyRef.current.past;
          if (past[past.length - 1] === before) { step(-1); return; }   // nothing written since: the same step the bar's Undo takes back
          var caretNow = activeTextareaRef.current;   // ds5 s20.2: the block comes back above the caret
          if (caretNow && caretNow.idx != null && caretNow.idx >= idx) activeTextareaRef.current = Object.assign({}, caretNow, { idx: caretNow.idx + 1 });
          setBlocks(withRestored); scheduleSave(); return;
        }
        // The toast may be tapped when this editor is gone, its page saved without the part: then the part goes back
        // through the store, into the entry as it is NOW, so nothing written since is lost.
        var eid = entryIdRef.current;
        var cur = eid ? JournalStore.get(eid) : null;
        if (cur) {
          JournalStore.update(eid, { blocks: withRestored(cur.blocks) });
          if (_writing && _writing.eid === eid) _writing.put(withRestored);   // opened again: that page holds its own list
          return;
        }
        // Gone because leaving the page removed it as blank: it comes back with the part, under its own id and date.
        // Deleted in the
        // Journal: nothing to put it into.
        var pr = prunedRef.current;
        if (!eid || !pr || pr.entry.id !== eid) return;
        prunedRef.current = null;
        var back = withRestored(blocksRef.current);
        JournalStore.add(Object.assign({}, pr.entry, {
          title: titleRef.current, blocks: back, mood: moodRef.current, updated: Date.now(),
        }));
        if (pr.newEntry) {           // its New-Entry stats were never recorded: the marker waits again
          try { localStorage.setItem(JRN_NEW_ENTRY_STATS_KEY, eid); } catch (_e) { /* best-effort */ }
          _maybeRecordNewEntryStats(eid, titleRef.current, back);
        }
      };
      var label = removed.type === 'audio' ? 'Voice note deleted.'
        : removed.type === 'image' ? 'Photo deleted.' : 'Deleted.';
      showToast({
        // Its own id: a closed tab's Undo looks the same and must not replace it.
        id: 'vot-toast-undo-journal',
        className: 'vot-toast vot-toast-undo',
        html: label + ' <button type="button" class="vot-undo-btn">Undo</button>',
        durationMs: stays,
      });
      toastPartRef.current = removed.id;
      var el = (typeof document !== 'undefined') && document.getElementById('vot-toast-undo-journal');
      var btn = el && el.querySelector('.vot-undo-btn');
      if (btn) btn.addEventListener('click', restore, { once: true });
      // Its marks go with it, and its photo or recording, once no Undo can bring it back: after this window if the
      // editor has closed, else when the page is left (letPartsGo).
      setTimeout(function() {
        expired = true;
        cutPartsRef.current.push(removed);
        if (!mountedRef.current) letPartsGo();
      }, stays + 500);
      // The window closes; set last, so it runs after the timers above. With none open, an entry removed as blank is
      // gone for good, and its marks go.
      setTimeout(function() {
        expired = true;
        if (btn) btn.removeEventListener('click', restore);
        undoOpenRef.current--;
        var pr = prunedRef.current;
        if (!pr || undoOpenRef.current > 0) return;
        prunedRef.current = null;
        try { JournalStore.purgeOrphanMarks(pr.entry.id); } catch (_e) { /* best-effort */ }
        if (pr.counted && !JournalStore.get(pr.entry.id)) {
          try { JournalStatsStore.recordDeletion(); } catch (_e) { /* stats are best-effort */ }
        }
      }, stays + 500);
    }, 0);
  }
  function insertBlockAt(idx, block) {
    setBlocks(function(arr) {
      var next = arr.slice();
      next.splice(idx + 1, 0, block);
      return next;
    });
    scheduleSave();
  }

  // ─── Block drag-to-reorder mechanics ────────────────────────
  var setBlockRef = function(i) { return function(el) { blockRefs.current[i] = el; }; };

  // How far the others move: the part's height and the space after it. Measured, as parts differ in height.
  function _dragSlotDelta() {
    var rects = dragRectsRef.current;
    var from = dragIdxRef.current;
    var r0 = rects[from];
    if (!r0) return 0;
    if (rects[from + 1]) return rects[from + 1].top - r0.top;
    if (rects[from - 1]) return r0.bottom - rects[from - 1].bottom;
    return r0.h;
  }

  // Moves the parts between the old place and the new one out of the way.
  function _applyBlockShifts(to) {
    var from = dragIdxRef.current;
    var D = _dragSlotDelta();
    blockRefs.current.forEach(function(n, i) {
      if (!n || i === from) return;
      var shift = 0;
      if (from < to && i > from && i <= to) shift = -D;
      else if (from > to && i >= to && i < from) shift = D;
      n.style.transition = 'transform 0.18s cubic-bezier(0.2,0.8,0.3,1)';
      n.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
    });
  }

  // The new place: how many other parts have their middle above the dragged one's, in the container's coordinates, as
  // the page may scroll meanwhile.
  function _updateDragTarget(clientY) {
    var rects = dragRectsRef.current;
    var from = dragIdxRef.current;
    if (from < 0) return;
    var scroller = dragScrollerRef.current;
    var st = scroller ? scroller.scrollTop : 0;
    var r0 = rects[from];
    var cy = (clientY - dragFingerOffYRef.current) + (r0 ? r0.h / 2 : 0) + st;
    var idx = 0;
    for (var i = 0; i < rects.length; i++) {
      if (i === from || !rects[i]) continue;
      if (rects[i].cy < cy) idx++;
    }
    idx = Math.max(0, Math.min(rects.length - 1, idx));
    if (idx !== dragTargetRef.current) {
      dragTargetRef.current = idx;
      _applyBlockShifts(idx);
    }
  }

  // Near the top or bottom of what can be SEEN of the page, a drag scrolls it: faster the nearer the edge and the
  // longer it lasts, up to 48 px a step. Zones from the scroller's own box: the top bar covers the window's edge. A 16
  // ms timer, not rAF, which stops in a hidden page. The place is found anew at each step, as the page moves under a
  // still finger.
  function _updateAutoScroll(clientY) {
    var vh = window.innerHeight || 800;
    var top = 0, bottom = vh;
    var scroller = dragScrollerRef.current;
    if (scroller && scroller.getBoundingClientRect) {
      var r = scroller.getBoundingClientRect();
      // Degenerate rects (jsdom, mid-boot) fall back to the window box.
      if (r.bottom - r.top > 100) { top = Math.max(0, r.top); bottom = Math.min(vh, r.bottom); }
    }
    var zone = Math.min(150, Math.max(60, (bottom - top) * 0.22));
    var dir = clientY < top + zone ? -1 : (clientY > bottom - zone ? 1 : 0);
    if (dir !== dragAutoDirRef.current) dragZoneEnterTsRef.current = Date.now();
    dragAutoDirRef.current = dir;
    dragZoneRef.current = { top: top, bottom: bottom, zone: zone };
    if (dir !== 0 && !dragScrollRafRef.current) {
      var step = function() {
        dragScrollRafRef.current = 0;
        if (dragIdxRef.current < 0 || dragAutoDirRef.current === 0) return;
        if (dragCtl.current && !dragCtl.current.isDragging()) return; // engine ended the drag — never scroll on
        var sc = dragScrollerRef.current;
        if (!sc) return;
        var y = dragLastYRef.current;
        var d = dragAutoDirRef.current;
        var z = dragZoneRef.current;
        var depth = d < 0 ? (z.top + z.zone - y) : (y - (z.bottom - z.zone));
        var norm = Math.max(0, Math.min(1, depth / z.zone));
        var ramp = 1 + Math.min(1.4, (Date.now() - dragZoneEnterTsRef.current) / 900);
        var spd = Math.min(48, (6 + 24 * norm * norm) * ramp);
        sc.scrollTop += d * spd;
        _updateDragTarget(y);
        dragScrollRafRef.current = setTimeout(step, 16);
      };
      dragScrollRafRef.current = setTimeout(step, 16);
    }
  }

  // The drop, at once as the finger lifts: the new order is drawn and saved in one go, while the flying copy glides
  // into place over the part. Parts are keyed by id, so the part's node is the same one afterwards.
  function commitBlockDrop() {
    dragAutoDirRef.current = 0;
    if (dragScrollRafRef.current) { clearTimeout(dragScrollRafRef.current); dragScrollRafRef.current = 0; }
    var from = dragIdxRef.current;
    if (from < 0) return;
    var to = dragTargetRef.current >= 0 ? dragTargetRef.current : from;
    var clone = dragCloneRef.current;
    var rects = dragRectsRef.current;
    var r0 = rects[from];
    blockRefs.current.forEach(function(n) {
      if (n) { n.style.transform = ''; n.style.transition = ''; }
    });
    dragIdxRef.current = -1;
    setDragIdx(-1);
    dragTargetRef.current = -1;
    var grabbedEl = blockRefs.current[from] || null;
    if (grabbedEl) grabbedEl.style.opacity = '0';
    try {
      if (to !== from) {
        var moved = JournalHelpers.moveBlock(blocksRef.current, from, to);
        if (moved !== blocksRef.current) {
          // In the ref at once too: a save in this very tick must have the new order.
          blocksRef.current = moved;
          setBlocks(moved);
          activeTextareaRef.current = null; // caret index is stale after a move
          scheduleSave();
        }
      }
    } catch (err) {
      _jrnDragTrace('reorder commit threw: ' + String(err).slice(0, 120));
    }
    if (clone && r0) {
      var st = dragScrollerRef.current ? dragScrollerRef.current.scrollTop : 0;
      var snapTop = to === from ? r0.top
        : (to > from ? (rects[to] ? rects[to].bottom - r0.h : r0.top)
                     : (rects[to] ? rects[to].top : r0.top));
      clone.style.transition = 'top 0.2s cubic-bezier(0.2,0.8,0.3,1)';
      clone.style.top = (snapTop - st) + 'px';
    }
    dragCloneRef.current = null;
    dragCtl.current.land(clone, grabbedEl, 210);
  }

  if (!dragCtl.current) {
    dragCtl.current = createPressDrag({
      holdMs: 0, // the grip IS the affordance — the grab starts instantly
      trace: _jrnDragTrace,
      onEngage: function(g) {
        var idx = g.idx;
        var container = blocksContainerRef.current;
        var el = blockRefs.current[idx];
        if (!container || !el) return; // nothing to drag — release no-ops (to===from)
        var scroller = container.closest('.screen-scroll') || document.documentElement;
        dragScrollerRef.current = scroller;
        // An open question names its part by place: closed before the places change.
        setConfirmDelIdx(null);
        setConfirmAudioDelete(null);
        var st = scroller.scrollTop;
        dragRectsRef.current = blockRefs.current.map(function(n) {
          if (!n) return null;
          var r = n.getBoundingClientRect();
          return { top: r.top + st, bottom: r.bottom + st, cy: r.top + st + r.height / 2, h: r.height };
        });
        var rect = el.getBoundingClientRect();
        dragFingerOffYRef.current = g.startY - rect.top;
        dragLastYRef.current = g.startY;
        dragIdxRef.current = idx;
        dragTargetRef.current = idx;
        setDragIdx(idx);
        // The copy that follows the finger. cloneNode doesn't take a field's typed words, so they are copied by hand.
        var clone = el.cloneNode(true);
        var srcFields = el.querySelectorAll('textarea, input');
        var dstFields = clone.querySelectorAll('textarea, input');
        for (var i = 0; i < srcFields.length; i++) {
          if (dstFields[i]) dstFields[i].value = srcFields[i].value;
        }
        clone.className = 'jrn-block drag-flying';
        clone.style.cssText = [
          'position:fixed',
          'top:' + rect.top + 'px',
          'left:' + rect.left + 'px',
          'width:' + rect.width + 'px',
          'height:' + rect.height + 'px',
          'z-index:9999',
          'pointer-events:none',
        ].join(';');
        document.body.appendChild(clone);
        dragCloneRef.current = clone;
        pickupBuzz(35);
      },
      onDragMove: function(g, _x, y) {
        dragLastYRef.current = y;
        var c = dragCloneRef.current;
        if (c) c.style.top = (y - dragFingerOffYRef.current) + 'px';
        _updateAutoScroll(y);
        _updateDragTarget(y);
      },
      onCommit: function() { commitBlockDrop(); },
      onAbortDrag: function() {
        dragAutoDirRef.current = 0;
        if (dragScrollRafRef.current) { clearTimeout(dragScrollRafRef.current); dragScrollRafRef.current = 0; }
        if (dragCloneRef.current && dragCloneRef.current.parentNode)
          dragCloneRef.current.parentNode.removeChild(dragCloneRef.current);
        dragCloneRef.current = null;
        blockRefs.current.forEach(function(n) { if (n) { n.style.transform = ''; n.style.transition = ''; } });
        dragIdxRef.current = -1;
        setDragIdx(-1);
        dragTargetRef.current = -1;
      },
    });
  }

  function startBlockDrag(idx, clientX, clientY, pointerId) {
    dragCtl.current.start(idx, clientX, clientY, pointerId, blockRefs.current[idx]);
  }

  // What is put in goes BELOW the paragraph the caret is in and never splits it, and below what was put in there just
  // before, so three photos stand in their order. An empty paragraph stays below it: that is where the writing goes on.
  // If nothing stands below, one empty paragraph is added. Whoever had finished the paragraph goes on in that one;
  // whoever was in the middle stays at that letter.
  // `writing`: he wrote on while a photo was saved, and is left where he is.
  // It changes the live list by an updater, never a copy of this render's blocks: a photo comes back later, and the
  // copy would undo what was typed meanwhile. The updater may run twice, so the caret is read and the id made outside
  // it.
  /** @param {any} block @param {boolean} [writing] */
  function insertBlockBelow(block, writing) {
    var writesHere = block.type === 'p';   // a new paragraph is where the caret goes next
    var tailId = JournalHelpers.blockId();
    setBlocks(function(arr) {
      // Read here: of two photos put in at once, the second must see where the first one went.
      var info = activeTextareaRef.current;
      var put = putBelowRef.current;
      var idx = info && info.idx != null ? info.idx : -1;
      var caret = info ? (info.caret != null ? info.caret : (info.el ? info.el.selectionStart : 0)) : 0;
      var next = arr.slice();
      var focusTarget; // { id, caret } for the post-render focus effect
      if (idx >= 0 && idx < next.length) {
        var here = next[idx], at = idx + 1;
        focusTarget = { id: here.id, caret: caret };
        if (!writesHere && here.type === 'p' && !(here.text || '').trim()) {
          next.splice(idx, 0, block);
          activeTextareaRef.current = Object.assign({}, info, { idx: at });
        } else {
          if (put.anchor !== here.id) put = { anchor: here.id, ids: [] };
          while (at < next.length && put.ids.indexOf(next[at].id) >= 0) at++;
          next.splice(at, 0, block);
          putBelowRef.current = { anchor: here.id, ids: put.ids.concat(block.id) };
          var below = next[at + 1];
          if (!writesHere && !below) { below = { id: tailId, type: 'p', text: '' }; next.push(below); }
          if (writesHere) focusTarget = { id: block.id, caret: 0 };
          else if (caret >= JournalHelpers.fieldText(here).length && below.type === 'p' && !(below.text || '').trim()) focusTarget = { id: below.id, caret: 0 };
        }
      } else {
        // No caret: it goes to the end, with exactly ONE empty paragraph after it.
        var last = next[next.length - 1];
        if (last && last.type === 'p' && !(last.text || '').trim()) {
          if (!writesHere) next.splice(next.length - 1, 0, block); // insert before the blank p
          focusTarget = { id: last.id, caret: 0 };
        } else if (writesHere) {
          next.push(block);
          focusTarget = { id: block.id, caret: 0 };
        } else {
          next.push(block);
          next.push({ id: tailId, type: 'p', text: '' });
          focusTarget = { id: tailId, caret: 0 };
        }
      }
      // Read by the post-render focus effect, which runs after this updater.
      if (!writing) pendingFocusRef.current = focusTarget;
      return next;
    });
    scheduleSave();
  }

  // A new entry opens ready to write, the caret in its first empty paragraph. One gone on with from a page ("Write in
  // your journal" again the same day): after its last words.
  useEffect(function() {
    var last = window.navHandoff && window.navHandoff.take('journalWriteOn') === entryId && blocksRef.current.filter(function(b) { return b.type === 'p' || b.type === 'h2'; }).pop();
    if (last) { pendingFocusRef.current = { id: last.id, caret: (last.text || '').length }; return; }
    var first = blocksRef.current.find(function(b) { return b.type === 'p'; });
    if (window.navHandoff && window.navHandoff.peek('journalNewEntry') === entryId && first && !_holdsHisOwn(blocksRef.current, begunWithRef.current)) {
      pendingFocusRef.current = { id: first.id, caret: 0 };
    }
  }, [entryId]);

  // The keyboard comes up over the line just tapped: Safari brings a line up from behind the keyboard, not from under
  // the bar on top of it. Only as it comes: later the page is the reader's to scroll.
  useEffect(function() {
    var vv = window.visualViewport, tall = vv ? vv.height : 0, until = 0;
    if (!vv) return undefined;
    /** @param {any} e */
    function show(e) {
      var t = /** @type {any} */ (document.activeElement);
      if (e.type === 'resize') { if (vv.height < tall - 1) until = Date.now() + 1500; tall = vv.height; }
      if (Date.now() < until && t && t.tagName === 'TEXTAREA' && t.closest('.jrn-grow')) _showCaret(t, t.selectionEnd);
    }
    vv.addEventListener('resize', show);
    vv.addEventListener('scroll', show);
    return function() { vv.removeEventListener('resize', show); vv.removeEventListener('scroll', show); };
  }, []);

  // After a render: focus and caret where the insert left them.
  useEffect(function() {
    var pf = pendingFocusRef.current;
    if (!pf) return;
    pendingFocusRef.current = null;
    var box = blocksContainerRef.current;
    var part = box && (pf.id === 'title' ? box.parentNode.querySelector('.jrn-grow-title') : box.querySelector('[data-block-id="' + pf.id + '"]'));
    if (pf.look) { if (part && part.scrollIntoView) part.scrollIntoView({ block: 'nearest' }); return; }
    var el = part && part.querySelector('textarea');
    if (el) _putCaret(el, pf.caret || 0, pf.end);
  });

  // ─── Insert sheet ───────────────────────────────────────────
  function openInsertSheet() {
    setShowInsert(true);
  }
  function handleBlockInsert(block) {
    insertBlockBelow(block);
  }
  // An app update waits for a photo: once the page has gone, the picker hands it to nobody. From the tap on Photo until
  // the last one is in the entry, or the picker has closed without one: Chrome says so since 113; before, a touch of
  // the page does, but not at once, as he also touches it while the picker is slow to come.
  var photoHoldRef = useRef(/** @type {(() => void) | null} */ (null));
  function letUpdateGo() {
    if (photosInFlightRef.current || !photoHoldRef.current) return;
    photoHoldRef.current();
    photoHoldRef.current = null;
  }
  function askTouch() { window.addEventListener('pointerdown', touched, { capture: true, once: true }); }
  function touched() { setTimeout(function() { if (document.hasFocus()) letUpdateGo(); else askTouch(); }, 10000); }
  function handleInsertImage() {
    var input = fileInputRef.current;
    if (!input) return;
    if (!photoHoldRef.current) photoHoldRef.current = holdUpdateReload('photo');
    input.oncancel = letUpdateGo;
    askTouch();
    input.click();
  }
  function handleInsertAudio() {
    setShowRec(true);
  }

  // He left while the photo was still being saved: it goes into the stored entry as it is NOW, above an empty last
  // paragraph. A photo no entry names is cleared away at the next start. The entry deleted meanwhile: nothing to do.
  function addPhotoAfterExit(mid) {
    var eid = entryIdRef.current;
    var cur = eid ? JournalStore.get(eid) : null;
    if (!cur) return;
    var next = Array.isArray(cur.blocks) ? cur.blocks.slice() : [];
    var block = JournalHelpers.newBlock('image', { mediaId: mid, caption: '' });
    var last = next[next.length - 1];
    if (last && last.type === 'p' && !(last.text || '').trim()) next.splice(next.length - 1, 0, block);
    else next.push(block);
    JournalStore.update(eid, { blocks: next });
    _maybeRecordNewEntryStats(eid, cur.title, next);   // a new entry whose first content is this photo counts now
    if (JournalStore.linkMediaWhenSaved) JournalStore.linkMediaWhenSaved([mid]).then(copyBehind);
  }

  // The photo failed after he left, and the entry kept for it is still blank: it goes now.
  function dropIfLeftBlank() {
    var eid = entryIdRef.current;
    var cur = eid ? JournalStore.get(eid) : null;
    if (!cur || (cur.title || '').trim() || _holdsHisOwn(cur.blocks, begunWithRef.current)) return;
    var newEntry = false;
    try { newEntry = localStorage.getItem(JRN_NEW_ENTRY_STATS_KEY) === eid; } catch (_e) { /* best-effort */ }
    JournalStore.remove(eid, { skipStats: !(countedRef.current && !newEntry) });
    try { if (newEntry) localStorage.removeItem(JRN_NEW_ENTRY_STATS_KEY); } catch (_e) { /* best-effort */ }
    clearJournalDraft(eid);
  }

  // One after another: they keep their order, and one big picture at a time is in memory.
  function onFileChosen(e) {
    var files = Array.from(e.target.files || []);
    e.target.value = '';  // reset so same file can be re-picked later
    photosInFlightRef.current += files.length;
    var nextPhoto = function() { var file = files.shift(); if (file) addPhoto(file).then(nextPhoto); else setTimeout(letUpdateGo, 500); };   // the last one's save has begun by then, and the reload waits for that
    nextPhoto();
  }

  /** @param {any} file @returns {Promise<void>} never rejects */
  function addPhoto(file) {
    var landed = false, field = /** @type {any} */ (document.activeElement), words = field && field.value;
    var writing = function() { var on = /** @type {any} */ (document.activeElement); return !!on && on.tagName === 'TEXTAREA' && (on !== field || on.value !== words); };
    var settle = function() { if (!landed) { landed = true; photosInFlightRef.current -= 1; } };
    return JournalMediaStore.compressImage(file, { maxDim: 1600, quality: 0.8 }).then(function(out) {
      return JournalMediaStore.put({
        type: 'image',
        blob: out.blob,
        mime: 'image/jpeg',
        width: out.width,
        height: out.height,
        unlinked: true   // marked until its entry is on disk, so no tab's sweep can take it first
      });
    }).then(function(mid) {
      settle();
      pendingLinkRef.current.add(mid);
      if (!mountedRef.current) { addPhotoAfterExit(mid); return; }
      immediateSaveRef.current = true;  // persist the new image block at once (skip the 1.2s debounce)
      var photo = JournalHelpers.newBlock('image', { mediaId: mid, caption: '' });
      latePhotoRef.current = photo.id;
      insertBlockBelow(photo, writing());
    }).catch(function(err) {
      settle();
      if (!mountedRef.current && !photosInFlightRef.current) dropIfLeftBlank();
      // Only a write refused is StorageHealth's business, not a picture that can't be read: it would say "storage may be
      // full". (AbortError: a full iPhone gives no reason.)
      if ((isQuotaError(err) || (err && err.name === 'AbortError')) && typeof StorageHealth !== 'undefined') StorageHealth.onWriteFailure(err);
      // showToast needs an id, or it shows nothing.
      showToast({ id: 'vot-toast-journal-image-save', className: 'vot-toast', text: 'Couldn’t save that photo. Try again.', ariaLive: 'assertive' });
    });
  }

  // A reload or a kill during a recording leaves what there is of it, marked with this entry (utils/memo-draft.js). It
  // is offered here; the Journal lists it too.
  var _kept = useState(/** @type {any[]} */ ([]));
  var keptMemos = _kept[0]; var setKeptMemos = _kept[1];
  useEffect(function() {
    var gone = false;
    if (!entryId || typeof JournalMediaStore === 'undefined' || !JournalMediaStore.unclaimed) return undefined;
    var look = function() {
      JournalMediaStore.unclaimed(typeof JournalStore.collectAllMediaIds === 'function' ? JournalStore.collectAllMediaIds() : []).then(function(rows) {
        return notInHand((rows || []).filter(function(r) { return r.type === 'audio' && r.draftFor === entryId; }));
      }).then(function(rows) {
        if (!gone) setKeptMemos(rows);
      }).catch(function() { /* a failed read offers nothing; the Hub still lists it */ });
    };
    look();
    window.addEventListener(MEMOS_RECOVERED_EVENT, look);   // a take there was no room for, saved now
    return function() { gone = true; window.removeEventListener(MEMOS_RECOVERED_EVENT, look); };
  }, [entryId, setKeptMemos]);
  // Not one the entry already holds: a draft taken back can have it before the save that would take its mark off, and
  // Discard would then delete what that part plays.
  var keptOffer = keptMemos.filter(function(r) {
    return !blocks.some(function(b) { return b && b.mediaId === r.id; });
  });
  // Asked again at the tap: another window may have deleted it or put it in an entry.
  function dropKept(rec) { setKeptMemos(function(list) { return list.filter(function(r) { return r.id !== rec.id; }); }); }
  function addKeptMemo(rec) {
    dropKept(rec);
    takeUp(rec.id).then(function(mine) { return mine && JournalMediaStore.get(rec.id); }).then(function(is) {
      if (is && mountedRef.current) onRecordingSaved({ mediaId: rec.id, duration: is.duration || 0, samples: null });
      else letTakeGo(rec.id);
    }).catch(function() { letTakeGo(rec.id); /* not read: it stays kept, and is offered again */ });
  }
  function discardKeptMemo(rec) {
    dropKept(rec);
    dropMedia(rec.id).catch(function() { /* the disk did not say: nothing is deleted, and it is offered again */ });
  }

  // ─── Recording sheet save ───────────────────────────────────
  function onRecordingSaved(info) {
    setShowRec(false);
    if (!info || !info.mediaId) return;
    pendingLinkRef.current.add(info.mediaId);   // its marker clears once this entry is on disk
    immediateSaveRef.current = true;  // persist the new audio block at once (skip the 1.2s debounce)
    insertBlockBelow(JournalHelpers.newBlock('audio', { mediaId: info.mediaId, duration: info.duration, caption: '', samples: info.samples || null }));
  }

  // ─── Caret tracking ─────────────────────────────────────────
  function trackCaret(idx, el) {
    if (!el) return;
    activeTextareaRef.current = { idx: idx, el: el, caret: el.selectionStart };
    // A tap on the row can end the selection before its click comes: the row stays meanwhile.
    if (fmtPressRef.current) return;
    var s = el.selectionStart, e = el.selectionEnd;
    setFmtSel(function(prev) {
      if (!(e > s)) return null;
      return prev && prev.idx === idx && prev.start === s && prev.end === e ? prev : { idx: idx, start: s, end: e };
    });
  }
  // An iPhone tells of chosen words, and of a handle drawn on, by `selectionchange` alone and at the field itself, where
  // React's onSelect does not hear it.
  useEffect(function() {
    function chosen() {
      var at = activeTextareaRef.current;
      if (at && at.el && at.el === document.activeElement) trackCaret(at.idx, at.el);
    }
    document.addEventListener('selectionchange', chosen);
    return function() { document.removeEventListener('selectionchange', chosen); };
  }, []);
  function blurText(idx, e) {
    trackCaret(idx, e.target);
    // Focus moving onto the B / I row keeps it; anywhere else ends it.
    var to = e.relatedTarget;
    if (!fmtPressRef.current && !(to && to.closest && to.closest('.jrn-fmt-row'))) { setFmtSel(null); setWriting(''); }
    commitSave();
  }

  // B and I: puts the viewer's own signs (jrnRenderInline) round the selection, or takes them off. The words stay
  // selected, so the other one can follow.
  function applyFormat(kind) {
    var sel = fmtSel;
    var cur = sel && blocks[sel.idx];
    if (!cur) return;
    var out = JournalHelpers.formatSelection(JournalHelpers.fieldText(cur), sel.start, sel.end, kind);
    if (!out) return;
    patchBlock(sel.idx, { text: out.text });
    pendingFocusRef.current = { id: cur.id, caret: out.start, end: out.end };
    setFmtSel({ idx: sel.idx, start: out.start, end: out.end });
  }
  // In the bottom bar's place, above the keyboard: under a long paragraph it would be far below the words.
  function formatBar() {
    // The press must not take the focus, and the selection, from the field.
    var keep = function(e) { e.preventDefault(); };
    var press = function() { fmtPressRef.current = true; };
    var lift = function() { setTimeout(function() { fmtPressRef.current = false; }, 0); };
    return (
      <div className="jrn-ebar jrn-fmt-row" role="toolbar" aria-label="Mark the selected words"
        onMouseDown={keep} onPointerDown={press} onPointerUp={lift} onPointerCancel={lift}>
        <button type="button" className="jrn-fmt-btn jrn-fmt-bold" onClick={function() { applyFormat('bold'); }} aria-label="Bold" title="Bold">B</button>
        <button type="button" className="jrn-fmt-btn jrn-fmt-italic" onClick={function() { applyFormat('italic'); }} aria-label="Italic" title="Italic">I</button>
      </div>
    );
  }
  function focusTextarea(idx, el) {
    activeTextareaRef.current = { idx: idx, el: el, caret: el ? el.selectionStart : 0 };
    setWriting(blocks[idx].id);
  }

  // Backspace before the first letter: an empty paragraph goes, one with words joins the text above. Not one that
  // carries marks: they are keyed to it.
  function joinBack(idx) {
    var arr = blocksRef.current;
    var cur = arr[idx], above = arr[idx - 1];
    if (!cur || !above) return false;
    var words = JournalHelpers.fieldText(cur);
    var aboveIsText = above.type === 'p' || above.type === 'h2';
    if (!aboveIsText && (words || idx === arr.length - 1)) return false;   // below a photo there is always a line to write on
    var eid = entryIdRef.current;
    if (eid && JournalStore.associatedDataSummary(eid, cur.id)) return false;
    var next = arr.slice();
    next.splice(idx, 1);
    if (aboveIsText) {
      var aboveWords = JournalHelpers.fieldText(above);
      next[idx - 1] = Object.assign({}, above, { text: aboveWords + words });
      pendingFocusRef.current = { id: above.id, caret: aboveWords.length };
      activeTextareaRef.current = null;
    }
    blocksRef.current = next;
    setBlocks(next);
    setFmtSel(null);
    scheduleSave();
    return true;
  }
  function textKeyDown(idx, e) {
    var el = e.target;
    if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0 && joinBack(idx)) e.preventDefault();
  }
  // A heading is one line: Enter in it starts the paragraph under it, and so does a pasted line break.
  function changeText(idx, b, value) {
    var cut = b.type === 'h2' ? value.indexOf('\n') : -1;
    if (cut < 0) { patchBlock(idx, { text: value }); return; }
    var para = JournalHelpers.newBlock('p', { text: value.slice(cut + 1) });
    pendingFocusRef.current = { id: para.id, caret: 0 };
    setBlocks(function(arr) {
      var next = arr.slice();
      next[idx] = Object.assign({}, next[idx], { text: value.slice(0, cut) });
      next.splice(idx + 1, 0, para);
      return next;
    });
    scheduleSave();
  }
  // The space between two photos or cards, or above one that opens the page: a tap or Enter makes a line to write on.
  function gapUI(idx) {
    var above = blocks[idx - 1];
    if (arranging || (above && (above.type === 'p' || above.type === 'h2' || above.type === 'quote'))) return null;
    return <button type="button" className="jrn-gap" aria-label="Write here" onClick={function() {
      var para = JournalHelpers.newBlock('p');
      pendingFocusRef.current = { id: para.id, caret: 0 };
      insertBlockAt(idx - 1, para);
    }} />;
  }
  // The title wraps but holds no line break: Enter goes on to the words.
  function changeTitle(value) {
    if (value.indexOf('\n') < 0) { setTitle(value); scheduleSave(); return; }
    if (value.replace(/\n/g, '') === title) { focusFirstText(); return; }
    setTitle(value.replace(/\s*\n\s*/g, ' ')); scheduleSave();
  }
  function focusFirstText() {
    var ta = blocksContainerRef.current && blocksContainerRef.current.querySelector('.jrn-block textarea');
    if (ta) { ta.focus(); ta.setSelectionRange(0, 0); }
  }

  // The × of a part, and its question above the part (order: -1 in .jrn-block-confirm). A voice note has its own. A
  // part with marks says that they go with it.
  function blockDeleteQuestion(idx) {
    var b = blocks[idx];
    var eid = entryIdRef.current;
    var said = null;
    try {
      if (b && b.id && eid) said = JournalStore.associatedDataSummary(eid, b.id);
    } catch (_e) { /* the plain question still asks */ }
    return said ? 'Delete this and its ' + said + '?' : 'Delete this?';
  }
  function blockDeleteUI(idx) {
    if (confirmDelIdx === idx) {
      return (
        <ConfirmStrip
          className="jrn-block-confirm"
          question={blockDeleteQuestion(idx)}
          onCancel={() => setConfirmDelIdx(null)}
          onConfirm={() => deleteBlock(idx)}
        />
      );
    }
    return (
      <button
        className="jrn-block-del-btn"
        onClick={function(e) { e.stopPropagation(); setConfirmDelIdx(idx); }}
        title="Delete this part"
        aria-label="Delete this part"
      >
        <IconFrame w="2" cap>
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </IconFrame>
      </button>
    );
  }

  // The handle of a part, when there are at least two; on the other side from the ×.
  function moveBlockByKey(idx, delta) {
    if (dragIdxRef.current >= 0) return; // a pointer drag owns the order until it lands
    var to = idx + delta;
    var moved = JournalHelpers.moveBlock(blocksRef.current, idx, to);
    if (moved === blocksRef.current) return; // already at the top or bottom
    blocksRef.current = moved;               // same synchronous commit as a drag release
    setBlocks(moved);
    activeTextareaRef.current = null;        // caret index is stale after a move
    setFmtSel(null);
    gripFocusRef.current = to;
    scheduleSave();
  }

  function blockDragUI(idx) {
    if (!arranging || blocks.length < 2) return null;
    return (
      <button
        className="jrn-block-drag-btn"
        onPointerDown={function(e) {
          e.stopPropagation();
          if (e.isPrimary === false) return; // a second finger never owns a gesture
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          startBlockDrag(idx, e.clientX, e.clientY, e.pointerId);
        }}
        onDragStart={function(e) { e.preventDefault(); }}
        onClick={function(e) { e.stopPropagation(); e.preventDefault(); }}
        onKeyDown={function(e) {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault(); e.stopPropagation();
          moveBlockByKey(idx, e.key === 'ArrowUp' ? -1 : 1);
        }}
        title="Drag to reorder"
        aria-label="Drag to reorder"
        aria-keyshortcuts="ArrowUp ArrowDown"
      >
        <IconFrame solid stroke="none">
          <circle cx="9" cy="6" r="1.7" /><circle cx="15" cy="6" r="1.7" />
          <circle cx="9" cy="12" r="1.7" /><circle cx="15" cy="12" r="1.7" />
          <circle cx="9" cy="18" r="1.7" /><circle cx="15" cy="18" r="1.7" />
        </IconFrame>
      </button>
    );
  }

  // ─── Block render — editable variants ───────────────────────
  function renderEditableBlock(b, idx) {
    // Text has no controls while it is written: it looks as it does when read, and goes by its own Backspace. A photo,
    // a voice note or a card keeps its ×. Arranging shows every × and handle.
    var isText = b.type === 'p' || b.type === 'h2' || b.type === 'quote';
    var textDeleteUI = arranging && (blocks.length > 1 || b.text || b.cite) ? blockDeleteUI(idx) : null;
    var text = isText ? JournalHelpers.fieldText(b) : '';
    var drawn = b.id !== writing && text.search(JRN_MARKS) >= 0;
    var common = {
      key: b.id,
      className: 'jrn-block jrn-block-edit' + (isText ? ' is-text' : '') + (idx === dragIdx ? ' dragging' : ''),
      'data-block-id': b.id,
      ref: setBlockRef(idx)
    };
    if (b.type === 'p' || b.type === 'h2') {
      // The field grows with its text by CSS alone (.jrn-grow): a hidden copy of the words in the same grid cell gives
      // the height. Setting the height from here would make the page short for a moment and lose its place on Android.
      // Each is named by its place ("Paragraph 3", "Heading 1") for a screen reader.
      var sameKind = 0;
      for (var k = 0; k <= idx; k++) if (blocks[k] && blocks[k].type === b.type) sameKind++;
      var invites = idx === 0 || (idx === 1 && begunWithRef.current.has(blocks[0].id)) ? 'Start writing…' : b.type === 'h2' ? 'Heading' : 'Keep writing…';
      return (
        <div {...common}>
          <div className={'jrn-grow ' + (b.type === 'h2' ? 'jrn-grow-h2' : 'jrn-grow-p') + (drawn ? ' is-drawn' : '')} data-rep={text || invites}>
            {drawn ? <DrawnWords text={text} /> : null}
            <textarea
              className={'jrn-block-textarea' + (b.type === 'h2' ? ' h2' : '')}
              rows={1}
              value={text}
              placeholder={invites}
              readOnly={arranging}
              aria-label={(b.type === 'h2' ? 'Heading ' : 'Paragraph ') + sameKind}
              onChange={function(e) { changeText(idx, b, e.target.value); trackCaret(idx, e.target); }}
              onKeyDown={function(e) { textKeyDown(idx, e); }}
              onFocus={function(e) { focusTextarea(idx, e.target); }}
              onKeyUp={function(e) { trackCaret(idx, e.target); }}
              onClick={function(e) { trackCaret(idx, e.target); }}
              onBlur={function(e) { blurText(idx, e); }}
            />
          </div>
          {textDeleteUI}
          {blockDragUI(idx)}
        </div>
      );
    }
    if (b.type === 'quote') {
      return (
        <div {...common}>
          <div className="jrn-block-quote">
            <div className={'jrn-grow jrn-grow-quote' + (drawn ? ' is-drawn' : '')} data-rep={text}>
              {drawn ? <DrawnWords text={text} /> : null}
              <textarea
                rows={1}
                value={text}
                placeholder="Quoted text…"
                readOnly={arranging}
                aria-label="Quoted text"
                onChange={function(e) { patchBlock(idx, { text: e.target.value }); trackCaret(idx, e.target); }}
                onFocus={function(e) { focusTextarea(idx, e.target); }}
                onKeyUp={function(e) { trackCaret(idx, e.target); }}
                onClick={function(e) { trackCaret(idx, e.target); }}
                onBlur={function(e) { blurText(idx, e); }}
              />
            </div>
            <input
              type="text"
              className="jrn-block-quote-cite"
              readOnly={arranging}
              value={b.cite || ''}
              placeholder="Citation (optional)"
              aria-label="Quote citation"
              onChange={function(e) { patchBlock(idx, { cite: e.target.value }); }}
              onBlur={function() { commitSave(); }}
            />
          </div>
          {textDeleteUI}
          {blockDragUI(idx)}
        </div>
      );
    }
    if (b.type === 'divider') {
      return (
        <div {...common}>
          {gapUI(idx)}
          <div className="jrn-divider" role="separator">❖  ❖  ❖</div>
          {blockDeleteUI(idx)}
          {blockDragUI(idx)}
        </div>
      );
    }
    if (b.type === 'image') {
      return (
        <div {...common}>
          {gapUI(idx)}
          <div className="jrn-embed-image">
            {/* Linked-from-journal embed surfaces the source attribution */}
            {b.sourceJournalId && b.sourceJournalTitle && <div className="jrn-source">{'From ' + b.sourceJournalTitle}</div>}
            <JournalImageBlock mediaId={b.mediaId} />
            <input
              type="text"
              className="jrn-img-caption"
              placeholder="Caption (optional)"
              aria-label="Photo caption"
              value={b.caption || ''}
              onChange={function(e) { patchBlock(idx, { caption: e.target.value }); }}
              onBlur={function() { commitSave(); }}
            />
          </div>
          {blockDeleteUI(idx)}
          {blockDragUI(idx)}
        </div>
      );
    }
    if (b.type === 'audio') {
      var confirming = confirmAudioDelete === idx;
      return (
        <div {...common}>
          {gapUI(idx)}
          {b.sourceJournalId && b.sourceJournalTitle && <div className="jrn-source">{'From ' + b.sourceJournalTitle}</div>}
          <JournalAudioBlock
            mediaId={b.mediaId} duration={b.duration} caption={b.caption} samples={b.samples}
            editable={true}
            onRequestDelete={function() { setConfirmAudioDelete(idx); }}
            onCancelDelete={function() { setConfirmAudioDelete(null); }}
            onConfirmDelete={function() { setConfirmAudioDelete(null); deleteBlock(idx); }}
            confirming={confirming}
          />
          {/* id-datasafe 126: a memo takes a caption as a photo does (it names the memo's row). */}
          <input
            type="text"
            className="jrn-img-caption jrn-aud-caption-input"
            placeholder="Caption (optional)"
            aria-label="Voice note caption"
            value={b.caption || ''}
            onChange={function(e) { patchBlock(idx, { caption: e.target.value }); }}
            onBlur={function() { commitSave(); }}
          />
          {blockDragUI(idx)}
        </div>
      );
    }
    // Every other kind is drawn as the viewer draws it (JournalBlockView), with the same × and handle.
    return (
      <div {...common}>
        {gapUI(idx)}
        <WrittenCard block={b} still={arranging} />
        {blockDeleteUI(idx)}
        {blockDragUI(idx)}
      </div>
    );
  }

  // ─── A tap on the blank paper → the words nearest to it ─────
  function focusNearest(e) {
    // The paper only: a part takes its own taps. Words still selected with the mouse, let go over the paper, stay
    // selected.
    var on = /** @type {any} */ (document.activeElement), parts = blocksContainerRef.current;
    if (arranging || !parts || !e.target.matches('.jrn-editor, .jrn-blocks, .jrn-block.is-text') || (on && on.selectionStart !== on.selectionEnd)) return;
    var last = blocks[blocks.length - 1], near = /** @type {any} */ (null), far = Infinity;
    if (last && (/^(p|h2|quote)$/.test(last.type) || e.clientY <= parts.lastElementChild.getBoundingClientRect().bottom)) {
      parts.querySelectorAll('.jrn-grow > textarea').forEach(function(ta) {
        var box = ta.getBoundingClientRect(), over = box.top - e.clientY, under = e.clientY - box.bottom;
        if (Math.max(over, under) <= far) { far = Math.max(over, under); near = { field: ta, at: over > under ? 0 : ta.value.length }; }
      });
    }
    if (near) { _putCaret(near.field, near.at); return; }
    // Nothing to write on there (no words yet, or a photo or card stands last): a new paragraph under it.
    var newId = JournalHelpers.blockId();
    pendingFocusRef.current = { id: newId, caret: 0 };
    setBlocks(function(arr) { return arr.concat([{ id: newId, type: 'p', text: '' }]); });
    scheduleSave();
  }

  // Without the nodes of deleted parts, which the next drag would measure.
  blockRefs.current.length = blocks.length;

  // A press leaves the caret and the keyboard where they are, also with no step left: a `disabled` button hears no
  // press, and the tap would put the keyboard away.
  function stepButton(label, icon, on, dir) {
    return <button type="button" className="bar-action" aria-disabled={steps.indexOf(on) < 0} title={label} aria-label={label}
      onMouseDown={function(e) { e.preventDefault(); }} onClick={function() { step(dir); }}><UiIcon name={icon} /></button>;
  }

  // The bar: Done, the Saved chip, and the entry's own menu once it is stored.
  var storedEntry = entryId ? JournalStore.get(entryId) : null;
  useJournalStudies([{ blocks: blocks }]);
  var written = !!title || (begunWithRef.current.size ? _holdsHisOwn(blocks, begunWithRef.current)
    : blocks.length > 1 || !!(blocks[0] && (blocks[0].text || blocks[0].type !== 'p')));   // a blank page has nothing to call saved
  var utility = {
    title: '',
    lead: <>
      <BarTextAction label="Done" onClick={function() { if (arranging) { setArranging(false); return; } commitSave(); onBack && onBack(); }} />
      {steps ? <span className="jrn-steps">{stepButton('Undo', 'undo', 'u', -1)}{stepButton('Redo', 'redo', 'r', 1)}</span> : null}
    </>,
    actions: [written || savedLabel !== 'Saved' ? <span key="saved" className="jrn-saved-ind">{savedLabel}</span> : null, <span key="saved-said" className="sr-only" role="status">{savedSaid}</span>],
    menu: storedEntry ? <BarMenu label="Entry options" expanded={showEntryMenu} onClick={function() { setShowEntryMenu(true); }} /> : null
  };

  return (
    <ScreenLayout hideTabsBtn utility={utility}>
      <div className="jrn-editor" onKeyDown={stepKeys} onClick={focusNearest}>
        <input ref={fileInputRef} type="file" accept="image/*" multiple style={{ display: 'none' }} onChange={onFileChosen} />
        <div className="jrn-editor-meta">
          {/* The heading for a screen reader; the eye has the title field. */}
          <h1 className="sr-only">Journal entry</h1>
          <div className="jrn-grow jrn-grow-title" data-rep={title || 'Title (optional)'}>
            <textarea
              className="jrn-editor-title"
              rows={1}
              value={title}
              placeholder="Title (optional)"
              aria-label="Entry title"
              enterKeyHint="next"
              onChange={function(e) { changeTitle(e.target.value); }}
              onBlur={function() { commitSave(); }}
            />
          </div>
          {initial && initial.created ? (
            <EntryDate key={entryId} at={(storedEntry || initial).created} onPick={function(ts) { JournalStore.update(entryId, { created: ts }, { keepDate: true }); }}><UiIcon name="down" size="sm" /></EntryDate>
          ) : null}
        </div>
        {keptOffer.length ? (
          <div className="jrn-unclaimed jrn-kept-memo">
            {keptOffer.map(function(rec) {
              var len = JournalHelpers.formatDuration(rec.duration || 0);
              return <KeptTake key={rec.id} words={'The voice note you were recording is still here' + (len ? ' (' + len + ').' : '.')}
                add="Add it" onAdd={function() { addKeptMemo(rec); }} onDelete={function() { discardKeptMemo(rec); }} />;
            })}
          </div>
        ) : null}
        <div ref={blocksContainerRef} className={'jrn-blocks jrn-body-surface' + (arranging ? ' is-arranging' : '')}>
          {blocks.map(function(b, idx) { return renderEditableBlock(b, idx); })}
        </div>
      </div>
      {/* Insert and the three quick picks */}
      {showRec ? null : arranging ? (
        <div className="jrn-ebar">
          <span className="jrn-ebar-say">{blocks.length > 1 ? 'Drag a part by its handle to move it.' : 'Tap × to delete a part.'}</span>
          <button type="button" className="ui-btn is-primary is-small" onClick={function() { setArranging(false); }}>Done</button>
        </div>
      ) : fmtSel ? formatBar() : (
        <div className="jrn-ebar" role="toolbar" aria-label="Add to the entry"
          onMouseDown={function(e) { if (e.target === e.currentTarget) e.preventDefault(); }}>
          {/* pressed beside the buttons, it leaves the caret where it is */}
          <button type="button" className="ui-btn is-primary is-small jrn-ebar-insert" onClick={openInsertSheet}><UiIcon name="plus" size="sm" />Insert</button>
          <button type="button" className="ui-btn is-small" onClick={handleInsertImage}><UiIcon name="img" size="sm" />Photo</button>
          <button type="button" className="ui-btn is-small jrn-ebar-voice" onClick={handleInsertAudio}><UiIcon name="mic" size="sm" />Voice</button>
          {/* an icon with its name, so four fit at 360 px (also in Insert) */}
          <button type="button" className="ui-btn is-small jrn-ebar-excerpt" aria-label="Verse or passage" title="Verse or passage" onClick={function() { openJournalLinkPicker('excerpt', handleBlockInsert); }}><UiIcon name="quote" size="sm" /></button>
        </div>
      )}
      {showEntryMenu && storedEntry && (
        <ActionSheet open onClose={function() { setShowEntryMenu(false); }} title={JournalHelpers.entryDisplayTitle({ title: title, blocks: blocks }) || 'Untitled'} className="ui-row-sheet"
          actions={[{ id: 'pin', icon: 'pin', label: storedEntry.pinned ? 'Unpin' : 'Pin to the top',
            onSelect: function() { setShowEntryMenu(false); JournalStore.togglePin(entryId); } }]
            .concat(written && !arranging ? [{ id: 'arrange', icon: 'grip', label: 'Move or delete parts',
              onSelect: function() { setShowEntryMenu(false); setFmtSel(null); setArranging(true); } }] : [])} />
      )}
      {showInsert && (
        <JournalInsertSheet
          excludeJournalId={entryId}
          onClose={function() { setShowInsert(false); }}
          onInsertBlock={function(b) { handleBlockInsert(b); setShowInsert(false); }}
          onInsertImage={handleInsertImage}
          onRecordAudio={handleInsertAudio}
        />
      )}
      {showRec && (
        <JournalRecordingSheet
          draftFor={entryId}
          onSave={onRecordingSaved}
          onClose={function() { setShowRec(false); }}
          returnFocus={function() { return /** @type {HTMLElement | null} */ (document.querySelector('.jrn-ebar-voice')); }}
        />
      )}
    </ScreenLayout>
  );
}
