// @ts-nocheck
/* The two updates in which the journal's photos and voice notes get their kept place (stores/kept-step.js, 2026-12-27). The first alone is
   the app as it was. After the second, taken back or not, a page of the first finds, lists, deletes, replaces and undoes all there is. */
import { browser, rec, bytesOf } from './kept-place.fixture.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { takeMergeUndo, applyMergeUndo } from '../utils/merge-undo.js';
import { NEW_ONES_KEPT, KEPT_AFTER_MS } from './kept-step.js';

const ids = (o) => Object.keys(o).sort();
const mark = () => localStorage.getItem('vot-media-kept');
/** `job` within so many ms, or 'nothing'. */
const soon = (job, ms = 1000) => Promise.race([job, new Promise((r) => { setTimeout(r, ms, 'nothing'); })]);
const said = (job) => job.then((v) => v, (e) => 'cannot say: ' + e.message);
const turn = () => new Promise((r) => { globalThis.setImmediate(r); });
const AILS = [['is well', {}], ['refuses', { refuse: new Error('Internal error.') }], ['never answers', { slow: 'never' }], ['is slow', { slow: 400 }]];

it('what ships now is the first of the two', () => { expect(NEW_ONES_KEPT).toBe(false); });

describe('the first update alone', () => {
  let b;
  const make = URL.createObjectURL;
  beforeEach(() => { b = browser({ marked: null }); URL.createObjectURL = (blob) => 'blob:' + blob.size; });
  afterEach(() => { b.end(); URL.createObjectURL = make; });

  /** A reader's day with his photos and voice notes, and all that was answered on it. */
  async function day(p) {
    const s = p.store, out = [];
    const say = async (what, job) => { out.push([what, await soon(said(job))]); };
    await s.put(rec('a', 9));
    await s.put(rec('t', 20, { type: 'audio', unlinked: true, draftFor: 'e', sourceName: 'n' }));
    await s.put(rec('t', 30, { type: 'audio', unlinked: true, draftFor: 'e', sourceName: 'n' }));
    await say('photo', s.get('a').then(bytesOf));
    await say('recording', s.get('t').then(bytesOf));
    await say('address', s.acquireUrl('a'));
    await say('listed', s.list());
    await say('offered', s.unclaimed([]));
    await say('names', s.sourceNames());
    await say('entry saved', s.markLinked('t'));
    await say('offered then', s.unclaimed([]));
    await say('nothing staged', s.abortImportReplace());
    await s.put(rec('o', 4));
    await say('sweep', s.pruneOrphans(['a', 't'], 100, async () => [], (gone, kept) => { out.push(['sweep asks', gone, kept]); return gone; }));
    await say('ids', s.allIds());
    await say('delete', s.delete('a'));
    await say('ids then', s.allIds());
    const copy = await takeMergeUndo([], { idb: { get: async () => undefined }, mediaStore: s }, 1790000000000);
    await say('import', s.beginImportReplace().then(() => s.stageImportRecord(rec('z', 5))).then(() => s.commitImportMerge()));
    await say('ids after it', s.allIds());
    navigator.storageBuckets = {};
    await say('undo', applyMergeUndo(copy, { idb: { put: async () => {}, delete: async () => {} }, mediaStore: s }));
    delete navigator.storageBuckets;
    await say('ids after that', s.allIds());
    await say('replace', s.beginImportReplace().then(() => s.stageImportRecord(rec('y', 6))).then(() => s.commitImportReplace(1)));
    await say('and the ids', s.allIds());
    await say('Settings', s.allKept());
    await p.move(0);
    return out;
  }

  it.each(AILS)('is the app as it was, and the kept place is not even asked: it %s', async (_how, ails) => {
    const as = await day(await b.page({ older: true }));
    b.end(); b = browser({ marked: null });
    Object.assign(b, ails);
    const now = await day(await b.page({ step: 1 }));
    expect(now).toEqual(as);
    expect(as.filter((x) => x[1] === 'nothing' || /^cannot say/.test(x[1]))).toEqual([]);
    expect(b.asked).toBe(0);
    expect(await b.kept.databases()).toEqual([]);                // not even an empty one is made there
    expect(mark()).toBeNull();
  });

  it('and some seconds after the start, when the kept place is asked, there is nothing in it and all stays as it was', async () => {
    const { store } = await b.page({ step: 1 });
    await store.put(rec('a', 9));
    await store.remind();
    expect(await b.kept.databases()).toEqual([]);
    await store.get('gone');                                     // this one makes an empty one there
    await store.remind();
    expect(mark()).toBeNull();
    for (const [, ails] of AILS.slice(1, 3)) {
      Object.assign(b, { refuse: null, slow: 0 }, ails);
      expect(await soon((await b.page({ step: 1 })).store.allIds())).toEqual(['a']);
    }
  });

  /* 12-27 (A15): "Try again" never worked, and the recording was gone with the sheet. */
  it('Chrome clears the phone while he records: the voice note is saved, and what this page can no longer read is not called missing', async () => {
    const note = (n) => rec('t', n, { type: 'audio', unlinked: true, draftFor: 'e' });
    const { store } = await b.page({ step: 1 });
    await store.put(rec('a', 9));
    await store.put(note(20));
    b.clear();
    expect(await said(store.allIds())).toMatch(/cannot say/);        // a reader that asks makes none
    expect(await b.old.databases()).toEqual([]);
    const asked = said(store.get('a'));                              // and one that asks in this very moment is in nobody's way
    await store.put(note(30));
    await asked;
    expect(await bytesOf(await store.get('t'))).toEqual(await bytesOf(note(30)));
    for (const job of [() => store.get('a'), () => store.objectUrl('a'), store.allIds, store.list, () => store.unclaimed([]), store.sourceNames])
      expect(await said(job()), String(job)).toMatch(/cannot say/);
    await store.markLinked('t');
    const next = (await b.page({ step: 1 })).store;                  // the app is opened again
    expect((await next.list()).map((r) => [r.id, r.size, !!r.unlinked])).toEqual([['t', 30, false]]);
    expect(await next.get('a')).toBeNull();
    await store.delete('t');
    expect(ids(await b.disk('old'))).toEqual([]);
  });

  it('a photo that is gone is said to be, once the kept place has said so too; one that cannot say is no proof', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      for (const [how, ails] of AILS) {
        Object.assign(b, { refuse: null, slow: 0 }, ails);
        const got = said((await b.page({ step: 1 })).store.get('gone'));
        for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(250); await turn(); }
        if (ails.refuse || ails.slow === 'never') expect(await got, how).toMatch(/cannot say/); else expect(await got, how).toBeNull();
      }
    } finally { vi.useRealTimers(); }
  });
});

describe('the second update begins', () => {
  let b;
  beforeEach(() => { b = browser({ marked: null }); });
  afterEach(() => { b.end(); vi.restoreAllMocks(); });

  it('with the mark alone, for Chrome writes it to the disk late; an hour later new ones go there, and the mover runs', async () => {
    const p = await b.page();
    await p.store.put(rec('a', 9));
    await p.move(0);
    expect(ids(await b.disk('old'))).toEqual(['a']);
    const at = Number(mark());
    expect(at).toBeGreaterThan(1.7e12);
    vi.spyOn(Date, 'now').mockReturnValue(at + KEPT_AFTER_MS + 1);
    await p.store.put(rec('b', 9));
    expect(ids(await b.disk('kept'))).toEqual(['b']);
    await p.move(0);
    expect(ids(await b.disk('kept'))).toEqual(['a', 'b']);
    expect(Number(mark())).toBe(at);
  });

  it('the mark lost once new ones went there (a full disk takes all of localStorage): the next one goes there too, and no second hour begins', async () => {
    localStorage.setItem('vot-media-kept', String(Date.now() - KEPT_AFTER_MS - 1000));
    const p = await b.page();
    await p.store.put(rec('a', 9));
    localStorage.removeItem('vot-media-kept');
    await p.store.put(rec('b', 8));
    expect(ids(await b.disk('kept'))).toEqual(['a', 'b']);
  });

  it('not without the browser’s yes, and never where the mark cannot be written', async () => {
    b.granted = false;
    await (await b.page()).store.put(rec('a', 9));
    expect(mark()).toBeNull();
    b.granted = true;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    const p = await b.page();
    await p.store.put(rec('b', 9));
    expect(ids(await b.disk('old'))).toEqual(['a', 'b']);
    expect((await p.store.allIds()).sort()).toEqual(['a', 'b']);
  });

  it('a kept place that does not answer holds up one new photo, not each of them', async () => {
    localStorage.setItem('vot-media-kept', '1');
    b.slow = 'never';
    const p = await b.page();
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      let landed = 0;
      for (const id of ['a', 'b', 'c']) void p.store.put(rec(id, 9)).then(() => { landed++; });
      await vi.advanceTimersByTimeAsync(8000);
      for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(0); await turn(); }
      expect(landed).toBe(3);
      void p.store.put(rec('d', 9)).then(() => { landed++; });
      for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(0); await turn(); }
      expect(landed).toBe(4);
    } finally { vi.useRealTimers(); }
    expect(ids(await b.disk('old'))).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('the second update taken back, or a tab of the first beside it', () => {
  let b;
  /** a, t and u in the kept place; o and v in the old one; of w, the beginning in the old and the whole in the kept one. */
  async function was(own) {
    const two = await own.page();
    await two.store.put(rec('a', 9));
    await two.store.put(rec('t', 20, { type: 'audio' }));
    await two.store.put(rec('u', 7, { type: 'audio', unlinked: true }));
    const one = await own.page({ step: 1 });
    await one.store.put(rec('o', 5));
    await one.store.put(rec('v', 6, { type: 'audio' }));
    await one.store.put(rec('w', 6, { type: 'audio' }));
    await two.store.put(rec('w', 16, { type: 'audio' }));
    two.kill(); one.kill();
    expect(ids(await own.disk('old'))).toEqual(['o', 'v', 'w']);
    expect(ids(await own.disk('kept'))).toEqual(['a', 't', 'u', 'w']);
  }
  beforeEach(async () => { b = browser(); await was(b); });
  afterEach(() => b.end());

  it('reads, lists and takes the mark off in both places, and writes new ones where it always did', async () => {
    const { store } = await b.page({ step: 1 });
    for (const [id, n] of [['a', 9], ['t', 20], ['u', 7], ['o', 5], ['v', 6], ['w', 16]]) expect(await bytesOf(await store.get(id)), id).toEqual(await bytesOf(rec(id, n)));
    expect((await store.allIds()).sort()).toEqual(['a', 'o', 't', 'u', 'v', 'w']);
    expect((await store.list()).map((r) => r.id).sort()).toEqual(['a', 'o', 't', 'u', 'v', 'w']);
    expect((await store.unclaimed([])).map((r) => r.id)).toEqual(['u']);
    await store.markLinked('u');
    expect(await store.unclaimed([])).toEqual([]);
    await store.put(rec('n', 8));
    expect(ids(await b.disk('old'))).toEqual(['n', 'o', 'v', 'w']);
    expect(await store.allKept()).toBeNull();                    // Settings promises nothing for the photos
  });

  it('a delete and the weekly sweep take from both', async () => {
    const { store } = await b.page({ step: 1 });
    for (const id of ['a', 'o', 'w']) await store.delete(id);
    expect((await store.allIds()).sort()).toEqual(['t', 'u', 'v']);
    let kept;
    expect(await store.pruneOrphans(['v'], 100, async () => [], (gone, k) => { kept = k.sort(); return gone; })).toBe(1);
    expect(kept).toEqual(['t', 'u']);
    expect((await store.allIds()).sort()).toEqual(['u', 'v']);   // u is in no entry yet: offered, not swept
    expect(ids(await b.disk('kept'))).toEqual(['u']);
  });

  it('a Replace replaces both places, a Merge leaves both, and Undo takes away what the import brought and no more', async () => {
    const { store } = await b.page({ step: 1 });
    const copy = await takeMergeUndo([], { idb: { get: async () => undefined }, mediaStore: store }, 1790000000000);
    await store.beginImportReplace();
    await store.stageImportRecord(rec('z', 5));
    expect(await store.commitImportMerge()).toEqual({ mode: 'merge', landed: 1 });
    expect((await store.allIds()).sort()).toEqual(['a', 'o', 't', 'u', 'v', 'w', 'z']);
    navigator.storageBuckets = {};
    await applyMergeUndo(copy, { idb: { put: async () => {}, delete: async () => {} }, mediaStore: store });
    delete navigator.storageBuckets;
    expect((await store.allIds()).sort()).toEqual(['a', 'o', 't', 'u', 'v', 'w']);
    await store.beginImportReplace();
    await store.stageImportRecord(rec('z', 5));
    await store.stageImportRecord(rec('a', 9));
    expect(await store.commitImportReplace(2)).toEqual({ mode: 'replace', landed: 2 });
    expect((await store.allIds()).sort()).toEqual(['a', 'z']);
    expect(ids(await b.disk('kept'))).toEqual([]);
    expect(await bytesOf(await store.get('a'))).toEqual(await bytesOf(rec('a', 9)));
  });

  it.each(AILS.slice(1))('the kept place %s: what stands in the old one is shown all the same, and nothing is said to be missing', async (how, ails) => {
    Object.assign(b, ails);
    const { store } = await b.page({ step: 1 });
    expect(await bytesOf(await soon(store.get('o'), 100))).toEqual(await bytesOf(rec('o', 5)));       // a photo at once
    expect(await bytesOf(await soon(store.get('v'), 2000))).toEqual(await bytesOf(rec('v', 6)));      // a recording after a moment at most
    const there = await soon(said(store.get('a')), 9000);
    if (how === 'is slow') expect(await bytesOf(there)).toEqual(await bytesOf(rec('a', 9)));
    else expect(there).toMatch(/cannot say/);
    if (how !== 'is slow') expect(await soon(said(store.allIds()), 9000)).toMatch(/cannot say/);       // no list in part: Undo and the sweep delete by it
    await store.put(rec('n', 8));
    expect(ids(await b.disk('old'))).toEqual(['n', 'o', 'v', 'w']);
  }, 30000);

  it('the old place gone or without an answer keeps nothing from being shown either', async () => {
    const p = await b.page({ step: 1, late: true });
    expect(await bytesOf(await soon(p.store.get('a')))).toEqual(await bytesOf(rec('a', 9)));
    expect(await bytesOf(await soon(p.store.get('t'), 2000))).toEqual(await bytesOf(rec('t', 20)));
    p.letIn();
  });

  it('the mark lost all the same: a photo asked for is found in the kept place, and the mark is back', async () => {
    localStorage.removeItem('vot-media-kept');
    const { store } = await b.page({ step: 1 });
    expect(await bytesOf(await store.get('a'))).toEqual(await bytesOf(rec('a', 9)));
    expect((await store.allIds()).sort()).toEqual(['a', 'o', 't', 'u', 'v', 'w']);
  });

  /* 12-27 (A12): on a really full disk Chromium throws the localStorage of all sites away, the mark with it. */
  it('the mark lost: what stands in the kept place says so itself, some seconds after the start', async () => {
    localStorage.removeItem('vot-media-kept');
    const { store } = await b.page({ step: 1 });
    expect((await store.allIds()).sort()).toEqual(['o', 'v', 'w']);
    await store.remind();
    expect((await store.allIds()).sort()).toEqual(['a', 'o', 't', 'u', 'v', 'w']);
    await store.delete('a');
    expect(ids(await b.disk('kept'))).not.toContain('a');
    expect(Date.now() - mark()).toBeGreaterThan(KEPT_AFTER_MS);
  });

  it('the mark lost and the kept place without an answer: a photo is not called missing', async () => {
    localStorage.removeItem('vot-media-kept');
    b.refuse = new Error('Internal error.');
    const { store } = await b.page({ step: 1 });
    expect(await said(store.get('a'))).toMatch(/cannot say/);
    await store.remind();                                           // it cannot say either, and says so to nobody
    expect(mark()).toBe(null);
    delete navigator.storageBuckets;
    expect(await store.get('a'), 'a browser that has no such place').toBe(null);
  });

  it('localStorage takes nothing any more: what is found in the kept place is shown', async () => {
    localStorage.removeItem('vot-media-kept');
    const { store } = await b.page({ step: 1 });
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try {
      expect(await bytesOf(await store.get('a'))).toEqual(await bytesOf(rec('a', 9)));
      expect((await store.allIds()).sort()).toEqual(['a', 'o', 't', 'u', 'v', 'w']);
    } finally { full.mockRestore(); }
  });

  it('beside a tab of the second whose mover runs, at each of its moments: deleted stays deleted, replaced stays replaced, new ones stay', async () => {
    const acts = {
      delete: [(q) => q.store.delete('o'), ['t', 'u', 'v', 'w', 'a']],
      replace: [(q) => navigator.locks.request('votreader-backup-import', async () => { await q.store.beginImportReplace(); await q.store.stageImportRecord(rec('z', 5)); await q.store.commitImportReplace(1); }), ['z']],
      put: [(q) => q.store.put(rec('n', 8)), ['a', 'n', 'o', 't', 'u', 'v', 'w']],
    };
    for (const [name, [act, left]] of Object.entries(acts)) for (let k = 0; k < 12; k++) for (const d of [0, 2, 5]) {
      const own = browser();
      await was(own);
      const two = await own.page(), one = await own.page({ step: 1 });
      let doing;
      await two.moveBy(async (n) => { if (n === k) { doing = act(one); for (let i = 0; i < d; i++) await turn(); } });
      await (doing || act(one));
      const when = name + ' at ' + k + ', ' + d;
      expect((await one.store.allIds()).sort(), when).toEqual([...left].sort());
      await two.move(0);
      expect((await one.store.allIds()).sort(), when + ', after the next run').toEqual([...left].sort());
      for (const id of left) expect((await one.store.get(id)).blob.size, when).toBe({ a: 9, t: 20, u: 7, o: 5, v: 6, w: 16, z: 5, n: 8 }[id]);
      own.end();
    }
  }, 60000);
});
