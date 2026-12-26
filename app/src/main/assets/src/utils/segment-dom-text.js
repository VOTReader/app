/* ════════════════════════════════════════════════════════════════════════
   segment-dom-text — THE text domain of a rendered segment run.
   Cluster D (bundle-d) + imported by tools/extract-audio-fragments.mjs.
   ═══════════════════════════════════════════════════════════════════════

   Read-along paints by CHARACTER OFFSET into a block's DOM textContent
   (ReadAlongHighlight's `rangeIn` walks text nodes), while the alignment
   offsets are computed offline from the raw corpus. Those two domains MUST
   be identical, and for months they were not: `Segments` injects a space
   between adjacent segments (the collision guard below) and the extractor
   joined them with '', so every segment boundary shifted the DOM one
   character further from the timing data. 623 of 1,041 Format A blocks
   diverged, up to 13 characters — the highlight visibly lagged into the
   previous clause and resnapped at each new block (owner report 2026-08-12).

   The fix is structural: BOTH sides call in here. `Segments.jsx` renders
   `segmentRenderText`, the extractor measures `segmentsDomText`, and
   segment-dom-text.test.js pins the pair against a real jsdom render, so a
   future renderer change cannot silently re-open the gap. The link excerpt
   picker is a third caller: it draws segmentsDomPieces, so the offsets an
   excerpt stores are the ones dom-links.js paints its icon at. */

/** Segments whose DOM text is not their `v` (see Segments.jsx). */
const RENDERS_NOTHING = 'stanza-break';

/** The previous segment ends on an OPENING quote or bracket: the word after it
 *  belongs to it (`turn from it: "` + `I will set` must not read `" I will`).
 *  A straight quote opens when a space, bracket or dash stands before it. An em
 *  dash is set tight against the next word, as the letters and the NKJV set it
 *  (`who I really am—` + `the Trumpet Call`; site-sync 2026-12-22), and so is a star that begins a word, a `>>`
 *  and an ellipsis that begins a line, as the studies set them (`(*` + `Hades`; 2026-12-25). */
const OPENS = /(?:[([{“‘—]|(?:^|[\s([{—–-])["'*]|>>|\n\.\.\.)$/;
/** This segment starts with a CLOSING quote: a curly one, or a straight one
 *  followed by a space, punctuation or the end (`your Seed,` + `" who is`). */
const CLOSES = /^(?:[”’]|")(?=$|[\s.,;:!?)\]}—–-])/;

/**
 * The collision guard, verbatim from Segments.jsx: inject a leading space
 * when the previous segment ended non-whitespace and this one opens with a
 * word char / bracket / quote. Deliberately NOT applied before trailing
 * punctuation that the fetch script split into its own segment, after an
 * opening quote, or before a closing one: 182 quote marks in the Bible
 * Studies stood a space away from their words (sweep-2 v14-corpus-01).
 * @param {Array<any>} segments
 * @param {number} i
 * @returns {string}
 */
export function segmentRenderText(segments, i) {
  const seg = segments[i];
  if (!seg) return '';
  const prevV = i > 0 ? (segments[i - 1] && segments[i - 1].v) || '' : '';
  return seg.v && /^[\w([{"“‘]/.test(seg.v) && /\S$/.test(prevV)
      && !OPENS.test(prevV) && !CLOSES.test(seg.v)
    ? ' ' + seg.v
    : seg.v || '';
}

/**
 * The rendered text of a run of segments, one piece per segment, for a surface
 * that draws the run itself (the excerpt picker). A footnote marker is its own
 * piece (`fn: true`), and a stanza break is a `seam`: the <div> Segments draws
 * for it adds no character but ends the line.
 *
 * Mirrors Segments.jsx's branches: `fn` prints its number, `letter-link`
 * prints its LABEL (not `v`), `stanza-break` prints nothing, and every text
 * flavour goes through the collision guard and then renderTextWithScripRefs,
 * which unwraps `{{ref:Book 1:1}}` to the bare reference.
 * @param {Array<any>} segments
 * @returns {Array<{text: string, fn?: boolean, seam?: boolean}>}
 */
export function segmentsDomPieces(segments) {
  const out = [];
  if (!segments) return out;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (!seg) continue;
    if (seg.t === RENDERS_NOTHING) { out.push({ text: '', seam: true }); continue; }
    if (seg.t === 'fn') { out.push({ text: String(seg.v == null ? '' : seg.v), fn: true }); continue; }
    if (seg.t === 'letter-link') { out.push({ text: String(seg.label == null ? '' : seg.label) }); continue; }
    out.push({ text: String(segmentRenderText(segments, i)).replace(/\{\{ref:([^}]+)\}\}/g, (_m, ref) => ref.trim()) });
  }
  return out;
}

/**
 * The exact `textContent` a rendered run of segments produces — the domain
 * every read-along character offset lives in. It is segmentsDomPieces joined,
 * so a surface drawing the pieces measures the same offsets.
 * @param {Array<any>} segments
 * @returns {string}
 */
export function segmentsDomText(segments) {
  return segmentsDomPieces(segments).map((p) => p.text).join('');
}

/**
 * The text a READER reads in a run of segments: the rendered text above
 * WITHOUT the footnote markers, which are superscript numbers, not words.
 *
 * This is the search index's text domain (search/index-builder.js): it is what
 * a result's snippet shows, and LetterView lands a search excerpt on it, so
 * both call in here. When the index pushed every segment's `v` instead, a
 * footnote's number sat in the body text ("…know them. 2 And was I…") and a
 * letter-link's label was missing. Dropping a footnote cannot glue its
 * neighbours: the collision guard runs over the run without it. A line break
 * and a stanza break read as a space: this text is one line.
 * @param {Array<any>} segments
 * @returns {string}
 */
export function segmentsReadText(segments) {
  return segmentsLaidText(segments).replace(/ ?\n+/g, ' ');
}

/**
 * The same words as they are laid out: a paragraph's own line breaks kept
 * ("\n", two for an empty line), for a surface that draws them (a note card's
 * passage).
 * @param {Array<any>} segments
 * @returns {string}
 */
export function segmentsLaidText(segments) {
  if (!segments || !segments.length) return '';
  const run = segments.filter((seg) => seg && seg.t !== 'fn');
  let out = '';
  for (let i = 0; i < run.length; i++) {
    const seg = run[i];
    if (seg.t === RENDERS_NOTHING) { out += out.endsWith('\n') ? '\n' : ' '; continue; }
    if (seg.t === 'letter-link') { out += String(seg.label == null ? '' : seg.label); continue; }
    out += String(segmentRenderText(run, i))
      .replace(/\{\{ref:([^}]+)\}\}/g, (_m, ref) => ref.trim());
  }
  return out;
}

/**
 * A letter block's reading text: its prose segments, its poetry lines (one run
 * per line, joined by a space), or a closing line's text ("Says The Lord, The One
 * who sees, The One who knows."), which LetterView renders verbatim. A closing
 * read as '' until 2026-09-27, so the 189 closings in the corpus were on screen
 * and unsearchable (the letters' own sign-offs, 32 distinct lines). Any other
 * block (a heading, an image) reads as ''.
 * @param {any} block
 * @returns {string}
 */
export function blockReadText(block) {
  if (!block) return '';
  if (block.segments) return segmentsReadText(block.segments);
  if (block.lines) return block.lines.map((ln) => (Array.isArray(ln) ? segmentsReadText(ln) : '')).join(' ');
  if (block.type === 'closing' && typeof block.text === 'string') return block.text.replace(/ ?\n+/g, ' ');
  return '';
}
