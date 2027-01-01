// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   listen-from — a text selection becomes LISTEN FROM HERE (2026-09-22)
   ═══════════════════════════════════════════════════════════════════════
   The live reading pane's ReadAlongHighlight registers window.__votListenFrom
   ({ has, start }) while its unit has a recording and the read-along is on
   (the place is found in the timings, which are not fetched with it off).
   This is the selection toolbar's side of it: the block the selection STARTS
   in (its data-hl-key) and the offset of that start inside the block's
   textContent — the domain the timing rows and the paint both use — so the
   voice begins at the clause the reader chose. Nothing here knows about
   audio; the pane decides.

   rs1 (2026-10-22): the selection is read as the reading text it covers
   (utils/reading-range.js). A start on a verse number is the start of its
   verse (the number sits beside the verse's block, so a selection begun on
   it offered no Listen from here), and a start on
   words with no voice (a heading, a block the pane does not own) listens from
   the first block the selection covers that has one.
   ═══════════════════════════════════════════════════════════════════════ */

import { readingRange } from './reading-range.js';

/** @returns {{ has: (hlKey: string) => boolean, start: (hlKey: string | null, offset: number | null, play?: () => any) => boolean } | null} */
function pane() {
  const lf = typeof window !== 'undefined' ? /** @type {any} */ (window).__votListenFrom : null;
  return lf && typeof lf.has === 'function' && typeof lf.start === 'function' ? lf : null;
}

/**
 * Where "listen from here" would start for this selection, or null when there
 * is nothing to offer (no pane with a recording, or the selection covers none
 * of its timed blocks).
 *
 * @param {Selection | Range | null | undefined} selection  the live selection, or a range of it
 * @returns {{ hlKey: string, offset: number | null } | null}
 */
export function listenFromTarget(selection) {
  const lf = pane();
  if (!lf || !selection) return null;
  const raw = 'rangeCount' in selection ? (selection.rangeCount ? selection.getRangeAt(0) : null) : selection;
  const covered = readingRange(raw);
  if (!covered) return null;
  const range = covered.range;
  const node = range.startContainer;
  const host = node && (node.nodeType === 3 ? node.parentElement : /** @type {Element} */ (node));
  // A study's note is keyed for its marks and has no voice.
  const timed = (/** @type {Element} */ b) => { const k = b.getAttribute('data-hl-key') || ''; return !/-[sv]\d+$/.test(k) && lf.has(k); };
  // The block the selection starts in (its own keyed element, the rows' domain) when the pane times it, else the
  // first covered block the pane times.
  let block = host && typeof host.closest === 'function' ? host.closest('[data-hl-key]') : null;
  if (!block || !timed(block)) block = covered.blocks.find(timed) || null;
  const hlKey = block ? block.getAttribute('data-hl-key') : null;
  if (!block || !hlKey) return null;
  if (block.closest('.is-beside')) return { hlKey, offset: null };   // the second of two Bibles has other words than the voice
  let offset = 0;
  if (block.contains(range.startContainer)) {
    try {
      const upTo = /** @type {Document} */ (block.ownerDocument).createRange();
      upTo.setStart(block, 0);
      upTo.setEnd(range.startContainer, range.startOffset);
      offset = upTo.toString().length;
    } catch (_e) { /* a boundary outside the block: its first clause */ }
  }
  return { hlKey, offset };
}

/** How often he has sent the voice to a place of his own: with that he has chosen it anew (auto scroll asks, use-autoscroll.js). */
export let listensFrom = 0;

/**
 * Act on a target listenFromTarget gave: the pane starts (or seeks) the unit
 * at the chosen clause. The toolbar keeps the target it offered, so the tap
 * does not depend on the selection surviving the press.
 *
 * @param {{ hlKey: string | null, offset: number | null } | null | undefined} target  no key: the first block on screen
 * @param {(() => any)[]} play one at most: starts the recording in place of the page's own Listen (a plan's day from here)
 * @returns {boolean} false when there was nothing to start
 */
export function startListenFrom(target, ...play) {
  const lf = pane();
  listensFrom += 1;
  return !!(target && lf && lf.start(target.hlKey, target.offset, ...play));
}
