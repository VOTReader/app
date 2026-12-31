/* ═══════════════════════════════════════════════════════════════════════
   useAutoScroll — hands-free reading transport
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-d.js (imported by
   AutoScrollControl, which the reader renders: ui/pager/ReaderPager.jsx).

   WHAT THIS IS: not an animation — a TRANSPORT. It owns the reading
   container's scrollTop over time, competes with the user for that same
   property, and must yield instantly and losslessly. Both ways an
   autoscroller feels bad (it fights the finger, or it moves in visible
   steps) are controller problems, not CSS problems.

   STRUCTURE mirrors usePagerGesture: a PURE controller factory
   (`createAutoScroll`) driven by injected I/O — element accessor, frame
   source, clock, metrics, navigation — so it unit-tests with a manual
   clock and no DOM. `useAutoScroll` is the thin React wrapper.

   ┌─ THE SCROLLTOP LEASE ─────────────────────────────────────────────┐
   │ FIVE writers touch this container's scrollTop:                    │
   │   1. the user's finger                                            │
   │   2. use-scroll-memory's startRestore (up to 90 rAF attempts,     │
   │      writing every frame, flagged by body.scroll-restoring), and  │
   │      its one write when the phone is turned (absorbed, below)     │
   │   3. the reader placing a page beside this one, before it can be  │
   │      seen, never the page being read (ui/pager/ReaderPager.jsx)   │
   │   4. this controller                                              │
   │   5. read-along's governed follow — the rAF glide that keeps      │
   │      the sentence being read in view (ReadAlongHighlight.jsx)     │
   │ At most ONE may write at a time. Every pause rule below is that   │
   │ one invariant applied to a different revoker — which is why the   │
   │ restore interlock, the pointer yield, and the external-nav stop   │
   │ are the same mechanism rather than three ad-hoc special cases.    │
   │ Not a writer but a stand-in for the browser's scroll anchoring:   │
   │ LongList.jsx, in a Safari without it, on a column at rest (no     │
   │ reading page has one).                                            │
   └───────────────────────────────────────────────────────────────────┘

   MOTION MODEL:
     - rAF + a FLOAT position accumulator, written straight to scrollTop.
       scrollTo({behavior:'smooth'}) is browser-owned and uninterruptible;
       scrollBy() on an interval quantizes to integers and visibly steps.
       The WebView floor is chrome108, where fractional scrollTop is
       native — no integer-batching fallback is needed or wanted.
     - READ-FIRST, then write. Reading scrollTop back AFTER writing it is
       a forced synchronous layout, 60×/second, on the same main thread
       that owns the scroll. We read at the top of the tick and compare
       against the value we last wrote: same information, no thrash.
     - dt is CLAMPED (MAX_DT). A GC pause or a backgrounded tab hands back
       a multi-second delta; without the clamp that teleports the reader
       half a chapter. A dropped frame must lose motion, never bank it.
     - Constant velocity while reading — easing the steady state reads as
       stuttering. Easing lives ONLY in the transitions (ramp in/out), and
       in the brake that glides the page to a stop exactly at the end of
       the body text.

   DRIFT ABSORB IS NOT A PAUSE SIGNAL. Chrome's scroll anchoring rewrites
   scrollTop whenever content above the viewport reflows — lazy images,
   content-visibility resolving real heights, note icons injecting inline.
   That is a legitimate external write to absorb, and emphatically NOT
   user intent. Conflating the two would fire spurious pauses on exactly
   the screens carrying the most annotations. So: POINTER EVENTS OWN
   PAUSE; scroll deltas own resync only.

   A TOUCH ON THE PAGE LEAVES THE RUN OWED. It goes on RESUME_IDLE_MS after the last of what the touch began: the lift, the
   glide of a flick (two would write at once), and the end of whatever it opened (a note, a verse's sheet, the words chosen
   and their toolbar), however long that took.
   A menu or a sheet opened from the bar or the player, and what comes over the page by itself, are waited for the same way.
   The pause button ends the run, and so do Find, which moves the page itself, another page, and leaving the app.

   END OF PAGE = THE `.reading-end` SENTINEL, not scrollHeight. That
   sentinel sits at the end of BODY TEXT — before the footnote list, the
   ornament divider and the chain-nav cards (LetterView.jsx) — and
   ScreenLayout's reading-progress effect already measures against it.
   Scrolling to scrollHeight would grind the reader through the entire
   footnote apparatus of a Format A letter before advancing. Motion stops
   with the sentinel at END_STOP_FRACTION down the viewport — people read
   around the MIDDLE of the screen, so the last lines must travel through
   the reading zone rather than halting at the bottom edge. Pressing play
   again scrolls on through the footnotes to true bottom (startMetrics).

   AUTO-ADVANCE turns the page as a swipe does (turnPage, utils/page-turn.js):
   the same slide, onto the same page, in the same order, a book or a volume
   further too (Corbin 2026-09-24). Only a plan's day ends it, as it ends
   listening: tomorrow is the reader's own turn. One controller serves the whole reader:
   the column it scrolls is whichever page is being read. After a turn it
   waits for the slide to come to rest (and out body.scroll-restoring, when the
   app itself puts a page at its place), then RESYNCS its accumulator from
   whatever scrollTop that page stands at.

   A page's TITLE passes in the time it takes to read, until the first line of
   text stands at mid-screen (speedHere): on its side, or with large text, a
   phone showed nothing but the title for up to half a minute.

   RUNAWAY GUARDS (a phone in a pocket must not read the whole Bible):
     - a page begun at its top is not over before the words on its first
       screen can have been read (firstScreen; 4 s at the least): a short
       poem has nowhere to scroll, and is read all the same.
     - after twenty pages in a row and half an hour without a touch it turns
       no more pages (ASLEEP_PAGES, ASLEEP_MS).
   ═══════════════════════════════════════════════════════════════════════ */

import { AudioPlayer } from '../utils/audio-player.js';
import { isSongKey } from '../utils/audio-track.js';
import { watchShareSheet } from '../utils/copy-share.js';
import { listensFrom } from '../utils/listen-from.js';
import { turnPage } from '../utils/page-turn.js';
import { hearAll } from '../utils/reader-hand.js';
import { pageCovered, pageLifted } from './use-note-place.js';

// A stall or background tab must lose motion, not bank it.
const MAX_DT = 50;
// Divergence between what we wrote and what we read back that counts as
// "somebody else moved this".
//
// MEASURED (Chromium, devicePixelRatio 1.25): scrollTop accepts fractional
// values but SNAPS them to device pixels — writing 1.3 reads back 1.6, i.e.
// multiples of 1/DPR. So every frame's read-back legitimately differs from
// what we wrote by up to 0.5/DPR px (worst case 0.5 at DPR 1). This
// threshold sits clear of that, so device-pixel snapping is never mistaken
// for an external write, while a real user scroll (orders of magnitude
// larger) still resyncs immediately.
//
// The same measurement is why there is no integer-batching fallback: our
// float accumulator keeps climbing even when a single frame's motion is
// below one device pixel, so slow speeds advance in small visual steps
// rather than stalling.
const DRIFT_PX = 1.5;
const RAMP_IN_MS = 350;
const RAMP_OUT_MS = 250;
// Stillness before a run that a touch paused goes on: after the finger's lift, and after what it opened has closed.
const RESUME_IDLE_MS = 1200;
// The least a page stands before an auto-advance, and the least its title takes to pass, in seconds.
const MIN_PAGE_S = 4;
// The words of a full line, for what no line of the page measures: its first screen, its title.
const WORDS_A_LINE = 14;
// Whoever has touched nothing for this many pages and this long has fallen asleep: the page being read is the last. Both: twenty
// entries are over in ten minutes, and one letter may take half an hour.
const ASLEEP_PAGES = 20, ASLEEP_MS = 30 * 60000;
// Metrics (line height + end target) are re-measured on this cadence rather
// than every frame — a 250 ms-stale line height is invisible, and it keeps
// the per-frame cost to one scrollTop read and one scrollTop write.
const METRICS_TTL_MS = 250;
// Bound on how long we wait for a post-advance scroll restore to settle.
const SETTLE_MAX_MS = 2000;

const MIN_LPM = 4;
const MAX_LPM = 40;
const DEFAULT_LPM = 16;

/** A stored setting as a number from `min` to `max`, or `none` where it is no number. */
function within(v, min, max, none) {
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : none;
}

/** Clamp a lines-per-minute speed into the supported range. */
export const clampLpm = (v) => within(v, MIN_LPM, MAX_LPM, DEFAULT_LPM);

/**
 * End-of-page dwell before an auto-advance, in ms, clamped to the range both
 * writers offer (0 = no pause, 15s = a long sit with the closing line):
 * the Settings slider and the pill's ± stepper. Legacy preset values
 * (1500/2500/4000/6000) all fall inside it.
 *
 * Lives here rather than with the provider that used to own it so the pill
 * can clamp its own stepper without importing its parent (a cycle).
 */
export const clampEndDwell = (v) => within(v, 0, 15000, 2500);

/**
 * Resolve the reading line height (px) for a scroll container.
 *
 * Speed is stored as lines/minute, never px/second: this app has a
 * continuous 80–300% text-size slider, and a px/s speed would silently
 * change reading pace by up to 3.75× when the reader resizes text. Deriving
 * px from a MEASURED line height keeps the stored speed scale-invariant.
 *
 * Probes `[data-hl-key]` — the annotation engine's marker, carried by body
 * text on all four reading screens (verses, letter paragraphs, poetry
 * lines, WTLB entries) — so this is screen-agnostic. The line height most of
 * the text in the first twenty has, not the first one's: a letter's header, or
 * the question over an answer, stands there in small lines of its own, and a
 * table may stand under one sentence. A verse's notes, opened under it, are not
 * counted.
 */
export function measureLineHeight(el) {
  if (!el || typeof el.querySelectorAll !== 'function') return null;
  /** @type {Map<number | null, number>} */ const letters = new Map([[null, 0]]);
  for (const node of [...el.querySelectorAll('[data-hl-key]:not(.inline-notes *)')].slice(0, 20)) {
    const lh = lineHeightOf(node);
    letters.set(lh, (letters.get(lh) || 0) + node.textContent.length);
  }
  return [...letters].reduce((most, next) => (next[1] > most[1] ? next : most))[0];
}

/** One node's rendered line height in px, or null. "normal" is no number: a poem's block has none of its own, its lines have. */
function lineHeightOf(node) {
  if (!node || typeof getComputedStyle !== 'function') return null;
  let cs;
  try { cs = getComputedStyle(node); } catch (_e) { return null; }
  if (!cs) return null;
  const lh = parseFloat(cs.lineHeight);
  if (Number.isFinite(lh) && lh > 0) return lh;
  if (node.firstElementChild) return lineHeightOf(node.firstElementChild);
  const fs = parseFloat(cs.fontSize);
  if (Number.isFinite(fs) && fs > 0) return fs * 1.5;
  return null;
}

/**
 * Where the last line of body text should come to rest, as a fraction of
 * viewport height from the top.
 *
 * People read around the MIDDLE of the screen, not the bottom edge. Landing
 * the sentinel at the very bottom (fraction 1.0) stops the page while the
 * final lines are still in the reader's periphery, so the last thing they
 * actually read never reaches a comfortable position. 2/3 puts the end of
 * the text at the top of the lower third — the highest resting place that
 * still counts as "down the page" — which means the final lines pass
 * through the middle of the screen like every other line did.
 *
 * The extra travel this asks for is one third of a viewport; on pages that
 * cannot give it, computeEndTarget clamps to the true scroll maximum, so
 * the page simply bottoms out instead.
 */
const END_STOP_FRACTION = 2 / 3;

/**
 * W45: a touchend/touchcancel ends the reader's touch only when no other finger
 * is still down (lifting one of two must not start the resume countdown).
 * @param {any} e
 * @returns {boolean}
 */
export function touchLiftEnds(e) {
  return !(e && e.touches && e.touches.length > 0);
}

/** The scrollTop of a page at its very bottom. */
const bottomOf = (el) => Math.max(0, (el.scrollHeight || 0) - (el.clientHeight || 0));

/**
 * scrollTop at which the `.reading-end` sentinel comes to rest at
 * END_STOP_FRACTION down the viewport — i.e. the last body-text line has
 * travelled through the reading zone rather than stopping at the bottom
 * edge. Clamped to the true scroll maximum (a page that cannot scroll that
 * far just bottoms out) and to 0. Falls back to the scroll maximum on
 * screens with no sentinel.
 */
export function computeEndTarget(el) {
  if (!el) return 0;
  const max = bottomOf(el);
  const sentinel = typeof el.querySelector === 'function' ? el.querySelector('.reading-end') : null;
  if (!sentinel || typeof sentinel.getBoundingClientRect !== 'function') return max;
  const contentTop = (sentinel.getBoundingClientRect().top - el.getBoundingClientRect().top) + el.scrollTop;
  const rest = contentTop - (el.clientHeight || 0) * END_STOP_FRACTION;
  return Math.max(0, Math.min(max, Math.round(rest)));
}

/** The words in a block of the page's text. */
export function wordsIn(node) {
  return node.textContent.trim().split(/\s+/).filter(Boolean).length;
}

/** The first block of a page's text. What stands above it is its title. */
const firstText = (el) => [...el.querySelectorAll('[data-hl-key]')].find((node) => node.getBoundingClientRect().height);

/** The scrollTop at which the first line of text stands at mid-screen, where people read. Below 0 where it opens higher up. */
function titleEnd(el) {
  const text = firstText(el);
  return text ? text.getBoundingClientRect().top - el.getBoundingClientRect().top + (el.scrollTop || 0) - el.clientHeight / 2 : 0;
}

/** The words of a page's title, without its buttons and the small copy of it that shows only once it has gone. */
function titleWords(el) {
  const range = document.createRange();
  range.setStart(el, 0);
  range.setEndBefore(firstText(el));
  const part = range.cloneContents();
  part.querySelectorAll('button,.mini-title').forEach((node) => node.remove());
  return wordsIn(part);
}

/**
 * How many full lines the words on the screen of a page at its top would fill once it has gone `past` px, at WORDS_A_LINE:
 * with the usual 16 lines a minute they take what reading takes, some 220 words a minute, and less or more with the speed he set.
 */
function firstScreen(el, past) {
  const foot = el.getBoundingClientRect().top + el.clientHeight + past;
  let words = 0;
  for (const node of el.querySelectorAll('[data-hl-key]')) {
    const box = node.getBoundingClientRect();
    if (box.height && box.top < foot) words += wordsIn(node);
  }
  return words / WORDS_A_LINE;
}

/**
 * Pure autoscroll controller. See the module header for the model.
 *
 * @param {{
 *   getScrollEl: () => any,
 *   requestFrame: (cb: (ts:number) => void) => any,
 *   cancelFrame: (token:any) => void,
 *   schedule: (fn: () => void, ms:number) => any,
 *   cancelScheduled: (token:any) => void,
 *   now: () => number,
 *   getSpeedLpm: () => number,
 *   autoNext: () => boolean,
 *   endDwellMs: () => number,
 *   canAdvance: () => boolean,
 *   advance: () => void,
 *   isRestoring: () => boolean,
 *   isModalOpen: () => boolean,
 *   isCovered: () => boolean,
 *   hasSelection: () => boolean,
 *   voice: () => any,
 *   lifted: () => number,
 *   reducedMotion: () => boolean,
 *   setKeepScreenOn: (on:boolean) => void,
 *   setRunningClass: (on:boolean) => void,
 *   onState: (snap:any) => void,
 *   trace: (msg:string) => void
 * }} io
 */
export function createAutoScroll(io) {
  /** @type {'idle'|'running'|'paused'|'enddwell'|'ended'|'advancing'} */
  let state = 'idle';
  let pauseReason = null;
  let destroyed = false;

  // Transport
  let pos = 0;            // float accumulator — the authoritative position
  let lastWritten = 0;    // what we last assigned to scrollTop
  let lastTs = null;
  let gain = 0;           // 0..1 ramp scalar
  let gainTarget = 0;
  let frameToken = null;

  // Metrics cache
  let lineHeight = 0;
  let endTarget = 0;
  let title = 0;          // where the title has passed (titleEnd)
  let titleLines = 0;     // the lines its words would fill
  let metricsAt = 0;
  // W45: this run began below the end of the text (the reader was in the
  // footnotes): it runs on to the real bottom instead of clamping back up.
  let pastEnd = false;

  // The run a touch left owed
  let down = '';          // what is on the page: a 'finger', or the 'mouse' with its button held
  let beside = false;     // since he pressed play nothing can have opened: a card beside the page was there already
  let heard = null;       // what the voice was reading already when the run gave way
  let liftedAt = 0;       // pageLifted() as the page last moved by itself

  // Advance bookkeeping
  // Of what stood on the screen as this page began, the lines he cannot have read yet (firstScreen); null before that.
  let unread = null;
  let touchedAt = 0, turned = 0;   // when he last gave a sign of life, and the pages turned since
  let advanceAt = 0;
  // When the current end-dwell began. The anchor a re-arm measures from, so
  // raising the dwell mid-countdown never double-counts the time already sat.
  let dwellStartedAt = 0;
  let dwellToken = null;
  let resumeToken = null;
  let settleToken = null;
  let rampToken = null;
  // A state committed once the ramp-out finishes, rather than instantly.
  let pendingState = null;

  const trace = (msg) => {
    try { if (io.trace) io.trace(msg); } catch (_e) { /* trace must never wedge */ }
  };

  function snapshot() {
    return {
      state,
      pauseReason,
      advanceAt: state === 'enddwell' ? advanceAt : 0,
      running: state === 'running' || state === 'advancing',
    };
  }
  function emit() {
    try { if (io.onState) io.onState(snapshot()); } catch (e) { trace('onState threw: ' + e); }
  }
  function setState(next, reason) {
    if (state === next && pauseReason === (reason || null)) return;
    state = next;
    pauseReason = reason || null;
    const active = next === 'running' || next === 'advancing';
    try { io.setRunningClass(active); } catch (_e) { /* cosmetic */ }
    try { io.setKeepScreenOn(active); } catch (_e) { /* best effort */ }
    emit();
  }

  /** Call off what `token` stands for, a timer or a frame. @returns {null} what the token is from then on */
  function cancel(token, frame = false) {
    try { if (token != null) { if (frame) io.cancelFrame(token); else io.cancelScheduled(token); } } catch (_e) { /* ignore */ }
    return null;
  }
  function clearTimers() {
    rampToken = cancel(rampToken);
    dwellToken = cancel(dwellToken);
    resumeToken = cancel(resumeToken);
    settleToken = cancel(settleToken, true);
  }
  function stopFrames() {
    frameToken = cancel(frameToken, true);
    lastTs = null;
  }
  /** Stand still at once, without a ramp. */
  function halt() {
    stopFrames();
    gain = 0; gainTarget = 0; pendingState = null;
  }

  function refreshMetrics(el, force) {
    const t = io.now();
    if (!force && metricsAt && (t - metricsAt) < METRICS_TTL_MS) return;
    metricsAt = t;
    const lh = measureLineHeight(el);
    if (lh) lineHeight = lh;
    endTarget = computeEndTarget(el);
    title = Math.min(titleEnd(el), endTarget);
    if (pastEnd) endTarget = Math.max(endTarget, bottomOf(el));
  }

  /** Metrics for a run starting at `pos` (W45: below the text's end = run to the bottom). `lift`: how much of that is not
   *  the reader's doing. `again`: he pressed play where the text ends. The footnotes are left to read, if it has any; where
   *  the page does not turn by itself it goes to the bottom in any case, or the button would do nothing. */
  function startMetrics(el, lift = 0, again = false) {
    pastEnd = false;
    refreshMetrics(el, true);
    if (unread == null) {
      titleLines = title > pos ? titleWords(el) / WORDS_A_LINE : 0;
      unread = Math.max(lpm() * MIN_PAGE_S / 60, pos > 1 ? 0 : titleLines + firstScreen(el, Math.max(0, title)));
    }
    if (pos - lift > endTarget + 1 || (again && pos > endTarget - 1 && !(io.autoNext() && io.canAdvance() && !el.querySelector('.footnote-list')))) {
      pastEnd = true;
      refreshMetrics(el, true);
    }
  }

  const lpm = () => clampLpm(io.getSpeedLpm());
  const pxPerSec = () => lpm() * (lineHeight || 24) / 60;

  /** The speed at `pos`. A title that keeps the text off the screen (a phone on its side, large text) passes in the time it
   *  takes to read, and eases into the pace he set; never slower than that. */
  function speedHere() {
    const pace = pxPerSec();
    if (pos >= title) return pace;
    return Math.max(pace, Math.min(title / Math.max(MIN_PAGE_S, titleLines * 60 / lpm()), pace + (title - pos) * 2));
  }

  /** Resync the accumulator + metrics to a freshly-owned container. */
  function resetForPage(el) {
    pos = el.scrollTop || 0;
    lastWritten = pos;
    lastTs = null;
    metricsAt = 0;
    unread = null;
    startMetrics(el);
  }

  function beginRunning(pressed = false) {
    const el = io.getScrollEl();
    if (!el) { setState('ended', 'no-container'); return; }
    clearTimers();
    pendingState = null;
    pos = el.scrollTop || 0;
    lastWritten = pos;
    lastTs = null;
    startMetrics(el, owed() ? io.lifted() - liftedAt : 0, pressed && (pos > 1 || state === 'ended'));
    // A note's card lifted the page over the end of the text: that is the end, not a wish to read the footnotes.
    if (pos > endTarget + 1) { reachedEnd(); return; }
    liftedAt = io.lifted();
    gainTarget = 1;
    if (io.reducedMotion()) gain = 1;
    setState('running');
    if (frameToken == null) frameToken = io.requestFrame(tick);
  }

  /**
   * Yield the lease.
   *
   * `instant` is the default for every involuntary revoker (finger down, a
   * modal opening, the tab hiding): the user is touching the screen and a
   * ramped stop reads as lag. Only a DELIBERATE stop — the control's own
   * pause button, or gliding into the end of the text — decelerates.
   */
  function pause(reason, ramp = false) {
    if (state !== 'running') {
      // Not moving, but a dwell countdown or a queued resume may still be
      // armed and would restart motion behind the pause. Kill both, and
      // record the intent so the reason is honest in the snapshot.
      clearTimers();
      stopFrames();
      setState('paused', reason);
      return;
    }
    resumeToken = cancel(resumeToken);
    if (!ramp || io.reducedMotion()) {
      halt();
      commitStop('paused', reason);
      return;
    }
    gainTarget = 0;
    pendingState = { target: 'paused', reason };
    // RAMP WATCHDOG. A ramped stop commits when the ramp reaches zero — which
    // requires frames. If they stop arriving mid-ramp (the tab hides, the
    // engine throttles rAF), the pending stop would never commit and we would
    // hold the wake lock + the capture-suppressing body class indefinitely.
    // Timers still fire when frames don't, so this is the honest backstop.
    cancel(rampToken);
    rampToken = io.schedule(() => {
      rampToken = null;
      if (destroyed || !pendingState) return;
      trace('ramp-out did not complete in time — forcing the stop');
      const p = pendingState;
      halt();
      commitStop(p.target, p.reason);
    }, RAMP_OUT_MS * 4);
  }

  function commitStop(target, reason) {
    pendingState = null;
    rampToken = cancel(rampToken);
    if (target === 'endreached') { reachedEnd(); return; }
    setState('paused', reason);
  }

  const owed = () => state === 'paused' && pauseReason === 'touch';

  /** Give way to the reader's hand: the run goes on by itself (resumeSoon). */
  function owe() {
    heard = io.voice();
    // Still gliding to the stop he asked for with the pause button: that stands.
    pause(state === 'running' && pendingState && pendingState.reason === 'user' ? 'user' : 'touch');
  }

  /** The hand is off the page, or something it opened has changed: go on once all is still. */
  function resumeSoon() {
    cancel(resumeToken);
    resumeToken = io.schedule(() => {
      resumeToken = null;
      if (destroyed || !owed()) return;
      // Moving the page under either is hostile. The run stays owed: look() asks again when they change.
      if ((beside ? io.isCovered() : io.isModalOpen()) || io.hasSelection()) return;
      // He chose the voice meanwhile. Its own follow gives way to a run, so the page would leave it behind.
      const now = io.voice();
      if (now && now !== heard) { setState('paused', 'voice'); return; }
      beginRunning();
    }, RESUME_IDLE_MS);
  }

  /**
   * (Re)compute the end dwell and arm the advance timer.
   *
   * Measured from `dwellStartedAt`, not from now, so a re-arm
   * lands on the same absolute deadline the reader's new setting describes.
   */
  function armDwell() {
    cancel(dwellToken);
    advanceAt = dwellStartedAt + Math.max(0, io.endDwellMs());
    dwellToken = io.schedule(doAdvance, Math.max(0, advanceAt - io.now()));
  }

  /** End of body text. Decide between chaining onward and stopping. */
  function reachedEnd() {
    stopFrames();
    if (!io.autoNext()) { setState('ended', 'end-of-page'); return; }
    if (!io.canAdvance()) { setState('ended', 'boundary'); return; }
    if (turned >= ASLEEP_PAGES && io.now() - touchedAt >= ASLEEP_MS) { setState('paused', 'asleep'); return; }
    dwellStartedAt = io.now();
    armDwell();
    setState('enddwell', 'end-of-page');
  }

  function doAdvance() {
    dwellToken = null;
    if (destroyed || state !== 'enddwell') return;
    // W45: never turn the page behind a sheet opened during the dwell, or under a
    // live selection: it waits for them as a touch does, and dwells again.
    if (io.isCovered() || io.hasSelection()) { owe(); return; }
    setState('advancing');
    try {
      io.advance();
    } catch (e) {
      trace('advance threw: ' + e);
      setState('ended', 'advance-failed');
      return;
    }
    turned += 1;
    waitForSettle();
  }

  /**
   * After navigating, the app's own scroll restore may own scrollTop for up
   * to ~1.5s (startRestore's 90-frame loop). Wait it out, then resync to
   * wherever it landed rather than assuming top.
   */
  function waitForSettle() {
    const deadline = io.now() + SETTLE_MAX_MS;
    const step = () => {
      settleToken = null;
      if (destroyed || state !== 'advancing') return;
      const el = io.getScrollEl();
      const timedOut = io.now() > deadline;
      if (el && (!io.isRestoring() || timedOut)) {
        if (timedOut) trace('post-advance restore did not settle within ' + SETTLE_MAX_MS + 'ms');
        resetForPage(el);
        beginRunning();
        return;
      }
      if (!el && timedOut) { setState('ended', 'no-container'); return; }
      settleToken = io.requestFrame(step);
    };
    settleToken = io.requestFrame(step);
  }

  function tick(ts) {
    frameToken = null;
    if (destroyed) return;
    const el = io.getScrollEl();
    if (!el) { stopFrames(); setState('ended', 'no-container'); return; }

    // A modal can open without any pointer landing on the reader (a deep
    // link, a bridge callback). Map.size — cheap enough per frame.
    if (io.isCovered()) { owe(); return; }

    const t = Number.isFinite(ts) ? ts : io.now();
    const dt = lastTs == null ? 0 : Math.min(Math.max(t - lastTs, 0), MAX_DT);
    lastTs = t;

    // LEASE INTERLOCK — startRestore owns scrollTop right now. Idle the
    // frame: do not write, do not accumulate, do not treat its writes as
    // user intent. Track its position so we resume from where it lands.
    if (io.isRestoring()) {
      pos = el.scrollTop || 0;
      lastWritten = pos;
      frameToken = io.requestFrame(tick);
      return;
    }

    // READ-FIRST drift absorb (never a pause — see the module header). Measured anew at once: the phone was turned, say, and
    // the page put back at its line in the longer layout. Past the end of the old one it is not at the end of this.
    const actual = el.scrollTop || 0;
    if (Math.abs(actual - lastWritten) > DRIFT_PX) { pos = actual; metricsAt = 0; }

    refreshMetrics(el, false);

    // Ramp toward the current target.
    if (io.reducedMotion()) {
      gain = gainTarget;
    } else if (gain !== gainTarget) {
      gain = gainTarget > gain ? Math.min(gainTarget, gain + dt / RAMP_IN_MS) : Math.max(gainTarget, gain - dt / RAMP_OUT_MS);
    }

    const speed = speedHere();
    const remaining = endTarget - pos;
    unread -= lpm() * dt / 60000;

    // BRAKE — begin decelerating just before the end so the page glides to
    // rest exactly at the last line of body text instead of stopping dead.
    // Not before the page can be read, where another follows by itself.
    if (gainTarget === 1 && !(io.autoNext() && unread > 0) && remaining <= (speed * (RAMP_OUT_MS / 1000) * 0.5)) {
      gainTarget = 0;
      pendingState = { target: 'endreached' };
    }

    pos += speed * gain * gain * (3 - 2 * gain) * (dt / 1000);   // smoothstep: eases the ramp, not the steady speed
    if (pos >= endTarget) pos = endTarget;
    if (pos < 0) pos = 0;

    el.scrollTop = pos;
    lastWritten = pos;

    // Ramp finished — commit whatever stop was queued.
    if (gainTarget === 0 && gain <= 0) {
      stopFrames();
      if (pendingState) { const p = pendingState; commitStop(p.target, p.reason); }
      else setState('paused', pauseReason || 'user');
      return;
    }
    frameToken = io.requestFrame(tick);
  }

  return {
    /** Begin (or resume) reading motion. */
    start() {
      if (destroyed) return;
      if (state === 'running') return;
      this.awake();
      beside = true;
      if (io.isCovered() || io.hasSelection()) {
        if (!owed()) liftedAt = io.lifted();
        owe();
        return;
      }
      beginRunning(true);
    },
    /** Deliberate stop — this one decelerates. */
    stop() {
      if (destroyed) return;
      clearTimers();
      pause('user', true);
    },
    /** Escape ends a run, also one that only waits. @returns {boolean} whether there was one: if not, the key is somebody else's */
    escape() {
      const on = owed() || state === 'enddwell' || state === 'advancing' || (state === 'running' && !(pendingState && pendingState.reason === 'user'));
      if (on) this.stop();
      return on;
    },
    /**
     * A finger landed on the reader. Yield instantly — latency here is felt
     * directly — and remember that a soft resume is owed.
     * @param {string} [what] what is down from now on; '' for a wheel or a key, gone as it came
     * @param {boolean} [opens] whether it may open something
     */
    pointerDown(what = 'finger', opens = true) {
      if (destroyed) return;
      this.awake();
      if (what) down = what;
      if (opens) beside = false;
      resumeToken = cancel(resumeToken);
      // Not only while moving, but when about to: a dwell countdown, or the post-advance
      // settle loop that ends in beginRunning(). Both are cancelled, so motion never
      // starts under the finger and the soft resume takes the run back up.
      if (state === 'running' || state === 'enddwell' || state === 'advancing') owe();
    },
    /** A touch anywhere, on the page or on the pill. */
    awake() { touchedAt = io.now(); turned = 0; },
    /** Finger lifted — resume after stillness. */
    pointerUp(what = down) {
      if (what === down) down = '';
      this.look();
    },
    /** Something opened or closed, or other words are chosen: a run that waits for them goes on once they are gone. */
    look() {
      if (destroyed || !(state === 'running' || owed())) return;
      if (io.hasSelection()) {
        // A finger that chose words belongs to the browser from then on, and Android may never tell its lift.
        if (down === 'finger') down = '';
        // Chosen without a touch on the page: with the keys, or from the card beside it.
        if (state === 'running') owe();
      }
      this.moved();
    },
    /** The page moves and the run does not: a flick still glides, or a key's own scroll. That is no stillness yet. */
    moved() {
      if (!down && owed()) resumeSoon();
    },
    /**
     * A navigation this controller did not initiate (a swipe, a tap, a deep
     * link). Always a hard stop: motion continuing onto a page the reader
     * chose themselves is disorienting. The same for Find ('modal').
     */
    externalNav(reason = 'nav') {
      if (destroyed) return;
      clearTimers();
      halt();
      unread = null;
      if (state !== 'idle') setState('paused', reason);
    },
    /** Tab hidden. Pause and STAY paused — never resume motion unwatched, nor what a touch left owed. */
    hidden() {
      if (destroyed) return;
      clearTimers();
      if (state === 'idle' || (state === 'paused' && pauseReason !== 'touch')) return;
      halt();
      setState('paused', 'hidden');
    },
    /**
     * The reader changed the dwell while the countdown is on screen (the
     * pill's ± stepper). `reachedEnd` baked the old value into a timer, so
     * without this the edit would silently apply only to the NEXT page.
     * A no-op unless a dwell is actually armed.
     */
    rearmDwell() {
      if (destroyed || state !== 'enddwell') return;
      armDwell();
      emit();
    },
    /** Live speed change — no restart, no discontinuity. */
    setSpeed() {
      if (destroyed) return;
      const el = io.getScrollEl();
      if (el) refreshMetrics(el, true);
      emit();
    },
    /** Remaining reading time at the current speed, for the control's readout. */
    getProgress() {
      const remaining = io.getScrollEl() ? Math.max(0, endTarget - pos, io.autoNext() ? unread * lineHeight : 0) : 0;
      return { remainingMs: Math.round(remaining / pxPerSec() * 1000) };
    },
    getState() { return snapshot(); },
    destroy() {
      destroyed = true;
      clearTimers();
      stopFrames();
      try { io.setRunningClass(false); } catch (_e) { /* ignore */ }
      try { io.setKeepScreenOn(false); } catch (_e) { /* ignore */ }
    },
    // TEST-ONLY introspection.
    _internals() { return { pos, gain, endTarget, lineHeight }; },
  };
}

/**
 * React wrapper. Owns the listeners and the browser-side I/O; the
 * controller owns every decision.
 *
 * @param {{current:any}} scrollRef  the `.screen-scroll` of the page being read, whichever that is now
 * @param {{current:any}} viewRef    the box the pages turn in: a touch anywhere in it takes over
 * @param {{
 *   enabled: boolean,
 *   speedLpm: number,
 *   autoNext: boolean,
 *   endDwellMs: number,
 *   placeKey: string,
 *   canTurn: boolean
 * }} opts
 */
export function useAutoScroll(scrollRef, viewRef, opts) {
  const optsRef = React.useRef(opts);
  optsRef.current = opts;
  const ctrlRef = React.useRef(null);
  const [snap, setSnap] = React.useState({ state: 'idle', pauseReason: null, advanceAt: 0, running: false });
  // Distinguishes our own auto-advance from a navigation the user drove.
  const selfNavRef = React.useRef(false);

  const enabled = !!opts.enabled;

  React.useEffect(() => {
    const el = viewRef.current;
    if (!el || !enabled) return undefined;

    // The phone's own share sheet lies over the page, and nothing in the app is open under it.
    let sharing = false;
    const anyOpen = () => {
      try { return sharing || (typeof modalRegistry !== 'undefined' && modalRegistry.isAnyOpen()); } catch (_e) { return false; }
    };
    const ctrl = createAutoScroll({
      getScrollEl: () => scrollRef.current,
      requestFrame: (cb) => requestAnimationFrame(cb),
      cancelFrame: (tok) => cancelAnimationFrame(tok),
      schedule: (fn, ms) => setTimeout(fn, ms),
      cancelScheduled: (tok) => clearTimeout(tok),
      now: () => Date.now(),
      getSpeedLpm: () => optsRef.current.speedLpm,
      autoNext: () => !!optsRef.current.autoNext,
      endDwellMs: () => optsRef.current.endDwellMs,
      canAdvance: () => !!optsRef.current.canTurn,
      advance: () => { selfNavRef.current = turnPage('next'); },
      // Somebody else is placing the page: a slide on its way, or the app's own scroll restore.
      isRestoring: () => document.body.classList.contains('scroll-restoring') || !!viewRef.current?.classList.contains('is-moving'),
      isModalOpen: anyOpen,
      // The card beside the page is open but covers nothing: pressing play runs with it standing there.
      isCovered: () => anyOpen() && (sharing || pageCovered()),
      hasSelection: () => {
        try { return !!String(window.getSelection() || ''); } catch (_e) { return false; }
      },
      // What is being read aloud, or null: the first of what is queued, which stays while one recording follows another, and
      // the place he last sent it to. A song moves no page.
      voice: () => {
        const { status, queue, qi } = AudioPlayer.getState();
        return (status === 'playing' || status === 'loading') && !isSongKey(queue[qi].key) ? listensFrom + queue[0].url : null;
      },
      lifted: pageLifted,
      reducedMotion: () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      setKeepScreenOn: (on) => {
        // audio2-1: the bridge's holder ORs this hold with the reader's setting, so neither can drop the other.
        if (typeof PlatformBridge !== 'undefined') PlatformBridge.holdScreenOn(on);
      },
      setRunningClass: (on) => { document.body.classList.toggle('autoscroll-running', on); },
      onState: (s) => setSnap(s),
      trace: (msg) => {
        console.warn('[autoscroll] ' + msg);
        if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.error?.('autoscroll', msg);
      },
    });
    ctrlRef.current = ctrl;

    // Only a tap or a click opens something, or Enter and Space. The rest moves the page or chooses words, and so does a
    // press on the column itself (its scrollbar, its margin).
    const opens = (/** @type {any} */ e) => e.target !== scrollRef.current && (e.key ? /^(Enter| )$/.test(e.key) : e.type === 'click');
    const onDown = (/** @type {any} */ e) => ctrl.pointerDown(e.type === 'mousedown' ? 'mouse' : 'finger', opens(e));
    const onUp = (/** @type {any} */ e) => { if (touchLiftEnds(e)) ctrl.pointerUp(); }; // W45: not while a finger is still down
    const onVis = () => { if (document.visibilityState === 'hidden') ctrl.hidden(); };
    // Capture phase, passive: the yield must not be starvable by the pager's
    // or the tap-suppressor's own handlers, and it never needs to cancel.
    /** @type {(() => void)[]} */ const offs = [];
    const hear = (/** @type {EventTarget} */ on, /** @type {string} */ types, /** @type {(e: any) => void} */ fn) => { offs.push(hearAll(on, types.split(' '), fn)); };
    hear(el, 'touchstart mousedown', onDown);
    // Chosen words dragged with the mouse end in no mouseup. On the window: the guard against double taps lets a press through
    // and stops its lift there, when the page has moved on under it (utils/tap-guard.js).
    hear(window, 'touchend touchcancel mouseup dragend', onUp);
    hear(el, 'contextmenu', () => ctrl.pointerUp('mouse'));         // on a Mac the browser's own menu takes the mouse's lift
    hear(document, 'visibilitychange', onVis);
    hear(el, 'scroll', () => ctrl.moved());
    // Wheel means the reader took over deliberately (desktop). So does a key; and a note opened with
    // the keyboard or by TalkBack makes no touch, only these.
    const hand = (/** @type {any} */ e) => { ctrl.pointerDown('', opens(e)); ctrl.look(); };
    hear(el, 'wheel click keydown', hand);
    // A key that scrolls, pressed with the focus on the pill, is heard by the focus it hands the page (use-desktop-keyboard.js).
    // A mouse hands it that too as it is pressed, and is down by then.
    hear(el, 'focusin', (e) => { if (e.target === scrollRef.current) hand(e); });

    // On its way down, before Escape means Back (use-android-back.js). What lies open, or full screen, closes first.
    const onEscape = (/** @type {KeyboardEvent} */ e) => {
      if (e.key === 'Escape' && !e.isComposing && !document.fullscreenElement && !anyOpen() && ctrl.escape()) e.preventDefault();
    };
    document.addEventListener('keydown', onEscape, true);
    offs.push(() => document.removeEventListener('keydown', onEscape, true));

    hear(document, 'pointerdown click keydown', () => { sharing = false; ctrl.awake(); });   // a press the page hears: nothing lies over it any more
    hear(document, 'selectionchange', () => ctrl.look());
    const unshare = watchShareSheet((up) => { sharing = up; ctrl.look(); });
    const sheets = typeof modalRegistry !== 'undefined' && typeof modalRegistry.subscribe === 'function' ? modalRegistry : null;
    const unwatch = sheets ? sheets.subscribe(() => {
      if (sheets.openIds().includes('find-in-unit')) ctrl.externalNav('modal'); else ctrl.look();
    }) : () => {};

    return () => {
      unwatch(); unshare(); offs.forEach((off) => off());
      ctrl.destroy();
      ctrlRef.current = null;
    };
  }, [scrollRef, viewRef, enabled]);

  // A navigation we did not initiate is a hard stop. Our own auto-advance
  // sets selfNavRef first, so it passes through without stopping itself.
  const placeKey = opts.placeKey;
  React.useEffect(() => {
    const ctrl = ctrlRef.current;
    if (!ctrl) return;
    if (selfNavRef.current) { selfNavRef.current = false; return; }
    ctrl.externalNav();
  }, [placeKey]);

  // Live speed edits reach the running controller without a restart.
  const speedLpm = opts.speedLpm;
  React.useEffect(() => {
    ctrlRef.current?.setSpeed();
  }, [speedLpm]);

  // …and a dwell edit reaches the countdown ALREADY on screen, so the pill's
  // stepper adjusts the pause the reader is watching, not the next one.
  const endDwellMs = opts.endDwellMs;
  React.useEffect(() => {
    ctrlRef.current?.rearmDwell();
  }, [endDwellMs]);

  const act = React.useMemo(() => ({
    start: () => ctrlRef.current?.start(),
    stop: () => ctrlRef.current?.stop(),
    getProgress: () => ctrlRef.current?.getProgress() || { remainingMs: 0 },
  }), []);
  return { ...snap, ...act };
}
