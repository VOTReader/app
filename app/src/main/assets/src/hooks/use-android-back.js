/* ═══════════════════════════════════════════════════════════════════════
   useAndroidBack: the one Back router, and the web's Escape and browser Back
   ═══════════════════════════════════════════════════════════════════════
   window.handleAndroidBack is what Kotlin's MainActivity calls on every
   hardware or gesture back; the letters' own Back button, Escape and the
   browser's Back (both below) call it too. It answers the string "true" (the
   press is used) or "false" (leave the app).

   In this order:
     1. an open sheet (the modal registry): close the topmost
     2. a level inside the screen (window.__screenBack, e.g. a notebook in Notes)
     3. a letter screen reached through a link: pop the tap-through stack and
        restore the source
     4. a chapter, a study's index, a plan's last page or a collection's index
        with a live back target (backActive, also where no pill shows): the
        pill's own handler, so the two always agree
     5. the screens of BACK_BY_SCREEN: the one call named there
     6. songs, the journal's viewer and editor, chapters and book indexes:
        their own branches, by where the reader came from (Surprise me, search,
        a study, a letter), else their index
     7. any other letter screen: where it was opened from, else its index
     8. the Garden and a collection's index: the Volumes (the Garden: its door)
     9. Home: back to the tab this one was opened from, else "false"
    10. anything else: Home

   The handler is wired once, so every value it reads comes through a ref that
   follows it (useRefMirror); a value read straight from the params is the
   first render's.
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

/**
 * @param {Record<string, any>} args  where the reader is and came from, and the setters and moves the router uses
 * @returns {void}
 */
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
  getStudyById,
}) {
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
  // backActive: the top of the tap-through stack still matches this place, pill or no pill (History's entries are
  // `silent`). tapThroughBack is the pill's own handler (both from useFromLetterStack).
  const backActiveRef = useRefMirror(backActive);
  const tapThroughBackRef = useRefMirror(tapThroughBack);
  // The first render's lookup finds nothing: the studies have not loaded yet.
  const getStudyByIdRef = useRefMirror(getStudyById);

  React.useEffect(() => {
    window.handleAndroidBack = () => {
      // The registry first, or Back over an open sheet would close it AND leave the page.
      // navigation-tabs-2: Escape and popstate set suppressNextHistoryPush() before they call this, and useHistorySync's effect takes the
      // flag back, but only when a nav field moves. So every branch that uses the press without moving one clears the
      // flag itself, or the next real move would push no history entry.
      if (modalRegistry.isAnyOpen()) {
        const top = modalRegistry.peek();
        if (top && typeof top.dismiss === 'function') { top.dismiss('back'); clearSuppressNextHistoryPush(); return "true"; }
      }
      cancelDwell();
      const s = screenRef.current;
      // A screen with a level of its own (a notebook in Notes) hangs this up while the level is open; true: it used the press.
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
        return "true";
      }
      // These show the "Back to ..." pill too but are not in LETTER_SCREEN_SET. Back does what a tap on the pill does, so
      // this stands before the chapters' own routing: a chapter; a study's index opened from Listen; a plan day's last page
      // (PlanMode.jsx); the two lists the Matthew study's Further study opens (study-links.js); a list opened from Search.
      if ((s === "bible-ch" || s === "matthew-ch" || s === "bible-study-index" || s === "studies-home" || s === "plan-end" || COL_BY_INDEX_SC.has(s)) && backActiveRef.current) {
        tapThroughBackRef.current();
        return "true";
      }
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
      // A search result can open a book's index too: spent here first, or a later Back from a chapter would land in the old search.
      if (s === "matthew-idx") {if (fromSearchRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");} else if (fromStudiesRef.current) {setFromStudies(false);goStudiesHome();} else if (genreIdRef.current) {setScreen("scripture-genre");} else {goScripturesHome();}return "true";} else
      if (s === "bible-study-chapter") {if (fromSurpriseRef.current) {setFromSurprise(false);goHome();return "true";}if (fromSearchRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");return "true";}const cur = getStudyByIdRef.current(studyIdRef.current);if (cur && cur.chapters && cur.chapters.length > 1) {setStudyChapterId(null);setScreen("bible-study-index");} else {goStudiesHome();}return "true";} else
      if (s === "bible-ch") {if (fromSurpriseRef.current) {setFromSurprise(false);goHome();return "true";}if (fromWtlbRef.current) {const ret = fromWtlbRef.current;setFromWtlb(null);setScreen(ret);return "true";}if (fromSearchRef.current && fromSearchIndexRef.current) {if (setFromSearchIndex) setFromSearchIndex(false);setChapterNum(null);setScreen("bible-idx");return "true";}if (fromSearchRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");} else {const bid = bookIdRef.current;
        // BOOKS is undeclared until the Bible has loaded (a tab kept on a chapter, just started): then the book's index.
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- wired once: every value is read through a ref at the press, the setters are stable, and the nav helpers close over stable setters and refs only
  }, []);

  /* W1.5(c), Escape on the web. No sheet listens for it itself: they register with useModalRegistry, so one press does one thing.
     In this order: a composition (IME) or a control that took the key keeps it; in fullscreen the browser leaves
     fullscreen (no preventDefault); an open sheet closes, also from a field inside it; a field being typed in is left
     (after the browser has emptied a search field that holds words); else Back. */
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
  }, []);

  /* W1.5(d), the browser's Back on the web: popstate, after the browser has used up one entry. The flag is set before the router
     runs, or useHistorySync would push an entry for the move and Back would take two presses a step. At the root ("false")
     the first press puts an entry back and shows "press back again" for 2 seconds; the second leaves the used entry gone,
     so the next one leaves the app. use-history-sync disarms the toast on every move forward. */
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
