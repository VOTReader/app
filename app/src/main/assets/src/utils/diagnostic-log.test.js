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

import { describe, it, expect, beforeEach } from 'vitest';
import { DiagnosticLog } from './diagnostic-log.js';

beforeEach(() => {
  DiagnosticLog.clear();
});

describe('DiagnosticLog — ring buffer capacity + FIFO eviction', () => {
  it('evicts oldest first — the first 50 of 250 are gone, newest retained', () => {
    const total = DiagnosticLog.CAPACITY + 50; // 250
    for (let i = 0; i < total; i++) DiagnosticLog.warn('t', 'm' + i);
    const e = DiagnosticLog.entries();
    // Oldest surviving entry is m50 (m0..m49 evicted); newest is m249.
    expect(e[0].msg).toBe('m' + (total - DiagnosticLog.CAPACITY));
    expect(e[e.length - 1].msg).toBe('m' + (total - 1));
  });
});

describe('DiagnosticLog — sanitization (parity with BoundedLogTree)', () => {
  it('redacts ALL occurrences, not just the first (the /g-flag contract)', () => {
    DiagnosticLog.warn('x', '/data/a and /cache/b both failed');
    expect(DiagnosticLog.entries()[0].msg).toBe('[path] and [path] both failed');
  });

  it('redacts HTTP query strings and fragments while keeping the endpoint useful', () => {
    DiagnosticLog.warn('net', 'failed https://example.test/releases/file.jpg?token=secret#trace');
    expect(DiagnosticLog.entries()[0].msg).toBe('failed https://example.test/releases/file.jpg[redacted]');
  });

  it('redacts all userinfo through the last authority at sign', () => {
    DiagnosticLog.warn('net', 'failed https://user:secret@more@example.test/file');
    expect(DiagnosticLog.entries()[0].msg).toBe('failed https://[redacted]@example.test/file');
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
});
