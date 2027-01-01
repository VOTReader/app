/* useReadTracker: was this page really read? One for each screen, called by ScreenLayout. In bundle-b.

   READ when 90% of the words were seen AND the active time is enough:
   - Seen: every block to read has a [data-hl-key] or [data-read-seg]. It counts in pieces of about 40 words, as far as
   the reader got in it, each after some 800 ms of being seen without a break: a flick counts nothing. A page that fits
   the screen is all seen, and only time decides. What an earlier sitting read counts too, in whichever translation,
   with its time.
   - Active time: only while the page is visible, and each tick is capped.
   - Enough: words × 100 ms (600 words a minute), between 8 s and 300 s.

   A sweep every 500 ms holds the blocks against the screen, and no IntersectionObserver: that never credits a block
   taller than two screens, and loses elements that are drawn anew. Credit goes by the key, so it outlasts a new
   drawing. Blocks are looked up again only when the page's nodes changed, and measured again only then or when its size
   changed; where they stand is kept in the page's own coordinates.

   When it is read, window.__onReadingComplete({ words, activeMs, coverage }) once for each visit (placeKey).

   The pace is sampled at the END of the visit (ReadingStatsStore.recordPaceSample): at the moment of completion it
   would always be the limit. None from a visit that went on from an earlier one. What the page stayed open afterwards
   goes along (moreMs).

   On the way the pieces read go into ReadingStatsStore.recordProgress under window.__readTrackerMeta.key
   (useMarkAsRead), no more than the time allows: a later sitting begins with them. It never moves the page: that is
   use-scroll-memory's.

   A page that fits the screen and is left open counts as read: accepted (Corbin). */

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

/** @typedef {{ words: number, since: number }} Piece  since: when it came on the screen, 0 while it is not on it; then READ or EARLIER */

/** The visit that counts now, told that its page is not read after all. @type {((key: string) => void) | null} */
var onUnread = null;
/** Undo (useReadProgress): if it is the page on the screen, its counting begins anew. @param {string} key */
export function readUndone(key) { onUnread?.(key); }

/** Ask the reading record: a bare global, typeof-guarded (cluster-B idiom). @param {string} what @param {...any} args */
function _record(what, ...args) {
  return typeof ReadingStatsStore === 'undefined' ? null : /** @type {any} */ (ReadingStatsStore)[what]?.(...args);
}

/**
 * Works only while a reading view has set __onReadingComplete.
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
    // A page read before and opened below its top is come back to, until the reader goes up to its first line and
    // begins again.
    var begun = false;
    var below = false;
    var trackKeySnapshot = /** @type {string | null} */ (null);
    var readBefore = false;   // when the visit began
    var undone = false;

    // The blocks to read, in order, without what is [inert] (the page beside), the study notes opened at a verse
    // (word-count.js) and the foot of an Answers topic (its Trumpet Call, under the way on). Else the whole page as
    // one, but not while all of it is inert. data-read-seg is for text that is read but takes no marks: a letter's
    // intro, a section's heading; countItemWords counts it too.
    var SEG_SEL = '[data-hl-key],[data-read-seg]';
    /** @typedef {{ el: Element, key: string, top: number, bottom: number }} Block  top and bottom in the page's own coordinates */
    var candidates = (/** @type {Element} */ root) => {
      /** @type {Block[]} */
      var out = [];
      var nodes = /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(SEG_SEL));
      for (var el of nodes) {
        // A mark's icon can repeat its block's key: only the outermost counts, or the places would shift as marks come
        // and go.
        if (el.closest('[inert], .inline-notes, .ans-foot, .is-beside') || el.parentElement?.closest(SEG_SEL)) continue;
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
      // Marked as read by hand or heard to its end in this visit: what was read before must not be written over that.
      if (!trackKeySnapshot || completedFired || window.__readClaimed === trackKeySnapshot) return;
      // Nor for the lines on the screen of a page he only came back to: a few seconds more at the end of a letter just read, and
      // its contents page said "5% read".
      if (readBefore && !begun && !_record('getProgress', trackKeySnapshot)) return;
      // No more words than the time allows: a look at a short letter is not all of it read.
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

    // An earlier sitting's count, while the page still has as many pieces as its record.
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

    // After an Undo of the mark: what is left to read counts on with what was read; with nothing left it begins anew.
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

      // Again when the page's nodes changed; the keys keep their credit.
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
            own = Array.from({ length: n }, (_, k) => ({ words: Math.floor(w * (k + 1) / n) - Math.floor(w * k / n), since: 0 }));
            byKey.set(cand.key, own);
            totalWords += w;
          }
          return own;
        });
      }
      if (!resumed) resume(cands);

      // While use-scroll-memory puts the page in its place (body.scroll-restoring) nothing counts, and one sweep
      // longer.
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

      // Each sweep, for a turned phone or a keyboard changes it. The blocks still to read are measured in one go,
      // without a write between.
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
          // In a closed section of an Answers topic (hidden="until-found") it has a box as if it were open: it stands nowhere (NaN).
          var r = b.el.closest('[hidden]') ? /** @type {any} */ ({}) : b.el.getBoundingClientRect();
          b.top = r.top - rootRect.top + from;
          b.bottom = r.bottom - rootRect.top + from;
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
      // Left while reading: keep what was read. By trackKeySnapshot, for the view may have cleared the global already.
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
