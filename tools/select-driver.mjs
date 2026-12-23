/* A finger on the handle of a selection, as an iPhone has it, for tools/e2e-select.mjs and for a walk in Safari's own engine.

   On an iPhone the page never hears that finger. What it gets is what WebKit does for it (WebPage::updateSelectionWithTouches,
   rangeForPointInRootViewCoordinates, EventHandler::startSelectionAutoscroll), and that is what this plays inside the page:
     - each move: the caret under the finger becomes the end that is dragged, the other end is the selection's as it stands, and
       the selection is set as a range: its anchor is always its start, its focus always its end;
     - near the edge of the glass, every 50 ms: the column scrolls by as much as the finger is past the column. Safari moves
       the finger out for that: from 75 px inside the glass, once it was drawn 37 px that way, it counts as up to 20 px
       outside it (adjustAutoscrollDestinationForInsetEdges). Under a top bar of 66 px that is 66 to 86 px each time.
   caretRangeFromPoint is the same hit test and positionForPoint those use, so in WebKit the places are Safari's own. */

/** Put into the page before the app: it is taken for an iPhone (the property only Safari on iOS knows), and it lets go of the
    selection as Safari does, when something that does not hold its start takes the focus (WebKit, clearSelectionIfNeeded). */
export function beApple() {
  const real = CSS.supports.bind(CSS);
  CSS.supports = /** @type {any} */ ((/** @type {any[]} */ ...a) => (/touch-callout/.test(String(a[0])) ? true : real(.../** @type {[any, any]} */ (a))));
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (...a) {
    const was = document.activeElement;
    focus.apply(this, a);
    const s = getSelection();
    if (s && s.rangeCount && !s.isCollapsed && document.activeElement === this && was !== this && !this.contains(s.getRangeAt(0).startContainer)) s.removeAllRanges();
  };
}

/** In the page: a finger holds the word at x, y, from its first touch. Safari chooses the word while it is down; then it lifts, or
    Safari has taken the touch for itself (`lost`) and tells no lift. What stands 2.5 s later, the menu and the words.
    @param {{ x: number, y: number, lost?: boolean }} o */
export async function holdWord({ x, y, lost }) {
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const s = /** @type {Selection} */ (getSelection());
  const hit = /** @type {Range} */ (document.caretRangeFromPoint(x, y)), el = /** @type {Element} */ (hit.startContainer.parentElement);
  const tell = (/** @type {string} */ t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 5, isPrimary: true }));
  tell('pointerdown'); await wait(550);
  const at = /** @type {Range} */ (document.caretRangeFromPoint(x, y)), n = /** @type {Text} */ (at.startContainer);
  let a = at.startOffset, b = a; while (a > 0 && /\S/.test(n.data[a - 1])) a--; while (b < n.data.length && /\S/.test(n.data[b])) b++;
  s.setBaseAndExtent(n, a, n, b); await wait(250);
  const word = String(s);
  if (lost) { tell('pointercancel'); el.dispatchEvent(new Event('touchcancel', { bubbles: true })); } else tell('pointerup');
  await wait(2500);
  return { word, words: String(s), menu: !!document.querySelector('.sel-toolbar') };
}

/** Put into the page once it stands: window.__finger. */
export function putFinger() {
  const w = /** @type {any} */ (window);
  const column = () => /** @type {any} */ (document.querySelector('.pager-page.is-active .screen-scroll') || [...document.querySelectorAll('.screen-scroll')].find((c) => !c.closest('[inert]') && c.getClientRects().length));
  /** @type {any} */ let f = null;
  const boxOf = (/** @type {Node} */ n, /** @type {number} */ o) => {
    const r = document.createRange();
    try {
      r.setStart(n, o); r.collapse(true);
      let b = r.getClientRects()[0];
      if (!b && n.nodeType === 3 && o > 0) { r.setStart(n, o - 1); r.setEnd(n, o); const q = r.getClientRects(); b = q[q.length - 1]; }
      return b || (n.nodeType === 1 ? /** @type {Element} */ (n).getBoundingClientRect() : null);
    } catch (_e) { return null; }
  };
  const after = (/** @type {any} */ a, /** @type {any} */ b) => { const r = document.createRange(); r.setStart(b.n, b.o); return r.comparePoint(a.n, a.o) > 0; };
  const touch = () => {
    const sel = getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) { f.gone = true; return; }
    const r = sel.getRangeAt(0), hit = document.caretRangeFromPoint(f.x, f.y);
    if (!hit) return;
    const p = { n: hit.startContainer, o: hit.startOffset };
    const base = f.end ? { n: r.startContainer, o: r.startOffset } : { n: r.endContainer, o: r.endOffset };
    if (p.n === base.n && p.o === base.o) return;
    const past = after(p, base);
    if (past !== f.end) f.end = past;   // dragged past the other end: the two change places
    const [s, e] = past ? [base, p] : [p, base];
    if (s.n === r.startContainer && s.o === r.startOffset && e.n === r.endContainer && e.o === r.endOffset) return;
    sel.setBaseAndExtent(s.n, s.o, e.n, e.o);
  };
  const roll = () => {
    const c = column(), b = c.getBoundingClientRect(), h = window.innerHeight, IN = 75, MOST = 20;
    const drawn = f.y - f.from;
    let y = f.y;
    if (drawn < -IN / 2 && y < IN) y = -Math.min(IN, IN - y) / IN * MOST;
    else if (drawn > IN / 2 && y > h - IN) y = h + Math.min(IN, y - (h - IN)) / IN * MOST;
    const by = y < b.top ? y - b.top : y > b.bottom ? y - b.bottom : 0;
    if (by) c.scrollTop += by;
  };
  w.__finger = {
    column,
    /** Choose the word at a point, as a hold does. */
    hold(/** @type {number} */ x, /** @type {number} */ y) {
      const h = document.caretRangeFromPoint(x, y);
      if (!h || h.startContainer.nodeType !== 3) return null;
      const t = /** @type {Text} */ (h.startContainer).data;
      let a = h.startOffset, b = a;
      while (a > 0 && /\S/.test(t[a - 1])) a--;
      while (b < t.length && /\S/.test(t[b])) b++;
      if (a === b) return null;
      getSelection().setBaseAndExtent(h.startContainer, a, h.startContainer, b);
      return t.slice(a, b);
    },
    /** The finger takes a handle: 'end' or 'start'. */
    down(/** @type {string} */ which) {
      const r = getSelection().getRangeAt(0), end = which !== 'start';
      const b = boxOf(end ? r.endContainer : r.startContainer, end ? r.endOffset : r.startOffset);
      f = { end, x: b ? b.left : 200, y: b ? (b.top + b.bottom) / 2 : 400, from: 0 };
      f.from = f.y;
      f.timer = setInterval(roll, 50);
      return { x: f.x, y: f.y };
    },
    to(/** @type {number} */ x, /** @type {number} */ y) { f.x = x; f.y = y; touch(); },
    up() { clearInterval(f.timer); f = null; },
    /** What the reader sees now. */
    see() {
      const sel = getSelection(), c = column(), sheet = document.querySelector('.sel-toolbar');
      const cs = sheet ? getComputedStyle(sheet) : null;
      const o = /** @type {any} */ ({ top: Math.round(c.scrollTop), len: sel.isCollapsed ? 0 : String(sel).length, drag: document.body.classList.contains('sel-dragging'), sheet: !!cs && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.5, sheetTop: sheet && cs && Number(cs.opacity) > 0.5 ? Math.round(sheet.getBoundingClientRect().top) : null });
      if (sel.rangeCount) {
        const r = sel.getRangeAt(0);
        const out = (/** @type {Node} */ n) => { const e = /** @type {any} */ (n.nodeType === 1 ? n : n.parentElement); return !c.contains(e) || !!e.closest('[inert]'); };
        const s = boxOf(r.startContainer, r.startOffset), e = boxOf(r.endContainer, r.endOffset);
        o.sy = s ? Math.round((s.top + s.bottom) / 2) : null; o.ey = e ? Math.round((e.top + e.bottom) / 2) : null;
        o.out = out(r.startContainer) || out(r.endContainer);
      }
      return o;
    },
  };
}
