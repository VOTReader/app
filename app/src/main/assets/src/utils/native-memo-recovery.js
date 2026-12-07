/* ═══════════════════════════════════════════════════════════════════════
   Native voice memos nobody took in (MED 4, lw-engine-21)
   ═══════════════════════════════════════════════════════════════════════
   On Android a voice memo is a file the app keeps on disk (NativeAudioRecorder, cacheDir/recordings/<uuid>.m4a)
   until the page has it in JournalMediaStore and says so (nativeDeleteRecording, the journal-3 handshake). A take
   the app let go without the reader's Discard -- the app closed or was swiped from Recents mid-take, the page went
   away, a finished memo whose fetch never landed -- stays there, and nothing on the page ever asked for it: the
   recordings were lost to the reader though the bytes were on the phone (review-audio MED 4).

   recoverNativeMemos() takes each such file in: it is put as an UNLINKED audio record (what the Journal Hub offers
   back with Recover / Discard, as the web's memo draft is), and only after that put has committed is the native
   file released. A file already stored (a handshake delete that failed) is released without a second record; one a
   sheet on this page is still taking in (claimServedMemo) is left to that sheet. Returns how many it took in.
   ═══════════════════════════════════════════════════════════════════════ */

/* No imports: the bridge and the media store are read as the globals bundle-b sets (at call time, seconds after boot).
   The Journal Hub and the recording sheet ride bundle-d, and an import here bundled a second JournalMediaStore (its own
   IndexedDB connection and URL cache) and a second PlatformBridge into it. */

/* One state for the page: this module is bundled twice (bundle-b runs the boot recovery, bundle-d holds the sheet and
   the Hub), so a module-level Set would leave the sheet's claim invisible to the boot run. */
/** @returns {{ inFlight: Set<string>, running: Promise<number> | null }} */
function shared() {
  const g = /** @type {any} */ (globalThis);
  if (!g.__votNativeMemoRecovery) g.__votNativeMemoRecovery = { inFlight: new Set(), running: null };
  return g.__votNativeMemoRecovery;
}

/** A sheet is taking this served memo in: the recovery leaves it alone. */
export function claimServedMemo(/** @type {string | null | undefined} */ name) { if (name) shared().inFlight.add(name); }

/** The window event the Journal Hub listens for, to offer what was just taken in. */
export const MEMOS_RECOVERED_EVENT = 'vot-native-memos-recovered';

const SERVED_BASE = 'https://appassets.androidplatform.net/recordings/';

/**
 * Take in every native memo still on disk that the journal does not hold. One run at a time; a call during a run
 * shares it.
 * @param {{ bridge?: any, store?: any, fetchFn?: any }} [deps]
 * @returns {Promise<number>}
 */
export function recoverNativeMemos(deps) {
  const s = shared();
  if (s.running) return s.running;
  const run = _recover(deps || {}).finally(() => { if (s.running === run) s.running = null; });
  s.running = run;
  return run;
}

/** @param {{ bridge?: any, store?: any, fetchFn?: any }} deps */
async function _recover(deps) {
  const g = /** @type {any} */ (globalThis);
  const bridge = deps.bridge || g.PlatformBridge;
  const store = deps.store || g.JournalMediaStore;
  const fetchFn = deps.fetchFn || (typeof fetch === 'function' ? fetch : null);
  const inFlight = shared().inFlight;
  if (!bridge || typeof bridge.nativeListRecordings !== 'function' || !store || typeof store.sourceNames !== 'function') return 0;
  let rows;
  try { rows = JSON.parse(bridge.nativeListRecordings()); } catch (_e) { return 0; }
  if (!Array.isArray(rows)) return 0;   // "error:list_failed" or not a list: nothing is known, nothing is done
  const waiting = rows.filter((r) => r && typeof r.name === 'string' && r.name && r.size > 0 && !inFlight.has(r.name));
  if (!waiting.length) return 0;
  const stored = new Set(await store.sourceNames());
  let took = 0;
  for (const row of waiting) {
    const name = row.name;
    if (stored.has(name)) { release(bridge, name); continue; }   // already in the journal: the handshake's delete failed
    if (inFlight.has(name)) continue;
    const blob = await readMemo(bridge, fetchFn, name);
    if (!blob || !blob.size || inFlight.has(name)) continue;    // unreadable: the file stays for a later boot
    /** @type {any} */
    const record = {
      type: 'audio',
      blob,
      mime: blob.type || 'audio/mp4',
      duration: row.dur > 0 ? Math.max(1, Math.round(row.dur / 1000)) : 0,
      unlinked: true,
      sourceName: name,
    };
    const created = typeof row.recordedAt === 'number' && row.recordedAt > 0 ? row.recordedAt : row.mtime;
    if (typeof created === 'number' && created > 0) record.created = created;
    try {
      await store.put(record);
    } catch (e) {
      console.warn('recovering a voice memo failed; it stays on the phone', name, e);
      continue;
    }
    // After the put committed, never before (the journal-3 handshake): until then the file is the only copy.
    release(bridge, name);
    stored.add(name);
    took++;
  }
  if (took) {
    console.info('voice memos the app let go are in the Journal again:', took);
    try { window.dispatchEvent(new CustomEvent(MEMOS_RECOVERED_EVENT, { detail: { count: took } })); } catch (_e) { /* no window */ }
  }
  return took;
}

/** @param {any} bridge @param {string} name */
function release(bridge, name) {
  try { bridge.nativeDeleteRecording(name); } catch (_e) { /* housekeeping: the native week-long sweep takes it later */ }
}

/**
 * The memo's bytes: fetched through the served path, else read by name (base64, the costly route).
 * @param {any} bridge @param {typeof fetch | null} fetchFn @param {string} name
 * @returns {Promise<Blob | null>}
 */
async function readMemo(bridge, fetchFn, name) {
  if (fetchFn) {
    try {
      const r = await fetchFn(SERVED_BASE + encodeURIComponent(name));
      if (r && r.ok) {
        const b = await r.blob();
        if (b && b.size) return b.type ? b : new Blob([b], { type: 'audio/mp4' });
      }
    } catch (_e) { /* the second route below */ }
  }
  let b64 = null;
  try { b64 = typeof bridge.nativeReadRecording === 'function' ? bridge.nativeReadRecording(name) : null; } catch (_e) { b64 = null; }
  if (!b64) return null;   // a null read must never become atob("null")'s three bytes
  try {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: 'audio/mp4' });
  } catch (_e) { return null; }
}

/** Test seam: forget the sheets' claims and any run. */
export function _resetNativeMemoRecoveryForTest() { delete /** @type {any} */ (globalThis).__votNativeMemoRecovery; }
