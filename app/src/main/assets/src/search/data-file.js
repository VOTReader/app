/* search/data-file.js — a data file of the search's, read beside the index and never at boot (2026-12-23).
   Each is named by ui/_entry-d.js, kept offline by the service worker (CORE_ASSETS, ASSET_INTEGRITY) and packaged in the
   APK (tools/check-apk-assets.js). Fetched once, when first asked for. `ready()` resolves once it is in place, or after
   WAIT_MS of a slow one, that once: a search is better without it than held up, and a file held back must not cost every
   search the wait. A file that failed (offline and never cached, a 404, a redirect, bad JSON) is asked for again by the
   next search, or, a big one (`builds`), by the next build alone. */

/** The longest a search waits for a file. */
export const WAIT_MS = 2000;

/** @typedef {{ url: string, done: Promise<void>, settled: boolean, failed: boolean, wait?: Promise<void>, waited?: boolean }} Load */

/**
 * @param {(json: any, live: () => boolean) => any} take puts the file's words in place, at once or in shares (`live`: the
 *   file is still the one wanted)
 * @param {boolean} [builds] a failed load is tried again by start(true), not by a search
 * @returns {{ source: (url: string | null) => void, start: (again: boolean) => Load | null, ready: () => Promise<void>, now: () => Load | null }}
 */
export function dataFile(take, builds) {
  /** @type {string|null} */ let url = null;
  /** @type {Load|null} */ let load = null;
  const start = (/** @type {boolean} */ again) => {
    if (!url || typeof fetch !== 'function' || (load && !(again && load.failed))) return load;
    /** @type {Load} */ const mine = { url, done: Promise.resolve(), settled: false, failed: false };
    load = mine;
    mine.done = fetch(url)
      // (a redirected answer is a captive portal or a proxy, not the file)
      .then((r) => { if (!r.ok || r.redirected) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((json) => take(json, () => load === mine))
      .catch(() => { mine.failed = true; })
      .finally(() => { mine.settled = true; });
    return mine;
  };
  return {
    source(u) { url = u || null; load = null; },
    start,
    ready() {
      const l = start(!builds);
      if (!l || l.settled || l.waited) return Promise.resolve();
      if (!l.wait) {
        /** @type {any} */ let timer = 0;
        l.wait = Promise.race([l.done, new Promise((done) => { timer = setTimeout(done, WAIT_MS); })]).then(() => { clearTimeout(timer); l.waited = true; });
      }
      return l.wait;
    },
    now: () => load,
  };
}
