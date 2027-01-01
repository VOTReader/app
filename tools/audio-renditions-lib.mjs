/**
 * Which readings of a letter a listener can choose from, out of all the recordings found for it. Pure, and used by
 * gen-audio-manifest.mjs, its check and the tests alike. A reading is left out for ONE reason only, that it is exactly
 * the primary's recordings; a part of a letter is offered with a note that says so.
 */

import { createHash } from 'node:crypto';

/** Primary-selection rank. Benjamin supersedes, then Timothy, then TTS, then AI. */
export const READER_RANK = Object.freeze({ B: 3, T: 2, V: 1, M: 0 });

/** Reader codes in report/label order. B=Benjamin T=Timothy V=text-to-speech M=AI-with-music. */
export const READER_CODES = Object.freeze(['B', 'T', 'V', 'M']);

/**
 * For this public repository: a Drive id opens the file for whoever reads it.
 * @param {string} id
 * @returns {string}
 */
export const idMark = (id) => createHash('sha256').update(String(id)).digest('hex').slice(0, 16);

/**
 * "(read by text-to-speech - Benjamin)" is BENJAMIN: he made it.
 * @param {string} name  a file name or a path ending in one
 * @returns {'B'|'T'|'V'|'M'}
 */
export function readerFromFilename(name) {
  const m = /\(read by ([^)]+)\)/i.exec(String(name));
  if (!m) return 'V';
  const t = m[1].toLowerCase();
  if (t.includes('benjamin') || t.includes('bejamin')) return 'B';
  if (t.includes('timothy')) return 'T';
  if (t.includes('ai')) return 'M';
  return 'V';
}

/** The Drive folders WITHOUT letters: songs, the Gospel of John, the studies, the New Testament. */
export const NON_LETTER_ROOT =
  /^(AI Songs of the Letters|The Gospel of John Movie Audio|(\d+\. )?Bible-Letter Studies|(\d+\. )?TSOT New Testament)/;

/** At the top of the Drive only, whatever its number: an old copy lies within another folder. */
export const BENJAMIN_ROOT = /^(\d+\. )?Audio Letters - Read by Benjamin\//;

/** The completeness note of a reading that leaves out some of its letter where no part count can say it: a flock
 *  reading marked `part` in tools/flock-readings.json. */
export const PART_OF_LETTER = 'Part of the letter';

/** Is this listing path a letter-side mp3? */
export function isLetterAudio(path) {
  return /\.mp3$/i.test(path) && !NON_LETTER_ROOT.test(path);
}

/**
 * The ONLY place where a study's recording is looked for: a study is made from letters and its chapters have their
 * titles, so over the whole listing they would take letters' recordings. The folder's number is Timothy's order and can
 * change.
 */
// The folder number is Tim's ordering, not part of the rule: he renumbered 17 -> 18 by 2026-10-21 (align al8).
export const STUDY_ROOT = /^(\d+\. )?Bible-Letter Studies\//;

/** Without punctuation, case and spaces. */
const _normTitle = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * EXACTLY ONE chapter, or null: one recording over a whole study must be cut, not mapped.
 * @param {string} path      listing path, e.g. "17. Bible-Letter Studies/Purity Part One_….mp3"
 * @param {Array<{id: string, title: string}>} chapters  every study chapter in the corpus
 * @returns {string|null} the studyChapterId, e.g. "purity-ch1"
 */
export function studyChapterFor(path, chapters) {
  if (!STUDY_ROOT.test(path) || !/\.mp3$/i.test(path)) return null;
  const name = _normTitle(String(path).split('/').pop());
  const hits = chapters.filter((ch) => ch && ch.title && name.includes(_normTitle(ch.title)));
  return hits.length === 1 ? hits[0].id : null;
}

/**
 * One reader's own reading of a letter, put together as the primary is (full, then sections, then parts, one addendum
 * last); the first of each, so a second upload is dropped.
 * @param {Array<{kind:string, n:number, id:string, reader:string}>} cands
 * @param {string} reader
 * @returns {{ kind: 'full'|'sections'|'parts', rows: Array<{id:string, label:string|null}> }}
 * `rows` is empty when R recorded nothing usable.
 */
export function renditionFor(cands, reader) {
  const seen = new Set();
  const firsts = [];
  for (const c of cands) {
    if (c.reader !== reader) continue;
    const slot = c.kind + ':' + c.n;
    if (seen.has(slot)) continue;
    seen.add(slot);
    firsts.push(c);
  }
  const full = firsts.find((c) => c.kind === 'full');
  let kind = 'full';
  let list = [];
  if (full) {
    list = [{ id: full.id, label: null }];
  } else {
    const secs = firsts.filter((c) => c.kind === 'section').sort((a, b) => a.n - b.n);
    if (secs.length) {
      kind = 'sections';
      list = secs.map((c) => ({ id: c.id, label: `Section ${c.n}` }));
    } else {
      kind = 'parts';
      const parts = firsts.filter((c) => c.kind === 'part').sort((a, b) => a.n - b.n);
      list = parts.map((c, i) => ({ id: c.id, label: `Part ${i + 1}` }));
    }
  }
  if (!list.length) return { kind, rows: [] };   // an addendum alone is not a rendition
  const add = firsts.find((c) => c.kind === 'addendum');
  if (add) list.push({ id: add.id, label: 'Addendum' });
  // One row alone keeps its number: only composeAlternates knows whether that is the whole letter.
  return { kind, rows: list };
}

/**
 * Over ALL candidates, for that is all there is to tell how long a letter is ("2 of 5 sections").
 * @param {Array<{kind:string, n:number}>} cands
 * @param {'section'|'part'} kind
 * @returns {number}
 */
export function slotCount(cands, kind) {
  return new Set(cands.filter((c) => c.kind === kind).map((c) => c.n)).size;
}

/**
 * For a reading SHORTER than what is known of the letter; null for a whole one.
 * @param {Array<{kind:string, n:number, id:string, reader:string}>} cands  the whole pool
 * @param {{kind:string, rows:Array<{label:string|null}>}} rend
 * @returns {string|null} e.g. "2 of 5 sections"
 */
export function completenessNote(cands, rend) {
  if (rend.kind === 'full') return null;
  const shape = rend.kind === 'sections' ? 'section' : 'part';
  const total = slotCount(cands, shape);
  const mine = rend.rows.filter((r) => r.label !== 'Addendum').length;
  if (!total || mine >= total) return null;
  return `${mine} of ${total} ${shape}s`;
}

/**
 * Everyone's reading beside the primary, by rank (B > T > V > M). Left out only when its asset ids are EXACTLY the
 * primary's: not for being fewer, which once hid readers.
 * @param {Array<{kind:string, n:number, id:string, reader:string}>} cands
 * @param {Array<{id:string, label:string|null}>} primaryList  the flattened primary
 * @returns {Array<[string, Array<[string]|[string,string]>, string?]>}
 * `[readerCode, rows, completenessNote?]`; rows are `[id]` or `[id, label]`.
 */
export function composeAlternates(cands, primaryList) {
  const primaryIds = new Set(primaryList.map((t) => t.id));
  const readers = [...new Set(cands.map((c) => c.reader))]
    .sort((a, b) => (READER_RANK[b] ?? -1) - (READER_RANK[a] ?? -1));
  const pairs = [];
  for (const reader of readers) {
    const r = renditionFor(cands, reader);
    if (!r.rows.length) continue;
    const ids = r.rows.map((row) => row.id);
    if (ids.length === primaryIds.size && ids.every((id) => primaryIds.has(id))) continue;
    const note = completenessNote(cands, r);
    // A single row that is the whole letter needs no number; one of five does, and the check tells a part by it. An
    // addendum does not count.
    const bare = !note && r.rows.filter((row) => row.label !== 'Addendum').length === 1;
    const rows = r.rows.map((row) => {
      // "Addendum" is not an ordinal — it names what the row IS, and the reader
      // needs it whether or not the reading is one part or five.
      const keep = row.label && (row.label === 'Addendum' || !bare);
      return keep ? [row.id, row.label] : [row.id];
    });
    pairs.push(note ? [reader, rows, note] : [reader, rows]);
  }
  return pairs;
}

/**
 * The same audio under several Drive ids, by its hash and never by name; without a hash nothing is joined. What stays:
 * the id that is in the app already (or it would be uploaded anew), then a collection's folder before "0. ALL LETTERS",
 * the higher reader, the id.
 * @template {{id:string, hash?:string|null, fill?:boolean, reader?:string}} T
 * @param {T[]} records
 * @param {Set<string>} [incumbent] ids the current manifest already ships
 * @returns {{ records: T[], collapsed: Array<{ kept: string, dropped: string, hash: string }> }}
 */
export function dedupeByAudioHash(records, incumbent) {
  const at = new Map();          // hash -> { rec, slot } — the survivor and where it sits
  const out = [];
  const collapsed = [];
  const rank = (r) => READER_RANK[r && r.reader] ?? -1;
  const held = (r) => !!(incumbent && incumbent.has(r.id));
  const better = (a, b) => {
    if (held(a) !== held(b)) return held(a) ? a : b;       // stability beats provenance
    if (!!a.fill !== !!b.fill) return a.fill ? b : a;      // a real folder beats "0. ALL LETTERS"
    if (rank(a) !== rank(b)) return rank(a) > rank(b) ? a : b;
    return a.id <= b.id ? a : b;
  };
  for (const rec of records) {
    if (!rec.hash) { out.push(rec); continue; }
    const prev = at.get(rec.hash);
    if (!prev) { at.set(rec.hash, { rec, slot: out.push(rec) - 1 }); continue; }
    const keep = better(prev.rec, rec);
    const drop = keep === prev.rec ? rec : prev.rec;
    collapsed.push({ kept: keep.id, dropped: drop.id, hash: rec.hash });
    // The survivor keeps the FIRST record's position, so a later winner does
    // not jump the queue the "0. ALL LETTERS fills gaps only" pass depends on.
    out[prev.slot] = keep;
    prev.rec = keep;
  }
  return { records: out, collapsed };
}

/**
 * Its asset ids, and which one stands for each letter or compilation, reader and part.
 * @param {any} m the manifest's globals @returns {{ ids: Set<string>, slots: Map<string, string> }}
 */
function _plays(m) {
  const ids = new Set(), slots = new Map();
  const put = (/** @type {string} */ id, /** @type {any[]} */ ...slot) => {
    ids.add(id);
    const k = JSON.stringify(slot.map((x) => x || ''));
    if (!slots.has(k)) slots.set(k, id);
  };
  for (const [key, rows] of Object.entries(m.AUDIO_MANIFEST || {})) for (const [id, reader, part] of rows) put(id, key, reader, part);
  for (const [key, pairs] of Object.entries(m.AUDIO_ALTERNATES || {})) for (const [reader, rows] of pairs) for (const [id, part] of rows) put(id, key, reader, part);
  for (const [vol, rows] of Object.entries(m.AUDIO_SECTIONS || {})) for (const [label, id, reader] of rows) put(id, vol, reader, label);
  return { ids, slots };
}

/**
 * The recordings played before and no more, each with the one in its place. A listener's place, star and history go by
 * the address, and would be lost with it. Earlier ones stay in, led on to what plays now.
 * @param {any} before the globals of the manifest being overwritten @param {any} after the same, of the new one
 * @returns {Record<string, string>} old asset id -> the id that plays now
 */
export function replacedAssets(before, after) {
  const now = _plays(after);
  /** @type {Record<string, string>} */
  const to = { ...(before.AUDIO_REPLACED || {}) };
  for (const [slot, id] of _plays(before).slots) {
    const next = now.slots.get(slot);
    if (next && next !== id) to[id] = next;
  }
  /** @type {Record<string, string>} */
  const out = {};
  for (const old of Object.keys(to).sort()) {
    let id = to[old];
    while (!now.ids.has(id) && to[id]) id = to[id];
    if (now.ids.has(id) && !now.ids.has(old)) out[old] = id;
  }
  return out;
}

/**
 * Of rows `[id, reader, label?]`.
 * @param {Array<{reader?:string}|Array<any>>} rows
 * @param {(row:any)=>string|undefined} readerOf
 * @returns {Record<string, number>}
 */
export function countByReader(rows, readerOf) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const code of READER_CODES) out[code] = 0;
  for (const row of rows) {
    const r = readerOf(row);
    if (!r) continue;
    out[r] = (out[r] || 0) + 1;
  }
  return out;
}

/** "B×35, T×66, V×630" — the report line FlockSync v2 §5.5 asks for. */
export function formatReaderCounts(counts) {
  return READER_CODES.filter((c) => counts[c])
    .map((c) => `${c}×${counts[c]}`)
    .join(', ') || 'none';
}
