// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   restore-marker — the localStorage marker a restore (or its Undo) sets just before its first write and removes
   after its last, so a boot can tell a restore died part way (lw-data-25, audit item 9)
   ═══════════════════════════════════════════════════════════════════════
   One key for every file that reads or writes it (backup-flow.js, MergeResultSheet.jsx, merge-undo.js,
   use-restore-guard.js, use-journal-media-sweep.js; cached-store.js's LS_SKIP_LIST spells it, pinned by its gate).
   Which build wrote a marker is a field, not a shape:
     v3 (this build)       {"v":3,"at":<ms>,"by":"restore"|"undo","n":"<random>"}
     v2 (lw-data-16..24)   '<ms>:n<random>' (a restore), '<ms>:undo'
     v1 (before 12-03)     '<ms>:<Math.random()>' ('0.' after the colon): the builds that kept their copy under 'pre'
     v0                    a bare time (tests and the oldest builds)
   A v3 marker starts with '{', so no build still out there (all test /^\d+:\d/ or only that a marker is set) reads
   it as an old build's.
   The boot guard (use-restore-guard.js) removes the marker of a restore that died; the Undo sheet, which may mount
   after it, still has to see it (an old build's copy killed mid-write is told apart from a landed one only by its
   marker). removeDeadRestoreMarker keeps what it removed for this page and bootRestoreMarker hands it back, so the
   order the two run in no longer matters. A marker an OLD build's guard already removed (it booted once more before
   the update) cannot be recovered: what it leaves is exactly what a refused try leaves (copy, no note, no marker).
   Bundle b (the guard) and bundle d (the sheet) each carry a copy of this module, so what was removed is kept in
   sharedState, one object for both copies (refute-undo-1; tools/check-bundle-state.js).
   ═══════════════════════════════════════════════════════════════════════ */

import { sharedState } from './shared-state.js';

export const RESTORE_INFLIGHT_KEY = 'vot-restore-inflight';

/** The version this build writes. */
export const RESTORE_MARKER_VERSION = 3;

/** A fresh marker for a restore or an Undo. @param {'restore' | 'undo'} by @param {number} [now] */
export function newRestoreMarker(by, now = Date.now()) {
  return JSON.stringify({ v: RESTORE_MARKER_VERSION, at: now, by, n: String(Math.random()).slice(2) });
}

/**
 * Which build wrote a marker, when, and for what; null for anything else.
 * @param {string | null | undefined} s
 * @returns {{ v: number, at: number, by: 'restore' | 'undo' } | null}
 */
export function parseRestoreMarker(s) {
  if (typeof s !== 'string' || !s) return null;
  if (s.charAt(0) === '{') {
    try {
      const o = JSON.parse(s);
      if (!o || typeof o.v !== 'number' || !isFinite(o.v) || typeof o.at !== 'number' || !isFinite(o.at)) return null;
      return { v: o.v, at: o.at, by: o.by === 'undo' ? 'undo' : 'restore' };
    } catch (_e) { return null; }
  }
  const m = /^(\d+)(?::(.*))?$/.exec(s);
  if (!m) return null;
  const at = parseInt(m[1], 10);
  const tail = m[2];
  if (tail === undefined) return { v: 0, at, by: 'restore' };
  if (/^\d/.test(tail)) return { v: 1, at, by: 'restore' };
  if (tail === 'undo') return { v: 2, at, by: 'undo' };
  if (tail.charAt(0) === 'n') return { v: 2, at, by: 'restore' };
  return null;
}

/** What the boot guard removed on this page (see header), shared by every bundled copy. */
const _boot = sharedState('restore-marker', () => ({ removedAtBoot: /** @type {string | null} */ (null) }));

/** The boot guard: remove the marker of a restore that died, keeping it for this page's boot readers. @param {string} seen */
export function removeDeadRestoreMarker(seen) {
  _boot.removedAtBoot = seen;
  try { localStorage.removeItem(RESTORE_INFLIGHT_KEY); } catch (_e) { /* best-effort */ }
}

/** The marker as this page found it at boot: as it is now, or what the boot guard removed. @returns {string | null} */
export function bootRestoreMarker() {
  /** @type {string | null} */ let now = null;
  try { now = localStorage.getItem(RESTORE_INFLIGHT_KEY); } catch (_e) { /* privacy mode */ }
  return now != null ? now : _boot.removedAtBoot;
}

/** A new page (tests): nothing removed yet. */
export function forgetBootRestoreMarker() { _boot.removedAtBoot = null; }
