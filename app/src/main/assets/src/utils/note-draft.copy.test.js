// @ts-nocheck - the real database adapter over fake-indexeddb
/* The drafts once more in IndexedDB (2026-12-27). localStorage outlives the death of the page's process, but Chrome puts it
   on the disk many seconds later: when the whole browser died, 75 words typed into a new note were 6 at the next start, and
   of words typed into a note from its list none was left. Here that death is an empty (or older) localStorage at the start,
   and every start a page of its own: the modules anew, a new connection to the same database. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/** The page open now. */ let D, IDB, fences;
const KEY = 'vot-note-draft', WAIT = 2000;
const page = async () => {
  for (let i = 0; IDB && i < 200; i++) await new Promise((r) => globalThis.setImmediate(r));   // what the page before had on its way is there
  if (IDB) IDB._resetForTests();
  vi.resetModules();
  ({ IDBAdapter: IDB } = await import('../stores/idb-adapter.js'));
  fences = await import('../stores/cached-store.js');
  fences.setRemoteWriteFence(false);
  D = await import('./note-draft.js');
};
/** The page starts again; `disk` is what localStorage has when the whole browser died before this start, null for nothing. */
const start = async (disk) => {
  if (disk === null) localStorage.removeItem(KEY); else if (disk !== undefined) localStorage.setItem(KEY, disk);
  await page();
  await D.bringBackNoteDrafts();
};
/** Another tab beside this page: a module of its own, the same localStorage and database. */
const tab = async () => { vi.resetModules(); return import('./note-draft.js'); };
const inCopy = async () => JSON.parse((await IDB.get('meta', KEY)) || '{"drafts":{}}').drafts;
const copyHas = (want) => vi.waitFor(async () => expect(Object.fromEntries(Object.entries(await inCopy()).map(([id, d]) => [id, d.body]))).toEqual(want));
const words = (id = 'g1') => (D.readNoteDraft(id) || { body: null }).body;
const disk = () => localStorage.getItem(KEY);
const wait = (ms = WAIT) => vi.advanceTimersByTime(ms);
const seen = (state) => Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
const LOST = { note: { groupId: 'g1', body: 'w' }, segs: [] };

beforeEach(async () => {
  localStorage.clear();
  await page();
  await IDB.delete('meta', KEY);
  await D.bringBackNoteDrafts();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); seen('visible'); });

describe('a note\'s words outlive the whole browser', () => {
  it('typed without a pause, the copy has them never more than the wait behind', async () => {
    expect(D.NOTE_DRAFT_COPY_MS).toBe(WAIT);
    const put = vi.spyOn(IDB, 'put');
    for (let ms = 0; ms < 5 * WAIT; ms += 250) { D.writeNoteDraft('g1', 'typed until ' + ms); wait(250); }
    await vi.waitFor(async () => expect(Number((await inCopy()).g1.body.split(' ').pop())).toBeGreaterThanOrEqual(4 * WAIT - 250));
    expect(put.mock.calls.length).toBeLessThanOrEqual(5);      // and not at every beat
  });

  it('after its death the next start has them in localStorage, where the note\'s sheet looks', async () => {
    D.writeNoteDraft('g1', 'the words of the last minute'); wait();
    await copyHas({ g1: 'the words of the last minute' });
    await start(null);
    expect(words()).toBe('the words of the last minute');
  });

  it('older words that localStorage had on the disk give way, newer ones stay', async () => {
    D.writeNoteDraft('g1', 'only the first'); const early = disk();
    D.writeNoteDraft('g1', 'only the first, and what came after'); wait();   // in the same moment, or with the clock set back
    await copyHas({ g1: 'only the first, and what came after' });
    await start(early);
    expect(words()).toBe('only the first, and what came after');

    D.writeNoteDraft('g1', 'newer than the copy');
    await start();
    expect(words()).toBe('newer than the copy');
    await copyHas({ g1: 'newer than the copy' });                            // which has them now too, without another key
  });

  it('a page sent to the background does not wait: Android may end the app there', async () => {
    D.writeNoteDraft('g1', 'half a line');
    seen('hidden');
    D.writeNoteDraft('g1', 'half a line more');
    await copyHas({ g1: 'half a line more' });
  });

  it('what a failed save left to be put back (`lost`) comes along, also where the disk had the same words without it', async () => {
    const before = JSON.stringify({ v: 1, drafts: { g1: { body: 'w', ts: 5 } } });
    localStorage.setItem(KEY, before);
    const store = { isReady: () => true, _lastWrite: 1, whenSaved: async () => false, get: () => LOST.note };
    D.clearNoteDraftWhenSaved(store, 'g1', 'w', { getByGroup: () => [] });
    await vi.waitFor(() => expect(disk()).toContain('lost'));
    wait();
    await vi.waitFor(async () => expect((await inCopy()).g1.lost).toEqual(LOST));
    for (const had of [before, null]) { await start(had); expect(JSON.parse(disk()).drafts.g1.lost).toEqual(LOST); }
  });

  it('words typed before the copy could be read do not cost those in it', async () => {
    D.writeNoteDraft('g3', 'not this'); D.clearNoteDraft('g3');              // the last the copy knows of; the words to come are later
    D.writeNoteDraft('g1', 'before the browser died'); wait(); await copyHas({ g1: 'before the browser died' });
    localStorage.clear(); await page();                                      // the next start, on a phone whose database is slow
    D.writeNoteDraft('g2', 'begun again meanwhile'); wait();                 // and so is the copy's turn before the start's
    await copyHas({ g1: 'before the browser died', g2: 'begun again meanwhile' });
    await D.bringBackNoteDrafts();
    expect([words('g1'), words('g2')]).toEqual(['before the browser died', 'begun again meanwhile']);
  });
});

describe('words that went on purpose (saved, discarded, their note deleted) stay gone', () => {
  let typed;
  beforeEach(async () => {
    D.writeNoteDraft('g1', 'not this'); D.writeNoteDraft('g2', 'of another note'); wait(); typed = disk();
    await copyHas({ g1: 'not this', g2: 'of another note' });
  });

  it('from the copy at once, not at the next wait', async () => {
    D.clearNoteDraft('g1');                                                  // and the app is closed right away: no timer runs
    await copyHas({ g2: 'of another note' });
    await start(null);
    expect([words('g1'), words('g2')]).toEqual([null, 'of another note']);
  });

  it('where the browser dies before localStorage forgot them on the disk', async () => {
    D.clearNoteDraft('g1'); await copyHas({ g2: 'of another note' });
    for (let deaths = 0; deaths < 2; deaths++) {
      await start(typed);
      expect([words('g1'), words('g2')]).toEqual([null, 'of another note']);
      await vi.waitFor(async () => expect(await IDB.get('meta', KEY)).toBe(disk()));
    }
    D.clearNoteDraft('g2'); await copyHas({});
    await start(typed);
    expect([words('g1'), words('g2')]).toEqual([null, null]);
  });

  it('where the database refused to forget them: another tab holds this page, or a newer build closed its connection', async () => {
    fences.setRemoteWriteFence(true);
    D.clearNoteDraft('g1'); await vi.advanceTimersByTimeAsync(WAIT);
    await start();
    expect([words('g1'), words('g2')]).toEqual([null, 'of another note']);
    await copyHas({ g2: 'of another note' });                                // and the copy has caught up

    (await IDB.open()).close();
    D.clearNoteDraft('g2'); await vi.advanceTimersByTimeAsync(WAIT);
    await start();
    expect(words('g2')).toBeNull();
  });

  it('where two tabs start again after the death: the second has read the copy when he discards in the first', async () => {
    localStorage.removeItem(KEY); await page();
    const get = IDB.get; let answer;
    vi.spyOn(IDB, 'get').mockImplementationOnce(async (...a) => { const v = await get(...a); await new Promise((r) => { answer = r; }); return v; });
    const second = D.bringBackNoteDrafts();
    await vi.waitFor(() => expect(answer).toBeTruthy());
    await D.bringBackNoteDrafts(); expect(words('g1')).toBe('not this');     // the first tab
    D.clearNoteDraft('g1'); answer(); await second;
    expect([words('g1'), words('g2')]).toEqual([null, 'of another note']);
  });

  it('and the same note written on again is offered again', async () => {
    D.clearNoteDraft('g1'); vi.setSystemTime(Date.now() - 3600e3);           // the clock set back meanwhile
    D.writeNoteDraft('g1', 'begun anew');
    await start();
    expect(words('g1')).toBe('begun anew');
  });
});

describe('everything deleted or replaced in another tab, the note still open here with words not saved', () => {
  beforeEach(async () => {
    globalThis.isStoreWriteFenced = fences.isStoreWriteFenced;
    D.writeNoteDraft('g1', 'half a thought'); wait(); await copyHas({ g1: 'half a thought' });
    localStorage.removeItem(KEY); await IDB.delete('meta', KEY);             // the other tab's deed
    fences.setRemoteWriteFence(true);                                        // and what it does to this page
  });
  afterEach(() => { delete globalThis.isStoreWriteFenced; });
  /** The page goes, as NoteSheet does it, and starts again. */
  const again = async (body) => { D.writeNoteDraft('g1', body); D.writeNoteDraft('g1', body); await start(); wait(); };

  it('they are in neither place after its reload', async () => {
    await again('half a thought');
    expect(disk()).toBeNull();
    expect(await IDB.get('meta', KEY)).toBeUndefined();
  });

  it('nor where the other tab has begun a note of its own since', async () => {
    const there = await tab(); there.writeNoteDraft('g2', 'begun there'); D.writeNoteDraft('g1', 'half a thought');
    expect([words('g1'), words('g2')]).toEqual([null, 'begun there']);
  });

  it('what he types there after it is nowhere else, and is kept', async () => {
    D.writeNoteDraft('g1', 'half a thought, and'); await again('half a thought, and the rest');
    expect(words('g1')).toBe('half a thought, and the rest');
  });

  it('so are the same words, where he has discarded them here first', async () => {
    D.clearNoteDraft('g1'); await again('half a thought');
    expect(words('g1')).toBe('half a thought');
  });

  it('and when there was no room for it at first, it is tried again', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(D.writeNoteDraft('g1', 'half a thought, and')).toBe(false);
    full.mockRestore();
    await again('half a thought, and');
    expect(words('g1')).toBe('half a thought, and');
  });

  it('a backup without notes leaves the draft where it was: there it is written on', async () => {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, drafts: { g1: { body: 'half a thought', ts: 5 } } }));
    await again('half a thought');
    expect(D.readNoteDraft('g1').ts).toBeGreaterThan(5);
  });
});

describe('nothing deleted: the page is held by a merge in another tab, or by a newer build, and this note\'s one draft is gone', () => {
  const held = () => { fences.setRemoteWriteFence(true); globalThis.isStoreWriteFenced = fences.isStoreWriteFenced; };
  beforeEach(() => { D.writeNoteDraft('g1', 'half a thought'); });
  afterEach(() => { delete globalThis.isStoreWriteFenced; });

  it('the other tab had the same note open and saved it as it was: what stands here is written down as the page goes', async () => {
    const there = await tab();
    await IDB.put('meta', KEY, JSON.stringify({ v: 1, drafts: { g2: { body: 'only in the copy', ts: 5 } }, gone: 5 }));
    await there.bringBackNoteDrafts(); expect(words('g2')).toBe('only in the copy');   // the start there made one of the two
    there.writeNoteDraft('g1', 'as it was'); there.clearNoteDraft('g1', 'as it was'); held();
    D.writeNoteDraft('g1', 'half a thought');
    expect(words()).toBe('half a thought');
  });

  it('he discarded it here, and then put the same words in again', () => {
    held(); D.clearNoteDraft('g1'); expect(words()).toBeNull();
    D.writeNoteDraft('g1', 'half a thought');
    expect(words()).toBe('half a thought');
  });
});

describe('which of the two knows more', () => {
  const HOUR = 3600e3;
  const same = () => vi.waitFor(async () => expect(await IDB.get('meta', KEY)).toBe(disk()));
  const refusedOnce = () => vi.spyOn(IDB, 'put').mockRejectedValueOnce(new Error('refused'));

  it('a clock that ran ahead and is put right: words typed since are not taken for dropped', async () => {
    const now = Date.now(); vi.setSystemTime(now + HOUR);
    D.writeNoteDraft('g1', 'not this'); D.clearNoteDraft('g1'); await same();
    vi.setSystemTime(now); await start(null);
    D.writeNoteDraft('g2', 'the words of this minute'); await start();       // before the copy had them
    expect(words('g2')).toBe('the words of this minute');
  });

  it('a clock set back: what he discarded stays gone, also where the browser died or the copy could not follow', async () => {
    const now = Date.now(); D.writeNoteDraft('g1', 'not this'); const typed = disk();
    vi.setSystemTime(now - HOUR); D.writeNoteDraft('g2', 'nor this');
    D.clearNoteDraft('g1'); D.clearNoteDraft('g2'); await same(); const cleared = disk();
    await start(typed); expect(words('g1')).toBeNull();
    await IDB.put('meta', KEY, typed); await start(cleared); expect(words('g1')).toBeNull();
    D.writeNoteDraft('g1', 'but this'); wait(); await same(); await start(typed); expect(words('g1')).toBe('but this');
  });

  it('each removal is later than the one before it, also in the same moment or with the clock set back', async () => {
    for (const back of [0, HOUR]) for (const refused of [true, false]) {
      D.writeNoteDraft('g1', 'nor this'); D.writeNoteDraft('g2', 'not this'); wait(10);
      const at = Date.now(); D.clearNoteDraft('g1'); await same(); const early = disk();
      vi.setSystemTime(at - back);
      if (refused) refusedOnce();                                            // the copy could not follow
      D.clearNoteDraft('g2'); if (!refused) await same();
      await start(refused ? undefined : early); expect(words('g2')).toBeNull();   // or the browser died
    }
  });

  it('a restored backup: what it dropped stays gone, though the database refused to forget it', async () => {
    D.writeNoteDraft('g1', 'dropped'); wait(); await copyHas({ g1: 'dropped' });
    localStorage.removeItem(KEY); refusedOnce(); await D.copyNoteDrafts();
    await start(); expect(words('g1')).toBeNull();
  });

  it('words that only made room for others went on no purpose: where the disk still has them they stay', async () => {
    D.writeNoteDraft('g1', 'an old one'); D.writeNoteDraft('g3', 'not this'); D.clearNoteDraft('g3'); const before = disk();
    const real = Storage.prototype.setItem;
    const small = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) { if (v.includes('an old one')) throw new Error('full'); real.call(this, k, v); });
    D.writeNoteDraft('g2', 'a long one'); small.mockRestore();
    wait(); await copyHas({ g2: 'a long one' });
    await start(before); expect([words('g1'), words('g2')]).toEqual(['an old one', 'a long one']);
  });
});

it('a start with nothing to bring back writes nothing', async () => {
  for (const had of [undefined, 'words']) {
    if (had) { D.writeNoteDraft('g1', had); wait(); await copyHas({ g1: had }); }
    await page();
    const put = vi.spyOn(IDB, 'put'), set = vi.spyOn(Storage.prototype, 'setItem');
    await D.bringBackNoteDrafts();
    expect([put.mock.calls.length, set.mock.calls.length]).toEqual([0, 0]);
    set.mockRestore();
  }
});

it('words that find no room in localStorage at the start stay in the copy', async () => {
  D.writeNoteDraft('g1', 'before the browser died'); wait(); await copyHas({ g1: 'before the browser died' });
  localStorage.removeItem(KEY); await page();
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
  await D.bringBackNoteDrafts();
  D.writeNoteDraft('g2', 'x');
  full.mockRestore();
  D.writeNoteDraft('g2', 'room again'); wait();
  await copyHas({ g1: 'before the browser died', g2: 'room again' });
  expect(words('g1')).toBe('before the browser died');
});

it('a copy that is broken for good is written over', async () => {
  await IDB.put('meta', KEY, { __votChunks: 1, gen: 'x', n: 2, len: 9 });    // idb-chunks.js: two pieces, and none is there
  await expect(IDB.get('meta', KEY)).rejects.toThrow();
  await start();
  D.writeNoteDraft('g1', 'and on'); wait(); await copyHas({ g1: 'and on' });
});

it('a database that refuses, or a copy that cannot be read, changes nothing', async () => {
  vi.spyOn(IDB, 'put').mockRejectedValue(new Error('no database'));
  expect(D.writeNoteDraft('g1', 'kept')).toBe(true);
  await D.copyNoteDrafts();
  // Safari refuses without a word where the disk is full
  for (const bad of [Promise.reject(new Error('no database')), Promise.reject(null), Promise.resolve('{not json'), Promise.resolve({ drafts: 7 }), Promise.resolve(undefined)]) {
    vi.spyOn(IDB, 'get').mockReturnValueOnce(bad);
    await D.bringBackNoteDrafts();
    expect(words()).toBe('kept');
  }
});
