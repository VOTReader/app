// @ts-nocheck
/* The Undo of a merge or a Replace, and the photos in the kept place (stores/journal-media-store.js, TWO PLACES; 2026-12-27): an older
   build that took the copy could not see them, so its list of what the phone held is short of them. */
import { describe, it, expect, afterEach } from 'vitest';
import { takeMergeUndo, applyMergeUndo } from './merge-undo.js';

const idb = { get: async () => undefined, put: async () => {}, delete: async () => {} };
const media = (...ids) => ({ ids, allIds: async () => ids.slice(), delete: async (id) => { ids.splice(ids.indexOf(id), 1); } });
const older = { token: '1790000000000:q3k8', at: 1790000000000, names: [], pre: {}, mediaBefore: ['a'], votes: null };

describe('Undo and the kept photos', () => {
  afterEach(() => { delete navigator.storageBuckets; });

  it('a copy that an older build took deletes no photo where there is a kept place: what it did not list, it may not have seen', async () => {
    navigator.storageBuckets = {};
    const m = media('a', 'kept', 'merged');
    await applyMergeUndo(older, { idb, mediaStore: m });
    expect(m.ids).toEqual(['a', 'kept', 'merged']);              // what the merge brought is named by no entry now: the weekly sweep has it
  });

  it('a copy of this build saw both places: what the merge brought goes again, at once', async () => {
    navigator.storageBuckets = {};
    const m = media('a', 'kept');
    const copy = await takeMergeUndo([], { idb, mediaStore: m }, 1790000000000);
    m.ids.push('merged');
    await applyMergeUndo(copy, { idb, mediaStore: m });
    expect(m.ids).toEqual(['a', 'kept']);
    expect(copy.mediaBefore).toEqual(['a', 'kept']);
  });

  it('in a browser with no such place an older copy works as it always did', async () => {
    const m = media('a', 'merged');
    await applyMergeUndo(older, { idb, mediaStore: m });
    expect(m.ids).toEqual(['a']);
  });
});
