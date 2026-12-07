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
