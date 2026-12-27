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
        selector measureWordsPerLine trusts). A segment credits after
        ~800 ms of CONTINUOUS meaningful visibility, so a fast flick past
        a segment credits nothing. Content that fits the viewport starts
        at 100% coverage by itself — exactly right; time alone gates it.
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
   sessions that ended at the minimum (walk-away noise).

   FRONTIER REPORTING: while a read is in progress, credited segment
   indices (document order) flow throttled into
   ReadingStatsStore.recordProgress under window.__readTrackerMeta.key
   (set by useMarkAsRead; snapshotted locally so cleanup ordering can't
   lose the final flush), as many as the active time allows at the same
   600 wpm. That data feeds the reading record (and, later,
   the held per-letter skim indicator). It does NOT move the viewport:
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
// A segment is "meaningfully visible" when half of it is on screen, or —
// for blocks taller than the viewport — when it fills most of the viewport.
var RATIO_CREDIT = 0.5;
var TALL_FILL_RATIO = 0.6;

/**
 * @typedef {{ words: number, visibleSince: number | null, credited: boolean }} SegState
 */

/** A bare-global, typeof-guarded store call (cluster-B idiom). @param {'recordProgress' | 'recordPaceSample'} what @param {any[]} args */
function _report(what, ...args) {
  if (typeof ReadingStatsStore !== 'undefined' && ReadingStatsStore) {
    try { /** @type {any} */ (ReadingStatsStore)[what](...args); }
    catch (e) { console.warn('read-tracker ' + what + ' failed', e); }
  }
}

/** The visit that counts now, told that its page is not read after all. @type {((key: string) => void) | null} */
var onUnread = null;
/** Undo (useReadProgress): if it is the page on the screen, its counting begins anew. @param {string} key */
export function readUndone(key) { if (onUnread) onUnread(key); }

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

    /** @type {Map<string, SegState>} state per hl-key, stable across re-renders */
    var byKey = new Map();
    var totalWords = 0;       // sum over every key ever seen this visit
    var creditedWords = 0;
    var requiredMs = 0;
    var completedFired = false;
    var activeMs = 0;
    var lastTick = /** @type {number | null} */ (null);
    var lastReportAt = 0;
    var reportedCount = 0;
    var restoreSettled = false;
    // Opened with its end on the screen (Back to it, the app opened again on it) a page he had read is one he has come back to,
    // until he goes up to its first screen and begins it again.
    var begun = false;
    var trackKeySnapshot = /** @type {string | null} */ (null);
    var readBefore = false;   // when the visit began
    var undone = false;
    // After an Undo what this visit counted is void: with it the page marked itself read again a few seconds later. It counts
    // anew once its end is off the screen: what he reads on is kept then, and gone through again it marks itself.
    var unread = function(/** @type {string} */ key) {
      var meta = window.__readTrackerMeta;
      if (key !== (trackKeySnapshot || (meta && meta.key))) return;
      trackKeySnapshot = key;
      byKey.clear();
      totalWords = creditedWords = activeMs = reportedCount = 0;
      completedFired = begun = false;
      readBefore = undone = true;
      measuredAt = '';
    };
    onUnread = unread;

    // Current candidates in document order, excluding [inert] subtrees
    // (portaled peek clones must never contribute). Falls back to the
    // whole container as one segment for any future view shape, not for a
    // page whose blocks are inert as yet: one a link opened is, under its
    // first words (index.html), and with its text counted twice it could
    // never come to COVERAGE_REQUIRED.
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
    var candidates = function(root) {
      var nodes = root.querySelectorAll(SEG_SEL);
      /** @type {Block[]} */
      var out = [];
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].closest && nodes[i].closest('[inert]')) continue;
        // Annotation icons can repeat their owner's data-hl-key.
        // Only the outermost key-bearing node is reading content; nested
        // chrome would otherwise change block indices as marks come and go.
        var parent = nodes[i].parentElement && nodes[i].parentElement.closest(SEG_SEL);
        if (parent) continue;
        var hlKey = nodes[i].getAttribute('data-hl-key');
        // Read-only segments get a namespaced key so they can never collide
        // with an annotation key (which is what the frontier records under).
        out.push({ el: nodes[i], key: hlKey != null ? String(hlKey) : 'seg:' + String(nodes[i].getAttribute('data-read-seg')), top: 0, bottom: 0 });
      }
      if (nodes.length === 0 && countTextWords(root.textContent) > 0) {
        out.push({ el: root, key: '__root', top: 0, bottom: 0 });
      }
      return out;
    };

    var flushProgress = function(force, cands) {
      // Marked as read by hand, or heard to its end, on this visit (useReadProgress): the visit's frontier is not written
      // over that. It was, on the way out, and the contents page said "48% read" of a letter just marked as read.
      if (!trackKeySnapshot || completedFired || byKey.size === 0 || window.__readClaimed === trackKeySnapshot) return;
      // Nor for the lines that stand at the end of a page he only came back to: a few seconds more at the end of a letter just
      // read, and its contents page said "5% read".
      if (readBefore && !begun && !ReadingStatsStore.getProgress(trackKeySnapshot)) return;
      /** @type {number[]} */
      var credited = [];
      // No more words than the time on the page allows: a short letter stands whole on the screen, and a second's
      // look at it was kept as all of it read (Home then went on with the letter after it).
      var room = activeMs / MS_PER_WORD;
      for (var i = 0; i < cands.length; i++) {
        var s = byKey.get(cands[i].key);
        if (s && s.credited && (room -= s.words) >= 0) credited.push(i);
      }
      if (credited.length === 0 || credited.length === reportedCount) return;
      var now = Date.now();
      if (!force && now - lastReportAt < PROGRESS_REPORT_MS) return;
      lastReportAt = now;
      reportedCount = credited.length;
      var weights = cands.map(function(cand) {
        var state = byKey.get(cand.key);
        return state ? state.words : countTextWords(cand.el.textContent);
      });
      _report('recordProgress', trackKeySnapshot, cands.length, credited, weights);
    };

    var lastCands = /** @type {Block[]} */ ([]);
    // What the kept blocks were found and measured on: a change of any of it finds or measures them again.
    var foundIn = /** @type {Element | null} */ (null);
    var foundInert = false;
    var measuredAt = '';
    var changed = false;
    var watch = new MutationObserver(function() { changed = true; });
    var find = function(/** @type {Element} */ root) {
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

    var sweep = function() {
      // Self-arm: only reading views bind the completion bridge. On every
      // other screen this line is the entire cost of the tracker.
      if (!window.__onReadingComplete) return;
      if (document.visibilityState === 'hidden') { lastTick = null; return; }
      var root = scrollRef && scrollRef.current;
      if (!root) return;
      var meta = window.__readTrackerMeta;
      if (!trackKeySnapshot && meta && meta.key) { trackKeySnapshot = String(meta.key); readBefore = !!meta.read; }

      // Found again whenever the page's nodes changed: keys are stable across
      // re-renders, so a headings toggle or late corpus settle keeps credit and
      // extends the denominator instead of orphaning detached elements.
      var cands = find(root);
      lastCands = cands;
      if (cands.length === 0) { lastTick = null; return; }
      for (var c = 0; c < cands.length; c++) {
        if (!byKey.has(cands[c].key)) {
          var w = countTextWords(cands[c].el.textContent);
          byKey.set(cands[c].key, { words: w, visibleSince: null, credited: false });
          totalWords += w;
          requiredMs = Math.min(Math.max(totalWords * MS_PER_WORD, REQUIRED_FLOOR_MS), REQUIRED_CAP_MS);
        }
      }

      // use-scroll-memory writes this container's scrollTop for up to 90 rAF
      // after mount (body.scroll-restoring). That transitional geometry is
      // navigation, not reading: bank neither coverage nor active time until
      // the restore has landed, plus one sweep for it to hold still.
      if (!restoreSettled) {
        if (document.body && document.body.classList.contains('scroll-restoring')) { lastTick = null; return; }
        restoreSettled = true;
        lastTick = null;
        begun = !atTextEnd(root, root.scrollTop);
        return;
      }
      var now = performance.now();
      if (lastTick != null) activeMs += Math.min(now - lastTick, TICK_CAP_MS);
      lastTick = now;

      // The root rect once a sweep: rotation/resize/keyboard never leave a
      // stale threshold. The UNCREDITED blocks are measured in one batched
      // read-only pass, when they were found again or the page changed size.
      var rootRect = root.getBoundingClientRect();
      var rootH = rootRect.height || root.clientHeight || 0;
      var at = root.scrollTop;
      if (!begun && (undone || at < rootH) && !atTextEnd(root, at)) {
        begun = true;
        if (undone) { byKey.forEach(function(s) { s.credited = false; s.visibleSince = null; }); creditedWords = activeMs = reportedCount = 0; }
      }
      var size = rootRect.width + ' ' + rootH + ' ' + root.scrollHeight;
      var measure = size !== measuredAt;
      measuredAt = size;
      for (var i = 0; i < cands.length; i++) {
        var s = byKey.get(cands[i].key);
        if (!s || s.credited) continue;
        var b = cands[i];
        var from = b.el === root ? 0 : at;   // the page as one segment stands still while its content scrolls
        if (measure) {
          var r = b.el.getBoundingClientRect();
          b.top = r.top - rootRect.top + from;
          b.bottom = r.bottom - rootRect.top + from;
        }
        var visibleH = Math.min(b.bottom - from, rootRect.height) - Math.max(b.top - from, 0);
        var meaningful = visibleH > 0 && (
          visibleH >= (b.bottom - b.top) * RATIO_CREDIT ||
          (rootH > 0 && visibleH >= rootH * TALL_FILL_RATIO)
        );
        if (meaningful) {
          if (s.visibleSince == null) s.visibleSince = now;
          else if (now - s.visibleSince >= SEGMENT_CREDIT_MS) {
            s.credited = true;
            creditedWords += s.words;
          }
        } else {
          s.visibleSince = null;   // left the viewport — the 800 ms clock resets
        }
      }

      if (!completedFired && totalWords > 0 && (begun || !undone)) {
        var coverage = creditedWords / totalWords;
        if (coverage >= COVERAGE_REQUIRED && activeMs >= requiredMs) {
          completedFired = true;
          var fire = window.__onReadingComplete;
          try {
            if (fire) fire({ words: totalWords, activeMs: Math.round(activeMs), coverage: coverage });
          } catch (e) { console.warn('read completion handler failed', e); }
        }
      }
      flushProgress(false, cands);
    };

    var interval = setInterval(sweep, SWEEP_MS);
    // Backgrounding pauses the active clock; returning restarts it cleanly.
    var onVis = function() { if (document.visibilityState === 'hidden') lastTick = null; };
    document.addEventListener('visibilitychange', onVis);

    return function() {
      clearInterval(interval);
      if (onUnread === unread) onUnread = null;
      watch.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      // Leaving mid-read: persist the frontier (what was actually read this
      // visit). (trackKeySnapshot, not the live meta — the view's own
      // cleanup may have nulled the global first.)
      flushProgress(true, lastCands);
      window.__readClaimed = null;   // the claim was this visit's
      // A COMPLETED read reports its true end-of-visit pace here — see the
      // header's pace-sampling note.
      if (completedFired && totalWords > 0) {
        _report('recordPaceSample', { words: totalWords, activeMs: Math.round(activeMs), requiredMs: requiredMs });
      }
    };
    // placeKey identifies the VISIT: navigation to another chapter remounts
    // the tracking state even when the component instance is reused.
  }, [scrollRef, inert, placeKey]);
}
