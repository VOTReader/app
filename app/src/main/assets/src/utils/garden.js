/* ===================================================================
   Garden image helpers — tier resolution, URL building, IDB cache
   ===================================================================
   ES module (G.2.3). Owns the Garden constants + image cache. The
   constants are re-exposed on `window` via _entry-d.js so the inline
   App() block in index.html (which references GARDEN_TIERS and
   GARDEN_DEFAULT_TIER for the Settings → Garden tier selector) keeps
   working without an import.
   Bundled helpers (P5e):
   - getGardenTier
   - gardenUrl
   - gardenCacheKey
   - gardenPreload
   - gardenIsCached
   =================================================================== */

import { deviceCopy } from './device-word.js';

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   res: string,
 *   size: string,
 *   tag: string,
 *   desc: string
 * }} GardenTier
 */

/** Total Garden images available across all tiers. */
export const GARDEN_TOTAL = 209;

/** Quality tiers — each hosted on its own GitHub release.
 *  @type {GardenTier[]} */
export const GARDEN_TIERS = [
  { id: "mobile",   label: "Phone",    res: "2160px", size: "~110 MB", tag: "garden-mobile",   desc: "Sharp on most phones, and the smallest download" },
  { id: "standard", label: "Standard", res: "2880px", size: "~180 MB", tag: "garden-standard", desc: "Stays sharp when you zoom in a little" },
  { id: "native",   label: "Large",    res: "3600px", size: "~320 MB", tag: "garden-native",   desc: "The photograph’s own size" },
  { id: "ultra",    label: "Largest",   res: "4600px", size: "~680 MB", tag: "garden-ultra",    desc: "Made larger still, for big screens" },
];

/** The sizes as a sheet offers them (Settings, and the Garden's own pages sheet). */
export const gardenSizes = () => GARDEN_TIERS.map((t) => ({
  // lw-ui-8: '110' never splits from 'MB' (no-break space), and a wrapped line never starts with the dot
  id: t.id, label: t.label + '\u00a0· about ' + t.size.replace(/^~\s*/, '').replace(' ', '\u00a0'), desc: t.res + ' · ' + t.desc }));

/** What the sizes add up to, and where the pictures are kept: the Android app keeps a page it has shown (and fetches the
 *  rest on Wi-Fi); a browser asks for each one again.
 *  @param {boolean} [keeps] */
export const gardenSizesNote = (keeps) => `Each size is for all ${GARDEN_TOTAL} photographs together. ` + (keeps
  ? deviceCopy('A page downloads as you read and stays on this phone; on Wi-Fi the rest follow.')
  : 'A page comes from the internet as you read.');

/** May the pages not yet looked at be fetched ahead? Only where they are kept, and never over a phone plan. */
export function gardenMayCrawl(/** @type {boolean} */ keeps) {
  const c = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator).connection : null;
  return keeps && !(c && (c.saveData || c.type === 'cellular' || /(^|-)2g$/.test(c.effectiveType || '')));
}

/** One page of the Garden as it is seen small: a style for an element of its shape. The pictures come with the app, on
 *  nine sheets of 24 pages, 8 across and 3 down (tools/gen-garden-small.py).
 *  @param {number} page
 *  @param {1 | 2} [wide]  2: this page and the one facing it (page is the left one, an odd number) */
export function gardenSmall(page, wide = 1) {
  const i = page - 1;
  const across = 8 / wide;
  /* 2% larger than its place and centered in it, or a scaled edge shows a line of the neighbor's picture */
  const at = (/** @type {number} */ cell, /** @type {number} */ of) => (cell * 1.02 + 0.01) / (of * 1.02 - 1) * 100;
  return {
    backgroundImage: `url(garden-small-${Math.floor(i / 24) + 1}.webp)`,
    backgroundSize: `${across * 102}% 306%`,
    backgroundPosition: `${at((i % 8) / wide, across)}% ${at(Math.floor(i % 24 / 8), 3)}%`,
  };
}

/** @typedef {{ page: number, vol: string, id: string, title: string, at: string }} GardenLetter
 *    the letter a page's words are from (vol: its collection's volKey), and the words they start at there */

let _letters = /** @type {Promise<GardenLetter[]> | null} */ (null);
/** Which letter each page of words is from (garden-pages.json, fetched when the Garden is opened).
 *  @returns {Promise<GardenLetter[]>}  none when it cannot be read; the next asking tries again */
export function gardenLetters() {
  if (!_letters) {
    _letters = fetch('garden-pages.json').then((r) => r.json())
      .then((rows) => rows.map((/** @type {any[]} */ [page, vol, id, title, at]) => ({ page, vol, id, title, at })))
      .catch(() => { _letters = null; return []; });
  }
  return /** @type {Promise<GardenLetter[]>} */ (_letters);
}

/** The letter of the opening a page is in: the photograph's is that of the words facing it.
 *  @param {GardenLetter[]} letters @param {number} page */
export const gardenLetterAt = (letters, page) => letters.find((l) => Math.ceil(l.page / 2) === Math.ceil(page / 2)) || null;

/** Default tier id when no user preference is set. */
export const GARDEN_DEFAULT_TIER = "standard";

/** Per-tier image cache, keyed as `"<tierId>:<page>"`.
 *  @type {Record<string, HTMLImageElement>} */
export const gardenImageCache = {};

/** PF5 — LRU bound on the DECODED-image cache. The viewer shows ONE page at a
 *  time, so a handful of decoded bitmaps around the current page is plenty for
 *  instant prev/next while bounding RAM: an Ultra-tier page decodes to tens of MB,
 *  and without a bound the 209-page background crawl trended ~700 MB of resident
 *  bitmaps that were never evicted. */
export const GARDEN_CACHE_MAX = 12;
/** PERF-2 — the LRU bound + priority-preload look-ahead, PER TIER. A decoded bitmap's
 *  RAM scales with resolution², so a FIXED count let Ultra (4600px ≈ 112 MB each) reach
 *  ~1.3 GB resident at 12. Scale the count DOWN as resolution climbs so the resident
 *  total stays ~0.3-0.45 GB on a budget device. INVARIANT: `cap` >= `ahead` + 2, so the
 *  priority window (current + ahead) plus one prev page never evicts the page in view. */
const GARDEN_TIER_LIMITS = {
  mobile:   { cap: 12, ahead: 5 }, // ~2160px ≈ 25 MB  → ~300 MB resident
  standard: { cap: 8,  ahead: 5 }, // ~2880px ≈ 44 MB  → ~350 MB
  native:   { cap: 6,  ahead: 3 }, // ~3600px ≈ 70 MB  → ~420 MB
  ultra:    { cap: 4,  ahead: 2 }, // ~4600px ≈ 112 MB → ~450 MB
};
/** Resolve a tier id to its { cap, ahead } limits (falls back to standard).
 *  @param {string} tierId @returns {{cap:number, ahead:number}} */
export function gardenTierLimits(tierId) { return GARDEN_TIER_LIMITS[tierId] || GARDEN_TIER_LIMITS.standard; }
/** LRU order of live cache keys, oldest first. @type {string[]} */
const _gardenLru = [];
/** PF5 — the crawl's done-marker: page-keys whose JPEG has been REQUESTED (so the
 *  browser's HTTP cache is warm). Kept as a Set of strings SEPARATE from the live
 *  `gardenImageCache`, so LRU-evicting a decoded bitmap does NOT make the crawl
 *  re-fetch it (the old code used the live Image ref as the marker, which both
 *  pinned the bitmaps AND would loop forever once eviction landed).
 *  @type {Set<string>} */
export const gardenCrawled = new Set();

/** Drop the decoded bitmap for a cache key (release its memory). */
function _gardenEvict(key) {
  const img = gardenImageCache[key];
  if (img) { try { img.src = ''; } catch (_e) { /* releasing the decode — best-effort */ } }
  delete gardenImageCache[key];
}

/** Mark `key` most-recently-used; evict the oldest beyond the key's per-tier cap (PERF-2).
 *  gap-garden-viewer-and-image-cache-3: _gardenLru is ONE global list that can hold a MIX
 *  of tiers right after the owner switches Garden quality in Settings (old tier's bitmaps
 *  haven't aged out yet). Each tier's cap assumes every resident bitmap is sized for THAT
 *  tier, so a foreign-tier leftover riding along under the new tier's cap blows the memory
 *  budget the cap exists to enforce (e.g. 4 Ultra @ ~112 MB stacked under Mobile's cap of
 *  12). Evict every foreign-tier key UNCONDITIONALLY on each touch, before applying the
 *  current tier's cap to what's left. */
function _gardenTouch(key) {
  const i = _gardenLru.indexOf(key);
  if (i >= 0) _gardenLru.splice(i, 1);
  _gardenLru.push(key);
  const tier = String(key).split(':')[0];
  for (let j = _gardenLru.length - 2; j >= 0; j--) {
    const k = _gardenLru[j];
    if (String(k).split(':')[0] !== tier) { _gardenLru.splice(j, 1); _gardenEvict(k); }
  }
  const cap = gardenTierLimits(tier).cap;
  while (_gardenLru.length > cap) {
    const oldest = _gardenLru.shift();
    if (oldest !== undefined && oldest !== key) _gardenEvict(oldest);
  }
}

/**
 * gap-garden-viewer-and-image-cache-4 — drop every decoded bitmap and empty
 * the LRU. Called by the Android memory-trim signal (window.__onTrimMemory
 * in stores/_entry-b.js) to release the app's single largest heap consumer
 * (an Ultra-tier page is ~112 MB) under memory pressure. Deliberately leaves
 * gardenCrawled alone — the crawl's done-marker survives so a re-fetch is
 * served from the HTTP/native disk cache instead of re-crawling from page 1.
 * @returns {void}
 */
export function gardenClearCache() {
  while (_gardenLru.length) _gardenEvict(/** @type {string} */ (_gardenLru.shift()));
}

/**
 * Resolve a tier id to its full record, falling back to the default tier
 * if the id is unknown (never returns undefined).
 *
 * @param {string} id
 * @returns {GardenTier}
 */
export function getGardenTier(id) {
  return /** @type {GardenTier} */ (GARDEN_TIERS.find((t) => t.id === id) || GARDEN_TIERS.find((t) => t.id === GARDEN_DEFAULT_TIER));
}

/**
 * Build the GitHub Releases URL for a Garden page at a given tier.
 *
 * @param {number} n       page number (1..GARDEN_TOTAL)
 * @param {string} tierId
 * @returns {string}
 */
export function gardenUrl(n, tierId) {
  const tier = getGardenTier(tierId);
  // SE4: clamp n to an integer in [1, GARDEN_TOTAL] so the URL path is safe
  // LOCALLY, not dependent on every caller having range-guarded first — a
  // non-integer / out-of-range n could otherwise build a malformed or
  // unintended path (e.g. "garden_1.5.jpg" or a page that doesn't exist).
  const page = Math.min(GARDEN_TOTAL, Math.max(1, Math.floor(Number(n) || 1)));
  return `https://github.com/VOTReader/votreader-assets/releases/download/${tier.tag}/garden_${String(page).padStart(3, "0")}.jpg`;
}

/**
 * Build the cache key used by gardenImageCache.
 *
 * @param {number} n
 * @param {string} tierId
 * @returns {string}
 */
export function gardenCacheKey(n, tierId) {return `${tierId}:${n}`;}

/**
 * Begin loading a Garden image into the per-tier cache. No-op when n is
 * out of range or when the image is already cached.
 *
 * @param {number} n       page number (1..GARDEN_TOTAL)
 * @param {string} tierId
 * @returns {void}
 */
export function gardenPreload(n, tierId) {
  if (n < 1 || n > GARDEN_TOTAL) return;
  const key = gardenCacheKey(n, tierId);
  if (gardenImageCache[key]) { _gardenTouch(key); return; } // already resident — keep it fresh
  const img = new Image();
  img.src = gardenUrl(n, tierId);
  gardenImageCache[key] = img;
  gardenCrawled.add(key);   // PF5: remember it was fetched even after LRU eviction
  _gardenTouch(key);        // PF5: LRU-insert + evict the oldest beyond the cap
}

/**
 * True iff the image has finished loading and decoded successfully.
 *
 * @param {number} n
 * @param {string} tierId
 * @returns {boolean}
 */
export function gardenIsCached(n, tierId) {
  const img = gardenImageCache[gardenCacheKey(n, tierId)];
  return !!(img && img.complete && img.naturalWidth > 0);
}

