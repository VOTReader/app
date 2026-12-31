/* ═══════════════════════════════════════════════════════════════════════
   ReadAlongHighlight — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Karaoke-style read-along: while THIS letter's track is playing, the
   sentence currently being read gets a soft gold wash and the view
   follows it. Timing data comes from AUDIO_SYNC (generated offline by
   tools/batch-align.py), a global like AUDIO_MANIFEST that is
   its OWN lazy file, src/data/audio-sync.js, fetched through
   utils/sync-loaders.js the first time THIS letter's track is loaded with
   the wash on (see the loader effects in the component):

     AUDIO_SYNC["volKey:letterId"] = [[startSec, blockIndex, charStart,
                                       charEnd, partIndex], …] (by startSec)

   Char offsets live in the BLOCK's DOM textContent domain — the same
   domain the annotation engine measures — so painting works through the
   CSS Custom Highlight API (chrome 105+, floor is 108): a Range over the
   block's text nodes, registered as ::highlight(vot-reading). NO DOM
   mutation — annotations, selection, and the read detector are untouched.

   Renders nothing; it's an effect bundle. Mounted by LetterView and
   WtlbEntryView (live pane only — never in an inert swipe peek, which
   would fight over the ONE global ::highlight registration).

   NO LEAD-IN (Corbin 2026-10-05: "No longer highlight top portion, e.g.
   'Volume 3, Letter 24, & title.' During listening"). Before the first timed
   row the voice is on the heading; the page stays unwashed until row 0, the
   first body clause. The 2026-09-22 lead-in that washed the title is gone, and
   the header block is never painted (ReadAlongHighlight.lead-in.test.jsx).

   ┌─ THE SCROLLTOP LEASE — THIS IS THE FIFTH WRITER ──────────────────┐
   │ hooks/use-autoscroll.js's header enumerates the writers that may  │
   │ touch `.screen-scroll`'s scrollTop: the user's finger, scroll     │
   │ memory's startRestore (body.scroll-restoring), the pager's swipe  │
   │ settle, and the autoscroll transport (body.autoscroll-running).   │
   │ AT MOST ONE MAY WRITE AT A TIME. Follow-scroll is the fifth, so   │
   │ it obeys the same one invariant, three ways:                      │
   │                                                                   │
   │  1. STAND DOWN while another writer is flagged — body carrying    │
   │     `autoscroll-running` or `scroll-restoring` means the lease is │
   │     already held; we do not write, and an in-flight glide aborts. │
   │  2. USER INTENT REVOKES IT. A wheel / touchmove / pointerdown on  │
   │     the container means the reader took the wheel: follow-scroll  │
   │     suspends for USER_SCROLL_MS. Recorded as a REF timestamp, not │
   │     state — a yield must never re-render the reading screen.      │
   │  3. THE MOTION IS OURS, and interruptible. The original shipped   │
   │     `scrollBy({behavior:'smooth'})`, which use-autoscroll rejects │
   │     by name: browser-owned smooth scrolling is uninterruptible,   │
   │     so a reader grabbing the page mid-scroll fights it and the    │
   │     lease cannot be handed back. Instead: a SHORT rAF glide we    │
   │     own (GLIDE_MS), every frame a plain `scrollTop =` assignment  │
   │     — the same write use-autoscroll makes — that aborts on the    │
   │     first sign of any other writer. It reads scrollTop at the TOP │
   │     of the frame and compares against what it last WROTE (never a │
   │     read-back after a write: that forces synchronous layout), with │
   │     the same DRIFT_PX tolerance for device-pixel snapping.        │
   │     prefers-reduced-motion collapses the glide to one assignment. │
   │  (Chosen over a bare instant assignment: sentence-to-sentence     │
   │   corrections can be a third of a viewport, and a hard jump every │
   │   few seconds is worse to read against than owned motion. The     │
   │   doctrine's objection is to UNINTERRUPTIBLE motion, not motion.) │
   └───────────────────────────────────────────────────────────────────┘

   SETTINGS (hooks/use-settings.js, both default ON, surfaced in
   Settings → Reading): `readAlongHighlight` gates the paint (and with it
   everything else — no paint, no follow), `readAlongFollow` gates only
   the scroll. They arrive as props through sharedViewProps, the way every
   other settings-driven reading-view behaviour does.

   ┌─ THE CLOCK ───────────────────────────────────────────────────────┐
   │ The store's `time` only moves when the whole SECOND changes (the  │
   │ timeupdate re-render guard in audio-player.js), so sub-second      │
   │ alignment is invisible through it. The paint is therefore driven  │
   │ by a requestAnimationFrame loop reading                            │
   │ `AudioPlayer.getPreciseTime()` — the element's live currentTime.  │
   │ The loop touches REFS ONLY: no setState, so the reading screen    │
   │ never re-renders per frame, and rAF's own background-tab throttle │
   │ is the visibility gate (a hidden tab stops asking for frames).    │
   │ It paints ONLY when the fragment INDEX changes, so follow-scroll  │
   │ keeps exactly its old cadence — one retarget per sentence.        │
   │                                                                    │
   │ The player's whole-second tick stays wired as a SAFETY NET, doing │
   │ the same index check. The two drivers cannot double-paint: the    │
   │ `i !== lastFrag.current` guard makes whichever arrives second a   │
   │ no-op. In a browser the frame loop always wins (60 Hz vs 1 Hz);   │
   │ where frames never come — no rAF at all, or a harness that owns   │
   │ the frame source — the tick is what keeps the wash moving.        │
   └───────────────────────────────────────────────────────────────────┘

   EFFECT HYGIENE: the paint effects carry real dependency arrays and
   the per-part fragment filtering is memoized, so the querySelector +
   getBoundingClientRect + filter allocation run on a fragment CHANGE —
   not on every host render and not on every frame.
   ═══════════════════════════════════════════════════════════════════════ */

import { AudioPlayer } from '../../utils/audio-player.js';
import { STUDY_BIBLE_VOL, assetIdOf, bibleSyncGlobalFor, resolveBibleAudio } from '../../utils/audio-track.js';
import { loadAudioSync, audioSyncStore, loadBibleSync, bibleSyncStore, audioSyncSectionsStore } from '../../utils/sync-loaders.js';
import { prefersReducedMotion } from '../../utils/reduced-motion.js';
import { hearAll } from '../../utils/reader-hand.js';
import { showsFrom } from '../../utils/page-line.js';
import { showToast } from '../../utils/toast.js';
import { DOUBLE_TAP_MS, MAX_TAP_DISTANCE_PX, FULLSCREEN_GESTURE_EVENT } from '../../utils/fullscreen-gesture-event.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { canHighlight } from '../../utils/css-highlight.js';
import { keyedBlock } from '../../renderer/mark-keys.js';
import { verseAt } from '../sheets/verse-tap.js';
import { caretAt } from '../sheets/selection-drag.js';
import { listenInPlan } from '../../utils/plan-mode.js';
import { IconFrame } from './UiIcon.jsx';
import { numberIn } from '../../data/translations.js';

const HL_NAME = 'vot-reading';
/** How long a deliberate user scroll suspends follow-scroll. */
const USER_SCROLL_MS = 4000;
/** Length of the owned glide. Short enough to finish between sentences. */
const GLIDE_MS = 260;
/**
 * Divergence between what we wrote and what we read back that counts as
 * "somebody else moved this". Same value + same reason as use-autoscroll's:
 * scrollTop snaps writes to device pixels, so a legitimate read-back differs
 * by up to 0.5/DPR px; a real external write is orders of magnitude larger.
 */
const DRIFT_PX = 1.5;
/** The air between words too tall for their usual place and what stands over or under them. */
const EDGE_PX = 8;
/**
 * THE ONE PERCEPTUAL LEAD. The eye wants the wash a beat before the ear
 * confirms it. The alignment data ships TRUE onsets — no lead baked in — so
 * this constant is the single place a lead exists in the whole pipeline. The
 * karaoke QA pages (tools/hone-sample.mjs, tools/hone-bible-sample.mjs) mirror
 * this value so what an ear check hears is what the app will paint.
 */
const LEAD_S = 0.15;

/**
 * The per-ASSET timeline of an alternate rendition, when one has shipped.
 * Alternates are aligned individually (each reader's recording has its own
 * pacing), so they are keyed by asset id rather than by letter.
 *
 * @param {any} track
 * @returns {any[] | null}
 */
function _altRowsFor(track) {
  const g = /** @type {any} */ (globalThis);
  const id = assetIdOf(track && track.url);
  return (id && g.AUDIO_SYNC_ALT && g.AUDIO_SYNC_ALT[id]) || null;
}

/**
 * Verse rows for the Bible chapter now playing, in the same 5-tuple shape the
 * letters use so nothing downstream needs a second code path.
 *
 * The shipped data is deliberately minimal — `BIBLE_SYNC_<EDITION>[book][ch]`
 * is a positional array of integer CENTISECONDS, one slot per verse, `0`
 * meaning "not proven, do not paint". 31,102 verses cost ~184 KB that way, and
 * the file loads only when a Bible track is actually playing. EDITION here is
 * the `BIBLE_AUDIO_EDITIONS` registry id (bibleSyncGlobalFor names the global
 * from it) — never derived from `volKey` by string surgery, because the two
 * diverge for web-ebible ('bible-web').
 *
 * The unit is a WHOLE VERSE, which is what makes this translation-proof. The
 * default configuration is already cross-translation — bibleAudio defaults to
 * brm-kjv (KJV) while the reader's text defaults to NKJV — and at verse
 * granularity verse 5 is verse 5 in either. It also makes the restored-name
 * editions a non-problem: they shift text by +6 characters per restored Name,
 * which character offsets would have to chase and a whole-verse span ignores.
 *
 * So each row is `[seconds, verseNumber, -1, -1, 0]`: the -1 pair is the
 * existing whole-block sentinel, and the "block index" column carries the
 * verse NUMBER rather than a positional index — verse number is stable across
 * translations where an index is not (WEB has no Acts 8:37, so its verse 38
 * sits at index 37). Where two verses change places between the Bible read and
 * the one on the page, the number is the page's (numberIn). A verse the
 * rendered chapter lacks simply fails to resolve and paints nothing.
 *
 * @param {string} bookId
 * @param {number} chapter
 * @param {any} ed  the recording's edition (BIBLE_AUDIO_EDITIONS); its volKey is
 *   translated to its EDITION id by bibleSyncGlobalFor, never sliced by hand.
 * @param {string} [page]  the Bible on the page; left out, the recording's own
 * @returns {any[] | null}
 */
const _bibleRowCache = new Map();

function _bibleRowsFor(bookId, chapter, ed, page = ed.translation) {
  // The expanded rows are CACHED, and that is not an optimisation. `rows` is a
  // render-time value feeding the frags memo, which feeds the dependency array
  // of the rAF loop; handing back a freshly allocated array each render would
  // tear the frame loop down and rebuild it on every whole-second clock tick.
  // The underlying table never mutates once its file has loaded, so one
  // expansion per chapter is both correct and stable.
  const g = /** @type {any} */ (globalThis);
  // A volKey no edition claims is not our problem to guess about — it reads
  // as "no table", the same as one that just hasn't loaded yet.
  const table = g[bibleSyncGlobalFor(ed.volKey) || ''];
  const cacheKey = [ed.volKey, bookId, chapter, page].join(':');
  const hit = _bibleRowCache.get(cacheKey);
  // The cached rows are only valid for the TABLE they were expanded from.
  // Holding them by key alone would serve a previous table's timings after
  // the edition's file was replaced — and it silently did exactly that
  // between tests, which is the cheap version of the same bug.
  if (hit && hit.table === table) return hit.rows;
  const book = table && table[bookId];
  const cs = book && book[String(chapter)];
  if (!Array.isArray(cs) || !cs.length) return null;   // not loaded yet — do NOT cache the miss
  const rows = [];
  for (let i = 0; i < cs.length; i++) {
    if (cs[i] > 0) rows.push([cs[i] / 100, numberIn(bookId, chapter, i + 1, ed.translation, page), -1, -1, 0]);
  }
  const out = rows.length ? rows : null;
  _bibleRowCache.set(cacheKey, { table, rows: out });
  return out;
}

/**
 * Which PART of a multi-part letter this track is: the position of its asset
 * in AUDIO_MANIFEST[key]. The manifest array index IS the part index by
 * construction (tools/gen-audio-manifest.mjs emits a letter's parts in order),
 * and it is the very column the sync rows carry — tools/check-audio-sync.js
 * reads `f[4]` as an index into this same array. -1 when the asset is not in
 * this letter's manifest run: an alternate rendition, a Bible chapter, a
 * section compilation, or a manifest that has not landed yet.
 *
 * The QUEUE cannot answer this question. playCollection applies a
 * startPartIndex by SLICING (so queue[0] IS part 2) and _restoreFromSaved
 * rebuilds a queue of ONE, so a walk backwards over same-key items reports
 * part 0 for a recording that is nothing of the kind.
 *
 * @param {string} key
 * @param {any} track
 * @returns {number}
 */
function _partOf(key, track) {
  const g = /** @type {any} */ (globalThis);
  const assetId = assetIdOf(track && track.url);
  const parts = (g.AUDIO_MANIFEST && g.AUDIO_MANIFEST[key]) || null;
  if (!assetId || !Array.isArray(parts)) return -1;
  return parts.findIndex((p) => p && p[0] === assetId);
}

/**
 * The alignment rows that belong to the recording ACTUALLY PLAYING — not
 * merely to this letter. AUDIO_SYNC is keyed by "volKey:letterId", but a
 * letter can have several complete readings (AUDIO_ALTERNATES: different
 * reader, different pacing), and painting the primary reading's timeline over
 * an alternate is a confidently wrong highlight. So: an alternate's own
 * per-asset rows win; otherwise the letter's rows ship only when this asset IS
 * the primary rendition, which AUDIO_MANIFEST is the register of. An alternate
 * with no timeline of its own paints NOTHING — honest beats plausible.
 *
 * @param {string} key
 * @param {any} track
 * @param {number} [chapter] - the VIEWED chapter, for Bible surfaces only
 * @param {any} [paintEd] - the edition PLAYING, resolved from the recording's
 *   own asset name. Bible surfaces only; '' or null means paint nothing rather
 *   than fall back to the Settings edition.
 * @param {string} [page] - the Bible on the page, for its verse numbers
 * @returns {any[] | null}
 */
/**
 * A WTLB compilation's rows for the letter on screen: AUDIO_SYNC_SECTIONS[asset][key],
 * on the FILE's clock, only while the player says that letter is the one under the
 * clock (`sectionKey === key`). See audio-player.js sectionLetterKeyAt.
 * @param {string} key @param {any} track @param {string | null} sectionKey
 * @returns {any[] | null}
 */
function _sectionRowsFor(key, track, sectionKey) {
  if (!sectionKey || sectionKey !== key) return null;
  const g = /** @type {any} */ (globalThis);
  const table = g.AUDIO_SYNC_SECTIONS && g.AUDIO_SYNC_SECTIONS[assetIdOf(track && track.url)];
  return (table && table[key]) || null;
}

function _syncFor(key, track, chapter, paintEd, sectionKey, page) {
  const g = /** @type {any} */ (globalThis);
  // Bible first, and never through the letters' primary-asset check below —
  // that reads AUDIO_MANIFEST, while Bible recordings live in
  // BIBLE_AUDIO_MANIFEST, so every Bible track would fail it.
  if (chapter) {
    // A book queues its WHOLE remaining run, so the chapter on screen and the
    // chapter in the speakers drift apart as it plays. Painting this chapter's
    // verses to another chapter's clock is the most confident kind of wrong.
    if (AudioPlayer.bibleChapterOfTrack(track) !== chapter) return null;
    // The table belongs to the RECORDING, never to the Settings edition. A
    // recording whose name claims no edition we know paints nothing rather
    // than borrowing whatever the setting happens to say.
    if (!paintEd) return null;
    return _bibleRowsFor(key.slice(key.indexOf(':') + 1), chapter, paintEd, page);
  }
  const alt = _altRowsFor(track);
  if (alt) return alt;
  const section = _sectionRowsFor(key, track, sectionKey);
  if (section) return section;
  const rows = (g.AUDIO_SYNC && g.AUDIO_SYNC[key]) || null;
  if (!rows) return null;
  // The primary-rendition proof and the part index are the same manifest scan.
  return _partOf(key, track) >= 0 ? rows : null;
}

/**
 * The rows the wash would paint for a letter or a compilation track, cut to the part playing: the full player's
 * words (PlayerWords.jsx) are lit from these, so the player and the page cannot disagree.
 * `sectionKey` names the letter under a compilation's clock. Null for a Bible chapter (liveBibleFragments has its
 * rows), before the timings land, or for a rendition with no timeline of its own.
 * @param {any} track
 * @param {string | null} [sectionKey]
 * @returns {any[] | null}
 */
export function liveFragments(track, sectionKey) {
  if (!track) return null;
  const key = sectionKey || track.key;
  if (!key || AudioPlayer.bibleChapterOfTrack(track) > 0) return null;
  const rows = _syncFor(key, track, 0, '', sectionKey || undefined);
  if (!rows || !rows.length) return null;
  const perAsset = rows === _altRowsFor(track) || !!sectionKey;
  const want = perAsset ? 0 : _partOf(key, track);
  if (want < 0) return null;
  const only = rows.filter((f) => (f[4] || 0) === want);
  return only.length ? only : null;
}

/**
 * A Bible chapter track's rows for the full player's card (pl-l2b): its own chapter, in the edition the recording
 * IS (the asset name, as the wash reads it), one `[seconds, verseNumber, -1, -1, 0]` row per proven verse. Null
 * for any other track, a recording whose edition is unknown, or before that edition's timings load.
 * @param {any} track
 * @returns {any[] | null}
 */
export function liveBibleFragments(track) {
  const chapter = track && track.key ? AudioPlayer.bibleChapterOfTrack(track) : 0;
  if (!(chapter > 0)) return null;
  const ed = resolveBibleAudio({ track }).paint;
  if (!ed) return null;
  return _bibleRowsFor(track.key.slice(track.key.indexOf(':') + 1), chapter, ed);
}

/**
 * Binary search: index of the last fragment whose start ≤ t, or -1 when the
 * clock is still ahead of the first one. Pure — exported for the unit suite.
 *
 * @param {any[]} frags
 * @param {number} t
 * @returns {number}
 */
export function fragmentAt(frags, t) {
  let lo = 0, hi = frags.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (frags[mid][0] <= t) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  return ans;
}

/**
 * Build a Range over [cs, ce) in the element's textContent domain. Returns
 * null — never throws — when the offsets fall past the end of the element's
 * text (a stale alignment row against re-rendered prose), so the caller
 * simply paints nothing that tick. Pure; exported for the unit suite.
 *
 * @param {Element} el
 * @param {number} cs
 * @param {number} ce
 * @returns {Range | null}
 */
export function rangeIn(el, cs, ce) {
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let pos = 0;
  let startNode = null, startOff = 0, endNode = null, endOff = 0;
  let node;
  while ((node = walker.nextNode())) {
    const len = node.nodeValue.length;
    if (startNode === null && pos + len > cs) { startNode = node; startOff = cs - pos; }
    if (pos + len >= ce) { endNode = node; endOff = ce - pos; break; }
    pos += len;
  }
  if (!startNode || !endNode) return null;
  const r = doc.createRange();
  try { r.setStart(startNode, startOff); r.setEnd(endNode, endOff); } catch (_e) { return null; }
  return r;
}

/**
 * The inverse of `rangeIn`: a (text node, offset) pair back to the block's
 * textContent offset — the domain the timings address. Same TreeWalker, same
 * order, so tap-to-seek and paint can never disagree about where a character is.
 *
 * @param {any} el block element carrying data-hl-key
 * @param {any} node text node inside it
 * @param {number} nodeOffset
 * @returns {number} -1 when the node is not under this block
 */
export function offsetIn(el, node, nodeOffset) {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let pos = 0;
  let n;
  while ((n = walker.nextNode())) {
    if (n === node) return pos + nodeOffset;
    pos += n.nodeValue.length;
  }
  return -1;
}

/**
 * Which shipped fragment owns the text under this point — the tap target for
 * seek-to-here. Returns -1 when the point is not on timed text (an untimed
 * block, chrome, or a gap between fragments with nothing before it).
 *
 * @param {Array<any>} frags
 * @param {any} mainEl
 * @param {string} letterId
 * @param {(id: string, bi: number) => string} hlKeyFn
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
export function fragmentAtPoint(frags, mainEl, letterId, hlKeyFn, x, y, offsetMapFn) {
  const caret = caretAt(mainEl.ownerDocument, x, y);
  if (!caret || !caret.node) return -1;
  const host = caret.node.nodeType === 3 ? caret.node.parentElement : caret.node;
  const blockEl = host && host.closest ? host.closest('[data-hl-key]') : null;
  if (!blockEl || !mainEl.contains(blockEl)) return -1;
  const hlKey = blockEl.getAttribute('data-hl-key');
  const off = offsetIn(blockEl, caret.node, caret.offset);
  if (off < 0) return -1;
  let best = -1;
  for (let i = 0; i < frags.length; i++) {
    const [, bi, cs0, ce0] = frags[i];
    if (hlKeyFn(letterId, bi) !== hlKey) continue;
    // Format-B sentinel: the whole block is one fragment.
    if (ce0 === -1) return i;
    // The caret gives a DOM offset; a Format B row's offsets are corpus ones.
    // Project the row rather than trying to invert the caret — the projection
    // only goes one way, and a substituted run (a footnote number standing in
    // for a whole reference) has no single corpus offset to come back to.
    const map = offsetMapFn && offsetMapFn(bi);
    const cs = map ? map(cs0) : cs0;
    const ce = map ? map(ce0, true) : ce0;
    if (off >= cs && off < ce) return i;
    if (cs <= off) best = i;          // gap between clauses: the one just before
    else if (best < 0) best = i;      // tapped ahead of the block's first clause
  }
  return best;
}

/**
 * The LIVE reading container this body sits in. `closest`, not a document
 * query: an inert pager peek renders its own `.screen-scroll`, and a document
 * query could hand us that one.
 *
 * @param {{ current: any }} mainRef
 * @returns {any}
 */
function _scrollerOf(mainRef) {
  const el = mainRef && mainRef.current;
  return (el && typeof el.closest === 'function') ? el.closest('.screen-scroll') : null;
}

/** Another writer holds the container's scrollTop right now. */
function _leaseHeld() {
  if (typeof document === 'undefined' || !document.body) return false;
  const c = document.body.classList;
  return c.contains('autoscroll-running') || c.contains('scroll-restoring');
}

/**
 * A live text selection is the reader's hand on the words (highlighting,
 * copying, writing a note): the follow must not glide the page, and the
 * selection toolbar with it, out from under them once the 4 s grace of the
 * press that made it runs out (cp1 sweep, 2026-09-26). The auto-scroll
 * transport already pauses for a selection (use-autoscroll hasSelection).
 * The wash keeps painting; the follow resumes with the next sentence after
 * the selection is gone.
 *
 * @returns {boolean}
 */
function _readerSelecting() {
  try {
    const s = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
    return !!s && !s.isCollapsed && String(s).length > 0;
  } catch (_e) { return false; }
}

/**
 * Drop any glide we own. Called on user intent, on a retarget, and on unmount.
 *
 * @param {{ current: number | null }} glideRef
 * @returns {void}
 */
function _cancelGlide(glideRef) {
  if (glideRef.current != null) {
    try { cancelAnimationFrame(glideRef.current); } catch (_e) { /* frame source gone */ }
    glideRef.current = null;
  }
}

/**
 * Glide the container to `to` over GLIDE_MS, yielding the lease instantly if
 * anyone else touches scrollTop. See the lease block in the module header.
 *
 * @param {any} el
 * @param {number} to
 * @param {{ current: number | null }} glideRef
 * @returns {void}
 */
function _glideTo(el, to, glideRef) {
  _cancelGlide(glideRef);
  const from = el.scrollTop || 0;
  if (to === from) return;
  if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') { el.scrollTop = to; return; }
  let t0 = null;
  let wrote = from;
  const step = (ts) => {
    glideRef.current = null;
    // READ-FIRST: compare what the container reads NOW against what we last
    // wrote. Reading back after a write is a forced synchronous layout.
    if (_leaseHeld() || _readerSelecting() || Math.abs((el.scrollTop || 0) - wrote) > DRIFT_PX) return;
    const t = (typeof ts === 'number' && Number.isFinite(ts)) ? ts : Date.now();
    if (t0 === null) t0 = t;
    const p = Math.min(1, GLIDE_MS > 0 ? (t - t0) / GLIDE_MS : 1);
    const v = from + (to - from) * (p * (2 - p));   // ease-out; no easing on the value we land on
    el.scrollTop = v;
    wrote = v;
    if (p < 1) glideRef.current = requestAnimationFrame(step);
  };
  glideRef.current = requestAnimationFrame(step);
}

/**
 * Keep the spoken sentence inside the reading band — subject to the lease.
 *
 * @param {Range} range
 * @param {{ current: any }} mainRef
 * @param {{ current: number }} userScrollAt
 * @param {{ current: number | null }} glideRef
 * @returns {boolean} true when ANOTHER WRITER's lease (a scroll restore, the
 *   auto-scroll) made it stand down: the follow is then OWED, and the caller
 *   pays it when the lease ends rather than at the next sentence. A Bible verse
 *   can run 15 s, and opening a chapter mid-verse restores its old scroll under
 *   the first paint, which left the lit verse off screen for that whole verse
 *   (ed1, emulator 2026-10-05). The reader's own hand never makes it owed.
 */
function _follow(range, mainRef, userScrollAt, glideRef, hold) {
  if (_leaseHeld()) return true;
  if (_readerSelecting()) return false;
  const scroller = _scrollerOf(mainRef);
  if (!scroller) return false;
  const box = scroller.getBoundingClientRect();
  if (!box.height) return false;   // not laid out (hidden tab, jsdom) — nothing to aim at
  // BACK TO THE VOICE (player brief 3d, picture 17): a reader who scrolled the lit line off screen is reading
  // elsewhere on purpose. The page stays where they put it, with the pill, until they tap it or the voice
  // comes onto the screen they are looking at; then the follow goes on as before. Checked BEFORE the hand's window:
  // a tap on a clause in view (or Listen from here) brings the voice to the reader AND marks the hand, and the pill
  // pointed away from a lit line under their finger until the window ran out.
  if (hold && hold.held) {
    const side = _sideOf(range, scroller);
    // Moved a little while the title was read (no line lit yet), the first line further down: he has not gone past it.
    if (side < 0 || (side && (hold.range || hold.landed))) { _holdShow(hold, side); return false; }
    if (_atFound(hold)) { _holdHide(hold); return false; }
    _holdRelease(hold);
  }
  if (Date.now() - userScrollAt.current < USER_SCROLL_MS) return false;
  // The band is a share of the room the reader can SEE. Whatever sits over the bottom of the
  // scroller declares itself with scroll-padding-bottom (the tour's docked card, 2026-09-04: at
  // 1.8x on a 699 px phone the band's 60 % line sat under a card whose top was at 48 %, and the
  // lit sentence wrapped under it); the same property steers the engine's own scrollIntoView.
  const vis = box.height - _bottomPad(scroller);
  if (vis <= 0) return false;
  const rect = range.getBoundingClientRect();
  const bandTop = box.top + vis * 0.25;
  const bandBot = box.top + vis * 0.6;
  // In the band already: a glide still on its way to the sentence before would carry the page past this one.
  if (rect.top >= bandTop && rect.bottom <= bandBot) { _cancelGlide(glideRef); return false; }
  // No manual clamp: each frame is an absolute assignment the engine clamps,
  // and the glide interpolates between two values fixed at its start, so an
  // out-of-range target can never accumulate into drift.
  _glideTo(scroller, (scroller.scrollTop || 0) + (rect.top - _aimFor(scroller, box, vis, rect)), glideRef);
  return false;
}

/**
 * Where a range sits against the part of the scroller the reader can see: -1 above it, 1 below it, 0 on it (or
 * not measurable: a hidden tab, a range whose text is gone).
 * @param {any} range @param {any} scroller @returns {-1 | 0 | 1}
 */
function _sideOf(range, scroller) {
  if (!range || !scroller) return 0;
  const box = scroller.getBoundingClientRect();
  if (!box.height) return 0;
  const vis = box.height - _bottomPad(scroller);
  const rect = range.getBoundingClientRect();
  if (!rect || (!rect.height && !rect.width)) return 0;
  if (rect.bottom <= box.top) return -1;
  if (rect.top >= box.top + vis) return 1;
  return 0;
}

/**
 * One reading pane's hold on its follow: `held` while the reader's hand has the lit line off screen, `landed` where the
 * app brought him to words he asked for, `dir` the side the pill points to, `range` the line last lit (none before the
 * first), `set` the pill's own setter (only the pill re-renders, never the reading screen: header rule 2).
 * @typedef {{ held: boolean, landed: boolean, dir: number, range: any, set: ((d: number) => void) | null }} VoiceHold
 */
/** @param {VoiceHold} h @param {number} dir */
function _holdShow(h, dir) {
  h.held = true;
  if (h.dir !== dir) { h.dir = dir; if (h.set) h.set(dir); }
}
/** Paused: the pill goes, the hold stands (Play again keeps the page where the reader put it). @param {VoiceHold} h */
function _holdHide(h) {
  if (h.dir) { h.dir = 0; if (h.set) h.set(0); }
}
/** The page stands at words he looks for, Find in the page still open: they stay in sight, also with the voice near them. @param {VoiceHold} h */
const _atFound = (h) => h.landed && !!document.querySelector('.find-pill');
/** @param {VoiceHold} h */
function _holdRelease(h) {
  h.held = h.landed = false;
  _holdHide(h);
}
/** The recording is over with, and the line it last lit. @param {VoiceHold} h */
function _holdEnd(h) {
  _holdRelease(h);
  h.range = null;
}

/** The page he left while he read ahead of the voice, and its recording. @type {{ at: string, track: any } | null} */
let _leftAhead = null;
/** The player's "Open the chapter" asks for the voice, not for the place he had, also over that very page. */
export const toTheVoice = () => { _leftAhead = null; window.dispatchEvent(new Event('vot:to-voice')); };

/** @param {{ up: boolean }} props */
function ArrowGlyph({ up }) {
  return (
    <IconFrame w="1.8" round>
      {up ? <path d="M12 19V5M6 11l6-6 6 6" /> : <path d="M12 5v14M6 13l6 6 6-6" />}
    </IconFrame>
  );
}

/**
 * The "Back to the voice" pill (player brief 3d, picture 17): above the player, centred, while the reader has the
 * lit line scrolled off screen. It stands on the auto-scroll pill where there is one (audit-listen Z3).
 * @param {{ hold: { current: VoiceHold }, onBack: () => void }} props
 */
function VoicePill({ hold, onBack }) {
  const [dir, setDir] = React.useState(0);
  React.useEffect(() => {
    const h = hold.current;
    h.set = setDir;
    setDir(h.dir);
    return () => { if (h.set === setDir) h.set = null; };
  }, [hold]);
  if (!dir || typeof document === 'undefined' || !document.body) return null;
  const RD = /** @type {any} */ (globalThis).ReactDOM;
  const pill = (
    <button type="button" className="voice-pill" onClick={onBack} aria-label={'Back to the voice: the line being read is ' + (dir < 0 ? 'above' : 'below')}>
      <ArrowGlyph up={dir < 0} />
      <span>Back to the voice</span>
    </button>
  );
  return RD && typeof RD.createPortal === 'function' ? RD.createPortal(pill, document.body) : pill;
}

/**
 * The page beside is the one being read aloud: it stands where the follow would have it, so it is at the voice before a turn
 * brings it in. Left where the reader last had it, the page jumped to the voice in the middle of the slide (12-22). Its column
 * is nobody's to scroll but the reader's strip's (writer 3 of the lease block), and never while the pages move.
 *
 * @param {Element} el the block being spoken @param {Range} range
 * @returns {boolean} false: the pages are moving, ask again
 */
function _standAtVoice(el, range) {
  const sc = el.closest('.screen-scroll');
  if (!sc) return true;
  if (sc.closest('.pager-viewport.is-moving')) return false;
  if (typeof range.getBoundingClientRect !== 'function') return true;   // jsdom
  const box = sc.getBoundingClientRect(); const rect = range.getBoundingClientRect();
  const vis = box.height - _bottomPad(sc);
  if (vis <= 0 || !rect.height) return true;
  if (rect.top >= box.top + vis * 0.25 && rect.bottom <= box.top + vis * 0.6) return true;   // the follow's own band
  sc.scrollTop += rect.top - _aimFor(sc, box, vis, rect);
  return true;
}

/**
 * Where the top of the words being read goes: a third of the way down the room there is, or as much higher as they need to
 * be on the screen whole, above the player. At large text most verses are taller than what is left under a third, and their
 * end was read out behind the player while lines already read stood above them.
 * @param {any} scroller @param {{ top: number }} box @param {number} vis @param {{ height: number }} rect @returns {number}
 */
function _aimFor(scroller, box, vis, rect) {
  const third = box.top + vis * 0.35;
  const bar = document.querySelector('.audio-bar')?.getBoundingClientRect();
  const foot = Math.min(box.top + vis, bar && bar.height ? bar.top : Infinity) - EDGE_PX;
  return third + rect.height <= foot ? third : Math.max(showsFrom(scroller, box.top) + EDGE_PX, foot - rect.height);
}

/** The scroller's scroll-padding-bottom in px: the part of it something else is drawn over. */
function _bottomPad(scroller) {
  let p = NaN;
  try { p = parseFloat(getComputedStyle(scroller).scrollPaddingBottom); } catch (_e) { /* jsdom */ }
  if (!Number.isFinite(p)) p = parseFloat(scroller.style && scroller.style.scrollPaddingBottom);
  return Number.isFinite(p) && p > 0 ? p : 0;
}

/**
 * PAINT fragment `i` (and, if follow is on, bring it into the band). Imperative
 * and idempotent-by-index: the caller has already established that `i` differs
 * from what is on screen, and `lastFrag` is claimed here — including on the
 * paths that give up (missing block, unmappable offsets), so a row that cannot
 * be painted is not retried 60 times a second.
 *
 * Module-local rather than a hook body because TWO drivers call it: the frame
 * loop and the player's whole-second tick (see THE CLOCK in the header).
 *
 * @param {any[]} frags
 * @param {number} i
 * @param {{ current: any }} mainRef
 * @param {string} letterId
 * @param {(id: string, i: number) => string} hlKeyFn
 * @param {boolean} readAlongFollow
 * @param {{ current: number }} userScrollAt
 * @param {{ current: number | null }} glideRef
 * @param {{ current: number }} lastFrag
 * @returns {boolean} the follow is owed (see _follow)
 */
function _paintAt(frags, i, mainRef, letterId, hlKeyFn, readAlongFollow, userScrollAt, glideRef, lastFrag, offsetMapFn, hold) {
  lastFrag.current = i;
  const clear = () => { /** @type {any} */ (CSS).highlights.delete(HL_NAME); };
  if (i < 0) { clear(); if (hold) hold.range = null; return false; }
  const [, bi, cs0, ce0] = frags[i];
  // Format B stores CORPUS offsets, because its rendered text is not its
  // corpus text and the rendered one moves (footnote route, soft line breaks,
  // whether the lazy Bible corpus has landed). The projection crosses that
  // boundary here, once, at paint time. Format A and Bible pass no map.
  const map = offsetMapFn && offsetMapFn(bi);
  const cs = map ? map(cs0) : cs0;
  const ce = map ? map(ce0, true) : ce0;
  const blockEl = mainRef.current && keyedBlock(mainRef.current, hlKeyFn(letterId, bi));
  // EVERY give-up path clears. A row whose block is missing or whose offsets no
  // longer resolve must leave the reader with NO wash, not with the previous
  // clause still lit while the voice has moved on — a stale highlight reads as
  // a confident wrong answer, where nothing reads as honest silence. Only the
  // i < 0 case used to clear, so one unresolvable row froze the wash in place
  // until the next resolvable one.
  if (!blockEl) { clear(); return false; }
  let range;
  if (ce0 === -1) {
    // Legacy Format B sentinel — paint the whole paragraph block.
    range = blockEl.ownerDocument.createRange();
    try { range.selectNodeContents(blockEl); } catch (_e) { clear(); return false; }
  } else {
    range = rangeIn(blockEl, cs, ce);
  }
  if (!range) { clear(); return false; }
  const H = /** @type {any} */ (globalThis).Highlight;
  if (typeof H !== 'function') { clear(); return false; }
  /** @type {any} */ (CSS).highlights.set(HL_NAME, new H(range));
  const owing = readAlongFollow && _follow(range, mainRef, userScrollAt, glideRef, hold);
  if (hold) hold.range = range;
  return owing;
}

/**
 * LISTEN FROM HERE's landing (2026-09-22): in block `hlKey`, the last fragment
 * starting at or before `offset` in the RENDERED text (a Format B row's corpus
 * offset is projected through offsetMapFn first, the way the paint does), else
 * that block's first fragment. A block with no timed clause falls forward to the
 * first fragment of a later block in reading order. -1 when nothing is timed at
 * or after the block.
 *
 * @param {any[]} frags
 * @param {string} hlKey
 * @param {number | null} offset
 * @param {string} letterId
 * @param {(id: string, i: number) => string} hlKeyFn
 * @param {((bi: number) => ((off: number, isEnd?: boolean) => number) | null) | null} offsetMapFn
 * @param {HTMLElement | null} mainEl
 * @returns {number}
 */
function listenTargetAt(frags, hlKey, offset, letterId, hlKeyFn, offsetMapFn, mainEl) {
  let target = -1;
  for (let i = 0; i < frags.length; i++) {
    const bi = frags[i][1];
    if (hlKeyFn(letterId, bi) !== hlKey) continue;
    if (target < 0) target = i;
    const cs0 = frags[i][2];
    if (typeof cs0 !== 'number' || cs0 < 0 || typeof offset !== 'number') continue;
    const map = offsetMapFn && offsetMapFn(bi);
    if ((map ? map(cs0) : cs0) <= offset) target = i;
  }
  if (target >= 0 || !mainEl) return target;
  const blockEl = keyedBlock(mainEl, hlKey);
  if (!blockEl) return -1;
  for (let i = 0; i < frags.length; i++) {
    const el = keyedBlock(mainEl, hlKeyFn(letterId, frags[i][1]));
    if (el && (blockEl.compareDocumentPosition(el) & 4)) return i;   // 4 = DOCUMENT_POSITION_FOLLOWING
  }
  return -1;
}

/**
 * LISTEN FROM HERE in a multi-part letter (sweep W62): which part holds the place, and its clause there. While a
 * part plays, `frags` are that part's alone, so a place in another part found no clause (the bar just resumed) or
 * fell forward to the playing part's next block (the wrong part). Every part's rows are in hand (f[4]): the block's
 * own timed clause decides (a block running over a part boundary takes the latest clause at or before the offset);
 * an untimed block falls forward to the next timed block in the page, and parts run in page order, so the lowest
 * part with one holds the nearest. Null when nothing at or after the place is timed.
 *
 * @returns {{ part: number, i: number, frags: any[] } | null}
 */
function listenPartTarget(rows, hlKey, offset, letterId, hlKeyFn, offsetMapFn, mainEl) {
  /** @type {Map<number, any[]>} */
  const byPart = new Map();
  for (const f of rows) {
    const p = f[4] || 0;
    let list = byPart.get(p);
    if (!list) byPart.set(p, (list = []));
    list.push(f);
  }
  const parts = Array.from(byPart.keys()).sort((a, b) => a - b);
  let first = null;
  let best = null;
  let bestAt = -1;
  for (const p of parts) {
    const fr = /** @type {any[]} */ (byPart.get(p));
    const i = listenTargetAt(fr, hlKey, offset, letterId, hlKeyFn, offsetMapFn, null);
    if (i < 0) continue;
    const hit = { part: p, i, frags: fr };
    if (!first) first = hit;
    if (typeof offset !== 'number') continue;
    const cs0 = fr[i][2];
    const map = offsetMapFn && offsetMapFn(fr[i][1]);
    const at = typeof cs0 === 'number' && cs0 >= 0 ? (map ? map(cs0) : cs0) : -1;
    if (at >= 0 && at <= offset && at >= bestAt) { best = hit; bestAt = at; }
  }
  if (best || first) return best || first;
  if (!mainEl) return null;
  for (const p of parts) {
    const fr = /** @type {any[]} */ (byPart.get(p));
    const i = listenTargetAt(fr, hlKey, offset, letterId, hlKeyFn, offsetMapFn, mainEl);
    if (i >= 0) return { part: p, i, frags: fr };
  }
  return null;
}

const sayNotHere = () => showToast({ id: 'vot-listen-toast', className: 'vot-toast', text: 'Couldn’t start the recording here.' });
/** How long a Listen from here waits for the unit it started (and its timings) before it is dropped. */
const LISTEN_WAIT_MS = 20000;

/**
 * @param {object} props
 * @param {string} props.volKey
 * @param {string} props.letterId
 * @param {{ current: HTMLElement | null }} props.mainRef - the .letter-body ref
 * @param {(id: string, i: number) => string} props.hlKeyFn - letterHlKey / wtlbHlKey
 * @param {boolean} [props.readAlongOn] - settings.readAlongHighlight (paint)
 * @param {boolean} [props.readAlongFollow] - settings.readAlongFollow (scroll)
 * @param {number} [props.chapter] - Bible surfaces only: the chapter on screen.
 *   Its presence is what selects the verse-timing path; letters omit it.
 * @param {(blockIndex: number) => ((off: number, isEnd?: boolean) => number) | null} [props.offsetMapFn]
 *   Format B only: projects a corpus offset onto the rendered one.
 * @param {string | null} [props.seekTo] - the hl-key of a block the reader has just
 *   been LANDED on (a search hit, a reference, a Scripture Web card — the screens'
 *   anchor flash). While this unit is the loaded track the audio seeks into that
 *   block, once per landing; otherwise nothing moves.
 * @param {number | null} [props.seekOffset] - where in that block the landing text
 *   starts, in the rows' own offset domain (Format A: the block's text; Format B:
 *   corpus offsets, unprojected). The fragment holding it, or the last one before
 *   it, is the target; absent (a verse landing), the block's first fragment.
 * @param {string} [props.textKey] - names the text the host renders (the Bible
 *   chapter's translation). A change repaints the current fragment on the new
 *   text and follows it.
 * @param {(() => void) | null} [props.onListen] - the host's own Listen action
 *   (its hero pill's). Given, and with readAlongOn, this unit offers LISTEN FROM
 *   HERE through window.__votListenFrom; absent (no recording), or with the
 *   read-along off (no timings to find the place in), it offers nothing.
 * @param {(string | null)[] | null} [props.nearIds] - a letter's swipe neighbours (previous, next): while one of
 *   them plays, its clause is washed in its peek. Any other letter of the volume gets no frame loop here.
 */
export function ReadAlongHighlight({ volKey, letterId, mainRef, hlKeyFn, readAlongOn = true, readAlongFollow = true, chapter = 0, offsetMapFn = null, seekTo = null, seekOffset = null, onListen = null, textKey = '', nearIds = null }) {
  // Named, not discarded: the two lazy-timing effects below depend on it so a
  // failed fetch is re-asked on transport activity — see read-along-5.
  const playerVersion = useStoreVersion(AudioPlayer);
  const key = volKey + ':' + letterId;
  const st = AudioPlayer.getState();
  const track = st.queue[st.qi];
  // WHICH EDITION IS ACTUALLY PLAYING, read from the recording's own asset name
  // and never from `volKey` — which is the SETTINGS edition, handed down as
  // bibleAudioProp. The Listening Library and "Resume last" rebuild queues from
  // immutable URLs that know nothing about the setting, so the two diverge as
  // soon as a reader plays anything but the selected edition. Null when nothing
  // is playing, or when the name claims no edition we know (a legacy whole-book
  // id; a body that ships audio under none of our editions).
  const paintEd = chapter ? resolveBibleAudio({ track }).paint : null;
  const paintVolKey = paintEd ? paintEd.volKey : '';
  const page = textKey.split(':')[0];   // the Bible on the page
  // A Bible track's key carries its own edition, so `track.key === key` asked
  // "is this book playing IN THE SETTINGS EDITION" — and answered no for a
  // library recording of the same book from any other edition, killing the wash
  // outright on a chapter whose timings were already in memory. For a Bible
  // surface the question is the BOOK; the edition is answered by paintVolKey
  // above and by nothing else. Letters keep the exact key.
  // A WTLB compilation (key null) reads many letters from one file; the letter
  // under the clock is the player's answer, and this page is "loaded" while it
  // is that letter (2026-09-20). Null for keyed tracks and until the table lands
  // (the call kicks the lazy fetch; sectionsVersion below re-renders on arrival).
  const sectionKey = (!chapter && track && track.key == null) ? AudioPlayer.sectionLetterKeyAt(track, st.time) : null;
  const loaded = !!track && (chapter
    // The Study Bible's page and the Bible's Matthew read different texts: each lights up for its own recordings alone.
    ? (!!paintVolKey && track.key === paintVolKey + ':' + letterId && (paintVolKey === STUDY_BIBLE_VOL) === (volKey === STUDY_BIBLE_VOL))
    : (track.key === key || (!!sectionKey && sectionKey === key)));
  const active = loaded && (st.status === 'playing' || st.status === 'loading');
  const time = st.time;
  const lastFrag = React.useRef(-1);
  const userScrollAt = React.useRef(0);
  const hold = React.useRef(/** @type {VoiceHold} */ ({ held: false, landed: false, dir: 0, range: null, set: null }));
  const owed = React.useRef(false);
  // NEW WORDS UNDER THE SAME CLOCK. When the host swaps the text in place (a
  // Bible chapter moving to its recording's translation once that edition's
  // file lands), the painted Range points into text nodes React has replaced:
  // the wash collapses and the page reflows away from it until the next
  // sentence. Forgetting the painted fragment makes the next frame (or the
  // safety net below, which lists textKey) paint and follow it on the new text.
  React.useEffect(() => { lastFrag.current = -1; }, [textKey]);
  const glide = React.useRef(/** @type {number | null} */ (null));

  // Multi-part letters: the part now playing, derived from the ASSET the
  // manifest registers — not from where the track sits in the queue. Two
  // shipping paths hand this component a queue whose element 0 IS the second
  // part (playCollection's startPartIndex slices; a restored bar rebuilds a
  // queue of one), and the old backwards walk answered 0 for both, painting
  // part 1's timeline over part 2's audio. The walk survives only as the
  // fallback for a track the manifest does not know — an alternate rendition,
  // a Bible chapter, a section compilation — all of which take the perAsset
  // route below and want 0 anyway. O(parts) either way.
  let part = _partOf(key, track);
  if (part < 0) {
    part = 0;
    for (let j = st.qi - 1; j >= 0 && st.queue[j] && st.queue[j].key === key; j--) part++;
  }

  // Two reads off the frozen lazy corpus — cheap, and `rows` keeps a stable
  // identity, so the filter below re-allocates only when the letter, the part,
  // or playing-ness changes (or once, when the lazy corpus finally lands).
  // LOADED, not `active`: the rows are also what tap-to-seek hit-tests against,
  // and repositioning by tapping a clause is most useful while PAUSED. A
  // consequence by design — the wash now stays put when you pause instead of
  // vanishing, which is also the feedback a tap needs. The rAF driver below
  // still runs only while `active`, so a paused reader costs no frames.
  // The verse timings are their own lazy file, fetched the first time a Bible
  // recording is actually playing with read-along on. A reader who never
  // presses Listen, or who has the wash switched off, never downloads it.
  //
  // Both files land as globals that _syncFor reads at render, so their ARRIVAL
  // has to be a render input (the c36 lesson): one number folded from both
  // stores, carried into the frags memo deps below. Subscribed HERE, above the
  // two loader effects, because those effects depend on it — see read-along-5.
  const bibleVersion = useStoreVersion(bibleSyncStore);
  const letterVersion = useStoreVersion(audioSyncStore);
  const sectionsVersion = useStoreVersion(audioSyncSectionsStore);
  const corpusVersion = bibleVersion + letterVersion + sectionsVersion;

  const needBibleSync = !!chapter && loaded && readAlongOn;
  React.useEffect(() => {
    // The PLAYING edition's timings file, the same value _syncFor reads below.
    // Fetching the setting's would download a table nothing paints from and
    // leave the wash dead until the reader changed Settings to match.
    if (needBibleSync) loadBibleSync(paintVolKey);
    // read-along-5: `chapter` and `playerVersion` are in the deps so a FAILED
    // load is asked again. The deps used to be [needBibleSync, volKey], and
    // NONE of the inputs a reader produces while staying on the book changes
    // either — so one flaky first byte, one corpus bump that evicted the cache
    // entry, or one Pages hiccup left the wash silently dead for the whole
    // book, with no affordance anywhere to retry it.
    //
    // DELIBERATELY NOT THE LOADER'S OWN VERSION. That was my first fix and it
    // LOOPS: load() clears a prior error and bumps before it re-fetches, so an
    // error-version dep re-enters itself — measured at 53 calls where 1 was
    // expected, in a harness that would have shipped it as "the retry works".
    // The retry inputs have to come from the READER, not from the retry.
    //
    // `playerVersion` is the transport: pause, resume, seek, track change. That
    // is the natural cadence for a second attempt — the reader is still here
    // and still listening — and it cannot feed itself, because loading timings
    // does not touch AudioPlayer.
    //
    // AND ASKING AGAIN REALLY RE-FETCHES — checked by reading the loader, not
    // assumed, because a retry that re-awaits a memoized rejection passes its
    // own test and does nothing in the app (scripture-web-5). `script.onerror`
    // RESETS `corpus._promise`, and `load()` clears a prior error before
    // building a new promise, so the early return at `if (corpus._promise)`
    // cannot hand back the settled failure.
    //
    // Re-asking after a SUCCESS is free: `_promise` is still set, so load()
    // returns it without touching the network.
  }, [needBibleSync, paintVolKey, chapter, playerVersion]);
  // The letter timings are their own lazy file too (c41): asked for the moment
  // THIS letter's track is loaded with the wash on, and not otherwise — a
  // reader who never presses Listen, or keeps the wash off, never downloads
  // ~150 KB of timings. `loaded`, not `active`, so a paused letter still gets
  // its rows for tap-to-seek.
  const needLetterSync = !chapter && loaded && readAlongOn;
  React.useEffect(() => {
    if (needLetterSync) loadAudioSync();
    // Same fix as the Bible effect above, and for the same reason — the
    // finding named the Bible path, but this one had the identical dead-end:
    // deps of [needLetterSync] alone, so a failed fetch was never asked for
    // again while the reader stayed in the letter. `key` covers moving between
    // letters; `playerVersion` covers transport activity within one. Not the
    // loader's version, for the loop reason above.
  }, [needLetterSync, key, playerVersion]);

  // TABS4: the wash on a swipe neighbour. While the recording plays the chapter next to this one (the reader swiped
  // off it), its verse is washed on that chapter too, which stands beside this one, so the page that slides in under the
  // thumb already has the wash, and stands at the voice (_standAtVoice). No glide, no hold, no pill.
  const nearCh = chapter && loaded && readAlongOn && track && track.key ? AudioPlayer.bibleChapterOfTrack(track) : 0;
  const nearRows = nearCh && nearCh !== chapter && Math.abs(nearCh - chapter) === 1 ? _bibleRowsFor(letterId, nearCh, paintEd, page) : null;
  const nearAt = nearRows ? fragmentAt(nearRows, st.time) : -1;
  React.useEffect(() => {
    if (!nearRows || nearAt < 0 || typeof document === 'undefined') return undefined;
    const H = /** @type {any} */ (globalThis).Highlight;
    const reg = typeof CSS !== 'undefined' ? /** @type {any} */ (CSS).highlights : null;
    const el = document.querySelector('.pager-page:not(.is-active) [data-hl-key="bible:' + hlKeyFn(letterId, 1).split(':')[1] + ':' + nearCh + ':' + nearRows[nearAt][1] + '"]');
    if (!el || typeof H !== 'function' || !reg) return undefined;
    const r = document.createRange();
    try { r.selectNodeContents(el); } catch (_e) { return undefined; }
    reg.set(HL_NAME, new H(r));
    if (!readAlongFollow || _standAtVoice(el, r)) return undefined;
    const t = setTimeout(() => _standAtVoice(el, r), 600);   // once the slide is over (paused, no tick comes to ask again)
    return () => clearTimeout(t);
  }, [nearRows, nearAt, nearCh, letterId, hlKeyFn, st.time, readAlongFollow]);
  // TABS5: the same for a letter. While the letter next to this one plays (same collection; a page with no offset map,
  // so its clause offsets are the row's own), its clause is washed on that letter's page too, from the frame clock the live
  // pane paints by. Only the letters beside this one (`nearIds`) have a page to wash: any other letter of the volume ran
  // this frame loop, and a document query in it, for as long as it played.
  const nearTrackId = !chapter && !offsetMapFn && readAlongOn && track && typeof track.key === 'string'
    && track.key !== key && track.key.indexOf(volKey + ':') === 0 ? track.key.slice(volKey.length + 1) : '';
  const nearLetterId = nearTrackId && Array.isArray(nearIds) && nearIds.indexOf(nearTrackId) >= 0 ? nearTrackId : '';
  const nearLetterFrags = React.useMemo(() => {
    if (!nearLetterId) return null;
    const all = _syncFor(track.key, track, 0, '', null);
    if (!all || !all.length) return null;
    const want = all === _altRowsFor(track) ? 0 : Math.max(0, _partOf(track.key, track));
    const only = all.filter((f) => (f[4] || 0) === want);
    return only.length ? only : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearLetterId, track, corpusVersion]);
  const nearLetterPlaying = !!nearLetterFrags && (st.status === 'playing' || st.status === 'loading');
  React.useEffect(() => {
    const reg = typeof CSS !== 'undefined' ? /** @type {any} */ (CSS).highlights : null;
    const H = /** @type {any} */ (globalThis).Highlight;
    if (!nearLetterFrags || !reg || typeof H !== 'function' || typeof document === 'undefined') return undefined;
    let last = -1; let lastEl = /** @type {Element | null} */ (null); let owes = /** @type {Range | null} */ (null);
    let id = /** @type {number | null} */ (null); let stopped = false;
    const paint = () => {
      const i = fragmentAt(nearLetterFrags, AudioPlayer.getPreciseTime() + LEAD_S);
      if (i < 0) return;
      const f = nearLetterFrags[i];
      const el = document.querySelector('.pager-page:not(.is-active) [data-hl-key="' + hlKeyFn(nearLetterId, f[1]) + '"]');
      if (!el) return;   // its page is not mounted yet: the next frame asks again
      if (i === last && el === lastEl) { if (owes && _standAtVoice(el, owes)) owes = null; return; }
      let r = /** @type {Range | null} */ (null);
      if (f[3] === -1) { r = document.createRange(); try { r.selectNodeContents(el); } catch (_e) { return; } } else r = rangeIn(el, f[2], f[3]);
      if (!r) return;
      last = i; lastEl = el;
      reg.set(HL_NAME, new H(r));
      owes = readAlongFollow && !_standAtVoice(el, r) ? r : null;
    };
    const tick = () => { id = null; paint(); if (!stopped && (nearLetterPlaying || owes) && typeof requestAnimationFrame === 'function') id = requestAnimationFrame(tick); };
    tick();
    return () => {
      stopped = true;
      if (id != null) { try { cancelAnimationFrame(id); } catch (_e) { /* frame source gone */ } }
    };
  }, [nearLetterFrags, nearLetterPlaying, nearLetterId, hlKeyFn, st.time, readAlongFollow]);
  const rows = (loaded && readAlongOn) ? _syncFor(key, track, chapter, paintEd, sectionKey, page) : null;
  // An alternate rendition's rows are keyed by ASSET, so they describe exactly
  // one recording and are always part 0 — the queue-position part index means
  // nothing to them. Bible rows are per CHAPTER and likewise always part 0, and
  // so are a compilation's (one file, one clock).
  const perAsset = !!rows && (!!chapter || rows === _altRowsFor(track) || (!!sectionKey && sectionKey === key));
  const frags = React.useMemo(() => {
    if (!rows || !rows.length) return null;
    const want = perAsset ? 0 : part;
    const only = rows.filter((f) => (f[4] || 0) === want);
    return only.length ? only : null;
    // corpusVersion: _syncFor reads a global the lazy loader installs later, so
    // the arrival of that file has to be a render input or the first chapter a
    // reader listens to never paints.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, part, perAsset, corpusVersion]);
  // Back to the voice (the pill's tap, and what else asks for the voice): let go, and the next frame repaints the lit
  // line and glides to it.
  const backToVoice = React.useCallback(() => {
    _holdRelease(hold.current);
    userScrollAt.current = 0;
    lastFrag.current = -1;
  }, []);
  // USER INTENT REVOKES THE LEASE (header rule 2). Capture + passive, matching
  // use-autoscroll's own yield listeners so it cannot be starved by the pager's
  // or the tap-suppressor's handlers, and never needs to cancel.
  React.useEffect(() => {
    const el = _scrollerOf(mainRef);
    if (!el) return undefined;
    const mark = () => { userScrollAt.current = Date.now(); owed.current = false; _cancelGlide(glide); };
    // Listen and Continue ask for the voice: that press is no scroll, nor is the way up to the button, and it ends a hold
    // (a link's words read while the voice was paused).
    const press = (/** @type {any} */ e) => { if (e.target.closest('.hero-play-pill:not(.is-playing)')) backToVoice(); };
    const noPress = hearAll(el, ['click'], press), noHand = hearAll(el, ['wheel', 'touchmove', 'pointerdown', 'keydown'], mark);
    // The first key that scrolls comes here as the focus it hands the page (use-desktop-keyboard.js).
    const noFocus = hearAll(el, ['focusin'], (e) => { if (e.target === el) mark(); });
    window.addEventListener('vot:to-voice', backToVoice);
    return () => { noPress(); noHand(); noFocus(); window.removeEventListener('vot:to-voice', backToVoice); };
  }, [mainRef, key, backToVoice]);
  // Ahead of the voice he looks something up (a related verse, a footnote's passage) and comes back: the page is his still,
  // as long as that recording is on. Before the effect that lets go, so that this one's cleanup runs first.
  React.useEffect(() => {
    const h = hold.current, at = key + ':' + chapter;
    if (_leftAhead && _leftAhead.track !== track) _leftAhead = null;
    if (_leftAhead && _leftAhead.at === at) { h.held = true; _leftAhead = null; }
    return () => { if (h.held) _leftAhead = { at, track }; };
  }, [key, chapter, track]);
  // BACK TO THE VOICE: a scroll by the reader's hand (one inside the hand's window, or any while held) that leaves the
  // lit line off screen holds the follow and raises the pill; one that brings it back lets go. Only while this pane
  // plays and follows. Auto-scroll is his own scrolling, however long it runs: where he stops it is his place. So is
  // where he goes while the title is read (some 18 s of a letter), before any line is lit. Both hold without a pill, and
  // _follow settles it when the run stands still or the first line is lit: past that line he stays, before it he is taken there.
  const holding = active && readAlongOn && readAlongFollow;
  // Paused on this pane's recording: the pill hides and the hold stands, so reading ahead, pausing to think and
  // playing on does not pull the page back (the next frame's _follow shows the pill again, or lets go if the voice
  // is on screen). Anything else that ends the holding (another recording, follow or read-along off) lets go.
  const pausedHere = React.useRef(false);
  const _holdKey = React.useRef(key);   // the cleanup runs after the next render: a letter change lets go
  _holdKey.current = key;
  pausedHere.current = loaded && st.status === 'paused' && readAlongOn && readAlongFollow;
  React.useEffect(() => {
    const el = _scrollerOf(mainRef);
    const h = hold.current;
    if (!el || !holding) { if (pausedHere.current) _holdHide(h); else _holdEnd(h); return undefined; }
    let raf = 0;
    const check = () => {
      raf = 0;
      const auto = document.body.classList.contains('autoscroll-running');
      // Not the reader's scroll. Find in the page moves it for him: with its row open, whatever is no glide of ours is his.
      if (!auto && !h.held && Date.now() - userScrollAt.current >= USER_SCROLL_MS && (glide.current != null || !document.querySelector('.find-pill'))) return;
      if (auto || !h.range) { _holdHide(h); h.held = true; owed.current = auto; return; }
      const side = _sideOf(h.range, el);
      if (side) _holdShow(h, side); else if (h.range && !_atFound(h)) _holdRelease(h);
    };
    // The app is bringing him to words he asked for (a link, a highlight, a search, Find in the page): his place, as if his own
    // hand had scrolled there. The next sentence took him off them again when he had last touched the page over 4 s before.
    const onLanding = () => { userScrollAt.current = Date.now(); _cancelGlide(glide); h.held = h.landed = true; };
    const onScroll = () => { raf = raf || requestAnimationFrame(check); };
    el.addEventListener('scroll', onScroll, { passive: true });
    const noLanding = hearAll(el, ['vot:landing', 'vot:found'], onLanding);
    return () => {
      el.removeEventListener('scroll', onScroll);
      noLanding();
      cancelAnimationFrame(raf);
      if (pausedHere.current && _holdKey.current === key) _holdHide(h); else _holdEnd(h);
    };
  }, [mainRef, key, holding]);
  // A hold kept through a pause ends when this page's recording leaves the bar (closed, another one started).
  React.useEffect(() => { if (!loaded) _holdEnd(hold.current); }, [loaded]);

  // THE FRAME LOOP (header: THE CLOCK). Refs only — no state is written here,
  // so a frame costs one binary search and, on a sentence boundary, one paint.
  // Cancelled on pause, on unmount and on a letter change by the cleanup.
  React.useEffect(() => {
    if (!canHighlight()) return undefined;   // compat-floor-n2: Safari before 17.2 has no wash to draw
    if (!active || !frags || !mainRef.current) return undefined;
    if (typeof requestAnimationFrame !== 'function') return undefined;
    let id = /** @type {number | null} */ (null);
    let stopped = false;
    const tick = () => {
      id = null;
      const i = fragmentAt(frags, AudioPlayer.getPreciseTime() + LEAD_S);
      // An owed follow (a lease stood it down) is paid by repainting the same
      // fragment the moment the lease is gone.
      if (owed.current && !_leaseHeld()) { owed.current = false; lastFrag.current = -1; }
      if (i !== lastFrag.current) owed.current = _paintAt(frags, i, mainRef, letterId, hlKeyFn, readAlongFollow, userScrollAt, glide, lastFrag, offsetMapFn, hold.current);
      if (!stopped) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      if (id != null) { try { cancelAnimationFrame(id); } catch (_e) { /* frame source gone */ } }
    };
  }, [active, frags, letterId, hlKeyFn, mainRef, readAlongFollow, offsetMapFn]);

  // THE SAFETY NET + the structural clear. Runs on the player's whole-second
  // tick; the index guard inside makes it a no-op whenever the frame loop above
  // already moved the wash, and the only driver when frames never arrive.
  React.useEffect(() => {
    if (!canHighlight()) return undefined;
    if (!frags || !mainRef.current) {
      // the wash a swipe neighbour holds (TABS4, above) is not this pane's to clear
      if (!(nearRows && nearAt >= 0) && !nearLetterFrags) /** @type {any} */ (CSS).highlights.delete(HL_NAME);
      lastFrag.current = -1;
      return undefined;
    }
    const i = fragmentAt(frags, time + LEAD_S);
    if (owed.current && !_leaseHeld()) { owed.current = false; lastFrag.current = -1; }
    if (i === lastFrag.current) return undefined;
    owed.current = _paintAt(frags, i, mainRef, letterId, hlKeyFn, readAlongFollow, userScrollAt, glide, lastFrag, offsetMapFn, hold.current);
    return undefined;
  }, [frags, time, letterId, hlKeyFn, mainRef, readAlongFollow, offsetMapFn, textKey, nearRows, nearAt, nearLetterFrags]);

  // TAP A CLAUSE, HEAR IT. The wash itself is a CSS Custom Highlight — a
  // decoration with no box and no events — so the tap is resolved from the
  // POINT: caret → block → textContent offset → the fragment whose span holds
  // it. Adds no markup and no chrome; every timed clause is simply live.
  //
  // What must NOT be stolen: a real text selection (annotating is the reading
  // surface's primary gesture), the tap that dismisses one, a drag or scroll,
  // and any interactive descendant (footnote bubbles, scripture and letter
  // links). Seek only — the transport keeps whatever play/pause state the
  // reader chose.
  //
  // A DOUBLE-TAP IS FULLSCREEN, AND IT WINS (ra3, Corbin 2026-10-14). The tap
  // jumps at once, with no wait to see whether a second tap follows; the jump
  // is kept for one double-tap window, and when the fullscreen gesture fires
  // (FULLSCREEN_GESTURE_EVENT, after the second pointerup) it is undone to
  // where the reader would have been without it, and that second tap's click
  // jumps nothing. If the second click gets here first, it chains onto the
  // first jump, so the undo still goes back before the first tap.
  React.useEffect(() => {
    const el = mainRef.current;
    if (!frags || !el) return undefined;
    let downX = 0, downY = 0, downHadSelection = false;
    /** @type {{ from: number, at: number, last: number, playing: boolean, rate: number, qi: number } | null} */
    let jump = null;
    /** @type {{ until: number, x: number, y: number } | null} */
    let swallow = null;
    const selectionLive = () => {
      try {
        const s = el.ownerDocument.getSelection();
        return !!s && !s.isCollapsed && String(s).length > 0;
      } catch (_e) { return false; }
    };
    const onDown = (e) => {
      downX = e.clientX; downY = e.clientY;
      downHadSelection = selectionLive();
    };
    const onClick = (e) => {
      const now = Date.now();
      const sw = swallow;
      swallow = null;
      if (sw && now <= sw.until && Math.hypot(e.clientX - sw.x, e.clientY - sw.y) <= MAX_TAP_DISTANCE_PX) return;   // the double-tap's second click
      if (downHadSelection || selectionLive()) return;           // selecting, or dismissing one
      if (Math.abs(e.clientX - downX) > 10 || Math.abs(e.clientY - downY) > 10) return;   // drag/scroll
      // The icon classes are NOT decoration. LinkIcon and the
      // annotation engine's note icon each render a bare <span onClick>
      // with no role, and their stopPropagation runs on the REACT synthetic
      // event — dispatched from React's root container, long after the native
      // click has bubbled past this listener. So the seek fires first and
      // cannot be stopped: tapping a note icon jumped the audio.
      // An annotation's MARK is the same case (sweep v44): a tap on a highlight
      // opens its action chip and one on a note mark opens the note, through
      // SelectionToolbar's routeAnnotationTap on the document, after this
      // listener. `mark.hl-mark` is the selector that router matches.
      if (e.target && e.target.closest
          && e.target.closest('a, button, [role="button"], [role="link"], .fn-ref, .letter-link-ref, .inline-scrip-ref, .verse-link-icon, .hl-note-icon, mark.hl-mark:not(.hl-approx)')) return;
      // Paused, the voice reads nothing: a tap on a verse chooses it (verse-tap.js), and Listen from here is on its sheet.
      if (AudioPlayer.getState().status === 'paused' && verseAt(e.target, e.clientX, e.clientY)) return;
      const i = fragmentAtPoint(frags, el, letterId, hlKeyFn, e.clientX, e.clientY, offsetMapFn);
      if (i < 0) return;                                          // untimed text — stay silent
      e.preventDefault();                                         // the tap is taken: it chooses no verse as well
      if (jump && now - jump.last <= DOUBLE_TAP_MS) jump.last = now;
      else {
        const st = AudioPlayer.getState();
        jump = { from: AudioPlayer.getPreciseTime(), at: now, last: now, playing: st.status === 'playing', rate: st.rate || 1, qi: st.qi };
      }
      AudioPlayer.seek(frags[i][0]);
    };
    const onFullscreenGesture = (e) => {
      const now = Date.now();
      const d = (e && e.detail) || {};
      swallow = { until: now + DOUBLE_TAP_MS, x: Number(d.x) || 0, y: Number(d.y) || 0 };
      const j = jump;
      jump = null;
      if (!j || now - j.last > DOUBLE_TAP_MS || AudioPlayer.getState().qi !== j.qi) return;
      AudioPlayer.seek(j.from + (j.playing ? ((now - j.at) / 1000) * j.rate : 0));
    };
    el.addEventListener('pointerdown', onDown, { passive: true });
    el.addEventListener('click', onClick);
    const doc = el.ownerDocument;
    doc.addEventListener(FULLSCREEN_GESTURE_EVENT, onFullscreenGesture);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('click', onClick);
      doc.removeEventListener(FULLSCREEN_GESTURE_EVENT, onFullscreenGesture);
    };
  }, [frags, mainRef, letterId, hlKeyFn, offsetMapFn]);

  // ARRIVE AT A PLACE IN THE UNIT YOU ARE LISTENING TO, AND THE READING GOES
  // THERE (2026-09-20). The screens flash the landing block for a few seconds
  // and hand its hl-key here as `seekTo`. `frags` is non-null only while this
  // unit is the loaded track (the same gate tap-to-seek stands behind), so a
  // landing on a chapter that is not playing moves no clock. Once per landing:
  // the ref remembers the key it has served, so the wash running on past the
  // block does not get dragged back on the next render; the frags dep is only
  // there for the lazy table landing a beat after the screen did. Untimed text
  // (no fragment in that block) stays silent, exactly like the tap. A bar brought back at start-up and not played yet
  // keeps its place: there the landing is the last visit's, made again, and it threw the listener back to it.
  const seekServed = React.useRef(/** @type {string | null} */ (null));
  React.useEffect(() => {
    if (!seekTo) { seekServed.current = null; return; }
    if (!frags || seekServed.current === seekTo) return;
    if (AudioPlayer.getState().restoring) { seekServed.current = seekTo; return; }
    // The clause that holds the landing text: the last fragment of the block
    // whose start is at or before seekOffset (rows are by start time, which for
    // one block is text order), else the block's first. Offsets are compared in
    // the rows' own domain (cs0, unprojected) — the screens hand one in kind.
    let target = -1;
    for (let i = 0; i < frags.length; i++) {
      if (hlKeyFn(letterId, frags[i][1]) !== seekTo) continue;
      if (target < 0) { target = i; if (seekOffset == null) break; continue; }
      const cs0 = frags[i][2];
      if (typeof cs0 === 'number' && cs0 >= 0 && cs0 <= /** @type {number} */ (seekOffset)) target = i;
    }
    if (target < 0) return;
    seekServed.current = seekTo;
    AudioPlayer.seek(frags[target][0]);
  }, [seekTo, seekOffset, frags, letterId, hlKeyFn]);

  // LISTEN FROM HERE (2026-09-22). A reader in the middle of a long unit who
  // wants to listen from the paragraph in front of them used to scroll to the
  // hero, press Listen, and find their place again. While the host offers a
  // recording (onListen), the live pane registers window.__votListenFrom:
  //   has(hlKey)        - is this block part of the unit on screen?
  //   start(hlKey, off) - play this unit from the clause holding `off`: through
  //                       the host's own Listen when it is not the loaded track
  //                       (the landing then waits for its timings, below), a
  //                       straight seek when it is, resumed if it was paused.
  //                       No key: from the first block on screen. `play`: that starts it, not the host's Listen
  //                       (a plan's day from here, utils/plan-mode.js).
  // The follow-scroll stands down meanwhile: the reader is looking at the place.
  // One live pane at a time (the !inert contract), and the cleanup only clears
  // the slot if it is still this pane's.
  // ONLY WITH THE READ-ALONG ON (sweep v23). The place is found in the timings,
  // and with the wash off they are never fetched: start() could only fall back
  // to the host's plain Listen, which played from the top or the resume point
  // (and restarted a unit already playing), while the landing waited for rows
  // that never came and lapsed with no word.
  const listenOffered = typeof onListen === 'function' && readAlongOn;
  const onListenRef = React.useRef(onListen);
  onListenRef.current = onListen;
  const listenCtx = React.useRef(/** @type {{ frags: any, loaded: boolean, status: string, rows: any[] | null, part: number, perAsset: boolean, queue: any[] }} */ ({ frags: null, loaded: false, status: 'idle', rows: null, part: 0, perAsset: false, queue: [] }));
  listenCtx.current = { frags, loaded, status: st.status, rows, part, perAsset, queue: st.queue || [] };
  const pendingListen = React.useRef(/** @type {{ hlKey: string, offset: number | null, at: number, hops?: number } | null} */ (null));
  /** Land a Listen from here: a seek when the place is in the playing part. In another part of a multi-part letter
   *  (sweep W62) the queue moves to that part (playAt), starting at the place: 'unreachable' when this queue does
   *  not hold the part (a start past it), or a move through the host's Listen already happened and missed;
   *  'none' when nothing at or after the place is timed (Romans 16:25 in the WEB, which has it at 14:24). */
  const _land = (/** @type {any} */ c, /** @type {{ hlKey: string, offset: number | null, at: number, hops?: number }} */ p) => {
    if (p.offset != null && p.offset < 0 && !c.part) { AudioPlayer.seek(0); return 'seeked'; }
    const multi = !c.perAsset && !!c.rows && c.rows.some((/** @type {any[]} */ f) => (f[4] || 0) !== c.part);
    if (!multi) {
      const i = c.frags ? listenTargetAt(c.frags, p.hlKey, p.offset, letterId, hlKeyFn, offsetMapFn, mainRef.current) : -1;
      if (i >= 0) AudioPlayer.seek(c.frags[i][0]);
      return i >= 0 ? 'seeked' : 'none';
    }
    const t = listenPartTarget(c.rows, p.hlKey, p.offset, letterId, hlKeyFn, offsetMapFn, mainRef.current);
    if (!t) return 'none';
    if (t.part === c.part) { AudioPlayer.seek(t.frags[t.i][0]); return 'seeked'; }
    const j = c.queue.findIndex((/** @type {any} */ tr) => !!tr && tr.key === key && _partOf(key, tr) === t.part);
    if (j < 0 || (p.hops || 0) >= 2) return 'unreachable';
    // The place rides the part's load: a seek once it loaded fell where the APK's player cannot yet seek and was
    // dropped, and the part played from its top (emulator look). A boot-restored bar not yet played does not jump.
    AudioPlayer.playAt(j, t.frags[t.i][0]);
    return AudioPlayer.getState().qi === j ? 'moved' : 'unreachable';
  };
  const landRef = React.useRef(_land);
  landRef.current = _land;
  React.useEffect(() => {
    if (!listenOffered || typeof window === 'undefined') return undefined;
    const w = /** @type {any} */ (window);
    const has = (/** @type {string} */ hlKey) => {
      const el = mainRef.current;
      return !!(el && hlKey && keyedBlock(el, hlKey));
    };
    const entry = {
      has,
      start: (/** @type {string | null} */ hlKey, /** @type {number | null} */ offset, /** @type {(() => any) | undefined} */ play) => {
        if (!hlKey) {
          const top = _scrollerOf(mainRef).getBoundingClientRect().top + 24;   // a last line half gone is not "here"
          const all = /** @type {HTMLElement[]} */ ([...mainRef.current.querySelectorAll('[data-hl-key]')]);
          const b = all.find((x) => x.getBoundingClientRect().bottom > top) || all[all.length - 1];   // below the words: the last of them, then the next reading
          if (!b) return false;
          const r = b.getBoundingClientRect();
          hlKey = b.dataset.hlKey || '';
          if (r.top < top) {   // begun above: its first line in view
            let lo = 0, hi = (b.textContent || '').length - 1;
            while (lo < hi) {
              const m = (lo + hi) >> 1, g = rangeIn(b, 0, m + 1);
              if (g && g.getBoundingClientRect().bottom > top) hi = m; else lo = m + 1;
            }
            offset = Math.max(0, lo);
          } else if (b === all[0]) offset = -1;   // the page's top: the reading's own, its title and all
        }
        if (!has(hlKey)) return false;
        const off = offset == null || !Number.isFinite(Number(offset)) ? null : Number(offset);
        userScrollAt.current = Date.now();
        const c = listenCtx.current;
        if (!play && c.loaded && (c.frags || (c.rows && c.rows.length))) {
          const r = landRef.current(c, { hlKey, offset: off, at: Date.now() });
          if (r === 'none') sayNotHere();
          if (r === 'seeked' && c.status === 'paused') AudioPlayer.toggle();
          if (r !== 'unreachable') return true;   // 'moved': the part it moved to plays from the place
          // The part is not in this queue: the host's Listen queues the whole letter, then the landing moves once.
          pendingListen.current = { hlKey, offset: off, at: Date.now(), hops: 1 };
        } else pendingListen.current = { hlKey, offset: off, at: Date.now() };
        // Inside a plan the page's own Listen is the plan's: the day from here to its end, not the book.
        if (/** @type {() => any} */ (play || (() => listenInPlan() || /** @type {any} */ (onListenRef.current)()))() === false) pendingListen.current = null;   // refused: nothing to land
        return true;
      },
    };
    w.__votListenFrom = entry;
    return () => { if (w.__votListenFrom === entry) w.__votListenFrom = null; };
  }, [listenOffered, mainRef, letterId, hlKeyFn, offsetMapFn]);
  // The landing a start() through the host's Listen is waiting for: applied
  // once, the moment this unit is the loaded track with its timings in memory.
  React.useEffect(() => {
    const p = pendingListen.current;
    // A Listen from here whose start never came (the host's Listen refused offline, say): left armed, it hijacked the next plain Listen of this
    // unit, minutes later, to that old place (sweep n1-11).
    if (p && Date.now() - p.at > LISTEN_WAIT_MS) { pendingListen.current = null; return; }
    const c = listenCtx.current;
    if (!p || !loaded || !(frags || (c.rows && c.rows.length))) return;
    pendingListen.current = null;
    // A move to another part re-arms the landing (_land); a place it cannot reach says so.
    const r = landRef.current(c, p);
    if (r === 'none' || r === 'unreachable') sayNotHere();
    userScrollAt.current = Date.now();
    // `track`: the host's Listen can start the very part that was playing (same rows, same frags), and the landing
    // still has to run to say it could not reach the place.
  }, [loaded, frags, rows, track, letterId, hlKeyFn, offsetMapFn, mainRef]);
  // A link's end in a letter: the voice that reads it goes to those words, as it does to a chapter's verse (seekTo). Paused, it
  // stays so: a part that is not loaded would begin to play.
  React.useEffect(() => {
    const el = _scrollerOf(mainRef);
    if (!el || chapter) return undefined;
    return hearAll(el, ['vot:linked'], ({ target, detail }) => {
      const c = listenCtx.current, hlKey = target.dataset.hlKey;
      if (!c.frags || AudioPlayer.getState().restoring
        || c.status === 'paused' && !c.frags.some((/** @type {any[]} */ f) => hlKeyFn(letterId, f[1]) === hlKey)) return;
      landRef.current(c, { hlKey, offset: detail && offsetIn(target, detail.startContainer, detail.startOffset), at: Date.now() });
    });
  }, [mainRef, key, chapter, letterId, hlKeyFn]);
  // A Listen from here armed for one letter or chapter goes when the pane moves to another: left armed,
  // the next one's play landed it there or spoke its failure (W62 refuter round 1). Unmount too.
  React.useEffect(() => () => { pendingListen.current = null; }, [key, chapter]);

  // Unmount / letter change: clear the wash and drop any glide we still own.
  React.useEffect(() => () => {
    _cancelGlide(glide);
    if (typeof CSS !== 'undefined' && /** @type {any} */ (CSS).highlights) {
      /** @type {any} */ (CSS).highlights.delete(HL_NAME);
    }
  }, [key]);

  return <VoicePill hold={hold} onBack={backToVoice} />;
}
