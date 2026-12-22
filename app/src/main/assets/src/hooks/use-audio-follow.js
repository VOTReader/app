// @ts-check
/* ═════════════════════════════════════════════════
   useAudioFollow — "Turn the Page with the Audio" (w-audio-continue, 2026-09-11)
   ═════════════════════════════════════════════════
   Global-scope module. Bundled into dist/bundle-b.js (stores/_entry-b.js).

   A reader who pressed Listen once never touches the phone again: the player
   continues in site order by itself (utils/audio-player.js, _extendQueue), and
   this hook moves the SCREEN with it — the reading pane opens the next reading
   as its first clause starts, so the read-along (which paints only for the
   track the pane shows) picks up at once.

   THE LIVE-PANE RULE. The move happens only when the active tab shows the very
   unit that just ended — the same letter, or the same Bible book AND chapter.
   A reader on the Journal, Home, Settings, a search, or ANOTHER reading is never
   yanked; the audio simply goes on. Someone who pressed Listen from a Home card
   and never opened the reading is that case too, by design: their screen stays
   on Home and the desk's "Open the reading" is two taps away. An open sheet other
   than the listening desk (a note being written, the highlight bar, a scripture
   sheet) also holds the follow — a page must not swap under a finger mid-note;
   the desk is the player's own UI and does not block. A held follow catches up
   as soon as the last such sheet closes (s02.2, idea sweep 2026-10-22): the page
   then opens the reading playing at that moment, if it still shows the one the
   audio left (a held follow used to be dropped, and the page never caught up).

   TWO NAVIGATIONS, BECAUSE TWO BACK SEMANTICS. The MANUAL path already exists:
   the listening desk's title tap (AudioManagerSheet, owner request 2026-08-09)
   goes through window.__openAudioText (screen-routes.jsx) — pure navigation
   that raises the standard "‹ Back to …" pill, right for a jump the reader
   chose from wherever they were; it is labelled "Open the reading". The
   follower's move is different in kind: IN PLACE, through the page-turn engine
   (window.__openInPlace, utils/page-turn.js): the page beside slides in as a swipe
   brings it, any other opens at once. No pill, and wrapped in
   suppressNextHistoryPush() (use-history-sync.js, the handshake use-android-back
   uses) so no history entry is pushed per reading the audio walks: one Back from
   the followed reading goes where one Back from the original would have gone,
   never back through every chapter. A reading reached by a tap-through (a note in
   My Notes, the desk's "Open the reading") carries a back-stack entry naming that
   reading; the turn hands it on (utils/reading-list.js turnPatch), so its pill (if
   it had one) and hardware Back's target survive the move (sweep v041).

   THE END OF A PLAN DAY'S LISTENING (2026-12-22). A plan's Listen ends with the day (playPortion), so no reading starts
   after the last one and there was nothing to follow: the page stayed on the last reading. Now it turns once more, as a
   swipe does, to the day's own page ("Day 6 is done"), under the same live-pane rule and only while that reading is read
   in the plan.

   The player is reached by the BARE global `AudioPlayer` that _entry-d.js
   attaches — never by import: this module rides bundle-b and the player rides
   bundle-d, and an import would bundle a second, silent player into bundle-b
   (Charter 2026-09-11 00:44). Absent player (tests, stripped harnesses) = no-op.

   Settings: `audioTurnPage` (absent = on, the file's `!== false` idiom), the
   "Turn the Page with the Audio" row in the Listening group. NOT "Follow the
   audio": the existing row "Follow the Voice" (in-page scroll) owns that word,
   and two rows named Follow would be the one-label confusion again.
   ═════════════════════════════════════════════════ */

import { modalRegistry } from './use-modal-registry.js';
import { clearSuppressNextHistoryPush, suppressNextHistoryPush } from './use-history-sync.js';
import { showToast } from '../utils/toast.js';

/** The listening desk's registry id (AudioManagerSheet.jsx) — the one sheet that does not hold a follow. */
const DESK_ID = 'audio-manager-sheet';

/**
 * @typedef {{ kind: 'letter', volKey: string, id: string } | { kind: 'study', volKey: 'study', id: string } | { kind: 'bible', volKey: string, bookId: string, chapter: number }} Unit
 *   'study' (2026-09-20): a Bible-study chapter — the key is "study:<chapterId>",
 *   the pane is 'bible-study-chapter' on that studyChapterId, and opening the
 *   next one needs the STUDY that owns it (BIBLE_STUDIES) as well as the chapter.
 */

/**
 * The reading unit of the track at queue[qi], or null (no track; a range-
 * compilation section before its first letter or before its timings land).
 *
 * @param {any} player
 * @returns {Unit | null}
 */
function unitOf(player) {
  const st = player.getState();
  const t = st && Array.isArray(st.queue) ? st.queue[st.qi] : null;
  if (!t) return null;
  // A WTLB compilation (key null) reads many letters from one file: the letter
  // under the clock is the player's answer (sectionLetterKeyAt, 2026-09-20), so a
  // crossing inside the file is a boundary like any other. Null before the first
  // row, and until its timings land — nothing to follow into, exactly as before.
  const key = typeof t.key === 'string' ? t.key
    : (typeof player.sectionLetterKeyAt === 'function' ? player.sectionLetterKeyAt(t, Number(st.time) || 0) : null);
  if (typeof key !== 'string') return null;
  const at = key.indexOf(':');
  if (at <= 0) return null;
  const volKey = key.slice(0, at);
  const id = key.slice(at + 1);
  if (volKey.lastIndexOf('bible-', 0) === 0) {
    const chapter = typeof player.bibleChapterOfTrack === 'function' ? player.bibleChapterOfTrack(t) : 0;
    return { kind: 'bible', volKey, bookId: id, chapter: chapter > 0 ? chapter : 1 };
  }
  if (volKey === 'study') return { kind: 'study', volKey: 'study', id };
  return { kind: 'letter', volKey, id };
}

/** The id of the study whose chapters hold this chapter id (bible-studies.js), or null. */
function studyIdOf(chapterId) {
  const studies = /** @type {any} */ (globalThis).BIBLE_STUDIES;
  if (!Array.isArray(studies)) return null;
  const st = studies.find((s) => s && Array.isArray(s.chapters) && s.chapters.some((c) => c && c.id === chapterId));
  return st ? st.id : null;
}

/** @param {Unit | null} a @param {Unit | null} b @returns {boolean} */
function sameUnit(a, b) {
  if (!a || !b || a.kind !== b.kind) return false;
  return (a.kind === 'letter' || a.kind === 'study')
    ? a.volKey === b.volKey && a.id === /** @type {any} */ (b).id
    : a.bookId === /** @type {any} */ (b).bookId && a.chapter === /** @type {any} */ (b).chapter;
}

/** @param {string} volKey @returns {any} */
function colOf(volKey) {
  const g = /** @type {any} */ (globalThis);
  return g.COL_BY_KEY && typeof g.COL_BY_KEY.get === 'function' ? g.COL_BY_KEY.get(volKey) : null;
}

/**
 * Does the active tab show this unit? Letters: the collection's reading screen
 * with this letter open. Bible: the generic chapter view on this book and chapter.
 *
 * @param {any} pane
 * @param {Unit} unit
 * @returns {boolean}
 */
function paneShows(pane, unit) {
  if (unit.kind === 'letter') {
    const col = colOf(unit.volKey);
    return !!col && pane.screen === col.letterScreen && pane.letterId === unit.id;
  }
  if (unit.kind === 'study') return pane.screen === 'bible-study-chapter' && pane.studyChapterId === unit.id;
  const book = bookOn(unit, pane);
  return pane.screen === bibleScreenFor(book) && pane.bookId === book && Number(pane.chapterNum) === unit.chapter;
}

/**
 * The book a unit reads on the page: the recordings have one Matthew, 'matthew', and the app two pages of it. The Bible's
 * ('matthew-plain') is the one a Bible page goes on to, and a Bible page of it shows it; The Scriptures of Truth is read on
 * the Study Bible's, and so is any edition once the reader is there.
 * @param {any} unit @param {any} pane
 */
const bookOn = (unit, pane) => (unit.bookId === 'matthew' && unit.volKey !== 'bible-tsot-matthew' && pane.screen === 'bible-ch' ? 'matthew-plain' : unit.bookId);

/**
 * The screen a Bible book reads on. Matthew (The Scriptures of Truth) has its
 * own view — MatthewChapterView on 'matthew-ch', the same door navigateToLink
 * and the search dispatcher use — and its chapters carry verses directly, so
 * landing it on 'bible-ch' (BibleChapterView walks chapter.sections) threw in
 * render every time a Bible pane followed the clock into TSOT Matthew
 * (read-along class look, 2026-09-22).
 * @param {string} bookId
 * @returns {'bible-ch' | 'matthew-ch'}
 */
function bibleScreenFor(bookId) {
  return bookId === 'matthew' ? 'matthew-ch' : 'bible-ch';
}

/**
 * The nav fields of a unit's reading page, or null when it has none.
 * @param {Unit} unit @param {any} pane
 * @returns {{ screen: string, letterId?: string, bookId?: string, chapterNum?: number, studyId?: string, studyChapterId?: string } | null}
 */
function navOfUnit(unit, pane) {
  if (unit.kind === 'letter') {
    const col = colOf(unit.volKey);
    return col && col.letterScreen ? { screen: col.letterScreen, letterId: unit.id } : null;
  }
  if (unit.kind === 'study') {
    const sid = studyIdOf(unit.id);
    return sid ? { screen: 'bible-study-chapter', studyId: sid, studyChapterId: unit.id } : null;
  }
  const book = bookOn(unit, pane);
  // The Study Bible's Matthew is its own lazy bundle (navigateToLink kicks it the same way).
  if (book === 'matthew' && typeof /** @type {any} */ (globalThis).__loadMatthewCorpus === 'function') /** @type {any} */ (globalThis).__loadMatthewCorpus();
  return { screen: bibleScreenFor(book), bookId: book, chapterNum: unit.chapter };
}

/** @returns {boolean} a sheet other than the listening desk is open */
function heldByOverlay() {
  return modalRegistry.openIds().some((id) => id !== DESK_ID);
}

/**
 * @param {{ enabled?: boolean, screen: string, letterId?: string | null, bookId?: string | null, chapterNum?: number | null,
 *   studyId?: string | null, studyChapterId?: string | null, listId?: string,
 * }} p  listId: what the page on screen is read in (utils/reading-list.js placesUnder), '' in ordinary reading
 * @returns {void}
 */
export function useAudioFollow(p) {
  // The latest pane and setters, read at boundary time — one subscription for the
  // life of the App, never re-armed per render.
  const ref = React.useRef(p);
  ref.current = p;
  React.useEffect(() => {
    const g = /** @type {any} */ (globalThis);
    const player = g.AudioPlayer;
    if (!player || typeof player.subscribe !== 'function' || typeof player.getState !== 'function') return undefined;
    let prev = unitOf(player);
    /** The reading the page still shows while an open sheet holds the follow (s02.2). */
    let held = /** @type {any} */ (null);
    /** @param {any} from the reading the page shows @param {any} cur the one playing now */
    const follow = (from, cur) => {
      held = null;
      const pane = ref.current;
      if (pane.enabled === false) return;      // the row is off: the audio goes on, the screen stays
      if (!from || !paneShows(pane, from)) return;   // the live-pane rule
      if (heldByOverlay()) { held = from; return; }
      const nav = navOfUnit(cur, pane);
      // The page turns as a swipe turns it (the next page) or opens in place (any other), and the reader's way back
      // comes along (utils/page-turn.js openInPlace; sweep v041: it was pruned as "navigated away").
      suppressNextHistoryPush();
      const dest = !!nav && typeof /** @type {any} */ (window).__openInPlace === 'function' && /** @type {any} */ (window).__openInPlace(nav);
      if (!dest) clearSuppressNextHistoryPush();   // no page moved (the audio left the plan day being read): nothing to swallow
      // s02.7: the page moved under the reader; say where to (narration went from Letter 2 into Christmas silently).
      if (dest) {
        const st = player.getState();
        const track = st && Array.isArray(st.queue) ? st.queue[st.qi] : null;
        const name = track && (track.title || '');
        if (name) showToast({ id: 'vot-toast-now-reading', className: 'vot-toast', durationMs: 2000, text: 'Now reading: ' + name });
      }
    };
    /** A plan day's Listen came to its end under the reader: on to the day's last page. */
    const dayEnd = () => {
      const pane = ref.current, fin = prev && typeof player.finished === 'function' ? player.finished() : null;
      if (!fin || !fin.portion) return;
      const last = prev; prev = null;          // once; a Replay starts the day's list again and moves nothing by itself
      if (pane.enabled === false || !/^plan:[^/]*$/.test(pane.listId || '') || heldByOverlay() || !paneShows(pane, last)) return;
      const turn = /** @type {any} */ (window).__turnPage;
      if (typeof turn === 'function') turn('next');
    };
    const unsub = player.subscribe(() => {
      const cur = unitOf(player);
      if (!cur) { dayEnd(); return; }          // ended, stopped, or a section run: no unit to follow into
      if (sameUnit(cur, prev)) return;         // same reading (a part boundary inside one letter, a tick)
      // Under a hold the page still shows the reading the hold began on: judge against that one.
      const from = held || prev;
      prev = cur;
      if (held && sameUnit(cur, held)) return;   // the audio came back to the page's reading: nothing to move
      follow(from, cur);
    });
    // The last sheet holding a follow closed: open the reading playing now (unless it is the one on the page).
    const unwatch = modalRegistry.subscribe(() => {
      if (!held || heldByOverlay()) return;
      const from = held;
      const cur = unitOf(player);
      if (!cur || sameUnit(cur, from)) { held = null; return; }
      follow(from, cur);
    });
    return () => { unsub(); unwatch(); };
  }, []);
}
