/* A slider the page can be scrolled past.
   A browser moves a range input the moment a finger lands on it, before anyone knows whether the finger is after the
   slider or after the page: a thumb that began a scroll there left it where it had touched ("11 minutes a day" became 74).
   So what a finger sets counts once it goes sideways, or lifts where it came down; when the touch turns out to be a scroll
   (pointercancel) nothing was set. A mouse and the keys set at once.
   `settle`: what is set also waits for the hand to lift, and `at` runs ahead of it: the text size, which moves the page
   under the finger that sets it. */

/** Where a hand came down, and whether it is sliding: a mouse from the start, a finger once it goes sideways.
 *  @typedef {{ x: number, y: number, on: boolean, to?: number }} Press */
/** @param {any} e @returns {Press} */
export const pressAt = (e) => ({ x: e.clientX, y: e.clientY, on: e.pointerType !== 'touch' });
/** @param {Press | null} p @param {any} e @returns {boolean} */
export const isSliding = (p, e) => !!p && (p.on = p.on || Math.abs(e.clientX - p.x) > Math.max(4, Math.abs(e.clientY - p.y)));

/** @param {number} value @param {(value: number) => void} onPick @param {boolean} [settle]
 *  @returns {{ at: number, held: boolean, bind: Record<string, (e: any) => void> }}
 *    at: what the slider shows; held: `at` is not picked yet; bind: goes on the input */
export function useSlider(value, onPick, settle) {
  const [ahead, setAhead] = React.useState(/** @type {number | null} */ (null));
  const press = React.useRef(/** @type {Press | null} */ (null));
  const end = (/** @type {any} */ e) => {
    const p = press.current;
    press.current = null;
    if (p && p.to != null && (p.on || e.type === 'pointerup')) onPick(p.to);
    setAhead(null);
  };
  return { at: ahead ?? value, held: ahead !== null, bind: {
    onPointerDown: (e) => {
      press.current = pressAt(e);
      // A mouse let go beside the slider is heard too: by the window. Captured, it moves nothing in Safari's engine.
      if (press.current.on) window.addEventListener('pointerup', end, { once: true });
    },
    onPointerMove: (e) => { isSliding(press.current, e); },
    onPointerUp: end,
    onPointerCancel: end,
    onChange: (e) => {
      const p = press.current, to = Number(e.target.value);
      if (!p || (p.on && !settle)) { if (p) delete p.to; onPick(to); return; }
      p.to = to;
      if (p.on) setAhead(to);
    },
  } };
}
