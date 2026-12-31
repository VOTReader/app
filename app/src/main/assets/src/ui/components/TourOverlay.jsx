/* ═══════════════════════════════════════════════════════════════════════
   TourOverlay — "Show me around", and the card of a task from "What you can
   do", drawn over the real page (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   One shade over the whole screen, a hole in it with a gold line around each
   thing the stop speaks of, and a card of few words beside them.

   THE SHADE TAKES EVERY TOUCH. It was four panes around a hole the finger
   went through, so what was ringed really opened, over the page and under
   the card, and the ring stayed behind on nothing; and a stop that ringed
   nothing left the whole page live. Now nothing behind it ever hears a tap:
   a tap in the ring is Next, a tap beside it is nothing.

   A TASK'S RING IS OPEN, on purpose: he came to do the thing. The finger that
   comes down in it ends the card there and then, ring and shade with it, and
   the thing has the whole gesture, a tap or a hold.

   THE CARD NEVER COVERS WHAT IT SPEAKS OF, never scrolls and never cuts its
   words: it goes where there is room for it whole (placeTourCard), and the
   page is scrolled until there is some.

   The place of both is taken from the page on every frame, so they follow a
   turned phone, another text size and a page still loading. What the page
   does not hold within WAIT_MS is left out: the card stands in the middle.

   Escape and the phone's Back come through the modal registry and mean Skip.
   ═══════════════════════════════════════════════════════════════════════ */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';
import { findPart } from '../../utils/tour-steps.js';
import { stickyCover } from './MiniTitleBand.jsx';

const PAD = 6, R = 16, GAP = 12, EDGE = 12, WAIT_MS = 3000, SCROLL_EVERY_MS = 300;
/** A second tap this soon is the same tap: a shaking hand, or a button that did not seem to answer. The tour neither
    begins with it nor, once over, lets it through to the page: the shade stays, unseen, for that long. */
const TWICE_MS = 350;
const MARK = ['tour-mark', 'hl-mark', 'hl-yellow'];

/** @typedef {{ left: number, top: number, width: number, height: number }} Box */

/** The ring around a thing: PAD outside it, but its line stays in sight at the screen's edge. @param {Element} el @param {number} vw @param {number} vh @returns {Box} */
export function ringAround(el, vw, vh) {
  const r = el.getBoundingClientRect();
  const left = Math.max(2, r.left - PAD), right = Math.min(vw - 2, r.right + PAD);
  const top = r.top >= 0 ? Math.max(2, r.top - PAD) : r.top - PAD, bottom = r.bottom <= vh ? Math.min(vh - 2, r.bottom + PAD) : r.bottom + PAD;
  return { left, top, width: right - left, height: bottom - top };
}

/** The box that holds them all. @param {Box[]} bs @returns {Box} */
function hull(bs) {
  const left = Math.min(...bs.map((b) => b.left)), top = Math.min(...bs.map((b) => b.top));
  return { left, top, width: Math.max(...bs.map((b) => b.left + b.width)) - left, height: Math.max(...bs.map((b) => b.top + b.height)) - top };
}

/** @param {Box[]} rings @param {{ clientX: number, clientY: number }} e */
const inRings = (rings, e) => rings.some((b) => e.clientX >= b.left && e.clientX <= b.left + b.width && e.clientY >= b.top && e.clientY <= b.top + b.height);

/** @param {Box} b its hole in the shade, corners as round as the ring's */
const hole = (b) => `M${b.left + R} ${b.top}h${b.width - 2 * R}a${R} ${R} 0 0 1 ${R} ${R}v${b.height - 2 * R}a${R} ${R} 0 0 1 ${-R} ${R}h${2 * R - b.width}a${R} ${R} 0 0 1 ${-R} ${-R}v${2 * R - b.height}a${R} ${R} 0 0 1 ${R} ${-R}z`;

/**
 * Where the card goes, whole and clear of the ring: under it, over it, to its right, to its left. `clear` is false when
 * there is room nowhere; it is then at the screen's edge farther from the ring. With no ring it stands in the middle.
 * @param {{ vw: number, vh: number, ring: Box | null, w: number, h: number }} g
 */
export function placeTourCard({ vw, vh, ring, w, h }) {
  const inX = (/** @type {number} */ x) => Math.max(EDGE, Math.min(x, vw - EDGE - w)), inY = (/** @type {number} */ y) => Math.max(EDGE, Math.min(y, vh - EDGE - h));
  if (!ring) return { left: inX((vw - w) / 2), top: inY((vh - h) / 2), clear: true };
  const x = inX(ring.left + ring.width / 2 - w / 2), y = inY(ring.top + ring.height / 2 - h / 2);
  const under = ring.top + ring.height + GAP, over = ring.top - GAP - h, right = ring.left + ring.width + GAP, left = ring.left - GAP - w;
  if (under + h <= vh - EDGE) return { left: x, top: under, clear: true };
  if (over >= EDGE) return { left: x, top: over, clear: true };
  if (right + w <= vw - EDGE) return { left: right, top: y, clear: true };
  if (left >= EDGE) return { left, top: y, clear: true };
  return { left: x, top: ring.top + ring.height / 2 < vh / 2 ? inY(vh) : EDGE, clear: false };
}

function unmark() { for (const el of document.querySelectorAll('.tour-mark')) el.classList.remove(...MARK); }

export function TourOverlay() {
  const ctl = TourController;
  useStoreVersion(ctl);
  const { active, index, step, task } = ctl.getState();
  const trapRef = useFocusTrap(active);
  useModalRegistry({ id: 'tour', dismiss: () => ctl.skip(), active });
  const cardRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const setCard = React.useCallback((/** @type {HTMLDivElement | null} */ el) => { cardRef.current = el; trapRef.current = el; }, [trapRef]);
  const [view, setView] = React.useState(/** @type {{ index: number, rings: Box[], left: number, top: number, words: string } | null} */ (null));

  React.useLayoutEffect(() => {
    if (!active) { setView(null); return undefined; }
    // Back goes from the card at the first stop, and the keyboard with it.
    const held = cardRef.current;
    if (held && !held.contains(document.activeElement)) /** @type {HTMLElement} */ (held.querySelector('.primary')).focus({ preventScroll: true });
    const since = Date.now();
    let raf = 0, scrolledAt = 0, stood = 0, last = '';
    /** @type {HTMLElement | null} */ let moved = null;
    const look = () => {
      raf = requestAnimationFrame(look);
      const card = cardRef.current;
      if (!card) return;
      const vw = window.innerWidth, vh = window.innerHeight, w = card.offsetWidth, h = card.offsetHeight;
      const there = step.parts.map((part) => ({ part, el: findPart(part) })).filter((p) => p.el);
      const els = /** @type {Element[]} */ (there.map((p) => p.el));
      if (!els.length && Date.now() - since < WAIT_MS && last === '') return;
      if (step.mark && els[0] && !els[0].classList.contains(MARK[0])) { unmark(); els[0].classList.add(...MARK); }
      let rings = els.map((e) => ringAround(e, vw, vh));
      if (els.length) {
        let ring = hull(rings);
        const el = /** @type {HTMLElement} */ (els[0]);
        const nav = document.querySelector('.top-nav');
        const bar = nav && !nav.contains(el) && !el.closest('.tabbar') ? nav.getBoundingClientRect().bottom + stickyCover(el) : 0;
        // Too tall a pair to leave the card any room, even at the top of the page: the first of them stands for both.
        if (rings.length > 1 && !placeTourCard({ vw, vh, ring: { ...ring, top: Math.min(ring.top, bar) }, w, h }).clear) { rings = [rings[0]]; ring = rings[0]; }
        const seen = ring.top >= bar && ring.top + ring.height <= footOf(els, vh);
        // Not where the last call left it: the page has put itself back (its own restore, as it opens), and is called again at once.
        if (bar && !(seen && placeTourCard({ vw, vh, ring, w, h }).clear) && (rings[0].top !== stood || Date.now() - scrolledAt > SCROLL_EVERY_MS)) {
          scrolledAt = Date.now();
          moved = el;
          el.style.scrollMarginTop = Math.ceil(bar + PAD + 4 - scrollerTop(el)) + 'px';
          el.scrollIntoView({ block: 'start', inline: 'nearest' });
          rings = els.slice(0, rings.length).map((e) => ringAround(e, vw, vh));
          stood = rings[0].top;
        }
      }
      const [one, two] = rings, both = one ? hull(rings) : null;
      // So near that their lines would cross: one line around both.
      if (both && two && both.height < one.height + two.height && both.width < one.width + two.width) rings = [both];
      const at = placeTourCard({ vw, vh, ring: both, w, h });
      const words = step.text || there.map((p) => p.part.words).join(' ') || step.parts.map((p) => p.words).join(' ');
      const next = { index, rings, left: Math.round(at.left), top: Math.round(at.top), words };
      const key = JSON.stringify(next);
      if (key !== last) { last = key; setView(next); }
    };
    look();
    return () => { cancelAnimationFrame(raf); unmark(); if (moved) moved.style.scrollMarginTop = ''; };
  }, [active, index, step]);

  // A task's ring is open: a finger down in it ends the card, and the thing under it has the whole of the gesture.
  const [live, setLive] = React.useState(false), took = React.useRef(false);
  React.useLayoutEffect(() => {
    if (!active || !task) { setLive(false); return undefined; }
    took.current = false;
    const t = setTimeout(() => setLive(true), TWICE_MS);
    return () => clearTimeout(t);
  }, [active, task]);
  React.useEffect(() => {
    if (!live) return undefined;
    const down = (/** @type {any} */ e) => {
      if (view && inRings(view.rings, e)) { took.current = true; ctl.take(); }
    };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [live, ctl, view]);

  const tapped = React.useRef(0);
  const [over, setOver] = React.useState(true);
  React.useLayoutEffect(() => {
    if (active) { tapped.current = Date.now(); setOver(false); return undefined; }
    const t = setTimeout(() => setOver(true), TWICE_MS);
    return () => clearTimeout(t);
  }, [active]);
  /** @param {() => void} go */
  const once = (go) => { const now = Date.now(); if (now - tapped.current < TWICE_MS) return; tapped.current = now; go(); };
  if (!active) return over || took.current ? null : <div className="tour-shade" />;

  const rings = view && view.index === index ? view.rings : [];
  const onShade = (/** @type {any} */ e) => {
    e.preventDefault();
    if (!task && inRings(rings, e)) once(ctl.next);
  };
  /** A tap on words or shade takes the focus off a button. @param {any} e */
  const stay = (e) => e.preventDefault();
  const n = ctl.count();
  return (
    <>
      <div className={'tour-shade' + (live ? ' is-live' : '')} onMouseDown={stay} onClick={onShade} onContextMenu={onShade}>
        <svg aria-hidden="true">
          <path className="tour-dim" d={'M0 0H9999V9999H0z' + rings.map(hole).join('')} />
          {rings.map((b, i) => <rect key={i} className="tour-ring" x={b.left} y={b.top} width={b.width} height={b.height} rx={R} />)}
        </svg>
      </div>
      <div className={'tour-card' + (view && view.top < window.innerHeight / 3 ? ' is-high' : '')} ref={setCard} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" onMouseDown={stay}
        style={view ? { left: view.left, top: view.top } : { opacity: 0 }}>
        {task ? null : <span className="tour-count">{index + 1} of {n}</span>}
        {task ? null : <button type="button" className="tour-btn quiet tour-skip" onClick={() => once(ctl.skip)}>Skip</button>}
        <div className="tour-say" aria-live="polite">
          <h2 className="tour-title" id="tour-title">{step.title}</h2>
          <p className="tour-text" id="tour-text">{deviceCopy(step.text || (view && view.words) || '')}</p>
        </div>
        <div className="tour-row">
          {index ? <button type="button" className="tour-btn" onClick={() => once(ctl.back)}>Back</button> : null}
          <button type="button" className="tour-btn primary" data-autofocus onClick={() => once(ctl.next)}>{task || index === n - 1 ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </>
  );
}

/** Where the page ends: at the foot of the screen, or at what is docked over it (the tab bar, a recording's bar), unless
    the thing stands in that. @param {Element[]} els @param {number} vh */
function footOf(els, vh) {
  const tops = [...document.querySelectorAll('.tabbar, .audio-bar')].filter((d) => !els.some((e) => d.contains(e))).map((d) => d.getBoundingClientRect().top);
  return Math.min(vh, ...tops.filter((t) => t > vh / 2));   // a rail beside the page is no foot
}

/** The top edge of what scrolls it. @param {Element} el */
function scrollerTop(el) {
  const s = el.closest('.screen-scroll');
  return s ? Math.max(0, s.getBoundingClientRect().top) : 0;
}
