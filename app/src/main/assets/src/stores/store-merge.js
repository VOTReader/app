/* Merging what two open tabs wrote. Every store saves its whole cache, so a tab that loaded earlier would put its old
   copy over the other's work; cached-store.js `_saveMerged` reads what is on disk and merges with these, under a lock.
   In one tab `theirs` is this tab's own last save.

   Three ways, by `base`, what this tab last synced with: without it a delete cannot be told from a record never seen.
   - in one side only, not in base: kept
   - deleted here, unchanged there: deleted
   - deleted here, edited there: kept with the edit (losing hand-written words is worse than a record coming back)
   - edited on one side: that side, whatever the clocks say (a clock set back must not undo an edit)
   - edited on both: the later `updated`

   Records are matched by `.id`, or by key in a map. Changed means: `updated` (else `created`) differs from the base's;
   a record with no stamp is compared whole.

   Nothing here throws: a bad input is read as empty, for a save must not fail on it. */

import { DiagnosticLog } from '../utils/diagnostic-log.js';
import { unpinFrom } from '../data/plan-engine.js';
import { keyIdOf } from '../utils/hl-keys.js';

/** @param {any} x @returns {any[]} */
function _arr(x) { return Array.isArray(x) ? x : []; }

/** @param {any} x @returns {Record<string, any>} */
function _obj(x) { return (x && typeof x === 'object' && !Array.isArray(x)) ? x : {}; }

/**
 * By `.id`; records without one are skipped.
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
 * The later of two; a tie goes to `theirs`.
 * @param {any} ours
 * @param {any} theirs
 * @returns {any}
 */
function _newer(ours, theirs) {
  return stampOf(ours) > stampOf(theirs) ? ours : theirs;
}

/**
 * Did `cur` change since `base`? Any other stamp counts, not only a later one; without stamps the two are compared
 * whole.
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
 * Both sides hold it: the side that changed it since `base`; changed on both, or no base, the later stamp.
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

/** Where a mark stands is one thing: an end from each window would be a place neither has. */
const _PLACE = ['start', 'end', 'text', 'whole', 'bible', 'verse'];
/**
 * As `_resolve`, but changed on both: each field from the side that changed it, a field changed on both from the later
 * copy. Newer than either: a window that holds one of the two has to see that this is another.
 * @param {any} b @param {any} o @param {any} t @returns {any}
 */
function _bothChanges(b, o, t) {
  if (!b || !_changed(b, o) || !_changed(b, t)) return _resolve(b, o, t);
  const r = _newer(o, t), other = r === o ? t : o, out = { ...r }, moved = _PLACE.some((k) => !_sameData(b[k], r[k]));
  for (const k of new Set([...Object.keys(r), ...Object.keys(other)])) {
    if (_PLACE.includes(k) ? moved : !_sameData(b[k], r[k])) continue;
    if (k in other) out[k] = other[k]; else delete out[k];
  }
  return { ...out, updated: Math.max(stampOf(o), stampOf(t)) + 1 };
}

/**
 * As `_resolve`.
 * @param {any} baseVal
 * @param {any} ourVal
 * @param {any} theirVal
 * @returns {any}
 */
function _defaultValueMerge(baseVal, ourVal, theirVal) {
  return _resolve(baseVal, ourVal, theirVal);
}

/**
 * Two arrays of records by `.id`, in our order, what only the other side added after them.
 * @param {any} base    last-synced snapshot
 * @param {any} ours    local cache
 * @param {any} theirs  freshly-read committed state
 * @param {(baseRec: any, ours: any, theirs: any) => any} [resolve] for a record on both sides (default: `_resolve`)
 * @returns {any[]}     a new array
 */
export function mergeRecordsById(base, ours, theirs, resolve = _resolve) {
  const B = _byId(base), T = _byId(theirs);
  /** @type {any[]} */ const out = [];
  const seen = new Set();
  // 1. Walk ours in order — keep / resolve / drop-on-honored-delete.
  for (const rec of _arr(ours)) {
    const id = rec && rec.id;
    if (id == null || seen.has(id)) continue;
    seen.add(id);
    if (T.has(id)) out.push(resolve(B.get(id), rec, T.get(id)));     // both → the changed side, else newer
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
 * Two maps by key; a key on both sides goes through `valueMerge` (default: `_resolve`).
 *
 * subMerge: the values are collections of their own (the annotations' buckets). A key missing on one side then means
 * that every member went there, so the members are merged one by one, and an emptied bucket goes: else a mark deleted
 * here would come back with its whole bucket.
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
 * Two lists of strings together, ours first. For the journal's index lists, which carry no stamps.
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

/* ── What each store passes as crossTabMerge: (base, ours, theirs) => the whole cache ── */

/* Reading plan runs (vot-reading-plans, mw18). */
/** What reading alone changes in a run. */
const READ_FIELDS = new Set(['ticks', 'own', 'held', 'updated']);
/** Nothing but reading happened to this copy since the base. @param {any} base @param {any} run */
const onlyRead = (base, run) => Object.keys({ ...base, ...run }).every((k) => READ_FIELDS.has(k) || JSON.stringify(base[k]) === JSON.stringify(run[k]));
/**
 * The readings outside the plan that either copy knows of, the later date of each; one a side took out since the base
 * stays out.
 */
function mergeOwn(/** @type {any} */ base, /** @type {any} */ a, /** @type {any} */ b) {
  /** @type {Record<string, string>} */ const own = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!(k in base) || (k in a && k in b)) own[k] = !(k in b) || a[k] > b[k] ? a[k] : b[k];
  }
  return own;
}
/**
 * Reading plans: runs by id, the newer copy; then the ticks of both against the base, so a chapter read in one tab
 * survives a change of pace in the other. A copy that was only read in takes back nothing else of the plan. Pinned rest
 * days (`rested`) stay when only one copy has them, and a read dated before they end cuts them from that date
 * (unpinFrom).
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
    // countAnywhere goes by itself to the side that changed it: a later tick in an old tab must not take it back.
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
      // A side un-marked it: it stays un-marked, unless the other side read it again since.
      if (k in b && (!(k in ot) || !(k in tt))) {
        const kept = k in ot ? ot[k] : tt[k];
        if (kept !== b[k]) ticks[k] = kept;
        continue;
      }
      if (!(k in ot) || !(k in tt) || ot[k] === tt[k]) ticks[k] = k in ot ? ot[k] : tt[k];
      // Dated apart: the side that dated it anew since the base, else the copy the merge keeps.
      else if (k in b && ot[k] === b[k]) ticks[k] = tt[k];
      else if (k in b && tt[k] === b[k]) ticks[k] = ot[k];
      else ticks[k] = k in rt ? rt[k] : ot[k];
    }
    const src = r.rested ? r : o.rested ? o : t.rested ? t : null;
    if (!src) return { ...r, ticks };
    if (typeof src.rested.until !== 'string') return { ...r, ticks, rested: src.rested };   // a broken field: a cut would make it live
    // The pins were judged by their own copy's reads. One taken away, gained or dated anew before they end cuts them
    // from that date. But one the other copy adds only when that copy changed on or after the day they end: saved
    // earlier, its reads are from before the pins.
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

/**
 * One text changed in two windows: both changes, or null where they touch the same words. @param {string} was @param
 * {string} ours @param {string} theirs
 */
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

/**
 * One part changed in two windows, or null where they changed the same words. @param {any} was @param {any} ours @param
 * {any} theirs
 */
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
 * A journal entry's parts from two windows: each part from the side that changed it, new ones where they were written,
 * one changed in both with both changes; where they changed the same words, theirs stands below ours. Nothing new from
 * theirs: `ours` itself.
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
 * The journal `here` without the entries `there` deleted ('*': all) after they were last written. One that `here` knows
 * to have been deleted later than that and holds all the same was put back: it stays.
 * @param {any} here @param {any} there @param {(id: string) => boolean} [only]
 */
export function withoutDeleted(here, there, only) {
  const at = (/** @type {any} */ j, /** @type {string} */ id) => { const g = _obj(_obj(j).gone); return Math.max(g[id] || 0, g['*'] || 0); };
  return { ..._obj(here), list: _arr(_obj(here).list).filter((r) => !(r && at(there, r.id) > 0 && at(there, r.id) >= stampOf(r) && !(at(here, r.id) && at(here, r.id) >= stampOf(r)) && (!only || only(r.id)))) };
}

/**
 * What either journal says was deleted: the last fifty, each at its later time. Null when there is none.
 * @param {any} a @param {any} b @returns {{ gone: Record<string, number> } | null}
 */
export function goneOf(a, b) {
  /** @type {Record<string, number>} */ const out = { ..._obj(_obj(a).gone) };
  for (const [id, at] of Object.entries(_obj(_obj(b).gone))) out[id] = Math.max(at, out[id] || 0);
  const last = Object.entries(out).sort((x, y) => y[1] - x[1]).slice(0, 50);
  return last.length ? { gone: Object.fromEntries(last) } : null;
}

/**
 * The journal: an entry changed in two windows keeps what was written in each. One deleted after the other window last
 * wrote in it stays deleted: its photos are gone with it. `gone`: see goneOf.
 */
export function mergeJournalStore(base, ours, theirs) {
  const B = _byId(_obj(base).list), O = _byId(_obj(ours).list), T = _byId(_obj(theirs).list);
  return { ...goneOf(theirs, ours), list: mergeListStore(base, ours, withoutDeleted(theirs, ours, (id) => B.has(id) && !O.has(id))).list.map((/** @type {any} */ r) => {
    const b = B.get(r.id), o = O.get(r.id), t = T.get(r.id);
    if (!b || !o || !t || !_changed(b, o) || !_changed(b, t)) return r;
    return { ..._bothChanges(b, o, t), ...mergeWords(b, o, t) };
  }) };
}

/** Keyed record maps with `updated`: notes. */
export function mergeMapStore(base, ours, theirs) {
  return mergeMapByKey(base, ours, theirs);
}

/* ── A copy the reader picked (Your data, "Before a restore") ──
   There is no base. An entry written in since stays as it is, and gets only the words of the copy that it lacks. */
const WORDS = ['text', 'cite', 'caption'];
const TEXTY = new Set(['p', 'h2', 'quote']);
/** @param {any} p */
const _words = (p) => WORDS.map((f) => String(p[f] || '').trim());
/** Every word of `a` stands in `b`. @param {any} a @param {any} b */
const _within = (a, b) => { const B = _words(b); return _words(a).every((w, i) => B[i].includes(w)); };
/** What a part is besides its words: the photo, the card. @param {any} p @returns {string} */
const _thing = (p) => (TEXTY.has(p.type) ? '' : p.mediaId || JSON.stringify({ ...p, id: '', text: '', cite: '', caption: '' }));

/**
 * One entry with the copy's missing words put back: `ours` itself when it holds them all.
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
    // A photo is there once: another caption stands under it. So are the lines both paragraphs begin with.
    const put = same && !grew && t.mediaId ? { id: t.id, type: 'p', text: t.caption }
      : same && !grew && t.type === 'p' ? { ...t, text: _rest(o.text, t.text) } : t;
    // Not one that stands for another part of the copy: a divider or an "Amen." comes more than once.
    const j = out.findIndex((p) => _thing(p) === _thing(put) && _words(p).join('\n') === _words(put).join('\n') && (p.id === t.id || !own.has(p.id) || !(_within(own.get(p.id), p) || _within(p, own.get(p.id)))));
    if (j >= 0) { at = j + 1; continue; }
    const s = squeeze(put);
    // There already: joined to the part above, or long enough not to stand in other words by chance, and as often as in
    // the copy.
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

/**
 * As mergeListStore, and an entry written in since gets back the words it lacks.
 * @param {any} ours @param {any} theirs @param {Set<string> | null} [media]
 */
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

/** Notes: as above, and a note changed in two windows keeps the words of both, its notebook and its color from where they were changed. */
export function mergeNotesStore(base, ours, theirs) {
  return mergeMapByKey(base, ours, theirs, (b, o, t) => {
    const r = _bothChanges(b, o, t);
    if (!b || !_changed(b, o) || !_changed(b, t) || o.body === t.body) return r;
    return { ...r, body: mergeBody(b.body, o.body, t.body, _newer(o, t) === o) };
  });
}

/**
 * One note's words from two windows: both changes; where they touch the same words, one stands below the other.
 * @param {string} was @param {string} ours @param {string} theirs @param {boolean} [oursFirst]
 */
export function mergeBody(was, ours, theirs, oursFirst = true) {
  const a = ours || '', c = theirs || '';
  return _mergeText(was || '', a, c) ?? (oursFirst ? a + '\n\n' + c : c + '\n\n' + a);
}

/** Buckets by segment id, member by member (subMerge). */
export function mergeAnnotationsStore(base, ours, theirs) {
  return mergeMapByKey(base, ours, theirs, function (b, o, t) { return mergeRecordsById(b, o, t, _bothChanges); }, true);
}

/* ── The reading history and the tallies ──
   The history as a log; a total as the stored total plus what this tab added since the base; a streak from both tabs'
   latest days. With no base this tab's copy stands: a total would count the stored one twice. */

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
 * What makes two recent places the same, for RecentNavStore.add too.
 * @param {any} x @returns {string}
 */
export function recentNavSig(x) {
  const o = x && typeof x === 'object' ? x : {};
  return JSON.stringify({ kind: o.kind, bookId: o.bookId, chapter: o.chapter, letterId: o.letterId, entryId: keyIdOf(o.entryId, o.volKey) });
}

/** Cap RecentNavStore.add keeps. */
const RECENT_NAV_CAP = 30;

/**
 * The recent places, newest first: one either window holds, at its later visit, except what one side dropped since the
 * base.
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
 * The history: our order, the other tab's visits woven in by time. One either side no longer holds (a clear, the cap)
 * goes.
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
 * A rolling window of samples: the stored ones, less those this tab dropped since the base, plus those it added.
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
 * Kept when either side has it, unless it was in the base and a side let it go.
 * @param {any} b @param {any} o @param {any} t
 * @returns {string[]}
 */
function _mergeStringSet(b, o, t) {
  const B = new Set(_arr(b)), O = new Set(_arr(o)), T = new Set(_arr(t));
  return unionStrings(o, t).filter((x) => !(B.has(x) && (!O.has(x) || !T.has(x))));
}

/**
 * Kept playlists, by key: as a set of strings; one both have takes the side that changed it, else the later `at`.
 * Newest first.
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
 * Totals and each day's words: stored plus what this tab added. Pace samples: the last 50. Places in progress: by item,
 * the latest 50.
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
 * The run that ends on the later day, joined to the other tab's when that ended the day before.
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
 * Total reading days: stored plus this tab's since the base, the latest day both share once.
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
 * Entries: stored, plus this tab's new ones, less its deletes. None left: no streak.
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

/* ── The listening library and the places in recordings: as above ── */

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
 * A shelf of recordings (saved: savedAt; recent: playedAt), by URL, newest first, capped. One a side removed goes
 * unless the other changed it.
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

/**
 * Recordings started, or for a record from before that count the least it must have been. @param {Record<string, any>}
 * x
 */
function _plays(x) {
  return Object.hasOwn(x, 'plays') ? _tally(x.plays) : _arr(x.recent).length;
}

/**
 * The two shelves by URL, the three song shelves as sets, counts as stored plus new, the rate from the tab that changed
 * it.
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
 * By URL the side that moved it, else the later `at`. One a side cleared stays cleared. The 200 freshest.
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
 * How often read; `true` in old data is once.
 * @param {any} v
 * @returns {number}
 */
function _count(v) {
  if (v === true) return 1;
  return (typeof v === 'number' && isFinite(v)) ? v : 0;
}

/** The higher count, in its own shape. */
function _higherCount(_b, o, t) { return _count(o) >= _count(t) ? o : t; }

/** Value-merge for "where I was last": the writing tab is the recent one. */
function _oursWins(_b, o, _t) { return o; }

/**
 * vot-state: two policies in one store.
 *
 * The session's fields (tabs with activeTabIdx as one, theme, activeReadKey, and settings key by key) go to the window
 * that changed them since `base`, not to the one that writes last. No base: ours.
 *
 * The maps of what was read (readItems, lastReadChapters, lastReadLetterMap) merge by key against `base`, so taking a
 * mark back holds. Read counts: the higher. The last-read places: ours.
 * @param {any} base
 * @param {any} ours
 * @param {any} theirs
 * @param {{ noGuard?: boolean }} [opts] noGuard: skip the progress-wipe guard (useSavedState's leave-record merge)
 * @returns {Record<string, any>}
 */
export function mergeStateStore(base, ours, theirs, opts) {
  const B = _obj(base), O = _obj(ours), T = _obj(theirs);
  // From theirs, so that a field only a newer build knows survives.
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
 * Plain data, compared without building strings: the tab strip is compared at every write while reading.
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

/**
 * The active tab first: it is the one a write usually changed.
 * @param {any} a @param {any} b @param {any} active @returns {boolean}
 */
function _sameTabs(a, b, active) {
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length && typeof active === 'number' && active >= 0 && active < a.length
    && !_sameData(a[active], b[active])) return false;
  return _sameData(a, b);
}

/**
 * In `out` a session field this window did not change since `B` takes the disk's copy back.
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

/* ── The guard over the read marks ──
   A write whose marks are all gone, while the base held them, comes from a start on defaults and not from the reader:
   refused (the disk's marks stay, and the log says so) unless allowProgressClear() was called just before. By the base,
   not the disk: a tab that never had the keys deletes nothing. useSavedState's merge on leaving passes { noGuard }: its
   token lived in the page that left. */
const PROGRESS_GUARD_MIN_KEYS = 10;
const PROGRESS_CLEAR_WINDOW_MS = 60000;
let _progressClearAt = 0;

/**
 * For a clear the reader asked for, good for one minute. Also tells the next start's check (data-safety.js
 * PROGRESS_RESET_KEY) that fewer read marks are meant.
 */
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
