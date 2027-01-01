/* Draws the marks: highlights, underlines, notes. In bundle-c.

   TWO WAYS, on purpose:
   1. In React: HighlightableText, for verses (Bible, Matthew, study chapters): nested <mark>s from sorted boundaries.
   2. In the DOM: applyDOMHighlights (with the links, bookmarks and note icons), run by useDomAnnotationSync after
   React, for what React draws as one block (letters, WTLB, the journal; [data-hl-dom]). StaticSubtree keeps React from
   touching those blocks again.
   Both have the SAME precedence (annVisible, annAbove, renderSubRanges) and clamp offsets alike; the DUAL-RENDER
   EQUIVALENCE test holds them together. New verse-like content takes the first. */

/* Within the cluster, hence an import; what comes from other bundles is a bare global. */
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

/* Makes a mark end on whole words: outward over a word cut in two, inward past spaces and punctuation. Nothing but
   punctuation gives start === end, which every caller leaves out.
   `boundaries`: offsets with a line break on the screen just before them and no sign for it in the text (a poem's
   lines, a <br>): "…captiveThat…". Widening stops there, or a mark takes the next line's first word. Words chosen
   across it on purpose stay (blockBoundaryOffsets, snapSelectionRange). */
export function snapRangeToWords(text, start, end, boundaries) {
  if (!text || typeof text !== 'string') return { start, end };
  start = within(start, text.length);
  end = within(end, text.length);
  // What a word is made of: word-char.js.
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
  // Never on the second half of a surrogate pair, which a splitText would cut in two. The end is always on a word's
  // letter.
  const cc = text.charCodeAt(start);
  if (cc >= 0xDC00 && cc <= 0xDFFF && start > 0) start--;
  return { start, end };
}

/* Where in a block's textContent a line ends without a sign for it: between block elements (a poem's lines), at a <br>,
   after a psalm's title, and after the verses a study note is on. Elements within a line count for nothing. A letter's
   paragraph breaks its lines with "\n" and needs none. */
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

/* snapRangeToWords for a selection on the page, stopping at the lines' ends. `text` is the block's textContent; without
   the block the plain snap. The verses a study note is on are left out. Its one caller is chosenWords
   (ui/sheets/selection-word.js), which uses the `seams` to take in a sentence's close. */
export function snapSelectionRange(container, text, start, end) {
  const seams = container ? blockBoundaryOffsets(container) : null, number = container && container.querySelector(NOTE_NUMBER);
  const words = number ? number.textContent.length : 0;
  return { ...snapRangeToWords(text, start < words && words < end ? words : start, end, seams), seams };
}

/* annVisible (does a mark paint anything?) and annAbove (the newest mark wins an
   overlap) live in mark-overlap.js, which the delete sheets share (RC.11). */
export { annVisible, annAbove };

/* Where a newer mark lies over this one: there its paint is dropped, so that the colors do not mix. The <mark> stays,
   for its icon and its tap. `all`: every mark of the key. */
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

/* The mark in pieces, each told whether a newer one covers it. */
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

/**
 * A note is an entry in NoteStore, and any mark can have one. 'note' as a kind is how the first were kept. @param {any}
 * ann
 */
const isNoted = (ann) => ann.kind === 'note' || (typeof NoteStore !== 'undefined' && !!NoteStore.get(ann.groupId));
/** How it is drawn: a first note was never seen itself, so it is a highlight without a color. @param {any} ann */
const drawnKind = (ann) => (ann.kind === 'note' ? 'highlight' : ann.kind || 'highlight');

/**
 * A mark whose words are not in the text on the page: never painted over others. A dotted line in its color; without a
 * color only its note shows.
 * @param {any} ann
 */
const notHere = (ann) => {
  const seen = annVisible(ann);
  return { ...ann, kind: seen ? 'underline' : 'highlight', color: seen ? ann.color : 'blank', _approx: 1 };
};

/* The classes of a mark. `suppress` drops the paint (hl-blank), while hl-note stays for its icon. */
function markLook(ann, suppress) {
  const kind = drawnKind(ann);
  let cls = 'hl-mark';
  if (!suppress && kind !== 'highlight') cls += ' hl-' + kind;
  cls += ' hl-' + ((!suppress && ann.kind !== 'note' && ann.color) || 'blank');
  // The dotted line, or a whole verse's mark in another Bible. The sheets read these (ui/sheets/verse-tap.js marksOn).
  if (ann._approx) cls += ' hl-approx';
  if (ann._whole) cls += ' hl-whole';
  if (isNoted(ann)) cls += ' hl-note';
  return cls;
}

/* The same for one piece of a mark on the React path; first/last-segment are KEPT under a newer mark too. */
function annMarkClass(ann, isFirst, isLast, suppress) {
  let cls = markLook(ann, suppress);
  // A mark cut into pieces looks like one box: rounded only at its two ends (.hl-cont-l, .hl-cont-r).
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

/* The icon within HighlightableText, with the same markup as applyNoteIcons, so that the tap and applyActiveNoteState
   treat both alike. Drawn by React, for a splitText in React's own DOM makes it throw later. */
/**
 * The color of the first notebook of the note that has one, or null. The stores may not be there yet.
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

/**
 * The same in a chapter and in a letter.
 * @param {string[]} gids
 */
function noteIcon(gids) {
  const n = gids.length, multi = n > 1, nb = noteNotebookColor(gids[0]);
  return {
    multi,
    title: multi ? n + ' notes here' : 'Open note',
    label: multi ? 'Open ' + n + ' notes' : 'Open note',
    // A notebook's color comes before the mark's: the icon stands for the note.
    stroke: nb ? 'var(--nb-' + nb + ', var(--hl-' + nb + '))' : '',
    open(x, y) {
      if (multi && window.__showMultiNote) window.__showMultiNote(gids, x, y);
      else if (window.__openNote) window.__openNote(gids[0]);
    },
  };
}

function renderNoteIcon(segIdx, entries, hlKey) {
  const gids = entries.map((e) => e.gid);
  const { multi, title, label, stroke, open } = noteIcon(gids);
  const color = entries[0].color ? ' hl-' + entries[0].color : '';
  return (
    // W65 (sweep 2026-10-13): a named button; Enter/Space open what a tap opens, a list under the icon (renderer/icon-button.js).
    <span
      key={'ni' + segIdx}
      className={'hl-note-icon' + color + (multi ? ' hl-note-icon-badge' : '')}
      data-group-id={gids[0]}
      data-group-ids={gids.join(',')}
      data-hl-key={hlKey}
      data-count={multi ? String(gids.length) : undefined}
      title={title}
      onClick={(e) => { e.stopPropagation(); open(e.clientX, e.clientY); }}
      {...iconButtonProps(label, (e) => { const p = iconPoint(e.currentTarget); open(p.x, p.y); })}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={stroke ? { stroke } : undefined}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="8" y1="13" x2="16" y2="13" />
        <line x1="8" y1="17" x2="16" y2="17" />
      </svg>
    </span>
  );
}

/* `lines` (VerseLines.jsx): a poem's verse is cut where its lines begin too, and `arrange` sets the pieces out. */
export const HighlightableText = React.memo(/** @param {{ text: string, hlKey: string, edition?: string, beside?: boolean, lines?: { cuts: number[], title?: boolean, arrange: (parts: [number, any][]) => any } | null }} props */ function HighlightableText({ text, hlKey, edition, beside = false, lines = null }) {
  // By the version of this KEY: a change to one verse draws that verse, not the whole chapter. What changes everything
  // counts for every key.
  React.useSyncExternalStore(
    React.useCallback((cb) => AnnotationStore.subscribe(cb), []),
    () => AnnotationStore.getVersionForKey(hlKey)
  );
  // For has-note. By key as well (NoteStore._bumpKeys).
  React.useSyncExternalStore(
    React.useCallback((cb) => NoteStore.subscribe(cb), []),
    () => NoteStore.getVersionForKey(hlKey)
  );
  const annotations = AnnotationStore.get(hlKey) || [];
  if (!text) return null;
  // First find the mark's words in the text on the screen, then clamp. The same verse has other words in another
  // translation, and offsets used blindly paint the wrong ones. resolveAnchor gives null when they are not there
  // (renderer/anchor-resolve.js). What is stored never changes, so switching back restores it.
  const e = text.length;
  // A psalm's title stands over its first verse and is no part of it: a mark on the verse begins after it.
  const s = lines && /:psalms:\d+:1$/.test(hlKey) && lines.title ? lines.cuts[1] : 0;
  const valid = annotations
    .map(a => {
      const at = (window.placeOnPage || resolveAnchor)(text, a, hlKey, edition);
      // It covers every word of the verse: then the whole verse, whose signs at the ends may differ now.
      if (at) return [...text.slice(0, at.start), ...text.slice(at.end)].some(isLetterOrDigit) ? { ann: a, s: at.start, e: at.end } : { ann: a, s: 0, e };
      // Its words are not in this text, but the verse is: a mark of the whole verse is drawn over it; one on some of
      // its words becomes a dotted line under it (notHere).
      if (marksWholeVerse(hlKey, a, edition)) return { ann: { ...a, _whole: 1 }, s, e };
      // (not in the second of two Bibles: the first one shows it)
      return !beside && (annVisible(a) || isNoted(a)) ? { ann: notHere(a), s, e } : null;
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
  // The notes by the segment they END on. Several in one place share an icon.
  const noteIconsBySeg = new Map();
  if (typeof NoteStore !== 'undefined') {
    lastSegByGroup.forEach((segIdx, groupId) => {
      const note = NoteStore.get(groupId);
      if (!note) return;
      // A note over several verses has its icon only on the last.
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
        // Of the marks in this piece the newest with a paint shows. One without a paint covers nothing.
        let topVisible = null;
        for (const a of seg.active) {
          if (annVisible(a) && (!topVisible || annAbove(a, topVisible))) topVisible = a;
        }
        // The innermost first. React keys go by the outermost. moreAfter, moreBefore: the segment goes on beyond this
        // piece.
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
        // Chrome breaks a line before an inline-block, so the last word and the icon share one nowrap span (.hl-keep).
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

/* ── Marks in the DOM ── */
/* After the mark, or after the word it ends in with its closing punctuation: after "men." and not before the period
   (icon-placement.js does it for links). Never into the next line, a footnote's bubble or another icon. */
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
  // Only in [data-hl-dom]: the verses' icons are React's.
  document.querySelectorAll('[data-hl-dom] .hl-note-icon').forEach(el => el.remove());
  document.querySelectorAll('[data-hl-dom] .hl-keep').forEach(unwrap);
  // An earlier icon's splitText left the text in pieces, and applyDOMHighlights, which mends that, may skip this block
  // (annDomSig). Before the places are computed.
  document.querySelectorAll('[data-hl-dom]').forEach(c => c.normalize());
  // The last mark of a note on each page that has one, for the page beside is drawn too; and in each copy of a study
  // note (mark-keys.js): a block met again begins the note's marks anew.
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
    const { multi, title, label, stroke, open } = noteIcon(allGids);
    const container = primary.mark.closest('[data-hl-key]');
    const hlKey = container ? container.getAttribute('data-hl-key') : '';
    const colorClass = (primary.mark.className.match(/\bhl-(yellow|green|pink|red|orange|blue|purple|teal|brown|gray|cyan)\b/) || [])[0] || '';
    const icon = document.createElement('span');
    icon.className = 'hl-note-icon' + (colorClass ? ' ' + colorClass : '') + (multi ? ' hl-note-icon-badge' : '');
    icon.setAttribute('data-group-id', primary.gid);
    icon.setAttribute('data-group-ids', allGids.join(','));
    icon.setAttribute('data-hl-key', hlKey);
    if (multi) icon.setAttribute('data-count', String(entries.length));
    icon.title = title;
    icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/></svg>';
    // Inline, it beats every stylesheet rule, incl. body.light's.
    if (stroke) icon.querySelector('svg').style.stroke = stroke;
    icon.addEventListener('click', function(e) {
      e.stopPropagation();
      open(e.clientX, e.clientY);
    });
    // W65: a named button; Enter/Space open what a tap opens, a list under the icon (renderer/icon-button.js).
    makeIconButton(icon, label, function() {
      var p = iconPoint(icon);
      open(p.x, p.y);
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

/* As .hl-keep above, for the letters: the word and the icon in one nowrap span. Marks around the word are cut in two,
   each with its attributes; the text stays, so offsets hold. */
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

/* Everything the paint of a block depends on. The same as at the last paint: nothing to do. */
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
  // [data-hl-dom] in the selector, so that other blocks cost nothing.
  document.querySelectorAll('[data-hl-key][data-hl-dom]').forEach(function(container) {
    var hlKey = container.getAttribute('data-hl-key');
    var anns = marksAt(container, hlKey);

    // Skip a block whose marks are unchanged. The signature is on the block and goes with it; it is set only at the
    // end, so a paint that threw is done again.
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

    // Clamp the offsets to the text as it is now and drop the empty ones, as HighlightableText does. Then find the
    // words again, in hlDisplayText's form (anchor-view.js), mapped back to textContent. A mark whose words are nowhere
    // stays at its place as a dotted line (notHere); where the text ends before it, under the whole block.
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

      // Where a newer mark covers it, the paint goes and the <mark> stays.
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

/* Draws its children ONCE and never again: applyDOMHighlights splits and replaces nodes in there, and React would throw
   at the next change. */
export class StaticSubtree extends React.Component {
  shouldComponentUpdate() { return false; }
  render() { return this.props.children; }
}
