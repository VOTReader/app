/* ls-keys-copy — read a set of localStorage keys into a plain map, and put such a map back (a key whose value was
   null is removed). Used by merge-undo.js for a Replace's Undo. The keys a Replace copies are REPLACE_UNDO_LS_KEYS there,
   each of them in LS_SKIP_LIST. */

/** @param {readonly string[]} keys @returns {Record<string, string | null>} */
export function readLsKeys(keys) {
  /** @type {Record<string, string | null>} */
  const out = {};
  for (const k of keys) out[k] = localStorage.getItem(k);
  return out;
}

/** @param {Record<string, string | null>} map */
export function writeLsKeys(map) {
  for (const k of Object.keys(map)) {
    const v = map[k];
    if (typeof v === 'string') localStorage.setItem(k, v); else localStorage.removeItem(k);
  }
}
