/* The pan, pinch, tap and wheel of the Scripture Web. Nothing per frame touches React state: the camera and the view
   are read fresh through `deps`, and only the pointers are kept here. */

import { prefersReducedMotion } from '../../utils/reduced-motion.js';

/**
 * The chrome a gesture leaves alone: `down` starts no drag on it, and `wheel` lets a panel scroll itself. The bare
 * `input` covers a control outside any `.sw-*` wrapper. `.sw-legend` and `.sw-credit` are not listed: they take no
 * pointer events.
 */
export const SW_CHROME_SELECTOR =
  '.sw-controls, .sw-topbar, .sw-sheet, .sw-tip, .sw-list, .sw-goto, .sw-filter-sheet, .sw-filter-pill, .sw-first-line, .sw-guide, .sw-guide-shade, '
  + 'button, input, select, textarea';

/** True when `target` is the chrome itself, or nested inside it. */
export function isChromeTarget(target) {
  return !!(target && target.closest && target.closest(SW_CHROME_SELECTOR));
}

/**
 * The press that closes a box or a menu lying over the web is spent on that: its tap opens nothing there. It can still
 * begin a drag, a pinch or a double tap.
 * @param {any} e
 * @param {HTMLElement | null} root
 */
export function spendPress(e, root) {
  e.spent = !!root && root.contains(e.target) && !isChromeTarget(e.target);
}

/* How far a pointer may wander, CSS px, and still be a tap: a fingertip is wide and trembles, a mouse barely moves.
   Inside it the camera holds still; past it the pan catches up to the finger in one step. */
const SLOP = { mouse: 3, pen: 6, touch: 10 };
/** The slop for a pointer type; an unknown one is treated as a finger. */
export function slopFor(pointerType) {
  return SLOP[pointerType] || SLOP.touch;
}
/**
 * A second tap is a double only this soon after the first, and this close to it, CSS px: two quick taps on two
 * different lines are two choices.
 */
export const DOUBLE_TAP_MS = 300;
/** How long a still press is held before it is a long press (handlers().hold), ms. */
export const LONG_PRESS_MS = 500;
export const DOUBLE_TAP_PX = 24;
/**
 * One wheel line in CSS px (deltaMode 1, Firefox's mouse wheel), and the most one event counts for, so a page-mode
 * notch is not a leap.
 */
const WHEEL_LINE_PX = 16;
const WHEEL_MAX_PX = 300;
/* A drag let go while moving glides on and slows. The speed is read over the last FLING_WINDOW_MS before the lift,
   decays with FLING_TAU_MS and stops under FLING_STOP (CSS px per ms). None under reduced motion. */
const FLING_WINDOW_MS = 100;
const FLING_MIN = 0.35;
const FLING_STOP = 0.02;
const FLING_TAU_MS = 325;

/**
 * Wires pan/pinch/tap/double-tap/wheel-zoom onto `el`.
 * @param {HTMLElement} el
 * @param {{
 * loc: (e: PointerEvent) => {x:number, y:number},
 * dpr: () => number,
 * cam: () => {x:number, y?:number, ppv:number, total:number},
 * camFor?: (yDevice:number) => {x:number, y?:number, ppv:number, total:number},
 * live?: () => void,
 * view: () => {W:number, H:number, DPR:number},
 * handlers: () => {hover:Function, tap:Function, doubleTap:Function, leave?:Function, snapshot?:() => (() => void), hold?:(x: number, y: number) => boolean},
 * schedule: () => void, maxZoom: (cam?:object) => number, clampCamera: (cam:object, width:number, maxZoom:number,
 * yf?:object) => void, zoomAbout: (cam:object, width:number, x:number, factor:number, maxZoom:number, yf?:object,
 * anchorY?:number) => void, xToVerse: (cam:object, width:number, x:number) => number, yFrame?: (cam:object) =>
 * (object|null), lift?: (xCss:number, yCss:number) => (((yCss:number) => void)|null), animate?: (step:(ms:number) =>
 * (boolean|void), onEnd?:((arrived:boolean) => void)|null) => (() => void), reduceMotion?: () => boolean,
 * }} deps
 * @returns {() => void} detach
 */
export function attachWebGestures(el, deps) {
  const { loc, dpr, cam, view, handlers, schedule, maxZoom, clampCamera, zoomAbout, xToVerse } = deps;
  // The camera under the pointer: My Web's rails have one each (deps.camFor, device px); the canon web has one for all.
  const camAt = (yCss) => (deps.camFor ? deps.camFor(yCss * dpr()) : cam());
  // The frame a camera moves its y inside (geometry.YFrame); a My Web rail has none, and its y stays 0. The picture
  // follows the finger, so y (device px) grows with dy.
  const yFrameOf = (c) => (deps.yFrame ? deps.yFrame(c) : null);
  const pointers = new Map();
  // drag: the one pointer that pans; pinch: the two that zoom (their ids); lastTap: the first tap of a possible double,
  // with the undo of what it opened
  let drag = null, pinch = null, moved = false, lastTap = null;
  // pressed: the control last pressed; stray: the press now down is the second tap of a double on it, and it had gone
  let pressed = null, stray = false;
  // caught: the press now down stopped a glide, which is no tap, and no first tap of a double
  let caught = false;
  // the running fling's stop (deps.animate's), or null
  let stopFling = null;
  const endFling = () => { if (stopFling) { const stop = stopFling; stopFling = null; stop(); } };
  /** Where the dragging pointer was over the last FLING_WINDOW_MS, for the speed it lifts at. */
  const sample = (d, pt) => {
    const t = performance.now();
    d.samples.push({ t, x: pt.x, y: pt.y });
    while (d.samples.length > 2 && t - d.samples[0].t > FLING_WINDOW_MS) d.samples.shift();
  };
  const fling = (d) => {
    if (!deps.animate || (deps.reduceMotion || prefersReducedMotion)() || d.samples.length < 2) return;
    const last = d.samples[d.samples.length - 1], first = d.samples[0];
    const span = last.t - first.t;
    if (span <= 0) return;
    let vx = (last.x - first.x) / span, vy = (last.y - first.y) / span;
    if (Math.hypot(vx, vy) < FLING_MIN) return;
    const c = d.cam;
    const stop = deps.animate((ms) => {
      const yf = yFrameOf(c);
      const k = Math.exp(-ms / FLING_TAU_MS);
      // the travel this frame: the decaying speed's integral over it
      const tx = vx * FLING_TAU_MS * (1 - k), ty = vy * FLING_TAU_MS * (1 - k);
      const bx = c.x, by = c.y;
      c.x -= (tx * dpr()) / c.ppv;
      if (yf) c.y = (c.y > 0 ? c.y : 0) + ty * dpr();
      clampCamera(c, view().W, maxZoom(c), yf);
      vx *= k; vy *= k;
      if (deps.live) deps.live();
      return Math.hypot(vx, vy) >= FLING_STOP && (c.x !== bx || c.y !== by);
    }, () => { if (stopFling === stop) stopFling = null; });
    stopFling = stop;
  };

  /**
   * The first two fingers still down pinch; a third steers nothing. If one of the two lifts while it is down, it and
   * the one left pinch on from where they are.
   */
  const seedPinch = () => {
    const ids = Array.from(pointers.keys()).slice(0, 2);
    const p = pointers.get(ids[0]), q = pointers.get(ids[1]);
    const mid = (p.x + q.x) / 2;
    const pc = camAt((p.y + q.y) / 2);
    pinch = { ids, d: Math.hypot(p.x - q.x, p.y - q.y), ppv: pc.ppv, y: pc.y > 0 ? pc.y : 0, cam: pc,
              mid, midY: (p.y + q.y) / 2, verse: xToVerse(pc, view().W, mid * dpr()) };
    drag = null;
    // a second finger down means this press is no tap
    moved = true;
  };

  /**
   * Whether this is the second tap of a double: close to the first and soon after it, by the finger's own clock, as the
   * page can come to it late.
   */
  const second = (e, first) => !!first && e.timeStamp - first.e.timeStamp < DOUBLE_TAP_MS
    && Math.hypot(e.clientX - first.e.clientX, e.clientY - first.e.clientY) <= DOUBLE_TAP_PX;

  /**
   * The second tap of a double on the web takes back what the first one opened, and only zooms; on My Web, the rail
   * under the finger. Answers whether it was one.
   */
  const doubled = (e) => {
    const pt = loc(e), first = lastTap;
    if (!second(e, first)) return false;
    lastTap = null;
    if (first.undo) first.undo();
    const c = camAt(pt.y);
    if (c === cam()) handlers().doubleTap(pt.x, pt.y);
    else { zoomAbout(c, view().W, pt.x * dpr(), 2.5, maxZoom(c)); schedule(); }
    return true;
  };

  const down = (e) => {
    // Two quick taps on a control: the second is no press on what the first one left there. The like of it, drawn anew,
    // is pressed again (two quick Backs).
    const on = e.target.closest && e.target.closest(SW_CHROME_SELECTOR);
    stray = second(e, pressed) && on !== pressed.on && !(on && on.className === pressed.kind);
    if (stray) return;
    pressed = on && { e, on, kind: on.className };
    // A tap on the chrome is the chrome's alone: its events bubble up here, and would pick the thread under the button.
    // But the card a tap just opened can lie under the finger: the second tap of a double is no press on it.
    if (on) { doubled(e); return; }
    if (e.button > 1) return;   // a right click is `menu`'s, below
    // setPointerCapture throws when the pointer is already gone, which would leave the gesture dead. Without capture
    // the document's listeners still see the move.
    try { if (el.setPointerCapture) el.setPointerCapture(e.pointerId); } catch (_e) { /* capture is optional */ }
    // a press catches a gliding web where it is, and that catch is no tap
    const gliding = !!stopFling;
    endFling();
    // the first pointer of a new gesture: anything still recorded is a ghost whose up never came
    if (e.isPrimary && pointers.size) { pointers.clear(); drag = null; pinch = null; }
    const pt = loc(e);
    pointers.set(e.pointerId, pt);
    // a third finger while two pinch is registered (its up must not tap) but steers nothing
    if (pinch) return;
    if (pointers.size >= 2) { seedPinch(); return; }
    // the wheel's button drags, and its click is no tap; nor is a press on the key, whose words lie over the strip that
    // opens chapters
    const key = el.querySelector('.sw-legend'), r = key && key.getBoundingClientRect();
    moved = e.button === 1 || !!r && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
    caught = gliding;
    const dc = camAt(pt.y);
    // The elevator: deps.lift(xCss, yCss) answers a function of yCss when the pointer went down on the track, and that
    // follows the finger until it lifts, not the pan. Null: the pointer is the web's.
    drag = { id: e.pointerId, x: pt.x, y: pt.y, camx: dc.x, camy: dc.y || 0, cam: dc,
             lift: deps.lift ? deps.lift(pt.x, pt.y) : null, slop: slopFor(e.pointerType), samples: [], spent: e.spent };
    sample(drag, pt);
    // a press held still is a long press: the handler says whether it took it (a book name's filter); taken, its lift
    // does nothing
    clearHold();
    const held = drag;
    if (!held.lift && !gliding && !e.spent) {
      holdTimer = setTimeout(() => {
        holdTimer = 0;
        if (drag !== held || moved || pinch) return;
        const h = handlers();
        if (h && typeof h.hold === 'function' && h.hold(pt.x, pt.y)) { held.taken = true; moved = true; lastTap = null; }
      }, LONG_PRESS_MS);
    }
  };
  // A pointer that went down on the chrome is the chrome's for its whole life: its move must not pan, its up must not
  // tap, and its cancel must not end another finger's drag. A mouse over the chrome lets go of what it hovered.
  const leave = () => { const h = handlers(); if (h && typeof h.leave === 'function') h.leave(); };
  let holdTimer = 0;
  const clearHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; } };
  const move = (e) => {
    if (!pointers.has(e.pointerId)) {
      if (drag || pinch || e.pointerType !== 'mouse') return;
      if (isChromeTarget(e.target)) { leave(); return; }
      const pt = loc(e);
      handlers().hover(pt.x, pt.y);
      return;
    }
    const pt = loc(e);
    pointers.set(e.pointerId, pt);
    const W = view().W;
    if (pinch) {
      // the pinch reads its own two fingers: a third one moving steers nothing
      if (!pinch.ids.includes(e.pointerId)) return;
      const c = pinch.cam;
      const p = pointers.get(pinch.ids[0]), q = pointers.get(pinch.ids[1]);
      const yf = yFrameOf(c);
      c.ppv = pinch.ppv * (Math.hypot(p.x - q.x, p.y - q.y) / Math.max(pinch.d, 1));
      clampCamera(c, W, maxZoom(c), yf);
      // in the sky the world height under the pinch's centre stays under it; at rest the baseline is sticky
      if (yf && pinch.y > 0) {
        const ay = pinch.midY * dpr();
        const baseY = /** @type {{base:number}} */ (yf).base;
        c.y = (c.ppv / pinch.ppv) * (baseY + pinch.y - ay) + ay - baseY;
      }
      c.x = pinch.verse - (pinch.mid * dpr() - W / 2) / c.ppv;
      clampCamera(c, W, maxZoom(c), yf);
      moved = true; if (deps.live) deps.live(); schedule(); return;
    }
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.lift) {
      if (Math.hypot(pt.x - drag.x, pt.y - drag.y) > drag.slop) moved = true;
      drag.lift(pt.y);
      if (deps.live) deps.live(); schedule(); return;
    }
    const c = drag.cam;
    // Motion on either axis is a gesture, not a tap: read from x alone, a long swipe up or down would open a card.
    // Inside the slop it is still a tap, and the camera holds.
    if (!moved && Math.hypot(pt.x - drag.x, pt.y - drag.y) <= drag.slop) return;
    if (drag.taken) return;   // a long press that was taken: the finger lifting off it pans nothing
    clearHold();
    moved = true;
    sample(drag, pt);
    c.x = drag.camx - (pt.x - drag.x) * dpr() / c.ppv;
    const yf = yFrameOf(c);
    if (yf) c.y = drag.camy + (pt.y - drag.y) * dpr();
    clampCamera(c, W, maxZoom(c), yf);
    if (deps.live) deps.live(); schedule();
  };
  // A pinch that ends with one finger still down hands it the pan, from where it rests, on the camera under it. `down`
  // had nulled `drag`, so without this the finger does nothing until it is lifted. `moved` is set, so its lift is not a
  // tap.
  const handOff = () => {
    if (pointers.size !== 1) return;
    const [[id, pt]] = Array.from(pointers.entries());
    const dc = camAt(pt.y);
    drag = { id, x: pt.x, y: pt.y, camx: dc.x, camy: dc.y || 0, cam: dc, lift: null, slop: 0, samples: [] };
    sample(drag, pt);
    moved = true;
  };
  /** A pinch finger left (up or cancel): with two still down they pinch on, with one it pans. */
  const pinchFingerGone = () => {
    pinch = null;
    if (pointers.size >= 2) seedPinch();
    else handOff();
  };
  // Nor is the click of a tap on the web a press on the card that has come under the finger since. The keyboard's click
  // has no detail.
  const click = (e) => {
    if (e.detail && (stray || second(e, lastTap) && isChromeTarget(e.target))) { e.stopPropagation(); e.preventDefault(); }
  };
  const up = (e) => {
    if (pressed) pressed.e = e;
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    clearHold();
    if (pinch) { if (pinch.ids.includes(e.pointerId)) pinchFingerGone(); return; }
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.lift) {
      // a tap on the track jumps there; never a web tap, never a double-tap zoom
      if (!moved) { drag.lift(loc(e).y); schedule(); }
      lastTap = null;
    } else if (drag.taken) {
      // the long press took it: no tap, no fling
      lastTap = null;
    } else if (!moved && caught) {
      // the press only stopped the glide
      lastTap = null;
    } else if (!moved) {
      if (!doubled(e)) {
        const pt = loc(e), h = handlers(), { spent } = drag;
        lastTap = { e, undo: h.snapshot && !spent ? h.snapshot() : null };
        if (!spent) h.tap(pt.x, pt.y);
      }
    } else {
      sample(drag, loc(e));
      fling(drag);
    }
    drag = null;
    caught = false;
  };
  const cancel = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    clearHold();
    if (pinch) { if (pinch.ids.includes(e.pointerId)) pinchFingerGone(); return; }
    if (drag && drag.id === e.pointerId) drag = null;
  };
  const wheel = (e) => {
    // A panel with its own scroll must scroll, and its text must select: so no preventDefault here. A rail's reset pill
    // has no scroll and stands where a reader wheels to zoom, so the wheel passes through it (data-wheel-through).
    if (isChromeTarget(e.target) && !(e.target.closest && e.target.closest('[data-wheel-through]'))) return;
    e.preventDefault();
    endFling();
    const pt = loc(e), v = view(), W = v.W;
    const c = camAt(pt.y);
    // Every wheel in CSS px, so one notch zooms alike in every browser. A sideways wheel pans along the canon, up and
    // down zoom, and a trackpad pinch (ctrlKey) always zooms.
    const unit = e.deltaMode === 1 ? WHEEL_LINE_PX : e.deltaMode === 2 ? (v.H / (v.DPR || 1) || 600) : 1;
    let dx = (e.deltaX || 0) * unit, dy = (e.deltaY || 0) * unit;
    if (e.shiftKey && !e.ctrlKey && !dx) { dx = dy; dy = 0; }
    if (!e.ctrlKey && Math.abs(dx) > Math.abs(dy)) {
      c.x += (dx * dpr()) / c.ppv;
      clampCamera(c, W, maxZoom(c), yFrameOf(c));
    } else {
      dy = Math.max(-WHEEL_MAX_PX, Math.min(WHEEL_MAX_PX, dy));
      zoomAbout(c, W, pt.x * dpr(), Math.exp(-dy * (e.ctrlKey ? 0.011 : 0.0021)), maxZoom(c), yFrameOf(c) || undefined, pt.y * dpr());
    }
    if (deps.live) deps.live();
    schedule();
  };
  // Safari on a Mac tells a trackpad's pinch by gesture events, never by a ctrl wheel: untaken, they magnify the whole
  // page. On an iPhone they come beside the pointers, which zoom already. `pinched`: the scale so far, 0 where it is
  // not the web's.
  let pinched = 0;
  const gesture = (e) => {
    if (e.type === 'gesturestart') pinched = pointers.size || isChromeTarget(e.target) ? 0 : 1;
    if (!pinched) return;
    e.preventDefault();
    endFling();
    const pt = loc(e), c = camAt(pt.y);
    zoomAbout(c, view().W, pt.x * dpr(), e.scale / pinched, maxZoom(c), yFrameOf(c) || undefined, pt.y * dpr());
    pinched = e.scale;
    if (deps.live) deps.live();
    schedule();
  };
  el.addEventListener('gesturestart', gesture);
  el.addEventListener('gesturechange', gesture);
  el.addEventListener('pointerdown', down);
  el.addEventListener('click', click, true);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('wheel', wheel, { passive: false });
  const out = (e) => { if (e.pointerType === 'mouse') leave(); };
  el.addEventListener('pointerleave', out);
  // a right click is a mouse's long press; the browser's menu stays where the handler took nothing (the phone's own
  // long-press menu comes as a contextmenu too)
  const menu = (e) => {
    if (isChromeTarget(e.target)) return;
    const h = handlers();
    if (holdTimer || (drag && drag.taken)) { e.preventDefault(); return; }
    const pt = loc(e);
    if (h && typeof h.hold === 'function' && h.hold(pt.x, pt.y)) e.preventDefault();
  };
  el.addEventListener('contextmenu', menu);
  return () => {
    endFling();
    clearHold();
    el.removeEventListener('gesturestart', gesture);
    el.removeEventListener('gesturechange', gesture);
    el.removeEventListener('contextmenu', menu);
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('click', click, true);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', cancel);
    el.removeEventListener('wheel', wheel);
    el.removeEventListener('pointerleave', out);
  };
}
