// @ts-nocheck
/* A browser with (or without) the kept place, for the tests of the journal's photos and voice notes: two IndexedDBs of
   fake-indexeddb, the site's own and the one inside the storage bucket, and pages that come and go. A page is a fresh copy of the
   store. It can be killed at any moment: what it had committed stands, every open transaction is gone, and nothing it
   still does reaches the disk. Import this before the store (Node's Blob: jsdom's does not survive fake-indexeddb). */
import { Blob as NodeBlob } from 'node:buffer';
globalThis.Blob = NodeBlob;
import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { vi } from 'vitest';

const DB = 'vot-journal-media';

/** Runs a request to its end. */
const done = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

// A disk with no room: the whole transaction is gone. `full`: this place refuses everything but a delete, with this error.
const put = IDBObjectStore.prototype.put;
IDBObjectStore.prototype.put = function(v, ...k) {
  const req = put.call(this, v, ...k), tx = this.transaction, disk = tx.db.disk;
  const no = !disk ? '' : disk.full[tx.db.place] || (v && v.blob && v.blob.size > disk.room ? 'QuotaExceededError' : '');
  if (no) queueMicrotask(() => { if (tx._state !== 'finished') tx._abort(no); });
  return req;
};

/** `marked`: since when a page of the second update has been here (kept-step.js); null: none yet. */
export function browser({ granted = true, marked = 1 } = {}) {
  /** @type {any} */ (navigator).storageBuckets = {};
  if (marked === null) localStorage.removeItem('vot-media-kept'); else localStorage.setItem('vot-media-kept', String(marked));
  const b = {
    granted, old: new IDBFactory(), kept: new IDBFactory(), pages: [],
    /** Records larger than this find no room (a full disk). */
    room: Infinity,
    /** A place on a disk that is really full: { kept: 'DataError' }, as Chromium says it then. */
    full: {},
    /** The ids that the journal on the disk names (JournalStore). */
    named: new Set(),
    /** Opening the bucket fails with this. */
    refuse: null,
    /** It never answers ('never'), or only after so many ms. */
    slow: 0,
    /** How often it was asked for. */
    asked: 0,
    /** Chrome clears a nearly full phone: the site's own storage goes, under every open page; the bucket stays. */
    clear() { b.old = new IDBFactory(); for (const p of b.pages) p.cut('old'); },
    /** The reader deletes all: the bucket goes too. */
    wipe() { b.clear(); b.kept = new IDBFactory(); for (const p of b.pages) p.cut('kept'); },
    /** What stands on the disk, by place: { id: record }. */
    async disk(place) {
      const db = await new Promise((res, rej) => {
        const r = b[place].open(DB); let anew = false;
        r.onupgradeneeded = () => { anew = true; r.transaction.abort(); };
        r.onsuccess = () => res(r.result); r.onerror = () => (anew ? res(null) : rej(r.error));
      });
      if (!db) return {};
      const all = await done(db.transaction('media').objectStore('media').getAll());
      db.close();
      return Object.fromEntries(all.map((r) => [r.id, r]));
    },
    /** A page: the store of today, or with `older` one that knows only the site's own database, as every build before did. `late`: its way
     *  into the old database is held until p.letIn(). `step`: which of the two updates it is (kept-step.js). */
    async page({ older = false, late = false, step = 2 } = {}) {
      const p = { dead: false, dbs: { old: [], kept: [] }, txs: new Set(), ways: [], writes: [] };
      /** The factory as this page sees it. */
      const door = (place) => (late && place === 'old' ? new Promise((ok) => { p.letIn = () => ok(way(place)); }) : way(place));
      const way = (place) => { const w = { open: (...a) => {
        p.ways.push(new WeakRef(w));
        const req = b[place].open(...a);
        req.addEventListener('success', () => {
          const db = req.result, make = db.transaction.bind(db);
          p.dbs[place].push(db);
          db.disk = b; db.place = place;
          db.transaction = (...t) => {
            if (p.dead) throw new Error('killed');
            const tx = make(...t);
            if (t[1] === 'readwrite') p.writes.push({ place, all: [...tx.objectStoreNames].length === db.objectStoreNames.length, strict: !!t[2] && t[2].durability === 'strict' });
            p.txs.add(tx);
            tx.addEventListener('complete', () => p.txs.delete(tx));
            tx.addEventListener('abort', () => p.txs.delete(tx));
            return tx;
          };
        });
        return req;
      }, databases: () => b[place].databases() }; return w; };
      p.cut = (place) => {
        const dbs = p.dbs[place]; p.dbs[place] = [];
        for (const tx of p.txs) if (dbs.includes(tx.db) && tx._state !== 'finished') tx._abort('AbortError');
        for (const db of dbs) { db.close(); if (db.onclose) db.onclose(new Event('close')); }
      };
      p.kill = () => {
        p.dead = true;
        for (const tx of p.txs) if (tx._state !== 'finished') tx._abort('AbortError');
        for (const db of [...p.dbs.old, ...p.dbs.kept]) db.close();
      };
      vi.resetModules();
      vi.doMock('../utils/snapshot-sink.js', () => ({ buckets: () => (window.AndroidBridge || older ? null : navigator.storageBuckets), keptBucket: () => {
        if (older) return null;
        b.asked++;
        const it = b.refuse ? Promise.reject(b.refuse) : Promise.resolve({ persisted: async () => b.granted, indexedDB: door('kept') });
        return b.slow ? new Promise((ok, no) => { if (b.slow !== 'never') setTimeout(() => it.then(ok, no), b.slow); }) : it;
      } }));
      vi.doMock('./kept-step.js', async (real) => ({ ...(await real()), NEW_ONES_KEPT: step === 2 }));
      Object.defineProperty(window, 'indexedDB', { configurable: true, value: door('old') });
      p.store = (await import('./journal-media-store.js')).JournalMediaStore;
      p.move = (await import('../utils/media-move.js')).moveMedia;
      if (!late && b.slow !== 'never') await p.store.allIds().catch(() => {});   // its connections are its own from here
      /** The mover of this page, held before each of its transactions until `at(n)` is through. */
      p.moveBy = async (at) => {
        const places = p.store.places; let n = 0;
        p.store.places = (run) => places((old, kept, ask) => run(old, kept, async (...a) => { await at(n++); return ask(...a); }));
        try { await p.move(0); } finally { p.store.places = places; }
      };
      b.pages.push(p);
      return p;
    },
  };
  globalThis.JournalStore = { linkMediaWhenSaved: async (ids) => {
    const p = b.pages.filter((x) => !x.dead).at(-1);
    await Promise.all(ids.filter((id) => b.named.has(id)).map((id) => p.store.markLinked(id)));
  } };
  b.end = () => { delete /** @type {any} */ (navigator).storageBuckets; for (const p of b.pages) if (!p.dead) p.kill(); vi.doUnmock('../utils/snapshot-sink.js'); vi.doUnmock('./kept-step.js'); };
  return b;
}

/** A record of n bytes, told apart by `from`. */
export const rec = (id, n, more, from = 1) => ({ id, type: 'image', created: 1, blob: new Blob([new Uint8Array(n).map((_, i) => (i + from) % 251)], { type: 'image/jpeg' }), ...more });
export const bytesOf = async (r) => (r && r.blob ? Array.from(new Uint8Array(await r.blob.arrayBuffer())) : null);
