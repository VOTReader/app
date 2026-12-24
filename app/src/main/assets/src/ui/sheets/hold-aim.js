// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   hold-aim — wherever on a line a finger holds, Chrome finds the word (2026-12-24)
   ═══════════════════════════════════════════════════════════════════════
   A hold in a letter gave words without handles one time in five (Chrome 133). Chrome on Android takes a hold to the place
   between two letters nearest the finger. Right of the middle of a word's last letter that place is behind the word: it finds
   a space there, and chooses nothing. Between two lines it chooses nothing now and then. The page then chose the word itself
   (verse-tap.js), but handles come only with a choice Chrome made; no call from a page brings them.

   So the word goes to the finger before Chrome looks. AIM_MS into a hold that would miss, the block of text moves by the few
   px that lack, and a filter moves its picture back by as many: a transform moves what is seen and what is touched, a
   filter's offset only what is seen. Nothing on the screen changes (Chrome 133: not one pixel), and the word Chrome then
   chooses has its own two handles, magnifier and drag. All is put back when Chrome's menu event comes, which is right after
   its choice, or when the finger lifts, moves or scrolls.
   A phone too busy to be in time leaves the word to verse-tap.js, as before. An iPhone finds the word by itself.
   ═══════════════════════════════════════════════════════════════════════ */

import { appleTouch } from './selection-drag.js';
import { wordHeld } from './verse-tap.js';

/** How long a finger rests before the word is brought to it (ms): longer than a tap, well before Chrome looks (400, and
 *  300 where a reader set the shortest touch-and-hold delay there is). */
export const AIM_MS = 150;
/** A finger that moved this far (px) is no hold. */
const MOVED = 10;

/** Bring the word at (x, y) under the finger, its picture staying where it is. Null when Chrome finds the word as it is, or
 *  there is none. @param {Element | null} target @param {number} x @param {number} y @returns {(() => void) | null} puts it back */
export function aimHold(target, x, y) {
  // A footnote's number takes a tap 14 px around itself, over the letters beside it. A hold there means the words.
  const num = /** @type {HTMLElement | null} */ (target && (target.matches('.fn-tap') ? target.parentElement : target.closest('.fn-ref')));
  const through = num ? num.style.pointerEvents : '', shut = () => { if (num) num.style.pointerEvents = through; };
  if (num) num.style.pointerEvents = 'none';
  const held = wordHeld(num ? num.parentElement : target, x, y);
  const moved = held && held.aim ? shift(held.node, held.aim.x - x, held.aim.y - y) : null;
  if (!held || !(num || moved)) { shut(); return null; }
  return () => { if (moved) moved(); shut(); };
}

/** Put what stands (byX, byY) away from the finger under it, in the block `node` is in; the picture stays.
 *  @param {Node} node @param {number} byX @param {number} byY @returns {(() => void) | null} puts it back */
function shift(node, byX, byY) {
  let block = node.parentElement;
  while (block && /^(inline|contents)$/.test(getComputedStyle(block).display)) block = block.parentElement;
  if (!block || !block.closest('.screen-scroll') || block.matches('.screen-scroll')) return null;
  const cs = getComputedStyle(block);
  if (cs.transform !== 'none' || cs.filter !== 'none' || /[1-9]/.test(cs.transitionDuration)) return null;
  // Whole device pixels, or the letters would be drawn anew.
  const dpr = window.devicePixelRatio || 1, whole = (/** @type {number} */ v) => Math.round(v * dpr) / dpr;
  const dx = whole(byX), dy = whole(byY), far = 100 + Math.abs(dx);   // far: room for the move, and for what hangs out of the block
  // Only what shows is drawn through the filter: a paragraph can be many screens long.
  const box = block.getBoundingClientRect(), from = Math.max(-far, -far - box.top), to = Math.min(box.height + far, window.innerHeight + far - box.top);
  const holder = document.createElement('div');
  holder.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="hold-aim" filterUnits="userSpaceOnUse" x="${-far}" y="${from}" width="${box.width + 2 * far}" height="${to - from}" color-interpolation-filters="sRGB"><feOffset dx="${dx}" dy="${dy}"/></filter></svg>`;
  const svg = /** @type {Element} */ (holder.firstChild), style = block.style, was = [style.transform, style.filter];
  document.body.appendChild(svg);
  style.transform = `translate(${-dx}px, ${-dy}px)`;
  style.filter = 'url(#hold-aim)';
  return () => { [style.transform, style.filter] = was; svg.remove(); };
}

/** Listen for holds. Returns stop(). @param {Document} [doc] */
export function startHoldAim(doc = document) {
  if (appleTouch(doc.defaultView || window)) return () => {};
  let timer = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined), x = 0, y = 0;
  let back = /** @type {(() => void) | null} */ (null);
  const over = () => { clearTimeout(timer); if (back) back(); back = null; };
  // By the touch, not the pointer: Chrome moves a pointerdown onto what can be tapped near the finger (a footnote's number).
  const onDown = (/** @type {TouchEvent} */ e) => {
    over();
    if (e.touches.length !== 1) return;
    x = e.touches[0].clientX; y = e.touches[0].clientY;
    timer = setTimeout(() => { back = aimHold(doc.elementFromPoint(x, y), x, y); }, AIM_MS);
  };
  const onMove = (/** @type {TouchEvent} */ e) => { const t = e.touches[0]; if (t && Math.hypot(t.clientX - x, t.clientY - y) > MOVED) over(); };
  const how = { capture: true, passive: true }, ends = ['touchend', 'touchcancel', 'pointercancel', 'contextmenu', 'scroll'];
  doc.addEventListener('touchstart', onDown, how);
  doc.addEventListener('touchmove', onMove, how);
  for (const t of ends) doc.addEventListener(t, over, how);
  return () => {
    over();
    doc.removeEventListener('touchstart', onDown, how);
    doc.removeEventListener('touchmove', onMove, how);
    for (const t of ends) doc.removeEventListener(t, over, how);
  };
}
