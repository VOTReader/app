/* useAndroidBack: the one Back router. window.handleAndroidBack is called by MainActivity at every Back, by a page's
   own Back button, and here by the browser's Back (by Escape only where a picture fills the window, see below). It
   answers the string "true" (used) or "false" (leave the app).

   In this order:
   1. an open sheet (the modal registry): close the topmost
   2. a level within the screen (window.__screenBack, e.g. a notebook)
   3. a page a link opened, with its way back live (backActive, also without a pill): the pill's own handler
   4. the screens of BACK_BY_SCREEN: the call named there
   5. songs, the journal, chapters and book indexes: by where the reader came from, else their index
   6. any other letter: where it was opened from, else its index
   7. the Garden and a collection's index: the Volumes (the Garden: its door)
   8. Home: the tab this one was opened from, else "false"
   9. anything else: Home

   The handler is set once, so every value it reads comes through a ref that follows it (useRefMirror). */

import { useRefMirror } from './use-ref-mirror.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import {
  arm as _rootExitArm,
  disarm as _rootExitDisarm,
  isArmed as _rootExitIsArmed,
} from '../utils/root-exit-toast.js';
import { modalRegistry } from './use-modal-registry.js';
import { placeTyped } from '../utils/opening.js';
import { AboutSeenFlagStore } from '../stores/app-flag-stores.js';
import { answersFromSearch } from '../utils/answers-from-search.js';
import { COL_BY_INDEX_SC, COL_BY_LETTER_SC, LETTER_SCREEN_SET } from '../data/scripture-resolution.js';
import {
  backLeadsOut, clearSuppressNextHistoryPush, suppressNextHistoryPush, isHistoryPushSuppressed,
  hasWayOut, keepBackEntry, keepLayerEntries, leaveApp, noteHistoryPop, noteOwnBack, pushHistoryEntry,
} from './use-history-sync.js';

/**
 * For popstate and Escape: its "true" or "false"; "false" when it is not there; "error" when it threw, with the
 * suppress flag cleared, or the next step would push no entry.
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

/* The screens whose Back is one call: origin = goNavOrigin, home = goHome, scriptures = goScripturesHome, studies =
   goStudiesHome, searchOrigin = goSearchOrigin, answers = the Answers landing. About is marked as seen first. What
   depends on more stays as code.
   The Listening Library's screens chain their origin to its hub, so one goNavOrigin is one level. The Answers landing
   is a collection's index too, so it stands here, before the rule that sends those to the Volumes. */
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

/* What fills the window, and Escape leaves. */
const FILLS_WINDOW = new Set(['garden-view', 'plan-garden', 'scripture-web']);

/**
 * @param {Record<string, any>} args  where the reader is and came from, and the setters and moves the router uses
 * @returns {void}
 */
export function useAndroidBack({
  screen, bookId, genreId, fromSearch, fromStudies, fromMatthewCh, studyId, fromWtlb, fromSurprise,
  fromSearchIndex = false, setFromSearchIndex = undefined,
  journalEntryId, tapThroughBack, backActive, leaveNewTab = null,
  setScreen, setChapterNum, setStudyChapterId,
  setFromSearch, setFromStudies, setFromWtlb, setFromMatthewCh, setFromSurprise,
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
  // backActive: the top of the way back is this place, pill or none. tapThroughBack is the pill's own handler.
  const backActiveRef = useRefMirror(backActive);
  const tapThroughBackRef = useRefMirror(tapThroughBack);
  // The first render's lookup finds nothing: the studies have not loaded yet.
  const getStudyByIdRef = useRefMirror(getStudyById);

  React.useEffect(() => {
    window.handleAndroidBack = () => {
      // First, or Back would close the sheet AND leave the page. Every branch that uses the press without changing a
      // nav field clears the suppress flag itself, or the next real step would push no history entry.
      if (modalRegistry.isAnyOpen()) {
        const top = modalRegistry.peek();
        if (top && typeof top.dismiss === 'function') { top.dismiss('back'); clearSuppressNextHistoryPush(); return "true"; }
      }
      cancelDwell();
      const s = screenRef.current;
      // A screen with a level of its own (a notebook in Notes) hangs this up while the level is open; true: it used the press.
      if (typeof window.__screenBack === 'function' && window.__screenBack()) { clearSuppressNextHistoryPush(); return "true"; }
      // As the pill does it, and before Surprise me and search, so that a pill one sees is the one that counts. Only a
      // live top: an entry kept for a detour waits for the return. Not the reading pages alone: also a study's index, a
      // plan day's last page, the lists a link or a search opened, a journal entry.
      if ((LETTER_SCREEN_SET.has(s) || s === "bible-ch" || s === "matthew-ch" || s === "journal-viewer" || s === "bible-study-index" || s === "studies-home" || s === "plan-end" || s === "plan-garden" || COL_BY_INDEX_SC.has(s)) && backActiveRef.current) {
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
      // First through the Songs' own stack (audioColKey), then out by the origin. True: no nav field moved, so it
      // clears the flag.
      if (s === "audio-library-songs") {if (typeof window.__songsBack === "function") {if (window.__songsBack()) clearSuppressNextHistoryPush();} else goNavOrigin();return "true";} else
      // journal-viewer: where its pill goes (above), else the journal hub.
      if (s === "journal-viewer") {setScreen("journal-home");return "true";} else
      // POL4: the editor's own Back (screen-routes owns it): a plan note returns to its plan, a new entry to the list.
      if (s === "journal-editor") {if (typeof window.__journalEditorBack === "function") window.__journalEditorBack(); else goJournalViewer(journalEntryIdRef.current);return "true";} else
      // A chapter picked from the index that a search opened (fromSearchIndex) goes back to that index, and that to the
      // results; one a hit opened, to the results.
      if (s === "matthew-ch") {if (fromSurpriseRef.current) {setFromSurprise(false);goHome();return "true";}if (fromSearchRef.current && !fromSearchIndexRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");} else {if (fromSearchIndexRef.current && setFromSearchIndex) setFromSearchIndex(false);setChapterNum(null);setScreen("matthew-idx");}return "true";} else
      // A search result can open a book's index too: spent here first, or a later Back from a chapter would land in the old search.
      if (s === "matthew-idx") {if (fromSearchRef.current) {setFromSearch(false);setSurpriseAnchor(null);setScreen("search");} else {setFromStudies(false);goStudiesHome();}return "true";} else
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
      // A tab just opened and still on Home: back to the tab it came from, and this one closes (use-tab-actions). With
      // that on Home too nothing moves, so the flag is cleared here.
      if (s === "home" && typeof leaveNewTab === "function") {
        const to = leaveNewTab();
        if (to) { if (to === "home") clearSuppressNextHistoryPush(); return "true"; }
      }
      // Home is the only root.
      if (s === "home") return "false";
      goHome();return "true";
    };
    return () => {delete window.handleAndroidBack;};
    // eslint-disable-next-line react-hooks/exhaustive-deps -- wired once: every value is read through a ref at the press, the setters are stable, and the nav helpers close over stable setters and refs only
  }, []);

  /* Escape on the web closes and never leaves a page: one press too many would lose the reader's place. No sheet
     listens for it itself, so one press does one thing, in this order: a composition or a control that took the key;
     fullscreen; an open sheet; a field being typed in; the player beside the page; a picture that fills the window. */
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (PlatformBridge.isAndroid) return;  // U14: Android handles back via the OS button, not Escape (via the bridge, not a direct AndroidBridge probe).

    function onKeyDown(e) {
      if (e.key !== 'Escape') return;
      if (e.isComposing) return;  // IME composition cancel — browser handles.
      // W42: a control already handled this Escape (the listening desk's typed-speed
      // field cancels its typing; a sheet that closes itself) — it closes nothing else.
      if (e.defaultPrevented) return;
      // The browser leaves fullscreen itself, and nothing under it closes.
      if (document.fullscreenElement) return;

      if (modalRegistry.isAnyOpen()) {
        const top = modalRegistry.peek();
        if (top && typeof top.dismiss === 'function') {
          e.preventDefault();
          top.dismiss('escape');
        }
        return;
      }

      // Escape leaves the field and not the page; the browser empties a search field first. After the sheets, so that
      // one with a field in it closes.
      const active = document.activeElement;
      if (active instanceof HTMLElement && (
        active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable
      )) {
        if (!(active instanceof HTMLInputElement && active.type === 'search' && active.value)) active.blur();
        return;
      }

      const beside = modalRegistry.beside();
      if (beside) { e.preventDefault(); beside.dismiss('escape'); return; }

      if (!FILLS_WINDOW.has(screenRef.current)) return;
      // Back, with the same suppress and clear as popstate; its history entry goes too.
      noteOwnBack();
      const result = runBackRouter();
      if (result === 'error') return;   // runBackRouter cleared the flag; nothing moved
      if (result === 'false') clearSuppressNextHistoryPush(); else e.preventDefault();
    }

    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); };
  }, [screenRef]);

  /* The browser's Back: one entry is used by now. The flag is set before the router runs, or a Back would take two
     presses. Forward is a popstate too and does nothing (noteHistoryPop). At the root the first press puts an entry
     back and says "press back again" for 2 seconds; the second leaves (leaveApp). */
  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (PlatformBridge.isAndroid) return;  // U14: via the bridge, not a direct AndroidBridge probe.

    /** @param {PopStateEvent} e */
    function onPopState(e) {
      // Firefox fires one while the page loads.
      if (!window.__historyReady) return;
      if (placeTyped(window, e.state)) return;   // an address changed by hand is no Back

      if (noteHistoryPop(e.state)) return;   // Forward: the page stays
      if (backLeadsOut()) { leaveApp(); return; }
      suppressNextHistoryPush();
      // The STRING, for it was made for Kotlin.
      const result = runBackRouter();
      if (result === 'error') {
        // The router threw and nothing moved, but this pop already spent an
        // entry: put one back so the app stays, without arming the root exit.
        pushHistoryEntry();
        return;
      }
      if (result !== 'false') {
        // Something moved: the effect sees the flag, and adds an entry only where none is left. When only a sheet or
        // level closed, the entry used was the screen's: it gets it back.
        if (!isHistoryPushSuppressed()) keepBackEntry(screenRef.current);
        setTimeout(keepLayerEntries);   // one that asked to stay open has the next press
        return;
      }

      // Nothing moved, so no effect takes the flag.
      clearSuppressNextHistoryPush();

      if (_rootExitIsArmed()) {
        // Second back within 2-second window → out, as the toast says.
        _rootExitDisarm();
        leaveApp();
        return;
      }

      // An entry, so that the app stays, and the toast for 2 seconds. Where pushState is blocked the toast still comes.
      pushHistoryEntry();
      if (hasWayOut()) _rootExitArm();
    }

    window.addEventListener('popstate', onPopState);
    return () => { window.removeEventListener('popstate', onPopState); };
    // Once: it reads only what is fresh at the press.
  }, [screenRef]);
}
