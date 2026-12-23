/* ═══════════════════════════════════════════════════════════════════════
   useHoldToMove — hold a card, then carry it to a new place in its column
   ═══════════════════════════════════════════════════════════════════════
   Home's cards (12-22; the gesture the one-column Home had until 11-10).
   The lifecycle is the app's one press-and-drag (press-drag.js: the
   hold, the scroll held still while a card is up, the click after a drag
   swallowed, a dead pointer stream let go). This file owns the column's
   geometry and what a carried card looks like.

   The card itself moves, no copy: it follows the finger by a transform, the
   cards it passes step aside by its height, and let go it glides into its
   slot. Then the new order is handed over and every transform is dropped
   before that order is painted. Cards may differ in height (large text).
   A card held near the top or the bottom of the screen takes the page along,
   so the first can be carried to the last place of a column taller than it.
   ═══════════════════════════════════════════════════════════════════════ */

import { createPressDrag, pickupBuzz } from '../../utils/press-drag.js';
import { dockTop, edgeScrollSpeed } from '../sheets/selection-drag.js';

const GLIDE = 'transform 200ms cubic-bezier(0.2, 0.8, 0.3, 1)';
const GLIDE_MS = 210;

/**
 * The slot a carried card is over: how many of the others have their middle above `mid`.
 * @param {{ top: number, height: number }[]} boxes @param {number} from @param {number} mid @returns {number}
 */
export function slotFor(boxes, from, mid) {
  return boxes.reduce((n, b, i) => n + (i !== from && mid > b.top + b.height / 2 ? 1 : 0), 0);
}

/**
 * Under the top bar and over the tab bar and the mini player: what of the page the reader sees while a card is up.
 * @param {Element} page @returns {{ top: number, bottom: number }}
 */
function seen(page) {
  const r = page.getBoundingClientRect(), tabs = document.querySelector('.tabbar');
  return { top: r.top, bottom: Math.min(r.bottom, dockTop(), tabs ? tabs.getBoundingClientRect().top : r.bottom) };
}

/** The carried card under the finger, wherever the page has gone since; the cards it has passed, a step out of its way. @param {any} g */
function carry(g) {
  const { els, boxes, page, stood } = g.data, from = g.idx, me = boxes[from];
  const dy = g.lastY - g.startY + (page ? page.scrollTop - stood : 0);
  els[from].style.transform = 'translateY(' + dy + 'px) scale(1.02)';
  const to = slotFor(boxes, from, me.top + dy + me.height / 2);
  if (to === g.data.to) return;
  g.data.to = to;
  const step = me.height + (boxes.length > 1 ? boxes[1].top - boxes[0].top - boxes[0].height : 0);
  els.forEach((/** @type {HTMLElement} */ el, /** @type {number} */ i) => {
    if (i === from || !el) return;
    const by = i > from && i <= to ? -step : i < from && i >= to ? step : 0;
    el.style.transition = GLIDE;
    el.style.transform = by ? 'translateY(' + by + 'px)' : '';
  });
}

/** While a card is up: held at an edge of the screen, it takes the page along. @param {any} g */
function takeAlong(g) {
  const { page } = g.data, edge = seen(page);
  let last = 0, owed = 0, moved = false;
  const tick = (/** @type {number} */ t) => {
    moved = moved || Math.abs(g.lastY - g.startY) > 12;   // one picked up near an edge waits there for the finger
    const v = moved ? edgeScrollSpeed({ y: g.lastY, ...edge, band: 72, max: 520 }) : 0;
    owed = v ? owed + v * (last ? Math.min(0.05, (t - last) / 1000) : 0) : 0;
    last = t;
    const step = Math.trunc(owed);
    if (step) { owed -= step; page.scrollTop += step; carry(g); }
    g.data.frame = requestAnimationFrame(tick);
  };
  g.data.frame = requestAnimationFrame(tick);
}

/**
 * @param {string[]} ids  the column's cards, in the order shown
 * @param {(ids: string[], id: string) => void} onMove  the new order, and the card that moved
 * @returns {{ bind: (id: string, i: number) => any, held: () => boolean }}  bind: what a card spreads on its button;
 *   held: this click only ended a hold or a drag, so it opens nothing
 */
export function useHoldToMove(ids, onMove) {
  const cards = React.useRef(/** @type {Map<string, HTMLElement>} */ (new Map()));
  const live = React.useRef({ ids, onMove });
  live.current = { ids, onMove };
  /** @type {any} */
  const drag = React.useRef(null);
  /** The drop still gliding, finished at once by a new press. @type {any} */
  const drop = React.useRef(null);
  const calm = React.useCallback(() => {
    for (const el of cards.current.values()) {
      el.style.transform = '';
      el.style.transition = '';
      el.classList.remove('is-held', 'is-lifted');
    }
  }, []);

  if (!drag.current) {
    drag.current = createPressDrag({
      holdMs: 400,
      glowMs: 140,
      onGlow: (i) => { const el = cards.current.get(live.current.ids[i]); if (el) el.classList.add('is-held'); },
      onGlowClear: () => { for (const el of cards.current.values()) el.classList.remove('is-held'); },
      onEngage: (g) => {
        const els = live.current.ids.map((id) => cards.current.get(id));
        g.data.ids = live.current.ids;
        g.data.els = els;
        g.data.boxes = els.map((el) => { const r = el ? el.getBoundingClientRect() : { top: 0, height: 0 }; return { top: r.top, height: r.height }; });
        g.data.to = g.idx;
        g.data.page = els[g.idx] ? els[g.idx].closest('.screen-scroll') : null;
        if (els[g.idx]) els[g.idx].classList.add('is-lifted');
        if (g.data.page) { g.data.stood = g.data.page.scrollTop; takeAlong(g); }
        pickupBuzz(30);
      },
      onDragMove: carry,
      onCommit: (g) => {
        cancelAnimationFrame(g.data.frame);
        const { ids: was, els, boxes, to } = g.data, from = g.idx, me = boxes[from];
        const rest = to > from ? boxes[to].top + boxes[to].height - me.height : boxes[to].top;
        els[from].style.transition = GLIDE;
        els[from].style.transform = 'translateY(' + (rest - me.top) + 'px)';
        const end = () => {
          clearTimeout(timer);
          drop.current = null;
          if (to === from) { calm(); return; }
          const next = was.filter((_, i) => i !== from);
          next.splice(to, 0, was[from]);
          live.current.onMove(next, was[from]);   // the layout effect below drops the transforms once this order is in the page
        };
        const timer = setTimeout(end, GLIDE_MS);
        drop.current = end;
      },
      onAbortDrag: (g) => { cancelAnimationFrame(g.data.frame); calm(); },
    });
  }

  const order = ids.join(' ');
  React.useLayoutEffect(calm, [order, calm]);
  React.useEffect(() => () => { drag.current.destroy(); }, []);

  return {
    bind: (id, i) => ({
      btnRef: (/** @type {HTMLElement | null} */ el) => { if (el) cards.current.set(id, el); else cards.current.delete(id); },
      onPointerDown: (/** @type {any} */ e) => {
        if (e.button) return;
        if (drop.current) drop.current();
        drag.current.start(i, e.clientX, e.clientY, e.pointerId, e.currentTarget);
      },
      onContextMenu: (/** @type {any} */ e) => e.preventDefault(),   // a long press is the hold, not Chrome's menu
      onDragStart: (/** @type {any} */ e) => e.preventDefault(),
    }),
    held: () => drag.current.suppressed(),
  };
}
