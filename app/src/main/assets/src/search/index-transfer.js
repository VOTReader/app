/* ═══════════════════════════════════════════════════════════════════════
   search/index-transfer.js — an index in parts: to the page from the search
   worker (sr9, 2026-10-14), and into the warm cache (12-23)
   ═══════════════════════════════════════════════════════════════════════
   Restoring the kept index (MiniSearch.loadJSON) was one block on the page's
   thread: JSON.parse of ~21 MB, then a Map per document field and per term,
   244-262 ms on the S22 inside init. The worker (worker-ops.js) reads or builds
   the index and posts it in parts small enough to take no long task to receive;
   the page makes MiniSearch's maps from each part as it arrives. The index that
   results is the one loadJSON makes of its JSON (index-transfer.test.js).

   THE POSTINGS ARE NUMBERS (12-23). Which texts hold a word, and how often, is nearly all of an index: some 900,000
   pairs. As objects or as Maps every one of them was read out of the message one by one, two thirds of what taking an
   index in cost the page. A part holds its terms and one array of numbers, copied whole, and the page makes the Maps.

   KEPT AS IT IS SENT (12-23). The warm cache held the index's JSON: 26 MB, parsed and cut into parts at every open. It
   holds the parts now (bytes.js), and an open hands them on. */

/** Entries per part of the id and length maps; postings (a term in a document's field) per part of the term index. */
const KEYS_PER_PART = 4000;
const POSTINGS_PER_PART = 20000;
/** About this many characters of stored text per part of the stored fields (a long letter is one part). */
const STORED_CHARS_PER_PART = 200000;

/** A part's postings, in two bytes a number where they fit. */
const postings = (/** @type {number[]} */ flat) => (flat.every((n) => n < 65536) ? Uint16Array : Uint32Array).from(flat);

/**
 * An index in parts, in loadJS's order: one `head`, then `part` messages.
 * @param {any} ms  a MiniSearch index
 * @returns {Generator<any, void>}
 */
export function* indexParts(ms) {
  yield { head: { documentCount: ms._documentCount, nextId: ms._nextId, fieldIds: ms._fieldIds, averageFieldLength: ms._avgFieldLength, dirtCount: ms._dirtCount, serializationVersion: 2 } };
  for (const [part, rows] of /** @type {Array<[string, Map<number, any>]>} */ ([['documentIds', ms._documentIds], ['fieldLength', ms._fieldLength], ['storedFields', ms._storedFields]])) {
    /** @type {Array<[number, any]>} */ let entries = [];
    let size = 0;
    for (const row of rows) {
      entries.push(row);
      size += part === 'storedFields' ? (64 + (row[1] && typeof row[1].text === 'string' ? row[1].text.length : 0)) / STORED_CHARS_PER_PART : 1 / KEYS_PER_PART;
      if (size >= 1) { yield { part, entries }; entries = []; size = 0; }
    }
    if (entries.length) yield { part, entries };
  }
  // a term: how many fields, then each field's id, how many texts, and those texts with the word's count in each
  /** @type {string[]} */ let terms = [];
  /** @type {number[]} */ let flat = [];
  for (const [term, fields] of ms._index) {
    terms.push(term);
    flat.push(fields.size);
    for (const [fieldId, texts] of fields) {
      flat.push(fieldId, texts.size);
      for (const [id, count] of texts) flat.push(id, count);
    }
    if (flat.length >= 2 * POSTINGS_PER_PART) { yield { part: 'index', terms, postings: postings(flat) }; terms = []; flat = []; }
  }
  if (terms.length) yield { part: 'index', terms, postings: postings(flat) };
}

/**
 * Takes in the parts of an index; `ms` is the MiniSearch index once its head has come.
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
