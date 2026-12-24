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

   The date in a name is what the phone's clock said, and a clock can be wrong
   (keep, 2026-12-23: the app opened once with the clock at 2030, and that copy
   was "the newest" from then on: after a storage loss the old library in it came
   back, and the next save of that day replaced the good copy). So which copy is
   newest is a number: a save writes one more than the highest there is at the
   head of the file, {"seq":12,... Copies from before the numbers come after
   them, by date, one dated ahead of now last (newestFirst). A copy whose date
   cannot be right takes no day's or week's place from the others.
   ═══════════════════════════════════════════════════════════════════════ */

export const KEEP_DAYS = 7;
export const KEEP_WEEKS = 4;
const NAME = /^snap-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)\.json$/;
/** data-2: the copy saved just before an import writes (`pre-yyyyMMdd-HHmmss.json`). Never listed
 *  with the snapshots (the health check never judges against it) and kept PRE_KEEP_MS. The reader can pick it
 *  in Your data (data-safety.js status). */
const PRE_NAME = /^pre-(\d{8})-(\d{6})\.json$/;
export const PRE_KEEP_MS = 7 * 86400000;

/** The pre-import copies to delete: older than PRE_KEEP_MS. @param {string[]} names @param {number} nowMs */
export function prunePreImportNames(names, nowMs) {
  return names.filter((n) => PRE_NAME.test(n) && nowMs - snapshotTime(n.replace(/^pre-/, 'snap-')) > PRE_KEEP_MS);
}
const OPFS_DIR = 'vot-snapshots';
const DAY_MS = 86400000;
/** The number at the head of a copy. */
const SEQ = /^\{"seq":(\d+)/;
/** The first copies were made in October 2026: a clock before this is wrong. */
const FIRST_MS = Date.UTC(2026, 6, 1);
/** @typedef {{ name: string, at?: number, size?: number, seq?: number }} Copy */

/** `snap-yyyyMMdd-HHmmss.json` for a local time. @param {number} ms */
export function snapshotName(ms) {
  const local = new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString();
  return 'snap-' + local.slice(0, 19).replace(/[-:]/g, '').replace('T', '-') + '.json';
}

/** The local time a snapshot name carries (epoch ms), or 0. @param {string} name */
export function snapshotTime(name) {
  const m = NAME.exec(name);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : 0;
}

/** The week of a local time: its Sunday's midnight. @param {number} ms */
function weekKey(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.setDate(d.getDate() - d.getDay());
}

/**
 * The copies, the one saved last first: by number, then by date, one dated more than a
 * day ahead last (a day: a flight west turns the local clock back).
 * @param {Copy[]} list @param {number} [nowMs]
 */
export function newestFirst(list, nowMs = Date.now()) {
  const ahead = snapshotName(nowMs + DAY_MS);
  return list.sort((a, b) => (b.seq || 0) - (a.seq || 0) || Number(a.name > ahead) - Number(b.name > ahead) || (a.name < b.name ? 1 : -1));
}

/**
 * The names to delete from `list` (newestFirst's order): keep the newest of each of the
 * KEEP_DAYS most recent days that have one, then the newest of each of the KEEP_WEEKS weeks
 * before those. In those days the day's largest stays beside its newest when it holds over a
 * tenth more: what a loss nobody saw yet, or a restore from the wrong copy, left out. A copy
 * with a date that cannot be right takes no place: up to KEEP_DAYS of them stay beside the
 * others until all the places are filled by newer ones.
 * W9: a `broken` one (an empty file a killed save left) never keeps its day - it would push
 * out the good copy before it - and goes.
 * @param {Copy[]} list @param {Set<string>} [broken] @param {number} [nowMs]
 * @returns {string[]}
 */
export function pruneSnapshotNames(list, broken, nowMs = Date.now()) {
  const last = nowMs < FIRST_MS ? Infinity : nowMs + DAY_MS;      // a clock that is behind judges no other copy
  /** @type {Map<string, { size: number, large?: string }>} */ const days = new Map();
  const weeks = new Set();
  /** @type {string[]} */ const drop = [];
  let daily = 0;
  let wrong = 0;
  for (const { name, size = 0 } of list) {
    const at = snapshotTime(name);
    const day = name.slice(5, 13);
    const kept = days.get(day);
    const wk = weekKey(at);
    const odd = at < FIRST_MS || at > last;
    const full = weeks.size >= KEEP_WEEKS;
    /** @type {string | undefined} */ let goes = name;
    if (broken && broken.has(name)) { /* goes */ }
    else if (kept) {
      if (size > kept.size * 1.1) { goes = kept.large; kept.large = name; kept.size = size; }
    } else if (odd ? !full && wrong++ < KEEP_DAYS : daily++ < KEEP_DAYS) {
      days.set(day, { size });
      goes = '';
    } else if (!odd && !full && !weeks.has(wk)) {
      weeks.add(wk);
      days.set(day, { size: Infinity });
      goes = '';
    }
    if (goes) drop.push(goes);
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
        return Array.isArray(arr) ? newestFirst(arr.filter((x) => x && NAME.test(x.name))) : [];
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
  /** Every copy with its size and number, newestFirst; one that cannot be read now is left out. @param {any} d @returns {Promise<Copy[]>} */
  const copies = async (d) => newestFirst((await Promise.all((await names()).map(async (name) => {
    try {
      const f = await (await d.getFileHandle(name)).getFile();
      const seq = SEQ.exec(await f.slice(0, 40).text());
      return { name, at: snapshotTime(name), size: f.size, seq: seq ? +seq[1] : 0 };
    } catch (_e) { return null; }
  }))).filter((c) => !!c));
  return {
    kind: 'opfs',
    save: async (/** @type {string} */ json) => {
      try {
        const d = await dir();
        const before = await copies(d);
        let ms = Date.now();
        let name = snapshotName(ms);
        while (before.some((c) => c.name === name)) { ms += 1000; name = snapshotName(ms); }
        const h = await d.getFileHandle(name, { create: true });
        const w = await h.createWritable();
        await w.write('{"seq":' + ((before[0] && before[0].seq || 0) + 1) + ',' + json.slice(1));
        await w.close();
        // W9: getFileHandle creates the file empty and close() swaps the bytes in, so a save
        // killed between them (a tab closed mid-leave) leaves an empty one. Older than a
        // minute it is no save still writing in another tab: broken.
        const all = await copies(d);
        const broken = new Set(all.filter((c) => !c.size && Math.abs(Date.now() - (c.at || 0)) > 60000).map((c) => c.name));
        for (const n of pruneSnapshotNames(all, broken)) { try { await d.removeEntry(n); } catch (_e) { /* next prune */ } }
        return true;
      } catch (_e) { return false; }
    },
    list: async () => {
      try {
        return await copies(await dir());
      } catch (_e) { return []; }
    },
    read: async (/** @type {string} */ name) => {
      if (!NAME.test(String(name)) && !PRE_NAME.test(String(name))) return '';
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
    /** data-2: the pre-import copies, newest first. @returns {Promise<Copy[]>} */
    listPreImport: async () => {
      try {
        const d = await dir();
        return await Promise.all((await names(PRE_NAME)).sort().reverse().map(async (name) => (
          { name, at: snapshotTime(name.replace(/^pre-/, 'snap-')), size: (await (await d.getFileHandle(name)).getFile()).size })));
      } catch (_e) { return []; }
    },
  };
}

/**
 * Where this platform keeps snapshots, or null when it has nowhere outside the
 * database to put them.
 */
export function snapshotSink() {
  return androidSink() || opfsSink();
}
