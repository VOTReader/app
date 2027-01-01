/* useDomAnnotationSync: paints the marks (highlights, links, note icons, the open note's tint) onto the page after
   React has drawn it, with the renderer's apply* functions (bundle-c globals). In bundle-b.

   It runs again when one of the four stores changes, when the page changes, and when a corpus or `studiesLoading` tells
   that the words are there. Two slots of navHandoff are read on the way:
   - 'pendingOpenNote': the note to open, from the Notes list; taken.
   - 'pendingScrollHlKey': the mark to scroll to, from the Library; looked at, and cleared once it was found or the wait
   has ended (scrollToPendingMark).
   A second effect sets window.__activeNoteGroup, so that the open note's words light up. */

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
 * Clear the slot if it still holds `sk`, and watch no longer.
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
 * Once the reader scrolls, the jump is dropped: a mark that shows up later must not pull them back.
 * @param {string} sk
 * @param {{ current: ScrollWait | null }} missRef
 * @returns {() => void} stops watching
 */
function watchReaderScroll(sk, missRef) {
  return hearAll(window, PAGE_MOVED, () => endScrollWait(sk, missRef));
}

/**
 * Scroll to the mark, or keep the slot while the page is still loading: a cold start draws "Loading…" first, where
 * nothing is found.
 * The wait ends when the reader has gone to another place or scrolled. And it scrolls only on a pass that a load
 * triggered, which runs as the words appear: when another pass finds the mark, it has been there a while, and the jump
 * is dropped.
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
    // A link to the top of a page whose first block is no passage: nothing to scroll to, and utils/opening.js waits for
    // it. The page opens at its top.
    if (sk.endsWith(':0') && here.includes(sk.split(':')[1])) {
      const col = document.querySelector('.pager-page.is-active .screen-scroll');
      announceLanding(col);
      if (col) col.scrollTop = 0;
    }
  }
}

/** Takes down the words somebody sent, once their page is left. */
let letGo = () => {};

/**
 * The line beside a passage that was sent, or a link's end (landing-mark.js markPlace), and its words; those that were
 * sent stay lit until a tap. @param {Element[]} blocks @param {Range | null} words
 * @param {any} sent the shared link's words (passage-link.js), from the block `key` on
 */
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
 * screen: string,
 * letterId: string | null,
 * placeKey: string,
 * studiesLoading?: boolean,
 * noteSheetTarget: { groupId: string } | null,
 * setNoteSheetTarget: (v: any) => void
 * }} args
 * @returns {void}
 */
export function useDomAnnotationSync({ screen, letterId, placeKey, studiesLoading = false, noteSheetTarget, setNoteSheetTarget }) {
  // Any change of a store runs the pass. A store that is not there counts as version 0.
  const annV = useStoreVersion(AnnotationStore);
  const noteV = useStoreVersion(NoteStore);
  const linkV = useStoreVersion(LinkStore);
  // [11b] notebook COLOR tags tint inline note icons, so a color change (or
  // notebook delete) must repaint the icon pass — same contract as the four
  // stores above.
  const nbV = useStoreVersion(NotebookStore);

  // Until its corpus is there a reading screen draws "Loading…" without any [data-hl-key], and no store changes
  // afterwards: the corpus versions run the pass as soon as the verses are there.
  const bibleCorpusV = useStoreVersionByName('__bibleCorpus');
  const matthewCorpusV = useStoreVersionByName('__matthewCorpus');
  const votCorpusV = useStoreVersionByName('__votCorpus');
  // Answers is its own lazy file (sync-loaders.js): a topic opened cold by a
  // link mounted after the first pass and its marks stayed unpainted (n4-02).
  const answersCorpusV = useStoreVersionByName('__answersCorpus');

  // A view whose paragraphs come later, or are replaced, says so ('vot-hl-dom'): an Answers topic, and a link to
  // another place of the same page.
  const hlDomV = React.useSyncExternalStore(
    React.useCallback((cb) => { window.addEventListener('vot-hl-dom', cb); return () => window.removeEventListener('vot-hl-dom', cb); }, []),
    () => /** @type {any} */ (window).__hlDomV || 0
  );

  // The Library jump's scroll key waits for its mark (scrollToPendingMark).
  const placeRef = React.useRef(placeKey);
  const loadRef = React.useRef('');
  const scrollMissRef = React.useRef(/** @type {ScrollWait | null} */ (null));
  // Compared when the pass runs, for a newer effect clears an older pass's timer.
  const loadSig = [bibleCorpusV, matthewCorpusV, votCorpusV, answersCorpusV, studiesLoading, hlDomV].join('|');
  const passLoadSigRef = React.useRef(/** @type {string | null} */ (null));
  // A newer pass does not cancel these, but an unmount does.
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
      // While words are being chosen the pass waits, when only a text has loaded: an icon drawn anew lets go of what
      // comes after it (Safari).
      const chosen = window.getSelection();
      if (marks === drawnRef.current && chosen && !chosen.isCollapsed && !left().peek(TO)) {
        document.addEventListener('selectionchange', pass);
        return;
      }
      document.removeEventListener('selectionchange', pass);
      drawnRef.current = marks;
      const loaded = passLoadSigRef.current !== loadSig;
      passLoadSigRef.current = loadSig;
      // Each layer by itself: a throw here would reach the ErrorBoundary, while a missed icon comes back with the next
      // pass.
      try { applyDOMHighlights(); } catch (e) { console.error('applyDOMHighlights failed', e); }
      try { applyDOMLinks(); } catch (e) { console.error('applyDOMLinks failed', e); }
      try { applyNoteIcons(); } catch (e) { console.error('applyNoteIcons failed', e); }
      try { applyActiveNoteState(); } catch (e) { console.error('applyActiveNoteState failed', e); }
      // n4-02: a mark a corpus edit moved onto other words goes back to them;
      // the stores' bump re-runs this pass, which then paints it there.
      try { remapCorpusMarks(); } catch (e) { console.error('remapCorpusMarks failed', e); }
      // From the Notes list: open the note now that its page is drawn.
      const gid = left().take('pendingOpenNote');
      if (gid) {
        // Defer one more tick so DOM marks are in place for the active-state
        followUp(() => {
          if (NoteStore.get(gid)) setNoteSheetTarget({ groupId: gid, startInEditMode: false });
        }, 60);
      }
      // From the Library: at once, without a glide. Looked at and not taken (scrollToPendingMark).
      const sk = left().peek(TO);
      // With what has loaded since: a look planned before the words were there is taken after them.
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

  // By the open note alone; the pass above sees to the rest.
  React.useEffect(() => {
    window.__activeNoteGroup = noteSheetTarget ? noteSheetTarget.groupId : null;
    applyActiveNoteState();
  }, [noteSheetTarget]);
}
