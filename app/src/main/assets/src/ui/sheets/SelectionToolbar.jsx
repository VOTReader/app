/* ═══════════════════════════════════════════════════════════════════════
   SelectionToolbar — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { uncoveredLine } from '../../renderer/mark-overlap.js';
import { copyNow, shareText, shareLinkSetting, LINK_NAME, offerOtherLink } from '../../utils/copy-share.js';
import { CopyFallbackSheet } from './CopyFallbackSheet.jsx';
import { AnswersCardSheet } from './AnswersCardSheet.jsx';
import { VerseSheet } from './VerseSheet.jsx';
import { partsOf } from '../../utils/verse-about.js';
import { useLettersCiting } from '../../hooks/use-letters-citing.js';
import { answersIsTopicKey, answersCardFor, answersCardWords } from '../../utils/answers-extras.js';
import { answersIndexOf } from '../../utils/answers-search.js';
import { _bookmarkSourceLabel } from '../../utils/bookmark-source.js';
import { isVerseKey, passageCopy, passageLabel, passageSourceFor, editionOf, plainText } from '../../utils/passage-copy.js';
import { sharedText, canSwapLink, canCite } from '../../utils/share-ending.js';
import { readingBlocksIn, readingRange } from '../../utils/reading-range.js';
import { listenFromTarget, startListenFrom } from '../../utils/listen-from.js';
// A dragged selection stays in the reading column and scrolls it gently at the edges (rs1); the bottom dock's top.
import { startSelectionDrag, selectionDragging, columnShifted, liveColumnOf, caretAt, appleTouch } from './selection-drag.js';
import { hasWordChar, nearestWordRange } from './selection-word.js';
import { UiIcon } from '../components/UiIcon.jsx';
import { hasRoom, useNearWords } from '../components/near.js';
import { offerFocusReturn, focusPlace } from '../../utils/focus-return.js';
import { onPassageChosen, openPassage, stepPassage, passageSteps, passageUnit, passageWords, tapPassage, choosePassages } from '../../utils/passage-pick.js';
import { verseAt, versesOfMark, holdBetweenLines, tapOpensVerse, ROLLING_MS, TAP_MS } from './verse-tap.js';
import { DOUBLE_TAP_MS, MAX_TAP_DISTANCE_PX, FULLSCREEN_GESTURE_EVENT } from '../../utils/fullscreen-gesture-event.js';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { countOf } from '../../utils/download-tree.js';
import { tongueOf } from '../../utils/book-category.js';
import { offsetIn } from '../components/ReadAlongHighlight.jsx';

/** lw-check-6: the verse (or reading block) a selection starts in. The toolbar goes with the selection as its Note or
 *  Link sheet opens; the sheet's focus trap gives focus back here, not to <body> (TalkBack said only "Webview").
 *  @param {any} info selInfo @returns {HTMLElement | null} */
function selectionPlace(info) {
  if (!info || typeof document === 'undefined') return null;
  const c = info.hlKey
    ? document.querySelector('[data-hl-key="' + String(info.hlKey).replace(/"/g, '\\"') + '"]')
    : (info.multiContainers && info.multiContainers[0]) || null;
  return c ? /** @type {HTMLElement} */ (c.closest('.verse') || c) : null;
}
// The chrome list is shared with applyDOMHighlights' re-anchor (v05-02): what the recorder leaves out, the re-finder must too.
import { ANNOTATION_CHROME } from '../../renderer/anchor-view.js';
import { snapshotGroups, offerUndoRemoved, offerUndoAdded } from '../../utils/annotation-undo.js';
import { byHand } from '../../utils/device-word.js';

/** Does the page show this verse in Hebrew or Greek? Its own lang says so: the Study Bible's Matthew, and a verse whose
 *  edition is still on its way, are in English under the same setting. @param {string} key */
const isOriginal = (key) => !!document.querySelector(['he', 'el'].map((l) => '[lang=' + l + '] [data-hl-key="' + key + '"]').join());

/** The Undo toast's word for a new mark (U06.2). @param {string} kind */
const markedLabel = (kind) => (kind === 'underline' ? 'Underlined' : kind === 'squiggle' ? 'Wavy underline added' : 'Highlighted');

/** True when `n`'s nearest ancestor inside `container` is footnote/note/link/
    bookmark decoration chrome (marker digit or icon glyph), not reading text.
    hlDisplayText skips these so a stored annotation's `text` matches
    computeAndShow's own .fn-ref/.hl-note-icon strip of selInfo.text — the
    caller still advances its running offset over the skipped node, so
    container-textContent coordinates (what computeOffset/applyDOMHighlights
    index, footnote digits included) never shift. */
function isAnnotationChrome(n, container) {
  var el = n.parentElement;
  while (el && el !== container) {
    if (el.matches && el.matches(ANNOTATION_CHROME)) return true;
    el = el.parentElement;
  }
  return false;
}

/** Focus to `el`, and the chosen words stay chosen. Safari lets go of a selection as soon as something that does not hold it
    takes the focus (WebKit, clearSelectionIfNeeded): the toolbar rose, took the focus, had no words any more and left again
    (Brianna, 12-23). @param {HTMLElement} el */
function focusKeepingWords(el) {
  const sel = window.getSelection();
  const was = sel && sel.rangeCount && !sel.isCollapsed ? { a: sel.anchorNode, ao: sel.anchorOffset, f: sel.focusNode, fo: sel.focusOffset } : null;
  el.focus({ preventScroll: true });
  if (sel && was && was.a && was.f && (!sel.rangeCount || sel.isCollapsed)) sel.setBaseAndExtent(was.a, was.ao, was.f, was.fo);
}

/** AOGCG O6: the Answers topic paragraph a selection starts in, or null off Answers.
    @param {any} selInfo
    @returns {{ id: string, index: number } | null} */
function answersCardKey(selInfo) {
  if (!selInfo || typeof ANSWERS === 'undefined') return null;
  const key = selInfo.hlKey || (selInfo.multiSpans && selInfo.multiSpans[0] ? selInfo.multiSpans[0].key : '');
  return answersIsTopicKey(ANSWERS, key);
}

/** The Answers card for a selection: its words with the citation and date of the passage they are from, or null off
    Answers. @param {any} selInfo @param {string} words */
function answersCardOf(selInfo, words) {
  const k = answersCardKey(selInfo);
  if (!k) return null;
  const entry = ANSWERS.find((/** @type {any} */ e) => e.id === k.id);
  const item = answersIndexOf(ANSWERS).find((t) => t.entry === entry);
  const meta = typeof ANSWERS_META !== 'undefined' && ANSWERS_META ? ANSWERS_META[k.id] : null;
  return answersCardFor(entry, item, k.index, words, meta && meta.sections);
}

/** Where a held Share's "With title and date" says the words are from: the selection's source, with the date an Answers
    passage's header gives (a letter's own is in its citation already). @param {any} selInfo */
function datedSource(selInfo) {
  const src = selInfo && selInfo.share ? selInfo.share.source : null;
  if (!src || src.citation !== src.place) return src;
  const card = answersCardOf(selInfo, '');
  // the card names the passage the selection starts in: its date is this source's only when both name the same letter
  return card && card.date && card.cite.includes(src.title) ? { ...src, citation: src.citation + ' · ' + card.date } : src;
}

/** The verses a selection is in: "John 3:16", "John 3:16-18"; `parts`: the same, a part per chapter; `whole`: every
    word of them. Null off Scripture.
    @param {any} selInfo @returns {{ label: string, first: string, parts: import('../../utils/verse-about.js').VersePart[], whole: boolean } | null} */
function versesOf(selInfo) {
  const spans = !selInfo ? [] : selInfo.hlKey ? [{ key: selInfo.hlKey, start: selInfo.start, end: selInfo.end }] : selInfo.multiSpans || [];
  const verses = spans.filter((/** @type {any} */ s) => isVerseKey(s.key));
  if (!verses.length) return null;
  const a = verses[0], b = verses[verses.length - 1];
  const box = b.container || document.querySelector('[data-hl-key="' + CSS.escape(b.key) + '"]');
  const whole = verses.length === spans.length && a.start === 0 && !!box && !(box.textContent || '').slice(b.end).trim();
  return { label: passageLabel(a.key, b.key), first: a.key, parts: partsOf(verses.map((/** @type {any} */ s) => s.key)), whole };
}

/** The Scripture Web's door for a selection (the navigation stream, w3; the digest's A2): a Bible
    verse opens the web on the selection's first verse (at the foot of its related verses, VerseSheet), a letter,
    entry or study chapter opens its scriptures (letter mode). The routes
    say whether the page has one (window.__openScriptureWeb's check, screen-routes.jsx); null when
    it has none, or nothing registered the bridge.
    @param {any} selInfo
    @returns {{ start: any, label: string } | null} */
function webDoorOf(selInfo) {
  const open = typeof window !== 'undefined' ? /** @type {any} */ (window).__openScriptureWeb : null;
  if (!selInfo || typeof open !== 'function') return null;
  const key = selInfo.hlKey || (selInfo.multiSpans && selInfo.multiSpans[0] ? selInfo.multiSpans[0].key : '') || '';
  const m = /^bible:([^:]+):(\d+):(\d+)$/.exec(key);
  if (m) {
    const start = { verse: { bookId: m[1], chapter: Number(m[2]), verse: Number(m[3]) } };
    return open(start, { check: true }) ? { start, label: '' } : null;
  }
  if (/^(letter|wtlb):/.test(key)) {
    // r-sel: half the pair row; it reads for a letter and an Answers topic alike. intuit-fix #47: "Scriptures it cites"
    // says what opens (was "Its Scriptures")
    return open('this-letter', { check: true }) ? { start: 'this-letter', label: 'Scriptures it quotes' } : null;
  }
  return null;
}

/* The reference a shared passage carries (passageLabel: "John
   3:16-18", "John 3:36-4:2") and the reader's translation after it
   (translationTag, n6-10) live in utils/passage-copy.js with Copy's: one
   definition of how a passage is named. */

function hlDisplayText(container, tcText, start, end) {
  if (!container) return tcText.slice(start, end);
  var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  var off = 0, parts = [], prevBlock = null;
  while (walker.nextNode()) {
    var n = walker.currentNode;
    var nLen = n.textContent.length;
    var nEnd = off + nLen;
    if (nEnd > start && off < end && !isAnnotationChrome(n, container)) {
      var block = n.parentElement;
      while (block && block !== container && block.tagName !== 'DIV' && block.tagName !== 'P') block = block.parentElement;
      if (prevBlock && block !== prevBlock) parts.push('\n');
      prevBlock = block;
      parts.push(n.textContent.slice(Math.max(0, start - off), Math.min(nLen, end - off)));
    }
    off = nEnd;
  }
  return parts.join('') || tcText.slice(start, end);
}

/** Two ranges over the same boundary points.
    @param {Range | null | undefined} a @param {Range | null | undefined} b */
function sameRange(a, b) {
  return !!a && !!b && a.startContainer === b.startContainer && a.startOffset === b.startOffset
    && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
}

/** FIXC: how far the reading column must scroll so the selected words, and the end handle Android hangs under
    their last line, show above the docked sheet (r-sel docks it at the foot, about 320 px tall at 412x915, so a
    long-press in the lower part of the screen raised it over the very words it acts on). `pad` is the part of
    that scroll the column cannot make (the chapter's last lines): extra room at its foot while the sheet is up.
    Nothing moves when the words already clear the sheet, or when their end is off the screen (a select-all):
    the page moves only to show what the finger just chose.
    @param {{ selTop: number, selBottom: number, sheetTop: number, viewportH: number, lineH: number, maxScrollDown: number }} a
    @returns {{ scroll: number, pad: number }} */
export function selectionClearance({ selTop, selBottom, sheetTop, viewportH, lineH, maxScrollDown }) {
  const gap = Math.min(Math.max(lineH, 32), 80);   // the end handle hangs about a line under the words
  const need = Math.ceil(selBottom + gap - sheetTop);
  if (need <= 0 || selBottom > viewportH || selBottom < selTop) return { scroll: 0, pad: 0 };
  return { scroll: need, pad: Math.max(0, need - Math.max(0, Math.floor(maxScrollDown))) };
}

/** A raised toolbar steps aside while its selection is being changed (a
    handle drag, Shift+arrows) and comes back this long after it settles. */
const SETTLE_MS = 350;
/** The computer's player stands beside the page (use-audio-follow.js DESK_ID): open, it is in nobody's way. */
const BESIDE_ID = 'audio-manager-sheet';
/** After a lift, the toolbar waits for the page to be this still (no scroll
    for this long) before it rises: a finger scroll ends in a fling. */
const STILL_MS = 100;
/** ...but never longer than this many waits (1.5 s): it always comes back. */
const STILL_WAITS = 15;
/** Holding Share this long offers the website link too (cp2), a little
    sooner than Android's own long-press (about 500 ms). */
const SHARE_HOLD_MS = 450;

/** What the toolbar is called: the chosen words, then what it is. In its name, not its description: TalkBack on the S22
    leaves a description out. @param {any} info */
function selectionName(info) {
  const words = passageWords(info);
  return (words ? words + (/[.!?…]["”’)]*$/.test(words) ? ' ' : '. ') : '') + 'Text selection actions';
}

/** The toolbar's first row (utils/passage-pick.js): from one word to the whole verse, on to the next, and the next as
    well. For the voice and the keyboard: drawn only while the keyboard is on it or once a step was taken (app.css
    .sel-steps: a press by TalkBack is no keyboard's, and the row folded away under it), since a finger drags the handles. The line over it says the chosen words again after each step (aria-live without role="status":
    TalkBack says "status" for an empty one).
    @param {{ info: any, said: boolean, onStep: (step: 'whole' | 'next' | 'prev' | 'more') => void }} props */
function PassageSteps({ info, said, onStep }) {
  const at = React.useMemo(() => { try { return passageSteps(info); } catch (_e) { return null; } }, [info]);
  // "Whole verse" stays once it was offered: pressing it must not take the button from under the focus.
  const part = React.useRef(false);
  if (at && !at.whole) part.current = true;
  const unit = passageUnit(info), words = passageWords(info);
  if (!at) return null;
  const button = (/** @type {'whole' | 'next' | 'prev' | 'more'} */ step, /** @type {string} */ label, /** @type {boolean} */ off) => (
    <button type="button" className="ui-btn is-small" data-step={step} aria-disabled={off || undefined} onClick={off ? undefined : () => onStep(step)}>{label}</button>
  );
  return (
    <div className={'sel-steps' + (said ? ' is-open' : '')} role="group" aria-label={'Choose another ' + unit}>
      <span className="sr-only" aria-live="polite">{said ? words : ''}</span>
      {part.current ? button('whole', 'Whole ' + unit, at.whole) : null}
      {button('prev', 'Previous ' + unit, !at.prev)}
      {button('next', 'Next ' + unit, !at.next)}
      {button('more', 'Add the next ' + unit, !at.next)}
    </div>
  );
}

/** What a held Share offers, above the actions: the app's link, the website's (cp2), and the letter's title and date
    over the website's link. Each is null when this passage has no such choice. Escape and Android Back close it (the
    registry).
    @param {{ onApp: (() => void) | null, onSite: (() => void) | null, onCite: (() => void) | null, citeLabel: string, onCancel: () => void }} props */
function ShareLinkChoice({ onApp, onSite, onCite, citeLabel, onCancel }) {
  const id = React.useId();
  useModalRegistry({ id: 'share-link-choice:' + id, dismiss: onCancel });
  return (
    <div className="sel-toolbar-row sel-link-choice" role="group" aria-label="What to share with">
      {onApp ? <button type="button" className="sel-link-choice-btn" onClick={onApp}>App link</button> : null}
      {onSite ? <button type="button" className="sel-link-choice-btn" onClick={onSite}>Website link</button> : null}
      {onCite ? <button type="button" className="sel-link-choice-btn" onClick={onCite}>{citeLabel}</button> : null}
      <button type="button" className="sel-link-choice-cancel" onClick={onCancel} aria-label="Cancel">Cancel</button>
    </div>
  );
}


/** The recolour step of applyHighlight: what happens to the groups whose range
    exactly matches the new selection. A recolour never deletes a note (sr14,
    sweep batch 2026-10-14 #0: notes are keyed by groupId, and removing the group
    with its note emptied My Notes of it). An unnoted group is replaced, as
    before. A noted group whose marks ARE the new marks takes the new style and
    colour in place, as the mark's own recolour chip does (AnnotationActionChip),
    so its id and note survive. A noted group that only partly matches (a wider
    selection, or a note running past it) is left as it is: the new mark, made
    after it, paints over it and the note's icon stays.
    @param {Set<string>} groupIds  exact-range matches, read before any change
    @param {{ key: string, start: number, end: number }[]} planned  the new group's marks
    @param {'highlight' | 'underline' | 'squiggle' | 'note'} kind @param {string} color
    @returns {boolean} true when a noted group took the style (make no new group) */
function recolourExactGroups(groupIds, planned, kind, color) {
  let restyled = false;
  groupIds.forEach(function(gid) {
    if (!(typeof NoteStore !== 'undefined' && NoteStore.get(gid))) {
      AnnotationStore.removeGroup(gid);
      return;
    }
    const segs = AnnotationStore.getByGroup(gid);
    const same = planned.length > 0 && segs.length === planned.length && planned.every(function(p) {
      return segs.some(function(s) { return s.key === p.key && s.ann.start === p.start && s.ann.end === p.end; });
    });
    if (!same) return;
    AnnotationStore.convertGroup(gid, kind);
    AnnotationStore.recolorGroup(gid, color);
    NoteStore.update(gid, { color: color });
    restyled = true;
  });
  return restyled;
}

/** `onNavigate` opens a place named by an endpoint (use-navigate-to-link.js); without it a verse has no lists around it.
 *  @param {{ onLinkRequest: any, onNoteRequest: any, onNavigate?: (endpoint: any, meta: any) => void }} props */
export function SelectionToolbar({ onLinkRequest, onNoteRequest, onNavigate }) {
  const [visible, setVisible] = React.useState(false);
  // cp1 sweep: true while a RAISED toolbar's selection is being changed — the
  // toolbar fades out of the way until the selection settles (SETTLE_MS).
  const [adjusting, setAdjusting] = React.useState(false);
  const visibleRef = React.useRef(false);
  visibleRef.current = visible;
  // The range the raised toolbar was computed for. Its own selectionchange
  // can arrive AFTER the raise (a long-press dispatches contextmenu before the
  // queued selectionchange): that is not the selection changing.
  const shownRangeRef = React.useRef(/** @type {Range | null} */ (null));
  const [selInfo, setSelInfo] = React.useState(null); // { hlKey, start, end, text, copyText, existingHl, multiVerse, listen }
  const [activeStyle, setActiveStyle] = React.useState('highlight'); // 'highlight' | 'underline'
  // Confirm-strip mode for the ✕ remove button. Resets whenever the
  // selection changes so a fresh selection always lands on the normal
  // toolbar (not an inherited mid-confirm state from a prior selection).
  const [confirmingRemove, setConfirmingRemove] = React.useState(false);
  // ANN2: how many of the overlapping highlights carry a NoteStore body — computed
  // when the ✕ is pressed — so the confirm can disclose that removing also deletes
  // the note text (removeHighlight calls NoteStore.remove per group).
  const [removeNoteCount, setRemoveNoteCount] = React.useState(0);
  // A15: the passage a Copy / Share could not deliver ({ text, verb }), kept
  // on screen by CopyFallbackSheet after the toolbar itself has closed.
  const [copyFallback, setCopyFallback] = React.useState(/** @type {{ text: string, verb: 'copy' | 'share' } | null} */ (null));
  // AOGCG O6: the share card a passage of an Answers topic became, its sheet open once the toolbar has closed.
  const [card, setCard] = React.useState(/** @type {import('../../utils/answers-extras.js').AnswersCard | null} */ (null));
  // What stands around the verses that were chosen (VerseSheet), open once the toolbar has closed.
  const [about, setAbout] = React.useState(/** @type {{ tab: string, label: string, parts: any[], edition: string, offset?: number, web: any } | null} */ (null));
  // Back from a verse or a letter opened in that sheet opens it again where it was left (reopenFrom, use-from-letter-stack.js).
  React.useEffect(() => {
    const again = (/** @type {any} */ e) => setAbout(e.detail);
    window.addEventListener('vot:verse-sheet', again);
    return () => window.removeEventListener('vot:verse-sheet', again);
  }, []);
  const verses = React.useMemo(() => versesOf(selInfo), [selInfo]);
  const { letters: quoting } = useLettersCiting(visible && verses ? verses.parts : null);
  // cp2: holding Share (or right-clicking it, or its context-menu key) offers
  // the website link too; a tap sends the app's.
  const [choosingLink, setChoosingLink] = React.useState(false);
  const shareHoldRef = React.useRef(/** @type {ReturnType<typeof setTimeout> | null} */ (null));
  const shareHeldRef = React.useRef(false);
  // A new selection drops a pending Share hold too, so its row never opens over the next passage (cl1 review).
  React.useEffect(() => {
    setConfirmingRemove(false); setChoosingLink(false);
    if (shareHoldRef.current) { clearTimeout(shareHoldRef.current); shareHoldRef.current = null; }
    shareHeldRef.current = false;
  }, [selInfo]);
  // The row closing forgets the hold: Android may send no click after a long-press, and a later
  // keyboard or TalkBack Share (a click with no pointerdown) must not be swallowed (cl1 review).
  React.useEffect(() => { if (!choosingLink) shareHeldRef.current = false; }, [choosingLink]);

  // W1.5(a.2) — register with the central modal registry while the toolbar
  // is visible so Escape dismisses the selection (via __hideSelectionToolbar's
  // setVisible + clear-selection routine) instead of firing back-nav. The
  // toolbar is ALWAYS MOUNTED (the AppShellSheets parent doesn't gate it),
  // so the registration is gated on `visible` state instead.
  useModalRegistry({
    id: 'selection-toolbar',
    dismiss: () => {
      setVisible(false);
      try { const s = window.getSelection(); if (s) s.removeAllRanges(); } catch (_e) { /* DOM access — element may not exist or API unsupported */ }
    },
    active: visible,
  });
  const toolbarRef = React.useRef(null);
  // lw-check-7 #8 (TalkBack): an action that closes the toolbar (a colour, Copy, Remove) took the focused button
  // with it, and focus fell to <body> ("Webview"). Focus that was in the toolbar as it closed goes to the verse
  // it was about, unless something else took it (the Note and Link sheets do).
  const focusInRef = React.useRef(false);
  const placeInfoRef = React.useRef(null);
  // A step (Next verse) chooses other words with the focus still on its button: the place is theirs, not the first ones'.
  React.useEffect(() => { if (visible && focusInRef.current) placeInfoRef.current = selInfo; }, [visible, selInfo]);
  React.useEffect(() => {
    if (visible || !focusInRef.current) return undefined;
    focusInRef.current = false;
    const info = placeInfoRef.current;
    const t = setTimeout(() => {
      const a = document.activeElement;
      if (a && a !== document.body) return;
      const place = selectionPlace(info);
      if (place) focusPlace(place);
    }, 0);
    return () => clearTimeout(t);
  }, [visible]);
  // Raised without a mouse (12-22), the toolbar takes focus: under TalkBack a double-tap-and-hold on a verse raised it
  // without a word, at the far end of the page's order. A finger sees no difference (no ring without a keyboard). The
  // mouse's and Shift+arrows' selections leave focus where it is, and so does a finger's on an iPhone: there the words and
  // their handles are Safari's own, and it lets go of them with the focus (focusKeepingWords chooses them again, for the steps).
  const handRef = React.useRef('');                                                      // the last pointer's type
  const takeFocusRef = React.useRef(/** @type {'' | 'sheet' | 'steps'} */ (''));
  const raiseRef = React.useRef(/** @type {(() => void) | null} */ (null));               // computeAndShow, below
  const [said, setSaid] = React.useState(false);                                          // a step was taken: say what is chosen now
  React.useEffect(() => {
    const how = takeFocusRef.current;
    takeFocusRef.current = '';
    const el = /** @type {HTMLElement | null} */ (toolbarRef.current);
    if (!visible) { setSaid(false); return; }
    if (!how || !el || (how === 'sheet' && appleTouch(window))) return;
    const to = /** @type {HTMLElement} */ ((how === 'steps' && el.querySelector('.sel-steps [data-step="next"]:not([aria-disabled])')) || el);
    focusKeepingWords(to);
  }, [visible]);
  React.useEffect(() => {
    onPassageChosen(() => { takeFocusRef.current = 'steps'; setSaid(true); if (raiseRef.current) raiseRef.current(); });
    // Focus comes back to the verse it was about (above): Enter there raises the toolbar for it again.
    const onEnter = (/** @type {KeyboardEvent} */ e) => {
      const on = e.target instanceof Element ? e.target : null;
      if (e.key !== 'Enter' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !on || on.getAttribute('role') || !on.matches('.verse[tabindex], [data-hl-key][tabindex]')) return;
      const own = on.matches('[data-hl-key]') ? on : on.querySelector('[data-hl-key]');
      if (openPassage(own)) e.preventDefault();
    };
    document.addEventListener('keydown', onEnter);
    return () => { onPassageChosen(null); document.removeEventListener('keydown', onEnter); };
  }, []);
  /** @param {'whole' | 'next' | 'prev' | 'more'} step */
  const takeStep = (step) => {
    if (!stepPassage(step, selInfo)) return;
    setSaid(true);
    suppressRef.current = false;   // this press changes the words itself: held back, the old ones were said first
    if (raiseRef.current) raiseRef.current();
  };
  // The toast lane sits just above this sheet while it is up (app.css body:has(.sel-toolbar)): --sel-sheet-h is how far
  // its top edge is from the bottom of the window (hub 11-16, sweep item 4 follow-up). No effect deps: the sheet mounts
  // and unmounts with the selection.
  React.useEffect(() => {
    const el = /** @type {HTMLElement | null} */ (toolbarRef.current);
    if (!el || typeof ResizeObserver === 'undefined' || hasRoom()) return undefined;   // by the words, not at the foot
    const set = () => { document.body.style.setProperty('--sel-sheet-h', Math.max(0, Math.round(window.innerHeight - el.getBoundingClientRect().top)) + 'px'); };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => { ro.disconnect(); document.body.style.removeProperty('--sel-sheet-h'); };
  });
  const suppressRef = React.useRef(false);
  // What a tap chose (verse-tap.js): its verse, its words, and when. While that sheet is up a tap on another verse moves it there, and
  // the page scrolls under the sheet. Any other selection ends it (computeAndShow). `back`: the page's place before it
  // made room for the sheet, for a double tap that meant full screen.
  const pickRef = React.useRef(/** @type {{ first: Node, words: string, at: number, back: { col: HTMLElement, top: number } | null } | null} */ (null));
  const selInfoRef = React.useRef(/** @type {any} */ (null));
  selInfoRef.current = selInfo;

  /**
   * Characters before `node` in the container's text, walking the same
   * SHOW_TEXT order that applyDOMHighlights indexes by.
   *
   * The walk stops at the first text node that is `node` itself or comes
   * after its start in document order (a descendant counts: the DOM reports
   * it as FOLLOWING too). sweep v49: an element was found by "contains the
   * walker's node", which a child with no text (a WTLB <br>, an SVG-only link
   * or note icon) never does, so the boundary before it fell through to the
   * container's whole length and a highlight ran to the paragraph's end.
   */
  const textPosBefore = React.useCallback((container, node) => {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    let charPos = 0;
    while (walker.nextNode()) {
      const cur = walker.currentNode;
      if (cur === node || (node.compareDocumentPosition(cur) & Node.DOCUMENT_POSITION_FOLLOWING)) return charPos;
      charPos += cur.textContent.length;
    }
    return charPos;   // no text at or after `node`: it sits at the end
  }, []);

  /**
   * Character offset of a Range boundary within a data-hl-key container.
   *
   * annotation-selection-8: a Range boundary is NOT always a text node, and
   * when it is an element its `offset` is a CHILD INDEX, not a character
   * offset — that is the DOM spec, and it is what `Range.selectNodeContents()`
   * and Chrome's triple-click both produce. The old walker only ever compared
   * against text nodes, so an element boundary matched nothing and fell
   * through to `charPos + offset` — the container's WHOLE length plus a child
   * index. A 12-character paragraph selected whole reported [12, 13): an empty
   * range past the end, so triple-clicking a paragraph and highlighting it
   * annotated nothing while looking like it worked.
   *
   * Both boundary kinds resolve through the same `textPosBefore`, so there is
   * one definition of "where is this in the text" rather than two.
   */
  const computeOffset = React.useCallback((container, node, offset) => {
    if (node && node.nodeType === 1) {
      const kids = node.childNodes;
      // Before child i, or — when the index is past the last child, which is
      // what selectNodeContents produces for the END boundary — after all of
      // this element's text.
      return (offset < kids.length)
        ? textPosBefore(container, kids[offset])
        : textPosBefore(container, node) + node.textContent.length;
    }
    return textPosBefore(container, node) + offset;
  }, [textPosBefore]);

  // Find the data-hl-key container for a DOM node
  const findHlContainer = React.useCallback((node) => {
    let el = node.nodeType === 3 ? node.parentElement : node;
    while (el && !el.dataset.hlKey) el = el.parentElement;
    return el;
  }, []);

  // Track whether the pointer/finger is currently down (drag in progress)
  const dragRef = React.useRef(false);
  // Debounce timer for selectionchange → show (handle-drag scenario)
  const selChangeTimerRef = React.useRef(null);
  // The toolbar press's end listeners (W54), held so an unmount mid-press takes them off the document.
  const pressEndsRef = React.useRef(/** @type {Set<() => void>} */ (new Set()));
  React.useEffect(() => {
    const ends = pressEndsRef.current;   // one Set for the toolbar's life
    return () => {
      for (const end of ends) {
        document.removeEventListener('pointerup', end, true);
        document.removeEventListener('pointercancel', end, true);
      }
      ends.clear();
    };
  }, []);
  // Track tap target and position for tap-on-mark detection
  const tapTargetRef = React.useRef(null);
  const tapPosRef = React.useRef({ x: 0, y: 0 });

  // Expose a hide bridge so the App-level navigation effect can dismiss
  // the toolbar when the user leaves the screen — otherwise the
  // always-mounted toolbar would persist with a stale selInfo anchored
  // to a hlKey that no longer exists.
  React.useEffect(() => {
    window.__hideSelectionToolbar = () => {
      setVisible(false);
      try { const s = window.getSelection(); if (s) s.removeAllRanges(); } catch (_e) { /* DOM access — element may not exist or API unsupported */ }
    };
    return () => { window.__hideSelectionToolbar = null; };
  }, []);

  // FIXC: the docked sheet keeps the selected words in sight. Before the raised sheet paints (and again after each
  // settled handle drag, which hands it a new selInfo), the reading column scrolls the words and their end handle
  // clear of its top; at a chapter's foot the column first gets the room it lacks, given back when the sheet goes.
  // One write, at the raise, after the finger has lifted (the toolbar raises only then), so it fights no other
  // scrollTop writer; the old placement pass wrote the same way (its near-top assist).
  const padRef = React.useRef(/** @type {{ col: HTMLElement, was: string, base: number, extra: number } | null} */ (null));
  const unpad = React.useCallback(() => {
    const p = padRef.current;
    if (p) { p.col.style.paddingBottom = p.was; padRef.current = null; }
  }, []);
  React.useLayoutEffect(() => {
    if (!visible || !selInfo || hasRoom()) { unpad(); return; }   // with room the sheet stands clear of the words itself
    const el = /** @type {HTMLElement | null} */ (toolbarRef.current);
    const h = el ? el.offsetHeight : 0;
    if (!h) return;
    try {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const col = /** @type {HTMLElement | null} */ (liveColumnOf(range.endContainer));
      if (!col) return;
      const rect = range.getBoundingClientRect();
      if (!rect || (!rect.width && !rect.height)) return;
      const vh = window.innerHeight;
      const block = findHlContainer(range.endContainer);
      const lh = block ? parseFloat(getComputedStyle(block).lineHeight) : NaN;
      const { scroll, pad } = selectionClearance({
        selTop: rect.top, selBottom: rect.bottom, sheetTop: vh - h, viewportH: vh,
        lineH: lh > 0 && isFinite(lh) ? lh : 28, maxScrollDown: col.scrollHeight - col.clientHeight - col.scrollTop,
      });
      if (!scroll) return;
      if (pad) {
        if (!padRef.current || padRef.current.col !== col) {
          unpad();
          padRef.current = { col, was: col.style.paddingBottom, base: parseFloat(getComputedStyle(col).paddingBottom) || 0, extra: 0 };
        }
        const p = padRef.current;
        p.extra += pad;
        col.style.paddingBottom = (p.base + p.extra) + 'px';
      }
      const pick = pickRef.current;
      if (pick && !pick.back) pick.back = { col, top: col.scrollTop };
      if (pick && col.scrollTo) col.scrollTo({ top: col.scrollTop + scroll, behavior: scrollBehavior() });
      else { const was = col.scrollTop; col.scrollTop += scroll; columnShifted(col, col.scrollTop - was); }
    } catch (_e) { /* the selection went mid-frame: nothing to clear */ }
  }, [visible, selInfo, findHlContainer, unpad]);
  React.useEffect(() => unpad, [unpad]);
  // The second tap of a double tap (full screen) must reach the page, not the sheet the first one raised under it.
  React.useLayoutEffect(() => {
    const el = /** @type {HTMLElement | null} */ (toolbarRef.current);
    const left = visible && el && pickRef.current && handRef.current !== 'mouse' ? DOUBLE_TAP_MS - (performance.now() - pickRef.current.at) : 0;
    if (!el || left <= 0) return undefined;
    el.style.pointerEvents = 'none';
    const t = setTimeout(() => { el.style.pointerEvents = ''; }, left);
    return () => { clearTimeout(t); el.style.pointerEvents = ''; };
  }, [visible]);
  // In a window with room the sheet stands by the words instead, and goes with them as the page scrolls (near.js).
  useNearWords(toolbarRef, visible, () => {
    const sel = window.getSelection();
    const r = sel && !sel.isCollapsed && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
    return r && (r.width || r.height) ? r : null;
  });


  // EDGE AUTO-SCROLL and the drag guard (rs1, 2026-10-22): selection-drag.js keeps a dragged end in the
  // reading column and scrolls the column gently while an end is held at its edge. It replaces an effect
  // that stepped 24 px every 16 ms (1500 px/s), ran only while the toolbar was up, and measured an end with no
  // box of its own (one the browser had put on a hidden toast past the app) by the whole selection's box, so
  // that escape read as "at the top" and wound the page up. Started once: the toolbar is always mounted.
  React.useEffect(() => startSelectionDrag(), []);

  React.useEffect(() => {
    // Compute and show the toolbar from the current selection
    const computeAndShow = () => {
      if (suppressRef.current) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setVisible(false);
        return;
      }
      let live = sel.getRangeAt(0);
      const picked = pickRef.current;   // by its words, not its boundary points: Chrome settles those into the text nodes
      if (picked && (String(sel) !== picked.words || !picked.first.contains(live.startContainer))) pickRef.current = null;
      // Half-baked 14: a selection with no letter or digit in it (a comma) grows to the nearest word first, so a
      // colour tap always marks something.
      try {
        const held = sel.toString();
        if (held.trim() && !hasWordChar(held)) {
          const grown = nearestWordRange(live);
          if (grown) { sel.removeAllRanges(); sel.addRange(grown); live = sel.getRangeAt(0); }
        }
      } catch (_e) { /* keep the selection as it was */ }
      // rs1: every action reads the reading text the selection covers (utils/reading-range.js). An end on a verse
      // number or in the space between two verses belongs to the verse beside it, and a number alone is its verse,
      // so taking in a number never reshapes the toolbar (it lost Listen from here and Repeat, Corbin 2026-10-22).
      const covered = readingRange(live);
      const range = covered ? covered.range : live;
      // Strip .fn-ref bubbles, .hl-note-icon elements, and .verse-num labels from
      // the selection text so footnote numbers, note icons, and verse numbers
      // don't bleed into notes/search/bookmarks. The verse number also lives
      // OUTSIDE the [data-hl-key] container, so the annotation range itself
      // can't cover it — a highlight/note/icon applies only to the scripture
      // text, never the number, while the menu still raises on the selection.
      const text = (() => {
        try {
          const frag = range.cloneContents();
          frag.querySelectorAll('.fn-ref, .hl-note-icon, .verse-num').forEach(function(el) { el.remove(); });
          return frag.textContent.trim();
        } catch (_e) {
          return sel.toString().trim();
        }
      })();
      if (!text) { setVisible(false); return; }
      // Copy-specific text (cp1, utils/passage-copy.js): a verse per line, its
      // number and a space, the reference, and (cp2) the passage's link on
      // thevolumesoftruth.com — what the document `copy` listener below gives
      // Ctrl+C and the native menus too. Copy and Share use it; all other
      // actions use `text`.
      const copied = (() => { try { return passageCopy(range); } catch (_e) { return null; } })();
      const selCopyText = (() => {
        if (copied) return copied.text;
        try {
          return plainText(range.cloneContents());
        } catch (_e) {
          return text;
        }
      })();
      // n6-02 / cp2: Share sends what Copy sends (a poem's lines, a letter's
      // paragraphs, a verse per line with its number and a space) and names
      // the passage the same way; only its link differs: the app's own on a
      // tap (handleShare), or, held and chosen, the website's (Copy's whole
      // text, siteText; '' when the passage has no page there). The same
      // formatter, so a Words To Live By poem's <br> lines no longer arrive
      // glued ("captiveThat you may").
      const selShare = (() => {
        // cp4: quoted, as Copy's is, whenever it is named.
        // body: the words alone, unquoted and unnamed (a share card's passage, AOGCG O6).
        // SHARE1: `source` names the passage for Share's own setting (utils/share-ending.js); null: the words alone.
        if (copied) return { text: copied.body, body: copied.body, keys: copied.keys, reference: copied.reference, source: copied.source };
        try {
          const words = plainText(range.cloneContents(), false) || text;
          return { text: words, body: words, keys: [], reference: '', source: null };
        } catch (_e) {
          return { text, body: text, keys: [], reference: '', source: null };
        }
      })();
      const selShareText = selShare.text;
      const container = findHlContainer(range.startContainer);
      // annotation-selection-8: Chrome's triple-click ends the range at child 0
      // of the NEXT block, so the end boundary names a container the selection
      // does not actually include a character of. Taken literally that is two
      // containers, and one paragraph took the multi-verse branch — no Link
      // action, no highlight, for the commonest way there is to select a
      // paragraph.
      //
      // The test is the offset, not the element: an end boundary that resolves
      // to character 0 of a container contributes nothing from it, so the
      // selection really ends where the start container's text ends. Anything
      // that genuinely spans two blocks resolves to a non-zero offset in the
      // second and still takes the multi-verse branch.
      let endNode = range.endContainer;
      let endOff = range.endOffset;
      const rawEndContainer = findHlContainer(endNode);
      if (container && rawEndContainer && rawEndContainer !== container
          && computeOffset(rawEndContainer, endNode, endOff) === 0) {
        endNode = container;
        endOff = container.childNodes.length;   // element boundary: past the last child
      }
      const endContainer = findHlContainer(endNode);
      const isMultiVerse = !container || !endContainer || endContainer !== container;
      // LISTEN FROM HERE (item 7): where the voice would start for this
      // selection, or null when the text under it has no recording (the pane
      // on screen decides; see utils/listen-from.js).
      const listen = listenFromTarget(range);
      if (isMultiVerse) {
        // Cross-container selection: every reading block the range reaches.
        // readingBlocksIn, not every [data-hl-key] it intersects: a select-all
        // also spans the pages beside (the previous and next chapters, inert
        // on the reader's strip), and a highlight made then was saved on
        // both neighbours' verses too (measured on John 7: 53 live marks and
        // 130 beside). Note icons carry their block's key as well.
        const allHlContainers = covered ? covered.blocks : readingBlocksIn(range);
        if (allHlContainers.length === 0) { setVisible(false); return; }
        // sweep v32: each block's part of the selection, measured NOW, as the
        // single-block path keeps start/end. A tap on the toolbar can collapse
        // the live selection before its click runs (onSelectionChange's 150 ms
        // wait expects that, and Remove takes a second tap on its confirm), and
        // read again then, every block fell back to 0..its length: Highlight and
        // Note took the whole first and last verse, Remove every group in them.
        const multiSpans = allHlContainers.map((c) => ({
          container: c,
          key: c.getAttribute('data-hl-key') || '',
          start: c.contains(range.startContainer) ? computeOffset(c, range.startContainer, range.startOffset) : 0,
          end: c.contains(range.endContainer) ? computeOffset(c, range.endContainer, range.endOffset) : c.textContent.length,
        }));
        setSelInfo({ hlKey: null, start: 0, end: 0, text, copyText: selCopyText, shareText: selShareText, share: selShare, existingHl: null, multiVerse: true, multiContainers: allHlContainers, multiSpans, listen });
      } else {
        const hlKey = container.dataset.hlKey;
        const start = computeOffset(container, range.startContainer, range.startOffset);
        const end = computeOffset(container, endNode, endOff);
        if (start >= end) { setVisible(false); return; }
        // By its words, as a mark is kept: a tap chooses the verse with its full stop, which is in no mark, so a
        // highlighted verse had no Remove and none of its colors lit.
        const marks = HighlightStore.get(hlKey), words = marks.length ? snapSelectionRange(container, container.textContent, start, end) : null;
        const existing = words && marks.find(h => h.start <= words.start && h.end >= Math.max(words.end, words.start + 1));
        if (existing && pickRef.current && !visibleRef.current) setActiveStyle(existing.kind || 'highlight');   // the mark's own style is the one lit
        setSelInfo({ hlKey, start, end, text, copyText: selCopyText, shareText: selShareText, share: selShare, existingHl: existing || null, multiVerse: false, listen });
      }
      shownRangeRef.current = live.cloneRange();
      if (!visibleRef.current && !takeFocusRef.current && handRef.current === 'touch') takeFocusRef.current = 'sheet';
      setAdjusting(false);
      setVisible(true);
      // hint1 (lw1): the reader has long-pressed, so the first-run "Hold your
      // finger on any line" pill (AnnotationHint) has done its job: the same
      // durable flag its ✕ sets. Once, and never a reason to keep the bar down.
      try {
        const hintFlag = typeof AnnHintDismissedFlagStore !== 'undefined' ? AnnHintDismissedFlagStore : null;
        if (hintFlag && !hintFlag.is()) hintFlag.set();
      } catch (_e) { /* the pill's problem, not the toolbar's */ }
    };

    raiseRef.current = computeAndShow;

    // cp1 sweep: raise the toolbar once the page is STILL. A finger scroll
    // ends in a fling, and a toolbar raised 150 ms after the lift rode the
    // flying text (scroll-follow) across the screen and off it. Scroll events
    // do not bubble, so the page's movement is heard in the capture phase.
    let lastScroll = { at: 0, el: /** @type {any} */ (null) };
    const onAnyScroll = (e) => { lastScroll = { at: Date.now(), el: e.target }; };
    // Only the page the selection is on counts: another scroller moving (a
    // sheet, a strip of chips) says nothing about the words the toolbar is for.
    const selectionMoving = () => {
      if (Date.now() - lastScroll.at >= STILL_MS) return false;
      const el = lastScroll.el;
      if (!el || el === document || !el.contains) return true;
      try {
        const s = window.getSelection();
        return !!s && s.rangeCount > 0 && el.contains(s.getRangeAt(0).startContainer);
      } catch (_e) { return false; }
    };
    let stillTimer = null;
    const showWhenStill = (waits) => {
      stillTimer = null;
      if (waits > 0 && selectionMoving()) {
        stillTimer = setTimeout(() => showWhenStill(waits - 1), STILL_MS);
        return;
      }
      computeAndShow();
    };

    // Selection-change listener: hide on collapse; debounce-show after handle-drag
    const onSelectionChange = () => {
      if (suppressRef.current) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        if (selChangeTimerRef.current) { clearTimeout(selChangeTimerRef.current); selChangeTimerRef.current = null; }
        // Tiny delay so toolbar tap can fire before hiding
        setTimeout(() => {
          if (!suppressRef.current) {
            const s = window.getSelection();
            if (!s || s.isCollapsed) setVisible(false);
          }
        }, 150);
      } else {
        // Non-empty selection. With the pointer up this is a handle-drag (or
        // Shift+arrow) adjustment: debounce so we wait for the user to finish
        // (a pointer drag in progress raises on its own lift instead).
        // A RAISED toolbar whose selection changed steps aside meanwhile (cp1
        // sweep): it sat two lines above the words, over the very lines a
        // start handle is dragged up into, and Android's own selection menu
        // hides for a drag the same way. Raised means no pointer drag is
        // running (pointerdown lowers it), so dragRef is not asked then: on
        // Android a long-press selection swallows the lift and leaves it true.
        const moved = visibleRef.current && !sameRange(sel.getRangeAt(0), shownRangeRef.current);
        if (moved) setAdjusting(true);
        if (!moved && dragRef.current) return;
        if (selChangeTimerRef.current) clearTimeout(selChangeTimerRef.current);
        // rs1: a handle still held (selection-drag.js) waits for the lift, whose contextmenu raises the toolbar,
        // as Android's own menu does. Raised mid-drag, its placement scrolled the page under the finger.
        const raise = () => {
          if (selectionDragging() || mouseHeld) { selChangeTimerRef.current = setTimeout(raise, SETTLE_MS); return; }
          selChangeTimerRef.current = null;
          computeAndShow();
        };
        selChangeTimerRef.current = setTimeout(raise, SETTLE_MS);
      }
    };

    // Shared tap/click routing for an EXISTING annotation: a note icon, a note
    // mark (-> open note / multi-note popover), or a highlight/underline mark
    // (-> the Remove/Color/Note action chip). Returns true if it handled the
    // target. Used by the brief-tap (pointerup) and click (onClick / Android
    // native bridge) paths.
    const routeAnnotationTap = (rawTarget, x, y) => {
      const el = rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
      if (!el || !el.closest) return false;
      // Note icon at end of a note span (or merged badge -> multi-note popover).
      const iconEl = el.closest('.hl-note-icon');
      if (iconEl) {
        const gids = (iconEl.getAttribute('data-group-ids') || iconEl.getAttribute('data-group-id') || '').split(',').filter(Boolean);
        if (gids.length > 1 && window.__showMultiNote) { window.__showMultiNote(gids, x, y); return true; }
        if (gids.length === 1 && window.__openNote) { window.__openNote(gids[0]); return true; }
      }
      const markEl = el.closest('mark.hl-mark');
      if (!markEl) return false;
      const groupId = markEl.getAttribute('data-group-id') || markEl.getAttribute('data-hl-id');
      const containerEl = markEl.closest('[data-hl-key]');
      const hlKey = containerEl ? containerEl.getAttribute('data-hl-key') : null;
      if (!groupId || !hlKey) return false;
      // Note-ness is a NoteStore entry now, not the kind. A mark whose group
      // has a note opens the note sheet; a highlight/underline/squiggle WITHOUT
      // a note falls through to the action chip below.
      const isNote = typeof NoteStore !== 'undefined' && !!NoteStore.get(groupId);
      if (isNote) {
        // Look for OTHER overlapping note marks at this exact point.
        const overlapGids = new Set([groupId]);
        try {
          document.elementsFromPoint(x, y).forEach(function(n) {
            if (n.matches && n.matches('mark.hl-note[data-group-id]')) {
              const g = n.getAttribute('data-group-id');
              if (g && (typeof NoteStore === 'undefined' || NoteStore.get(g))) overlapGids.add(g);
            }
          });
        } catch (_e) { /* DOM access - element may not exist or API unsupported */ }
        if (overlapGids.size > 1 && window.__showMultiNote) { window.__showMultiNote([...overlapGids], x, y); return true; }
        if (window.__openNote) { window.__openNote(groupId); return true; }
      }
      // A mark on whole verses is chosen as its verses are (onVerseTap, below).
      if (tapOpensVerse() && versesOfMark(groupId)) return false;
      // Chip opens at its default position (the tap / long-press point). A tap
      // creates no native selection handles, and the long-press path collapses
      // the selection before this fires, so no downward offset is needed.
      if (window.__showAnnChip) { window.__showAnnChip(x, y, hlKey, groupId); return true; }
      return false;
    };

    // A06.3: a tap routed on its lift (below) has opened a sheet or a chip under the finger, and the browser's click
    // for that same tap comes 5-20 ms later (S22 trace): on the backdrop of the sheet it had just opened, which closed
    // it, so a note marker never showed its note on a phone. That click is spent: it reaches nothing.
    let spentClick = /** @type {{ at: number, x: number, y: number } | null} */ (null);
    const onSpentClick = (/** @type {MouseEvent} */ e) => {
      const s = spentClick;
      spentClick = null;
      if (!s || performance.now() - s.at > 700) return;
      if (Math.abs((e.clientX || 0) - s.x) > 24 || Math.abs((e.clientY || 0) - s.y) > 24) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };

    // A TAP ON A VERSE (verse-tap.js) chooses it whole. `mayChoose`: settled as the finger lands. A tap that puts
    // something away (a menu, a hold's selection) chooses nothing.
    let mayChoose = true;
    // A touch that is no tap: it stopped a rolling page, was a second finger, or rested. Its click comes just after the lift.
    let noTap = false, refusedAt = -Infinity;
    let mouseHeld = false;   // a mouse dragging over words while the sheet stays up: it comes back once let go
    let lastClick = -Infinity;
    let nativeTimer = /** @type {any} */ (null);
    /** The second click of a double tap that went full screen. */
    let spentTap = /** @type {{ until: number, x: number, y: number } | null} */ (null);
    /** The last tap on a Hebrew or Greek word. */
    let wordTapAt = -Infinity;
    const choosing = () => visibleRef.current && !!pickRef.current;
    const putAway = () => {
      pickRef.current = null;
      setVisible(false);
      try { const s = window.getSelection(); if (s) s.removeAllRanges(); } catch (_e) { /* nothing chosen */ }
    };
    const otherSheetOpen = () => typeof modalRegistry !== 'undefined' && !!modalRegistry && modalRegistry.openIds().some((/** @type {string} */ id) => id !== 'selection-toolbar' && id !== BESIDE_ID);
    const onVerseTap = (/** @type {EventTarget | null} */ target, /** @type {number} */ x, /** @type {number} */ y) => {
      const up = choosing();
      if (window.__scrollLiftPending || performance.now() - refusedAt < 700 || !(up || (mayChoose && tapOpensVerse()))) return;
      const verse = verseAt(target, x, y);
      // In the Hebrew and Greek a tap opens the word it is on, once no second tap (full screen) has come: a press
      // clears the timer. A hold chooses words, as anywhere.
      const key = verse && !up ? verse.getAttribute('data-hl-key') || '' : '';
      if (key && isOriginal(key)) {
        const on = caretAt(document, x, y), web = webDoorOf({ hlKey: key });
        const word = { tab: 'words', label: passageLabel(key), parts: partsOf([key]), edition: 'orig', offset: on ? offsetIn(verse, on.node, on.offset) : 0, web: web && web.start };
        wordTapAt = performance.now();
        if (stillTimer) clearTimeout(stillTimer);
        stillTimer = setTimeout(() => setAbout(word), 250);
        return;
      }
      const mark = verse && !up && target instanceof Element ? target.closest('mark.hl-mark') : null;
      const marked = mark ? versesOfMark(mark.getAttribute('data-group-id') || '') : null;
      if (marked) choosePassages(marked);
      else if (!verse || !tapPassage(verse, up ? selInfoRef.current : null)) { if (up) putAway(); return; }
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      pickRef.current = { first: sel.getRangeAt(0).startContainer, words: String(sel), at: performance.now(), back: null };
      if (!up && handRef.current !== 'mouse') takeFocusRef.current = 'sheet';
      if (stillTimer) { clearTimeout(stillTimer); stillTimer = null; }
      if (up) computeAndShow();
      else stillTimer = setTimeout(() => showWhenStill(STILL_WAITS), 150);
    };
    // The tap was the first of two: full screen, and nothing is chosen.
    const onFullscreenGesture = (/** @type {any} */ e) => {
      const p = pickRef.current;
      if (performance.now() - (p ? p.at : wordTapAt) > DOUBLE_TAP_MS + 80) return;
      const d = e.detail || {};
      spentTap = { until: performance.now() + DOUBLE_TAP_MS, x: Number(d.x) || 0, y: Number(d.y) || 0 };
      if (!p) return;
      if (p.back) p.back.col.scrollTop = p.back.top;
      putAway();
    };

    // Pointer/touch lifecycle: track drag state and commit on release
    let pointerDownTime = 0;
    let pressedAt = 0;
    const onPointerDown = (e) => {
      if (toolbarRef.current && toolbarRef.current.contains(e.target)) return;
      handRef.current = e.pointerType || '';
      pressedAt = performance.now();
      noTap = e.isPrimary === false || Date.now() - lastScroll.at < ROLLING_MS;
      refusedAt = -Infinity;
      // While a verse is chosen by a tap the sheet stays: this is the next one it goes to, or the page being scrolled to it.
      mouseHeld = handRef.current === 'mouse';
      mayChoose = choosing();
      if (mayChoose) return;
      const held = window.getSelection();
      mayChoose = !visibleRef.current && !(held && !held.isCollapsed) && !otherSheetOpen();
      tapTargetRef.current = e.target;
      tapPosRef.current = { x: e.clientX || 0, y: e.clientY || 0 };
      pointerDownTime = performance.now();
      dragRef.current = true;
      // A raise still waiting on the last lift belongs to that gesture, not
      // to this one (a second press inside its wait must not raise mid-drag).
      if (stillTimer) { clearTimeout(stillTimer); stillTimer = null; }
      setVisible(false);
    };
    const onPointerUp = (e) => {
      mouseHeld = false;
      if (noTap || (handRef.current !== 'mouse' && performance.now() - pressedAt >= TAP_MS)) refusedAt = performance.now();
      if (!dragRef.current) return;
      dragRef.current = false;
      const sel = window.getSelection();
      const isCollapsed = !sel || sel.isCollapsed;
      const tapTarget = tapTargetRef.current;
      const pos = (e && e.clientX) ? { x: e.clientX, y: e.clientY } : tapPosRef.current;
      // Only route annotation taps from brief touches (< 300 ms). Longer holds
      // are scrolls or long-presses; both should be ignored here. Also skip
      // if ScreenLayout already flagged this lift as a scroll.
      const isBriefTap = (performance.now() - pointerDownTime) < 300;
      if (isCollapsed && isBriefTap && !window.__scrollLiftPending && tapTarget && routeAnnotationTap(tapTarget, pos.x, pos.y)) {
        spentClick = { at: performance.now(), x: pos.x, y: pos.y };
        return;
      }
      if (stillTimer) clearTimeout(stillTimer);
      stillTimer = setTimeout(() => showWhenStill(STILL_WAITS), 150);
    };

    // Safari may take a touch for its own (a word held, a scroll) and then tells no lift: the press is over for the page, and
    // the words it chose raise the toolbar as they settle. (Android's contextmenu does that there.)
    const onTouchCancel = () => {
      if (!dragRef.current || !appleTouch(window)) return;
      dragRef.current = false;
      onSelectionChange();
    };

    // Tap-to-open the action chip — the path differs by platform because a tap
    // on a highlight <mark> fires different events on desktop vs Android:
    //   - DESKTOP (mouse): `click` fires reliably on the mark, so onClick
    //     routes it.
    //   - ANDROID WebView: a tap on selectable <mark> text is consumed by the
    //     native text-selection machinery, which emits NO `click` and NO
    //     bubbling `touchend` (only a long-press, via the selection ActionMode,
    //     used to reach the chip — what the user found annoying). So the native
    //     side (MainActivity's GestureDetector) observes the tap WITHOUT
    //     consuming it and calls window.__nativeTapAnnotation(cssX, cssY); we
    //     hit-test that point and route the mark. Note/bookmark/link ICONS are
    //     non-selectable, so they fire `click` on Android too and self-route —
    //     the native hit-test skips them so they don't double-fire.
    const onClick = (e) => {
      lastClick = performance.now();
      const x = e.clientX || 0, y = e.clientY || 0;
      if (toolbarRef.current && toolbarRef.current.contains(e.target)) return;
      const spent = spentTap;
      spentTap = null;
      if (spent && lastClick <= spent.until && Math.hypot(x - spent.x, y - spent.y) <= MAX_TAP_DISTANCE_PX) return;
      if (!choosing()) {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) return;  // mid-selection -> leave it to the toolbar
        if (routeAnnotationTap(e.target, x, y)) return;
      }
      if (e.defaultPrevented || (e.detail > 1 && handRef.current === 'mouse')) return;   // the voice jumped there; a double click takes a word
      onVerseTap(e.target, x, y);
    };

    // Long-press (Android) / right-click (desktop). This is RAISE-ONLY: it
    // NEVER routes an annotation tap (opening a chip/note on long-press was the
    // behavior the user asked us to drop — our items are tap/click only). The
    // one thing a long-press must still do is raise the selection toolbar when
    // it produced a TEXT SELECTION: on Android the native selection machinery
    // swallows the post-selection pointerup/touchend, so `contextmenu` is the
    // only reliable signal that a fresh selection is ready to act on. A finger
    // held between two lines of the text chooses there (verse-tap.js). A bare
    // long-press with nothing selected (collapsed selection), or a selection
    // outside reading text, is left alone — no toolbar, native menu intact.
    const onContextMenu = (e) => {
      const had = window.getSelection();
      if (handRef.current === 'touch' && (!had || had.isCollapsed)) holdBetweenLines(e.target, e.clientX, e.clientY);
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
      // Any reading text in it raises the toolbar, whichever ends sit on verse
      // numbers (rs1: one end in a block was asked, so both ends on numbers,
      // or a long-press on a number alone, raised the browser's own menu).
      if (!readingRange(sel.getRangeAt(0))) return;
      e.preventDefault();
      if (selChangeTimerRef.current) { clearTimeout(selChangeTimerRef.current); selChangeTimerRef.current = null; }
      computeAndShow();
    };
    // Android single-tap bridge (see onSingleTapUp in MainActivity.kt). Coords
    // are CSS pixels. elementFromPoint hit-tests the tap: an icon already fires
    // `click` natively (skip it); otherwise route the highlight/underline/note
    // MARK to the chip — the case the WebView's selection layer swallows.
    window.__nativeTapAnnotation = (x, y) => {
      try {
        if (window.__scrollLiftPending) return;  // finger just lifted from a scroll — not a tap
        const el = document.elementFromPoint(x, y);
        if (!el || !el.closest) return;
        if (el.closest('.hl-note-icon')) return;  // icon → its own click handler routes it
        const markEl = el.closest('mark.hl-mark');
        if (!choosing() && markEl && routeAnnotationTap(markEl, x, y)) return;
        // A verse: its own click chooses it; where the WebView sends none, this does.
        if (nativeTimer) clearTimeout(nativeTimer);
        nativeTimer = setTimeout(() => { nativeTimer = null; if (performance.now() - lastClick > 400) onVerseTap(el, x, y); }, 120);
      } catch (_e) { /* hit-test best-effort; DOM may be mid-update */ }
    };

    // cp1: every OTHER way of copying reading text — Ctrl+C, the Android
    // WebView / Chrome selection menu, the iOS callout — copies what the Copy
    // button does (utils/passage-copy.js): the browser's own copy glued each
    // verse number to its first word ("37On the last day") and carried no
    // reference. A field's own text (the search box, the journal editor, the
    // copy-fallback box's "Try again") and the reader's journal keep the
    // browser's copy: passageCopy says isPublic false for those.
    const onCopy = (e) => {
      if (e.defaultPrevented || !e.clipboardData) return;
      const t = e.target;
      const host = t && t.nodeType === 3 ? t.parentElement : t;
      if (host && host.closest && host.closest('input, textarea, [contenteditable]:not([contenteditable="false"])')) return;
      let out = null;
      try {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.rangeCount > 0) out = passageCopy(sel.getRangeAt(0));
      } catch (_e) { out = null; }
      if (!out || !out.isPublic) return;
      e.clipboardData.setData('text/plain', out.text);
      e.preventDefault();
    };

    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('touchend', onPointerUp);
    document.addEventListener('touchcancel', onTouchCancel);
    document.addEventListener('click', onClick);
    window.addEventListener('click', onSpentClick, true);   // first of all: before any sheet's own listener
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onCopy);
    document.addEventListener(FULLSCREEN_GESTURE_EVENT, onFullscreenGesture);
    document.addEventListener('scroll', onAnyScroll, { capture: true, passive: true });

    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('touchend', onPointerUp);
      document.removeEventListener('touchcancel', onTouchCancel);
      document.removeEventListener('click', onClick);
      window.removeEventListener('click', onSpentClick, true);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener(FULLSCREEN_GESTURE_EVENT, onFullscreenGesture);
      if (nativeTimer) clearTimeout(nativeTimer);
      document.removeEventListener('scroll', onAnyScroll, true);
      if (stillTimer) clearTimeout(stillTimer);
      // The settle debounce (and the drag's re-arm of it) outlives the toolbar otherwise (leak hunt 2026-11-01).
      if (selChangeTimerRef.current) { clearTimeout(selChangeTimerRef.current); selChangeTimerRef.current = null; }
      window.__nativeTapAnnotation = null;
    };
  }, [computeOffset, findHlContainer]);

  const applyHighlight = React.useCallback((color) => {
    if (!selInfo) return;
    if (typeof StorageHealth !== 'undefined' && StorageHealth.checkFirstDataCreation(() => applyHighlight(color)).shouldBlock) return;
    suppressRef.current = true;
    const kind = activeStyle === 'underline' ? 'underline'
      : activeStyle === 'squiggle' ? 'squiggle' : 'highlight';
    if (selInfo.multiVerse) {
      // Multi-container: all spans share ONE groupId so they act as one
      // annotation. Each block's offsets are the ones measured when the
      // toolbar rose (selInfo.multiSpans, sweep v32), never the live selection.
      const groupId = hlId();
      // Recolor semantics: only groups whose range EXACTLY matches the new
      // selection in this container are recoloured — partial overlap is
      // preserved so users can layer highlights/underlines/notes. Each
      // container's range snaps to word boundaries for the new group's marks.
      const groupsToRemove = new Set();
      /** @type {{ key: string, start: number, end: number, text: string }[]} */
      const planned = [];
      (selInfo.multiSpans || []).forEach(function(span) {
        var container = span.container;
        var hlKey = span.key;
        var containerText = container.textContent;
        var rawStart = span.start;
        var rawEnd = span.end;
        AnnotationStore.get(hlKey).forEach(function(h) {
          if (h.start === rawStart && h.end === rawEnd && h.groupId) groupsToRemove.add(h.groupId);
        });
        var snap = snapSelectionRange(container, containerText, rawStart, rawEnd);
        if (snap.start >= snap.end) return;
        planned.push({ key: hlKey, start: snap.start, end: snap.end,
          text: hlDisplayText(container, containerText, snap.start, snap.end) });
      });
      if (!recolourExactGroups(groupsToRemove, planned, kind, color)) {
        planned.forEach(function(p) {
          AnnotationStore.add(p.key, {
            id: hlId(), groupId: groupId, kind: kind,
            start: p.start, end: p.end, color: color,
            text: p.text,
            created: Date.now()
          });
        });
        if (planned.length) offerUndoAdded(groupId, markedLabel(kind));   // U06.2
      }
    } else {
      // Single container — only remove EXACT-RANGE matches (recolor flow).
      // Partial overlap stacks: the user can layer multiple highlights,
      // underlines, and notes on the same passage. Range snaps to whole-word
      // boundaries first so the visual mark never lands mid-word.
      const container = document.querySelector('[data-hl-key="' + selInfo.hlKey.replace(/"/g, '\\"') + '"]');
      const containerText = container ? container.textContent : selInfo.text;
      const snap = snapSelectionRange(container, containerText, selInfo.start, selInfo.end);
      // Empty / whitespace-only / punctuation-only selection — bail before we
      // create a zero-width annotation (would render as nothing but persist
      // forever). Same guard handleNote's single-container branch already
      // has; applyHighlight also sets suppressRef above, so the bail must
      // still schedule its reset or every later selection stays suppressed.
      if (snap.start >= snap.end) {
        window.getSelection().removeAllRanges();
        setVisible(false);
        setTimeout(() => { suppressRef.current = false; }, 300);
        return;
      }
      const existing = AnnotationStore.get(selInfo.hlKey);
      const groupsToRemove = new Set();
      existing.forEach(h => {
        if (h.start === snap.start && h.end === snap.end && h.groupId) groupsToRemove.add(h.groupId);
      });
      if (!recolourExactGroups(groupsToRemove, [{ key: selInfo.hlKey, start: snap.start, end: snap.end }], kind, color)) {
        const id = hlId();
        AnnotationStore.add(selInfo.hlKey, {
          id: id, groupId: id, kind: kind,
          start: snap.start, end: snap.end,
          color: color, text: hlDisplayText(container, containerText, snap.start, snap.end),
          created: Date.now()
        });
        offerUndoAdded(id, markedLabel(kind));   // U06.2: a near miss on the wrong colour comes off in one tap
      }
    }
    window.getSelection().removeAllRanges();
    setVisible(false);
    setTimeout(() => { suppressRef.current = false; }, 300);
  }, [selInfo, activeStyle]);

  // The groupIds whose annotation overlaps the current selection, across every
  // touched container. Shared by removeHighlight (what to delete) and the remove
  // confirm's note-count (ANN2 disclosure) so the two can't drift. Both read the
  // offsets measured when the toolbar rose (sweep v32): the confirm is a second
  // tap, and the live selection may be gone by then.
  const selectionGroups = React.useCallback(() => {
    /** @type {Set<string>} */
    const groups = new Set();
    if (!selInfo) return groups;
    /** @type {{ key: string, start: number, end: number }[]} */
    const spans = selInfo.multiVerse
      ? (selInfo.multiSpans || [])
      : [document.querySelector('[data-hl-key="' + (selInfo.hlKey || '').replace(/"/g, '\\"') + '"]')]
          .filter(Boolean)
          .map((container) => ({ key: container.getAttribute('data-hl-key') || '', start: selInfo.start, end: selInfo.end }));
    spans.forEach(function(span) {
      AnnotationStore.get(span.key).forEach(function(h) {
        if (h.start < span.end && h.end > span.start && h.groupId) groups.add(h.groupId);
      });
    });
    return groups;
  }, [selInfo]);

  const removeHighlight = React.useCallback(() => {
    if (!selInfo) return;
    suppressRef.current = true;
    const gone = snapshotGroups(selectionGroups());   // A06.6: a 5 s Undo puts it back, note and all
    gone.forEach(function(s) {
      AnnotationStore.removeGroup(s.gid);
      NoteStore.remove(s.gid);   // ANN2: the confirm now discloses this note deletion
    });
    offerUndoRemoved(gone, gone.some((s) => s.note) ? 'Highlight and note removed' : 'Highlight removed');
    window.getSelection().removeAllRanges();
    setVisible(false);
    setTimeout(() => { suppressRef.current = false; }, 300);
  }, [selInfo, selectionGroups]);

  // A15: a Copy / Share outcome is always reported. showToast is bundle-b's,
  // resolved from window at call time (the AppShellSheets pattern).
  const confirmCopied = React.useCallback((/** @type {string} */ message) => {
    if (typeof showToast === 'function') {
      showToast({ id: 'vot-toast-copy', className: 'vot-toast', text: message });
    }
  }, []);

  const copyText = React.useCallback(() => {
    if (!selInfo) return;
    const text = selInfo.copyText || selInfo.text;
    // The copy starts inside the tap, while the passage is still selected (utils/copy-share.js copyNow): a browser
    // whose async clipboard never answers used to leave this tap with no "Copied" and no retry sheet.
    const copying = copyNow(text);
    window.getSelection().removeAllRanges();
    setVisible(false);
    copying.then((outcome) => {
      if (outcome === 'copied') confirmCopied('Copied');
      else setCopyFallback({ text, verb: 'copy' });
    });
  }, [selInfo, confirmCopied]);

  const handleLink = React.useCallback(() => {
    if (!selInfo) return;
    offerFocusReturn(selectionPlace(selInfo));
    window.getSelection().removeAllRanges();
    setVisible(false);
    // For multi-container selections anchor the link to the first hl-key container
    var linkInfo = selInfo;
    if (selInfo.multiVerse && selInfo.multiContainers && selInfo.multiContainers.length > 0) {
      linkInfo = Object.assign({}, selInfo, { hlKey: selInfo.multiContainers[0].dataset.hlKey });
    }
    onLinkRequest && onLinkRequest(linkInfo);
  }, [selInfo, onLinkRequest]);

  const handleNote = React.useCallback(() => {
    if (!selInfo) return;
    if (typeof StorageHealth !== 'undefined' && StorageHealth.checkFirstDataCreation(() => handleNote()).shouldBlock) return;
    // New notes use the last-used note default (style + color); the cold-start
    // default is a BLANK highlight (invisible mark + just the icon — a note
    // with no visual overhead). Note-ness is a NoteStore entry, NOT the kind,
    // so we never stamp kind:'note' anymore — a note is a highlight/underline/
    // squiggle (or blank) that ALSO has a NoteStore record.
    const def = (typeof NoteDefaultStore !== 'undefined')
      ? NoteDefaultStore.get() : { style: 'highlight', color: 'blank' };
    const _hasNote = (gid) => typeof NoteStore !== 'undefined' && !!NoteStore.get(gid);
    let groupId;
    // True when THIS flow creates the annotation group (vs attaching note-ness
    // to an existing mark). The NoteSheet needs it so discarding a never-saved
    // note removes exactly what this flow created — never a pre-existing mark.
    let createdGroup = false;
    if (selInfo.multiVerse) {
      // Each block's offsets as measured when the toolbar rose (sweep v32).
      /** @type {{ container: HTMLElement, key: string, start: number, end: number }[]} */
      const spans = selInfo.multiSpans || [];
      // Each block's part snapped to whole words, as the new group's marks.
      /** @type {{ container: HTMLElement, key: string, text: string, start: number, end: number }[]} */
      const planned = [];
      spans.forEach(function(span) {
        var containerText = span.container.textContent;
        var snap = snapSelectionRange(span.container, containerText, span.start, span.end);
        if (snap.start >= snap.end) return;
        planned.push({ container: span.container, key: span.key, text: containerText, start: snap.start, end: snap.end });
      });
      // Attach to a group that doesn't already have a note (keeping its style
      // and colour) only when it COVERS the selection: one group with a mark
      // over every block's snapped part, the single-block rule below. sweep
      // v31: merely overlapping, a one-word highlight in the middle verse took
      // the whole passage's note, and the note's quote and keys were that word.
      // Otherwise create a new group over the selection at the default.
      /** @param {string} gid @param {{ key: string, start: number, end: number }} p */
      const covers = (gid, p) => AnnotationStore.get(p.key).some((h) =>
        h.groupId === gid && h.start <= p.start && h.end >= p.end);
      const attachTarget = planned.length === 0 ? null : (AnnotationStore.get(planned[0].key)
        .map((h) => h.groupId)
        .find((gid) => !!gid && !_hasNote(gid) && planned.every((p) => covers(gid, p))) || null);
      if (attachTarget) {
        groupId = attachTarget;
      } else {
        groupId = hlId();
        createdGroup = true;
        planned.forEach(function(p) {
          AnnotationStore.add(p.key, {
            id: hlId(), groupId: groupId, kind: def.style,
            start: p.start, end: p.end, color: def.color,
            text: hlDisplayText(p.container, p.text, p.start, p.end),
            created: Date.now()
          });
        });
      }
    } else {
      // Single-container: snap to word boundaries, then attach to any
      // OVERLAPPING covering group that lacks a note; otherwise create new
      // at the default (allowing stacking with existing notes on the range).
      const container = document.querySelector('[data-hl-key="' + selInfo.hlKey.replace(/"/g, '\\"') + '"]');
      const containerText = container ? container.textContent : selInfo.text;
      const snap = snapSelectionRange(container, containerText, selInfo.start, selInfo.end);
      // Empty / whitespace-only / collapsed selection — bail before we create
      // a zero-width annotation (would render as nothing but persist forever).
      if (snap.start >= snap.end) {
        window.getSelection().removeAllRanges();
        setVisible(false);
        return;
      }
      const existing = AnnotationStore.get(selInfo.hlKey).find(h =>
        h.start <= snap.start && h.end >= snap.end && h.groupId && !_hasNote(h.groupId)
      );
      if (existing) {
        groupId = existing.groupId;
      } else {
        const id = hlId();
        groupId = id;
        createdGroup = true;
        AnnotationStore.add(selInfo.hlKey, {
          id: id, groupId: id, kind: def.style,
          start: snap.start, end: snap.end,
          color: def.color, text: hlDisplayText(container, containerText, snap.start, snap.end),
          created: Date.now()
        });
      }
    }
    // Build/refresh the NoteStore record — but only if at least one
    // segment actually exists for this groupId.
    const segs = AnnotationStore.getByGroup(groupId);
    if (segs.length === 0) {
      window.getSelection().removeAllRanges();
      setVisible(false);
      return;
    }
    // Normalize at WRITE time too: ann.text captured before the TreeWalker
    // poetry fix can carry collapsed line joins — don't bake them into a
    // fresh note record.
    const fullText = normalizeExcerptDisplay(segs.map(s => s.ann.text || '').join(' … '));
    const keys = [...new Set(segs.map(s => s.key))];
    const existingNote = NoteStore.get(groupId);
    NoteStore.set(groupId, {
      color: segs[0] ? segs[0].ann.color : def.color,
      fullText, keys,
      body: existingNote ? existingNote.body : ''
    });
    offerFocusReturn(selectionPlace(selInfo));
    window.getSelection().removeAllRanges();
    setVisible(false);
    onNoteRequest && onNoteRequest(groupId, /*startInEditMode=*/true, /*freshGroup=*/createdGroup);
  }, [selInfo, onNoteRequest]);

  const handleShare = React.useCallback((/** @type {'app' | 'site'} */ which, /** @type {boolean} */ offerOther = false, /** @type {any} */ cited = null) => {
    if (!selInfo) return;
    // A8: the quote travels with a link that opens the passage
    // (utils/passage-link.js; since 2026-11-11 the link alone, no reference
    // line: "Append only the link itself"); a key that may not travel (the reader's
    // own journal) sends the words alone. A multi-verse selection links to
    // its first verse. cp2: that is the app's link (Corbin: "share just links
    // to the app"); held and chosen, the website's instead, Copy's own text,
    // for someone without the app.
    const share = selInfo.share;
    setChoosingLink(false);
    // SHARE1 (Corbin 2026-11-12): what follows the words is Settings > Sharing > When I share, for Scripture or the
    // letters (utils/share-ending.js), with the link `w`. A selection passageCopy could not read is named by its blocks.
    const key = selInfo.hlKey || (selInfo.multiContainers && selInfo.multiContainers[0]
      ? selInfo.multiContainers[0].dataset.hlKey : null);
    const many = selInfo.hlKey ? null : selInfo.multiContainers;
    const source = share && share.source ? share.source
      : key ? passageSourceFor(many && many.length > 1 ? [key, many[many.length - 1].dataset.hlKey] : [key]) : null;
    const words = share && share.body ? share.body : selInfo.shareText || selInfo.text;
    // cited (held, "With title and date"): its citation over the link, whatever the setting adds.
    const textFor = (/** @type {'app' | 'site'} */ w) => sharedText(words, cited || source, { action: 'share', target: w, ...(cited ? { choice: 'citation' } : {}) });
    const text = textFor(which);
    // FEAT1 (st-share, "Use the other link"): a plain tap on Share, for a passage with both links, is
    // followed by a note naming the link it carries and offering the other one, when the share sheet was closed
    // again or there was none (offerOtherLink), so the choice is in sight without a tap in front of the usual share. A choice made by holding Share
    // needs no note. The other link's text is made now: the selection is gone by the time it is tapped.
    const other = offerOther && canSwapLink(source, 'share') ? /** @type {'app' | 'site'} */ (which === 'site' ? 'app' : 'site') : null;
    const otherText = other ? textFor(other) : '';
    window.getSelection().removeAllRanges();
    setVisible(false);
    // 'shared' and 'cancelled' stay quiet: the native sheet was the feedback,
    // and closing it on purpose is not an error.
    shareText(text).then((outcome) => {
      if (outcome === 'failed') { setCopyFallback({ text, verb: 'share' }); return; }
      if (other && typeof showToast === 'function') {
        offerOtherLink(which, outcome, () => shareText(otherText).then((again) => {
          if (again === 'copied-instead') confirmCopied('Copied with the ' + LINK_NAME[other] + ' link. Paste it where you want to share it.');
          else if (again === 'failed') setCopyFallback({ text: otherText, verb: 'share' });
        }));
        return;
      }
      if (outcome === 'copied-instead') confirmCopied('Copied. Paste it where you want to share it.');
    });
  }, [selInfo, confirmCopied]);

  // cp2: Share's two links. A tap shares with the one Settings › Copy & Share ›
  // Share Includes names (the app's unless the reader chose the website's, cp3);
  // a hold (about half a second), a right-click or the context-menu key offers
  // both, in a row above the actions (the finger stays on Share, so lifting it
  // never lands on a choice), when the passage has a page there. The click that
  // ends a hold is not a share; the next press forgets the hold.
  // The third choice, "With title and date": Settings › Sharing's full citation for this one share, with the website's
  // link, so a passage sent to others can say where it is from and when it was given.
  const shareSource = selInfo && selInfo.share ? selInfo.share.source : null;
  const canChooseLink = canSwapLink(shareSource, 'share');
  const canChooseCite = canCite(shareSource, 'share');
  const canHoldShare = canChooseLink || canChooseCite;
  const onShareTap = () => {
    if (shareHeldRef.current) { shareHeldRef.current = false; return; }
    handleShare(shareLinkSetting(), true);
  };
  const onShareRelease = () => { if (shareHoldRef.current) { clearTimeout(shareHoldRef.current); shareHoldRef.current = null; } };
  const onSharePress = () => {
    shareHeldRef.current = false;
    onShareRelease();
    if (!canHoldShare) return;
    shareHoldRef.current = setTimeout(() => { shareHoldRef.current = null; shareHeldRef.current = true; setChoosingLink(true); }, SHARE_HOLD_MS);
  };
  const onShareMenu = (/** @type {any} */ e) => {
    // Never the document's own contextmenu handler: it would raise the toolbar anew.
    e.preventDefault();
    e.stopPropagation();
    onShareRelease();
    if (canHoldShare) setChoosingLink(true);
  };
  React.useEffect(() => () => onShareRelease(), []);

  // The Scripture Web's door: the web opens on the selection (webDoorOf, above); Back returns here.
  const webDoor = webDoorOf(selInfo);
  const handleWeb = React.useCallback(() => {
    const d = webDoorOf(selInfo);
    if (!d) return;
    window.getSelection().removeAllRanges();
    setVisible(false);
    /** @type {any} */ (window).__openScriptureWeb(d.start);
  }, [selInfo]);

  const closeSheet = () => { window.getSelection().removeAllRanges(); setVisible(false); };
  const openAbout = (/** @type {string} */ tab) => {
    if (!verses) return;
    offerFocusReturn(selectionPlace(selInfo));
    setAbout({ tab, label: verses.label, parts: verses.parts, edition: editionOf(verses.first), web: webDoor && webDoor.start });
    closeSheet();
  };

  // AOGCG O6, Share as a card: offered on a passage of an Answers topic. Its citation and date are the
  // passage's own (the source line that closes it, the header that dates it: answers-extras.js).
  // Not on a selection with no words in it (only marks or a cite's brackets): a card would have nothing to show.
  const cardKey = answersCardKey(selInfo) && answersCardWords((selInfo.share && selInfo.share.body) || selInfo.text) > 0;
  const handleCard = React.useCallback(() => {
    const made = selInfo ? answersCardOf(selInfo, (selInfo.share && selInfo.share.body) || selInfo.text) : null;
    if (!made) return;
    window.getSelection().removeAllRanges();
    setVisible(false);
    setCard(made);
  }, [selInfo]);

  const handleSearch = React.useCallback(() => {
    if (!selInfo) return;
    const text = selInfo.text;
    window.getSelection().removeAllRanges();
    setVisible(false);
    // Stash query & route to search screen via global bridge
    window.navHandoff.set('pendingSearchQuery', text);
    if (window.__goSearch) window.__goSearch();
  }, [selInfo]);

  // LISTEN FROM HERE: start the recording at the clause the selection starts
  // in. The target was taken when the toolbar was raised, so the press does
  // not depend on the selection surviving it.
  const handleListen = React.useCallback(() => {
    if (!selInfo || !selInfo.listen) return;
    const target = selInfo.listen;
    window.getSelection().removeAllRanges();
    setVisible(false);
    startListenFrom(target);
  }, [selInfo]);


  // feat-audit 1 (hub ruling 11-28): no Bookmark here. A bookmark is a place, made from the top bar; marking a line
  // is what a highlight is for and saying something about it is what a note is for. Old line bookmarks keep their
  // margin icon, popover and list row (dom-bookmarks.js, BookmarksScreen).

  if (card) return <AnswersCardSheet card={card} onClose={() => setCard(null)} />;
  if (about) {
    return (
      <VerseSheet {...about} onTab={(tab) => setAbout({ ...about, tab })} onClose={() => setAbout(null)} onNavigate={onNavigate}
        onWeb={about.web ? () => { setAbout(null); /** @type {any} */ (window).__openScriptureWeb(about.web); } : null} />
    );
  }
  if (copyFallback) {
    return (
      <CopyFallbackSheet
        text={copyFallback.text}
        verb={copyFallback.verb}
        onClose={() => setCopyFallback(null)}
        onCopied={() => { setCopyFallback(null); confirmCopied('Copied'); }}
      />
    );
  }
  if (!visible || !selInfo) return null;

  // (Pre-Q3.3f-dead a styleAClass(color) helper lived here; no caller.)

  var mv = selInfo.multiVerse;
  // Show color row for multi-verse too, as long as there are hl-key containers affected
  var mvCanHighlight = mv && selInfo.multiContainers && selInfo.multiContainers.length > 0;
  var showColors = !mv || mvCanHighlight;
  // For multi-verse: check if ANY of the containers has an overlapping highlight to show ✕
  var mvHasExisting = mvCanHighlight && (selInfo.multiContainers || []).some(function(c) {
    return HighlightStore.get(c.dataset.hlKey).length > 0;
  });

  // r-sel (the UI pass, mock v2 readers): one bottom sheet docked at the foot of the screen; the page scrolls the
  // words clear of it as it rises (selectionClearance, FIXC). Style switch, ten colours in a row,
  // six worded tiles, then Listen from here and the Scriptures door side by side.
  const styleBtn = (id, label, word) => (
    <button
      type="button"
      className={'ui-seg-item sel-style-btn' + (id === 'highlight' ? '' : ' sel-style-btn-' + id) + (activeStyle === id ? ' active' : '')}
      onClick={() => setActiveStyle(id)}
      title={label}
      aria-label={label}
      role="radio"
      aria-checked={activeStyle === id}
    >{word}</button>
  );
  const shareChoices = () => {
    const cited = canChooseCite ? datedSource(selInfo) : null;
    return (
      <ShareLinkChoice
        onApp={canChooseLink ? () => handleShare('app') : null}
        onSite={canChooseLink ? () => handleShare('site') : null}
        onCite={cited ? () => handleShare('site', false, cited) : null}
        citeLabel={cited && cited.citation !== cited.place ? 'With title and date' : 'With title'}
        onCancel={() => setChoosingLink(false)}
      />
    );
  };
  const hasPair = selInfo.listen || (webDoor && !verses) || cardKey || selInfo.existingHl || mvHasExisting;
  return (
    <div
      ref={toolbarRef}
      onFocus={() => { focusInRef.current = true; placeInfoRef.current = selInfo; }}
      onBlur={(e) => { if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) focusInRef.current = false; }}
      className={'sel-toolbar rd-sheet' + (handRef.current === 'touch' ? ' by-touch' : '') + (adjusting ? ' is-adjusting' : '')}
      role="toolbar"
      aria-label={selectionName(selInfo)}
      tabIndex={-1}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowDown' ? 'next' : e.key === 'ArrowUp' ? 'prev' : null;
        if (!step || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        const on = /** @type {Element} */ (e.target);
        if (on !== e.currentTarget && !on.closest('.sel-steps')) return;
        e.preventDefault();
        takeStep(step);
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        suppressRef.current = true;
        // W54: the press ends wherever the pointer lifts or is cancelled
        // (dragged off the toolbar, taken by a scroll, or the toolbar gone
        // with the action it ran). Ended only by the toolbar's own pointerup,
        // a press elsewhere left suppressRef set and every later selection
        // was ignored until a reload.
        const end = () => {
          document.removeEventListener('pointerup', end, true);
          document.removeEventListener('pointercancel', end, true);
          pressEndsRef.current.delete(end);
          setTimeout(() => { suppressRef.current = false; }, 300);
        };
        pressEndsRef.current.add(end);
        document.addEventListener('pointerup', end, true);
        document.addEventListener('pointercancel', end, true);
      }}
    >
      {/* While confirming a remove, the whole sheet collapses to the
          ConfirmStrip so the user is focused on the single decision. */}
      {confirmingRemove ? (
        <ConfirmStrip
          question={[removeNoteCount > 0
            ? `Remove this highlight and ${removeNoteCount === 1 ? 'its note' : removeNoteCount + ' notes'}? What you wrote is deleted too.`
            : 'Remove this highlight?',
          // RC.11: a mark the removed ones covered comes back.
          uncoveredLine([...selectionGroups()], AnnotationStore)].filter(Boolean).join(' ')}
          yesLabel="Yes, remove"
          onCancel={() => setConfirmingRemove(false)}
          onConfirm={() => { removeHighlight(); setConfirmingRemove(false); }}
        />
      ) : (
      <>
      <PassageSteps info={selInfo} said={said} onStep={takeStep} />
      {verses && (
        <div className="sel-head">
          <span className="sel-head-ref">{verses.label}</span>
          <button type="button" className="sel-head-x" onClick={closeSheet} aria-label="Close"><UiIcon name="x" /></button>
        </div>
      )}
      {/* Every control carries an accessible name (P1-11a); aria-checked tracks the
          active style and the current colour; swatches announce "<colour> <style>". */}
      {showColors && (
        <>
          <div className="ui-seg rd-seg sel-toolbar-styles" role="radiogroup" aria-label="Style">
            {styleBtn('highlight', 'Highlight', 'Highlighter')}
            {styleBtn('underline', 'Underline', 'Underline')}
            {styleBtn('squiggle', 'Wavy underline', 'Wavy')}
          </div>
          <div className="rd-colors sel-toolbar-colors" role="radiogroup" aria-label="Color">
            {HL_COLORS.map(c => {
              const isCurrent = !!(selInfo.existingHl && selInfo.existingHl.color === c
                && (selInfo.existingHl.kind || 'highlight') === activeStyle);
              return (
                <button
                  key={c}
                  type="button"
                  className={"sel-color-btn sel-color-" + activeStyle + (isCurrent ? ' active' : '')}
                  data-color={c}
                  onClick={() => applyHighlight(c)}
                  title={c}
                  aria-label={c + ' ' + activeStyle}
                  role="radio"
                  aria-checked={isCurrent}
                />
              );
            })}
          </div>
        </>
      )}
      {choosingLink && canHoldShare && shareChoices()}
      {/* Note works for multi-verse / multi-paragraph selections too (handleNote's multiVerse branch). */}
      <div className="rd-tiles sel-toolbar-actions">
        <button className="rd-tile sel-action-btn" onClick={handleNote} title="Note" aria-haspopup="dialog"><UiIcon name="note" /><span>Note</span></button>
        {showColors && (
          <button className="rd-tile sel-action-btn" onClick={handleLink} title="Link" aria-haspopup="dialog"><UiIcon name="link" /><span>Link</span></button>
        )}
        <button className="rd-tile sel-action-btn" onClick={copyText} title="Copy"><UiIcon name="copy" /><span>Copy</span></button>
        <button
          className="rd-tile sel-action-btn"
          onClick={onShareTap}
          onPointerDown={onSharePress}
          onPointerUp={onShareRelease}
          onPointerLeave={onShareRelease}
          onPointerCancel={onShareRelease}
          onContextMenu={onShareMenu}
          title={canHoldShare ? 'Share (' + byHand('press and hold', 'right-click') + ' for more choices)' : 'Share'}
        ><UiIcon name="share" /><span>Share</span></button>
        {/* product-3: Search switched off (window.__searchOff, use-search.js) drops the Search tile. A whole verse is not
            searched for: its own words would find it; nor a Hebrew or Greek word, since Search reads English. */}
        {window.__searchOff !== true && !(verses && (verses.whole || isOriginal(verses.first))) ? <button className="rd-tile sel-action-btn" onClick={handleSearch} title="Search"><UiIcon name="search" /><span>Search</span></button> : null}
      </div>
      {/* What stands around a verse: each opens its list in one sheet (VerseSheet). */}
      {verses && onNavigate && (
        <div className="rd-tiles sel-verse-tiles">
          <button type="button" className="rd-tile" onClick={() => openAbout('related')} aria-haspopup="dialog"><UiIcon name="arcs" /><span>Related verses</span></button>
          <button type="button" className="rd-tile" onClick={() => openAbout('letters')} aria-haspopup="dialog" disabled={!!quoting && !quoting.length}>
            <UiIcon name="letters" /><span>{!quoting ? 'Letters' : quoting.length ? countOf(quoting.length, 'letter') : 'No letters'}</span></button>
          <button type="button" className="rd-tile" onClick={() => openAbout('compare')} aria-haspopup="dialog" aria-label="Compare translations"><UiIcon name="list" /><span>Compare</span></button>
          <button type="button" className="rd-tile" onClick={() => openAbout('words')} aria-haspopup="dialog">
            <b className="ow-tile" aria-hidden="true">{tongueOf(verses.parts[0].bookId) === 'Hebrew' ? 'א' : 'α'}</b><span>{tongueOf(verses.parts[0].bookId)}</span></button>
        </div>
      )}
      {/* The pair row: Listen from here (only on text with a recording), a letter's
          door to its scriptures, an Answers card, and Remove when the words already carry a mark. */}
      {hasPair && (
        <div className="rd-pair">
          {selInfo.listen && (
            <button type="button" className="rd-pair-btn sel-listen-btn" onClick={handleListen}><UiIcon name="play" filled /><span>Listen from here</span></button>
          )}
          {webDoor && !verses && (
            <button type="button" className="rd-pair-btn sel-web-btn" data-door="web" onClick={handleWeb}><UiIcon name="web" /><span>{webDoor.label}</span></button>
          )}
          {cardKey && (
            <button type="button" className="rd-pair-btn sel-web-btn" data-door="card" aria-haspopup="dialog" onClick={handleCard}><UiIcon name="share" /><span>Share as a card</span></button>
          )}
          {(selInfo.existingHl || mvHasExisting) && (
            <button
              type="button"
              className="rd-pair-btn is-danger sel-color-clear"
              onClick={() => {
                let n = 0;
                selectionGroups().forEach((gid) => { if (typeof NoteStore !== 'undefined' && NoteStore.get(gid)) n += 1; });
                setRemoveNoteCount(n);
                setConfirmingRemove(true);
              }}
              title="Remove highlight"
              aria-label="Remove highlight"
            ><UiIcon name="trash" /><span>Remove</span></button>
          )}
        </div>
      )}
      </>
      )}
    </div>
  );
}
