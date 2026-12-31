/* page-motion — the arithmetic of a page turn: how a page settles, and where a released finger sends it. Pure.

   ONE CURVE for every turn. p(s) = 1 - (1-s)^3 (1 + a s) goes from 0 to 1 and arrives with no speed left, and its first
   slope is 3 - a: so it can be given the finger's own speed. A flick is carried on at the speed the finger had and brought
   to rest; a tap has no finger, so it gets a brisk start of its own. Asked mid-slide where the page is and how fast it moves
   (at), the next tap or finger goes on from there. */

/** A tap's slide, and the longest any settle takes (ms). */
export const TURN_MS = 280;
/** A hard flick is over in no less than this. */
const QUICKEST_MS = 120;
/** A tap's first slope, in distances per duration. */
const TAP_START = 1.7;
/** Chrome sends the first move once a finger has gone this far (px); Safari sends every move. */
export const SLOP = 8;
/** px/ms: a flick; and a finger clearly on its way back. Corbin's own tuning on his phone (2026-07-19). */
const FLICK = 0.65, BACK = 0.25;

/**
 * @param {{ from: number, to: number, v?: number, tap?: boolean }} o  px along the strip; v px/ms, signed like from and to
 * @returns {{ from: number, to: number, ms: number, at: (t: number) => { x: number, v: number } }}
 */
export function settle({ from, to, v = 0, tap = false }) {
  const d = to - from, far = Math.abs(d);
  if (far < 0.5) return { from, to, ms: 0, at: () => ({ x: to, v: 0 }) };
  const toward = v * Math.sign(d);
  const ms = tap || toward <= 0 ? TURN_MS : Math.min(TURN_MS, Math.max(QUICKEST_MS, 3.5 * far / toward));
  const first = Math.min(4, Math.max(-2, Math.max(toward * ms / far, tap ? TAP_START : -Infinity)));
  const a = 3 - first;
  return {
    from, to, ms,
    at(t) {
      const s = t / ms;
      if (s >= 1) return { x: to, v: 0 };
      if (s <= 0) return { x: from, v: d * first / ms };
      const r = 1 - s;
      return { x: from + d * (1 - r * r * r * (1 + a * s)), v: d * (3 * r * r * (1 + a * s) - a * r * r * r) / ms };
    },
  };
}

/** The settle as keyframes, one about every frame at 120 Hz, the last exactly at rest. @param {ReturnType<typeof settle>} plan */
export function keyframes(plan) {
  const n = Math.max(2, Math.ceil(plan.ms / 8));
  return Array.from({ length: n + 1 }, (_, i) => ({ transform: 'translate3d(' + (i === n ? plan.to : plan.at(plan.ms * i / n).x) + 'px,0,0)' }));
}

/** The finger's speed (px/ms) over its last 30 ms or so; 0 when it had stopped before it lifted. @param {{ x: number, t: number }[]} seen @param {number} [liftAt] */
export function fingerSpeed(seen, liftAt) {
  if (seen.length < 2) return 0;
  const last = seen[seen.length - 1];
  if (liftAt && last.t && liftAt - last.t > 50) return 0;
  let ref = seen[0];
  for (let i = seen.length - 2; i >= 0; i--) { ref = seen[i]; if (last.t - ref.t >= 30) break; }
  const dt = last.t - ref.t;
  return dt < 8 ? 0 : (last.x - ref.x) / dt;
}

/**
 * Where a released page goes: 1 the next page, -1 the previous, 0 the one it was on (or was heading for when it was caught).
 * A flick turns the page from a tenth of the width; a finger moving back never does; a quick one that went over half the
 * width turns it, also where it caught a page still sliding in and has come to a stop; else the page that fills most of the screen wins.
 * @param {{ drag: number, off: number, v: number, width: number, ms?: number, rest?: number }} o
 *   drag: how far the finger went; off: how far the strip stands from that page's rest (negative: toward the next); v: the finger's speed;
 *   ms: how long it was down; rest: how long it had not moved as it lifted (held still, it looks at the page: that is no swipe)
 */
export function releaseTo({ drag, off, v, width, ms = Infinity, rest = 0 }) {
  if (!width || !drag) return 0;
  const with_ = v * drag > 0;
  if (with_ && Math.abs(v) > FLICK && Math.abs(drag) > width * 0.1) return v < 0 ? 1 : -1;
  if (!with_ && Math.abs(v) > BACK) return 0;
  const way = rest < 100 && Math.abs(drag) > Math.max(width / 2, ms * 0.3) ? drag : off;
  return way < -width / 2 ? 1 : way > width / 2 ? -1 : 0;
}

/** How far a page with nothing beyond it gives under the finger: a little, and never away. @param {number} d @param {number} width */
export function give(d, width) { return width > 0 ? Math.sign(d) * width * 0.18 * (1 - 1 / (Math.abs(d) / (width * 0.55) + 1)) : 0; }
