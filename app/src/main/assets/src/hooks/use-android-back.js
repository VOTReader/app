/* ═══════════════════════════════════════════════════════════════════════
   useAndroidBack — the Android hardware/gesture back-navigation handler
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js. The LAST P6 hook.

   Wires window.handleAndroidBack — the function Kotlin's MainActivity
   calls via evaluateJavascript() on every hardware-back / predictive-back
   gesture. It returns "true" (JS consumed the event) or "false" (let
   Android handle it — i.e. exit the app). It is also called by the
   in-app back affordance on Letter/WTLB views (onBack prop).

   ┌─ ROUTING TABLE — what back does, in priority order ───────────────────┐
   │  1. an open sheet (modal registry, 1a)    → close the topmost        │
   │  2. the Tabs Overview overlay             → close it                  │
   │  3. a LETTER_SCREEN_SET screen with a     → pop the tap-through stack, │
   │     non-empty fromLetter stack              restore the source        │
   │  3b. bible-ch / matthew-ch while a live    → pop the tap-through stack │
   │     back target exists (backActive)         (tapThroughBack), so      │
   │     — these are NOT in LETTER_SCREEN_SET     hardware-back matches the │
   │                                             pill on Library/deep-link  │
   │                                             tap-throughs into chapters │
   │     (backActive, not backHint: a History-                              │
   │      pushed entry is `silent` — no pill,                               │
   │      but back must still return there)                                 │
   │  4. settings / history / about            → goNavOrigin (about also   │
   │                                             marks vot-about-seen)     │
   │  5. notes/links/bookmarks/highlights-index → library                  │
   │     · journal-home                        → library                  │
   │     · journal-viewer                      → backActive →              │
   │                                             tapThroughBack, else      │
   │                                             journal-home, as its pill │
   │     · journal-editor                      → goJournalViewer           │
   │  6. library                               → goHome                   │
   │  7. search                                → goSearchOrigin            │
   │  8. scripture-genre (the Bible's page)    → goHome                    │
   │  9. scriptures-home / volumes-home        → goHome                    │
   │     · answers-home → goHome; answers-group/-media/-saved → the landing│
   │ 10. matthew-ch / -idx, bible-study-* ,     → context-aware (fromSearch │
   │     bible-ch / -idx                          / fromStudies / fromWtlb │
   │                                              / single-chapter book …) │
   │ 11. a letter screen (COL_BY_LETTER_SC)    → fromMatthew / fromSearch  │
   │                                             / fromStudies / index     │
   │ 12. an index screen / garden-view         → goVolumesHome             │
   │ 13. home                                  → "false" (native finish /  │
   │                                             web root-exit toast)      │
   │ 14. anything else                         → goHome ("true")           │
   └───────────────────────────────────────────────────────────────────────┘

   (1a) MODAL REGISTRY (NAV1) — BEFORE step 1, handleAndroidBack consults the
        modalRegistry (the z-ordered registry of open modals: NoteSheet,
        SelectionToolbar, the annotation chip, the bookmark/multi-note popovers,
        NotebookPickerSheet, ConfirmStrips). If one is open it
        dismisses the topmost and consumes the press — the SAME inventory the web
        Escape dispatcher uses, so Android hardware-back can't dismiss-AND-navigate
        over a registered surface. Every sheet is in it: the old window.__closeSheet
        slot was retired (hooks-1, 12-02) once all its sheets had registered.

   (1b) SCREEN-INTERNAL LEVEL — a screen with its own navigation level (e.g.
        NotesIndexScreen drilled into a notebook) registers a window.__screenBack
        interceptor while that level is active. The router calls it right after
        the sheet / tabs-overlay checks and BEFORE the per-screen routing, so an
        internal level is unwound (back to the notebooks list) before Back leaves
        the screen — no parent-level skip. Cross-bundle, so it is a window slot,
        like handleAndroidBack itself. The interceptor returns true when
        it consumed the press.

   OWNS:
     - window.handleAndroidBack    wired in a []-deps effect, with a
                                   `delete` cleanup (invariant 6).
     - 9 useRefMirror refs the handler reads at call time (screen, bookId,
       genreId, fromSearch, fromStudies, fromMatthewCh, studyId, fromWtlb,
       backActive). They are created HERE from the value params —
       App() no longer carries the 8 that were handleAndroidBack-only;
       it keeps its own fromMatthewChRef (still used elsewhere) and this
       hook just makes a second, private mirror of the same value.

   DOES NOT OWN:
     - the nav-helper functions (goNavOrigin, goHome, goSearchOrigin,
       goScripturesHome, goStudiesHome, goVolumesHome, goJournalViewer) —
       App()-local glue that closes over many hook returns; received as
       params. This is why useAndroidBack has a deliberately WIDE param
       surface — it is the most-coupled handler in the app; a tidy
       narrow signature would be a lie.
     - cancelDwell (useReadingDwell), fromLetterRef + setFromLetterStack
       (useFromLetterStack), the nav setters (useTabs) — all params.
     - LETTER_SCREEN_SET / COL_BY_LETTER_SC / COL_BY_INDEX_SC / BOOKS —
       module globals, used by bare name. getStudyById is an App()-local
       param, mirrored (W37: the first render's copy saw no studies).

   FIXED HERE — a pre-existing stale-closure bug, surfaced by the P6l
   recon and fixed in the immediate follow-up:
     `journalEntryId` was read by the handler directly from the param,
     captured by this hook's []-deps effect closure at mount — when
     journalEntryId is null. Back from `journal-editor` therefore ran
     goJournalViewer(null), which the `if (eid)` guard turned into a
     no-op. The bug predated P6l (the original App() effect had the
     same []-deps stale capture). Fix: journalEntryId is now mirrored
     via useRefMirror like the other 9 nav reads, and the handler reads
     journalEntryIdRef.current — fresh at every back-press.

   PARAMS — a deliberately WIDE bag (see DOES NOT OWN). Every key, by source:
     screen, bookId, genreId, studyId, fromSearch, fromStudies,
       fromMatthewCh, fromWtlb        — useTabs via tabField; mirrored here
                                        through useRefMirror for call-time
                                        reads (the []-deps effect closure
                                        would otherwise freeze them).
     fromSearchIndex,                 — useSearch's tab field (search200 UX
       setFromSearchIndex               Track D): a chapter picked from the index
                                        a book-level hit opened backs to that
                                        index, not past it to the results.
                                        Mirrored like the rest; absent (older
                                        callers, tests) reads as false.
     leaveNewTab                      — from useTabActions: closes a tab just
                                        opened and returns the screen it came from
     journalEntryId                   — App()-local useState; mirrored (the
                                        journalEntryIdRef fix — see above).
     fromLetterRef                    — useFromLetterStack (already a ref).
     tapThroughBack, backActive       — useFromLetterStack. backActive is true
                                        when a live back target sits on top of
                                        the stack (pill shown, OR suppressed
                                        because the entry is `silent`);
                                        tapThroughBack is the pill's own pop
                                        handler. Both mirrored so steps 3b/5
                                        read them call-time fresh. Hardware-back
                                        defers to the SAME handler the pill tap
                                        uses.
     setScreen, setBookId, setChapterNum, setLetterId, setStudyId,
       setStudyChapterId, setFromSearch, setFromStudies, setFromWtlb,
       setFromMatthewCh               — useTabs via tabField setters.
     setJournalEntryId                — App()-local useState setter; step 3's
                                        source-restore needs it now that
                                        journalEntryId is a tracked field.
     setFromLetterStack               — useFromLetterStack.
     cancelDwell                      — useReadingDwell.
     goNavOrigin, goHome, goSearchOrigin, goScripturesHome, goStudiesHome,
       goVolumesHome, goJournalViewer — App()-local nav-helper glue.

   RETURNS: nothing — pure side-effect hook.

   STORAGE: writes localStorage 'vot-about-seen' on back-from-about.

   WINDOW:
     handleAndroidBack — the Kotlin-callable back router; wired in a
       []-deps effect, cleanup `delete window.handleAndroidBack`.
     Reads but does NOT own: the navHandoff 'pendingHighlight'
       slot (clears it — a one-shot data slot, not a handler bridge).
   ═══════════════════════════════════════════════════════════════════════ */

import { useRefMirror } from './use-ref-mirror.js';
import { reopenFrom } from './use-from-letter-stack.js';
import { anchorAfterBack } from '../utils/scroll-key.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import {
  arm as _rootExitArm,
  disarm as _rootExitDisarm,
  isArmed as _rootExitIsArmed,
} from '../utils/root-exit-toast.js';
import { modalRegistry } from './use-modal-registry.js';
import { AboutSeenFlagStore } from '../stores/app-flag-stores.js';
import { answersFromSearch } from '../utils/answers-from-search.js';
import { COL_BY_INDEX_SC, COL_BY_LETTER_SC, LETTER_SCREEN_SET } from '../data/scripture-resolution.js';
import {
  clearSuppressNextHistoryPush, suppressNextHistoryPush, isHistoryPushSuppressed,
  keepBackEntry, noteHistoryPop, pushHistoryEntry,
} from './use-history-sync.js';

/**
 * Wire window.handleAndroidBack — the function Kotlin's MainActivity calls
 * via evaluateJavascript() on every hardware-back / predictive-back
 * gesture. The handler is wired ONCE at mount (the []-deps useEffect)
 * and reads every nav value through useRefMirror refs so the closure is
 * always call-time fresh. See the file header for the 13-rule routing
 * table and the "stable-by-construction" audit on the nav-helper params.
 *
 * Pure side-effect hook — returns nothing. The PARAMS object is the
 * widest in the project (see file header for per-key origins); see the
 * Q3.3e-android-back commit for the disable-rationale audit.
 *
 * @param {Record<string, any>} args  the deliberately-wide param bag
 * @returns {void}
 */
/**
 * The web Back paths' call into handleAndroidBack: its "true"/"false", or
 * "false" when it is not installed. A throw (a bug in a branch) used to skip
 * every clear of the suppress flag that Escape and popstate arm first, so the
 * next real navigation silently pushed no history entry (mw17 s02.3). It now
 * clears the flag, logs, and answers "error".
 * @returns {string}
 */
function runBackRouter() {
  if (typeof window.handleAndroidBack !== 'function') return 'false';
  try {
    return window.handleAndroidBack();
  } catch (e) {
    clearSuppressNextHistoryPush();
    console.error('[back] the Back router threw', e);
    return 'error';
  }
}

/* n230: the Back router's one-line branches, as data. Each screen names the one nav call its Back makes
   (resolved inside the handler: origin = goNavOrigin, home = goHome, scriptures = goScripturesHome,
   studies = goStudiesHome, searchOrigin = goSearchOrigin, answers = the Answers landing). About also marks
   itself seen first. Screens whose Back depends on state (breadcrumbs, stacks, a live pill) stay as code.
   - Hubs and index screens reached through _captureOrigin (UX3) back to the screen they were opened from,
     not a hardcoded Library; the Listening Library sub-screens chain their origin to the hub
     (screen-routes' _enterAudioSub), so one goNavOrigin pops one level.
   - Answers: the landing is also the collection's indexScreen, so it is named here, ahead of the
     index-screen rule that would send it to Volumes; its shelves step back to the landing (a topic unwinds
     by the tap-through stack its opener pushed, else the letter-screen rule). */
/** @type {Record<string, 'origin' | 'home' | 'scriptures' | 'studies' | 'searchOrigin' | 'answers'>} */
const BACK_BY_SCREEN = {
  'settings': 'origin', 'history': 'origin', 'about': 'origin', 'write': 'origin', 'reading-plans': 'origin', 'scripture-web': 'origin',
  'audio-library-volumes': 'origin', 'audio-library-collection': 'origin',
  'audio-library-saved': 'origin', 'audio-library-studies': 'origin', 'audio-library-bible': 'origin', 'audio-library-offline': 'origin',
  'notes-index': 'origin', 'my-progress': 'origin', 'links-index': 'origin', 'bookmarks-index': 'origin',
  'highlights-index': 'origin', 'journal-home': 'origin',
  // The Listen and Library tab roots (the layout pass, 2026-11-10): Back goes to Read, whatever opened them.
  'audio-library': 'home', 'library': 'home', 'scriptures-home': 'home', 'volumes-home': 'home', 'studies-home': 'home', 'answers-home': 'home',
  'search': 'searchOrigin',
  // One group's books had a screen between the Bible and Home until 12-22; it is the Bible's page now (screen-routes'
  // _bibleHome), so Back leaves it as it leaves the Bible.
  'scripture-genre': 'home',
  'bible-study-index': 'studies',
  'answers-group': 'answers', 'answers-media': 'answers', 'answers-saved': 'answers',
};

/** What an entry's Back puts back, by what its destination calls it. */
const SOURCES = Object.entries({ bookId: 'sourceBookId', chapterNum: 'sourceChapterNum', letterId: 'sourceLetterId', studyId: 'sourceStudyId', studyChapterId: 'sourceStudyChapterId' });
/** Does a live entry lead back to the page he is on (a link to a passage of that page)? Its Back moves no nav key, so nothing
    takes the armed flag: the next Back found no entry and left the app. @param {any} e */
const staysHere = (e) => !!e && !!e.destSnapshot && e.destSnapshot.screen === e.sourceScreen
  && SOURCES.every(([at, from]) => e.destSnapshot[at] == null || e[from] === undefined || e.destSnapshot[at] === e[from]);

export function useAndroidBack({
  screen, bookId, genreId, fromSearch, fromStudies, fromMatthewCh, studyId, fromWtlb, fromSurprise,
  fromSearchIndex = false, setFromSearchIndex = undefined,
  journalEntryId, fromLetterRef, tapThroughBack, backActive, leaveNewTab = null,
  setScreen, setBookId, setChapterNum, setLetterId, setStudyId, setStudyChapterId, setJournalEntryId,
  setFromLetterStack, setFromSearch, setFromStudies, setFromWtlb, setFromMatthewCh, setFromSurprise,
  setSurpriseAnchor,
  cancelDwell, goNavOrigin, goHome, goSearchOrigin, goScripturesHome,
  goStudiesHome, goVolumesHome, goJournalViewer,
  goGardenBack = undefined, // walk #76: Home when Home's Explore door opened the Garden, else Volumes
  getStudyById,  // App()-local helper; threaded so the bible-study-chapter
                 // back path can introspect the current study's chapter count.
                 // (Pre-fix this was a bare reference inside the handler that
                 // would throw ReferenceError if ever hit — lint caught it.)
}) {
  // Call-time mirrors — handleAndroidBack reads the LATEST nav state when
  // the user presses back, not the value frozen into its []-deps closure.
  const screenRef = useRefMirror(screen);
  const bookIdRef = useRefMirror(bookId);
  const genreIdRef = useRefMirror(genreId);
  const fromSearchRef = useRefMirror(fromSearch);
  const fromStudiesRef = useRefMirror(fromStudies);
  const fromMatthewChRef = useRefMirror(fromMatthewCh);
  const studyIdRef = useRefMirror(studyId);
  const fromWtlbRef = useRefMirror(fromWtlb);
  const fromSurpriseRef = useRefMirror(fromSurprise);
  const fromSearchIndexRef = useRefMirror(fromSearchIndex);
  const journalEntryIdRef = useRefMirror(journalEntryId);
  // The cross-screen back target + its handler, mirrored so the mount-only
  // handler reads the CURRENT one at back-press time. backActive is true
  // whenever the top entry still matches this location — whether or not it
  // renders a pill (History pushes `silent` entries); tapThroughBack pops the
  // tap-through stack and restores the source — the SAME action the pill's tap
  // runs (both come from useFromLetterStack).
  const backActiveRef = useRefMirror(backActive);
  const tapThroughBackRef = useRefMirror(tapThroughBack);
  // W37: App() rebuilds getStudyById over _studies() each render, and at the first
  // render the study corpus has not loaded, so that render's lookup finds nothing.
  // Mirrored so the handler asks the latest one (a chapter of a multi-chapter study
  // backs to the study's index, not the Studies home).
  const getStudyByIdRef = useRefMirror(getStudyById);

  // All letter-style screens that can be a tap-through destination. When
  // the user entered via an in-app footnote link, Android back pops the
  // top of the fromLetter stack and returns to the source. Includes
  // bible-study-chapter so tap-throughs INTO a study unwind correctly.
  React.useEffect(() => {
    window.handleAndroidBack = () => {
      // NAV1: the modal registry (z-ordered) is the SAME inventory the web Escape
      // dispatcher dismisses — NoteSheet, SelectionToolbar, the annotation chip,
      // the bookmark/multi-note popovers, NotebookPickerSheet,
      // ConfirmStrips. On Android, hardware-back is the ONLY dispatcher, so it must
      // consult the registry FIRST too — else a back-press over one of those
      // surfaces falls through to screen routing and dismisses AND navigates (the
      // exact bug the registry exists to prevent on web). Dismiss the topmost and
      // consume the press. (The registry is populated on every platform; only the
      // Escape *listener* is web-gated.)
      // navigation-tabs-2: each of the branches below consumes the press
      // (returns "true") WITHOUT touching any of the 8 nav-key fields
      // useHistorySync watches (screen/bookId/chapterNum/letterId/studyId/
      // studyChapterId/genreId/gardenPage). Escape/popstate arm
      // suppressNextHistoryPush() before calling handleAndroidBack,
      // expecting useHistorySync's effect to consume it — but that effect
      // is gated on the nav-key dependency array, so it never runs when
      // the key doesn't move, and the flag would strand onto whatever
      // real navigation happens next, silently eating its pushState. Each
      // such branch clears the flag itself — the same self-clear already
      // used below for the "false" (root-of-stack) case, just extended to
      // "true, but nav-key-inert" too.
      if (modalRegistry.isAnyOpen()) {
        const top = modalRegistry.peek();
        if (top && typeof top.dismiss === 'function') { top.dismiss('back'); clearSuppressNextHistoryPush(); return "true"; }
      }
      cancelDwell();
      const s = screenRef.current;
      // A screen with an internal navigation level (e.g. NotesIndexScreen
      // drilled into a notebook) registers window.__screenBack while that level
      // is active. Unwind it FIRST so Back doesn't skip straight out to the
      // parent screen. Returns true when it consumed the press. Cross-bundle,
      // so it's a window slot, like handleAndroidBack.
      if (typeof window.__screenBack === 'function' && window.__screenBack()) { clearSuppressNextHistoryPush(); return "true"; }
      const stack = fromLetterRef.current;
      // Only a live top is Back's to pop (backActive): an entry the F5 detour rule keeps while the reader is away
      // stays for when they return (PR #70 review, found 1: Continue reading > Search > a hit > Back went Home).
      if (LETTER_SCREEN_SET.has(s) && stack && stack.length > 0 && backActiveRef.current) {
        const fl = stack[stack.length - 1];
        setFromLetterStack((prev) => prev.slice(0, -1));
        window.navHandoff.clear('pendingHighlight');
        if (setSurpriseAnchor) setSurpriseAnchor((/** @type {any} */ a) => anchorAfterBack(a, fl));
        if (fl.sourceBookId !== undefined) setBookId(fl.sourceBookId);
        if (fl.sourceChapterNum !== undefined) setChapterNum(fl.sourceChapterNum);
        if (fl.sourceLetterId !== undefined) setLetterId(fl.sourceLetterId);
        if (fl.sourceStudyId !== undefined) setStudyId(fl.sourceStudyId);
        if (fl.sourceStudyChapterId !== undefined) setStudyChapterId(fl.sourceStudyChapterId);
        if (fl.sourceJournalEntryId !== undefined) setJournalEntryId(fl.sourceJournalEntryId);
        reopenFrom(fl);
        setScreen(fl.sourceScreen);
        if (staysHere(fl)) clearSuppressNextHistoryPush();
        return "true";
      }
      // Library / deep-link tap-throughs that land on a Bible or Matthew
      // chapter render the SAME "Back to …" pill (backHint) as letter
      // tap-throughs — but bible-ch / matthew-ch are NOT in LETTER_SCREEN_SET,
      // so the step above skips them and hardware-back would fall through to the
      // chapter-index routing below while the back target points at the Library
      // origin. When one is live, hardware-back must MATCH it: pop the
      // tap-through stack and restore the source — exactly what tapping the pill
      // does (tapThroughBack). Must precede the fromSurprise/fromSearch chapter
      // routing below so a visible pill wins.
      // A study index opened from the Listening Library's Studies screen
      // (item 4b, 2026-09-24) shows the same pill: back matches it too.
      // A plan day's last page (ui/components/PlanMode.jsx) leaves the plan the same way, and so do the two lists
      // the Matthew study's Further study opens (utils/study-links.js), and a list of letters opened by name in Search.
      if ((s === "bible-ch" || s === "matthew-ch" || s === "bible-study-index" || s === "studies-home" || s === "plan-end" || COL_BY_INDEX_SC.has(s)) && backActiveRef.current) {
        const from = stack && stack[stack.length - 1];
        tapThroughBackRef.current();
        if (staysHere(from)) clearSuppressNextHistoryPush();
        return "true";
      }
      // n230: the one-line branches are a table (BACK_BY_SCREEN, above the hook): screen -> the
      // one nav call its Back makes. Every key is a plain screen name, disjoint from the branches that
      // remain, so its place in the chain changes nothing; the branches with conditions stay as code.
      // The Answers landing opened from Search's "Or ask" row backs to Search, as its bar's Back does (PL-SEARCH 2).
      if (s === "answers-home" && answersFromSearch() !== null) { setScreen("search"); return "true"; }
      { const simple = Object.prototype.hasOwnProperty.call(BACK_BY_SCREEN, s) ? BACK_BY_SCREEN[s] : null;
      if (simple) {
        if (s === "about") AboutSeenFlagStore.set();
        ({ origin: goNavOrigin, home: goHome, scriptures: goScripturesHome, studies: goStudiesHome,
           searchOrigin: goSearchOrigin, answers: () => setScreen("answers-home") })[simple]();
        return "true";
      }}
      // Songs of the Letters: Back pops the Songs stack (audioColKey) first, then leaves by the origin (screen-routes owns both).
      // W38: a popped frame keeps the screen (no nav-key change), so it clears the flag like the other in-place backs.
      if (s === "audio-library-songs") {if (typeof window.__songsBack === "function") {if (window.__songsBack()) clearSuppressNextHistoryPush();} else goNavOrigin();return "true";} else
      // journal-viewer: where its pill goes, else the journal hub. An entry opened from a card in another entry goes
      // back to that one with no nav-key change (journalEntryId is not in it; see navigation-tabs-2 above).
      if (s === "journal-viewer") {
        if (backActiveRef.current) {
          const from = fromLetterRef.current[fromLetterRef.current.length - 1];
          tapThroughBackRef.current();
          if (from && from.sourceScreen === s) clearSuppressNextHistoryPush();
          return "true";
        }
        setScreen("journal-home");return "true";
      } else
      // POL4: the editor's own Back (screen-routes owns it): a plan note returns to its plan, a new entry to the list.
      if (s === "journal-editor") {if (typeof window.__journalEditorBack === "function") window.__journalEditorBack(); else goJournalViewer(journalEntryIdRef.current);return "true";} else
      // Track D: a chapter picked from the index a book-level hit opened (fromSearchIndex) backs
      // to that index, which backs to the results; one a hit opened backs to the results.
      if (s === "matthew-ch") {if (fromSurpriseRef.current) {setFromSurprise(false);goHome();return "true";}if (fromSearchRef.current && !fromSearchIndexRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");} else {if (fromSearchIndexRef.current && setFromSearchIndex) setFromSearchIndex(false);setChapterNum(null);setScreen("matthew-idx");}return "true";} else
      // Wave 0 (P1-13 + matthew-idx hub parity): fromSearch is armed on
      // book-level search results too (ref-book lands on the -idx screens),
      // but was previously consumed only on chapter screens — a stale flag
      // then teleported a later chapter-level Back into an old search
      // session. Consume it FIRST on both index branches. The matthew-idx
      // fallbacks now match bible-idx (genre → scriptures home) instead of
      // skipping the parent hub straight to Home.
      if (s === "matthew-idx") {if (fromSearchRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");} else if (fromStudiesRef.current) {setFromStudies(false);goStudiesHome();} else if (genreIdRef.current) {setScreen("scripture-genre");} else {goScripturesHome();}return "true";} else
      if (s === "bible-study-chapter") {if (fromSurpriseRef.current) {setFromSurprise(false);goHome();return "true";}if (fromSearchRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");return "true";}const cur = getStudyByIdRef.current(studyIdRef.current);if (cur && cur.chapters && cur.chapters.length > 1) {setStudyChapterId(null);setScreen("bible-study-index");} else {goStudiesHome();}return "true";} else
      if (s === "bible-ch") {if (fromSurpriseRef.current) {setFromSurprise(false);goHome();return "true";}if (fromWtlbRef.current) {const ret = fromWtlbRef.current;setFromWtlb(null);setScreen(ret);return "true";}if (fromSearchRef.current && fromSearchIndexRef.current) {if (setFromSearchIndex) setFromSearchIndex(false);setChapterNum(null);setScreen("bible-idx");return "true";}if (fromSearchRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");} else {const bid = bookIdRef.current;
        /* Q8 lazy: BOOKS lives in bundle-a-bible. If the user is on bible-ch
           via saved-tab cold-boot before __loadBibleCorpus resolves, BOOKS
           is undeclared and a bare BOOKS[bid] throws ReferenceError (optional
           chaining doesn't save you from undeclared identifiers). Same guard
           pattern as App.jsx + W1.6 hardening (typeof BOOKS !== 'undefined').
           When BOOKS isn't loaded, fall through to the index-back path —
           single-chapter book detection just doesn't run until the corpus
           arrives. */
        const _BOOKS = (typeof BOOKS !== 'undefined') ? BOOKS : null;
        if (bid && _BOOKS && _BOOKS[bid]?.chapters.length === 1) {if (genreIdRef.current) {setScreen("scripture-genre");} else {goScripturesHome();}} else {setChapterNum(null);setScreen("bible-idx");}}return "true";} else
      if (s === "bible-idx") {if (fromSearchRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");} else if (genreIdRef.current) {setScreen("scripture-genre");} else {goScripturesHome();}return "true";} else
      // Letter screens: unified back via COLLECTIONS registry
      { const col = COL_BY_LETTER_SC.get(s);
      if (col) {
        if (fromSurpriseRef.current) {setFromSurprise(false);goHome();}
        else if (fromMatthewChRef.current) {setFromMatthewCh(null);setScreen("matthew-ch");}
        else if (fromSearchRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");}
        else if (fromStudiesRef.current) {setFromStudies(false);setScreen("bible-study-chapter");}
        else if (col.indexScreen) {setScreen(col.indexScreen);}
        else {goHome();}
        return "true";
      }}
      // Index screens go back to volumes-home; the garden through the app's goGardenBack (walk #76), else there too
      if (s === "garden-view") {if (typeof goGardenBack === "function") goGardenBack();else goVolumesHome();return "true";}
      if (COL_BY_INDEX_SC.has(s)) {goVolumesHome();return "true";}
      // A tab just opened, still on Home: Back returns to the tab it came from and closes this one (use-tab-actions).
      // When that tab is on Home too no nav key moves, so the armed flag is cleared here (navigation-tabs-2 above).
      if (s === "home" && typeof leaveNewTab === "function") {
        const to = leaveNewTab();
        if (to) { if (to === "home") clearSuppressNextHistoryPush(); return "true"; }
      }
      // UX3: home is the only true root — return "false" so the platform handles
      // Back there (native finish() / web root-exit toast). Any OTHER unlisted
      // screen falls back to Home rather than exiting the app from a stray screen.
      if (s === "home") return "false";
      goHome();return "true";
    };
    return () => {delete window.handleAndroidBack;};
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: handler reads ALL nav state through useRefMirror refs (screenRef/bookIdRef/genreIdRef/fromSearchRef/fromStudiesRef/fromMatthewChRef/studyIdRef/fromWtlbRef/fromSurpriseRef/fromSearchIndexRef/journalEntryIdRef/backActiveRef/tapThroughBackRef + getStudyByIdRef (W37) + fromLetterRef from useFromLetterStack — all 16 read via .current inside the handler, call-time fresh); useState setters are stable; nav-helper params (goHome/goNavOrigin/goSearchOrigin/goScripturesHome/goStudiesHome/goVolumesHome/goJournalViewer) close only over stable setters and refs (audited app.jsx:509-905); cancelDwell same shape. Re-running on dep changes would pointlessly re-wire window.handleAndroidBack. See file header §"Call-time mirrors".
  }, []);

  /* ═══════════════════════════════════════════════════════════════════════
     W1.5(c) — Escape key listener (the SOLE Escape dispatcher).
     ═══════════════════════════════════════════════════════════════════════
     Per PLAN.txt DISPATCHER CONTRACT, modals do NOT add their own keydown
     listeners. They register {id, dismiss} with useModalRegistry. This
     listener is the only path Escape goes through, ensuring exactly one
     decision per keypress: dismiss the topmost modal OR navigate back,
     never both.

     Gates, in priority order:
       1. Web-only: skip on Android (PlatformBridge.isAndroid). Android has its
          own back-button routing via Kotlin → window.handleAndroidBack;
          there's no Escape-key UX to gate.
       2. Not Escape: ignore. event.key === 'Escape' (the deprecated
          event.keyCode would also work but is on its way out).
       3. Composition in flight (IME / autocomplete): skip — Escape
          there cancels the composition; let the browser handle it.
          (W42) Already handled (defaultPrevented) by a control: skip too.
       4. Fullscreen open: skip entirely. The browser exits fullscreen
          natively on Escape. Do NOT preventDefault — that would swallow
          the browser's own behavior.
       5. Modal registry isAnyOpen: call peek().dismiss(). Do NOT also
          fire handleAndroidBack — the dispatcher contract forbids it.
          The dismissed modal's unmount effect unregisters its entry;
          the next Escape will see the next entry (or empty registry).
          This MUST come before the activeElement check below: a sheet
          with an input inside (NoteSheet, BookmarkCreateSheet, the link
          picker's search box, etc.) should dismiss the SHEET on Escape,
          not just blur the input — even though the input is the active
          element. The active modal is the more user-meaningful unit.
       6. activeElement is editable (input/textarea/contenteditable):
          leave the field, not the page. No browser does that by itself
          (2026-12-23: a journal page had no way out by keyboard); what one
          does do is empty a search field that has words in it, and that
          comes first. The next Escape goes back. This gate runs AFTER the registry
          check (so sheets dismiss correctly) and BEFORE handleAndroidBack
          (so plain inputs blur without nav).
       7. Else: route to handleAndroidBack via the same suppress + clear
          pattern (d)'s popstate uses. handleAndroidBack mutates nav
          state synchronously; the suppress flag prevents
          useHistorySync's effect from pushing a redundant entry.

     This listener is REGISTERED ONCE at mount via a []-deps effect.
     handleAndroidBack is read by name through `window.handleAndroidBack`
     at keypress time (call-time fresh) — same pattern the rest of the
     file uses. modalRegistry / suppressNextHistoryPush /
     clearSuppressNextHistoryPush are module-level singletons; their
     identity is stable across the lifetime of the app.
     ═══════════════════════════════════════════════════════════════════════ */
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (PlatformBridge.isAndroid) return;  // U14: Android handles back via the OS button, not Escape (via the bridge, not a direct AndroidBridge probe).

    function onKeyDown(e) {
      if (e.key !== 'Escape') return;
      if (e.isComposing) return;  // IME composition cancel — browser handles.
      // W42: a control already handled this Escape (the listening desk's typed-speed
      // field cancels its typing; a sheet that closes itself) — it is not also a Back.
      if (e.defaultPrevented) return;
      // Fullscreen exit: let the browser do its native thing. Do NOT
      // preventDefault; do NOT dismiss a modal underneath the fullscreen
      // view. The next Escape press (after fullscreen exits) will be a
      // normal one and the registry/handleAndroidBack path runs then.
      if (document.fullscreenElement) return;

      if (modalRegistry.isAnyOpen()) {
        const top = modalRegistry.peek();
        if (top && typeof top.dismiss === 'function') {
          // The modal dismisses itself; its unmount effect will
          // unregister. We do NOT also call handleAndroidBack — that
          // would dismiss-AND-navigate on a single press.
          e.preventDefault();
          top.dismiss('escape');
        }
        return;
      }

      // activeElement gate. If a plain input is focused (search bar,
      // settings text field, journal title, etc.) with no modal open,
      // Escape leaves the field and not the page; a search field with
      // words in it is emptied first, which the browser does. Runs AFTER the registry check above so a sheet with an
      // input inside still dismisses the sheet correctly.
      // isContentEditable lives on HTMLElement, not Element, so the
      // instanceof narrow is what makes tsc happy without a cast.
      const active = document.activeElement;
      if (active instanceof HTMLElement && (
        active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable
      )) {
        if (!(active instanceof HTMLInputElement && active.type === 'search' && active.value)) active.blur();
        return;
      }

      // No modal open + not in fullscreen + not editing → route to
      // handleAndroidBack. Same suppress+clear handshake (d)'s popstate
      // uses so the back-induced state change doesn't trigger a
      // redundant pushState.
      suppressNextHistoryPush();
      const result = runBackRouter();
      if (result === 'error') return;   // runBackRouter cleared the flag; nothing moved
      if (result === 'false') {
        // Root of stack — handleAndroidBack didn't navigate. Clear the
        // suppress flag so the next legitimate user nav pushes normally.
        // (W1.5(d) is where root-of-stack double-tap-to-exit lives; this
        // path here is Escape-at-root, which is a no-op by design — the
        // PWA window stays put. Document this so future readers don't
        // think we're missing a toast: Escape-at-root is fine to
        // silently no-op since the user's keyboard didn't ask to exit
        // the browser tab; only the browser's back gesture has that
        // semantic.)
        clearSuppressNextHistoryPush();
      } else {
        // result === 'true' — navigation happened. preventDefault
        // because we consumed the Escape press.
        e.preventDefault();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); };
    // Mount-only — the closure reads window.handleAndroidBack + modalRegistry
    // + the suppress/clear helpers as call-time globals (no React state in
    // deps), so [] is honest here and eslint-react-hooks has nothing to
    // flag.
  }, []);

  /* ═══════════════════════════════════════════════════════════════════════
     W1.5(d) — popstate listener + root-of-stack double-tap-to-exit.
     ═══════════════════════════════════════════════════════════════════════
     The desktop counterpart of the Android system back button. When the
     user clicks the browser back button (or swipes back on a trackpad),
     popstate fires after the browser has already consumed one history
     entry. We route to handleAndroidBack for the in-app nav routing;
     at the root of the stack we run the "press back again to exit"
     double-tap pattern per [[root-of-history-pwa]].

     Four gates, in order:
       1. Web-only (skipped on Android via PlatformBridge.isAndroid — Android uses the
          system back button, never browser navigation).
       2. Firefox popstate-on-load — older HTML5 spec interpretation
          says popstate fires on initial page load; Chrome doesn't.
          window.__historyReady is set by useHistorySync after the
          first nav-key commit; we ignore any popstate that arrives
          before that flag goes true.
       3. The browser's Forward is a popstate too (noteHistoryPop knows it
          by the entry's number): it changes nothing.
       4. handleAndroidBack returns "true" → navigation handled. We
          set suppressNextHistoryPush BEFORE handleAndroidBack so the
          state-change-triggered useHistorySync effect skips its push
          (otherwise back would require N+1 presses per nav step).
          handleAndroidBack returns "false" → root of stack. Run the
          double-tap-exit logic.

     Root-of-stack flow (per the contract in
     [[root-of-history-pwa]]):
       - First back at root (not armed):
           push REPLACEMENT entry (browser stack returns to one-deep
             so the next back has something to consume),
           arm root-exit-toast for 2 seconds,
           clearSuppressNextHistoryPush (handleAndroidBack didn't
             change state → useHistorySync effect won't fire → flag
             would strand).
       - Second back at root within 2s (armed):
           disarm root-exit-toast,
           DO NOT push a replacement — the popstate already consumed
             an entry; without our intervention the browser exits the
             PWA on the user's next gesture (or now, if the stack is
             empty).

     The TIMER-CLEAR-ON-FORWARD-NAV invariant is enforced inside
     useHistorySync.js's effect: every legitimate forward pushState
     calls disarm() on the root-exit-toast module, so an old "first
     back at root" press from a previous root visit cannot bleed into
     a future root-back and skip the toast.
     ═══════════════════════════════════════════════════════════════════════ */
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (PlatformBridge.isAndroid) return;  // U14: via the bridge, not a direct AndroidBridge probe.
    if (typeof window.addEventListener !== 'function') return;

    /** @param {PopStateEvent} e */
    function onPopState(e) {
      // Firefox popstate-on-load guard. Chrome doesn't fire popstate
      // at page load; Firefox does (older HTML5 spec interpretation).
      // useHistorySync sets __historyReady after the first effect-run;
      // anything before that is a load-time spurious fire we must
      // ignore — calling handleAndroidBack at boot would jump the user
      // to home / library / wherever before the app finished mounting.
      if (!window.__historyReady) return;

      if (noteHistoryPop(e.state)) return;   // Forward: the page stays
      suppressNextHistoryPush();
      // handleAndroidBack returns the STRING "true" / "false" (not
      // boolean) — it's an @JavascriptInterface return value originally
      // shaped for Kotlin. Compare against 'false' as a string.
      const result = runBackRouter();
      if (result === 'error') {
        // The router threw and nothing moved, but this pop already spent an
        // entry: put one back so the app stays, without arming the root exit.
        pushHistoryEntry();
        return;
      }
      if (result !== 'false') {
        // Navigation happened. handleAndroidBack already updated state;
        // useHistorySync's effect will fire next render, see suppress
        // set, and add an entry only if the landing screen has none (W38).
        // A Back that only closed something (sheet, tabs overview, notebook
        // level, songs frame) cleared the flag itself: the screen stays, and
        // the entry this pop used was a screen's, so keep it one (W38).
        if (!isHistoryPushSuppressed()) keepBackEntry(screenRef.current);
        return;
      }

      // Root of stack. handleAndroidBack didn't change state; the
      // useHistorySync effect won't fire; clear the suppress flag now
      // so future legitimate user navs aren't accidentally suppressed.
      clearSuppressNextHistoryPush();

      if (_rootExitIsArmed()) {
        // Second back within 2-second window → let the exit happen.
        // The popstate that triggered THIS call already consumed an
        // entry from the browser stack; we deliberately do NOT push
        // a replacement. The user's next gesture exits naturally.
        _rootExitDisarm();
        return;
      }

      // First back at root → push replacement so the app stays mounted,
      // then arm the toast for 2 seconds. Where pushState is blocked
      // (iframe sandbox) the toast still arms (so a second back will exit
      // cleanly); root-back exits on first press there. Non-fatal.
      pushHistoryEntry();
      _rootExitArm();
    }

    window.addEventListener('popstate', onPopState);
    return () => { window.removeEventListener('popstate', onPopState); };
    // Mount-only — same rationale as the Escape listener above. The
    // closure reads only module-level singletons + the call-time-fresh
    // window.handleAndroidBack global, and screenRef (W38), a stable
    // useRefMirror ref read via .current; no React state in deps.
  }, [screenRef]);
}
