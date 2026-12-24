/* ═══════════════════════════════════════════════════════════════════════
   search/index-transfer.js — an index read or built on the search worker and
   handed to the page in parts (sr9, 2026-10-14)
   ═══════════════════════════════════════════════════════════════════════
   Restoring the cached index (MiniSearch.loadJSON) was one block on the page's
   thread: JSON.parse of ~21 MB, then a Map per document field and per term,
   244-262 ms on the S22 inside init. The worker (worker-ops.js) reads and parses
   it, or builds it (search200 h8), and posts it in parts small enough to take no
   long task to receive; the page builds MiniSearch's maps from each part as it
   arrives, which is what MiniSearch.loadJS does in one pass. The index that
   results is the one loadJSON makes (index-transfer.test.js compares their toJSON).

   THE POSTINGS TRAVEL AS NUMBERS (12-23). Which texts hold a word, and how often, is nearly all of an index: some
   900,000 pairs. As objects or as Maps every one of them was read out of the message one by one, and the objects of a
   restore were then made into Maps: two thirds of what taking an index in cost the page. A part holds its terms and one
   Uint32Array now, copied whole, and the page makes the Maps from it. */

/** Entries per part of the id and length maps; postings (a term in a document's field) per part of the term index. */
const KEYS_PER_PART = 4000;
const POSTINGS_PER_PART = 20000;
/** About this many characters of stored text per part of the stored fields (a long letter is one part). */
const STORED_CHARS_PER_PART = 200000;

/** Each row of a Map, or of an object keyed by numbers (an index's JSON), in its order, the key a number. */
function eachRow(/** @type {any} */ rows, /** @type {(k: number, v: any) => void} */ each) {
  if (rows instanceof Map) { for (const [k, v] of rows) each(k, v); return; }
  for (const k of Object.keys(rows)) each(Number(k), rows[k]);
}

/** A live index in the shape of its JSON (MiniSearch toJSON), its own maps in place of the objects. */
export const liveIndex = (/** @type {any} */ ms) => ({
  documentCount: ms._documentCount, nextId: ms._nextId, fieldIds: ms._fieldIds, averageFieldLength: ms._avgFieldLength, dirtCount: ms._dirtCount, serializationVersion: 2,
  documentIds: ms._documentIds, fieldLength: ms._fieldLength, storedFields: ms._storedFields, index: ms._index,
});

/**
 * Post an index in parts: one `head`, then `part` messages, in loadJS's order.
 * @param {any} ix  its parsed JSON, or liveIndex of one
 * @param {(m: any) => void} post
 */
export function postIndex(ix, post) {
  const { index, documentIds, fieldLength, storedFields, ...head } = ix;
  if (head.serializationVersion !== 2) throw new Error('index-transfer: version ' + head.serializationVersion);
  post({ head });
  for (const [part, rows] of /** @type {Array<[string, any]>} */ ([['documentIds', documentIds], ['fieldLength', fieldLength], ['storedFields', storedFields]])) {
    /** @type {Array<[number, any]>} */ let entries = [];
    let size = 0;
    eachRow(rows, (k, v) => {
      entries.push([k, v]);
      size += part === 'storedFields' ? (64 + (v && typeof v.text === 'string' ? v.text.length : 0)) / STORED_CHARS_PER_PART : 1 / KEYS_PER_PART;
      if (size >= 1) { post({ part, entries }); entries = []; size = 0; }
    });
    if (entries.length) post({ part, entries });
  }
  // a term: how many fields, then each field's id, how many texts, and those texts with the word's count in each
  /** @type {string[]} */ let terms = [];
  /** @type {number[]} */ let flat = [];
  const send = () => { post({ part: 'index', terms, postings: Uint32Array.from(flat) }); terms = []; flat = []; };
  for (const [term, fields] of index) {
    terms.push(term);
    const at = flat.push(0) - 1;
    eachRow(fields, (fieldId, texts) => {
      flat[at]++;
      const n = flat.push(fieldId, 0) - 1;
      eachRow(texts, (id, count) => { flat.push(id, count); });
      flat[n] = (flat.length - n - 1) / 2;
    });
    if (flat.length >= 2 * POSTINGS_PER_PART) send();
  }
  if (terms.length) send();
}

/**
 * Takes in the messages postIndex posts; `ms` is the MiniSearch index once its head has come.
 * @param {any} MiniSearch  the class
 * @param {any} options  the options it was built with
 */
export function indexAssembler(MiniSearch, options) {
  /** @type {any} */ let ms = null;
  return {
    get ms() { return ms; },
    take(/** @type {any} */ m) {
      if (m.head) { ms = MiniSearch.instantiateMiniSearch(m.head, options); return; }
      if (!ms) throw new Error('index-transfer: a part before the head');
      if (m.part === 'index') {
        const a = m.postings;
        let i = 0;
        for (const term of m.terms) {
          const fields = new Map();
          for (let f = a[i++]; f > 0; f--) {
            const texts = new Map();
            fields.set(a[i++], texts);
            for (let n = a[i++]; n > 0; n--) { texts.set(a[i], a[i + 1]); i += 2; }
          }
          ms._index.set(term, fields);
        }
        return;
      }
      if (m.part === 'documentIds') { for (const [k, v] of m.entries) { ms._documentIds.set(k, v); ms._idToShortId.set(v, k); } return; }
      const to = m.part === 'fieldLength' ? ms._fieldLength : m.part === 'storedFields' ? ms._storedFields : null;
      if (!to) throw new Error('index-transfer: unknown part ' + m.part);
      for (const [k, v] of m.entries) to.set(k, v);
    },
  };
}

/* THE WARM INDEX IS WRITTEN A SLICE AT A TIME (measure:s22, 2026-10-29). JSON.stringify(ms) after a cold build was
   one task of ~580 ms on the S22 (toJSON 127 ms, the stringify 305, the 21 MB Response 152), and its idle turn
   fell between two frames of a Scripture Web pan. indexJSONParts writes what toJSON gives, member by member, a
   slice at a time; cache.js saveCached streams the parts in. Joined, they are the JSON JSON.stringify(ms) writes
   (index-transfer.test.js parses both). */

/**
 * The JSON of a MiniSearch index in parts, written `sliceMs` at a time with a `turn` between.
 * @param {any} ms
 * @param {{ live?: () => boolean, sliceMs?: number, turn?: () => Promise<any> }} [opts]
 *   `live` false drops the write (another index came in), checked at each turn
 * @returns {Promise<string[]|null>} the parts in order, or null when dropped
 */
export async function indexJSONParts(ms, opts = {}) {
  const live = opts.live || (() => true);
  const sliceMs = opts.sliceMs || 8;
  const turn = opts.turn || (() => new Promise((r) => setTimeout(r, 0)));
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  /** @type {string[]} */ const parts = [];
  /** @type {string[]} */ let run = [];
  let end = clock() + sliceMs;
  let n = 0;
  /** Past the slice: close a part and give the page a turn. false when the write is dropped. */
  const next = async () => {
    if ((++n & 63) !== 0 || clock() < end) return true;
    parts.push(run.join('')); run = [];
    await turn();
    end = clock() + sliceMs;
    return live();
  };
  const str = (/** @type {any} */ v) => JSON.stringify(v);
  /** A Map as the object Object.fromEntries makes of it; a member JSON leaves out (undefined) is left out. */
  const object = async (/** @type {Iterable<[any, any]>} */ entries) => {
    run.push('{');
    let first = true;
    for (const [k, v] of entries) {
      const s = str(v);
      if (s === undefined) continue;
      run.push((first ? '' : ',') + str(String(k)) + ':' + s);
      first = false;
      if (!(await next())) return false;
    }
    run.push('}');
    return true;
  };
  run.push('{"documentCount":' + str(ms._documentCount) + ',"nextId":' + str(ms._nextId) + ',"documentIds":');
  if (!(await object(ms._documentIds))) return null;
  run.push(',"fieldIds":' + str(ms._fieldIds) + ',"fieldLength":');
  if (!(await object(ms._fieldLength))) return null;
  run.push(',"averageFieldLength":' + str(ms._avgFieldLength) + ',"storedFields":');
  if (!(await object(ms._storedFields))) return null;
  run.push(',"dirtCount":' + str(ms._dirtCount) + ',"index":[');
  let first = true;
  for (const [term, fieldIndex] of ms._index) {
    /** @type {Record<string, any>} */ const data = {};
    for (const [fieldId, freqs] of fieldIndex) data[fieldId] = Object.fromEntries(freqs);
    run.push((first ? '' : ',') + str([term, data]));
    first = false;
    if (!(await next())) return null;
  }
  run.push('],"serializationVersion":2}');
  parts.push(run.join(''));
  return parts;
}
