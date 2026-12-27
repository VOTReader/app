/* ═══════════════════════════════════════════════════════════════════════
   annotation-engine — Cluster C (esbuild bundle-c.js)
   ═══════════════════════════════════════════════════════════════════════
   ANNOTATION RENDERING ENGINE — highlights · underlines · notes

   Exposed:
     snapRangeToWords(text,start,end) → {start,end}
     HighlightableText(props)         → React component (Bible/study verses)
     findNoteIconInsertionPoint(mark) → the node the icon goes after
     applyNoteIcons()                 → void (DOM mutation)
     applyActiveNoteState()           → void (DOM mutation)
     applyDOMHighlights()             → void (DOM mutation)
     StaticSubtree                    → React.Component (freeze wrapper)

   TWO RENDER ARCHITECTURES (F6 — by design, not drift):
     1. REACT SWEEP-LINE — `HighlightableText`. Used by the verse-rendered screens
        (Bible/Matthew/study chapters). Builds overlap-aware nested <mark>s as JSX
        from sorted boundaries; annotations live in React's tree.
     2. IMPERATIVE DOM — `applyDOMHighlights` (+ applyDOMLinks/Bookmarks/NoteIcons),
        run by useDomAnnotationSync AFTER React commits. Used for content React
        renders as a single block (letters/WTLB/journal, marked [data-hl-dom]):
        it walks text nodes and wraps ranges via splitText. StaticSubtree freezes
        those blocks so React won't clobber the imperatively-injected marks.
     Both implement the SAME overlap precedence (annVisible/annAbove/renderSubRanges)
     + the SAME offset clamping (A7), so their per-character paint + tap-winner are
     equivalent — pinned by the DUAL-RENDER EQUIVALENCE test (annotation-engine.test).
     Pick the React path for new verse-style content; the imperative path only for
     single-block prose React owns.
   ═══════════════════════════════════════════════════════════════════════ */

/* Same-cluster ES import (esbuild bundles cluster C from _entry.js). Every
   CROSS-cluster dep here is still a bare global by design; this one is
   internal to the renderer, so it stays a real import. */
import { resolveAnchor } from './anchor-resolve.js';
import { isWordChar, isLetterOrDigit } from './word-char.js';
import { BLOCK_TAGS } from './icon-placement.js';
import { ANNOTATION_CHROME, chromeAwareView, refindRange } from './anchor-view.js';
import { makeIconButton, iconButtonProps, iconPoint } from './icon-button.js';
import { annVisible, annAbove } from './mark-overlap.js';
import { NOTE_NUMBER, alsoKeys, marksAt } from './mark-keys.js';

/** An offset kept inside a text of `len` letters. @param {number} n @param {number} len */
const within = (n, len) => Math.max(0, Math.min(n, len));
/** The newest mark last: it is drawn innermost, over the others. @param {any} a @param {any} b */
const newestLast = (a, b) => (annAbove(a, b) ? 1 : annAbove(b, a) ? -1 : 0);

/* Snap an annotation's range to whole WORDS — so a highlight/underline/note never
   lands mid-word, and never swallows the trailing comma/colon/period the drag
   overshot. Both endpoints are treated symmetrically:
     1. EXPAND outward through any partial word (start walks left, end walks right)
        so a selection that grabs half a word covers the whole word.
     2. TRIM inward past leading/trailing whitespace + punctuation so the mark
        begins and ends ON a word ("mostly just words highlight").
   This makes mid-word / punctuation highlights effectively impossible — the owner
   asked for "sticky/grippy" selection (2026-06). (Earlier this snapped only the
   START and left the END exactly where released; the dom-links.js note-icon
   slide-off that compensated for a mid-word end is now a near no-op, but stays as
   defense for the adjacent-inline-element case.) An all-punctuation/whitespace
   selection collapses to start===end; every caller already bails on that.

   `boundaries` (optional) is a Set of offsets that are HARD visual-line breaks —
   positions where the flattened container text stitches two separately-rendered
   lines together with NO separating character. On the imperative DOM path a
   poetry block is one [data-hl-key] container whose child <div class=poetry-line>
   lines (LetterView) or <br> soft breaks (WTLB) leave textContent as
   "…captiveThat…" — the two words are adjacent in the STRING but on different
   LINES on screen. Without this, the expand-outward step reads that seam as a
   partial word and swallows the next line's first word (the owner-reported
   "highlight jumps tracks"). A boundary at offset i means "there is a line break
   immediately before text[i]", so expansion must not cross it. It only stops the
   AUTOMATIC widening — a selection the user deliberately dragged across the break
   is untouched. See blockBoundaryOffsets/snapSelectionRange for the DOM side. */
export function snapRangeToWords(text, start, end, boundaries) {
  if (!text || typeof text !== 'string') return { start, end };
  start = within(start, text.length);
  end = within(end, text.length);
  // A2 + heart-1: word chars are letters in any script with their accents, digits,
  // BOTH apostrophes ("don't"/"don’t") and the hyphen ("self-control") — see
  // word-char.js. Everything else (space, comma, colon, period, superscript verse
  // number, emoji…) is a boundary the trim strips from the two ends.
  const isWord = isWordChar;
  const atBoundary = (i) => !!boundaries && boundaries.has(i);
  // START: walk left out of a partial word (but never across a line break), then
  // trim leading non-word chars so the mark begins on a letter.
  while (start > 0 && !atBoundary(start) && isWord(text[start - 1]) && isWord(text[start])) start--;
  while (start < end && !isWord(text[start])) start++;
  // END: walk right out of a partial word (but never across a line break), then
  // trim trailing non-word chars — dropping the stray comma/space a drag overshot.
  while (end < text.length && !atBoundary(end) && isWord(text[end]) && isWord(text[end - 1])) end++;
  while (end > start && !isWord(text[end - 1])) end--;
  // ANN-2: never leave `start` on a lone TRAILING surrogate (the low half of an
  // astral codepoint) — a downstream splitText(start) would cleave the glyph. The
  // trim above lands `start` on a (BMP) word char in the common case; this guards
  // the residual where start===end. The end is always left on a word char (the
  // trim stops there), which is never a surrogate, so no symmetric end guard.
  const cc = text.charCodeAt(start);
  if (cc >= 0xDC00 && cc <= 0xDFFF && start > 0) start--;
  return { start, end };
}

/* The offsets in a [data-hl-key] container's flattened textContent where a HARD
   visual-line break sits — the seams snapRangeToWords must not expand across.
   Two seam sources put NO character in textContent between the lines they
   separate (so the raw string reads two on-screen lines as one run):
     • a block-level child element boundary — LetterView poetry renders each line
       as its own <div class="poetry-line">; textContent joins them directly.
     • a <br> — WtlbEntryView turns each "\n" soft break into a <br> and drops the
       newline character, so the two lines abut in textContent.
   A Psalm's title over its verse (.verse-title, VerseLines.jsx) is a third, for chosenWords: "Alef" ends in no stop,
   and the verse under it is a whole sentence all the same. So are the verses a study note is on, before its words.
   Walks children in document order, accumulating the running text offset, and
   records the offset at every such seam. Inline elements (em/strong/mark/span/
   fn-ref/note-icon…) are recursed WITHOUT a boundary — snapping across an inline
   italic/footnote split is correct and must be preserved. A letter's paragraph
   breaks its lines with "\n", white space no word reaches over, so it needs no
   seam and this returns an empty set (its <br>, an empty line, stands behind one). */
export function blockBoundaryOffsets(container) {
  const set = new Set();
  if (!container || container.nodeType !== 1) return set;
  const breaks = (el) => BLOCK_TAGS.test(el.tagName) || el.matches('.verse-title, ' + NOTE_NUMBER);
  let off = 0;
  const walk = (node) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {            // text node
        off += child.nodeValue.length;
      } else if (child.nodeType === 1) {     // element: an inline one is walked with no seam
        const own = breaks(child);
        if (own && off > 0) set.add(off);    // break before its text starts
        walk(child);
        if (own) set.add(off);               // and after its text ends
      }
    }
  };
  walk(container);
  return set;
}

/* Snap a selection range to whole words like snapRangeToWords, but STOPPING at
   the container's on-screen line breaks so a poetry line or a WTLB soft-break line
   can't drag the highlight onto the next line (the "jumps tracks" bug). `text`
   is the container's flattened textContent (the same coordinate space computeOffset
   and applyDOMHighlights use); a null container (unmounted DOM) degrades to the
   plain string snap. The verses a study note is on are no part of its mark, as a
   verse's number is none: "16:18" chosen with the words after it is left out.
   What is chosen on a page comes here through one door,
   chosenWords (ui/sheets/selection-word.js), which adds a sentence's close by the
   `seams` returned. */
export function snapSelectionRange(container, text, start, end) {
  const seams = container ? blockBoundaryOffsets(container) : null, number = container && container.querySelector(NOTE_NUMBER);
  const words = number ? number.textContent.length : 0;
  return { ...snapRangeToWords(text, start < words && words < end ? words : start, end, seams), seams };
}

/* annVisible (does a mark paint anything?) and annAbove (the newest mark wins an
   overlap) live in mark-overlap.js, which the delete sheets share (RC.11). */
export { annVisible, annAbove };

/* For a VISIBLE annotation, the merged sub-ranges of [ann.start, ann.end] where
   a MORE-RECENT visible annotation also covers — i.e. where ann's own paint must
   be suppressed so the newer one shows cleanly (no alpha blend). The annotation
   still renders a (transparent) mark there, so its note icon + tap target + data
   attributes survive — only the paint is dropped. `all` = every annotation on the
   same key. */
export function coveredSubRanges(ann, all) {
  if (!annVisible(ann)) return [];
  const ivs = [];
  for (const b of all) {
    if (b === ann || !annVisible(b) || !annAbove(b, ann)) continue;
    const s = Math.max(ann.start, b.start), e = Math.min(ann.end, b.end);
    if (s < e) ivs.push([s, e]);
  }
  if (!ivs.length) return [];
  ivs.sort((x, y) => x[0] - y[0]);
  const merged = [ivs[0].slice()];
  for (let i = 1; i < ivs.length; i++) {
    const top = merged[merged.length - 1];
    if (ivs[i][0] <= top[1]) top[1] = Math.max(top[1], ivs[i][1]);
    else merged.push(ivs[i].slice());
  }
  return merged;
}

/* Split [ann.start, ann.end] into contiguous render sub-ranges, each flagged
   `suppress` where a more-recent visible annotation covers it. A non-overlapped
   annotation yields a single full-paint range (== today's behavior). */
export function renderSubRanges(ann, all) {
  const covered = coveredSubRanges(ann, all);
  if (!covered.length) return [{ s: ann.start, e: ann.end, suppress: false }];
  const out = [];
  let cursor = ann.start;
  for (const [cs, ce] of covered) {
    if (cs > cursor) out.push({ s: cursor, e: cs, suppress: false });
    out.push({ s: Math.max(cs, ann.start), e: Math.min(ce, ann.end), suppress: true });
    cursor = ce;
  }
  if (cursor < ann.end) out.push({ s: cursor, e: ann.end, suppress: false });
  return out;
}

/** Does a mark carry a note? That is a NoteStore entry, not a kind: any highlight, underline or squiggle can have one (the icon,
 *  the sheet). 'note' is how the first notes were kept. @param {any} ann */
const isNoted = (ann) => ann.kind === 'note' || (typeof NoteStore !== 'undefined' && !!NoteStore.get(ann.groupId));
/** How it is drawn: a first note was never seen itself, so it is a highlight without a color. @param {any} ann */
const drawnKind = (ann) => (ann.kind === 'note' ? 'highlight' : ann.kind || 'highlight');

/**
 * A mark whose words are not in the text on the page (another Bible's verse, a sentence the author took out, a journal
 * paragraph written anew): never painted over words he did not mark. It is a dotted line in its own color, one tap away;
 * one without a color shows nothing but its note.
 * @param {any} ann
 */
const notHere = (ann) => {
  const seen = annVisible(ann);
  return { ...ann, kind: seen ? 'underline' : 'highlight', color: seen ? ann.color : 'blank', _approx: 1 };
};

/* Build the className for a mark based on annotation kind. When `suppress` is
   true the paint (background color + underline/squiggle decoration) is dropped
   to hl-blank — used in an overlap slice where a more-recent annotation wins —
   while hl-note is KEPT so the note icon still shows. */
function markLook(ann, suppress) {
  const kind = drawnKind(ann);
  let cls = 'hl-mark';
  if (!suppress && kind !== 'highlight') cls += ' hl-' + kind;
  cls += ' hl-' + ((!suppress && ann.kind !== 'note' && ann.color) || 'blank');
  // Its words are not in THIS text (notHere): the dotted line; or a whole verse's mark in another Bible.
  // The sheets read from these where it stands (ui/sheets/verse-tap.js marksOn).
  if (ann._approx) cls += ' hl-approx';
  if (ann._whole) cls += ' hl-whole';
  if (isNoted(ann)) cls += ' hl-note';
  return cls;
}

/* The same for one piece of a mark on the React path; first/last-segment are KEPT under a newer mark too. */
function annMarkClass(ann, isFirst, isLast, suppress) {
  let cls = markLook(ann, suppress);
  // RC.13: a highlight cut into pieces (a mark under part of it, the note icon's word) reads as one box, with its
  // padding and rounding only at the run's two ends (app.css .hl-cont-l / .hl-cont-r).
  if (!isFirst) cls += ' hl-cont-l';
  if (!isLast) cls += ' hl-cont-r';
  if (isNoted(ann)) {
    if (isFirst) cls += ' first-segment';
    if (isLast) cls += ' last-segment';
  }
  return cls;
}

/* HighlightableText renders text with overlap-aware nested marks via a
   sweep-line algorithm. Sorted boundaries → constant-active-set segments
   → inside-out <mark> nesting per segment using reduceRight (outer = i=0,
   inner = i=N-1; CSS cascade gives "more-specific overrides broader"). */
/** Where the last word of `s` starts (spaces after it go with it); 0 when `s` is one word. @param {string} s */
function lastWordStart(s) {
  const m = /\S+\s*$/.exec(s);
  return m ? m.index : 0;
}

/* A1+A5: the React-path note icon (Bible/Matthew verses). Rendered INLINE at the
   highlighted-phrase end inside HighlightableText, mirroring the imperative
   applyNoteIcons markup so SelectionToolbar's tap routing + applyActiveNoteState
   (kept global — classList-only, so safe on React-owned DOM) treat both paths
   alike. Because React renders it, there's no splitText into React's verse DOM
   (the latent NotFoundError applyNoteIcons caused). */
/**
 * [11b] The notebook color a note's inline ICON should carry: the first of
 * the note's notebooks that has a color tag, or null (annotation color /
 * default gold stands). Reads the store globals defensively — bundle-c can
 * run in tests/boot orders where they aren't installed yet.
 * @param {string} gid - the note's groupId
 * @returns {string | null} an HL_COLORS name or null
 */
export function noteNotebookColor(gid) {
  try {
    if (typeof NoteStore === 'undefined' || typeof NotebookStore === 'undefined') return null;
    const note = NoteStore.get(gid);
    const ids = (note && note.notebookIds) || [];
    for (let i = 0; i < ids.length; i++) {
      const nb = NotebookStore.get(ids[i]);
      if (nb && nb.color) return nb.color;
    }
    return null;
  } catch (_e) { return null; }
}

function renderNoteIcon(segIdx, entries, hlKey) {
  const gids = entries.map((e) => e.gid);
  const multi = gids.length > 1;
  const color = entries[0].color ? ' hl-' + entries[0].color : '';
  // [11b] a colored NOTEBOOK outranks the annotation color on the icon —
  // the icon is note-organization chrome; the highlight underneath keeps
  // the user's own marking color.
  const nbColor = noteNotebookColor(gids[0]);
  const open = (x, y) => {
    if (multi && window.__showMultiNote) window.__showMultiNote(gids, x, y);
    else if (window.__openNote) window.__openNote(gids[0]);
  };
  return (
    // W65 (sweep 2026-10-13): a named button; Enter/Space open what a tap opens, a list under the icon (renderer/icon-button.js).
    <span
      key={'ni' + segIdx}
      className={'hl-note-icon' + color + (multi ? ' hl-note-icon-badge' : '')}
      data-group-id={gids[0]}
      data-group-ids={gids.join(',')}
      data-hl-key={hlKey}
      data-count={multi ? String(gids.length) : undefined}
      title={multi ? gids.length + ' notes here' : 'Open note'}
      onClick={(e) => { e.stopPropagation(); open(e.clientX, e.clientY); }}
      {...iconButtonProps(multi ? 'Open ' + gids.length + ' notes' : 'Open note', (e) => { const p = iconPoint(e.currentTarget); open(p.x, p.y); })}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={nbColor ? { stroke: 'var(--nb-' + nbColor + ', var(--hl-' + nbColor + '))' } : undefined}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="8" y1="13" x2="16" y2="13" />
        <line x1="8" y1="17" x2="16" y2="17" />
      </svg>
    </span>
  );
}

/* `lines` (VerseLines.jsx): a poem's verse is cut where its lines begin too, and `arrange` sets the pieces out. */
export const HighlightableText = React.memo(/** @param {{ text: string, hlKey: string, edition?: string, lines?: { cuts: number[], title?: boolean, arrange: (parts: [number, any][]) => any } | null }} props */ function HighlightableText({ text, hlKey, edition, lines = null }) {
  // Subscribe to AnnotationStore mutations. F1+F2: snapshot the per-KEY
  // version, not the global one — so adding/removing/recoloring an annotation
  // on one verse re-renders only THAT verse, not all 176 in the chapter. A
  // whole-data op (replaceAll / removeGroup / rebase) bumps _crossKeyVersion,
  // which getVersionForKey includes, so those still re-render every verse.
  React.useSyncExternalStore(
    React.useCallback((cb) => AnnotationStore.subscribe(cb), []),
    () => AnnotationStore.getVersionForKey(hlKey)
  );
  // Also re-render when notes change — a mark's has-note class (the icon + active
  // marker) depends on whether its group has a NoteStore entry. APP1: keyed like
  // the AnnotationStore subscription above, so a note add/edit/remove re-renders
  // only the verse(s) the note anchors to (NoteStore._bumpKeys bumps each
  // note.keys), not all 176 in the chapter. Bulk ops (replaceAll / pruneNotebook)
  // global-bump, which getVersionForKey includes.
  React.useSyncExternalStore(
    React.useCallback((cb) => NoteStore.subscribe(cb), []),
    () => NoteStore.getVersionForKey(hlKey)
  );
  const annotations = AnnotationStore.get(hlKey) || [];
  if (!text) return null;
  // Re-anchor onto the text that is actually on screen, THEN clamp.
  //
  // A verse's hlKey says nothing about which rendering was marked: the text
  // under it changes with settings.translation and settings.restoredNames,
  // while the annotation holds character offsets into whatever was on screen
  // when the reader made it. Painting stored offsets blind puts the mark on
  // the wrong words — measured live: a highlight of "should not perish" in
  // NKJV John 3:16 paints "him should not pe" under KJV and "who is
  // believing " under YLT. resolveAnchor finds the recorded text again
  // (verify → exact → punctuation-insensitive) and returns null when this
  // rendering genuinely doesn't contain it. The stored record is never modified,
  // so switching back restores it exactly. See renderer/anchor-resolve.js.
  const e = text.length;
  // A psalm's title stands over its first verse and is no part of it: a mark on the verse begins after it.
  const s = lines && /:psalms:\d+:1$/.test(hlKey) && lines.title ? lines.cuts[1] : 0;
  const valid = annotations
    .map(a => {
      const at = window.placeInMended?.(text, a, hlKey, edition) || resolveAnchor(text, a);
      // It leaves out no word of the verse: the whole verse, to the signs at its ends, which can be others now than when it
      // was made ("earth --" is "earth —" in Young's, a Greek verse got its stop; 667 verses, 2026-12-25).
      if (at) return [...text.slice(0, at.start), ...text.slice(at.end)].some(isLetterOrDigit) ? { ann: a, s: at.start, e: at.end } : { ann: a, s: 0, e };
      // Its words are not in THIS rendering. The verse is, so the mark stays on
      // it (2026-12-24; until then a verse marked in the NKJV was bare in the
      // KJV): one made on the whole verse is drawn over the whole verse, as it
      // is; one on some of its words is never painted over others, and becomes
      // a dotted line under the verse in its own color. A mark without a color
      // shows nothing but its note, whose icon stays one tap away.
      if (marksWholeVerse(hlKey, a, edition)) return { ann: { ...a, _whole: 1 }, s, e };
      return annVisible(a) || isNoted(a) ? { ann: notHere(a), s, e } : null;
    })
    .filter(v => v && v.s < v.e);
  if (valid.length === 0 && !lines) {
    return <span data-hl-key={hlKey}>{text}</span>;
  }
  // Build sweep boundaries
  const set = new Set([0, e, ...(lines ? lines.cuts : []), ...valid.flatMap(v => [v.s, v.e])]);
  const positions = [...set].sort((x, y) => x - y);
  // Compute segments (each with the active annotations)
  /** @type {Array<{ start: number, end: number, active: any[], noBreakAfter?: boolean }>} */
  const segments = [];
  for (let i = 0; i < positions.length - 1; i++) {
    const ss = positions[i], se = positions[i + 1];
    if (ss >= se) continue;
    const active = valid
      .filter(v => v.s <= ss && v.e >= se)
      .map(v => v.ann)
      .sort(newestLast);
    segments.push({ start: ss, end: se, active });
  }
  // Track first/last segment per group so the first-segment/last-segment
  // classes (used by tap routing helpers like applyNoteIcons) are accurate.
  const firstSegByGroup = new Map();
  const lastSegByGroup = new Map();
  segments.forEach((seg, idx) => {
    seg.active.forEach(a => {
      if (!firstSegByGroup.has(a.groupId)) firstSegByGroup.set(a.groupId, idx);
      lastSegByGroup.set(a.groupId, idx);
    });
  });
  // A1+A5: collect the note-bearing groups (those with a NoteStore entry) by the
  // segment they END on, so renderNoteIcon can drop the icon inline at the
  // highlighted-phrase end. Several notes ending on the same segment collapse to
  // one badge. (Subscribed to NoteStore above, so this re-runs on note changes.)
  const noteIconsBySeg = new Map();
  if (typeof NoteStore !== 'undefined') {
    lastSegByGroup.forEach((segIdx, groupId) => {
      const note = NoteStore.get(groupId);
      if (!note) return;
      // ANN1: a multi-verse note anchors to several hlKeys (note.keys, in document
      // order). Paint its icon ONLY on the group's globally-last verse — matching
      // the imperative DOM path's single icon — not once per spanned verse. (A
      // single-verse or keys-less note has no later verse, so it always paints.)
      if (Array.isArray(note.keys) && note.keys.length > 1 && note.keys[note.keys.length - 1] !== hlKey) return;
      let color = '';
      const segAtEnd = segments[segIdx];
      if (segAtEnd) {
        for (const a of segAtEnd.active) { if (a.groupId === groupId) { color = a.color || ''; break; } }
      }
      if (!noteIconsBySeg.has(segIdx)) noteIconsBySeg.set(segIdx, []);
      noteIconsBySeg.get(segIdx).push({ gid: groupId, color });
    });
  }
  // Mid-word boundary detection.
  segments.forEach((seg, idx) => {
    if (idx < segments.length - 1) {
      const lastCh = text[seg.end - 1];
      const nextCh = text[seg.end];
      if (isWordChar(lastCh) && isWordChar(nextCh)) seg.noBreakAfter = true;
    }
  });
  // The close of a noted phrase ("man" + ".", "me" + ".’ ”") goes before its icon, as findNoteIconInsertionPoint has it in the letters.
  const closeAfter = (/** @type {number} */ idx) => {
    const next = noteIconsBySeg.has(idx) && segments[idx + 1];
    return next && !next.active.length ? /^[.,;:!?…)\]"”’]*( [”’])*/.exec(text.slice(next.start, next.end))[0] : '';
  };
  const laid = (/** @type {any[]} */ pieces) => (lines ? lines.arrange(pieces.map((p, i) => [segments[i].start, p])) : pieces);
  return (
    <span data-hl-key={hlKey}>
      {laid(segments.map((seg, segIdx) => {
        const segText = text.slice(seg.start + closeAfter(segIdx - 1).length, seg.end);
        if (seg.active.length === 0) {
          // Plain text — wrap in a span only if we need the no-break-after marker.
          if (seg.noBreakAfter) {
            return <span key={'p' + segIdx} data-no-break-after="1">{segText}</span>;
          }
          return <React.Fragment key={'p' + segIdx}>{segText}</React.Fragment>;
        }
        // Overlap precedence: among the annotations active in THIS slice, the
        // most-recent VISIBLE one paints; the rest are suppressed to hl-blank so
        // its color shows cleanly (no alpha blend). A blank annotation has no
        // paint to win with, so it never suppresses a color beneath it.
        let topVisible = null;
        for (const a of seg.active) {
          if (annVisible(a) && (!topVisible || annAbove(a, topVisible))) topVisible = a;
        }
        // Inside-out: reduceRight wraps innermost (i = active.length - 1)
        // first, working outward. Outer element (i = 0) is what React keys
        // off — gets the segment-level key; inner elements get composite keys.
        // A piece is this segment's text or part of it: moreAfter / moreBefore say
        // the segment goes on past the piece (the note icon's word is split off below).
        const marksFor = (pieceText, keySuffix, moreAfter, moreBefore) => seg.active.reduceRight((child, ann, i) => {
          const kind = ann.kind || 'highlight';
          const isFirst = !moreBefore && firstSegByGroup.get(ann.groupId) === segIdx;
          const isLast = !moreAfter && lastSegByGroup.get(ann.groupId) === segIdx;
          const isOutermost = i === 0;
          const suppress = annVisible(ann) && !!topVisible && ann.id !== topVisible.id;
          const props = {
            key: (isOutermost ? 'm' + segIdx : 'm' + segIdx + '_' + i) + keySuffix,
            className: annMarkClass(ann, isFirst, isLast, suppress),
            'data-hl-id': ann.id,
            'data-group-id': ann.groupId,
            'data-kind': kind,
          };
          if (isOutermost && seg.noBreakAfter && !moreAfter) props['data-no-break-after'] = '1';
          return <mark {...props}>{child}</mark>;
        }, pieceText);
        // A1+A5: a note ending on this segment gets its icon inline, right after
        // the highlighted phrase (React-owned — no imperative DOM mutation).
        const ni = noteIconsBySeg.get(segIdx);
        if (!ni) return marksFor(segText, '', false, false);
        // RC.13: Chrome breaks a line before an inline-block even after a word
        // joiner, so the icon could wrap alone onto the next line; the phrase's
        // last word goes into one nowrap span with it (app.css .hl-keep).
        const cut = lastWordStart(segText);
        const keep = (
          <span key={'k' + segIdx} className="hl-keep">
            {cut > 0 ? marksFor(segText.slice(cut), 't', false, true) : marksFor(segText, '', false, false)}
            {closeAfter(segIdx)}
            {renderNoteIcon(segIdx, ni, hlKey)}
          </span>
        );
        return cut > 0 ? [marksFor(segText.slice(0, cut), '', true, false), keep] : keep;
      }))}
    </span>
  );
});

/* ═══════════════════════════════════════════════════════════════
   DOM-BASED HIGHLIGHT OVERLAY (unchanged — imperative DOM mutation)
═══════════════════════════════════════════════════════════════ */
/* The node a note's icon goes right after: the mark, or the last text of the word it ends in with the word's closing
   punctuation, so the icon stands after "men." and not between the word and its period (as icon-placement.js does for
   links). Never into the next line, a footnote's bubble or another icon. */
export function findNoteIconInsertionPoint(mark) {
  const container = mark.closest('[data-hl-key]');
  let after = mark;
  if (!container || /\s$/.test(mark.textContent)) return after;
  const lineEnds = blockBoundaryOffsets(container);
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  walker.currentNode = mark;
  let tn, at = _markCharEnd(mark);
  while (!lineEnds.has(at) && (tn = /** @type {Text} */ (walker.nextNode()))) {
    if (mark.contains(tn)) continue;
    const n = tn.parentElement.closest(ANNOTATION_CHROME) ? 0 : /^[^\s.,;:!?…)\]"”’—-]*[.,;:!?…)\]"”’]*/.exec(tn.data)[0].length;
    if (n) after = tn;
    if (n < tn.length) { if (n) tn.splitText(n); break; }
    at += n;   // a poem's line ends in a comma: behind it is the next line
  }
  return after;
}

/* Char offset from container start to position immediately AFTER a mark. */
function _markCharEnd(mark) {
  const container = mark.closest('[data-hl-key]');
  if (!container) return -1;
  try {
    const range = document.createRange();
    range.selectNodeContents(container);
    range.setEndAfter(mark);
    return range.toString().length;
  } catch (_e) { return -1; }
}

export function applyNoteIcons() {
  // A1+A5: scope to the IMPERATIVE DOM-path containers ([data-hl-dom], i.e.
  // letters/WTLB). The React verse path (Bible/Matthew) renders its own inline
  // <span class=hl-note-icon> via renderNoteIcon, so this pass must neither
  // remove nor splitText-insert into those — mutating React-owned DOM is the
  // latent NotFoundError. React verses carry data-hl-key but NOT data-hl-dom.
  document.querySelectorAll('[data-hl-dom] .hl-note-icon').forEach(el => el.remove());
  document.querySelectorAll('[data-hl-dom] .hl-keep').forEach(unwrap);
  // ANN4: heal the text-node fragmentation a prior icon insertion's splitText
  // (findNoteIconInsertionPoint) leaves behind. applyDOMHighlights normalizes at
  // the start of its pass, but its A4 signature-skip now short-circuits that pass
  // when annotations are unchanged — so on a note-only re-pass (icons re-applied,
  // highlights skipped) the splits would otherwise accumulate across toggles.
  // Safe: [data-hl-dom] containers are imperatively managed (not React-owned
  // children), so normalize() can't touch React's DOM — same scope as the
  // applyDOMHighlights normalize. Runs before the insertion points are computed.
  document.querySelectorAll('[data-hl-dom]').forEach(c => c.normalize());
  // The last mark of a note, on each page that has one: the page beside is drawn too, and a note over two passages of a study
  // can stand on both (a corpus edit put them in two chapters). So can both copies of a study note
  // (mark-keys.js): a copy of a block already met begins the note's marks anew, a second block beside it does not.
  const pages = [...document.querySelectorAll('.screen-scroll')], lastByGroup = new Map(), met = /** @type {Record<string, any>} */ ({});
  document.querySelectorAll('[data-hl-dom] mark.hl-note[data-group-id]').forEach(mark => {
    const block = mark.closest('[data-hl-key]'), id = pages.indexOf(/** @type {any} */ (mark.closest('.screen-scroll'))) + ' ' + mark.getAttribute('data-group-id');
    let run = met[id] ||= { n: 0, keys: [] };
    if (alsoKeys(block).some((k) => run.keys.includes(k))) run = met[id] = { n: run.n + 1, keys: [] };
    run.keys.push(block && block.getAttribute('data-hl-key'));
    lastByGroup.set(id + ' ' + run.n, mark);
  });
  const groupsByTarget = new Map();
  lastByGroup.forEach((mark) => {
    const gid = mark.getAttribute('data-group-id');
    const ip = findNoteIconInsertionPoint(mark);
    const container = mark.closest('[data-hl-key]');
    const hlKey = container ? container.getAttribute('data-hl-key') : '';
    const charEnd = _markCharEnd(mark);
    const key = hlKey + ':' + charEnd;
    if (!groupsByTarget.has(key)) groupsByTarget.set(key, []);
    groupsByTarget.get(key).push({ gid, mark, ip });
  });

  groupsByTarget.forEach(entries => {
    const primary = entries[0];
    const allGids = entries.map(e => e.gid);
    const container = primary.mark.closest('[data-hl-key]');
    const hlKey = container ? container.getAttribute('data-hl-key') : '';
    const colorClass = (primary.mark.className.match(/\bhl-(yellow|green|pink|red|orange|blue|purple|teal|brown|gray|cyan)\b/) || [])[0] || '';
    const icon = document.createElement('span');
    icon.className = 'hl-note-icon' + (colorClass ? ' ' + colorClass : '') + (entries.length > 1 ? ' hl-note-icon-badge' : '');
    icon.setAttribute('data-group-id', primary.gid);
    icon.setAttribute('data-group-ids', allGids.join(','));
    icon.setAttribute('data-hl-key', hlKey);
    if (entries.length > 1) icon.setAttribute('data-count', String(entries.length));
    icon.title = entries.length > 1 ? (entries.length + ' notes here') : 'Open note';
    icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>';
    // [11b] notebook color tag outranks the annotation color on the ICON
    // (inline stroke beats every stylesheet rule, incl. body.light's).
    var _nbColor = noteNotebookColor(primary.gid);
    if (_nbColor) {
      var _sv = icon.querySelector('svg');
      if (_sv) _sv.style.stroke = 'var(--hl-' + _nbColor + ')';
    }
    var _openIcon = function(x, y) {
      if (entries.length > 1 && window.__showMultiNote) {
        window.__showMultiNote(allGids, x, y);
      } else if (window.__openNote) {
        window.__openNote(primary.gid);
      }
    };
    icon.addEventListener('click', function(e) {
      e.stopPropagation();
      _openIcon(e.clientX, e.clientY);
    });
    // W65: a named button; Enter/Space open what a tap opens, a list under the icon (renderer/icon-button.js).
    makeIconButton(icon, entries.length > 1 ? 'Open ' + entries.length + ' notes' : 'Open note', function() {
      var p = iconPoint(icon);
      _openIcon(p.x, p.y);
    });
    if (primary.ip.parentNode) primary.ip.parentNode.insertBefore(icon, primary.ip.nextSibling);
    keepWithWord(icon, container);
  });
}

/** Take an element away and leave what it holds. @param {Element} el */
function unwrap(el) {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  parent.removeChild(el);
}

/* RC.13 (the letters' half of HighlightableText's .hl-keep): Chrome breaks a
   line before an inline-block even after a word joiner, so a note icon could
   wrap alone onto the next line. The word the icon follows and the icon move
   into one nowrap span. A Range cut from the word's start to the icon splits
   any mark around the word into two (each keeps its attributes); the text is
   unchanged, so stored offsets hold. */
function keepWithWord(icon, container) {
  if (!container || !icon.parentNode || !container.contains(icon)) return;
  const texts = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
  while (walker.nextNode()) {
    const tn = walker.currentNode;
    if (!(icon.compareDocumentPosition(tn) & Node.DOCUMENT_POSITION_PRECEDING)) break;
    if (tn.nodeValue) texts.push(tn);
  }
  const last = texts[texts.length - 1];
  // An icon after a space has no word to keep.
  if (!last || /\s/.test(last.nodeValue.charAt(last.nodeValue.length - 1))) return;
  // Where the word starts: after the last space, which may sit a few text nodes back, or where its line does (a poem's
  // lines meet with nothing between them).
  const seams = blockBoundaryOffsets(container);
  let node = texts[0], off = 0, at = texts.reduce((n, t) => n + t.nodeValue.length, 0);
  for (let ti = texts.length - 1; ti >= 0; ti--) {
    const v = texts[ti].nodeValue;
    const ws = v.search(/\s\S*$/);
    at -= v.length;
    if (ws < 0 && !seams.has(at)) continue;
    if (ws === v.length - 1) { node = texts[ti + 1]; off = 0; } else { node = texts[ti]; off = ws + 1; }
    break;
  }
  // A word that starts a mark takes the mark whole (no emptied twin is left to paint a sliver).
  /** @type {Node} */
  let from = node;
  while (off === 0 && !from.previousSibling && from.parentNode && from.parentNode !== container && !from.parentNode.contains(icon)) {
    from = from.parentNode;
  }
  const range = document.createRange();
  if (off === 0) range.setStartBefore(from);
  else range.setStart(node, off);
  range.setEndBefore(icon);
  // The marks the cut runs through are split: the half before it continues right, the half in the span continues left.
  const split = [];
  for (let el = node.parentNode; el && el !== container && !el.contains(icon); el = el.parentNode) {
    if (el.nodeName === 'MARK') split.push(el);
  }
  const moved = range.extractContents();
  const keep = document.createElement('span');
  keep.className = 'hl-keep';
  range.insertNode(keep);
  keep.appendChild(moved);
  keep.appendChild(icon);
  split.forEach((el) => {
    if (keep.contains(el) || !el.textContent) return;   // moved whole, not split
    const id = el.getAttribute('data-hl-id');
    const twin = id && keep.querySelector('mark[data-hl-id="' + id.replace(/"/g, '\\"') + '"]');
    if (!twin) return;
    el.classList.add('hl-cont-r');
    el.classList.remove('last-segment');
    twin.classList.add('hl-cont-l');
    twin.classList.remove('first-segment');
  });
}

export function applyActiveNoteState() {
  document.querySelectorAll('.hl-note.is-active, .hl-note-icon.is-active')
    .forEach(el => el.classList.remove('is-active'));
  const gid = window.__activeNoteGroup;
  if (!gid) return;
  const safe = String(gid).replace(/"/g, '\\"');
  document.querySelectorAll('mark.hl-note[data-group-id="' + safe + '"], .hl-note-icon[data-group-id="' + safe + '"]')
    .forEach(el => el.classList.add('is-active'));
}

/* A4: a deterministic signature of everything applyDOMHighlights's paint reads
   for a container — every annotation's id/start/end/kind/color/groupId/created
   (the sort + nesting inputs) PLUS its note-ness (NoteStore membership, which
   toggles the hl-note class + the icon anchor). If a container's signature is
   unchanged since its last paint, the painted marks are already correct, so the
   whole unwrap/re-walk/re-wrap pass can be skipped. Unit-separator delimiters
   (U+241F field, U+241E record) can't collide with any field value. */
export function annDomSig(anns) {
  if (!anns || !anns.length) return '';
  var parts = [];
  for (var i = 0; i < anns.length; i++) {
    var a = anns[i];
    var note = (typeof NoteStore !== 'undefined' && NoteStore.get(a.groupId)) ? '1' : '0';
    parts.push(
      a.id + '␟' + a.start + '␟' + a.end + '␟' + (a.kind || '') +
      '␟' + (a.color || '') + '␟' + a.groupId + '␟' + (a.created || 0) + '␟' + note
    );
  }
  return parts.join('␞');
}

export function applyDOMHighlights() {
  // (U8) Scope the sweep to [data-hl-dom] containers at query time — matching
  // applyDOMLinks. This drops a DEAD guard: the previous
  // code computed a `mark.hl-mark / childElementCount / mark.hl-dom`
  // querySelector expression, then gated on data-hl-dom TWICE (the inner check
  // inside the computed branch duplicated the unconditional outer one),
  // discarding the computed value entirely. Behavior is identical — only
  // [data-hl-dom] containers were ever processed — but the attribute filter now
  // happens in the selector, so unannotated containers cost nothing here.
  document.querySelectorAll('[data-hl-key][data-hl-dom]').forEach(function(container) {
    var hlKey = container.getAttribute('data-hl-key');
    var anns = marksAt(container, hlKey);

    // A4: scope the re-apply. useDomAnnotationSync re-runs this over EVERY
    // [data-hl-dom] block on any of 4 store bumps; skip a block whose annotation
    // set is UNCHANGED since its last paint (its marks are already correct). The
    // sig lives on the frozen container (StaticSubtree), so it clears WITH the
    // marks on a re-render (screen/letter/corpus change) — and the FIRST paint
    // has no prior sig, so it always processes (the dual-render test is
    // unaffected). The sig is set only at a CLEAN exit below, so a mid-paint
    // throw (the try/catch in useDomAnnotationSync) re-processes next pass.
    var sig = annDomSig(anns);
    if (sig === container.getAttribute('data-hl-sig')) return;

    container.querySelectorAll('mark.hl-dom').forEach(unwrap);
    container.querySelectorAll('.hl-note-icon').forEach(function(el) { el.remove(); });
    container.querySelectorAll('.hl-keep').forEach(unwrap);
    container.normalize();

    if (!anns.length) { container.setAttribute('data-hl-sig', sig); return; }

    // Newest LAST so a more-recent annotation nests INNERMOST — it both paints
    // on top (its mark wraps the text last) and is the natural tap target.
    var sorted = anns.slice().sort(newestLast);

    // A7: clamp each stored offset into the CURRENT text length and drop any that
    // collapse to empty — IDENTICALLY to the React path (HighlightableText, which
    // does Math.max(0, Math.min(start/end, text.length)) then filters s<e). Without
    // this, a stored offset left dangling past the end by a later corpus edit was
    // clamped on the React path but used raw here, so the two paths diverged (and
    // the imperative path could leave a stray/empty mark). `container.textContent`
    // is the clean text now (marks were just unwrapped + normalized above).
    //
    // v05-02: then re-anchor, as the React path does (refindRange), so text
    // edited in front of a mark (a journal entry, a corpus correction) does not
    // slide it onto other words. The stored text was recorded in hlDisplayText's
    // form, so it is searched for in the same form of this container
    // (anchor-view.js: footnote digits and icons left out, a line break between
    // blocks) and mapped back to textContent offsets. A mark whose text is
    // nowhere keeps its place, on whole words, as a dotted line (notHere);
    // where the text ends before it, the line is under the whole block, as it
    // is under a whole verse on the React path.
    var fullLen = container.textContent.length;
    var view = null;
    sorted = sorted.map(function(a) {
      var at = { start: within(a.start, fullLen), end: within(a.end, fullLen) }, on = a;
      if (typeof a.text === 'string' && a.text) {
        if (!view) view = chromeAwareView(container);
        var found = refindRange(view, at.start, at.end, a.text);
        if (!found) on = notHere(a);
        at = found || snapRangeToWords(container.textContent, at.start, at.end);
        if (at.start >= at.end) at = { start: 0, end: fullLen };
      }
      return at.start < at.end ? { ...on, ...at } : null;
    }).filter(Boolean);
    if (!sorted.length) { container.setAttribute('data-hl-sig', sig); return; }

    var groupSeen = {};

    for (var hi = 0; hi < sorted.length; hi++) {
      var ann = sorted[hi];
      var seenIdx = groupSeen[ann.groupId] || 0;
      var isFirst = seenIdx === 0;
      groupSeen[ann.groupId] = seenIdx + 1;

      // Overlap precedence: split this annotation's range into paint/suppress
      // sub-ranges. Where a more-recent VISIBLE annotation covers, our paint is
      // dropped (hl-blank) so the newer color shows cleanly — but the mark (with
      // hl-note + data attrs) still renders, so the note icon + tap target hold.
      var subRanges = renderSubRanges(ann, sorted);
      var annMarks = [];
      for (var sri = 0; sri < subRanges.length; sri++) {
        var sub = subRanges[sri];
        // Re-walk fresh each sub-range: prior splitText/replaceChild mutated the
        // tree, so global→node offsets must be recomputed.
        var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
        var textNodes = [];
        var charPos = 0;
        while (walker.nextNode()) {
          var node = /** @type {Text} */ (walker.currentNode);
          textNodes.push({ node: node, start: charPos, end: charPos + node.length });
          charPos += node.length;
        }
        for (var ti = 0; ti < textNodes.length; ti++) {
          var tn = textNodes[ti];
          var overlapStart = Math.max(sub.s, tn.start);
          var overlapEnd = Math.min(sub.e, tn.end);
          if (overlapStart >= overlapEnd) continue;
          var localStart = overlapStart - tn.start;
          var localEnd = overlapEnd - tn.start;
          var tNode = tn.node;
          if (localEnd < tNode.length) tNode.splitText(localEnd);
          var midNode = localStart > 0 ? tNode.splitText(localStart) : tNode;
          var m = document.createElement('mark');
          m.className = markLook(ann, sub.suppress) + ' hl-dom';
          m.setAttribute('data-hl-id', ann.id);
          m.setAttribute('data-group-id', ann.groupId);
          m.setAttribute('data-kind', drawnKind(ann));
          midNode.parentNode.replaceChild(m, midNode);
          m.appendChild(midNode);
          annMarks.push(m);
        }
      }
      // RC.13: one box per run, as annMarkClass marks the React path's pieces.
      for (var mi = 0; mi < annMarks.length; mi++) {
        if (mi > 0) annMarks[mi].classList.add('hl-cont-l');
        if (mi < annMarks.length - 1) annMarks[mi].classList.add('hl-cont-r');
      }
      // Note icon anchors: first-segment on this annotation's first mark (only
      // the first instance of a multi-segment group owns it), last-segment on
      // its last mark.
      if (isNoted(ann) && annMarks.length) {
        if (isFirst) annMarks[0].classList.add('first-segment');
        annMarks[annMarks.length - 1].classList.add('last-segment');
      }
      var lastMark = annMarks.length ? annMarks[annMarks.length - 1] : null;
      if (lastMark) {
        var fullText = container.textContent;
        var lastCh = fullText.charAt(ann.end - 1);
        var nextCh = fullText.charAt(ann.end);
        if (isWordChar(lastCh) && isWordChar(nextCh)) {
          lastMark.setAttribute('data-no-break-after', '1');
        }
      }
    }
    // A4: record the signature for this clean paint so an unchanged re-apply skips.
    container.setAttribute('data-hl-sig', sig);
  });
}

/* StaticSubtree — renders its children exactly ONCE and then blocks React
   from ever reconciling them again (shouldComponentUpdate → false).
   See the original file comment for the full rationale (applyDOMHighlights
   splitText/replaceChild races with React reconciliation of the same
   subtree → NotFoundError on removeChild). */
export class StaticSubtree extends React.Component {
  shouldComponentUpdate() { return false; }
  render() { return this.props.children; }
}
