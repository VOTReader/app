// @ts-nocheck
/* The journal's photos and voice notes in their two places (journal-media-store.js, kept-step.js, utils/media-move.js): the first update
   changes nothing, and the mover of the second never leaves less than one whole copy, nor brings back what he deleted. */
import { browser, rec, bytesOf } from './kept-place.fixture.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { takeMergeUndo, applyMergeUndo } from '../utils/merge-undo.js';
import { heldLongEnough, ORPHAN_HOLD_MS } from '../hooks/use-journal-media-sweep.js';

const ids = (o) => Object.keys(o).sort();
const turn = () => new Promise((r) => { globalThis.setImmediate(r); });
const mark = () => localStorage.getItem('vot-media-kept');
/** `job` within so many ms, or 'nothing'. */
const soon = (job, ms = 1000) => Promise.race([job, new Promise((r) => { setTimeout(r, ms, 'nothing'); })]);
const said = (job) => job.then((v) => v, (e) => 'cannot say: ' + e.message);
/** Undo's copy as a restore takes it, and nobody waits for a place that never answers. */
async function undoCopy(mediaStore, at, ails) {
  const never = ails.slow === 'never';
  if (never) vi.useFakeTimers({ toFake: ['setTimeout'] });
  const taking = takeMergeUndo([], { idb: { get: async () => undefined }, mediaStore }, at);
  if (never) { await turn(); await vi.advanceTimersByTimeAsync(9000); vi.useRealTimers(); }
  return taking;
}
const AILS = [['is well', {}], ['refuses', { refuse: new Error('Internal error.') }], ['never answers', { slow: 'never' }], ['is slow', { slow: 400 }]];

async function before(b, ...recs) {
  const p = await b.page({ older: true });
  for (const r of recs) await p.store.put(r);
  p.kill();
}

describe('the first update alone', () => {
  let b;
  const make = URL.createObjectURL;
  beforeEach(() => { b = browser({ marked: null }); URL.createObjectURL = (blob) => 'blob:' + blob.size; });
  afterEach(() => { b.end(); URL.createObjectURL = make; });

  /** A reader's day with his photos and voice notes, and all that was answered on it. */
  async function day(p, ails) {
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
    const copy = await undoCopy(s, 1790000000000, ails);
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
    const as = await day(await b.page({ older: true }), {});
    b.end(); b = browser({ marked: null });
    Object.assign(b, ails);
    const now = await day(await b.page({ step: 1 }), ails);
    // Only a restore asks it, for the copy behind Undo. Where it cannot say what stands in it, Undo leaves what the file brought to the weekly sweep.
    const undone = now.find((x) => x[0] === 'ids after that');
    if (ails.refuse || ails.slow === 'never') expect(undone[1].splice(undone[1].indexOf('z'), 1)).toEqual(['z']);
    expect(now).toEqual(as);
    expect(as.filter((x) => x[1] === 'nothing' || /^cannot say/.test(x[1]))).toEqual([]);
    expect(b.asked).toBe(1);
    expect(await b.kept.databases()).toEqual([]);                // not even an empty one is made there
    expect(mark()).toBeNull();
  });
});

describe('Undo of a restore, where the mark of the kept place is lost (a really full disk takes all of localStorage)', () => {
  let b;
  beforeEach(() => { b = browser(); });
  afterEach(() => { b.end(); });

  it.each([['it is found again', {}, 'mine'], ['it never answers', { slow: 'never' }, 'mine,new'], ['it refuses', { refuse: new Error('Internal error.') }, 'mine,new']])('takes away no photo of his: %s', async (_how, ails, left) => {
    await (await b.page()).store.put(rec('mine', 9));
    localStorage.removeItem('vot-media-kept');
    const p = await b.page();
    Object.assign(b, ails);
    const copy = await undoCopy(p.store, Date.now(), ails);
    Object.assign(b, { slow: 0, refuse: null });
    await p.store.remind();
    await p.store.put(rec('new', 5));                              // what the file brought
    await applyMergeUndo(copy, { idb: { put: async () => {}, delete: async () => {} }, mediaStore: p.store });
    expect((await p.store.allIds()).sort().join()).toBe(left);      // one left over goes with the weekly sweep
  });
});

describe('the first thing to go to the kept place', () => {
  it('the weekly sweep knows that nothing stood there before: a photo whose entry he deletes that day gets its week, and is not kept for good', async () => {
    const b = browser({ marked: null });
    await (await b.page()).store.put(rec('a', 9));
    expect(mark()).not.toBeNull();
    expect(heldLongEnough(['a'], 1000, ['a'])).toEqual([]);
    expect(heldLongEnough(['a'], 1000 + ORPHAN_HOLD_MS, ['a'])).toEqual(['a']);
    b.end();
  });
});

describe('moving the old ones', () => {
  let b, warn;
  beforeEach(() => { b = browser(); warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => { b.end(); warn.mockRestore(); });

  /** Every moment of a run: `act` begins before the k-th of its six transactions (6: before the run), and the mover goes on d turns later.
   *  Beside the page that moves stands one of the first update, which writes where they stood before. */
  async function atEveryMoment(recs, act, judge) {
    for (let k = 0; k < 7; k++) for (const d of [0, 1, 3]) {
      const own = browser();
      await before(own, ...recs());
      const p = await own.page(), q = await own.page({ step: 1 });
      let doing = null;
      const begin = async () => { doing = act(p, q); for (let i = 0; i < d; i++) await turn(); };
      if (k === 6) { await begin(); await p.moveBy(() => {}); } else await p.moveBy((n) => (n === k ? begin() : undefined));
      expect(doing).toBeTruthy();
      await doing;
      const when = 'at ' + k + ', ' + d;
      await judge(p, when);
      await p.move(0);
      await judge(p, when + ', and after the next run');
      own.end();
    }
  }

  it('a copy that comes back broken is not the one that is read, and the old one stays', async () => {
    await before(b, rec('a', 9));
    const p = await b.page();
    const slice = Blob.prototype.slice;
    let n = 0;
    const spy = vi.spyOn(Blob.prototype, 'slice').mockImplementation(function(...a) {
      const s = slice.apply(this, a);
      if (++n === 2) s.arrayBuffer = () => Promise.reject(new DOMException('gone', 'NotReadableError'));   // the first is the old one's
      return s;
    });
    await p.move(0);
    spy.mockRestore();
    expect(ids(await b.disk('old'))).toEqual(['a']);
    expect(ids(await b.disk('kept'))).toEqual([]);
    await (await b.page()).move(0);
    expect(ids(await b.disk('kept'))).toEqual(['a']);
  });

  it('one that is deleted while it is being moved does not come back', async () => {
    await atEveryMoment(() => [rec('a', 9)], (p) => p.store.delete('a'), async (p, when) => { expect(await p.store.allIds(), when).toEqual([]); });
  });

  it('a recording that grows meanwhile keeps its length', async () => {
    await atEveryMoment(() => [rec('a', 9, { type: 'audio' })], (_p, q) => q.store.put(rec('a', 14, { type: 'audio' })), async (p, when) => {
      expect((await p.store.get('a')).blob.size, when).toBe(14);
      expect(await p.store.allIds(), when).toEqual(['a']);
    });
  });

  it('killed at every moment: every one stands whole in at least one place, and the next start finishes', async () => {
    for (let k = 0, done = false; !done; k++) {
      b = browser();
      await before(b, rec('a', 9), rec('b', 20));
      const p = await b.page();
      done = await p.moveBy((n) => { if (n === k) p.kill(); }).then(() => !p.dead, () => false);   // before its k-th transaction, until it has no more
      const q = await b.page();
      expect((await q.store.allIds()).sort()).toEqual(['a', 'b']);
      expect(await bytesOf(await q.store.get('b'))).toEqual(await bytesOf(rec('b', 20)));
      await q.move(0);
      expect(ids(await b.disk('old'))).toEqual([]);
      expect(ids(await b.disk('kept'))).toEqual(['a', 'b']);
      b.end();
    }
  });
});
