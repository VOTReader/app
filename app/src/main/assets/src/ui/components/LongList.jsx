/* ═══════════════════════════════════════════════════════════════════════
   LongList — a list of thousands opens like a list of ten. Cluster D
   ═══════════════════════════════════════════════════════════════════════
   A reader with 4,000 highlights waited 10 seconds for his Highlights on a slow phone (12-22): every row was drawn and
   measured before the first was shown. Only the rows on the screen and a few screens around it are in the page; the room
   the others take is kept above and below them, so the scrollbar, a fling and Back to the same row are what they were.

   A LIST OF UP TO `PLENTY` ROWS IS DRAWN WHOLE, with nothing around it: the page is the one it always was.

   HOW HIGH A ROW IS. A row that has been on the page is as high as it was (kept per list while the app runs, so Back
   lands on the same row); one that has not is as high as the first ones were on average. That guess is made once: a guess
   that kept changing would move the rows. Scrolling up into rows never seen, the browser's own scroll anchoring holds the
   line he looks at; Safari has none before 27, and there the room above gives or takes the difference (hold, below). A row drawn at another height than before means another text size or width: every height is let go.

   THIS FILE FOLLOWS: the column scrolls, or a restorer puts it somewhere and says so (`vot:placed`,
   utils/scroll-place.js), and then the rows for that place are there before the next frame is drawn. TabStage says so too
   before it takes a tab's picture. It writes scrollTop in one case, as the browser's anchoring does elsewhere (the lease,
   hooks/use-autoscroll.js): in a Safari without it, once the column is at rest, by exactly what the room above changes.
   ═══════════════════════════════════════════════════════════════════════ */

/** Up to this many rows, the list is drawn whole. */
export const PLENTY = 80;
/** The rows drawn before anything is measured: more than a phone shows. */
const FIRST = 24;
/** In screens: drawn again when less than SPARE is left on a side, and then to ROOM. */
const SPARE = 1.25, ROOM = 1.75;
/** No scroll for this long, and no finger down: the column is at rest. */
const REST_MS = 150;
/** Does the browser hold the line that is looked at when what is above it changes height? Safari does not before 27. */
const anchors = () => typeof CSS === 'undefined' || typeof CSS.supports !== 'function' || CSS.supports('overflow-anchor', 'auto');

/** What a list knows of its rows' heights, and where each row begins by that (made again when a height is learned).
    @typedef {{ high: Map<string, number>, guess: number, of: string[] | null, at: Float64Array }} Known */
/** @type {Map<string, Known>} */
const known = new Map();

/** Where each row begins, from what is known. @param {string[]} keys @param {Known} k */
function offsets(keys, k) {
  if (k.of === keys) return k.at;
  const at = new Float64Array(keys.length + 1);
  for (let i = 0; i < keys.length; i++) { const h = k.high.get(keys[i]); at[i + 1] = at[i] + (h === undefined ? k.guess : h); }
  k.of = keys; k.at = at;
  return at;
}
/** The row at `y`. @param {Float64Array} at @param {number} y */
function rowAt(at, y) {
  let lo = 0, hi = at.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (at[m + 1] <= y) lo = m + 1; else hi = m; }
  return lo;
}

/**
 * @param {{ name: string, items: any[], keyOf: (item: any) => string, row: (item: any) => any, list: (rows: any[]) => any,
 *   reach?: { current: ((key: string) => void) | null } | null }} props
 *   name: the list's own name (its heights are kept under it); list: the element around the rows; row: one row, with its React key;
 *   reach: a ref, given the way to a row that may not be on the page (MadeList's months): the column goes to where it is by what is known, and it is drawn
 */
export function LongList({ name, items, keyOf, row, list, reach = null }) {
  const long = items.length > PLENTY;
  const [win, setWin] = React.useState({ from: 0, to: FIRST });
  const headRef = React.useRef(/** @type {HTMLDivElement | null} */ (null)), tailRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  // A row that stays on the page as the list scrolls is the same element, so React passes it by.
  const drawn = React.useMemo(() => new Map(), [items, row]);   // eslint-disable-line react-hooks/exhaustive-deps -- new rows for a new list or a new way to draw one
  const keys = React.useMemo(() => (long ? items.map((x) => String(keyOf(x))) : []), [items, long]);   // eslint-disable-line react-hooks/exhaustive-deps -- keyOf reads the item only
  let k = known.get(name);
  if (!k) known.set(name, k = { high: new Map(), guess: 0, of: null, at: new Float64Array(1) });
  const from = Math.min(win.from, Math.max(0, items.length - FIRST)), to = Math.min(Math.max(win.to, from + FIRST), items.length);
  const at = long ? offsets(keys, k) : null;
  const now = React.useRef(/** @type {any} */ (null)); now.current = { keys, from, to, k };
  /** The row at the top of the screen before other rows are drawn, and where it stands in the column. */
  const stood = React.useRef(/** @type {{ keys: string[], i: number, y: number } | null} */ (null));
  const finger = React.useRef(false);

  React.useLayoutEffect(() => {
    if (!long) return undefined;
    const head = headRef.current, sc = head && /** @type {HTMLElement | null} */ (head.closest('.screen-scroll'));
    if (!head || !sc) return undefined;
    /** The rows on the page as high as they are. True: what was drawn from the old heights is wrong. */
    const measure = () => {
      const box = head.nextElementSibling, { keys: ks, from: f, k: kn } = now.current;
      if (!box) return false;
      const tops = [...box.children].map((e) => e.getBoundingClientRect().top), n = tops.length - 1;
      if (n < 1 || !(tops[n] > tops[0])) return false;   // not laid out
      let other = 0;
      for (let i = 0; i < n; i++) { const was = kn.high.get(ks[f + i]); if (was !== undefined && Math.abs(was - (tops[i + 1] - tops[i])) > 0.75) other++; }
      if (other > n / 2) { kn.high.clear(); kn.guess = 0; }
      for (let i = 0; i < n; i++) kn.high.set(ks[f + i], tops[i + 1] - tops[i]);
      kn.of = null;
      if (kn.guess) return other > 0;
      kn.guess = (tops[n] - tops[0]) / n;
      // The list is as long as it is from now on, not from the next render: a saved place is put back in between.
      const o = offsets(ks, kn), tail = tailRef.current;
      head.style.height = o[f] + 'px'; if (tail) tail.style.height = o[ks.length] - o[now.current.to] + 'px';
      return true;
    };
    const anchored = anchors();
    const inColumn = (/** @type {Element} */ e) => e.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    const keep = () => {
      const { keys: ks, from: f } = now.current, y = sc.scrollTop, all = [.../** @type {Element} */ (head.nextElementSibling).children];
      const i = all.findIndex((e) => inColumn(e) + e.getBoundingClientRect().height > y);
      stood.current = i >= 0 && inColumn(all[i]) < y + sc.clientHeight ? { keys: ks, i: f + i, y: inColumn(all[i]) } : null;
    };
    /** The rows drawn above it were guessed at: the room above them gives or takes the difference. */
    const hold = () => {
      const was = stood.current; stood.current = null;
      const e = was && was.keys === keys && /** @type {Element} */ (head.nextElementSibling).children[was.i - from];
      if (e && was.i >= from) head.style.height = Math.max(0, parseFloat(head.style.height) + was.y - inColumn(e)) + 'px';
    };
    /** At rest the room above is again as high as the rows it stands for, and the column goes with it: nothing moves. */
    const settle = () => {
      if (finger.current) return;   // its going up asks again
      if (document.body.classList.contains('scroll-restoring')) { rest(); return; }
      const { keys: ks, from: f, k: kn } = now.current, by = offsets(ks, kn)[f] - parseFloat(head.style.height);
      if (Math.abs(by) < 0.5) return;
      head.style.height = offsets(ks, kn)[f] + 'px';
      sc.scrollTop += by;
    };
    let timer = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined);
    const rest = () => { clearTimeout(timer); timer = setTimeout(settle, REST_MS); };
    const touched = (/** @type {TouchEvent} */ e) => { finger.current = e.touches.length > 0; if (!finger.current) rest(); };
    const follow = (/** @type {boolean} */ stale) => {
      const { keys: ks, from: f, to: t, k: kn } = now.current, vh = sc.clientHeight;
      if (!vh || !kn.guess) return;
      const box = /** @type {Element} */ (head.nextElementSibling);
      const o = offsets(ks, kn), y = o[f] + sc.getBoundingClientRect().top - box.getBoundingClientRect().top, end = o[ks.length];
      const low = Math.min(Math.max(0, y - vh * SPARE), end), high = Math.min(Math.max(0, y + vh * (1 + SPARE)), end);
      if (o[f] <= low + 0.5 && o[t] >= high - 0.5) { if (stale) setWin((w) => ({ ...w })); return; }
      if (!anchored) keep();
      setWin({ from: rowAt(o, Math.max(0, y - vh * ROOM)), to: Math.min(ks.length, rowAt(o, Math.max(0, y + vh * (1 + ROOM))) + 1) });
    };
    const scrolled = () => { if (!anchored) rest(); follow(false); };
    const placed = () => ReactDOM.flushSync(() => follow(false));
    if (reach) reach.current = (/** @type {string} */ key) => {
      const { keys: ks, k: kn } = now.current, i = ks.indexOf(key);
      if (i >= 0) { sc.scrollTop = inColumn(head) + offsets(ks, kn)[i]; placed(); }
    };
    if (!anchored) {
      hold(); rest();
      for (const t of ['touchstart', 'touchend', 'touchcancel']) sc.addEventListener(t, /** @type {any} */ (touched), { passive: true });
    }
    follow(measure());
    sc.addEventListener('scroll', scrolled, { passive: true });
    sc.addEventListener('vot:placed', placed);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => follow(measure())) : null;
    if (ro) { ro.observe(sc); if (head.nextElementSibling) ro.observe(head.nextElementSibling); }
    return () => {
      if (reach) reach.current = null;
      clearTimeout(timer); for (const t of ['touchstart', 'touchend', 'touchcancel']) sc.removeEventListener(t, /** @type {any} */ (touched));
      sc.removeEventListener('scroll', scrolled); sc.removeEventListener('vot:placed', placed); if (ro) ro.disconnect();
    };
  }, [long, keys, from, to, name, reach]);

  if (!at) return list(items.map(row));
  // The two rooms are no anchor for the browser: a jump far down stands in the lower one alone, and it was held on to, away to the end of the list.
  return (
    <>
      <div ref={headRef} aria-hidden="true" style={{ height: at[from] + 'px', overflowAnchor: 'none' }} />
      {list(items.slice(from, to).map((x, i) => { const key = keys[from + i]; if (!drawn.has(key)) drawn.set(key, row(x)); return drawn.get(key); }))}
      <div ref={tailRef} aria-hidden="true" style={{ height: at[items.length] - at[to] + 'px', overflowAnchor: 'none' }} />
    </>
  );
}
