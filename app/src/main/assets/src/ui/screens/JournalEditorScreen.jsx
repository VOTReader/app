/* ═══════════════════════════════════════════════════════════════════════
   JournalEditorScreen — Cluster B (esbuild bundle-b.js)
   ═══════════════════════════════════════════════════════════════════════ */

/* JRNL-1 — a synchronous localStorage draft of the in-progress entry. localStorage.setItem
   is synchronous and survives the death of the page's process, so it is the only thing that reliably
   persists the last edits when Android OOM-kills a BACKGROUNDED WebView before the async
   IDB write lands (JournalStore.update -> _save is fire-and-forget). Written on
   background-hide and, while the save waits for a pause, a beat after a key (2026-12-24: a crash
   took what was typed since the last save); recovered + consumed on re-open. One draft PER ENTRY under the one key,
   { v: 2, drafts: { <entryId>: { title, blocks, mood, ts } } } (sweep mw13: a single slot
   let entry B's background draft overwrite entry A's before A was reopened after a kill,
   and A's last words were gone). The pre-v2 single-slot shape { entryId, ... } still reads.
   A draft is dropped for another entry's sake only once it is marked `durable`: the save
   issued with it was confirmed on disk (JournalStore.whenSaved). The store's memory is no
   proof: JournalStore.update changes it at once while its IDB write is still in flight or
   failing (refuter r1). Until then a draft goes only when the quota leaves no room,
   oldest first, the entry on screen last. */
import { pickupBuzz } from '../../utils/press-drag.js';
import { BarTextAction, BarMenu } from '../components/RootNav.jsx';
import { IconFrame, UiIcon } from '../components/UiIcon.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { EntryDate } from '../components/EntryDate.jsx';
import { NOTE_DRAFT_DELAY_MS } from '../../utils/note-draft.js';
import { newHistory, recordEdit, stepEdit, placeOfStep, noteCutParts } from '../../utils/edit-history.js';
import { MEMOS_RECOVERED_EVENT } from '../../utils/native-memo-recovery.js';
import { takeInHand } from '../../utils/memo-draft.js';
import { openJournalLinkPicker } from '../../utils/journal-link-picker.js';
import { useJournalStudies } from '../../hooks/use-journal-studies.js';
import { usePressOutside } from '../../hooks/use-press-outside.js';
import { JournalPageSheet } from '../sheets/JournalPageSheet.jsx';
import { unitOfKey } from '../components/PlayerWords.jsx';
import { JRN_MARKS } from '../../stores/journal-mark-rekey.js';
import { jrnRawCaret, jrnRenderInline } from './JournalViewerScreen.jsx';
import { JOURNAL_DRAFT_KEY, readJournalDrafts, storeJournalDrafts, clearJournalDraft } from '../../utils/journal-drafts.js';
import { isQuotaError } from '../../utils/disk-full.js';

/** The entry being written now: { eid, put(change of its blocks) }. A delete's Undo may come from an editor that has
 *  closed, over the same entry opened again. */
var _writing = /** @type {{ eid: string, put: (fn: (arr: any[]) => any[]) => void } | null} */ (null);
/** Words typed without a pause are saved at least this often. Only the save outlives a kill of the whole browser: Chrome
 *  puts localStorage, and so the draft, on the disk many seconds later (killed after 16 s, it held the first two). */
var SAVE_BEHIND_MS = 2000;
/** After 'Not saved', how often and how long the chip looks for the store's own retry (its schedule ends by ~2 min). */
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
/** A draft is recovered only when it is at least as recent as the entry's last save AND
 *  its content differs (the open-time rule). */
function _journalDraftRecoverable(draft, entry) {
  // One that reached the disk has nothing to give back: what differs since was written later, in another window too.
  return !!entry && !draft.durable && (draft.ts || 0) >= (entry.updated || 0) && _journalSig(draft) !== _journalSig(entry);
}
/** The words of a draft for its entry, with what another window saved there after the page that wrote it had last looked:
 *  a crash just after a key put the old page over them (review of batch 54). */
function _draftWords(eid, d) {
  var words = { title: d.title, blocks: d.blocks, mood: d.mood }, merge = d.was && JournalStore.cameIn(eid, d.was);
  return merge ? Object.assign(words, merge(words)) : words;
}
/** This page load: the end of the token of every draft it writes. */
var _journalDraftPage = Math.random().toString(36).slice(2, 10);
/** @param {any} d */
function _draftPage(d) { return String(d.n).split('.')[2]; }
/** By entry, the draft this page load recovered and goes on from: what a reload left behind. @type {Record<string, string>} */
var _recovered = {};
/** Of a draft this page load wrote or goes on from, the words another tab's start has put into the library
 *  (_markJournalDraftDurableWhenSaved). @param {string} eid @param {any} d */
function _takenOf(eid, d) { return d && d.was && d.was.taken && (_draftPage(d) === _journalDraftPage || (d.n && d.n === _recovered[eid])) ? d.was : null; }
/** Those words by entry, for as long as this tab is held: its store reads and writes nothing then, so `base` stays the same
 *  object. Heard of whichever entry stands open: the next draft of another one drops this one's.
 *  @type {Record<string, { was: any, base: any }>} */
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
/** Writes this entry's draft; returns its token `n` ('' when nothing could be stored). The
 *  token, not the ts, names one write: two hides can share a millisecond (refuter r2).
 *  @param {string} eid @param {string} title @param {any[]} blocks @param {any} mood
 *  @param {{ title: string, blocks: any[], taken?: true } | null} [was] the entry as the page last saw it, when that is known to be on the disk
 *  @param {number} [at] when the words last changed, if that is not now */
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
  // Over the quota: give up the oldest other draft and try again; the entry on screen
  // is the last thing given up.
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
/** Once the store's latest write is on disk, this entry's draft (the one named `n`, or
 *  whichever it holds now) can no longer save anything the store does not: mark it so the
 *  next draft write may drop it. The store's memory then equals its disk only if it is
 *  loaded (else its writes are queued and whenSaved answers for an older one) and its
 *  writes are not fenced (a fenced save starts no write, or resolves unwritten; refuter
 *  r2). A write that started meanwhile (the next entry's save, the fence coming down and
 *  re-saving) writes the whole store, these words included: wait for that one instead
 *  (refuter r3: giving up there left confirmed drafts behind for good).
 *  `took`: a start has put this draft into the library (restoreJournalDrafts). The page that wrote it may still stand
 *  open, held by another tab's restore, and write on: from there it goes on from these words (its `was`), not from what it
 *  read before. What was corrected since stood there twice, and what was deleted came back (second refuter, 2026-12-27). */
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
/** At start (AppShellOverlays), what the editor does when an entry is opened, for every draft whose words are not in
 *  the store: they go into their entry, and an entry begun while nothing could be stored (a full phone, 2026-12-23),
 *  which no list could show, is there again. One that was on disk and is gone was deleted: its draft is `durable`, or the
 *  phone died before the disk had that, and the deletion is the later of the two. "Delete all my data" takes the journal's
 *  record too, so the start after it, with no draft left, writes it down anew (data-safety.js takes the word away next). */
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
/* v05-05 — the editor flushes on every blur, background, unmount and auto-save tick, and
   JournalStore.update stamps `updated` to now, which is how the hub dates and orders its
   cards. So write only when the content differs from what the store holds: opening an
   old entry and leaving it (Back, switching apps, typing then undoing) keeps its date. */
function _saveIfChanged(eid, title, blocks, mood) {
  var stored = JournalStore.get(eid);
  if (stored && _journalSig({ title: title, blocks: blocks, mood: mood }) === _journalSig(stored)) return;
  JournalStore.update(eid, { title: title, blocks: blocks, mood: mood });
}

/* P1-5/P1-7 — the New-Entry flow (use-journal-mutations) no longer records
   stats at creation: a backed-out blank entry still advanced the streak.
   Creation now leaves this localStorage marker instead; the editor records
   stats on the FIRST NON-EMPTY SAVE, and the
   prune-on-exit path clears the marker when a blank entry dies. localStorage
   (not a module variable) so the handoff survives a background-kill between
   create and first save. The same key literal lives in use-journal-mutations.js. */
var JRN_NEW_ENTRY_STATS_KEY = 'vot-journal-new-entry-stats';

/* True when a block list carries any user content: non-empty text/cite on a
   text block, or ANY non-text block (image, audio, card, divider — an entry
   that is only a voice note is content). The default single empty paragraph
   is NOT content. Shared by the first-save stats trigger and prune-on-exit. */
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

/** The card a new entry opened with (the page it was begun on): not yet something he wrote. An entry nobody has changed since
 *  it was made is as old as its last edit. @param {string} eid @returns {Set<string>} */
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

// Abnormal-path trace for the block drag — console.warn + DiagnosticLog so a
// failing device names itself (same pattern as [tabdrag]/[thumb]).
function _jrnDragTrace(msg) {
  try { console.warn('[jrndrag] ' + msg); } catch (_e) { /* ignore */ }
  try {
    if (typeof DiagnosticLog !== 'undefined' && DiagnosticLog && typeof DiagnosticLog.error === 'function') {
      DiagnosticLog.error('jrndrag', msg);
    }
  } catch (_e) { /* ignore */ }
}

/** Brings the caret's line into sight: setting a selection shows nothing by itself, and a paragraph can be longer than the
 *  screen. The words before the caret, in a box like the field's own, say how far down it stands. @param {any} field @param {number} at */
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

/** A card in the entry being written. That of a page brings the page up over the entry, to look at (JournalPageSheet); closed,
 *  the caret is back (the sheet's focus trap) and its line in sight. The others do nothing here. @param {{ block: any, still: boolean }} props */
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

/** A part that carries marks, while nobody writes in it: its words as they are read, not "**grace** {{ref:John 1:16}}". A tap
 *  puts the caret at that word, and the part shows its text with the signs. A screen reader has the field itself. */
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

  // id-datasafe 80: a store that loads late must not remount the app under an open entry
  // (its unmount flush would write into a store that has not loaded). Not the update
  // reload: the editor saves as it goes, and the reload's restore brings it back.
  useUpdateHold(true, 'journal', { remountOnly: true });

  // JRNL-1: on open, recover a background-draft whose edits never reached IDB. Restore
  // ONLY when the draft is for THIS entry, is at least as recent as the last durable save
  // (draft.ts >= entry.updated), AND its content actually differs — so a stale or
  // already-saved draft can never clobber newer stored content. A recovered draft is KEPT
  // (a 2nd kill before the recovered edits are re-saved recovers again); a stale/identical
  // one is consumed by the effect below.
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

  // Local working state — we don't re-derive from JournalStore on every
  // render because that would clobber in-progress edits.
  var _title = useState((initial && initial.title) || '');
  var title = _title[0]; var setTitle = _title[1];

  var _blocks = useState((initial && initial.blocks) || JournalHelpers.defaultBlocks());
  var blocks = _blocks[0]; var setBlocks = _blocks[1];

  var _mood = useState((initial && initial.mood) || null);
  // mood is a deliberately READ-ONLY field (CQ8): the editor preserves an
  // existing entry's mood across the save round-trip but exposes no picker UI
  // to change it — no mood-picker feature is planned. The setter is therefore
  // unused (underscore-marked); wire it from a picker if one is ever added.
  var mood = _mood[0];

  // id-datasafe 76 (refuter r1): an entry opened before the store has loaded lives only in
  // its queue: not 'Saved' until it settles (the mount effect below watches for that).
  const [savedLabel, setSavedLabel] = useState(_journalStoreSettled() ? 'Saved' : 'Saving…');
  // lw-check-7 #12: the chip is no live region (every autosave pause said "Saving… Saved"); only a failure and
  // the 'Saved' that clears it are said, through a visually hidden status.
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

  // W1.5(a.2) — Escape-key dispatch registrations for the two screen-local
  // sheets owned here (insert sheet + voice recording sheet). Both render
  // conditionally further down; we register/unregister via `active` so
  // the hook calls stay unconditional at the top of the component body.
  // (JournalRecordingSheet registers ITSELF with the modal registry — its
  // dismissal is stateful (the discard confirm for an in-progress take),
  // so Escape/Android-back must route through the component's own
  // requestDiscard, not a bare setShowRec(false) here. NoteSheet precedent,
  // 2026-07-12 / P1-6.)
  useModalRegistry({
    id: 'journal-insert-sheet',
    dismiss: function() { setShowInsert(false); },
    active: showInsert,
  });

  var _confirmAudioDelete = useState(null);  // idx of audio block awaiting delete confirm
  var confirmAudioDelete = _confirmAudioDelete[0]; var setConfirmAudioDelete = _confirmAudioDelete[1];

  // Per-block delete confirmation (any non-audio block) — holds the index
  // currently awaiting confirm, or null. Audio uses confirmAudioDelete
  // because its inline waveform layout has its own compact confirm strip
  // sized for the play-button row.
  const [confirmDelIdx, setConfirmDelIdx] = useState(null);
  // id-datasafe2 161: { idx, start, end } while a text block holds a selection;
  // it brings the slim B / I / Scripture row under that block.
  const [fmtSel, setFmtSel] = useState(null);
  const [writing, setWriting] = useState('');   // the part the caret is in: it alone shows the signs of its marks
  // The page is for writing: a part's handle and × show only while the reader arranges the parts (the bar's ⋯).
  const [arranging, setArranging] = useState(false);
  useModalRegistry({ id: 'journal-arrange', dismiss: function() { setArranging(false); }, active: arranging });

  // ─── Block drag-to-reorder (grip handle) ────────────────────
  // Block drag rides the SHARED pointer-events lifecycle (utils/press-drag.js
  // — createPressDrag, extracted from the tabs v2 redesign) with holdMs:0 —
  // the grip is an explicit affordance (touch-action:none), so the grab
  // starts the instant it's touched. This screen owns only the variable-
  // height geometry, the edge autoscroll, and the seamless commit; the
  // factory owns listeners, pointer identity, pointercancel, force-reset.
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
  // Keyboard reorder (sweep mw10): an arrow key on a grip moves its block one place; focus follows
  // the moved block's grip once the new order has rendered.
  var gripFocusRef = useRef(-1);
  React.useLayoutEffect(function() {
    var i = gripFocusRef.current;
    if (i < 0) return;
    gripFocusRef.current = -1;
    var el = blockRefs.current[i];
    var grip = el && el.querySelector('.jrn-block-drag-btn');
    if (grip && document.activeElement !== grip) grip.focus();
  }, [blocks]);

  // Is this screen still on-screen? The block-delete Undo toast is body-level
  // and lives 6 s, so it OUTLIVES the editor whenever the reader taps Done /
  // Home / Search inside the window — and its Undo button stays live over the
  // next screen. React state setters on an unmounted fiber are silent no-ops,
  // so restore() needs this to know which of its two paths to take (see
  // deleteBlock).
  var mountedRef = useRef(true);
  // W16: how many block-delete Undo windows are still open, and what the exit
  // prune removed while one was. Undo past Done re-adds the entry from it.
  var undoOpenRef = useRef(0);
  // The Saved chip's pending re-look (awaitRetry / awaitSettled), stopped on unmount.
  var savedLookRef = useRef(/** @type {any} */ (null));
  var prunedRef = useRef(/** @type {{ entry: any, newEntry: boolean, counted: boolean } | null} */ (null));
  // h1104-16: photos picked and still compressing or saving. One on its way is
  // content to the exit prune: it lands in the stored entry (onFileChosen).
  var photosInFlightRef = useRef(0);
  var latePhotoRef = useRef(/** @type {string | null} */ (null));   // the photo now going in (recordEdit keeps what Redo holds)

  // Unmount mid-gesture: one call tears down listeners, timers, ghost, and
  // landing. The reorder itself commits SYNCHRONOUSLY at release now, so
  // nothing can be parked; commitSave() still flushes any debounced edit.
  useEffect(function() {
    // id-datasafe 76 (refuter r1): opened on an unsettled store, the chip says 'Saving…' (its
    // initial state) and turns to 'Saved' once the store settles and its write lands.
    if (!_journalStoreSettled()) showSavedWhenDurable();
    var me = _writing = { eid: entryId, put: function(fn) { setBlocks(fn); scheduleSave(); } };
    return function() {
      mountedRef.current = false;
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
  // activeTextareaRef tracks { idx, el, caret } so insertion knows where to
  // split. caret stays current via onSelect/onKeyUp/onClick on the textarea.
  var activeTextareaRef = useRef(null);
  var saveSeqRef = useRef(0);          // ds5 s20.3: which save the 'Saved' chip is waiting on
  var blocksContainerRef = useRef(null);
  var pendingFocusRef = useRef(null);  // { id, caret, end? } to focus after the next render
  var putBelowRef = useRef({ anchor: '', ids: /** @type {string[]} */ ([]) });   // what went in below one paragraph (insertBlockBelow)
  var fmtPressRef = useRef(false);     // a finger is on the B / I / Scripture row
  var firstRunRef = useRef(true);
  // Set true right before inserting a media block so the next auto-save is
  // IMMEDIATE (not the 1.2s debounce) — see the auto-save effect below and
  // onFileChosen / onRecordingSaved.
  var immediateSaveRef = useRef(false);
  var beatRef = useRef(0);             // the next draft of the words not saved yet (writeDown)
  var draftRef = useRef('');           // the last one it wrote (its token)
  var behindRef = useRef(0);           // the save that comes though he writes on (saveNow)
  // New photos and recordings keep their `unlinked` marker until the entry that holds them is on disk (review 11-26).
  var pendingLinkRef = useRef(/** @type {Set<string>} */ (new Set()));
  function linkPendingMedia() {
    if (!pendingLinkRef.current.size || !JournalStore.linkMediaWhenSaved) return;
    JournalStore.linkMediaWhenSaved(Array.from(pendingLinkRef.current)).then(function(linked) {
      linked.forEach(function(id) { pendingLinkRef.current.delete(id); });
      copyBehind(linked);
    });
  }
  // What reached its entry behind another app: the copy of the library made as he left lacks it, and after Chrome's clearing the photo
  // stood in no entry (B15, 12-27).
  /** @param {string[]} linked */
  function copyBehind(linked) { if (linked.length && document.hidden) DataSafety.saveLatest(); }

  var historyRef = useRef(/** @type {import('../../utils/edit-history.js').EditHistory} */ (null));
  if (!historyRef.current) historyRef.current = newHistory({ title: title, blocks: blocks });
  const [steps, setSteps] = useState('');   // 'u' something to undo, 'r' something to redo
  var cutPartsRef = useRef(/** @type {any[]} */ ([]));
  var toastPartRef = useRef('');            // the part the "Deleted." toast is about

  // Always-fresh refs that mirror the latest state. Used by the unmount
  // cleanup to flush, since useEffect cleanup closures capture stale state.
  var titleRef = useRef(title); titleRef.current = title;
  // POL3: the title the entry opened with. A new entry that opened titled (a plan day's note) and is left with that
  // title and nothing written is pruned like a blank one, so a tap on "Write a note" alone keeps nothing.
  var openedTitleRef = useRef(title);
  var blocksRef = useRef(blocks); blocksRef.current = blocks;
  var moodRef = useRef(mood); moodRef.current = mood;
  var entryIdRef = useRef(entryId); entryIdRef.current = entryId;
  // The entry's creation timestamp, captured once — the first-save stats
  // trigger (_maybeRecordNewEntryStats) dates the streak with it.
  var createdRef = useRef((initial && initial.created) || 0);
  // W16 refuter: is this entry counted in the journal stats? It is when it had
  // content when opened (counted at creation or at its first non-empty save) or
  // when this editor recorded it; a blank one never was (an entry orphaned blank
  // by a kill included), nor one whose New-Entry marker is still pending.
  var begunWithRef = useRef(/** @type {Set<string>} */ (null));
  if (!begunWithRef.current) begunWithRef.current = _begunWith(entryId);
  var countedRef = useRef(!!initial && (!!(initial.title || '').trim() || _holdsHisOwn(initial.blocks, begunWithRef.current)));

  // Auto-save: debounce 1.2s after any title/blocks/mood change, but never more than
  // SAVE_BEHIND_MS behind the keys (2026-12-23: who wrote without a pause was saved only at the
  // first one). That one says nothing in the bar: 'Saved' would blink there every two seconds.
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
      // A media block (image / voice memo) was just inserted — persist its
      // entry reference NOW, not after the 1.2s debounce, so a background-kill
      // in the window can't lose the block (and orphan its already-durable blob).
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

  // Final flush on real unmount. Reads from refs so the latest state
  // is written, not the initial-render closure.
  useEffect(function() {
    return function() {
      var eid = entryIdRef.current;
      if (!eid) return;
      var t = titleRef.current;
      var bs = blocksRef.current;
      // P1-7 prune-on-exit: backing out of a brand-new entry without writing
      // anything must not leave an empty "Untitled" card in the hub. Title
      // blank AND no block content → remove instead of save. skipStats unless
      // the entry was counted (countedRef): a blank new entry's stats were never
      // recorded (recording moved to the first non-empty save), so a
      // recordDeletion would under-count the real entries, while one that was
      // counted and then emptied gives its count back (W16 refuter). The
      // first-save stats marker and any JRNL-1 draft for
      // this entry die with it. Deliberately NOT done in the pagehide flush:
      // backgrounding keeps the editor mounted, and removing the entry under
      // it would orphan the user's next keystroke.
      var photoComing = photosInFlightRef.current > 0;
      var untouchedNew = false;
      // eslint-disable-next-line react-hooks/exhaustive-deps -- a string set once at mount, not a node: the cleanup wants that first title
      try { untouchedNew = !!(t || '').trim() && t === openedTitleRef.current && localStorage.getItem(JRN_NEW_ENTRY_STATS_KEY) === eid; } catch (_e) { /* best-effort */ }
      if ((!(t || '').trim() || untouchedNew) && !_holdsHisOwn(bs, begunWithRef.current) && !photoComing) {
        // W16: blank because a block delete's Undo is still on screen? Keep what
        // that Undo needs to re-add the entry (deleteBlock's restore), and leave
        // its marks until the window closes.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- a counter, not a node: the cleanup needs its value AT unmount (a window opened since mount counts)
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
      // While another tab restores, that save reaches no disk, and the draft has the words up to the last key alone:
      // not a photo, a voice note or a card put in after it.
      if (!_journalStoreSettled()) keepNew(eid);
      // Everything this entry holds is in that save: its draft goes once it is on disk.
      _markJournalDraftDurableWhenSaved(eid);
      linkPendingMedia();   // and the markers of media it holds (a recovered draft's too, refuter r2)
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- commitSave and saveWords read the always-fresh refs: the latest words whichever render they are called from
  }, []);

  // Flush pending edits when the page is BACKGROUNDED / hidden. On Android the
  // WebView can be OOM-killed while backgrounded WITHOUT firing React unmount,
  // so the unmount flush above never runs — the debounced save (1.2s) would
  // lose the last edits, and a just-inserted media block would lose its blob
  // reference, orphaning the (already-durable) blob, which the boot orphan-sweep
  // then deletes. pagehide + visibilitychange give a synchronous flush point
  // that survives the kill. (Mirrors use-scroll-memory's pagehide flush;
  // commitSave is hoisted and reads always-current refs, so these mount-only
  // listeners never capture stale state.)
  useEffect(function() {
    // JRNL-1: on background-hide, the best-effort async save (commitSave) AND a SYNCHRONOUS
    // localStorage draft that survives an OOM-kill of the backgrounded WebView (commitSave's
    // IDB write may not land). onHide reads always-current refs, so the mount-only []-deps
    // listeners never capture stale state.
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

  // JRNL-1: consume a draft that was stale/identical at open. A RECOVERED draft (see
  // `loaded`) is deliberately KEPT so a kill before the recovered edits are re-saved can
  // recover again; only stale/already-saved drafts for THIS entry are cleared here.
  useEffect(function() {
    if (loaded.draftAction === 'clear' && _journalStoreSettled()) clearJournalDraft(entryId);   // in a held tab the store has the words, the disk does not
    // lw-data-13 refuter r2: media a recovered draft holds may still carry its unlinked marker
    // (a kill before the entry save that would clear it); clear it once this entry is on disk.
    if (loaded.draftAction === 'keep' && loaded.initial && loaded.initial.blocks) {
      loaded.initial.blocks.forEach(function(b) { if (b && b.mediaId) pendingLinkRef.current.add(b.mediaId); });
    }
    // Its words are what this page goes on from: a start that put them in after the page had looked seemed to be another
    // window's, and a word corrected in them stood there twice.
    if (loaded.draftAction === 'keep' && _journalStoreSettled()) saveWords(entryId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveWords reads the always-fresh refs
  }, [loaded, entryId]);

  // P1-5 — record New-Entry stats (entry count, journal streak) on the FIRST
  // NON-EMPTY save of an entry created via the New-Entry flow (previously
  // fired on the New-Entry tap, before a word was written). Marker-gated
  // (JRN_NEW_ENTRY_STATS_KEY, set by use-journal-mutations) so an old entry
  // opened from the hub never re-records, and consumed on success so it
  // fires exactly once. Runs inside the data-safety save paths, so it must
  // never throw — stats are best-effort next to the save itself.
  function _maybeRecordNewEntryStats(eid, titleNow, blocksNow) {
    try {
      if (!eid) return;
      var marker = localStorage.getItem(JRN_NEW_ENTRY_STATS_KEY);
      if (!marker || marker !== eid) return;
      // Still blank — keep waiting. A plan day's note that opened titled counts once its title changes or it holds
      // something (POL4: Done used to count it here, so the exit prune never saw the marker and kept it).
      if ((!(titleNow || '').trim() || titleNow === openedTitleRef.current) && !_holdsHisOwn(blocksNow, begunWithRef.current)) return;
      try { localStorage.removeItem(JRN_NEW_ENTRY_STATS_KEY); } catch (_e) { /* ignore */ }
      JournalStatsStore.recordNewEntry(createdRef.current || Date.now());
      countedRef.current = true;
    } catch (_e) { /* never break a save */ }
  }

  // The entry as this page last saw it in the store. What differs there now was written in another window, and a save's
  // merge brought it here (store-merge.js mergeJournalStore): it comes into the page, and into the steps Undo goes back
  // to, before the page is saved over it.
  var seenRef = useRef(/** @type {any} */ (undefined));
  if (seenRef.current === undefined) seenRef.current = entryId ? JournalStore.get(entryId) : null;
  // The same, once it is known to be on the disk: only by that can a draft be joined to what another window saves after.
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

  /** What the words on the page go on from, when that is known to be on the disk. A tab another one's restore holds saves
   *  nothing and takes nothing in: there it is what of them another tab has put there, or what its store last read from the
   *  disk, or wrote there, and no words at all for an entry the disk never had. */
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

  /** The page into this entry's draft, unless it holds nothing the disk does not: after "Delete all my data" in another
   *  tab, such a draft put the entry back when this tab was loaded again. */
  function keepNew(eid) {
    var kept = goneOnFrom(), last = _readJournalDraft(eid);
    if (kept && _journalSig(kept) === _journalSig({ title: titleRef.current, blocks: blocksRef.current, mood: moodRef.current })
      && (_journalStoreSettled() || !last || last.durable || last.n !== draftRef.current)) return;   // a held tab's draft of words taken back since is written over
    var n = writeDown((JournalStore.get(eid) || {}).updated);   // not when the page is left: an entry deleted elsewhere since they were written stays so
    if (n) _markJournalDraftDurableWhenSaved(eid, n);
  }

  function commitSave() {
    // Synchronous immediate save — Done nav, textarea blur, or page background.
    // Reads from refs so it's correct even when invoked from a long-lived
    // (mount-time) listener whose closure would otherwise be stale.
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

  // ds5 s20.3: 'Saved' only once the store's last write has committed; a failed write says
  // 'Not saved' instead of a false success. The newest save's answer wins.
  // ds5 b34 re-check: a failed write is retried by the store on its own (cached-store
  // _scheduleWriteRetry, 5-60 s apart, no bump), so after 'Not saved' the chip watches for the
  // store's next write and asks again: a retry that lands says 'Saved'.
  function showSavedWhenDurable() {
    var seq = ++saveSeqRef.current;
    function ask() {
      // id-datasafe 76: before the store has loaded, or while its writes are fenced, a save is
      // only queued and whenSaved answers for an older write: keep 'Saving…' until it settles.
      if (!_journalStoreSettled()) { setSavedLabel('Saving…'); awaitSettled(); return; }
      var write = JournalStore._lastWrite;
      JournalStore.whenSaved().then(function(ok) {
        if (!mountedRef.current || seq !== saveSeqRef.current) return;
        // Refuter r1: the fence can rise while the write waits on its lock, which then resolves
        // unwritten; and a write started meanwhile carries these words too: wait for that one.
        if (!_journalStoreSettled()) { setSavedLabel('Saving…'); awaitSettled(); return; }
        if (ok && JournalStore._lastWrite !== write) { ask(); return; }
        setSavedLabel(ok ? 'Saved' : 'Not saved');
        if (ok) takeIn(entryIdRef.current);
        // The draft holds the words from here, not only from the next hide on: a kill now loses nothing.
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

  // ─── Undo and Redo (utils/edit-history.js) ──────────────────
  // Everything done to the page since it was opened can be taken back: words typed, pasted or rubbed out, parts put in,
  // deleted, joined or moved.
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
    var to = placeOfStep(was, is);
    var on = document.activeElement;
    var idx = to && to.caret >= 0 ? is.blocks.findIndex(function(b) { return b.id === to.id; }) : -1;
    blocksRef.current = is.blocks;
    setTitle(is.title); setBlocks(is.blocks);
    setConfirmDelIdx(null); setConfirmAudioDelete(null); setFmtSel(null);
    activeTextareaRef.current = idx >= 0 ? { idx: idx, el: null, caret: to.caret } : null;
    // Who is writing goes on writing where the change was; who is only looking gets no keyboard, just the place.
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
  // Parts deleted and past their toast: until the page is left Undo can still bring one back whole, after a call too.
  // Then what it took with it goes. Killed in the background, the next open takes the marks (noteCutParts,
  // use-journal-media-sweep.js) and the week's sweep the picture.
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
        if (!JournalStore.isMediaReferencedElsewhere(p.mediaId, eid)) JournalMediaStore.delete(p.mediaId);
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
    // [16] SESSION UNDO: a confirmed block delete (text, image, or voice
    // memo) gets the same 6s Undo toast the tab-close uses — snapshot the
    // removed block + index, splice it back on Undo. The media blob's
    // cleanup is DEFERRED past the undo window (a restored block must not
    // point at a deleted blob) and re-evaluated at fire time against the
    // CURRENT blocks (blocksRef), so a re-add inside the window survives.
    var removedSnap = null;
    var before = historyRef.current.now;
    setBlocks(function(arr) {
      var next = arr.slice();
      removedSnap = next.splice(idx, 1)[0] || null;
      return next.length === 0 ? JournalHelpers.defaultBlocks() : next;
    });
    setConfirmDelIdx(null);
    setConfirmAudioDelete(null);
    // ds5 s20.2: the caret's block index follows the splice, or a FAB insert after deleting a
    // block above the caret lands one block off.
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
      // Splice `removed` back in at its old index, replacing the pristine
      // default paragraph that deleting the LAST block left behind (restoring
      // alongside it would leave a stray empty block). Shared by both restore
      // paths so they can never drift apart.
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
        // TWO PATHS because the toast outlives the screen BY DESIGN: the
        // reader may tap Done/Home/Search and still reach for Undo over the
        // next screen. This editor is gone, so setBlocks would be a silent
        // no-op — and the unmount flush has already written the block-less
        // entry durably. Restore through the store instead; its bump re-renders
        // the hub and the viewer. Read the CURRENT entry rather than the
        // pre-delete snapshot so nothing written since is clobbered.
        var eid = entryIdRef.current;
        var cur = eid ? JournalStore.get(eid) : null;
        if (cur) {
          JournalStore.update(eid, { blocks: withRestored(cur.blocks) });
          if (_writing && _writing.eid === eid) _writing.put(withRestored);   // opened again: that page holds its own list
          return;
        }
        // W16: gone because this editor's exit prune removed it (the delete left
        // it blank): re-add it, block back in, under its own id and date. Gone
        // any other way (deleted from the hub): nothing to restore into.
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
        // ds5 L2.7: its own id. A tab close's Undo (use-tab-actions) shares the look, not the toast:
        // one id let either replace the other's button mid-window.
        id: 'vot-toast-undo-journal',
        className: 'vot-toast vot-toast-undo',
        html: label + ' <button type="button" class="vot-undo-btn">Undo</button>',
        durationMs: 6000,
      });
      toastPartRef.current = removed.id;
      var el = (typeof document !== 'undefined') && document.getElementById('vot-toast-undo-journal');
      var btn = el && el.querySelector('.vot-undo-btn');
      if (btn) btn.addEventListener('click', restore, { once: true });
      // n4-06: its marks (highlights, notes, bookmarks, link ends) go with it, and its photo or recording, once no Undo
      // can bring it back: after this window when the editor has closed, else when the page is left (letPartsGo).
      setTimeout(function() {
        expired = true;
        cutPartsRef.current.push(removed);
        if (!mountedRef.current) letPartsGo();
      }, 6500);
      // W16: the window closes (armed last, so it runs after the timers above):
      // this Undo is dead, and once no window is open an entry the exit prune
      // removed in one is gone for good, so its kept marks go too.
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
      }, 6500);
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

  // The dragged block's full slot delta (height + inter-block spacing) —
  // what its neighbors must shift by. Blocks have VARIABLE heights, so
  // this is measured from adjacent captured rects, not assumed uniform.
  function _dragSlotDelta() {
    var rects = dragRectsRef.current;
    var from = dragIdxRef.current;
    var r0 = rects[from];
    if (!r0) return 0;
    if (rects[from + 1]) return rects[from + 1].top - r0.top;
    if (rects[from - 1]) return r0.bottom - rects[from - 1].bottom;
    return r0.h;
  }

  // FLIP the siblings between the drag origin and the current target out
  // of the way. Exact for variable heights: removing block `from` shifts
  // everything after it up by its slot delta; re-inserting after/before
  // `to` cancels that shift for blocks outside the affected span.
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

  // Insertion index = how many OTHER blocks' centers sit above the dragged
  // block's center (container coordinates, so mid-drag autoscroll doesn't
  // invalidate the comparison). Handles variable heights cleanly.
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

  // Edge autoscroll: a long entry must keep scrolling while the finger
  // parks near the top/bottom of the VISIBLE scroll area. Zones derive from
  // the scroller's own rect — the old window-edge zones buried most of the
  // top zone under the top nav, which is why long-distance drags felt
  // impossible. Speed = depth² curve × a time ramp (holding in the zone
  // accelerates, capped ~48px/tick ≈ 3000px/s) so top↔bottom drags across
  // very long entries are practical. 16ms timeout loop (~rAF cadence on a
  // visible page, but unlike rAF it still fires in hidden/headless test
  // hosts); re-derives the target each step because the content moves
  // under a stationary finger.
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

  // Drop commit — SYNCHRONOUS at release (the factory's onCommit): the
  // transforms clear + the reorder land in ONE paint of the final
  // arrangement (blocksRef is written in the same tick, so a pagehide/
  // unmount flush persists the NEW order immediately — the old parked-
  // commit window is gone), while the clone glides into its slot above the
  // hidden real block (blocks are keyed by id — the grabbed NODE persists
  // across the reorder and is the reveal target at landing).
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
          // Write the ref synchronously too: a pagehide/unmount flush in
          // the same tick must persist the NEW order, not wait a render.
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
        // Open confirm strips target blocks BY INDEX — close them before the
        // indices move (and before their banner height skews the rect capture).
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
        // Flying clone — framed card that follows the finger. React renders a
        // textarea's text via the value PROPERTY, which cloneNode does not
        // copy, so mirror form-field values onto the clone by hand.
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

  // ─── Insert below — a new block NEVER splits an existing one ─
  // Item 9 (UX-BATCH session 3): picking a media/card from the FAB + used
  // to split the focused paragraph in half at the caret. Now the new block
  // always lands BELOW the block the caret is in — the paragraph stays
  // whole. If the insert becomes the last block, one trailing empty
  // paragraph is appended so there is always somewhere to write below it.
  // Who had finished the paragraph (the caret at its end) goes on writing in
  // that empty one, under what was put in; who was in the middle of it stays
  // at that letter. `writing`: he has gone on writing while a photo was
  // saved, and is left alone where he is.
  //
  // sweep v4/v24: the insert is a setBlocks UPDATER over the live list, never
  // a copy of this render's `blocks`. onFileChosen inserts only after the
  // async compressImage + put chain, from the render the photo was picked in;
  // a copy of that render's list replaced everything typed, moved or deleted
  // while the photo saved, and the immediate save then stored the snapshot.
  // The updater stays pure: the caret and the tail paragraph's id are read
  // and minted out here, so a re-run computes the same list and focus.
  // It goes below the paragraph the caret is in, and below what was put in there before it, so three photos stand in
  // the order they were added. An empty paragraph is where the writing goes on: that one stays below it.
  /** @param {any} block @param {boolean} [writing] */
  function insertBlockBelow(block, writing) {
    var writesHere = block.type === 'p';   // a new paragraph is where the caret goes next
    var tailId = JournalHelpers.blockId();
    setBlocks(function(arr) {
      // Read here, not before: of two photos put in at once the second must see where the first one went.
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
          else if (caret >= (here.text || '').length && below.type === 'p' && !(below.text || '').trim()) focusTarget = { id: below.id, caret: 0 };
        }
      } else {
        // No caret context (e.g. picker insert with no focused textarea).
        // Append, then ensure EXACTLY ONE trailing empty paragraph to keep
        // writing in — never one-per-insert, which previously littered the
        // entry with blank gaps after several embeds.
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

  // An entry just begun opens ready to write: the caret stands in its first, empty paragraph (under the card of the page it was begun on).
  // One gone on with from that page ("Write in your journal" again the same day): after its last words.
  useEffect(function() {
    var last = window.navHandoff && window.navHandoff.take('journalWriteOn') === entryId && blocksRef.current.filter(function(b) { return b.type === 'p' || b.type === 'h2'; }).pop();
    if (last) { pendingFocusRef.current = { id: last.id, caret: (last.text || '').length }; return; }
    var first = blocksRef.current.find(function(b) { return b.type === 'p'; });
    if (window.navHandoff && window.navHandoff.peek('journalNewEntry') === entryId && first && !_holdsHisOwn(blocksRef.current, begunWithRef.current)) {
      pendingFocusRef.current = { id: first.id, caret: 0 };
    }
  }, [entryId]);

  // A keyboard that comes up over the line just tapped: Safari brings a line up from behind the keyboard, not from under the
  // bar that stands on it. Only as it comes: later the page is the reader's to scroll.
  useEffect(function() {
    var vv = window.visualViewport, tall = vv ? vv.height : 0, until = 0;
    if (!vv) return undefined;
    /** @param {any} e */
    function show(e) {
      var t = /** @type {any} */ (document.activeElement);
      if (e.type === 'resize') { if (vv.height < tall - 1) until = Date.now() + 700; tall = vv.height; }
      if (Date.now() < until && t && t.tagName === 'TEXTAREA' && t.closest('.jrn-grow')) _showCaret(t, t.selectionEnd);
    }
    vv.addEventListener('resize', show);
    vv.addEventListener('scroll', show);
    return function() { vv.removeEventListener('resize', show); vv.removeEventListener('scroll', show); };
  }, []);

  // After every render, if pendingFocusRef is set, focus that block's
  // textarea and put the caret back where the insert flow left it.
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
  // An app update waits for a photo (B14, 12-27): the picker of a page that has gone hands it to nobody, and while it is made smaller it
  // is in memory alone. From the tap on Photo until the last one picked is in the entry, or until the picker has closed without one:
  // it says so itself since Chrome 113, and before that the next touch of the page does.
  var photoHoldRef = useRef(/** @type {(() => void) | null} */ (null));
  function letUpdateGo() {
    if (photosInFlightRef.current || !photoHoldRef.current) return;
    photoHoldRef.current();
    photoHoldRef.current = null;
  }
  function handleInsertImage() {
    var input = fileInputRef.current;
    if (!input) return;
    if (!photoHoldRef.current) photoHoldRef.current = holdUpdateReload('photo');
    input.oncancel = letUpdateGo;
    window.addEventListener('pointerdown', letUpdateGo, { capture: true, once: true });
    input.click();
  }
  function handleInsertAudio() {
    setShowRec(true);
  }
  function handleInsertInline(token) {
    // Inline tokens (e.g. {{ref:…}}) go into the focused textarea at the
    // caret position when possible. The FAB → Inline path is mostly a
    // power-user shortcut; default flow uses block-level cards.
    var info = activeTextareaRef.current;
    if (info && info.idx != null) {
      var idx = info.idx;
      var cur = blocks[idx];
      if (cur && (cur.type === 'p' || cur.type === 'h2' || cur.type === 'quote')) {
        var caret = info.caret != null ? info.caret : (info.el ? info.el.selectionStart : (cur.text || '').length);
        var text = cur.text || '';
        var pad = (caret > 0 && !/\s$/.test(text.slice(0, caret))) ? ' ' : '';
        var newText = text.slice(0, caret) + pad + token + text.slice(caret);
        patchBlock(idx, { text: newText });
        return;
      }
    }
    insertBlockAt(blocks.length - 1, JournalHelpers.newBlock('p', { text: token }));
  }

  // ─── File picker (image) ────────────────────────────────────
  // h1104-16: the reader tapped Done or Back while the photo compressed and saved
  // (a second or two on a budget phone). setBlocks went with the editor, and a
  // stored photo no entry names is swept as an orphan 4 s into the next launch,
  // so the photo was gone. It goes into the stored entry instead, the route
  // deleteBlock's Undo takes past Done: the CURRENT entry, so nothing written
  // since is clobbered. Above a trailing empty paragraph, where the editor would
  // have put it. The entry gone (deleted from the hub): nothing to put it in.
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

  // The photo failed after the reader left, and the entry it kept from the exit
  // prune is still blank: prune it now, as the exit would have (P1-7).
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

  // One or several, one after another: they keep the order they were picked in, and one big picture is in memory at a time.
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
      // Wave-0: only QUOTA-shaped failures belong to StorageHealth — this
      // catch also covers decode/resize failures, and reporting those flipped
      // the app to READONLY with the misleading "storage may be full" toast.
      if (isQuotaError(err) && typeof StorageHealth !== 'undefined') StorageHealth.onWriteFailure(err);
      // Wave-0: was showToast('…') — a bare string; showToast requires opts.id
      // and the call silently no-oped, so the user saw nothing at all.
      showToast({ id: 'vot-toast-journal-image-save', className: 'vot-toast', text: 'Couldn’t save that photo. Try again.', ariaLive: 'assertive' });
    });
  }

  // ─── A take kept while it recorded (lw-data-13) ─────────────
  // A reload or a kill mid-recording leaves the take so far as an unlinked record naming this entry
  // (utils/memo-draft.js). It is offered back here, where it was recorded; the Journal Hub lists it too.
  var _kept = useState(/** @type {any[]} */ ([]));
  var keptMemos = _kept[0]; var setKeptMemos = _kept[1];
  var _keptConfirm = useState(/** @type {string | null} */ (null));
  var keptConfirm = _keptConfirm[0]; var setKeptConfirm = _keptConfirm[1];
  useEffect(function() {
    var gone = false;
    if (!entryId || typeof JournalMediaStore === 'undefined' || !JournalMediaStore.unclaimed) return undefined;
    var look = function() {
      JournalMediaStore.unclaimed(typeof JournalStore.collectAllMediaIds === 'function' ? JournalStore.collectAllMediaIds() : []).then(function(rows) {
        if (gone) return;
        setKeptMemos((rows || []).filter(function(r) { return r.type === 'audio' && r.draftFor === entryId && !takeInHand(r.id); }));
      }).catch(function() { /* a failed read offers nothing; the Hub still lists it */ });
    };
    look();
    window.addEventListener(MEMOS_RECOVERED_EVENT, look);   // a take there was no room for, saved now
    return function() { gone = true; window.removeEventListener(MEMOS_RECOVERED_EVENT, look); };
  }, [entryId, setKeptMemos]);
  // Never a take the entry on screen already holds: the crash-recovery copy (JRNL-1) can carry a
  // finished take's block before the entry save that would link it landed (refuter r2), and
  // Discard there would delete the audio that block plays. Checked each render, after recovery.
  var keptOffer = keptMemos.filter(function(r) {
    return !blocks.some(function(b) { return b && b.mediaId === r.id; });
  });
  // Asked again at the tap, as the Hub does: another window may have deleted it since, or put it in an entry.
  function dropKept(rec) { setKeptMemos(function(list) { return list.filter(function(r) { return r.id !== rec.id; }); }); }
  function addKeptMemo(rec) {
    dropKept(rec);
    JournalMediaStore.get(rec.id).then(function(is) {
      if (is && mountedRef.current) onRecordingSaved({ mediaId: rec.id, duration: is.duration || 0, samples: null });
    }).catch(function() { /* not read: it stays kept, and is offered again */ });
  }
  function discardKeptMemo(rec) {
    setKeptConfirm(null);
    dropKept(rec);
    JournalStore.mediaIdsOnDisk().then(function(disk) {
      if (disk.concat(JournalStore.collectAllMediaIds()).indexOf(rec.id) < 0) return JournalMediaStore.delete(rec.id);
      return undefined;
    }).catch(function() { /* the disk did not say: nothing is deleted, and it is offered again */ });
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
    // A tap on the row can collapse the selection before its click lands: hold the row meanwhile.
    if (fmtPressRef.current) return;
    var s = el.selectionStart, e = el.selectionEnd;
    setFmtSel(function(prev) {
      if (!(e > s)) return null;
      return prev && prev.idx === idx && prev.start === s && prev.end === e ? prev : { idx: idx, start: s, end: e };
    });
  }
  function blurText(idx, e) {
    trackCaret(idx, e.target);
    // Focus moving onto the B / I / Scripture row keeps it; anywhere else ends it.
    var to = e.relatedTarget;
    if (!fmtPressRef.current && !(to && to.closest && to.closest('.jrn-fmt-row'))) { setFmtSel(null); setWriting(''); }
    commitSave();
  }

  // ─── B / I / Scripture (id-datasafe2 161) ────────────────────
  // Marks the selection in the markup the viewer renders (jrnRenderInline);
  // the same button on marked words takes the marks off. The selection comes
  // back over the words, so a second mark can follow.
  function applyFormat(kind) {
    var sel = fmtSel;
    var cur = sel && blocks[sel.idx];
    if (!cur) return;
    var text = cur.text || '';
    var out = JournalHelpers.formatSelection(text, sel.start, sel.end, kind);
    var adding = !!out && out.text.length > text.length;
    if (kind === 'ref' && (!out || (adding && !(typeof parseRefStr === 'function' && parseRefStr(out.text.slice(out.start, out.end)))))) {
      showToast({ id: 'vot-toast-journal-fmt', className: 'vot-toast', text: 'Select a reference first, like John 3:16.', ariaLive: 'polite' });
      return;
    }
    if (!out) return;
    patchBlock(sel.idx, { text: out.text });
    pendingFocusRef.current = { id: cur.id, caret: out.start, end: out.end };
    setFmtSel({ idx: sel.idx, start: out.start, end: out.end });
  }
  // It stands in the bottom bar's place, at the thumb and above the keyboard: under its block it lay far below the
  // words in a long paragraph.
  function formatBar() {
    // Pressing a button, or beside one, must not take focus (and the selection) from the textarea.
    var keep = function(e) { e.preventDefault(); };
    var press = function() { fmtPressRef.current = true; };
    var lift = function() { setTimeout(function() { fmtPressRef.current = false; }, 0); };
    return (
      <div className="jrn-ebar jrn-fmt-row" role="toolbar" aria-label="Mark the selected words"
        onMouseDown={keep} onPointerDown={press} onPointerUp={lift} onPointerCancel={lift}>
        <button type="button" className="jrn-fmt-btn jrn-fmt-bold" onClick={function() { applyFormat('bold'); }} aria-label="Bold" title="Bold">B</button>
        <button type="button" className="jrn-fmt-btn jrn-fmt-italic" onClick={function() { applyFormat('italic'); }} aria-label="Italic" title="Italic">I</button>
        <button type="button" className="jrn-fmt-btn jrn-fmt-ref" onClick={function() { applyFormat('ref'); }} title="Mark as a Scripture reference">Scripture</button>
      </div>
    );
  }
  function focusTextarea(idx, el) {
    activeTextareaRef.current = { idx: idx, el: el, caret: el ? el.selectionStart : 0 };
    setWriting(blocks[idx].id);
  }

  // ─── Writing across parts ───────────────────────────────────
  // Backspace before a paragraph's first letter does what it does on any page: an empty paragraph goes, and one with
  // words joins the text above it. A paragraph that carries marks stays its own part (its marks are keyed to it).
  function joinBack(idx) {
    var arr = blocksRef.current;
    var cur = arr[idx], above = arr[idx - 1];
    if (!cur || !above) return false;
    var words = cur.text || '';
    var aboveIsText = above.type === 'p' || above.type === 'h2';
    if (!aboveIsText && (words || idx === arr.length - 1)) return false;   // below a photo there is always a line to write on
    var eid = entryIdRef.current;
    if (eid && JournalStore.associatedDataSummary(eid, cur.id)) return false;
    var next = arr.slice();
    next.splice(idx, 1);
    if (aboveIsText) {
      var at = (above.text || '').length;
      next[idx - 1] = Object.assign({}, above, { text: (above.text || '') + words });
      pendingFocusRef.current = { id: above.id, caret: at };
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
  // A heading is one line: Enter in it starts the paragraph under it (a pasted heading of several lines splits there too).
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
  // Two photos or cards with nothing between them, or one that opens the page: the space there takes a tap (or Enter) and
  // becomes a line to write on. Text beside it needs none, its own first and last line are there.
  function gapUI(idx) {
    var above = blocks[idx - 1];
    if (arranging || (above && (above.type === 'p' || above.type === 'h2' || above.type === 'quote'))) return null;
    return <button type="button" className="jrn-gap" aria-label="Write here" onClick={function() {
      var para = JournalHelpers.newBlock('p');
      pendingFocusRef.current = { id: para.id, caret: 0 };
      insertBlockAt(idx - 1, para);
    }} />;
  }
  // The title wraps as it does when read. It holds no line breaks: Enter goes on to the words.
  function changeTitle(value) {
    if (value.indexOf('\n') < 0) { setTitle(value); scheduleSave(); return; }
    if (value.replace(/\n/g, '') === title) { focusFirstText(); return; }
    setTitle(value.replace(/\s*\n\s*/g, ' ')); scheduleSave();
  }
  function focusFirstText() {
    var ta = blocksContainerRef.current && blocksContainerRef.current.querySelector('.jrn-block textarea');
    if (ta) { ta.focus(); ta.setSelectionRange(0, 0); }
  }

  // ─── Shared delete affordance ─────────────────────────────
  // Renders a small × in the corner of every editable block. Tap once →
  // a ConfirmStrip banner flips to the top of the block (order: -1 on
  // .jrn-block-confirm keeps that positioning). Audio blocks route
  // through their own onRequestDelete callback (the waveform layout
  // owns the strip), so we don't render a duplicate × on audio.
  // n4-06: a block that holds marks says so before it goes (they go with it).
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

  // ─── Shared drag affordance ─────────────────────────────────
  // A grip in the left gutter of every block (only when there are at
  // least two — a lone block has nowhere to go). Opposite corner from
  // the delete x, mirroring the tab cards' grab-left / destroy-right
  // separation. Grabbing it starts the drag immediately (no long-press).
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
    // Text (p/h2/quote) carries no control while it is written: the page looks as it does when it is read, and a
    // paragraph goes by its own Backspace. A photo, a voice note or a card keeps its ×. Arranging shows every × and handle.
    var isText = b.type === 'p' || b.type === 'h2' || b.type === 'quote';
    var textDeleteUI = arranging && (blocks.length > 1 || b.text || b.cite) ? blockDeleteUI(idx) : null;
    var drawn = isText && b.id !== writing && (b.text || '').search(JRN_MARKS) >= 0;
    var common = {
      key: b.id,
      className: 'jrn-block jrn-block-edit' + (isText ? ' is-text' : '') + (idx === dragIdx ? ' dragging' : ''),
      'data-block-id': b.id,
      ref: setBlockRef(idx)
    };
    if (b.type === 'p' || b.type === 'h2') {
      // Auto-growing textarea via the CSS grid-replica wrapper (.jrn-grow):
      // the wrapper's ::after renders data-rep invisibly in the same grid
      // cell, so the cell is always exactly as tall as the text. No JS
      // measuring — the old per-render height:auto collapse forced a layout
      // at the SHORT height, which clamped the scroller's scrollTop on long
      // entries (the Android "scroll keeps jumping while editing" glitch).
      // id-datasafe 178: every text block invites more and is named by its place, so a screen
      // reader can tell them apart ("Paragraph 3", "Heading 1").
      var sameKind = 0;
      for (var k = 0; k <= idx; k++) if (blocks[k] && blocks[k].type === b.type) sameKind++;
      var invites = idx === 0 || (idx === 1 && begunWithRef.current.has(blocks[0].id)) ? 'Start writing…' : b.type === 'h2' ? 'Heading' : 'Keep writing…';
      return (
        <div {...common}>
          <div className={'jrn-grow ' + (b.type === 'h2' ? 'jrn-grow-h2' : 'jrn-grow-p') + (drawn ? ' is-drawn' : '')} data-rep={b.text || invites}>
            {drawn ? <DrawnWords text={b.text} /> : null}
            <textarea
              className={'jrn-block-textarea' + (b.type === 'h2' ? ' h2' : '')}
              rows={1}
              value={b.text || ''}
              placeholder={invites}
              readOnly={arranging}
              aria-label={(b.type === 'h2' ? 'Heading ' : 'Paragraph ') + sameKind}
              onChange={function(e) { changeText(idx, b, e.target.value); trackCaret(idx, e.target); }}
              onKeyDown={function(e) { textKeyDown(idx, e); }}
              onFocus={function(e) { focusTextarea(idx, e.target); }}
              onSelect={function(e) { trackCaret(idx, e.target); }}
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
            <div className={'jrn-grow jrn-grow-quote' + (drawn ? ' is-drawn' : '')} data-rep={b.text || ''}>
              {drawn ? <DrawnWords text={b.text} /> : null}
              <textarea
                rows={1}
                value={b.text || ''}
                placeholder="Quoted text…"
                readOnly={arranging}
                aria-label="Quoted text"
                onChange={function(e) { patchBlock(idx, { text: e.target.value }); trackCaret(idx, e.target); }}
                onFocus={function(e) { focusTextarea(idx, e.target); }}
                onSelect={function(e) { trackCaret(idx, e.target); }}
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
    // Everything else (letter-card, chapter-card, verse-block, bookmark-card,
    // note-card, journal-card, journal-excerpt, notebook-card) renders via
    // JournalBlockView for parity with the viewer, then gets the unified
    // delete button AND the same left-gutter drag grip as every other block.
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
    // The paper only: a part of the entry takes its own taps. Words still selected were drawn with the mouse, which was let
    // go over the paper: they stay.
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
    // Nothing to write on there (no words at all, or a photo or card stands last): a fresh paragraph under it.
    var newId = JournalHelpers.blockId();
    pendingFocusRef.current = { id: newId, caret: 0 };
    setBlocks(function(arr) { return arr.concat([{ id: newId, type: 'p', text: '' }]); });
    scheduleSave();
  }

  // Drop stale refs when the block count shrinks (delete) so a future
  // drag's rect capture never reads a dead node. Ref callbacks repopulate.
  blockRefs.current.length = blocks.length;

  // Pressing one leaves the caret (and a phone's keyboard) where it is, one with no step left too: a button that is
  // `disabled` hears no press, and the tap past the last step put the keyboard away.
  function stepButton(label, icon, on, dir) {
    return <button type="button" className="bar-action" aria-disabled={steps.indexOf(on) < 0} title={label} aria-label={label}
      onMouseDown={function(e) { e.preventDefault(); }} onClick={function() { step(dir); }}><UiIcon name={icon} /></button>;
  }

  // ─── The bar (mock v2 l-jedit) ──────────────────────────────
  // Done where Back sits (commitSave() first, as before), then the Saved chip, then the
  // entry's own menu when the entry is stored (Pin to the top / Unpin). No gear, no app-wide
  // menu (rule 11): Search, History and Settings left the bar with LibraryNav.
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
          {/* The screen's heading for a screen reader's heading list; the title
              field below is what the eye reads as one (sr-only paints nothing). */}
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
              var len = JournalHelpers.formatDuration ? JournalHelpers.formatDuration(rec.duration || 0) : '';
              return (
                <div className="jrn-unclaimed-row" key={rec.id}>
                  <span className="jrn-unclaimed-when">{'The voice note you were recording is still here' + (len ? ' (' + len + ').' : '.')}</span>
                  {keptConfirm === rec.id ? (
                    <ConfirmStrip
                      className="jrn-unclaimed-confirm"
                      question="Delete this voice note?"
                      yesLabel="Yes, delete"
                      onCancel={function() { setKeptConfirm(null); }}
                      onConfirm={function() { discardKeptMemo(rec); }}
                    />
                  ) : (
                    <span className="jrn-unclaimed-actions">
                      <button type="button" className="ui-btn is-primary is-small" onClick={function() { addKeptMemo(rec); }}>Add it</button>
                      <button type="button" className="ui-btn is-small" onClick={function() { setKeptConfirm(rec.id); }}>Delete</button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ) : null}
        <div ref={blocksContainerRef} className={'jrn-blocks jrn-body-surface' + (arranging ? ' is-arranging' : '')}>
          {blocks.map(function(b, idx) { return renderEditableBlock(b, idx); })}
        </div>
      </div>
      {/* mock v2 l-jedit: Insert and the three quick picks along the bottom (the + FAB is gone). */}
      {showRec ? null : arranging ? (
        <div className="jrn-ebar">
          <span className="jrn-ebar-say">{blocks.length > 1 ? 'Drag a part by its handle to move it.' : 'Tap × to delete a part.'}</span>
          <button type="button" className="ui-btn is-primary is-small" onClick={function() { setArranging(false); }}>Done</button>
        </div>
      ) : fmtSel ? formatBar() : (
        <div className="jrn-ebar" role="toolbar" aria-label="Add to the entry"
          onMouseDown={function(e) { if (e.target === e.currentTarget) e.preventDefault(); }}>
          {/* pressed beside the buttons (the second of a double click on New entry), it leaves the caret where it is */}
          <button type="button" className="ui-btn is-primary is-small jrn-ebar-insert" onClick={openInsertSheet}><UiIcon name="plus" size="sm" />Insert</button>
          <button type="button" className="ui-btn is-small" onClick={handleInsertImage}><UiIcon name="img" size="sm" />Photo</button>
          <button type="button" className="ui-btn is-small jrn-ebar-voice" onClick={handleInsertAudio}><UiIcon name="mic" size="sm" />Voice</button>
          {/* intuit-fix #68: Excerpt is an icon with its name, so the four fit at 360 px (it is also inside Insert) */}
          <button type="button" className="ui-btn is-small jrn-ebar-excerpt" aria-label="Excerpt" title="Excerpt" onClick={function() { openJournalLinkPicker('excerpt', handleBlockInsert); }}><UiIcon name="quote" size="sm" /></button>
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
          onInsertInline={handleInsertInline}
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
