/* ═══════════════════════════════════════════════════════════════════════
   LetterExcerptPickerScreen — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { foldLower } from '../../utils/fold-accents.js';
import { excerptBlocks, formatBFootnotesMode, piecesQuote } from '../../utils/excerpt-pieces.js';
import { chosenWords } from './selection-word.js';
import { canHighlight } from '../../utils/css-highlight.js';

/** The nth place `q` (in foldLower's letters) stands in a block, footnote numbers left out. @param {Element} el @param {string} q @param {number} nth @returns {Range | null} */
function placeOf(el, q, nth) {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  /** @type {Array<[Text, number]>} */
  const at = [];
  let flat = '';
  for (let n = /** @type {Text | null} */ (walk.nextNode()); n; n = /** @type {Text | null} */ (walk.nextNode())) {
    if (n.parentElement && n.parentElement.closest('.picker-fn')) continue;
    for (let i = 0; i < n.data.length; i++) at.push([n, i]);
    flat += foldLower(n.data).replace(/\n/g, ' ');
  }
  let i = flat.indexOf(q);
  while (nth-- > 0 && i >= 0) i = flat.indexOf(q, i + q.length);
  if (i < 0 || flat.length !== at.length) return null;
  const r = document.createRange(), z = at[i + q.length - 1];
  r.setStart(at[i][0], at[i][1]);
  r.setEnd(z[0], z[1] + 1);
  return r;
}

export function LetterExcerptPickerScreen({ refineRequest, sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, onClose, returnTargetInsteadOfLink }) {
  const target = refineRequest.target;
  const item = refineRequest.item;
  const bodyRef = React.useRef(null);
  const [selInfo, setSelInfo] = React.useState(null); // { blockIdx, start, end, text }

  // Resolve entry data via the centralized context lookup, which already
  // covers volume letters (with prefaces), Timothy/Flock/Rebuke, WTLB One/Two,
  // The Blessed, Holy Days, AND Bible Study chapters (non-Matthew).
  // Asked by the target's own key, which says the kind and, for an Introduction, the book (words-3): by the bare id Part Two's and
  // The Blessed's showed Part One's words, and three entries of Words To Live By a letter to the Little Flock.
  const entry = React.useMemo(() => {
    const [kind, id] = target.key.split(':');
    return findEntryContext(id, kind)?.entry || null;
  }, [target.key]);

  // The entry's pickable blocks, each drawn in the READER's own text
  // (utils/excerpt-pieces.js): the offsets a selection measures here are the
  // ones dom-links.js counts through the reader's DOM to place the link's icon.
  // Each block's `key` is the bare data-index LetterView/WtlbEntryView end
  // their hlKey in, so a stored "letter:id:N:start-end" target prefix-matches
  // the rendered block. A Format B entry renders its references the way its
  // route does (footnote numbers for Holy Days, "(Ref)" cites for WTLB, The
  // Blessed and Answers).
  const collectionLabel = target.collection || item.collection;
  const blocks = React.useMemo(() => {
    const col = typeof COLLECTIONS !== 'undefined' && collectionLabel
      ? COLLECTIONS.find((c) => c.label === collectionLabel) : null;
    return excerptBlocks(entry, formatBFootnotesMode(col && col.volKey));
  }, [entry, collectionLabel]);

  // Full-screen picker over the still-mounted app — same dialog treatment as
  // the sheets: contain Tab, restore focus on close (Escape already routes
  // through AppShellSheets).
  const trapRef = useFocusTrap(true);

  // Capture native selection. Two paths:
  //   captureSelectionSync — runs immediately, returns selInfo or null.
  //     Used as the fallback inside confirmLink so a fast user (select →
  //     tap ✓ within 150 ms) doesn't lose their excerpt to the race
  //     between the touchend timeout and React's state commit.
  //   captureSelection — deferred 150 ms, calls the sync fn then commits
  //     to state for UI (selection-hint quote). The delay is preserved
  //     because on Android the native selection occasionally isn't
  //     finalized immediately on touchend.
  const captureSelectionSync = React.useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const startNode = range.startContainer;
    const blockEl = startNode.nodeType === 3 ? startNode.parentElement.closest('[data-block-key]') : /** @type {Element} */ (startNode).closest && /** @type {Element} */ (startNode).closest('[data-block-key]');
    if (!blockEl || !bodyRef.current || !bodyRef.current.contains(blockEl)) return null;
    const blockKey = /** @type {HTMLElement} */ (blockEl).dataset.blockKey;
    // The block's textContent is the reader's (see `blocks`), so these offsets
    // are the ones the link will be painted at.
    const fullText = blockEl.textContent;
    const preRange = document.createRange();
    preRange.selectNodeContents(blockEl);
    preRange.setEnd(range.startContainer, range.startOffset);
    const rawStart = preRange.toString().length;
    // Whole words, and never across a poetry line or a soft break: the snap
    // the reader's own selection toolbar applies.
    const { start, end } = chosenWords(blockEl, fullText, rawStart, rawStart + range.toString().length);
    const block = blocks.find((b) => b.key === blockKey);
    const text = block ? piecesQuote(block.pieces, start, end) : fullText.slice(start, end);
    if (end <= start || !text.trim()) return null;
    return { blockKey, start, end, text };
  }, [blocks]);
  // Deferred-capture timer is cleared on unmount — closing the picker within
  // 150ms of a lift must not commit selection state into a dead component
  // (the sibling selectionchange effect below already clears its own timer).
  const captureTimerRef = React.useRef(/** @type {any} */ (null));
  React.useEffect(() => () => { if (captureTimerRef.current) clearTimeout(captureTimerRef.current); }, []);
  const captureSelection = React.useCallback(() => {
    if (captureTimerRef.current) clearTimeout(captureTimerRef.current);
    captureTimerRef.current = setTimeout(function() {
      captureTimerRef.current = null;
      const info = captureSelectionSync();
      if (info) setSelInfo(info);
    }, 150);
  }, [captureSelectionSync]);

  // The mouseup/touchend fast path NEVER fires for the two ways a real
  // Android selection is actually made: the WebView's native text-selection
  // machinery delivers the long-press gesture's touchend NON-BUBBLING (the
  // same device behavior behind the 2026-07-03 tab-drag lockup), and
  // dragging the selection HANDLES dispatches no page touch events at all.
  // Owner-reported symptom: select text → the footer never offers the
  // excerpt — until some later unrelated gesture (a scroll's touchend)
  // finally runs a capture. document 'selectionchange' fires for EVERY
  // selection path (long-press, handle drags, mouse, keyboard), so it
  // drives the state commit; debounced because handle drags fire it
  // continuously. The touch/mouse handlers stay as a faster path.
  // W50: a selection the reader clears (a tap in the letter collapses it)
  // gives "Link the whole letter" back, and the stale excerpt is no longer
  // what gets linked. Not while the footer is pressed: some WebViews end the
  // selection on that very tap, before its click lands. A selection that
  // moved out of the letter (into Find) leaves the excerpt alone.
  const footerPressRef = React.useRef(false);
  const footerReleaseRef = React.useRef(/** @type {any} */ (null));
  const clearIfCleared = React.useCallback(() => {
    if (footerPressRef.current) return;
    const sel = window.getSelection();
    if (!sel) return;
    const body = bodyRef.current;
    const gone = !sel.rangeCount;
    if (gone || (sel.isCollapsed && body && sel.anchorNode && body.contains(sel.anchorNode))) setSelInfo(null);
  }, []);
  const pressFooter = () => {
    if (footerReleaseRef.current) { clearTimeout(footerReleaseRef.current); footerReleaseRef.current = null; }
    footerPressRef.current = true;
  };
  // Released without a click (a drag off it): look again once the debounced
  // selection check has had its turn.
  const releaseFooter = () => {
    if (footerReleaseRef.current) clearTimeout(footerReleaseRef.current);
    footerReleaseRef.current = setTimeout(() => {
      footerReleaseRef.current = null;
      footerPressRef.current = false;
      clearIfCleared();
    }, 200);
  };
  React.useEffect(() => () => { if (footerReleaseRef.current) clearTimeout(footerReleaseRef.current); }, []);

  React.useEffect(() => {
    let t = null;
    const onSelectionChange = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        t = null;
        const info = captureSelectionSync();
        if (info) setSelInfo(info);
        else clearIfCleared();
      }, 150);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      if (t) clearTimeout(t);
    };
  }, [captureSelectionSync, clearIfCleared]);

  // Find-in-letter — long letters made locating the passage to excerpt a
  // scroll hunt. Typing counts the places; ‹ › go through them, each brought
  // above the middle and its words marked (its whole paragraph where the
  // browser cannot mark words: Safari before 17.2). Nothing is hidden or
  // filtered — the full letter stays selectable, because the excerpt itself
  // is still made by selecting text.
  const [findQ, setFindQ] = React.useState('');
  const [findIdx, setFindIdx] = React.useState(0);
  const findTrim = foldLower(findQ.trim());
  const findMatches = React.useMemo(() => {
    if (findTrim.length < 2) return [];
    return blocks.flatMap(b => foldLower(b.readText).split(findTrim).slice(1).map((_x, n) => ({ key: b.key, n })));
  }, [blocks, findTrim]);
  React.useEffect(() => { setFindIdx(0); }, [findTrim]);
  const findHit = findMatches[Math.min(findIdx, findMatches.length - 1)] || null;
  React.useEffect(() => {
    const body = bodyRef.current;
    const el = findHit && body && body.querySelector('[data-block-key="' + findHit.key + '"]');
    if (!el) return undefined;
    const words = placeOf(el, findTrim, findHit.n);
    const r = words && words.getBoundingClientRect ? words.getBoundingClientRect() : el.getBoundingClientRect();
    if (typeof body.scrollTo === 'function') body.scrollTo({ top: body.scrollTop + r.top - body.getBoundingClientRect().top - body.clientHeight * 0.35, behavior: scrollBehavior() });
    if (!words || !canHighlight()) return undefined;
    const marks = /** @type {any} */ (CSS).highlights;
    marks.set('vot-find-current', new (/** @type {any} */ (globalThis).Highlight)(words));
    return () => { marks.delete('vot-find-current'); };
  }, [findHit, findTrim]);
  const findStep = (dir) => {
    if (!findMatches.length) return;
    setFindIdx((i) => (i + dir + findMatches.length) % findMatches.length);
  };

  const confirmLink = React.useCallback(() => {
    const refinedTarget = { ...target };
    // Fall back to a fresh synchronous capture so a tap-confirm-faster-
    // than-150-ms doesn't lose the excerpt. window.getSelection() still
    // holds the user's selection at the moment the ✓ button is tapped
    // (button taps don't clear native text selection by default).
    var info = selInfo || captureSelectionSync();
    if (info) {
      refinedTarget.blockKey = info.blockKey;
      refinedTarget.start = info.start;
      refinedTarget.end = info.end;
      refinedTarget.text = info.text;
      refinedTarget.preview = info.text;
      refinedTarget.partial = true;
      // Refine the key so per-block link icons are scoped correctly
      const baseKey = target.key.split(':').slice(0, 2).join(':');
      refinedTarget.key = baseKey + ':' + info.blockKey + ':' + info.start + '-' + info.end;
    }
    if (returnTargetInsteadOfLink) {
      onClose(refinedTarget);
      return;
    }
    const sourceEndpoint = buildSourceEndpoint(sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText);
    const newLink = persistLink(sourceEndpoint, refinedTarget);
    onClose(newLink || null);
  }, [selInfo, captureSelectionSync, target, sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, onClose, returnTargetInsteadOfLink]);

  if (!entry) {
    return (
      <div className="picker-screen" ref={trapRef}>
        <div className="picker-header rd-vpick-bar">
          <button type="button" className="bar-action picker-back" onClick={() => onClose(null)} aria-label="Back"><UiIcon name="back" /></button>
          <span className="bar-title picker-title">Choose words to link</span>
        </div>
        <div className="picker-empty">This letter isn’t here.</div>
      </div>
    );
  }

  const titleText = entry.title || item.label;
  const subtitleText = item.collection || (target.type === 'blessed' ? 'The Blessed' :
                       target.type === 'holy-days' ? 'Holy Days' : '');
  const hasSelection = !!selInfo;
  // Noun for the "whole X" affordance — this picker covers letters (the Holy Days hold letters too), WTLB /
  // Blessed entries, and non-Matthew study chapters.
  const entryNoun = target.type === 'study-letter' ? 'chapter'
    : target.type === 'letter' || target.type === 'holy-days' ? 'letter' : 'entry';
  // How to choose stands here, as in the verse picker: a box above the text that changed with the chosen words moved
  // the text under the finger choosing them (Safari holds no page still for that).
  const contextLine = (!returnTargetInsteadOfLink && sourceLabel ? 'Linking from ' + sourceLabel + '. ' : '')
    + 'Choose words in one paragraph, or '
    + (returnTargetInsteadOfLink ? 'add' : 'link') + ' the whole ' + entryNoun + '.';
  // Footer primary — a selection links the excerpt; no selection links the
  // whole letter/entry (an explicit, honest label instead of the old hidden
  // "tap ✓ with nothing selected" behaviour).
  const primaryLabel = hasSelection
    ? (returnTargetInsteadOfLink ? 'Add these words' : 'Link these words')
    : (returnTargetInsteadOfLink ? 'Add the whole ' + entryNoun : 'Link the whole ' + entryNoun);

  return (
    <div className="picker-screen" ref={trapRef} role="dialog" aria-modal="true" aria-label="Select letter text">
      {/* r-link2's letter twin (the UI pass): the letter in the bar with Cancel, as the verse picker has the chapter. */}
      <div className="picker-header rd-vpick-bar">
        <button type="button" className="bar-action picker-back" onClick={() => onClose(null)} aria-label="Back"><UiIcon name="back" /></button>
        <span className="bar-title picker-title">{titleText}</span>
        <button type="button" className="bar-text-action rd-vpick-cancel" onClick={() => onClose(null)}>Cancel</button>
      </div>
      <div className="picker-breadcrumb">{contextLine}</div>
      {/* Find sits OUTSIDE the scrolling body: ‹ › scroll the letter to each
          hit, and inside the body the row scrolled away with the first one. */}
      <div className="ui-field rd-field picker-find picker-find-bar">
        <UiIcon name="search" size="sm" />
        <input
          className="picker-find-input"
          type="search"
          placeholder={"Find in this " + entryNoun + "…"}
          value={findQ}
          onChange={e => setFindQ(e.target.value)}
          aria-label={"Find text in this " + entryNoun}
        />
        {findQ && <button type="button" className="rd-field-clear" aria-label="Clear the search"
          onClick={e => { setFindQ(''); /** @type {any} */ (e.currentTarget.previousElementSibling).focus(); }}><UiIcon name="x" size="sm" /></button>}
        {findTrim.length >= 2 && (
          <>
            <span className="picker-find-count" role="status" aria-live="polite">{findMatches.length ? (Math.min(findIdx, findMatches.length - 1) + 1) + ' of ' + findMatches.length : '0 found'}</span>
            <button type="button" className="picker-find-nav" onClick={() => findStep(-1)} disabled={!findMatches.length} aria-label="Previous match"><UiIcon name="up" size="sm" /></button>
            <button type="button" className="picker-find-nav" onClick={() => findStep(1)} disabled={!findMatches.length} aria-label="Next match"><UiIcon name="down" size="sm" /></button>
          </>
        )}
      </div>
      <div
        className="picker-body picker-body-letter"
        ref={bodyRef}
        onMouseUp={captureSelection}
        onTouchEnd={captureSelection}
      >
        {subtitleText && <div className="picker-letter-subtitle">{subtitleText}</div>}
        <div className="rd-sr-only picker-selection-hint" aria-live="polite">{hasSelection ? selInfo.text : ''}</div>
        {blocks.map(b => (
          <p
            key={b.key}
            data-block-key={b.key}
            className={"picker-letter-block" + (findHit && b.key === findHit.key && !canHighlight() ? " picker-find-hit" : "")}
          >{b.pieces.map((p, i) => (p.seam ? <br key={i} />
            : p.fn ? <sup key={i} className="picker-fn">{p.text}</sup>
            : <React.Fragment key={i}>{p.text}</React.Fragment>))}</p>
        ))}
      </div>
      <div className="picker-footer">
        <button
          type="button"
          className="ui-btn is-primary is-wide picker-footer-btn"
          onPointerDown={pressFooter}
          onPointerUp={releaseFooter}
          onPointerCancel={releaseFooter}
          onPointerLeave={releaseFooter}
          onClick={confirmLink}
        >{primaryLabel}</button>
      </div>
    </div>
  );
}
