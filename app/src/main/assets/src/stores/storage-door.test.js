// @ts-nocheck — a stand-in frame and stand-in connections
/* The way back to the storage after the browser ended it (storage-door.js). The real thing, an iPhone's storage process ended under
   a page, is driven outside of vitest; here: whose storage the page asks after, how often a frame is made, and what is run again. */
import 'fake-indexeddb/auto';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { newDoor, onLive } from './storage-door.js';

const own = globalThis.indexedDB, ownCaches = Object.getOwnPropertyDescriptor(window, 'caches');
const frames = () => document.querySelectorAll('iframe');
const conn = () => ({ close: vi.fn() });
/** A frame with a storage of its own, as a browser's has (jsdom's has none). */
const giveFrames = (made) => {
  const of = new Map();
  vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(function () {
    if (!of.has(this)) { of.set(this, { indexedDB: { n: of.size }, caches: { n: of.size } }); made.push(of.get(this)); }
    return of.get(this);
  });
};

afterEach(async () => {
  await onLive(async () => conn(), () => {}, () => 0);           // the storage answers: the count of frames begins anew
  vi.restoreAllMocks();
  Object.defineProperty(window, 'indexedDB', { value: own, configurable: true, writable: true });
  if (ownCaches) Object.defineProperty(window, 'caches', ownCaches); else delete window.caches;
  frames().forEach((f) => f.remove());
});

describe('newDoor', () => {
  it('the page asks a new frame’s storage from then on, and whoever holds a blob is told', () => {
    const made = [], told = vi.fn(), db = conn();
    giveFrames(made);
    window.addEventListener('vot-new-door', told, { once: true });
    newDoor(db, own);
    expect(db.close).toHaveBeenCalled();
    expect(frames().length).toBe(1);
    expect(frames()[0].hidden).toBe(true);
    expect(window.indexedDB).toBe(made[0].indexedDB);
    expect(window.caches).toBe(made[0].caches);
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('databases that ended together share one frame; the next end makes another', () => {
    const made = [];
    giveFrames(made);
    newDoor(conn(), own);
    newDoor(conn(), own);                                        // the journal's photos, a moment later
    expect(frames().length).toBe(1);
    newDoor(conn(), made[0].indexedDB);                          // the storage process ended a second time
    expect(frames().length).toBe(2);
    expect(window.indexedDB).toBe(made[1].indexedDB);
  });

  it('a storage that is broken refuses every way in: a few frames, then one a minute, until it answers again', async () => {
    const made = [];
    giveFrames(made);
    for (let i = 0; i < 30; i++) newDoor(conn(), window.indexedDB);
    expect(frames().length).toBe(8);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
    for (let i = 0; i < 30; i++) newDoor(conn(), window.indexedDB);
    expect(frames().length).toBe(9);
    await onLive(async () => conn(), () => {}, () => 0);
    newDoor(conn(), window.indexedDB);
    newDoor(conn(), window.indexedDB);
    expect(frames().length).toBe(11);
  });

  it('no frame to be had, or one without a storage: the page keeps its own way, and nothing throws', () => {
    newDoor(conn(), own);                                        // jsdom's frame has no indexedDB
    expect(window.indexedDB).toBe(own);
    vi.spyOn(document.body, 'appendChild').mockImplementation(() => { throw new Error('no'); });
    expect(() => newDoor(conn(), own)).not.toThrow();
    expect(() => newDoor({ close() { throw new Error('gone'); } }, own)).not.toThrow();
  });
});

describe('onLive', () => {
  const named = (name, message = 'x') => Object.assign(new Error(message), { name });
  it('a connection found ended is given up, and the work runs once more on the next', async () => {
    for (const err of [named('InvalidStateError'), named('UnknownError', 'Connection to Indexed Database server lost. Refresh the page to try again')]) {
      const open = vi.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('new'), ended = vi.fn();
      const run = vi.fn((db) => { if (db === 'old') throw err; return db; });
      expect(await onLive(open, ended, run)).toBe('new');
      expect(ended).toHaveBeenCalledWith('old');
      expect(run).toHaveBeenCalledTimes(2);
    }
  });
  it('an open refused because the storage ended meanwhile is tried once more', async () => {
    const lost = named('UnknownError', 'Connection to Indexed Database server lost. Refresh the page to try again');
    const open = vi.fn().mockRejectedValueOnce(lost).mockResolvedValueOnce('new'), ended = vi.fn();
    expect(await onLive(open, ended, (db) => db)).toBe('new');
    expect(ended).not.toHaveBeenCalled();                          // there was no connection to give up
    const never = vi.fn().mockRejectedValue(lost);
    await expect(onLive(never, ended, (db) => db)).rejects.toBe(lost);
    expect(never).toHaveBeenCalledTimes(2);
  });
  it('a refusal is a refusal: a full disk, an aborted transaction, an unknown error run once', async () => {
    for (const err of [named('QuotaExceededError'), named('AbortError'), named('UnknownError', 'Internal error.'), null]) {
      const ended = vi.fn(), run = vi.fn(() => Promise.reject(err));
      await expect(onLive(async () => 'db', ended, run)).rejects.toBe(err);
      expect(run).toHaveBeenCalledTimes(1);
      expect(ended).not.toHaveBeenCalled();
    }
  });
  it('ended twice in a row: the second time is said', async () => {
    const err = named('InvalidStateError');
    await expect(onLive(async () => 'db', () => {}, () => { throw err; })).rejects.toBe(err);
  });
});
