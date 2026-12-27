// @vitest-environment jsdom
/* lw-data-16: merge-undo.js's records, one per restore id: who may continue one, and what may drop one. */
import 'fake-indexeddb/auto';
import { describe, it, expect, afterEach } from 'vitest';
import { beginRestoreUndo, endRestoreUndo, confirmRestoreUndo, dropRestoreUndo, settleDeadTries, readUndoRecords, topUndo, saveMergeUndo, dropMergeUndo, dropOldUndo, applyMergeUndo, MERGE_UNDO_KEEP_MS } from './merge-undo.js';
import { mergeForRestore } from './data-safety.js';

const T = Date.now() - 60000;
let LIB = /** @type {Record<string, any>} */ ({});
const env = { idb: { get: async (/** @type {string} */ s) => LIB[s] }, mediaStore: { allIds: async () => ['m1'] } };
afterEach(async () => { await dropMergeUndo(); LIB = {}; localStorage.clear(); });

describe('lw-data-16 records', () => {
  it('a retry of the same file after a try that did not finish continues it: same id, same before-state and clock, parts it lacked added as they are now', async () => {
    LIB = { a: 'orig-a' };
    const first = await beginRestoreUndo(['a'], env, T + 1000, { kind: 'merge', file: 'F' });
    await endRestoreUndo(first.id, 'failed');
    LIB = { a: 'half-a', b: 'now-b' };
    localStorage.setItem('vot-state', 'S');
    const again = await beginRestoreUndo(['a', 'b'], env, T + 2000, { kind: 'replace', file: 'F', lsKeys: ['vot-state'] });
    expect(again.id).toBe(first.id);
    expect(again.at).toBe(T + 1000);
    expect(again.tries).toBe(2);
    expect(again.pre).toEqual({ a: 'orig-a', b: 'now-b' });
    expect(again.ls).toEqual({ 'vot-state': 'S' });
    expect((await readUndoRecords()).length).toBe(1);
  });

  it('what was written between the two tries joins the copy, by the kind of restore it was; the rest of the half state does not', async () => {
    const at = (id, body, updated) => ({ [id]: { groupId: id, body, created: 1, updated } });
    LIB = { 'vot-notes': at('mine', 'my note', 5), 'vot-state': 'orig' };
    const first = await beginRestoreUndo(['vot-notes', 'vot-state'], env, T + 1000, { kind: 'merge', file: 'F', took: [] });
    await endRestoreUndo(first.id, 'failed');
    LIB = { 'vot-notes': { ...at('mine', 'my', T + 1500), ...at('theirs', 'from the file', 7), ...at('new', 'since', T + 1600) }, 'vot-state': 'half' };
    const joined = { ...at('mine', 'my', T + 1500), ...at('new', 'since', T + 1600) };
    const again = await beginRestoreUndo(['vot-state'], { ...env, join: mergeForRestore }, T + 2000, { kind: 'merge', file: 'F', took: [] });
    expect(again.pre).toEqual({ 'vot-notes': joined, 'vot-state': 'orig' });
    expect((await readUndoRecords())[0].pre).toEqual({ 'vot-notes': joined, 'vot-state': 'orig' });
  });

  it('where the backup\'s newer copy stood in the place of his own note, or the copy does not say (an older build made it), the words of both stay', async () => {
    const at = (body, updated) => ({ mine: { groupId: 'mine', body, created: 1, updated } });
    for (const took of [['mine'], undefined]) {
      LIB = { 'vot-notes': at('his own words', 5) };
      const first = await beginRestoreUndo(['vot-notes'], env, T + 1000, { kind: 'merge', file: 'F', took });
      expect((await readUndoRecords())[0].took).toEqual(took);
      await endRestoreUndo(first.id, 'failed');
      LIB = { 'vot-notes': at('from the file, and more', T + 1500) };
      const again = await beginRestoreUndo(['vot-notes'], { ...env, join: mergeForRestore }, T + 2000, { kind: 'merge', file: 'F', took: [] });
      expect(again.took).toEqual(took);
      for (const words of ['his own words', 'from the file, and more']) expect(again.pre['vot-notes'].mine.body).toContain(words);
      await dropMergeUndo();
    }
  });

  it('a try that died (still running) is continued the same way; one that landed, or another file, starts its own record on top', async () => {
    LIB = { a: 'orig' };
    const dead = await beginRestoreUndo(['a'], env, T + 1000, { file: 'F' });
    LIB = { a: 'half' };
    expect((await beginRestoreUndo(['a'], env, T + 2000, { file: 'F' })).id).toBe(dead.id);
    const other = await beginRestoreUndo(['a'], env, T + 3000, { file: 'G' });
    expect(other.id).not.toBe(dead.id);
    expect(other.pre).toEqual({ a: 'half' });
    await endRestoreUndo(other.id, 'landed');
    const after = await beginRestoreUndo(['a'], env, T + 4000, { file: 'G' });
    expect(after.id).not.toBe(other.id);
    expect(topUndo(await readUndoRecords()).id).toBe(after.id);
    expect((await readUndoRecords()).map((r) => r.id)).toEqual([dead.id, other.id, after.id]);
  });

  it('no file date, no continuing: a fresh copy', async () => {
    const a = await beginRestoreUndo([], env, T + 1000, {});
    await endRestoreUndo(a.id, 'failed');
    expect((await beginRestoreUndo([], env, T + 2000, {})).id).not.toBe(a.id);
  });

  it('a landed restore closed drops its record and every older one, never a newer one; a failed one is not dropped by it', async () => {
    const old = await beginRestoreUndo([], env, T + 1000, { file: 'A' });
    await endRestoreUndo(old.id, 'failed');
    const mid = await beginRestoreUndo([], env, T + 2000, { file: 'B' });
    await endRestoreUndo(mid.id, 'landed');
    const running = await beginRestoreUndo([], env, T + 3000, { file: 'C' });
    await confirmRestoreUndo(old.id);   // not landed: nothing goes
    expect((await readUndoRecords()).length).toBe(3);
    await confirmRestoreUndo(mid.id);
    expect((await readUndoRecords()).map((r) => r.id)).toEqual([running.id]);
  });

  it('a finished Undo drops only its own record', async () => {
    const a = await beginRestoreUndo([], env, T + 1000, { file: 'A' });
    const b = await beginRestoreUndo([], env, T + 2000, { file: 'B' });
    await dropRestoreUndo(b.id);
    expect((await readUndoRecords()).map((r) => r.id)).toEqual([a.id]);
  });

  it('refuter r1: an old build\'s copy (key pre) of a try that did not finish is settled as unfinished; a retry continues it, after Keep too', async () => {
    LIB = { a: 'ORIG' };
    const db = await new Promise((res, rej) => { const q = indexedDB.open('vot-merge-undo', 1); q.onupgradeneeded = () => q.result.createObjectStore('v'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    await new Promise((res) => { const tx = /** @type {any} */ (db).transaction('v', 'readwrite'); tx.objectStore('v').put({ token: 'old', at: Date.now(), names: ['a'], pre: { a: 'ORIG' }, mediaBefore: [], votes: null, kind: 'replace' }, 'pre'); tx.oncomplete = res; });
    /** @type {any} */ (db).close();
    localStorage.setItem('vot-merge-result', JSON.stringify({ kind: 'replace', token: 'old', at: Date.now(), failed: true }));
    await settleDeadTries();                 // the first boot on the new build
    localStorage.removeItem('vot-merge-result');   // 'Keep as it is'
    LIB = { a: 'HALF' };
    const retry = await beginRestoreUndo(['a'], env, Date.now(), { kind: 'replace', file: '2026-12-01T00:00:00.000Z' });
    expect(retry.id).toBe('old');
    expect(retry.pre).toEqual({ a: 'ORIG' });
    expect((await readUndoRecords()).length).toBe(1);
  });

  it('settling marks running records failed; too old ones go on read; a pre-lw-data-16 copy reads as landed under its token', async () => {
    const now = Date.now();
    const a = await beginRestoreUndo([], env, now, { file: 'A' });
    expect((await settleDeadTries()).map((r) => r.id)).toEqual([a.id]);
    expect((await readUndoRecords())[0].status).toBe('failed');
    await beginRestoreUndo([], env, now - MERGE_UNDO_KEEP_MS - 1, { file: 'Z' });
    expect((await readUndoRecords()).map((r) => r.id)).toEqual([a.id]);
    await dropMergeUndo();
    await saveMergeUndo({ token: 'legacy', at: now, names: [], pre: {}, mediaBefore: [], votes: null });
    expect(topUndo(await readUndoRecords())).toMatchObject({ id: 'legacy', status: 'landed', tries: 1 });
  });

  it('lw-data-17: the boot drop never opens (so never creates) the undo database on a phone that has none', async () => {
    const real = globalThis.indexedDB;
    let opened = 0;
    globalThis.indexedDB = /** @type {any} */ ({ databases: async () => [{ name: 'votreader' }], open: (/** @type {string} */ name, /** @type {number} */ v) => { opened++; return real.open(name, v); } });
    try { await dropOldUndo(); } finally { globalThis.indexedDB = real; }
    expect(opened).toBe(0);
  });

  it('Undo on a phone the restore has filled: no write is let in until the photos it added are gone', async () => {
    const media = new Set(['m1', 'added-1', 'added-2']);
    const lib = /** @type {Record<string, any>} */ ({ a: 'restored', b: 'restored' });
    const full = () => { if (media.size > 1) throw new DOMException('full', 'QuotaExceededError'); };
    const phone = {
      idb: { get: async () => undefined, put: async (/** @type {string} */ s, /** @type {string} */ _k, /** @type {any} */ v) => { full(); lib[s] = v; }, delete: async (/** @type {string} */ s) => { delete lib[s]; } },
      mediaStore: { list: async () => [...media].map((id) => ({ id })), delete: async (/** @type {string} */ id) => { media.delete(id); } },
    };
    await applyMergeUndo({ token: 't', at: T, names: ['a', 'b'], pre: { a: 'orig-a', b: null }, mediaBefore: ['m1'], votes: null, kind: 'replace' }, phone);
    expect(lib.a).toBe('orig-a');
    expect('b' in lib).toBe(false);
    expect([...media]).toEqual(['m1']);
  });

  it('Undo cut short while the added photos go: the library is back already, so no entry stands there without its photo', async () => {
    const lib = /** @type {Record<string, any>} */ ({ a: 'restored', b: 'restored' });
    let reached = () => {}; const dying = new Promise((r) => { reached = () => r(undefined); });
    const phone = {
      idb: { get: async () => undefined, put: async (/** @type {string} */ s, /** @type {string} */ _k, /** @type {any} */ v) => { lib[s] = v; }, delete: async (/** @type {string} */ s) => { delete lib[s]; } },
      mediaStore: { list: async () => ['m1', 'added-1', 'added-2'].map((id) => ({ id })), delete: () => { reached(); return new Promise(() => {}); } },   // the phone dies at the first one
    };
    void applyMergeUndo({ token: 't', at: T, names: ['a', 'b'], pre: { a: 'orig-a', b: null }, mediaBefore: ['m1'], votes: null, kind: 'replace' }, phone);
    await dying;
    expect(lib).toEqual({ a: 'orig-a' });
  });

  it('Undo on a full phone waits for the room the photos leave: Chrome gives it back some seconds after they are gone', async () => {
    const media = new Set(['m1', 'added-1']);
    const lib = /** @type {Record<string, any>} */ ({ a: 'restored' });
    let refusals = 0;
    const phone = {
      idb: { get: async () => undefined, put: async (/** @type {string} */ s, /** @type {string} */ _k, /** @type {any} */ v) => { if (media.size > 1 || refusals < 3) { refusals++; throw new DOMException('full', 'QuotaExceededError'); } lib[s] = v; }, delete: async () => {} },
      mediaStore: { list: async () => [...media].map((id) => ({ id })), delete: async (/** @type {string} */ id) => { media.delete(id); } },
    };
    await applyMergeUndo({ token: 't', at: T, names: ['a'], pre: { a: 'orig-a' }, mediaBefore: ['m1'], votes: null, kind: 'merge' }, phone);
    expect(lib.a).toBe('orig-a');
    expect([...media]).toEqual(['m1']);
  });

  it('what was made since is no restore\'s: a voice note recorded in another tab stays', async () => {
    const media = new Map([['m1', T - 9], ['added-1', T - 5000], ['recorded', T + 1]]);
    const phone = { idb: { get: async () => undefined, put: async () => {}, delete: async () => {} }, mediaStore: { list: async () => [...media].map(([id, created]) => ({ id, created })), delete: async (/** @type {string} */ id) => { media.delete(id); } } };
    await applyMergeUndo({ token: 't', at: T, names: [], pre: {}, mediaBefore: ['m1'], votes: null, kind: 'merge' }, phone);
    expect([...media.keys()]).toEqual(['m1', 'recorded']);
  });

  it('an Undo refused for another reason than room takes no photo away', async () => {
    const media = new Set(['m1', 'added-1']);
    const phone = { idb: { get: async () => undefined, put: async () => { throw new DOMException('closed', 'InvalidStateError'); }, delete: async () => {} }, mediaStore: { list: async () => [...media].map((id) => ({ id })), delete: async (/** @type {string} */ id) => { media.delete(id); } } };
    await expect(applyMergeUndo({ token: 't', at: T, names: ['a'], pre: { a: 'orig-a' }, mediaBefore: ['m1'], votes: null, kind: 'merge' }, phone)).rejects.toThrow('closed');
    expect([...media]).toEqual(['m1', 'added-1']);
  });

  it('a refused Undo with no added photo to give room for says so at once', async () => {
    const t0 = Date.now();
    const phone = { idb: { get: async () => undefined, put: async () => { throw new DOMException('full', 'QuotaExceededError'); }, delete: async () => {} }, mediaStore: { list: async () => [{ id: 'm1' }], delete: async () => {} } };
    await expect(applyMergeUndo({ token: 't', at: T, names: ['a'], pre: { a: 'orig-a' }, mediaBefore: ['m1'], votes: null, kind: 'merge' }, phone)).rejects.toThrow('full');
    expect(Date.now() - t0).toBeLessThan(400);
  });
});
