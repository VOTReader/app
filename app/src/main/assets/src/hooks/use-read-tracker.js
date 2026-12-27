/* ═══════════════════════════════════════════════════════════════════════
   useReadTracker — the multi-vector "did they actually read it" detector
   ═══════════════════════════════════════════════════════════════════════
   Bundled into bundle-b via _entry-b.js; called from
   ScreenLayout (Cluster D) as a bare global, once per screen instance.

   REPLACES the old ScreenLayout trigger (scroll ≥90% toward the sentinel
   → fire), which had two structural holes the owner hit:
     - no time vector at all — a one-second flick to the bottom marked a
       5,000-word letter read;
     - it lived inside an onScroll handler, so content that FITS the
       viewport (most WTLB entries) never fired a scroll event and could
       never auto-mark. It was also accidentally coupled to the
       progress-bar setting (the effect bailed on !showProgress).

   THREE VECTORS, ONE DECISION:
     1. COVERAGE — per-segment exposure, keyed by the [data-hl-key] value
        every reading view already stamps on its text blocks (the same
        selector measureWordsPerLine trusts). A segment counts in pieces
        of about 40 words, as far as he got in it: a paragraph of four
        screens counted whole once it filled the screen, and a long
        letter was "read" with half of it still below (Corbin 2026-12-27:
        "like 90% scrolled through"). A piece credits after
        ~800 ms of CONTINUOUS meaningful visibility, so a fast flick past
        a segment credits nothing. Content that fits the viewport starts
        at 100% coverage by itself — exactly right; time alone gates it.
        What an earlier sitting read of the page counts with this one,
        in whichever translation, and so does the time it took (its
        record, below).
     2. ACTIVE TIME — visibility-honest wall time on the screen. The
        sweep only accrues while the document is visible, and a tick
        delta is capped so a throttled background timer can't bank hours.
     3. EXPECTED TIME — required dwell scales with the content:
        clamp(words × 100 ms  [= words ÷ 600 wpm], 8 s, 300 s).

     READ  ⇔  coverage ≥ 90% (by words)  AND  activeMs ≥ required.

   GEOMETRY SWEEP, NOT IntersectionObserver (adversarial review
   2026-08-03, three independent lenses): IO with practical thresholds
   structurally cannot credit a block taller than ~2 viewports — after
   the ratio-0 crossing no further callback fires while the block fills
   the screen, so long poetry blocks (and everything at Text Size 300%)
   never credit. And IO holds element references, so a mid-visit DOM
   swap (the BibleChapterView headings toggle re-renders every verse
   under the SAME placeKey) silently detached the whole observation set.
   Instead, each 500 ms sweep holds the blocks against the live root
   rect. Credit state lives in a Map keyed by the hl-key STRING, so
   re-rendered DOM (headings toggle, late-settling corpus mounts)
   keeps its credit and newly-mounted blocks join the denominator
   automatically. Word counts are computed once per key and cached.

   LOOKED UP ONCE, NOT TWICE A SECOND (2026-12-23). Every sweep used to
   find the blocks again and measure each one: 15 ms on the longest
   Answers topic on an S22, four times that on a cheap phone, twice a
   second for as long as the page was open, also while nobody touched
   it. The blocks are found again only when the page's nodes changed (a
   MutationObserver, read at the sweep itself), and measured again only
   when they were found again or the page's size changed. Where a block
   stands is kept in the page's own coordinates, so a scroll is a
   subtraction.

   On completion it fires window.__onReadingComplete(payload) — the
   same bridge the old trigger used (per-view inert-clone guards keep
   working) — with { words, activeMs, coverage }, at most once per
   screen visit (placeKey). useReadProgress.markRead turns that payload
   into the ledger increment + ReadingStatsStore completion record.

   PACE SAMPLING happens at VISIT END, not at the completion instant:
   completion fires the moment activeMs crosses the required floor, so
   a completion-time sample is biased toward exactly the 600-wpm
   ceiling on every fits-viewport page. The cleanup reports the FINAL
   activeMs via ReadingStatsStore.recordPaceSample, which also rejects
   sessions that ended at the minimum (walk-away noise). A visit that
   goes on from an earlier one gives none: nobody knows how much of what
   was read then was read again. Half a letter one day and all of it the
   next came out at 56 words a minute, not 131. How long the
   page stayed open after it counted as read goes with it (moreMs), as
   far as mostMs allows: "Time spent reading" said a fifth of what a
   reader of short entries had spent (2026-12-27).

   FRONTIER REPORTING: while a read is in progress, the indices of the
   credited pieces (document order) flow throttled into
   ReadingStatsStore.recordProgress under window.__readTrackerMeta.key
   (set by useMarkAsRead; snapshotted locally so cleanup ordering can't
   lose the final flush), as many as the active time allows at the same
   600 wpm, with the time they took. That data feeds the reading record (and, later,
   the held per-letter skim indicator), and a later sitting begins with
   it. It does NOT move the viewport:
   resume is use-scroll-memory's saved position, full stop — the
   frontier-jump resume was retired 2026-08-04 (owner call) because a
   post-restore jump overrides where the reader actually left off.

   The walk-away edge (screen left open on a fits-viewport page)
   credits the LEDGER by design — adjudicated with the owner
   2026-08-03: acceptable noise on a personal device; the pace-sample
   boundary guard keeps such sessions out of the wpm evidence.
   ═══════════════════════════════════════════════════════════════════════ */

import { countTextWords } from '../utils/word-count.js';
import { atTextEnd } from '../utils/scroll-place.js';

// Tunables — one place, documented above.
var SEGMENT_CREDIT_MS = 800;      // continuous meaningful visibility to credit
var SWEEP_MS = 500;               // sweep cadence (single interval per screen)
var TICK_CAP_MS = 2000;           // max active-time credit per sweep tick
var COVERAGE_REQUIRED = 0.9;      // by words
var MS_PER_WORD = 100;            // 600 wpm reading ceiling
var REQUIRED_FLOOR_MS = 8000;
var REQUIRED_CAP_MS = 300000;
var PROGRESS_REPORT_MS = 5000;    // frontier flush cadence while reading
var PIECE_WORDS = 40;             // about so many words count at a time
// A piece is "meaningfully visible" when half of it is on screen, or —
// for one taller than the viewport (Text Size 300%) — when it fills most of it.
var RATIO_CREDIT = 0.5;
var TALL_FILL_RATIO = 0.6;
// What stands in a piece's `since` once it counts: read in this visit, or in an earlier one.
var READ = -1;
var EARLIER = -2;

/** The least time so many words take. @param {number} words */
var leastMs = (words) => Math.min(Math.max(words * MS_PER_WORD, REQUIRED_FLOOR_MS), REQUIRED_CAP_MS);
/** The longest that counts as spent on them: a slow 100 words a minute, and half a minute over. @param {number} words */
var mostMs = (words) => words * 600 + 30000;

/** @typedef {{ words: number, all: number, since: number }} Piece  words: `all` of them, none while folded shut; since: when it came on the screen, 0 while it is not on it; then READ or EARLIER */

/** The visit that counts now, told that its page is not read after all. @type {((key: string) => void) | null} */
var onUnread = null;
/** Undo (useReadProgress): if it is the page on the screen, its counting begins anew. @param {string} key */
export function readUndone(key) { onUnread?.(key); }

/** Ask the reading record: a bare global, typeof-guarded (cluster-B idiom). @param {string} what @param {...any} args */
function _record(what, ...args) {
  return typeof ReadingStatsStore === 'undefined' ? null : /** @type {any} */ (ReadingStatsStore)[what]?.(...args);
}

/**
 * The detector. Mounted by ScreenLayout on every screen; it self-arms
 * only while a reading view holds the __onReadingComplete bridge, so on
 * every other screen the sweep is a single property check per 500 ms.
 *
 * @param {{ current: Element | null }} scrollRef  the screen's scroll container
 * @param {boolean} inert     peek clones never track
 * @param {string} placeKey   identity of the screen visit; change = reset
 * @returns {void}
 */
export function useReadTracker(scrollRef, inert, placeKey) {
  React.useEffect(() => {
    if (inert) return undefined;

    /** @type {Map<string, Piece[]>} each block's pieces by its hl-key, stable across re-renders */
    var byKey = new Map();
    /** @type {Piece[]} the whole page's, in order */
    var pieces = [];
    var totalWords = 0;       // sum over every key ever seen this visit
    var creditedWords = 0;
    var earlier = false;      // some of those were read in an earlier sitting
    var earlierMs = 0;        // ... and the time it had for them
    var keptMs = 0;           // the time the record was last kept with
    var countedMs = 0;        // the time it was counted as read with
    var completedFired = false;
    var activeMs = 0;
    var lastTick = /** @type {number | null} */ (null);
    var lastReportAt = 0;
    var reportedCount = 0;
    var restoreSettled = false;
    // A page he had read, opened below its top (Back to it from the chapter of a note, a link into it, the app opened again on
    // it), is one he has come back to, until he goes up there and begins it again: to its first line, from below it.
    var begun = false;
    var below = false;
    var trackKeySnapshot = /** @type {string | null} */ (null);
    var readBefore = false;   // when the visit began
    var undone = false;

    // Current candidates in document order, excluding [inert] subtrees
    // (portaled peek clones must never contribute) and the study notes opened
    // at a verse, no part of the chapter (word-count.js). Falls back to the
    // whole container as one segment for any future view shape, but not
    // while all of it is inert: under the start's cover nothing is read.
    //
    // TWO attributes, because reading content and ANNOTATABLE content are
    // not the same set. data-hl-key is the annotation anchor; prose that
    // renders in the reading flow but was never annotatable (a letter's
    // sectionIntro, a Bible section heading) carries data-read-seg instead.
    // Before 2026-08-04 the detector saw only the first, so a reader could
    // scroll past visibly-rendered intro prose and still satisfy coverage —
    // and the detector's word total disagreed with countItemWords, which
    // does count that prose. data-read-seg closes the gap without widening
    // the annotation surface.
    var SEG_SEL = '[data-hl-key],[data-read-seg]';
    /** @typedef {{ el: Element, key: string, top: number, bottom: number }} Block  top and bottom in the page's own coordinates */
    var candidates = (/** @type {Element} */ root) => {
      /** @type {Block[]} */
      var out = [];
      var nodes = /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(SEG_SEL));
      for (var el of nodes) {
        // Annotation icons can repeat their owner's data-hl-key.
        // Only the outermost key-bearing node is reading content; nested
        // chrome would otherwise change block indices as marks come and go.
        if (el.closest('[inert], .inline-notes') || el.parentElement?.closest(SEG_SEL)) continue;
        // Read-only segments get a namespaced key so they can never collide
        // with an annotation key (which is what the frontier records under).
        out.push({ el, key: el.dataset.hlKey ?? 'seg:' + el.dataset.readSeg, top: 0, bottom: 0 });
      }
      if (!nodes.length && !root.closest('[inert]') && countTextWords(root.textContent) > 0) {
        out.push({ el: root, key: '__root', top: 0, bottom: 0 });
      }
      return out;
    };

    var flushProgress = (force) => {
      // Marked as read by hand, or heard to its end, on this visit (useReadProgress): the visit's frontier is not written
      // over that. It was, on the way out, and the contents page said "48% read" of a letter just marked as read.
      if (!trackKeySnapshot || completedFired || window.__readClaimed === trackKeySnapshot) return;
      // Nor for the lines on the screen of a page he only came back to: a few seconds more at the end of a letter just read, and
      // its contents page said "5% read".
      if (readBefore && !begun && !_record('getProgress', trackKeySnapshot)) return;
      // No more words than the time on the page allows: a short letter stands whole on the screen, and a second's
      // look at it was kept as all of it read (Home then went on with the letter after it).
      var room = activeMs / MS_PER_WORD;
      var credited = pieces.flatMap((p, i) => (p.since === EARLIER || (p.since === READ && (room -= p.words) >= 0) ? [i] : []));
      if (credited.length === reportedCount && !(force && credited.length)) return;   // left, it keeps the time at least
      var now = Date.now();
      if (!force && now - lastReportAt < PROGRESS_REPORT_MS) return;
      lastReportAt = now;
      reportedCount = credited.length;
      keptMs = Math.round(earlierMs + activeMs);
      _record('recordProgress', trackKeySnapshot, pieces.length, credited, pieces.map((p) => p.words), keptMs);
    };

    /** It counts from now on. @param {Piece} p @param {number} as READ or EARLIER */
    var credit = (p, as) => {
      p.since = as;
      creditedWords += p.words;
      if (as === EARLIER) earlier = true;
    };

    /** The time spent on the page, a page left open on a desk not for hours. */
    var spent = () => Math.min(earlierMs + activeMs, mostMs(totalWords));

    // What an earlier sitting read counts with this one, while the page has as many pieces as its record. (Until 2026-12-27 a
    // record counted whole blocks.) A chapter has, in most translations: begun in one and finished in another, it is read.
    var resumed = false;
    var resume = (/** @type {Block[]} */ cands) => {
      var rec = trackKeySnapshot && _record('getProgress', trackKeySnapshot);
      if (!rec) return;
      var units = rec.b === pieces.length ? pieces.map((p) => [p]) : rec.b === cands.length ? cands.map((b) => byKey.get(b.key) || []) : null;
      if (!units) return;
      resumed = true;
      // Until 25 December all that stood on the screen was kept, however short the look: a record without a time has none.
      if (rec.ms > keptMs) earlierMs = rec.ms;
      units.forEach((own, i) => { if (rec.c.includes(i)) own.forEach((p) => { if (p.since >= 0) credit(p, EARLIER); }); });
    };

    var lastCands = /** @type {Block[]} */ ([]);
    // What the kept blocks were found and measured on: a change of any of it finds or measures them again.
    var foundIn = /** @type {Element | null} */ (null);
    var foundInert = false;
    var measuredAt = '';
    var changed = false;
    var watch = new MutationObserver(() => { changed = true; });
    var find = (/** @type {Element} */ root) => {
      var inertNow = !!root.closest('[inert]');
      if (watch.takeRecords().length) changed = true;
      // A page with no keyed block (yet) is one segment of its own, and its text may still be coming: looked at every time.
      var keyed = lastCands.length > 0 && lastCands[0].el !== root;
      if (keyed && !changed && root === foundIn && inertNow === foundInert) return lastCands;
      if (root !== foundIn) {
        watch.disconnect();
        watch.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-hl-key', 'data-read-seg', 'inert'] });
      }
      foundIn = root; foundInert = inertNow; changed = false; measuredAt = '';
      return candidates(root);
    };

    // After an Undo the page marked itself read again a few seconds later, and of one he had read before nothing he read on was
    // kept. Are there words left to read, what he read counts on with them (a mark made by mistake); where there are none, he
    // goes through it anew.
    var unread = (/** @type {string} */ key) => {
      if (key !== (trackKeySnapshot || window.__readTrackerMeta?.key)) return;
      trackKeySnapshot = key;
      if (completedFired || creditedWords >= totalWords * COVERAGE_REQUIRED) {
        byKey.clear();
        lastCands = [];
        totalWords = creditedWords = activeMs = earlierMs = keptMs = 0;
        completedFired = earlier = false;
      }
      reportedCount = 0;
      begun = false;
      readBefore = undone = resumed = true;
    };
    onUnread = unread;

    var sweep = () => {
      // Self-arm: only reading views bind the completion bridge. On every
      // other screen this line is the entire cost of the tracker.
      if (!window.__onReadingComplete) return;
      if (document.visibilityState === 'hidden') { lastTick = null; return; }
      var root = scrollRef && scrollRef.current;
      if (!root) return;
      var meta = window.__readTrackerMeta;
      if (!trackKeySnapshot && meta?.key) { trackKeySnapshot = meta.key; readBefore = !!meta.read; }

      // Found again whenever the page's nodes changed: keys are stable across
      // re-renders, so a headings toggle or late corpus settle keeps credit and
      // extends the denominator instead of orphaning detached elements.
      var cands = find(root);
      var again = cands !== lastCands;
      lastCands = cands;
      if (cands.length === 0) { lastTick = null; return; }
      if (again) {
        pieces = cands.flatMap((cand) => {
          var own = byKey.get(cand.key);
          if (!own) {
            var w = countTextWords(cand.el.textContent);
            // A verse is one: the store keeps a chapter's record by their number, and that is the same in every translation.
            var n = cand.key.startsWith('bible:') ? 1 : Math.max(1, Math.round(w / PIECE_WORDS));
            own = Array.from({ length: n }, (_, k) => { var of = Math.floor(w * (k + 1) / n) - Math.floor(w * k / n); return { words: of, all: of, since: 0 }; });
            byKey.set(cand.key, own);
            totalWords += w;
          }
          return own;
        });
      }
      if (!resumed) resume(cands);

      // use-scroll-memory writes this container's scrollTop for up to 90 rAF
      // after mount (body.scroll-restoring). That transitional geometry is
      // navigation, not reading: bank neither coverage nor active time until
      // the restore has landed, plus one sweep for it to hold still.
      if (!restoreSettled) {
        if (document.body.classList.contains('scroll-restoring')) { lastTick = null; return; }
        restoreSettled = true;
        lastTick = null;
        return;
      }
      // After an Undo it counts once its end is off the screen: what he reads on is kept then, and read to its end it marks itself.
      if (undone && !begun) {
        if (atTextEnd(root, root.scrollTop)) { lastTick = null; return; }
        begun = true;
      }
      var now = performance.now();
      if (lastTick != null) activeMs += Math.min(now - lastTick, TICK_CAP_MS);
      lastTick = now;

      // The root rect once a sweep: rotation/resize/keyboard never leave a
      // stale threshold. The UNCREDITED blocks are measured in one batched
      // read-only pass, when they were found again or the page changed size.
      var rootRect = root.getBoundingClientRect();
      var rootH = rootRect.height;
      var at = root.scrollTop;
      var size = rootRect.width + ' ' + rootH + ' ' + root.scrollHeight;
      var measure = size !== measuredAt;
      measuredAt = size;
      for (var i = 0; i < cands.length; i++) {
        var own = byKey.get(cands[i].key) || [];
        if (own.every((p) => p.since < 0)) continue;
        var b = cands[i];
        var from = b.el === root ? 0 : at;   // the page as one segment stands still while its content scrolls
        if (measure) {
          // In a closed section of an Answers topic (hidden="until-found") it has a box as if it were open. It stands nowhere (NaN),
          // and is still to be read: it has a height.
          var r = b.el.closest('[hidden]') ? /** @type {any} */ ({ height: 1 }) : b.el.getBoundingClientRect();
          b.top = r.top - rootRect.top + from;
          b.bottom = r.bottom - rootRect.top + from;
          // Folded shut (a prophecy's card) its words are not there to be read.
          own.forEach((p) => {
            var there = p.since < 0 ? p.words : r.height || !rootH ? p.all : 0;
            totalWords += there - p.words;
            p.words = there;
          });
        }
        var h = (b.bottom - b.top) / own.length;
        own.forEach((p, k) => {
          if (p.since < 0) return;
          var top = b.top - from + k * h;
          var visibleH = Math.min(top + h, rootH) - Math.max(top, 0);
          if (!(visibleH > 0 && visibleH >= Math.min(h * RATIO_CREDIT, rootH * TALL_FILL_RATIO))) p.since = 0;   // left the viewport — the 800 ms clock resets
          else if (!p.since) p.since = now;
          else if (now - p.since >= SEGMENT_CREDIT_MS) credit(p, READ);
        });
      }

      var first = cands[0].top;
      if (!begun && (at < rootH / 8 || (below && at <= first))) begun = !atTextEnd(root, at);
      if (at > first) below = true;

      var coverage = creditedWords / totalWords;
      if (!completedFired && coverage >= COVERAGE_REQUIRED && earlierMs + activeMs >= leastMs(totalWords)) {
        completedFired = true;
        countedMs = spent();
        try { window.__onReadingComplete({ words: totalWords, activeMs: Math.round(countedMs), coverage }); }
        catch (e) { console.warn('read completion handler failed', e); }
        _record('clearProgress', trackKeySnapshot);   // with Mark as read off too, where only a plan hears of it
      }
      flushProgress(false);
    };

    var interval = setInterval(sweep, SWEEP_MS);
    // Backgrounding pauses the active clock; returning restarts it cleanly. A phone may never bring the page back: what was
    // read is kept.
    var onVis = () => { if (document.visibilityState === 'hidden') { lastTick = null; flushProgress(true); } };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      clearInterval(interval);
      watch.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      // Leaving mid-read: persist the frontier (what was actually read this
      // visit). (trackKeySnapshot, not the live meta — the view's own
      // cleanup may have nulled the global first.)
      flushProgress(true);
      if (onUnread === unread) onUnread = null;
      window.__readClaimed = null;   // the claim was this visit's
      // A COMPLETED read reports its true end-of-visit pace here — see the
      // header's pace-sampling note.
      if (completedFired) {
        _record('recordPaceSample', { key: trackKeySnapshot, words: earlier ? 0 : totalWords, activeMs: Math.round(activeMs), requiredMs: leastMs(totalWords), moreMs: spent() - countedMs });
      }
    };
    // placeKey identifies the VISIT: navigation to another chapter remounts
    // the tracking state even when the component instance is reused.
  }, [scrollRef, inert, placeKey]);
}
