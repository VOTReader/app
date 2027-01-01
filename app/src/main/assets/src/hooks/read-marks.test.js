// @ts-nocheck
/* What counts as read: by eye, by ear and by hand, in a letter that stands in two places, and in the plans that hold it. */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useReadTracker, readUndone } from './use-read-tracker.js';
import { ReadingStatsStore as realStats } from '../stores/reading-stats-store.js';
import { useReadProgress, useMarkAsRead } from './useMarkAsRead.js';
import { HistoryStore } from '../stores/history-store.js';
import { useOneReadMark } from './use-one-read-mark.js';
import { openReading, planDayList, setPlanHost, toggleCheck } from '../utils/plan-mode.js';
import { registerReadingList, setReadingHost } from '../utils/reading-list.js';
import { COL_BY_KEY } from '../data/scripture-resolution.js';
import { countedReads } from '../utils/read-kind.js';
import { useReadingDwell } from './use-reading-dwell.js';

const own = vi.hoisted(() => (/** @type {any} */ real, /** @type {string} */ k) => (k in globalThis ? /** @type {any} */ (globalThis)[k] : real[k]));
vi.mock('../stores/reading-streak-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get ReadingStreakStore() { return own(real, 'ReadingStreakStore'); } }; });
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return own(real, 'COL_BY_KEY'); } }; });

describe('read by eye', () => {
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

    it('a topic read to its end is read, whatever stands in its foot', () => {
      root = buildContent(3, 50);
      const foot = document.createElement('section');
      foot.className = 'ans-foot';
      root.appendChild(foot);
      foot.appendChild(root.children[2]);
      hide(foot.firstChild);                 // the site's Trumpet Call, under the related topics and "Keep reading"
      mount(root);
      vi.advanceTimersByTime(12000);
      expect(complete).toHaveBeenCalledTimes(1);
      expect(complete.mock.calls[0][0].words).toBe(100);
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
  });

  describe('useReadTracker — words folded shut', () => {
    /* More Than a Man is a page of text and up to 36,000 words in cards. For some hours of 2026-12-27 shut cards were no part of the
       page: a third of a part read, "Collapse all cards" tapped, and the whole part was read and its record gone (both engines). */
    it('are still to be read: folding them away does not read the page', () => {
      root = buildContent(6, 50);
      paras(root).slice(3).forEach(hide);
      mount(root);
      vi.advanceTimersByTime(20000);
      paras(root).slice(1).forEach((p) => setRect(p, 0, 0));
      vi.advanceTimersByTime(60000);
      expect(complete).not.toHaveBeenCalled();
      paras(root).forEach(show);
      vi.advanceTimersByTime(3000);
      expect(complete).toHaveBeenCalledTimes(1);
      expect(complete.mock.calls[0][0].words).toBe(300);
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

      it('nor on one that opens in its middle: Back from the chapter of a note, a link into it, the app opened again', () => {
        expect(keeps(true, 3900, 1500)).toBe(false);
        expect(keeps(true, 3900, 1500, 2300)).toBe(false);
        expect(keeps(true, 1500, 400)).toBe(false);   // two screens long: its middle is on the first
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
  });
});

describe('the marks', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  const setup = (overrides = {}) => {
    const args = { savedReadItems: {}, markAsReadEnabled: true, ...overrides };
    return renderHook((p) => useReadProgress(p), { initialProps: args });
  };

  describe('useReadProgress — isRead + getReadKey shape', () => {
    it('isRead pins the v1:<bid>:<cid> key shape', () => {
      const { result } = setup({ savedReadItems: { 'v1:matthew:5': true } });
      expect(result.current.isRead('matthew', 5)).toBe(true);
      expect(result.current.isRead('matthew', 6)).toBe(false);
      expect(result.current.isRead('mark', 5)).toBe(false);
    });
  });

  describe('useReadProgress — markRead', () => {
    it('adds a key when markAsRead is enabled (count-valued: first mark = 1)', () => {
      const { result } = setup();
      act(() => { result.current.markRead('matthew', 5); });
      expect(result.current.readItems['v1:matthew:5']).toBe(1);
      expect(result.current.isRead('matthew', 5)).toBe(true);
    });

    it('a detector completion INCREMENTS the count; legacy `true` reads as 1', () => {
      const { result } = setup({ savedReadItems: { 'v1:matthew:5': true } });
      act(() => { result.current.markRead('matthew', 5, { words: 600, activeMs: 90000 }); });
      expect(result.current.readItems['v1:matthew:5']).toBe(2);   // true → 1, +1
      act(() => { result.current.markRead('matthew', 5, { words: 600, activeMs: 90000 }); });
      expect(result.current.readItems['v1:matthew:5']).toBe(3);
      expect(result.current.isRead('matthew', 5)).toBe(true);     // truthiness contract intact
    });

    it('a detector completion feeds ReadingStatsStore; a manual mark does not', () => {
      const recordCompletion = vi.fn();
      // clearProgress too: the manual mark below clears the partial-read marker through it (a missing one logged
      // 'reading-stats frontier clear failed: clearProgress is not a function').
      /** @type {any} */ (globalThis).ReadingStatsStore = { recordCompletion, clearProgress: vi.fn() };
      try {
        const { result } = setup();
        act(() => { result.current.markRead('matthew', 5); });          // manual — a claim
        expect(recordCompletion).not.toHaveBeenCalled();
        act(() => { result.current.markRead('matthew', 5, { words: 640, activeMs: 120000 }); });
        // The manual mark made in this run was a claim; the detector's completion measures that same first read
        // (C4): it is recorded once, as a first read, and the count stays 1.
        expect(recordCompletion).toHaveBeenCalledTimes(1);
        expect(recordCompletion).toHaveBeenCalledWith({
          key: 'v1:matthew:5', words: 640, activeMs: 120000, wasReadBefore: false,
        });
        expect(result.current.readItems['v1:matthew:5']).toBe(1);
      } finally { delete /** @type {any} */ (globalThis).ReadingStatsStore; }
    });

    it('a manual mark clears its stale partial-reading frontier', () => {
      const clearProgress = vi.fn();
      /** @type {any} */ (globalThis).ReadingStatsStore = { clearProgress };
      try {
        const { result } = setup();
        act(() => { result.current.markRead('matthew', 5); });
        expect(clearProgress).toHaveBeenCalledWith('v1:matthew:5');
      } finally { delete /** @type {any} */ (globalThis).ReadingStatsStore; }
    });

    it('a detector completion records the reading DAY (streak coherence with the dwell path)', () => {
      // UX-walk regression 2026-08-03: two verified ~9s reads left the streak
      // at 0 because only the 20s dwell timer fed it. A completion is at
      // least as strong a "read today" signal.
      const recordReadingDay = vi.fn();
      /** @type {any} */ (globalThis).ReadingStreakStore = { recordReadingDay };
      try {
        const { result } = setup();
        act(() => { result.current.markRead('matthew', 5); });          // manual — not evidence
        expect(recordReadingDay).not.toHaveBeenCalled();
        act(() => { result.current.markRead('matthew', 5, { words: 640, activeMs: 120000 }); });
        expect(recordReadingDay).toHaveBeenCalledTimes(1);
      } finally { delete /** @type {any} */ (globalThis).ReadingStreakStore; }
    });

    it('does NOT add when markAsRead is false (gate guard)', () => {
      const { result } = setup({ markAsReadEnabled: false });
      act(() => { result.current.markRead('matthew', 5); });
      expect(result.current.readItems).toEqual({});
    });
  });

  describe('useReadProgress — unmarkRead', () => {
    it('clears the matching reading frontier too (symmetric with a manual mark)', () => {
      /* Every other reset path already clears one; unmark was the hole, so
         "I haven't read this" could leave a stale partial-read record behind
         for the same key. */
      const clearProgress = vi.fn();
      /** @type {any} */ (globalThis).ReadingStatsStore = { clearProgress };
      const { result } = setup({ savedReadItems: { 'v1:matthew:5': 1 } });
      act(() => { result.current.unmarkRead('matthew', 5); });
      expect(clearProgress).toHaveBeenCalledWith('v1:matthew:5');
      delete (/** @type {any} */ (globalThis).ReadingStatsStore);
    });

    it('is NOT gated by markAsReadEnabled (user can always undo a mark)', () => {
      const { result } = setup({
        savedReadItems: { 'v1:matthew:5': true },
        markAsReadEnabled: false,
      });
      act(() => { result.current.unmarkRead('matthew', 5); });
      expect(result.current.isRead('matthew', 5)).toBe(false);
    });
  });

  describe('useReadProgress — clearAllProgress', () => {
    it('also clears every v1 partial-reading frontier', () => {
      const clearProgressByPrefix = vi.fn();
      /** @type {any} */ (globalThis).ReadingStatsStore = { clearProgressByPrefix };
      try {
        const { result } = setup();
        act(() => { result.current.clearAllProgress(); });
        expect(clearProgressByPrefix).toHaveBeenCalledWith('v1:');
      } finally { delete /** @type {any} */ (globalThis).ReadingStatsStore; }
    });
  });

  describe('useReadProgress — clearReadForBook', () => {
    it('clears ONLY entries whose key starts with v1:<bid>:', () => {
      const seed = {
        'v1:matthew:5': true,
        'v1:matthew:6': true,
        'v1:mark:1': true,
        'v1:matt:99': true,  // different book — must survive
      };
      const { result } = setup({ savedReadItems: seed });
      act(() => { result.current.clearReadForBook('matthew'); });
      expect(result.current.readItems).toEqual({
        'v1:mark:1': true,
        'v1:matt:99': true,
      });
    });

    it('clears the matching book frontier with the same precise prefix', () => {
      const clearProgressByPrefix = vi.fn();
      /** @type {any} */ (globalThis).ReadingStatsStore = { clearProgressByPrefix };
      try {
        const { result } = setup();
        act(() => { result.current.clearReadForBook('matthew'); });
        expect(clearProgressByPrefix).toHaveBeenCalledWith('v1:matthew:');
      } finally { delete /** @type {any} */ (globalThis).ReadingStatsStore; }
    });
  });

  // ── Module surface check ────────────────────────────────────────────────
});

describe('heard, and marked by hand', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  beforeEach(() => {
    window.COL_BY_KEY = new Map([['one', { volKey: 'one', readKey: 'vol-one' }]]);
    window.ReadingStreakStore = { recordReadingDay: vi.fn() };
  });

  afterEach(() => {
    delete window.COL_BY_KEY;
    delete window.ReadingStreakStore;
    delete window.__votAudioListened;
  });

  describe('useReadProgress — audio listen bridge', () => {
    it('adds on top of an existing read count (read + listen share one ledger)', () => {
      const { result } = renderHook(() => useReadProgress({
        savedReadItems: { 'v1:vol-one:the-wide-path': 3 },
        markAsReadEnabled: true,
      }));
      act(() => window.__votAudioListened('one', 'the-wide-path'));
      expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(4);
    });

    /* 12-31: The Wide Path, heard once with its page open, said "Read twice": its page counted it, and so did the recording's end. */
    describe('heard with its page open', () => {
      const plays = (/** @type {string | null} */ key, status = 'playing') => { window.AudioPlayer = /** @type {any} */ ({ getState: () => ({ status, queue: [{ key }], qi: 0 }) }); };
      const read = { words: 900, activeMs: 300000 };
      afterEach(() => { delete window.AudioPlayer; });

      it('is one read, counted by the page or by the end of the recording; heard again, it is two', () => {
        const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
        plays('one:the-wide-path');
        act(() => result.current.markRead('vol-one', 'the-wide-path', read));
        act(() => window.__votAudioListened('one', 'the-wide-path'));
        expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(1);
        act(() => window.__votAudioListened('one', 'the-wide-path'));
        expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(2);
      });

      it('so is each chapter of a book that plays on, and each letter of a recording that holds several', () => {
        const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
        plays('bible-brm-kjv:jonah');
        for (const chapter of [1, 2]) { act(() => result.current.markRead('jonah', chapter, read)); act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', chapter)); }
        plays(null);
        act(() => result.current.markRead('vol-one', 'the-wide-path', read));
        act(() => window.__votAudioListened('one', 'the-wide-path', 0));
        expect(result.current.readItems).toEqual({ 'v1:jonah:1': 1, 'v1:jonah:2': 1, 'v1:vol-one:the-wide-path': 1 });
      });

      it('read by himself first, in silence, before a paused recording or with a song on, and heard after that: two', () => {
        for (const [key, status] of [[null, 'idle'], ['one:the-wide-path', 'paused'], ['song:x', 'playing']]) {
          const { result, unmount } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
          plays(key, /** @type {string} */ (status));
          act(() => result.current.markRead('vol-one', 'the-wide-path', read));
          plays('one:the-wide-path');
          act(() => window.__votAudioListened('one', 'the-wide-path'));
          expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(2);
          unmount();
        }
      });

      it('its mark taken off, or all marks cleared, while the voice goes on: its end marks it read', () => {
        const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
        plays('one:the-wide-path');
        const off = [() => result.current.unmarkRead('vol-one', 'the-wide-path'), () => result.current.clearAllProgress(), () => result.current.clearReadForBook('vol-one')];
        for (const by of [undefined, read]) for (const take of off) {
          act(() => result.current.markRead('vol-one', 'the-wide-path', by));
          act(take);
          act(() => window.__votAudioListened('one', 'the-wide-path'));
          expect(result.current.readItems['v1:vol-one:the-wide-path']).toBe(1);
          act(take);
        }
      });
    });

    it('respects the markAsRead gate and unknown collections', () => {
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: false }));
      act(() => window.__votAudioListened('one', 'the-wide-path'));
      expect(result.current.readItems).toEqual({});

      const on = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      act(() => window.__votAudioListened('nope', 'the-wide-path'));
      expect(on.result.current.readItems).toEqual({});
    });

    it('a full listen clears the stale partial-read frontier (n359: Christmas stuck at 93%)', () => {
      const clearProgress = vi.fn();
      /** @type {any} */ (globalThis).ReadingStatsStore = { clearProgress };
      try {
        renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
        act(() => window.__votAudioListened('one', 'the-wide-path'));
        expect(clearProgress).toHaveBeenCalledWith('v1:vol-one:the-wide-path');
        act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', 3));
        expect(clearProgress).toHaveBeenCalledWith('v1:jonah:3');
      } finally { delete /** @type {any} */ (globalThis).ReadingStatsStore; }
    });

    it('a study chapter heard to its end counts as its page does, for the marks and the plans', () => {
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      act(() => window.__votAudioListened('study', 'the-lamb-of-god-ch4'));
      expect(result.current.readItems['v1:bible-study-the-lamb-of-god:the-lamb-of-god-ch4']).toBe(1);
      act(() => window.__votAudioListened('study', 'no-chapter-in-it'));
      expect(Object.keys(result.current.readItems)).toHaveLength(1);
    });
  });

  /* A Bible edition has no COL_BY_KEY entry and never will — its volKeys name a
     RECORDING, not a collection — so a listened chapter used to resolve nothing
     at all. It lands in the same chapter key space BibleChapterView's own
     mark-as-read writes, which is what makes it show a check on the chapter
     index and count in My Progress. */
  describe('useReadProgress — audio listen bridge: Bible chapters', () => {
    it('credits the CHAPTER key space and feeds the streak', () => {
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));

      act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', 3));
      expect(result.current.readItems['v1:jonah:3']).toBe(1);
      expect(result.current.isRead('jonah', 3)).toBe(true);
      expect(window.ReadingStreakStore.recordReadingDay).toHaveBeenCalledTimes(1);

      // A second listen increments, exactly as a re-read does.
      act(() => window.__votAudioListened('bible-brm-kjv', 'jonah', 3));
      expect(result.current.readItems['v1:jonah:3']).toBe(2);
    });

    /* 12-27: the KJV's Matthew 5, heard, was Matthew 5 of the Study Bible read as well: its page said "Read", My Progress counted it,
       and Continue on the Studies page went on to Matthew 6. That text has a recording of its own and is heard in no other. */
    it('Matthew: a recording of the Bible is read on the Bible\'s page alone, The Scriptures of Truth on the Study Bible\'s', () => {
      HistoryStore._resetForTests({ forceLoaded: true });
      const visit = (/** @type {string} */ bookId, /** @type {number} */ chapterNum) => HistoryStore.add({ type: 'chapter', bookId, chapterNum });
      visit('matthew', 5); visit('matthew-plain', 5); visit('matthew', 6); visit('matthew-plain', 6);
      const finished = () => HistoryStore.list().filter((e) => e.done).map((e) => e.bookId + ' ' + e.chapterNum);
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      act(() => window.__votAudioListened('bible-brm-kjv', 'matthew', 5));
      expect(result.current.readItems).toEqual({ 'v1:matthew-plain:5': 1 });
      expect(finished()).toEqual(['matthew-plain 5']);
      act(() => window.__votAudioListened('bible-tsot-matthew', 'matthew', 6));
      expect(result.current.readItems).toEqual({ 'v1:matthew-plain:5': 1, 'v1:matthew:6': 1 });
      expect(finished()).toEqual(['matthew 6', 'matthew-plain 5']);
    });
  });

  describe('useReadProgress — a finished page is a finished visit in the History', () => {
    it('read or heard to its end, whatever the Mark as read switch says', () => {
      HistoryStore._resetForTests({ forceLoaded: true });
      for (const [bookId, chapterNum] of [['jonah', 1], ['jonah', 2], ['matthew-plain', 5]]) HistoryStore.add({ type: 'chapter', bookId, chapterNum });
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: false }));
      act(() => result.current.markRead('jonah', 1, { words: 400, activeMs: 90000 }));
      act(() => window.__votAudioListened('bible-brm-kjv', 'matthew', 5));
      expect(HistoryStore.list().map((e) => !!e.done)).toEqual([true, false, true]);
    });

    it('Undo makes the visit unfinished again', () => {
      HistoryStore._resetForTests({ forceLoaded: true });
      HistoryStore.add({ type: 'chapter', bookId: 'jonah', chapterNum: 1 });
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      act(() => result.current.markRead('jonah', 1));
      expect(HistoryStore.list()[0].done).toBe(true);
      act(() => result.current.unmarkRead('jonah', 1));
      expect(HistoryStore.list()[0].done).toBe(false);
    });
  });

  describe('useReadProgress — a first read claimed, then measured, is one read (C4)', () => {
    const stats = () => { window.ReadingStatsStore = { recordCompletion: vi.fn(), clearProgress: vi.fn() }; return window.ReadingStatsStore; };
    afterEach(() => { delete window.ReadingStatsStore; });

    it('a plan session marks the item at its end panel, then the detector completes: read once, not a re-read', () => {
      const st = stats();
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      act(() => result.current.markRead('genesis', 4));
      expect(result.current.readItems['v1:genesis:4']).toBe(1);
      act(() => result.current.markRead('genesis', 4, { words: 800, activeMs: 90000 }));
      expect(result.current.readItems['v1:genesis:4']).toBe(1);
      expect(st.recordCompletion).toHaveBeenCalledWith(expect.objectContaining({ key: 'v1:genesis:4', wasReadBefore: false }));
      // The next completion is a real second time through.
      act(() => result.current.markRead('genesis', 4, { words: 800, activeMs: 90000 }));
      expect(result.current.readItems['v1:genesis:4']).toBe(2);
      expect(st.recordCompletion).toHaveBeenLastCalledWith(expect.objectContaining({ wasReadBefore: true }));
    });

    it('a mark stored before this run (as main wrote it: true or a count) still counts a completion as a re-read', () => {
      const st = stats();
      const { result } = renderHook(() => useReadProgress({ savedReadItems: { 'v1:genesis:4': true, 'v1:genesis:5': 2 }, markAsReadEnabled: true }));
      act(() => result.current.markRead('genesis', 4));   // a bounce on an already-read item claims nothing
      act(() => result.current.markRead('genesis', 4, { words: 800, activeMs: 90000 }));
      expect(result.current.readItems['v1:genesis:4']).toBe(2);
      expect(st.recordCompletion).toHaveBeenLastCalledWith(expect.objectContaining({ wasReadBefore: true }));
      act(() => result.current.markRead('genesis', 5, { words: 800, activeMs: 90000 }));
      expect(result.current.readItems['v1:genesis:5']).toBe(3);
    });
  });

  describe('useReadProgress — a mark made by hand, or a full listen, tells the read tracker (2026-12-27)', () => {
    afterEach(() => { delete window.__readClaimed; delete window.__readTrackerMeta; delete window.ReadingStatsStore; });

    it('Mark as read and a full listen claim the key for this visit; Undo gives it back', () => {
      window.ReadingStatsStore = { recordCompletion: vi.fn(), clearProgress: vi.fn() };
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: true }));
      window.__readTrackerMeta = { key: 'v1:volume-two:the-seventh-day' };
      act(() => result.current.markRead('volume-two', 'the-seventh-day'));
      expect(window.__readClaimed).toBe('v1:volume-two:the-seventh-day');
      act(() => result.current.unmarkRead('volume-two', 'the-seventh-day'));
      expect(window.__readClaimed).toBeNull();
      window.__readTrackerMeta = { key: 'v1:vol-one:the-wide-path' };
      act(() => window.__votAudioListened('one', 'the-wide-path'));
      expect(window.__readClaimed).toBe('v1:vol-one:the-wide-path');
    });
  });

  describe('useReadProgress — reading plans tick even with Mark as read off (mw18, call 3b), and the read record follows the switch alone (12-22)', () => {
    it('a completed read, a manual mark and a full listen each tick the running plan, and mark nothing read in the app', async () => {
      const { ReadingPlanStore } = await import('../stores/reading-plan-store.js');
      const { newRun } = await import('../data/plan-engine.js');
      localStorage.clear();
      ReadingPlanStore._resetForTests({ forceLoaded: true });
      const run = newRun({ plan: 'x', tracks: [
        { kind: 'bible', by: 'count', items: [{ k: 'genesis:1', w: 600 }, { k: 'genesis:2', w: 600 }] },
        { kind: 'letters', by: 'words', items: [{ k: 'vol-one:the-wide-path', w: 900, t: 'The Wide Path' }] },
      ], pace: { mode: 'days', n: 3 } }, new Date());
      ReadingPlanStore.put(run);
      const { result } = renderHook(() => useReadProgress({ savedReadItems: {}, markAsReadEnabled: false }));
      act(() => result.current.markRead('genesis', 1, { words: 600, activeMs: 120000 }));
      act(() => result.current.markRead('genesis', 2));
      act(() => window.__votAudioListened('one', 'the-wide-path'));
      expect(Object.keys(ReadingPlanStore.get(run.id).ticks).sort()).toEqual(['genesis:1', 'genesis:2', 'vol-one:the-wide-path']);
      expect(result.current.readItems).toEqual({});
    });
  });

  describe('useReadProgress — two windows of the app', () => {
    it('a mark made, taken back or cleared in one shows in the other, and is said once', () => {
      const lines = /** @type {any[]} */ ([]), said = vi.fn();
      vi.stubGlobal('BroadcastChannel', class {
        constructor() { lines.push(this); }
        postMessage(/** @type {any} */ data) { said(data); for (const l of lines) if (l !== this) l.onmessage({ data: structuredClone(data) }); }
        close() { lines.splice(lines.indexOf(this), 1); }
      });
      const open = () => renderHook(() => useReadProgress({ savedReadItems: { 'v1:jonah:1': true }, markAsReadEnabled: true }));
      const a = open(), b = open();
      expect(said).not.toHaveBeenCalled();
      act(() => a.result.current.markRead('jonah', 2));
      expect(b.result.current.readItems).toEqual({ 'v1:jonah:1': true, 'v1:jonah:2': 1 });
      act(() => b.result.current.markRead('jonah', 3));
      act(() => b.result.current.unmarkRead('jonah', 2));
      expect(a.result.current.readItems).toEqual({ 'v1:jonah:1': true, 'v1:jonah:3': 1 });
      expect(said).toHaveBeenCalledTimes(3);
      act(() => a.result.current.clearAllProgress());
      expect(b.result.current.readItems).toEqual({});
      a.unmount(); b.unmount();
      expect(lines).toEqual([]);
      vi.unstubAllGlobals();
    });
  });
});

describe('one letter in two places', () => {
  const key = (bid, cid) => 'v1:' + bid + ':' + cid;
  /** useReadProgress as far as this hook asks it. */
  function useMarks(saved) {
    const [readItems, set] = React.useState(saved);
    React.useEffect(() => { window.__votAudioListened = (vol, id) => set((p) => ({ ...p, [key(COL_BY_KEY.get(vol).readKey, id)]: 1 })); return () => { window.__votAudioListened = null; }; }, []);
    return {
      readItems, getReadKey: key, isRead: (b, c) => !!readItems[key(b, c)], clearAllProgress: () => set({}),
      markRead: (b, c) => set((p) => ({ ...p, [key(b, c)]: (Number(p[key(b, c)]) || 0) + 1 })),
      unmarkRead: (b, c) => { unmarked(b, c); set((p) => { const n = { ...p }; delete n[key(b, c)]; return n; }); },
      clearReadForBook: (b) => set((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith('v1:' + b + ':')))),
    };
  }
  function useBoth(saved) { const own = useMarks(saved); return { own, ...useOneReadMark(own) }; }
  const use = (saved = {}) => renderHook(useBoth, { initialProps: saved });
  const noteRead = vi.fn(), clearProgress = vi.fn(), unmarked = vi.fn();
  beforeEach(() => { unmarked.mockClear(); noteRead.mockClear(); clearProgress.mockClear(); globalThis.ReadingPlanStore = { get: () => null, all: () => [], active: () => [], noteRead }; globalThis.ReadingStatsStore = { clearProgress }; });
  afterEach(() => { delete globalThis.ReadingPlanStore; delete globalThis.ReadingStatsStore; });

  describe('useOneReadMark', () => {
    it('read in Volume Three it is read in The Holy Days, and the other way round; nothing is stored twice', () => {
      const { result } = use();
      act(() => result.current.markRead('volume-three', 'unleavened'));
      expect(result.current.isRead('holy-days', 'unleavened')).toBe(true);
      expect(Object.keys(result.current.own.readItems)).toEqual(['v1:volume-three:unleavened']);
      act(() => result.current.markRead('holy-days', 'pentecost'));
      expect(result.current.isRead('volume-six', 'pentecost')).toBe(true);
      expect(Object.keys(countedReads(result.current.readItems)), 'two letters, not four').toHaveLength(2);
    });

    it('marks made before this are both there, and the times read in either are added', () => {
      const { result } = use({ 'v1:holy-days:atonement': true, 'v1:letters-timothy:atonement': 2, 'v1:genesis:1': 1 });
      expect(result.current.readItems['v1:letters-timothy:atonement']).toBe(3);
      expect(result.current.readItems['v1:holy-days:atonement']).toBe(3);
      expect(result.current.readItems['v1:genesis:1']).toBe(1);
    });

    it('a mark taken off is off in both, and so is a collection\u2019s progress when it is cleared', () => {
      const { result } = use({ 'v1:volume-three:unleavened': 1, 'v1:holy-days:keep-the-passover': 1, 'v1:volume-three:other': 1 });
      act(() => result.current.unmarkRead('holy-days', 'unleavened'));
      expect(result.current.isRead('volume-three', 'unleavened')).toBe(false);
      act(() => result.current.clearReadForBook('volume-three'));
      expect(result.current.own.readItems).toEqual({});
    });

    it('clearing a collection leaves the place in the other copy of a letter nobody finished (12-25)', () => {
      const { result } = use({ 'v1:holy-days:keep-the-passover': 1 });
      act(() => result.current.clearReadForBook('holy-days'));
      expect(unmarked).not.toHaveBeenCalled();   // "Unleavened" half read in Volume Three: its place is dropped with a mark taken off
      expect(result.current.own.readItems).toEqual({});
    });

    it('a plan hears of the other copy as of a page read outside it; its half-read place goes', () => {
      const { result } = use();
      act(() => result.current.markRead('volume-two', 'do-this-in-remembrance', { words: 9, activeMs: 9 }));
      expect(noteRead.mock.calls).toEqual([['holy-days', 'do-this-in-remembrance-of-me', undefined, { twin: 'volume-two:do-this-in-remembrance' }]]);   // no run named: the plan's switch decides
      expect(clearProgress).toHaveBeenCalledWith('v1:holy-days:do-this-in-remembrance-of-me');
      noteRead.mockClear();
      act(() => result.current.markRead('genesis', 1));
      expect(noteRead).not.toHaveBeenCalled();
    });
  });

  describe('a plan that counts only its own reading', () => {
    it('is not ticked by the copy read elsewhere; one that counts everything is', async () => {
      await import('fake-indexeddb/auto');
      const { ReadingPlanStore } = await import('../stores/reading-plan-store.js');
      const { newRun } = await import('../data/plan-engine.js');
      ReadingPlanStore._resetForTests({ forceLoaded: true });
      globalThis.ReadingPlanStore = ReadingPlanStore;
      const made = (countAnywhere) => ({ ...newRun({ plan: 'x', tracks: [{ kind: 'letters', by: 'count', items: [{ k: 'holy-days:unleavened', w: 9, t: 'Unleavened' }, { k: 'holy-days:pentecost', w: 9, t: 'Pentecost' }] }], pace: { mode: 'days', n: 2 } }, new Date()), id: 'r' + countAnywhere, countAnywhere });
      ReadingPlanStore.put(made(true)); ReadingPlanStore.put(made(false));
      const { result } = use();
      act(() => result.current.markRead('volume-three', 'unleavened'));
      expect(Object.keys(ReadingPlanStore.get('rtrue').ticks)).toEqual(['holy-days:unleavened']);
      expect(Object.keys(ReadingPlanStore.get('rfalse').ticks)).toEqual([]);
      expect(Object.keys(ReadingPlanStore.get('rfalse').own)).toEqual(['holy-days:unleavened']);   // it offers to count it
    });
  });

  describe('"Undo" beside "Read", and the reading plans (2026-12-27)', () => {
    const KEY = 'volume-three:unleavened', TWIN = 'holy-days:unleavened';
    afterEach(() => { setPlanHost(null); setReadingHost(null); });

    /** The real marks and the real store. Four plans hold the letter in one copy or the other; two of them count only what is read in them. */
    async function plans(saved = {}) {
      await import('fake-indexeddb/auto');
      const { ReadingPlanStore } = await import('../stores/reading-plan-store.js');
      const { newRun } = await import('../data/plan-engine.js');
      ReadingPlanStore._resetForTests({ forceLoaded: true });
      globalThis.ReadingPlanStore = ReadingPlanStore;
      const put = (id, countAnywhere, keys, extra = {}) => ReadingPlanStore.put({ ...newRun({ plan: 'x', tracks: [{ kind: 'letters', by: 'count', items: keys.map((k) => ({ k, w: 9, t: k })) }], pace: { mode: 'days', n: keys.length } }, new Date()), id, countAnywhere, ...extra });
      for (const [id, k, countAnywhere] of [['all', KEY, true], ['allTwin', TWIN, true], ['own', KEY, false], ['ownTwin', TWIN, false]]) put(id, countAnywhere, [k, 'volume-one:x']);
      const { result } = renderHook(() => useOneReadMark(useReadProgress({ savedReadItems: saved, markAsReadEnabled: true })));
      const mark = (bid, cid) => act(() => result.current.markRead(bid, cid)), undo = (bid, cid) => act(() => result.current.unmarkRead(bid, cid));
      setPlanHost({ isRead: (b, c) => result.current.isRead(b, c), markRead: (b, c) => result.current.markRead(b, c), unmarkRead: (b, c) => result.current.unmarkRead(b, c) });
      /** What each plan says: its checks, then what it says he read on his own. */
      const told = () => ReadingPlanStore.all().map((r) => [r.id, ...Object.keys(r.ticks), ...Object.keys(r.own || {}).map((k) => '(' + k + ')')].join(' '));
      return { result, told, put, mark, undo, store: ReadingPlanStore };
    }
    const TOLD = ['all ' + KEY, 'allTwin ' + TWIN, 'own (' + KEY + ')', 'ownTwin (' + TWIN + ')'], NOTHING = ['all', 'allTwin', 'own', 'ownTwin'];

    it('a letter marked read by a slip and taken back is read in no plan, whichever copy the plan holds', async () => {
      const { told, mark, undo } = await plans();
      mark('volume-three', 'unleavened');
      expect(told()).toEqual(TOLD);
      undo('volume-three', 'unleavened');
      expect(told()).toEqual(NOTHING);
      act(() => window.__votAudioListened('three', 'unleavened'));
      expect(told()).toEqual(TOLD);
      undo('holy-days', 'unleavened');
      expect(told()).toEqual(NOTHING);
    });

    it('a check put on and taken off again in one plan is taken off in the others it told', async () => {
      const { told } = await plans();
      act(() => toggleCheck('own', KEY));
      expect(told()).toEqual(['all ' + KEY, 'allTwin ' + TWIN, 'own ' + KEY, 'ownTwin (' + TWIN + ')']);
      act(() => toggleCheck('own', KEY));
      expect(told()).toEqual(NOTHING);
    });

    it('leaves a check made in the plan: read there, or put on again there since', async () => {
      const { told, mark, undo } = await plans();
      registerReadingList('plan', planDayList);
      let tab = { screen: 'reading-plans', fromLetterStack: [] };
      setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
      openReading('all', 0, KEY);
      mark('volume-three', 'unleavened');   // the read detector, on the plan's own page
      setReadingHost(null);
      act(() => toggleCheck('allTwin', TWIN));
      act(() => toggleCheck('allTwin', TWIN));
      undo('volume-three', 'unleavened');
      expect(told()).toEqual(['all ' + KEY, 'allTwin ' + TWIN, 'own', 'ownTwin']);
    });

    describe('with the page on the screen, where the read detector\u2019s seconds run on', () => {
      /** @type {any} */ let visit, el;
      /** The letter opened, the real detector on it: 40 words in each of `screens` screens. */
      function open(result, screens = 1) {
        el = document.body.appendChild(document.createElement('div'));
        const rect = (top, height) => ({ top, bottom: top + height, height, left: 0, right: 360, width: 360 });
        for (let s = 0; s < screens; s++) {
          const p = el.appendChild(document.createElement('p'));
          p.setAttribute('data-hl-key', String(s)); p.textContent = 'word '.repeat(40);
          p.getBoundingClientRect = () => rect(100 + 800 * s - el.scrollTop, 200);
        }
        Object.defineProperties(el, { clientHeight: { value: 800 }, scrollHeight: { value: 800 * screens } });
        el.getBoundingClientRect = () => rect(0, 800);
        globalThis.__scrollEl = el;
        const marks = (payload) => result.current.markRead('volume-three', 'unleavened', payload);
        visit = renderHook(() => { useMarkAsRead(true, marks, 'v1:' + KEY); useReadTracker({ current: el }, false, 'x'); });
        pass(2);
      }
      const pass = (s) => act(() => { vi.advanceTimersByTime(s * 1000); });
      const close = () => { visit.unmount(); el.remove(); globalThis.__scrollEl = null; globalThis.ReadingPlanStore.setSitting?.(null); };
      beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date', 'performance'] }); });
      afterEach(() => { close(); vi.useRealTimers(); });

      it('"Undo" stands while he stays where he is', async () => {
        const { result, told, mark, undo } = await plans();
        open(result);
        mark('volume-three', 'unleavened'); undo('volume-three', 'unleavened');
        undo('volume-three', 'another'); mark('volume-three', 'another');   // of another page: this one's stands
        pass(20);
        expect(result.current.isRead('volume-three', 'unleavened')).toBe(false);
        expect(told()).toEqual(NOTHING);
      });

      it('it is read when he moves on through the page, opens it again, or marks it after all', async () => {
        const ways = {
          moves: () => { for (const y of [300, 800, 1600]) { el.scrollTop = y; el.dispatchEvent(new Event('scroll')); pass(2); } },
          again: (result) => { close(); open(result); },
          marks: (_result, mark) => mark('volume-three', 'unleavened'),
        };
        for (const [name, way] of Object.entries(ways)) {
          const { result, told, mark, undo } = await plans();
          open(result, 3);
          mark('volume-three', 'unleavened'); undo('volume-three', 'unleavened');
          way(result, mark);
          pass(20);
          expect([name, result.current.readItems['v1:' + KEY], ...told()]).toEqual([name, 1, ...TOLD]);
          close();
        }
      });
    });
  });
});

describe('a day of reading', () => {
  // The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).

  let _orig;
  beforeEach(() => {
    _orig = window.ReadingStreakStore;
    vi.useFakeTimers();
  });
  afterEach(() => {
    window.ReadingStreakStore = _orig;
    vi.useRealTimers();
  });

  const mount = () => renderHook(() => useReadingDwell({ dwellMs: 1000, initialActiveReadKey: null }));

  describe('useReadingDwell — position commits immediately', () => {
    it('a quick chapter hop re-commits each position (the "read a couple chapters" repro)', () => {
      window.ReadingStreakStore = { recordReadingDay: vi.fn() };
      const writes = [];
      const { result } = mount();
      act(() => { result.current.setActiveReadKey('proverbs', () => writes.push('proverbs:1')); });
      act(() => { vi.advanceTimersByTime(300); }); // well under the dwell
      act(() => { result.current.setActiveReadKey('proverbs', () => writes.push('proverbs:2')); });
      act(() => { result.current.setActiveReadKey('2corinthians', () => writes.push('2cor:2')); });
      // Every hop became the resume point the moment it happened.
      expect(writes).toEqual(['proverbs:1', 'proverbs:2', '2cor:2']);
      expect(result.current.activeReadKey).toBe('2corinthians');
    });
  });

  describe('useReadingDwell → ReadingStreakStore (the dwell-gated half)', () => {
    it('records a reading day only when the dwell timer elapses', () => {
      const recordReadingDay = vi.fn();
      window.ReadingStreakStore = { recordReadingDay };
      const { result } = mount();
      act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
      expect(recordReadingDay).not.toHaveBeenCalled(); // position ≠ streak
      act(() => { vi.advanceTimersByTime(1100); });
      expect(recordReadingDay).toHaveBeenCalledTimes(1);
    });

    /* Settings hunt (2026-11-04): Settings reads a dwellMs that is not a positive number as the default
       ("A day counts ... after 20 seconds"), but this timer turned it into
       NaN and fired at once, so the day counted the moment a page opened. Settings are restorable from a
       backup file, so any value can arrive here. Both readers now agree: 20 s. */
    it.each([['abc'], [-5], ['0'], [Infinity]])('a dwellMs of %j counts the day after the default 20 s, as Settings says', (bad) => {
      const recordReadingDay = vi.fn();
      window.ReadingStreakStore = { recordReadingDay };
      const { result } = renderHook(() => useReadingDwell({ dwellMs: /** @type {any} */ (bad), initialActiveReadKey: null }));
      act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
      act(() => { vi.advanceTimersByTime(19000); });
      expect(recordReadingDay).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(1100); });
      expect(recordReadingDay).toHaveBeenCalledTimes(1);
    });

    // Leak hunt 2026-11-01: an unmount left the armed dwell (up to dwellMs) running, so it recorded a
    // reading day for a mount that was gone.
    it('an unmount stops the armed dwell: nothing pending, nothing recorded after', () => {
      const recordReadingDay = vi.fn();
      window.ReadingStreakStore = { recordReadingDay };
      const { result, unmount } = mount();
      act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
      unmount();
      expect(vi.getTimerCount()).toBe(0);
      act(() => { vi.advanceTimersByTime(2000); });
      expect(recordReadingDay).not.toHaveBeenCalled();
    });
  });

  describe('useReadingDwell — a mid-session dwell change reaches the resume path (sweep mw13)', () => {
    let vis = 'visible';
    let desc;
    beforeEach(() => {
      desc = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
    });
    afterEach(() => {
      delete /** @type {any} */ (document).visibilityState;
      if (desc) Object.defineProperty(Document.prototype, 'visibilityState', desc);
      vis = 'visible';
    });
    const setVis = (v) => { vis = v; document.dispatchEvent(new Event('visibilitychange')); };

    it('resuming after the app was hidden times the rest of the dwell from the CURRENT setting', () => {
      const recordReadingDay = vi.fn();
      window.ReadingStreakStore = { recordReadingDay };
      const { result, rerender } = renderHook(({ dwellMs }) => useReadingDwell({ dwellMs, initialActiveReadKey: null }),
        { initialProps: { dwellMs: 1000 } });
      act(() => { result.current.setActiveReadKey('bible:psalms:23'); });
      act(() => { vi.advanceTimersByTime(400); });
      act(() => { setVis('hidden'); });
      rerender({ dwellMs: 5000 }); // Settings > Reading Streak Dwell Time changed while away
      act(() => { setVis('visible'); });
      act(() => { vi.advanceTimersByTime(1000); }); // the mount-time 1 s would have fired by now
      expect(recordReadingDay).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(3700); }); // 400 + 4600 = 5000
      expect(recordReadingDay).toHaveBeenCalledTimes(1);
    });
  });

  /* ds5 s04.2 (idea sweep 2026-10-22): every setActiveReadKey reset the dwell, and the Bible arm
     passes the same book for each chapter, so two 15 s chapters of one book recorded no day. */
  describe('useReadingDwell — the same place keeps its time (ds5 s04.2)', () => {
    it('chapter to chapter in one book carries the time read toward the day', () => {
      const recordReadingDay = vi.fn();
      window.ReadingStreakStore = { recordReadingDay };
      const { result } = mount();                                   // dwellMs 1000
      act(() => { result.current.setActiveReadKey('john'); });
      act(() => { vi.advanceTimersByTime(600); });
      act(() => { result.current.setActiveReadKey('john'); });     // next chapter, same book
      act(() => { vi.advanceTimersByTime(500); });
      expect(recordReadingDay).toHaveBeenCalledTimes(1);
    });
  });
});
