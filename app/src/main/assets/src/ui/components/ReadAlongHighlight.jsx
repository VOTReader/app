/* Read-along: while this letter's or chapter's recording plays, the clause being read is washed and the page follows
   it. The timings come from AUDIO_SYNC (or BIBLE_SYNC_*), files of their own that utils/sync-loaders.js fetches when
   they are first needed:

   AUDIO_SYNC["volKey:letterId"] = [[startSec, blockIndex, charStart, charEnd, partIndex], …] by startSec

   The offsets count in the block's textContent, as the marks do. The wash is a CSS highlight, ::highlight(vot-reading),
   over a Range: the DOM is not touched. There is ONE such highlight, so only the page being read mounts this, never the
   pages beside it.
   Before the first row the voice reads the title, and nothing is washed: the owner's choice.

   WHO MAY SCROLL. `.screen-scroll`'s scrollTop has five writers, listed in hooks/use-autoscroll.js, and one at a time
   may write.
   This is the fifth:
     1. It stands down while the body carries `autoscroll-running` or `scroll-restoring`, also in the middle of a glide.
     2. The reader's hand (wheel, touch, press) stops it for USER_SCROLL_MS. That time is a ref: no render for it.
     3. The glide is its own, GLIDE_MS of plain scrollTop writes, and ends at once when anybody else moved the page. Not
        behavior:'smooth', which can't be interrupted, so a hand on the page would fight it.

   THE CLOCK. The store's `time` moves once a second, so the wash is painted from a frame loop that reads
   getPreciseTime(). The loop touches refs only and paints only when the clause changes. The store's tick does the same
   check, for where no frames come;
   whichever is second finds nothing to do.

   Two settings, both on by default: readAlongHighlight (the wash, and with it all of this) and readAlongFollow (the
   scroll). */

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
/** Short enough to end between two sentences. */
const GLIDE_MS = 260;
/**
 * How far scrollTop may be from what was last written before somebody else moved it: it snaps to device pixels, so a
 * true read-back differs by up to 0.5/DPR.
 */
const DRIFT_PX = 1.5;
/** The air between words too tall for their usual place and what stands over or under them. */
const EDGE_PX = 8;
/**
 * The eye wants the wash a little before the ear. The timings are the true onsets, so this is the one lead there is;
 * tools/hone-sample.mjs and tools/hone-bible-sample.mjs use the same number.
 */
const LEAD_S = 0.15;

/**
 * Another reading's own rows, by the recording's id: each reader has a pace of his own.
 * @param {any} track
 * @returns {any[] | null}
 */
function _altRowsFor(track) {
  const g = /** @type {any} */ (globalThis);
  const id = assetIdOf(track && track.url);
  return (id && g.AUDIO_SYNC_ALT && g.AUDIO_SYNC_ALT[id]) || null;
}

/**
 * The verse rows of the Bible chapter playing, in the letters' shape: [seconds, verse NUMBER, -1, -1, 0], where -1
 * means the whole block. The file has one number of centiseconds per verse, 0 for "not proven, paint nothing". Whole
 * verses, by number, so the recording may be of another translation than the page. Where two verses change places
 * between the two Bibles, the number is the page's (numberIn). `ed` is the registry's id (bibleSyncGlobalFor), never
 * cut out of volKey: 'bible-web' is web-ebible.
 * @param {string} bookId
 * @param {number} chapter
 * @param {any} ed  the recording's edition (BIBLE_AUDIO_EDITIONS); its volKey is
 * translated to its EDITION id by bibleSyncGlobalFor, never sliced by hand.
 * @param {string} [page]  the Bible on the page; left out, the recording's own
 * @returns {any[] | null}
 */
const _bibleRowCache = new Map();

function _bibleRowsFor(bookId, chapter, ed, page = ed.translation) {
  // Cached because the rows feed the frame loop's dependencies: a new array at each render would restart the loop every
  // second.
  const g = /** @type {any} */ (globalThis);
  // a volKey no edition has: no table
  const table = g[bibleSyncGlobalFor(ed.volKey) || ''];
  const cacheKey = [ed.volKey, bookId, chapter, page].join(':');
  const hit = _bibleRowCache.get(cacheKey);
  // Only for the table they came from: the file may have been replaced.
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
 * Which part of a letter in several parts this track is: its place in AUDIO_MANIFEST[key], which is also the rows' part
 * column.
 * -1 when it isn't there (another reading, a Bible chapter, a compilation). Not from its place in the queue: a queue
 * may begin with part 2.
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
 * The rows of the recording that is PLAYING, not just of this letter: another reading has its own pace, so without rows
 * of its own it gets none. The letter's rows are for the recording AUDIO_MANIFEST names.
 * @param {string} key
 * @param {any} track
 * @param {number} [chapter] - the VIEWED chapter, for Bible surfaces only
 * @param {any} [paintEd] - the edition PLAYING, resolved from the recording's
 * own asset name. Bible surfaces only; '' or null means paint nothing rather
 * than fall back to the Settings edition.
 * @param {string} [page] - the Bible on the page, for its verse numbers
 * @returns {any[] | null}
 */
/**
 * A compilation's rows for the letter on the page, on the FILE's clock, and only while that letter is the one being
 * read.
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
  // The Bible first: its recordings are not in AUDIO_MANIFEST, so the check below would refuse them all.
  if (chapter) {
    // The queue runs on through the book, so the chapter playing need not be the one on the page.
    if (AudioPlayer.bibleChapterOfTrack(track) !== chapter) return null;
    // The table is the RECORDING's, not that of the edition chosen in Settings; a name of no known edition paints
    // nothing.
    if (!paintEd) return null;
    return _bibleRowsFor(key.slice(key.indexOf(':') + 1), chapter, paintEd, page);
  }
  const alt = _altRowsFor(track);
  if (alt) return alt;
  const section = _sectionRowsFor(key, track, sectionKey);
  if (section) return section;
  const rows = (g.AUDIO_SYNC && g.AUDIO_SYNC[key]) || null;
  if (!rows) return null;
  return _partOf(key, track) >= 0 ? rows : null;
}

/**
 * The rows the wash would paint for a letter or a compilation, cut to the part playing: the player's words
 * (PlayerWords.jsx) light up from these too. Null for a Bible chapter (liveBibleFragments), before the timings land, or
 * for a reading without any.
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
 * The same for a Bible chapter: its own chapter in the edition of the recording. Null for any other track, an unknown
 * edition, or before its timings load.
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
 * The last fragment that starts at or before t, -1 before the first.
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
 * The Range over [cs, ce) of the element's textContent; null when the offsets lie past its end.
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
 * The way back from rangeIn: a text node and an offset in it to the block's offset.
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
 * The fragment under this point, for a tap; -1 when there is no timed text.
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
  const off = blockEl.closest('.is-beside') ? 0 : offsetIn(blockEl, caret.node, caret.offset);   // beside, other words: the verse from its start
  if (off < 0) return -1;
  let best = -1;
  for (let i = 0; i < frags.length; i++) {
    const [, bi, cs0, ce0] = frags[i];
    if (hlKeyFn(letterId, bi) !== hlKey) continue;
    // Format-B sentinel: the whole block is one fragment.
    if (ce0 === -1) return i;
    // A Format B row counts in the corpus's text, so the row is projected, not the caret: a footnote's number stands
    // for a whole reference and has no one place to go back to.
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
 * The scroller of THIS page: `closest`, for the pages beside have one each.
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
 * Words are selected: the page must not move under the hand. The wash goes on, and so does the follow with the next
 * clause once
 * the selection is gone.
 * @returns {boolean}
 */
function _readerSelecting() {
  try {
    const s = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
    return !!s && !s.isCollapsed && String(s).length > 0;
  } catch (_e) { return false; }
}

/**
 * Drops our glide.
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
 * Glides to `to` in GLIDE_MS, and gives way at once to any other writer.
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
    // Read before writing: reading back after a write forces a layout.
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
 * Keeps the clause being read in its band of the screen, if nobody else holds the scroll.
 * @param {Range} range
 * @param {{ current: any }} mainRef
 * @param {{ current: number }} userScrollAt
 * @param {{ current: number | null }} glideRef
 * @returns {boolean} true when ANOTHER WRITER's lease (a scroll restore, the
 * auto-scroll) made it stand down: the follow is then OWED, and the caller
 * pays it when the lease ends rather than at the next sentence. A Bible verse
 * can run 15 s, and opening a chapter mid-verse restores its old scroll under
 * the first paint, which left the lit verse off screen for that whole verse
 * (ed1, emulator 2026-10-05). The reader's own hand never makes it owed.
 */
function _follow(range, mainRef, userScrollAt, glideRef, hold) {
  if (_leaseHeld()) return true;
  if (_readerSelecting()) return false;
  const scroller = _scrollerOf(mainRef);
  if (!scroller) return false;
  const box = scroller.getBoundingClientRect();
  if (!box.height) return false;   // not laid out (hidden tab, jsdom) — nothing to aim at
  // Scrolled off on purpose: the page stays, with the pill, until he taps it or the voice comes onto the screen.
  // Checked before the hand's own window, or the pill would point away from a lit line under his finger.
  if (hold && hold.held) {
    const side = _sideOf(range, scroller);
    // Moved a little during the title, with the first line further down: he hasn't gone past it.
    if (side < 0 || (side && (hold.range || hold.landed))) { _holdShow(hold, side); return false; }
    if (_atFound(hold)) { _holdHide(hold); return false; }
    _holdRelease(hold);
  }
  if (Date.now() - userScrollAt.current < USER_SCROLL_MS) return false;
  // The band is a share of what the reader can SEE: whatever lies over the bottom says so with scroll-padding-bottom.
  const vis = box.height - _bottomPad(scroller);
  if (vis <= 0) return false;
  const rect = range.getBoundingClientRect();
  const bandTop = box.top + vis * 0.25;
  const bandBot = box.top + vis * 0.6;
  // In the band already: a glide still on its way to the clause before would carry the page past this one.
  if (rect.top >= bandTop && rect.bottom <= bandBot) { _cancelGlide(glideRef); return false; }
  _glideTo(scroller, (scroller.scrollTop || 0) + (rect.top - _aimFor(scroller, box, vis, rect)), glideRef);
  return false;
}

/**
 * -1 above what can be seen, 1 below it, 0 on it or not measurable.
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
 * One page's hold on the follow. held: the reader's hand has the lit line off screen; landed: the app brought him to
 * words he asked for; dir: where the pill points; range: the line last lit; set: the pill's own setter, so only the
 * pill renders.
 * @typedef {{ held: boolean, landed: boolean, dir: number, range: any, set: ((d: number) => void) | null }} VoiceHold
 */
/** @param {VoiceHold} h @param {number} dir */
function _holdShow(h, dir) {
  h.held = true;
  if (h.dir !== dir) { h.dir = dir; if (h.set) h.set(dir); }
}
/** Paused: the pill goes, the hold stands. @param {VoiceHold} h */
function _holdHide(h) {
  if (h.dir) { h.dir = 0; if (h.set) h.set(0); }
}
/** Find in the page is open: its words stay in sight. @param {VoiceHold} h */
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
/** The player's "Open the chapter" asks for the voice, not for the place he had. */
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
 * "Back to the voice": above the player while the lit line is scrolled off, on top of the auto-scroll pill where there
 * is one.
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
 * The page beside is the one being read: it is set to the voice before a turn brings it in, or it would jump in
 * mid-slide. Not while the pages move.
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
 * Where the top of the words goes: a third of the way down, or as much higher as it takes to have them whole above the
 * player.
 * At large text a verse is often taller than the room below a third.
 * @param {any} scroller @param {{ top: number }} box @param {number} vis @param {{ height: number }} rect @returns {number}
 */
function _aimFor(scroller, box, vis, rect) {
  const third = box.top + vis * 0.35;
  const bar = document.querySelector('.audio-bar')?.getBoundingClientRect();
  const foot = Math.min(box.top + vis, bar && bar.height ? bar.top : Infinity) - EDGE_PX;
  return third + rect.height <= foot ? third : Math.max(showsFrom(scroller, box.top) + EDGE_PX, foot - rect.height);
}

/** scroll-padding-bottom in px: the part something else lies over. */
function _bottomPad(scroller) {
  let p = NaN;
  try { p = parseFloat(getComputedStyle(scroller).scrollPaddingBottom); } catch (_e) { /* jsdom */ }
  if (!Number.isFinite(p)) p = parseFloat(scroller.style && scroller.style.scrollPaddingBottom);
  return Number.isFinite(p) && p > 0 ? p : 0;
}

/**
 * Paints fragment `i` and, with the follow on, brings it into the band. lastFrag is claimed also when it gives up, or a
 * row that can't be painted would be tried 60 times a second. Both drivers call it: the frame loop and the store's
 * tick.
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
  // Format B's offsets count in the corpus's text, and what is drawn differs from it: projected here. Others pass no
  // map.
  const map = offsetMapFn && offsetMapFn(bi);
  const cs = map ? map(cs0) : cs0;
  const ce = map ? map(ce0, true) : ce0;
  const blockEl = mainRef.current && keyedBlock(mainRef.current, hlKeyFn(letterId, bi));
  // Whoever gives up clears: an old clause still lit while the voice goes on is worse than none.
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
 * Listen from here: the last fragment of `hlKey` that starts at or before `offset` in the drawn text, else the block's
 * first.
 * An untimed block goes on to the next timed one. -1 when nothing at or after it is timed.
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
 * The same in a letter of several parts: which part, and the clause there. `frags` has only the playing part's rows, so
 * all rows are asked. The block's own clause decides; an untimed block goes on to the next timed one, in the lowest
 * part that has one.
 * Null when nothing at or after it is timed.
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
/** How long Listen from here waits for the recording it started and its timings. */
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
  // The effects below depend on it, so a failed fetch is asked for again.
  const playerVersion = useStoreVersion(AudioPlayer);
  const key = volKey + ':' + letterId;
  const st = AudioPlayer.getState();
  const track = st.queue[st.qi];
  // The edition that is PLAYING, by the recording's name: volKey is the one chosen in Settings, and a saved queue may
  // be of another. Null when nothing plays or the name is of no edition we know.
  const paintEd = chapter ? resolveBibleAudio({ track }).paint : null;
  const paintVolKey = paintEd ? paintEd.volKey : '';
  const page = textKey.split(':')[0];   // the Bible on the page
  // For the Bible the question is whether this BOOK is playing, in whatever edition; a letter asks for its exact key. A
  // compilation has no key: the player says which of its letters is being read (null until its table lands).
  const sectionKey = (!chapter && track && track.key == null) ? AudioPlayer.sectionLetterKeyAt(track, st.time) : null;
  const loaded = !!track && (chapter
    // The Study Bible's Matthew and the Bible's are different texts: each lights up for its own recordings.
    ? (!!paintVolKey && track.key === paintVolKey + ':' + letterId && (paintVolKey === STUDY_BIBLE_VOL) === (volKey === STUDY_BIBLE_VOL))
    : (track.key === key || (!!sectionKey && sectionKey === key)));
  const active = loaded && (st.status === 'playing' || st.status === 'loading');
  const time = st.time;
  const lastFrag = React.useRef(-1);
  const userScrollAt = React.useRef(0);
  const hold = React.useRef(/** @type {VoiceHold} */ ({ held: false, landed: false, dir: 0, range: null, set: null }));
  const owed = React.useRef(false);
  // New words in the same place (another translation has landed): the painted Range is in text nodes that are gone.
  // Forgetting the fragment paints it anew.
  React.useEffect(() => { lastFrag.current = -1; }, [textKey]);
  const glide = React.useRef(/** @type {number | null} */ (null));

  // By the manifest, not by the place in the queue, whose first track may be part 2. Counting back is for a track the
  // manifest doesn't know; those are all part 0.
  let part = _partOf(key, track);
  if (part < 0) {
    part = 0;
    for (let j = st.qi - 1; j >= 0 && st.queue[j] && st.queue[j].key === key; j--) part++;
  }

  // `loaded`, not `active`: a tap on a clause moves the place while paused too. The timings are fetched only when a
  // recording plays with the wash on. Their arrival must make a render, so one number from both stores goes into the
  // deps below.
  const bibleVersion = useStoreVersion(bibleSyncStore);
  const letterVersion = useStoreVersion(audioSyncStore);
  const sectionsVersion = useStoreVersion(audioSyncSectionsStore);
  const corpusVersion = bibleVersion + letterVersion + sectionsVersion;

  const needBibleSync = !!chapter && loaded && readAlongOn;
  React.useEffect(() => {
    // The PLAYING edition's file, as _syncFor reads it.
    if (needBibleSync) loadBibleSync(paintVolKey);
    // chapter and playerVersion, so a failed load is asked for again when the reader does something with the player.
    // Not the loader's own version: load() bumps it before it fetches, and the effect would call itself. After a
    // success asking is free.
  }, [needBibleSync, paintVolKey, chapter, playerVersion]);
  // The letters' timings too are fetched only when this letter plays with the wash on; `loaded`, for the tap while
  // paused.
  const needLetterSync = !chapter && loaded && readAlongOn;
  React.useEffect(() => {
    if (needLetterSync) loadAudioSync();
    // playerVersion for the same reason as above.
  }, [needLetterSync, key, playerVersion]);

  // The recording plays the chapter beside this one: it is washed there too, and that page stands at the voice, so it
  // is right as it slides in. No glide, no hold, no pill.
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
  // The same for a letter, if it is one of the two beside this one (`nearIds`) and its offsets need no map.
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
  // Rows of another reading, a Bible chapter or a compilation belong to one recording: always part 0.
  const perAsset = !!rows && (!!chapter || rows === _altRowsFor(track) || (!!sectionKey && sectionKey === key));
  const frags = React.useMemo(() => {
    if (!rows || !rows.length) return null;
    const want = perAsset ? 0 : part;
    const only = rows.filter((f) => (f[4] || 0) === want);
    return only.length ? only : null;
    // corpusVersion: the timings are a global that lands later, and its arrival must make a render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, part, perAsset, corpusVersion]);
  // The pill's tap: lets go, and the next frame paints the line and glides to it.
  const backToVoice = React.useCallback(() => {
    _holdRelease(hold.current);
    userScrollAt.current = 0;
    lastFrag.current = -1;
  }, []);
  // The reader's hand (rule 2 above). Capture and passive, so no other handler can keep it from hearing.
  React.useEffect(() => {
    const el = _scrollerOf(mainRef);
    if (!el) return undefined;
    const mark = () => { userScrollAt.current = Date.now(); owed.current = false; _cancelGlide(glide); };
    // Listen and Continue ask for the voice: that press is no scroll, and it ends a hold.
    const press = (/** @type {any} */ e) => { if (e.target.closest('.hero-play-pill:not(.is-playing)')) backToVoice(); };
    const noPress = hearAll(el, ['click'], press), noHand = hearAll(el, ['wheel', 'touchmove', 'pointerdown', 'keydown'], mark);
    // The first key that scrolls comes here as focus (use-desktop-keyboard.js).
    const noFocus = hearAll(el, ['focusin'], (e) => { if (e.target === el) mark(); });
    window.addEventListener('vot:to-voice', backToVoice);
    return () => { noPress(); noHand(); noFocus(); window.removeEventListener('vot:to-voice', backToVoice); };
  }, [mainRef, key, backToVoice]);
  // He read ahead of the voice, looked something up and came back: the page is still his while that recording is on.
  // This effect stands before the one that lets go, so its cleanup runs first.
  React.useEffect(() => {
    const h = hold.current, at = key + ':' + chapter;
    if (_leftAhead && _leftAhead.track !== track) _leftAhead = null;
    if (_leftAhead && _leftAhead.at === at) { h.held = true; _leftAhead = null; }
    return () => { if (h.held) _leftAhead = { at, track }; };
  }, [key, chapter, track]);
  // A scroll by hand that leaves the lit line off screen holds the follow and raises the pill; one that brings it back
  // lets go.
  // Auto-scroll counts as his scrolling, and so does moving while the title is read: both hold without a pill, and
  // _follow decides once the run stands still or the first line is lit.
  const holding = active && readAlongOn && readAlongFollow;
  // Paused: the hold stands, so playing on doesn't pull the page back. Another recording, or the follow or wash turned
  // off, ends it.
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
      // Not his scroll. But with Find in the page open, whatever isn't our glide is.
      if (!auto && !h.held && Date.now() - userScrollAt.current >= USER_SCROLL_MS && (glide.current != null || !document.querySelector('.find-pill'))) return;
      if (auto || !h.range) { _holdHide(h); h.held = true; owed.current = auto; return; }
      const side = _sideOf(h.range, el);
      if (side) _holdShow(h, side); else if (h.range && !_atFound(h)) _holdRelease(h);
    };
    // The app brings him to words he asked for (a link, a mark, a search): that is his place, as if he had scrolled
    // there.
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
  // A hold kept through a pause ends when this recording leaves the bar.
  React.useEffect(() => { if (!loaded) _holdEnd(hold.current); }, [loaded]);

  // The frame loop: refs only, one binary search a frame and one paint a clause.
  React.useEffect(() => {
    if (!canHighlight()) return undefined;   // compat-floor-n2: Safari before 17.2 has no wash to draw
    if (!active || !frags || !mainRef.current) return undefined;
    if (typeof requestAnimationFrame !== 'function') return undefined;
    let id = /** @type {number | null} */ (null);
    let stopped = false;
    const tick = () => {
      id = null;
      const i = fragmentAt(frags, AudioPlayer.getPreciseTime() + LEAD_S);
      // A follow that had to stand down is made up for as soon as the scroll is free.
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

  // The store's tick: paints where no frames come, and clears when nothing plays.
  React.useEffect(() => {
    if (!canHighlight()) return undefined;
    if (!frags || !mainRef.current) {
      // not the wash of a page beside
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

  // Tap a clause, hear it. A CSS highlight has no events, so the tap goes from the point to the caret to the offset to
  // the fragment. It must not take a selection, the tap that ends one, a scroll, or a tap on a link or note. It only
  // seeks:
  // play and
  // pause stay as they are.
  // A double-tap is fullscreen: the first tap jumps at once, and the gesture (FULLSCREEN_GESTURE_EVENT) takes the jump
  // back. A second click that comes before it chains onto the first jump, so the way back still leads before the first
  // tap.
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
      // The icons' own stopPropagation is React's, which runs long after this listener, so they are named here. So is a
      // mark: its tap opens its menu or note (SelectionToolbar's routeAnnotationTap).
      if (e.target && e.target.closest
          && e.target.closest('a, button, [role="button"], [role="link"], .fn-ref, .letter-link-ref, .inline-scrip-ref, .verse-link-icon, .hl-note-icon, mark.hl-mark:not(.hl-approx)')) return;
      // Paused, a tap on a verse chooses it (verse-tap.js); Listen from here is in its menu.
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

  // Arriving at a place in what is playing moves the reading there. `seekTo` is the block's key, given for a few
  // seconds; served once, or the wash running on would be pulled back. `frags` is null unless this page's recording is
  // loaded, so a landing elsewhere moves nothing. A bar brought back at the start and not played yet keeps its place:
  // that landing is only the last visit's.
  const seekServed = React.useRef(/** @type {string | null} */ (null));
  React.useEffect(() => {
    if (!seekTo) { seekServed.current = null; return; }
    if (!frags || seekServed.current === seekTo) return;
    if (AudioPlayer.getState().restoring) { seekServed.current = seekTo; return; }
    // The block's last fragment at or before seekOffset, else its first; compared in the rows' own offsets.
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

  // Listen from here, as window.__votListenFrom: has(hlKey): is the block on this page? start(hlKey, off, play): plays
  // from the clause that holds `off`, by the host's own Listen when it isn't loaded (the landing then waits for the
  // timings).
  // Without a key,
  // from the first block on the screen. `play` starts it instead of the host's Listen (a plan's day,
  // utils/plan-mode.js).
  // Only with the wash on: the place is found in the timings, which aren't fetched otherwise. The cleanup clears the
  // slot only if it is still this page's.
  const listenOffered = typeof onListen === 'function' && readAlongOn;
  const onListenRef = React.useRef(onListen);
  onListenRef.current = onListen;
  const listenCtx = React.useRef(/** @type {{ frags: any, loaded: boolean, status: string, rows: any[] | null, part: number, perAsset: boolean, queue: any[] }} */ ({ frags: null, loaded: false, status: 'idle', rows: null, part: 0, perAsset: false, queue: [] }));
  listenCtx.current = { frags, loaded, status: st.status, rows, part, perAsset, queue: st.queue || [] };
  const pendingListen = React.useRef(/** @type {{ hlKey: string, offset: number | null, at: number, hops?: number } | null} */ (null));
  /**
   * Lands a Listen from here: a seek in the playing part, or a move of the queue to another part, starting at the
   * place.
   * 'unreachable': the queue doesn't hold that part, or the host's Listen was tried and missed; 'none': nothing at or
   * after it is timed.
   */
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
    // The place goes with the part's load: Android's player can't seek yet when it has just loaded, and would start at
    // the top.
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
          const all = /** @type {HTMLElement[]} */ ([...mainRef.current.querySelectorAll('[data-hl-key]:not(.is-beside *)')]);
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
          // This queue doesn't hold the part: the host's Listen queues the whole letter, then the landing moves once.
          pendingListen.current = { hlKey, offset: off, at: Date.now(), hops: 1 };
        } else pendingListen.current = { hlKey, offset: off, at: Date.now() };
        // Inside a plan the page's Listen is the plan's: the day from here, not the book.
        if (/** @type {() => any} */ (play || (() => listenInPlan() || /** @type {any} */ (onListenRef.current)()))() === false) pendingListen.current = null;   // refused: nothing to land
        return true;
      },
    };
    w.__votListenFrom = entry;
    return () => { if (w.__votListenFrom === entry) w.__votListenFrom = null; };
  }, [listenOffered, mainRef, letterId, hlKeyFn, offsetMapFn]);
  // The landing that start() left waiting: made once, when the recording and its timings are there.
  React.useEffect(() => {
    const p = pendingListen.current;
    // The start never came (offline, say): left waiting, it would take the next plain Listen to that old place.
    if (p && Date.now() - p.at > LISTEN_WAIT_MS) { pendingListen.current = null; return; }
    const c = listenCtx.current;
    if (!p || !loaded || !(frags || (c.rows && c.rows.length))) return;
    pendingListen.current = null;
    // a move to another part waits again; a place it can't reach says so
    const r = landRef.current(c, p);
    if (r === 'none' || r === 'unreachable') sayNotHere();
    userScrollAt.current = Date.now();
    // `track`: the host may have started the very part that was playing, and the landing must still say that it failed.
  }, [loaded, frags, rows, track, letterId, hlKeyFn, offsetMapFn, mainRef]);
  // A link's end in a letter: the voice that reads it goes to those words. Paused it stays paused, so a part that isn't
  // loaded is left alone: loading would start it.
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
  // Left waiting, it would land the next page's play here.
  React.useEffect(() => () => { pendingListen.current = null; }, [key, chapter]);

  React.useEffect(() => () => {
    _cancelGlide(glide);
    if (typeof CSS !== 'undefined' && /** @type {any} */ (CSS).highlights) {
      /** @type {any} */ (CSS).highlights.delete(HL_NAME);
    }
  }, [key]);

  return <VoicePill hold={hold} onBack={backToVoice} />;
}
