/* search/data-file.js — a data file of the search's, read beside the index and never at boot (2026-12-23).
   Fetched once, when first asked for. `ready()` resolves once it is in place, or after WAIT_MS of a slow one, that once:
   a search is better without it than held up. A file that failed is asked for again by the next search. */

const WAIT_MS = 2000;

/**
 * @param {(json: any) => void} take puts the file's words in place
 * @returns {{ source: (url: string | null) => void, ready: () => Promise<void> }}
 */
export function dataFile(take) {
  /** @type {string|null} */ let url = null;
  /** @type {Promise<void>|null} */ let load = null;
  return {
    source(u) { url = u; load = null; },
    ready() {
      if (!url || load) return load || Promise.resolve();
      const read = fetch(url).then((r) => { if (!r.ok || r.redirected) throw new Error('HTTP ' + r.status); return r.json(); }).then(take);
      read.catch(() => { load = null; });   // the next search asks again
      load = Promise.race([read.catch(() => {}), new Promise((done) => { setTimeout(done, WAIT_MS); })]).then(() => {});
      return load;
    },
  };
}
