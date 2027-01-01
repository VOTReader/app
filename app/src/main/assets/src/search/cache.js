/* search/cache.js: what search keeps between opens (the Cache API).

   A fresh index of the library is seconds of inserts, so it is made once and kept, with what the search worker reads of the
   texts for a first search (warm-read.js), as the messages the worker hands the page (bytes.js).

   Three things make it anew: the signature (corpus array lengths, book and chapter counts), MS_INDEX_VERSION (a change of what a
   doc holds or how it is read) and CORPUS_CONTENT_VERSION (a reworded verse), which tools/check-corpus-version.js keeps equal to
   the service worker's CORPUS_VERSION.

   To try a fresh build in the preview delete it too: caches.delete('vot-search-index'). */

import { bytesOf } from './bytes.js';
import { inShares } from './shares.js';

const DB_NAME = 'vot-minisearch-cache';     // the old IndexedDB one, only reclaimed now

/** Bump on any index-builder doc-shape OR search-config change (busts all caches). */
/* Up by one with any change of what the index holds or how words are read (tools/check-search-index-version.js asks for it):
   every reader's phone makes the index again. */
export const MS_INDEX_VERSION = 'm29';

/** MUST equal service-worker.js CORPUS_VERSION — gate-enforced (SRCH1, see
 *  header). Busts the cached index on content-only corpus edits. */
export const CORPUS_CONTENT_VERSION = 'c103';

function ln(v) { return (v && typeof v.length === 'number') ? v.length : 0; }
function kc(v) { return (v && typeof v === 'object') ? Object.keys(v).length : 0; }
/** @param {string} name @returns {any} a computed name on window would read as a numbered frame (a Window) */
function g(name) { return (typeof window !== 'undefined' && typeof window[name] !== 'undefined') ? window[name] : undefined; }

function bookChapterCount() {
  const BOOKS = g('BOOKS');
  if (!BOOKS) return 0;
  let n = 0;
  const keys = Object.keys(BOOKS);
  for (let i = 0; i < keys.length; i++) {
    const b = BOOKS[keys[i]];
    if (b && Array.isArray(b.chapters)) n += b.chapters.length;
  }
  return n;
}

/**
 * A sparse overlay's base edition (KJV-R -> KJV) fills every verse the overlay does not carry, so whether it was in memory shapes
 * the index too. '' for an edition with no non-NKJV base.
 * @param {string} translation
 * @returns {string}
 */
function baseFlag(translation) {
  const opts = g('TRANSLATION_OPTIONS');
  const opt = Array.isArray(opts) ? opts.find((o) => o && o.id === translation) : null;
  const base = opt && opt.base;
  if (!base || base === 'nkjv') return '';
  return '+' + (g('BIBLE_' + String(base).toUpperCase()) ? '1' : '0');
}

/* Another build's corpus: offline, or right after a deploy, the service worker may serve a corpus file of another build, and
   marks it by a line pushing its path onto window.__votOtherCorpus. An index made from one carries the count in its signature
   and is never kept (saveKept). */
const OTHER_BUILD = '|ob:';

/**
 * Structural cache signature for the current corpus + translation.
 * @param {string} translation
 * @returns {string}
 */
export function dataSignature(translation) {
  const other = g('__votOtherCorpus');
  const sig = baseSignature(translation);
  return Array.isArray(other) && other.length ? sig + OTHER_BUILD + other.length : sig;
}

/** @param {string} translation @returns {string} */
function baseSignature(translation) {
  const MATTHEW = g('MATTHEW');
  return [
    'v:' + MS_INDEX_VERSION,
    'cv:' + CORPUS_CONTENT_VERSION,
    'tr:' + (translation || 'nkjv'),
    // Whether the alt-translation DATA was actually in memory when the index
    // was built. buildDocs reads window['BIBLE_<CODE>'] once and builds with no
    // alt text at all when it is absent — silently, because an absent global and
    // a translation with nothing to add are the same value to it. Without this
    // component that partial index caches under the SAME key as a complete one
    // and is served for the life of the corpus version. NKJV is baked into BOOKS
    // and has no global, so it is 'n' rather than a flapping 0.
    'alt:' + (!translation || translation === 'nkjv'
      ? 'n'
      : (g('BIBLE_' + translation.toUpperCase()) ? '1' : '0') + baseFlag(translation)),
    'bk:' + kc(g('BOOKS')) + '.' + bookChapterCount(),
    'mt:' + (MATTHEW && MATTHEW.chapters ? MATTHEW.chapters.length : 0),
    'v1:' + ln(g('LETTERS_V1')), 'v2:' + ln(g('LETTERS')), 'v3:' + ln(g('LETTERS_V3')),
    'v4:' + ln(g('LETTERS_V4')), 'v5:' + ln(g('LETTERS_V5')), 'v6:' + ln(g('LETTERS_V6')), 'v7:' + ln(g('LETTERS_V7')),
    'tm:' + ln(g('LETTERS_TIMOTHY')), 'fl:' + ln(g('LETTERS_FLOCK')), 'rb:' + ln(g('LETTERS_REBUKE')),
    'w1:' + ln(g('WTLB_ONE')), 'w2:' + ln(g('WTLB_TWO')), 'bl:' + ln(g('THE_BLESSED')),
    // No 'hm:' component — Hidden Manna is not indexed, so its length can no
    // longer shape the index and must not invalidate the cache.
    'hd:' + ln(g('HOLY_DAYS')), 'bs:' + ln(g('BIBLE_STUDIES')),
    // Answers is its own lazy file: an index built while it could not load
    // (offline, first visit) must not be served once it can.
    'an:' + ln(g('ANSWERS')),
  ].join('|');
}

/* ─── Where the warm index lives: the Cache API ───
   Apart from the reader's library in IndexedDB: whatever happens to it costs one rebuild. An entry's signature is in a header.
   No Cache API (a non-secure origin) means no warm cache: search makes the index each session. */

/** The CacheStorage cache holding them. */
export const SEARCH_CACHE_NAME = 'vot-search-index';
/** The old IndexedDB database the index lived in (app.jsx reclaims it). */
export const LEGACY_SEARCH_DB = DB_NAME;
/** What is kept, one entry each, by its key: a same-origin URL nothing ever fetches. */
export const KEPT_INDEX = '/__vot/search-index';
export const KEPT_READ = '/__vot/search-read';
const SIG_HEADER = 'x-vot-index-sig';
/** The form it is kept in: an index an older build kept as JSON is none here, and the next build of it takes its place. */
const KEPT_TYPE = 'application/octet-stream';

/** @returns {Promise<Cache | null>} */
async function openCache() {
  const cs = /** @type {any} */ (globalThis).caches;
  if (!cs || typeof cs.open !== 'function') return null;
  return cs.open(SEARCH_CACHE_NAME);
}

/**
 * What is kept under `what` IFF its signature matches, else null: its messages' records (bytes.js messagesIn).
 * @param {string} what  KEPT_INDEX or KEPT_READ
 * @param {string} sig
 * @returns {Promise<ArrayBuffer|null>}
 */
export async function loadKept(what, sig) {
  try {
    const cache = await openCache();
    const res = cache && await cache.match(what);
    if (!res || res.headers.get(SIG_HEADER) !== sig || res.headers.get('content-type') !== KEPT_TYPE) return null;
    return await res.arrayBuffer();
  } catch {
    return null; // unavailable / blocked — it is made again
  }
}

/**
 * Keep messages under `what` and their signature, in place of what was there. On the page they are written in shares of
 * its frames (shares.js).
 * @param {string} what  KEPT_INDEX or KEPT_READ
 * @param {string} sig
 * @param {Iterable<any>} messages
 * @param {() => boolean} [live]  false: nobody wants them any more, and nothing is kept
 * @returns {Promise<boolean>}
 */
export async function saveKept(what, sig, messages, live) {
  if (sig.indexOf(OTHER_BUILD) >= 0) return false;   // made from another build's corpus: this session's alone
  if (await heldForRoom(Date.now())) return false;   // lw-engine-17: it gave its room to a reader's save
  try {
    const cache = await openCache();
    const bytes = cache && await inShares(bytesOf(messages), live);
    if (!cache || !bytes) return false;
    await cache.put(what, new Response(/** @type {any} */ (bytes), { headers: { 'content-type': KEPT_TYPE, [SIG_HEADER]: sig } }));
    return true;
  } catch {
    return false; // quota / unavailable — search still works, just makes them again next time
  }
}

/* lw-engine-17: on a full phone what is kept (~32 MB) gives way to the reader's words. It comes back from the
   app's own corpus with no network (one build behind search's progress bar), so it goes without a word, and
   a marker keeps the rebuilt one from taking the room back for a day. */
const HELD_URL = '/__vot/search-index-held';
const HELD_HEADER = 'x-vot-held-at';
export const HOLD_INDEX_MS = 24 * 60 * 60 * 1000;

/**
 * Drop what is kept to free its room for a reader's save; the next search makes it again (offline) and does not keep
 * it for HOLD_INDEX_MS. @returns {Promise<boolean>} true when there was something to drop
 */
export async function dropForRoom(now = Date.now()) {
  try {
    const cache = await openCache();
    if (!cache) return false;
    const had = (await Promise.all([cache.delete(KEPT_INDEX), cache.delete(KEPT_READ)])).some(Boolean);
    try { await cache.put(HELD_URL, new Response('', { headers: { [HELD_HEADER]: String(now) } })); } catch { /* the room was the point */ }
    return had;
  } catch {
    return false;
  }
}

/** @param {number} now @returns {Promise<boolean>} */
async function heldForRoom(now) {
  try {
    const cache = await openCache();
    const res = cache && await cache.match(HELD_URL);
    const at = res ? Number(res.headers.get(HELD_HEADER)) : NaN;
    return at > 0 && now - at < HOLD_INDEX_MS;
  } catch {
    return false;
  }
}

/** Clear the cache (used by "/rebuild index" and Clear All). @returns {Promise<boolean>} */
export async function clearCached() {
  try {
    const cs = /** @type {any} */ (globalThis).caches;
    if (!cs || typeof cs.delete !== 'function') return false;
    await cs.delete(SEARCH_CACHE_NAME);
    return true;
  } catch {
    return false;
  }
}
