/* ═══════════════════════════════════════════════════════════════════════
   useScrollMemory — per-tab, per-screen scroll-position capture + restore
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.

   OWNS:
     - scrollKeyRef             (hook-internal; NOT returned)
     - liveScrollRef            (hook-internal) — { key, y, pct } updated on
                                 EVERY scroll event (ref write, no re-render).
                                 The exact-position source for the nav-time
                                 commit below; immune to the 120 ms debounce
                                 race and to post-content-swap scrollTop
                                 clamping (never re-reads the DOM at nav).
     - flushScrollToActiveTab   (React.useCallback, dep [updateActiveTab])
                                 Writes { y, pct } into the active tab's
                                 scrollPositions map for the current screen.
     - Debounced scroll-listener effect (one capture listener on the document,
                                 filtered on __scrollEl; stamps liveScrollRef per event and
                                 re-measures it 120 ms after the scroll settles — a REF write,
                                 no state: heart-3). Each event arms the store-only disk write:
                                 SCROLL_DISK_MS after a finger/wheel/key, SCROLL_RUN_DISK_MS for a
                                 run nothing drove (autoscroll, read-along follow; lw-engine-1c),
                                 told apart by passive capture input listeners on the document.
     - Visibility/pagehide effect (commits to the tab AND folds the live record
                                 into the persisted union before an OS kill).
     - Screen-change restore effect (commits liveScrollRef for the key being
                                 LEFT — in-tab nav into the tab, a tab switch
                                 into the tab being left; updates scrollKeyRef;
                                 restores saved Y or scrolls to top when no
                                 saved position).

   heart-3 (audit 2026-11-23): the settle used to call updateActiveTab, a tabs
   state write, so EVERY scroll pause re-rendered App and its route table (about
   80 ms per pause at 4x CPU throttle). The position now lives in liveScrollRef
   while the reader stays on the screen and reaches tab state only when it is
   read or must survive: a nav away, a tab switch, the tabs overview (goTabs
   flushes), the page going hidden, pagehide and the update reload. The hide and
   leave commits also write the record straight into usePersistedState's union
   (__flushPersistState with a patch): its own hide/leave flush runs before the
   state update renders, and a backgrounded app can be killed before it does.

   DOES NOT OWN:
     - __scrollEl — window global set by the main scroll-container's ref
       callback in App(); read directly as a bare-name global (no import).
     - COL_BY_LETTER_SC — Map exported by scripture-resolution.js and
       exposed on window via _entry-b.js. Used in getScrollKey to derive
       the correct prefix for letter/WTLB/blessed/holy-days screens. Read
       directly as a bare-name global (no import).

   PARAMS:
     screen, bookId, chapterNum, letterId, studyId, studyChapterId
                     — current navigation state (useTabs via tabField);
                       used as effect deps and passed to getScrollKey.
     journalEntryId  — the tab's journal entry (tabField, W40); keys the journal
                       viewer/editor scroll slots PER-ENTRY (and re-fires
                       the restore effect on entry→entry nav).
     genreId         — the tab's genre (tabField); keys the genre page
                       (scripture-genre) per genre. Read only there, so the
                       sticky value changing under another screen re-fires
                       nothing. bible-idx keys per bookId, bible-study-index
                       per studyId (sweep v119).
     activeTab       — active-tab object (useTabs); scrollPositions are
                       read from here to restore scroll on screen change.
                       On the Songs screen its audioColKey names the frame
                       on top, and each frame keeps its own place (W2-01).
     activeTabIdx    — active tab index (useTabs); tells a switch where
                       there is no tabs array. No dep of the restore: the
                       same tab moved in the row stays where it stands.
     updateActiveTab — stable updater (useTabs); the sole dep of
                       flushScrollToActiveTab's useCallback.
     surpriseAnchor  — useTabs via tabField; if truthy the screen-change
                       effect skips restore (the anchor positions instead).
     tabs            — useTabs' array (optional): tells a tab switch from an
                       in-tab nav by object identity (heart-3).
     setTabs         — useTabs' setter (optional). A tab switch that did not go
                       through goTabs (the Undo toast's "Reopen") commits the
                       left tab's unsaved place into THAT tab object with it.

   RETURNS: { flushScrollToActiveTab, withLivePlace, forgetLivePlace }

   STORAGE:
     None directly. Writes into activeTab.scrollPositions via
     updateActiveTab — those values ride along in the tabs array persisted
     by usePersistedState (P6k+1); on hide / leave / update reload it also
     patches that union through window.__flushPersistState.

   WINDOW: wires no window.__* handler bridges; calls __flushPersistState and
     publishes __scrollPositions. Reads the bare-name
     global __scrollEl and attaches scroll / visibilitychange / pagehide
     listeners (all balanced with removeEventListener in effect cleanup).

   ┌─ HARD INVARIANT — flushScrollToActiveTab identity stability ──────────┐
   │ flushScrollToActiveTab MUST be the direct return value of             │
   │ React.useCallback with dependency array [updateActiveTab]. Effects 1  │
   │ and 2 list it in their dep arrays and re-attach their listeners when  │
   │ its identity changes — identity stability is load-bearing.            │
   └───────────────────────────────────────────────────────────────────────┘
   ═══════════════════════════════════════════════════════════════════════ */

import { useRefMirror } from './use-ref-mirror.js';
import { anchorContentTop, captureAnchor, placeTarget, atTextEnd, announcePlaced } from '../utils/scroll-place.js';
import { lineToKeep } from '../utils/page-line.js';
import { hearAll, HAND_DOWN, PAGE_MOVED } from '../utils/reader-hand.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { pageToTop } from '../utils/page-top.js';
import { scrollKeyOf, landingMade, listenPlaceOf, SONGS_SCREEN_NAME, GENRE_SCREEN_NAME } from '../utils/scroll-key.js';
import { isSearchLook } from '../utils/search-visit.js';
import { COL_BY_INDEX_SC, COL_BY_LETTER_SC } from '../data/scripture-resolution.js';

/** The reader's own lists, by their scroll keys: opened from the Library or Progress they start at the top. */
const OWN_LISTS = new Set(['notes-index', 'highlights-index', 'bookmarks-index', 'journal-home', 'links-index', 'history']);

/** Where a page is picked to be read, by scroll key: a book's chapters, a volume's letters, the shelves, Answers' lists. */
const CONTENTS = /^(bible-idx-|matthew-idx$|bible-study-index-|scripture-genre-|(scriptures|studies|answers)-home$|answers-(group-|saved$))/;

// ── scrollPositions LRU bound (Wave 0) ─────────────────────────────────────
// The per-tab scrollPositions map grew MONOTONICALLY forever — every screen
// ever scrolled added a key, and the whole tabs array (scrollPositions
// included) is persisted to localStorage on every nav by usePersistedState,
// so the vot-state blob grew without bound. Bound it to the 100 most-recently
// -touched keys. Keys are always non-numeric strings ('genesis-3', 'letter-x',
// 'study-…', 'journal-viewer-…'), never integer-like, so JS object insertion
// order IS the LRU order; mergeScrollPosition delete+re-sets on touch to
// refresh recency. 100 distinct screens is far beyond any real session, and
// revisiting a screen re-touches its key (keeps it hot), so this cannot drop
// a position the user is actually using. Pruning only ever drops the COLDEST
// keys — the restore READ path (exact key lookup, content-anchor preferred)
// is untouched; protect-list invariant preserved.
export const SCROLL_POSITIONS_MAX = 100;
// heart-3 review: while the reader scrolls without leaving, the place reaches the store at most this often (disk only).
export const SCROLL_DISK_MS = 3000;
// lw-engine-1c: a scroll no finger, wheel or key drove (autoscroll, read-along follow: both assign scrollTop) is a
// run that can go on for minutes; a heavy reader's union write costs ~80 ms of main thread at 4x CPU (233 KB,
// tools/perf-store-write.mjs), so a run writes at most this often.
export const SCROLL_RUN_DISK_MS = 15000;
/** How long a page a sheet moves may be on its way (SelectionToolbar's glide). */
const LENT_MS = 1000;
/** And one the app takes to the line it was opened at (`vot:landing`). A sheet that opens stops it on its way in Safari. */
const LANDING_MS = 3000;
/** When the app set out for that line; 0 once his hand is on the page. */
let setOutAt = 0;

/** The place of a page at its top. */
const TOP = { y: 0, pct: 0, anchorKey: null, anchorOff: 0 };

/**
 * Return a copy of `map` with `key` set to `record`, `key` marked
 * most-recently-used, and the map pruned to SCROLL_POSITIONS_MAX entries
 * (coldest-first). The ONLY write path for tab.scrollPositions. `at`: when he was last there, which is how a page
 * turned to knows a place of this sitting from one of another day (ui/pager/ReaderPager.jsx).
 *
 * @param {object | undefined} map
 * @param {string} key
 * @param {{ y: number, pct: number, anchorKey: string | null, anchorOff: number, anchorH?: number, anchorTail?: number, line?: [string, number, number, 1?], onWay?: boolean }} record
 * @returns {object}
 */
function mergeScrollPosition(map, key, record) {
  const next = { ...(map || {}) };
  delete next[key]; // re-insert → most-recently-used
  next[key] = typeof record === 'object' ? { ...record, at: Date.now() } : record;
  const keys = Object.keys(next);
  const excess = keys.length - SCROLL_POSITIONS_MAX;
  for (let i = 0; i < excess; i++) delete next[keys[i]];
  return next;
}

// The scroll key of what is on screen (getScrollKey, the Songs frames, the genre page) lives in utils/scroll-key.js,
// shared with the tab cards (scrollKeyForTab), so a card reads its place under the key it was saved under.

// ── CONTENT-ANCHOR capture / restore ───────────────────────────────────────
// Pixel offsets (and percentages) DRIFT when the page reflows: font-size (the
// Text-Size setting) and font-family (Modern/Classic) changes, a different
// translation, rotation, and content-visibility's ESTIMATED block heights all
// move where a given pixel/percent lands — and the content above your spot
// reflows by a different ratio than the content below it, so a proportion can't
// track it either. Anchoring to the actual content element at the top of the
// viewport — its data-hl-key, the SAME stable id the annotation engine uses —
// makes restore invariant to all of that: we put the same verse/paragraph back
// at the top, and any residual error is bounded by that ONE element instead of
// the whole page above it. y/pct stay as the fallback (screens with no
// data-hl-key, pre-anchor saved positions, or an element that no longer exists).
// A list names its rows too (data-place, 12-22: UiParts' ListRow by its title, Search
// by its cards), for rows above change height and number between visits as well.

// captureAnchor (utils/scroll-place.js, 12-22) reads which element that is.

/** Is the page where a resize or a sheet put it (`until`: or on its way there), not scrolled since? Its place is still the one it had before. @param {any} el */
function heldAt(el) { const h = el.votHeld; return !!h && (Math.abs(h.y - el.scrollTop) < 1 || Date.now() < h.until); }

/** A page that still says "Loading…", or that it could not be loaded: he has no place in it, and it is not at the one it is
 *  kept at. @param {any} el */
const noWordsYet = (el) => !!el && !!el.querySelector('.sc-sheet-loading, .route-fallback');

// The scroller's position AS IT STANDS: pixel y, fraction, and the content anchor.
// One reader for the debounced flush and the update reload's synchronous write,
// so the two can never disagree about what "where the reader is" means.
function liveScrollRecord() {
  if (!__scrollEl || noWordsYet(__scrollEl)) return null;
  if (heldAt(__scrollEl)) return /** @type {any} */ (__scrollEl).votHeld.rec;
  const { scrollTop, scrollHeight, clientHeight } = __scrollEl;
  const max = Math.max(scrollHeight - clientHeight, 1);
  const a = captureAnchor(__scrollEl);
  const line = a.anchorKey && scrollTop > 0 ? lineToKeep(__scrollEl, __scrollEl.getBoundingClientRect().top) : null;
  return { y: scrollTop, pct: Math.max(0, Math.min(1, scrollTop / max)), ...a, ...(line ? { line } : {}) };
}

/** The same record, scrolled on by `dy` in the same layout. @param {any} rec @param {number} dy */
function moved(rec, dy) {
  return { ...rec, anchorOff: rec.anchorOff + dy, ...(rec.line ? { line: [...rec.line.slice(0, 2), rec.line[2] - dy, 1] } : {}) };
}

/** The record to keep, without the key it is kept under. On its way to the line it was opened at a page is at no place he has
 *  read to, and the record says so (utils/scroll-key.js landingMade). @param {any} live */
function recordOf({ key: _key, onWay: _way, ...rec }) { return Date.now() - setOutAt < LANDING_MS ? { ...rec, onWay: true } : rec; }

// anchorContentTop / isFirstContent / the header rule: utils/scroll-place.js (placeTarget), shared with the swipe
// neighbour so the page that slides in sits where this restore then puts it (TABS2).

// Land a saved position on the current __scrollEl. Returns a cleanup fn.
// Accepts the full saved record { y, pct, anchorKey, anchorOff, anchorH, anchorTail, line }, a legacy plain
// number, or null. PREFERS the content anchor; falls back to the saved pixel y.
//
// PERF4 × exact restore: .letter-para / .section-block are content-visibility:
// auto with PLACEHOLDER intrinsic heights until first render, so measuring
// against estimated geometry lands on the wrong content. While restoring a
// non-top position, body.scroll-restoring lifts content-visibility (app.css) so
// layout is REAL when we read the anchor's position and set scrollTop; the
// forced layout also memoizes contain-intrinsic-size, so re-engaging one frame
// later changes no geometry.
//
// COLD-BOOT RACE: on a fresh launch the restore runs before the chapter is
// ready in two ways — __scrollEl is null while the lazy-corpus loading view
// shows, and even once mounted the verses (and the anchor element) still have to
// render in. The effect runs once (deps are the nav keys), so we re-attempt
// across animation frames until the anchor element appears (or, for the pixel
// fallback, the container is tall enough), or a bounded deadline passes. A page
// that says "Loading…" is waited for as long as it says so.
var HOLD_MS = 6000;
/** Told when a link lands on the page (the hook's own `vot:landing` listener), for the restore that still runs. */
var __landRestore = function () {};
/** @param {any} saved @param {(() => void) | null} [onRead]  given for a page opened anew: one he had read to its end then opens at
 *  its top, and this is told so. */
function startRestore(saved, onRead) {
  var legacyY = (saved == null) ? 0
    : (typeof saved === 'number' ? saved : (typeof saved.y === 'number' ? saved.y : 0));
  var anchorKey = (saved && typeof saved === 'object') ? (saved.anchorKey || null) : null;

  // Nothing meaningful to restore (top of page, no anchor) — top is top.
  if (!anchorKey && legacyY <= 0) {
    if (__scrollEl) { __scrollEl.scrollTop = 0; announcePlaced(__scrollEl); }
    return function () {};
  }
  document.body.classList.add('scroll-restoring');
  var raf = 0, raf2 = 0, tries = 0, landed = false;
  var MAX_TRIES = 90; // ~1.5s @ 60fps — covers cold-boot corpus load + paint
  var ROW_TRIES = 15; // a list draws its rows together

  // Best target available THIS frame: the content anchor if its element is in
  // the DOM (precise), else the saved pixel y.
  function best() {
    var t = placeTarget(__scrollEl, saved);
    if (!onRead || !t.anchored || !t.y || !atTextEnd(__scrollEl, t.y)) return t;
    saved = null; onRead();
    return { y: 0, anchored: true };
  }
  // A link into the very page the app opens on leaves this restore running (no key changed), and Safari's first frames come
  // late: the one below put him back on his old verse after the link had landed, and held him there (12-27).
  __landRestore = function () { landed = true; release(); };
  function settle() {
    notMoved();
    raf = requestAnimationFrame(function () {
      if (__scrollEl && !landed) { __scrollEl.scrollTop = best().y; announcePlaced(__scrollEl); } // re-apply post-commit layout pass
      raf2 = requestAnimationFrame(function () { document.body.classList.remove('scroll-restoring'); });
      if (!landed) hold();
    });
  }
  // Something above him is drawn later still (a card that waits for its numbers, chips laid out in a second pass), or the
  // rows change places (songs in the order of a list that loads after them; no size changes then): until
  // his hand is on the page the place is held, in the frame that would have moved it. The browser's own scroll anchoring
  // is off meanwhile: it keeps the wrong thing (the page is not where it belongs yet, or stops short of it), and moved a
  // page by a few px as its font came in, which looked like someone else's scroll. Anyone else's scroll ends it.
  /** @type {ResizeObserver | null} */ var late = null;
  /** @type {MutationObserver | null} */ var moved = null;
  /** @type {any} */ var lateTimer = null, held = null, letGo = null;
  function release() {
    if (!late) return;
    late.disconnect(); late = null;
    if (moved) { moved.disconnect(); moved = null; }
    held.style.overflowAnchor = '';
    clearTimeout(lateTimer);
    letGo();
  }
  function hold() {
    var el = __scrollEl;
    if (!el || late || typeof ResizeObserver !== 'function') return;
    var at = el.scrollTop;
    held = el;
    el.style.overflowAnchor = 'none';
    var keep = function () {
      if (__scrollEl !== el) { release(); return; }
      var now = el.scrollTop, y = best().y;
      var ours = Math.abs(now - at) <= 1 || (now < at && now >= el.scrollHeight - el.clientHeight - 1);
      if (Math.abs(now - y) > 1) {
        if (!ours) { release(); return; }
        el.scrollTop = y; announcePlaced(el);
      }
      at = el.scrollTop;
    };
    late = new ResizeObserver(keep);
    for (var i = 0; i < el.children.length; i++) late.observe(el.children[i]);
    moved = new MutationObserver(keep);
    moved.observe(el, { childList: true, subtree: true });
    letGo = hearAll(document, HAND_DOWN, release);
    lateTimer = setTimeout(release, HOLD_MS);
  }
  // A page shorter now than the place is deep (an entry read, not written) is held at its end while more may still be drawn.
  // His finger ends that once the page has been put as deep as it goes: it did not move under it for a second and a half.
  // Not before: a finger already moving when the words came was heard first, and the page stood at its top.
  var hand = false, put = false;
  var notMoved = hearAll(document, PAGE_MOVED, function () { hand = put; });
  /** @type {MutationObserver | null} */ var words = null;
  var over = function () { notMoved(); if (words) words.disconnect(); document.body.classList.remove('scroll-restoring'); };
  var land = function () {
    if (landed) { settle(); return; }
    if (noWordsYet(__scrollEl)) {
      // The letters are on their way, on a slow line for longer than any count of frames: he is put at his place as they
      // come, in the moment that drew them.
      document.body.classList.remove('scroll-restoring');
      words = new MutationObserver(function (_m, /** @type {MutationObserver} */ seen) {
        if (!__scrollEl || noWordsYet(__scrollEl)) return;
        seen.disconnect();
        document.body.classList.add('scroll-restoring');
        land();
      });
      words.observe(document.body, { childList: true, subtree: true });
      return;
    }
    tries += 1;
    var deadline = tries >= MAX_TRIES;
    if (hand || (deadline && !__scrollEl)) { over(); return; }
    if (__scrollEl) {
      void __scrollEl.scrollHeight; // force real-geometry layout (cv lifted)
      var t = best();
      __scrollEl.scrollTop = t.y;
      announcePlaced(__scrollEl);
      put = anchorKey ? anchorContentTop(__scrollEl, anchorKey) != null : __scrollEl.scrollHeight > __scrollEl.clientHeight;
      // Ready when the anchor resolved (precise), OR — no anchor wanted/found —
      // the container is tall enough for the pixel fallback. While an anchor IS
      // wanted but its element hasn't rendered yet (cold boot), keep retrying.
      var tallEnough = (__scrollEl.scrollHeight - __scrollEl.clientHeight) >= t.y - 2;
      // A list that has been drawn a while without the row he left at: the row is gone (a note deleted, a bookmark moved).
      var rowGone = tries > ROW_TRIES && !!__scrollEl.querySelector('[data-place]');
      if (t.anchored || ((!anchorKey || rowGone) && tallEnough) || deadline) { settle(); return; }
    }
    raf = requestAnimationFrame(land);
  };
  land();
  return function () {
    release();
    cancelAnimationFrame(raf); cancelAnimationFrame(raf2);
    over();
  };
}

/** heart-3: whether the shown tab is another tab (a switch) or the same one renewed (an in-tab nav, a saved place):
 *  by object identity when the tabs array is known (a switch shows an object the last array held, or leaves the old
 *  one in place), else by index. Shared by Effect 2b and the restore's switch count (lw-check-fix-11).
 *  @param {any} left @param {any[]|null} before @param {number} prevIdx @param {any} activeTab @param {any} tabs @param {number} activeTabIdx */
function tabSwitched(left, before, prevIdx, activeTab, tabs, activeTabIdx) {
  const now = Array.isArray(tabs) ? tabs : null;
  return activeTab !== left && (now && before
    ? (before.includes(activeTab) || now.includes(left) || !!(left && activeTab && left.id && activeTab.id && left.id !== activeTab.id))
    : prevIdx !== activeTabIdx);
}

/**
 * Per-tab scroll-position persistence. Saves the active tab's scroll
 * percentage on scroll-stop / page-hide / pagehide; restores it on
 * screen-key change. Returns flushScrollToActiveTab so callers can fire
 * an immediate save (e.g. before a tab switch).
 *
 * @param {{
 *   screen: string,
 *   bookId: string | null,
 *   chapterNum: number | null,
 *   letterId: string | null,
 *   studyId: string | null,
 *   studyChapterId: string | null,
 *   journalEntryId?: string | null,
 *   genreId?: string | null,
 *   activeTab: any,
 *   activeTabIdx: number,
 *   updateActiveTab: (patchOrFn: any) => void,
 *   surpriseAnchor: any,
 *   setTabs?: (updater: any) => void,
 *   tabs?: any[],
 *   listId?: string | null
 * }} args  listId: the reading list the page is read in (a plan day): its places are kept apart, under the list's id
 * @returns {{ flushScrollToActiveTab: () => void, withLivePlace: (tab: any) => any, forgetLivePlace: () => void }}
 */
export function useScrollMemory({
  screen, bookId, chapterNum, letterId, studyId, studyChapterId,
  journalEntryId,
  genreId,
  activeTab,
  activeTabIdx,
  updateActiveTab,
  surpriseAnchor,
  setTabs,
  tabs,
  listId = null,
}) {
  const inList = listId ? listId + '/' : '';
  // The Songs screen's frame (W2-01), or whose recordings are listed: '' elsewhere, so no other screen's restore re-fires
  // on an audioColKey change.
  const listenPlace = listenPlaceOf(screen, activeTab && activeTab.audioColKey);
  // The genre page's genre: '' elsewhere, because genreId is sticky on the tab (useSearch clears it on a result,
  // the book and chapter screens keep it for their back link), so its change must re-fire no other screen's restore.
  const genrePlace = screen === GENRE_SCREEN_NAME ? (genreId || '') : '';
  // ── Refs ───────────────────────────────────────────────────────────────
  const scrollKeyRef = React.useRef(inList + scrollKeyOf(screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, listenPlace, genrePlace, COL_BY_LETTER_SC));
  // Last REAL scroll position, stamped on every scroll event. The debounced
  // flush only fires 120 ms after scrolling STOPS — navigating inside that
  // window (tap "next letter" mid-momentum) used to lose the final position
  // (the pending timeout fired after scrollKeyRef had moved to the new key).
  // This stash is what the restore effect commits for the key being left.
  const liveScrollRef = React.useRef(/** @type {{key: string, y: number, pct: number, anchorKey: string|null, anchorOff: number, anchorH?: number, anchorTail?: number, line?: [string, number, number]} | null} */ (null));
  // The nav-time commit is for IN-TAB nav only; a tab switch commits the stash into the tab being LEFT (below).
  // heart-3: a switch is told from an in-tab nav by tab OBJECT identity, never by index: an in-tab nav replaces the
  // active tab object (a fresh one, in no earlier tabs array), a switch shows an object that was already there or
  // leaves the old one in place. The Undo toast's Reopen puts a closed tab back at the SAME index, which an index
  // compare took for an in-tab nav (and filed the shown tab's place into the reopened one). Without a tabs array (a
  // caller that passes none) the index decides, as before.
  const prevTabIdxRef = React.useRef(activeTabIdx);
  const prevTabRef = React.useRef(activeTab);
  const prevTabsRef = React.useRef(/** @type {any[] | null} */ (Array.isArray(tabs) ? tabs : null));
  const switchedRef = React.useRef(false);
  // How many pages the way back holds, at the last commit and at this one: a link makes it longer, Back shorter.
  // `top`: its last step now, `undone`: the one it had at the last commit, which a Back has just taken.
  // `found`, `asked`: the same two for the page Search was opened from.
  const wayRef = React.useRef({ was: 0, now: 0, top: /** @type {any} */ (null), undone: /** @type {any} */ (null), asked: /** @type {any} */ (null), found: /** @type {any} */ (null) });
  // lw-check-fix-11 (review 12-06 MED 1): the restore below must follow the TAB, not only its key and index. Closing
  // the shown tab slides the next one into the same index, and Undo's Reopen puts one back there; with both tabs on
  // the same chapter or letter neither the key nor the index changes, so the restore did not run and the tab that
  // came on screen showed (and then saved over its own) the other tab's place. Counted here, at render, by the same
  // identity rule as Effect 2b, so a place saved into the shown tab (a new object, no switch) never restores again.
  const switchCountRef = React.useRef({ tab: activeTab, n: 0 });
  if (activeTab !== switchCountRef.current.tab &&
      tabSwitched(prevTabRef.current, prevTabsRef.current, prevTabIdxRef.current, activeTab, tabs, activeTabIdx)) {
    switchCountRef.current = { tab: activeTab, n: switchCountRef.current.n + 1 };
  }
  const tabSwitchCount = switchCountRef.current.n;
  // Whether the stash holds scrolling no commit has carried into tab state yet.
  const liveDirtyRef = React.useRef(false);
  const setTabsRef = useRefMirror(setTabs);
  const openedRef = React.useRef(false);
  const flushRef = React.useRef(/** @type {() => void} */ (() => {}));

  // ── Flush callback ─────────────────────────────────────────────────────
  // HARD INVARIANT: must be React.useCallback with dep array [updateActiveTab].
  const flushScrollToActiveTab = React.useCallback(() => {
    const key = scrollKeyRef.current;
    const rec = liveScrollRecord();
    if (!key || !rec) return;
    // s04.4: the scroll has settled; the stash takes this fresh measure (a reflow mid-scroll is caught here)
    if (liveScrollRef.current && liveScrollRef.current.key === key) liveScrollRef.current = { key, ...rec };
    liveDirtyRef.current = false;
    updateActiveTab((t) => ({
      scrollPositions: mergeScrollPosition(t.scrollPositions, key, recordOf(rec))
    }));
  }, [updateActiveTab]);

  // ── Effect 1: debounced scroll-listener attach ─────────────────────────
  // hooks-3 (audit 2026-11-23): one capture-phase listener on the document, filtered on __scrollEl, in place of a
  // 300 ms poll that re-attached to each new container: no timer runs forever, and a new screen's first scrolls (in
  // the poll's gap) are heard. Scroll events do not bubble, but they pass the document in the capture phase.
  React.useEffect(() => {
    let timeout;
    const onScroll = (/** @type {Event} */ e) => {
      const currentEl = /** @type {any} */ (__scrollEl);
      if (!currentEl || e.target !== currentEl) return;   // a sheet's or a list's own scroll is not the screen's
      if (document.documentElement.clientWidth !== width) return;   // the phone turned, and the browser moved the page: onResize has the place
      // Exact-position stash, every event (ref write — no re-render).
      const y = currentEl.scrollTop;
      if (heldAt(currentEl)) return;                                   // put here by the resize below: the place is the same
      if (currentEl.votHeld) { currentEl.votHeld = null; liveScrollRef.current = null; }
      const max = Math.max(currentEl.scrollHeight - currentEl.clientHeight, 1);
      // s04.4: the anchor query (every data-hl-key, then a binary search of rects) ran on every scroll event.
      // It runs on a screen's first scroll and each time a scroll settles; between, the anchor carried from the
      // last measure moves with the scroll (its offset grows by what was scrolled), which is exact while the
      // layout holds, so a nav mid-scroll still commits the exact place.
      const prev = liveScrollRef.current;
      const a = prev && prev.key === scrollKeyRef.current && prev.anchorKey
        ? moved(recordOf(prev), y - prev.y)
        : captureAnchor(currentEl);
      liveScrollRef.current = { ...a, key: scrollKeyRef.current, y, pct: Math.max(0, Math.min(1, y / max)) };
      liveDirtyRef.current = true;
      // lw-check-1: armed here, not in the settle, which never fires while autoscroll keeps the events coming.
      armDisk(Date.now() - lastInputAt < SCROLL_DISK_MS ? SCROLL_DISK_MS : SCROLL_RUN_DISK_MS);
      clearTimeout(timeout);
      timeout = setTimeout(settle, 120);
    };
    // heart-3 review: a page that dies with no event (the renderer killed for memory, a crash, power) keeps what
    // reached the disk. At most every SCROLL_DISK_MS while the reader scrolls, the place goes to the store ONLY:
    // an empty patch makes usePersistedState write its latest union, and the live patch registered below folds
    // the place into it. No React state, so no render.
    // A finger after a run brings a pending run write forward; nothing pushes a write later.
    const armDisk = (/** @type {number} */ delay) => {
      const due = Date.now() + delay;
      if (diskTimer != null && diskDue <= due) return;
      clearTimeout(diskTimer);
      diskDue = due;
      diskTimer = setTimeout(() => {
        diskTimer = null;
        const flush = /** @type {any} */ (window).__flushPersistState;
        if (liveDirtyRef.current && typeof flush === 'function') flush((/** @type {any} */ u) => u);
      }, delay);
    };
    // A sheet moves the page for as long as it is up (scroll-place.js lendPlace): closed, killed or left meanwhile, he is back at
    // the line he had, never at a place that only the sheet's own room at a chapter's foot allowed. Looked at once more when
    // the glide is over: a scroll of his own that ended within it is his place.
    /** @type {any} */ let lentTimer = null;
    const onLent = (/** @type {any} */ e) => {
      const el = /** @type {any} */ (__scrollEl), y = e.detail;
      if (!el || e.target !== el) return;
      el.votHeld = y == null ? null : { y, rec: liveScrollRecord(), until: Date.now() + LENT_MS };
      if (y == null) { onScroll(e); return; }
      clearTimeout(lentTimer);
      lentTimer = setTimeout(() => onScroll(e), LENT_MS + 50);
    };
    // The phone turned on its side, a window drawn wider: the text falls anew and the same scrollTop is another line, so
    // the page goes back to the place it had. One write, in the resize itself, before anything is drawn.
    // Until the reader scrolls it stays the place of before (votHeld), so turning the phone back ends where it began.
    let width = document.documentElement.clientWidth;
    const onResize = () => {
      const was = width; width = document.documentElement.clientWidth;
      const el = /** @type {any} */ (__scrollEl);
      if (was === width || !el || !(el.scrollTop > 0)) return;
      const key = scrollKeyRef.current, live = liveScrollRef.current, tab = prevTabRef.current;
      // A page turned to stands where it was left and has not been scrolled since: its saved place.
      const rec = live && live.key === key ? recordOf(live) : tab && tab.scrollPositions && tab.scrollPositions[key];
      if (!rec || !rec.anchorKey) return;
      el.scrollTop = placeTarget(el, rec).y;
      el.votHeld = { y: el.scrollTop, rec };
      announcePlaced(el);
    };
    // heart-3: the settle re-measures into the stash only (s04.4's fresh anchor). No tab-state write, so a reading
    // pause renders nothing; the commit points above carry the stash into the tab.
    const settle = () => {
      if (document.documentElement.clientWidth !== width) return;
      const key = scrollKeyRef.current;
      const live = liveScrollRef.current;
      if (!key || !live || live.key !== key) return;
      const rec = liveScrollRecord();
      if (rec) liveScrollRef.current = { key, ...rec };
    };
    /** @type {any} */ let diskTimer = null;
    let diskDue = 0;
    // The reader's own hand: a scroll within SCROLL_DISK_MS of one (a fling's momentum included) is the finger's.
    let lastInputAt = -Infinity;
    const onInput = (/** @type {Event} */ e) => {
      if (e.type === 'pointermove' && !(/** @type {PointerEvent} */ (e).buttons)) return;   // a hover is not a drag
      lastInputAt = Date.now();
      if (__scrollEl && /** @type {any} */ (__scrollEl).contains(e.target)) setOutAt = 0;
    };
    const onLanding = (/** @type {Event} */ e) => {
      if (e.target !== __scrollEl) return;
      setOutAt = Date.now();
      __landRestore();
      // Its place is here now, scrolled or not: a line on the first screen left the one of another visit standing.
      liveScrollRef.current = { key: scrollKeyRef.current, .../** @type {any} */ (liveScrollRecord()) };
      liveDirtyRef.current = true;
    };
    const deaf = [
      hearAll(document, [...HAND_DOWN, 'touchmove', 'pointermove'], onInput), hearAll(document, ['scroll'], onScroll),
      hearAll(document, ['vot:lent'], onLent), hearAll(document, ['vot:landing'], onLanding),
    ];
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(lentTimer);
      window.removeEventListener('resize', onResize);
      deaf.forEach((off) => off());
      clearTimeout(timeout);clearTimeout(diskTimer);
    };
    // liveScrollRef and scrollKeyRef are plain refs, read at call time. Deps stay [flushScrollToActiveTab] so the listener re-attaches only when the flush identity changes.
  }, [flushScrollToActiveTab]);

  // ── Effect 2: flush on page-hide / app-background ─────────────────────
  // Ensures position is preserved across OS kills and tab switches. Registered ONCE (heart-3 review), and as
  // window CAPTURE listeners, so it runs before every document listener — data-safety's hidden snapshot among
  // them, which reads the store's memory at once and must find the place folded in.
  flushRef.current = flushScrollToActiveTab;
  React.useEffect(() => {
    const flushScroll = () => flushRef.current();
    /* Fold the live record into the persisted union itself (heart-3). The state
       update flushScrollToActiveTab makes renders after usePersistedState's own
       hide/leave flush has already written the union, and the app may be killed
       in the background before the debounced write that would carry it. A leave
       (pagehide, the update reload) also asks for the synchronous session record
       (`reload: true`, usePersistedState contract 8). */
    const persistLive = (/** @type {boolean} */ leaving) => {
      const flush = /** @type {any} */ (window).__flushPersistState;
      if (typeof flush !== 'function') return;
      const key = scrollKeyRef.current;
      const live = liveScrollRecord(), rec = live && recordOf(live);
      flush((/** @type {any} */ u) => {
        if (!key || !rec || !u || !Array.isArray(u.tabs)) return u;
        const i = typeof u.activeTabIdx === 'number' ? u.activeTabIdx : 0;
        return { ...u, tabs: u.tabs.map((/** @type {any} */ t, /** @type {number} */ j) => (j === i && t
          ? { ...t, scrollPositions: mergeScrollPosition(t.scrollPositions, key, rec) }
          : t)) };
      }, leaving ? { reload: true } : undefined);
    };
    const onVis = () => {
      if (document.visibilityState !== 'hidden') return;
      flushScroll();
      persistLive(false);
    };
    const onHide = () => {flushScroll();persistLive(true);};
    window.addEventListener('visibilitychange', onVis, true);
    window.addEventListener('pagehide', onHide, true);
    /* The update's self-reload (sw-register fires this right before reload()).
       pagehide's flush is a React state update, and a document that is one call
       from reload() does not render again — so the debounced persist never
       carries it. Write the live record straight into the persisted union
       through usePersistedState's patched flush instead. The state update is
       still made (it is what the export path and a same-document survivor
       read); when no flush is published the state update is all there is.
       `{ reload: true }` makes that flush write the union to sessionStorage as
       well — the IDB put alone may never land before the reload (see the
       usePersistedState header, item 6) — so it is asked for WHATEVER is on
       screen; with the tabs overview open only the merge is skipped, because
       the overview's own scroll is not the screen's position. */
    const onBeforeReload = onHide;
    window.addEventListener('vot:before-update-reload', onBeforeReload);
    /* heart-3 review: every union usePersistedState writes carries the place not yet in tab state (the throttled
       disk write above, and any unrelated write meanwhile: a read mark or the dwell would otherwise write the
       older place from React state back over it). Only while the stash is dirty, only for the tab this hook last
       rendered as active (by identity). */
    const patches = /** @type {any} */ (window).__persistPatches || (/** @type {any} */ (window).__persistPatches = {});
    const livePatch = (/** @type {any} */ u) => {
      const live = liveScrollRef.current;
      const key = scrollKeyRef.current;
      if (!liveDirtyRef.current || !live || !key || live.key !== key) return u;
      if (!u || !Array.isArray(u.tabs)) return u;
      const i = typeof u.activeTabIdx === 'number' ? u.activeTabIdx : 0;
      if (!u.tabs[i] || u.tabs[i] !== prevTabRef.current) return u;
      const rec = recordOf(live);
      return { ...u, tabs: u.tabs.map((/** @type {any} */ t, /** @type {number} */ j) => (j === i
        ? { ...t, scrollPositions: mergeScrollPosition(t.scrollPositions, key, rec) }
        : t)) };
    };
    patches.scroll = livePatch;
    return () => {
      window.removeEventListener('visibilitychange', onVis, true);
      window.removeEventListener('pagehide', onHide, true);
      window.removeEventListener('vot:before-update-reload', onBeforeReload);
      if (patches.scroll === livePatch) delete patches.scroll;
    };
    // Every value is read through a ref (flushRef, scrollKeyRef, liveScrollRef, prevTabRef): mounted once
  }, []);

  // ── Effect 2b: a tab switch (every commit, BEFORE the restore below) ───
  // heart-3: decides switch versus in-tab nav by identity (see prevTabRef) and, on a switch, carries scrolling no
  // commit has taken yet into the tab being LEFT, by object identity: a tab closed meanwhile takes nothing (the old
  // index-based path filed it into the tab that slid into its place), one moved keeps it. goTabs flushed before its
  // own switches, so they are not dirty here.
  React.useLayoutEffect(() => {
    const left = prevTabRef.current;
    const now = Array.isArray(tabs) ? tabs : null;
    const switched = tabSwitched(left, prevTabsRef.current, prevTabIdxRef.current, activeTab, tabs, activeTabIdx);
    switchedRef.current = switched;
    const way = activeTab?.fromLetterStack || [];
    wayRef.current = { was: wayRef.current.now, now: way.length, top: way[way.length - 1], undone: wayRef.current.top, asked: activeTab?.searchOrigin, found: wayRef.current.asked };
    const live = liveScrollRef.current;
    if (switched && liveDirtyRef.current && left && live && live.key === scrollKeyRef.current && typeof setTabsRef.current === 'function') {
      const prevKey = live.key;
      const rec = recordOf(live);
      setTabsRef.current((/** @type {any[]} */ prev) => prev.map((t) => (t === left
        ? { ...t, scrollPositions: mergeScrollPosition(t.scrollPositions, prevKey, rec) }
        : t)));
    }
    // The tab left was read from its landing on: coming back opens it where it was left (its page may be drawn anew).
    if (switched && left && left.surpriseAnchor && !left.surpriseAnchor.landed && typeof setTabsRef.current === 'function') {
      setTabsRef.current((/** @type {any[]} */ prev) => prev.map((t) => (t === left || (left.id && t.id === left.id) ? landingMade(t, COL_BY_LETTER_SC) : t)));
    }
    if (switched) { liveDirtyRef.current = false; liveScrollRef.current = null; }   // the place was the other tab's, also where this one shows the same page
    prevTabRef.current = activeTab;
    prevTabsRef.current = now;
    prevTabIdxRef.current = activeTabIdx;
  });

  // ── Effect 3: screen-change → update key + restore saved scroll ────────
  // APP2: a LAYOUT effect (runs after commit, BEFORE paint) so the restored
  // scrollTop is in place for the FIRST paint of the new screen — as a passive
  // effect it applied AFTER paint, flashing the new content at scroll 0 for a
  // frame. Safe + effective because __scrollEl is a ScreenLayout ref CALLBACK,
  // attached during commit (child-first), so it is already the new container by
  // the time this parent layout effect runs; client-only app, so no SSR caveat.
  // Still applies the target synchronously AND again inside a requestAnimationFrame
  // (the rAF re-applies after the post-commit layout pass, in case the content swap
  // shifted the offset — async content / images). Cleanup cancels a stale rAF so a
  // rapid re-fire can't fight the next restore.
  React.useLayoutEffect(() => {
    const key = inList + scrollKeyOf(screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, listenPlace, genrePlace, COL_BY_LETTER_SC);
    // NAV-TIME EXACT CAPTURE: commit the live stash for the key being LEFT,
    // before the new screen's restore runs. The debounced flush alone loses
    // any scrolling done within 120 ms of the nav tap (its timeout fires
    // after scrollKeyRef has moved on); the stash holds the position at the
    // LAST scroll event — exactly where the user left. Guards:
    //   - in-tab nav only (a switch commits in Effect 2b; switchedRef)
    //   - stash key must MATCH the key being left (a stale stash from two
    //     screens ago must not leak onto a screen the user never scrolled)
    const prevKey = scrollKeyRef.current, places = activeTab?.scrollPositions, sameTab = !switchedRef.current, went = sameTab && prevKey !== key;
    // A page left without a scroll keeps its place, and is a page he has just been on.
    const live = liveScrollRef.current && liveScrollRef.current.key === prevKey ? recordOf(liveScrollRef.current) : null;
    // Never scrolled here, but in another tab: its top is this tab's place in it, or the way back would find the other's.
    const left = live || places?.[prevKey] || (prevKey && tabs && lastPlace(null, tabs, prevKey) ? TOP : null);
    const { was, now, top, undone, asked, found } = wayRef.current;
    // Search opened from a page keeps the place the page was left at too: a result may open the same page, elsewhere.
    if (went && screen === 'search' && asked && !asked.leftAt) updateActiveTab((t) => (t.searchOrigin ? { searchOrigin: { ...t.searchOrigin, leftAt: [prevKey, left || TOP] } } : {}));
    if (went && left) {
      // Left before the app set out for its line, a page has the place of another visit, and that is no place he has read to either.
      const rec = live || typeof left !== 'object' ? left : { ...left, onWay: true };
      updateActiveTab((t) => ({ scrollPositions: mergeScrollPosition(t.scrollPositions, prevKey, rec),
        // A step of the way back keeps the place its page was left at: a link further on may open the same page again, elsewhere.
        ...(now > was ? { fromLetterStack: t.fromLetterStack.map((/** @type {any} */ e) => (e === top ? { ...e, leftAt: [prevKey, rec] } : e)) } : null) }));
      if (live) liveDirtyRef.current = false;
    }
    scrollKeyRef.current = key;
    // The field being written in went with its screen: the page is its whole height again (use-keyboard-inset) before
    // a place is put back, or the keyboard closing would cut a place near the end short.
    document.documentElement.style.removeProperty('--kb-page');
    pageToTop();
    // The Read tab and the Home buttons open Home at its top, and so does opening the app on it: its title is what
    // says where you are, and it came back cut off. Back to Home restores. Taken on every change of screen, so a
    // Home button that led nowhere new leaves nothing behind.
    const opening = !openedRef.current;
    openedRef.current = true;
    const homeAnew = navHandoff.take('openAtTop') === key || (opening && key === 'home');
    // surpriseAnchor is ALWAYS a verse anchor ({type:'verse'}) and is consumed
    // for scroll positioning ONLY by the bible-ch / matthew-ch screens (they
    // scrollIntoView the verse, so this effect must not fight them by resetting
    // to top). On any OTHER screen a set anchor is stale: a verse search/link
    // leaves it set, and navigating to a WTLB / Blessed / Holy-Days entry never
    // clears it (their nav lacks the letter/bible clearSurprise), so a bare
    // `if (surpriseAnchor) return` would early-return on EVERY subsequent WTLB
    // nav — permanently killing scroll-reset AND scroll-restore there while
    // letters/chapters (which clear the anchor) work. Only honor it where it
    // actually drives the scroll.
    const toLine = !!surpriseAnchor && !surpriseAnchor.landed;
    if (prevKey !== key || switchedRef.current) {
      // Opened at a line, it is on its way there from now on, and where an earlier visit left it is not where he stands.
      setOutAt = toLine ? Date.now() : 0;
      if (toLine) liveScrollRef.current = null;
    }
    if (toLine && (screen === 'bible-ch' || screen === 'matthew-ch')) return;

    // A Songs frame pushed on top of the one being left is newly entered: it opens at the top even when it was
    // visited before (W2-01). Returning to a frame (Back, or back onto the screen) restores as everywhere else.
    const songsPush = typeof prevKey === 'string' && prevKey.lastIndexOf(SONGS_SCREEN_NAME + '|', 0) === 0 &&
      key.lastIndexOf(prevKey + '>', 0) === 0;
    // One of the reader's own lists, opened anew from the Library or Progress: newest first, from the top. It opened where
    // it was left last week, with what was just made out of sight. The way back from what was opened in it restores;
    // the Journal's way back from the editor is from a new entry, which stands at the top.
    const listAnew = sameTab && ((prevKey === 'library' || prevKey === 'my-progress') && OWN_LISTS.has(key)
      || key === 'journal-home' && String(prevKey).lastIndexOf('journal-editor', 0) === 0
      // Settings and About, when it is no way back: the tab keeps no record of them then (utils/tab-view.js, viewsOver).
      || (key === 'settings' || key === 'about') && prevKey !== key && !(activeTab && activeTab.views && activeTab.views[key]));
    // Found by its title, a page opens at its title. Put where he had left it, it then ran up to it through the whole text.
    const titleAnew = toLine && surpriseAnchor.top && surpriseAnchor.letterId === (screen === 'bible-study-chapter' ? studyChapterId : letterId);
    const anew = songsPush || listAnew || homeAnew || titleAnew;
    // Edit and Done turn one journal entry between reading and writing: the same page (journal-styles.js), so it stays
    // where it stands. Not a new entry's Done, which goes to the list.
    const sameEntry = went && !!journalEntryId
      && String(prevKey).replace('journal-viewer-', 'journal-editor-') === key.replace('journal-viewer-', 'journal-editor-');
    // (By its depth: the fields he writes in carry no words' names, and the page did not follow him while one was looked for.)
    const kept = sameEntry && live || places?.[sameEntry ? prevKey : key];
    const own = sameEntry && kept && typeof kept === 'object' ? { ...kept, anchorKey: null } : kept;
    // Back, another tab and the app opened again find the page as this tab had it. Opened any other way, a page that is
    // read opens where he was in it last, in whichever tab (utils/tab-places.js).
    const goesTo = !opening && went && now >= was;
    const step = went && (now < was ? undone?.leftAt : prevKey === 'search' && !asked && found?.leftAt);
    const saved = anew ? null : step && step[0] === key ? step[1] : goesTo && !sameEntry && tabs ? lastPlace(own, tabs, key) : own;
    // Opened anew, its place is the top from now on, scrolled or not: Back to it must not find the one before.
    const atTop = () => { liveScrollRef.current = { key, ...TOP }; liveDirtyRef.current = true; };
    if (anew || (sameEntry && !saved)) atTop();
    else if (saved && (sameEntry || saved !== own)) { liveScrollRef.current = { key, ...saved }; liveDirtyRef.current = true; }   // it is this tab's place now
    // A page he picks from its contents or a search, or that a link in another page opens, is opened to be read: read to its
    // end before, it opened on its last line and the cards after it. Then it opens at its top; half read, where he was.
    // Back, another tab, the app opened again, Continue reading and the lists of what he has read (resume) return to a page:
    // exactly there.
    const picked = goesTo && (
      now > was ? !top.resume
        : CONTENTS.test(prevKey) || COL_BY_INDEX_SC.has(prevKey) || prevKey === 'search' && isSearchLook({ ...activeTab, screen, bookId, chapterNum, letterId, studyId, studyChapterId }));
    // A page turned to already stands where it belongs, and so does a page turned back to (ui/pager/ReaderPager.jsx).
    if (__scrollEl && /** @type {any} */ (__scrollEl).votPlaced) return;

    // Hand the full saved record to startRestore — it prefers the content anchor
    // (robust to reflow / font-size / content-visibility), falls back to the
    // pixel y, and handles the legacy plain-number + null shapes. It also owns
    // the PERF4 content-visibility lift and the cold-boot retry; returning it as
    // this layout effect's cleanup cancels pending frames if a rapid re-nav
    // supersedes the restore.
    return startRestore(saved, picked ? atTop : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effect intent: restore-saved-scroll on nav-key change. tabSwitchCount re-runs it for another tab, whatever its index and key (a close, Undo's Reopen); activeTabIdx is no dep, or an earlier tab closed threw the page back to its last saved place. surpriseAnchor is read as a guard (early-return when set) but should NOT trigger re-fire — only nav changes drive scroll restoration. The closure is of the render whose deps changed, so updateActiveTab is never stale.
  }, [screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, listenPlace, genrePlace, inList, tabSwitchCount]);

  /** The tab on screen as it is closed, with the place it stands at now: scrolling reaches the tab only when he leaves the
   *  page, and Undo put it back where it was before that (a letter closed at 600 came back at 1768, 12-23). */
  const withLivePlace = React.useCallback((/** @type {any} */ tab) => {
    const live = liveScrollRef.current;
    if (!tab || tab !== prevTabRef.current) return tab;
    // Read on from the line a search opened it at, it is not put back there, as a tab left is not (Effect 2b).
    return landingMade(!liveDirtyRef.current || !live || live.key !== scrollKeyRef.current ? tab
      : { ...tab, scrollPositions: mergeScrollPosition(tab.scrollPositions, live.key, recordOf(live)) }, COL_BY_LETTER_SC);
  }, []);

  /** Where the page on screen stands was not the reader's doing (the tour's pages, use-tour.js): the page after it commits nothing. */
  const forgetLivePlace = () => { liveScrollRef.current = null; };

  // ── Return ─────────────────────────────────────────────────────────────
  return { flushScrollToActiveTab, withLivePlace, forgetLivePlace };
}
