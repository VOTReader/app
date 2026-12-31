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

/** Such a file that makes no progress for this long is a failed load (and tried again later). */
const FILE_STALL_MS = 45000;

/** A file the search worker reads, fetched. A redirected answer is a captive portal or a proxy, not the file (the service
 *  worker never stores one either): a failed load, tried again later, never bytes that make a failure final (W35 refuter r2). */
export async function fetchFile(/** @type {string} */ url, stallMs = FILE_STALL_MS) {
  /* A DOWNLOAD THAT STOPS IS A FAILED LOAD (search200 bugcheck #10). A hung fetch held the model at 'loading' for
     good: the worker's alive beat kept the page waiting, nothing failed, so nothing was tried again. The fetch is
     aborted when no answer, or no bytes of it, arrive for `stallMs`; a slow line that keeps sending is a download. */
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  /** @type {any} */ let timer = 0;
  const arm = () => { if (ac) { clearTimeout(timer); timer = setTimeout(() => ac.abort(), stallMs); } };
  arm();
  try {
    const r = await fetch(url, ac ? { signal: ac.signal } : undefined);
    if (!r.ok || r.redirected) throw new Error(url + ' ' + (r.redirected ? 'redirected' : r.status));
    if (!ac || !r.body || typeof r.body.getReader !== 'function') return await r.arrayBuffer();
    const rd = r.body.getReader();
    /** @type {Uint8Array[]} */ const parts = [];
    let n = 0;
    for (;;) {
      arm();
      const { done, value } = await rd.read();
      if (done) break;
      parts.push(value);
      n += value.length;
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const c of parts) { out.set(c, at); at += c.length; }
    return out.buffer;
  } finally {
    clearTimeout(timer);
  }
}
