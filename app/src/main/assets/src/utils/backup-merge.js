// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   backup-merge — merge a backup into what is on this phone (Corbin 11-28: "merging data should be an option too in
   the app"; the rules are the hub's ORDER-merge, 1-12)
   ═══════════════════════════════════════════════════════════════════════
   Pure: the phone's stores (as an export reads them from IndexedDB) and the file's in; the stores to write, the
   counts and the media the merged journal lacks out. No store, no UI, no clock. The hub runs this same function
   against a real file before it touches a phone. The write goes through Restore's guarded path (backup.js, its
   `merge` mode), so a crash mid-merge is no worse than one mid-restore.

   What merge means:
   1. Nothing on the phone is removed or overwritten, except by rule 3.
   2. Records with ids (highlights by group, notes, bookmarks, links, notebooks, journal entries and notebooks,
      reading plans): the union by id, the phone's order first and the file's new ones after.
   3. One id on both sides with different content: the copy edited later (`updated`, else `created`) wins; equal
      or no time, the phone's. A highlight is judged as its whole group (its segments go together). A journal entry
      taken from the file keeps the photos and voice notes that only the phone's copy names.
   4. The same thing made twice under two ids is one copy, the phone's: a highlight group with the same style on the
      same ranges; a bookmark on the same place, with the same name; a link with the same two ends. Only when nothing would be lost: a
      twin that holds a note (or a bookmark thought) the phone's copy does not hold word for word is kept.
   5. Read marks: read on either side is read, at the higher count. Plan ticks: joined. The reading streak and
      stats never end lower than either side (the later run; totals and days at the larger).
   6. The same plan on both sides (one id, or one plan running on each under two ids; one he put together himself is the
      same when it reads the same): one run, its ticks joined, its dates and settings from the side further along (more
      ticks; a tie is the phone's), the phone's id kept.
   7. History and the link picker's recent places: joined by time, newest first, cut at the app's own caps. The
      places to continue from (lastReadChapters, lastReadLetterMap) stay the phone's; the file adds only books the
      phone has none for.
   8. Journal photos and voice notes come with their entries (backup.js lands the file's media the phone lacks);
      `missingMedia` names what an entry from the file points at that neither side holds.
   9. Kept as the phone has them: tabs and the rest of the session (vot-state's tabs, activeTabIdx, theme, settings,
      activeReadKey), the Garden page, Home and Library order, the note default, the prophecy cards' open state,
      the tutorial flags (not in `stores`), downloads (songKept, the playback rate).
   10. The audio library's shelves and the places in recordings: joined; a place keeps the later touch.
   11. Derived parts: the journal stats are recomputed from the merged entries when the journal changed.
   12. There are no tombstones: a record this phone deleted that the file still has comes back.
   A bookmark is counted once for its page, however many records an older version kept on it (hl-keys.js pagesMarked).
   A part this app does not know is left as the phone has it. A file part that fails its shape check (`validate`)
   is left out, named in `skipped`. Total: odd input merges as empty and never throws.
   ═══════════════════════════════════════════════════════════════════════ */

import { dayKey } from './day-words.js';
import { pagesMarked } from './hl-keys.js';

/** Parts a merge never writes: the phone's own setup (rule 9). */
export const MERGE_PHONE_ONLY = Object.freeze(['vot-garden-pos', 'vot-home-order', 'vot-library-order', 'vot-note-default', 'vot-prophecy-cards']);
/** vot-state's session fields, always the phone's (rule 9). */
const SESSION_FIELDS = ['tabs', 'activeTabIdx', 'theme', 'settings', 'activeReadKey'];
const HISTORY_CAP = 2000;        // history-store.js
const RECENT_NAV_CAP = 30;       // recent-nav-store.js
const AUDIO_SAVED_CAP = 100, AUDIO_RECENT_CAP = 30, SONG_SAVED_CAP = 5000, SONG_RECENT_CAP = 30, SONG_SETS_CAP = 200, AUDIO_POSITIONS_CAP = 200;   // store-merge.js
const WPM_SAMPLES_CAP = 50, STATS_MAX_DAYS = 400;   // reading-stats-store.js

/* ── small total helpers ─────────────────────────────────────────────── */
/** @param {any} x @returns {any[]} */
const arr = (x) => (Array.isArray(x) ? x : []);
/** @param {any} x @returns {Record<string, any>} */
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
/** @param {any} x @returns {number} */
const num = (x) => { const n = Number(x); return isFinite(n) && n > 0 ? n : 0; };
/** The time a record was last changed: `updated`, else `created`, else 0. @param {any} r */
const stamp = (r) => (r && typeof r === 'object' ? (typeof r.updated === 'number' ? r.updated : typeof r.created === 'number' ? r.created : 0) : 0);
/** @param {any} x @returns {any} a deep copy (stores hold JSON) */
const copy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
/** JSON with the keys sorted, so two copies built in another order still compare equal. @param {any} v @returns {string} */
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return v === undefined ? 'null' : JSON.stringify(v);
}
/** @param {any} a @param {any} b */
const same = (a, b) => canon(a) === canon(b);
/** The phone's copy unless the file's was edited strictly later (rule 3). @param {any} phone @param {any} file */
const later = (phone, file) => (stamp(file) > stamp(phone) ? file : phone);

/**
 * @typedef {{ notes: number, highlights: number, bookmarks: number, links: number, notebooks: number, journal: number,
 *   journalNotebooks: number, plans: number, readMarks: number, planReadings: number, recordings: number, songs: number, playlists: number }} MergeAdded
 *   planReadings: read in a plan that was here already
 * @typedef {{ recordings: number, songs: number, playlists: number, places: number }} MergeFull
 *   what the file held that a full shelf had no room for (the phone's own all stay; lw-data-21)
 * @typedef {{ added: MergeAdded, already: number, newer: number, twins: number, full?: MergeFull }} MergeCounts
 * @typedef {{ stores: Record<string, any>, counts: MergeCounts, missingMedia: string[], skipped: string[], took: string[] }} MergeResult
 *   took: the phone's entries and notes whose place the file's newer copy took (rule 3), by id
 */

/* ── highlights and notes (rules 2-4) ────────────────────────────────── */
/** Group id of a segment. @param {any} s @returns {string} */
const gidOf = (s) => String((s && (s.groupId || s.id)) || '');
/**
 * Every group of an annotations map: its segments (in map order), its time and its shape (style + ranges).
 * @param {Record<string, any>} map
 */
function groupsOf(map) {
  /** @type {Map<string, { segs: { key: string, ann: any }[], at: number, sig: string }>} */
  const out = new Map();
  for (const [key, list] of Object.entries(map)) {
    for (const ann of arr(list)) {
      if (!ann || typeof ann !== 'object') continue;
      const gid = gidOf(ann);
      if (!gid) continue;
      const g = out.get(gid) || { segs: [], at: 0, sig: '' };
      g.segs.push({ key, ann });
      g.at = Math.max(g.at, stamp(ann));
      out.set(gid, g);
    }
  }
  for (const g of out.values()) {
    const kind = (k) => (k === 'note' || !k ? 'highlight' : String(k));
    g.sig = kind(g.segs[0].ann.kind) + '|' + g.segs.map((s) => s.key + ':' + s.ann.start + '-' + s.ann.end).sort().join(',');
  }
  return out;
}
/** What a note adds to its highlight, to tell a true twin (rule 4). @param {any} n */
const noteWords = (n) => (n && typeof n === 'object' ? 'n:' + String(n.body || '') : '-');

/**
 * @param {any} phoneAnn @param {any} fileAnn @param {any} phoneNotes @param {any} fileNotes @param {MergeCounts} counts
 * @param {Map<string, string>} kept  a twin's id to the id of the phone's copy, for the cards that name it
 * @returns {{ ann: Record<string, any[]>, notes: Record<string, any> }}
 */
function mergeHighlightsAndNotes(phoneAnn, fileAnn, phoneNotes, fileNotes, counts, kept) {
  const PA = obj(phoneAnn), FA = obj(fileAnn), PN = obj(phoneNotes), FN = obj(fileNotes);
  const P = groupsOf(PA), F = groupsOf(FA);
  /** @type {Map<string, string[]>} */ const bySig = new Map();
  for (const [gid, g] of P) bySig.set(g.sig, (bySig.get(g.sig) || []).concat(gid));
  /** @type {Map<string, 'add' | 'replace'>} */ const take = new Map();
  /** @type {Set<string>} */ const twinGids = new Set();
  for (const [gid, g] of F) {
    const mine = P.get(gid);
    if (mine) {
      if (g.at > mine.at) { take.set(gid, 'replace'); counts.newer++; } else counts.already++;
      continue;
    }
    const twin = (bySig.get(g.sig) || []).find((p) => noteWords(PN[p]) === noteWords(FN[gid]));
    if (twin) { twinGids.add(gid); kept.set(gid, twin); counts.twins++; continue; }
    take.set(gid, 'add');
    if (!FN[gid]) counts.added.highlights++;
  }
  /** @type {Record<string, any[]>} */ const ann = {};
  for (const [key, list] of Object.entries(PA)) {
    const kept = arr(list).filter((s) => take.get(gidOf(s)) !== 'replace');
    ann[key] = copy(kept);
  }
  for (const [key, list] of Object.entries(FA)) {
    for (const s of arr(list)) {
      if (!s || typeof s !== 'object' || !take.has(gidOf(s))) continue;
      const bucket = ann[key] || (ann[key] = []);
      if (bucket.some((x) => x && x.id === s.id)) continue;   // one id per bucket: the phone's stays
      bucket.push(copy(s));
    }
  }
  for (const key of Object.keys(ann)) if (!ann[key].length) delete ann[key];

  /** @type {Record<string, any>} */ const notes = copy(PN);
  for (const [gid, n] of Object.entries(FN)) {
    if (!n || typeof n !== 'object' || twinGids.has(gid)) continue;
    if (gid in PN) {
      const won = later(PN[gid], n);
      if (won === n && !same(n, PN[gid])) { notes[gid] = copy(n); counts.newer++; } else counts.already++;
    } else { notes[gid] = copy(n); counts.added.notes++; }
  }
  return { ann, notes };
}

/* ── lists of records by id (rules 2-4) ──────────────────────────────── */
/**
 * @param {any[]} phone @param {any[]} file @param {(r: any) => string} idOf
 * @param {((r: any) => string) | null} twinKey  the same thing under another id, '' when it has none
 * @param {MergeCounts} counts @param {keyof MergeAdded} kind
 * @param {Map<string, string>} [kept]  as in mergeHighlightsAndNotes
 * @returns {{ list: any[], fromFile: any[] }}
 */
function mergeById(phone, file, idOf, twinKey, counts, kind, kept) {
  const out = copy(phone.filter((r) => r && typeof r === 'object'));
  /** @type {Map<string, number>} */ const at = new Map();
  out.forEach((r, i) => { const id = idOf(r); if (id && !at.has(id)) at.set(id, i); });
  const twins = new Map(twinKey ? out.map((r) => [twinKey(r), idOf(r)]) : []);
  /** @type {any[]} */ const fromFile = [];
  for (const r of file) {
    if (!r || typeof r !== 'object') continue;
    const id = idOf(r);
    if (id && at.has(id)) {
      const i = /** @type {number} */ (at.get(id));
      if (later(out[i], r) === r && !same(out[i], r)) { out[i] = copy(r); fromFile.push(r); counts.newer++; } else counts.already++;
      continue;
    }
    const tk = twinKey ? twinKey(r) : '';
    if (tk && twins.has(tk)) { if (kept) kept.set(id, twins.get(tk)); counts.twins++; continue; }
    out.push(copy(r));
    if (id) at.set(id, out.length - 1);
    fromFile.push(r);
    counts.added[kind]++;
  }
  return { list: out, fromFile };
}
/** @param {any} r */
const idField = (r) => String((r && r.id) || '');
/** A bookmark's place, with the words it carries: a name typed on the other device is kept too. @param {any} b */
const bookmarkTwin = (b) => (b && b.hlKey ? [b.hlKey, b.label || '', b.thought || ''].join('|') : '');
/** @param {any[]} phone @param {any[]} file @param {MergeCounts} counts @param {Map<string, string>} kept @returns {any[]} */
function mergeBookmarks(phone, file, counts, kept) {
  const c = { added: { bookmarks: 0 }, already: 0, newer: 0, twins: 0 };
  const { list } = mergeById(phone, file, idField, bookmarkTwin, /** @type {any} */ (c), 'bookmarks', kept);
  const added = pagesMarked(list).size - pagesMarked(phone).size, rest = pagesMarked(file).size - added, newer = Math.min(c.newer, rest);
  counts.added.bookmarks = added;
  counts.newer += newer;
  counts.already += rest - newer;
  return list;
}
/** @param {any} e */
const end = (e) => { const o = obj(e); return [o.type, o.key, o.start, o.end, o.verseEnd].map((x) => (x == null ? '' : String(x))).join('|'); };
/** @param {any} l */
const linkTwin = (l) => (l && l.source && l.target ? end(l.source) + '>' + end(l.target) : '');

/** The photos and voice notes that only the phone's copy of an entry names stay in the file's copy of it, each after the part it
 *  followed: they were deleted with the week (rule 1). A moment newer then, so the other device takes them from here.
 *  @param {any} entry @param {any} phone */
function keepMedia(entry, phone) {
  const blocks = arr(entry.blocks).slice(), named = new Set(blocks.map((b) => b && b.mediaId));
  arr(phone.blocks).forEach((b, i, all) => {
    if (!b || !b.mediaId || named.has(b.mediaId)) return;
    const at = i ? blocks.findIndex((x) => x && all[i - 1] && x.id === all[i - 1].id) : -1;
    blocks.splice(i && at < 0 ? blocks.length : at + 1, 0, copy(b));
  });
  if (blocks.length === arr(entry.blocks).length) return;
  entry.blocks = blocks;
  entry.updated = stamp(entry) + 1;
}

/* ── reading plans (rules 5, 6) ──────────────────────────────────────── */
/** @param {any} p */
const liveRun = (p) => !!p && (p.status === 'running' || p.status === 'paused');
/** Ticks of both, the chosen copy's date where both hold one. @param {any} chosen @param {any} other */
const joinTicks = (chosen, other) => Object.assign({}, obj(other && other.ticks), obj(chosen && chosen.ticks));
/** @param {any} p */
const tickCount = (p) => Object.keys(obj(p && p.ticks)).length;
/** What a run reads. @param {any} p */
const readsOf = (p) => arr(p.tracks).flatMap((t) => arr(obj(t).items).map((it) => obj(it).k)).sort().join(' ');
/** Every plan he put together himself is called 'custom'. @param {any} p @param {any} r */
const samePlan = (p, r) => p.plan === r.plan && (p.plan !== 'custom' || readsOf(p) === readsOf(r));
/**
 * @param {any[]} phone @param {any[]} file @param {MergeCounts} counts
 * @returns {any[]}
 */
function mergePlans(phone, file, counts) {
  const out = copy(phone.filter((r) => r && typeof r === 'object'));
  const phoneRuns = out.length;   // a file run joins one of the phone's, never another of the file's own
  for (const r of file) {
    if (!r || typeof r !== 'object') continue;
    let i = out.findIndex((p) => p.id === r.id);
    const sameId = i >= 0;
    if (!sameId && liveRun(r)) i = out.findIndex((p, j) => j < phoneRuns && liveRun(p) && samePlan(p, r));
    if (i < 0) { out.push(copy(r)); counts.added.plans++; continue; }
    const p = out[i];
    const chosen = sameId ? later(p, r) : (tickCount(r) > tickCount(p) ? r : p);
    // keep the record's own key order, so a merge that adds nothing writes nothing
    const ticks = chosen === p ? Object.assign({}, obj(p.ticks), obj(r.ticks), obj(p.ticks)) : joinTicks(chosen, p);
    const next = Object.assign(copy(chosen), { id: p.id, ticks: copy(ticks) });
    // A run joined from another id carries the later of the two stamps, so the file's own copy of this run (same id)
    // judged next time is not "newer" than the join it is already in (a second merge then changes nothing).
    if (!sameId && typeof (p.updated ?? r.updated) === 'number') next.updated = Math.max(stamp(p), stamp(r));
    if (sameId && chosen === r && !same(p, r)) counts.newer++; else counts.already++;
    counts.added.planReadings += tickCount(next) - tickCount(p);
    out[i] = same(next, p) ? p : next;
  }
  return out;
}

/* ── the read ledger and the session (rules 5, 7, 9) ─────────────────── */
/** A read count; old data holds `true` for one read. @param {any} v */
const readCount = (v) => (v === true ? 1 : num(v));
/** @param {any} phone @param {any} file @param {MergeCounts} counts */
function mergeState(phone, file, counts) {
  const P = obj(phone), F = obj(file);
  /** @type {Record<string, any>} */ const out = phone && typeof phone === 'object' && !Array.isArray(phone) ? copy(P) : {};
  for (const f of SESSION_FIELDS) if (!(f in P)) delete out[f];
  const readItems = copy(obj(P.readItems));
  for (const [k, v] of Object.entries(obj(F.readItems))) {
    if (!(k in readItems)) { readItems[k] = v; counts.added.readMarks++; }
    else if (readCount(v) > readCount(readItems[k])) readItems[k] = v;
  }
  out.readItems = readItems;
  for (const f of ['lastReadChapters', 'lastReadLetterMap']) {
    if (!(f in P) && !(f in F)) continue;
    out[f] = Object.assign({}, copy(obj(F[f])), copy(obj(P[f])));
  }
  return out;
}

/* ── tallies, logs and listening (rules 5, 7, 10) ────────────────────── */
/** @param {any} phone @param {any} file */
function mergeStreak(phone, file) {
  const P = obj(phone), F = obj(file);
  const pd = String(P.lastReadDate || ''), fd = String(F.lastReadDate || '');
  let currentStreak = num(P.currentStreak), lastReadDate = P.lastReadDate == null ? null : P.lastReadDate;
  if (fd > pd) { currentStreak = num(F.currentStreak); lastReadDate = F.lastReadDate; }
  else if (fd === pd) currentStreak = Math.max(num(P.currentStreak), num(F.currentStreak));
  return Object.assign({}, copy(F), copy(P), {
    currentStreak, lastReadDate,
    longestStreak: Math.max(num(P.longestStreak), num(F.longestStreak), currentStreak),
    totalDays: Math.max(num(P.totalDays), num(F.totalDays)),
  });
}
/** @param {any} phone @param {any} file */
function mergeReadingStats(phone, file) {
  const P = obj(phone), F = obj(file);
  const out = Object.assign({}, copy(F), copy(P));
  for (const f of ['totalWordsRead', 'totalActiveMs', 'totalCompletions', 'rereads']) if (f in P || f in F) out[f] = Math.max(num(P[f]), num(F[f]));
  if ('wordsByDay' in P || 'wordsByDay' in F) {
    /** @type {Record<string, number>} */ const days = Object.assign({}, copy(obj(F.wordsByDay)), copy(obj(P.wordsByDay)));
    for (const [d, n] of Object.entries(obj(F.wordsByDay))) days[d] = Math.max(num(days[d]), num(n));
    const keys = Object.keys(days).sort();
    for (let i = 0; i < keys.length - STATS_MAX_DAYS; i++) delete days[keys[i]];
    out.wordsByDay = days;
  }
  if ('wpmSamples' in P || 'wpmSamples' in F) out.wpmSamples = copy(arr(P.wpmSamples).length ? arr(P.wpmSamples) : arr(F.wpmSamples).slice(-WPM_SAMPLES_CAP));
  if ('progress' in P || 'progress' in F) {
    const prog = Object.assign({}, copy(obj(F.progress)), copy(obj(P.progress)));
    for (const [k, v] of Object.entries(obj(F.progress))) if (k in obj(P.progress) && num(v && v.t) > num(P.progress[k] && P.progress[k].t)) prog[k] = copy(v);
    out.progress = prog;
  }
  if (Array.isArray(P.milestonesUnlocked) || Array.isArray(F.milestonesUnlocked)) out.milestonesUnlocked = unionStrings(P.milestonesUnlocked, F.milestonesUnlocked);
  return out;
}
/** @param {any} a @param {any} b @returns {string[]} */
function unionStrings(a, b) { return Array.from(new Set(arr(a).concat(arr(b)).filter((x) => typeof x === 'string'))); }
/** Newest first, one of each key, the phone's copy on a tie. @param {any[]} phone @param {any[]} file @param {(e: any) => string} key @param {(e: any) => number} time @param {number} cap */
function joinByTime(phone, file, key, time, cap) {
  /** @type {Map<string, any>} */ const by = new Map();
  /** @type {any[]} */ const order = [];
  for (const e of phone.concat(file)) {
    if (e == null) continue;
    const k = key(e);
    if (!by.has(k)) { by.set(k, e); order.push(k); }
    else if (time(e) > time(by.get(k))) by.set(k, e);
  }
  return order.map((k) => copy(by.get(k))).sort((x, y) => time(y) - time(x)).slice(0, cap);
}
/** @param {any} e */
const visitKey = (e) => (e && typeof e === 'object' ? String(e.type) + '\u0000' + String(e.key) + '\u0000' + String(e.ts) : JSON.stringify(e));
/** @param {any} e */
const navKey = (e) => { const o = obj(e); return [o.kind, o.bookId, o.chapter, o.letterId, o.entryId].map((x) => (x == null ? '' : String(x))).join('|'); };
/** @param {any} e */
const ts = (e) => num(e && e.ts);
/** The file's entries that did not fit next to the phone's, counted (lw-data-21). @param {any[]} kept @param {any[]} fileOnly @param {(e: any) => string} key */
const leftOut = (kept, fileOnly, key) => { const k = new Set(kept.map(key)); return new Set(fileOnly.filter((e) => e != null && !k.has(key(e))).map(key)).size; };
/** @param {any} phone @param {any} file @param {MergeFull} [full] */
function mergeAudioPositions(phone, file, full) {
  const P = obj(phone), F = obj(file);
  const map = Object.assign({}, copy(obj(F.positions)), copy(obj(P.positions)));
  for (const [u, v] of Object.entries(obj(F.positions))) if (u in obj(P.positions) && num(v && v.at) > num(P.positions[u] && P.positions[u].at)) map[u] = copy(v);
  const urls = Object.keys(map).sort((x, z) => num(map[x] && map[x].at) - num(map[z] && map[z].at));
  // Rule 1 (lw-data-21): the phone's places all stay; the file's fill the room left, freshest first.
  const mine = new Set(Object.keys(obj(P.positions)));
  const theirs = urls.filter((u) => !mine.has(u));
  const take = new Set(theirs.slice(Math.max(0, theirs.length - Math.max(0, AUDIO_POSITIONS_CAP - mine.size))));
  /** @type {Record<string, any>} */ const positions = {};
  for (const u of urls) if (mine.has(u) || take.has(u)) positions[u] = map[u];
  if (full) full.places += theirs.length - take.size;
  return Object.assign({}, copy(F), copy(P), { positions });
}
/** @param {any} phone @param {any} file @param {MergeCounts} counts */
function mergeAudioLibrary(phone, file, { added, full }) {
  const P = obj(phone), F = obj(file);
  const url = (/** @type {any} */ r) => String((r && (r.url || r.key)) || JSON.stringify(r));
  const out = Object.assign({}, copy(F), copy(P));
  if ('saved' in P || 'saved' in F) {
    // Rule 1 (lw-data-20): a newest-first cut at the shelf's 100 pushed the phone's own saved recordings off for the
    // file's newer ones. The phone's all stay; the file's fill the room left, newest first.
    const savedAt = (/** @type {any} */ r) => num(r && r.savedAt);
    const all = joinByTime(arr(P.saved), arr(F.saved), url, savedAt, Infinity);
    const mine = new Set(arr(P.saved).filter((r) => r != null).map(url));
    const room = Math.max(0, AUDIO_SAVED_CAP - mine.size);
    const theirs = new Set(all.filter((r) => !mine.has(url(r))).slice(0, room).map(url));
    out.saved = all.filter((r) => mine.has(url(r)) || theirs.has(url(r)));
    added.recordings += theirs.size;
    if (full) full.recordings += all.length - out.saved.length;
  }
  if ('recent' in P || 'recent' in F) out.recent = joinByTime(arr(P.recent), arr(F.recent), url, (r) => num(r && r.playedAt), AUDIO_RECENT_CAP);
  if ('songSaved' in P || 'songSaved' in F) {
    out.songSaved = unionStrings(P.songSaved, F.songSaved).slice(0, SONG_SAVED_CAP);   // the phone's first: they all stay
    added.songs += out.songSaved.length - Math.min(unionStrings(P.songSaved, []).length, SONG_SAVED_CAP);
    if (full) full.songs += leftOut(out.songSaved, arr(F.songSaved).filter((x) => typeof x === 'string'), String);
  }
  if ('songRecent' in P || 'songRecent' in F) out.songRecent = unionStrings(P.songRecent, F.songRecent).slice(0, SONG_RECENT_CAP);
  if ('songSets' in P || 'songSets' in F) {
    const seen = new Set(arr(P.songSets).map((s) => s && s.k));
    out.songSets = copy(arr(P.songSets).concat(arr(F.songSets).filter((s) => s && !seen.has(s.k)))).slice(0, SONG_SETS_CAP);
    added.playlists += out.songSets.length - Math.min(arr(P.songSets).length, SONG_SETS_CAP);
    if (full) full.playlists += leftOut(out.songSets, arr(F.songSets).filter((s) => s && typeof s.k === 'string'), (s) => s.k);
  }
  for (const f of ['plays', 'completions']) if (f in P || f in F) out[f] = Math.max(num(P[f]), num(F[f]));
  if ('places' in P || 'places' in F) {   // where each volume's listening has come to: the later of the two
    out.places = Object.assign({}, copy(obj(F.places)), copy(obj(P.places)));
    for (const [k, v] of Object.entries(obj(F.places))) if (num(v && v.at) > num(obj(P.places)[k] && obj(P.places)[k].at)) out.places[k] = copy(v);
  }
  // downloads and the reader's speed are this phone's (rule 9)
  out.songKept = copy(arr(P.songKept));
  if ('rate' in P) out.rate = P.rate; else delete out.rate;
  return out;
}

/* ── journal stats, recomputed (rule 11) ─────────────────────────────── */
/** A day's key, as journal-stats-store.js writes it. @param {number} t */
const day = (t) => dayKey(new Date(t));
/** @param {string} a @param {string} b whole days from a to b */
const daysApart = (a, b) => Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000);
/** @param {any[]} entries @param {any} phone @param {any} file */
function journalStats(entries, phone, file) {
  const P = obj(phone), F = obj(file);
  const days = Array.from(new Set(entries.map((e) => num(e && e.created)).filter((t) => t > 0).map(day))).sort();
  let run = 0, longest = 0, current = 0;
  for (let i = 0; i < days.length; i++) {
    run = i && daysApart(days[i - 1], days[i]) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  current = days.length ? run : 0;
  const last = days.length ? days[days.length - 1] : null;
  for (const side of [P, F]) if (last && side.lastEntryDate === last) current = Math.max(current, num(side.currentStreak));
  const out = Object.assign({}, copy(F), copy(P), {
    totalEntries: entries.length,
    currentStreak: entries.length ? current : 0,
    longestStreak: Math.max(longest, current, num(P.longestStreak), num(F.longestStreak)),
    lastEntryDate: last,
  });
  if (Array.isArray(P.milestonesUnlocked) || Array.isArray(F.milestonesUnlocked)) out.milestonesUnlocked = unionStrings(P.milestonesUnlocked, F.milestonesUnlocked);
  return out;
}

/* ── the whole merge ─────────────────────────────────────────────────── */
/**
 * Merge a backup's stores into the phone's.
 * @param {Record<string, any>} phone  the phone's stores, as an export reads them
 * @param {Record<string, any>} file   the backup's stores (backupStoresOf)
 * @param {{ validate?: (name: string, value: any) => string[], phoneMediaIds?: string[], fileMediaIds?: string[] }} [opts]
 * @returns {MergeResult}  `stores`: only the parts that change, ready for Restore's guarded write
 */
export function mergeBackup(phone, file, opts) {
  const P = obj(phone);
  /** @type {Record<string, any>} */ const F = {};
  /** @type {string[]} */ const skipped = [];
  for (const [name, v] of Object.entries(obj(file))) {
    let bad = false;
    try { bad = !!(opts && opts.validate && opts.validate(name, v).length); } catch (_e) { bad = true; }
    if (bad) skipped.push(name); else F[name] = v;
  }
  /** @type {MergeCounts} */
  const counts = { added: { notes: 0, highlights: 0, bookmarks: 0, links: 0, notebooks: 0, journal: 0, journalNotebooks: 0, plans: 0, readMarks: 0, planReadings: 0, recordings: 0, songs: 0, playlists: 0 }, already: 0, newer: 0, twins: 0, full: { recordings: 0, songs: 0, playlists: 0, places: 0 } };
  /** @type {Record<string, any>} */ const merged = {};
  const has = (/** @type {string} */ n) => n in F;
  /** @type {Map<string, string>} */ const kept = new Map();

  if (has('vot-annotations') || has('vot-notes')) {
    const hn = mergeHighlightsAndNotes(P['vot-annotations'], F['vot-annotations'], P['vot-notes'], F['vot-notes'], counts, kept);
    if (has('vot-annotations')) merged['vot-annotations'] = hn.ann;
    if (has('vot-notes')) merged['vot-notes'] = hn.notes;
  }
  if (has('vot-bookmarks')) merged['vot-bookmarks'] = mergeBookmarks(arr(P['vot-bookmarks']), arr(F['vot-bookmarks']), counts, kept);
  if (has('vot-links')) merged['vot-links'] = mergeById(arr(P['vot-links']), arr(F['vot-links']), idField, linkTwin, counts, 'links').list;
  if (has('vot-notebooks')) merged['vot-notebooks'] = { ...copy(obj(P['vot-notebooks'])), list: mergeById(arr(obj(P['vot-notebooks']).list), arr(obj(F['vot-notebooks']).list), idField, null, counts, 'notebooks').list };
  if (has('vot-journal-notebooks')) merged['vot-journal-notebooks'] = { ...copy(obj(P['vot-journal-notebooks'])), list: mergeById(arr(obj(P['vot-journal-notebooks']).list), arr(obj(F['vot-journal-notebooks']).list), idField, null, counts, 'journalNotebooks').list };
  /** @type {any[]} */ let journalFromFile = [];
  if (has('vot-journal')) {
    const j = mergeById(arr(obj(P['vot-journal']).list), arr(obj(F['vot-journal']).list), idField, null, counts, 'journal');
    const theirs = new Set(j.fromFile.map(idField)), phones = new Map(arr(obj(P['vot-journal']).list).map((e) => [idField(e), e]));
    for (const e of j.list) if (theirs.has(idField(e)) && phones.has(idField(e))) keepMedia(e, phones.get(idField(e)));
    // A card in an entry follows its bookmark or note to the phone's copy: under the twin's id it read "deleted".
    for (const e of j.list) for (const b of arr(e.blocks)) for (const f of ['bookmarkId', 'noteGroupId']) if (b && kept.has(b[f])) b[f] = kept.get(b[f]);
    merged['vot-journal'] = { ...copy(obj(P['vot-journal'])), list: j.list };
    journalFromFile = j.fromFile;
  }
  if (has('vot-reading-plans')) merged['vot-reading-plans'] = mergePlans(arr(P['vot-reading-plans']), arr(F['vot-reading-plans']), counts);
  if (has('vot-state')) merged['vot-state'] = mergeState(P['vot-state'], F['vot-state'], counts);
  if (has('vot-reading-streak')) merged['vot-reading-streak'] = mergeStreak(P['vot-reading-streak'], F['vot-reading-streak']);
  if (has('vot-reading-stats')) merged['vot-reading-stats'] = mergeReadingStats(P['vot-reading-stats'], F['vot-reading-stats']);
  if (has('vot-history')) merged['vot-history'] = joinByTime(arr(P['vot-history']), arr(F['vot-history']), visitKey, ts, HISTORY_CAP);
  if (has('vot-recent-nav')) merged['vot-recent-nav'] = joinByTime(arr(P['vot-recent-nav']), arr(F['vot-recent-nav']), navKey, ts, RECENT_NAV_CAP);
  if (has('vot-audio-positions')) merged['vot-audio-positions'] = mergeAudioPositions(P['vot-audio-positions'], F['vot-audio-positions'], counts.full);
  if (has('vot-audio-library')) merged['vot-audio-library'] = mergeAudioLibrary(P['vot-audio-library'], F['vot-audio-library'], counts);

  /** @type {Record<string, any>} */ const stores = {};
  for (const [name, v] of Object.entries(merged)) if (!same(v, P[name])) stores[name] = v;
  if ('vot-journal' in stores) stores['vot-journal-stats'] = journalStats(arr(stores['vot-journal'].list), P['vot-journal-stats'], F['vot-journal-stats']);

  // rule 8: what an entry from the file points at that neither side holds
  const media = new Set(arr(opts && opts.phoneMediaIds).concat(arr(opts && opts.fileMediaIds)));
  /** @type {string[]} */ const missingMedia = [];
  for (const e of journalFromFile) {
    for (const b of arr(e && e.blocks)) {
      if (b && (b.type === 'image' || b.type === 'audio') && b.mediaId && !media.has(b.mediaId) && missingMedia.indexOf(b.mediaId) < 0) missingMedia.push(String(b.mediaId));
    }
  }
  const notes = obj(P['vot-notes']), entries = new Set(arr(obj(P['vot-journal']).list).map(idField));
  const took = journalFromFile.map(idField).filter((id) => entries.has(id))
    .concat(Object.keys(obj(merged['vot-notes'])).filter((id) => id in notes && !same(merged['vot-notes'][id], notes[id])));
  return { stores, counts, missingMedia, skipped, took };
}

/**
 * A backup's stores, whatever its age: the v2/v3 `stores` block, or a v1 file's JSON strings in `data` for the
 * given store names (an unreadable one is left out, as Restore leaves it).
 * @param {any} parsed @param {readonly string[]} [names]
 * @returns {Record<string, any>}
 */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
/** @param {any} v */
function hasUnsafeKey(v) {
  if (!v || typeof v !== 'object') return false;
  for (const k of Object.getOwnPropertyNames(v)) {
    if (UNSAFE_KEYS.has(k)) return true;
    if (!Array.isArray(v) && hasUnsafeKey(v[k])) return true;
  }
  if (Array.isArray(v)) for (let i = 0; i < v.length; i++) if (hasUnsafeKey(v[i])) return true;
  return false;
}

export function backupStoresOf(parsed, names) {
  // backup.js readsStoresBlock's test, kept here so this module imports nothing (an absent stamp is v1)
  const version = parsed && parsed.exportVersion !== undefined ? parsed.exportVersion : 1;
  if (version >= 2 && parsed.stores && typeof parsed.stores === 'object') return Object.assign({}, parsed.stores);
  /** @type {Record<string, any>} */ const out = {};
  const data = obj(parsed && parsed.data);
  for (const name of names || []) {
    if (typeof data[name] !== 'string') continue;
    try {
      const val = JSON.parse(data[name]);
      if (!hasUnsafeKey(val)) out[name] = val;
    } catch (_e) { /* unreadable: left out */ }
  }
  return out;
}
