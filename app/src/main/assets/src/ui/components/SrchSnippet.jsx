/* ═══════════════════════════════════════════════════════════════════════
   SrchSnippet — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * The first line a result's snippet box shows (search200 UX D5): whole lines only, the
 * line holding the first mark in the middle row where the text allows (the second of two,
 * so a verse whose second line says the words is read from its start), a mark wrapped
 * over two lines shown whole (its start always in view), and never past the last lines
 * that fill the box. Pure.
 * @param {{ startMid: number, endMid: number, lineHeight: number, height: number, rows: number }} m
 *   startMid / endMid: the middle of the mark's first and last line fragments, from the
 *   text's top (px); height: the whole text's height (px); rows: the lines the box shows
 * @returns {number} a line index; 0 when the text fits or the measure is unusable
 */
export function firstLineShown({ startMid, endMid, lineHeight, height, rows }) {
  if (!(lineHeight > 0) || !(height > 0) || !(rows >= 1)) return 0;
  const last = Math.round(height / lineHeight) - rows;
  if (!(last > 0)) return 0;
  const start = Math.floor(startMid / lineHeight);
  const end = Math.max(start, Math.floor(endMid / lineHeight));
  let first = start - Math.floor(rows / 2);
  if (end > first + rows - 1) first = Math.min(start, end - rows + 1);
  return Math.min(last, Math.max(0, first));
}

/**
 * Which mark the box leads with (search walk item 6): the one holding the most typed words, so a phrase typed whole
 * leads over a lone word of it said earlier ("mark of the beast" on Revelation 19:20 showed only "Then the beast was
 * captured"); a typed word over a related one; the first of equals. -1 with no marks. Pure.
 * @param {Array<{words: number, rel: boolean}>} marks @returns {number}
 */
export function leadMark(marks) {
  let best = -1;
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i];
    const b = marks[best];
    if (!b || (b.rel && !m.rel) || (b.rel === m.rel && m.words > b.words)) best = i;
  }
  return best;
}

/**
 * The words a snippet quotes: the window round the terms, or the one opening at `start`.
 * Shared with SrchCard's cardPassage, which Best Matches compares to fold a reprint (B10 2).
 * @param {any} sm window.VotSearchMini @param {string} text @param {string[]} terms
 * @param {number | undefined} start @param {number} maxLen
 * @param {{ start: number, span: number } | null} [around]  where a card found by its words opens (snippet.js landingSpot)
 */
export function snippetText(sm, text, terms, start, maxLen, around) {
  return typeof start !== 'number' ? (around && typeof sm.snippetAround === 'function' ? sm.snippetAround(text, around, maxLen) : sm.snippet(text, terms || [], maxLen)) :
    typeof sm.snippetAt === 'function' ? sm.snippetAt(text, start, maxLen) :
    sm.snippet(text.slice(start), terms || [], maxLen);
}

/**
 * A text's highlight spans as marks (search200 ideas D): the words typed get the full mark, what search
 * matched for them (a word form, a synonym, one of His names: the span's `rel`) a dotted underline and no
 * wash (app.css .search-related). The snippet, a card's title and its "more places" list all mark this way.
 * @param {Array<{text:string, hit:boolean, rel?:boolean}>} spans
 */
export function markSpans(spans) {
  return spans.map((s, i) =>
    s.hit ? (
      <mark key={i} className={s.rel ? 'search-related' : 'search-highlight'}>{s.text}</mark>
    ) : (
      <React.Fragment key={i}>{s.text}</React.Fragment>
    )
  );
}

/** A text with the places it is marked at, as highlightSpans gives them. @param {string} text @param {Array<[number, number]>} marks */
const spansAt = (text, marks) => {
  let i = 0;
  const out = marks.flatMap(([a, b]) => { const before = text.slice(i, a); i = b; return [{ text: before, hit: false }, { text: text.slice(a, b), hit: true }]; });
  return out.concat({ text: text.slice(i), hit: false }).filter((s) => s.text);
};

/** `marks`: where the typed words stand, for a line found in another tongue's Bible (search/other-tongues.js): the verse is shown whole.
 *  `start` (a placed hit's placeStart): the snippet opens there, where the tap lands (sweep W33).
 *  `typed`: the words the reader typed, apart from the engine's forms in `terms` (search200 B7).
 *  `around`: the place a card found by its words opens at (landingSpot): the quote is centred on it (2026-12-23). */
export function SrchSnippet({ text, terms, start = undefined, typed = undefined, around = null, marks = undefined }) {
  const ref = React.useRef(null);

  /* THE FIRST MARK IN VIEW, IN WHOLE LINES (search200 UX D5). The box scrolled to put
     the mark's middle at its own middle, and a mark wrapped over two lines has its middle
     on the line between them: the box stopped half a line in and cut its top and bottom
     lines through the letters ("the false prophet", Revelation 20:10 at Text Size 140%).
     The text moves up by whole lines (firstLineShown) in a box exactly three lines tall
     (app.css .srch-snippet-scroll), as the text's own margin in em, so it holds at any
     Text Size and on any pixel grid. On EVERY render, not only the first: Book order
     re-sorts a group in place and React moves the card's element (review of 74a9c334). */
  React.useLayoutEffect(() => {
    const box = ref.current;
    const lines = box && /** @type {HTMLElement|null} */ (box.firstElementChild);
    if (!lines) return;
    if (box.scrollTop) box.scrollTop = 0;
    const marks = [...lines.querySelectorAll('mark')];
    const mark = marks[leadMark(marks.map((m) => ({
      words: String(m.textContent || '').trim().split(/\s+/).length,
      rel: m.classList.contains('search-related'),
    })))];
    const frags = mark ? mark.getClientRects() : null;
    let shift = '';
    if (frags && frags.length) {
      const cs = getComputedStyle(lines);
      const lh = parseFloat(cs.lineHeight);
      const fs = parseFloat(cs.fontSize);
      const at = lines.getBoundingClientRect();
      const first = frags[0];
      const last = frags[frags.length - 1];
      const line = firstLineShown({
        startMid: (first.top + first.bottom) / 2 - at.top,
        endMid: (last.top + last.bottom) / 2 - at.top,
        lineHeight: lh,
        height: at.height,
        rows: Math.round(box.getBoundingClientRect().height / lh),
      });
      if (line > 0 && fs > 0) shift = '-' + Number((line * lh / fs).toFixed(4)) + 'em';
    }
    if (lines.style.marginTop !== shift) lines.style.marginTop = shift;
  });

  if (!text) return null;
  const spans = marks ? spansAt(text, marks) : window.VotSearchMini.highlightSpans(snippetText(window.VotSearchMini, text, terms, start, 180, around), terms || [], typed);
  return (
    <div ref={ref} className="srch-snippet-scroll">
      <div className="srch-snippet-lines">{markSpans(spans)}</div>
    </div>
  );
}
