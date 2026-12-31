// @ts-nocheck
/* The mover of the photos and voice notes from before (2026-12-27): each proved whole in the kept place before the old copy goes, whatever is
   killed, full, broken, deleted or put meanwhile. Chosen cases, then a random search against a model of what the reader has. */
import { browser, rec, bytesOf } from '../stores/kept-place.fixture.js';
import { Buffer } from 'node:buffer';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const ids = (o) => Object.keys(o).sort();
const turn = () => new Promise((r) => { globalThis.setImmediate(r); });
async function before(b, ...recs) {
  const p = await b.page({ older: true });
  for (const r of recs) await p.store.put(r);
  p.kill();
}

describe('moving the old ones', () => {
  let b, warn;
  beforeEach(() => { b = browser(); warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => { b.end(); warn.mockRestore(); });

  it('all of them stand in the kept place afterwards, byte for byte, with all else each record says', async () => {
    await before(b, rec('a', 9, { width: 3, height: 4 }), rec('b', 3 * 1024 * 1024 + 5, { type: 'audio', duration: 12, sourceName: 'n' }), rec('c', 0), rec('d', 5, { unlinked: true, draftFor: 'e1' }));
    const p = await b.page();
    await p.move(0);
    expect(ids(await b.disk('old'))).toEqual([]);
    const kept = await b.disk('kept');
    expect(ids(kept)).toEqual(['a', 'b', 'c', 'd']);
    expect(await bytesOf(kept.a)).toEqual(await bytesOf(rec('a', 9)));
    expect(Buffer.compare(Buffer.from(await bytesOf(kept.b)), Buffer.from(await bytesOf(rec('b', 3 * 1024 * 1024 + 5))))).toBe(0);
    expect(kept.a).toMatchObject({ width: 3, height: 4, created: 1, mime: 'image/jpeg' });
    expect(kept.b).toMatchObject({ duration: 12, sourceName: 'n' });
    expect(kept.d).toMatchObject({ unlinked: true, draftFor: 'e1' });
    expect(await p.store.allKept()).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it('never two of them twice on the phone, and the old one goes only after the new one has landed', async () => {
    await before(b, rec('a', 9), rec('b', 9), rec('c', 9));
    const p = await b.page();
    let most = 0;
    const run = p.move(0);
    for (let going = true; going;) {
      const [old, kept] = [await b.disk('old'), await b.disk('kept')];
      most = Math.max(most, ids(old).length + ids(kept).length);
      for (const id of ['a', 'b', 'c']) expect(id in old || id in kept).toBe(true);
      going = await Promise.race([run.then(() => false), new Promise((r) => setTimeout(r, 0, true))]);
    }
    expect(most).toBeLessThanOrEqual(4);
  });

  it('one there is no room for stays, the smaller ones go on; the next start takes it when there is', async () => {
    await before(b, rec('a', 9), rec('b', 40), rec('c', 30), rec('d', 10));
    b.room = 25;
    const p = await b.page();
    await p.move(0);
    expect(ids(await b.disk('old'))).toEqual(['b', 'c']);
    expect(ids(await b.disk('kept'))).toEqual(['a', 'd']);
    expect((await p.store.allIds()).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(await p.store.allKept()).toBe(false);
    b.room = 100;
    await (await b.page()).move(0);
    expect(ids(await b.disk('old'))).toEqual([]);
  });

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

  it('an old one that cannot be read is left alone, with its copy', async () => {
    await before(b, rec('a', 9));
    const p = await b.page();
    const spy = vi.spyOn(Blob.prototype, 'slice').mockImplementation(() => ({ arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')) }));
    await p.move(0);
    spy.mockRestore();
    expect(ids(await b.disk('old'))).toEqual(['a']);
    expect(warn).toHaveBeenCalled();
  });

  it('the same id in both: the longer take is the one that stays, and what an entry has is no unclaimed recording', async () => {
    b.named = new Set(['long-old', 'same']);
    await before(b, rec('long-old', 20, { type: 'audio' }), rec('long-new', 9, { type: 'audio', unlinked: true }), rec('same', 9, { type: 'audio' }), rec('other', 9, {}, 7));
    const p = await b.page();
    await p.store.put(rec('long-old', 9, { type: 'audio', unlinked: true, draftFor: 'e' }));
    await p.store.put(rec('long-new', 20, { type: 'audio' }));
    await p.store.put(rec('same', 9, { type: 'audio', unlinked: true }));
    await p.store.put(rec('other', 9));
    await p.move(0);
    const kept = await b.disk('kept');
    expect(kept['long-old'].blob.size).toBe(20);
    expect(kept['long-new'].blob.size).toBe(20);
    expect([kept['long-old'], kept['long-new'], kept.same].some((r) => r.unlinked || r.draftFor)).toBe(false);
    expect(ids(await b.disk('old'))).toEqual(['other']);         // other bytes of one length: neither is thrown away
    expect([await bytesOf(rec('other', 9)), await bytesOf(rec('other', 9, {}, 7))]).toContainEqual(await bytesOf(await p.store.get('other')));
  });

  /** Every moment of a run: `act` begins before the k-th of its six transactions (6: before the run), and the mover goes on d turns later. */
  async function atEveryMoment(recs, act, judge, named) {
    for (let k = 0; k < 7; k++) for (const d of [0, 1, 2, 3, 5, 8]) {
      const own = browser();
      own.named = new Set(named);
      await before(own, ...recs());
      const p = await own.page(), q = await own.page();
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

  it('one that is deleted while it is being moved does not come back', async () => {
    await atEveryMoment(() => [rec('a', 9)], (p) => p.store.delete('a'), async (p, when) => { expect(await p.store.allIds(), when).toEqual([]); });
  });

  it('nor when another tab deletes it', async () => {
    await atEveryMoment(() => [rec('a', 9)], (_p, q) => q.store.delete('a'), async (p, when) => { expect(await p.store.allIds(), when).toEqual([]); });
  });

  it('nor do those that an import replaced meanwhile', async () => {
    await atEveryMoment(() => [rec('a', 9)], (_p, q) => navigator.locks.request('votreader-backup-import', async () => {
      await q.store.beginImportReplace();
      await q.store.stageImportRecord(rec('z', 5));
      await q.store.commitImportReplace(1);
    }), async (p, when) => { expect(await p.store.allIds(), when).toEqual(['z']); });
  });

  it('an import that has landed and not yet cleared the old place is waited for', async () => {
    await before(b, rec('a', 9));
    const p = await b.page(), q = await b.page({ late: true });
    const importing = navigator.locks.request('votreader-backup-import', async () => {
      await q.store.beginImportReplace();
      await q.store.stageImportRecord(rec('z', 5));
      await q.store.commitImportReplace(1);
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(ids(await b.disk('kept'))).toEqual(['z']);
    const run = p.move(0);
    await new Promise((r) => setTimeout(r, 30));
    q.letIn();
    await Promise.all([importing, run]);
    expect(await p.store.allIds()).toEqual(['z']);
  });

  it('one that an entry takes meanwhile is no unclaimed recording afterwards', async () => {
    await atEveryMoment(() => [rec('a', 9, { type: 'audio', unlinked: true })], (_p, q) => q.store.markLinked('a'), async (p, when) => {
      expect(await p.store.allIds(), when).toEqual(['a']);
      expect(await p.store.unclaimed([]), when).toEqual([]);
    }, ['a']);
  });

  it('a recording in no entry keeps its mark, though an older build landed a copy without one: it is offered, not swept', async () => {
    const p = await b.page();
    await p.store.put(rec('t', 9, { type: 'audio', unlinked: true, draftFor: 'e' }));
    await before(b, rec('t', 9, { type: 'audio' }), rec('u', 9, { type: 'audio' }));       // the merge of a backup, back in the older build
    const q = await b.page();
    expect((await q.store.unclaimed([])).map((r) => r.id)).toEqual(['t']);
    await q.move(0);
    expect((await b.disk('kept')).t).toMatchObject({ unlinked: true, draftFor: 'e' });
    expect((await q.store.unclaimed([])).map((r) => r.id)).toEqual(['t']);
  });

  it('a mark left behind goes once the journal on the disk names the recording', async () => {
    const p = await b.page();
    await p.store.put(rec('t', 9, { type: 'audio', unlinked: true }));
    await p.store.put(rec('u', 9, { type: 'audio', unlinked: true }));
    b.named = new Set(['t']);
    await p.move(0);
    expect((await p.store.unclaimed([])).map((r) => r.id)).toEqual(['u']);
  });

  it('while a tab says nothing, what may be in its hand stays where it can reach it', async () => {
    await before(b, rec('a', 9), rec('t', 9, { type: 'audio', unlinked: true }));
    const p = await b.page();
    await p.move(0, 1);
    expect(ids(await b.disk('old'))).toEqual(['t']);
    await p.move(0);
    expect(ids(await b.disk('old'))).toEqual([]);
  });

  it('a delete whose way to the old place is slow is one all the same: the mark outlives the whole run', async () => {
    await before(b, rec('a', 9));
    const p = await b.page(), q = await b.page({ late: true });
    const gone = q.store.delete('a');
    await new Promise((r) => setTimeout(r, 20));
    await p.move(0);
    q.letIn();
    await gone;
    expect(await p.store.allIds()).toEqual([]);
  });

  it('one that a tab has in hand, still being recorded maybe, stays where that tab writes it', async () => {
    await before(b, rec('t', 9, { type: 'audio', unlinked: true }), rec('u', 9, { type: 'audio', unlinked: true }));
    const p = await b.page(), query = navigator.locks.query;
    navigator.locks.query = async () => ({ held: [{ name: 'vot-take:t' }] });
    await p.move(0);
    navigator.locks.query = query;
    expect(ids(await b.disk('old'))).toEqual(['t']);
    await p.move(0);
    expect(ids(await b.disk('old'))).toEqual([]);
  });

  it('a recording that grows meanwhile keeps its length', async () => {
    await atEveryMoment(() => [rec('a', 9, { type: 'audio' })], (_p, q) => q.store.put(rec('a', 14, { type: 'audio' })), async (p, when) => {
      expect((await p.store.get('a')).blob.size, when).toBe(14);
      expect(await p.store.allIds(), when).toEqual(['a']);
    });
  });

  it('all deleted while it moves: nothing comes back', async () => {
    for (let wait = 0; wait < 14; wait++) {
      b = browser();
      await before(b, rec('a', 9), rec('b', 9));
      const p = await b.page();
      const run = p.move(0);
      for (let i = 0; i < wait; i++) await new Promise((r) => setTimeout(r, 0));
      b.wipe();
      await run.catch(() => {});
      expect(ids(await b.disk('old'))).toEqual([]);
      expect(ids(await b.disk('kept'))).toEqual([]);
      b.end();
    }
  });

  it('killed at every moment: every one stands whole in at least one place, and the next start finishes', async () => {
    for (let wait = 0; wait < 30; wait++) {
      b = browser();
      await before(b, rec('a', 9), rec('b', 20));
      const p = await b.page();
      p.move(0).catch(() => {});
      for (let i = 0; i < wait; i++) await new Promise((r) => setTimeout(r, 0));
      p.kill();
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

describe('when it begins', () => {
  const place = Object.getOwnPropertyDescriptor(navigator, 'storageBuckets');
  let says, places, ask, linked;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    says = []; places = vi.fn(async () => null); ask = vi.fn(async () => says.shift() || 0);
    vi.doMock('./sw-register.js', () => ({ olderTabs: ask }));
    vi.doMock('../stores/journal-media-store.js', () => ({ JournalMediaStore: { places, remind: async () => {}, list: async () => [{ id: 'said', unlinked: true }, { id: 'b' }] } }));
    linked = vi.fn(async () => []);
    vi.stubGlobal('JournalStore', { linkMediaWhenSaved: linked });
    vi.doMock('../stores/kept-step.js', () => ({ NEW_ONES_KEPT: true }));
    Object.defineProperty(navigator, 'storageBuckets', { configurable: true, value: {} });
  });
  afterEach(() => {
    vi.unstubAllGlobals(); vi.useRealTimers(); vi.doUnmock('./sw-register.js'); vi.doUnmock('../stores/journal-media-store.js'); vi.doUnmock('../stores/kept-step.js');
    if (place) Object.defineProperty(navigator, 'storageBuckets', place); else delete navigator.storageBuckets;
  });
  const start = async () => { void (await import('./media-move.js')).startMediaMove(); };

  it('some seconds after the start, and nothing moves in a browser with no storage buckets', async () => {
    await start();
    await vi.advanceTimersByTimeAsync(7000);
    expect(ask).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(places).toHaveBeenCalledTimes(1);
    delete navigator.storageBuckets;
    await start();
    await vi.advanceTimersByTimeAsync(600000);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  // A backup made while a recording stood in no entry, restored, and undone after he had put it in one: the mark came with the backup and
  // stayed, and when he deleted that entry the recording was offered again.
  it('not at all in the first of the two updates; a mark left behind goes there all the same, and without a kept place', async () => {
    vi.doMock('../stores/kept-step.js', () => ({ NEW_ONES_KEPT: false }));
    await start();
    await vi.advanceTimersByTimeAsync(600000);
    expect(ask).not.toHaveBeenCalled();
    expect(places).not.toHaveBeenCalled();
    expect(linked.mock.calls).toEqual([[['said']]]);
  });

  it('not while a tab of an older build is open, however long that is', async () => {
    says = [...Array(9).fill(2)];
    await start();
    await vi.advanceTimersByTimeAsync(8000 + 8 * 60000 + 1000);
    expect(places).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60000);
    expect(places).toHaveBeenCalledTimes(1);
  });

  it('a tab that says nothing is waited for a few minutes', async () => {
    says = [...Array(9).fill(1)];
    await start();
    await vi.advanceTimersByTimeAsync(8000 + 2 * 60000 + 1000);
    expect(places).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60000);
    expect(places).toHaveBeenCalledTimes(1);
    const asked = vi.fn(async () => ({ unlinked: true, blob: { size: 1 } })).mockResolvedValueOnce(['t']);
    places.mock.calls[0][0]({}, {}, asked).catch(() => {});
    await vi.advanceTimersByTimeAsync(100);
    expect(asked).toHaveBeenCalledTimes(2);                       // the list, and this one looked at and left alone
  });
});

/* A reader, his pages (one of them perhaps of an older build), kills, clearings, a disk that fills up, and the mover running into all of
   it. The model holds what he has: at the end every item of it is there, whole, once, and nothing else. Seeds run in CI; more:
   KEPT_SEEDS=5000 KEPT_FROM=1 npx vitest run app/src/main/assets/src/utils/media-move.test.js */
describe('random search', () => {
  const from = Number(globalThis.process.env.KEPT_FROM || 1), seeds = Number(globalThis.process.env.KEPT_SEEDS || 25);
  it('nothing he has is lost or doubled, and nothing he deleted comes back', { timeout: 3600000 }, async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let seed = from; seed < from + seeds; seed++) await oneLife(seed);
    warn.mockRestore();
  });
});

async function oneLife(seed) {
  let s = seed * 2654435761 >>> 0;
  const rnd = (n) => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
  const b = browser(), log = [];
  /** @type {Map<string, { may: { n: number, linked: boolean }[] }>} what the reader has: every state it may be in (a killed write may or may not have landed) */
  const has = new Map();
  /** Either of the two updates, the second taken back and out again at any start. */
  const start = () => b.page({ step: 1 + rnd(2) });
  let p = await b.page(), n = 0;
  const flying = [];
  const tick = async (k) => { for (let i = 0; i < k; i++) await new Promise((r) => setTimeout(r, 0)); };
  /** One write of the reader's: the model holds what it may be until it is answered. `mine`: the page it runs on. */
  const act = (id, states, run) => {
    const was = has.get(id), page = p;
    const after = states;
    const open = { may: [...(was ? was.may : [null]), ...after] };
    has.set(id, open);
    const job = run().then(() => { if (!page.dead) has.set(id, { may: after }); }, () => { /* unknown: either */ });
    flying.push(job);
    return job;
  };
  try {
    for (let i = 0; i < 5; i++) if (rnd(3)) {
      const older = await b.page({ older: true }), id = 'o' + i, size = 1 + rnd(40), linked = !!rnd(2);
      await older.store.put(rec(id, size, { type: 'audio', ...(linked ? {} : { unlinked: true }) }));
      has.set(id, { may: [{ n: size, linked }] });
      older.kill();
    }
    p.kill(); p = await start();
    for (let step = 0; step < 25; step++) {
      const keys = [...has.keys()], id = keys[rnd(Math.max(1, keys.length))], op = rnd(12);
      const st = id && has.get(id), known = st && st.may.length === 1 && st.may[0];
      log.push(op + ':' + id);
      if (op < 2) { const nid = 'n' + n++, size = 1 + rnd(40), linked = !!rnd(2); void act(nid, [{ n: size, linked }], () => p.store.put(rec(nid, size, { type: 'audio', ...(linked ? {} : { unlinked: true }) }))); }
      else if (op === 2 && known) { const size = known.n + 1 + rnd(9); await act(id, [{ n: size, linked: known.linked }], () => p.store.put(rec(id, size, { type: 'audio', ...(known.linked ? {} : { unlinked: true }) }))); }
      else if (op === 3 && id) void act(id, [null], () => p.store.delete(id));
      else if (op === 4 && known) { b.named.add(id); void act(id, [{ n: known.n, linked: true }], () => p.store.markLinked(id)); }
      else if (op === 5 || op === 6) void p.moveBy(async () => { for (let i = rnd(6); i; i--) await turn(); }).catch(() => {});
      else if (op === 7) { if (rnd(3)) p.kill(); await tick(1 + rnd(3)); p = await start(); }   // or a second tab, and what the first began goes on
      else if (op === 8) b.room = rnd(2) ? Infinity : 5 + rnd(40);
      else if (op === 9 && known) { const got = await p.store.get(id); expect(got && got.blob.size, 'seed ' + seed + ' reads ' + id + ' ' + log).toBe(known.n); }
      else if (op === 10) await Promise.all(flying);
      await tick(rnd(4));
    }
    if (rnd(2)) p.kill();
    await tick(3);
    b.room = Infinity;
    p = await b.page();
    await Promise.race([Promise.all(flying), tick(20)]);
    /** What is there now is one of the states it may be in, whole, and once. */
    const judge = async (when) => {
      const all = await p.store.allIds(), listed = await p.store.list();
      expect(new Set(all).size).toBe(all.length);
      expect(listed.map((r) => r.id).sort()).toEqual([...all].sort());
      for (const id of all) expect(has.has(id), when + ' seed ' + seed + ': ' + id + ' came from nowhere ' + log).toBe(true);
      const now = {};
      for (const [id, { may }] of has) {
        const got = await p.store.get(id), row = listed.find((r) => r.id === id);
        const is = got && { n: got.blob.size, linked: !row.unlinked || b.named.has(id) };   // what the journal names is no recording to offer, marked or not
        now[id] = is;
        const fits = may.some((m) => (m ? is && m.n === is.n && m.linked === is.linked : !is));
        expect(fits, when + ' seed ' + seed + ': ' + id + ' is ' + JSON.stringify(is) + ', may be ' + JSON.stringify(may) + ' ' + log).toBe(true);
        if (is) expect(await bytesOf(got)).toEqual(await bytesOf(rec(id, is.n)));
      }
      return now;
    };
    const one = await judge('before the last move');
    await p.move(0);
    expect(await judge('after it')).toEqual(one);
    expect(ids(await b.disk('old')), 'seed ' + seed + ' ' + log).toEqual([]);
    b.clear();
    p = await b.page();
    expect(await judge('after a clearing')).toEqual(one);
  } finally { b.end(); }
}
