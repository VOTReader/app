/* The one handle of every bottom sheet: the pill and the × at its upper left are both real buttons that close it, as
   some readers don't know the pill. ‹ means only Back, × closes a sheet, ⌄ puts the full player away. */

import { IconFrame } from './UiIcon.jsx';

/** U06.8: a downward drag this far closes the sheet, or a quicker flick (px per ms) of any length past a few px. */
export const DRAG_CLOSE_PX = 64;
export const FLING_PX_PER_MS = 0.5;

/**
 * Dragged down, the pill carries the sheet; let go far enough down, or flicked, it closes, else it settles back.
 * `sheetOf` names what moves, when it isn't the sheet two levels above the handle (the full player's header, the
 * Answers sheets' head).
 * @param {() => void} onClose
 * @param {(target: HTMLElement) => HTMLElement | null} [sheetOf]
 */
export function useDragToClose(onClose, sheetOf) {
  const drag = React.useRef(/** @type {{ y: number, t: number, dy: number, sheet: HTMLElement | null, id: number } | null} */ (null));
  const moved = React.useRef(false);
  const onPointerDown = (/** @type {any} */ e) => {
    const row = e.currentTarget.parentElement;
    const sheet = sheetOf ? sheetOf(e.currentTarget) : row ? row.parentElement : null;
    drag.current = { y: e.clientY, t: performance.now(), dy: 0, sheet, id: e.pointerId };
    moved.current = false;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_e) { /* a synthetic pointer */ }
  };
  const onPointerMove = (/** @type {any} */ e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    d.dy = Math.max(0, e.clientY - d.y);
    if (d.dy > 4) moved.current = true;
    if (d.sheet) { d.sheet.style.transition = 'none'; d.sheet.style.transform = 'translateY(' + d.dy + 'px)'; }
  };
  const end = (/** @type {any} */ e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    drag.current = null;
    const ms = Math.max(1, performance.now() - d.t);
    const close = d.dy >= DRAG_CLOSE_PX || (d.dy > 12 && d.dy / ms >= FLING_PX_PER_MS);
    if (d.sheet) { d.sheet.style.transition = ''; d.sheet.style.transform = ''; }
    if (close) onClose();
  };
  // A drag that settled back is not a tap: the click after it must not close the sheet.
  const onClick = () => { if (moved.current) { moved.current = false; return; } onClose(); };
  return { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end, onClick };
}

/**
 * The bar alone, over a sheet's own padding, for a sheet with its own head and way out. Not for a screen reader.
 * @param {{ onClose: () => void }} props
 */
export function SheetGrab({ onClose }) {
  const grab = useDragToClose(onClose, (bar) => bar.parentElement);
  return <div className="sheet-grab" aria-hidden="true" {...grab}><span className="sheet-handle-bar" /></div>;
}

/** The default close glyph: the same 24-unit × path the Answers sheets draw (AnswersParts ANS_ICONS.close). */
function CloseX() {
  return (
    <IconFrame w="1.8" cap size="22">
      <path d="M6 6l12 12M18 6L6 18" />
    </IconFrame>
  );
}

/* `glyph`: what the button draws in place of ×. */
/* `sheetOf`: as above. */
/** @param {{ onClose: () => void, glyph?: any, sheetOf?: (target: HTMLElement) => HTMLElement | null }} props */
export function SheetHandle({ onClose, glyph, sheetOf }) {
  const grab = useDragToClose(onClose, sheetOf);
  return (
    <div className="sheet-handle-row">
      <button type="button" className="sheet-handle-back" onClick={onClose} aria-label="Close">
        {glyph || <CloseX />}
      </button>
      {/* Out of the accessibility tree: × is the ONE Close there, or it would be said twice. */}
      <button type="button" className="sheet-handle-grab" {...grab} aria-hidden="true" tabIndex={-1}>
        <span className="sheet-handle-bar" />
      </button>
    </div>
  );
}
