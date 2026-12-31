/* ═══════════════════════════════════════════════════════════════════════
   useDomAnnotationSync — re-apply the imperative annotation DOM layer (P11)
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.

   The annotation layers (highlights, links, note icons, the
   active-note tint) are painted onto the rendered DOM imperatively AFTER
   React commits, via the renderer-cluster apply* functions (bundle-c
   globals). This hook owns the two effects that drive that pass — extracted
   verbatim from App() so the composition root stays under its line budget.

   RE-APPLY TRIGGER (W7.3): the apply pass re-runs whenever any of the four
   stores it paints from changes. Each store exposes the React 18
   useSyncExternalStore contract (subscribe + getVersion) and calls _bump()
   from its own mutation methods, so subscribing here means a mutation
   anywhere — add a highlight, recolor a note, drop a link — re-runs the apply pass with no manual signal. This REPLACES the old
   hlTick / window.__bumpHlTick cache-bust: the stores are now the single
   source of truth for "annotations changed," and consumers no longer poke a
   global counter after every mutation.

   OWNS:
     1. The post-render re-apply effect (deps: the four store versions +
        screen + letterId). Runs the four apply* passes inside a 0ms timeout
        (so it fires after React's commit), each guarded so one layer's
        failure can't trip the ErrorBoundary. Also reads two navHandoff slots:
          - 'pendingOpenNote'   → open the NoteSheet for a tapped Notes-index row
          - 'pendingScrollHlKey' → scroll a Library-opened mark into view (kept
            until the mark is found, so it survives a corpus still loading;
            a kept key scrolls only on a pass a load triggered, never later)
     2. The active-note toggle effect (deps: noteSheetTarget). Sets
        window.__activeNoteGroup + re-runs applyActiveNoteState so the open
        note's anchored text lights up (and reverts on close). Store-driven
        re-applies of the active tint are already covered by effect #1, which
        also calls applyActiveNoteState on every store change — so this effect
        only needs to fire when the OPEN note itself changes.

   DOES NOT OWN:
     - screen / letterId / noteSheetTarget — App-local nav + sheet state, in.
     - The apply* functions themselves — renderer cluster (bundle-c globals).
     - The stores — global singletons (bundle-b), subscribed to here.

   PARAMS:
     screen, letterId   nav keys; a screen/letter change re-applies.
     studiesLoading     App's bible-studies.js load flag; its flip re-applies,
                        so a study chapter opened cold paints (and scrolls)
                        once the studies land (they are not a lazy corpus).
     noteSheetTarget    the open note ({ groupId } | null) for the active toggle.
     setNoteSheetTarget useState setter (from useSheetOrchestration) used to
                        open the NoteSheet when the 'pendingOpenNote' slot is taken.

   RETURNS: nothing — pure effects.

   NAV HAND-OFF (navHandoff, see utils/nav-handoff.js):
     - 'pendingOpenNote'     groupId stashed by the Notes index on tap-through;
                             taken (read+cleared) on the next pass.
     - 'pendingScrollHlKey'  hl-key stashed by Library to scroll-to on open;
                             peeked, and cleared once its mark is scrolled to,
                             once the reader scrolls or leaves the page it was
                             awaited on, or once a pass no load triggered finds
                             the mark (it mounted unseen; no late jump).
   WINDOW:
     - __activeNoteGroup     written so the renderer knows which group is lit.
   ═══════════════════════════════════════════════════════════════════════ */

import { remapCorpusMarks } from '../stores/corpus-mark-remap.js';
import { AnnotationStore } from '../stores/annotation-store.js';
import { LinkStore } from '../stores/link-store.js';
import { NoteStore } from '../stores/note-store.js';
import { NotebookStore } from '../stores/notebook-store.js';
import { useStoreVersion, useStoreVersionByName } from './use-store-version.js';
import { blocksTo, clearLanding, keepLanding, landingRange, sentWords, spanOf, scrollLandingIntoView, fillsPage, markLanding, markPlace } from '../utils/landing-mark.js';
import { announceLanding } from '../utils/scroll-place.js';
import { markedBlock } from '../renderer/mark-keys.js';
import { hearAll, PAGE_MOVED } from '../utils/reader-hand.js';

/** What a jump has left for the page it opens (utils/nav-handoff.js), and the slot with the key it goes to. */
const left = () => window.navHandoff;
const TO = 'pendingScrollHlKey';

/** @typedef {{ key: string, place: string, stop: () => void }} ScrollWait */

/**
 * End a Library jump's wait: clear the slot if it still holds `sk` and stop
 * watching for the reader's scroll.
 * @param {string} sk
 * @param {{ current: ScrollWait | null }} missRef
 * @returns {void}
 */
function endScrollWait(sk, missRef) {
  if (left().peek(TO) === sk) { left().clear(TO); left().clear('pendingScrollText'); left().clear('pendingScrollRange'); }
  const miss = missRef.current;
  missRef.current = null;
  if (miss) miss.stop();
}

/**
 * Watch for the reader scrolling while a jump waits for its mark: once they
 * scroll the page themselves the jump is dropped, so a mark that shows up
 * later never pulls them back.
 * @param {string} sk
 * @param {{ current: ScrollWait | null }} missRef
 * @returns {() => void} stops watching
 */
function watchReaderScroll(sk, missRef) {
  return hearAll(window, PAGE_MOVED, () => endScrollWait(sk, missRef));
}

/**
 * Scroll a Library jump's mark into view and consume its hand-off slot
 * (navHandoff 'pendingScrollHlKey'), or keep the slot waiting for the mark
 * (sweep v010). navigateToLink stashes the key and navigates at once for every
 * non-Bible target, so when the destination's corpus is still loading (Matthew
 * or a study on a cold start) the first apply pass runs over the route's
 * "Loading…" placeholder. The old code took the slot on
 * that pass, the query found nothing, and the re-run the corpus load triggers
 * found the slot empty: the page opened unscrolled. Now the slot is cleared
 * only once the mark is found.
 *
 * Bounds, so a wait never ends in an unprompted jump after the reader has
 * had the page:
 *   - A miss records the place it happened on; once the reader is on another
 *     place (they left before the mark ever appeared) the key is dropped.
 *   - Once the reader scrolls the page themselves, the key is dropped.
 *   - A waiting key scrolls only on a pass a load triggered (a corpus version
 *     or the studies flag changed), which runs as the verses mount. When any
 *     other pass (an annotation, a note) finds the mark, it
 *     mounted unseen some time ago, so the key is dropped without scrolling.
 * goHome still clears the slot outright.
 *
 * @param {string} sk  the key the scheduling pass peeked
 * @param {{ current: string }} placeRef  the committed placeKey
 * @param {{ current: ScrollWait | null }} missRef  the wait this key's first miss started
 * @param {boolean} loaded  a load signal changed since the previous pass ran
 * @returns {void}
 */
function scrollToPendingMark(sk, placeRef, missRef, loaded) {
  // Already scrolled by an earlier pass, cleared by goHome, or replaced by a
  // newer jump: this timer's key is no longer the pending one.
  if (left().peek(TO) !== sk) return;
  const here = placeRef.current;
  const miss = missRef.current;
  const waiting = !!miss && miss.key === sk;
  if (waiting && miss.place !== here) { endScrollWait(sk, missRef); return; }
  let el = null;
  try {
    el = markedBlock(document, sk);
  } catch (_e) { /* DOM access — selector unsupported */ }
  if (el) {
    const lit = left().peek('pendingScrollFlash') === sk, at = lit && left().take('pendingScrollAt');
    // a shared link's own words, in one block or in several
    const sent = lit && left().take('pendingScrollRange'), blocks = blocksTo(el, sent && sent.endKey ? markedBlock(document, sent.endKey) : null);
    const words = sent ? spanOf(sentWords(blocks, sent)) : landingRange(el, left().peek('pendingScrollText'), at || 0);
    if (!waiting || loaded) {
      // A whole Blessed or WTLB entry is one block, many screens tall: its middle is not the mark.
      try { scrollLandingIntoView(el, words, undefined, at === -1); } catch (_e) { /* scrollIntoView unsupported */ }
    }
    if (lit) {
      left().clear('pendingScrollFlash'); flashBlocks(blocks, words, sent && { ...sent, key: sk });
      // The voice that reads this page goes along (ReadAlongHighlight); not for a link to the whole of it.
      if (at !== -1) el.dispatchEvent(new CustomEvent('vot:linked', { bubbles: true, detail: words }));
    }
    endScrollWait(sk, missRef);
  } else if (!waiting) {
    if (miss) miss.stop();
    missRef.current = { key: sk, place: here, stop: watchReaderScroll(sk, missRef) };
    // A link to the top of a page whose first block is no passage (a study's prophecy cards, a heading, a picture): there is
    // nothing to scroll to, and the page over the app (utils/opening.js) waited out its 2.5 s. One he has read opens at its
    // top too, not where he was (12-27).
    if (sk.endsWith(':0') && here.includes(sk.split(':')[1])) {
      const col = document.querySelector('.pager-page.is-active .screen-scroll');
      announceLanding(col);
      if (col) col.scrollTop = 0;
    }
  }
}

/** Takes down the words somebody sent, once their page is left. */
let letGo = () => {};

/** The line beside a passage somebody was sent (U07.6; landing-mark.js markPlace) or a link's end, and that end's own words
 *  as a landing shows them; those somebody sent stay lit until he taps. @param {Element[]} blocks @param {Range | null} words
 *  @param {any} sent the shared link's words (passage-link.js), from the block `key` on */
function flashBlocks(blocks, words, sent) {
  try {
    markPlace(blocks.filter((el) => !fillsPage(el)));
    if (words && sent) {
      const on = blocks[0].closest('.screen-scroll') || document.body;
      letGo = keepLanding(() => {
        const first = markedBlock(on, sent.key);
        return first ? sentWords(blocksTo(first, sent.endKey ? markedBlock(on, sent.endKey) : null), sent) : [];
      }, on);
    } else if (words) { markLanding(words); setTimeout(() => clearLanding(words), 4000); }
  } catch (_e) { /* the jump itself already happened */ }
}

/**
 * @param {{
 *   screen: string,
 *   letterId: string | null,
 *   placeKey: string,
 *   studiesLoading?: boolean,
 *   noteSheetTarget: { groupId: string } | null,
 *   setNoteSheetTarget: (v: any) => void
 * }} args
 * @returns {void}
 */
export function useDomAnnotationSync({ screen, letterId, placeKey, studiesLoading = false, noteSheetTarget, setNoteSheetTarget }) {
  // Reactive versions of the four stores the DOM layer paints from. Any
  // store's _bump() (fired by its own mutation methods) changes its version,
  // re-renders App, and re-runs the apply pass below — the W7.3 replacement
  // for the old hlTick/__bumpHlTick cache-bust. The typeof guards keep the
  // hook safe if a store global isn't defined yet (cold boot / test isolation);
  // useStoreVersion keeps that: an absent store is inert at version 0.
  const annV = useStoreVersion(AnnotationStore);
  const noteV = useStoreVersion(NoteStore);
  const linkV = useStoreVersion(LinkStore);
  // [11b] notebook COLOR tags tint inline note icons, so a color change (or
  // notebook delete) must repaint the icon pass — same contract as the four
  // stores above.
  const nbV = useStoreVersion(NotebookStore);

  // Lazy-corpus readiness (bundle-a-bible / matthew / vot). A reading screen
  // renders a "Loading…" placeholder — NOT its [data-hl-key] verse DOM — until
  // its corpus loader resolves (see screen-routes.jsx _corpusView). On a DIRECT
  // entry to a chapter (cold-boot saved-tab resume, History, a Library/search
  // tap) that resolve lands AFTER the store-driven apply pass already ran over
  // the empty placeholder, and NO store mutation follows to re-trigger it — so
  // the marks/notes/icons stay unpainted until the user flips to an adjacent
  // page (which changes screen/letterId and re-applies). Subscribing to each
  // corpus version (same useSyncExternalStore contract as useLazyBundles) puts
  // corpus readiness in the apply deps below, so the pass re-runs the instant
  // the verses mount. The hub screens pre-load the corpus, which MASKS this on
  // a fast device — but a slow device loses that race; this fixes it at the
  // root. (The pendingScrollHlKey scroll in the same effect benefits too: a
  // Library/link jump now scrolls to its mark once the corpus DOM exists.)
  const bibleCorpusV = useStoreVersionByName('__bibleCorpus');
  const matthewCorpusV = useStoreVersionByName('__matthewCorpus');
  const votCorpusV = useStoreVersionByName('__votCorpus');
  // Answers is its own lazy file (sync-loaders.js): a topic opened cold by a
  // link mounted after the first pass and its marks stayed unpainted (n4-02).
  const answersCorpusV = useStoreVersionByName('__answersCorpus');

  // A reading view whose keyed paragraphs mount after the screen did, or are replaced, says so
  // (window.__hlDomV + a 'vot-hl-dom' event): an Answers topic paints its body once its sidecar is
  // in (or 300 ms on, plain) and again decorated when it lands (AOGCG Topic stage). The pass re-runs
  // over the new paragraphs, so the reader's marks are on them. A link to another place of the page
  // he is on says so too (use-navigate-to-link): nothing else here changes with it.
  const hlDomV = React.useSyncExternalStore(
    React.useCallback((cb) => { window.addEventListener('vot-hl-dom', cb); return () => window.removeEventListener('vot-hl-dom', cb); }, []),
    () => /** @type {any} */ (window).__hlDomV || 0
  );

  // The Library jump's scroll key waits for its mark (scrollToPendingMark).
  const placeRef = React.useRef(placeKey);
  const loadRef = React.useRef('');
  const scrollMissRef = React.useRef(/** @type {ScrollWait | null} */ (null));
  // The load signals as the last pass that ran saw them: a pass whose signals
  // differ is one a load triggered (the only kind a waiting jump may scroll on).
  // Compared when the pass runs, not when it is scheduled, because a newer
  // effect clears an older pass's timer before it fires.
  const loadSig = [bibleCorpusV, matthewCorpusV, votCorpusV, answersCorpusV, studiesLoading, hlDomV].join('|');
  const passLoadSigRef = React.useRef(/** @type {string | null} */ (null));
  // The pass's follow-up timers (the note open, the mark jump): not cancelled by a newer pass, which
  // relies on them, but an unmount stops them so none runs, or starts a scroll watch, after it (leak hunt 2026-11-01).
  const followUpsRef = React.useRef(/** @type {Set<ReturnType<typeof setTimeout>>} */ (new Set()));
  React.useEffect(() => {
    const followUps = followUpsRef.current;   // one Set for the hook's life
    return () => {
      followUps.forEach((t) => clearTimeout(t));
      followUps.clear();
      const w = scrollMissRef.current; scrollMissRef.current = null; if (w) w.stop();
    };
  }, []);
  /** @param {() => void} fn @param {number} ms */
  const followUp = (fn, ms) => {
    const t = setTimeout(() => { followUpsRef.current.delete(t); fn(); }, ms);
    followUpsRef.current.add(t);
  };

  React.useEffect(() => () => letGo(), [placeKey]);

  const marks = annV + noteV + linkV + nbV + placeKey, drawnRef = React.useRef('');
  React.useEffect(() => {
    placeRef.current = placeKey;
    loadRef.current = loadSig;
    const pass = () => {
      // Another text has loaded and nothing here has changed: the words he is choosing come first. An icon drawn anew under
      // them lets go of all that come after it (Safari). The pass runs once he has let go of them himself.
      const chosen = window.getSelection();
      if (marks === drawnRef.current && chosen && !chosen.isCollapsed && !left().peek(TO)) {
        document.addEventListener('selectionchange', pass);
        return;
      }
      document.removeEventListener('selectionchange', pass);
      drawnRef.current = marks;
      const loaded = passLoadSigRef.current !== loadSig;
      passLoadSigRef.current = loadSig;
      // Each annotation layer is isolated: this pipeline mutates the DOM
      // imperatively AFTER React renders, so rapid prev/next on a heavily
      // annotated page can leave stale/detached nodes mid-pass. A throw
      // here would propagate to React and trip the ErrorBoundary, forcing
      // a full reload. Degrade gracefully instead — a missed icon recovers
      // on the next store mutation / re-render; a crash does not.
      try { applyDOMHighlights(); } catch (e) { console.error('applyDOMHighlights failed', e); }
      try { applyDOMLinks(); } catch (e) { console.error('applyDOMLinks failed', e); }
      try { applyNoteIcons(); } catch (e) { console.error('applyNoteIcons failed', e); }
      try { applyActiveNoteState(); } catch (e) { console.error('applyActiveNoteState failed', e); }
      // n4-02: a mark a corpus edit moved onto other words goes back to them;
      // the stores' bump re-runs this pass, which then paints it there.
      try { remapCorpusMarks(); } catch (e) { console.error('remapCorpusMarks failed', e); }
      // If we navigated here from the Notes index by tapping a row, the
      // groupId of the note to open was stashed on the window. Consume it
      // and open the NoteSheet now that the source page is rendered.
      const gid = left().take('pendingOpenNote');
      if (gid) {
        // Defer one more tick so DOM marks are in place for the active-state
        followUp(() => {
          if (NoteStore.get(gid)) setNoteSheetTarget({ groupId: gid, startInEditMode: false });
        }, 60);
      }
      // Opened from Library (note/highlight/underline) → jump
      // straight to that mark's block. Instant (no smooth behavior) so the
      // page opens already at the position rather than animating there.
      // PEEKED, not taken: the slot is cleared only once the mark is found
      // (see scrollToPendingMark), so a pass over a "Loading…" placeholder
      // leaves it for the re-run the corpus load triggers (sweep v010).
      const sk = left().peek(TO);
      // What has loaded since this pass counts for its look: on a busy page a look planned before the words had mounted was
      // taken after them, held them for old ones and dropped the jump (a shared answer opened at its title, 1 in 4 on WebKit).
      if (sk) followUp(() => scrollToPendingMark(sk, placeRef, scrollMissRef, loaded || loadRef.current !== loadSig), 70);
      else { // slot empty (scrolled, goHome, or a jump with no mark): forget any wait
        const w = scrollMissRef.current;
        scrollMissRef.current = null;
        if (w) w.stop();
      }
    };
    const t = setTimeout(pass, 0);
    return () => { clearTimeout(t); document.removeEventListener('selectionchange', pass); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setNoteSheetTarget is a useState setter passed in as a param (identity-stable per React invariant; eslint can't trace it through the destructured hook-return at the call site).
  }, [annV, noteV, linkV, nbV, screen, letterId, placeKey, loadSig]);

  // Toggle .is-active on every mark/icon belonging to the open note's group.
  // Default state: notes show only the trailing 📝 icon (no tint, no ribbon).
  // When NoteSheet opens, the anchored text lights up; closing reverts.
  // Keyed on noteSheetTarget alone — store-driven re-applies are handled by
  // the apply pass above (which also calls applyActiveNoteState).
  React.useEffect(() => {
    window.__activeNoteGroup = noteSheetTarget ? noteSheetTarget.groupId : null;
    applyActiveNoteState();
  }, [noteSheetTarget]);
}
