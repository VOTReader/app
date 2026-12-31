// @ts-nocheck
/* The journal's photos and voice notes in the place that Chrome's clearing of a nearly full phone leaves alone (2026-12-27): new ones go
   there, what is asked for is found there or in the site's own database, and what a browser without it does stays as it was. */
import { browser, rec, bytesOf } from './kept-place.fixture.js';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

const ids = (o) => Object.keys(o).sort();
/** An older build's page puts these into the site's own database. */
async function before(b, ...recs) {
  const p = await b.page({ older: true });
  for (const r of recs) await p.store.put(r);
  p.kill();
}

describe('the kept place', () => {
  let b;
  beforeEach(() => { b = browser(); });
  afterEach(() => b.end());

  it('a new photo goes there at once, and is there after a clearing', async () => {
    const p = await b.page();
    await p.store.put(rec('a', 9));
    expect(ids(await b.disk('kept'))).toEqual(['a']);
    expect(ids(await b.disk('old'))).toEqual([]);
    b.clear();
    expect(await bytesOf(await p.store.get('a'))).toEqual(await bytesOf(rec('a', 9)));      // in the page that was open
    const q = await b.page();
    expect(await bytesOf(await q.store.get('a'))).toEqual(await bytesOf(rec('a', 9)));      // and in the next
    expect(await q.store.allIds()).toEqual(['a']);
  });

  it('the way in is held as long as the connection: Chrome answers nothing more on a bucket whose object was collected', async () => {
    const p = await b.page(), node = globalThis.process.getBuiltinModule;
    await p.store.put(rec('a', 9));
    node('v8').setFlagsFromString('--expose-gc');
    const collect = node('vm').runInNewContext('gc');
    const mark = new WeakRef({});
    for (let i = 0; i < 20 && mark.deref(); i++) { await new Promise((ok) => { setTimeout(ok, 5); }); collect(); }
    expect(mark.deref()).toBeUndefined();                       // it did collect
    expect(p.ways.at(-1).deref()).toBeDefined();
  });

  it('what already stood in the old database is found there: read, listed, linked, swept, deleted', async () => {
    await before(b, rec('a', 9), rec('t', 5, { type: 'audio', unlinked: true, sourceName: 'n1' }), rec('o', 4));
    const { store } = await b.page();
    await store.put(rec('b', 7, { sourceName: 'n2' }));
    expect((await store.get('a')).size).toBe(9);
    expect((await store.allIds()).sort()).toEqual(['a', 'b', 'o', 't']);
    expect((await store.list()).map((r) => r.id).sort()).toEqual(['a', 'b', 'o', 't']);
    expect((await store.list()).some((r) => 'blob' in r)).toBe(false);
    expect((await store.sourceNames()).sort()).toEqual(['n1', 'n2']);
    expect((await store.unclaimed([])).map((r) => r.id)).toEqual(['t']);
    await store.markLinked('t');
    expect(await store.unclaimed([])).toEqual([]);
    expect((await b.disk('old')).t.unlinked).toBeUndefined();
    let kept;
    expect(await store.pruneOrphans(['a', 'b', 't'], 100, undefined, (ids, k) => { kept = k; return ids; })).toBe(1);
    expect(kept).toEqual(['b']);                                 // the sweep's list knows which ids an older build could not see
    await store.delete('a');
    expect(ids(await b.disk('old'))).toEqual(['t']);
    expect(ids(await b.disk('kept'))).toEqual(['b']);
  });

  it('the same id in both is one item: the kept copy, marked if either is; a delete takes both', async () => {
    await before(b, rec('a', 9, { unlinked: true, type: 'audio' }), rec('b', 9, { type: 'audio' }));
    const { store } = await b.page();
    await store.put(rec('a', 12, { type: 'audio' }));
    await store.put(rec('b', 12, { type: 'audio', unlinked: true }));
    expect((await store.get('a')).size).toBe(12);
    expect((await store.list()).map((r) => [r.id, r.size]).sort()).toEqual([['a', 12], ['b', 12]]);
    expect(await store.allIds()).toHaveLength(2);
    expect((await store.unclaimed([])).map((r) => r.id).sort()).toEqual(['a', 'b']);      // no entry names them: kept and offered, never swept
    expect((await store.unclaimed(['a'])).map((r) => r.id)).toEqual(['b']);
    await store.markLinked('b');
    expect((await store.unclaimed([])).map((r) => r.id)).toEqual(['a']);
    await store.delete('a'); await store.delete('b');
    expect(await store.allIds()).toEqual([]);
    expect(await store.get('a')).toBeNull();
  });

  it('a place that cannot be read is an error, never "there is none", and no list is given in part', async () => {
    await before(b, rec('a', 9));
    const first = await b.page();
    await first.store.put(rec('b', 7));
    b.refuse = new Error('Internal error.');
    const { store } = await b.page();
    expect((await store.get('a')).size).toBe(9);                 // it stands in the one that can be read
    await expect(store.get('b')).rejects.toThrow('Internal');
    for (const ask of ['allIds', 'list', 'sourceNames']) await expect(store[ask]()).rejects.toThrow('Internal');
    await expect(store.pruneOrphans([], 100)).rejects.toThrow('Internal');
    await expect(store.delete('a')).rejects.toThrow('Internal');
    b.refuse = null;
    expect((await store.get('b')).size).toBe(7);                 // asked again, not remembered
  });

  it('a kept place that cannot be had takes no photo away: it goes where they went before; a full disk is said', async () => {
    const { store } = await b.page();
    await store.put(rec('a', 9));
    b.refuse = new Error('Internal error.');
    const q = await b.page();
    await q.store.put(rec('b', 7));
    expect(ids(await b.disk('old'))).toEqual(['b']);
    const r = await b.page();
    await r.store.get('b').catch(() => {});
    b.refuse = null;
    await r.store.allIds();                                      // it knows the place now
    b.refuse = new Error('Internal error.');
    r.cut('kept');                                               // and loses it
    await r.store.put(rec('d', 7));
    expect(ids(await b.disk('old'))).toEqual(['b', 'd']);
    b.refuse = null;
    b.room = 20;
    await expect(store.put(rec('c', 21))).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect((await store.allIds()).sort()).toEqual(['a', 'b', 'd']);
  });

  it('a take that finds no room at its next writing down keeps what it has, and says so; never the longer one behind the shorter', async () => {
    const { store } = await b.page();
    await store.put(rec('t', 9, { type: 'audio', unlinked: true }));
    b.full = { kept: 'DataError' };                              // no byte left on the phone: not a word about a quota
    await expect(store.put(rec('t', 20, { type: 'audio', unlinked: true }))).rejects.toMatchObject({ name: 'DataError' });
    expect(ids(await b.disk('old'))).toEqual([]);
    b.full = { kept: 'UnknownError' };                           // the kept place alone refuses
    await store.put(rec('t', 20, { type: 'audio', unlinked: true }));
    expect((await store.get('t')).size).toBe(20);
    b.full = {};
    b.clear();                                                   // what stands there is as safe as it was before
    expect((await store.get('t')).size).toBe(9);                 // and the beginning of it safer
  });

  it('no yes from the browser: everything as before, in the site’s own database; a yes that comes later is taken', async () => {
    b.granted = false;
    const { store, move } = await b.page();
    await store.put(rec('a', 9));
    await move(0);
    expect(ids(await b.disk('old'))).toEqual(['a']);
    expect(ids(await b.disk('kept'))).toEqual([]);
    expect(await store.allKept()).toBeFalsy();
    b.granted = true;
    await store.put(rec('b', 9));
    expect(ids(await b.disk('kept'))).toEqual(['b']);
    expect((await store.allIds()).sort()).toEqual(['a', 'b']);
  });

  it('a browser with no such place is asked nothing and has one database', async () => {
    b.end(); b = browser({ marked: null });
    delete navigator.storageBuckets;
    const p = await b.page({ older: true });
    await p.store.put(rec('a', 9));
    await p.move(0);
    expect(await p.store.allIds()).toEqual(['a']);
    expect(await p.store.get('none')).toBeNull();
    expect(await p.store.allKept()).toBeNull();
    expect(ids(await b.disk('old'))).toEqual(['a']);
    expect((await b.kept.databases())).toEqual([]);
  });

  /* 12-27 (A16): an entry newer than the newest copy went with Chrome's clearing; its voice note stood there for good and was offered nowhere. */
  it('a recording whose entry was lost is offered again, wherever it stands; a photo, or one deleted meanwhile, is not', async () => {
    const note = (id, more) => rec(id, 9, { type: 'audio', ...more });
    await before(b, note('old'), rec('photo', 5));
    const { store } = await b.page();
    await store.put(note('kept'));
    await store.markLost(['old', 'kept', 'photo', 'gone']);
    expect((await store.unclaimed([])).map((r) => r.id).sort()).toEqual(['kept', 'old']);
    expect(await bytesOf(await store.get('old'))).toEqual(await bytesOf(note('old')));
    expect((await store.allIds()).sort()).toEqual(['kept', 'old', 'photo']);
    await store.markLinked('old');
    expect((await store.unclaimed([])).map((r) => r.id)).toEqual(['kept']);
  });

  it('a delete that comes while the marker is being dropped stays a delete', async () => {
    await before(b, rec('a', 9, { unlinked: true }));
    const { store } = await b.page();
    await Promise.all([store.markLinked('a'), store.delete('a')]);
    expect(await store.allIds()).toEqual([]);
  });

  it('a delete and a mark taken off reach the kept place though the old one never answers: Chrome’s count of the space after a clearing', async () => {
    const p = await b.page({ late: true });
    await p.store.put(rec('a', 9));
    await p.store.put(rec('t', 9, { type: 'audio', unlinked: true, draftFor: 'e' }));
    const both = [p.store.delete('a'), p.store.markLinked('t')];
    await new Promise((r) => setTimeout(r, 30));
    const kept = await b.disk('kept');
    expect(ids(kept)).toEqual(['t']);
    expect(kept.t.unlinked).toBeUndefined();
    p.letIn();
    await Promise.all(both);
  });

  it('nor does it matter that the old one refuses: the delete says so, and the kept copy is gone', async () => {
    const p = await b.page();
    await p.store.put(rec('a', 9));
    await p.store.put(rec('t', 9, { type: 'audio', unlinked: true }));
    b.clear();
    await expect(p.store.markLinked('t')).rejects.toBeTruthy();  // it does not make an empty database again where one was lost
    await expect(p.store.delete('a')).rejects.toBeTruthy();
    expect(await (await b.page()).store.unclaimed([])).toEqual([]);
    expect(ids(await b.disk('kept'))).toEqual(['t']);
  });

  it('with no room for anything a delete still deletes', async () => {
    const p = await b.page();
    await p.store.put(rec('a', 9));
    for (const says of ['QuotaExceededError', 'DataError']) {
      b.full = {};
      await p.store.put(rec('a', 9));
      b.full = { kept: says };
      await p.store.delete('a');
      expect(ids(await b.disk('kept'))).toEqual([]);
    }
  });

  it('an import that replaces everything replaces both places, one that adds leaves both, and what was staged goes from both', async () => {
    await before(b, rec('a', 9), rec('x', 3));
    const { store } = await b.page();
    await store.put(rec('b', 7));
    await store.beginImportReplace();
    await store.stageImportRecord(rec('n', 5));
    expect(await store.commitImportMerge()).toEqual({ mode: 'merge', landed: 1 });
    expect((await store.allIds()).sort()).toEqual(['a', 'b', 'n', 'x']);
    await store.beginImportReplace();
    await store.stageImportRecord(rec('a', 11));
    await store.stageImportRecord(rec('m', 5));
    expect(await store.commitImportReplace(3)).toEqual({ mode: 'merge', landed: 2 });       // one is missing: nothing is taken away
    expect((await store.allIds()).sort()).toEqual(['a', 'b', 'm', 'n', 'x']);
    expect((await store.get('a')).blob.size).toBe(11);
    await store.beginImportReplace();
    await store.stageImportRecord(rec('z', 5));
    expect(await store.commitImportReplace(1)).toEqual({ mode: 'replace', landed: 1 });
    expect(await store.allIds()).toEqual(['z']);
    expect(ids(await b.disk('old'))).toEqual([]);
    await store.beginImportReplace();
    await store.stageImportRecord(rec('y', 5));
    await store.abortImportReplace();
    expect(await store.commitImportMerge()).toEqual({ mode: 'merge', landed: 0 });
  });

  it('a Replace the disk refuses leaves both places as they were', async () => {
    await before(b, rec('a', 9));
    const { store } = await b.page();
    await store.put(rec('b', 7));
    await store.beginImportReplace();
    await store.stageImportRecord(rec('z', 50));
    b.room = 20;
    await expect(store.commitImportReplace(1)).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect((await store.allIds()).sort()).toEqual(['a', 'b']);
  });

  /* Chromium throws a whole database away when a kill meets two open writes in it, and a power cut takes what is not on the disk itself. */
  /* 12-27 (A14): the power gone in the first two seconds after Save left a voice note that could not be read, in the site's own database as well. */
  it('every write takes all stores of its place, so no two tabs have one open each; in Chrome it is on the disk when it is said, in both places', async () => {
    await before(b, rec('a', 9), rec('x', 3));
    const p = await b.page(), { store } = p;
    await store.put(rec('b', 7, { unlinked: true }));
    await store.markLinked('b');
    await store.delete('x');
    await p.move(0);
    await store.beginImportReplace();
    await store.stageImportRecord(rec('z', 5));
    await store.commitImportReplace(1);
    await store.abortImportReplace();
    expect(p.writes.length).toBeGreaterThan(12);
    expect(p.writes.filter((w) => !w.all || !w.strict)).toEqual([]);
    expect(new Set(p.writes.map((w) => w.place)).size).toBe(2);
  });

  it('a browser with no such place, and the phone app, write as they did', async () => {
    for (const app of [0, 1]) {
      if (app) window.AndroidBridge = {}; else delete navigator.storageBuckets;
      const p = await b.page({ older: true });
      await p.store.put(rec('a', 9));
      navigator.storageBuckets = {}; delete window.AndroidBridge;
      expect(p.writes).toMatchObject([{ place: 'old', strict: false }]);
    }
  });

  it('all deleted in another tab: this page makes no empty database again, and says it cannot read', async () => {
    const { store } = await b.page();
    await store.put(rec('a', 9));
    b.wipe();
    await expect(store.allIds()).rejects.toBeTruthy();
    expect(await b.kept.databases()).toEqual([]);
  });

  it('one that is moved between the two questions is found', async () => {
    await before(b, rec('a', 9));
    const p = await b.page(), slow = await b.page({ late: true });
    const asked = slow.store.get('a');                           // not in the kept place yet
    await new Promise((r) => setTimeout(r, 20));
    await p.move(0);
    slow.letIn();
    expect((await asked).size).toBe(9);
  });
});
