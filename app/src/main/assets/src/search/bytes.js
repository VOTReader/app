/* ═══════════════════════════════════════════════════════════════════════
   search/bytes.js — messages kept as bytes (12-23)
   ═══════════════════════════════════════════════════════════════════════
   What the search worker hands the page after an open is plain messages: JSON,
   and arrays of numbers (postings, keys, the token store). Kept between opens
   (cache.js) each is one record: how long its JSON is and how long its arrays
   are, the JSON with each array's kind, place and length where it stood, then
   the arrays as they lie in memory. Read back, it is the message again, and
   its numbers were never text.
   Pure; chrome108-safe; no dependency.
   ═══════════════════════════════════════════════════════════════════════ */

const KINDS = [Uint16Array, Uint32Array, Int32Array, Float64Array];
/** The two lengths before a record's JSON. */
const HEAD = 8;

/** One message as its record. @param {any} m @returns {Uint8Array} */
function record(m) {
  /** @type {any[]} */ const arrays = [];
  let size = 0;
  const json = new TextEncoder().encode(JSON.stringify(m, (_k, v) => {
    if (!ArrayBuffer.isView(v)) return v;
    const a = /** @type {any} */ (v);
    const at = size;
    arrays.push(a);
    size += a.byteLength;
    return { '@': KINDS.findIndex((K) => K.name === a.constructor.name), at, n: a.length };
  }));
  const out = new Uint8Array(HEAD + json.length + size);
  new Uint32Array(out.buffer, 0, 2).set([json.length, size]);
  out.set(json, HEAD);
  let at = HEAD + json.length;
  for (const a of arrays) { out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at); at += a.byteLength; }
  return out;
}

/** Messages as one run of records, in steps (shares.js). @param {Iterable<any>} messages @returns {Generator<void, Uint8Array>} */
export function* bytesOf(messages) {
  /** @type {Uint8Array[]} */ const records = [];
  let size = 0;
  for (const m of messages) { const r = record(m); records.push(r); size += r.length; yield; }
  const out = new Uint8Array(size);
  let at = 0;
  for (const r of records) { out.set(r, at); at += r.length; }
  return out;
}

/** The messages whose records stand in `b`, one after another. @param {ArrayBuffer} b @returns {Generator<any, void>} */
export function* messagesIn(b) {
  for (let at = 0; at < b.byteLength;) {
    const [chars, size] = new Uint32Array(b.slice(at, at + HEAD));
    const from = at + HEAD + chars;
    if (from + size > b.byteLength) throw new Error('bytes: a record cut short');
    const json = new TextDecoder().decode(new Uint8Array(b, at + HEAD, chars));
    yield JSON.parse(json, size ? (_k, v) => {
      if (!v || v['@'] === undefined) return v;
      const K = KINDS[v['@']];
      return new K(b.slice(from + v.at, from + v.at + v.n * K.BYTES_PER_ELEMENT));
    } : undefined);
    at = from + size;
  }
}
