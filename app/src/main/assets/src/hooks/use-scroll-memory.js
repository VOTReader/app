/* useScrollMemory: where each tab stands on each screen, kept and put back. In bundle-b.

   - liveScrollRef { key, y, pct, anchor }: written at every scroll event, without a render. It is what a nav away
   commits, and never the DOM, which has the next page's content by then.
   - flushScrollToActiveTab: puts it into the active tab's scrollPositions. Reading on makes no state write, for each
   one renders App: only a nav away, a tab switch, the tabs overview (goTabs), the page hidden or left, and the update's
   reload do.
   - A scroll also arms a write to the disk only: SCROLL_DISK_MS after a finger, wheel or key, SCROLL_RUN_DISK_MS in a
   run nothing drove (autoscroll, read-along).
   - On hide and leave the place goes straight into usePersistedState's union too (__flushPersistState with a patch): a
   page in the background can be killed before the state update renders.
   - The restore effect commits the place of the key being left, then puts back the new one's, or the top.

   Its parameters are useTabs' (the tab's fields, `updateActiveTab`, `setTabs`), with two rules:
   - `genreId` counts on the genre page only. `tabs` tells a tab switch from a nav within the tab by the tab object's
   identity; `activeTabIdx` is no dep of the restore.
   - `surpriseAnchor`: a verse to land on; then nothing is restored.

   Returns { flushScrollToActiveTab, withLivePlace, forgetLivePlace }. Reads the global __scrollEl (App's ref callback),
   publishes __scrollPositions.

   INVARIANT: flushScrollToActiveTab is the direct return value of React.useCallback with the deps [updateActiveTab].
   Effects 1 and 2 have it in theirs, and attach their listeners again when it changes. */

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

// ── At most so many places for each tab ──
// The tabs array is saved whole, so the map may not grow for ever. Keys are never integer-like, so an object's own
// order is the order of use: mergeScrollPosition deletes and sets again, and the coldest go.
export const SCROLL_POSITIONS_MAX = 100;
// heart-3 review: while the reader scrolls without leaving, the place reaches the store at most this often (disk only).
export const SCROLL_DISK_MS = 3000;
// A run can go on for minutes, and a heavy reader's write holds the main thread for some 80 ms on a slow phone.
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
 * A copy of `map` with `record` as the latest used, cut to SCROLL_POSITIONS_MAX. The ONLY way into tab.scrollPositions.
 * `at`: when the reader was last there (ui/pager/ReaderPager.jsx tells this sitting's places from older ones by it).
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

// The keys are in utils/scroll-key.js, which the tab cards use too.

// ── The place is a piece of the text ──
// Pixels and percentages move with the text size, the font, the translation, a turned phone and content-visibility's
// estimated heights. So the element at the top is kept (its data-hl-key, or a list row's data-place) and how far into
// it: any error stays within that one. y and pct are for screens without keys and for what is gone.
// utils/scroll-place.js captureAnchor.

// captureAnchor (utils/scroll-place.js, 12-22) reads which element that is.

/** Is the page where a resize or a sheet put it (`until`: or on its way there), not scrolled since? Its place is still the one it had before. @param {any} el */
function heldAt(el) { const h = el.votHeld; return !!h && (Math.abs(h.y - el.scrollTop) < 1 || Date.now() < h.until); }

/** A page that still says "Loading…", or that it could not be loaded: he has no place in it, and it is not at the one it is
 *  kept at. @param {any} el */
const noWordsYet = (el) => !!el && !!el.querySelector('.sc-sheet-loading, .route-fallback');

// Where the scroller stands now. One reader for every write.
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

/**
 * Without its key. On its way to the line a page was opened at, it is at no place that was read to, and says so
 * (scroll-key.js landingMade). @param {any} live
 */
function recordOf({ key: _key, onWay: _way, ...rec }) { return Date.now() - setOutAt < LANDING_MS ? { ...rec, onWay: true } : rec; }

// The geometry is utils/scroll-place.js placeTarget, which the swipe's neighbor page uses too.

// Put a saved place { y, pct, anchorKey, anchorOff, anchorH, anchorTail, line } on __scrollEl, or an old plain number,
// or null. By the anchor, else by y. Returns a cleanup.
//
// body.scroll-restoring lifts content-visibility meanwhile (app.css), or estimated heights are measured.
//
// At a cold start the scroller, the text or the anchor may not be there yet, and the effect runs only once: so it tries
// again each frame until the anchor is there (or the page is tall enough), or the time is up. A page that says
// "Loading…" is waited for as long as it says so.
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
  // A link into the page the app opens on changes no key, so this restore must be told that the link has landed, or it
  // puts the old place back.
  __landRestore = function () { landed = true; release(); };
  function settle() {
    notMoved();
    raf = requestAnimationFrame(function () {
      if (__scrollEl && !landed) { __scrollEl.scrollTop = best().y; announcePlaced(__scrollEl); } // re-apply post-commit layout pass
      raf2 = requestAnimationFrame(function () { document.body.classList.remove('scroll-restoring'); });
      if (!landed) hold();
    });
  }
  // What is above may still be drawn or change places: until a hand is on the page the place is held, in the same
  // frame. The browser's own scroll anchoring is off meanwhile, for it would keep the wrong thing. Anyone else's scroll
  // ends it.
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
  // A page still too short is held at its end. A finger ends that only once the page has been put as deep as it goes,
  // for one that was already moving when the words came would leave it at the top.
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
      // Ready with the anchor, or, when there is none to find, once the page is tall enough.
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

/**
 * Another tab, or the same one renewed? By the objects when the tabs array is known: a switch shows one the last array
 * held, or leaves the old one in place. Else by index.
 * @param {any} left @param {any[]|null} before @param {number} prevIdx @param {any} activeTab @param {any} tabs @param {number} activeTabIdx
 */
function tabSwitched(left, before, prevIdx, activeTab, tabs, activeTabIdx) {
  const now = Array.isArray(tabs) ? tabs : null;
  return activeTab !== left && (now && before
    ? (before.includes(activeTab) || now.includes(left) || !!(left && activeTab && left.id && activeTab.id && left.id !== activeTab.id))
    : prevIdx !== activeTabIdx);
}

/**
 * The places of the active tab, kept and put back (see above).
 * @param {{
 * screen: string,
 * bookId: string | null,
 * chapterNum: number | null,
 * letterId: string | null,
 * studyId: string | null,
 * studyChapterId: string | null,
 * journalEntryId?: string | null,
 * genreId?: string | null,
 * activeTab: any,
 * activeTabIdx: number,
 * updateActiveTab: (patchOrFn: any) => void,
 * surpriseAnchor: any,
 * setTabs?: (updater: any) => void,
 * tabs?: any[],
 * listId?: string | null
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
  // The tab keeps its genre under other screens, where a change of it must restore nothing.
  const genrePlace = screen === GENRE_SCREEN_NAME ? (genreId || '') : '';
  // ── Refs ───────────────────────────────────────────────────────────────
  const scrollKeyRef = React.useRef(inList + scrollKeyOf(screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, listenPlace, genrePlace, COL_BY_LETTER_SC));
  // The place at the last scroll event: the settle comes 120 ms after scrolling stops, too late for a tap on "next
  // letter" before that.
  const liveScrollRef = React.useRef(/** @type {{key: string, y: number, pct: number, anchorKey: string|null, anchorOff: number, anchorH?: number, anchorTail?: number, line?: [string, number, number]} | null} */ (null));
  // By the tab object and not by index: a closed tab comes back at the SAME index.
  const prevTabIdxRef = React.useRef(activeTabIdx);
  const prevTabRef = React.useRef(activeTab);
  const prevTabsRef = React.useRef(/** @type {any[] | null} */ (Array.isArray(tabs) ? tabs : null));
  const switchedRef = React.useRef(false);
  // How many pages the way back holds, at the last commit and now: a link makes it longer, Back shorter. `top`: its
  // last step, `undone`: the one a Back has just taken. `found`, `asked`: the same for the page Search was opened from.
  const wayRef = React.useRef({ was: 0, now: 0, top: /** @type {any} */ (null), undone: /** @type {any} */ (null), asked: /** @type {any} */ (null), found: /** @type {any} */ (null) });
  // The restore must follow the TAB: closing one slides the next into its index, and with both on the same chapter
  // neither key nor index changes. Counted by tabSwitched's rule, so a place saved into the shown tab never restores
  // again.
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

  // ── Effect 1: the scroll listener ──
  // One on the document in the capture phase, for scroll events do not bubble: each new scroller is heard at once.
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
      // Finding the anchor is dear, so it is done at a screen's first scroll and at each settle; between them it moves
      // along with the scroll, which is exact while the layout holds.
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
    // For a page that dies without an event: into the store only. An empty patch makes usePersistedState write its
    // latest union, and the patch below folds the place in. A finger after a run brings a waiting write forward;
    // nothing pushes one later.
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
    // A sheet moves the page while it is up (scroll-place.js lendPlace): the place to keep is the line from before.
    // Looked at again after the glide: a scroll of the reader's own that ended within it counts.
    /** @type {any} */ let lentTimer = null;
    const onLent = (/** @type {any} */ e) => {
      const el = /** @type {any} */ (__scrollEl), y = e.detail;
      if (!el || e.target !== el) return;
      el.votHeld = y == null ? null : { y, rec: liveScrollRecord(), until: Date.now() + LENT_MS };
      if (y == null) { onScroll(e); return; }
      clearTimeout(lentTimer);
      lentTimer = setTimeout(() => onScroll(e), LENT_MS + 50);
    };
    // Turned or drawn wider, the same scrollTop is another line: back to the place, in the resize itself. Until the
    // reader scrolls it stays the place of before (votHeld), so that turning back ends where it began.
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
    // Only into the ref: a pause in reading renders nothing.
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

  // ── Effect 2: the page hidden or left ──
  // Registered once, on the window in the capture phase: before every listener on the document, data-safety's snapshot
  // among them.
  flushRef.current = flushScrollToActiveTab;
  React.useEffect(() => {
    const flushScroll = () => flushRef.current();
    /* Straight into the persisted union: the state update renders after usePersistedState has written. A leave also
       asks for the session record (`reload: true`, its contract 8). */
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
    /* Before the update's own reload (sw-register): the page does not render again. `{ reload: true }` also writes the
       union to sessionStorage, for an IndexedDB write may not land in time; asked for on every screen. With the tabs
       overview open only the merge is left out: that scroll is not the screen's. */
    const onBeforeReload = onHide;
    window.addEventListener('vot:before-update-reload', onBeforeReload);
    /* Every union that is written carries the place, or another write would put the older one back. Only while it is
       newer than the tab's, and only for the tab shown last. */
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

  // ── Effect 2b: a tab switch, before the restore ──
  // A place not committed yet goes into the tab being LEFT, by its object: one closed meanwhile takes nothing, one that
  // moved keeps it.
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

  // ── Effect 3: another screen: put its place back ──
  // A LAYOUT effect, so that the first paint has it. __scrollEl is a ref callback, so it is the new scroller by now.
  React.useLayoutEffect(() => {
    const key = inList + scrollKeyOf(screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, listenPlace, genrePlace, COL_BY_LETTER_SC);
    // First the place of the key being LEFT: only within a tab, and only when the ref is of that key.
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
    // The keyboard goes with its field: the page has its whole height again before the place is put back.
    document.documentElement.style.removeProperty('--kb-page');
    pageToTop();
    // The Read tab and the Home buttons open Home at its top, as opening the app does. Taken on every change of screen,
    // so that one which led nowhere leaves nothing behind.
    const opening = !openedRef.current;
    openedRef.current = true;
    const homeAnew = navHandoff.take('openAtTop') === key || (opening && key === 'home');
    // Only where it is landed on: on any other screen it is stale, and would stop every restore.
    const toLine = !!surpriseAnchor && !surpriseAnchor.landed;
    if (prevKey !== key || switchedRef.current) {
      // Opened at a line, it is on its way there from now on, and where an earlier visit left it is not where he stands.
      setOutAt = toLine ? Date.now() : 0;
      if (toLine) liveScrollRef.current = null;
    }
    if (toLine && (screen === 'bible-ch' || screen === 'matthew-ch')) return;

    // A Songs frame pushed on top opens at its top, visited before or not.
    const songsPush = typeof prevKey === 'string' && prevKey.lastIndexOf(SONGS_SCREEN_NAME + '|', 0) === 0 &&
      key.lastIndexOf(prevKey + '>', 0) === 0;
    // One of the reader's own lists, opened from the Library or Progress: from the top, the newest first. The way back
    // into it restores, but not from a new journal entry, which is at the top.
    const listAnew = sameTab && ((prevKey === 'library' || prevKey === 'my-progress') && OWN_LISTS.has(key)
      || key === 'journal-home' && String(prevKey).lastIndexOf('journal-editor', 0) === 0
      // Settings and About, when it is no way back: the tab keeps no record of them then (utils/tab-view.js, viewsOver).
      || (key === 'settings' || key === 'about') && prevKey !== key && !(activeTab && activeTab.views && activeTab.views[key]));
    // Found by its title, a page opens at its title. Put where he had left it, it then ran up to it through the whole text.
    const titleAnew = toLine && surpriseAnchor.top && surpriseAnchor.letterId === (screen === 'bible-study-chapter' ? studyChapterId : letterId);
    const anew = songsPush || listAnew || homeAnew || titleAnew;
    // Edit and Done show the same page, so it stays where it is. Not a new entry's Done, which goes to the list.
    const sameEntry = went && !!journalEntryId
      && String(prevKey).replace('journal-viewer-', 'journal-editor-') === key.replace('journal-viewer-', 'journal-editor-');
    // (By its depth: the fields he writes in carry no words' names, and the page did not follow him while one was looked for.)
    const kept = sameEntry && live || places?.[sameEntry ? prevKey : key];
    const own = sameEntry && kept && typeof kept === 'object' ? { ...kept, anchorKey: null } : kept;
    // Back, another tab and a new start find the page as this tab had it. Opened any other way, it opens where the
    // reader was last, in whichever tab (utils/tab-places.js).
    const goesTo = !opening && went && now >= was;
    const step = went && (now < was ? undone?.leftAt : prevKey === 'search' && !asked && found?.leftAt);
    const saved = anew ? null : step && step[0] === key ? step[1] : goesTo && !sameEntry && tabs ? lastPlace(own, tabs, key) : own;
    // Opened anew, its place is the top from now on, scrolled or not: Back to it must not find the one before.
    const atTop = () => { liveScrollRef.current = { key, ...TOP }; liveDirtyRef.current = true; };
    if (anew || (sameEntry && !saved)) atTop();
    else if (saved && (sameEntry || saved !== own)) { liveScrollRef.current = { key, ...saved }; liveDirtyRef.current = true; }   // it is this tab's place now
    // A page picked from a list or a search, or opened by a link, is opened to be read: at its top when it was read to
    // the end, else where the reader was. Back, another tab, Continue reading and the lists of what was read return
    // exactly.
    const picked = goesTo && (
      now > was ? !top.resume
        : CONTENTS.test(prevKey) || COL_BY_INDEX_SC.has(prevKey) || prevKey === 'search' && isSearchLook({ ...activeTab, screen, bookId, chapterNum, letterId, studyId, studyChapterId }));
    // A page turned to already stands where it belongs, and so does a page turned back to (ui/pager/ReaderPager.jsx).
    if (__scrollEl && /** @type {any} */ (__scrollEl).votPlaced) return;

    // Returned as the cleanup, so that a quick nav onward ends it.
    return startRestore(saved, picked ? atTop : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- effect intent: restore-saved-scroll on nav-key change. tabSwitchCount re-runs it for another tab, whatever its index and key (a close, Undo's Reopen); activeTabIdx is no dep, or an earlier tab closed threw the page back to its last saved place. surpriseAnchor is read as a guard (early-return when set) but should NOT trigger re-fire — only nav changes drive scroll restoration. The closure is of the render whose deps changed, so updateActiveTab is never stale.
  }, [screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, listenPlace, genrePlace, inList, tabSwitchCount]);

  /** The tab on screen as it is closed, with the place it has now: for Undo. */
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
