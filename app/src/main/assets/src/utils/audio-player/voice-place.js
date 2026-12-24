// @ts-check
/* audio-player/voice-place — the same words in another voice. Two readers never reach the same sentence at the same
   second, so a voice changed in the middle of a letter used to start it over (until 12-22). The read-along's timings
   know better: every clause of a reading is timed against the letter's own text, and every verse of a Bible chapter
   against its number, so the place in one voice names the place in the other. A reading with no timings of its own is
   placed by the share of it heard, a little early. The same timings say where the verse or the clause being read began,
   which is where Play picks a reading up again. */

import { bibleSyncGlobalFor } from '../audio-track.js';
import { lengthsReady, secondsOf } from '../audio-lengths.js';
import { onIdle } from '../on-idle.js';
import { whenLineFree } from '../opening.js';
import { loadAudioSync, loadBibleSync } from '../sync-loaders.js';
import { _chapterOfTrack } from './catalog.js';
import { _g, _manifest } from './core.js';

/** @typedef {import('../audio-player.js').Track} Track */

/** How far before a clause's onset the new voice comes in. */
const LEAD_SEC = 0.3;
/** How much earlier an estimated place starts: hearing a sentence twice beats missing one. */
const EARLY_SEC = 10;
/** The furthest a verse or clause may have begun before the place Play picks up at. */
const SAYING_SEC = 20;

/** @param {Track} track @returns {string} */
function _asset(track) {
  const tail = String((track && track.url) || '').split('/').pop() || '';
  return tail.slice(-4) === '.mp3' ? tail.slice(0, -4) : '';
}

/** A recording's clauses, [second, block, character, ...] in reading order; null without timings. @param {Track} track */
function _clauses(track) {
  const g = _g();
  const asset = _asset(track);
  const own = g.AUDIO_SYNC_ALT && g.AUDIO_SYNC_ALT[asset];
  if (own) return own;
  const key = track.key || '';
  const rows = g.AUDIO_SYNC && g.AUDIO_SYNC[key];
  const m = _manifest();
  const part = m && Array.isArray(m[key]) ? m[key].findIndex((/** @type {any} */ p) => p && p[0] === asset) : -1;
  return rows && part >= 0 ? rows.filter((/** @type {any} */ r) => (r[4] || 0) === part) : null;
}

/** A Bible chapter's verse onsets in centiseconds, 0 where unproven. @param {Track} track @param {number} chapter */
function _verses(track, chapter) {
  const [volKey, book] = String(track.key || '').split(':');
  const table = _g()[bibleSyncGlobalFor(volKey) || ''];
  const cs = table && table[book] && table[book][String(chapter)];
  return Array.isArray(cs) && cs.length ? cs : null;
}

/**
 * The share of the whole reading heard, in the new one. Null while a length is unknown.
 * @param {Track[]} from @param {number} part @param {number} at @param {Track[]} to
 */
function _byShare(from, part, at, to) {
  const old = from.map((t) => secondsOf(t.url) || 0);
  const now = to.map((t) => secondsOf(t.url) || 0);
  if (old.includes(0) || now.includes(0)) return null;
  const sum = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);
  let left = Math.max(0, ((sum(old.slice(0, part)) + at) / sum(old)) * sum(now) - EARLY_SEC);
  let i = 0;
  while (i < now.length - 1 && left >= now[i]) { left -= now[i]; i += 1; }
  return { part: i, at: left };
}

/**
 * Where a letter's other reading says what this one is saying.
 * @param {Track[]} from the reading playing, all its parts
 * @param {number} part which of them plays
 * @param {number} at its clock
 * @param {Track[]} to the reading chosen
 * @returns {{ part: number, at: number }} the top of it when nothing places it
 */
export function letterPlace(from, part, at, to) {
  const top = { part: 0, at: 0 };
  const rows = _clauses(from[part]);
  const theirs = to.map(_clauses);
  if (!rows || !rows.length || theirs.some((r) => !r || !r.length)) return _byShare(from, part, at, to) || top;
  let here = null;
  for (const r of rows) if (r[0] <= at) here = r;
  if (!here) { if (!part) return top; here = rows[0]; }
  /** @type {any} */
  let best = null;
  theirs.forEach((list, i) => {
    for (const r of list) {
      const heard = r[1] < here[1] || (r[1] === here[1] && r[2] <= here[2]);
      if (heard && (!best || r[1] > best.r[1] || (r[1] === best.r[1] && r[2] >= best.r[2]))) best = { i, r };
    }
  });
  return best ? { part: best.i, at: Math.max(0, best.r[0] - LEAD_SEC) } : top;
}

/**
 * Where another edition's recording of this chapter reads the verse this one is reading.
 * @param {Track} from @param {number} chapter @param {number} at @param {Track} to @returns {number}
 */
export function chapterPlace(from, chapter, at, to) {
  const rows = _verses(from, chapter);
  const theirs = _verses(to, chapter);
  if (!rows || !theirs) { const by = _byShare([from], 0, at, [to]); return by ? by.at : 0; }
  let v = -1;
  rows.forEach((cs, i) => { if (cs > 0 && cs / 100 <= at) v = i; });
  for (v = Math.min(v, theirs.length - 1); v >= 0; v--) if (theirs[v] > 0) return Math.max(0, theirs[v] / 100 - LEAD_SEC);
  return 0;
}

/**
 * Where the verse or clause being read at `at` began, so Play never picks a reading up in the middle of one. `at`
 * itself when the reading has no timings here, or when that was more than SAYING_SEC ago.
 * @param {Track | null | undefined} track @param {number} at seconds @returns {number}
 */
export function sayingStart(track, at) {
  const chapter = _chapterOfTrack(track);
  const rows = !track ? null : chapter ? _verses(track, chapter) : _clauses(track);
  if (!rows) return at;
  let start = 0;   // ahead of the first of them: the title, from its beginning
  for (const r of rows) { const s = chapter ? r / 100 : r[0]; if (s <= at && s > start) start = s; }
  return at - start <= SAYING_SEC ? start : at;
}

/** One recording's timings, fetched; null when they are here. @param {string} volKey */
function _timings(volKey) {
  const name = bibleSyncGlobalFor(volKey);
  return _g()[name || 'AUDIO_SYNC'] ? null : name ? loadBibleSync(volKey) : loadAudioSync();
}

const _asked = new Set();
/** A place to pick up is on show: its timings are fetched once the page stands and is idle. @param {string} volKey */
export function placesSoon(volKey) {
  if (!volKey || volKey === 'song' || _asked.has(volKey)) return;
  _asked.add(volKey);
  whenLineFree(() => { onIdle(() => { void _timings(volKey); }, { timeout: 2000 }); });
}

/**
 * The timings a switch needs, fetched. Null when they are here already (or this page can fetch none), so the switch is
 * made in the same tap.
 * @param {string[]} volKeys the Bible editions, or a letter's collection
 * @returns {Promise<void> | null}
 */
export function placesReady(volKeys) {
  const g = _g();
  if (typeof g.__makeLazyLoader !== 'function') return null;
  const jobs = volKeys.map(_timings).concat(g.AUDIO_LENGTHS ? null : lengthsReady()).filter(Boolean);
  return jobs.length ? Promise.all(jobs).then(() => undefined) : null;
}
