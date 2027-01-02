// @ts-check
/* On an iPhone or iPad a tap over chosen words is the phone's own, for its Copy menu, also where a sheet or a bar lies
   over them: the page hears the finger and no click. So a button there is pressed by the page itself. */

/** What a press is: it rests this long at most, and moves this far (further, and it has scrolled the sheet). */
const PRESS_MS = 500;
const PRESS_PX = 10;
/** The handles at the words' ends take a finger this far beyond them. */
const HANDLE_PX = 24;
const PRESSED = 'button, a[href], [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="menuitem"]';

/** @param {Document} doc @returns {() => void} lets go again */
export function tapsOverWords(doc) {
  /** @type {{ x: number, y: number, at: number } | null} */
  let from = null;
  const onStart = (/** @type {TouchEvent} */ e) => {
    const t = e.touches[0];
    from = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
  };
  const onEnd = (/** @type {TouchEvent} */ e) => {
    const was = from, t = e.changedTouches[0], at = /** @type {Element} */ (e.target);
    from = null;
    const on = was && e.cancelable && at.closest ? at.closest(PRESSED) : null;
    if (!was || !on || e.timeStamp - was.at > PRESS_MS || Math.hypot(t.clientX - was.x, t.clientY - was.y) > PRESS_PX) return;
    const sel = window.getSelection(), words = sel && !sel.isCollapsed && sel.rangeCount ? sel.getRangeAt(0) : null;
    if (!words || words.intersectsNode(on)) return;
    const r = words.getBoundingClientRect();
    if (t.clientY < r.top - HANDLE_PX || t.clientY > r.bottom + HANDLE_PX) return;
    e.preventDefault();
    // As the browser's own click: once the lift is through. (Safari still counts it as his tap, so it may share, copy and play.)
    setTimeout(() => on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: t.clientX, clientY: t.clientY })), 0);
  };
  doc.addEventListener('touchstart', onStart, { capture: true, passive: true });
  doc.addEventListener('touchend', onEnd, { capture: true, passive: false });
  return () => {
    doc.removeEventListener('touchstart', onStart, true);
    doc.removeEventListener('touchend', onEnd, true);
  };
}
