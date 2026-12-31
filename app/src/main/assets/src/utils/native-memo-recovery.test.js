/* MED 4 (lw-engine-21): Android voice memos the app let go without the reader's Discard are taken into the journal's
   media (unlinked, for the Hub to offer back), and the phone's file is released only after that put committed. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { recoverNativeMemos, claimServedMemo, MEMOS_RECOVERED_EVENT, _resetNativeMemoRecoveryForTest } from './native-memo-recovery.js';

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

  it('tells the Hub when memos were taken in, so it offers them now', async () => {
    const seen = vi.fn();
    window.addEventListener(MEMOS_RECOVERED_EVENT, seen);
    await recoverNativeMemos({ bridge: bridge([{ name: A, size: 9 }]), store: store(), fetchFn: okFetch(9) });
    window.removeEventListener(MEMOS_RECOVERED_EVENT, seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('two calls at once share one run, so no memo is stored twice', async () => {
    const br = bridge([{ name: A, size: 9 }]);
    const st = store();
    const deps = { bridge: br, store: st, fetchFn: okFetch(9) };
    const [a, b] = await Promise.all([recoverNativeMemos(deps), recoverNativeMemos(deps)]);
    expect(a + b).toBe(2);   // the same run, counted by each caller
    expect(st.puts).toHaveLength(1);
  });

  it('the web (no served memos) does nothing', async () => {
    const st = store();
    expect(await recoverNativeMemos({ bridge: { nativeListRecordings: () => '[]' }, store: st })).toBe(0);
    expect(st.sourceNames).not.toHaveBeenCalled();
  });

  it('uses recordedAt over mtime for the record created time when present', async () => {
    const br = bridge([{ name: A, size: 900, mtime: 1700009000000, recordedAt: 1700000000000 }]);
    const st = store();
    expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: okFetch(900) })).toBe(1);
    expect(st.puts[0].created).toBe(1700000000000);
  });
});

describe('recoverNativeMemos — junk bridges, rows and reads', () => {
  it('claiming nothing claims nothing; no deps and no globals does nothing', async () => {
    claimServedMemo(null);
    claimServedMemo('');
    claimServedMemo(undefined);
    expect(await recoverNativeMemos()).toBe(0);
    expect(await recoverNativeMemos(null)).toBe(0);
  });

  it('a bridge or store without the needed method does nothing', async () => {
    const st = store();
    expect(await recoverNativeMemos({ bridge: null, store: st, fetchFn: okFetch(9) })).toBe(0);
    expect(await recoverNativeMemos({ bridge: {}, store: st, fetchFn: okFetch(9) })).toBe(0);
    expect(await recoverNativeMemos({ bridge: bridge([{ name: A, size: 9 }]), store: null, fetchFn: okFetch(9) })).toBe(0);
    expect(await recoverNativeMemos({ bridge: bridge([{ name: A, size: 9 }]), store: {}, fetchFn: okFetch(9) })).toBe(0);
    expect(st.put).not.toHaveBeenCalled();
  });

  it('falls back to the page globals for bridge, store and fetch', async () => {
    const br = bridge([{ name: A, size: 9 }]);
    const st = store();
    const g = /** @type {any} */ (globalThis);
    g.PlatformBridge = br;
    g.JournalMediaStore = st;
    vi.stubGlobal('fetch', okFetch(9));
    try {
      expect(await recoverNativeMemos()).toBe(1);
      expect(st.puts).toHaveLength(1);
    } finally {
      delete g.PlatformBridge;
      delete g.JournalMediaStore;
      vi.unstubAllGlobals();
    }
  });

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

  it('short takes round up to a second; junk times leave no created stamp', async () => {
    const br = bridge([
      { name: A, size: 9, dur: 400, recordedAt: 'yesterday', mtime: 0 },
      { name: B, size: 9, dur: 0, recordedAt: -5 },
    ]);
    const st = store();
    expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: okFetch(9) })).toBe(2);
    expect(st.puts[0].duration).toBe(1);
    expect('created' in st.puts[0]).toBe(false);
    expect(st.puts[1].duration).toBe(0);
    expect('created' in st.puts[1]).toBe(false);
  });

  it('a delete that throws is housekeeping, never a failed recovery', async () => {
    const br = bridge([{ name: A, size: 9 }, { name: B, size: 9 }]);
    br.nativeDeleteRecording.mockImplementation(() => { throw new Error('gone'); });
    const st = store([A]);
    expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: okFetch(9) })).toBe(1);
    expect(st.puts.map((r) => r.sourceName)).toEqual([B]);
  });

  it('an event dispatch that throws does not un-take the memo', async () => {
    const spy = vi.spyOn(window, 'dispatchEvent').mockImplementation(() => { throw new Error('no window'); });
    vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      expect(await recoverNativeMemos({ bridge: bridge([{ name: A, size: 9 }]), store: store(), fetchFn: okFetch(9) })).toBe(1);
    } finally { spy.mockRestore(); }
  });

  it('fetch answers that are null, not ok, empty or typeless fall through or get typed', async () => {
    const cases = [
      { fetchFn: vi.fn(() => Promise.resolve(null)), b64: 'YWJj', took: 1 },
      { fetchFn: vi.fn(() => Promise.resolve({ ok: false, blob: () => Promise.resolve(new Blob(['x'])) })), b64: 'YWJj', took: 1 },
      { fetchFn: vi.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob([])) })), b64: 'YWJj', took: 1 },
      { fetchFn: vi.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob(['abc'])) })), b64: null, took: 1 },
      { fetchFn: vi.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(null) })), b64: null, took: 0 },
    ];
    for (const c of cases) {
      _resetNativeMemoRecoveryForTest();
      const br = bridge([{ name: A, size: 3 }]);
      br.nativeReadRecording.mockReturnValue(/** @type {any} */ (c.b64));
      const st = store();
      expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: /** @type {any} */ (c.fetchFn) })).toBe(c.took);
      if (c.took) expect(st.puts[0].mime).toBe('audio/mp4');
    }
  });

  it('a by-name read that is missing, throws, empty or not base64 takes nothing', async () => {
    const failing = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    const variants = [
      (/** @type {any} */ br) => { delete br.nativeReadRecording; },
      (/** @type {any} */ br) => { br.nativeReadRecording.mockImplementation(() => { throw new Error('gone'); }); },
      (/** @type {any} */ br) => { br.nativeReadRecording.mockReturnValue(''); },
      (/** @type {any} */ br) => { br.nativeReadRecording.mockReturnValue('!!!not-base64!!!'); },
    ];
    for (const vary of variants) {
      _resetNativeMemoRecoveryForTest();
      const br = bridge([{ name: A, size: 3 }]);
      vary(br);
      const st = store();
      expect(await recoverNativeMemos({ bridge: br, store: st, fetchFn: /** @type {any} */ (failing) })).toBe(0);
      expect(st.put).not.toHaveBeenCalled();
      expect(br.nativeDeleteRecording).not.toHaveBeenCalled();
    }
  });
});

describe('recoverNativeMemos — no fetch on the page', () => {
  it('reads by name when the page has no fetch at all', async () => {
    const br = bridge([{ name: A, size: 3 }]);
    br.nativeReadRecording.mockReturnValue(/** @type {any} */ ('YWJj'));
    const st = store();
    vi.stubGlobal('fetch', undefined);
    try {
      expect(await recoverNativeMemos({ bridge: br, store: st })).toBe(1);
      expect(st.puts[0].blob.size).toBe(3);
    } finally { vi.unstubAllGlobals(); }
  });
});
