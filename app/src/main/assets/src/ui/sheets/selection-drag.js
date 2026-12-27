// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   selection-drag — a selection being dragged stays in the reading column,
   and an end held at the edge scrolls the column gently (rs1, 2026-10-22)
   ═══════════════════════════════════════════════════════════════════════
   Bundled into bundle-d; SelectionToolbar starts it once (it is always mounted).

   Corbin, 2026-10-22: "if I highlight something and scroll to highlight more,
   instead of scrolling the page up or down gently to continue highlighting,
   sometimes it'll highlight for instance the media player, or it'll suddenly
   highlight the entire page including other UI elements, or my select will
   drop entirely".

   Measured on the S22 with real touches (lanes/readalong/out/rs1):
   - A handle dragged onto the mini player put the selection's end on the
     page's last element (a hidden toast after the app): 2585 characters, the
     rest of the chapter, the swipe previews and the player. Over chrome the
     browser takes the nearest text in DOCUMENT order, not on screen.
   - Dragged up over the top bar (in flow above the column, no text under it),
     the end went to the page's first text (the hero) and the browser scrolled
     the column to the top to show it.
   - The old edge scroll measured the moving end by the WHOLE selection's box
     when the end had none of its own (that hidden toast), so the escape read
     as "at the top" and wound the column up at 1500 px/s.
   - While a handle is dragged the page hears no touch or pointer event; the
     contextmenu the browser sends after the lift is the one sign the finger
     has left the glass.
   - A selection the page sets while a handle is held ENDS the browser's drag
     (it sends that contextmenu 2 ms later, and the finger moves nothing after
     it): the end must never be set from here until the lift.

   So, while a selection that starts in a reading column is dragged:
   1. the chrome around the column takes no touches (body.sel-dragging in
      app.css: bars, pills, toasts), so the browser finds the text under the
      finger, even text under the mini player, and the selection toolbar waits
      for the lift (selectionDragging);
   2. a scroll the browser makes to show an end it put far away (the hero) is
      undone;
   3. an end at the top or bottom edge of the reading text (or past it, or lost
      past it) scrolls the column gently, faster the deeper it goes; the
      browser moves the end onto the text that comes under the finger as the
      finger moves;
   4. at the lift the end goes where the reader saw it: onto the reading text
      that shows, at the finger's line, when the browser had lost it, left it
      under the player or the bars, or the column had scrolled under a still
      finger since the browser last moved it. An end set from here has no
      handles on Android: there the browser's own end stands unless it was lost
      or is more than KEEP_LINES from the finger, and a frame after the lift the
      column scrolls just far enough to show one that is hidden;
   5. it all stops at the lift (contextmenu), on a new touch, or when the
      selection goes. With no lift heard, the scroll stops SCROLL_LEASE_MS
      after the browser last moved an end it can see, and at LEASE_MS the drag
      ends as if lifted (a safety net).
   While a drag is on, only the reading column is selectable (app.css), so an
   end dragged past the chapter's last line stays on it: the browser had put
   it on an empty marker after the column, off the screen.
   A mouse drag survives an end set by the page, and the page hears its
   pointer: the column scrolls the same gentle way while the mouse is held at
   an edge or past it, the end goes onto the text under the mouse each frame
   and at once when the browser loses it, and a scroll the browser makes on
   its own is undone (its autoscroll ran ~2000 px/s with the mouse just over
   the top bar, and none with it over the player); the wheel still scrolls.
   A selection made with the keyboard is never touched.

   AN IPHONE OR IPAD (Brianna, 12-23: "It's glitching out when I'm trying to highlight a selection"). Safari tells the
   page nothing of a finger on a handle: no touch, no pointer, no contextmenu at the lift; only that the selection
   changed. What is known there, from WebKit's own code and tried in its engine (tools/e2e-select.mjs):
   - It names the ends by their place, never by the hand: the anchor is the first, the focus the last. With the START
     handle dragged it is the anchor that moves; heard as "the end did not move", nothing guarded it, and over the top
     bar the selection ran to the first words of the page, the bar's own among them.
   - Each move starts from the selection as it stands, so the page MAY set the end that is held.
   - Near the glass's edge the browser scrolls the column every 50 ms, by as much as it takes the finger to be past it:
     66 to 86 px a time at the top, where the bar stands over the column (1300 px/s and more: the page flew to its first
     words), and leaves the end behind. That scroll is put back before it paints, and is the one word there is of the
     finger: it is still down, and how far out (fingerFrom). So the column goes at this file's own speed, the end keeps
     to the line at the edge, and both stop as soon as the finger is up.
   - Inside the edge band the end follows a finger that is never quite still; with no such move for QUIET_MS, or, where
     the column goes slowly, for the time a line and a bit takes to pass, it is up.
   ═══════════════════════════════════════════════════════════════════════ */

import { scrollBehavior } from '../../utils/reduced-motion.js';
import { hasGoogleBar } from './google-bar.js';

/** px inside the reading text's top or bottom edge where an end held there starts the scroll. */
export const DRAG_BAND = 56;
/** px/s at the band's inner edge, and at its deepest (an end past the edge by a band). The S22 at 90-480 ran
    410-480 px/s with the finger on the mini player: too fast to stop on a verse. */
export const SPEED_MIN = 60;
export const SPEED_MAX = 320;
/** The browser has not moved an end it can see for this long: the scroll stops until it does. A finger held on
    the glass moves a hair now and then, and the text moving under it moves the end, so only a lift (or a finger
    quite still) goes this long without; this bounds a scroll after a lift no contextmenu told of. An end the
    browser LOST past an edge (the finger over the top bar, no text under it) cannot move while the finger stays
    there, so that scroll goes on until the lift, whose contextmenu comes there too (S22). */
export const SCROLL_LEASE_MS = 1500;
/** ... and for this long, whatever the end: the drag is over, as if lifted (a safety net). */
export const LEASE_MS = 8000;
/** ... but only this long on a browser that has sent no contextmenu for a touch (iPhone and iPad Safari send none
    for a long-press or at a lift): there nothing but the lease ends a drag whose lift was not heard, and for 8 s
    the selection sheet either stayed away or sat on screen taking no touches, so a tap on Copy went through it to
    the page and cleared the selection (a reader's report, 2026-11-20). Chrome on Android sends the long-press's
    own contextmenu before any drag can start, so it keeps LEASE_MS. */
export const NO_MENU_LEASE_MS = 1000;
/** On an iPhone: the scroll goes on this long after the browser last moved the end (a finger inside the edge band)... */
export const QUIET_MS = 300;
/** ... or last scrolled the column itself, which it does every 50 ms while a finger is held past the edge. */
export const PUSH_MS = 140;

/** The swipe previews: inert clones of the neighbour pages (ScreenLayout). */
const OFF_PAGE = '[inert]';
/** Words inside the column that are not reading text: a press there is no place for an end. */
const NOT_TEXT = 'button, input, textarea, [contenteditable]:not([contenteditable="false"]), .mini-title, .back-hint-row, .bottom-nav, .sel-toolbar';

/**
 * How fast (px/s, + down, - up) the column scrolls for an end at `y`, or 0
 * outside the bands. The speed climbs from SPEED_MIN at the band's inner edge,
 * through a quarter of the way at the edge itself, to SPEED_MAX a band past
 * it (a finger deep in the mini player), squared so the start is soft. Where the glass ends sooner than that (`glass`,
 * the height of the screen: a column that reaches its foot), the top speed is reached at the glass's own edge.
 * @param {{ y: number, top: number, bottom: number, band?: number, min?: number, max?: number, glass?: number }} a
 * @returns {number}
 */
export function edgeScrollSpeed({ y, top, bottom, band = DRAG_BAND, min = SPEED_MIN, max = SPEED_MAX, glass = Infinity }) {
  if (!(bottom > top) || !Number.isFinite(y)) return 0;
  // A short column keeps a still middle: the two bands never meet.
  const b = Math.max(1, Math.min(band, (bottom - top) / 3));
  const speed = (/** @type {number} */ into, /** @type {number} */ room) => { const d = Math.min(1, into / (b + Math.max(0, Math.min(b, room)))); return min + (max - min) * d * d; };
  if (y > bottom - b) return speed(y - (bottom - b), glass - bottom);
  if (y < top + b) return -speed((top + b) - y, Number.isFinite(glass) ? top : b);
  return 0;
}

/** The top edge of the bottom dock: the highest visible floating bottom control (the mini player and its pull
    tab, the auto-scroll and find pills), or the viewport's bottom when none shows.
    @param {Document} [doc] @param {number} [vh] @returns {number} */
export function dockTop(doc = document, vh = window.innerHeight) {
  let top = vh;
  for (const el of doc.querySelectorAll('.audio-bar, .audio-bar-pull, .ascroll-pill, .find-pill')) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height && r.top < top && getComputedStyle(el).display !== 'none') top = r.top;
  }
  return top;
}

/** Where the reading text shows in `col`: under the bands pinned at its top (the "Back to" row, the page's
    mini title once shown) and above the bottom dock.
    @param {Element} col @returns {{ top: number, bottom: number, left: number, right: number }} */
export function readingEdges(col) {
  const box = col.getBoundingClientRect();
  let top = box.top + (parseFloat(/** @type {HTMLElement} */ (col).style.getPropertyValue('--sel-under')) || 0);
  for (const el of col.querySelectorAll('.back-hint-row, .mini-title.shown')) {
    const r = el.getBoundingClientRect();
    if (r.height && r.bottom > top && r.top < box.top + 200) top = r.bottom;
  }
  const doc = col.ownerDocument || document;
  const vh = (doc.defaultView || window).innerHeight;
  return { top, bottom: Math.min(box.bottom, dockTop(doc, vh)), left: box.left, right: box.right };
}

/** The live reading column a node is in (a .screen-scroll that is no swipe preview), or null.
    @param {Node | null} node @returns {Element | null} */
export function liveColumnOf(node) {
  const el = node && (node.nodeType === 1 ? /** @type {Element} */ (node) : node.parentElement);
  const col = el ? el.closest('.screen-scroll') : null;
  return col && !col.closest(OFF_PAGE) ? col : null;
}

/** Is a selection end being dragged now? The selection toolbar raises at the lift, not in the middle of a drag.
    @param {Document} [doc] */
export function selectionDragging(doc = document) {
  return !!doc.body && doc.body.classList.contains('sel-dragging');
}

/** The caret at a point of the screen ({ node, offset }), or null.
    @param {Document} doc @param {number} x @param {number} y */
export function caretAt(doc, x, y) {
  const d = /** @type {any} */ (doc);
  try {
    if (typeof d.caretPositionFromPoint === 'function') {
      const p = d.caretPositionFromPoint(x, y);
      if (p && p.offsetNode) return { node: /** @type {Node} */ (p.offsetNode), offset: /** @type {number} */ (p.offset) };
    }
    if (typeof d.caretRangeFromPoint === 'function') {
      const r = d.caretRangeFromPoint(x, y);
      if (r) return { node: r.startContainer, offset: r.startOffset };
    }
  } catch (_e) { /* a point off the page */ }
  return null;
}

/** Is a caret on words of the column (not its chrome, nor a decoration a selection cannot take: the ✦ ornament)?
    @param {{ node: Node }} c @param {Element} col */
function onColumnText(c, col) {
  const el = c.node.nodeType === 1 ? /** @type {Element} */ (c.node) : c.node.parentElement;
  if (!el || !col.contains(el) || c.node.nodeType !== 3 || el.closest(NOT_TEXT)) return false;
  const cs = /** @type {any} */ (getComputedStyle(el));
  return (cs.userSelect || cs.webkitUserSelect) !== 'none';
}

/** Where a selection end stands on the screen, or null when it has no place there (an empty or hidden element).
    Safari gives a caret at the end of a wrapped line no box (every finger in the right margin puts one there), nor one in
    the space between two blocks: it stands at the edge of the nearest letter beside it, or of the block beside it.
    @param {Document} doc @param {Node} node @param {number} offset */
function caretBox(doc, node, offset) {
  const at = (/** @type {DOMRect | undefined} */ b, /** @type {number} */ x) => (b && (b.width || b.height) ? { x, y: (b.top + b.bottom) / 2, h: b.height || 0 } : null);
  try {
    const r = doc.createRange();
    r.setStart(node, offset);
    r.collapse(true);
    const own = r.getClientRects()[0];
    if (own && (own.width || own.height)) return at(own, own.left);
    if (node.nodeType === 3) {
      const len = /** @type {Text} */ (node).data.length;
      for (let i = 0; i < 4; i++) {
        for (const s of [offset - 1 - i, offset + i]) {
          if (s < 0 || s >= len) continue;
          r.setStart(node, s); r.setEnd(node, s + 1);
          const q = r.getClientRects(), b = s < offset ? q[q.length - 1] : q[0];
          if (b && b.width) return at(b, s < offset ? b.right : b.left);
        }
      }
      return null;
    }
    const el = /** @type {Element} */ (node);
    for (const [kid, last] of /** @type {[Node | undefined, boolean][]} */ ([[el.childNodes[offset - 1], true], [el.childNodes[offset], false]])) {
      if (!kid) continue;
      r.selectNodeContents(kid);
      const q = r.getClientRects(), b = last ? q[q.length - 1] : q[0];
      if (b && b.width) return at(b, last ? b.right : b.left);
    }
    const b = el.getBoundingClientRect();
    return at(b, b.left);
  } catch (_e) { return null; }
}

/** The line height of the text in a column (px).
    @param {Element} col */
function lineHeightOf(col) {
  const probe = col.querySelector('[data-hl-key]') || col;
  const lh = parseFloat(getComputedStyle(probe).lineHeight);
  return lh > 0 && Number.isFinite(lh) ? lh : 28;
}

/** @typedef {{ node: Node, offset: number }} End one end of a selection */
/** @param {End | null} a @param {End | null} b */
const same = (a, b) => !!a && !!b && a.node === b.node && a.offset === b.offset;

/**
 * Which end of a selection was dragged, between two looks at it: one end stays where it was, the other moved. Android turns
 * the selection round when its start handle is dragged (the old end becomes the anchor, S22 2026-10-22); an iPhone names the
 * ends by their place, so there the anchor itself moves. Null: nothing moved, or this is another selection.
 * @param {{ a: End, f: End } | null} was @param {{ a: End, f: End }} is @returns {{ fixed: End, moving: End } | null}
 */
export function draggedEnd(was, is) {
  if (!was || (same(was.a, is.a) && same(was.f, is.f))) return null;
  if (same(is.a, was.a) || same(is.a, was.f)) return { fixed: is.a, moving: is.f };
  if (same(is.f, was.f) || same(is.f, was.a)) return { fixed: is.f, moving: is.a };
  return null;
}

/** Firefox on Android. */
export const firefoxTouch = () => /Android.+Firefox/.test(navigator.userAgent);
/** An iPhone or iPad, whatever browser it is (they are all Safari's engine): the only ones that know this property.
    @param {any} win */
export const appleTouch = (win) => { try { return !!win.CSS && win.CSS.supports('-webkit-touch-callout', 'none'); } catch (_e) { return false; } };

/** Safari's autoscroll counts from this far inside the glass, and never as more than this far outside it (WebKit,
    adjustAutoscrollDestinationForInsetEdges). */
const APPLE_INSET = 75, APPLE_MOST = 20;
/** Where the finger is, from one step of Safari's own scroll: `by` px, + down, of a column that ends `gap` px from the
    glass's edge that way. @param {number} by @param {{ top: number, bottom: number }} box the column's @param {number} glass */
export function fingerFrom(by, box, glass) {
  const down = by > 0, gap = down ? glass - box.bottom : box.top, far = Math.abs(by);
  if (far <= gap) return down ? box.bottom + far : box.top - far;
  const from = APPLE_INSET * (1 - Math.min(1, (far - gap) / APPLE_MOST));
  return down ? glass - from : from;
}

/** At the lift on Android an end this many lines from the finger, or fewer, is left as the browser put it. */
const KEEP_LINES = 3;

/** How far past the top of the glass the column reaches while a handle is held on Android (px). */
const REACH = 120;

/** @type {((col: Element, by: number) => void) | null} */
let _shifted = null;
/** The sheet that rises for a selection scrolled its column by `by` px, to keep the words in sight. Where no lift is heard
    the finger may still be on the handle: see onSelectionChange. @param {Element} col @param {number} by */
export function columnShifted(col, by) { if (_shifted) _shifted(col, by); }

/** @type {(() => void) | null} */
let _chosen = null;
/** The page itself just set the selection, with one end left where it was (the sheet's + adds a verse): no handle was
    dragged. Taken for a drag, it left the sheet deaf to a second press for LEASE_MS. */
export function chosenByPage() { if (_chosen) _chosen(); }

/**
 * Start the selection drag guard on `doc`. Returns stop().
 * @param {{ doc?: Document, now?: () => number, frame?: (cb: FrameRequestCallback) => number, cancelFrame?: (id: number) => void, apple?: boolean }} [deps]
 * @returns {() => void}
 */
export function startSelectionDrag(deps = {}) {
  const doc = deps.doc || document;
  const win = /** @type {Window} */ (doc.defaultView || window);
  const now = deps.now || (() => performance.now());
  const frame = deps.frame || ((cb) => win.requestAnimationFrame(cb));
  const cancelFrame = deps.cancelFrame || ((id) => win.cancelAnimationFrame(id));
  const apple = deps.apple === undefined ? appleTouch(win) : deps.apple;
  /** To Firefox on Android its handles are a part of the page: it finds the words under the finger and scrolls at an edge by itself.
      It tells of no lift, so the sheet comes back once the end has stood still a moment. */
  const gecko = firefoxTouch();

  /** The selection as last seen, and the end of it that stays put in this drag. */
  let last = /** @type {{ a: End, f: End } | null} */ (null);
  let fixed = /** @type {End | null} */ (null);
  let pointer = 'touch';            // the last pointer that went down (a handle drag sends none)
  let mouseDown = false;
  let keyAt = -Infinity;            // a key went down: Shift+arrows move the end, leave them be
  let menuAt = -Infinity;           // the last contextmenu: the long-press's own, or the lift after a drag
  let touchMenus = false;           // this browser sends a contextmenu for a touch (so one will tell of a lift)
  /** A hold's words stand as Chrome chose them. Google's Chrome may widen them itself, a third of a second later, once, to what
      Search makes of the words around ("born" to "born again", when its reader let it: "Include surrounding text"). Taken for a
      handle that was dragged, it hid the sheet for LEASE_MS. A finger's first step looks the same; its second one is the drag. */
  let fresh = false;
  let wheelAt = -Infinity;          // the wheel turned: a mouse drag's column may move by it
  /** Where the finger is, as far as the page can know: the end the browser last put down, or the edge the end
      was lost past; for a mouse, the pointer. */
  let finger = { x: 0, y: 0, at: -Infinity };
  /** The browser's last move lost the end past an edge (see SCROLL_LEASE_MS). */
  let lost = false;
  /** Android: the end that was out of sight when a handle was taken hold of, as the reader left it (strayed). */
  let astray = /** @type {End | null} */ (null);
  let pressAt = -Infinity;          // a press the page heard: whatever is chosen just after it, no handle was dragged
  /** An iPhone scrolls the column itself: the finger is past the edge (see onScroll). */
  let pushed = false;
  /** px the column scrolled under the finger since the browser last moved the end. */
  let scrolled = 0;
  /** A selection we set ourselves: its selectionchange is ours. */
  let mine = /** @type {{ a: End, f: End } | null} */ (null);
  /** The column the drag is in, and its scrollTop as we last knew it (to undo a jump the browser makes). */
  let col = /** @type {Element | null} */ (null);
  let knownTop = 0;
  let dragging = false;
  let leaseTimer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
  let raf = 0, lastT = 0, carry = 0;
  /** What the sheet scrolled when it rose, and where the finger was then (iPhone). */
  let shift = /** @type {{ col: Element, by: number, y: number } | null} */ (null);

  /** The page hears nothing of the finger, and may set the end it holds. */
  const silent = () => apple && !mouseDown && pointer !== 'mouse';
  /** Android: while a handle is held the column reaches up under the bar over it, its words where they were. A finger over the
      bar is then over words. With none there the browser took the page's first ones, and all of the letter down from its title
      was lit until the lift. It reaches REACH px past the glass too: an end whose line is cut by the column's edge is
      brought in sight by the browser, two or three lines at a go. (An iPhone's own scroll there is the finger's sign, so
      its column stays.) */
  let under = /** @type {{ frame: HTMLElement, col: HTMLElement, margin: string, padding: string } | null} */ (null);
  const reach = (/** @type {Element | null} */ to) => {
    if (under && under.col === to) return;
    if (under) {
      under.frame.style.marginTop = under.margin;
      under.col.style.paddingTop = under.padding;
      under.col.style.removeProperty('--sel-under');
      under = null;
    }
    const c = /** @type {HTMLElement | null} */ (to), frame = c && /** @type {HTMLElement | null} */ (c.closest('.screen-layout:not([data-list="plan"]) > *'));
    const bar = c ? c.getBoundingClientRect().top : 0, up = bar + REACH;
    if (!c || !frame || !(bar > 0 && bar < 160)) return;
    under = { frame, col: c, margin: frame.style.marginTop, padding: c.style.paddingTop };
    const margin = parseFloat(win.getComputedStyle(frame).marginTop) || 0, padding = parseFloat(win.getComputedStyle(c).paddingTop) || 0;
    frame.style.marginTop = (margin - up) + 'px';
    c.style.paddingTop = (padding + up) + 'px';
    c.style.setProperty('--sel-under', up + 'px');
  };
  const setDragging = (/** @type {boolean} */ on) => {
    dragging = on;
    if (doc.body) doc.body.classList.toggle('sel-dragging', on);
    reach(on && !mouseDown && !silent() && !gecko ? col : null);
  };
  /** A handle taken hold of while the other end is out of sight, up the column or under the sheet. Chrome looks for that end
      where it stands on the glass, finds the column's first words there, or its last, and chooses from those (430 characters
      became 1067). It may not be set right while the handle is held: the end to put back at the lift, or null.
      @param {{ a: End, f: End } | null} was @param {{ a: End, f: End }} is @returns {End | null} */
  const strayed = (was, is) => {
    if (!was || dragging || mouseDown || apple || gecko || now() - pressAt < 500 || same(is.a, was.a) || same(is.a, was.f)) return null;
    const c = liveColumnOf(was.a.node), sheet = doc.querySelector('.sel-toolbar'), at = sheet && sheet.getBoundingClientRect();
    if (!c || !inside(c, was.f.node)) return null;
    const e = readingEdges(c), foot = at && at.height ? Math.min(at.top, e.bottom) : e.bottom;
    const y = (/** @type {End} */ end) => { const b = caretBox(doc, end.node, end.offset); return b ? b.y : NaN; };
    const seen = (/** @type {End} */ end) => y(end) >= e.top && y(end) <= foot;
    const [held, kept] = seen(was.a) ? [was.a, was.f] : [was.f, was.a];
    return seen(held) && !seen(kept) && !seen(is.a) && Math.abs(y(is.f) - y(held)) <= Math.max(3 * lineHeightOf(c), 120) ? kept : null;
  };
  /** ... and there it goes. */
  const putBack = () => {
    const sel = win.getSelection(), to = astray, end = to && sel && !sel.isCollapsed ? movingEnd(sel) : null;
    astray = null;
    if (!sel || !to || !end || same(to, end) || !to.node.isConnected) return;
    fixed = to;
    mine = { a: to, f: end };
    try { sel.setBaseAndExtent(to.node, to.offset, end.node, end.offset); } catch (_e) { mine = null; }
  };
  const stopScroll = () => { if (raf) cancelFrame(raf); raf = 0; lastT = 0; carry = 0; pushed = false; };
  const endDrag = () => {
    if (astray) putBack();
    stopScroll();
    if (leaseTimer) { clearTimeout(leaseTimer); leaseTimer = null; }
    setDragging(false);
    col = null; scrolled = 0; lost = false;
  };
  const armLease = () => {
    if (leaseTimer) clearTimeout(leaseTimer);
    leaseTimer = setTimeout(() => { leaseTimer = null; if (!mouseDown) lifted(); }, touchMenus ? LEASE_MS : NO_MENU_LEASE_MS);
  };
  const speedAt = (/** @type {number} */ y, /** @type {{ top: number, bottom: number }} */ e) => edgeScrollSpeed({ y, top: e.top, bottom: e.bottom, glass: win.innerHeight });
  const elementOf = (/** @type {Node} */ n) => (n.nodeType === 1 ? /** @type {Element} */ (n) : n.parentElement);
  const inside = (/** @type {Element} */ c, /** @type {Node} */ n) => { const el = elementOf(n); return !!el && c.contains(el) && !el.closest(OFF_PAGE); };
  /** The end being dragged, as the selection stands now. @param {Selection} sel @returns {End | null} */
  const movingEnd = (sel) => {
    if (!fixed || !sel.anchorNode || !sel.focusNode) return null;
    const a = { node: sel.anchorNode, offset: sel.anchorOffset }, f = { node: sel.focusNode, offset: sel.focusOffset };
    return same(f, fixed) ? a : f;
  };

  /** Put the end being dragged on the caret `c`; the other stays where it is. */
  const setEnd = (/** @type {Selection} */ sel, /** @type {End} */ c) => {
    if (!fixed || same(movingEnd(sel), c) || same(fixed, c)) return;
    const was = mine;
    mine = { a: fixed, f: c };
    try { sel.setBaseAndExtent(fixed.node, fixed.offset, c.node, c.offset); } catch (_e) { mine = was; }
  };

  /** The caret on the column's text at the line of `y` (kept inside the text that shows), or the nearest line
      toward the middle that has text, up to `reach` lines; `x` is kept inside the column. Null when none has. */
  const caretNear = (/** @type {Element} */ c, /** @type {number} */ y, /** @type {number} */ x, reach = 6) => {
    const e = readingEdges(c);
    const lh = lineHeightOf(c);
    const cx = Math.min(Math.max(x, e.left + 24), e.right - 24);
    const cy = Math.min(Math.max(y, e.top + lh / 2), e.bottom - lh / 2);
    const inward = cy > (e.top + e.bottom) / 2 ? -1 : 1;
    for (let i = 0; i < reach; i++) {
      const hit = caretAt(doc, cx, cy + inward * lh * i);
      if (hit && onColumnText(hit, c)) return hit;
    }
    return null;
  };

  /** At the lift: the end goes onto the reading text that shows, at the finger's line, when the browser lost it
      (the finger is then the edge it was lost past), left it under the dock or the top bands, or the column moved
      under a still finger; else it stays put. On Android an end set from here costs the reader both handles, so the
      browser's own stands wherever it can be shown (lifted), and a finger that moves a hair now and then has it within
      KEEP_LINES. */
  const pinEnd = () => {
    const sel = win.getSelection();
    if (!col || !sel || sel.isCollapsed) return;
    const end = movingEnd(sel);
    if (!end) return;
    const e = readingEdges(col), lh = lineHeightOf(col), hand = !mouseDown && !silent();
    const box = caretBox(doc, end.node, end.offset);
    if (hand && !lost && box && inside(col, end.node) && (box.y > e.bottom || box.y < e.top)) return;
    let y = null, reach = 6;
    if (!inside(col, end.node) || !box || (hand && lost)) y = finger.y;
    else if (box.y > e.bottom) y = e.bottom;
    else if (box.y < e.top) y = e.top;
    // The text under a finger that stayed still: that line only. Past the chapter's last words there is none, and
    // the browser's end (on those words) stands. An iPhone's lift is known only afterwards: the end stays where it was left.
    else if (!silent() && Math.abs(scrolled) >= lh * (hand ? KEEP_LINES : 0.5)) { y = finger.y; reach = 1; }
    const c = y === null ? null : caretNear(col, y, finger.x, reach);
    if (c) setEnd(sel, c);
  };
  /** The lift: the end gets its place and the drag is over. A frame later, with the bars and the sheet where they stay, the
      column brings an end that is still hidden in sight. */
  const lifted = () => {
    if (gecko) { endDrag(); return; }
    if (astray) putBack();
    pinEnd();
    const c = col, sel = win.getSelection(), end = !mouseDown && !silent() && sel ? movingEnd(sel) : null;
    endDrag();
    if (!c || !end) return;
    /** How far the column has to go to show the end, 0 when it does. */
    const hidden = () => {
      const box = c.isConnected && inside(c, end.node) ? caretBox(doc, end.node, end.offset) : null, e = readingEdges(c), lh = lineHeightOf(c);
      return !box ? 0 : box.y < e.top ? box.y - lh - e.top : box.y > e.bottom ? box.y + lh - e.bottom : 0;
    };
    if (hidden()) frame(() => {
      const by = dragging || !last ? 0 : hidden();
      if (by && c.scrollBy) c.scrollBy({ top: by, behavior: scrollBehavior() }); else c.scrollTop += by;
    });
  };

  /** Is the finger still on the glass, as far as the page can know? */
  const held = () => {
    if (mouseDown) return true;
    const quiet = now() - finger.at;
    // The end moves as the next line comes under the finger: at the band's inner edge, 60 px/s, that takes half a second.
    if (silent()) return quiet <= (pushed ? PUSH_MS : QUIET_MS) || (!pushed && !!col && Math.abs(scrolled) < 1.3 * lineHeightOf(col));
    return lost || quiet <= SCROLL_LEASE_MS;
  };

  /** Each frame while the finger is at an edge: scroll the column a little. The end follows where the page may set it: a
      mouse's, and an iPhone's past the edge, where the browser leaves it behind. */
  const tick = (/** @type {number} */ t) => {
    raf = 0;
    const sel = win.getSelection();
    if (!col || !sel || sel.isCollapsed || !sel.rangeCount) { endDrag(); return; }
    if (!held()) { stopScroll(); return; }
    const e = readingEdges(col);
    const v = speedAt(finger.y, e);
    if (!v) { stopScroll(); return; }
    const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 1 / 60;
    lastT = t;
    carry += v * dt;
    const step = Math.trunc(carry);
    carry -= step;
    if (step) {
      const before = col.scrollTop;
      col.scrollTop = before + step;
      knownTop = col.scrollTop;
      scrolled += col.scrollTop - before;
      if (col.scrollTop === before) { stopScroll(); return; }   // the column's end: nothing more to give
    }
    if (mouseDown || (silent() && (pushed || lost))) { const c = caretNear(col, finger.y, finger.x); if (c) setEnd(sel, c); }
    raf = frame(tick);
  };

  /** The first move after the sheet rose lands where the finger had been, not where its words went: the finger had never left
      the handle. The column goes back under it, and the end onto the words it was on. @param {Selection} sel @param {End} moving */
  const unshift = (sel, moving) => {
    const s = shift;
    shift = null;
    if (!s || !s.col.isConnected) return;
    const box = caretBox(doc, moving.node, moving.offset);
    if (!box || Math.abs(s.by) < lineHeightOf(s.col) || Math.abs(box.y - s.y) >= Math.abs(box.y - (s.y - s.by))) return;
    s.col.scrollTop -= s.by;
    const c = caretAt(doc, box.x, box.y);
    if (c && onColumnText(c, s.col)) setEnd(sel, c);
  };

  const onSelectionChange = () => {
    const sel = win.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !sel.anchorNode || !sel.focusNode) {
      last = null; fixed = null; shift = null;
      if (dragging && !mouseDown) endDrag();
      return;
    }
    const prev = last;
    const is = last = { a: { node: sel.anchorNode, offset: sel.anchorOffset }, f: { node: sel.focusNode, offset: sel.focusOffset } };
    const ours = mine;
    mine = null;
    if (ours && same(is.f, ours.f) && same(is.a, ours.a)) return;
    // A change that moved nothing (a selectionchange the page did not cause by moving an end) is left alone: a
    // reader who scrolled away from a selection must not have it brought back to the screen. So is another selection
    // than the one before: the long-press's own is not a drag. A mouse drag is one from its press.
    const kept = strayed(prev, is);
    const drag = kept ? { fixed: is.a, moving: is.f } : draggedEnd(prev, is) || (mouseDown ? { fixed: is.a, moving: is.f } : null);
    if (!drag) return;
    const stays = kept || astray || drag.fixed;
    const c = liveColumnOf(stays.node);
    const el = elementOf(stays.node);
    if (!c || !el || el.closest(NOT_TEXT)) { if (dragging && !mouseDown) endDrag(); return; }
    if (now() - keyAt < 500) return;
    // Chromium sends the long-press's contextmenu, then its selectionchange.
    const handleDrag = pointer !== 'mouse' && now() - menuAt > 150;
    if (!handleDrag && !mouseDown) return;
    if (fresh) {
      fresh = false;
      // Not an end flung off the text that shows: that is a finger's, over the bar or the player.
      const b = inside(c, drag.moving.node) && caretBox(doc, drag.moving.node, drag.moving.offset), e = readingEdges(c);
      if (b && b.y > e.top - 99 && b.y < e.bottom) return;
    }
    if (kept) astray = kept;
    fixed = drag.fixed;
    if (shift) { unshift(sel, drag.moving); drag.moving = movingEnd(sel) || drag.moving; }
    if (!dragging || col !== c) { col = c; knownTop = c.scrollTop; }
    setDragging(true);
    if (gecko) { armLease(); return; }
    // The browser scrolled the column far, in one go, to show an end it put somewhere else: undo it. (An iPhone's own
    // scroll is put back whatever its size: onScroll. So is Safari's for a mouse, told only after this.)
    if (silent() || mouseDown) onScroll(null);
    else if (Math.abs(c.scrollTop - knownTop) > c.clientHeight * 0.6) c.scrollTop = knownTop;
    knownTop = c.scrollTop;
    scrolled = 0;
    const { moving } = drag;
    const e = readingEdges(c);
    const lh = lineHeightOf(c);
    const box = caretBox(doc, moving.node, moving.offset);
    const vh = win.innerHeight;
    // A finger is on the screen, so an end the browser put far past the reading text's edges (more than a few
    // lines under the top bar, or off the bottom of the screen) was put there by its document-order fallback.
    const far = Math.max(3 * lh, 120);
    const gone = !inside(c, moving.node) || (!box && !silent()) || !!box && (box.y < e.top - (silent() ? Math.min(far, e.top + lh) : far) || box.y > vh + (silent() ? lh : far));
    // Which way was it dragged: the end is after the one that stays (down) or before it (up).
    let dir = 1;
    if (gone) {
      try {
        const r = doc.createRange();
        r.setStart(stays.node, stays.offset);
        dir = r.comparePoint(moving.node, moving.offset) < 0 ? -1 : 1;
      } catch (_e) { /* keep down */ }
      // Off the glass altogether, on the strip under the page as over it, Chrome takes the column's first words. Which way the
      // finger went is told by where it last was.
      if (!silent() && finger.at > -Infinity && finger.y > (e.top + e.bottom) / 2) dir = 1;
    }
    const edge = dir > 0 ? e.bottom : e.top;
    if (mouseDown) {
      // The pointer tells where a mouse is (onPointerMove), and a mouse drag survives an end set from here: one the
      // browser put off the column's text goes at once onto the text at the edge it went past; past a side, at the mouse's line.
      if (gone) { const back = caretNear(c, finger.y, finger.x); if (back) setEnd(sel, back); }
      return;
    }
    lost = gone;
    if (gone) {
      const x = finger.at > -Infinity ? finger.x : (e.left + e.right) / 2;
      // Past the edge an iPhone's own scroll has told how far out the finger is; that stands.
      finger = { x, y: pushed ? finger.y : edge, at: now() };
      if (silent()) { const back = caretNear(c, edge, x); if (back) setEnd(sel, back); }
    } else if (box) {
      // Chrome on Android puts the end on the line over the finger. At the foot that line can lie just short of the band with
      // the finger still in it: the page rolls on, where it stood still after a few lines.
      const above = raf && !silent() && speedAt(finger.y, e) > 0 && !speedAt(box.y, e) && speedAt(box.y + lh, e) > 0;
      finger = { x: box.x, y: above || (pushed && speedAt(finger.y, e) * speedAt(box.y, e) > 0) ? finger.y : box.y, at: now() };
    }
    else finger.at = now();   // in the column, at no place that can be told: the finger is where it was, more or less
    armLease();
    if (speedAt(finger.y, e)) {
      if (!raf) raf = frame(tick);
    } else {
      stopScroll();
    }
  };

  // A scroll of the column the drag did not make, far in one go: the browser showing an end it put somewhere
  // else. Put it back before it paints.
  // A mouse drag's column moves only by tick() and the wheel: the browser's own autoscroll is undone.
  // So is an iPhone's, whose size says how far past the edge the finger is.
  const onScroll = (/** @type {Event | null} */ ev) => {
    if (!dragging || !col || (ev && ev.target !== col)) return;
    if (mouseDown) {
      if (now() - wheelAt < 250) knownTop = col.scrollTop;
      else if (col.scrollTop !== knownTop) col.scrollTop = knownTop;
      return;
    }
    const by = col.scrollTop - knownTop;
    if (silent()) {
      if (Math.abs(by) < 1) return;
      // Safari's own goes the way the finger is. Any other is the page's (a picture came in above, and the words kept
      // their place): that one stands.
      const e = readingEdges(col), near = APPLE_INSET + 2 * lineHeightOf(col);
      const his = by > 0 ? finger.y > Math.min(e.bottom, win.innerHeight) - near : finger.y < e.top + near;
      if (!his && Math.abs(by) <= col.clientHeight * 0.6) { knownTop = col.scrollTop; return; }
      col.scrollTop = knownTop;
      if (!his) return;
      pushed = true;
      finger = { x: finger.x, y: fingerFrom(by, col.getBoundingClientRect(), win.innerHeight), at: now() };
      armLease();
      if (!raf) raf = frame(tick);
      return;
    }
    if (Math.abs(by) > col.clientHeight * 0.6) col.scrollTop = knownTop;
    else knownTop = col.scrollTop;
  };
  const onPointerMove = (/** @type {PointerEvent} */ e) => {
    if (!mouseDown || !col) return;
    finger = { x: e.clientX, y: e.clientY, at: now() };
    if (speedAt(finger.y, readingEdges(col))) { if (!raf) raf = frame(tick); }
    else stopScroll();
  };
  const onWheel = () => { wheelAt = now(); };
  const onContextMenu = () => {
    menuAt = now();
    if (pointer !== 'mouse') touchMenus = !gecko;
    fresh = !dragging && hasGoogleBar();
    if (pointer === 'mouse' || !dragging) return;
    // The lift after a handle drag: the drag is over, so the end may be set now.
    lifted();
  };
  const onPointerDown = (/** @type {PointerEvent} */ e) => {
    pointer = e.pointerType || 'mouse';
    pressAt = now();
    shift = null;
    fresh = false;
    if (dragging) endDrag();          // a new touch: no lift was heard, and the drag is over
    if (pointer === 'mouse' && e.button === 0) {
      const c = liveColumnOf(/** @type {Node} */ (e.target));
      // A press on the column's own box (its scrollbar, the padding under the text) moves the column, not a
      // selection: onScroll would undo every step of a dragged thumb.
      mouseDown = !!c && e.target !== c;
      if (c && mouseDown) { col = c; knownTop = c.scrollTop; finger = { x: e.clientX, y: e.clientY, at: now() }; setDragging(true); }
    }
  };
  // A finger's lift the page does hear (where the browser leaves a press-and-slide's touch to the page): the drag
  // is over at once, so the sheet that rises at this lift takes its taps. A pointercancel is no lift: Chrome sends
  // one when its long-press takes the touch, with the finger still down.
  const onTouchLift = (/** @type {Event} */ e) => {
    if (mouseDown || !dragging) return;
    const t = /** @type {any} */ (e);
    if (e.type === 'pointerup' ? t.pointerType === 'mouse' : !!(t.touches && t.touches.length)) return;
    lifted();
  };
  const onPointerUp = (/** @type {Event} */ e) => {
    pressAt = now();
    if (!mouseDown) { if (e && e.type === 'pointerup') onTouchLift(e); return; }
    lifted();
    mouseDown = false;
  };
  const onKey = () => { keyAt = now(); };
  _shifted = (c, by) => { shift = apple && pointer !== 'mouse' && finger.at > -Infinity ? { col: c, by, y: finger.y } : null; };

  _chosen = () => {
    const sel = win.getSelection();
    if (sel && sel.anchorNode && sel.focusNode) mine = { a: { node: sel.anchorNode, offset: sel.anchorOffset }, f: { node: sel.focusNode, offset: sel.focusOffset } };
  };

  doc.addEventListener('selectionchange', onSelectionChange);
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
  doc.addEventListener('contextmenu', onContextMenu, true);
  doc.addEventListener('pointerdown', onPointerDown, true);
  doc.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
  doc.addEventListener('pointerup', onPointerUp, true);
  doc.addEventListener('pointercancel', onPointerUp, true);
  doc.addEventListener('touchend', onTouchLift, true);
  doc.addEventListener('wheel', onWheel, { capture: true, passive: true });
  doc.addEventListener('keydown', onKey, true);
  return () => {
    endDrag();
    _shifted = null;
    _chosen = null;
    doc.removeEventListener('selectionchange', onSelectionChange);
    doc.removeEventListener('scroll', onScroll, true);
    doc.removeEventListener('contextmenu', onContextMenu, true);
    doc.removeEventListener('pointerdown', onPointerDown, true);
    doc.removeEventListener('pointermove', onPointerMove, true);
    doc.removeEventListener('pointerup', onPointerUp, true);
    doc.removeEventListener('pointercancel', onPointerUp, true);
    doc.removeEventListener('touchend', onTouchLift, true);
    doc.removeEventListener('wheel', onWheel, true);
    doc.removeEventListener('keydown', onKey, true);
  };
}
