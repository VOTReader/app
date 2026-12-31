/* ═══════════════════════════════════════════════════════════════════════
   usePanelLayout — where the panel stands, and the room the web makes for it.
   Cluster F (bundle-d), used by ui/screens/ScriptureWebScreen.jsx.
   ═══════════════════════════════════════════════════════════════════════

   One panel at a time (a thread, a verse, the list, Filters): docked at the
   right of a wide root, at the foot of an upright one. It never lies over the
   web: the web is drawn in what it leaves (web-frame areaOf), and the page's
   own controls keep to the same box (.sw-area), so opening one narrows the
   whole picture instead of hiding half of it.

   Every number is read from the ROOT's own box (a rotated phone is a wide
   screen whatever the media queries say, the reason .sw-narrow keys off
   clientWidth). An unmeasured root (width 0: before layout, or jsdom) has no
   layout: nothing is covered and nothing moves. */

/** The root width below which the panel is a sheet at the foot (Q12). */
export const SHEET_BELOW = 560;
/** ...but a phone on its side has no height to share (an iPhone SE in Safari, 553 x 375: the web kept no thread). */
const COMPACT_SHEET_BELOW = 480;
/** What the web's top row takes: Back, the switch and the ⋯. */
const TOP_ROW = 374;
/** An upright root (a tablet held up) this narrow has no width to share either: its panel is the sheet. */
export const UPRIGHT_SHEET_BELOW = 1000;

/**
 * @typedef {{ w: number, h: number, compact: boolean, narrow: boolean, sheet: boolean,
 *   tight: boolean, panelW: number, sheetH: number, gutter: number }} PanelLayout
 *   tight: docked, and what is left is too narrow for the web's top row: the switch gives way (app.css)
 */

/**
 * The panel's layout for a root of w x h CSS px, or null for an unmeasured root.
 * Docked, the panel is a comfortable column to read a verse in and no wider: on a phone held sideways
 * 43 % of the width between 280 and 380, elsewhere 36 % between 400 and 560. The rest is the web's.
 * @param {number} w @param {number} h
 * @returns {PanelLayout | null}
 */
export function panelLayout(w, h) {
  if (!(w > 0) || !(h > 0)) return null;
  const compact = h <= 500;
  const sheet = w < (compact ? COMPACT_SHEET_BELOW : SHEET_BELOW) || (h > w && w < UPRIGHT_SHEET_BELOW);
  const panelW = sheet ? w : Math.round(compact ? Math.min(380, Math.max(280, 0.43 * w)) : Math.min(560, Math.max(400, 0.36 * w)));
  // the sheet: half of an upright root, never taller than a comfortable read
  const sheetH = sheet ? Math.round(Math.min(0.5 * h, 560)) : 0;
  return { w, h, compact, narrow: w <= SHEET_BELOW, sheet, tight: !sheet && w - panelW < TOP_ROW, panelW, sheetH, gutter: compact ? 16 : 24 };
}

/**
 * What the panel takes of the root, CSS px.
 * @param {PanelLayout | null} layout @param {boolean} open
 * @returns {{ right: number, bottom: number }}
 */
export function coverOf(layout, open) {
  if (!layout || !open) return { right: 0, bottom: 0 };
  return layout.sheet ? { right: 0, bottom: layout.sheetH } : { right: layout.panelW, bottom: 0 };
}

/**
 * The root's measured size as a layout (state: the render reads it). Reattaches when the root element
 * changes (the no-WebGL list unmounts it; Try again mounts a new one).
 * @param {{ current: HTMLElement | null }} wrapRef
 * @returns {{ layout: PanelLayout | null }}
 */
export function usePanelLayout(wrapRef) {
  const [size, setSize] = React.useState({ w: 0, h: 0 });
  const watchRef = React.useRef(/** @type {{ el: HTMLElement, stop: () => void } | null} */ (null));
  React.useEffect(() => {
    const el = wrapRef.current;
    const cur = watchRef.current;
    if (cur && cur.el === el) return;
    if (cur) cur.stop();
    watchRef.current = null;
    if (!el) return;
    const read = () => {
      const w = el.clientWidth, h = el.clientHeight;
      setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    };
    read();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(read) : null;
    if (ro) ro.observe(el);
    window.addEventListener('resize', read);
    watchRef.current = { el, stop: () => { if (ro) ro.disconnect(); window.removeEventListener('resize', read); } };
  });
  React.useEffect(() => () => { if (watchRef.current) watchRef.current.stop(); watchRef.current = null; }, []);
  const layout = React.useMemo(() => panelLayout(size.w, size.h), [size.w, size.h]);
  return { layout };
}

/**
 * Tell the camera what the panel takes (use-web-camera.js coverTo), and give the panel its size as
 * --sw-panel-w and --sw-sheet-h on the root. Runs before the browser paints, so a panel that has just
 * mounted starts its slide off the edge. A root that changed size under an open panel is told at once.
 * @param {{ layout: PanelLayout | null, open: boolean, wrapRef: { current: HTMLElement | null },
 *   coverTo: (cover: { right: number, bottom: number }, jump?: boolean) => void }} p
 */
export function usePanelCover({ layout, open, coverTo, wrapRef }) {
  const wasRef = React.useRef(/** @type {PanelLayout | null} */ (null));
  React.useLayoutEffect(() => {
    if (!layout) return;
    const el = wrapRef.current;
    if (el) {
      el.style.setProperty('--sw-panel-w', layout.panelW + 'px');
      el.style.setProperty('--sw-sheet-h', layout.sheetH + 'px');
    }
    const resized = !!wasRef.current && wasRef.current !== layout;
    wasRef.current = layout;
    coverTo(coverOf(layout, open), resized);
  });
}

/**
 * Put the page's own chrome and the panel where the cover is this frame: the chrome's box (.sw-area) is
 * the view's own, and the panel stands as far off its place as the web has still to give.
 * @param {HTMLElement | null} root @param {HTMLElement | null} area
 * @param {{ right: number, bottom: number }} now @param {{ right: number, bottom: number }} to
 */
export function paintCover(root, area, now, to) {
  if (area) {
    area.style.right = now.right > 0 ? now.right + 'px' : '';
    area.style.bottom = now.bottom > 0 ? now.bottom + 'px' : '';
    // what is left of the glass's own insets (a turned phone's keyboard) once the panel has its part
    area.style.setProperty('--sw-cover-right', now.right + 'px');
  }
  if (!root) return;
  const dx = Math.max(0, to.right - now.right), dy = Math.max(0, to.bottom - now.bottom);
  const off = dx > 0.25 || dy > 0.25 ? 'translate(' + dx + 'px,' + dy + 'px)' : '';
  for (const el of root.querySelectorAll('.sw-panel, .sw-filter-sheet')) /** @type {HTMLElement} */ (el).style.transform = off;
}
