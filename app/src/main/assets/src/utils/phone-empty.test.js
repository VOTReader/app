// @ts-nocheck — the stores are free-var globals (bundle-b)
/* 2026-12-22: a phone with nothing of the reader's on it is led to the restore, and a restore there asks nothing.
   Both rest on "nothing": one highlight, one liked song, one letter marked read, or a store that has not loaded yet,
   and the phone is not empty. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MADE_STORES, phoneIsEmpty, storesHoldNothing } from './phone-empty.js';

/** What a phone holds after the first start and one letter (dumped from Chrome, 2026-12-22). */
const fresh = () => ({
  'vot-annotations': {}, 'vot-notes': {}, 'vot-bookmarks': [], 'vot-links': [], 'vot-reading-plans': [], 'vot-notebooks': { list: [] },
  'vot-journal': { list: [] }, 'vot-journal-notebooks': { list: [] }, 'vot-journal-index': {}, 'vot-journal-stats': {}, 'vot-audio-library': {},
  'vot-history': [{ key: 'lt:chosen-by-god' }], 'vot-state': { readItems: {}, lastReadLetterMap: { one: 'chosen-by-god' }, tabs: [{}], settings: { fontScale: '1.3' } },
});

describe('storesHoldNothing', () => {
  it('a phone after its first letter holds nothing the reader made', () => {
    expect(storesHoldNothing(fresh())).toBe(true);
  });

  it('one thing in any store the reader fills, and it does', () => {
    const one = { 'vot-annotations': { 'John 3:16': [{ id: 'a' }] }, 'vot-notes': { n: { body: 'x' } }, 'vot-notebooks': { list: [{}] }, 'vot-journal': { list: [{}] },
      'vot-journal-notebooks': { list: [{}] }, 'vot-audio-library': { songSaved: ['s'] } };
    for (const k of MADE_STORES) expect(storesHoldNothing({ ...fresh(), [k]: one[k] || [{}] }), k).toBe(false);
    const read = fresh(); read['vot-state'].readItems = { 'vol:one:chosen-by-god': 1 };
    expect(storesHoldNothing(read)).toBe(false);
  });

  it('a disk that was not read says nothing', () => {
    expect(storesHoldNothing({})).toBe(false);
    expect(storesHoldNothing(null)).toBe(false);
  });
});

describe('phoneIsEmpty', () => {
  const NAMES = ['AnnotationStore', 'BookmarkStore', 'JournalStore', 'NoteStore', 'LinkStore', 'StateStore'];
  const saved = {};
  const store = (v, ready = true) => ({ raw: () => v, get: () => v, isReady: () => ready });
  beforeEach(() => {
    for (const n of NAMES) saved[n] = globalThis[n];
    Object.assign(globalThis, { AnnotationStore: store({}), BookmarkStore: store([]), JournalStore: store({ list: [] }), NoteStore: store({}), LinkStore: store([]), StateStore: store({ readItems: {} }) });
  });
  afterEach(() => { for (const n of NAMES) { if (saved[n] === undefined) delete globalThis[n]; else globalThis[n] = saved[n]; } });

  it('all loaded, all empty', () => { expect(phoneIsEmpty()).toBe(true); });
  it('not with a link, a read mark, or a store still loading', () => {
    globalThis.LinkStore = store([{}]); expect(phoneIsEmpty()).toBe(false);
    globalThis.LinkStore = store([]); globalThis.StateStore = store({ readItems: { a: 1 } }); expect(phoneIsEmpty()).toBe(false);
    globalThis.StateStore = store({}, false); expect(phoneIsEmpty()).toBe(false);
    globalThis.StateStore = store({}); globalThis.NoteStore = store({}, false); expect(phoneIsEmpty()).toBe(false);
  });
});
