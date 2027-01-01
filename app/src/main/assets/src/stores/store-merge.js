/* ══════════════════════════════════════════════════════════════════════
   STORE-MERGE — 3-way merge helpers for cross-tab-safe store flushes
   ══════════════════════════════════════════════════════════════════════
   ES module. Bundled into bundle-b via _entry-b.js. No dependencies.

   WHY (STORE-1): every IDB-backed CachedStore flushes its WHOLE cache under
   one key 'v', and each tab hydrates that key once at boot and never re-reads.
   Two PWA tabs therefore clobber each other: Tab A commits X, Tab B (whose
   cache predates X) later writes its stale whole-cache and silently destroys X.
   The fix re-reads the freshly-committed IDB value before each flush and MERGES
   the local cache onto it (under a per-store navigator.locks mutex so two tabs
   can't interleave a read-modify-write). This module is the merge brain; the
   serialization + base tracking live in cached-store.js `_save`. PWA-only —
   the Android APK is a single WebView and never hits this.

   THE THREE-WAY MERGE. Last-writer-wins on a whole blob is wrong (it clobbers).
   A 2-way union is also wrong (it RESURRECTS deletes — a record the sibling
   removed reappears because we still hold it). Correct resolution needs the
   common ancestor: `base` = the IDB snapshot THIS tab last synced with (set at
   hydrate + after each merge-write). With base, ours, and theirs we can tell a
   delete ("in base, gone from theirs, we didn't touch it") apart from an
   addition ("in theirs, never in base"):

     - add / add (id in only one side)      → keep it
     - delete vs untouched                  → honor the delete (drop)
     - delete vs edit                       → keep the edit (never lose content)
     - edit vs untouched (same id both sides) → keep the edit, whatever the
                                              clocks say (dl1, below)
     - edit vs edit (same id both sides)    → newer `updated` wins

   dl1 (2026-11-04): "edit vs untouched" used to be decided by the stamps
   alone, newer wins and a tie to theirs. In ONE tab `theirs` is this tab's
   own last save, so an edit stamped no later than that save lost to it and
   the edit was gone from memory as well as disk: a device clock that steps
   back (a manual time change, a network-time correction) reverted every edit
   to a record last saved under the faster clock, and two saves of one record
   in one millisecond reverted the second. A side that is still the base copy
   now gives way to the side that changed. A record's stamp moves on every
   change its writers make, so the same stamp as the base copy means
   unchanged; a record with no stamp at all is compared whole.

   NOTE on delete-vs-edit: "keep the edit" means a record one tab DELETES while
   another tab concurrently EDITS is RESURRECTED (with the edit's content). This
   is a deliberate bias — for precious, hand-authored content, silently losing an
   edit is worse than a record reappearing — but it is a real, observable
   behavior: if you delete an entry in one tab and edit it in another, it comes
   back. (Concurrent edit of a just-deleted record is rare in single-user use.)

   Records are matched by `.id` (arrays) or object key (maps). Conflict
   resolution reads `updated` (fallback `created`); records with NO timestamp
   (e.g. immutable links — add/delete only) are treated as never-edited, so
   their deletes are always honored and their adds always kept — exactly right.

   TOTALITY. Every helper is total: it never throws and coerces null/undefined/
   wrong-typed inputs to empty. It runs in the precious write path, so a bad
   input must degrade to "merge what we can," never crash a save.
   ═══════════════════════════════════════════════════════════════════════ */

import { DiagnosticLog } from '../utils/diagnostic-log.js';
import { unpinFrom } from '../data/plan-engine.js';
import { keyIdOf } from '../utils/hl-keys.js';

/** @param {any} x @returns {any[]} */
function _arr(x) { return Array.isArray(x) ? x : []; }

/** @param {any} x @returns {Record<string, any>} */
function _obj(x) { return (x && typeof x === 'object' && !Array.isArray(x)) ? x : {}; }

/**
 * Index an array of records by `.id`. Records without an id are skipped
 * (they can't be merged identity-wise). Later duplicates overwrite earlier.
 * @param {any} x
 * @returns {Map<any, any>}
 */
function _byId(x) {
  const m = new Map();
  for (const r of _arr(x)) { if (r && r.id != null) m.set(r.id, r); }
  return m;
}

/**
 * A record's change-tracking timestamp: `updated`, else `created`, else 0.
 * @param {any} r
 * @returns {number}
 */
export function stampOf(r) {
  if (!r || typeof r !== 'object') return 0;
  if (typeof r.updated === 'number') return r.updated;
  if (typeof r.created === 'number') return r.created;
  return 0;
}

/**
 * Newer of two records by `stampOf`. Ties resolve to `theirs` (the already-
 * committed sibling value). With equal stamps the result therefore depends on
 * which copy is `theirs`: the copy of the tab that flushed first stays, and
 * swapping the arguments swaps the answer. Only distinct stamps make the
 * choice independent of the order.
 * @param {any} ours
 * @param {any} theirs
 * @returns {any}
 */
function _newer(ours, theirs) {
  return stampOf(ours) > stampOf(theirs) ? ours : theirs;
}

/**
 * Did `cur` change since `base`? Drives the delete-vs-edit decision and the
 * edit-vs-untouched one (`_resolve`).
 *   - present↔absent transitions count as changed
 *   - either timestamped → changed iff the stamp moved. dl1: it was "strictly
 *     newer", so an edit stamped under a clock set back read as untouched and a
 *     sibling's delete took it.
 *   - neither timestamped (booleans, immutable records) → structural compare
 * @param {any} base
 * @param {any} cur
 * @returns {boolean}
 */
function _changed(base, cur) {
  if (base === undefined || base === null) return !(cur === undefined || cur === null);
  if (cur === undefined || cur === null) return true;
  const bt = stampOf(base), ct = stampOf(cur);
  if (bt || ct) return ct !== bt;
  try { return JSON.stringify(base) !== JSON.stringify(cur); }
  catch (_e) { return true; }
}

/**
 * Both sides hold the record: the copy to keep (dl1, file header). A side that
 * did not change it since `base` gives way to the side that did, so this tab's
 * own edit survives its own last save whatever the clock did. Changed on both
 * sides (two tabs edited it), or no ancestor to tell by: the newer stamp, a
 * tie to theirs, as always.
 * @param {any} baseRec
 * @param {any} ours
 * @param {any} theirs
 * @returns {any}
 */
function _resolve(baseRec, ours, theirs) {
  if (baseRec !== undefined && baseRec !== null) {
    if (!_changed(baseRec, theirs)) return ours;
    if (!_changed(baseRec, ours)) return theirs;
  }
  return _newer(ours, theirs);
}

/**
 * Default per-key value resolver for `mergeMapByKey`: the changed side, else
 * the newer of ours/theirs (`_resolve`).
 * @param {any} baseVal
 * @param {any} ourVal
 * @param {any} theirVal
 * @returns {any}
 */
function _defaultValueMerge(baseVal, ourVal, theirVal) {
  return _resolve(baseVal, ourVal, theirVal);
}

/**
 * 3-way merge of two arrays of records keyed by `.id`. Preserves OUR order
 * (kept/edited records stay where they were), then appends sibling-only
 * additions. See the file header for the conflict matrix.
 *
 * @param {any} base    last-synced snapshot
 * @param {any} ours    local cache
 * @param {any} theirs  freshly-read committed state
 * @returns {any[]}     a new array
 */
export function mergeRecordsById(base, ours, theirs) {
  const B = _byId(base), T = _byId(theirs);
  /** @type {any[]} */ const out = [];
  const seen = new Set();
  // 1. Walk ours in order — keep / resolve / drop-on-honored-delete.
  for (const rec of _arr(ours)) {
    const id = rec && rec.id;
    if (id == null || seen.has(id)) continue;
    seen.add(id);
    if (T.has(id)) out.push(_resolve(B.get(id), rec, T.get(id)));    // both → the changed side, else newer
    else if (B.has(id) && !_changed(B.get(id), rec)) { /* their delete, unedited → drop */ }
    else out.push(rec);                                              // our add, or our edit beats their delete
  }
  // 2. Append sibling-only records (their adds, or their edit beats our delete).
  for (const rec of _arr(theirs)) {
    const id = rec && rec.id;
    if (id == null || seen.has(id)) continue;
    seen.add(id);
    if (B.has(id) && !_changed(B.get(id), rec)) { /* our delete, unedited → drop */ }
    else out.push(rec);
  }
  return out;
}

/**
 * 3-way merge of two plain objects keyed by property. A key present in BOTH
 * ours and theirs is resolved by `valueMerge(baseVal, ourVal, theirVal)`
 * (default: newer by `updated`). Add/delete/edit semantics mirror
 * `mergeRecordsById`. Used for keyed-record maps (notes), segment-bucket maps
 * (annotations — pass a bucket value-merge).
 *
 * subMerge (STOR1): when the value is itself a mergeable SUB-COLLECTION (the
 * annotation segment buckets), a key present on only one side is NOT a
 * whole-bucket delete-vs-edit — it means "every member on the absent side is
 * gone". In that mode we run `valueMerge` over the UNION of keys with each
 * absent side coerced to undefined (→ the value-merge reads it as empty), so a
 * member the local tab deleted is honored even when a sibling concurrently
 * edited the same bucket — instead of resurrecting the whole bucket (and our
 * just-deleted segment with it). A bucket that merges to empty is pruned. Flat
 * scalar maps (notes) keep the default
 * key-presence semantics, where delete-vs-edit deliberately resurrects.
 *
 * @param {any} base
 * @param {any} ours
 * @param {any} theirs
 * @param {(baseVal: any, ourVal: any, theirVal: any) => any} [valueMerge]
 * @param {boolean} [subMerge] treat values as mergeable sub-collections (see above)
 * @returns {Record<string, any>}
 */
export function mergeMapByKey(base, ours, theirs, valueMerge, subMerge) {
  const B = _obj(base), O = _obj(ours), T = _obj(theirs);
  const merge = valueMerge || _defaultValueMerge;
  /** @type {Record<string, any>} */ const out = {};
  if (subMerge) {
    for (const k of new Set([...Object.keys(B), ...Object.keys(O), ...Object.keys(T)])) {
      const merged = merge((k in B) ? B[k] : undefined, (k in O) ? O[k] : undefined, (k in T) ? T[k] : undefined);
      const empty = merged == null || (Array.isArray(merged) ? merged.length === 0 : Object.keys(merged).length === 0);
      if (!empty) out[k] = merged;
    }
    return out;
  }
  for (const k of Object.keys(O)) {
    if (k in T) out[k] = merge((k in B) ? B[k] : undefined, O[k], T[k]);   // both → resolve
    else if ((k in B) && !_changed(B[k], O[k])) { /* their delete, unedited → drop */ }
    else out[k] = O[k];                                                    // our add / our edit beats delete
  }
  for (const k of Object.keys(T)) {
    if (k in O) continue;
    if ((k in B) && !_changed(B[k], T[k])) { /* our delete, unedited → drop */ }
    else out[k] = T[k];                                                    // their add / their edit beats delete
  }
  return out;
}

/**
 * Order-preserving union of two string arrays (dedup, ours-first). For
 * journal-index buckets — derived `entryId[]` lists with no per-id timestamp,
 * so additions from either tab are unioned. A stale id (an entry the sibling
 * deleted) may linger but is cosmetic and self-heals on the next reindex of
 * that entry; never losing a real reference is the safer bias for a derived
 * index that drives "N entries reference this" chips.
 *
 * @param {any} ours
 * @param {any} theirs
 * @returns {string[]}
 */
export function unionStrings(ours, theirs) {
  /** @type {string[]} */ const out = [];
  const seen = new Set();
  for (const x of _arr(ours).concat(_arr(theirs))) {
    if (!seen.has(x)) { seen.add(x); out.push(x); }
  }
  return out;
}

/* ─── Pre-built per-store strategies (passed as opts.crossTabMerge) ───
   Each takes (base, ours, theirs) and returns the merged whole-cache value
   in that store's native shape, so cached-store can assign it straight back
   to `_cache`. */

/* Reading plan runs (vot-reading-plans, mw18). */
/** What reading alone changes in a run: its reads by date, those made outside it (reading-plan-store.js noteRead), those taken back. */
const READ_FIELDS = new Set(['ticks', 'own', 'held', 'updated']);
/** Nothing but reading happened to this copy since the base. @param {any} base @param {any} run */
const onlyRead = (base, run) => Object.keys({ ...base, ...run }).every((k) => READ_FIELDS.has(k) || JSON.stringify(base[k]) === JSON.stringify(run[k]));
/** The readings either copy knows of outside the plan, the later date of each; one a side took out since the base (it counts now) stays out. */
function mergeOwn(/** @type {any} */ base, /** @type {any} */ a, /** @type {any} */ b) {
  /** @type {Record<string, string>} */ const own = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!(k in base) || (k in a && k in b)) own[k] = !(k in b) || a[k] > b[k] ? a[k] : b[k];
  }
  return own;
}
/**
 * Cross-tab merge: records by id (the newer copy of a run wins, deletions
 * honoured), then the ticks of both copies merge three ways against the base:
 * a chapter read in one tab is never lost to a pace change made in another,
 * and one un-marked in one tab (C4) stays un-marked unless the other tab
 * changed it too. A newer copy that was only read in takes nothing else back: a
 * plan paused, stopped or given a new pace in one tab stays so when a tab left
 * open from before reads a chapter. A spread-out plan's pinned rest days (`rested`, kept by a
 * change of target or days) stay when only one copy has them: the other copy
 * was written before the change, or by a build that never wrote the field (the
 * app never deletes it, so a copy without it never had it). A read the merge
 * takes from or adds to the copy whose pins it keeps, dated before they end,
 * cuts them from that date, as that change does on the copy itself (unpinFrom).
 * @param {any} base @param {any} ours @param {any} theirs
 * @returns {any[]}
 */
export function mergePlanStore(base, ours, theirs) {
  const merged = mergeRecordsById(base, ours, theirs);
  const byId = (/** @type {any} */ arr) => new Map((Array.isArray(arr) ? arr : []).filter((/** @type {any} */ r) => r && typeof r.id === 'string').map((r) => [r.id, r]));
  const B = byId(base), O = byId(ours), T = byId(theirs);
  return merged.map((/** @type {any} */ r) => {
    const o = O.get(r && r.id), t = T.get(r && r.id);
    if (!o || !t) return r;
    const rt = r.ticks || {}, was = B.get(r.id);
    let other = r === o ? t : o;
    if (was && _changed(was, o) && _changed(was, t) && onlyRead(was, r) && !onlyRead(was, other)) [r, other] = [{ ...other, updated: r.updated }, r];
    if (o.own || t.own) r = { ...r, own: mergeOwn((was || {}).own || {}, o.own || {}, t.own || {}) };
    // plan-own r7: the counting choice (countAnywhere) is the side's that changed it since the base, as a field of its
    // own: a stale tab's later tick makes its copy the newer record, which must not take back a switch turned elsewhere.
    const bRec = B.get(r.id);
    if (bRec) {
      const bv = bRec.countAnywhere, ov = o.countAnywhere, tv = t.countAnywhere;
      const pick = ov !== bv && tv === bv ? ov : tv !== bv && ov === bv ? tv : r.countAnywhere;
      if (pick !== r.countAnywhere) {
        r = { ...r };
        if (typeof pick === 'boolean') r.countAnywhere = pick; else delete r.countAnywhere;
      }
    }
    const b = (B.get(r.id) || {}).ticks || {}, ot = o.ticks || {}, tt = t.ticks || {};
    /** @type {Record<string, string>} */
    const ticks = {};
    for (const k of new Set([...Object.keys(ot), ...Object.keys(tt)])) {
      // In the base and missing from either side: that side un-marked it, and it stays un-marked (C4) unless the
      // other side changed it too: read it again on a new day (taken back, then read). A read is never lost to that.
      if (k in b && (!(k in ot) || !(k in tt))) {
        const kept = k in ot ? ot[k] : tt[k];
        if (kept !== b[k]) ticks[k] = kept;
        continue;
      }
      if (!(k in ot) || !(k in tt) || ot[k] === tt[k]) ticks[k] = k in ot ? ot[k] : tt[k];
      // Both hold it, dated apart: the side that dated it anew since the base (a read taken back and read again),
      // else (both did, or no base) the copy the merge keeps, as for the record. Never the argument position: which
      // tab saves second must not pick the date (merge order, review 11-26).
      else if (k in b && ot[k] === b[k]) ticks[k] = tt[k];
      else if (k in b && tt[k] === b[k]) ticks[k] = ot[k];
      else ticks[k] = k in rt ? rt[k] : ot[k];
    }
    const src = r.rested ? r : o.rested ? o : t.rested ? t : null;
    if (!src) return { ...r, ticks };
    if (typeof src.rested.until !== 'string') return { ...r, ticks, rested: src.rested };   // a broken field: a cut would make it live
    // The pins were judged against the reads of the copy that holds them. A read the merge took away from it (the other
    // copy's untick or "Not read yet"), one it gained, or one dated anew (the other copy's "I read it on…" or a read it
    // made before it had the pins), dated before the pins end, cuts them from that date, as the change itself does on a
    // copy that has them (unpinFrom, which keeps the days off): the older pins never come back over it. A read dated on
    // or after the day they end changes nothing, and a read this copy took back itself is already cut (or was taken
    // back before it pinned, so its pins never counted it). A read the other copy ADDS can only have been dated back
    // over the pins if that copy changed on or after the day they end; one last saved before that day made its reads
    // before the pins (offline, say), and cutting for them would judge those days against the new target, a past
    // neither copy showed: the pins, this copy's own past, stay.
    const st = src.ticks || {};
    if (src !== r) other = src === o ? t : o;
    const [y, mo, d] = src.rested.until.split('-').map(Number);
    const after = typeof other.updated === 'number' && other.updated >= new Date(y, mo - 1, d).getTime();
    /** @type {(string | undefined)[]} */ const moved = [];
    for (const k of new Set([...Object.keys(st), ...Object.keys(ticks)])) {
      if (st[k] === ticks[k]) continue;
      if (k in st) moved.push(st[k], ticks[k]); else if (after) moved.push(ticks[k]);
    }
    return unpinFrom({ ...r, ticks, rested: src.rested }, moved);
  });
}

/** Bare id-bearing arrays: bookmarks, links. */
export function mergeArrayStore(base, ours, theirs) {
  return mergeRecordsById(base, ours, theirs);
}

/** `{ list: Record[] }` wrappers: journal, journal-notebooks, notebooks. */
export function mergeListStore(base, ours, theirs) {
  return { list: mergeRecordsById(_obj(base).list, _obj(ours).list, _obj(theirs).list) };
}

/** One text changed in two windows: both changes in it, or null where they touch the same words. @param {string} was @param {string} ours @param {string} theirs */
function _mergeText(was, ours, theirs) {
  const cut = (/** @type {string} */ x) => {
    const most = Math.min(was.length, x.length);
    let head = 0, tail = 0;
    while (head < most && was[head] === x[head]) head++;
    while (tail < most - head && was[was.length - 1 - tail] === x[x.length - 1 - tail]) tail++;
    return { from: head, to: was.length - tail, put: x.slice(head, x.length - tail) };
  };
  let a = cut(ours), z = cut(theirs);
  if (z.to <= a.from && z.from < a.from) [a, z] = [z, a];
  if (a.from === z.from && a.to === z.to) {   // the same place: what both wrote there is there once
    const put = z.put.includes(a.put) ? z.put : a.put.includes(z.put) ? a.put : a.from === a.to ? a.put + z.put : null;
    return put === null ? null : was.slice(0, a.from) + put + was.slice(a.to);
  }
  return a.to <= z.from ? was.slice(0, a.from) + a.put + was.slice(a.to, z.from) + z.put + was.slice(z.to) : null;
}

/** One part changed in two windows, or null where they changed the same words. @param {any} was @param {any} ours @param {any} theirs */
function _mergePart(was, ours, theirs) {
  const out = { ...ours };
  for (const f of ['text', 'cite', 'caption']) {
    const b = (was && was[f]) || '', o = ours[f] || '', t = theirs[f] || '';
    if (t === b || o === t) continue;
    const both = _mergeText(b, o, t);
    if (both === null && !o.includes(t) && !t.includes(o)) return null;
    out[f] = both !== null ? both : o.includes(t) ? o : t;
  }
  return out;
}

/**
 * A journal entry's parts, written in two windows (break2, 2026-12-24): each part goes to the side that changed it, what
 * either wrote new stays where it was written, and one part changed in both holds both changes; where they changed the
 * same words, theirs stands below ours.
 * Nothing new from theirs: `ours` itself.
 * @param {any} base @param {any} ours @param {any} theirs
 * @returns {any[]}
 */
export function mergeParts(base, ours, theirs) {
  const B = _byId(base), O = _byId(ours), T = _byId(theirs), str = JSON.stringify;
  const kept = (/** @type {any} */ id, /** @type {any} */ cur) => B.has(id) && str(B.get(id)) === str(cur);   // as it was
  /** @type {any[]} */ const out = [];
  for (const o of _arr(ours)) {
    const t = T.get(o.id);
    if (!t) { if (!kept(o.id, o)) out.push(o); }
    else if (str(o) === str(t) || kept(o.id, t)) out.push(o);
    else if (kept(o.id, o)) out.push(t);
    else {
      const both = _mergePart(B.get(o.id), o, t);
      if (both) out.push(both); else out.push(o, { ...t, id: t.id + '_' + Date.now().toString(36) });
    }
  }
  _arr(theirs).forEach((t, i, all) => {
    if (O.has(t.id) || kept(t.id, t)) return;
    const over = i ? out.findIndex((p) => p.id === all[i - 1].id) : -1;
    out.splice(i && over < 0 ? out.length : over + 1, 0, t);
  });
  return str(out) === str(ours) ? ours : out;
}

/** The words of an entry, { title, blocks }, as mergeParts merges them. @param {any} base @param {any} ours @param {any} theirs */
export function mergeWords(base, ours, theirs) {
  return { title: (ours.title || '') === (base.title || '') ? theirs.title : ours.title, blocks: mergeParts(base.blocks, ours.blocks, theirs.blocks) };
}

/**
 * The journal `here` without the entries that `there` deleted ('*': all of them) after they were last written. One that `here`
 * knows to have been deleted after that, and holds all the same, was put back: it stays. (An entry written after "Delete all my
 * data" is not one that was put back, though '*' names it too.)
 * @param {any} here @param {any} there @param {(id: string) => boolean} [only]
 */
export function withoutDeleted(here, there, only) {
  const at = (/** @type {any} */ j, /** @type {string} */ id) => { const g = _obj(_obj(j).gone); return Math.max(g[id] || 0, g['*'] || 0); };
  return { ..._obj(here), list: _arr(_obj(here).list).filter((r) => !(r && at(there, r.id) > 0 && at(there, r.id) >= stampOf(r) && !(at(here, r.id) && at(here, r.id) >= stampOf(r)) && (!only || only(r.id)))) };
}

/** What either of two journals says was deleted: the last fifty, each with the later of its two times. Null when there is none.
 *  @param {any} a @param {any} b @returns {{ gone: Record<string, number> } | null} */
export function goneOf(a, b) {
  /** @type {Record<string, number>} */ const out = { ..._obj(_obj(a).gone) };
  for (const [id, at] of Object.entries(_obj(_obj(b).gone))) out[id] = Math.max(at, out[id] || 0);
  const last = Object.entries(out).sort((x, y) => y[1] - x[1]).slice(0, 50);
  return last.length ? { gone: Object.fromEntries(last) } : null;
}

/** The journal: `{ list: entry[] }`, where an entry changed in two windows keeps what was written in each. `gone` is what
 *  either window deleted, and when (journal-store.js remove): the last fifty. An entry deleted here after the other window last
 *  wrote in it stays deleted, though this window had not seen those words (12-27): its photos had gone with it. */
export function mergeJournalStore(base, ours, theirs) {
  const B = _byId(_obj(base).list), O = _byId(_obj(ours).list), T = _byId(_obj(theirs).list);
  return { ...goneOf(theirs, ours), list: mergeListStore(base, ours, withoutDeleted(theirs, ours, (id) => B.has(id) && !O.has(id))).list.map((/** @type {any} */ r) => {
    const b = B.get(r.id), o = O.get(r.id), t = T.get(r.id);
    if (!b || !o || !t || !_changed(b, o) || !_changed(b, t)) return r;
    // Newer than either: a window that holds one of the two has to see that this is another.
    return { ...r, ...mergeWords(b, o, t), updated: Math.max(stampOf(o), stampOf(t)) + 1 };
  }) };
}

/** Keyed record maps with `updated`: notes. */
export function mergeMapStore(base, ours, theirs) {
  return mergeMapByKey(base, ours, theirs);
}

/* A COPY THE READER PICKED (Your data, "Before a restore"; review of batch 50). After a mistaken Replace he goes on writing
   in an old version of an entry; that one is the newer, so the words he had before the restore stayed in the copy. There
   is no ancestor to merge by: what stands in the entry stays as it is, and only words it does not hold are put in. */
const WORDS = ['text', 'cite', 'caption'];
const TEXTY = new Set(['p', 'h2', 'quote']);
/** @param {any} p */
const _words = (p) => WORDS.map((f) => String(p[f] || '').trim());
/** Every word of `a` stands in `b`. @param {any} a @param {any} b */
const _within = (a, b) => { const B = _words(b); return _words(a).every((w, i) => B[i].includes(w)); };
/** What a part is besides its words: the photo, the card. @param {any} p @returns {string} */
const _thing = (p) => (TEXTY.has(p.type) ? '' : p.mediaId || JSON.stringify({ ...p, id: '', text: '', cite: '', caption: '' }));

/**
 * One entry with the words of its picked copy put back: `ours` itself when it holds them all.
 * @param {any} ours @param {any} theirs @param {Set<string> | null} [media] the photos and recordings there are
 */
function _putBack(ours, theirs, media) {
  const out = _arr(ours.blocks).filter(Boolean), stamp = '_' + Date.now().toString(36);
  const squeeze = (/** @type {any} */ p) => _words(p).join('').replace(/\s+/g, '');
  const run = (/** @type {any[]} */ parts) => parts.map(squeeze).join('');   // a paragraph split or joined since still stands
  const often = (/** @type {string} */ all, /** @type {string} */ s) => all.split(s).length - 1;
  const own = _byId(theirs.blocks), was = run(_arr(theirs.blocks).filter(Boolean));
  let all = run(out);
  let title = ours.title, at = 0, more = false, prev = '', over = '';
  for (const t of _arr(theirs.blocks)) {
    if (!t || (t.mediaId && media && !media.has(t.mediaId))) continue;
    over = prev; prev = squeeze(t);
    const i = out.findIndex((p) => p.id === t.id), o = out[i];
    const same = !!o && (_thing(o) === _thing(t) || (!TEXTY.has(t.type) && !t.mediaId && o.type === t.type));
    if (same && _within(t, o)) { at = i + 1; continue; }
    const grew = same && _within(o, t);
    // A photo is there once: another caption stands under it. Enter stays in the paragraph, so one paragraph is often the
    // whole entry: the lines both begin with are there once.
    const put = same && !grew && t.mediaId ? { id: t.id, type: 'p', text: t.caption }
      : same && !grew && t.type === 'p' ? { ...t, text: _rest(o.text, t.text) } : t;
    // One that stands for a part of its own in the copy is not this one: a divider or an "Amen." comes more than once.
    const j = out.findIndex((p) => _thing(p) === _thing(put) && _words(p).join('\n') === _words(put).join('\n') && (p.id === t.id || !own.has(p.id) || !(_within(own.get(p.id), p) || _within(p, own.get(p.id)))));
    if (j >= 0) { at = j + 1; continue; }
    const s = squeeze(put);
    // Joined to the one above it, or long enough not to stand in other words by chance, and there as often as in the copy:
    // a heading or a prayer comes every day.
    if (TEXTY.has(put.type) && (!s || (s.length >= 20 && often(all, s) >= often(was, s)) || (over && out.some((p) => squeeze(p).includes(over + prev))))) { if (same) at = i + 1; continue; }
    more = true;
    if (grew) { out[i] = { ...o }; for (const f of WORDS) if (t[f]) out[i][f] = t[f]; all = run(out); at = i + 1; continue; }
    all += '\n' + s;
    if (o) at = i + 1;
    out.splice(at++, 0, o ? { ...put, id: t.id + stamp } : put);
  }
  const named = String(theirs.title || '').trim(), is = String(ours.title || '').trim();
  if (named && !is.includes(named) && !out.some((p) => TEXTY.has(p.type) && _words(p)[0] === named)) {
    more = true;
    if (named.includes(is)) title = theirs.title; else out.unshift({ id: ours.id + stamp, type: 'h2', text: named });
  }
  const notebookIds = _books(ours, theirs);
  return more || notebookIds ? { ...ours, title, blocks: out, ...(notebookIds ? { notebookIds } : null), updated: stampOf(ours) + 1 } : ours;
}

/** The notebooks of both, or null when ours has them all. @param {any} o @param {any} t */
const _books = (o, t) => { const is = _arr(o.notebookIds), all = [...new Set([...is, ..._arr(t.notebookIds)])]; return all.length > is.length ? all : null; };
/** What `was` says after the lines it begins with as `is` does. @param {any} is @param {any} was */
const _rest = (is, was) => { const I = String(is || '').split('\n'), W = String(was || '').split('\n'); let n = 0; while (n < W.length && n < I.length && W[n].trim() === I[n].trim()) n++; return W.slice(n).join('\n').trim(); };

/** The journal with a picked copy: as mergeListStore, and an entry written in since gets back the words it lacks.
 *  @param {any} ours @param {any} theirs @param {Set<string> | null} [media] */
export function putBackJournal(ours, theirs, media) {
  const O = _byId(_obj(ours).list), T = _byId(_obj(theirs).list);
  return { list: mergeListStore(null, ours, theirs).list.map((/** @type {any} */ r) => {
    const t = T.get(r.id);
    return t && t !== r && O.get(r.id) === r ? _putBack(r, t, media) : r;
  }) };
}

/** The notes with a picked copy: a note written in since holds the words of both. @param {any} ours @param {any} theirs */
export function putBackNotes(ours, theirs) {
  return mergeMapByKey(null, ours, theirs, (_b, o, t) => {
    const r = _resolve(null, o, t), is = String((o && o.body) || '').trim(), was = String((t && t.body) || '').trim();
    if (r !== o) return r;
    const notebookIds = _books(o, t), rest = _rest(is, was), add = is.includes(was) || ('\n' + is + '\n').includes('\n' + rest + '\n') ? '' : rest;
    if (!add && !notebookIds) return r;
    return { ...o, ...(notebookIds ? { notebookIds } : null), body: !add ? o.body : was.includes(is) ? t.body : o.body + '\n\n' + add, updated: stampOf(o) + 1 };
  });
}

/** Notes: as above, and a note whose words changed in two windows keeps the words of both. */
export function mergeNotesStore(base, ours, theirs) {
  return mergeMapByKey(base, ours, theirs, (b, o, t) => {
    const r = _resolve(b, o, t);
    if (!b || !_changed(b, o) || !_changed(b, t) || o.body === t.body) return r;
    const was = b.body || '', a = o.body || '', c = t.body || '', body = _mergeText(was, a, c);
    return { ...r, body: body === null ? r.body + '\n\n' + (r === o ? c : a) : body, updated: Math.max(stampOf(o), stampOf(t)) + 1 };
  });
}

/** Annotations: `{ hlKey: Annotation[] }` — merge buckets by segment id.
    subMerge=true (STOR1): a bucket the local tab emptied (deleting its last
    segment → the hlKey is removed) merges member-wise against base instead of
    being resurrected whole by a sibling's concurrent edit to the same hlKey. */
export function mergeAnnotationsStore(base, ours, theirs) {
  return mergeMapByKey(base, ours, theirs, function (b, o, t) { return mergeRecordsById(b, o, t); }, true);
}

/* ─── The reading history and the tallies (dl2, 2026-11-04) ─────────────
   vot-history, vot-reading-stats, vot-reading-streak and vot-journal-stats
   saved their whole value blind. Each tab loads it once, at boot, so a second
   tab's save wrote the copy it had loaded over everything the first had saved
   since: the visits it recorded, the words it credited, the reading days and
   the journal count. Each merges here the way its writers change it: the
   history as a log (a visit either tab added stays; one either tab removed, a
   clear or the cap, goes), a total as the stored total plus what this tab
   added to it since the base, a streak from both tabs' latest days.
   With no base there is no telling what this tab added, so each keeps this
   tab's copy, the old blind write (a total merged without its ancestor would
   count the stored copy twice). A store saves only once it has loaded, and
   loading sets the base, so that is a test store forced 'loaded'. In one tab
   the stored copy is the base, and every merge here returns this tab's copy. */

/** The most visits the history keeps (history-store.js add). */
const HISTORY_CAP = 2000;
/** The day buckets and in-progress places the words-read ledger keeps (reading-stats-store.js). */
const STATS_MAX_DAYS = 400;
const STATS_MAX_SAMPLES = 50;
const STATS_MAX_PROGRESS = 50;

/** A finite, non-negative number, else 0 (reading-stats-store.js _count). @param {any} x @returns {number} */
function _tally(x) {
  const n = (typeof x === 'number' || typeof x === 'string') ? Number(x) : NaN;
  return isFinite(n) && n > 0 ? n : 0;
}

/** The stored total plus what this tab added since the base. @param {any} b @param {any} o @param {any} t */
function _addedTo(b, o, t) {
  return Math.max(0, _tally(t) + (_tally(o) - _tally(b)));
}

/** @param {any} x @returns {boolean} */
function _isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

/** @param {any} v @returns {string} */
function _json(v) {
  try { return JSON.stringify(v); } catch (_e) { return String(v); }
}

/**
 * A recent-nav item's identity: the tuple RecentNavStore.add dedups by (one place reads it, so a merge and the
 * store can never disagree on what counts as the same item). Two books' "introduction" are two (hl-keys.js keyIdOf).
 * @param {any} x @returns {string}
 */
export function recentNavSig(x) {
  const o = x && typeof x === 'object' ? x : {};
  return JSON.stringify({ kind: o.kind, bookId: o.bookId, chapter: o.chapter, letterId: o.letterId, entryId: keyIdOf(o.entryId, o.volKey) });
}

/** Cap RecentNavStore.add keeps. */
const RECENT_NAV_CAP = 30;

/**
 * vot-recent-nav (newest first, capped at 30; lw-data-8). Every navigation rewrote the whole list from the
 * window's own copy, so two windows dropped each other's recents. Keyed by recentNavSig: an item either window
 * holds is kept, at its later visit; one this window held at the base and the other dropped (its cap) goes, as
 * does one the other window still holds at the base visit after this window dropped it.
 * @param {any} base @param {any} ours @param {any} theirs
 * @returns {any[]}
 */
export function mergeRecentNavStore(base, ours, theirs) {
  if (!Array.isArray(theirs)) return _arr(ours);
  /** @param {any} list */
  const byKey = (list) => { /** @type {Map<string, any>} */ const m = new Map(); for (const x of _arr(list)) { const k = recentNavSig(x); if (!m.has(k)) m.set(k, x); } return m; };
  const Bm = byKey(base), Om = byKey(ours), Tm = byKey(theirs);
  /** @type {any[]} */ const out = [];
  for (const [k, o] of Om) {
    const t = Tm.get(k);
    if (t !== undefined) out.push(_visitTs(t) > _visitTs(o) ? t : o);
    else if (!(Bm.has(k) && _visitTs(Bm.get(k)) === _visitTs(o))) out.push(o);   // else: the other window dropped it
  }
  for (const [k, t] of Tm) {
    if (Om.has(k)) continue;
    if (!(Bm.has(k) && _visitTs(Bm.get(k)) === _visitTs(t))) out.push(t);          // else: this window dropped it
  }
  // Stable: equal times keep this window's order first.
  return out.map((x, i) => [x, i]).sort((a, b) => (_visitTs(b[0]) - _visitTs(a[0])) || (a[1] - b[1])).map((p) => p[0]).slice(0, RECENT_NAV_CAP);
}

/** A visit's identity: what was read, and when. @param {any} e @returns {string} */
function _visitId(e) {
  if (e && typeof e === 'object') return 'v\u0000' + String(e.type) + '\u0000' + String(e.key) + '\u0000' + String(e.ts);
  return 'j\u0000' + _json(e);
}

/** @param {any} e @returns {number} */
function _visitTs(e) {
  return (e && typeof e === 'object' && typeof e.ts === 'number' && isFinite(e.ts)) ? e.ts : 0;
}

/**
 * vot-history (newest first, capped). A visit either tab added is kept; one the
 * other tab no longer holds (its clear, or the cap) goes. This tab's list keeps
 * its order and the other tab's visits are woven in by time, so one tab alone
 * gets back exactly what it wrote.
 * @param {any} base @param {any} ours @param {any} theirs
 * @returns {any[]}
 */
export function mergeHistoryStore(base, ours, theirs) {
  if (!Array.isArray(base) || !Array.isArray(theirs)) return _arr(ours);   // nothing stored yet: this tab's copy
  const inBase = new Set(base.map(_visitId));
  const inOurs = new Set(_arr(ours).map(_visitId));
  const inTheirs = new Set(_arr(theirs).map(_visitId));
  /** @type {any[]} */ const mine = [];
  for (const e of _arr(ours)) {
    const id = _visitId(e);
    if (!inBase.has(id) || inTheirs.has(id)) mine.push(e);                        // else: the other tab removed it
  }
  /** @type {any[]} */ const added = [];
  for (const e of _arr(theirs)) {
    const id = _visitId(e);
    if (!inOurs.has(id) && !inBase.has(id)) added.push(e);                        // the other tab's visit
  }
  if (!added.length) return mine.slice(0, HISTORY_CAP);
  /** @type {any[]} */ const out = [];
  let i = 0, j = 0;
  while ((i < mine.length || j < added.length) && out.length < HISTORY_CAP) {
    if (j >= added.length || (i < mine.length && _visitTs(mine[i]) >= _visitTs(added[j]))) out.push(mine[i++]);
    else out.push(added[j++]);
  }
  return out;
}

/** How many times each item occurs, by its JSON. @param {any} x @returns {Map<string, number>} */
function _counted(x) {
  /** @type {Map<string, number>} */ const m = new Map();
  for (const s of _arr(x)) { const k = _json(s); m.set(k, (m.get(k) || 0) + 1); }
  return m;
}

/**
 * A rolling window of samples, merged as a multiset: the stored ones less those
 * this tab dropped since the base (trimmed off the front, or a reset), then the
 * ones this tab added. In one tab that is this tab's own list.
 * @param {any} b @param {any} o @param {any} t
 * @returns {any[]}
 */
function _mergeSamples(b, o, t) {
  const B = _counted(b), O = _counted(o);
  /** @type {Map<string, number>} */ const dropped = new Map();
  for (const [k, n] of B) { const d = n - (O.get(k) || 0); if (d > 0) dropped.set(k, d); }
  /** @type {any[]} */ const out = [];
  for (const s of _arr(t)) {
    const k = _json(s), d = dropped.get(k) || 0;
    if (d > 0) dropped.set(k, d - 1); else out.push(s);
  }
  for (const s of _arr(o)) {
    const k = _json(s), n = B.get(k) || 0;
    if (n > 0) B.set(k, n - 1); else out.push(s);   // this tab's own new sample
  }
  return out;
}

/**
 * A set of strings three ways: kept when either side has it, unless the base
 * had it and either side has let it go (mergePlanStore's ticks, the same rule).
 * @param {any} b @param {any} o @param {any} t
 * @returns {string[]}
 */
function _mergeStringSet(b, o, t) {
  const B = new Set(_arr(b)), O = new Set(_arr(o)), T = new Set(_arr(t));
  return unionStrings(o, t).filter((x) => !(B.has(x) && (!O.has(x) || !T.has(x))));
}

/**
 * Kept playlists (audio library songSets), three ways by key: a set either tab kept stays, one either tab took off
 * (it was in the base) goes, and a set both have takes the side that changed it since the base, else the later
 * `at`. Newest first.
 * @param {unknown} b @param {unknown} o @param {unknown} t @returns {any[]}
 */
function _mergeSongSets(b, o, t) {
  /** @param {unknown} x @returns {Map<string, any>} */
  const byKey = (x) => new Map(_arr(x).filter((r) => r && typeof r.k === 'string').map((r) => [r.k, r]));
  const B = byKey(b), O = byKey(o), T = byKey(t);
  /** @type {any[]} */
  const out = [];
  for (const k of new Set([...O.keys(), ...T.keys()])) {
    const ob = O.get(k), th = T.get(k), was = B.get(k);
    if (was && (!ob || !th)) continue;                       // taken off in one tab
    if (!ob || !th) { out.push(ob || th); continue; }        // kept in one tab
    if (was && !_changed(was, th)) out.push(ob);
    else if (was && !_changed(was, ob)) out.push(th);
    else out.push(_tally(ob.at) >= _tally(th.at) ? ob : th);
  }
  return out.sort((x, y) => _tally(y.at) - _tally(x.at));
}

/** One in-progress place: the side that touched it since the base, else the later touch. @param {any} b @param {any} o @param {any} t */
function _progressMerge(b, o, t) {
  if (b !== undefined && b !== null) {
    if (!_changed(b, t)) return o;
    if (!_changed(b, o)) return t;
  }
  return _tally(o && o.t) >= _tally(t && t.t) ? o : t;
}

/**
 * vot-reading-stats. Totals and each day's words: the stored figure plus what
 * this tab credited since the base. Pace samples: the stored ones and this tab's
 * new ones, the last 50. In-progress places merge by item, the latest 50 kept.
 * @param {any} base @param {any} ours @param {any} theirs
 * @returns {any}
 */
export function mergeReadingStatsStore(base, ours, theirs) {
  if (!_isObj(base) || !_isObj(theirs)) return ours;   // nothing stored yet: this tab's copy
  const B = _obj(base), O = _obj(ours), T = _obj(theirs);
  /** @type {Record<string, any>} */ const out = Object.assign({}, T, O);
  for (const f of ['totalWordsRead', 'totalActiveMs', 'totalCompletions', 'rereads']) out[f] = _addedTo(B[f], O[f], T[f]);
  const bd = _obj(B.wordsByDay), od = _obj(O.wordsByDay), td = _obj(T.wordsByDay);
  /** @type {Record<string, number>} */ const days = {};
  for (const d of new Set([...Object.keys(od), ...Object.keys(td)])) {
    const n = _addedTo(bd[d], od[d], td[d]);
    if (n > 0) days[d] = n;
  }
  const dayKeys = Object.keys(days).sort();   // YYYY-MM-DD sorts by date
  for (let i = 0; i < dayKeys.length - STATS_MAX_DAYS; i++) delete days[dayKeys[i]];
  out.wordsByDay = days;
  out.wpmSamples = _mergeSamples(B.wpmSamples, O.wpmSamples, T.wpmSamples).slice(-STATS_MAX_SAMPLES);
  const progress = mergeMapByKey(B.progress, O.progress, T.progress, _progressMerge);
  const items = Object.keys(progress);
  if (items.length > STATS_MAX_PROGRESS) {
    items.sort((a, z) => _tally(progress[a] && progress[a].t) - _tally(progress[z] && progress[z].t));
    for (let k = 0; k < items.length - STATS_MAX_PROGRESS; k++) delete progress[items[k]];
  }
  out.progress = progress;
  if (Array.isArray(O.milestonesUnlocked) || Array.isArray(T.milestonesUnlocked)) out.milestonesUnlocked = _mergeStringSet(B.milestonesUnlocked, O.milestonesUnlocked, T.milestonesUnlocked);
  return out;
}

/** A stored YYYY-MM-DD day, or '' for none. @param {any} d @returns {string} */
function _day(d) { return typeof d === 'string' ? d : ''; }

/** Whole local days from d1 to d2 (journal-stats-store.js _jrnDaysBetween). @param {string} d1 @param {string} d2 */
function _daysApart(d1, d2) {
  return Math.round((new Date(d2 + 'T00:00:00').getTime() - new Date(d1 + 'T00:00:00').getTime()) / 86400000);
}

/**
 * Both tabs moved a streak on: the run ending on the later day, joined to the
 * earlier tab's run when that ended the day before (the tab with the later day
 * may never have seen it: a tab left open overnight restarts at 1).
 * @param {Record<string, any>} O @param {Record<string, any>} T @param {string} field the last-day field
 * @returns {{ last: any, current: number }}
 */
function _latestRun(O, T, field) {
  const oDay = _day(O[field]), tDay = _day(T[field]);
  if (oDay === tDay) return { last: O[field] || T[field] || null, current: Math.max(_tally(O.currentStreak), _tally(T.currentStreak)) };
  const late = oDay > tDay ? O : T, early = oDay > tDay ? T : O;
  const lateDay = _day(late[field]), earlyDay = _day(early[field]);
  let current = _tally(late.currentStreak);
  if (earlyDay && _daysApart(earlyDay, lateDay) === 1) current = Math.max(current, _tally(early.currentStreak) + 1);
  return { last: late[field], current };
}

/**
 * vot-reading-streak. Total reading days: the stored total plus the days this
 * tab counted since the base, the shared latest day once.
 * @param {any} base @param {any} ours @param {any} theirs
 * @returns {any}
 */
export function mergeReadingStreakStore(base, ours, theirs) {
  if (!_isObj(base) || !_isObj(theirs)) return ours;   // nothing stored yet: this tab's copy
  const B = _obj(base), O = _obj(ours), T = _obj(theirs);
  if (!_changed(B, T)) return ours;
  if (!_changed(B, O)) return theirs;
  const bTotal = _tally(B.totalDays);
  const oNew = Math.max(0, _tally(O.totalDays) - bTotal), tNew = Math.max(0, _tally(T.totalDays) - bTotal);
  const run = _latestRun(O, T, 'lastReadDate');
  const shared = _day(O.lastReadDate) === _day(T.lastReadDate) && oNew > 0 && tNew > 0 ? 1 : 0;
  return Object.assign({}, T, O, {
    currentStreak: run.current,
    lastReadDate: run.last,
    totalDays: bTotal + oNew + tNew - shared,
    longestStreak: Math.max(_tally(O.longestStreak), _tally(T.longestStreak), run.current),
  });
}

/**
 * vot-journal-stats. Entries: the stored count plus this tab's new entries less
 * its deletes since the base. No entries left: no live streak (J5).
 * @param {any} base @param {any} ours @param {any} theirs
 * @returns {any}
 */
export function mergeJournalStatsStore(base, ours, theirs) {
  if (!_isObj(base) || !_isObj(theirs)) return ours;   // nothing stored yet: this tab's copy
  const B = _obj(base), O = _obj(ours), T = _obj(theirs);
  if (!_changed(B, T)) return ours;
  if (!_changed(B, O)) return theirs;
  const totalEntries = Math.max(0, _tally(T.totalEntries) + (_tally(O.totalEntries) - _tally(B.totalEntries)));
  const run = _latestRun(O, T, 'lastEntryDate');
  const currentStreak = totalEntries === 0 ? 0 : run.current;
  /** @type {Record<string, any>} */ const out = Object.assign({}, T, O, {
    totalEntries,
    currentStreak,
    lastEntryDate: run.last,
    longestStreak: Math.max(_tally(O.longestStreak), _tally(T.longestStreak), currentStreak),
  });
  if (Array.isArray(O.milestonesUnlocked) || Array.isArray(T.milestonesUnlocked)) out.milestonesUnlocked = _mergeStringSet(B.milestonesUnlocked, O.milestonesUnlocked, T.milestonesUnlocked);
  return out;
}

/* ─── The listening library and the places in recordings (h1104-16) ─────
   vot-audio-library and vot-audio-positions saved their whole value blind, so a
   second PWA tab's save wrote the copy it loaded over what the first had saved
   since: a recording saved, a song kept, a place inside a recording. The same
   rules as dl2: no base, or nothing stored yet, keeps this tab's copy; in one
   tab the stored copy is the base and this tab's copy comes back as it is. */

/** The caps the two stores keep (audio-library-store.js, audio-positions-store.js). */
const AUDIO_SAVED_CAP = 100;
const AUDIO_RECENT_CAP = 30;
const SONG_SAVED_CAP = 5000;   // audio-library-store.js MAX_SAVED_SONGS (lw-data-19)
const SONG_RECENT_CAP = 30;
const SONG_KEPT_CAP = 5000;
const SONG_SETS_CAP = 200;    // audio-library-store's MAX_SONG_SETS
const AUDIO_POSITIONS_CAP = 200;

/** A recording's identity in the library: its release URL. @param {any} r @returns {string} */
function _trackUrl(r) { return (r && typeof r === 'object' && typeof r.url === 'string') ? r.url : ''; }

/** First copy of each URL. @param {any} x @returns {Map<string, any>} */
function _byUrl(x) {
  /** @type {Map<string, any>} */ const m = new Map();
  for (const r of _arr(x)) { const u = _trackUrl(r); if (u && !m.has(u)) m.set(u, r); }
  return m;
}

/** A field three ways: the side that changed it since the base, else ours (the tab writing now). @param {any} b @param {any} o @param {any} t */
function _field3(b, o, t) {
  if (_json(b) === _json(o) && _json(b) !== _json(t)) return t;
  return o;
}

/**
 * A shelf of recordings (saved: savedAt; recent: playedAt), by URL. One either
 * tab added stays; one either tab removed since the base goes unless the other
 * tab changed it; one both hold is the side that changed it, else the later
 * stamp. Newest first, capped (the store sorts the same way on every read).
 * @param {any} b @param {any} o @param {any} t @param {string} stampKey @param {number} cap
 * @returns {any[]}
 */
function _mergeTracks(b, o, t, stampKey, cap) {
  const B = _byUrl(b), O = _byUrl(o), T = _byUrl(t);
  /** @type {any[]} */ const out = [];
  for (const [u, r] of O) {
    if (T.has(u)) {
      const base = B.get(u), theirs = T.get(u);
      if (base && _json(base) === _json(theirs)) out.push(r);
      else if (base && _json(base) === _json(r)) out.push(theirs);
      else out.push(_tally(r[stampKey]) >= _tally(theirs[stampKey]) ? r : theirs);
    } else if (!(B.has(u) && _json(B.get(u)) === _json(r))) out.push(r);   // else: the other tab removed it
  }
  for (const [u, r] of T) {
    if (O.has(u)) continue;
    if (!(B.has(u) && _json(B.get(u)) === _json(r))) out.push(r);          // else: this tab removed it
  }
  out.sort((x, z) => _tally(z[stampKey]) - _tally(x[stampKey]));
  return out.slice(0, cap);
}

/** The recordings-started count, with the store's lower bound for a pre-counter record. @param {Record<string, any>} x */
function _plays(x) {
  return Object.hasOwn(x, 'plays') ? _tally(x.plays) : _arr(x.recent).length;
}

/**
 * vot-audio-library. The two recording shelves by URL; the three song shelves
 * as three-way sets; plays and completions as the stored count plus this tab's
 * new ones; the playback rate from the tab that changed it.
 * @param {any} base @param {any} ours @param {any} theirs
 * @returns {any}
 */
export function mergeAudioLibraryStore(base, ours, theirs) {
  if (!_isObj(base) || !_isObj(theirs)) return ours;   // nothing stored yet: this tab's copy
  if (!_changed(base, theirs)) return ours;             // one tab, or the other tab saved nothing since
  const B = _obj(base), O = _obj(ours), T = _obj(theirs);
  if (!_changed(B, O)) return theirs;
  return Object.assign({}, T, O, {
    saved: _mergeTracks(B.saved, O.saved, T.saved, 'savedAt', AUDIO_SAVED_CAP),
    recent: _mergeTracks(B.recent, O.recent, T.recent, 'playedAt', AUDIO_RECENT_CAP),
    rate: _field3(B.rate, O.rate, T.rate),
    plays: _addedTo(_plays(B), _plays(O), _plays(T)),
    completions: _addedTo(B.completions, O.completions, T.completions),
    songSaved: _mergeStringSet(B.songSaved, O.songSaved, T.songSaved).slice(0, SONG_SAVED_CAP),
    songRecent: _mergeStringSet(B.songRecent, O.songRecent, T.songRecent).slice(0, SONG_RECENT_CAP),
    songKept: _mergeStringSet(B.songKept, O.songKept, T.songKept).slice(0, SONG_KEPT_CAP),
    songSets: _mergeSongSets(B.songSets, O.songSets, T.songSets).slice(0, SONG_SETS_CAP),
    places: mergeMapByKey(B.places, O.places, T.places, _positionMerge),
  });
}

/** One place in a recording: the side that moved it since the base, else the later touch. @param {any} b @param {any} o @param {any} t */
function _positionMerge(b, o, t) {
  if (b !== undefined && b !== null) {
    if (!_changed(b, t)) return o;
    if (!_changed(b, o)) return t;
  }
  return _tally(o && o.at) >= _tally(t && t.at) ? o : t;
}

/**
 * vot-audio-positions ({ v, positions: { url: { t, d, at } } }, oldest touch
 * first). Per URL the side that moved it, else the later `at`; a place either
 * tab cleared since the base stays cleared; the 200 freshest kept.
 * @param {any} base @param {any} ours @param {any} theirs
 * @returns {any}
 */
export function mergeAudioPositionsStore(base, ours, theirs) {
  if (!_isObj(base) || !_isObj(theirs)) return ours;   // nothing stored yet: this tab's copy
  if (!_changed(base, theirs)) return ours;
  const B = _obj(base), O = _obj(ours), T = _obj(theirs);
  if (!_changed(B, O)) return theirs;
  const map = mergeMapByKey(B.positions, O.positions, T.positions, _positionMerge);
  const urls = Object.keys(map).sort((x, z) => _tally(map[x] && map[x].at) - _tally(map[z] && map[z].at));
  /** @type {Record<string, any>} */ const positions = {};
  for (const u of urls.slice(Math.max(0, urls.length - AUDIO_POSITIONS_CAP))) positions[u] = map[u];
  return Object.assign({}, T, O, { positions });
}

/**
 * A read count, normalized. `readItems` values are counts, but pre-2026-08-03
 * data holds `true` — one read.
 * @param {any} v
 * @returns {number}
 */
function _count(v) {
  if (v === true) return 1;
  return (typeof v === 'number' && isFinite(v)) ? v : 0;
}

/** Value-merge for read counts: the higher count, keeping its original shape
 *  (so a legacy `true` survives as `true` and never becomes `1` gratuitously). */
function _higherCount(_b, o, t) { return _count(o) >= _count(t) ? o : t; }

/** Value-merge for "where I was last": the writing tab is the recent one. */
function _oursWins(_b, o, _t) { return o; }

/**
 * vot-state — the ONE store where the two halves want opposite policies,
 * so the merge is field-discriminating rather than one shape (C2-D [D4]).
 *
 * SESSION FIELDS — tabs, activeTabIdx, theme, settings, activeReadKey — go to
 * the window that last CHANGED them (lw-data-8, 2026-12-02). They used to go to
 * the window that last WROTE, on the reasoning that the losing window rewrites
 * its copy on its next change; a window that is closed, or never changes them
 * again, never does. Reproduced with two windows on one profile: text size and
 * theme set in A, then B (opened before, so holding the old ones) wrote on a
 * tab change and its close, and the next boot came up at the old size and theme.
 * So each field is judged against `base` (with baseIsOurs, what THIS window
 * last wrote): unchanged here, the copy on disk stays; changed here, ours wins,
 * as before. settings goes key by key (text size in one window, a reading
 * option in the other: both kept); tabs and activeTabIdx are ONE unit, never
 * merged strip into strip, which would resurrect tabs the reader closed and
 * invent an arrangement neither window had. No base (the leave-record merge's
 * base holds only the maps): ours, as before.
 *
 * ACCUMULATING MAPS — readItems, lastReadChapters, lastReadLetterMap — are
 * merged, because for them a stomped write is permanent. readItems is the
 * marked-as-read ledger that feeds My Progress, the streak and 84
 * achievements; a mark made in tab A and clobbered by tab B's stale write
 * is gone, since B never had it and A will only rewrite it if A changes
 * again. That is the loss this whole item exists for.
 *
 * All three merge through `mergeMapByKey` with `base`, so a DELETE is still
 * honored: unmarkRead / clearReadForBook / clearAllProgress remove keys, and
 * a base-blind union would resurrect every one of them on the next sibling
 * write. Read counts resolve to the higher of the two (they only ever climb,
 * and two tabs crediting the same chapter must not double it); the two
 * last-read cursors resolve to OURS (the tab writing now is the tab that
 * just read something).
 *
 * @param {any} base
 * @param {any} ours
 * @param {any} theirs
 * @param {{ noGuard?: boolean }} [opts] noGuard: skip the progress-wipe guard (useSavedState's leave-record merge)
 * @returns {Record<string, any>}
 */
export function mergeStateStore(base, ours, theirs, opts) {
  const B = _obj(base), O = _obj(ours), T = _obj(theirs);
  // Start from theirs so a field only a sibling knows about (a newer app
  // version's addition) survives, then let ours win every session field.
  const out = Object.assign({}, T, O);
  _sessionFromChanger(out, B, O, T, base != null && typeof base === 'object');
  // The progress-wipe guard (below): a ledger a write would empty keeps the disk copy.
  if (!(opts && opts.noGuard) && _wipesLedger(B, O, T)) {
    out.readItems = Object.assign({}, _obj(T.readItems));
    out.lastReadChapters = mergeMapByKey(null, O.lastReadChapters, T.lastReadChapters, _oursWins);
    out.lastReadLetterMap = mergeMapByKey(null, O.lastReadLetterMap, T.lastReadLetterMap, _oursWins);
    return out;
  }
  out.readItems = mergeMapByKey(B.readItems, O.readItems, T.readItems, _higherCount);
  out.lastReadChapters = mergeMapByKey(B.lastReadChapters, O.lastReadChapters, T.lastReadChapters, _oursWins);
  out.lastReadLetterMap = mergeMapByKey(B.lastReadLetterMap, O.lastReadLetterMap, T.lastReadLetterMap, _oursWins);
  return out;
}

/** The keys of vot-state that are not session fields (merged above, or by the guard). */
const _STATE_MAPS = new Set(['readItems', 'lastReadChapters', 'lastReadLetterMap']);

/**
 * Plain-data equality for the session fields (what came back from structured clone or JSON: no Dates, Maps or
 * cycles). It stops at the first difference and builds no strings: the tab strip with its scroll memory is the
 * biggest session field, and a reading window changes it on every 3 s write (heart-3), so two JSON.stringify
 * calls per write would cost what heart-3 took out. Key order does not matter (a clone keeps it anyway).
 * @param {any} a @param {any} b @returns {boolean}
 */
function _sameData(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!_sameData(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  let n = 0;
  for (const k in a) {
    if (!Object.hasOwn(a, k)) continue;
    n++;
    if (!Object.hasOwn(b, k) || !_sameData(a[k], b[k])) return false;
  }
  for (const k in b) if (Object.hasOwn(b, k)) n--;
  return n === 0;
}

/** Two tab strips hold the same data: the active tab first (the one a write usually changed), then the rest.
 * @param {any} a @param {any} b @param {any} active @returns {boolean} */
function _sameTabs(a, b, active) {
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length && typeof active === 'number' && active >= 0 && active < a.length
    && !_sameData(a[active], b[active])) return false;
  return _sameData(a, b);
}

/**
 * Header SESSION FIELDS: in `out` (theirs overlaid by ours), a session field this window did not change since
 * `B` takes the disk's copy back. Reads only, and no strings built (_sameData). The tab strip is compared
 * active tab first: a reading window's 3 s write changes that tab's scroll memory, so the compare ends there
 * (50 tabs x 150 scroll keys, 154 KB, node: 0.03 ms; a whole-strip walk when nothing changed, about 0.5 ms,
 * against about 4 ms for the read-ledger merge of 9000 marks every write already pays).
 * @param {Record<string, any>} out @param {Record<string, any>} B @param {Record<string, any>} O
 * @param {Record<string, any>} T @param {boolean} hasBase
 */
function _sessionFromChanger(out, B, O, T, hasBase) {
  if (!hasBase) return;
  for (const k of Object.keys(O)) {
    if (_STATE_MAPS.has(k) || k === 'activeTabIdx' || !(k in T)) continue;
    if (k === 'tabs') {
      if (B.activeTabIdx === O.activeTabIdx && _sameTabs(B.tabs, O.tabs, O.activeTabIdx)) { out.tabs = T.tabs; if ('activeTabIdx' in T) out.activeTabIdx = T.activeTabIdx; }
      continue;
    }
    if (k === 'settings' && _isObj(O.settings) && _isObj(T.settings)) {
      const bs = _isObj(B.settings) ? B.settings : {};
      /** @type {Record<string, any>} */ const s = Object.assign({}, T.settings);
      for (const sk of Object.keys(O.settings)) {
        if (!(sk in T.settings) || !(sk in bs) || !_sameData(bs[sk], O.settings[sk])) s[sk] = O.settings[sk];
      }
      // A key this window removed (and the other left alone) stays removed.
      for (const sk of Object.keys(bs)) if (!(sk in O.settings) && _sameData(bs[sk], T.settings[sk])) delete s[sk];
      out.settings = s;
      continue;
    }
    if (k in B && _sameData(B[k], O[k])) out[k] = T[k];
  }
}

/* ─── The progress-wipe guard (datasafe 2026-10-05) ───────────────────────
   A write whose read ledger is EMPTY while the disk copy holds a real one is
   how a slow cold start used to erase a reader's data: the App rendered on
   degraded defaults, the store then loaded, and the next write carried the
   defaults - a 3-way merge reads every key missing from ours as a delete.
   usePersistedState no longer writes from an unloaded mount; this is the net
   under it. Only an explicit clear (clearAllProgress / clearReadForBook arm it
   just before they empty the map) may take a ledger the BASE held (this tab
   saw it) to nothing. Otherwise the disk ledger is kept whole, the two
   last-read cursors union, and the session fields merge as usual; the
   diagnostic log says so. Keyed on the base, not the disk: a tab whose base
   never had the keys (a sibling's import) deletes nothing and is not refused.
   useSavedState's leave-record merge passes { noGuard } - the token that
   armed a clear lived in the page that left. useMarkAsRead and this
   module share bundle-b, so a module-scope token is enough (no window bridge). */
const PROGRESS_GUARD_MIN_KEYS = 10;
const PROGRESS_CLEAR_WINDOW_MS = 60000;
let _progressClearAt = 0;

/** Arm the guard for a deliberate progress clear (good for one minute). It also tells the
 *  next boot's data-health check (utils/data-safety.js) that the smaller ledger is the reader's own.
 *  W9: its own token (data-safety.js PROGRESS_RESET_KEY), which leaves out only the read marks;
 *  the whole-library skip it used to set hid a wipe at the next cold start. */
export function allowProgressClear() {
  _progressClearAt = Date.now();
  try { localStorage.setItem('vot-health-progress', '1'); } catch (_e) { /* no storage */ }
}

/** TEST-ONLY: disarm the clear token between cases. */
export function _resetProgressClearForTests() { _progressClearAt = 0; }

function _progressClearArmed() {
  return _progressClearAt > 0 && Date.now() - _progressClearAt <= PROGRESS_CLEAR_WINDOW_MS;
}

/**
 * True when `ours` would empty a read ledger the base held, with no clear armed.
 * @param {Record<string, any>} B @param {Record<string, any>} O @param {Record<string, any>} T
 */
function _wipesLedger(B, O, T) {
  const baseKeys = Object.keys(_obj(B.readItems)).length;
  if (baseKeys < PROGRESS_GUARD_MIN_KEYS) return false;
  if (Object.keys(_obj(O.readItems)).length !== 0) return false;
  if (Object.keys(_obj(T.readItems)).length === 0) return false;
  if (_progressClearArmed()) return false;
  try { DiagnosticLog.warn('state-guard', 'kept ' + Object.keys(_obj(T.readItems)).length + ' read marks a vot-state write would have emptied'); } catch (_e) { /* logging must never break a save */ }
  return true;
}
