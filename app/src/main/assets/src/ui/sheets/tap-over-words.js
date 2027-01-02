// @ts-check
/* On an iPhone or iPad before iOS 26 a tap over chosen words is the phone's own, for its Copy menu, also where a sheet or a
   bar lies over them: the page hears the finger and no click. So a button there is pressed by the page itself. */

/** A newer Safari sends its own click there. (Told by what it can do: both came with iOS 26.) */
const clicksThere = () => window.CSS.supports('anchor-name', '--a');
/** What a press is: it rests this long at most, and moves this far (further, and it has scrolled the sheet). */
const PRESS_MS = 500;
const PRESS_PX = 10;
/** The handles at the words' ends take a finger this far beyond them. */
const HANDLE_PX = 24;
const PRESSED = 'button, a[href], [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="menuitem"]';

/** @returns {() => void} lets go again */
export function tapsOverWords() {
  /** @type {{ x: number, y: number, at: number } | null} */
  let from = null;
  const onStart = (/** @type {TouchEvent} */ e) => {
    const t = e.touches[0];
    from = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
  };
  // The last to hear the lift, as the browser's own click comes after it. But within the lift: a moment later Safari gives
  // the field a press opens (Note) no keyboard.
  const onEnd = (/** @type {TouchEvent} */ e) => {
    const was = from, t = e.changedTouches[0], at = /** @type {Element} */ (e.target);
    from = null;
    const on = was && e.cancelable && !e.defaultPrevented && at.closest ? at.closest(PRESSED) : null;
    if (!was || !on || e.timeStamp - was.at > PRESS_MS || Math.hypot(t.clientX - was.x, t.clientY - was.y) > PRESS_PX) return;
    const sel = window.getSelection(), words = sel && !sel.isCollapsed && sel.rangeCount ? sel.getRangeAt(0) : null;
    if (!words || words.intersectsNode(on)) return;
    const r = words.getBoundingClientRect();
    if (t.clientY < r.top - HANDLE_PX || t.clientY > r.bottom + HANDLE_PX || clicksThere()) return;
    e.preventDefault();
    on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: t.clientX, clientY: t.clientY }));
  };
  window.addEventListener('touchstart', onStart, { passive: true });
  window.addEventListener('touchend', onEnd, { passive: false });
  return () => {
    window.removeEventListener('touchstart', onStart);
    window.removeEventListener('touchend', onEnd);
  };
}
