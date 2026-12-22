/* ═══════════════════════════════════════════════════════════════════════
   keep-line — a change to the page keeps the reader's line (U10.1)
   ═══════════════════════════════════════════════════════════════════════
   UX wave 3 (2026-10-22): A+ kept the same scrollTop, so the line being read
   jumped 286 px down the screen. keepReadersLine(change) notes the first block
   of text whose bottom is below the scroller's top and how far its top sits
   from there, runs the change (the --font-scale write), then scrolls so that
   block's top sits the same distance from the scroller's top again. Layout is
   read straight after the change, so nothing paints in between.

   12-22: the Matthew Study Bible's notes switch uses it too (ModeToggle.jsx), from deep in a chapter. That change draws
   the verses anew, so the block is found again by its key; a study note that went with it gives its place to the text
   before it. And the scroller is the page being read's: the strip has the chapter before it first in the document.
   ═══════════════════════════════════════════════════════════════════════ */

/** The blocks a reader's place is kept by: the reading text's own blocks. */
const BLOCKS = '[data-hl-key]';

/** The scroller of the page being read (ScreenLayout's __scrollEl), else the document's first. @param {Document} doc */
function readersScroller(doc) {
  const live = /** @type {any} */ (globalThis).__scrollEl;
  return /** @type {HTMLElement | null} */ (live && live.isConnected && live.ownerDocument === doc ? live : doc.querySelector('.screen-scroll'));
}

/**
 * Run `change` without moving the reader's line. With no scroller on the page (or no text in it) it just runs.
 * @param {() => void} change  makes its change to the page before it returns (React state: inside flushSync)
 * @param {Document} [doc]
 */
export function keepReadersLine(change, doc = document) {
  const scroller = readersScroller(doc);
  let anchor = /** @type {Element | null} */ (null);
  let offset = 0;
  /** The keys from the page's top down to the anchor's. @type {(string | null)[]} */
  const keys = [];
  if (scroller && scroller.scrollTop > 0) {
    const top = scroller.getBoundingClientRect().top;
    for (const el of scroller.querySelectorAll(BLOCKS)) {
      const r = el.getBoundingClientRect();
      if (!(r.height > 0)) continue;
      keys.push(el.getAttribute('data-hl-key'));
      if (r.bottom > top) { anchor = el; offset = r.top - top; break; }
    }
  }
  change();
  if (!scroller || !anchor || !scroller.isConnected) return;
  if (!anchor.isConnected) {
    /** @type {Map<string | null, Element>} */
    const now = new Map();
    for (const el of scroller.querySelectorAll(BLOCKS)) if (el.getBoundingClientRect().height > 0) now.set(el.getAttribute('data-hl-key'), el);
    let i = keys.length - 1;
    while (i >= 0 && !now.has(keys[i])) i -= 1;
    if (i < 0) return;
    if (i < keys.length - 1) offset = 0;   // the block itself is gone: the one before it, at the top
    anchor = /** @type {Element} */ (now.get(keys[i]));
  }
  const top = scroller.getBoundingClientRect().top;
  const moved = anchor.getBoundingClientRect().top - top - offset;
  if (Math.abs(moved) >= 1) scroller.scrollTop += moved;
}
