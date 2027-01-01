/* ═══════════════════════════════════════════════════════════════════════
   SelectionToolbar — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { annAbove, annVisible, uncoveredLine } from '../../renderer/mark-overlap.js';
import { copyNow, shareText } from '../../utils/copy-share.js';
import { CopyFallbackSheet } from './CopyFallbackSheet.jsx';
import { AnswersCardSheet } from './AnswersCardSheet.jsx';
import { VerseSheet } from './VerseSheet.jsx';
import { translationLang } from '../../data/translations.js';
import { partsOf } from '../../utils/verse-about.js';
import { useLettersCiting } from '../../hooks/use-letters-citing.js';
import { answersIsTopicKey, answersCardFor, answersCardWords } from '../../utils/answers-extras.js';
import { answersIndexOf } from '../../utils/answers-search.js';
import { _bookmarkSourceLabel } from '../../utils/bookmark-source.js';
import { verseKeyParts } from '../../utils/hl-keys.js';
import { verseToKeep } from '../../utils/verse-beside.js';
import { isVerseKey, passageCopy, passageLabel, passageSourceFor, pageEdition, plainText } from '../../utils/passage-copy.js';
import { sharedText, canSwapLink, canCite, ownChoice, shareLinkSetting } from '../../utils/share-ending.js';
import { readingBlocksIn, readingRange } from '../../utils/reading-range.js';
import { listenFromTarget, startListenFrom } from '../../utils/listen-from.js';
// A dragged selection stays in the reading column and scrolls it gently at the edges (rs1); the bottom dock's top.
import { startSelectionDrag, selectionDragging, columnShifted, chosenByPage, liveColumnOf, readingEdges, caretAt, appleTouch, firefoxTouch } from './selection-drag.js';
import { chosenWords, hasWordChar, nearestWordRange } from './selection-word.js';
import { SheetGrab } from '../components/SheetHandle.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { Tiles } from '../components/Tiles.jsx';
import { hasRoom, standsClear, useNearWords } from '../components/near.js';
import { stickyCover, READ_DOWN } from '../components/MiniTitleBand.jsx';
import { lendPlace } from '../../utils/scroll-place.js';
import { offerFocusReturn, focusPlace } from '../../utils/focus-return.js';
import { onPassageChosen, openPassage, stepPassage, passageSteps, passageUnit, passageWords, tapPassage, choosePassages } from '../../utils/passage-pick.js';
import { startHoldAim } from './hold-aim.js';
import { barRoom, hasGoogleBar, keptAway, makeRoom, scrolled, wordsHeld } from './google-bar.js';
import { allWords, marksDrawn, marksHere, verseAt, versesOfMark, wordHeld, holdBetweenLines, tapOpensVerse, selectionPlace, ROLLING_MS, TAP_MS } from './verse-tap.js';
import { DOUBLE_TAP_MS, MAX_TAP_DISTANCE_PX, FULLSCREEN_GESTURE_EVENT } from '../../utils/fullscreen-gesture-event.js';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { citedBy } from '../../utils/scripture-web/verse-cites.js';
import { countOf } from '../../utils/download-tree.js';
import { tabsOpen, subscribeTabsOpen } from '../../utils/tab-switcher-state.js';
import { tongueAt } from '../../utils/book-category.js';
import { offsetIn } from '../components/ReadAlongHighlight.jsx';

// A mark records its words in the form applyDOMHighlights looks for them in (v05-02): one reading of the block for both.
import { chromeAwareView, viewText } from '../../renderer/anchor-view.js';
import { alsoKeys, keyedBlock } from '../../renderer/mark-keys.js';
import { snapshotGroups, offerUndoRemoved, changeMarks, hideMarkToasts } from '../../utils/annotation-undo.js';

/** The words chosen on the page are let go. */
const dropSelection = () => { const s = window.getSelection(); if (s) s.removeAllRanges(); };

/** The words are let go, then their marks change. Verses drawn anew before the page has shown the choice gone stay gray in
 *  Safari on a Mac, as if still chosen: there the marks change a moment later (0 and 30 ms were too soon). Never with a
 *  finger: an iPhone brings its keyboard only within the tap. @param {() => void} change */
const dropThenMark = (change) => {
  dropSelection();
  if (/** @type {any} */ (window).GestureEvent && !navigator.maxTouchPoints) setTimeout(change, 100); else change();
};

/** Does the page show this verse in Hebrew or Greek? Its own lang says so: the Study Bible's Matthew, and a verse whose
 *  edition is still on its way, are in English under the same setting. @param {string} key */
const isOriginal = (key) => !!document.querySelector(['he', 'el'].map((l) => '[lang=' + l + '] [data-hl-key="' + key + '"]').join());

/** The sign of the reader's own link, in the text and after a verse. */
const LINK_SIGN = '.inline-link-icon, .verse-link-icon';

/** The Undo toast's word for a new mark (U06.2). @param {string} kind */
const markedLabel = (kind) => (kind === 'underline' ? 'Underlined' : kind === 'squiggle' ? 'Wavy underline added' : 'Highlighted');

/** Focus to `el`, and the chosen words stay chosen. Safari lets go of a selection as soon as something that does not hold it
    takes the focus (WebKit, clearSelectionIfNeeded): the toolbar rose, took the focus, had no words any more and left again
    (Brianna, 12-23). @param {HTMLElement} el */
function focusKeepingWords(el) {
  const sel = window.getSelection();
  const was = sel && sel.rangeCount && !sel.isCollapsed ? { a: sel.anchorNode, ao: sel.anchorOffset, f: sel.focusNode, fo: sel.focusOffset } : null;
  el.focus({ preventScroll: true });
  if (sel && was && was.a && was.f && (!sel.rangeCount || sel.isCollapsed)) sel.setBaseAndExtent(was.a, was.ao, was.f, was.fo);
}

/** The focus to one of the sheet's own buttons; not on an iPhone, where the words and their handles go with it (below). @param {any} el */
const focusOff = (el) => { if (el && !appleTouch(window)) focusKeepingWords(el); };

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
  const end = answersIsTopicKey(ANSWERS, ((selInfo.multiSpans || []).slice(-1)[0] || {}).key || '');
  return answersCardFor(entry, item, k.index, words, meta && meta.sections, end ? end.index : k.index);
}

/** Where Share's "With title and date" says the words are from: the selection's source, with the date an Answers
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
  const box = b.container || keyedBlock(document, b.key);
  const whole = verses.length === spans.length && a.start === 0 && !!box && !(box.textContent || '').slice(b.end).trim();
  return { label: passageLabel(a.key, b.key), first: a.key, parts: partsOf(verses.map((/** @type {any} */ s) => s.key)), whole };
}

/** The Scripture Web's door for a selection (the navigation stream, w3; the digest's A2): a Bible
    verse opens the web on the selection's verses (at the foot of its related verses, VerseSheet), a letter,
    entry or study chapter opens its scriptures (letter mode). The routes
    say whether the page has one (window.__openScriptureWeb's check, screen-routes.jsx); null when
    it has none, or nothing registered the bridge.
    @param {any} selInfo
    @returns {{ start: any, label: string } | null} */
function webDoorOf(selInfo) {
  const open = typeof window !== 'undefined' ? /** @type {any} */ (window).__openScriptureWeb : null;
  if (!selInfo || typeof open !== 'function') return null;
  const key = selInfo.hlKey || (selInfo.multiSpans && selInfo.multiSpans[0] ? selInfo.multiSpans[0].key : '') || '';
  if (/^bible:[^:]+:\d+:\d+$/.test(key)) {
    const start = { verse: /** @type {any} */ (versesOf(selInfo)).parts[0] };
    return open(start, { check: true }) ? { start, label: '' } : null;
  }
  if (/^(letter|wtlb):/.test(key)) {
    // r-sel: half the pair row; it reads for a letter and an Answers topic alike. intuit-fix #47: "Scriptures it cites"
    // says what opens (was "Its Scriptures")
    return open('this-letter', { check: true }) ? { start: 'this-letter', label: 'Scriptures it quotes' } : null;
  }
  return null;
}

/** What the verses' sheet opens on for the word at a point in Hebrew or Greek: `run`, its element, says which verses it is from.
    @param {any} run @param {number} x @param {number} y */
function wordAbout(run, x, y) {
  const keys = (run.dataset.ow || run.dataset.hlKey).split(' '), on = caretAt(document, x, y), web = webDoorOf({ hlKey: keys[0] });
  // A mark's words, alone: a verse may have them twice, so they are looked for in the verse they stand in on the page.
  const words = run.textContent, at = Number(run.dataset.at), verse = keyedBlock(document, keys[0])?.textContent || '', there = at > 0 && verse.startsWith(words, at);
  return { tab: 'words', label: passageLabel(keys[0], keys[keys.length - 1]), parts: partsOf(keys), edition: 'orig', run: there ? verse : words,
    offset: Math.max(0, on ? offsetIn(run, on.node, on.offset) : 0) + (there ? at : 0), web: web && web.start };
}

/* The reference a shared passage carries (passageLabel: "John
   3:16-18", "John 3:36-4:2") and the reader's translation after it
   (translationTag, n6-10) live in utils/passage-copy.js with Copy's: one
   definition of how a passage is named. */

/** The words of a stretch as a mark records them (anchor-view.js). @param {Element | null} container @param {string} all its
    textContent @param {number} start @param {number} end */
const hlDisplayText = (container, all, start, end) => (container && viewText(chromeAwareView(container), start, end)) || all.slice(start, end);

/** Two ranges over the same boundary points.
    @param {Range | null | undefined} a @param {Range | null | undefined} b */
function sameRange(a, b) {
  return !!a && !!b && a.startContainer === b.startContainer && a.startOffset === b.startOffset
    && a.endContainer === b.endContainer && a.endOffset === b.endOffset;
}

/** The sheet's rounded top corners (px): the page shows beside them. */
const SHEET_ROUND = 20;

/** FIXC: how far the reading column must scroll (down; up is negative) so the chosen words show above the docked sheet, which
    rises over the lower part of the screen. `pad` is the part of that scroll the column cannot make (the chapter's last
    lines): extra room at its foot while the sheet is up.
    `keep` 'whole' (a verse tapped, a paragraph stepped to): all of it, between `cover`, where the page's top bands end, and
    the sheet; where that is too little room, its beginning. Otherwise a finger chose the words, and what it did stays in
    sight: their end with the handle Android hangs under it, or their start ('start') where it drew that up the page. An end
    below the screen counts as not seen: the start stays, so a select-all moves nothing. `top`: the first line that shows now.
    @param {{ selTop: number, selBottom: number, sheetTop: number, viewportH: number, lineH: number, maxScrollDown: number,
      maxScrollUp?: number, keep?: 'whole' | 'start' | 'end', top?: number, cover?: number }} a
    @returns {{ scroll: number, pad: number }} */
export function selectionClearance({ selTop, selBottom, sheetTop, viewportH, lineH, maxScrollDown, maxScrollUp = 0, keep = 'end', top = 0, cover = top }) {
  const gap = Math.min(Math.max(lineH, 32), 80);   // the end handle hangs about a line under the words
  let scroll;
  if (keep === 'whole') {
    const spare = sheetTop - cover - (selBottom - selTop), start = Math.floor(selTop - cover);
    const over = Math.ceil(selBottom + Math.min(gap, spare) - sheetTop);
    if (spare < 0) scroll = selTop >= top && start < lineH ? 0 : start;   // not for less than a line more of it
    else scroll = over > 0 ? over : selTop < top ? start : 0;
    scroll = Math.max(scroll, 0 - Math.ceil(maxScrollUp));
  } else {
    const most = keep === 'start' || selBottom > viewportH ? Math.floor(selTop - top) : Infinity;
    scroll = Math.max(0, Math.min(Math.ceil(selBottom + gap - sheetTop), most));
  }
  return { scroll, pad: Math.max(0, scroll - Math.max(0, Math.floor(maxScrollDown))) };
}

/** How long after a first tap the page stays as it is for a second one. A mouse's double click may take half a second (Windows' own, and a Mac's). @param {string} hand */
const secondTapMs = (hand) => (hand === 'mouse' ? 500 : DOUBLE_TAP_MS);

/** Air over a verse the sheet brought into sight (px), and how long the page takes to get there (ms). */
const AIR = 8, GLIDE_MS = 700;
/** @param {HTMLElement} col @param {number} top */
const glide = (col, top) => { if (col.scrollTo) col.scrollTo({ top, behavior: scrollBehavior() }); else col.scrollTop = top; };

/** Would the page, back at `top`, lose the line the voice is reading, which it shows at `at`? @param {{ col: HTMLElement, at: number, top: number }} home */
function losesVoice({ col, at, top: to }) {
  const lit = window.CSS && CSS.highlights && CSS.highlights.get('vot-reading'), line = /** @type {Range | undefined} */ (lit && [...lit][0]);
  if (!line || AudioPlayer.getState().status !== 'playing' || !col.contains(line.startContainer)) return false;
  const r = line.getBoundingClientRect(), { top, bottom } = readingEdges(col), y = col.scrollTop;
  const shows = (/** @type {number} */ s) => r.top + y - s >= top && r.bottom + y - s <= bottom;
  return shows(at) && !shows(to);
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

/** What the toolbar is called: the chosen words, then what it is. In its name, not its description: TalkBack on the S22
    leaves a description out. @param {string} words */
function selectionName(words) {
  return (words ? words + (/[.!?…]["”’)]*$/.test(words) ? ' ' : '. ') : '') + 'Text selection actions';
}

/** The toolbar's first row (utils/passage-pick.js): from one word to the whole verse, on to the next, and the next as
    well (`more`: over verses the + beside their name does that, for everyone). For the voice and the keyboard: drawn only
    while the keyboard is on it or once a step was taken (app.css .sel-steps: a press by TalkBack is no keyboard's, and the
    row folded away under it), since a finger taps the verse it means. The line over it says the chosen words again after
    each step (aria-live without role="status": TalkBack says "status" for an empty one).
    @param {{ info: any, at: ReturnType<typeof passageSteps>, words: string, said: '' | 'words' | 'row', more: boolean, onStep: (step: 'whole' | 'next' | 'prev' | 'more') => void }} props */
function PassageSteps({ info, at, words, said, more, onStep }) {
  // "Whole verse" stays once it was offered: pressing it must not take the button from under the focus.
  const part = React.useRef(false);
  if (at && !at.whole) part.current = true;
  const unit = passageUnit(info);
  if (!at) return null;
  const button = (/** @type {'whole' | 'next' | 'prev' | 'more'} */ step, /** @type {string} */ label, /** @type {boolean} */ off) => (
    <button type="button" className="ui-btn is-small" data-step={step} aria-disabled={off || undefined} onClick={off ? undefined : () => onStep(step)}>{label}</button>
  );
  return (
    <div className={'sel-steps' + (said === 'row' ? ' is-open' : '')} role="group" aria-label={'Choose another ' + unit}>
      <span className="sr-only" aria-live="polite">{said && !appleTouch(window) ? words : ''}</span>
      {part.current ? button('whole', 'Whole ' + unit, at.whole) : null}
      {button('prev', 'Previous ' + unit, !at.prev)}
      {button('next', 'Next ' + unit, !at.next)}
      {more ? button('more', 'Add the next ' + unit, !at.more) : null}
    </div>
  );
}

/** What Share offers, above the actions (Corbin 12-27: "they pop up when you tap share"): the link Settings > Sharing names,
    the other one, or, without two links to choose between, what the setting sends (onOwn), and the letter's title and date over
    the website's link. A choice this passage does not have is null. The keyboard and the voice go to the first. Escape and
    Android Back close it (the registry).
    @param {{ onApp: (() => void) | null, onSite: (() => void) | null, onOwn: (() => void) | null, onCite: (() => void) | null, citeLabel: string, onCancel: () => void }} props */
function ShareLinkChoice({ onApp, onSite, onOwn, onCite, citeLabel, onCancel }) {
  const id = React.useId();
  const row = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  useModalRegistry({ id: 'share-link-choice:' + id, dismiss: onCancel });
  React.useEffect(() => { focusOff(/** @type {HTMLDivElement} */ (row.current).firstElementChild); }, []);
  const links = [
    onApp ? <button key="app" type="button" className="sel-link-choice-btn" onClick={onApp}>App link</button> : null,
    onSite ? <button key="site" type="button" className="sel-link-choice-btn" onClick={onSite}>Website link</button> : null,
  ];
  return (
    <div ref={row} className="sel-toolbar-row sel-link-choice" role="group" aria-label="What to share with">
      {shareLinkSetting() === 'site' ? links.reverse() : links}
      {onOwn ? <button type="button" className="sel-link-choice-btn" onClick={onOwn}>{ownChoice()}</button> : null}
      {onCite ? <button type="button" className="sel-link-choice-btn" onClick={onCite}>{citeLabel}</button> : null}
      <button type="button" className="sel-link-choice-cancel" onClick={onCancel} aria-label="Cancel">Cancel</button>
    </div>
  );
}


/** The recolour step of applyHighlight: what happens to the marks whose range
    exactly matches the new selection, with a sentence's close or without it (`bare`), and with a psalm's title before the
    whole verse or without it (marks until 12-25 took it in). A recolour never deletes a note (sr14,
    sweep batch 2026-10-14 #0: notes are keyed by groupId, and removing the group
    with its note emptied My Notes of it). An unnoted mark is replaced, on the
    blocks chosen only. A noted group whose marks ARE the new marks takes the new style and
    colour in place, as the mark's own recolour chip does (AnnotationActionChip),
    so its id and note survive. So does a mark made on the whole verse in another translation
    (`apart`, marksOn): it stays on the words it was made on. A noted group that only partly matches (a wider
    selection, or a note running past it) is left as it is: the new mark, made
    after it, paints over it and the note's icon stays. A dotted line is no part of this: it stands for some of the
    verse's words, and a color for the verse is not theirs. Nor is a mark that goes on in the next paragraph of a letter's
    other copy (`part`, utils/twin-letters.js).
    @param {ReturnType<typeof marksFor>} planned  the new group's marks
    @param {'highlight' | 'underline' | 'squiggle' | 'note'} kind @param {string} color
    @returns {boolean} true when a group took the style as it stands (make no new group) */
function recolourExactGroups(planned, kind, color) {
  // On all of a verse it is drawn to the signs at the verse's ends, which the words chosen leave out.
  const same = (h, p) => (h.apart ? p.whole : p.whole ? h.start <= p.start && h.end >= p.bare : h.start === p.start && (h.end === p.end || h.end === p.bare));
  const stay = new Set();
  let restyled = false;
  const here = planned.map((p) => marksDrawn(p.container, p.key).filter((h) => !h.dotted && !h.part && same(h, p)));
  const fits = (/** @type {string} */ gid) => AnnotationStore.getByGroup(gid).length === planned.length && here.every((marks) => marks.some((h) => h.groupId === gid));
  const whole = new Set(here.flat().filter((h) => h.apart && fits(h.groupId)).map((h) => h.groupId));   // before any goes
  here.forEach((marks, i) => marks.forEach((h) => {
    if (whole.has(h.groupId) || NoteStore.get(h.groupId)) stay.add(h.groupId);
    else keysOf([planned[i]]).forEach((k) => AnnotationStore.remove(k, h.id));
  }));
  stay.forEach(function(gid) {
    if (!fits(gid)) return;
    AnnotationStore.convertGroup(gid, kind);
    AnnotationStore.recolorGroup(gid, color);
    NoteStore.update(gid, { color: color });
    restyled = true;
  });
  return restyled;
}

/** A mark over all of these words. Marks kept before 12-23 end at a sentence's last word (`bare`), without its period. A dotted
    one (marksOn) is on some words of the verse, nobody here knows which: only the whole verse has it.
    @param {any} h @param {{ start: number, end: number, bare?: number, whole?: boolean }} r */
const covers = (h, r) => (!h.dotted || r.whole) && h.start <= r.start && h.end >= Math.max(r.bare || r.end, r.start + 1);

/** The words chosen in a block, as a mark keeps them; `whole`: they are all it has. @param {Element | null} container @param {string} all its textContent @param {number} start @param {number} end
    @param {boolean} [goesOn]  in the next block */
const wordsChosen = (container, all, start, end, goesOn) => {
  const r = chosenWords(container, all, start, end, goesOn);
  return { ...r, whole: allWords(container, all, r.start, r.end) };
};

/** The mark that shows over all of these words (mark-overlap.js: a verse of a noted passage colored anew lies over the passage's
    color). By its words, as a mark is kept: a tap chooses the verse with its full stop, which is in no mark, so a highlighted
    verse had no Remove and none of its colors lit. Over several blocks: where one color and style is over them all.
    @param {any[]} spans */
const markOver = (spans) => {
  const [one, ...more] = spans.map(({ container, key, start, end }) => {
    const marks = marksDrawn(container, key), words = marks.length ? wordsChosen(container, container.textContent, start, end) : null;
    const over = words ? marks.filter((h) => covers(h, words)) : [], seen = over.filter((h) => !h.dotted && annVisible(h));
    return seen.length ? seen.reduce((a, b) => (annAbove(b, a) ? b : a)) : over[0];
  });
  return more.every((h) => (h && h.color + h.kind) === (one && one.color + one.kind)) && one;
};

/** The marks a selection makes: the words chosen in each of its blocks, by the offsets measured when the toolbar rose
    (sweep v32), never the live selection. None for a block where no word is. @param {any} selInfo */
function marksFor(selInfo) {
  const spans = selInfo.multiVerse ? selInfo.multiSpans || []
    : [{ ...selInfo, key: selInfo.hlKey, container: keyedBlock(document, selInfo.hlKey) }];
  return spans.map((/** @type {any} */ { container, key, start, end }, /** @type {number} */ i) => {
    const all = container ? container.textContent : selInfo.text, r = wordsChosen(container, all, start, end, i < spans.length - 1);
    return { key, container, ...r, text: hlDisplayText(container, all, r.start, r.end) };
  }).filter((/** @type {any} */ p) => p.start < p.end);
}

/** The keys these words' marks are kept under. @param {any[]} planned @returns {string[]} */
const keysOf = (planned) => planned.flatMap((p) => [p.key, ...alsoKeys(p.container)]);

/** Keep them as one mark. @param {any[]} planned @param {'highlight' | 'underline' | 'squiggle' | 'note'} kind @param {string} color
    @returns {string} its groupId */
function addMarks(planned, kind, color) {
  const groupId = hlId();
  // A verse's mark keeps the translation it was made in: a copy of its words names that one (markSource). Marked whole, it says
  // that as well: in another translation it is still that verse (utils/whole-verse.js).
  const edition = (/** @type {Element | null} */ el) => el?.closest('[data-translation]')?.getAttribute('data-translation');
  const from = (/** @type {any} */ { container, text, whole }) => {
    const bible = edition(container) || undefined;
    return whole ? { whole: bible || 1 } : { bible, verse: verseToKeep(bible, container.textContent, text) };
  };
  planned.forEach((p) => {
    const { key, start, end, text } = p;
    AnnotationStore.add(key, { id: hlId(), groupId, kind, start, end, color, text, created: Date.now(), ...(isVerseKey(key) && from(p)) });
  });
  return groupId;
}

/** What Remove takes, and its question names (ANN2). In one block the mark the sheet shows, for one under it shows again (with
    it an unnoted one on exactly its words, left there by an older version); over several, every mark the chosen words touch. Of
    a passage's mark, on verses chosen whole, only what is on them, as a color given to one of its verses is that verse's
    (12-27: "John 3:17" took 16 and 18 along); with a note on it, all of it. By the offsets measured when the toolbar rose
    (sweep v32): the live selection may be gone by the second tap. @param {any} info selInfo */
function marksToRemove(info) {
  const shown = !info.multiVerse && info.existingHl, planned = marksFor(info), keys = keysOf(planned);
  const part = planned.every((p) => p.whole && isVerseKey(p.key));
  return snapshotGroups(new Set(planned.flatMap((p) => marksDrawn(p.container, p.key)
    .filter((h) => (shown ? h.id === shown.id || (h.start === shown.start && h.end === shown.end && !NoteStore.get(h.groupId))
      : h.start < p.end && h.end > p.start && (!h.dotted || p.whole))).map((h) => h.groupId))))
    .map((s) => (part && !s.note ? { ...s, segs: s.segs.filter(({ key }) => keys.includes(key)) } : s));
}

/** "3 highlights and 1 note": several marks that go. A note with no color is a note, not a highlight. '' for one mark.
    @param {any} info selInfo @param {ReturnType<typeof snapshotGroups>} gone */
const howMany = (info, gone) => (info.multiVerse && gone.length > 1
  ? [[gone.filter((s) => annVisible(s.segs[0].ann)), 'highlight'], [gone.filter((s) => s.note), 'note']].filter(([of]) => of.length)
    .map(([of, noun]) => countOf(of.length, /** @type {string} */ (noun))).join(' and ') : '');

/** What is asked before Remove: how many marks go, whether what the reader wrote goes with them, and which older mark shows
    again (RC.11). @param {any} info selInfo @param {ReturnType<typeof snapshotGroups>} gone */
function removeQuestion(info, gone) {
  const noted = gone.some((s) => s.note);
  return ['Remove ' + (howMany(info, gone) || 'this highlight' + (noted ? ' and its note' : '')) + '?', noted && 'What you wrote is deleted too.',
    uncoveredLine(gone.map((s) => s.gid), { get: marksHere.get, getByGroup: (/** @type {string} */ gid) => marksHere.of(/** @type {any} */ (gone.find((s) => s.gid === gid)).segs) }),
  ].filter(Boolean).join(' ');
}

/** The toolbar, and on an iPhone the line that says what was just chosen: the focus stays on the page there (below), and
 *  the sheet stands at the far end of the page's order. In the page before the tap: one that comes with its words is often
 *  not read. @param {Omit<Parameters<typeof Toolbar>[0], 'onChosen'>} props */
export function SelectionToolbar(props) {
  const [chosen, setChosen] = React.useState('');
  return (
    <>
      {appleTouch(window) ? <span className="sr-only" aria-live="polite">{chosen}</span> : null}
      <Toolbar {...props} onChosen={setChosen} />
    </>
  );
}

/** `onNavigate` opens a place named by an endpoint (use-navigate-to-link.js); without it a verse has no lists around it.
 *  @param {{ onLinkRequest: any, onNoteRequest: any, onNavigate?: (endpoint: any, meta: any) => void, onChosen: (words: string) => void }} props */
function Toolbar({ onLinkRequest, onNoteRequest, onNavigate, onChosen }) {
  const [visible, setVisible] = React.useState(false);
  const closeSheet = React.useCallback(() => { dropSelection(); setVisible(false); }, []);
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
  // A15: the passage a Copy / Share could not deliver ({ text, verb }), kept
  // on screen by CopyFallbackSheet after the toolbar itself has closed.
  const [copyFallback, setCopyFallback] = React.useState(/** @type {{ text: string, verb: 'copy' | 'share' } | null} */ (null));
  // AOGCG O6: the share card a passage of an Answers topic became, its sheet open once the toolbar has closed.
  const [card, setCard] = React.useState(/** @type {import('../../utils/answers-extras.js').AnswersCard | null} */ (null));
  // What stands around the verses that were chosen (VerseSheet), open once the toolbar has closed.
  const [about, setAbout] = React.useState(/** @type {{ tab: string, label: string, parts: any[], edition: string, run?: string, offset?: number, chosen?: any, web: any } | null} */ (null));
  // Back from a verse or a letter opened in that sheet opens it again where it was left (reopenFrom, use-from-letter-stack.js).
  React.useEffect(() => {
    const again = (/** @type {any} */ e) => setAbout(e.detail);
    window.addEventListener('vot:verse-sheet', again);
    return () => window.removeEventListener('vot:verse-sheet', again);
  }, []);
  // A touch that is no tap (it stopped a rolling page, was a second finger, or rested) was lifted then. Its click comes just after.
  const refusedRef = React.useRef(-Infinity);
  // Hebrew or Greek wherever else it stands (VerseLines.jsx quotesKept), and with Enter in its chapter: the same card, over what is there.
  // First of all listeners: a row or a card under the word keeps its own tap for the rest of it.
  React.useEffect(() => {
    let held = -Infinity;   // when a finger last came down with words chosen (its tap lets them go), or a double tap went full screen
    let later = /** @type {any} */ (0);
    const chosen = () => { const s = window.getSelection(); return !!s && !s.isCollapsed; };
    let sheet = /** @type {Element | null} */ (null);   // the open sheet the press began in
    const spend = () => { held = performance.now(); };
    const onDown = (/** @type {any} */ e) => { clearTimeout(later); held = chosen() ? performance.now() : -Infinity; sheet = e.target.closest?.('[aria-modal]'); };
    const onWord = (/** @type {any} */ e) => {
      const el = e.target instanceof Element ? e.target : null, tap = e.type === 'click';
      // Words of a note chosen with a drag that ends beside its sheet: the browser's click is on what holds both, and was
      // taken for a tap beside the sheet, which puts it away.
      if (tap && sheet && el?.contains(sheet.parentElement)) { e.stopPropagation(); return; }
      if (!el || (tap ? chosen() || performance.now() - Math.max(held, refusedRef.current) < 700 : e.key !== 'Enter' && e.key !== ' ')) return;
      const run = el.closest('[data-ow]') || (e.key === 'Enter' && el.matches('.verse[tabindex="0"]') ? el.querySelector('[data-hl-key]') : null);
      const word = run && wordAbout(run, e.clientX, e.clientY);
      if (!word || !word.parts.length) return;
      e.preventDefault();
      e.stopPropagation();
      const show = () => setAbout((a) => (a ? { ...a, tab: 'words', run: word.run, offset: word.offset } : word));
      // On a page, not in a sheet over it, once no second tap (full screen) has come, as in its chapter.
      if (tap && el.closest('.screen-scroll')) later = setTimeout(show, 250); else show();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('click', onWord, true);
    document.addEventListener('keydown', onWord, true);
    document.addEventListener(FULLSCREEN_GESTURE_EVENT, spend);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('click', onWord, true);
      document.removeEventListener('keydown', onWord, true);
      document.removeEventListener(FULLSCREEN_GESTURE_EVENT, spend);
    };
  }, []);
  const verses = React.useMemo(() => versesOf(selInfo), [selInfo]);
  const steps = React.useMemo(() => { try { return visible && selInfo ? passageSteps(selInfo) : null; } catch (_e) { return null; } }, [visible, selInfo]);
  const words = React.useMemo(() => (visible && selInfo ? passageWords(selInfo) : ''), [visible, selInfo]);
  React.useEffect(() => { onChosen(words); }, [words, onChosen]);
  const { letters: quoting } = useLettersCiting(visible && verses ? verses.parts : null);
  const [choosingLink, setChoosingLink] = React.useState(false);   // Share's row of choices is open
  const shareRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  const removeRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  // A sheet that goes takes its questions along: one before Remove left unanswered stood in the next sheet for a frame, and on
  // an iPhone it took the words. The same words chosen again (onFocus) leave it open.
  React.useEffect(() => { setConfirmingRemove(false); setChoosingLink(false); }, [words, visible]);

  // W1.5(a.2) — register with the central modal registry while the toolbar
  // is visible so Escape dismisses the selection (via __hideSelectionToolbar's
  // setVisible + clear-selection routine) instead of firing back-nav. The
  // toolbar is ALWAYS MOUNTED (the AppShellSheets parent doesn't gate it),
  // so the registration is gated on `visible` state instead.
  useModalRegistry({
    id: 'selection-toolbar',
    dismiss: closeSheet,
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
  const takeFocusRef = React.useRef(/** @type {'' | 'sheet' | 'steps' | 'none'} */ (''));
  const raiseRef = React.useRef(/** @type {(() => void) | null} */ (null));               // computeAndShow, below
  const [said, setSaid] = React.useState(/** @type {'' | 'words' | 'row'} */ (''));       // a step was taken: say what is chosen now ('row': and keep the steps drawn)
  React.useEffect(() => {
    const how = takeFocusRef.current;
    takeFocusRef.current = '';
    const el = /** @type {HTMLElement | null} */ (toolbarRef.current);
    if (!visible) { setSaid(''); return; }
    if (!how || how === 'none' || !el || (how === 'sheet' && (appleTouch(window) || keptAway()))) return;
    const to = /** @type {HTMLElement} */ ((how === 'steps' && el.querySelector('.sel-steps [data-step="next"]:not([aria-disabled])')) || el);
    focusKeepingWords(to);
  }, [visible]);
  React.useEffect(() => {
    onPassageChosen((tapped) => {
      const sel = window.getSelection();
      if (tapped && sel) {
        pickRef.current = { on: null, first: sel.getRangeAt(0).startContainer, words: String(sel), at: performance.now() };
        if (handRef.current !== 'mouse') takeFocusRef.current = 'sheet';
      } else { takeFocusRef.current = 'steps'; steppedRef.current = String(sel); setSaid('row'); }
      if (raiseRef.current) raiseRef.current();
    });
    // Focus comes back to the verse it was about (above): Enter there raises the toolbar for it again. Not the second Enter
    // of two on a color: it chose the verse, no toolbar rose, and Escape then left the page.
    const onEnter = (/** @type {KeyboardEvent} */ e) => {
      const on = e.target instanceof Element ? e.target : null;
      if (e.key !== 'Enter' || suppressRef.current || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !on || on.getAttribute('role') || !on.matches('.verse[tabindex], [data-hl-key][tabindex]')) return;
      const own = on.matches('[data-hl-key]') ? on : on.querySelector('[data-hl-key]');
      if (openPassage(own)) e.preventDefault();
    };
    document.addEventListener('keydown', onEnter);
    return () => { onPassageChosen(null); document.removeEventListener('keydown', onEnter); };
  }, []);
  /** @param {'whole' | 'next' | 'prev' | 'more'} step */
  const takeStep = (step) => {
    if (!stepPassage(step, selInfo)) return;
    chosenByPage();
    steppedRef.current = step === 'more' ? '' : String(window.getSelection());   // the one just added is what he looks for
    setSaid('row');
    suppressRef.current = false;   // this press changes the words itself: held back, the old ones were said first
    if (raiseRef.current) raiseRef.current();
  };
  /** The + beside the verses' name (Corbin 12-27): the next verse as well; the - (the same day): the last one let go. What
   *  they chose is as a tap's: the sheet stays where it is (`held`, by the words too: a second press finds the same button),
   *  the page brings the last verse clear of it, and a tap on any verse goes to that one alone.
   *  @param {'more' | 'less'} step @param {HTMLElement} button */
  const resize = (step, button) => {
    if (!stepPassage(step, selInfo, false)) return;
    const r = /** @type {Selection} */ (window.getSelection()).getRangeAt(0), on = findHlContainer(r.endContainer);
    shownRangeRef.current = r.cloneRange();   // the words a moved focus chooses again (onFocus)
    // At one verse the - goes: the focus it had goes to the + beside it.
    if (step === 'less' && document.activeElement === button && on && on.contains(r.startContainer)) focusKeepingWords(/** @type {HTMLElement} */ (button.nextElementSibling));
    chosenByPage();
    pickRef.current = { on, first: r.startContainer, words: String(window.getSelection()), at: performance.now() - DOUBLE_TAP_MS, held: true };   // no second tap to wait for
    setSaid((s) => s || 'words');
    suppressRef.current = false;
    if (raiseRef.current) raiseRef.current();
  };
  const sizer = (/** @type {'more' | 'less'} */ step, /** @type {boolean} */ can, /** @type {string} */ label, /** @type {string} */ icon) => (
    <button type="button" className="sel-head-x is-more" onClick={can ? (e) => resize(step, e.currentTarget) : undefined} aria-disabled={!can || undefined} aria-label={label}><UiIcon name={icon} /></button>
  );
  // The toast lane sits just above this sheet while it is up (app.css body:has(.sel-toolbar)): --sel-sheet-h is how far
  // its top edge is from the bottom of the window (hub 11-16, sweep item 4 follow-up). No effect deps: the sheet mounts
  // and unmounts with the selection.
  React.useEffect(() => {
    const el = /** @type {HTMLElement | null} */ (toolbarRef.current);
    if (!el || typeof ResizeObserver === 'undefined' || hasRoom()) return undefined;   // by the words, not at the foot
    const set = () => { document.body.style.setProperty('--sel-sheet-h', Math.max(0, Math.round(window.innerHeight - el.getBoundingClientRect().top)) + 'px'); };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el, { box: 'border-box' });
    return () => { ro.disconnect(); document.body.style.removeProperty('--sel-sheet-h'); };
  });
  // "Highlighted · Undo" speaks of the words before these. It would stand right above this sheet, which is where the words
  // just chosen are, with their handles (seen on a phone, 12-23): it goes when the next words are chosen.
  React.useEffect(() => { if (visible) hideMarkToasts(); }, [visible]);
  const suppressRef = React.useRef(false);
  // What a tap chose (verse-tap.js): its verse, its words, and when; `on`: the verse tapped in a mark over several; `held`: by the + or the -, and where the page was put for it. While that sheet is up a tap on another verse moves it there, and
  // the page scrolls under the sheet. Any other selection ends it (computeAndShow).
  const pickRef = React.useRef(/** @type {{ on?: HTMLElement | null, first: Node, words: string, at: number, held?: true | { col: HTMLElement, from: number, at: number, t: number } } | null} */ (null));
  const steppedRef = React.useRef('');   // the words of the passage a step chose: whole ones, as a tap's are
  const widenedRef = React.useRef('');   // the words Chrome made of the held one (selection-drag.js): the page stays for them
  const pressedAtRef = React.useRef(0);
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
    window.__hideSelectionToolbar = closeSheet;
    return () => { window.__hideSelectionToolbar = null; };
  }, [closeSheet]);

  // FIXC: the docked sheet keeps the chosen words in sight. As it rises (and again after each settled handle drag, which
  // hands it a new selInfo), the reading column scrolls them clear of its top; at a chapter's foot the column first gets
  // the room it lacks. A finger's tap may be the first of two (full screen): the page waits until it is not.
  // One write, after the finger has lifted (the toolbar raises only then), so it fights no other scrollTop writer.
  // Closed again, the reader stands where he was (goHome), unless he has read on under the sheet, the voice has gone on, or
  // the page is another. Until then his kept place is that one too (lendPlace): he may leave with the sheet still up.
  const homeRef = React.useRef(/** @type {{ col: HTMLElement, block: Element, key: string | null, words: string, top: number, from: number, at: number, t: number } | null} */ (null));
  const homeTimerRef = React.useRef(/** @type {any} */ (null));
  const padRef = React.useRef(/** @type {{ col: HTMLElement, was: string, base: number, extra: number } | null} */ (null));
  const unpad = React.useCallback(() => {
    const p = padRef.current;
    if (p) { p.col.style.paddingBottom = p.was; padRef.current = null; }
  }, []);
  /** Is the page still where the sheet's own move left it, or on its way there? */
  const unmoved = (/** @type {{ col: HTMLElement, from: number, at: number, t: number }} */ { col, from, at, t }) => {
    const y = col.scrollTop, near = Math.abs(y - at) <= 2;
    return near || (performance.now() - t < GLIDE_MS && y > Math.min(from, at) - 2 && y < Math.max(from, at) + 2);
  };
  const goHome = React.useCallback((/** @type {boolean} */ atOnce = false) => {
    const h = homeRef.current;
    if (!h && !padRef.current) return;
    const sel = window.getSelection();
    if (visibleRef.current || (sel && !sel.isCollapsed)) return;   // lowered by a press, the words still chosen
    homeRef.current = null;
    const still = !!h && h.top !== h.at && h.block.isConnected && h.block.getAttribute('data-hl-key') === h.key && liveColumnOf(h.block) === h.col && unmoved(h);
    const back = still && !losesVoice(h);
    if (h && still) lendPlace(h.col, back ? h.top : undefined);
    if (h && back) { if (atOnce) h.col.scrollTop = h.top; else glide(h.col, h.top); }
    clearTimeout(homeTimerRef.current);
    if (back && !atOnce && scrollBehavior() === 'smooth' && h.col.scrollTo) homeTimerRef.current = setTimeout(unpad, GLIDE_MS);   // the room under the page goes once it is off the screen
    else unpad();
  }, [unpad]);
  const clearWords = React.useCallback((/** @type {boolean | void} */ turned) => {
    const el = /** @type {HTMLElement | null} */ (toolbarRef.current);
    const h = el ? el.offsetHeight : 0;
    if (!h) return;
    try {
      const pick = pickRef.current;
      if (pick && pressedAtRef.current > pick.at) return;   // a finger is on the page again: it is his to move
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      const col = /** @type {HTMLElement | null} */ (liveColumnOf(range.endContainer));
      if (!col) return;
      const words = String(sel), home = homeRef.current, stays = !!home && home.col === col && unmoved(home);
      if (words === widenedRef.current || (home && home.words === words && !(turned && pressedAtRef.current <= home.t))) return;   // the page moves once for them: held words sprang back at each lift of a finger that scrolled up the page
      const all = range.getBoundingClientRect();   // the sheet stands by these; a mark can be screens long: the verse he tapped stays in sight, not its first
      const rect = pick && pick.on ? pick.on.getBoundingClientRect() : all;
      const room = hasRoom(), held = room && pick?.held, vh = window.innerHeight - (room ? barRoom() : 0);
      if (!rect || (!rect.width && !rect.height)) return;
      const stands = room && !held && standsClear(all, h);
      if (stands && !(pick && rect.bottom > vh)) return;   // a tapped verse the foot of the window cuts comes up whole
      const block = findHlContainer(range.endContainer);
      const lh = block ? parseFloat(getComputedStyle(block).lineHeight) : NaN;
      const whole = !!pick || words === steppedRef.current;
      const keep = whole ? 'whole' : sel.focusNode === range.startContainer && sel.focusOffset === range.startOffset ? 'start' : 'end';
      const { top } = readingEdges(col), bands = col.getBoundingClientRect().top + stickyCover(col) + AIR, title = col.querySelector('.mini-title');
      const seat = held && /** @type {HTMLElement} */ (el).getBoundingClientRect();
      const clear = (/** @type {number} */ cover, under = false) => selectionClearance({
        selTop: rect.top, selBottom: rect.bottom, sheetTop: under ? vh : seat ? seat.top : vh - h - (room ? 24 : 0), viewportH: vh,
        lineH: lh > 0 && isFinite(lh) ? lh : 28, maxScrollDown: col.scrollHeight - col.clientHeight - col.scrollTop,
        maxScrollUp: col.scrollTop, keep, top: under ? cover : top, cover,
      });
      // The page's name steps aside as the page is read down (MiniTitleBand): there, its room is the words'.
      const down = clear(bands - (title ? title.getBoundingClientRect().height : 0));
      let to = down.scroll > READ_DOWN ? down : clear(bands);
      if (stands) {   // by no more than it is cut, where the sheet still stands over it then
        const cut = clear(bands, true);
        if (standsClear({ top: all.top - cut.scroll, bottom: all.bottom - cut.scroll }, h)) to = cut;
      }
      // Held, the sheet can have its room under it: there, where the verse has it whole and over it has not, or is there sooner.
      if (seat) {
        const foot = seat.bottom + AIR, under = clear(foot, true), over = seat.top - bands - rect.height, left = rect.top - under.scroll < foot ? -vh : vh - foot - rect.height;
        if (left >= 0 && over >= 0 ? Math.abs(under.scroll) < Math.abs(to.scroll) : left > over) to = under;
      }
      const { scroll, pad } = to, was = col.scrollTop, moved = { col, from: was, at: was + scroll, t: performance.now() };
      if (held) pick.held = moved;
      if (block) homeRef.current = { ...moved, block, key: block.getAttribute('data-hl-key'), words, top: home && stays ? home.top : was };
      if (!scroll) return;
      if (pad) {
        if (!padRef.current || padRef.current.col !== col) {
          unpad();
          padRef.current = { col, was: col.style.paddingBottom, base: parseFloat(getComputedStyle(col).paddingBottom) || 0, extra: 0 };
        }
        const p = padRef.current;
        p.extra += pad;
        col.style.paddingBottom = (p.base + p.extra) + 'px';
        // On a page shorter than its column (Psalm 117) the first of it only fills the empty room under the words: so much more.
        const short = Math.ceil(was + scroll - (col.scrollHeight - col.clientHeight));
        if (short > 0) col.style.paddingBottom = (p.base + (p.extra += short)) + 'px';
      }
      lendPlace(col, was + scroll);
      // On an iPhone a finger may still hold a handle, unheard: there the page is moved at once and the drag told of it.
      if (!whole && appleTouch(window)) { col.scrollTop += scroll; columnShifted(col, col.scrollTop - was); }
      else glide(col, was + scroll);
    } catch (_e) { /* the selection went mid-frame: nothing to clear */ }
  }, [findHlContainer, unpad]);
  React.useLayoutEffect(() => {
    if (!visible || !selInfo) { if (!visible) { makeRoom(false); goHome(); } else unpad(); return undefined; }
    clearTimeout(homeTimerRef.current);
    const pick = pickRef.current, left = pick ? secondTapMs(handRef.current) - (performance.now() - pick.at) : 0;
    /** @type {any} */ let t;
    if (left <= 0) clearWords(); else t = setTimeout(clearWords, left);
    // The phone turned: the page goes back to the place it had (use-scroll-memory.js), and there the words may be under the sheet.
    let width = window.innerWidth;
    const turn = () => { if (width !== (width = window.innerWidth)) t = setTimeout(clearWords, 0, true); };
    window.addEventListener('resize', turn);
    return () => { clearTimeout(t); window.removeEventListener('resize', turn); };
  }, [visible, selInfo, clearWords, goHome, unpad]);
  React.useEffect(() => () => { clearTimeout(homeTimerRef.current); unpad(); }, [unpad]);
  // Android draws a handle over everything, the sheet too: the end of a long choice that lies under it had its handle on
  // the sheet's buttons. Where the column is cut off, no handle is drawn; the sheet covers the cut: only once it has risen
  // or faded in, and at the height it has then (its question before Remove is a short one).
  React.useLayoutEffect(() => {
    if (!visible || adjusting || handRef.current !== 'touch' || appleTouch(window)) return undefined;
    const el = /** @type {HTMLElement | null} */ (toolbarRef.current), sel = window.getSelection();
    const col = /** @type {HTMLElement | null} */ (liveColumnOf(sel && sel.focusNode));
    if (!col || !el) return undefined;
    let gone = false;
    const cut = () => {
      const px = gone || hasRoom() ? 0 : Math.floor(col.getBoundingClientRect().bottom - el.getBoundingClientRect().top - SHEET_ROUND);
      col.style.clipPath = px > 0 ? 'inset(0 0 ' + px + 'px 0)' : '';
    };
    const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(cut) : null;
    const pulled = new MutationObserver(cut);   // down by its bar: the page is there again where the sheet was
    const follow = () => { if (gone) return; cut(); if (sized) sized.observe(el, { box: 'border-box' }); pulled.observe(el, { attributeFilter: ['style'] }); };
    const rising = el.getAnimations ? el.getAnimations() : [];
    if (rising.length) Promise.allSettled(rising.map((a) => a.finished)).then(follow); else follow();
    return () => { gone = true; if (sized) sized.disconnect(); pulled.disconnect(); cut(); };
  }, [visible, adjusting, selInfo]);
  // The second tap of a double tap (full screen) must reach the page, not the sheet the first one raised under it.
  React.useLayoutEffect(() => {
    const el = /** @type {HTMLElement | null} */ (toolbarRef.current);
    const left = visible && el && pickRef.current ? secondTapMs(handRef.current) - (performance.now() - pickRef.current.at) : 0;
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
  }, () => { const h = pickRef.current?.held; return h === true || (!!h && unmoved(h)); });


  // EDGE AUTO-SCROLL and the drag guard (rs1, 2026-10-22): selection-drag.js keeps a dragged end in the
  // reading column and scrolls the column gently while an end is held at its edge. It replaces an effect
  // that stepped 24 px every 16 ms (1500 px/s), ran only while the toolbar was up, and measured an end with no
  // box of its own (one the browser had put on a hidden toast past the app) by the whole selection's box, so
  // that escape read as "at the top" and wound the page up. Started once: the toolbar is always mounted.
  React.useEffect(() => startSelectionDrag(), []);
  // A hold the browser would find no word for gets one, with the browser's own handles (hold-aim.js).
  React.useEffect(() => startHoldAim(), []);

  React.useEffect(() => {
    // Compute and show the toolbar from the current selection. `held`: Chrome has just made it for a finger (google-bar.js).
    const computeAndShow = (held = false) => {
      if (suppressRef.current) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setVisible(false);
        return;
      }
      let live = sel.getRangeAt(0);
      // Ctrl+A with a note open took the chapter behind it, and this sheet rose over the note. (The computer's player is beside the page.)
      const over = document.querySelector('[aria-modal="true"]:not(.audio-manager-sheet)');
      if (over && !over.contains(live.commonAncestorContainer)) return;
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
      const frag = range.cloneContents();
      frag.querySelectorAll('.fn-ref, .hl-note-icon, .verse-num').forEach((el) => el.remove());
      frag.querySelectorAll('br, div, p, .scripture-ref-text, .inline-note-cite').forEach((el) => el.before(' '));   // a poem's next line begins a word: not "willIndeed"; so does a study note, after its verses
      const text = frag.textContent.trim();
      if (!text) { setVisible(false); return; }
      // Copy-specific text (cp1, utils/passage-copy.js): a verse per line, its
      // number and a space, the reference, and (cp2) the passage's link on
      // thevolumesoftruth.com — what the document `copy` listener below gives
      // Ctrl+C and the native menus too. Copy and Share use it; all other
      // actions use `text`.
      const copied = (() => { try { return passageCopy(live); } catch (_e) { return null; } })();
      const selCopyText = copied ? copied.text : plainText(range.cloneContents());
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
        const words = plainText(range.cloneContents(), false) || text;
        return { text: words, body: words, keys: [], reference: '', source: null };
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
      /** @type {any} */ let chosen;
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
        chosen = { hlKey: null, start: 0, end: 0, existingHl: markOver(multiSpans.filter((s) => s.start < s.end)), multiVerse: true, multiSpans };
      } else {
        const hlKey = container.dataset.hlKey;
        const start = computeOffset(container, range.startContainer, range.startOffset);
        const end = computeOffset(container, endNode, endOff);
        if (start >= end) { setVisible(false); return; }
        chosen = { hlKey, start, end, existingHl: markOver([{ container, key: hlKey, start, end }]), multiVerse: false };
      }
      if (chosen.existingHl && pickRef.current && !visibleRef.current) setActiveStyle(chosen.existingHl.kind || 'highlight');   // the mark's own style is the one lit
      setSelInfo({ ...chosen, text, copyText: selCopyText, shareText: selShareText, share: selShare, listen });
      shownRangeRef.current = live.cloneRange();
      if (held) { widenedRef.current = ''; wordsHeld(/** @type {HTMLElement | null} */ (liveColumnOf(live.startContainer)), hasRoom()); }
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
    const onAnyScroll = (e) => { lastScroll = { at: Date.now(), el: e.target }; scrolled(pressedAtRef.current, e.target); };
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
        const r = shownRangeRef.current;
        // The browser lets the words go at a touch that is no tap as well: the verse stays chosen, its sheet up.
        if (sel && r && choosing() && refused()) { sel.removeAllRanges(); sel.addRange(r.cloneRange()); if (!sel.isCollapsed) return; }
        if (selChangeTimerRef.current) { clearTimeout(selChangeTimerRef.current); selChangeTimerRef.current = null; }
        if (!visibleRef.current) makeRoom(false);
        // Tiny delay so toolbar tap can fire before hiding
        setTimeout(() => {
          if (!suppressRef.current) {
            const s = window.getSelection();
            if (!s || s.isCollapsed) { setVisible(false); goHome(); }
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
        // In Google's Chrome a change no finger dragged is Chrome's own (selection-drag.js): the sheet and the page stay as they are.
        const widened = moved && hasGoogleBar() && !selectionDragging();
        if (widened) widenedRef.current = String(sel);
        else if (moved) setAdjusting(true);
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
    // `voice`: the voice reading here has this tap, or may have it (its click says so): it goes to words under a dotted line
    // as to unmarked ones (ReadAlongHighlight.jsx).
    const routeAnnotationTap = (rawTarget, x, y, voice = typeof AudioPlayer !== 'undefined' && AudioPlayer.getState().status === 'playing') => {
      const el = rawTarget && rawTarget.nodeType === 3 ? rawTarget.parentElement : rawTarget;
      if (!el || !el.closest) return false;
      // Note icon at end of a note span (or merged badge -> multi-note popover).
      const iconEl = el.closest('.hl-note-icon');
      if (iconEl) {
        const gids = (iconEl.getAttribute('data-group-ids') || iconEl.getAttribute('data-group-id') || '').split(',').filter(Boolean);
        if (gids.length > 1 && window.__showMultiNote) { window.__showMultiNote(gids, x, y); return true; }
        if (gids.length === 1 && window.__openNote) { window.__openNote(gids[0]); return true; }
      }
      if (el.closest('.fn-ref, .ans-note-ref, ' + LINK_SIGN)) return false;   // a footnote's number and a link's sign open what they stand for by their own click, inside a highlight too
      const markEl = el.closest('mark.hl-mark');
      const dotted = !!markEl && markEl.matches('.hl-approx');
      if (!markEl || (dotted && voice)) return false;
      const groupId = markEl.getAttribute('data-group-id') || markEl.getAttribute('data-hl-id');
      const containerEl = markEl.closest('[data-hl-key]');
      const hlKey = containerEl ? containerEl.getAttribute('data-hl-key') : null;
      if (!groupId || !hlKey) return false;
      // A reference or a link among the marked words keeps its own tap (its verse, its letter); marked alone, it is the mark's,
      // but for one that has led to another page by now.
      const link = markEl.closest('a[href], [role="link"]');
      if (link && (!link.isConnected || [...document.querySelectorAll('mark.hl-mark[data-group-id="' + groupId + '"]')].some((m) => !link.contains(m)))) return false;
      // Note-ness is a NoteStore entry now, not the kind. A mark whose group
      // has a note opens the note sheet; a highlight/underline/squiggle WITHOUT
      // a note falls through to the action chip below.
      const isNote = !!NoteStore.get(groupId);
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
      // So is a verse with a dotted line under it: that verse alone.
      if (tapOpensVerse() && ((dotted && isVerseKey(hlKey)) || versesOfMark(groupId))) return false;
      // Chip opens at its default position (the tap / long-press point). A tap
      // creates no native selection handles, and the long-press path collapses
      // the selection before this fires, so no downward offset is needed.
      if (window.__showAnnChip) { window.__showAnnChip(x, y, hlKey, groupId); return true; }
      return false;
    };

    // A06.3: a tap routed on its lift (below) has opened a sheet or a chip under the finger, and the browser's click
    // for that same tap comes 5-20 ms later (S22 trace): on the backdrop of the sheet it had just opened, which closed
    // it, so a note marker never showed its note on a phone. That click is spent: it reaches nothing. Nor does the second
    // tap of a double tap, which shut again what the first had opened.
    let spentClick = /** @type {{ at: number, x: number, y: number } | null} */ (null);
    const onSpentClick = (/** @type {MouseEvent} */ e) => {
      const s = spentClick;
      if (!s || performance.now() - s.at > 700) return;
      if (Math.abs((e.clientX || 0) - s.x) > 24 || Math.abs((e.clientY || 0) - s.y) > 24) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };

    // A TAP ON A VERSE (verse-tap.js) chooses it whole. `mayChoose`: settled as the finger lands. A tap that puts
    // something away (a menu, a hold's selection) chooses nothing.
    let mayChoose = true;
    let noTap = false;   // see refusedRef
    const refused = () => performance.now() - refusedRef.current < 700;
    let offWords = false;   // the press is on a button of the page, and words stood chosen before it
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
      closeSheet();
    };
    const openIds = () => (typeof modalRegistry !== 'undefined' ? modalRegistry.openIds() : []);
    // Find's bar is no sheet: the page is read beside it. Only the keyboard its field has up is a finger's tap to put away.
    const otherSheetOpen = () => openIds().some((/** @type {string} */ id) => id !== 'selection-toolbar' && id !== BESIDE_ID
      && !(id === 'find-in-unit' && (handRef.current !== 'touch' || document.activeElement?.tagName !== 'INPUT')));
    /** A sheet that came up over this one (the Home Screen steps, asked for by a first mark): a press in it is its own.
        This one, lowered by it and raised again by the lift, would lie over it, and Back would close it first, unseen. */
    const sheetOverThis = () => {
      const ids = openIds(), mine = ids.indexOf('selection-toolbar');
      return mine >= 0 && ids.slice(mine + 1).some((/** @type {string} */ id) => id !== BESIDE_ID && !id.startsWith('share-link-choice'));
    };
    const onVerseTap = (/** @type {EventTarget | null} */ target, /** @type {number} */ x, /** @type {number} */ y) => {
      const up = choosing();
      if (window.__scrollLiftPending || refused() || !(up || (mayChoose && tapOpensVerse()))) return;
      const verse = verseAt(target, x, y);
      // In the Hebrew and Greek a tap opens the word it is on, once no second tap (full screen) has come: a press
      // clears the timer. A hold chooses words, as anywhere.
      const key = verse && !up ? verse.getAttribute('data-hl-key') || '' : '';
      if (key && isOriginal(key)) {
        const word = wordAbout(verse, x, y);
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
      pickRef.current = { on: marked && verse, first: sel.getRangeAt(0).startContainer, words: String(sel), at: performance.now() };
      if (!up && handRef.current !== 'mouse') takeFocusRef.current = 'sheet';
      if (stillTimer) { clearTimeout(stillTimer); stillTimer = null; }
      if (up) computeAndShow();
      else stillTimer = setTimeout(() => showWhenStill(STILL_WAITS), 150);
    };
    // The tap was the first of two: full screen, and nothing is chosen. Nor by the second one, whoever had the first (the voice jumped there, or it stopped a rolling page).
    const onFullscreenGesture = (/** @type {any} */ e) => {
      const p = pickRef.current, d = e.detail || {};
      spentTap = { until: performance.now() + DOUBLE_TAP_MS, x: Number(d.x) || 0, y: Number(d.y) || 0 };
      if (performance.now() - (p ? p.at : wordTapAt) > DOUBLE_TAP_MS + 80) return;
      if (!p) return;
      putAway(); visibleRef.current = false; goHome(true);   // at once: the page laid out anew would cut a glide short, and he would stay where the sheet had put him
    };

    // Pointer/touch lifecycle: track drag state and commit on release
    let pointerDownTime = 0;
    const onPointerDown = (e) => {
      if (toolbarRef.current && toolbarRef.current.contains(e.target)) return;
      if (e.target instanceof Element && e.target.closest('[role=dialog]') && sheetOverThis()) return;
      handRef.current = e.pointerType || '';
      pressedAtRef.current = performance.now();
      mouseHeld = handRef.current === 'mouse';   // it stops no page: its click counts once the page stands
      const home = homeRef.current;   // a page the sheet itself has put there is not rolling
      noTap = e.isPrimary === false || (Date.now() - lastScroll.at < (mouseHeld ? STILL_MS : ROLLING_MS) && !(home && unmoved(home)));
      refusedRef.current = -Infinity;
      // While a verse is chosen by a tap the sheet stays: this is the next one it goes to, or the page being scrolled to it.
      mayChoose = choosing();
      if (mayChoose) return;
      const sel = window.getSelection(), held = !!sel && !sel.isCollapsed;
      mayChoose = !visibleRef.current && !held && !otherSheetOpen();
      // A button of the page, with words chosen before it. (One in the text itself, a footnote's number or an icon, is where a hold may begin.)
      offWords = held && e.target instanceof Element && !!e.target.closest('button, a, [role="button"]') && !e.target.closest('[data-hl-key], .verse');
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
      if (noTap || window.__scrollLiftPending || (handRef.current !== 'mouse' && performance.now() - pressedAtRef.current >= TAP_MS)) refusedRef.current = performance.now();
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
      // A right click has the browser's menu, a middle one nothing.
      if (isCollapsed && isBriefTap && !(e.button > 0) && !window.__scrollLiftPending && tapTarget && routeAnnotationTap(tapTarget, pos.x, pos.y)) {
        spentClick = { at: performance.now(), x: pos.x, y: pos.y };
        return;
      }
      if (stillTimer) clearTimeout(stillTimer);
      // A button does not take the words away as a tap on the page does: raised again, the sheet lay over what it had opened.
      if (!isCollapsed && offWords && Math.hypot(pos.x - tapPosRef.current.x, pos.y - tapPosRef.current.y) <= MAX_TAP_DISTANCE_PX) { putAway(); return; }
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
      // By the way it came: React has drawn what the press did, and a button that goes with it (Remove) is in the sheet no more.
      if (e.composedPath().includes(toolbarRef.current)) return;
      const spent = spentTap;
      spentTap = null;
      if (spent && lastClick <= spent.until && Math.hypot(x - spent.x, y - spent.y) <= MAX_TAP_DISTANCE_PX) return;
      // A mouse's double click takes the word: its first click chose the verse, and over a standing choice Chrome chooses nothing.
      if (e.detail === 2 && handRef.current === 'mouse' && pickRef.current) {
        const held = wordHeld(e.target, x, y), s = window.getSelection();
        if (held && s) { pickRef.current = null; s.removeAllRanges(); s.addRange(held.range); computeAndShow(); }
        return;
      }
      if (!choosing()) {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed) return;  // mid-selection -> leave it to the toolbar
        if (routeAnnotationTap(e.target, x, y, e.defaultPrevented)) return;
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
      // Firefox on Android sends this before it chooses the held word. Cancelled, it chooses none, and the page's own choice has no
      // handles; it lets go of them with the focus, too. So it is left alone: the lift raises the sheet, which leaves the focus.
      if (firefoxTouch() && handRef.current !== 'mouse') { takeFocusRef.current = 'none'; return; }
      const had = window.getSelection(), none = !had || had.isCollapsed;
      const held = !none && handRef.current !== 'mouse' && hasWordChar(String(had));   // words Chrome chose for a finger
      if (handRef.current === 'touch' && none) holdBetweenLines(e.target, e.clientX, e.clientY);
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
      // Any reading text in it raises the toolbar, whichever ends sit on verse
      // numbers (rs1: one end in a block was asked, so both ends on numbers,
      // or a long-press on a number alone, raised the browser's own menu).
      if (!readingRange(sel.getRangeAt(0))) { if (held) wordsHeld(null); return; }
      e.preventDefault();
      if (selChangeTimerRef.current) { clearTimeout(selChangeTimerRef.current); selChangeTimerRef.current = null; }
      computeAndShow(held);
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
        if (el.closest('.hl-note-icon, ' + LINK_SIGN)) return;  // icon → its own click handler routes it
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

    // A mouse pressed on words already chosen drags them (the browser's own, into another window), and no lift is told: its end is the lift.
    const heard = Object.entries(/** @type {Record<string, any>} */ ({
      selectionchange: onSelectionChange, pointerdown: onPointerDown, pointerup: onPointerUp, touchend: onPointerUp, touchcancel: onTouchCancel,
      click: onClick, contextmenu: onContextMenu, copy: onCopy, dragend: onPointerUp, [FULLSCREEN_GESTURE_EVENT]: onFullscreenGesture,
    }));
    heard.forEach(([type, on]) => document.addEventListener(type, on));
    window.addEventListener('click', onSpentClick, true);   // first of all: before any sheet's own listener
    // Tabs takes a picture of the page as it opens: the page is whole by then, and at the reader's own line.
    const offTabs = subscribeTabsOpen(() => { if (tabsOpen()) { putAway(); visibleRef.current = false; goHome(true); } });
    document.addEventListener('scroll', onAnyScroll, { capture: true, passive: true });

    return () => {
      heard.forEach(([type, on]) => document.removeEventListener(type, on));
      window.removeEventListener('click', onSpentClick, true);
      offTabs();
      if (nativeTimer) clearTimeout(nativeTimer);
      document.removeEventListener('scroll', onAnyScroll, true);
      if (stillTimer) clearTimeout(stillTimer);
      // The settle debounce (and the drag's re-arm of it) outlives the toolbar otherwise (leak hunt 2026-11-01).
      if (selChangeTimerRef.current) { clearTimeout(selChangeTimerRef.current); selChangeTimerRef.current = null; }
      window.__nativeTapAnnotation = null;
    };
  }, [computeOffset, findHlContainer, goHome, closeSheet]);

  const applyHighlight = React.useCallback((color) => {
    if (!selInfo) return;
    offerFocusReturn(selectionPlace(selInfo));   // Safari's "Keep what you save here" comes up with the first mark
    if (typeof StorageHealth !== 'undefined' && StorageHealth.checkFirstDataCreation(() => applyHighlight(color)).shouldBlock) return;
    suppressRef.current = true;
    const kind = activeStyle === 'underline' ? 'underline'
      : activeStyle === 'squiggle' ? 'squiggle' : 'highlight';
    // Only a mark on exactly these words is recoloured; one that overlaps them stays, so highlights, underlines and notes layer.
    const planned = marksFor(selInfo);
    // U06.2: a near miss on the wrong colour comes off in one tap, and the mark it replaced is back.
    dropThenMark(() => changeMarks(keysOf(planned), markedLabel(kind), () => (planned.length && !recolourExactGroups(planned, kind, color) ? addMarks(planned, kind, color) : '')));
    setVisible(false);
    setTimeout(() => { suppressRef.current = false; }, 300);
  }, [selInfo, activeStyle]);

  const removeHighlight = React.useCallback(() => {
    if (!selInfo) return;
    suppressRef.current = true;
    const gone = marksToRemove(selInfo);   // A06.6: a 5 s Undo puts it back, note and all
    dropThenMark(() => {
      gone.forEach(({ gid, segs }) => {
        segs.forEach(({ key, ann }) => AnnotationStore.remove(key, ann.id));
        NoteStore.remove(gid);
      });
      offerUndoRemoved(gone, (howMany(selInfo, gone) || (gone.some((s) => s.note) ? 'Highlight and note' : 'Highlight')) + ' removed');
    });
    setVisible(false);
    setTimeout(() => { suppressRef.current = false; }, 300);
  }, [selInfo]);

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
    closeSheet();
    copying.then((outcome) => {
      if (outcome === 'copied') confirmCopied('Copied');
      else setCopyFallback({ text, verb: 'copy' });
    });
  }, [selInfo, confirmCopied, closeSheet]);

  const handleLink = React.useCallback(() => {
    if (!selInfo) return;
    offerFocusReturn(selectionPlace(selInfo));
    closeSheet();
    // Several verses are one passage, "John 3:16-18", keyed as the verse picker keys one. Several paragraphs have no
    // key of their own: the link stands where they begin, and keeps their words with a space between two of them.
    const spans = (selInfo.multiVerse && selInfo.multiSpans || []).filter((s) => s.start < s.end);
    let linkInfo = selInfo;
    if (spans.length) {
      const { key, start, end } = spans[0], a = verseKeyParts(key), b = verseKeyParts(spans[spans.length - 1].key);
      linkInfo = { ...selInfo, hlKey: a && b && b[0] === a[0] && b[1] > a[1] ? key + '-' + b[1] : key, start, end,
        text: spans.map((s) => hlDisplayText(s.container, s.container.textContent, s.start, s.end).trim()).join(' ') };
    }
    onLinkRequest && onLinkRequest(linkInfo);
  }, [selInfo, onLinkRequest, closeSheet]);

  const noteOnWords = React.useCallback(() => {
    // New notes use the last-used note default (style + color); the cold-start
    // default is a BLANK highlight (invisible mark + just the icon — a note
    // with no visual overhead). Note-ness is a NoteStore entry, NOT the kind,
    // so we never stamp kind:'note' anymore — a note is a highlight/underline/
    // squiggle (or blank) that ALSO has a NoteStore record.
    const def = (typeof NoteDefaultStore !== 'undefined')
      ? NoteDefaultStore.get() : { style: 'highlight', color: 'blank' };
    const _hasNote = (gid) => !!NoteStore.get(gid);
    let groupId;
    // True when THIS flow creates the annotation group (vs attaching note-ness
    // to an existing mark). The NoteSheet needs it so discarding a never-saved
    // note removes exactly what this flow created — never a pre-existing mark.
    let createdGroup = false;
    const planned = marksFor(selInfo);
    // Attach to a group that doesn't already have a note (keeping its style
    // and colour) only when it COVERS the selection: one group with a mark
    // over every block's words. sweep v31: merely overlapping, a one-word
    // highlight in the middle verse took the whole passage's note, and the
    // note's quote and keys were that word. Otherwise create a new group over
    // the selection at the default. A dotted line's words are not the verse's: a note for the verse is not on them.
    const over = planned.map((p) => marksDrawn(p.container, p.key).filter((h) => !h.dotted && covers(h, p)).map((h) => h.groupId));
    groupId = over.length && over[0].find((gid) => !!gid && !_hasNote(gid) && over.every((gids) => gids.includes(gid)));
    if (!groupId) {
      groupId = addMarks(planned, def.style, def.color);
      createdGroup = true;
    }
    // Build/refresh the NoteStore record — but only if at least one
    // segment actually exists for this groupId.
    const segs = AnnotationStore.getByGroup(groupId);
    if (segs.length === 0) return;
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
    onNoteRequest && onNoteRequest(groupId, /*startInEditMode=*/true, /*freshGroup=*/createdGroup);
  }, [selInfo, onNoteRequest]);

  const handleNote = React.useCallback(() => {
    if (!selInfo) return;
    if (typeof StorageHealth !== 'undefined' && StorageHealth.checkFirstDataCreation(() => handleNote()).shouldBlock) return;
    setVisible(false);
    dropThenMark(noteOnWords);
  }, [selInfo, noteOnWords]);

  const handleShare = React.useCallback((/** @type {'app' | 'site'} */ which, /** @type {any} */ cited = null) => {
    if (!selInfo) return;
    // A8: the quote travels with a link that opens the passage
    // (utils/passage-link.js; since 2026-11-11 the link alone, no reference
    // line: "Append only the link itself"); a key that may not travel (the reader's
    // own journal) sends the words alone. A multi-verse selection links to
    // its first verse. cp2: that is the app's link (Corbin: "share just links
    // to the app"), or the website's, Copy's own text, for someone without the app.
    const share = selInfo.share;
    setChoosingLink(false);
    // SHARE1 (Corbin 2026-11-12): what follows the words is Settings > Sharing > When I share, for Scripture or the
    // letters (utils/share-ending.js), with the link `w`. A selection passageCopy could not read is named by its blocks.
    const keys = selInfo.multiVerse ? selInfo.multiSpans.map((/** @type {any} */ s) => s.key) : [selInfo.hlKey];
    const source = share && share.source ? share.source : passageSourceFor(keys.length > 1 ? [keys[0], keys[keys.length - 1]] : keys);
    const words = share && share.body ? share.body : selInfo.shareText || selInfo.text;
    // cited ("With title and date"): its citation over the link, whatever the setting adds.
    const text = sharedText(words, cited || source, { action: 'share', target: which, ...(cited ? { choice: 'citation' } : {}) });
    closeSheet();
    // 'shared' and 'cancelled' stay quiet: the native sheet was the feedback,
    // and closing it on purpose is not an error.
    shareText(text).then((outcome) => {
      if (outcome === 'failed') { setCopyFallback({ text, verb: 'share' }); return; }
      if (outcome === 'copied-instead') confirmCopied('Copied. Paste it where you want to share it.');
    });
  }, [selInfo, confirmCopied, closeSheet]);

  // Share's choices, in a row above the actions as it is tapped (until 12-27 only a hold showed them): the app's link and the
  // website's, when the passage has both, and "With title and date", Settings > Sharing's full citation for this one share, over
  // the link it gives, so a passage sent to others can say where it is from and when it was given. With nothing to choose the
  // tap shares.
  const shareSource = selInfo && selInfo.share ? selInfo.share.source : null;
  const canChooseLink = canSwapLink(shareSource, 'share');
  const canChooseCite = canCite(shareSource, 'share');
  const canChooseShare = canChooseLink || canChooseCite;
  const onShareTap = () => { if (canChooseShare) setChoosingLink(!choosingLink); else handleShare(shareLinkSetting()); };
  // Held out of habit: Android sends this and no click. Never the document's own handler, which would raise the sheet anew.
  const onShareMenu = (/** @type {any} */ e) => { e.preventDefault(); e.stopPropagation(); if (canChooseShare) setChoosingLink(true); };

  // The Scripture Web's door: the web opens on the selection (webDoorOf, above); Back returns here.
  const webDoor = webDoorOf(selInfo);
  const handleWeb = () => {
    closeSheet();
    /** @type {any} */ (window).__openScriptureWeb(webDoor && webDoor.start);
  };

  const openAbout = (/** @type {string} */ tab) => {
    if (!verses) return;
    offerFocusReturn(selectionPlace(selInfo));
    const edition = pageEdition(verses.first), { hlKey, start, end } = selInfo;
    // The Hebrew or Greek opens at the word that was chosen: in a chapter of its own by its place, in an English one by what it says.
    const text = (!verses.whole && hlKey && keyedBlock(document, hlKey)?.textContent) || '';
    const word = !text ? null : edition === 'orig' ? { run: text, offset: start }
      : translationLang(edition) ? null : { chosen: { said: text.slice(start, end), before: text.slice(0, start), after: text.slice(end) } };
    setAbout({ tab, label: verses.label, parts: verses.parts, edition, ...word, web: webDoor && webDoor.start });
    closeSheet();
  };

  // AOGCG O6, Share as a card: offered on a passage of an Answers topic. Its citation and date are the
  // passage's own (the source line that closes it, the header that dates it: answers-extras.js).
  // Not on a selection with no words in it (only marks or a cite's brackets): a card would have nothing to show.
  const cardKey = answersCardKey(selInfo) && answersCardWords((selInfo.share && selInfo.share.body) || selInfo.text) > 0;
  const handleCard = React.useCallback(() => {
    const made = selInfo ? answersCardOf(selInfo, (selInfo.share && selInfo.share.body) || selInfo.text) : null;
    if (!made) return;
    closeSheet();
    setCard(made);
  }, [selInfo, closeSheet]);

  const handleSearch = React.useCallback(() => {
    if (!selInfo) return;
    const text = selInfo.text;
    closeSheet();
    // Stash query & route to search screen via global bridge
    window.navHandoff.set('pendingSearchQuery', text);
    if (window.__goSearch) window.__goSearch();
  }, [selInfo, closeSheet]);

  // LISTEN FROM HERE: start the recording at the clause the selection starts
  // in. The target was taken when the toolbar was raised, so the press does
  // not depend on the selection surviving it.
  const handleListen = React.useCallback(() => {
    if (!selInfo || !selInfo.listen) return;
    const target = selInfo.listen;
    if (homeRef.current) lendPlace(homeRef.current.col);   // the page goes with the voice from here
    homeRef.current = null;
    closeSheet();
    startListenFrom(target);
  }, [selInfo, closeSheet]);


  // feat-audit 1 (hub ruling 11-28): no Bookmark here. A bookmark is the whole page, made from the top bar; marking a
  // line is what a highlight is for and saying something about it is what a note is for.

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

  // Remove shows where it has something to remove: a mark the chosen words touch, not any in those verses.
  const gone = selInfo.existingHl || selInfo.multiVerse ? marksToRemove(selInfo) : [], marked = gone.length > 0;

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
        onOwn={canChooseLink ? null : () => handleShare(shareLinkSetting())}
        onCite={cited ? () => handleShare(shareLinkSetting(), cited) : null}
        citeLabel={cited && cited.citation !== cited.place ? 'With title and date' : 'With title'}
        onCancel={() => { setChoosingLink(false); focusOff(shareRef.current); }}
      />
    );
  };
  const hasPair = selInfo.listen || (webDoor && !verses) || cardKey || marked;
  return (
    <div
      ref={toolbarRef}
      onFocus={() => {
        focusInRef.current = true; placeInfoRef.current = selInfo;
        // Safari lets go of the words as the focus goes from button to button (focusKeepingWords), and the sheet went with them.
        const s = window.getSelection(), r = shownRangeRef.current;
        if (s && s.isCollapsed && r) { s.removeAllRanges(); s.addRange(r.cloneRange()); }
      }}
      onBlur={(e) => { if (e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) focusInRef.current = false; }}
      className={'sel-toolbar rd-sheet' + (handRef.current === 'touch' ? ' by-touch' : '') + (adjusting ? ' is-adjusting' : '')}
      role="toolbar"
      aria-label={selectionName(words)}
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
      // Pressed beside its buttons, on its heading or between two colors, Safari lets go of the words it is for.
      onMouseDown={(e) => { if (!(/** @type {Element} */ (e.target)).closest('button')) e.preventDefault(); }}
      onClick={(e) => { if (window.innerHeight - e.clientY < barRoom()) makeRoom(false); /* a tap there reached the page: no bar lies over it */ }}
    >
      <SheetGrab onClose={closeSheet} />
      {/* While confirming a remove, the whole sheet collapses to the
          ConfirmStrip so the user is focused on the single decision. */}
      {confirmingRemove ? (
        <ConfirmStrip
          question={removeQuestion(selInfo, gone)}
          yesLabel="Yes, remove"
          asker={() => removeRef.current}
          onCancel={() => setConfirmingRemove(false)}
          onConfirm={() => { removeHighlight(); setConfirmingRemove(false); }}
        />
      ) : (
      <>
      <PassageSteps info={selInfo} at={steps} words={words} said={said} more={!verses} onStep={takeStep} />
      {verses && (
        <div className="sel-head">
          <span className="sel-head-ref">{verses.label.replace(/\S+$/, '')}<span>{verses.label.split(' ').pop()}</span>{!selInfo.multiVerse && selInfo.existingHl && selInfo.existingHl.dotted && <small>“{selInfo.existingHl.text}”</small>}</span>
          {steps && steps.less && sizer('less', true, 'Leave out the last verse', 'minus')}
          {steps && sizer('more', steps.more, 'Add the next verse', 'plus')}
          <button type="button" className="sel-head-x" onClick={closeSheet} aria-label="Close"><UiIcon name="x" /></button>
        </div>
      )}
      {/* Every control carries an accessible name (P1-11a); aria-checked tracks the
          active style and the current colour; swatches announce "<colour> <style>". */}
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
      {choosingLink && canChooseShare && shareChoices()}
      {/* Note works for multi-verse / multi-paragraph selections too (handleNote's multiVerse branch). */}
      <Tiles className="sel-toolbar-actions">
        <button className="rd-tile sel-action-btn" onClick={handleNote} title="Note" aria-haspopup="dialog"><UiIcon name="note" /><span>Note</span></button>
        <button className="rd-tile sel-action-btn" onClick={handleLink} title="Link" aria-haspopup="dialog"><UiIcon name="link" /><span>Link</span></button>
        <button className="rd-tile sel-action-btn" onClick={copyText} title="Copy"><UiIcon name="copy" /><span>Copy</span></button>
        <button ref={shareRef} className="rd-tile sel-action-btn" onClick={onShareTap} onContextMenu={onShareMenu} title="Share"
          aria-expanded={canChooseShare ? choosingLink : undefined}><UiIcon name="share" /><span>Share</span></button>
        {/* product-3: Search switched off (window.__searchOff, use-search.js) drops the Search tile. A whole verse is not
            searched for: its own words would find it; nor a Hebrew or Greek word, since Search reads English. */}
        {window.__searchOff !== true && !(verses && (verses.whole || isOriginal(verses.first))) ? <button className="rd-tile sel-action-btn" onClick={handleSearch} title="Search"><UiIcon name="search" /><span>Search</span></button> : null}
      </Tiles>
      {/* What stands around a verse: each opens its list in one sheet (VerseSheet). */}
      {verses && onNavigate && (
        <Tiles className="sel-verse-tiles">
          <button type="button" className="rd-tile" onClick={() => openAbout('related')} aria-haspopup="dialog"><UiIcon name="arcs" /><span>Related verses</span></button>
          <button type="button" className="rd-tile" onClick={() => openAbout('letters')} aria-haspopup="dialog" disabled={!!quoting && !quoting.length}>
            <UiIcon name="letters" /><span>{!quoting ? 'Letters' : citedBy(quoting).said || 'No letters'}</span></button>
          <button type="button" className="rd-tile" onClick={() => openAbout('compare')} aria-haspopup="dialog" aria-label="Compare translations"><UiIcon name="list" /><span>Compare</span></button>
          <button type="button" className="rd-tile" onClick={() => openAbout('words')} aria-haspopup="dialog">
            <b className="ow-tile" aria-hidden="true">{tongueAt(verses.parts[0]) === 'Greek' ? 'α' : 'א'}</b><span>{tongueAt(verses.parts[0])}</span></button>
        </Tiles>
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
          {marked && (
            <button
              ref={removeRef}
              type="button"
              className="rd-pair-btn is-danger sel-color-clear"
              onClick={() => setConfirmingRemove(true)}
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
