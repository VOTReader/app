/* ═══════════════════════════════════════════════════════════════════════
   useJourney — every way the reader has gone through the web (the trail).
   Cluster F (bundle-d), used by ui/screens/ScriptureWebScreen.jsx.
   The navigation stream owns this file (CONTRACTS.md section 7).
   ═══════════════════════════════════════════════════════════════════════

   One trail per screen: a stop is a verse the reader stood on, recorded as it
   opens (use-web-selection.js), the panel draws the path over it (path-view.jsx),
   and the web draws it too (pathPicture).

   THE TRAIL IS A TREE OF STOPS (Corbin, 2026-11-03: "going from link to link
   to link, to back a couple to a different link, and follow any number of
   paths through the bible"). A stop is a verse the reader arrived at: along a
   thread (its `via`), or by a jump. Going back and taking another thread
   starts a branch beside the old one, and the old one stays, so every path
   the reader has walked is still there to walk again.

     stop    { id, verse, label, open?, span?, via?, parent, kids, last }:
             verse a graph verse id, label what the trail bar says ("John
             3:16"); open the panel spec to open again on arriving there (null
             closes the panel; with a `lit` list, those threads light again);
             span the canon x the view held, [x0, x1], so a return restores
             the zoom too; via the thread the reader came along ({ arc,
             prophecy? }: an OpenBible arc id, or a prophecy pair's index),
             absent for a jump; parent the stop before (-1 for where the trail
             set out); kids the stops gone on to from here, oldest first; last
             the one gone on to most recently (Forward's way, -1 for none).
     at      the stop the reader is at (-1: no trail yet).
     tree    the path as the reader is shown it (pathTree): the way to where
             they are and on past it, numbered from its start; the side paths
             where they left it; the paths of other times (`earlier`).
     left    the stop the reader was at when the web was last put away, while
             they are on no path (a cold open, a door in): go(left) takes the
             old path up, and the first verse gone to starts a new one.

     push(entry, origin?)   records an arrival from where the reader is.
             origin (additive) is where the reader set out from: it seeds an
             empty trail, so the first verse gone to along a line already has
             somewhere to come back to. An entry with a `via` is a thread, and
             its origin is the thread's near end: a thread that sets out from
             somewhere other than where the reader is gets that end as a stop
             of its own first, so the stop before an arrival is always the
             verse its thread came from.
             Arriving where the reader already is changes nothing but the
             stop's panel; arriving at the stop before is a step back; arriving
             where the reader went on to before is that stop again, not a
             second one.
     back()  where the reader came from: the stop before, or, when the panel
             is showing something else (a line tapped on the way, a closed
             panel), the stop the reader is at, first. Returns the stop it
             goes to, or null with nowhere to go.
     forward()  the stop gone on to last from here, or null.
     go(id, open?)  any stop of the trail; open (a panel spec) is what opens
             there instead of the stop's own card (the path's list).
             Each of the three takes the camera there (seekTo: a verse where the
             reader can see it and where they came from; an older stop with a
             span to its span), and on landing the stop's `open` opens again. A
             flight cut short (a finger took the camera) puts the reader back
             where they were, so Back still goes where it said (s26.5); unless
             the trail moved on.
     leave() the reader is on no path: the one they were on stays, among the
             earlier ones
     clear() every path goes
     connect(panel)  what the trail reaches the panel through, merged in by
             each stream that has a part: the go-to's openPanel, closePanel
             and lightThreads, the selection's isAt (does the panel show
             this stop?) and shown (what it shows, to tell a change by)
     snapshot()  the trail as plain data for the resume point (trailForStorage)
     hold()      the trail as it stands: the function returned puts it back
     flying()    whether the reader is on the way to a stop, its card not yet up

   State, not a ref (the panel renders the trail), and a ref beside it so a
   push and a back in the same event see each other. The panel's Back calls
   back() and nothing else: it flies and reopens by itself. */

/**
 * @typedef {{ arc: number, prophecy?: boolean }} Via
 * @typedef {{ verse: number, label: string, open?: any, span?: [number, number], via?: Via | null }} JourneyEntry
 * @typedef {JourneyEntry & { id: number, parent: number, kids: number[], last: number }} Stop
 * @typedef {{ stops: Stop[], at: number, next: number }} Trail
 * @typedef {{ stops: Stop[], here: number }} TrailPath
 * @typedef {{ stop: Stop, jump: boolean, sides: SidePath[] }} PathStep
 *   jump: the reader came to it by no thread (the search, a tapped verse number); sides: the ways
 *   they took from it and came back
 * @typedef {{ steps: PathStep[] }} SidePath
 * @typedef {PathStep & { n: number, kind: 'way' | 'here' | 'ahead' }} PathRow
 * @typedef {{ id: number, first: Stop, end: Stop, count: number }} EarlierPath
 *   id: the stop that takes it up again (its end)
 * @typedef {{ rows: PathRow[], here: number, earlier: EarlierPath[] }} PathTree
 * @typedef {{ ids: Int32Array | null, side: Int32Array | null, key: string,
 *   stops: { id: number, verse: number, verseEnd?: number, n: number, kind: 'way' | 'here' | 'ahead' | 'side' | 'cite' }[] | null }} PathPicture
 * @typedef {{ openPanel?: (spec: any, opts?: any) => boolean, closePanel?: () => void,
 *   lightThreads?: (ids: ArrayLike<number> | null) => void,
 *   isAt?: (stop: Stop) => boolean, shown?: () => any }} JourneyPanel
 * @typedef {{ trail: Trail, tree: PathTree, here: Stop | null, left: Stop | null, stack: Stop[],
 *   push: (entry: JourneyEntry, origin?: JourneyEntry | null) => Stop | null,
 *   back: () => Stop | null, forward: () => Stop | null, go: (id: number, open?: any) => Stop | null, leave: () => void, clear: () => void,
 *   connect: (panel: JourneyPanel | null) => void, snapshot: () => any, hold: () => () => void, flying: () => boolean }} Journey
 */

/** The most stops a trail keeps: past it, the oldest branch ends go first (never the way to where
 * the reader is). */
export const TRAIL_CAP = 160;

/** @type {Trail} */
export const EMPTY_TRAIL = Object.freeze({ stops: /** @type {Stop[]} */ (/** @type {unknown} */ (Object.freeze([]))), at: -1, next: 0 });

const valid = (e) => !!e && Number.isFinite(e.verse) && e.verse >= 0;

/** id → stop, once per stops array. @type {WeakMap<Stop[], Map<number, Stop>>} */
const INDEX = new WeakMap();
/** @param {Trail} t */
function indexOf(t) {
  let m = INDEX.get(t.stops);
  if (!m) {
    m = new Map();
    for (const s of t.stops) m.set(s.id, s);
    INDEX.set(t.stops, m);
  }
  return m;
}

/** A stop by its id, or null. @param {Trail} t @param {number} id @returns {Stop | null} */
export function stopOf(t, id) {
  return id >= 0 ? indexOf(t).get(id) || null : null;
}

/** The stops from where the trail set out to `id`, oldest first. @param {Trail} t @param {number} id */
export function chainTo(t, id) {
  /** @type {Stop[]} */
  const out = [];
  for (let s = stopOf(t, id); s; s = stopOf(t, s.parent)) out.push(s);
  return out.reverse();
}

/**
 * The reader's own line: from where the trail set out, through where the reader is, on along the way
 * they went last from each stop (Forward's way). `here` is where the reader is on it.
 * @param {Trail} t
 * @returns {TrailPath}
 */
export function pathOf(t) {
  const stops = chainTo(t, t.at);
  const here = stops.length - 1;
  for (let s = stopOf(t, t.at); s && s.last >= 0;) {
    s = stopOf(t, s.last);
    if (s) stops.push(s);
  }
  return { stops, here };
}

/** The ways taken from `s` that are not `next`, each as its own line on along the last way gone,
 * the newest first. @param {Trail} t @param {Stop} s @param {number} next @returns {SidePath[]} */
function sidesOf(t, s, next) {
  /** @type {SidePath[]} */
  const out = [];
  for (const k of s.kids) {
    if (k === next) continue;
    /** @type {PathStep[]} */
    const steps = [];
    for (let q = stopOf(t, k); q; q = stopOf(t, q.last)) steps.push({ stop: q, jump: !q.via, sides: sidesOf(t, q, q.last) });
    if (steps.length) out.push({ steps });
  }
  return out.reverse();
}

/**
 * The path as the reader is shown it, in the panel and on the web: one numbered line from its start,
 * the stop they are at on it, what lies past it when they came back, and at each stop the side paths
 * that left it there. A path of another time (another start) is an earlier path, the newest first.
 * @param {Trail} t @returns {PathTree}
 */
export function pathTree(t) {
  const { stops, here } = pathOf(t);
  /** @type {PathRow[]} */
  const rows = stops.map((s, i) => ({
    stop: s, n: i + 1, kind: i < here ? 'way' : i === here ? 'here' : 'ahead', jump: i > 0 && !s.via,
    sides: sidesOf(t, s, i + 1 < stops.length ? stops[i + 1].id : -1),
  }));
  const root = stops.length ? stops[0].id : -1;
  /** @type {EarlierPath[]} */
  const earlier = [];
  for (const first of t.stops) {
    if (first.parent >= 0 || first.id === root) continue;
    let end = first, count = 1;
    for (let q = stopOf(t, first.last); q; q = stopOf(t, q.last)) { end = q; count++; }
    earlier.push({ id: end.id, first, end, count });
  }
  return { rows, here, earlier: earlier.reverse() };
}

/** The least of the canon the path is shown in, verses, and the share of it past which the whole is. */
const PATH_NEAREST = 1600;
const PATH_CLOSE = 0.34;

/** Nothing drawn: the reader is not looking at their path. @type {PathPicture} */
export const NO_PATH = Object.freeze({ ids: null, side: null, key: '', stops: null });

/** Whether a stop is a verse (or a run of them). Trails kept before 2026-12-23 hold books, chapters and
 * the whole web as well: those are listed as they were, with no verse to read and no mark on the web.
 * @param {Stop} s */
export const isVerseStop = (s) => !!s.via || !!(s.open && s.open.mode === 'verse');

/** The last verse of a stop: a passage ("Matthew 5:34-35") is read, sent and set out from whole. @param {any} s */
export const endOf = (s) => (s.open && s.open.verseEnd) || s.verse;
/** Whether an arrival is within a verse stop: any verse of its passage. @param {Stop} s @param {JourneyEntry} e */
const holds = (s, e) => !!(s.open && s.open.mode === 'verse') && s.verse <= e.verse && endOf(s) >= endOf(e);

/** A stop's thread as the top pass takes it: an OpenBible arc's id, or a prophecy pair k as -1 - k. */
const threadOf = (/** @type {Stop} */ s) => (s.via && s.via.arc >= 0 ? (s.via.prophecy ? -1 - s.via.arc : s.via.arc) : null);

/**
 * Where the camera looks at a path whose verses stand so close in the Bible that on the whole web their
 * numbers would be one pile: from its first verse there to its last, side paths aside, with room for
 * the end marks. Null for any other: it is seen on the whole web, where the reader knows their way.
 * @param {PathPicture} p @param {number} total  the canon's verse count
 * @returns {{ x0: number, x1: number } | null}
 */
export function pathFrame(p, total) {
  const at = (p.stops || []).filter((s) => s.kind !== 'side').map((s) => s.verse);
  if (!at.length) return null;
  const lo = Math.min(...at), hi = Math.max(...at) + 1;
  // never nearer than a book or two: a path of two verses in one chapter keeps its surroundings
  const w = Math.max((hi - lo) * 1.24, PATH_NEAREST);
  if (hi - lo < 2 || w > total * PATH_CLOSE) return null;
  const x0 = Math.min(Math.max((lo + hi - w) / 2, 0), total - w);
  return { x0, x1: x0 + w };
}

/**
 * The path as the web draws it: the threads of the way to where the reader is, those of every way
 * off it and on past it, and the stops, numbered as the panel numbers them.
 * @param {Trail} t @returns {PathPicture}
 */
export function pathPicture(t) {
  const { rows } = pathTree(t);
  if (!rows.length) return NO_PATH;
  /** @type {number[]} */
  const ids = [], side = [];
  /** @type {any[]} */
  const stops = [];
  const put = (/** @type {number[]} */ list, /** @type {Stop} */ s) => { const k = threadOf(s); if (k !== null) list.push(k); };
  const walk = (/** @type {SidePath[]} */ sides) => {
    for (const p of sides) for (const q of p.steps) {
      put(side, q.stop);
      if (isVerseStop(q.stop)) stops.push({ id: q.stop.id, verse: q.stop.verse, n: 0, kind: 'side' });
      walk(q.sides);
    }
  };
  for (const r of rows) {
    put(r.kind === 'ahead' ? side : ids, r.stop);
    walk(r.sides);
    if (isVerseStop(r.stop)) stops.push({ id: r.stop.id, verse: r.stop.verse, n: r.n, kind: r.kind });
  }
  return { ids: Int32Array.from(ids), side: Int32Array.from(side), key: ids.join(',') + '/' + side.join(','), stops };
}

/** The verses of the path the reader is on, its side paths with it, once per trail: an earlier path is
 * another one, and on none of them there are none. @type {WeakMap<Trail, Set<number>>} */
const VISITED = new WeakMap();
/** @param {Trail} t @returns {Set<number>} */
export function visitedOf(t) {
  let s = VISITED.get(t);
  if (!s) {
    s = new Set();
    // from its first stop: a stop's parent always stands before it in the list
    const own = new Set(chainTo(t, t.at).slice(0, 1).map((x) => x.id));
    for (const x of t.stops) if (own.has(x.id) || own.has(x.parent)) { own.add(x.id); for (let v = x.verse; v <= endOf(x); v++) s.add(v); }
    VISITED.set(t, s);
  }
  return s;
}

/* ── the pure updates: a trail in, a new trail out (the old one is never changed) ── */

/** A working copy: the stops array copied, a stop copied before its first change. */
function draft(t) {
  const stops = t.stops.slice();
  const pos = new Map(stops.map((s, i) => [s.id, i]));
  const own = new Set();
  return {
    stops, at: t.at, next: t.next,
    /** @param {number} id @returns {Stop | null} */
    get(id) { const i = pos.get(id); return i === undefined ? null : stops[i]; },
    /** @param {number} id @returns {Stop} a stop of this draft's own to change */
    edit(id) {
      const i = /** @type {number} */ (pos.get(id));
      if (!own.has(id)) { stops[i] = Object.assign({}, stops[i], { kids: stops[i].kids.slice() }); own.add(id); }
      return stops[i];
    },
    /** @param {JourneyEntry} e @param {number} parent @returns {number} the new stop's id */
    add(e, parent) {
      const id = this.next++;
      /** @type {Stop} */
      const s = { verse: e.verse, label: typeof e.label === 'string' ? e.label : '', id, parent, kids: [], last: -1 };
      if (e.open !== undefined) s.open = e.open;
      if (e.span) s.span = e.span;
      if (e.via) s.via = e.via;
      pos.set(id, stops.length);
      stops.push(s);
      own.add(id);
      if (parent >= 0) { const p = this.edit(parent); p.kids.push(id); p.last = id; }
      return id;
    },
    /** @param {number} id */
    remove(id) {
      const i = pos.get(id);
      if (i === undefined) return;
      const s = stops[i];
      stops.splice(i, 1);
      pos.clear();
      stops.forEach((x, k) => pos.set(x.id, k));
      if (s.parent >= 0 && pos.has(s.parent)) {
        const p = this.edit(s.parent);
        p.kids = p.kids.filter((k) => k !== id);
        if (p.last === id) p.last = p.kids.length ? p.kids[p.kids.length - 1] : -1;
      }
    },
    /** @returns {Trail} */
    done() { return { stops: this.stops, at: this.at, next: this.next }; },
  };
}

/** A stop's fields an arrival refreshes: its panel, its zoom, its words; its thread when the
 * arrival names one. */
function refresh(d, id, e) {
  const s = d.edit(id);
  if (e.open !== undefined) s.open = e.open;
  if (e.span) s.span = e.span;
  if (typeof e.label === 'string' && e.label) s.label = e.label;
  if (e.via) s.via = e.via;
}

/** The stop gone on to from `from` at `verse`, or null. */
function kidAt(d, from, verse) {
  for (const k of from.kids) {
    const s = d.get(k);
    if (s && s.verse === verse) return s;
  }
  return null;
}

/** Point each stop on the way to `id` at the next one, so Forward from any of them walks on to it. */
function headTo(d, id) {
  let s = d.get(id);
  while (s && s.parent >= 0) {
    const p = d.get(s.parent);
    if (!p) break;
    if (p.last !== s.id) d.edit(p.id).last = s.id;
    s = p;
  }
  d.at = id;
}

/** Past the cap, the oldest branch ends go: a stop no way leads on from, neither where the reader
 * is nor on the way there or on. */
function prune(d) {
  if (d.stops.length <= TRAIL_CAP) return;
  const keep = new Set();
  for (const s of pathOf(d.done()).stops) keep.add(s.id);
  while (d.stops.length > TRAIL_CAP) {
    const end = d.stops.find((s) => !s.kids.length && !keep.has(s.id));
    if (!end) break;
    d.remove(end.id);
  }
}

/**
 * The trail after an arrival (pure, so the rules have their own tests).
 * @param {Trail} t
 * @param {JourneyEntry} entry
 * @param {JourneyEntry | null} [origin]
 * @returns {Trail}
 */
export function arrive(t, entry, origin) {
  if (!valid(entry)) return t;
  const d = draft(t);
  let from = d.get(d.at);
  if (!from) {
    // the first arrival: where the reader set out from, then where they arrived
    const root = valid(origin) && origin.verse !== entry.verse ? d.add(/** @type {JourneyEntry} */ (origin), -1) : -1;
    d.at = d.add(entry, root);
    return d.done();
  }
  if (entry.via && valid(origin) && (origin.verse < from.verse || origin.verse > endOf(from))) {
    // a thread that sets out from somewhere other than where the reader is: its near end first,
    // so the stop before the arrival is the verse its thread came from
    const there = kidAt(d, from, /** @type {JourneyEntry} */ (origin).verse);
    const id = there ? there.id : d.add(/** @type {JourneyEntry} */ (origin), from.id);
    headTo(d, id);
    from = /** @type {Stop} */ (d.get(id));
  }
  const back = from.parent >= 0 ? d.get(from.parent) : null;
  if (from.verse === entry.verse) {
    // where the reader is: one stop, its panel and zoom refreshed
    refresh(d, from.id, entry);
    headTo(d, from.id);
  } else if (back && entry.via && holds(back, entry)) {
    // the way it came: a step back, not a longer trail, and the passage it left stays that passage
    headTo(d, back.id);
  } else if (back && back.verse === entry.verse) {
    refresh(d, back.id, Object.assign({}, entry, { via: null }));
    headTo(d, back.id);
  } else {
    const again = kidAt(d, from, entry.verse);
    if (again) { refresh(d, again.id, entry); headTo(d, again.id); } else headTo(d, d.add(entry, from.id));
  }
  prune(d);
  return d.done();
}

/**
 * The trail with the reader at stop `id` (Back, Forward, a crumb, a path's stop): the stops on
 * the way there point on to it, so Forward from any of them walks back to it.
 * @param {Trail} t @param {number} id @returns {Trail}
 */
export function moveTo(t, id) {
  if (!stopOf(t, id)) return t;
  const d = draft(t);
  headTo(d, id);
  // already there, and every stop on the way already pointing on to it: the same trail
  if (d.at === t.at && d.stops.every((s, i) => s === t.stops[i])) return t;
  return d.done();
}

/* ── the trail as plain data (the resume point; leaving for the reader and coming back) ── */

/** A panel spec as kept: the shapes openPanel opens, without the lit list (a verse lights its own
 * threads again as it opens). @param {any} o */
function keptOpen(o) {
  if (o === null) return null;
  if (!o || typeof o !== 'object') return undefined;
  const int = (x) => Number.isInteger(x) && x >= 0;
  if (o.mode === 'verse' && int(o.verse)) return int(o.verseEnd) ? { mode: 'verse', verse: o.verse, verseEnd: o.verseEnd } : { mode: 'verse', verse: o.verse };
  if (o.mode === 'group' && int(o.chapter)) return { mode: 'group', ids: [], label: typeof o.label === 'string' ? o.label : '', chapter: o.chapter };
  if (o.mode === 'connection' && int(o.arc)) return o.prophecy ? { mode: 'connection', arc: o.arc, prophecy: true } : { mode: 'connection', arc: o.arc };
  if (o.mode === 'letter' && typeof o.letterKey === 'string') return { mode: 'letter', letterKey: o.letterKey };
  return undefined;
}

/** The trail as plain data: every stop's own fields, its panel without the lit list. @param {Trail} t */
export function trailForStorage(t) {
  if (!t || !t.stops.length) return null;
  return {
    v: 1, at: t.at,
    stops: t.stops.map((s) => {
      const o = { id: s.id, verse: s.verse, label: s.label, parent: s.parent, last: s.last };
      const open = keptOpen(s.open);
      if (open !== undefined) o.open = open;
      if (s.span) o.span = [s.span[0], s.span[1]];
      if (s.via) o.via = s.via.prophecy ? { arc: s.via.arc, prophecy: true } : { arc: s.via.arc };
      return o;
    }),
  };
}

/**
 * A kept trail back as a trail, or null when it is not one (checked field by field: it comes from
 * the resume point, which a later build may read). `total` (when known) is the canon's verse count.
 * @param {any} raw @param {number} [total] @returns {Trail | null}
 */
export function restoreTrail(raw, total) {
  if (!raw || raw.v !== 1 || !Array.isArray(raw.stops) || !raw.stops.length) return null;
  const int = (x) => Number.isInteger(x) && x >= 0;
  /** @type {Stop[]} */
  const stops = [];
  const ids = new Set();
  for (const r of raw.stops) {
    if (!r || !int(r.id) || ids.has(r.id) || !int(r.verse) || (total > 0 && r.verse >= total)) return null;
    // a stop's parent is an earlier stop (ids only grow), so a kept trail can hold no loop
    if (!(r.parent === -1 || (int(r.parent) && ids.has(r.parent)))) return null;
    ids.add(r.id);
    /** @type {Stop} */
    const s = { id: r.id, verse: r.verse, label: typeof r.label === 'string' ? r.label.slice(0, 80) : '', parent: r.parent, kids: [], last: -1 };
    const open = keptOpen(r.open);
    if (open !== undefined) s.open = open;
    if (Array.isArray(r.span) && r.span.length === 2 && r.span.every(Number.isFinite) && r.span[0] < r.span[1]) s.span = [r.span[0], r.span[1]];
    if (r.via && int(r.via.arc)) s.via = r.via.prophecy ? { arc: r.via.arc, prophecy: true } : { arc: r.via.arc };
    stops.push(s);
  }
  const byId = new Map(stops.map((s) => [s.id, s]));
  for (const s of stops) if (s.parent >= 0) /** @type {Stop} */ (byId.get(s.parent)).kids.push(s.id);
  const kept = new Map(raw.stops.map((r) => [r.id, r.last]));
  for (const s of stops) {
    const l = kept.get(s.id);
    s.last = s.kids.indexOf(l) >= 0 ? l : (s.kids.length ? s.kids[s.kids.length - 1] : -1);
  }
  const at = byId.has(raw.at) ? raw.at : stops[stops.length - 1].id;
  // whole, past the cap too: a path with no way off it keeps every stop (prune), and the reader stands at its end
  return { stops, at, next: Math.max(...ids) + 1 };
}

/**
 * A kept trail with the prophecies the data hold now: a pair is kept by its number, which an update moves when the
 * studies gain or lose one. A pair that no longer joins its stop to the one before gives way to the one that does; with
 * none, it stays while it still ends at its stop (the one before may have been a longer passage then), or goes (a jump).
 * @param {Trail} t @param {any} g @returns {Trail}
 */
function relinked(t, g) {
  /** The pair's other end from a stop, or -1 when it does not end there. */
  const far = (/** @type {Stop} */ s, /** @type {any} */ p) => (!p ? -1 : p.a === s.verse ? p.b : p.b === s.verse ? p.a : -1);
  const joins = (/** @type {Stop} */ s, /** @type {any} */ p) => {
    const from = stopOf(t, s.parent), v = far(s, p);
    return v >= 0 && (!from || v >= from.verse && v <= endOf(from));
  };
  let same = true;
  const stops = t.stops.map((s) => {
    const was = s.via && s.via.prophecy ? g.prophecy[s.via.arc] : null;
    if (!s.via || !s.via.prophecy || joins(s, was)) return s;
    const arc = g.prophecy.findIndex((/** @type {any} */ p) => joins(s, p));
    if (arc < 0 && far(s, was) >= 0) return s;
    same = false;
    return Object.assign({}, s, { via: arc < 0 ? undefined : { arc, prophecy: true } });
  });
  return same ? t : Object.assign({}, t, { stops });
}

/**
 * The screen's trail. Its identity changes only when the trail does (the selection hook's
 * callbacks list it, and the panel re-renders on it).
 * @param {{ flyTo?: (target: object, opts?: object) => Promise<boolean>,
 *   seekTo?: (verse: number, from?: number) => Promise<boolean>, initial?: any, total?: number, fresh?: boolean, graph?: any }} [deps]
 *   flyTo, seekTo: the camera's (use-web-camera.js); without them a step only moves the trail. initial: a kept
 *   trail (trailForStorage) to start from, the resume point's or the saved spot's. fresh: the web
 *   opened somewhere of its own (a door in from the reader, another day): the kept paths stay, but
 *   the reader is on none of them, so the next arrival sets out a new path beside them (`left` is
 *   where they were)
 * @returns {Journey}
 */
export function useJourney(deps) {
  const flyTo = deps && deps.flyTo, seekTo = deps && deps.seekTo;
  const [first] = React.useState(() => {
    const kept = deps ? restoreTrail(deps.initial, deps.total) : null;
    if (!kept) return { trail: EMPTY_TRAIL, left: -1 };
    return deps && deps.fresh ? { trail: Object.assign({}, kept, { at: -1 }), left: kept.at } : { trail: kept, left: -1 };
  });
  const [trail, setTrail] = React.useState(first.trail);
  const trailRef = React.useRef(trail);
  // where the reader was, while they are on no path
  const [left, setLeft] = React.useState(first.left);
  const leftRef = React.useRef(left);
  leftRef.current = left;
  const panelRef = React.useRef(/** @type {JourneyPanel | null} */ (null));
  // the trail whose stop the camera is on its way to: its card opens on landing, and until then the reader is there
  const dueRef = React.useRef(/** @type {Trail | null} */ (null));
  const flyRef = React.useRef({ flyTo, seekTo });
  flyRef.current = { flyTo, seekTo };

  const set = React.useCallback((/** @type {Trail} */ next) => {
    if (next === trailRef.current) return;
    trailRef.current = next.stops.length ? next : EMPTY_TRAIL;
    setTrail(trailRef.current);
    if (trailRef.current.at >= 0) setLeft(-1);
  }, []);

  const graph = deps && deps.graph;
  React.useEffect(() => { if (graph) set(relinked(trailRef.current, graph)); }, [graph, set]);

  const push = React.useCallback((entry, origin) => {
    set(arrive(trailRef.current, entry, origin));
    return stopOf(trailRef.current, trailRef.current.at);
  }, [set]);

  const clear = React.useCallback(() => { if (trailRef.current.stops.length) { set(EMPTY_TRAIL); setLeft(-1); } }, [set]);

  const leave = React.useCallback(() => {
    const t = trailRef.current;
    if (t.at < 0) return;
    set(Object.assign({}, t, { at: -1 }));
    setLeft(t.at);
  }, [set]);

  // each stream connects its part (the go-to the panel API, the selection isAt): merged, not swapped
  const connect = React.useCallback((panel) => {
    panelRef.current = panel ? Object.assign({}, panelRef.current, panel) : null;
  }, []);

  /** Take the reader to the trail `next` puts them at: the camera flies there and the stop's panel
   * opens on landing, unless they closed the card on the way, or opened another; a flight cut short
   * puts the trail back as it was (`was`). */
  const travel = React.useCallback((/** @type {Trail} */ was, /** @type {Trail} */ next, /** @type {any} */ instead = null) => {
    const to = stopOf(next, next.at);
    if (!to) return null;
    const from = stopOf(was, was.at), wasLeft = leftRef.current;
    set(next);
    const then = trailRef.current, open = instead || to.open;
    const shown = () => { const p = panelRef.current; return p && p.shown && p.shown(); }, had = shown();
    dueRef.current = then;
    /** The flight's end: there, or cut short. */
    const end = (/** @type {boolean} */ there) => {
      if (dueRef.current === then) dueRef.current = null;
      if (!there) { if (trailRef.current === then) { set(was); if (was.at < 0) setLeft(wasLeft); } return; }
      const p = panelRef.current;
      if (!p || shown() !== had) return;
      if (open === null && p.closePanel) p.closePanel();
      if (!open) return;
      if (p.openPanel) p.openPanel(open, { frame: false });
      if (open.lit && p.lightThreads) p.lightThreads(open.lit);
    };
    // a verse is shown where the reader can see it and what they left (seekTo); an older stop, a
    // chapter or a book, is its span
    const { flyTo: fly, seekTo: seek } = flyRef.current;
    const verse = !to.span || (to.open && to.open.mode === 'verse');
    const go = verse && typeof seek === 'function' ? () => seek(to.verse, from && from.id !== to.id ? from.verse : -1)
      : typeof fly === 'function' ? () => fly(to.span ? { x0: to.span[0], x1: to.span[1] } : { x: to.verse + 0.5 }) : null;
    if (go) Promise.resolve(go()).then(end, () => end(false));
    else end(true);
    return to;
  }, [set]);

  /** Whether the panel shows the stop the reader is at (no panel connected: it does). */
  const showing = React.useCallback((/** @type {Stop} */ s) => {
    const p = panelRef.current;
    return !p || typeof p.isAt !== 'function' || !!p.isAt(s);
  }, []);

  const back = React.useCallback(() => {
    const t = trailRef.current;
    const here = stopOf(t, t.at);
    if (!here) return null;
    // the panel moved on from where the reader stands (a line tapped on the way, the panel closed):
    // Back is the way back to it first
    if (dueRef.current !== t && !showing(here)) return travel(t, t);
    return here.parent >= 0 ? travel(t, moveTo(t, here.parent)) : null;
  }, [travel, showing]);

  const forward = React.useCallback(() => {
    const t = trailRef.current;
    const here = stopOf(t, t.at);
    return here && here.last >= 0 ? travel(t, moveTo(t, here.last)) : null;
  }, [travel]);

  const go = React.useCallback((/** @type {number} */ id, /** @type {any} */ open = null) => {
    const t = trailRef.current;
    const s = stopOf(t, id);
    if (!s) return null;
    if (id === t.at && !open && showing(s)) return s;
    return travel(t, moveTo(t, id), open);
  }, [travel, showing]);

  /** Whether the reader is on the way to a stop, its card not yet up. */
  const flying = React.useCallback(() => dueRef.current !== null && dueRef.current === trailRef.current, []);

  /** The paths as they stand, to put back: the first tap of a double opened a verse, and the reader only zooms. */
  const hold = React.useCallback(() => {
    const t = trailRef.current, l = leftRef.current;
    return () => { set(t); setLeft(l); };
  }, [set]);

  // on no path, the kept trail still says where the reader was
  const snapshot = React.useCallback(() => {
    const t = trailRef.current;
    return trailForStorage(t.at < 0 && leftRef.current >= 0 ? Object.assign({}, t, { at: leftRef.current }) : t);
  }, []);

  return React.useMemo(() => ({
    trail, tree: pathTree(trail), here: stopOf(trail, trail.at), left: stopOf(trail, left), stack: chainTo(trail, trail.at),
    push, back, forward, go, leave, clear, connect, snapshot, hold, flying,
  }), [trail, left, push, back, forward, go, leave, clear, connect, snapshot, hold, flying]);
}
