// @ts-nocheck
/* Voice notes and photos: a recording cut off is kept and offered, one the phone app saved is taken in once, a hurt one is
   healed out of its backup. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createMemoDraft, saveWhenRoom } from './memo-draft.js';
import { recoverNativeMemos, claimServedMemo, _resetNativeMemoRecoveryForTest } from './native-memo-recovery.js';
import { writeContainer, readContainer } from './backup-container.js';
import { healMedia, MARK } from './media-heal.js';
import { MEMOS_RECOVERED_EVENT } from './native-memo-recovery.js';

describe('while it records', () => {
  const MB = 1000 * 1000;

  describe('memo-draft: the timer backs off as the take grows (lw-data-13b)', () => {
    let size; let puts; let store; let d;
    beforeEach(() => {
      vi.useFakeTimers();
      size = 0; puts = [];
      store = { put: vi.fn((rec) => { puts.push(rec.blob.size); return Promise.resolve('m1'); }), delete: vi.fn(() => Promise.resolve()) };
      d = createMemoDraft({ store, owner: 'j1', snapshot: () => ({ blob: { size, type: 'audio/webm' }, durMs: size / 100, mime: 'audio/webm' }) });
    });
    afterEach(async () => { await d.stop(); vi.useRealTimers(); });

    const grow = (bytes) => { size += bytes; };
    const wait = async (ms) => { await vi.advanceTimersByTimeAsync(ms); };

    it('the first write comes after one second: a kill three seconds in leaves what was said (break2)', async () => {
      d.start();
      grow(16000); await wait(1000);
      expect(puts).toEqual([16000]);
      grow(40000); await wait(3999);                        // then the usual beat, not every second
      expect(puts.length).toBe(1);
      await wait(1);
      expect(puts).toEqual([16000, 56000]);
    });

    it('writes every 4 s while small, then waits by the size it last wrote', async () => {
      grow(1000); d.start(); await wait(1000); puts.length = 0;   // past the first write
      grow(0.5 * MB - 1000); await wait(4000);
      expect(puts).toEqual([0.5 * MB]);
      grow(4.5 * MB); await wait(4000);                     // still 4 s: the last write was small
      expect(puts.length).toBe(2);
      grow(MB); await wait(14000);                          // 5 MB written: next at 15 s, not 4
      expect(puts.length).toBe(2);
      await wait(1000);
      expect(puts.length).toBe(3);
      grow(35 * MB); await wait(15000);                     // 6 MB -> this one at 15 s
      expect(puts.length).toBe(4);
      grow(MB); await wait(59000);                          // 41 MB written: next at 60 s
      expect(puts.length).toBe(4);
      await wait(1000);
      expect(puts.length).toBe(5);
    });

    it('hide, pagehide and the lazy-reload flush write at once, whatever the size', async () => {
      let reloadFlush = null;
      globalThis.beforeLazyReload = (fn) => { reloadFlush = fn; return () => { reloadFlush = null; }; };
      try {
        d.start();
        grow(40 * MB); await wait(4000);
        expect(puts.length).toBe(1);
        grow(MB);
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
        await wait(0);
        expect(puts.length).toBe(2);
        grow(MB); window.dispatchEvent(new Event('pagehide')); await wait(0);
        expect(puts.length).toBe(3);
        grow(MB); await reloadFlush();
        expect(puts.length).toBe(4);
      } finally {
        delete globalThis.beforeLazyReload;
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      }
    });
  });

  describe('memo-draft: the edges around a write', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

    const settle = async () => { await vi.advanceTimersByTimeAsync(0); };
    function make(opts = {}) {
      const recs = [];
      const store = opts.store || {
        put: vi.fn((rec) => { recs.push(rec); return Promise.resolve(opts.putId === undefined ? 'm1' : opts.putId); }),
        delete: vi.fn(() => Promise.resolve()),
      };
      let snap = opts.snap === undefined
        ? { blob: { size: 100, type: 'audio/webm' }, durMs: 2000, mime: 'audio/webm' }
        : opts.snap;
      const d = createMemoDraft({
        store,
        owner: opts.owner === undefined ? 'j1' : opts.owner,
        everyMs: 1000,
        snapshot: () => (typeof snap === 'function' ? snap() : snap),
      });
      return { d, store, recs, setSnap: (s) => { snap = s; } };
    }
    const snapOf = (size, extra = {}) => ({ blob: { size, type: 'audio/webm' }, durMs: 2000, mime: 'audio/webm', ...extra });

    it('a put that resolves with no id leaves the draft id-less until a later write names it', async () => {
      let nextId;
      const store = { put: vi.fn(() => Promise.resolve(nextId)), delete: vi.fn(() => Promise.resolve()) };
      const { d, setSnap } = make({ store });
      d.start();
      await d.flush();
      expect(d.id()).toBeNull();
      nextId = 'm2';
      setSnap(snapOf(200));
      await d.flush();
      expect(d.id()).toBe('m2');
      expect(await d.stop()).toBe('m2');
    });

    it('a failed write is quiet and the same size is tried again on the next flush', async () => {
      const store = {
        put: vi.fn()
          .mockRejectedValueOnce(new Error('storage full'))
          .mockResolvedValue('m1'),
        delete: vi.fn(() => Promise.resolve()),
      };
      const { d } = make({ store });
      d.start();
      await d.flush();
      expect(d.id()).toBeNull();
      await d.flush();
      expect(store.put).toHaveBeenCalledTimes(2);
      expect(d.id()).toBe('m1');
      await d.stop();
    });

    it('a failed older write does not make the newer size write again', async () => {
      let failFirst;
      const store = {
        put: vi.fn()
          .mockImplementationOnce(() => new Promise((_r, rej) => { failFirst = rej; }))
          .mockResolvedValue('m1'),
        delete: vi.fn(() => Promise.resolve()),
      };
      const { d, setSnap } = make({ store });
      d.start();
      const first = d.flush();
      await settle();
      setSnap(snapOf(200));
      const second = d.flush();
      failFirst(new Error('storage full'));
      await first;
      await second;
      await d.flush();
      expect(store.put).toHaveBeenCalledTimes(2);
      await d.stop();
    });

    it('discard deletes what was written; discard of nothing deletes nothing', async () => {
      const a = make();
      a.d.start();
      await a.d.flush();
      await a.d.discard();
      expect(a.store.delete).toHaveBeenCalledWith('m1');

      const b = make();
      b.d.start();
      await b.d.discard();
      expect(b.store.delete).not.toHaveBeenCalled();
    });

    it('discard before the queued write runs means the take is never written', async () => {
      const { d, store } = make();
      d.start();
      d.flush();
      await d.discard();
      expect(store.put).not.toHaveBeenCalled();
      expect(store.delete).not.toHaveBeenCalled();
    });

    it('starting twice, or after discard, starts nothing new', async () => {
      const { d, store } = make();
      d.start();
      d.start();
      await vi.advanceTimersByTimeAsync(1000);
      expect(store.put).toHaveBeenCalledTimes(1);
      await d.discard();
      d.start();
      await vi.advanceTimersByTimeAsync(5000);
      expect(store.put).toHaveBeenCalledTimes(1);
    });
  });
});

describe('a finished take with no room for it', () => {
  it('is saved once there is room, the phone\'s own file goes, and its entry offers it', async () => {
    vi.useFakeTimers();
    const g = globalThis, had = [g.JournalMediaStore, g.PlatformBridge], offered = vi.fn(), gone = vi.fn();
    const put = vi.fn().mockRejectedValueOnce(new Error('full')).mockResolvedValue('m1');
    g.JournalMediaStore = { put }; g.PlatformBridge = { nativeDeleteRecording: gone };
    window.addEventListener(MEMOS_RECOVERED_EVENT, offered);
    try {
      saveWhenRoom({ id: 'm1', sourceName: 'memo-1.m4a' });
      await vi.advanceTimersByTimeAsync(1000);
      expect([put, gone, offered].map((f) => f.mock.calls.length)).toEqual([1, 0, 0]);
      await vi.advanceTimersByTimeAsync(5000);
      expect(put).toHaveBeenCalledTimes(2);
      expect(gone).toHaveBeenCalledWith('memo-1.m4a');
      expect(offered).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener(MEMOS_RECOVERED_EVENT, offered); [g.JournalMediaStore, g.PlatformBridge] = had; vi.useRealTimers(); }
  });
});

describe('what the phone app kept', () => {
  const A = 'aaaaaaaa-0000-4000-8000-000000000001.m4a';
  const B = 'bbbbbbbb-0000-4000-8000-000000000002.m4a';

  /** @param {any[]} rows */
  function bridge(rows) {
    return {
      nativeListRecordings: vi.fn(() => (typeof rows === 'string' ? rows : JSON.stringify(rows))),
      nativeReadRecording: vi.fn(() => null),
      nativeDeleteRecording: vi.fn(() => true),
    };
  }
  /** @param {string[]} [names] */
  function store(names) {
    /** @type {any[]} */
    const puts = [];
    return {
      puts,
      sourceNames: vi.fn(() => Promise.resolve(names || [])),
      put: vi.fn((/** @type {any} */ r) => { puts.push(r); return Promise.resolve('m-' + puts.length); }),
    };
  }
  const okFetch = (/** @type {number} */ n) => vi.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob([new Uint8Array(n)], { type: 'audio/mp4' })) }));

  beforeEach(() => { _resetNativeMemoRecoveryForTest(); });

  describe('recoverNativeMemos', () => {
    it('takes an unclaimed memo in as an unlinked recording, then releases the phone\'s file', async () => {
      const br = bridge([{ name: A, size: 900, mtime: 1700000000000, dur: 61400 }]);
      const st = store();
      const fetchFn = okFetch(900);
      expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn })).toBe(1);
      expect(fetchFn).toHaveBeenCalledWith('https://appassets.androidplatform.net/recordings/' + A);
      expect(st.puts).toHaveLength(1);
      expect(st.puts[0]).toMatchObject({ type: 'audio', unlinked: true, sourceName: A, duration: 61, created: 1700000000000, mime: 'audio/mp4' });
      expect(st.puts[0].blob.size).toBe(900);
      expect(br.nativeDeleteRecording).toHaveBeenCalledWith(A);
    });

    it('releases the file only after the put has committed', async () => {
      const br = bridge([{ name: A, size: 9 }]);
      /** @type {(v: string) => void} */
      let commit = () => {};
      const st = { sourceNames: () => Promise.resolve([]), put: vi.fn(() => new Promise((res) => { commit = res; })) };
      const run = recoverNativeMemos({ bridge: br, store: st, fetchFn: okFetch(9) });
      await vi.waitFor(() => expect(st.put).toHaveBeenCalled());
      expect(br.nativeDeleteRecording).not.toHaveBeenCalled();
      commit('m-1');
      await run;
      expect(br.nativeDeleteRecording).toHaveBeenCalledWith(A);
    });

    it('a put that fails leaves the file on the phone for a later boot', async () => {
      const br = bridge([{ name: A, size: 9 }]);
      const st = { sourceNames: () => Promise.resolve([]), put: vi.fn(() => Promise.reject(new Error('QuotaExceededError'))) };
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: okFetch(9) })).toBe(0);
      expect(br.nativeDeleteRecording).not.toHaveBeenCalled();
    });

    it('a memo already in the journal (its handshake delete failed) is released, never stored twice', async () => {
      const br = bridge([{ name: A, size: 9 }]);
      const st = store([A]);
      expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: okFetch(9) })).toBe(0);
      expect(st.put).not.toHaveBeenCalled();
      expect(br.nativeDeleteRecording).toHaveBeenCalledWith(A);
    });

    it('a memo a sheet on this page is taking in is left to it', async () => {
      claimServedMemo(A);
      const br = bridge([{ name: A, size: 9 }, { name: B, size: 9 }]);
      const st = store();
      expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: okFetch(9) })).toBe(1);
      expect(st.puts.map((r) => r.sourceName)).toEqual([B]);
      expect(br.nativeDeleteRecording).not.toHaveBeenCalledWith(A);
    });

    it('a listing that failed, or is not a list, does nothing', async () => {
      for (const raw of ['error:list_failed', 'null', '{}']) {
        const br = bridge(/** @type {any} */ (raw));
        const st = store();
        expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: okFetch(9) })).toBe(0);
        expect(st.put).not.toHaveBeenCalled();
        expect(br.nativeDeleteRecording).not.toHaveBeenCalled();
      }
    });

    it('an empty file is not taken in as a recording', async () => {
      const br = bridge([{ name: A, size: 0 }]);
      const st = store();
      expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: okFetch(9) })).toBe(0);
      expect(st.put).not.toHaveBeenCalled();
    });

    it('a fetch that fails reads the file by name; a read that fails too takes nothing and deletes nothing', async () => {
      const failing = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
      const br = bridge([{ name: A, size: 3 }]);
      br.nativeReadRecording.mockReturnValue(/** @type {any} */ ('YWJj'));
      const st = store();
      expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: /** @type {any} */ (failing) })).toBe(1);
      expect(st.puts[0].blob.size).toBe(3);

      _resetNativeMemoRecoveryForTest();
      const br2 = bridge([{ name: B, size: 3 }]);
      const st2 = store();
      expect(await recoverNativeMemos({ bridge: br2, store: st2, fetchFn: /** @type {any} */ (failing) })).toBe(0);
      expect(st2.put).not.toHaveBeenCalled();
      expect(br2.nativeDeleteRecording).not.toHaveBeenCalled();
    });

    it('two calls at once share one run, so no memo is stored twice', async () => {
      const br = bridge([{ name: A, size: 9 }]);
      const st = store();
      const deps = { bridge: br, store: st, fetchFn: okFetch(9) };
      const [a, b] = await Promise.all([recoverNativeMemos(deps), recoverNativeMemos(deps)]);
      expect(a + b).toBe(2);   // the same run, counted by each caller
      expect(st.puts).toHaveLength(1);
    });
  });

  describe('recoverNativeMemos — junk bridges, rows and reads', () => {
    it('junk rows are skipped, good rows still taken', async () => {
      const rows = [null, 'junk', { name: 7, size: 9 }, { name: '', size: 9 }, { name: B, size: -1 }, { name: A, size: 9 }];
      const st = store();
      expect(await recoverNativeMemos({ bridge: bridge(/** @type {any} */ (rows)), store: st, fetchFn: okFetch(9) })).toBe(1);
      expect(st.puts.map((r) => r.sourceName)).toEqual([A]);
    });

    it('a claim landing while the store lists, or while bytes read, leaves the memo to the sheet', async () => {
      const st1 = { sourceNames: () => { claimServedMemo(A); return Promise.resolve([]); }, put: vi.fn(() => Promise.resolve('m')) };
      expect(await recoverNativeMemos({ bridge: bridge([{ name: A, size: 9 }]), store: st1, fetchFn: okFetch(9) })).toBe(0);
      expect(st1.put).not.toHaveBeenCalled();
      _resetNativeMemoRecoveryForTest();
      const claimingFetch = vi.fn(() => { claimServedMemo(A); return Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob([new Uint8Array(9)], { type: 'audio/mp4' })) }); });
      const st2 = store();
      expect(await recoverNativeMemos({ bridge: bridge([{ name: A, size: 9 }]), store: st2, fetchFn: /** @type {any} */ (claimingFetch) })).toBe(0);
      expect(st2.put).not.toHaveBeenCalled();
    });
  });
});

describe('healed out of a backup', () => {
  const bytes = (n, from) => new Uint8Array(n).map((_, i) => (i + from) % 251);
  const read = async (b) => new Uint8Array(await b.arrayBuffer());
  const PHOTOS = { a: ['image/jpeg', bytes(300, 1)], b: ['image/png', bytes(40, 2)], c: ['audio/mp4', bytes(500, 3)] };
  const recOf = (id, blob, more) => ({ id, type: PHOTOS[id][0].slice(0, 5), mime: PHOTOS[id][0], size: PHOTOS[id][1].length, created: 7, width: 3, blob, ...more });

  async function backupOf(ids, blobs = {}) {
    const parts = [], blob = (id) => blobs[id] || new Blob([PHOTOS[id][1]]);
    const media = ids.map((id) => ({ id, type: PHOTOS[id][0].slice(0, 5), mime: PHOTOS[id][0], size: PHOTOS[id][1].length }));
    await writeContainer({ stores: { note: 'ü' }, media }, ids.map((id) => ({ blob: blob(id) })), (u8) => { parts.push(u8.slice()); });
    return new Blob(parts);
  }
  function env(recs) {
    const held = new Map(recs.map((r) => [r.id, r])), meta = new Map();
    return {
      held, meta,
      media: { allIds: vi.fn(async () => [...held.keys()]), get: async (id) => held.get(id) || null, put: vi.fn(async (r) => { held.set(r.id, r); }) },
      idb: { get: async (_s, k) => meta.get(k), put: async (_s, k, v) => { meta.set(k, v); } },
    };
  }

  describe('healMedia', () => {
    let warn;
    beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
    afterEach(() => { warn.mockRestore(); });

    it('reads each photo and voice note out of the backup that stands behind it, and keeps all else the record says', async () => {
      const file = await backupOf(['a', 'b', 'c']);
      const e = env([recOf('a', file), recOf('b', file, { unlinked: true }), recOf('c', file, { duration: 12 })]);
      expect(await healMedia(e)).toBe(3);
      for (const id of ['a', 'b', 'c']) {
        const r = e.held.get(id);
        expect(await read(r.blob)).toEqual(PHOTOS[id][1]);
        expect(r).toMatchObject({ mime: PHOTOS[id][0], size: PHOTOS[id][1].length, created: 7, width: 3 });
        expect(r.blob.type).toBe(PHOTOS[id][0]);
      }
      expect(e.held.get('b').unlinked).toBe(true);
      expect(e.held.get('c').duration).toBe(12);
    });

    it('two backups of one size, and one photo in both: each record is read out of its own', async () => {
      const one = await backupOf(['a', 'b']), two = await backupOf(['b', 'a']);
      expect(two.size).toBe(one.size);
      const e = env([recOf('a', one), recOf('b', two)]);
      expect(await healMedia(e)).toBe(2);
      expect(await read(e.held.get('a').blob)).toEqual(PHOTOS.a[1]);
      expect(await read(e.held.get('b').blob)).toEqual(PHOTOS.b[1]);
    });

    it('what is whole is not read, let alone written, and once all is whole it never looks again', async () => {
      const own = new Blob([PHOTOS.a[1]]), e = env([recOf('a', own)]);
      const spy = vi.spyOn(Blob.prototype, 'arrayBuffer');
      expect(await healMedia(e)).toBe(0);
      expect(spy).not.toHaveBeenCalled(); spy.mockRestore();
      expect(e.media.put).not.toHaveBeenCalled();
      expect(e.meta.get(MARK)).toBe(1);
      await healMedia(e);
      expect(e.media.allIds).toHaveBeenCalledTimes(1);
    });

    it('a backup made on a phone already hurt holds only a piece of the older one: that photo is left as it is', async () => {
      const older = await backupOf(['a', 'b', 'c']);
      const file = await backupOf(['a', 'b'], { a: older.slice(0, 300) });
      const e = env([recOf('a', file), recOf('b', file)]);
      expect((await readContainer(file)).entries.length).toBe(2);
      expect(await healMedia(e)).toBe(1);
      expect(e.held.get('a').blob).toBe(file);
      expect(await read(e.held.get('b').blob)).toEqual(PHOTOS.b[1]);
      expect(e.meta.get(MARK)).toBe(1);
    });

    it('the storage ends during the pass: a dead blob holds nothing and says nothing, so nothing is called whole', async () => {
      const file = await backupOf(['a', 'b']);
      const e = env([recOf('a', new Blob([])), recOf('b', file)]);
      expect(await healMedia(e)).toBe(1);
      expect(e.meta.has(MARK)).toBe(false);
      e.held.set('a', recOf('a', file));                              // the next start reads it as it is
      expect(await healMedia(e)).toBe(1);
      expect(e.meta.get(MARK)).toBe(1);
    });

    it('one deleted while it is read stays deleted, and what was set meanwhile stays set', async () => {
      const file = await backupOf(['a', 'b']);
      const e = env([recOf('a', file), recOf('b', file)]);
      const get = e.media.get, asked = [];
      e.media.get = async (id) => { if (asked.includes(id)) { if (id === 'a') e.held.delete('a'); else e.held.set('b', recOf('b', file, { unlinked: true })); } asked.push(id); return get(id); };
      expect(await healMedia(e)).toBe(1);
      expect(e.held.has('a')).toBe(false);
      expect(e.held.get('b').unlinked).toBe(true);
      expect(await read(e.held.get('b').blob)).toEqual(PHOTOS.b[1]);
    });

    it('one that cannot be read or written stops none of the others, and the next start tries again', async () => {
      const file = await backupOf(['a', 'b', 'c']);
      const e = env([recOf('a', file), recOf('b', file), recOf('c', file)]);
      e.media.put.mockRejectedValueOnce(Object.assign(new Error('full'), { name: 'QuotaExceededError' }));
      expect(await healMedia(e)).toBe(2);
      expect(e.meta.has(MARK)).toBe(false);
      expect(await healMedia(e)).toBe(1);
      expect(await read(e.held.get('a').blob)).toEqual(PHOTOS.a[1]);
      expect(e.meta.get(MARK)).toBe(1);
    });
  });
});
