/* ═══════════════════════════════════════════════════════════════════════
   useNavigateToLink — the cross-app deep-linking router
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.

   This is the single entry point for "jump to an arbitrary endpoint":
   LinkSidebar card taps, every Library row tap (Highlights / Journal /
   Notes / Links / Bookmarks), the BookmarkPopover / BookmarkCreateSheet
   "Open" actions. It resolves an endpoint object to a screen + nav-state
   change, records a back-stack entry, and stashes the pending-scroll /
   pending-excerpt window slots the destination view consumes.

   ┌─ THE THREE-PART DEFERRED-BODY PATTERN — LOAD-BEARING, DO NOT COLLAPSE ─┐
   │ 1. `_navToLinkRef = useRef(null)`   — a mutable cell.                  │
   │ 2. `navigateToLink = useCallback(shell, [])` — the shell merely       │
   │      forwards to `_navToLinkRef.current`. `[]` deps ⇒ its identity is │
   │      STABLE for the entire component lifetime.                        │
   │ 3. `_navToLinkRef.current = body` — REASSIGNED on EVERY render, so    │
   │      `body` always closes over this render's fresh params            │
   │      (pushFromLetter, screen, the setters …).                        │
   │                                                                       │
   │ WHY it must stay three parts: the body's real dependencies (screen,  │
   │ letterId, every nav setter, pushFromLetter) change across renders.    │
   │ If you "simplify" this into `useCallback(body, [those deps])`,        │
   │ navigateToLink's identity churns every render — and every consumer    │
   │ holding it (LinkSidebar's onNavigate prop today; hook params          │
   │ tomorrow) sees a new function each render, re-firing their effects.   │
   │ The ref-shell decouples: navigateToLink identity = forever stable;    │
   │ body freshness = via the ref. Do not merge the indirection away.      │
   └───────────────────────────────────────────────────────────────────────┘

   OWNS:
     - _navToLinkRef            useRef — the mutable body cell (internal)
     - navigateToLink           the stable useCallback([]) shell (returned)
     - the deferred body        reassigned every render; resolves 5 endpoint
                                kinds (bible / study|matthew / study-letter
                                / journal / generic-screen)

   DOES NOT OWN:
     - openInAppLetter / goToLetterFromMatthew — the footnote / Matthew
       tap-through builders. They call pushFromLetter directly and stay in
       App(); they are NOT routed through navigateToLink.
     - pushFromLetter — owned by useFromLetterStack (P6i); received as a param.
     - closeLinkSidebar — owned by useSheetOrchestration (P6h); param.
     - the navigation tabFields / journalEntryId / surpriseAnchor — owned by
       App() (tabs block P6k + App-local useState); received as params
       (values for the back-stack source capture, setters for the jump).

   PARAMS:
     closeLinkSidebar — useSheetOrchestration; closes the sidebar before nav.
     pushFromLetter   — useFromLetterStack; records the back-stack entry.
     screen, bookId, chapterNum, letterId, studyId, studyChapterId,
     journalEntryId — current nav position; captured into the pushed
       back-stack entry (journalEntryId is the 7th tracked field, so a
       link tapped INSIDE a journal entry can restore it).
     setScreen, setBookId, setChapterNum, setLetterId, setStudyId,
       setStudyChapterId — nav setters; the jump.
     setSurpriseAnchor — tabField setter; scroll-to-verse highlight on
       bible / study endpoints.
     setJournalEntryId — App useState setter; journal endpoints.
     activeTabIdx, tabCount — useTabs; with the nav position, the "has the
       reader moved on?" check a Bible jump that waits for its corpus makes
       (W39: any change of any of them since the tap drops the jump).

   RETURNS: { navigateToLink }   (the stable shell only — _navToLinkRef is
            fully internal; App() consumes navigateToLink, nothing else.)
   ALSO EXPORTS: noteTabAction / tabActionCount — use-tab-actions.js calls
            noteTabAction on every tab action; a pending Bible jump drops (W39).

   STORAGE: none.

   NAV HAND-OFF (navHandoff, see utils/nav-handoff.js): no handler bridges
     wired (nothing to clean up). The body only SETS the 'pendingScrollHlKey'
     slot, which use-dom-annotation-sync takes post-render to scroll the mark
     into view. (D2 removed the write-only-dead 'pendingLinkExcerpt' slot.)
     A Bible jump that waits for its corpus sets it with the jump (W39).

   TOAST: 'vot-toast-bible-load' when a Bible jump's corpus fails to load
     (offline, never cached; sweep v059).
   ═══════════════════════════════════════════════════════════════════════ */

import { StateStore } from '../stores/state-store.js';
import { showToast } from '../utils/toast.js';
import { noteLoading, noteDone, noteGaveUp } from '../utils/wait-notice.js';
import { COL_BY_LETTER_SC, findEntryContext } from '../data/scripture-resolution.js';
import { pageKeyOf } from '../utils/hl-keys.js';

/* sweep v059: what a Bible jump says when its corpus cannot load. */
const BIBLE_LOAD_FAILED_MSG = 'Couldn’t load the Bible. Check your connection, then tap again.';

/**
 * Build the surpriseAnchor for a bible/matthew endpoint's verse target.
 * A ref with a range ("John 3:16-18" → verse 16, verseEnd 18) highlights
 * EVERY verse in the span, not just the first — the destination chapter
 * views flash all of `verses` and scroll to verses[0]. Span capped at 176
 * (the longest chapter, Psalm 119) so a malformed range can't build an
 * absurd array.
 *
 * The words somebody picked in it and sent (use-shared-passage-link.js) come with it, and the Bible they are of: the
 * chapter is shown in that one for this visit, as it is for a verse the search found in another's words.
 *
 * @param {{ verse?: number|null, verseEnd?: number|null, sent?: any }} endpoint
 * @returns {{ type: 'verse', verses: number[], sent?: any, edition?: string, over?: string } | null}
 */
export function verseAnchorFor(endpoint) {
  if (!endpoint || endpoint.verse == null) return null;
  const start = endpoint.verse;
  const end = (typeof endpoint.verseEnd === 'number' && endpoint.verseEnd > start)
    ? Math.min(endpoint.verseEnd, start + 175)
    : start;
  const verses = [];
  for (let v = start; v <= end; v++) verses.push(v);
  if (!endpoint.sent) return { type: 'verse', verses };
  const { settings } = StateStore.get() || {};
  return { type: 'verse', verses, sent: endpoint.sent, edition: endpoint.sent.ed, over: (settings && settings.translation) || 'nkjv' };
}

/* Endpoint kinds whose navigation is driven by a resolved `screen` (set from
   findEntryContext). Without one there is no branch to take — see the guard at
   the top of the deferred body. */
const _NEEDS_SCREEN = { letter: 1, wtlb: 1, blessed: 1, 'holy-days': 1 };

/* W39: every tab action (use-tab-actions.js: open, switch, close, move, pin,
   rename, reset, undo) calls noteTabAction. Tabs carry no id, and closing the
   only tab swaps in a fresh Home tab at the same index, count and place, so a
   Bible jump waiting for its corpus runs only if no tab action ran since the
   tap. One app, one tab set: module scope (both live in bundle-b). */
let _navLinkTabActions = 0;
export function noteTabAction() { _navLinkTabActions++; }
/** @returns {number} */
export function tabActionCount() { return _navLinkTabActions; }

/**
 * Cross-screen navigation handler. Returns a stable `navigateToLink`
 * function (identity-fresh closure refreshed every render via ref) that
 * routes a LinkPicker-resolved endpoint to the right screen and pushes
 * the source context onto the from-letter stack so the back-pill works.
 *
 * @param {{
 *   closeLinkSidebar: () => void,
 *   pushFromLetter: (entry: any) => void,
 *   screen: string,
 *   bookId: string | null,
 *   chapterNum: number | null,
 *   letterId: string | null,
 *   studyId: string | null,
 *   studyChapterId: string | null,
 *   journalEntryId: string | null,
 *   setScreen: (val: any) => void,
 *   setBookId: (val: any) => void,
 *   setChapterNum: (val: any) => void,
 *   setLetterId: (val: any) => void,
 *   setStudyId: (val: any) => void,
 *   setStudyChapterId: (val: any) => void,
 *   setSurpriseAnchor: (val: any) => void,
 *   setJournalEntryId: (val: any) => void,
 *   setShowStudy: (val: any) => void,
 *   activeTabIdx?: number,
 *   tabCount?: number,
 *   isAside?: () => boolean
 * }} args isAside: the click is one for a new tab (use-new-tab-click)
 * @returns {{ navigateToLink: (endpoint: any, meta?: any) => void }}
 */
export function useNavigateToLink({
  closeLinkSidebar, pushFromLetter,
  screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId,
  setScreen, setBookId, setChapterNum, setLetterId, setStudyId, setStudyChapterId,
  setSurpriseAnchor, setJournalEntryId, setShowStudy, activeTabIdx, tabCount, isAside,
}) {
  // W39: "has the reader moved since the tap?" counts moves, not end states:
  // every render where the active tab index, the tab count or any of the 7
  // nav-position fields differs from the last one bumps the count (closing tab 0
  // slides tab 1 into index 0; a switch away and back, or Home and back, ends
  // where it started). Synced during render, like useRefMirror.
  const _place = [activeTabIdx, tabCount, screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId];
  const _movesRef = React.useRef({ last: _place, count: 0 });
  const _mv = _movesRef.current;
  if (_place.some((v, i) => v !== _mv.last[i])) { _mv.last = _place; _mv.count++; }
  // Part 1 + 2 of the pattern (see header). The shell has [] deps — stable
  // for the component's lifetime.
  const _navToLinkRef = React.useRef(null);
  const navigateToLink = React.useCallback((endpoint, meta) => {
    if (_navToLinkRef.current) _navToLinkRef.current(endpoint, meta);
  }, []);

  // Part 3: the real body, reassigned EVERY render so it closes over the
  // latest params. The optional `meta` arg lets callers (e.g. the Notes
  // index) override the back-pill's title so the destination's "Back to …"
  // pill reads naturally. We also capture a destSnapshot (where this
  // navigation is going TO) so the back-pill can hide itself the moment the
  // user navigates away — the pill is single-shot, not persistent.
  _navToLinkRef.current = (endpoint, meta) => {
    // A letter/WTLB/Blessed/Holy-Days endpoint needs a resolved `screen` to
    // match any branch below — findEntryContext returns null (so screen null)
    // until the VOT corpus has loaded. Such an endpoint used to run the WHOLE
    // prologue (pendingScrollHlKey, destSnapshot, pushFromLetter) and then
    // match nothing: a silent dead tap that ALSO left a junk back-stack entry.
    // Bail before any of that and kick the corpus. s03.2: the tap then waited in
    // silence for a re-tap. It says it is loading, and once the letters land it
    // finds the entry's screen and finishes the jump, as a Bible jump does: only if
    // the reader has not moved and no tab action ran meanwhile (W39). A screen the
    // app has no more (a link keeps the one its end had) is none, and went Home.
    if (endpoint && _NEEDS_SCREEN[endpoint.type] && !COL_BY_LETTER_SC.has(endpoint.screen)) {
      const id = endpoint.letterId || endpoint.entryId;
      const load = typeof window.__loadVotCorpus === 'function' ? window.__loadVotCorpus : null;
      if (!load || !id) { noteGaveUp('Couldn’t open that link.'); return; }
      noteLoading('Loading the letters…');
      const movesAtTap = _movesRef.current.count;
      const tabActionsAtTap = _navLinkTabActions;
      Promise.resolve(load()).then(function () {
        // a chapter of a Bible study has a letter's key and is no letter: its studies too
        if (endpoint.type === 'letter' && window.loadBibleStudies && !findEntryContext(id, 'letter')) return window.loadBibleStudies().then(function (/** @type {any} */ ok) { if (!ok) throw ok; });
      }).then(function () {
        if (_movesRef.current.count !== movesAtTap || _navLinkTabActions !== tabActionsAtTap) { noteDone(); return; }
        const ctx = findEntryContext(id, endpoint.type);
        if (!ctx || !ctx.screen) { noteGaveUp('That place is no longer in the app.'); return; }
        noteDone();
        navigateToLink(Object.assign({}, endpoint, { screen: ctx.screen, letterId: ctx.id }, ctx.studyId && { type: ctx.kind, studyId: ctx.studyId, studyChapterId: ctx.studyChapterId }), meta);
      }).catch(function () {
        noteGaveUp('Couldn’t load the letters. Check your connection, then tap again.');
      });
      return;
    }
    if (window.__studyPlace) endpoint = window.__studyPlace(endpoint);   // a study's passage that has another key now
    closeLinkSidebar();
    // Library-origin endpoints (bookmark / note / highlight / underline)
    // carry the source hlKey. Stash the block-container key (strip any
    // trailing ":<start>-<end>" char range) so the destination opens
    // already scrolled to that mark — no animation, just there. The
    // post-render apply-DOM effect consumes this. Non-Library tap-throughs
    // (footnote letter-links etc.) have no hlKey → null → no behavior change.
    // A page's own key (a bookmark, 12-26) names no place in it: it opens as
    // any page does, where the reader left off or at its top.
    const markKey = endpoint && endpoint.key ? String(endpoint.key).replace(/:\d+-\d+$/, '') : null;
    const scrollKey = markKey === pageKeyOf(markKey || '') ? null : markKey;
    // Compute the destination snapshot based on the endpoint type. Used by
    // backHint + the pruning effect (useFromLetterStack) to detect "user
    // has moved on".
    // Q8 lazy: BOOKS lives in bundle-a-bible. The bare `BOOKS[endpoint.bookId]`
    // reads below would throw ReferenceError if the user taps an in-app
    // bible-link before __loadBibleCorpus resolves (e.g. cold-boot saved-tab
    // sitting in a letter that has scripture-ref tap-throughs). Match the
    // app.jsx + W1.6 hardening pattern. When BOOKS isn't loaded, the bible-
    // type branch is skipped and we fall through — the matthew + study + screen
    // branches don't need BOOKS, so they still work.
    const _BOOKS = (typeof BOOKS !== 'undefined') ? BOOKS : null;
    const kind = endpoint.type;
    const toMatthew = kind === 'study' || (kind === 'bible' && endpoint.bookId === 'matthew');
    const toBible = kind === 'bible' && endpoint.bookId && !toMatthew;
    const toStudy = kind === 'study-letter' && endpoint.studyId && endpoint.studyChapterId;
    const toJournal = kind === 'journal' && endpoint.entryId;
    let destSnapshot = null;
    const destAt = (/** @type {any} */ place) => ({ bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, ...place });
    // The bible destSnapshot is pure nav metadata ({screen,bookId,chapterNum})
    // for the back-pill — it does NOT need the corpus loaded. The old
    // `_BOOKS[bookId]` guard here meant a direct bible jump made before
    // __loadBibleCorpus resolved built a null snapshot (back-pill couldn't
    // detect "moved on"); compute it from the endpoint alone instead. (matthew
    // is a bible-typed endpoint routed to matthew-ch, so it's excluded here and
    // handled by the next branch.)
    if (toBible) {
      destSnapshot = destAt({ screen: 'bible-ch', bookId: endpoint.bookId, chapterNum: endpoint.chapter });
    } else if (toMatthew) {
      destSnapshot = destAt({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: endpoint.chapter });
    } else if (toStudy) {
      destSnapshot = destAt({ screen: 'bible-study-chapter', studyId: endpoint.studyId, studyChapterId: endpoint.studyChapterId });
    } else if (toJournal) {
      // Journal entries live on journalEntryId, and the nav branch below
      // NULLS letterId. Without this branch a journal endpoint fell into the
      // generic `endpoint.screen` case below and recorded letterId = entryId —
      // a snapshot that contradicted the nav it described, so _destMatches
      // failed and the prune effect popped the entry on the very next render
      // (the "no way back from a journal-sourced note" report).
      destSnapshot = destAt({ screen: 'journal-viewer', journalEntryId: endpoint.entryId });
    } else if (endpoint.screen) {
      destSnapshot = destAt({ screen: endpoint.screen, letterId: endpoint.letterId || endpoint.entryId || null, studyId: endpoint.studyId || null });
    }
    const backEntry = {
      sourceScreen: screen, sourceLetterId: letterId,
      sourceBookId: bookId, sourceChapterNum: chapterNum,
      sourceStudyId: studyId, sourceStudyChapterId: studyChapterId,
      sourceJournalEntryId: journalEntryId,
      sourceLetterTitle: (meta && meta.sourceLetterTitle) || null,
      sourceVolumeLabel: (meta && meta.sourceVolumeLabel) || null,
      sourceNote: (meta && meta.sourceNote) || null,   // the note its "Read chapter" was tapped in: Back opens it again
      // `silent` suppresses the pill but not the back target — History links
      // are the one pill-less path (agent design; see useFromLetterStack).
      silent: !!(meta && meta.silent),
      ...(meta && meta.midway ? { midway: true } : null),   // a look, wherever it was opened (use-from-letter-stack, aside)
      ...(meta && meta.picked ? { picked: true } : null),   // a chapter picked in the title's list
      ...(meta && meta.resume ? { resume: true } : null),   // a page he comes back to (use-scroll-memory.js)
      sourceSheet: (meta && meta.sourceSheet) || null,   // the verse's sheet it was opened from: Back opens it again
      destSnapshot: destSnapshot
    };
    if (toBible) {
      // The bible corpus (BOOKS, in bundle-a-bible) may not be loaded yet on a
      // direct entry — a Library/LinkSidebar tap straight after a cold boot,
      // before any hub pre-loaded it. The OLD code gated this branch on
      // `_BOOKS[bookId]`, so such a tap fell through EVERY branch and silently
      // did NOTHING (the user's "links don't work until the target's loaded"
      // report). Navigate immediately when the corpus is ready; otherwise kick
      // the loader and navigate when it resolves — never drop the intent.
      const goBible = () => {
        window.navHandoff.set('pendingScrollHlKey', scrollKey);
        window.navHandoff.set('pendingScrollText', endpoint.text || null);
        pushFromLetter(backEntry);
        setBookId(endpoint.bookId);
        setChapterNum(endpoint.chapter);
        setScreen('bible-ch');
        setSurpriseAnchor(verseAnchorFor(endpoint));
      };
      // A new tab's page asks for the Bible itself once it is seen: to wait here would open it in this tab after all.
      if (_BOOKS ? _BOOKS[endpoint.bookId] : isAside && isAside()) {
        goBible();
      } else if (typeof window.__loadBibleCorpus === 'function') {
        // W39: the back entry, scroll key and jump all wait for the corpus. Pushed
        // at the tap, the entry's destSnapshot (bible-ch) differed from where the
        // reader still was, and useFromLetterStack's prune popped it on the next
        // render: the jump landed with no way back. And the setters write to the
        // tab active when the corpus lands, so the jump runs only if the reader
        // has not moved and no tab action ran since the tap.
        const movesAtTap = _movesRef.current.count;
        const tabActionsAtTap = _navLinkTabActions;
        window.__loadBibleCorpus().then(function () {
          // Re-check post-load: a real endpoint resolves; a stale/bogus bookId
          // no-ops with a trace rather than opening an empty chapter.
          if (!(typeof BOOKS !== 'undefined' && BOOKS && BOOKS[endpoint.bookId])) {
            console.warn('navigateToLink: no such book', endpoint.bookId);
          } else if (_movesRef.current.count !== movesAtTap || _navLinkTabActions !== tabActionsAtTap) {
            console.info('navigateToLink: the reader moved on while the Bible loaded; jump dropped', endpoint.bookId);
          } else {
            goBible();
          }
        }).catch(function (e) {
          // sweep v059: the sidebar shut at the tap and goBible never runs, so
          // the bible-ch route's retry view never mounts. Say so, or the tap
          // reads as dead: the sidebar closes and nothing opens.
          console.warn('navigateToLink: bible corpus load failed', e);
          showToast({ id: 'vot-toast-bible-load', className: 'vot-toast', text: BIBLE_LOAD_FAILED_MSG, durationMs: 5000, ariaLive: 'assertive' });
        });
      }
      return;
    }
    window.navHandoff.set('pendingScrollHlKey', scrollKey);
    window.navHandoff.set('pendingScrollText', endpoint.text || null);
    if (meta && meta.lit) {   // a link's end: its words are shown (a verse has its own mark)
      window.navHandoff.set('pendingScrollFlash', scrollKey);
      window.navHandoff.set('pendingScrollAt', endpoint.text || endpoint.verse ? endpoint.start : -1);
    }
    pushFromLetter(backEntry);
    if (toMatthew) {
      // MATTHEW lives in bundle-a-matthew — same lazy-corpus race the bible
      // branch above guards. This branch never kicked the loader, so a
      // study-sourced tap made before the corpus resolved landed on the
      // "Loading Matthew…" view with nothing pulling it in. Idempotent kick;
      // the route's own _corpusView finishes the job when it resolves.
      if (typeof window.__loadMatthewCorpus === 'function') window.__loadMatthewCorpus();
      setBookId('matthew');
      setChapterNum(endpoint.chapter);
      setScreen('matthew-ch');
      setSurpriseAnchor(verseAnchorFor(endpoint));
      if (/-[sv]\d+$/.test(scrollKey || '')) setShowStudy(true);   // a mark on a study note: its words may be off the page
    } else if (toStudy) {
      setBookId(null); setChapterNum(null); setLetterId(null);
      setStudyId(endpoint.studyId);
      setStudyChapterId(endpoint.studyChapterId);
      setScreen('bible-study-chapter');
    } else if (toJournal) {
      // Journal entries live on a separate journalEntryId state, not on
      // letterId — route through the dedicated setter so the viewer can
      // resolve the entry.
      setBookId(null); setChapterNum(null);
      setStudyId(null); setStudyChapterId(null);
      setLetterId(null);
      setJournalEntryId(endpoint.entryId);
      setScreen('journal-viewer');
    } else if (endpoint.screen) {
      setBookId(null); setChapterNum(null);
      setStudyId(endpoint.studyId || null); setStudyChapterId(null);   // a study's own contents page (utils/study-links.js)
      if (endpoint.letterId) setLetterId(endpoint.letterId);
      else if (endpoint.entryId) setLetterId(endpoint.entryId);
      // An endpoint that names its landing (an Answers row's #section, aogcg 1b:
      // answers-links.js answersEndpointForUrl) sets it, null included, so an
      // earlier landing on the same entry does not re-fire. One without the field
      // leaves the tab's anchor as it was.
      if ('surpriseAnchor' in endpoint) setSurpriseAnchor(endpoint.surpriseAnchor);
      setScreen(endpoint.screen);
    }
  };

  return { navigateToLink };
}
