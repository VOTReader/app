/* ═══════════════════════════════════════════════════════════════════════
   page-engine — the one hand on the strip
   ═══════════════════════════════════════════════════════════════════════
   The strip holds the pages side by side; slot n is in view when the strip stands at -n widths. This file is the only thing
   that moves it: a finger, a tap on Next, a key, the autoscroll all end in slide(). It knows nothing of React or of books.

   HOW IT FEELS
     - A tap slides at once: the page beside is already mounted. The app hears of the turn two frames later (io.turned), when
       the slide is on the compositor, so the app's own work never holds the first frame.
     - A finger takes the page where it is, mid-slide too, and lets it go at its own speed (page-motion.js).
     - Asked again during a slide, the strip goes on from where it is: Next, Next, Next is one movement.
     - Reading comes first: a move that is not clearly sideways belongs to the scroll, and the finger is never taken back.

   ANDROID CHROME, what it sends. The first touchmove comes only past the touch slop, so the direction is decided on that one
   move, and the page starts under the finger from there instead of hopping by the slop. While a page still glides from a scroll
   Chrome lets no move be cancelled; a sideways one is a page turn all the same (it stops the glide and scrolls nothing). The system's Back swipe starts at the
   screen's edges: there the page waits for twice the slop, and the touchcancel that follows finds it still. A stream can die
   without an end (a WebView failure of 2026-07): the finger missing from a later event, a new touch, or 15 s of silence ends it.

   AT REST the strip stands in % (it survives a rotation with no work); it moves in px, because Chrome gives a % transform's
   animation to the main thread.
   ═══════════════════════════════════════════════════════════════════════ */

import { settle, keyframes, fingerSpeed, releaseTo, give, SLOP } from './page-motion.js';

/** Closer than this to a side edge (px), a finger may be the system's Back swipe. */
const EDGE = 24;
const SILENT_MS = 15000;
/** On a whole pixel of the glass: a slide the finger caught stood on a part of one, and its letters were soft while it was held. */
const onPixel = (/** @type {number} */ x) => { const r = window.devicePixelRatio || 1; return Math.round(x * r) / r; };

/**
 * @param {{
 *   strip: () => HTMLElement | null,
 *   width: () => number,
 *   mount: (slot: number) => boolean,
 *   turned: (slot: number, carry: boolean) => void,
 *   rested: (slot: number) => void,
 *   instant: () => boolean,
 *   selecting: () => boolean,
 *   yields?: (target: any, dx: number) => boolean,
 *   moving?: (on: boolean) => void,
 * }} io
 *   mount: is there a page at this slot? put it in the DOM, finished, if it is not; turned: the reader goes to this slot;
 *   rested: the strip has come to rest there; instant: no slide (reduced motion); yields: something under the finger scrolls sideways itself
 */
export function createPageEngine(io) {
  let rest = 0;       // the slot in view, or headed for
  let told = 0;       // the slot the app was last sent to
  let held = /** @type {number | null} */ (null);   // px, while a finger has the strip
  let run = /** @type {{ anim: Animation, plan: ReturnType<typeof settle>, end: any } | null} */ (null);
  let touch = /** @type {any} */ (null);
  let turnNo = 0, carry = false, watch = /** @type {any} */ (0);

  const put = (/** @type {string} */ t) => { const s = io.strip(); if (s) s.style.transform = t; };
  const park = () => { held = null; put('translate3d(' + (rest ? -rest * 100 : 0) + '%,0,0)'); };
  const home = (/** @type {number} */ slot) => (slot ? -slot * io.width() : 0);
  const now = () => (run ? run.plan.at(Number(run.anim.currentTime) || 0) : { x: held === null ? home(rest) : held, v: 0 });
  const letGo = () => { if (!run) return; const r = run; run = null; clearTimeout(r.end); r.anim.onfinish = null; r.anim.cancel(); };

  function rested() {
    letGo(); park();
    if (io.moving) io.moving(false);
    if (told !== rest) tell();
    io.rested(rest);
  }
  function tell() { turnNo++; if (told === rest) return; told = rest; io.turned(rest, carry); }
  /** The app is told once the slide has reached the compositor (two frames), or soon after when no frame comes (a hidden tab). */
  function tellSoon() {
    const n = ++turnNo;
    const go = () => { if (n === turnNo) tell(); };
    requestAnimationFrame(() => requestAnimationFrame(go));
    setTimeout(go, 100);
  }

  /** Bring `slot` into view from wherever the strip is. @param {number} slot @param {{ v?: number, tap?: boolean }} [o] */
  function slide(slot, { v = 0, tap = false } = {}) {
    const from = now(); const strip = io.strip();
    rest = slot;
    const plan = settle({ from: from.x, to: home(slot), v: run ? from.v : v, tap });
    if (!strip || !plan.ms || io.instant() || typeof strip.animate !== 'function') { rested(); return; }
    if (io.moving) io.moving(true);
    const anim = strip.animate(keyframes(plan), { duration: plan.ms, easing: 'linear', fill: 'both' });
    // What is already moving goes on from this moment, not from the first frame drawn: no pause under a lifting finger. A tap on a
    // page at rest waits for that frame, or a reader would miss the start (on the S22 it came 75 ms late, half a page in).
    if (run || !tap) try { anim.startTime = document.timeline.currentTime; } catch (_e) { /* it starts a frame later */ }
    // Under the animation the strip already stands where it is going: the tab switcher copies the page with no animation, and
    // Tabs tapped at the end of a slide showed it half a page to the side (S22, 12-22).
    letGo(); park();
    const mine = { anim, plan, end: /** @type {any} */ (0) };
    const done = () => { if (run === mine) rested(); };
    mine.end = setTimeout(done, plan.ms + 400);
    anim.onfinish = done;
    run = mine;
    if (told !== rest) tellSoon();
  }

  /* ── the finger ── */
  const findTouch = (/** @type {any} */ list, /** @type {any} */ id) => { for (let i = 0; list && i < list.length; i++) if (list[i].identifier === id) return list[i]; return null; };
  function listen() { clearTimeout(watch); watch = touch ? setTimeout(() => lift(null), SILENT_MS) : 0; }

  function start(/** @type {any} */ e) {
    if (touch) { if (findTouch(e.touches, touch.id)) return; drop(); }
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.touches[0];
    touch = { id: t.identifier, t: e.timeStamp || 0, x: t.clientX, y: t.clientY, on: false, side: false, grab: 0, from: 0, still: false, seen: [], target: e.target };
    listen();
  }
  function drop() { const was = touch; touch = null; listen(); if (was && was.on) slide(rest); }

  function move(/** @type {any} */ e) {
    if (!touch) return;
    const t = findTouch(e.touches, touch.id);
    if (!t) { lift(null); return; }   // its end was swallowed
    listen();
    const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
    if (!touch.on) {
      if (!touch.side) {
        if (Math.hypot(dx, dy) < SLOP) return;
        if (Math.abs(dx) <= Math.abs(dy) * 1.3 || (io.yields && io.yields(touch.target, dx))) { touch = null; listen(); return; }
        touch.side = true;
      }
      if (e.cancelable !== false) e.preventDefault();
      const edge = touch.x < EDGE || touch.x > window.innerWidth - EDGE;
      if (edge && Math.abs(dx) < SLOP * 2) return;
      touch.on = true;
      touch.grab = t.clientX;
      touch.still = io.selecting();    // words are selected: the page gives, it does not turn
      touch.from = now().x;
      letGo();
      if (io.moving) io.moving(true);
    } else if (e.cancelable !== false) e.preventDefault();
    const w = io.width(); const base = home(rest);
    const x = touch.from + t.clientX - touch.grab;
    const way = x < base ? 1 : -1;
    held = onPixel(x === base ? x : !touch.still && io.mount(rest + way) ? Math.min(base + w, Math.max(base - w, x)) : base + give(x - base, w));
    put('translate3d(' + held + 'px,0,0)');
    touch.seen.push({ x: t.clientX, t: e.timeStamp || 0 });
    if (touch.seen.length > 8) touch.seen.shift();
  }

  /** The finger left (e), or its stream ended without saying so (null). */
  function lift(/** @type {any} */ e) {
    if (!touch) return;
    if (e && e.changedTouches && !findTouch(e.changedTouches, touch.id)) return;
    const was = touch; touch = null; listen();
    if (!was.on || held === null) return;
    const last = was.seen.length ? was.seen[was.seen.length - 1] : null;
    const v = fingerSpeed(was.seen, e ? e.timeStamp : undefined);
    const by = was.still || !last || io.selecting() ? 0 : releaseTo({ drag: last.x - was.x, off: held - home(rest), v, width: io.width(), ...(e && { ms: e.timeStamp - was.t, rest: e.timeStamp - last.t }) });
    carry = false;
    slide(by && io.mount(rest + by) ? rest + by : rest, { v });
  }
  function cancel(/** @type {any} */ e) {
    if (touch && !(e && e.changedTouches && e.changedTouches.length && !findTouch(e.changedTouches, touch.id))) drop();
  }

  return {
    start, move, end: lift, cancel,
    /** Turn a page. @param {'next' | 'prev'} way @param {{ carry?: boolean }} [o] carry: the way back comes along @returns {boolean} */
    turn(way, o = {}) {
      const to = rest + (way === 'next' ? 1 : -1);
      if (!io.mount(to)) return false;
      if (touch) { touch = null; listen(); }
      carry = !!o.carry;
      slide(to, { tap: true });
      return true;
    },
    /** The app went somewhere by itself: a new strip, standing at slot 0. */
    reset() { letGo(); touch = null; listen(); turnNo++; rest = told = 0; park(); if (io.moving) io.moving(false); },
    /** The slots are counted anew from the one in view (only at rest). */
    recount() { rest = told = 0; park(); },
    /** The screen changed size: what was moving is where it was going. */
    resized() { if (run || held !== null) { touch = null; listen(); rested(); } },
    /** Nothing moves and no finger is down. */
    still: () => !run && held === null && !touch,
    /** The slot in view or headed for. */
    at: () => rest,
    dispose() { letGo(); touch = null; clearTimeout(watch); turnNo++; },
  };
}
