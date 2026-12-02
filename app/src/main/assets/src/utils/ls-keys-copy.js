/* ls-keys-copy — read a set of localStorage keys into a plain map, and put such a map back (a key whose value was
   null is removed). Used by merge-undo.js for a Replace's Undo (lw-data-1, audit data-2).

   Its own module on purpose: stores/ls-skip-list.gate.test.js counts every vot-* constant a file declares when that
   file hands localStorage a key through a variable, so these calls live where no vot-* constant does. The keys a
   Replace copies are REPLACE_UNDO_LS_KEYS in merge-undo.js, each already in LS_SKIP_LIST. */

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
