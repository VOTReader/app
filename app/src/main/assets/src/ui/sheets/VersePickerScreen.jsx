import { UiIcon } from '../components/UiIcon.jsx';
import { BarTitle } from '../components/RootNav.jsx';
import { quotesKept } from '../components/VerseLines.jsx';
import { bibleHlKey } from '../../utils/hl-keys.js';
import { chapterName } from '../../utils/chapter-name.js';
import { foldLower } from '../../utils/fold-accents.js';
import { verseBegins } from '../../utils/passage-verses.js';
import { bibleFor, elseWhere, gapSpan, gapsIn, inReadersBible, isTranslationLoaded, readersBible, translationLang } from '../../data/translations.js';
import { markLanding, clearLanding } from '../../utils/landing-mark.js';
import { rangeIn } from '../components/ReadAlongHighlight.jsx';
import { useChosenByHand } from './chosen-by-hand.js';
import { chosenWords } from './selection-word.js';

export function VersePickerScreen({ refineRequest, sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, onClose, returnTargetInsteadOfLink }) {
  const target = refineRequest.target;
  const isStudy = target.type === 'study';
  const bodyRef = React.useRef(null);
  // What is chosen: { verseStart, verseEnd, charStart, charEnd, text }. charStart counts in verseStart's text, charEnd
  // in verseEnd's. It opens on the verse that was asked for.

  // The name a verse chosen here gets is its book's own: the row it came by may be named by a verse, or by the chapter's heading.
  const book = isStudy ? _matthew() : _allBooks()[target.bookId];
  const chapter = book && book.chapters.find(c => c.num === target.chapter) || null;

  // The chapter's verses in the reader's own Bible, as his page has them: what is chosen here is found again there. A
  // row without words is a verse that Bible lacks, and can't be chosen.
  const own = readersBible(), code = isStudy || own === 'orig' ? 'nkjv' : bibleFor(own, target.bookId), landed = isTranslationLoaded(code);
  const rows = React.useMemo(() => {
    const all = !chapter ? [] : chapter.verses || (chapter.sections || []).flatMap(s => s.verses);
    if (code === 'nkjv') return all;
    const say = inReadersBible(target.bookId, target.chapter);
    return all.map(v => ({ ...v, text: say(v) }));
  }, [chapter, target, code, landed]);   // eslint-disable-line react-hooks/exhaustive-deps -- landed: say reads the edition itself
  const verses = React.useMemo(() => rows.filter(v => v.text), [rows]);
  const gaps = gapsIn(target.bookId, target.chapter, rows.map(v => v.n), code);

  // Whole verses, first to last. `whole` marks the rows; a drag marks its words instead.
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

  // a full-screen picker over the app: Tab stays in, the focus goes back on closing
  const trapRef = useFocusTrap(true);

  // Finds a verse by its words (Psalm 119 has 176); cleared, the whole chapter is back.
  const [verseFilter, setVerseFilter] = React.useState('');
  const filterQ = foldLower(verseFilter.trim());
  const shownVerses = React.useMemo(() => {
    if (!filterQ) return verses;
    return verses.filter(v => foldLower(v.text).includes(filterQ) || String(v.n) === filterQ);
  }, [verses, filterQ]);
  // A choice the filter hides, any verse of it, is dropped: the button never links what he can't see.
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

  // The verses selected (`data-verse`), and where in the words the selection begins and ends, the number at a verse's
  // head not counted.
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
        // outside the verse's text (on its number): its beginning or its end, by the side
        return 0;
      }
      return r.toString().length;
    }
    let charStart = offsetWithinVerseText(startVerseEl, range.startContainer, range.startOffset);
    let charEnd = offsetWithinVerseText(endVerseEl, range.endContainer, range.endOffset);
    // Chrome's triple click, and a drag let go just past a line's end, end at character 0 of the NEXT verse. Nothing of
    // that one is chosen, so it ends at the close of the verse before it on the screen. (SelectionToolbar has the same
    // test.)
    let endAtVerseClose = false;
    if (charEnd === 0 && endVerseEl !== startVerseEl) {
      let prev = endVerseEl.previousElementSibling;
      while (prev && !prev.hasAttribute('data-verse')) prev = prev.previousElementSibling;
      if (prev) { endVerseEl = prev; endAtVerseClose = true; }
    }
    let endVerse = parseInt(endVerseEl.getAttribute('data-verse'), 10);
    // With the filter on, verses 3 and 10 can stand side by side: the choice ends where the unbroken run it began in
    // ends.
    if (endVerse > startVerse) {
      const shown = new Set(shownVerses.map(v => v.n));
      let runEnd = startVerse;
      for (const v of verses) {
        if (v.n <= startVerse) continue;
        if (v.n > endVerse || !shown.has(v.n)) break;
        runEnd = v.n;
      }
      if (runEnd !== endVerse) { endVerse = runEnd; endAtVerseClose = true; }
    }
    // Whole words, and with a sentence its close, as on the page itself (selection-word.js). A stepped-back end is the
    // verse's close.
    const said = (/** @type {number} */ n) => (verses.find(v => v.n === n) || {}).text || '';
    const one = startVerse === endVerse, first = said(startVerse), last = said(endVerse);
    charEnd = endAtVerseClose ? last.length : chosenWords(endVerseEl.querySelector('.picker-verse-text'), last, one ? charStart : 0, charEnd).end;
    charStart = chosenWords(startVerseEl.querySelector('.picker-verse-text'), first, charStart, one ? charEnd : first.length).start;
    // No word at all (a comma, the very close of a verse): no selection, not an empty link.
    if (one && charStart >= charEnd) return null;
    const text = verses.filter(v => v.n >= startVerse && v.n <= endVerse)
      .map(v => (v.text || '').slice(v.n === startVerse ? charStart : 0, v.n === endVerse ? charEnd : undefined)).join('\n');
    return {
      verseStart: startVerse,
      verseEnd: endVerse,
      charStart: charStart,
      charEnd: charEnd,
      text: text,
      byHand: true
    };
  }, [verses, shownVerses]);

  const hand = useChosenByHand(bodyRef, captureSelectionSync, setSelInfo);
  // Words of his own are marked too, not whole verses alone: the selection that chose them can go before the link is made.
  React.useEffect(() => {
    if (!selInfo || selInfo.whole) return undefined;
    markLanding(...shownVerses.filter(v => v.n >= selInfo.verseStart && v.n <= selInfo.verseEnd).map(v => rangeIn(
      bodyRef.current.querySelector('[data-verse="' + v.n + '"] .picker-verse-text'),
      v.n === selInfo.verseStart ? selInfo.charStart : 0, v.n === selInfo.verseEnd ? selInfo.charEnd : (v.text || '').length)));
    return () => clearLanding();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a filter that hides one of them drops the choice, above
  }, [selInfo]);

  const handleVerseTap = React.useCallback((vn) => {
    // A tap chooses the verse; with one chosen by a tap, a tap on another takes all from one to the other; once a range
    // stands, or if it would take in hidden verses, it starts anew. A drag is no start for a range.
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

  /** A tap anywhere on a verse is one on its number; not the tap that ends a selection. @param {any} e */
  const tapVerse = (e) => {
    const row = e.target.closest('[data-verse]');
    if (row && !hand.selecting()) handleVerseTap(Number(row.dataset.verse));
  };

  const confirmLink = React.useCallback(() => {
    const refinedTarget = { ...target };
    delete refinedTarget.verseEnd;   // the range asked for, not the one chosen
    // Read again, for a quick tap on the button. Whole verses by the words that stand there now: his Bible may have
    // come since.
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
    // Whole verses keep the old key; a part adds ':S-E', offsets across the verses, by which the page places the link.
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

    // The journal gets the target back (onClose); link mode saves it.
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
  // Where he is in the steps, and what he links from.
  const contextLine = returnTargetInsteadOfLink
    ? 'Choose verses to add'
    : (sourceLabel ? 'Linking from ' + sourceLabel + '. Tap a verse, or select words.' : 'Choose verses to link');
  // Names the verse it links; off until one is chosen.
  const vs = selInfo && selInfo.verseStart;
  const selRef = vs ? titleText + ':' + vs + (selInfo.verseEnd && selInfo.verseEnd !== vs ? '-' + selInfo.verseEnd : '') : '';
  const primaryLabel = hasSelection
    ? (returnTargetInsteadOfLink ? (selRef ? 'Insert ' + selRef : 'Add these verses') : (selRef ? 'Link to ' + selRef : 'Link these verses'))
    : 'Tap a verse first';

  return (
    <div className="picker-screen" ref={trapRef} role="dialog" aria-modal="true" aria-label="Select scripture text">
      <div className="picker-header rd-vpick-bar">
        <button type="button" className="bar-action picker-back" onClick={() => onClose(null)} aria-label="Back"><UiIcon name="back" /></button>
        <BarTitle as="span" className="picker-title" name={titleText} />
        <button type="button" className="bar-text-action rd-vpick-cancel" onClick={() => onClose(null)}>Cancel</button>
      </div>
      <div className="picker-breadcrumb">{contextLine}</div>
      <div
        className="picker-body picker-body-letter"
        {...hand.page}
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
        <div ref={bodyRef} className="picker-verses" onClick={tapVerse}>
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
      <div className="picker-footer" {...hand.foot}>
        {/* Opened on the verse he asked for, it is ready to add: a keyboard begins here. */}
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
