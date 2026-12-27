/* ═══════════════════════════════════════════════════════════════════════
   reader-hand — the reader's own hand on a reading page (search200 UX B1)
   ═══════════════════════════════════════════════════════════════════════
   And the one way to listen for a finger, a wheel or a key wherever something
   waits for them: hearAll, with the lists of what to listen for. DOM events
   only; each watch keeps its own last-hand time and nothing else.

   A drag, a wheel, the scrollbar or a scroll key moves the page by the
   reader's hand. A tap is not (the find pill's next and a link jump the
   page from a tap), and nor is a scroll with no hand near it (a search
   jump, a restore, autoscroll, read-along's follow). The end of a search
   look asks: the place a hit opened records nothing until the reader reads
   it, and their own scroll says they are.
   ═══════════════════════════════════════════════════════════════════════ */

/** A scroll this soon after the hand is the hand's (a fling's momentum included, once it has counted). */
export const READER_SCROLL_MS = 1000;
/** The events that carry the hand. Listened for in the capture phase, passive. */
export const READER_HANDS = ['touchmove', 'wheel', 'pointerdown', 'keydown'];
/** Every way a hand comes to the page: at the first of them the page is the reader's. */
export const HAND_DOWN = ['touchstart', 'pointerdown', 'wheel', 'keydown'];
/** A finger comes, and goes. */
export const FINGER = ['touchstart', 'touchend', 'touchcancel'];
/** A finger or a wheel moves the page. */
export const PAGE_MOVED = ['touchmove', 'wheel'];

/**
 * Calls `fn` at each event of those types on `on`, on its way down, until what this returns is called. `capture` false:
 * on its way up, so not where something in between keeps the event to itself.
 * @param {any} on @param {readonly string[]} types @param {(e: any) => void} fn @param {boolean} [capture]
 * @returns {() => void}
 */
export function hearAll(on, types, fn, capture = true) {
  types.forEach((t) => on.addEventListener(t, fn, { capture, passive: true }));
  return () => types.forEach((t) => on.removeEventListener(t, fn, { capture }));
}
const SCROLL_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ', 'Spacebar']);

/**
 * The live reading page's scroller: a .screen-scroll outside a peek clone ([inert]).
 * @param {any} el
 * @returns {boolean}
 */
export function isReadingScroller(el) {
  return !!el && el.nodeType === 1 && el.classList.contains('screen-scroll') && !el.closest('[inert]');
}

/**
 * Whether `e` is the reader's hand on the page.
 * @param {Event} e
 * @param {Element | null} scroller  the page's scroller; null takes any live reading scroller
 * @returns {boolean}
 */
export function isReaderHand(e, scroller) {
  if (e.type === 'touchmove' || e.type === 'wheel') return true;
  // The scrollbar is the scroller's own.
  if (e.type === 'pointerdown') return scroller ? e.target === scroller : isReadingScroller(e.target);
  if (e.type !== 'keydown' || !SCROLL_KEYS.has(/** @type {KeyboardEvent} */ (e).key)) return false;
  const t = /** @type {HTMLElement | null} */ (e.target);
  return !(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
}

/**
 * Calls `onReaderScroll` for each scroll of the page that comes within
 * READER_SCROLL_MS of the reader's hand. `scroller` null watches every live
 * reading scroller (the document captures their scrolls; scroll does not bubble).
 * @param {Element | null} scroller
 * @param {() => void} onReaderScroll
 * @returns {() => void} stops watching
 */
export function watchReaderScroll(scroller, onReaderScroll) {
  let handAt = -Infinity;
  const onHand = (/** @type {Event} */ e) => { if (isReaderHand(e, scroller)) handAt = Date.now(); };
  const onScroll = (/** @type {Event} */ e) => {
    if (!scroller && !isReadingScroller(e.target)) return;
    if (Date.now() - handAt < READER_SCROLL_MS) onReaderScroll();
  };
  const scrollTarget = scroller || document;
  const scrollCapture = !scroller;
  const deaf = hearAll(document, READER_HANDS, onHand);
  scrollTarget.addEventListener('scroll', onScroll, { capture: scrollCapture, passive: true });
  return () => {
    deaf();
    scrollTarget.removeEventListener('scroll', onScroll, scrollCapture);
  };
}
