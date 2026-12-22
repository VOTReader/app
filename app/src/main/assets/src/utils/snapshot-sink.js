/* ═══════════════════════════════════════════════════════════════════════
   snapshot-sink — where the automatic snapshots live (datasafe 2026-10-05)
   ═══════════════════════════════════════════════════════════════════════
   ES module. Bundled into bundle-b (data-safety.js is its only caller).

   On 2026-10-02 the owner's phone came back from a WebView storage loss with
   an empty database, and every copy the app kept was in that same storage. A
   snapshot is only worth having where that loss cannot reach it:

     - The phone app: window.AndroidBridge.snapshot* (SnapshotStore.kt), the
       app's private files dir - survives a WebView storage wipe, goes only
       with an uninstall or "Clear storage". Called directly, guarded, like
       setAudioActive (BridgeContractTest lists them).
     - The web app: the Origin Private File System, in a 'vot-snapshots'
       directory. Same origin as IndexedDB, so a browser that clears the
       site's data clears these too - weaker, and the Your Data copy says so.
       Kept anyway: a database that comes back empty or corrupt on its own
       leaves OPFS files alone.

   Both answer one shape, every call async and quiet on failure:
     save(json) → Promise<boolean>     list() → Promise<{name, at, size}[]> (newest first)
     read(name) → Promise<string>      clear() → Promise<boolean>
   Names are `snap-yyyyMMdd-HHmmss.json` (local time) on both, and both keep
   the newest per day for KEEP_DAYS days plus the newest per week for
   KEEP_WEEKS weeks before those (pruneSnapshotNames - the web side's copy of
   SnapshotStore.prune).
   ═══════════════════════════════════════════════════════════════════════ */

export const KEEP_DAYS = 7;
export const KEEP_WEEKS = 4;
const NAME = /^snap-(\d{8})-(\d{6})\.json$/;
/** data-2: the copy saved just before an import writes (`pre-yyyyMMdd-HHmmss.json`). Never listed
 *  with the snapshots (the health check never judges against it) and kept PRE_KEEP_MS. */
const PRE_NAME = /^pre-(\d{8})-(\d{6})\.json$/;
export const PRE_KEEP_MS = 7 * 86400000;

/** The pre-import copies to delete: older than PRE_KEEP_MS. @param {string[]} names @param {number} nowMs */
export function prunePreImportNames(names, nowMs) {
  return names.filter((n) => PRE_NAME.test(n) && nowMs - snapshotTime(n.replace(/^pre-/, 'snap-')) > PRE_KEEP_MS);
}
const OPFS_DIR = 'vot-snapshots';

/** @param {number} n */
const pad = (n) => String(n).padStart(2, '0');

/** `snap-yyyyMMdd-HHmmss.json` for a local time. @param {number} ms */
export function snapshotName(ms) {
  const d = new Date(ms);
  return 'snap-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '.json';
}

/** The local time a snapshot name carries (epoch ms), or 0. @param {string} name */
export function snapshotTime(name) {
  const m = NAME.exec(name);
  if (!m) return 0;
  const [d, t] = [m[1], m[2]];
  return new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +t.slice(0, 2), +t.slice(2, 4), +t.slice(4, 6)).getTime();
}

/** A week key for a local time (the Sunday it starts on). @param {number} ms */
function weekKey(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/**
 * The snapshot names to delete: keep the newest of each of the KEEP_DAYS most
 * recent days that have one, then the newest of each of the KEEP_WEEKS weeks
 * before those. W9: a `broken` one (an empty file a killed save left) never
 * keeps its day - it would push out the good copy before it - and goes.
 * @param {string[]} names @param {Set<string>} [broken]
 * @returns {string[]}
 */
export function pruneSnapshotNames(names, broken) {
  const sorted = names.filter((n) => NAME.test(n)).sort().reverse();
  const days = new Set();
  const weeks = new Set();
  /** @type {string[]} */ const drop = [];
  for (const n of sorted) {
    if (broken && broken.has(n)) { drop.push(n); continue; }
    const day = /** @type {RegExpExecArray} */ (NAME.exec(n))[1];
    if (days.has(day)) { drop.push(n); continue; }
    if (days.size < KEEP_DAYS) { days.add(day); continue; }
    const wk = weekKey(snapshotTime(n));
    if (weeks.has(wk) || weeks.size >= KEEP_WEEKS) { drop.push(n); continue; }
    weeks.add(wk);
    days.add(day);
  }
  return drop;
}

/** The phone app's sink, or null when the bridge has no snapshot methods (an older shell). */
function androidSink() {
  const b = /** @type {any} */ (typeof window !== 'undefined' ? window : {}).AndroidBridge;
  if (!b || typeof b.snapshotSave !== 'function') return null;
  return {
    kind: 'android',
    save: async (/** @type {string} */ json) => { try { return !!b.snapshotSave(json); } catch (_e) { return false; } },
    list: async () => {
      try {
        const arr = JSON.parse(b.snapshotList() || '[]');
        return Array.isArray(arr) ? arr.filter((x) => x && NAME.test(x.name)) : [];
      } catch (_e) { return []; }
    },
    read: async (/** @type {string} */ name) => { try { return String(b.snapshotRead(name) || ''); } catch (_e) { return ''; } },
    clear: async () => { try { return !!b.snapshotClear(); } catch (_e) { return false; } },
  };
}

/** The web app's sink (OPFS), or null where OPFS or its writable streams are missing. */
function opfsSink() {
  const nav = /** @type {any} */ (typeof navigator !== 'undefined' ? navigator : null);
  if (!nav || !nav.storage || typeof nav.storage.getDirectory !== 'function') return null;
  // Without writable streams (Safari before 26, older Chrome) a save could only
  // create an empty file each day: no sink at all, said once in the log.
  const FH = /** @type {any} */ (globalThis).FileSystemFileHandle;
  if (!FH || !FH.prototype || typeof FH.prototype.createWritable !== 'function') return null;
  const dir = async () => (await nav.storage.getDirectory()).getDirectoryHandle(OPFS_DIR, { create: true });
  const names = async (re = NAME) => {
    /** @type {string[]} */ const out = [];
    const d = await dir();
    for await (const key of d.keys()) if (re.test(key)) out.push(key);
    return out;
  };
  return {
    kind: 'opfs',
    save: async (/** @type {string} */ json) => {
      try {
        const d = await dir();
        const existing = new Set(await names());
        let ms = Date.now();
        let name = snapshotName(ms);
        while (existing.has(name)) { ms += 1000; name = snapshotName(ms); }
        const h = await d.getFileHandle(name, { create: true });
        const w = await h.createWritable();
        await w.write(json);
        await w.close();
        // W9: getFileHandle creates the file empty and close() swaps the bytes in, so a save
        // killed between them (a tab closed mid-leave) leaves an empty one. Older than a
        // minute it is no save still writing in another tab: broken.
        const all = await names();
        const broken = new Set();
        for (const n of all) {
          try { if (Date.now() - snapshotTime(n) > 60000 && (await (await d.getFileHandle(n)).getFile()).size === 0) broken.add(n); } catch (_e) { /* judged next time */ }
        }
        for (const n of pruneSnapshotNames(all, broken)) { try { await d.removeEntry(n); } catch (_e) { /* next prune */ } }
        return true;
      } catch (_e) { return false; }
    },
    list: async () => {
      try {
        const d = await dir();
        const out = [];
        for (const n of (await names()).sort().reverse()) {
          const f = await (await d.getFileHandle(n)).getFile();
          out.push({ name: n, at: snapshotTime(n), size: f.size });
        }
        return out;
      } catch (_e) { return []; }
    },
    read: async (/** @type {string} */ name) => {
      if (!NAME.test(String(name))) return '';
      try { return await (await (await dir()).getFileHandle(name)).getFile().then((f) => f.text()); } catch (_e) { return ''; }
    },
    clear: async () => {
      try {
        const d = await dir();
        for (const n of await names()) await d.removeEntry(n);
        for (const n of await names(PRE_NAME)) await d.removeEntry(n);   // data-2: Delete all my data takes these too
        return true;
      } catch (_e) { return false; }
    },
    /** data-2: keep the library as it was just before an import, for PRE_KEEP_MS. @param {string} json */
    savePreImport: async (/** @type {string} */ json) => {
      try {
        const d = await dir();
        const h = await d.getFileHandle(snapshotName(Date.now()).replace(/^snap-/, 'pre-'), { create: true });
        const w = await h.createWritable();
        await w.write(json);
        await w.close();
        for (const n of prunePreImportNames(await names(PRE_NAME), Date.now())) { try { await d.removeEntry(n); } catch (_e) { /* next time */ } }
        return true;
      } catch (_e) { return false; }
    },
    /** data-2: the pre-import copies, newest first. */
    listPreImport: async () => { try { return (await names(PRE_NAME)).sort().reverse(); } catch (_e) { return []; } },
  };
}

/**
 * Where this platform keeps snapshots, or null when it has nowhere outside the
 * database to put them.
 */
export function snapshotSink() {
  return androidSink() || opfsSink();
}
