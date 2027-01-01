/* The words of a letter a link goes to. From a search it opens at the passage found, its sentence chosen
   (refineRequest.place, LinkPicker.jsx pick). What is chosen is this screen's own state (selInfo), never a native
   selection made for him:
   that would take the
   caret out of Find. */

import { UiIcon } from '../components/UiIcon.jsx';
import { BarTitle } from '../components/RootNav.jsx';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { excerptBlocks, formatBFootnotesMode, piecesQuote } from '../../utils/excerpt-pieces.js';
import { landingOf, placesOf, readPlaces, sentenceMeant, sentencesOf } from '../../utils/excerpt-choice.js';
import { markLanding, clearLanding } from '../../utils/landing-mark.js';
import { rangeIn } from '../components/ReadAlongHighlight.jsx';
import { chosenWords } from './selection-word.js';
import { useChosenByHand } from './chosen-by-hand.js';
import { canHighlight } from '../../utils/css-highlight.js';

/** @typedef {import('../../utils/excerpt-choice.js').Place} Place */

export function LetterExcerptPickerScreen({ refineRequest, sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, onClose, returnTargetInsteadOfLink }) {
  const target = refineRequest.target;
  const item = refineRequest.item;
  const bodyRef = React.useRef(null);
  const [selInfo, setSelInfo] = React.useState(/** @type {any} */ (null)); // { blockKey, start, end, text, byHand (a native selection), his (he chose it) }

  // By the target's own key, which says the kind and, for an Introduction, the book: a bare id can name two entries.
  const entry = React.useMemo(() => {
    const [kind, id] = target.key.split(':');
    return findEntryContext(id, kind)?.entry || null;
  }, [target.key]);

  // Each block drawn in the READER's text (utils/excerpt-pieces.js), so the offsets measured here are those
  // dom-links.js counts on the page.
  // `key` is the data-index their hlKey ends in; a Format B entry draws its references as its own page does.
  const collectionLabel = target.collection || item.collection;
  const blocks = React.useMemo(() => {
    const col = typeof COLLECTIONS !== 'undefined' && collectionLabel
      ? COLLECTIONS.find((c) => c.label === collectionLabel) : null;
    return excerptBlocks(entry, formatBFootnotesMode(col && col.volKey));
  }, [entry, collectionLabel]);
  // Each block as it is read, for what search and Find come to
  const reads = React.useMemo(() => blocks.map((b) => readPlaces(b.pieces)), [blocks]);

  // a full-screen picker over the app: Tab stays in, the focus goes back on closing
  const trapRef = useFocusTrap(true);

  /** What a range of the letter is as a link's words, whoever made it. @param {Range} range */
  const infoOf = React.useCallback((range) => {
    const body = bodyRef.current, node = range.startContainer;
    let from = range, blockEl = /** @type {HTMLElement | null} */ ((node.nodeType === 3 ? /** @type {any} */ (node.parentElement) : /** @type {Element} */ (node)).closest('[data-block-key]'));
    if (!blockEl || !body || !body.contains(blockEl)) return null;
    if (!blockEl.dataset.blockKey) {   // begun in a heading, which no link can stand on: its words begin under it
      blockEl = [...body.querySelectorAll('[data-block-key]:not([data-block-key=""])')].find((el) => range.comparePoint(el, 0) === 0) || null;
      if (!blockEl) return null;
      from = range.cloneRange();
      from.setStart(blockEl, 0);
      if (!from.toString().trim()) return null;   // a heading taken whole ends where the words under it begin
    }
    const blockKey = blockEl.dataset.blockKey;
    // The block's textContent is the reader's (see `blocks`), so these offsets
    // are the ones the link will be painted at.
    const fullText = blockEl.textContent;
    const preRange = document.createRange();
    preRange.selectNodeContents(blockEl);
    preRange.setEnd(from.startContainer, from.startOffset);
    const rawStart = preRange.toString().length;
    // Whole words, and never across a poetry line or a soft break: the snap
    // the reader's own selection toolbar applies.
    const { start, end } = chosenWords(blockEl, fullText, rawStart, rawStart + from.toString().length);
    const block = blocks.find((b) => b.key === blockKey);
    const text = block ? piecesQuote(block.pieces, start, end) : fullText.slice(start, end);
    if (end <= start || !text.trim()) return null;
    return { blockKey, start, end, text };
  }, [blocks]);
  // Asked again as the link is made, too: a fast reader's tap comes before the choice does (chosen-by-hand.js waits for it).
  const captureSelectionSync = React.useCallback(() => {
    const sel = window.getSelection();
    const info = !sel || sel.isCollapsed || sel.rangeCount === 0 ? null : infoOf(sel.getRangeAt(0));
    return info && { ...info, byHand: true, his: true };
  }, [infoOf]);
  const hand = useChosenByHand(bodyRef, captureSelectionSync, setSelInfo);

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

  // Find in the letter: typing counts the places, ‹ › go through them, each brought above the middle, its words marked
  // and its sentence chosen. Words he chose himself stay until he steps. Nothing is hidden.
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
  // The words found, and round them the words chosen (the whole paragraph where the browser can't mark words: Safari
  // before 17.2).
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
  const tapBlock = (/** @type {any} */ e) => {
    const el = e.target.closest('[data-block-key]');
    if (!el || hand.selecting() || (selInfo && selInfo.blockKey === el.dataset.blockKey)) return;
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
  // The noun for "the whole …".
  const entryNoun = target.type === 'study-letter' ? 'chapter' : target.volKey === 'answers' ? 'topic'
    : target.type === 'letter' || target.type === 'holy-days' ? 'letter' : 'entry';
  // The help stands here: above the text it would change with the chosen words and move the text under his finger.
  const contextLine = (!returnTargetInsteadOfLink && sourceLabel ? 'Linking from ' + sourceLabel + '. ' : '')
    + 'Choose words in one paragraph, or '
    + (returnTargetInsteadOfLink ? 'add' : 'link') + ' the whole ' + entryNoun + '.';
  // The words chosen, and beside them the whole letter; with nothing chosen that is the one button.
  const verb = returnTargetInsteadOfLink ? 'Add ' : 'Link ', whole = verb + 'the whole ' + entryNoun;

  return (
    <div className="picker-screen" ref={trapRef} role="dialog" aria-modal="true" aria-label="Select letter text">
      {/* r-link2's letter twin (the UI pass): the letter in the bar with Cancel, as the verse picker has the chapter. */}
      <div className="picker-header rd-vpick-bar">
        <button type="button" className="bar-action picker-back" onClick={() => onClose(null)} aria-label="Back"><UiIcon name="back" /></button>
        <BarTitle as="span" className="picker-title" name={titleText} />
        <button type="button" className="bar-text-action rd-vpick-cancel" onClick={() => onClose(null)}>Cancel</button>
      </div>
      <div className="picker-breadcrumb">{contextLine}</div>
      {/* Outside the part that scrolls, or ‹ › would carry it away. */}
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
        {...hand.page}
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
      <div className="picker-footer" {...hand.foot}>
        <button type="button" className="ui-btn is-primary picker-footer-btn" data-autofocus={landed ? '' : undefined}
          aria-describedby={hasSelection ? 'picker-chosen' : undefined}
          onClick={() => confirmLink(captureSelectionSync() || selInfo)}>{hasSelection ? verb + 'these words' : whole}</button>
        {hasSelection ? <button type="button" className="ui-btn is-text picker-footer-whole" onClick={() => confirmLink(null)}>{whole}</button> : null}
      </div>
    </div>
  );
}
