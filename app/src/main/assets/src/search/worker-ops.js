/* ═══════════════════════════════════════════════════════════════════════
   search/worker-ops.js — what the search worker does (sr9, 2026-10-14)
   ═══════════════════════════════════════════════════════════════════════
   Two jobs that held the page's thread for a long task each, off it:
   - restore: read the warm index from the Cache API, where it is kept as the
     parts it is posted in (index-transfer.js); the page assembles it part by part.
   - meaning: load the on-device model and the passage vectors (semantic.js),
     embed a query and score it against every passage; the page gets the best
     documents by unitKey, each with its passages' scores.
   - build (search200 h8, 2026-11-04): a cold build, the page's seconds of
     MiniSearch inserts, off it. The page sends the docs it collected a part at
     a time (build-add), then build-end posts the index in parts (indexParts)
     and writes them to the warm cache here, where they hold no page.
   - warm (search200 h8 round 2): the originals' keys and the token store the
     first search waits for (warm-read.js), read here from the index this
     worker just built or restored, which it keeps until then (`key`, the
     page's name for it), with the KJV wording read from the page's own file.
     A build-end or restore that names the wording (`warm`, W7c) starts that
     read at once, while the page takes the index in, and a build's warm-cache
     write waits for it to be asked for (or SAVE_LATE_MS). The Answers
     excerpts come with it, after the store (`excerpts` parts, W7d). It is kept
     beside the index (12-23), so later opens of the same build read nothing.
   - wordings: what the app's other translations word as typed (wordings.js): the first asks for the file to be read (Search
     sends one as it opens), and it is let go when none has come for KEPT_MS.
   - let-go: the page will not ask for the kept index's warm read; it is let go (and a waiting warm-cache write runs).
   Every request is answered by one message with `done: true` (and `error` when
   it failed); a restore posts its parts before that, a meaning-start `alive`
   every ALIVE_MS (the page gives up a worker that goes quiet, worker-client.js).
   worker.js wires this to the worker's onmessage; tests call it directly. */

import MiniSearch from './vendor/minisearch.js';
import { buildMiniSearchOptions } from './search-config.js';
import { loadKept, saveKept, KEPT_INDEX, KEPT_READ } from './cache.js';
import { messagesIn } from './bytes.js';
import { fetchFile } from './data-file.js';
import { indexParts } from './index-transfer.js';
import { configureSemantic, loadSemantic, semanticStatus, semanticKeys } from './semantic.js';
import { readWarm, readExcerpts, packKeys, packStore } from './warm-read.js';
import { parseKjvTwin, twinView } from './kjv-twin.js';
import { openWordings, findWordings, KEPT_MS } from './wordings.js';

/** The warm read of an index with the wording from `url` (null: none), as the messages that answer 'warm'; `kept`: an
    earlier open's. @typedef {{ url: string|null, parts: any[], readMs: number, excerptsMs: number, kept?: boolean }} Read */
/** The index last built or restored here, held for its warm read: what of it warm-read.js reads (`ms`), under the page's
    key; `sig` names it in the warm cache (null: it is not kept there). */
/** @type {{key: string, sig: string|null, ms: () => any, warm?: Promise<Read>, save?: () => Promise<void>}|null} */ let kept = null;
/** The KJV wording, by the file it was read from: a page reads one file a session. */
/** @type {{url: string, twin: any}|null} */ let twinRead = null;
/** Answers topics per part of their excerpts (a topic is up to 127,000 characters). */
const EXCERPT_PART = 20;
/* THE WARM READ STARTS WITH THE INDEX (search200 W7c, 2026-12-03). The page asked for it once it had taken the index
   in and swapped it: 1.3 s at 4x CPU after a cold build, with this worker idle, and then waited ~1.4 s (desktop) for
   the read itself; a first search waits for both. A build-end or restore naming the wording the page will ask with
   (`warm.twin`, its file or null) reads it here at once; 'warm' takes that read when the wording is the same, else
   reads as before. A build's warm-cache write waits until the read is asked for, so it is never ahead of it, or
   SAVE_LATE_MS when the page reads them itself. */
const SAVE_LATE_MS = 3000;
/* ...AND IS KEPT BESIDE IT (12-23). The same texts, wording and code give the same read, and every open made it again:
   0.6 s here on a desktop and seconds on a phone, with a first search waiting. The first open of a build keeps it under
   its name, the index's signature and what else made it: this worker's code and the wording's file, whose hash
   tools/stamp-worker.mjs writes into the bundle, so a build that reads otherwise never finds an older one's. */
const MADE_BY = '@@made-by@@';
const readName = (/** @type {string} */ sig, /** @type {string|null} */ url) => sig + '|read:' + MADE_BY + (url ? '+kjv' : '');
const readBytes = (/** @type {string} */ sig, /** @type {string|null} */ url) => loadKept(KEPT_READ, readName(sig, url));
/** The read an earlier open kept, of its bytes (readBytes), or null. @returns {Promise<Read|null>} */
async function keptRead(/** @type {string|null} */ url, /** @type {Promise<ArrayBuffer|null>|null} */ bytes) {
  const b = await bytes;
  try { return b && { url, parts: [...messagesIn(b)], readMs: 0, excerptsMs: 0, kept: true }; } catch { return null; }
}
/** The warm read of `k`'s index with the wording from `url` (absolute, or null: none). @returns {Promise<Read>} */
async function warmOf(/** @type {{ms: () => any}} */ k, /** @type {string|null} */ url) {
  const twin = url ? await twinFrom(url) : null;
  const ms = k.ms();
  const t = clock();
  const r = readWarm(ms, twin ? twinView(twin, ms) : null);
  const readMs = clock() - t;
  // the Answers excerpts after them (W7d): ~1 s of a first search's ranking at 4x CPU when the page reads them
  const X = readExcerpts(ms, r.D);
  const excerptsMs = clock() - t - readMs;
  return { url, parts: [...readParts(r, X)], readMs, excerptsMs };
}
/** What the page is sent of a warm read (engine.js readWarmOnWorker takes it in). */
function* readParts(/** @type {ReturnType<typeof readWarm>} */ { O, S, store }, /** @type {ReturnType<typeof readExcerpts>} */ X) {
  yield { part: 'originals', keys: packKeys(O) };
  yield { part: 'shingles', keys: packKeys(S) };
  yield { part: 'store', store: packStore(store) };
  // an excerpt's words as one text, which the page takes apart when a search asks for that excerpt
  const topics = [...X].map(([id, pieces]) => [id, pieces.map((p) => ({ toks: p.toks.join(' '), src: p.src }))]);
  for (let i = 0; i < topics.length; i += EXCERPT_PART) yield { part: 'excerpts', entries: topics.slice(i, i + EXCERPT_PART) };
}
/** Start the warm read of the held index when the page named its wording: the one an earlier open kept (`bytes`), or a
    new one; errors wait for 'warm' to see them. */
function warmAhead(/** @type {NonNullable<typeof kept>} */ k, /** @type {any} */ hint, /** @type {Promise<ArrayBuffer|null>|null} */ bytes = null) {
  if (!hint || typeof hint !== 'object') return;
  const url = hint.twin || null;
  k.warm = keptRead(url, bytes).then((r) => r || warmOf(k, url));
  k.warm.catch(() => {});
}
/** A kept index as far as its warm read asks of it: its texts and their names. */
function textsOf(/** @type {ArrayBuffer} */ bytes) {
  /** @type {any} */ const ms = { _documentIds: new Map(), _storedFields: new Map() };
  for (const { head, part, entries } of messagesIn(bytes)) {
    if (head) { ms._nextId = head.nextId; ms._fieldIds = head.fieldIds; }
    const to = ms['_' + part];
    if (to) for (const [k, v] of entries) to.set(k, v);
  }
  return ms;
}
/** The KJV wording read from `url` (absolute), parsed as kjv-twin.js parses it on the page. */
async function twinFrom(/** @type {string} */ url) {
  if (twinRead && twinRead.url === url) return twinRead.twin;
  const twin = parseKjvTwin(JSON.parse(new TextDecoder().decode(await fetchFile(url))));
  twinRead = { url, twin };
  return twin;
}

/** Every translation's words, held while they are searched. */
/** @type {{ url: string, read: Promise<import('./wordings.js').Wordings> }|null} */ let bibles = null;
/** @type {any} */ let biblesGo = 0;
/** Every translation's words from `url` (absolute), read once and in turns: what else is asked meanwhile is answered between them. */
function wordingsFrom(/** @type {string} */ url) {
  if (!bibles || bibles.url !== url) {
    const read = (async () => {
      const packed = /** @type {ReadableStream<any>} */ (new Response(await fetchFile(url)).body);
      const steps = openWordings(await new Response(packed.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      for (;;) { const s = steps.next(); if (s.done) return s.value; await new Promise((go) => { setTimeout(go, 0); }); }
    })();
    const mine = (bibles = { url, read });
    read.catch(() => { if (bibles === mine) bibles = null; });
  }
  clearTimeout(biblesGo);
  biblesGo = setTimeout(() => { bibles = null; }, KEPT_MS);
  return bibles.read;
}

/** The build under way, by the page's key: one at a time (a build-add marked `first` drops any other). */
/** @type {Map<string, {ms: any, addMs: number}>} */ const builds = new Map();
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** How often a meaning-start says it is alive; semantic.js gives up after several of these go missing. */
const ALIVE_MS = 5000;

/**
 * @param {any} data  {id, op, ...}
 * @param {(m: any) => void} post
 */
export async function handleWorkerMessage(data, post) {
  const { id, op } = data || {};
  const reply = (/** @type {any} */ m) => post({ id, ...m });
  try {
    if (op === 'hello') return reply({ done: true });
    if (op === 'restore') {
      // its warm read asked for beside it, and unpacked once the index is on its way
      const read = data.warm ? readBytes(data.sig, data.warm.twin || null) : null;
      const bytes = await loadKept(KEPT_INDEX, data.sig);
      if (!bytes) return reply({ done: true, miss: true });
      for (const m of messagesIn(bytes)) reply(m);
      if (data.key) {
        kept = { key: data.key, sig: data.sig, ms: () => textsOf(bytes) };
        warmAhead(kept, data.warm, read);
      }
      return reply({ done: true });
    }
    if (op === 'build-add') {
      if (data.first) builds.clear();
      let b = builds.get(data.key);
      if (!b) { b = { ms: new MiniSearch(buildMiniSearchOptions()), addMs: 0 }; builds.set(data.key, b); }
      const t = clock();
      b.ms.addAll(data.docs || []);
      b.addMs += clock() - t;
      return reply({ done: true, count: b.ms.documentCount });
    }
    if (op === 'build-end') {
      const b = builds.get(data.key);
      builds.delete(data.key);
      if (!b) return reply({ done: true, error: 'search worker: no build ' + data.key });
      for (const m of indexParts(b.ms)) reply(m);
      // the warm cache for the next session, from here: the page never writes the index (`save` is its signature)
      const sig = data.save || null;
      /** @type {NonNullable<typeof kept>} */ const k = { key: data.key, sig, ms: () => b.ms };
      kept = k;
      reply({ done: true, insertMs: Math.round(b.addMs), docCount: b.ms.documentCount });
      warmAhead(k, data.warm);
      if (!sig) return undefined;
      let saved = false;
      const save = async () => { if (saved) return; saved = true; await saveKept(KEPT_INDEX, sig, indexParts(b.ms)); };
      if (!k.warm) return save();
      k.save = save;
      await k.warm.catch(() => {});
      setTimeout(() => { void save().catch(() => {}); }, SAVE_LATE_MS);
      return undefined;
    }
    if (op === 'let-go') {
      // the page will not ask for this index's warm read (engine.js readWarmOnWorker gave up before asking): let the
      // read go now and write the warm cache, rather than hold tens of MB for the session (hub review 12-03, item 4)
      const k = kept;
      if (k && k.key === data.key) {
        kept = null;
        if (k.save) await k.save().catch(() => {});
      }
      return reply({ done: true });
    }
    if (op === 'warm') {
      const k = kept;
      if (!k || k.key !== data.key) return reply({ done: true, error: 'search worker: no index ' + data.key });
      kept = null;
      const url = data.twin || null;
      let r = k.warm ? await k.warm.catch(() => null) : null;
      const ahead = !!r && r.url === url;
      if (!r || !ahead) r = (k.sig && await keptRead(url, readBytes(k.sig, url))) || await warmOf(k, url);
      const { parts, readMs, excerptsMs } = r;
      for (const m of parts) reply(m);
      reply({ done: true, readMs: Math.round(readMs), excerptsMs: Math.round(excerptsMs), ahead, kept: !!r.kept });
      if (k.save) await k.save();
      if (k.sig && !r.kept) await saveKept(KEPT_READ, readName(k.sig, url), parts);
      return undefined;
    }
    if (op === 'meaning-start') {
      // the files resolve against the page's base
      configureSemantic({ url: (p) => String(new URL(p, data.base)) });
      // a download on a slow line can take minutes: the page waits while this says it is alive
      const beat = setInterval(() => reply({ alive: true }), ALIVE_MS);
      let ok = false;
      try { ok = await loadSemantic(); } finally { clearInterval(beat); }
      return reply({ done: true, ok, ...semanticStatus() });
    }
    if (op === 'wordings') {
      const W = await wordingsFrom(data.url);
      return reply({ done: true, answer: data.ask.typed ? findWordings(W, data.ask) : null });
    }
    if (op === 'meaning') return reply({ done: true, docs: await semanticKeys(data.query, data.limit) });
    return reply({ done: true, error: 'search worker: unknown op ' + op });
  } catch (e) {
    return reply({ done: true, error: String((e && /** @type {any} */ (e).message) || e) });
  }
}
