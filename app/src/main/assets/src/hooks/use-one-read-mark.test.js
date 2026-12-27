// @ts-nocheck: the App's globals stand in
/* A letter The Holy Days gathers from another collection has one read mark (12-25): "Unleavened" read in Volume Three was "Not
   read yet" under Regarding The Holy Days. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { twinRead, useOneReadMark, withTwins } from './use-one-read-mark.js';
import { useMarkAsRead, useReadProgress } from './useMarkAsRead.js';
import { useReadTracker } from './use-read-tracker.js';
import { openReading, planDayList, setPlanHost, toggleCheck } from '../utils/plan-mode.js';
import { registerReadingList, setReadingHost } from '../utils/reading-list.js';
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
beforeEach(() => { unmarked.mockClear(); noteRead.mockClear(); clearProgress.mockClear(); globalThis.ReadingPlanStore = { get: () => null, all: () => [], active: () => [], noteRead }; globalThis.ReadingStatsStore = { clearProgress }; });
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

describe('"Undo" beside "Read", and the reading plans (2026-12-27)', () => {
  const KEY = 'volume-three:unleavened', TWIN = 'holy-days:unleavened';
  afterEach(() => { setPlanHost(null); setReadingHost(null); });

  /** The real marks and the real store. Four plans hold the letter in one copy or the other; two of them count only what is read in them. */
  async function plans(saved = {}) {
    await import('fake-indexeddb/auto');
    const { ReadingPlanStore } = await import('../stores/reading-plan-store.js');
    const { newRun } = await import('../data/plan-engine.js');
    ReadingPlanStore._resetForTests({ forceLoaded: true });
    globalThis.ReadingPlanStore = ReadingPlanStore;
    const put = (id, countAnywhere, keys, extra = {}) => ReadingPlanStore.put({ ...newRun({ plan: 'x', tracks: [{ kind: 'letters', by: 'count', items: keys.map((k) => ({ k, w: 9, t: k })) }], pace: { mode: 'days', n: keys.length } }, new Date()), id, countAnywhere, ...extra });
    for (const [id, k, countAnywhere] of [['all', KEY, true], ['allTwin', TWIN, true], ['own', KEY, false], ['ownTwin', TWIN, false]]) put(id, countAnywhere, [k, 'volume-one:x']);
    const { result } = renderHook(() => useOneReadMark(useReadProgress({ savedReadItems: saved, markAsReadEnabled: true })));
    const mark = (bid, cid) => act(() => result.current.markRead(bid, cid)), undo = (bid, cid) => act(() => result.current.unmarkRead(bid, cid));
    setPlanHost({ isRead: (b, c) => result.current.isRead(b, c), markRead: (b, c) => result.current.markRead(b, c), unmarkRead: (b, c) => result.current.unmarkRead(b, c) });
    /** What each plan says: its checks, then what it says he read on his own. */
    const told = () => ReadingPlanStore.all().map((r) => [r.id, ...Object.keys(r.ticks), ...Object.keys(r.own || {}).map((k) => '(' + k + ')')].join(' '));
    return { result, told, put, mark, undo, store: ReadingPlanStore };
  }
  const TOLD = ['all ' + KEY, 'allTwin ' + TWIN, 'own (' + KEY + ')', 'ownTwin (' + TWIN + ')'], NOTHING = ['all', 'allTwin', 'own', 'ownTwin'];

  it('a letter marked read by a slip and taken back is read in no plan, whichever copy the plan holds', async () => {
    const { told, mark, undo } = await plans();
    mark('volume-three', 'unleavened');
    expect(told()).toEqual(TOLD);
    undo('volume-three', 'unleavened');
    expect(told()).toEqual(NOTHING);
    act(() => window.__votAudioListened('three', 'unleavened'));
    expect(told()).toEqual(TOLD);
    undo('holy-days', 'unleavened');
    expect(told()).toEqual(NOTHING);
  });

  it('a check put on and taken off again in one plan is taken off in the others it told', async () => {
    const { told } = await plans();
    act(() => toggleCheck('own', KEY));
    expect(told()).toEqual(['all ' + KEY, 'allTwin ' + TWIN, 'own ' + KEY, 'ownTwin (' + TWIN + ')']);
    act(() => toggleCheck('own', KEY));
    expect(told()).toEqual(NOTHING);
  });

  it('leaves a check made in the plan: read there, or put on again there since', async () => {
    const { told, mark, undo } = await plans();
    registerReadingList('plan', planDayList);
    let tab = { screen: 'reading-plans', fromLetterStack: [] };
    setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
    openReading('all', 0, KEY);
    mark('volume-three', 'unleavened');   // the read detector, on the plan's own page
    setReadingHost(null);
    act(() => toggleCheck('allTwin', TWIN));
    act(() => toggleCheck('allTwin', TWIN));
    undo('volume-three', 'unleavened');
    expect(told()).toEqual(['all ' + KEY, 'allTwin ' + TWIN, 'own', 'ownTwin']);
  });

  it('a plan the slip had ended goes on, and what he read on his own days ago is not read either', async () => {
    const { store, put, mark, undo } = await plans({ 'v1:genesis:2': 1 });
    put('last', true, ['genesis:1']); put('old', false, ['genesis:2', 'genesis:3'], { own: { 'genesis:2': '2026-12-01', 'genesis:3': '2026-12-02' } });
    mark('genesis', 1);
    expect(store.get('last').status).toBe('finished');
    undo('genesis', 1); undo('genesis', 2);
    expect(store.get('last')).toMatchObject({ ticks: {}, status: 'running' });
    expect(store.get('old').own).toEqual({ 'genesis:3': '2026-12-02' });
  });

  it('a chapter of the Study Bible\u2019s Matthew is taken back in a plan of the Bible\u2019s', async () => {
    const { result, store, put, mark, undo } = await plans();
    put('nt', true, ['matthew-plain:5', 'matthew-plain:6']);
    mark('matthew', 5);
    expect(Object.keys(store.get('nt').ticks)).toEqual(['matthew-plain:5']);
    undo('matthew', 5);
    expect(store.get('nt').ticks).toEqual({});
    // A recording of the Bible's marks both pages: "Mark not read" on the Study Bible's leaves the Bible's read, and its check.
    act(() => window.__votAudioListened('bible-brm-kjv', 'matthew', 5));
    undo('matthew', 5);
    expect([result.current.isRead('matthew-plain', 5), Object.keys(store.get('nt').ticks)]).toEqual([true, ['matthew-plain:5']]);
    undo('matthew-plain', 5);
    expect(store.get('nt').ticks).toEqual({});
    act(() => window.__votAudioListened('bible-tsot-matthew', 'matthew', 6));   // The Scriptures of Truth: the Study Bible's alone
    expect(Object.keys(store.get('nt').ticks)).toEqual(['matthew-plain:6']);
    undo('matthew', 6);
    expect(store.get('nt').ticks).toEqual({});
  });

  it('clearing a collection\u2019s marks leaves the plans as they are, the other copy\u2019s too', async () => {
    const { result, told, mark } = await plans();
    mark('volume-three', 'unleavened');
    act(() => result.current.clearReadForBook('volume-three'));
    expect(result.current.isRead('holy-days', 'unleavened')).toBe(false);
    expect(told()).toEqual(TOLD);
  });

  describe('with the page on the screen, where the read detector\u2019s seconds run on', () => {
    /** @type {any} */ let visit, el;
    /** The letter opened, the real detector on it: 40 words in each of `screens` screens. */
    function open(result, screens = 1) {
      el = document.body.appendChild(document.createElement('div'));
      const rect = (top, height) => ({ top, bottom: top + height, height, left: 0, right: 360, width: 360 });
      for (let s = 0; s < screens; s++) {
        const p = el.appendChild(document.createElement('p'));
        p.setAttribute('data-hl-key', String(s)); p.textContent = 'word '.repeat(40);
        p.getBoundingClientRect = () => rect(100 + 800 * s - el.scrollTop, 200);
      }
      Object.defineProperties(el, { clientHeight: { value: 800 }, scrollHeight: { value: 800 * screens } });
      el.getBoundingClientRect = () => rect(0, 800);
      globalThis.__scrollEl = el;
      const marks = (payload) => result.current.markRead('volume-three', 'unleavened', payload);
      visit = renderHook(() => { useMarkAsRead(true, marks, 'v1:' + KEY); useReadTracker({ current: el }, false, 'x'); });
      pass(2);
    }
    const pass = (s) => act(() => { vi.advanceTimersByTime(s * 1000); });
    const close = () => { visit.unmount(); el.remove(); globalThis.__scrollEl = null; globalThis.ReadingPlanStore.setSitting?.(null); };
    beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date', 'performance'] }); });
    afterEach(() => { close(); vi.useRealTimers(); });

    it('"Undo" stands while he stays where he is', async () => {
      const { result, told, mark, undo } = await plans();
      open(result);
      mark('volume-three', 'unleavened'); undo('volume-three', 'unleavened');
      undo('volume-three', 'another'); mark('volume-three', 'another');   // of another page: this one's stands
      pass(20);
      expect(result.current.isRead('volume-three', 'unleavened')).toBe(false);
      expect(told()).toEqual(NOTHING);
    });

    it('so does a check taken off in the plan he reads it in, and one on a letter read before', async () => {
      for (const saved of [{}, { ['v1:' + KEY]: 1 }]) {
        const { result, told, store } = await plans(saved);
        store.setSitting({ runId: 'own', keys: [KEY] });
        open(result);
        act(() => toggleCheck('own', KEY)); act(() => toggleCheck('own', KEY));
        pass(20);
        expect(told()[2]).toBe('own');
        expect(result.current.isRead('volume-three', 'unleavened')).toBe('v1:' + KEY in saved);
        close();
      }
    });

    it('it is read when he moves on through the page, opens it again, or marks it after all', async () => {
      const ways = {
        moves: () => { for (const y of [300, 800, 1600]) { el.scrollTop = y; el.dispatchEvent(new Event('scroll')); pass(2); } },
        again: (result) => { close(); open(result); },
        marks: (_result, mark) => mark('volume-three', 'unleavened'),
      };
      for (const [name, way] of Object.entries(ways)) {
        const { result, told, mark, undo } = await plans();
        open(result, 3);
        mark('volume-three', 'unleavened'); undo('volume-three', 'unleavened');
        way(result, mark);
        pass(20);
        expect([name, result.current.readItems['v1:' + KEY], ...told()]).toEqual([name, 1, ...TOLD]);
        close();
      }
    });
  });
});
