// @ts-nocheck: the App's globals stand in
/* A letter The Holy Days gathers from another collection has one read mark (12-25): "Unleavened" read in Volume Three was "Not
   read yet" under Regarding The Holy Days. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { twinRead, useOneReadMark, withTwins } from './use-one-read-mark.js';
import { twinKeys } from '../utils/reading-order.js';
import { COL_BY_KEY, COL_BY_READ_KEY } from '../data/scripture-resolution.js';
import { countedReads } from '../utils/read-kind.js';

const key = (bid, cid) => 'v1:' + bid + ':' + cid;
/** useReadProgress as far as this hook asks it. */
function useMarks(saved) {
  const [readItems, set] = React.useState(saved);
  React.useEffect(() => { window.__votAudioListened = (vol, id) => set((p) => ({ ...p, [key(COL_BY_KEY.get(vol).readKey, id)]: 1 })); return () => { window.__votAudioListened = null; }; }, []);
  return {
    readItems, getReadKey: key, isRead: (b, c) => !!readItems[key(b, c)], clearAllProgress: () => set({}),
    markRead: (b, c) => set((p) => ({ ...p, [key(b, c)]: (Number(p[key(b, c)]) || 0) + 1 })),
    unmarkRead: (b, c) => { unmarked(b, c); set((p) => { const n = { ...p }; delete n[key(b, c)]; return n; }); },
    clearReadForBook: (b) => set((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith('v1:' + b + ':')))),
  };
}
function useBoth(saved) { const own = useMarks(saved); return { own, ...useOneReadMark(own) }; }
const use = (saved = {}) => renderHook(useBoth, { initialProps: saved });
const noteRead = vi.fn(), clearProgress = vi.fn(), unmarked = vi.fn();
beforeEach(() => { unmarked.mockClear(); noteRead.mockClear(); clearProgress.mockClear(); globalThis.ReadingPlanStore = { get: () => null, noteRead }; globalThis.ReadingStatsStore = { clearProgress }; });
afterEach(() => { delete globalThis.ReadingPlanStore; delete globalThis.ReadingStatsStore; });

describe('the pairs', () => {
  it('are the sixteen the Scripture Web\u2019s own file has, both ways', () => {
    const { mirrors } = new Function(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../data/verse-cites.js'), 'utf8') + ';return VERSE_CITES;')();
    const said = Object.fromEntries([...twinKeys()].filter(([a]) => a.startsWith('holy-days:')).map((p) => p.map((k) => {
      const i = k.indexOf(':'); return COL_BY_READ_KEY.get(k.slice(0, i)).volKey + '/' + k.slice(i + 1);
    })));
    expect(said).toEqual(mirrors);
    for (const [a, b] of twinKeys()) expect(twinKeys().get(b)).toBe(a);
  });
});

describe('useOneReadMark', () => {
  it('read in Volume Three it is read in The Holy Days, and the other way round; nothing is stored twice', () => {
    const { result } = use();
    act(() => result.current.markRead('volume-three', 'unleavened'));
    expect(result.current.isRead('holy-days', 'unleavened')).toBe(true);
    expect(Object.keys(result.current.own.readItems)).toEqual(['v1:volume-three:unleavened']);
    act(() => result.current.markRead('holy-days', 'pentecost'));
    expect(result.current.isRead('volume-six', 'pentecost')).toBe(true);
    expect(Object.keys(countedReads(result.current.readItems)), 'two letters, not four').toHaveLength(2);
  });

  it('marks made before this are both there, and the times read in either are added', () => {
    const { result } = use({ 'v1:holy-days:atonement': true, 'v1:letters-timothy:atonement': 2, 'v1:genesis:1': 1 });
    expect(result.current.readItems['v1:letters-timothy:atonement']).toBe(3);
    expect(result.current.readItems['v1:holy-days:atonement']).toBe(3);
    expect(result.current.readItems['v1:genesis:1']).toBe(1);
  });

  it('a mark taken off is off in both, and so is a collection\u2019s progress when it is cleared', () => {
    const { result } = use({ 'v1:volume-three:unleavened': 1, 'v1:holy-days:keep-the-passover': 1, 'v1:volume-three:other': 1 });
    act(() => result.current.unmarkRead('holy-days', 'unleavened'));
    expect(result.current.isRead('volume-three', 'unleavened')).toBe(false);
    act(() => result.current.clearReadForBook('volume-three'));
    expect(result.current.own.readItems).toEqual({});
  });

  it('clearing a collection leaves the place in the other copy of a letter nobody finished (12-25)', () => {
    const { result } = use({ 'v1:holy-days:keep-the-passover': 1 });
    act(() => result.current.clearReadForBook('holy-days'));
    expect(unmarked).not.toHaveBeenCalled();   // "Unleavened" half read in Volume Three: its place is dropped with a mark taken off
    expect(result.current.own.readItems).toEqual({});
  });

  it('a recording heard to its end counts for both', () => {
    const { result } = use();
    act(() => window.__votAudioListened('three', 'unleavened'));
    expect(result.current.isRead('holy-days', 'unleavened')).toBe(true);
    expect(noteRead).toHaveBeenCalledWith('holy-days', 'unleavened', undefined, { twin: 'volume-three:unleavened' });
  });

  it('a plan hears of the other copy as of a page read outside it; its half-read place goes', () => {
    const { result } = use();
    act(() => result.current.markRead('volume-two', 'do-this-in-remembrance', { words: 9, activeMs: 9 }));
    expect(noteRead.mock.calls).toEqual([['holy-days', 'do-this-in-remembrance-of-me', undefined, { twin: 'volume-two:do-this-in-remembrance' }]]);   // no run named: the plan's switch decides
    expect(clearProgress).toHaveBeenCalledWith('v1:holy-days:do-this-in-remembrance-of-me');
    noteRead.mockClear();
    act(() => result.current.markRead('genesis', 1));
    expect(noteRead).not.toHaveBeenCalled();
  });

  it('a collection says whether clearing it clears a letter elsewhere too', () => {
    const items = withTwins({ 'v1:volume-three:unleavened': 1, 'v1:volume-one:x': 1 });
    expect(['volume-three', 'holy-days', 'volume-one', 'volume-two'].map((bid) => twinRead(items, bid))).toEqual([true, true, false, false]);
  });

  it('nothing read of them: the marks are handed on as they are', () => {
    const items = { 'v1:genesis:1': 1 };
    expect(withTwins(items)).toBe(items);
  });
});

describe('a plan that counts only its own reading', () => {
  it('is not ticked by the copy read elsewhere; one that counts everything is', async () => {
    await import('fake-indexeddb/auto');
    const { ReadingPlanStore } = await import('../stores/reading-plan-store.js');
    const { newRun } = await import('../data/plan-engine.js');
    ReadingPlanStore._resetForTests({ forceLoaded: true });
    globalThis.ReadingPlanStore = ReadingPlanStore;
    const made = (countAnywhere) => ({ ...newRun({ plan: 'x', tracks: [{ kind: 'letters', by: 'count', items: [{ k: 'holy-days:unleavened', w: 9, t: 'Unleavened' }, { k: 'holy-days:pentecost', w: 9, t: 'Pentecost' }] }], pace: { mode: 'days', n: 2 } }, new Date()), id: 'r' + countAnywhere, countAnywhere });
    ReadingPlanStore.put(made(true)); ReadingPlanStore.put(made(false));
    const { result } = use();
    act(() => result.current.markRead('volume-three', 'unleavened'));
    expect(Object.keys(ReadingPlanStore.get('rtrue').ticks)).toEqual(['holy-days:unleavened']);
    expect(Object.keys(ReadingPlanStore.get('rfalse').ticks)).toEqual([]);
    expect(Object.keys(ReadingPlanStore.get('rfalse').own)).toEqual(['holy-days:unleavened']);   // it offers to count it
  });

  it('with both copies in it, the one read in the plan is no reading on one\u2019s own of the other (12-25)', async () => {
    await import('fake-indexeddb/auto');
    const { ReadingPlanStore } = await import('../stores/reading-plan-store.js');
    const { newRun, tickItem } = await import('../data/plan-engine.js');
    ReadingPlanStore._resetForTests({ forceLoaded: true });
    globalThis.ReadingPlanStore = ReadingPlanStore;
    const now = new Date(), items = ['volume-three:unleavened', 'volume-one:x', 'holy-days:unleavened'].map((k) => ({ k, w: 9, t: k }));
    ReadingPlanStore.put({ ...newRun({ plan: 'x', tracks: [{ kind: 'letters', by: 'count', items }], pace: { mode: 'days', n: 3 } }, now), id: 'both', countAnywhere: false });
    ReadingPlanStore.put(tickItem(ReadingPlanStore.get('both'), 'volume-three:unleavened', '2026-12-25', now.getTime()));   // checked off in the plan
    const { result } = use();
    act(() => result.current.markRead('volume-three', 'unleavened'));
    expect(Object.keys(ReadingPlanStore.get('both').ticks)).toEqual(['volume-three:unleavened']);
    expect(ReadingPlanStore.get('both').own || {}).toEqual({});
  });
});
