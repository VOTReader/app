/* ═══════════════════════════════════════════════════════════════════════
   TabSwitcher — every open tab as a card, over the page
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-d.js. App keeps <TabSwitcher/> mounted; it draws
   nothing until the tabs button opens it (utils/tab-switcher-state.js).
   Lane tabs, 2026-12-22; it replaces TabsOverview and TabActionSheet.

   A CARD is the whole screen its tab was left on (utils/page-picture.js), in
   the screen's own shape, with the page's name and collection under it.
   Nothing lies on the picture. The one you came from has a gold ring.

   THE MOTION is the point. The page you are on shrinks into its card, and the
   card you tap grows back into the page. What moves is a full-size copy of the
   picture (the hero), and only its transform, so the browser's compositor
   carries it while the main thread draws the other cards, or the page beneath.
   Three things follow:
     - opening touches nothing under the switcher: the page keeps its place,
       its bars and its layout, and is there again the moment this goes;
     - a tap starts the hero FIRST and changes the tab a frame later. Changing
       it draws a whole page, and doing that first is what made a tap feel
       late;
     - the hero stays on top until the page under it stands (its text loaded,
       its place found), so no blank page is ever seen.

   HANDS: tap opens. A sideways swipe or the × closes, and Undo brings it back.
   Hold lifts a card to move it (the list scrolls near its edges); let go
   without moving and its actions open. Those are also on right-click, on the
   menu key, and on a button a screen reader finds. Delete closes the card in
   focus, the arrows walk from card to card.

   MANY TABS: only the cards near the screen are drawn (see `near`), a few
   milliseconds of them a frame, nearest first. The last dozen that left it
   keep their pictures: going back up the list finds them there.
   ═══════════════════════════════════════════════════════════════════════ */

import { ActionSheet } from './SelectField.jsx';
import { BarMenu, utilityNav } from './RootNav.jsx';
import { canDrawInBackground } from './TabStage.jsx';
import { TabsNavBtn } from './TabsNavBtn.jsx';
import { UiButton } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';
import { appBars, countIn, drawPicture, readyPictures } from '../../utils/page-picture.js';
import { createPressDrag, pickupBuzz } from '../../utils/press-drag.js';
import { fits, keepPicture, loadPictures, pictureOf, sameStyles, subscribePictures, takeLive } from '../../utils/tab-pictures.js';
import { setTabsOpen, useTabsOpen } from '../../utils/tab-switcher-state.js';
import { tabContentKey, tabLabel } from '../../utils/tabs.js';
import { byHand } from '../../utils/device-word.js';

const EASE = 'cubic-bezier(0.22, 0.8, 0.24, 1)';
const OPEN_MS = 320; const GROW_MS = 270; const GLIDE_MS = 220; const GONE_MS = 130;
/** A finger still this long on a card lifts it. */
export const HOLD_MS = 380;
/** The longest a hero waits for the page beneath it. */
const WAIT_MS = 4000;
/** The window has its new size when it has kept it so long. */
const TURN_MS = 150;
/** A card's corner, in px (app.css .tab-tile-pic). */
const CORNER = 14;

const glassW = () => document.documentElement.clientWidth || window.innerWidth;
const glassH = () => window.innerHeight;
const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** el.animate, or its end state at once where there is none (jsdom). @param {Element} el @param {any} frames @param {any} opts @returns {any} */
function move(el, frames, opts) {
  if (typeof el.animate !== 'function') return { finished: Promise.resolve(), ready: Promise.resolve(), cancel() {}, reverse() {} };
  const a = el.animate(frames, { easing: EASE, fill: 'both', ...opts, ...(still() ? { duration: 1, delay: 0 } : {}) });
  a.finished.catch(() => {});
  return a;
}
/** @param {() => void} fn */
const afterPaint = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));

/** The browser may still send a click for a finger that held, dragged or swiped, to whatever lies there by then (the sheet
 *  that just opened): that one click goes nowhere. */
function eatClick() {
  const stop = (/** @type {Event} */ ev) => { ev.preventDefault(); ev.stopPropagation(); off(); };
  const off = () => { document.removeEventListener('click', stop, true); clearTimeout(t); };
  const t = setTimeout(off, 350);
  document.addEventListener('click', stop, true);
}

/** Does the page under the switcher stand: its text in, its place found? */
function pageStands() {
  if (document.body.classList.contains('scroll-restoring')) return false;
  for (const e of document.querySelectorAll('#root .route-fallback')) {
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.right > 1 && r.left < glassW() - 1 && !e.closest('[inert]')) return false;
  }
  return true;
}
/** @param {() => void} fn */
function whenPageStands(fn) {
  const t0 = performance.now();
  const look = () => { if (pageStands() || performance.now() - t0 > WAIT_MS) fn(); else requestAnimationFrame(look); };
  afterPaint(look);
}

/** So many cards off the screen keep their picture; past that the one drawn first gives it up. */
const KEPT = 12;

/** Work done a few milliseconds a frame, in order. */
function frameQueue() {
  /** @type {Array<() => void>} */ let q = []; let on = 0;
  const run = () => { on = 0; const t0 = performance.now(); while (q.length && performance.now() - t0 < 6) /** @type {() => void} */ (q.shift())(); if (q.length) on = requestAnimationFrame(run); };
  return {
    /** @param {() => void} fn */ add(fn) { q.push(fn); if (!on) on = requestAnimationFrame(run); },
    clear() { q = []; if (on) cancelAnimationFrame(on); on = 0; },
  };
}

/**
 * @param {{ tabs: any[], activeTabIdx: number, look: string, actions: any }} props
 *   actions: what useTabActions returns
 */
export function TabSwitcher(props) {
  return useTabsOpen() ? <Switcher {...props} /> : null;
}

/** @param {{ tabs: any[], activeTabIdx: number, look: string, actions: any }} props */
function Switcher({ tabs, activeTabIdx, look, actions }) {
  const active = tabs[activeTabIdx] || tabs[0];
  const layer = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const scroller = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const grid = React.useRef(/** @type {HTMLUListElement | null} */ (null));
  const [sheet, setSheet] = React.useState(/** @type {null | { kind: 'all' | 'tab' | 'name', id?: string }} */ (null));
  const [lifted, setLifted] = React.useState('');
  const [glass, setGlass] = React.useState(() => ({ w: glassW(), h: glassH() }));
  const trapRef = useFocusTrap(true);

  const now = React.useRef({ tabs, activeTabIdx, active, look, actions });
  now.current = { tabs, activeTabIdx, active, look, actions };

  /* ── the cards' pictures ──────────────────────────────────────────────── */
  const E = React.useRef(/** @type {any} */ (null));
  if (!E.current) {
    const queue = frameQueue();
    /** @type {Map<string, null | { p: any, host: HTMLElement }>} */ const drawn = new Map();   // tab id -> the picture its card shows, and where
    /** @type {Set<string>} */ const near = new Set();          // tab ids whose card is on or near the screen
    const all = typeof IntersectionObserver === 'undefined';
    /** @param {string} id @returns {HTMLElement | null} */
    const card = (id) => (grid.current ? grid.current.querySelector(`[data-tab="${id}"]`) : null);
    /** @param {string} id @returns {HTMLElement | null} */
    const pic = (id) => { const c = card(id); return c ? c.querySelector('.tab-tile-pic') : null; };
    /** The picture a card shows. One from an older build's stylesheet is not shown when TabStage can draw the page anew. @param {any} t */
    const shown = (t) => { const p = pictureOf(t); return p && (sameStyles(p) || !canDrawInBackground(t)) ? p : null; };
    const bars = () => (now.current.active && now.current.active.screen === 'audio-library' ? [] : appBars());
    const size = (/** @type {HTMLElement} */ host, /** @type {number} */ scale) => host.style.setProperty('--pic-scale', String(scale));
    const draw = (/** @type {HTMLElement} */ host, /** @type {any} */ p, /** @type {number} */ scale) => {
      size(host, scale);
      drawPicture(host, p, { bars: bars(), count: now.current.tabs.length });
    };
    const paint = () => {
      const kept = [...drawn.keys()].filter((id) => drawn.get(id) && !near.has(id)).slice(-KEPT);
      for (const t of now.current.tabs) {
        const want = all || near.has(t.id) || kept.includes(t.id) ? shown(t) : null;
        const had = drawn.get(t.id) || null;
        if (!had && !want) continue;
        const box = pic(t.id); const host = /** @type {HTMLElement | null} */ (box && box.querySelector('.page-picture'));
        if (!box || !host) continue;
        // Undo brings a card back as a new one, still empty; and a card alone is wider than one of two.
        if (had && had.p === want && had.host === host) {
          size(host, (box.clientWidth || 1) / want.w);
          if (host.shadowRoot) countIn(host.shadowRoot, now.current.tabs.length);   // a tab closed since
          continue;
        }
        const mine = want ? { p: want, host } : null;
        drawn.set(t.id, mine);
        box.classList.toggle('has-picture', !!want);
        if (!want) { if (host.shadowRoot) host.shadowRoot.replaceChildren(); continue; }
        queue.add(() => { if (drawn.get(t.id) === mine && box.isConnected) draw(host, want, (box.clientWidth || 1) / want.w); });
      }
    };
    E.current = { queue, drawn, near, all, card, pic, shown, draw, paint, busy: false, hero: null, io: null };
  }
  const e = E.current;

  /* ── the hero: the picture at full size, over everything ──────────────── */
  /** @param {any} p the picture, or null for an empty page */
  const hero = (p) => {
    const el = document.createElement('div'); el.className = 'tab-hero'; el.setAttribute('aria-hidden', 'true');
    const w = p ? p.w : glassW(); const h = p ? p.h : glassH();
    el.style.width = w + 'px'; el.style.height = h + 'px';
    /** @type {HTMLDivElement} */ (layer.current).appendChild(el);
    // drawn where it stands: a page that is not in the document yet cannot be scrolled to its place
    if (p) { const host = document.createElement('div'); host.className = 'page-picture'; el.appendChild(host); e.draw(host, p, 1); }
    return { el, w, full: w === glassW() ? 'none' : `scale(${glassW() / w})`,
      at: (/** @type {DOMRect} */ r) => { el.style.borderRadius = Math.round(CORNER * w / r.width) + 'px'; return `translate(${r.left}px, ${r.top}px) scale(${r.width / w})`; } };
  };
  /** Everything but the hero comes in or goes out. @param {boolean} on @param {DOMRect | null} r the card it happens around */
  const stageLights = (on, r) => {
    const g = /** @type {HTMLElement} */ (grid.current); const b = g.getBoundingClientRect();
    if (r) g.style.transformOrigin = `${r.left + r.width / 2 - b.left}px ${r.top + r.height / 2 - b.top}px`;
    const from = { opacity: 0, transform: 'scale(1.1)' }; const to = { opacity: 1, transform: 'none' };
    const a = move(g, on ? [from, to] : [to, from], { duration: on ? OPEN_MS : GROW_MS });
    if (on) a.finished.then(() => { a.cancel(); g.style.transformOrigin = ''; }, () => {});
    /** @type {HTMLElement} */ (layer.current).querySelectorAll('.tab-switcher-bar, .tab-switcher-foot').forEach((x) => {
      const f = move(x, [{ opacity: on ? 0 : 1 }, { opacity: on ? 1 : 0 }], { duration: 160, delay: on ? 90 : 0 });
      if (on) f.finished.then(() => f.cancel(), () => {});
    });
  };

  const gone = () => setTabsOpen(false);   // Undo of a closed tab stays its few seconds, on the page too

  /** Grow the card of tab `id` into the page and go there. @param {string} id @param {() => void} [change] what puts it on screen */
  const grow = (id, change) => {
    if (e.busy) return;
    e.busy = true;
    /** @type {HTMLElement} */ (layer.current).style.pointerEvents = 'none';
    if (e.hero) { e.hero.el.remove(); e.hero = null; }   // still shrinking: it grows back from its card
    const t = now.current.tabs.find((x) => x.id === id);
    const box = e.pic(id); const r = box ? box.getBoundingClientRect() : null;
    const seen = !!r && r.width > 0 && r.bottom > 0 && r.top < glassH();
    const h = hero(t ? pictureOf(t) : null);
    if (box) box.style.visibility = 'hidden';
    const from = seen && r ? { transform: h.at(r) } : { transform: 'scale(0.92)', opacity: 0 };
    const a = move(h.el, [from, { transform: h.full, opacity: 1 }], { duration: GROW_MS });
    stageLights(false, seen ? r : null);
    land(h, a, change, 90);
  };
  /** The hero is moving: change the tab under it, and when the page stands there and the hero has arrived, uncover the page.
   * @param {any} h @param {any} a its motion @param {(() => void) | undefined} change @param {number} ms */
  const land = (h, a, change, ms) => {
    const uncover = () => {
      if (!layer.current) return;
      layer.current.style.background = 'none'; /** @type {HTMLElement} */ (scroller.current).style.visibility = 'hidden';
      move(h.el, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'linear' }).finished.then(gone, gone);
    };
    // The motion is under way before the page is drawn: its first frame must not wait for that.
    a.ready.then(() => afterPaint(() => { if (change) change(); whenPageStands(() => a.finished.then(uncover, uncover)); }), gone);
  };
  const leave = () => grow(now.current.active.id);
  const select = (/** @type {string} */ id) => {
    const i = now.current.tabs.findIndex((t) => t.id === id);
    if (i < 0) return;
    // Its place is asked for as it is shown: a card closed just before may have gone by then.
    grow(id, i === now.current.activeTabIdx ? undefined : () => { const at = now.current.tabs.findIndex((t) => t.id === id); if (at >= 0) now.current.actions.switchToTab(at); });
  };
  const openNew = () => {
    if (e.busy) return;
    if (now.current.tabs.length >= now.current.actions.MAX_TABS) { now.current.actions.openNewTab(); return; }   // it says why not
    e.busy = true;
    const L = /** @type {HTMLElement} */ (layer.current); L.style.pointerEvents = 'none';
    // Home as it was last seen in any tab, else an empty page, rising from the button.
    const known = now.current.tabs.map((t) => ((t.screen || 'home') === 'home' ? pictureOf(t) : null)).find((p) => p && fits(p, now.current.look)) || null;
    const b = /** @type {HTMLElement} */ (L.querySelector('.tab-switcher-new')).getBoundingClientRect();
    const h = hero(known); const s = 0.3;
    h.el.style.borderRadius = '46px';
    const a = move(h.el, [{ transform: `translate(${b.left + b.width / 2 - h.w * s / 2}px, ${b.top - 40}px) scale(${s})`, opacity: 0 }, { opacity: 1, offset: 0.35 }, { transform: h.full, opacity: 1 }], { duration: GROW_MS });
    stageLights(false, null);
    land(h, a, () => now.current.actions.openNewTab(), 120);
  };

  /* ── the place in the list: how much of it lies above, for the phone turned lays the cards in other columns ── */
  const place = React.useRef({ above: 0, ...glass });
  /** By the grid's own height: a card in motion makes the scroller's longer. */
  const past = () => { const S = scroller.current, G = grid.current; return S && G ? Math.max(1, G.offsetTop + G.offsetHeight - S.clientHeight) : 1; };
  /** Not between the turn and its new columns: the list was cut short under him. */
  const notePlace = () => { const S = scroller.current, p = place.current; if (S && p.w === glassW() && p.h === glassH()) p.above = S.scrollTop / past(); };
  React.useLayoutEffect(() => {
    const was = place.current; place.current = { ...was, ...glass };
    if (scroller.current && (was.w !== glass.w || was.h !== glass.h)) scroller.current.scrollTop = Math.round(was.above * past());
  }, [glass]);

  /* ── opening ──────────────────────────────────────────────────────────── */
  React.useLayoutEffect(() => {
    const L = /** @type {HTMLElement} */ (layer.current); const S = /** @type {HTMLElement} */ (scroller.current);
    const mine = now.current.active;
    const p = takeLive(mine, now.current.look);
    loadPictures(now.current.tabs); readyPictures();
    // The card of this tab, in the middle of the list where the list allows it.
    const c = e.card(mine.id);
    if (c) S.scrollTop = c.offsetTop - Math.max(0, (S.clientHeight - c.offsetHeight) / 2);
    const box = e.pic(mine.id);
    const offPictures = subscribePictures(e.paint);
    if (!e.all) {
      e.io = new IntersectionObserver((list) => {
        for (const x of list) { const id = /** @type {HTMLElement} */ (x.target).dataset.tab; if (!id) continue; if (x.isIntersecting) e.near.add(id); else e.near.delete(id); }
        e.paint();
      }, { root: S, rootMargin: '60% 0px' });
    }
    if (p && box) {
      const r = box.getBoundingClientRect(); const h = hero(p);
      const a = move(h.el, [{ transform: h.full }, { transform: h.at(r) }], { duration: OPEN_MS });
      e.hero = h;
      stageLights(true, r);
      a.finished.then(() => afterPaint(() => { if (e.hero === h) { h.el.remove(); e.hero = null; } }), () => {});
    } else move(L, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 }).finished.then(() => {}, () => {});
    // The phone turned: the page lies anew, so it is taken again, and its new picture has TabStage draw the others anew.
    // By the width alone: a keyboard up for a tab's name takes only height.
    const again = () => { const { active: on, look: as } = now.current; const had = pictureOf(on); if (had && had.w !== glassW() && !e.busy) takeLive(on, as); };
    /** @type {any} */ let turned = null;
    // Turned back, every other card has its page as it lay before: TabStage draws one at a time, and among many tabs the last waits long.
    /** @type {Map<string, any>} */ const lay = new Map();
    const back = () => {
      for (const t of now.current.tabs) {
        const p = pictureOf(t); if (!p || p.w === glassW()) continue;
        lay.set(p.w + t.id, p); const was = t === now.current.active ? null : lay.get(glassW() + t.id);
        if (was && was.key === p.key && was.look === now.current.look && sameStyles(was)) keepPicture(t, was, now.current.look);
      }
    };
    const size = () => { setGlass({ w: glassW(), h: glassH() }); back(); e.drawn.clear(); requestAnimationFrame(e.paint); clearTimeout(turned); turned = setTimeout(() => whenPageStands(again), TURN_MS); };
    window.addEventListener('resize', size);
    return () => { clearTimeout(turned); window.removeEventListener('resize', size); offPictures(); if (e.io) e.io.disconnect(); e.queue.clear(); press.current.destroy(); if (swipe.current) swipe.current.end(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens; everything it reads is read through `now`
  }, []);

  /* ── the list changes: what stays glides to its new place, what came back comes in ── */
  const places = React.useRef(/** @type {Map<string, DOMRect> | null} */ (null));
  const cards = () => [...(grid.current ? grid.current.querySelectorAll('[data-tab]') : [])].map((x) => /** @type {HTMLElement} */ (x));
  /** Where each card is now, with whatever is moving it. */
  const note = () => { places.current = new Map(cards().map((c) => [/** @type {string} */ (c.dataset.tab), c.getBoundingClientRect()])); };
  React.useLayoutEffect(() => {
    if (e.io) { e.io.disconnect(); for (const c of cards()) e.io.observe(c); }
    notePlace();
    const was = places.current; places.current = null;
    if (was) for (const c of cards()) {
      const a = was.get(/** @type {string} */ (c.dataset.tab)); const r = c.getBoundingClientRect();
      if (r.bottom < -r.height || r.top > glassH() + r.height) continue;
      if (!a) move(c, [{ opacity: 0, transform: 'scale(0.86)' }, { opacity: 1, transform: 'none' }], { duration: GLIDE_MS, fill: 'none' });
      else if (Math.abs(a.left - r.left) > 0.5 || Math.abs(a.top - r.top) > 0.5) move(c, [{ transform: `translate(${a.left - r.left}px, ${a.top - r.top}px)` }, { transform: 'none' }], { duration: GLIDE_MS, fill: 'none' });
    }
    e.paint();
    // The page of a tab that came on screen under the switcher (Home in place of the last tab, one brought back after the phone was turned) is there to be taken.
    const wants = () => { const p = pictureOf(active); return !p || p.w !== glassW(); };
    if (active && wants()) whenPageStands(() => { if (now.current.active && now.current.active.id === active.id && wants()) takeLive(active, now.current.look); });
    // The button that closed the last tab is gone with it: the focus is on the card left, not on the page behind.
    if (blank) afterPaint(() => { const b = grid.current && /** @type {HTMLElement | null} */ (grid.current.querySelector('.tab-tile-open')); if (b && !(trapRef.current && trapRef.current.contains(document.activeElement))) b.focus({ preventScroll: true }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the list and the tab on screen are what it follows
  }, [tabs, activeTabIdx]);

  /** Close one card: it goes, then the rest close up. @param {string} id @param {number} [dx] where a swipe left it, in px */
  const close = (id, dx = 0) => {
    const c = e.card(id); const i = now.current.tabs.findIndex((t) => t.id === id);
    if (i < 0 || e.busy || blank) return;
    const w = glassW();
    const a = c ? move(c, dx ? [{ transform: `translateX(${dx}px)`, opacity: 0.8 }, { transform: `translateX(${Math.sign(dx) * w}px)`, opacity: 0 }]
      : [{ transform: 'none', opacity: 1 }, { transform: 'scale(0.86)', opacity: 0 }], { duration: GONE_MS, easing: 'ease-out' }) : null;
    const commit = () => {
      const at = now.current.tabs.findIndex((t) => t.id === id); if (at < 0) return;
      const held = !!c && c.contains(document.activeElement);
      // Drawn at once: a card tapped or closed in the same frame counts its place in the list as it is now.
      note(); ReactDOM.flushSync(() => now.current.actions.closeTab(at));
      if (held) afterPaint(() => { const n = cards()[Math.min(at, cards().length - 1)]; const b = n && /** @type {HTMLElement | null} */ (n.querySelector('.tab-tile-open')); if (b) b.focus({ preventScroll: true }); });
    };
    if (a) a.finished.then(commit, commit); else commit();
  };

  /* ── hold and move ────────────────────────────────────────────────────── */
  const press = React.useRef(/** @type {any} */ (null));
  /** The card a finger went down on: the list may close up under it before it lifts. */
  const under = React.useRef('');
  if (!press.current) {
    /** @param {any} g @param {number} x @param {number} y */
    const follow = (g, x, y) => {
      const d = g.data; const S = /** @type {HTMLElement} */ (scroller.current);
      const dx = x - g.startX; const dy = y - g.startY + (S.scrollTop - d.scroll0);
      if (Math.abs(x - d.x0) > 8 || Math.abs(y - d.y0) > 8) d.moved = true;
      d.x = x; d.y = y;
      d.card.style.transform = `translate(${dx}px, ${dy}px) scale(1.04)`;
      const cx = d.slots[g.idx].cx + dx; const cy = d.slots[g.idx].cy + dy;
      let best = g.idx; let min = Infinity;
      d.slots.forEach((/** @type {any} */ s, /** @type {number} */ i) => { const k = (cx - s.cx) ** 2 + (cy - s.cy) ** 2; if (k < min) { min = k; best = i; } });
      if (best === g.targetIdx) return;
      g.targetIdx = best;
      d.cards.forEach((/** @type {HTMLElement} */ c, /** @type {number} */ i) => {
        if (i === g.idx) return;
        const to = g.idx < best ? (i > g.idx && i <= best ? i - 1 : i) : (i >= best && i < g.idx ? i + 1 : i);
        c.style.transition = `transform ${GLIDE_MS}ms ${EASE}`;
        c.style.transform = to === i ? '' : `translate(${d.slots[to].cx - d.slots[i].cx}px, ${d.slots[to].cy - d.slots[i].cy}px)`;
      });
    };
    const settle = (/** @type {any} */ g, /** @type {boolean} */ keep) => {
      const d = g.data; cancelAnimationFrame(d.raf);
      if (keep) eatClick();
      note();
      for (const c of d.cards) { c.style.transition = ''; c.style.transform = ''; }
      setLifted('');
      const to = keep ? g.targetIdx : g.idx;
      if (to !== g.idx) now.current.actions.reorderTabs(g.idx, to);
      else { const r = places.current && places.current.get(d.id); places.current = null; const n = d.card.getBoundingClientRect(); if (r) move(d.card, [{ transform: `translate(${r.left - n.left}px, ${r.top - n.top}px)` }, { transform: 'none' }], { duration: GLIDE_MS, fill: 'none' }); }
      if (keep && !d.moved) setSheet({ kind: 'tab', id: d.id });
    };
    press.current = createPressDrag({
      holdMs: HOLD_MS, glowMs: 1e9, driftPx: 9,
      onEngage: (/** @type {any} */ g) => {
        if (e.busy) return;
        const S = /** @type {HTMLElement} */ (scroller.current); const list = cards();
        const top = S.scrollTop; const at = list.findIndex((c) => c.dataset.tab === under.current);
        if (at < 0) return;
        g.idx = g.targetIdx = at;
        Object.assign(g.data, { id: list[g.idx].dataset.tab, card: list[g.idx], cards: list, scroll0: top, x0: g.lastX, y0: g.lastY, x: g.lastX, y: g.lastY, moved: Math.max(Math.abs(g.lastX - g.startX), Math.abs(g.lastY - g.startY)) > 9,   // a mouse drags without a hold
          slots: list.map((c) => { const r = c.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }) });
        setLifted(g.data.id);
        g.data.card.style.transition = `transform 140ms ${EASE}`; g.data.card.style.transform = 'scale(1.04)';
        pickupBuzz(12);
        // near the top or the bottom the list goes along
        const roll = () => {
          const y = g.data.y; const H = glassH(); const v = y < 110 ? -(110 - y) / 9 : y > H - 130 ? (y - (H - 130)) / 9 : 0;
          if (v && g.data.moved) { S.scrollTop += v; follow(g, g.data.x, y); }
          g.data.raf = requestAnimationFrame(roll);
        };
        g.data.raf = requestAnimationFrame(roll);
      },
      onDragMove: (/** @type {any} */ g, /** @type {number} */ x, /** @type {number} */ y) => { if (g.data.card) { g.data.card.style.transition = ''; follow(g, x, y); } },
      onCommit: (/** @type {any} */ g) => { if (g.data.card) settle(g, true); },
      onAbortDrag: (/** @type {any} */ g) => { if (g.data.card) settle(g, false); },
    });
  }

  /* ── a sideways swipe closes ──────────────────────────────────────────── */
  const swipe = React.useRef(/** @type {null | { end: () => void }} */ (null));
  const startSwipe = (/** @type {any} */ ev, /** @type {string} */ id) => {
    if (swipe.current) swipe.current.end();
    const c = e.card(id); if (!c) return;
    const x0 = ev.clientX; const y0 = ev.clientY; const pid = ev.pointerId; const w = c.offsetWidth || 1;
    let on = false; let dx = 0; let lastX = x0; let lastT = performance.now(); let v = 0;
    const end = () => {
      document.removeEventListener('pointermove', moveTo, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', cancel, true);
      swipe.current = null;
    };
    const back = () => { if (!on) return; move(c, [{ transform: `translateX(${dx}px)`, opacity: 1 - Math.abs(dx) / (w * 1.6) }, { transform: 'none', opacity: 1 }], { duration: 180, fill: 'none' }); c.style.transform = ''; c.style.opacity = ''; c.classList.remove('is-swiped'); };
    const moveTo = (/** @type {PointerEvent} */ m) => {
      if (m.pointerId !== pid) return;
      dx = m.clientX - x0; const dy = m.clientY - y0;
      if (!on) {
        if (press.current.isDragging() || (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx))) { end(); return; }
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        on = true; press.current.forceReset(); c.classList.add('is-swiped');
      }
      const t = performance.now(); if (t > lastT) { v = v * 0.5 + ((m.clientX - lastX) / (t - lastT)) * 0.5; lastX = m.clientX; lastT = t; }
      c.style.transform = `translateX(${dx}px)`; c.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / (w * 1.6)));
    };
    const up = (/** @type {PointerEvent} */ m) => {
      if (m.pointerId !== pid) return;
      end();
      if (!on) return;
      eatClick();
      const far = Math.abs(dx) > w * 0.4 || (Math.abs(v) > 0.45 && Math.sign(v) === Math.sign(dx) && Math.abs(dx) > 24);
      if (far && !blank) close(id, dx); else back();
    };
    const cancel = (/** @type {PointerEvent} */ m) => { if (m.pointerId === pid) { end(); back(); } };
    document.addEventListener('pointermove', moveTo, true); document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', cancel, true);
    swipe.current = { end };
  };

  const onDown = (/** @type {any} */ ev, /** @type {number} */ i, /** @type {string} */ id) => {
    if (e.busy || ev.isPrimary === false || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    under.current = id;
    press.current.start(i, ev.clientX, ev.clientY, ev.pointerId);
    startSwipe(ev, id);
  };
  const tapped = (/** @type {string} */ id) => { if (!press.current.suppressed()) select(id); };
  const onKey = (/** @type {any} */ ev, /** @type {number} */ i, /** @type {string} */ id) => {
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); close(id); return; }
    const cols = grid.current ? getComputedStyle(grid.current).gridTemplateColumns.split(' ').length : 2;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[/** @type {string} */ (ev.key)];
    if (!step) return;
    const n = cards()[i + step]; const b = n && /** @type {HTMLElement | null} */ (n.querySelector('.tab-tile-open'));
    ev.preventDefault(); if (b) { b.focus(); n.scrollIntoView({ block: 'nearest' }); }
  };

  useModalRegistry({ id: 'tab-switcher', dismiss: leave, active: true });

  const twice = tabs.length - new Set(tabs.map((t) => tabContentKey(t, true))).size;
  const loose = tabs.filter((t) => !t.pinned).length;
  const lone = tabs.length === 1;
  const blank = lone && (tabs[0].screen || 'home') === 'home' && !tabs[0].pinned && !tabs[0].customTitle;
  const here = active ? tabLabel(active).title : 'the page';
  return (
    <div className="tab-switcher" role="dialog" aria-modal="true" aria-labelledby="tab-switcher-title"
      ref={(el) => { layer.current = el; trapRef.current = el; }}
      style={/** @type {any} */ ({ '--glass-w': glass.w, '--glass-h': glass.h })}>
      <div className="top-nav top-nav-utility tab-switcher-bar">
        {utilityNav({ title: 'Tabs', titleId: 'tab-switcher-title', onBack: leave, backLabel: 'Back to ' + here })}
        <TabsNavBtn open onPress={leave} />
        {blank ? <span className="bar-action" aria-hidden="true" style={{ visibility: 'hidden' }} />   /* the tabs button keeps its place */
          : <BarMenu label="Tab options" onClick={() => setSheet({ kind: 'all' })} />}
      </div>
      <div className="tab-switcher-scroll" ref={scroller} onScroll={notePlace}>
        <ul className={'tab-grid' + (lone ? ' is-one' : '')} ref={grid}>
          {tabs.map((t, i) => {
            const { title, subtitle } = tabLabel(t);
            const on = t === active;
            const which = tabs.some((o) => o !== t && tabLabel(o).title === title) ? `, tab ${i + 1}` : '';   // two on Home are both "Read"
            return (
              <li key={t.id} data-tab={t.id} className={'tab-tile' + (on ? ' is-on' : '') + (lifted === t.id ? ' is-lifted' : '')}
                onPointerDown={(ev) => onDown(ev, i, t.id)}
                onContextMenu={(ev) => { ev.preventDefault(); const touch = /** @type {any} */ (ev.nativeEvent).pointerType === 'touch' || press.current.isDragging(); if (!touch) setSheet({ kind: 'tab', id: t.id }); }}
                onDragStart={(ev) => ev.preventDefault()}>
                <button type="button" className="tab-tile-open" data-autofocus={on ? '' : undefined} aria-current={on ? 'true' : undefined}
                  aria-label={title + (subtitle ? ', ' + subtitle : '') + `. Tab ${i + 1} of ${tabs.length}` + (t.pinned ? ', pinned' : '')}
                  onClick={() => tapped(t.id)} onKeyDown={(ev) => onKey(ev, i, t.id)} />
                <span className="tab-tile-pic">
                  <span className="tab-tile-name" aria-hidden="true"><b>{title}</b>{subtitle}</span>
                  <span className="page-picture" aria-hidden="true" {...{ inert: '' }} />
                </span>
                <span className="tab-tile-foot">
                  <span className="tab-tile-text" aria-hidden="true">
                    <span className="tab-tile-title">{t.pinned ? <UiIcon name="pin" size="sm" /> : null}{title}</span>
                    {subtitle ? <span className="tab-tile-sub">{subtitle}</span> : null}
                  </span>
                  <button type="button" className="tab-tile-more" aria-haspopup="dialog" onClick={() => setSheet({ kind: 'tab', id: t.id })}>{'Move, pin or name ' + title + which}</button>
                  {blank ? null : (
                    <button type="button" className="tab-tile-x" title="Close tab" aria-label={'Close ' + title + which} onPointerDown={(ev) => ev.stopPropagation()} onClick={() => close(t.id)}>
                      <UiIcon name="x" size="sm" /></button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="tab-switcher-foot">
        <UiButton kind="primary" icon="plus" className="tab-switcher-new" onClick={openNew}>New tab</UiButton>
      </div>
      <Sheets sheet={sheet} setSheet={setSheet} tabs={tabs} actions={actions} twice={twice} loose={loose} blank={blank} close={close} note={note} />
    </div>
  );
}

/** What the ⋯ of the bar and a held card offer.
 * @param {{ sheet: any, setSheet: (s: any) => void, tabs: any[], actions: any, twice: number, loose: number, blank: boolean, close: (id: string) => void, note: () => void }} props
 *   blank  one tab, on Home, with neither pin nor name: closing it would put the same back */
function Sheets({ sheet, setSheet, tabs, actions, twice, loose, blank, close, note }) {
  const [name, setName] = React.useState('');
  const i = sheet && sheet.id ? tabs.findIndex((t) => t.id === sheet.id) : -1;
  const t = i >= 0 ? tabs[i] : null;
  const label = t ? tabLabel(t) : { title: '', subtitle: '' };
  const done = () => setSheet(null);
  const pinned = tabs.length > loose ? 'Pinned tabs stay open' : undefined;
  const others = tabs.filter((x) => x !== t && !x.pinned).length;
  const shift = (/** @type {number} */ d) => { note(); actions.reorderTabs(i, i + d); };
  const rename = () => { actions.renameTab(i, name); };
  /** @type {any[]} */
  const all = [
    twice > 0 && { id: 'twice', icon: 'copy', label: twice === 1 ? 'Close the duplicate' : `Close ${twice} duplicates`, onSelect: () => { note(); actions.deduplicateTabs(); } },
    loose > 0 && { id: 'all', icon: 'trash', label: loose === tabs.length ? 'Close all tabs' : `Close ${loose} ${loose === 1 ? 'tab' : 'tabs'}`, sub: pinned, onSelect: () => { note(); actions.closeAllTabs(); } },
  ].filter(Boolean);
  /** @type {any[]} */
  const one = [
    { id: 'pin', icon: 'pin', label: t && t.pinned ? 'Unpin' : 'Pin', sub: t && t.pinned ? undefined : 'Stays when you close all', onSelect: () => { note(); actions.togglePinTab(i); } },
    { id: 'name', icon: 'pen', label: t && t.customTitle ? 'Change its name' : 'Give it a name', keepOpen: true, onSelect: () => { setName((t && t.customTitle) || ''); setSheet({ kind: 'name', id: sheet.id }); } },   // in the tap itself: an iPhone brings its keyboard up for no other focus
    i > 0 && { id: 'up', icon: 'back', label: 'Move earlier', keepOpen: true, onSelect: () => shift(-1) },
    i >= 0 && i < tabs.length - 1 && { id: 'down', icon: 'chev', label: 'Move later', keepOpen: true, onSelect: () => shift(1) },
    others > 0 && { id: 'others', icon: 'x', label: others === 1 ? 'Close the other tab' : `Close the ${others} other tabs`, onSelect: () => { note(); actions.closeOtherTabs(i); } },
    !blank && { id: 'close', icon: 'trash', label: 'Close this tab', onSelect: () => close(sheet.id) },
  ].filter(Boolean);
  return (
    <>
      <ActionSheet open={!!sheet && sheet.kind === 'all'} onClose={done} title={tabs.length === 1 ? 'One tab' : `${tabs.length} tabs`} actions={all}>
        {all.length ? null : <p className="ui-sheet-note">Every tab is pinned. {byHand('Press and hold', 'Right-click')} a tab to unpin it.</p>}
      </ActionSheet>
      <ActionSheet open={!!t && sheet.kind === 'tab'} onClose={done} title={label.title} sub={label.subtitle || undefined} actions={one} />
      <ActionSheet open={!!t && sheet.kind === 'name'} onClose={done} title="Name this tab" className="tab-name-sheet" confirm={{ label: 'Save', onConfirm: rename }}>
        <label className="ui-field is-square">
          <input type="text" value={name} maxLength={60} placeholder={t ? tabLabel({ ...t, customTitle: '' }).title : ''} aria-label="Name" autoFocus
            onChange={(ev) => setName(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') { rename(); done(); } }} />
        </label>
      </ActionSheet>
    </>
  );
}
