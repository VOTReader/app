/* ═══════════════════════════════════════════════════════════════════════
   LetterExcerptPickerScreen — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The words of a letter a link goes to. Opened from a search it stands at the passage found, its sentence chosen
   (refineRequest.place: { text, terms, query }, LinkPicker.jsx pick). What is chosen is this screen's own state (selInfo),
   drawn as the reader will draw it when the link opens, and never a native selection made for him: that would take the
   caret out of Find. He may drag other words, tap a paragraph, or go from place to place with Find.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { excerptBlocks, formatBFootnotesMode, piecesQuote } from '../../utils/excerpt-pieces.js';
import { landingOf, placesOf, readPlaces, sentenceMeant, sentencesOf } from '../../utils/excerpt-choice.js';
import { markLanding, clearLanding } from '../../utils/landing-mark.js';
import { rangeIn } from '../components/ReadAlongHighlight.jsx';
import { chosenWords } from './selection-word.js';
import { canHighlight } from '../../utils/css-highlight.js';

/** @typedef {import('../../utils/excerpt-choice.js').Place} Place */

export function LetterExcerptPickerScreen({ refineRequest, sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, onClose, returnTargetInsteadOfLink }) {
  const target = refineRequest.target;
  const item = refineRequest.item;
  const bodyRef = React.useRef(null);
  const [selInfo, setSelInfo] = React.useState(/** @type {any} */ (null)); // { blockKey, start, end, text, byHand (a native selection), his (he chose it) }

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
  // Each block as it is read, for what search and Find come to
  const reads = React.useMemo(() => blocks.map((b) => readPlaces(b.pieces)), [blocks]);

  // Full-screen picker over the still-mounted app — same dialog treatment as
  // the sheets: contain Tab, restore focus on close (Escape already routes
  // through AppShellSheets).
  const trapRef = useFocusTrap(true);

  /** What a range of the letter is as a link's words, whoever made it. @param {Range} range */
  const infoOf = React.useCallback((range) => {
    const startNode = range.startContainer;
    const blockEl = startNode.nodeType === 3 ? startNode.parentElement.closest('[data-block-key]') : /** @type {Element} */ (startNode).closest && /** @type {Element} */ (startNode).closest('[data-block-key]');
    if (!blockEl || !bodyRef.current || !bodyRef.current.contains(blockEl)) return null;
    const blockKey = /** @type {HTMLElement} */ (blockEl).dataset.blockKey;
    if (!blockKey) return null;   // a heading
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
  // Capture native selection. Two paths:
  //   captureSelectionSync — runs immediately, returns selInfo or null.
  //     Asked again as the link is made, so a fast user (select →
  //     tap within 150 ms) doesn't lose their excerpt to the race
  //     between the touchend timeout and React's state commit.
  //   captureSelection — deferred 150 ms, calls the sync fn then commits
  //     to state for UI (selection-hint quote). The delay is preserved
  //     because on Android the native selection occasionally isn't
  //     finalized immediately on touchend.
  const captureSelectionSync = React.useCallback(() => {
    const sel = window.getSelection();
    const info = !sel || sel.isCollapsed || sel.rangeCount === 0 ? null : infoOf(sel.getRangeAt(0));
    return info && { ...info, byHand: true, his: true };
  }, [infoOf]);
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
  // moved out of the letter (into Find) leaves the excerpt alone, and so does
  // one that was never native: what was chosen for him, or by a tap.
  const footerPressRef = React.useRef(false);
  const footerReleaseRef = React.useRef(/** @type {any} */ (null));
  const clearIfCleared = React.useCallback(() => {
    if (footerPressRef.current) return;
    const sel = window.getSelection();
    if (!sel) return;
    const body = bodyRef.current;
    const gone = !sel.rangeCount;
    if (gone || (sel.isCollapsed && body && sel.anchorNode && body.contains(sel.anchorNode))) setSelInfo((/** @type {any} */ i) => (i && i.byHand ? null : i));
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

  const blockEl = (/** @type {number} */ i) => /** @type {any} */ (bodyRef.current).querySelectorAll('[data-block-key]')[i];
  const rangeOf = (/** @type {Place} */ p) => rangeIn(blockEl(p.i), reads[p.i].to[p.from], reads[p.i].to[p.to - 1] + 1);
  /** Words brought above the middle of the screen. @param {Range | null} range @param {ScrollBehavior} [behavior] */
  const bring = (range, behavior) => {
    const body = bodyRef.current;
    if (!range || !body || typeof body.scrollTo !== 'function') return;
    body.scrollTo({ top: body.scrollTop + range.getBoundingClientRect().top - body.getBoundingClientRect().top - body.clientHeight * 0.35, behavior });
  };
  /** The sentence that words stand in, chosen; of a heading, the first one under it. @param {Place} p @param {string[]} terms */
  const choose = (p, terms) => {
    const i = blocks.findIndex((b, n) => n >= p.i && !b.head);
    const s = i < 0 ? null : i === p.i ? sentenceMeant(reads[i].text, p.from, p.to, terms) : sentencesOf(reads[i].text)[0];
    const range = s && rangeOf({ i, from: s[0], to: s[1] });
    setSelInfo(range && infoOf(range));
  };
  const place = refineRequest.place;
  const [landed] = React.useState(() => landingOf(reads, place));
  React.useLayoutEffect(() => {
    if (!landed) return;
    choose(landed, place.terms);
    bring(rangeOf(landed));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);

  // Find-in-letter — long letters made locating the passage to excerpt a
  // scroll hunt. Typing counts the places; ‹ › go through them, each brought
  // above the middle, its words marked and its sentence chosen. What was searched
  // stands in it where the letter says it as typed. Words he chose himself are
  // his until he steps. Nothing is hidden or
  // filtered — the full letter stays selectable.
  const [findQ, setFindQ] = React.useState(() => (landed && placesOf(reads, place.query).length ? place.query : ''));
  const findTrim = findQ.trim();
  const findMatches = React.useMemo(() => placesOf(reads, findQ), [reads, findQ]);
  const [findIdx, setFindIdx] = React.useState(() => {
    const far = findMatches.map((m) => Math.abs(m.i - landed.i) * 1e6 + Math.abs(m.from - landed.from));
    return Math.max(0, far.indexOf(Math.min(...far)));
  });
  const findHit = findMatches[findIdx] || null;
  const goTo = (/** @type {Place[]} */ places, /** @type {number} */ n, /** @type {string} */ words, /** @type {boolean} */ keep) => {
    setFindIdx(n);
    if (!places[n]) return;
    bring(rangeOf(places[n]), scrollBehavior());
    if (!keep) choose(places[n], [words]);
  };
  const find = (/** @type {string} */ v) => { setFindQ(v); goTo(placesOf(reads, v), 0, v, !!(selInfo && selInfo.his)); };
  const findStep = (/** @type {number} */ dir) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.removeAllRanges) sel.removeAllRanges();
    goTo(findMatches, (findIdx + dir + findMatches.length) % findMatches.length, findQ, false);
  };
  // The words found, and round them the words chosen (their whole paragraph
  // where the browser cannot mark words: Safari before 17.2).
  React.useEffect(() => {
    const words = findHit && canHighlight() ? rangeOf(findHit) : null;
    if (!words) return undefined;
    const marks = /** @type {any} */ (CSS).highlights, mark = new (/** @type {any} */ (globalThis).Highlight)(words);
    mark.priority = 1;
    marks.set('vot-find-current', mark);
    return () => { marks.delete('vot-find-current'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rangeOf reads the blocks findHit was found in
  }, [findHit]);
  const chosenRange = () => (selInfo ? rangeIn(blockEl(blocks.findIndex((b) => b.key === selInfo.blockKey)), selInfo.start, selInfo.end) : null);
  React.useEffect(() => {
    markLanding(chosenRange());
    // the phone turned: the words chosen are found again
    let wide = window.innerWidth;
    const turned = () => { if (wide !== window.innerWidth) { wide = window.innerWidth; bring(chosenRange()); } };
    window.addEventListener('resize', turned);
    return () => { window.removeEventListener('resize', turned); clearLanding(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the blocks are the entry's, and it is one
  }, [selInfo]);

  // A tap on a paragraph chooses it: not the tap that ends a selection, nor one in the paragraph that holds the words chosen.
  const heldRef = React.useRef(false);
  const held = () => { const sel = window.getSelection(); return !!sel && !sel.isCollapsed; };
  const tapBlock = (/** @type {any} */ e) => {
    const el = e.target.closest('[data-block-key]');
    if (!el || heldRef.current || held() || (selInfo && selInfo.blockKey === el.dataset.blockKey)) return;
    const all = document.createRange();
    all.selectNodeContents(el);
    const info = infoOf(all);
    if (info) setSelInfo({ ...info, his: true });
  };

  const confirmLink = (/** @type {any} */ info) => {
    const refinedTarget = { ...target };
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
  };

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
  const entryNoun = target.type === 'study-letter' ? 'chapter' : target.volKey === 'answers' ? 'topic'
    : target.type === 'letter' || target.type === 'holy-days' ? 'letter' : 'entry';
  // How to choose stands here, as in the verse picker: a box above the text that changed with the chosen words moved
  // the text under the finger choosing them (Safari holds no page still for that).
  const contextLine = (!returnTargetInsteadOfLink && sourceLabel ? 'Linking from ' + sourceLabel + '. ' : '')
    + 'Choose words in one paragraph, or '
    + (returnTargetInsteadOfLink ? 'add' : 'link') + ' the whole ' + entryNoun + '.';
  // Footer: the words chosen, and beside them the whole letter/entry; with nothing chosen that is the one button
  // (an explicit, honest label instead of the old hidden
  // "tap ✓ with nothing selected" behaviour).
  const verb = returnTargetInsteadOfLink ? 'Add ' : 'Link ', whole = verb + 'the whole ' + entryNoun;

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
          onChange={e => find(e.target.value)}
          aria-label={"Find text in this " + entryNoun}
        />
        {findQ && <button type="button" className="rd-field-clear" aria-label="Clear the search"
          onClick={e => { find(''); /** @type {any} */ (e.currentTarget.previousElementSibling).focus(); }}><UiIcon name="x" size="sm" /></button>}
        {findTrim.length >= 2 && (
          <>
            <span className="picker-find-count" role="status" aria-live="polite">{findMatches.length ? (findIdx + 1) + ' of ' + findMatches.length : '0 found'}</span>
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
        onPointerDown={() => { heldRef.current = held(); }}
        onClick={tapBlock}
      >
        {subtitleText && <div className="picker-letter-subtitle">{subtitleText}</div>}
        <div className="rd-sr-only picker-selection-hint" id="picker-chosen" aria-live="polite">{hasSelection ? selInfo.text : ''}</div>
        {blocks.map((b, i) => (b.head ? <h3 key={'h' + i} data-block-key="" className={'study-heading study-heading-l' + b.head}>{b.readText}</h3> : (
          <p
            key={b.key}
            data-block-key={b.key}
            className={"picker-letter-block" + (selInfo && b.key === selInfo.blockKey && !canHighlight() ? " picker-find-hit" : "")}
          >{b.pieces.map((p, i) => (p.seam ? <br key={i} />
            : p.fn ? <sup key={i} className="picker-fn">{p.text}</sup>
            : <React.Fragment key={i}>{p.text}</React.Fragment>))}</p>
        )))}
      </div>
      <div className="picker-footer"
        onPointerDown={pressFooter}
        onPointerUp={releaseFooter}
        onPointerCancel={releaseFooter}
        onPointerLeave={releaseFooter}
      >
        <button type="button" className="ui-btn is-primary picker-footer-btn" data-autofocus={landed ? '' : undefined}
          aria-describedby={hasSelection ? 'picker-chosen' : undefined}
          onClick={() => confirmLink(captureSelectionSync() || selInfo)}>{hasSelection ? verb + 'these words' : whole}</button>
        {hasSelection ? <button type="button" className="ui-btn is-text picker-footer-whole" onClick={() => confirmLink(null)}>{whole}</button> : null}
      </div>
    </div>
  );
}
