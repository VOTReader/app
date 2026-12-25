/* DiagnosticLog — JS-side diagnostic ring buffer (W7.4).
   ─────────────────────────────────────────────────────────────
   Covers the contract the Kotlin BoundedLogTree pins on the native
   side: 200-entry FIFO ring buffer, URI/path sanitization, level
   tagging, immutable snapshots, and JSON serialization. The
   "concurrency" case is the JS-meaningful analog of BoundedLogTree's
   threaded test — JS is single-threaded, so the invariant is that a
   tight burst of interleaved writes leaves the buffer exactly capped
   and in FIFO order with no corruption.
   ─────────────────────────────────────────────────────────────── */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DiagnosticLog, PERSIST_KEY } from './diagnostic-log.js';

beforeEach(() => {
  DiagnosticLog.clear();
});

describe('DiagnosticLog — basic capture', () => {
  it('starts empty', () => {
    expect(DiagnosticLog.entries()).toEqual([]);
    expect(DiagnosticLog.toJSON()).toBe('[]');
  });

  it('warn() records a W-level entry with tag + message', () => {
    DiagnosticLog.warn('store', 'IDB write failed: annotations');
    const e = DiagnosticLog.entries();
    expect(e).toHaveLength(1);
    expect(e[0].lvl).toBe('W');
    expect(e[0].tag).toBe('store');
    expect(e[0].msg).toBe('IDB write failed: annotations');
    expect(typeof e[0].t).toBe('number');
  });

  it('error() records an E-level entry', () => {
    DiagnosticLog.error('render', 'TypeError: x is undefined');
    const e = DiagnosticLog.entries();
    expect(e[0].lvl).toBe('E');
    expect(e[0].tag).toBe('render');
  });

  it('timing() records an I-level entry with rounded ms suffix', () => {
    DiagnosticLog.timing('corpus', 'bible', 1234.7);
    const e = DiagnosticLog.entries();
    expect(e[0].lvl).toBe('I');
    expect(e[0].tag).toBe('corpus');
    expect(e[0].msg).toBe('bible 1235ms');
  });

  it('note() is info level, so no problem, and is kept across a reload like a warning of its tag', () => {
    DiagnosticLog.note('data-health', 'database created fresh (v0 -> v14); dataLoss none');
    DiagnosticLog.note('corpus', 'said in passing');
    expect(DiagnosticLog.entries().map((e) => e.lvl)).toEqual(['I', 'I']);
    expect(DiagnosticLog.persisted().map((e) => e.tag)).toEqual(['data-health']);
  });

  it('timing() coerces non-finite durations to 0', () => {
    DiagnosticLog.timing('corpus', 'matthew', NaN);
    expect(DiagnosticLog.entries()[0].msg).toBe('matthew 0ms');
  });

  it('preserves insertion order (oldest first)', () => {
    DiagnosticLog.warn('a', '1');
    DiagnosticLog.error('b', '2');
    DiagnosticLog.timing('c', 'x', 3);
    const msgs = DiagnosticLog.entries().map((e) => e.tag);
    expect(msgs).toEqual(['a', 'b', 'c']);
  });

  it('coerces non-string tag and message defensively', () => {
    // @ts-expect-error — exercising the String() coercion guard
    DiagnosticLog.warn(42, { toString: () => 'objmsg' });
    const e = DiagnosticLog.entries()[0];
    expect(e.tag).toBe('42');
    expect(e.msg).toBe('objmsg');
  });
});

describe('DiagnosticLog — ring buffer capacity + FIFO eviction', () => {
  it('caps at CAPACITY (200) entries', () => {
    for (let i = 0; i < DiagnosticLog.CAPACITY + 50; i++) DiagnosticLog.warn('t', 'm' + i);
    expect(DiagnosticLog.entries()).toHaveLength(DiagnosticLog.CAPACITY);
  });

  it('evicts oldest first — the first 50 of 250 are gone, newest retained', () => {
    const total = DiagnosticLog.CAPACITY + 50; // 250
    for (let i = 0; i < total; i++) DiagnosticLog.warn('t', 'm' + i);
    const e = DiagnosticLog.entries();
    // Oldest surviving entry is m50 (m0..m49 evicted); newest is m249.
    expect(e[0].msg).toBe('m' + (total - DiagnosticLog.CAPACITY));
    expect(e[e.length - 1].msg).toBe('m' + (total - 1));
  });

  it('exactly at capacity keeps everything', () => {
    for (let i = 0; i < DiagnosticLog.CAPACITY; i++) DiagnosticLog.warn('t', 'm' + i);
    const e = DiagnosticLog.entries();
    expect(e).toHaveLength(DiagnosticLog.CAPACITY);
    expect(e[0].msg).toBe('m0');
  });
});

describe('DiagnosticLog — sanitization (parity with BoundedLogTree)', () => {
  it('redacts content:// URIs', () => {
    DiagnosticLog.warn('import', 'failed reading content://com.android.providers/doc/42');
    expect(DiagnosticLog.entries()[0].msg).toBe('failed reading [uri]');
  });

  it('redacts file:// URIs', () => {
    DiagnosticLog.warn('import', 'opened file:///storage/emulated/0/x.json ok');
    expect(DiagnosticLog.entries()[0].msg).toBe('opened [uri] ok');
  });

  it('redacts absolute paths under Android-exposed roots', () => {
    DiagnosticLog.warn('store', 'wrote /storage/emulated/0/Download/backup.json');
    expect(DiagnosticLog.entries()[0].msg).toBe('wrote [path]');
  });

  it('redacts ALL occurrences, not just the first (the /g-flag contract)', () => {
    DiagnosticLog.warn('x', '/data/a and /cache/b both failed');
    expect(DiagnosticLog.entries()[0].msg).toBe('[path] and [path] both failed');
  });

  it('leaves trailing punctuation outside the path intact', () => {
    // The path class stops before the colon so context-bearing words survive.
    DiagnosticLog.warn('x', '/data/app: permission denied');
    expect(DiagnosticLog.entries()[0].msg).toBe('[path]: permission denied');
  });

  it('redacts HTTP query strings and fragments while keeping the endpoint useful', () => {
    DiagnosticLog.warn('net', 'failed https://example.test/releases/file.jpg?token=secret#trace');
    expect(DiagnosticLog.entries()[0].msg).toBe('failed https://example.test/releases/file.jpg[redacted]');
  });

  it('redacts uppercase-scheme URL credentials and query secrets', () => {
    DiagnosticLog.warn('net', 'failed HTTPS://user:password@example.test/file?token=secret');
    expect(DiagnosticLog.entries()[0].msg).toBe('failed HTTPS://[redacted]@example.test/file[redacted]');
  });

  it('redacts all userinfo through the last authority at sign', () => {
    DiagnosticLog.warn('net', 'failed https://user:secret@more@example.test/file');
    expect(DiagnosticLog.entries()[0].msg).toBe('failed https://[redacted]@example.test/file');
  });

  it('sanitizes URLs in tags too', () => {
    DiagnosticLog.warn('https://example.test/log?token=secret', 'failed');
    expect(DiagnosticLog.entries()[0].tag).toBe('https://example.test/log[redacted]');
  });

  it('does not touch non-sensitive text', () => {
    DiagnosticLog.warn('quota', 'usage 95% of 50MB');
    expect(DiagnosticLog.entries()[0].msg).toBe('usage 95% of 50MB');
  });

  it('_sanitize is directly exercisable (mirrors BoundedLogTree.sanitize)', () => {
    expect(DiagnosticLog._sanitize('content://x /data/y')).toBe('[uri] [path]');
  });
});

describe('DiagnosticLog — immutable snapshots', () => {
  it('entries() returns a fresh array each call', () => {
    DiagnosticLog.warn('a', '1');
    expect(DiagnosticLog.entries()).not.toBe(DiagnosticLog.entries());
  });

  it('mutating the returned array does not affect internal state', () => {
    DiagnosticLog.warn('a', '1');
    const snap = DiagnosticLog.entries();
    snap.push({ t: 0, lvl: 'W', tag: 'fake', msg: 'injected' });
    snap[0].msg = 'tampered';
    const fresh = DiagnosticLog.entries();
    expect(fresh).toHaveLength(1);
    expect(fresh[0].msg).toBe('1');
  });
});

describe('DiagnosticLog — toJSON', () => {
  it('serializes entries in t,lvl,tag,msg key order (BoundedLogTree parity)', () => {
    DiagnosticLog.warn('store', 'boom');
    const parsed = JSON.parse(DiagnosticLog.toJSON());
    expect(parsed).toHaveLength(1);
    expect(Object.keys(parsed[0])).toEqual(['t', 'lvl', 'tag', 'msg']);
    expect(parsed[0]).toMatchObject({ lvl: 'W', tag: 'store', msg: 'boom' });
  });

  it('round-trips through JSON.parse to the same shape as entries()', () => {
    DiagnosticLog.warn('a', '1');
    DiagnosticLog.error('b', '2');
    expect(JSON.parse(DiagnosticLog.toJSON())).toEqual(DiagnosticLog.entries());
  });

  it('empty buffer serializes to "[]"', () => {
    expect(DiagnosticLog.toJSON()).toBe('[]');
  });
});

describe('DiagnosticLog — clear', () => {
  it('empties the buffer', () => {
    DiagnosticLog.warn('a', '1');
    DiagnosticLog.warn('b', '2');
    DiagnosticLog.clear();
    expect(DiagnosticLog.entries()).toEqual([]);
    expect(DiagnosticLog.toJSON()).toBe('[]');
  });
});

describe('DiagnosticLog — burst integrity (single-threaded concurrency analog)', () => {
  it('a tight interleaved burst leaves the buffer exactly capped + FIFO-ordered', () => {
    // BoundedLogTree's threaded test asserts no corruption under concurrent
    // append+evict. JS has one thread, so the equivalent guarantee is that a
    // dense burst of mixed warn/error/timing calls (well past capacity)
    // ends exactly at CAPACITY with monotonic, contiguous newest entries.
    const total = DiagnosticLog.CAPACITY * 3; // 600 writes
    for (let i = 0; i < total; i++) {
      if (i % 3 === 0) DiagnosticLog.warn('burst', 'w' + i);
      else if (i % 3 === 1) DiagnosticLog.error('burst', 'e' + i);
      else DiagnosticLog.timing('burst', 'tm', i);
    }
    const e = DiagnosticLog.entries();
    expect(e).toHaveLength(DiagnosticLog.CAPACITY);
    // Every retained entry is well-formed (no torn writes) and the surviving
    // window is the LAST CAPACITY writes in order — timestamps non-decreasing.
    for (let i = 0; i < e.length; i++) {
      expect(['W', 'E', 'I']).toContain(e[i].lvl);
      expect(e[i].tag).toBe('burst');
      if (i > 0) expect(e[i].t).toBeGreaterThanOrEqual(e[i - 1].t);
    }
  });
});

/* Bundle d carries its own copy of this module (idb-chunks for thumb-store) beside bundle-b's. An entry d's copy
   logged went into a buffer Export JSON never reads. The ?copy= import is a second instance, as d's is. */
describe('DiagnosticLog — one buffer for every bundle copy', () => {
  it('an entry logged through the other copy is in this copy\'s export, and a clear empties both', async () => {
    // @ts-ignore — the query makes a second module instance
    const d = await import('./diagnostic-log.js?copy=d');
    expect(d.DiagnosticLog).not.toBe(DiagnosticLog);
    d.DiagnosticLog.warn('thumb', 'thumbnail chunk write failed');
    expect(DiagnosticLog.entries().map((e) => e.msg)).toEqual(['thumbnail chunk write failed']);
    expect(JSON.parse(DiagnosticLog.toJSON())).toHaveLength(1);
    DiagnosticLog.clear();
    expect(d.DiagnosticLog.entries()).toEqual([]);
  });

  it('a module reset still starts a fresh buffer, seeded from the ring (vitest.setup.js drops the shared state)', async () => {
    DiagnosticLog.warn('render', 'this page only');
    localStorage.setItem(PERSIST_KEY, JSON.stringify([{ t: 1, lvl: 'W', tag: 'store', msg: 'an earlier session' }]));
    // The reset drops window.__votShared, so this file's own DiagnosticLog would be left writing a buffer no later
    // copy reads; the shared state goes back as it was once this test is done.
    const shared = /** @type {any} */ (window).__votShared;
    try {
      vi.resetModules();
      const fresh = await import('./diagnostic-log.js');
      expect(fresh.DiagnosticLog.entries().map((e) => e.msg)).toEqual(['an earlier session']);
    } finally {
      localStorage.removeItem(PERSIST_KEY);
      /** @type {any} */ (window).__votShared = shared;
    }
  });
});
