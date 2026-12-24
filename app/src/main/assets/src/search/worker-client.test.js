/* The search worker's client (sr9 refuter r1, 2026-10-14): a worker that goes quiet is given up and what it
   held is done on the page, so neither a search nor the meaning model waits on it for good; a worker that is
   still sending parts, or saying it is alive, is waited for however long that takes. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { searchWorker, resetSearchWorker } from './worker-client.js';
import { startSemantic, semanticDocs, semanticStatus, configureSemantic, resetSemantic } from './semantic.js';

/** What the fake worker answers, by op: (message, post) => void. An op with no entry is never answered. */
/** @type {Record<string, (m: any, post: (r: any) => void) => void>} */ let script = {};
/** The worker the page made last. @type {any} */ let made = null;

class FakeWorker {
  constructor() {
    made = this;
    /** @type {any} */ this.onmessage = null;
    /** @type {any} */ this.onerror = null;
    /** @type {any} */ this.onmessageerror = null;
    this.terminated = false;
  }
  postMessage(/** @type {any} */ msg) {
    const post = (/** @type {any} */ m) => {
      if (!this.terminated) Promise.resolve().then(() => this.onmessage && this.onmessage({ data: { id: msg.id, ...m } }));
    };
    if (script[msg.op]) script[msg.op](msg, post);
  }
  terminate() { this.terminated = true; }
}

/** Posts `n` parts from `make(i)`, one every `everyMs`, then `last`. */
function drip(/** @type {(r: any) => void} */ post, /** @type {number} */ n, /** @type {number} */ everyMs, /** @type {(i: number) => any} */ make, /** @type {any} */ last) {
  let i = 0;
  const t = setInterval(() => {
    if (++i <= n) post(make(i));
    else { clearInterval(t); post(last); }
  }, everyMs);
}

/** A promise's state now: 'pending', or what it settled with. */
function watch(/** @type {Promise<any>} */ p) {
  const s = { state: /** @type {any} */ ('pending') };
  p.then((v) => { s.state = { value: v }; }, (e) => { s.state = { error: String(e && e.message) }; });
  return s;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
  script = { hello: (_m, post) => post({ done: true }) };
  resetSearchWorker();
  resetSemantic();
  // this thread's own start of the model finds no files (as in a test): it fails at once
  configureSemantic({ worker: searchWorker, load: () => Promise.reject(new Error('no files here')) });
});

afterEach(() => {
  resetSearchWorker();
  resetSemantic();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a restore', () => {
  it('is waited for while its parts keep coming, past the limit', async () => {
    script.restore = (_m, post) => drip(post, 6, 5000, (i) => ({ part: i }), { done: true });
    const parts = /** @type {any[]} */ ([]);
    const r = watch(/** @type {any} */ (searchWorker()).request('restore', {}, (/** @type {any} */ m) => parts.push(m.part), 20000));
    await vi.advanceTimersByTimeAsync(40000);
    expect(r.state).toEqual({ value: expect.objectContaining({ done: true }) });
    expect(parts).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('is refused when the worker goes quiet for the limit, and the worker is given up', async () => {
    script.restore = (_m, post) => post({ part: 1 });
    const r = watch(/** @type {any} */ (searchWorker()).request('restore', {}, () => {}, 20000));
    await vi.advanceTimersByTimeAsync(19000);
    expect(r.state).toBe('pending');
    await vi.advanceTimersByTimeAsync(2000);
    expect(r.state).toEqual({ error: 'search worker: no answer to restore' });
    expect(searchWorker()).toBeNull();
  });
});

/* ONE PART, THEN A FRAME (12-23). The index's parts came back to back and no frame got in between them: letters typed
   in the first ten seconds after the app opened showed up to 2 s late on a slow phone. */
describe('a run of parts and the frames between', () => {
  /** Long enough for one frame and the timer behind it. */
  const FRAME = 20;
  /** The page's clock: each part taken turns it on by 9 ms. */
  let clock = 0;
  /** @type {any[]} */ let parts = [];
  const taken = (/** @type {any} */ m) => { parts.push(m.part); clock += 9; };
  /** Seven parts and the end, all sent at once; the page has read what came with them. */
  const run = async () => {
    script.restore = (_m, post) => { for (let i = 1; i <= 7; i++) post({ part: i }); post({ done: true }); };
    const c = /** @type {any} */ (searchWorker());
    await vi.advanceTimersByTimeAsync(FRAME); // the hello is over
    const r = watch(c.request('restore', {}, taken, 20000));
    await vi.advanceTimersByTimeAsync(0);
    return r;
  };
  beforeEach(() => {
    clock = 0;
    parts = [];
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('a share is taken, the page draws, then the next, in order, the end last', async () => {
    const r = await run();
    expect(parts, '20 ms are past with the third').toEqual([1, 2, 3]);
    await vi.advanceTimersByTimeAsync(FRAME);
    expect(parts).toEqual([1, 2, 3, 4, 5, 6]);
    expect(r.state).toBe('pending');
    await vi.advanceTimersByTimeAsync(FRAME);
    expect(parts).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(r.state).toEqual({ value: expect.objectContaining({ done: true }) });
  });

  it('a page nobody sees takes them as they come (its timers run once a second)', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const r = await run();
    expect(parts).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(r.state).toEqual({ value: expect.objectContaining({ done: true }) });
  });

  it('where no frame comes, the rest follows all the same', async () => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const r = await run();
    expect(parts).toEqual([1, 2, 3]);
    await vi.advanceTimersByTimeAsync(300);
    expect(parts).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(r.state).toEqual({ value: expect.objectContaining({ done: true }) });
  });

  it('what still waits is dropped with a worker that is given up', async () => {
    const r = await run();
    made.onerror();
    await vi.advanceTimersByTimeAsync(FRAME * 5);
    expect(parts).toEqual([1, 2, 3]);
    expect(r.state).toEqual({ error: 'search worker failed' });
  });
});

describe('the meaning model on the worker', () => {
  it('a query the worker never answers ends, and this thread takes the model', async () => {
    script['meaning-start'] = (_m, post) => post({ done: true, ok: true, status: 'ready', units: 3 });
    expect(await startSemantic()).toBe(true);
    expect(semanticStatus().where).toBe('worker');
    const q = watch(semanticDocs('love', (k) => k));
    await vi.advanceTimersByTimeAsync(11000);
    expect(q.state).toEqual({ value: null });
    expect(semanticStatus().where).toBe('page');
  });

  it('a start the worker goes quiet on hands the model to this thread', async () => {
    const s = watch(startSemantic());
    await vi.advanceTimersByTimeAsync(31000);
    expect(s.state).toEqual({ value: false }); // this thread's start, with no files, failed: no hang
    expect(semanticStatus().where).toBe('page');
  });

  it('a start that keeps saying it is alive is waited for (a slow download)', async () => {
    script['meaning-start'] = (_m, post) => drip(post, 11, 5000, () => ({ alive: true }), { done: true, ok: true, status: 'ready', units: 3 });
    const s = watch(startSemantic());
    await vi.advanceTimersByTimeAsync(61000);
    expect(s.state).toEqual({ value: true });
    expect(semanticStatus().where).toBe('worker');
  });

  /* A worker that ANSWERS a query with an error (its runtime threw in session.run) is alive and still holds its copy of
     the model. This thread took the model over beside it, so a 2-3 GB phone held two (~70 MB each; sweep 2026-10-14
     v017, its second case). The worker is given up first. */
  it('a query the worker answers with an error gives the worker up before this thread loads the model', async () => {
    script['meaning-start'] = (_m, post) => post({ done: true, ok: true, status: 'ready', units: 3 });
    script.meaning = (_m, post) => post({ done: true, error: 'no session' });
    const loadedBeside = [];
    configureSemantic({
      load: (/** @type {string} */ p) => {
        if (made && !made.terminated) loadedBeside.push(p);
        return Promise.reject(new Error('no files here'));
      },
    });
    expect(await startSemantic()).toBe(true);
    expect(semanticStatus().where).toBe('worker');
    const q = watch(semanticDocs('love', (k) => k));
    await vi.advanceTimersByTimeAsync(0);
    expect(q.state).toEqual({ value: null });
    expect(semanticStatus().where).toBe('page');
    expect(made.terminated, 'the worker that holds the model is let go').toBe(true);
    expect(loadedBeside, 'files this thread loaded while the worker still held the model').toEqual([]);
  });
});

/* ONE WORKER ERROR IS NOT FOR THE SESSION (search200 audit n48, L3.6). A worker that ran (it answered its hello)
   and then died comes back after a cooldown, so one error does not keep search on the page's thread until the
   next boot. A worker that never ran (the WebView cannot have one) stays off. The meaning model is never held
   twice: once this thread holds it, a worker that comes back only restores the index. */
describe('a worker that fails', () => {
  it('comes back after the cooldown when it had run', async () => {
    const first = searchWorker();
    await vi.advanceTimersByTimeAsync(0);
    const old = made;
    old.onerror();
    expect(searchWorker()).toBeNull();
    await vi.advanceTimersByTimeAsync(31000);
    const again = searchWorker();
    expect(again).not.toBeNull();
    expect(made).not.toBe(old);
    expect(again).not.toBe(first);
  });

  it('stays off for the session when it never answered its hello', async () => {
    script = {};
    searchWorker();
    await vi.advanceTimersByTimeAsync(9000);
    expect(searchWorker()).toBeNull();
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(searchWorker()).toBeNull();
  });

  it('gives up for the session after a few comebacks', async () => {
    for (let i = 0; i < 3; i++) {
      expect(searchWorker()).not.toBeNull();
      await vi.advanceTimersByTimeAsync(0);
      made.onerror();
      await vi.advanceTimersByTimeAsync(11 * 60 * 1000);
    }
    expect(searchWorker()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(0);
    made.onerror();
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(searchWorker()).toBeNull();
  });

  it('that held the model: the worker that comes back is never asked to load it, and this thread holds the one copy', async () => {
    const asked = /** @type {any[]} */ ([]);
    script['meaning-start'] = (_m, post) => { asked.push(made); post({ done: true, ok: true, status: 'ready', units: 3 }); };
    script.meaning = (_m, post) => post({ done: true, docs: [] });
    expect(await startSemantic()).toBe(true);
    expect(semanticStatus().where).toBe('worker');
    made.onerror(); // dies between two searches
    await vi.advanceTimersByTimeAsync(31000);
    const fresh = searchWorker();
    expect(fresh).not.toBeNull();
    const q = watch(semanticDocs('love', (k) => k));
    await vi.advanceTimersByTimeAsync(0);
    expect(q.state).toEqual({ value: null });
    expect(semanticStatus().where).toBe('page');
    expect(made.terminated, 'the worker that came back still restores the index').toBe(false);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    searchWorker();
    expect(asked.length, 'meaning-start sent to a worker').toBe(1);
  });
});

describe('requests without the extras', () => {
  it('a bare request (no data, no onPart, no quiet limit) still resolves, parts dropped', async () => {
    script.echo = (_m, post) => { post({ part: 1 }); post({ done: true, ok: 1 }); };
    const r = watch(/** @type {any} */ (searchWorker()).request('echo'));
    await vi.advanceTimersByTimeAsync(0);
    expect(r.state).toEqual({ value: expect.objectContaining({ done: true, ok: 1 }) });
  });

  it('a request on a worker that is gone is refused at once', async () => {
    const c = /** @type {any} */ (searchWorker());
    await vi.advanceTimersByTimeAsync(0);
    made.onerror();
    const r = watch(c.request('echo', {}));
    await vi.advanceTimersByTimeAsync(0);
    expect(r.state).toEqual({ error: 'search worker gone' });
  });

  it('a part the caller cannot take ends only its request', async () => {
    script.boom = (_m, post) => post({ part: 1 });
    const r = watch(/** @type {any} */ (searchWorker()).request('boom', {}, () => { throw new Error('cannot take it'); }, 20000));
    await vi.advanceTimersByTimeAsync(0);
    expect(r.state).toEqual({ error: 'cannot take it' });
    expect(made.terminated, 'the worker itself is not given up').toBe(false);
    expect(searchWorker()).not.toBeNull();
  });

  it('messages with no data or an unknown id are ignored', async () => {
    searchWorker();
    await vi.advanceTimersByTimeAsync(0);
    made.onmessage({});
    made.onmessage({ data: undefined });
    made.onmessage({ data: { id: 424242, done: true } });
    expect(made.terminated).toBe(false);
    expect(searchWorker()).not.toBeNull();
  });
});

describe('a page that cannot have a worker', () => {
  it('no Worker constructor at all → null', () => {
    vi.stubGlobal('Worker', undefined);
    expect(searchWorker()).toBeNull();
  });

  it('a Worker constructor that throws → null, and off for the session', async () => {
    class BoomWorker { constructor() { throw new Error('no workers here'); } }
    vi.stubGlobal('Worker', BoomWorker);
    expect(searchWorker()).toBeNull();
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(searchWorker()).toBeNull();
  });
});

describe('more ways a worker is given up', () => {
  it('a message that cannot be read gives the worker up', async () => {
    searchWorker();
    await vi.advanceTimersByTimeAsync(0);
    made.onmessageerror();
    expect(made.terminated).toBe(true);
    expect(searchWorker()).toBeNull();
  });

  it('a hello answered after the worker was already given up does not count as ran', async () => {
    searchWorker();
    await Promise.resolve(); // the hello answer lands; its .then is queued behind this
    made.onerror(); // given up before that .then runs
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(searchWorker(), 'never counted as ran: no comeback').toBeNull();
  });

  it('a stale quiet timer from before a reset does not fail the next worker', async () => {
    script.restore = () => {};
    const c = /** @type {any} */ (searchWorker());
    watch(c.request('restore', {}, () => {}, 20000));
    resetSearchWorker();
    const again = searchWorker();
    expect(again).not.toBeNull();
    await vi.advanceTimersByTimeAsync(30000);
    expect(made.terminated, 'the new worker survives the old request timer').toBe(false);
    expect(searchWorker()).not.toBeNull();
  });
});
