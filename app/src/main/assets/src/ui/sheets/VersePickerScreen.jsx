/* ═══════════════════════════════════════════════════════════════════════
   VersePickerScreen — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { quotesKept } from '../components/VerseLines.jsx';
import { bibleHlKey } from '../../utils/hl-keys.js';
import { chapterName } from '../../utils/chapter-name.js';
import { foldLower } from '../../utils/fold-accents.js';
import { verseBegins } from '../../utils/passage-verses.js';
import { bibleFor, elseWhere, gapSpan, gapsIn, inReadersBible, isTranslationLoaded, readersBible, translationLang } from '../../data/translations.js';

export function VersePickerScreen({ refineRequest, sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, onClose, returnTargetInsteadOfLink }) {
  const target = refineRequest.target;
  const isStudy = target.type === 'study';
  const bodyRef = React.useRef(null);
  // Native-selection capture. Shape:
  //   { verseStart, verseEnd, charStart, charEnd, text }
  //   verseStart/verseEnd: verse numbers spanned
  //   charStart: offset within verseStart's text where the selection begins
  //   charEnd: offset within verseEnd's text where the selection ends
  //   text: the actual selected substring (used for preview + Journal excerpt)
  // It opens on the verse that was asked for ("John 3:16"), below.

  // The name a verse chosen here gets is its book's own: the row it came by may be named by a verse, or by the chapter's heading.
  const book = isStudy ? _matthew() : _allBooks()[target.bookId];
  const chapter = book && book.chapters.find(c => c.num === target.chapter) || null;

  // Flat verses list — handles both Bible (sections[].verses[]) and study (verses[]) shapes. The Bible's are in the
  // reader's own Bible, as their page is: what is found and chosen here is found again there. A row without words is a verse that
  // Bible has not: its page's line stands there, and it is no verse to find or choose.
  const own = readersBible(), code = isStudy || own === 'orig' ? 'nkjv' : bibleFor(own, target.bookId), landed = isTranslationLoaded(code);
  const rows = React.useMemo(() => {
    const all = !chapter ? [] : chapter.verses || (chapter.sections || []).flatMap(s => s.verses);
    if (code === 'nkjv') return all;
    const say = inReadersBible(target.bookId, target.chapter);
    return all.map(v => ({ ...v, text: say(v) }));
  }, [chapter, target, code, landed]);   // eslint-disable-line react-hooks/exhaustive-deps -- landed: say reads the edition itself
  const verses = React.useMemo(() => rows.filter(v => v.text), [rows]);
  const gaps = gapsIn(target.bookId, target.chapter, rows.map(v => v.n), code);

  // Whole verses, first to last. `whole` marks the rows (.is-selected): with no native selection they would show
  // nothing at all. A drag selection replaces selInfo without this flag, so its own highlight is the mark.
  const wholeVerses = React.useCallback((lo, hi) => {
    const span = verses.filter(v => v.n >= lo && v.n <= hi);
    return span.length ? {
      verseStart: span[0].n,
      verseEnd: span[span.length - 1].n,
      charStart: 0,
      charEnd: (span[span.length - 1].text || '').length,
      text: span.map(v => v.text || '').join(' '),
      whole: true
    } : null;
  }, [verses]);
  const [selInfo, setSelInfo] = React.useState(/** @returns {any} */ () => (target.verse ? wholeVerses(target.verse, target.verseEnd || target.verse) : null));
  React.useLayoutEffect(() => {
    const n = Number(target.verse), row = n && bodyRef.current && bodyRef.current.querySelector('[data-verse="' + n + '"], [data-gap~="' + n + '"]');
    const box = row && row.closest('.picker-body');
    if (box) box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight * 0.3;
  }, [target]);

  // Full-screen picker over the still-mounted app — same dialog treatment as
  // the sheets: contain Tab, restore focus on close (Escape already routes
  // through AppShellSheets).
  const trapRef = useFocusTrap(true);

  // Verse filter — long chapters (Psalm 119 is 176 verses) had no way to
  // find a verse by its words; typing narrows the list live, and the tap-a-
  // verse-number path selects from the narrowed list as usual. Clearing
  // restores the full chapter (drag-selection across verses wants context,
  // so the filter is opt-in, never sticky).
  const [verseFilter, setVerseFilter] = React.useState('');
  const filterQ = foldLower(verseFilter.trim());
  const shownVerses = React.useMemo(() => {
    if (!filterQ) return verses;
    return verses.filter(v => foldLower(v.text).includes(filterQ) || String(v.n) === filterQ);
  }, [verses, filterQ]);
  // s29.3: a selection the filter hides is dropped, so the Link button never
  // links verses the reader can no longer see. That is any verse of it, not
  // just its ends: a 3-10 kept while a filter shows 3 and 10 with 4-9 gone
  // would link six verses off the screen (the seam v079 trims on a new drag).
  React.useEffect(() => {
    if (!selInfo) return;
    const shown = new Set(shownVerses.map(v => v.n));
    if (verses.some(v => v.n >= selInfo.verseStart && v.n <= selInfo.verseEnd && !shown.has(v.n))) {
      setSelInfo(null);
      try {
        const sel = window.getSelection();
        sel && sel.removeAllRanges && sel.removeAllRanges();
      } catch (_e) { /* no selection API */ }
    }
  }, [verses, shownVerses, selInfo]);

  // captureSelectionSync — find the verse element(s) the user selected, build
  // a span descriptor with the actual selected text plus verse-level + char-
  // level offsets so downstream consumers (Journal excerpt, link overlay
  // renderer) can position the selection precisely.
  //
  // The verse num lives on the verse element's `data-verse` attribute. We
  // walk DOM Ranges to compute the char offset within the verse's text-only
  // content (which is the verse text excluding the leading "N " number span).
  const captureSelectionSync = React.useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const startN = range.startContainer;
    const endN = range.endContainer;
    const startVerseEl = /** @type {Element} */ (startN.nodeType === 3 ? startN.parentElement : startN).closest('[data-verse]');
    let endVerseEl = /** @type {Element} */ (endN.nodeType === 3 ? endN.parentElement : endN).closest('[data-verse]');
    if (!startVerseEl || !endVerseEl) return null;
    if (!bodyRef.current || !bodyRef.current.contains(startVerseEl) || !bodyRef.current.contains(endVerseEl)) return null;
    const startVerse = parseInt(startVerseEl.getAttribute('data-verse'), 10);
    // Offset within the verse's TEXT node (the `.picker-verse-text` span).
    function offsetWithinVerseText(verseEl, container, offset) {
      const textEl = verseEl.querySelector('.picker-verse-text');
      if (!textEl) return 0;
      const r = document.createRange();
      r.selectNodeContents(textEl);
      try {
        r.setEnd(container, offset);
      } catch (_e) {
        // Selection endpoint sits outside the verse text (e.g. on the
        // verse-number span). Snap to 0 or verse-text length depending on
        // which side this is.
        return 0;
      }
      return r.toString().length;
    }
    let charStart = offsetWithinVerseText(startVerseEl, range.startContainer, range.startOffset);
    let charEnd = offsetWithinVerseText(endVerseEl, range.endContainer, range.endOffset);
    // sweep v6: Chrome's triple-click, and a drag released just past a line
    // end, end the Range at offset 0 of the NEXT <p data-verse>. An end that
    // resolves to character 0 of a later verse takes nothing from it, so the
    // selection really ends at the close of the verse before it. Without this
    // a triple-clicked verse 4 linked as "4-5", partial, keyed ':S-0'. Step
    // back to the previous verse ON SCREEN (the filter can hide verse n-1),
    // whole. Same zero-offset test as SelectionToolbar (annotation-selection-8).
    let endAtVerseClose = false;
    if (charEnd === 0 && endVerseEl !== startVerseEl) {
      let prev = endVerseEl.previousElementSibling;
      while (prev && !prev.hasAttribute('data-verse')) prev = prev.previousElementSibling;
      if (prev) { endVerseEl = prev; endAtVerseClose = true; }
    }
    let endVerse = parseInt(endVerseEl.getAttribute('data-verse'), 10);
    let text = sel.toString();
    // The filter drops non-matching verses from the DOM, so shown verses 3
    // and 10 can sit side by side with 4-9 hidden between them. A drag across
    // that seam is not 3-10: the reader never saw 4-9 (sweep v079). End the
    // selection at the last verse of the unbroken shown run it started in,
    // at that verse's close: the drag took all of it, so like v6's step-back
    // it ends whole, unsnapped.
    if (endVerse > startVerse) {
      const shown = new Set(shownVerses.map(v => v.n));
      let runEnd = startVerse;
      for (const v of verses) {
        if (v.n <= startVerse) continue;
        if (v.n > endVerse || !shown.has(v.n)) break;
        runEnd = v.n;
      }
      const runEndEl = runEnd === endVerse ? null : bodyRef.current.querySelector('[data-verse="' + runEnd + '"]');
      if (runEndEl) {
        // Rebuild the text verse by verse, start verse from the selection's
        // own start, the rest whole, a line apart as a selection reads them.
        const pieces = [];
        for (let el = startVerseEl; el; el = el.nextElementSibling) {
          const r = document.createRange();
          r.selectNodeContents(el);
          if (el === startVerseEl) r.setStart(range.startContainer, range.startOffset);
          pieces.push(r.toString());
          if (el === runEndEl) break;
        }
        text = pieces.join('\n');
        endVerse = runEnd;
        endAtVerseClose = true;
      }
    }
    // Snap to word boundaries within each verse's text so trailing spaces
    // and partial words don't sneak into the excerpt.
    const startVText = (verses.find(v => v.n === startVerse) || {}).text || '';
    const endVText = (verses.find(v => v.n === endVerse) || {}).text || '';
    const snappedStart = snapRangeToWords(startVText, charStart, startVText.length).start;
    // A stepped-back end IS the verse's close: no overshoot to trim, so it
    // keeps the full length (snapping would drop the closing '.' and turn a
    // whole verse into a partial link).
    const snappedEndPos = endAtVerseClose ? endVText.length : snapRangeToWords(endVText, 0, charEnd).end;
    charStart = Math.max(0, Math.min(snappedStart, startVText.length));
    charEnd = Math.max(0, Math.min(snappedEndPos, endVText.length));
    // A selection that began at the very close of a verse and was stepped
    // back into it holds no word at all: no selection, not an empty link.
    if (endAtVerseClose && startVerse === endVerse && charStart >= charEnd) return null;
    return {
      verseStart: startVerse,
      verseEnd: endVerse,
      charStart: charStart,
      charEnd: charEnd,
      text: text
    };
  }, [verses, shownVerses]);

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

  // Same Android reality as the excerpt picker (owner-reported there): the
  // WebView delivers a long-press selection's touchend NON-BUBBLING and
  // selection-HANDLE drags fire no page touch events at all, so the
  // touchend fast path above never runs for a real drag-selection.
  // document 'selectionchange' fires for EVERY selection path; debounced
  // because handle drags fire it continuously.
  React.useEffect(() => {
    let t = null;
    const onSelectionChange = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        t = null;
        const info = captureSelectionSync();
        if (info) setSelInfo(info);
      }, 150);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      if (t) clearTimeout(t);
    };
  }, [captureSelectionSync]);

  const handleVerseTap = React.useCallback((vn) => {
    // Tap a verse number to quick-select the whole verse. Sets a synthetic
    // selInfo and visually selects the verse in the DOM so the user gets a
    // single-tap path that doesn't require drag-selection on mobile.
    // n172: with one whole verse already picked by its number (the anchor), a
    // tap on another number extends the pick to the range between them, either
    // way; a tap once a range is picked starts over on that verse alone. A range
    // that would take in verses the filter hides starts over too (s29.3 would
    // drop it at once). A drag selection is never an anchor.
    if (!verses.some(x => x.n === vn)) return;
    setSelInfo((prev) => {
      const anchored = prev && prev.whole && prev.verseStart === prev.verseEnd;
      if (!anchored) return wholeVerses(vn, vn);
      if (prev.verseStart === vn) return prev;
      const lo = Math.min(prev.verseStart, vn);
      const hi = Math.max(prev.verseStart, vn);
      const shown = new Set(shownVerses.map(x => x.n));
      return verses.some(x => x.n >= lo && x.n <= hi && !shown.has(x.n)) ? wholeVerses(vn, vn) : wholeVerses(lo, hi);
    });
    // Clear any native selection so the visual is purely the .is-selected ring.
    try {
      const sel = window.getSelection();
      sel && sel.removeAllRanges && sel.removeAllRanges();
    } catch (_e) { /* DOM access — element may not exist or API unsupported */ }
  }, [verses, shownVerses, wholeVerses]);

  const confirmLink = React.useCallback(() => {
    const refinedTarget = { ...target };
    delete refinedTarget.verseEnd;   // the range asked for, not the one chosen
    // Fall back to a fresh synchronous capture so a tap-confirm-faster-than-
    // 150ms doesn't lose the excerpt.
    // Whole verses by the words that stand there now: his Bible may have come since they were chosen.
    const info = selInfo && selInfo.whole ? wholeVerses(selInfo.verseStart, selInfo.verseEnd) : selInfo || captureSelectionSync();
    if (!info) { onClose(null); return; }
    const v1 = info.verseStart;
    const v2 = info.verseEnd;
    refinedTarget.verse = v1;
    if (v2 && v2 !== v1) refinedTarget.verseEnd = v2;
    const v1Obj = verses.find(v => v.n === v1) || null;
    const v2Obj = verses.find(v => v.n === v2) || null;
    const v2FullLen = v2Obj ? (v2Obj.text || '').length : 0;
    const isPartialStart = info.charStart > 0;
    const isPartialEnd = info.charEnd < v2FullLen;
    const isPartial = isPartialStart || isPartialEnd;
    if (isPartial) {
      refinedTarget.charStart = info.charStart;
      refinedTarget.charEnd = info.charEnd;
      refinedTarget.partial = true;
    }
    // Storage key. Whole-verse spans keep the existing format (so link
    // overlays still wire up). Partial spans append a ':S-E' suffix where
    // S/E are flat-offset markers across the verse range.
    const verseFrag = v1 + (v2 && v2 !== v1 ? '-' + v2 : '');
    let baseKey;
    if (isStudy) {
      baseKey = 'study:' + target.bookId + '-' + target.chapter + ':' + verseFrag;
    } else {
      baseKey = bibleHlKey(target.bookId, target.chapter, v1) + (v2 && v2 !== v1 ? '-' + v2 : '');
    }
    refinedTarget.key = isPartial ? baseKey + ':' + info.charStart + '-' + info.charEnd : baseKey;
    refinedTarget.label = chapterName(book.title, target.chapter + ':' + verseFrag);
    refinedTarget.text = info.text;
    refinedTarget.preview = info.text || (v1Obj && v1Obj.text) || '';

    // Two call patterns:
    //   • Link mode (default): persist + signal LinkPicker.
    //   • Journal/return mode: hand the refined target back to the caller
    //     via onClose so the Journal can create a verse-block from it.
    if (returnTargetInsteadOfLink) {
      refinedTarget.begins = verseBegins(info.text, verses.filter(v => v.n >= v1));
      onClose(refinedTarget);
      return;
    }
    const sourceEndpoint = buildSourceEndpoint(sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText);
    const newLink = persistLink(sourceEndpoint, refinedTarget);
    onClose(newLink || null);
  }, [selInfo, wholeVerses, captureSelectionSync, target, book, isStudy, verses, sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, onClose, returnTargetInsteadOfLink]);

  if (!chapter) {
    return (
      <div className="picker-screen" ref={trapRef}>
        <div className="picker-header">
          <button className="picker-back" onClick={() => onClose(null)} aria-label="Back">←</button>
          <span className="picker-title">Choose a verse</span>
        </div>
        <div className="picker-empty">This chapter isn’t here.</div>
      </div>
    );
  }

  const titleText = chapterName(book.title, target.chapter);
  const hasSelection = !!selInfo;
  const previewText = selInfo ? (selInfo.text || '') : '';
  // Step-context breadcrumb — tells the user WHERE they are in the flow and,
  // in link mode, WHAT they are linking from. (Journal-insert mode has no
  // source passage.)
  const contextLine = returnTargetInsteadOfLink
    ? 'Choose verses to add'
    : (sourceLabel ? 'Linking from ' + sourceLabel + '. Tap a verse number, or select words.' : 'Choose verses to link');
  // Footer primary — a scripture link always targets a specific verse/passage,
  // so it stays disabled until the user selects one (removes the old silent
  // dead-end where an empty header ✓ just cancelled).
  // r-link2 (the UI pass, mock v2 readers): the button names the verse it links to.
  const vs = selInfo && selInfo.verseStart;
  const selRef = vs ? titleText + ':' + vs + (selInfo.verseEnd && selInfo.verseEnd !== vs ? '-' + selInfo.verseEnd : '') : '';
  const primaryLabel = hasSelection
    ? (returnTargetInsteadOfLink ? (selRef ? 'Insert ' + selRef : 'Add these verses') : (selRef ? 'Link to ' + selRef : 'Link these verses'))
    : 'Tap a verse first';

  return (
    <div className="picker-screen" ref={trapRef} role="dialog" aria-modal="true" aria-label="Select scripture text">
      <div className="picker-header rd-vpick-bar">
        <button type="button" className="bar-action picker-back" onClick={() => onClose(null)} aria-label="Back"><UiIcon name="back" /></button>
        <span className="bar-title picker-title">{titleText}</span>
        <button type="button" className="bar-text-action rd-vpick-cancel" onClick={() => onClose(null)}>Cancel</button>
      </div>
      <div className="picker-breadcrumb">{contextLine}</div>
      <div
        className="picker-body picker-body-letter"
        onTouchEnd={captureSelection}
        onMouseUp={captureSelection}
      >
        <div className="ui-field rd-field picker-find">
          <UiIcon name="search" size="sm" />
          <input
            className="picker-find-input"
            type="search"
            placeholder="Find a verse by its words"
            value={verseFilter}
            onChange={e => setVerseFilter(e.target.value)}
            aria-label="Find a verse by its words"
          />
          {verseFilter && <button type="button" className="rd-field-clear" aria-label="Clear the search"
            onClick={e => { setVerseFilter(''); /** @type {any} */ (e.currentTarget.previousElementSibling).focus(); }}><UiIcon name="x" size="sm" /></button>}
          {filterQ && (
            <span className="picker-find-count" role="status" aria-live="polite">{shownVerses.length} of {verses.length}</span>
          )}
        </div>
        {/* The chosen words show in the text itself (washed gold); the line under the bar says how to choose. */}
        <div className="rd-sr-only picker-selection-hint" aria-live="polite">{hasSelection ? previewText : ''}</div>
        <div ref={bodyRef} className="picker-verses">
          {filterQ && shownVerses.length === 0 && (
            <div className="picker-find-none">No verse in this chapter contains “{verseFilter.trim()}”.</div>
          )}
          {!isStudy && elseWhere(own, target.bookId) && <p className="picker-gap is-gap">{elseWhere(own, target.bookId)}</p>}
          {(filterQ ? shownVerses : rows).map(v => {
            const gap = gaps[v.n];
            if (gap) return gap.from < v.n ? null : <p key={v.n} className="picker-gap is-gap" data-gap={rows.filter(r => gaps[r.n] === gap).map(r => r.n).join(' ')}>{gapSpan(gap) + ' ' + gap.words}</p>;
            const chosen = !!(selInfo && selInfo.whole && v.n >= selInfo.verseStart && v.n <= selInfo.verseEnd);
            return (
            <p
              key={v.n}
              className={"picker-verse-selectable" + (chosen ? " is-selected" : "")}
              data-verse={v.n}
            >
              <span
                className="picker-verse-num"
                role="button"
                tabIndex={0}
                aria-label={chosen ? "Verse " + v.n + ", selected" : "Select verse " + v.n}
                onClick={function(e) { e.stopPropagation(); handleVerseTap(v.n); }}
                onKeyDown={function(e) {
                  if (e.key !== 'Enter' && e.key !== ' ') return;
                  e.preventDefault(); e.stopPropagation(); handleVerseTap(v.n);
                }}
              >{v.n + " "}</span>
              <span className="picker-verse-text" lang={landed ? translationLang(code) : undefined}>{quotesKept(v.text)}</span>
            </p>
            );
          })}
        </div>
      </div>
      <div className="picker-footer">
        {/* Opened on the verse he asked for, it is ready to add: a voice and a keyboard begin here, not at Back with the chapter to cross. */}
        <button
          type="button"
          data-autofocus={target.verse && hasSelection ? '' : undefined}
          className={"ui-btn is-primary is-wide picker-footer-btn" + (hasSelection ? "" : " is-disabled")}
          onClick={hasSelection ? confirmLink : undefined}
          disabled={!hasSelection}
        >{hasSelection && <UiIcon name="link" size="sm" />}{primaryLabel}</button>
      </div>
    </div>
  );
}
