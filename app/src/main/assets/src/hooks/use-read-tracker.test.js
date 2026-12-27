/* useReadTracker — the multi-vector read detector (geometry-sweep design).
   ────────────────────────────────────────────────────────────────────
   The two HEADLINE cases are regression-locks on the old detector's
   structural holes (ScreenLayout's scroll≥90% trigger, deleted
   2026-08-03):
     1. FLICK: scroll-to-bottom in a second marked a letter read. Here:
        segments never continuously visible credit nothing.
     2. FITS-VIEWPORT: a WTLB entry with no scrollbar could NEVER
        auto-mark. Here: full visibility + required dwell completes
        with zero scroll events.
   The adversarial-review locks (2026-08-03, 12 confirmed findings):
     3. TALL blocks (> 2 viewports — long poetry, Text Size 300%) credit
        as far as they were on screen (IO thresholds structurally
        could not deliver this — the reason the design is a geometry
        sweep, not IntersectionObserver).
     4. A mid-visit DOM swap under the same placeKey (the headings
        toggle) keeps credit — state is keyed by hl-key STRING.
     5. Late-mounting content grows the coverage denominator (no
        shrunken-denominator false completions).
     6. The final frontier flush survives the meta global being nulled
        before cleanup (snapshot, not live read).
     7. Pace samples are reported at VISIT END with the final activeMs,
        never at the biased completion instant.
   Geometry is driven through stubbed getBoundingClientRect (jsdom has
   no layout). A block that moves by itself moves the page's height with
   it (setRect), as a real layout does: that is what makes the tracker
   measure again. A scroll only moves scrollTop.
*/

import 'fake-indexeddb/auto'; // the real store below writes
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useReadTracker, readUndone } from './use-read-tracker.js';
import { ReadingStatsStore as realStats } from '../stores/reading-stats-store.js';

let layouts = 0;      // every change of a rect is a new layout: another scrollHeight
let measured = 0;     // blocks measured
const setRect = (el, top, height) => {
  layouts++;
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () => { if (el.tagName === 'P') measured++; return { top, bottom: top + height, height, left: 0, right: 100, width: 100 }; },
  });
};
const sized = (el) => {
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: VIEW_H });
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => 10000 + layouts });
};
const VIEW_H = 800;

/** Container with `n` [data-hl-key] paragraphs of `words` words each. */
function buildContent(n, words) {
  const root = document.createElement('div');
  setRect(root, 0, VIEW_H);
  sized(root);
  for (let i = 0; i < n; i++) root.appendChild(makePara('seg' + i, words));
  document.body.appendChild(root);
  return root;
}
function makePara(key, words) {
  const p = document.createElement('p');
  p.setAttribute('data-hl-key', key);
  p.textContent = Array.from({ length: words }, (_, w) => 'word' + w).join(' ');
  setRect(p, 100, 50);            // visible by default
  return p;
}
const show = (el) => setRect(el, 100, 50);
const hide = (el) => setRect(el, 5000, 50);
const paras = (root) => [...root.querySelectorAll('[data-hl-key]')];

let root = null;
let complete;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date', 'performance'] });
  complete = vi.fn();
  window.__onReadingComplete = complete;
  window.__readTrackerMeta = { key: 'v1:test:item' };
});

afterEach(() => {
  vi.useRealTimers();
  window.__onReadingComplete = null;
  window.__readTrackerMeta = null;
  /** @type {any} */ (window).__readClaimed = null;
  delete /** @type {any} */ (globalThis).ReadingStatsStore;
  document.body.classList.remove('scroll-restoring');
  if (root) { root.remove(); root = null; }
});

const mount = (r) => renderHook(() => useReadTracker({ current: r }, false, 'visit-1'));

describe('useReadTracker — headline regressions vs the old trigger', () => {
  it('FLICK: segments that flash by credit nothing — no completion no matter how long', () => {
    root = buildContent(10, 50);           // 500 words
    mount(root);
    vi.advanceTimersByTime(600);           // sweep 1 sees everything visible…
    paras(root).forEach(hide);             // …but by sweep 2 it has flicked past
    vi.advanceTimersByTime(120000);        // two minutes on the screen after the flick
    expect(complete).not.toHaveBeenCalled();
  });

  it('FITS-VIEWPORT: full visibility + required dwell completes with ZERO scroll events', () => {
    root = buildContent(2, 45);            // 90 words → required = max(9000, 8000) = 9000ms
    mount(root);
    vi.advanceTimersByTime(8500);          // visible + crediting, but under required
    expect(complete).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);          // past 9s + a sweep
    expect(complete).toHaveBeenCalledTimes(1);
    const payload = complete.mock.calls[0][0];
    expect(payload.words).toBe(90);
    expect(payload.coverage).toBeGreaterThanOrEqual(0.9);
    expect(payload.activeMs).toBeGreaterThanOrEqual(9000);
    vi.advanceTimersByTime(30000);         // once per visit — never re-fires
    expect(complete).toHaveBeenCalledTimes(1);
  });
});

describe('useReadTracker — vectors', () => {
  it('what stands in a closed section of a topic is not read, though it has a box as if it were open', () => {
    root = buildContent(2, 45);
    const shut = document.createElement('div');
    shut.setAttribute('hidden', 'until-found');
    root.lastChild.before(shut);
    shut.appendChild(root.lastChild);
    mount(root);
    vi.advanceTimersByTime(60000);
    expect(complete).not.toHaveBeenCalled();
    shut.removeAttribute('hidden');        // he opens it, and the page is longer by it
    show(shut.firstChild);
    vi.advanceTimersByTime(3000);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('required time scales with content (1200 words → 2 minutes, not 8 seconds)', () => {
    root = buildContent(12, 100);          // 1200 words → 120000ms required
    mount(root);
    vi.advanceTimersByTime(100000);
    expect(complete).not.toHaveBeenCalled();
    vi.advanceTimersByTime(21000);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('coverage gates at 90% by words: 8 of 10 segments read is not a completed read', () => {
    root = buildContent(10, 30);           // 300 words → required 30s
    mount(root);
    const els = paras(root);
    els.slice(8).forEach(hide);            // segments 8+9 never on screen
    vi.advanceTimersByTime(60000);         // twice the required time
    expect(complete).not.toHaveBeenCalled();
    show(els[8]);                          // 90% credited
    vi.advanceTimersByTime(2000);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('A TALL block counts as far as it was scrolled through, not whole once it fills the screen', () => {
    // Corbin 2026-12-27: a long letter is read at "like 90% scrolled through". A paragraph of four screens in the
    // middle of one counted whole at its first lines, and the letter was read with half of it still below.
    root = buildContent(1, 400);           // 3200px of text in an 800px view → required 40s
    const [p] = paras(root);
    const at = (y) => setRect(p, -y, 3200);
    at(0);
    mount(root);
    vi.advanceTimersByTime(60000);
    at(800); vi.advanceTimersByTime(2000);
    at(1600); vi.advanceTimersByTime(2000);
    expect(complete).not.toHaveBeenCalled();   // three screens of four
    at(2100); vi.advanceTimersByTime(2000);    // 2900 of 3200: nine tenths
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].words).toBe(400);
  });

  it('a piece taller than the view (Text Size 300%) counts once it fills most of it', () => {
    root = buildContent(1, 40);
    setRect(paras(root)[0], -900, 2600);   // never half of it at once
    mount(root);
    vi.advanceTimersByTime(12000);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('a hidden document accrues no reading time', () => {
    root = buildContent(2, 45);            // required 9s
    mount(root);
    vi.advanceTimersByTime(2000);          // ~1.5s accrued while visible
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(600000);        // 10 minutes backgrounded — banks nothing
    expect(complete).not.toHaveBeenCalled();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(9000);          // finish the required dwell in the foreground
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('does not bank dwell time before reading content mounts', () => {
    root = document.createElement('div');
    setRect(root, 0, VIEW_H);
    sized(root);
    document.body.appendChild(root);
    mount(root);
    vi.advanceTimersByTime(20000);         // loader/placeholder, no readable candidates
    root.appendChild(makePara('late', 90));
    vi.advanceTimersByTime(5000);
    expect(complete).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);          // 90 words needs ~9s after content appears
    expect(complete).toHaveBeenCalledTimes(1);
  });
});

describe('useReadTracker — words folded shut', () => {
  /* "Collapse all cards" in More Than a Man: its text read to the end, the part was never read, and its row said "5% read"
     for good, the 2,192 words in the shut cards being held against it (both engines, 2026-12-27). */
  it('are not there to be read, and count again once they are opened', () => {
    const recordProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = { recordProgress };
    root = buildContent(6, 50);
    const card = paras(root)[5];
    setRect(card, 0, 0);
    const first = mount(root);
    vi.advanceTimersByTime(24000);
    expect(complete).not.toHaveBeenCalled();
    show(card);                             // opened: 50 words more, and five seconds
    vi.advanceTimersByTime(3000);
    expect(complete).not.toHaveBeenCalled();
    first.unmount();
    paras(root).slice(3).forEach((p) => setRect(p, 0, 0));
    const next = mount(root);
    vi.advanceTimersByTime(12000);
    next.unmount();
    expect(recordProgress.mock.lastCall[3]).toEqual([50, 50, 50, 0, 0, 0]);
    paras(root).slice(0, 5).forEach(show);
    mount(root);
    vi.advanceTimersByTime(27000);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].words).toBe(250);
  });

  it('a page that is itself not drawn has none of its words folded', () => {
    root = buildContent(4, 50);
    paras(root).slice(1).forEach(hide);
    const h = mount(root);
    vi.advanceTimersByTime(3000);
    setRect(root, 0, 0);                    // the Tabs overview stands over it
    paras(root).forEach((p) => setRect(p, 0, 0));
    vi.advanceTimersByTime(60000);
    h.unmount();
    expect(complete).not.toHaveBeenCalled();
  });
});

describe('useReadTracker — DOM churn resilience (review locks)', () => {
  it('SETTLE: content that mounts late grows the denominator (no shrunken-denominator completion)', () => {
    root = buildContent(1, 40);            // only block 0 mounted at t0
    mount(root);
    vi.advanceTimersByTime(600);
    for (let i = 1; i < 5; i++) root.appendChild(makePara('late' + i, 40)); // corpus settles: 200 words total
    paras(root).slice(1).forEach(hide);    // the late blocks are below the fold
    vi.advanceTimersByTime(60000);         // ages beyond any required time
    expect(complete).not.toHaveBeenCalled();   // 40/200 words is not a read letter
    paras(root).forEach(show);
    vi.advanceTimersByTime(21000);         // 200 words → 20s required
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].words).toBe(200);
  });

  it('HEADINGS TOGGLE: a mid-visit DOM swap under the same placeKey keeps credit (hl-key state)', () => {
    root = buildContent(4, 50);            // 200 words → required 20s
    mount(root);
    vi.advanceTimersByTime(10000);         // everything credits; half the time banked
    // The view re-renders every block as NEW nodes with the SAME hl-keys
    // (exactly what BibleChapterView's headings toggle does).
    paras(root).forEach((p) => p.remove());
    for (let i = 0; i < 4; i++) root.appendChild(makePara('seg' + i, 50));
    vi.advanceTimersByTime(11000);         // remaining required time passes
    expect(complete).toHaveBeenCalledTimes(1);   // credit survived the swap
    expect(complete.mock.calls[0][0].words).toBe(200);
  });

  it('segments inside an [inert] subtree are excluded from coverage', () => {
    root = buildContent(2, 50);            // 100 words of real content
    const peek = document.createElement('div');
    peek.setAttribute('inert', '');
    const clone = makePara('clone', 500);  // a huge inert clone must not count
    peek.appendChild(clone);
    root.appendChild(peek);
    mount(root);
    vi.advanceTimersByTime(11000);         // 100 words → 10s required
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].words).toBe(100);
  });
});

// Opened straight into a letter on a slower phone, the page stood under the start's cover (inert) for a sweep or two: with
// no paragraph to count, all its text, the cards around the letter too, went into the total, and nine tenths never came.
describe('useReadTracker — a page still under the start’s cover', () => {
  it('counts nothing until it is uncovered, and is read at its own words', () => {
    root = buildContent(2, 50);            // 100 words
    const around = document.createElement('div');
    around.textContent = Array.from({ length: 150 }, () => 'around').join(' ');
    root.appendChild(around);
    const app = document.createElement('div');
    app.setAttribute('inert', '');
    document.body.appendChild(app);
    app.appendChild(root);
    mount(root);
    vi.advanceTimersByTime(1600);
    app.removeAttribute('inert');
    vi.advanceTimersByTime(11000);         // 100 words → 10s required
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].words).toBe(100);
    app.remove();
  });
});

describe('useReadTracker — frontier + pace plumbing', () => {
  it('reports the partial-read frontier on unmount EVEN IF the meta global was nulled first', () => {
    const recordProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = { recordProgress };
    root = buildContent(6, 50);
    const els = paras(root);
    els.slice(2).forEach(hide);            // read only the first two paragraphs
    const h = mount(root);
    vi.advanceTimersByTime(12000);         // both credit, and 100 words have had their time
    window.__readTrackerMeta = null;       // the view's cleanup ran first (review lock #6)
    h.unmount();
    expect(recordProgress).toHaveBeenCalledWith('v1:test:item', 6, [0, 1], [50, 50, 50, 50, 50, 50], expect.any(Number));
  });

  it('excludes nested annotation chrome from frontier indices and word weights', () => {
    const recordProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = { recordProgress };
    root = buildContent(2, 50);
    const icon = document.createElement('span');
    icon.className = 'hl-note-icon';
    icon.setAttribute('data-hl-key', 'seg0');
    root.children[0].appendChild(icon);
    hide(root.children[1]);
    const h = mount(root);
    vi.advanceTimersByTime(7000);
    h.unmount();
    expect(recordProgress).toHaveBeenCalledWith('v1:test:item', 2, [0], [50, 50], expect.any(Number));
  });

  it('A GLANCE at a short letter that stands whole on the screen keeps nothing; a while keeps what the while allows', () => {
    const recordProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = { recordProgress };
    root = buildContent(3, 50);
    let h = mount(root);
    vi.advanceTimersByTime(3000);
    h.unmount();
    expect(recordProgress).not.toHaveBeenCalled();
    h = mount(root);
    vi.advanceTimersByTime(7000);          // 60 words' time: the first paragraph
    h.unmount();
    expect(recordProgress.mock.lastCall).toEqual(['v1:test:item', 3, [0], [50, 50, 50], 6000]);   // its first second is the page settling
  });

  it('a letter marked as read by hand on this visit keeps no frontier on the way out; the next visit keeps its own', () => {
    const recordProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = { recordProgress, getProgress: () => null };
    root = buildContent(6, 50);
    paras(root).slice(2).forEach(hide);
    let h = mount(root);
    vi.advanceTimersByTime(3000);
    /** @type {any} */ (window).__readClaimed = 'v1:test:item';   // Mark as read, pressed
    vi.advanceTimersByTime(12000);         // still on the page: the timed flush
    h.unmount();
    expect(recordProgress).not.toHaveBeenCalled();
    expect(/** @type {any} */ (window).__readClaimed).toBeNull();
    h = mount(root);
    vi.advanceTimersByTime(12000);
    h.unmount();
    expect(recordProgress).toHaveBeenCalledWith('v1:test:item', 6, [0, 1], [50, 50, 50, 50, 50, 50], expect.any(Number));
  });

  it('a claim on another page (a recording heard to its end elsewhere) holds nothing back here', () => {
    const recordProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = { recordProgress, getProgress: () => null };
    root = buildContent(6, 50);
    paras(root).slice(2).forEach(hide);
    const h = mount(root);
    /** @type {any} */ (window).__readClaimed = 'v1:test:other';
    vi.advanceTimersByTime(12000);
    h.unmount();
    expect(recordProgress).toHaveBeenCalledWith('v1:test:item', 6, [0, 1], [50, 50, 50, 50, 50, 50], expect.any(Number));
  });

  /* 2026-12-27: the app opened again on a letter he had read, or Back to it from a note, and a few seconds there: its
     contents page and Home's Continue said "5% read · 4 min left". */
  describe('a page read before that opens with its end on the screen: he has come back to it', () => {
    const recordProgress = vi.fn(), getProgress = vi.fn();
    /** Does a visit keep a frontier? endsAt: where in the page its text ends; places: how far it is scrolled, from its opening on.
     *  @param {boolean} read @param {number} endsAt @param {number[]} places */
    const keeps = (read, endsAt, ...places) => {
      /** @type {any} */ (globalThis).ReadingStatsStore = { recordProgress, getProgress };
      window.__readTrackerMeta = { key: 'v1:test:item', read };
      recordProgress.mockClear();
      root = buildContent(6, 50);
      paras(root).slice(2).forEach(hide);
      const end = root.appendChild(document.createElement('div'));
      end.className = 'reading-end';
      const to = (/** @type {number} */ y) => { root.scrollTop = y; setRect(end, endsAt - y, 1); setRect(paras(root)[0], 294 - y, 50); };   // the text begins under the page's head
      to(places[0]);
      const h = mount(root);
      for (const y of places) { to(y); vi.advanceTimersByTime(6000); }
      h.unmount(); root.remove();
      return recordProgress.mock.calls.length > 0;
    };
    afterEach(() => { getProgress.mockReset(); });

    it('no frontier is kept, there or a few lines up from it, nor on one that stands whole on the screen', () => {
      expect(keeps(true, 3900, 3200)).toBe(false);
      expect(keeps(true, 3900, 3200, 3000)).toBe(false);
      expect(keeps(true, 700, 0)).toBe(false);
    });

    it('gone back up to its top he reads it again, and it is', () => {
      expect(keeps(true, 3900, 3200, 40)).toBe(true);
    });

    /* "Watch" begins 294 px down: gone up as far as its first line, and read half again, nothing was kept (2026-12-27). */
    it('gone back up as far as its first line, too, but not where it only opens there', () => {
      expect(keeps(true, 3900, 3200, 150)).toBe(true);
      expect(keeps(true, 3900, 3200, 330)).toBe(false);
      expect(keeps(true, 3900, 150)).toBe(false);        // Back to a note in its first lines
      expect(keeps(true, 3900, 150, 250)).toBe(false);
    });

    it('nor on one that opens in its middle: Back from the chapter of a note, a link into it, the app opened again', () => {
      expect(keeps(true, 3900, 1500)).toBe(false);
      expect(keeps(true, 3900, 1500, 2300)).toBe(false);
      expect(keeps(true, 1500, 400)).toBe(false);   // two screens long: its middle is on the first
    });

    it('it is on a page not read before, one opened at its top, and one partly read once more', () => {
      expect(keeps(false, 3900, 3200)).toBe(true);
      expect(keeps(false, 3900, 1500)).toBe(true);
      expect(keeps(true, 3900, 0)).toBe(true);
      getProgress.mockReturnValue({ b: 6, c: [2, 3, 4], t: 1 });   // closed on its last screen in the middle of a second reading
      expect(keeps(true, 3900, 3200)).toBe(true);
    });
  });

  describe('a letter read in more than one sitting', () => {
    /** The store as far as the tracker uses it. */
    const store = (rec) => {
      const kept = { getProgress: vi.fn(() => rec), recordPaceSample: vi.fn(), recordProgress: vi.fn((_key, b, c, words, ms) => { rec = { b, c, tw: words.reduce((n, w) => n + w, 0), ms }; }) };
      /** @type {any} */ (globalThis).ReadingStatsStore = kept;
      return kept;
    };
    /** Open the page at blocks `from`..`to`, stay `ms`, leave. */
    const sit = (from, to, ms) => {
      paras(root).forEach((el, i) => (i >= from && i < to ? show(el) : hide(el)));
      const h = mount(root);
      vi.advanceTimersByTime(ms);
      h.unmount();
    };

    it('counts as read when the rest of it is read another day', () => {
      store(null);
      root = buildContent(10, 100);
      sit(0, 6, 61000);
      expect(complete).not.toHaveBeenCalled();
      sit(6, 9, 28000);                       // 300 words more: nine tenths, but not the time of 1,000 yet
      expect(complete).not.toHaveBeenCalled();
      sit(8, 10, 45000);
      expect(complete).toHaveBeenCalledTimes(1);
      expect(complete.mock.calls[0][0].words).toBe(1000);
    });

    it('a record made of whole blocks (kept until 2026-12-27) goes on counting', () => {
      store({ b: 10, c: [0, 1, 2, 3, 4, 5], tw: 1000 });
      root = buildContent(10, 100);
      sit(6, 10, 102000);
      expect(complete).toHaveBeenCalledTimes(1);
    });

    // Its record went on to "100% read" (the store keeps verses by their number), and it was never read.
    it('a chapter begun in one translation and finished in another is read', () => {
      const chapter = (/** @type {number} */ words) => {
        root?.remove();
        root = buildContent(0, 0);
        for (let i = 1; i <= 10; i++) root.appendChild(makePara('bible:john:3:' + i, words));
      };
      store(null);
      chapter(30);
      sit(0, 6, 40000);
      chapter(28);
      sit(6, 10, 14000);
      expect(complete).toHaveBeenCalledTimes(1);
      expect(complete.mock.calls[0][0].words).toBe(280);
    });

    // Exodus 3 has 22 verses in every translation, and 24 pieces of 40 words in the KJV: "59% read" fell to 5% there.
    it('a verse is one piece whatever its length: the chapter\'s record has as many in every translation', () => {
      const kept = store(null);
      root = buildContent(0, 0);
      [30, 70, 90].forEach((words, i) => root.appendChild(makePara('bible:exodus:3:' + (i + 1), words)));
      sit(0, 2, 30000);
      expect(kept.recordProgress).toHaveBeenLastCalledWith('v1:test:item', 3, [0, 1], [30, 70, 90], expect.any(Number));
    });
  });

  it('reports the end-of-visit pace sample for a COMPLETED read — not the completion instant', () => {
    const recordPaceSample = vi.fn();
    const recordProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = { recordPaceSample, recordProgress };
    root = buildContent(2, 45);            // 90 words → required 9s
    const h = mount(root);
    vi.advanceTimersByTime(10600);         // completes ~9-10s in
    expect(complete).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20000);         // keeps reading (re-reading, lingering)
    h.unmount();
    expect(recordPaceSample).toHaveBeenCalledTimes(1);
    const s = recordPaceSample.mock.calls[0][0];
    expect(s.words).toBe(90);
    expect(s.requiredMs).toBe(9000);
    expect(s.activeMs).toBeGreaterThan(25000);   // FINAL time, not the ~9s completion instant
  });

  /* A short entry is read, for the marks, as soon as its words could have been: 90 of them in nine seconds. "Time spent
     reading" counted those nine, so five entries read in four minutes came to less than one (2026-12-27). */
  it('the time spent reading is the time on the page, within what a slow reader needs, and of pages that count', () => {
    /** Seconds counted of a visit; `counts`: Mark as read is on; `half`: its second half comes on the screen after that long. */
    const spent = (/** @type {number} */ ms, counts = true, half = 0) => {
      realStats._resetForTests({ forceLoaded: true });
      /** @type {any} */ (globalThis).ReadingStatsStore = realStats;
      window.__onReadingComplete = (/** @type {any} */ p) => { if (counts) realStats.recordCompletion({ key: 'v1:test:item', ...p }); };
      root = buildContent(2, 45);
      if (half) hide(paras(root)[1]);
      const h = mount(root);
      vi.advanceTimersByTime(half);
      show(paras(root)[1]);
      vi.advanceTimersByTime(ms - half);
      h.unmount();
      root.remove();
      return Math.round(realStats.get().totalActiveMs / 1000);
    };
    expect(spent(41000)).toBe(40);            // the first second is the page settling
    expect(spent(3600000)).toBe(84);          // left open: 90 words at 100 a minute, and half a minute
    expect(spent(3600000, true, 3500000)).toBe(84);   // left open in the middle of it
    expect(spent(41000, false)).toBe(0);      // Mark as read is off
  });

  it('NEVER moves the viewport — the saved scroll position owns resume (frontier jump retired)', () => {
    /** @type {any} */ (globalThis).ReadingStatsStore = {
      recordProgress: vi.fn(),
    };
    root = buildContent(6, 50);
    root.scrollTop = 5000;                 // the user flicked to the bottom last visit
    Object.defineProperty(root.children[3], 'offsetTop', { configurable: true, value: 2000 });
    const scrollTo = vi.fn();
    root.scrollTo = scrollTo;
    mount(root);
    vi.advanceTimersByTime(60000);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(root.scrollTop).toBe(5000);
  });

  it('does not credit the temporary scroll-memory viewport while the restore is in flight', () => {
    const recordProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = {
      recordProgress,
    };
    root = buildContent(4, 50);
    paras(root).forEach(hide);
    show(root.children[3]);                 // mid-restore the viewport sits at the bottom
    document.body.classList.add('scroll-restoring');
    const h = mount(root);
    vi.advanceTimersByTime(1000);
    document.body.classList.remove('scroll-restoring');
    vi.advanceTimersByTime(600);            // settle sweep only — no credit banked yet
    h.unmount();
    expect(recordProgress).not.toHaveBeenCalled();
  });

  it('does nothing when inert (a swipe peek must never track)', () => {
    root = buildContent(3, 50);
    renderHook(() => useReadTracker({ current: root }, true, 'peek'));
    vi.advanceTimersByTime(60000);
    expect(complete).not.toHaveBeenCalled();
  });

  it('stays disarmed on screens with no reading bridge', () => {
    window.__onReadingComplete = null;
    root = buildContent(3, 50);
    mount(root);
    vi.advanceTimersByTime(60000);
    expect(complete).not.toHaveBeenCalled();
  });
});

describe('useReadTracker — a page read in two goes (2026-12-27)', () => {
  /* A visit ends with every look at another tab, every footnote followed, every time the phone lets the app go, and each
     one began to count from nothing: a letter read to its end with a break in it was never read, and its contents page
     went on saying "65% read". Held here to the store it keeps its record in. */
  const KEY = 'v1:test:item';
  const kept = () => (realStats.getProgress(KEY) || { c: [] }).c;
  beforeEach(() => {
    realStats._resetForTests({ forceLoaded: true });
    /** @type {any} */ (globalThis).ReadingStatsStore = realStats;
    root = buildContent(6, 50);            // 300 words: 30 s
  });
  /** One visit: the blocks that stand on the screen, and for how long (its first second counts for nothing).
   *  @param {number[]} on @param {number} seconds */
  const visit = (on, seconds) => {
    paras(root).forEach((p, i) => (on.includes(i) ? show : hide)(p));
    const h = mount(root);
    vi.advanceTimersByTime(seconds * 1000 + 1000);
    h.unmount();
  };

  it('is read once the rest of it is, and nothing is left to begin the next visit with', () => {
    visit([0, 1, 2], 20);
    expect(kept()).toEqual([0, 1, 2]);
    visit([3, 4, 5], 6);                   // time for one paragraph more
    expect(kept()).toEqual([0, 1, 2, 3]);
    expect(complete).not.toHaveBeenCalled();
    visit([3, 4, 5], 11);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0]).toMatchObject({ words: 300, coverage: 1 });
    expect(realStats.getProgress(KEY)).toBeNull();
    visit([5], 60);                        // back on its last lines
    expect(complete).toHaveBeenCalledTimes(1);
  });

  /* Half of Matthew 5, a study note opened at a verse, the other half later: the note was one block more, and the first half
     was forgotten (both engines, 2026-12-27). word-count.js counts a chapter's notes no more than this does. */
  it('a study note opened at a verse is no part of the chapter, and what was read before stays read', () => {
    visit([0, 1, 2], 20);
    const notes = document.createElement('div');
    notes.className = 'inline-notes';
    notes.appendChild(makePara('seg3-s0', 40));
    root.insertBefore(notes, paras(root)[4]);
    visit([3, 5, 6], 17);                  // the note stands off the screen
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].words).toBe(300);
  });

  it('it says nothing of the pace, nobody knows how much of what was read before was read again; in one go it does', () => {
    visit([0, 1, 2], 20);
    visit([0, 1, 2, 3, 4, 5], 120);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(realStats.get().wpmSamples).toHaveLength(0);
    visit([0, 1, 2, 3, 4, 5], 120);
    expect(realStats.get().wpmSamples).toEqual([{ w: 300, ms: 120000 }]);
  });

  /* Until 25 December all that stood on the screen was kept, however short the look: such a letter was marked as read eight
     seconds after it was opened again (2026-12-27). */
  it('a look an older version kept of it, all of it and no word of the time, is no reading; the time it gets from now on adds up', () => {
    realStats.recordProgress(KEY, 6, [0, 1, 2, 3, 4, 5], [50, 50, 50, 50, 50, 50]);
    visit([4, 5], 25);
    expect(complete).not.toHaveBeenCalled();
    visit([4, 5], 6);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('what a visit keeps of itself is not an earlier one: its time is counted once', () => {
    visit([0, 1, 2, 3, 4, 5], 27);
    expect(complete).not.toHaveBeenCalled();
    expect(kept()).toEqual([0, 1, 2, 3, 4]);
    expect(realStats.getProgress(KEY).ms).toBe(27000);
  });

  it('put away by the phone and never brought back, it has kept what was read', () => {
    paras(root).slice(3).forEach(hide);
    const h = mount(root);
    vi.advanceTimersByTime(20000);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    const had = realStats.getProgress(KEY);
    delete /** @type {any} */ (document).visibilityState;
    h.unmount();
    expect(had).toMatchObject({ c: [0, 1, 2], ms: 19000 });
  });

  it('a record that comes after the page (a slow phone) still counts', () => {
    visit([0, 1, 2], 20);
    const late = realStats.getProgress(KEY);
    realStats._resetForTests({ forceLoaded: true });
    [0, 1, 2].forEach((i) => hide(paras(root)[i]));
    [3, 4, 5].forEach((i) => show(paras(root)[i]));
    const h = mount(root);
    vi.advanceTimersByTime(4000);
    realStats.recordProgress(KEY, late.b, late.c, [50, 50, 50, 50, 50, 50], late.ms);
    vi.advanceTimersByTime(13000);
    expect(complete).toHaveBeenCalledTimes(1);
    h.unmount();
  });
});

/* Read through, marked by hand a moment before the page would have marked itself, and undone: two to seven seconds later it
   marked itself read. Of a letter opened again at its end and undone, nothing he then read on was kept. */
describe('useReadTracker — after Undo (2026-12-27)', () => {
  const KEY = 'v1:test:item';
  const kept = () => realStats.getProgress(KEY);
  beforeEach(() => { realStats._resetForTests({ forceLoaded: true }); /** @type {any} */ (globalThis).ReadingStatsStore = realStats; });
  /** A letter of 300 words (30 s) with its end on the screen, all of it read but for a few seconds; and a way to scroll it.
   *  @param {boolean} read whether it was marked as read before */
  const atItsEnd = (read) => {
    window.__readTrackerMeta = { key: KEY, read };
    root = buildContent(6, 50);
    const end = root.appendChild(document.createElement('div'));
    end.className = 'reading-end';
    const to = (/** @type {number} */ y) => { root.scrollTop = y; setRect(end, 3900 - y, 1); };
    to(3200);
    const h = mount(root);
    vi.advanceTimersByTime(25000);
    return { h, to };
  };
  /** What unmarkRead does (useMarkAsRead.js). */
  const undo = (key = KEY) => { readUndone(key); realStats.clearProgress(key); };

  it('the page does not mark itself read while he stays where he is, and keeps nothing of it; one that marked itself neither', () => {
    let { h } = atItsEnd(false);
    expect(complete).not.toHaveBeenCalled();
    undo();
    vi.advanceTimersByTime(120000);
    h.unmount(); root.remove();
    expect(complete).not.toHaveBeenCalled();
    expect(kept()).toBeNull();
    ({ h } = atItsEnd(false));
    vi.advanceTimersByTime(10000);
    expect(complete).toHaveBeenCalledTimes(1);
    undo();
    vi.advanceTimersByTime(120000);
    h.unmount();
    expect(complete).toHaveBeenCalledTimes(1);
    expect(kept()).toBeNull();
  });

  it('what he reads on above its end is kept, of a page read before too, and gone through again it marks itself', () => {
    const { h, to } = atItsEnd(true);
    undo();
    vi.advanceTimersByTime(60000);         // at its end: no time and no words of it
    paras(root).slice(2).forEach(hide);
    to(1500);
    vi.advanceTimersByTime(18000);
    expect(kept()).toMatchObject({ b: 6, c: [0, 1] });
    paras(root).forEach(show);
    vi.advanceTimersByTime(14000);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].activeMs).toBeLessThan(33000);
    h.unmount();
  });

  it('a mark made by mistake at the foot of a letter half read: what he had read counts on with the rest', () => {
    window.__readTrackerMeta = { key: KEY };
    root = buildContent(6, 50);
    const end = root.appendChild(document.createElement('div'));
    end.className = 'reading-end';
    const at = (/** @type {number} */ y, /** @type {number[]} */ on) => { root.scrollTop = y; setRect(end, 3900 - y, 1); paras(root).forEach((p, i) => (on.includes(i) ? show : hide)(p)); };
    at(0, [0, 1, 2]);
    const h = mount(root);
    vi.advanceTimersByTime(16000);
    at(3200, []);
    vi.advanceTimersByTime(1000);
    undo();
    vi.advanceTimersByTime(60000);         // at its foot: nothing
    expect(complete).not.toHaveBeenCalled();
    at(1500, [3, 4, 5]);
    vi.advanceTimersByTime(18000);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0]).toMatchObject({ words: 300, coverage: 1 });
    h.unmount();
  });

  it('of another page (one in a list) it changes nothing here', () => {
    atItsEnd(false);
    undo('v1:test:other');
    vi.advanceTimersByTime(10000);
    expect(complete).toHaveBeenCalledTimes(1);
  });
});

describe('useReadTracker — data-read-seg (rendered prose that is not annotatable)', () => {
  /* A letter's sectionIntro and a Bible section heading render in the reading
     flow but carry no data-hl-key (they are not annotatable). Before the
     detector unioned data-read-seg, a reader could scroll past visible intro
     prose and still satisfy coverage, and the detector's word total disagreed
     with countItemWords, which does count that prose. */
  const makeSeg = (segId, words) => {
    const p = document.createElement('p');
    p.setAttribute('data-read-seg', segId);
    p.textContent = Array.from({ length: words }, (_, w) => 'w' + w).join(' ');
    setRect(p, 100, 50);
    return p;
  };

  it('an UNREAD intro segment holds completion back', () => {
    root = buildContent(1, 50);            // one annotatable body block, visible
    const intro = makeSeg('intro-p:0', 50);
    hide(intro);                            // reader never scrolled the intro
    root.insertBefore(intro, root.firstChild);
    renderHook(() => useReadTracker({ current: root }, false, 'k'));
    vi.advanceTimersByTime(60000);
    expect(complete).not.toHaveBeenCalled(); // 50/100 words = 50% coverage
  });

  it('completes once the intro segment is read too', () => {
    root = buildContent(1, 50);
    const intro = makeSeg('intro-p:0', 50);
    root.insertBefore(intro, root.firstChild);   // both visible
    renderHook(() => useReadTracker({ current: root }, false, 'k'));
    vi.advanceTimersByTime(60000);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete.mock.calls[0][0].words).toBe(100);  // intro words counted
  });

  it('namespaces read-seg keys so they cannot collide with annotation keys', () => {
    const recordProgress = vi.fn();
    /** @type {any} */ (globalThis).ReadingStatsStore = { recordProgress, recordPaceSample: vi.fn() };
    root = buildContent(1, 20);
    root.insertBefore(makeSeg('seg0', 20), root.firstChild);  // same raw id as body key 'seg0'
    const h = renderHook(() => useReadTracker({ current: root }, false, 'k'));
    vi.advanceTimersByTime(6000);
    h.unmount();
    // 2 distinct segments credited — not 1 collapsed by a key collision.
    const call = recordProgress.mock.calls[recordProgress.mock.calls.length - 1];
    expect(call[1]).toBe(2);
    expect(call[2]).toEqual([0, 1]);
  });
});

describe('useReadTracker — the blocks are looked up once, not twice a second (2026-12-23)', () => {
  /** A column of `n` blocks, 300 px each, standing where a real page has them for its scrollTop. */
  const column = (n, words) => {
    root = buildContent(0, 0);
    for (let i = 0; i < n; i++) {
      const p = makePara('col' + i, words);
      Object.defineProperty(p, 'getBoundingClientRect', { configurable: true, value: () => { measured++; const top = i * 300 - root.scrollTop; return { top, bottom: top + 300, height: 300, left: 0, right: 100, width: 100 }; } });
      root.appendChild(p);
    }
  };

  it('a page nobody touches is measured once, however long it stands', () => {
    column(20, 40);
    mount(root);
    vi.advanceTimersByTime(1000);
    measured = 0;
    vi.advanceTimersByTime(60000);
    expect(measured).toBe(0);
  });

  it('a scroll credits what came on screen without measuring anything again', () => {
    column(8, 25);                          // 200 words → 20 s; 2400 px in an 800 px view
    mount(root);
    vi.advanceTimersByTime(10000);
    measured = 0;
    root.scrollTop = 800;
    vi.advanceTimersByTime(12000);
    expect(complete).not.toHaveBeenCalled();   // the last blocks were not on screen yet
    root.scrollTop = 1600;
    vi.advanceTimersByTime(3000);
    expect(measured).toBe(0);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('a page whose size changed is measured again (text size, a picture that came)', () => {
    column(4, 25);
    mount(root);
    vi.advanceTimersByTime(1000);           // found and measured; nothing credited yet (800 ms)
    measured = 0;
    layouts++;
    vi.advanceTimersByTime(500);
    expect(measured).toBeGreaterThan(0);
  });

  it('a page with no keyed blocks counts as one, wherever it is scrolled', () => {
    root = document.createElement('div');
    setRect(root, 0, VIEW_H);
    root.textContent = 'only a few plain words here';
    root.scrollTop = 500;
    document.body.appendChild(root);
    mount(root);
    vi.advanceTimersByTime(12000);
    expect(complete).toHaveBeenCalledTimes(1);
  });
});
