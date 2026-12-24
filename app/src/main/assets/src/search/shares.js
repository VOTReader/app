/* LONG WORK, A SHARE OF EACH FRAME (12-23).
   ═══════════════════════════════════════════════════════════════════════
   In the first ten seconds after every open the page takes in its search index, the KJV wording, the lexicon and the
   titles. As single tasks, or as small ones back to back, they kept the page from drawing: letters typed meanwhile
   showed up to 2 s late on a slow phone. Such work is given in steps, SHARE_MS of them are taken (one at least), and
   then the page draws a frame before the next. A page nobody sees draws no frames and its timers run once a second, so
   there it is all taken at once, as in node (the bench, the tools), where there is no page. */

/** This much work, then a frame. */
const SHARE_MS = 20;
/** The longest wait for that frame, where none comes. */
const NO_FRAME_MS = 100;

const unseen = () => typeof document === 'undefined' || document.visibilityState === 'hidden';

/** `fn` once the page has drawn a frame. */
function afterFrame(/** @type {() => void} */ fn) {
  let done = false;
  const go = () => { if (done) return; done = true; clearTimeout(late); fn(); };
  const late = setTimeout(go, NO_FRAME_MS);
  requestAnimationFrame(() => setTimeout(go, 0));
}

/**
 * A worker's onmessage that takes its messages in a share of each frame, in order. They wait unread: reading `data` is
 * much of what a large one costs.
 * @param {(e: MessageEvent) => void} take
 * @param {() => boolean} live  false once the worker is given up: what still waits is dropped
 * @returns {(e: MessageEvent) => void}
 */
export function messagesInShares(take, live) {
  /** @type {MessageEvent[]} */ let held = [];
  let spent = 0;
  let resting = false;
  const drain = () => {
    while (held.length && live() && (spent < SHARE_MS || unseen())) {
      const t0 = performance.now();
      take(/** @type {MessageEvent} */ (held.shift()));
      spent += performance.now() - t0;
    }
    if (!live()) held = [];
    if (spent && !resting) { resting = true; afterFrame(() => { resting = false; spent = 0; drain(); }); }
  };
  return (e) => { held.push(e); drain(); };
}

/**
 * A read written in steps (a generator), taken in a share of each frame.
 * @template T
 * @param {Generator<void, T>} steps
 * @param {() => boolean} [live]  false: nobody wants it any more, the rest is dropped
 * @returns {Promise<T | undefined>} what it returns; undefined when dropped
 */
export async function inShares(steps, live = () => true) {
  for (;;) {
    const end = performance.now() + SHARE_MS;
    do {
      const s = steps.next();
      if (s.done) return s.value;
    } while (performance.now() < end || unseen());
    await new Promise((go) => { afterFrame(() => go(undefined)); });
    if (!live()) return undefined;
  }
}

/** The same read at once, for whoever cannot wait. @template T @param {Generator<void, T>} steps @returns {T} */
export function atOnce(steps) {
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}
