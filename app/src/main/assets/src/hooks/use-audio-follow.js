// @ts-check
/* "Turn the Page with the Audio": the player goes on through the order by itself (_extendQueue), and this moves the
   SCREEN along, as the next reading's first words begin. In bundle-b.

   ONLY WHERE IT WAS FOLLOWED: the page turns when the active tab shows the very reading that just ended. On the
   Journal, Home, a search or another reading nobody is moved. An open sheet holds it too, other than the player's own;
   when the last one closes, the page opens what is playing then, if it still shows the reading the audio left.

   WITHOUT A STEP IN THE HISTORY: unlike "Open the reading" (window.__openAudioText), which offers the way back, this
   turns the page in place (window.__openInPlace, utils/page-turn.js) under suppressNextHistoryPush(): one Back leads
   where it would have led from the first reading. A back-stack entry that names the reading goes along
   (utils/reading-list.js turnPatch).

   A PLAN'S LISTENING ends with the day: the page turns once more, to the day's own page, by the same rule.

   The player is the GLOBAL `AudioPlayer` of bundle-d: an import would put a second, silent one into bundle-b. Without
   it nothing happens.

   Setting: `audioTurnPage`, on when absent. Not to be mixed up with "Follow the Voice", the scrolling within a page. */

import { modalRegistry } from './use-modal-registry.js';
import { clearSuppressNextHistoryPush, suppressNextHistoryPush } from './use-history-sync.js';
import { showToast } from '../utils/toast.js';
import { collectionOf } from '../utils/collection-pages.js';

/** The listening desk's registry id (AudioManagerSheet.jsx) — the one sheet that does not hold a follow. */
const DESK_ID = 'audio-manager-sheet';

/**
 * @typedef {{ kind: 'letter', volKey: string, id: string } | { kind: 'study', volKey: 'study', id: string } | { kind: 'bible', volKey: string, bookId: string, chapter: number }} Unit
 * 'study' (2026-09-20): a Bible-study chapter — the key is "study:<chapterId>",
 * the pane is 'bible-study-chapter' on that studyChapterId, and opening the
 * next one needs the STUDY that owns it (BIBLE_STUDIES) as well as the chapter.
 */

/**
 * The reading that the track at queue[qi] is, or null: no track, or a compilation before its first letter or its
 * timings.
 * @param {any} player
 * @returns {Unit | null}
 */
function unitOf(player) {
  const st = player.getState();
  const t = st && Array.isArray(st.queue) ? st.queue[st.qi] : null;
  if (!t) return null;
  // One file with many letters (key null): the player says which is under the clock. Null until the timings are there.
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

/**
 * A letter: its collection's reading screen with that letter. A Bible chapter: its book and chapter.
 * @param {any} pane
 * @param {Unit} unit
 * @returns {boolean}
 */
function paneShows(pane, unit) {
  if (unit.kind === 'letter') {
    const col = collectionOf(unit.volKey);
    return !!col && pane.screen === col.letterScreen && pane.letterId === unit.id;
  }
  if (unit.kind === 'study') return pane.screen === 'bible-study-chapter' && pane.studyChapterId === unit.id;
  const book = bookOn(unit);
  return pane.screen === bibleScreenFor(book) && pane.bookId === book && Number(pane.chapterNum) === unit.chapter;
}

/**
 * The recordings have one Matthew, the app two pages of it: the Study Bible's own recording is read there, every other
 * on the Bible's ('matthew-plain').
 * @param {any} unit
 */
const bookOn = (unit) => (unit.bookId === 'matthew' && unit.volKey !== 'bible-tsot-matthew' ? 'matthew-plain' : unit.bookId);

/**
 * The Matthew Study Bible has a view of its own, and its chapters would crash BibleChapterView.
 * @param {string} bookId
 * @returns {'bible-ch' | 'matthew-ch'}
 */
function bibleScreenFor(bookId) {
  return bookId === 'matthew' ? 'matthew-ch' : 'bible-ch';
}

/**
 * Null when it has none.
 * @param {Unit} unit
 * @returns {{ screen: string, letterId?: string, bookId?: string, chapterNum?: number, studyId?: string, studyChapterId?: string } | null}
 */
function navOfUnit(unit) {
  if (unit.kind === 'letter') {
    const col = collectionOf(unit.volKey);
    return col && col.letterScreen ? { screen: col.letterScreen, letterId: unit.id } : null;
  }
  if (unit.kind === 'study') {
    const sid = studyIdOf(unit.id);
    return sid ? { screen: 'bible-study-chapter', studyId: sid, studyChapterId: unit.id } : null;
  }
  const book = bookOn(unit);
  // The Study Bible's Matthew is its own lazy bundle (navigateToLink kicks it the same way).
  if (book === 'matthew' && typeof /** @type {any} */ (globalThis).__loadMatthewCorpus === 'function') /** @type {any} */ (globalThis).__loadMatthewCorpus();
  return { screen: bibleScreenFor(book), bookId: book, chapterNum: unit.chapter };
}

/** @returns {boolean} a sheet other than the listening desk is open */
function heldByOverlay() {
  return modalRegistry.openIds().some((id) => id !== DESK_ID);
}

/** What the screen shows, as App last drew it. @type {any} */
let _shown = null;
/** Whether the page on the screen is the text of what plays now: the player beside it has no page to open then. */
export function voiceOnPage() {
  const unit = _shown && unitOf(/** @type {any} */ (globalThis).AudioPlayer);
  return !!unit && paneShows(_shown, unit);
}

/**
 * @param {{ enabled?: boolean, screen: string, letterId?: string | null, bookId?: string | null, chapterNum?: number | null,
 * studyId?: string | null, studyChapterId?: string | null, listId?: string,
 * }} p  listId: what the page on screen is read in (utils/reading-list.js placesUnder), '' in ordinary reading
 * @returns {void}
 */
export function useAudioFollow(p) {
  // The latest pane and setters, read at boundary time — one subscription for the
  // life of the App, never re-armed per render.
  const ref = React.useRef(p);
  ref.current = _shown = p;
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
      const nav = navOfUnit(cur);
      // The next page slides in, any other opens at once, and the way back comes along (utils/page-turn.js
      // openInPlace).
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
