// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { defaultList, registerReadingList, readingListOf, readingOf, listIsOver, stepFrom, turnPatch, WAY_KEPT, openPatch, returnPatch, pageKey, placeOfTab, tabNavOf, setReadingHost, openReadingList, returnToReadingList } from './reading-list.js';
import { turnPage, setPageEngine } from './page-turn.js';
import { placeKey, placeOfKey } from './reading-order.js';

const P = (/** @type {string} */ k) => /** @type {any} */ (placeOfKey(k));
const DAYS = { 6: ['genesis:16', 'genesis:17', 'volume-one:chosen-by-god'], 7: ['genesis:18', 'psalms:1'] };
const ends = vi.fn();
const day = (/** @type {number} */ n) => {
  const at = (/** @type {any} */ p) => DAYS[n].indexOf(placeKey(p));
  return {
    id: 'plan:r1:' + n, Bar: () => null, onEnd: ends,
    next: (/** @type {any} */ p) => { const i = at(p); if (p.kind === 'plan-end') return DAYS[n + 1] ? { place: P(DAYS[n + 1][0]), list: 'plan:r1:' + (n + 1) } : null; return i < 0 ? null : DAYS[n][i + 1] ? P(DAYS[n][i + 1]) : { kind: 'plan-end', runId: 'r1', day: n }; },
    prev: (/** @type {any} */ p) => { const i = at(p); return i > 0 ? P(DAYS[n][i - 1]) : null; },
    position: (/** @type {any} */ p) => ({ at: at(p) + 1, of: DAYS[n].length }),
  };
};
const tab = (/** @type {any} */ o) => ({ screen: 'home', bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, fromLetterStack: [], navOrigin: null, searchOrigin: null, ...o });
const inPlan = () => ({ ...tab({ screen: 'reading-plans' }), ...openPatch(tab({ screen: 'reading-plans' }), 'plan:r1:6', P('genesis:16')) });

beforeEach(() => { registerReadingList('plan', (id) => { const [, run, d] = id.split(':'); return run === 'r1' && DAYS[Number(d)] ? day(Number(d)) : null; }); setPageEngine(null); setReadingHost(null); });

describe('no list: the reading order', () => {
  it('an old tab without the fields reads on in order', () => {
    const r = readingOf(tab({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 50 }));
    expect(r.list).toBe(defaultList); expect(r.bar).toBe(null); expect(r.page).toEqual({ place: P('genesis:50'), list: null });
    expect(placeKey(stepFrom(r.page, 'next').place)).toBe('exodus:1');
    expect(stepFrom({ place: P('genesis:1'), list: null }, 'prev')).toBe(null);
  });
  it('a screen that is not a page has no neighbours', () => { expect(readingOf(tab({ screen: 'home' })).page).toBe(null); expect(stepFrom(null, 'next')).toBe(null); });
  it('after a link and two turned pages, the way back is still the letter he came from', () => {
    let t = tab({ screen: 'bible-ch', bookId: 'john', chapterNum: 3, fromLetterStack: [{ sourceScreen: 'home' }, { sourceScreen: 'vot-letter', sourceLetterId: 'x', sourceFootnote: '4', destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3 } }] });
    const turn = (/** @type {any} */ way) => { t = { ...t, ...turnPatch(t, stepFrom(readingOf(t).page, way)) }; return t.fromLetterStack[1]; };
    expect(turn('next')).toMatchObject({ sourceLetterId: 'x', sourceFootnote: '4', turned: 1, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 4 } });
    expect(turn('next')).toMatchObject({ sourceLetterId: 'x', turned: 2, destSnapshot: { chapterNum: 5 } });
    turn('prev'); expect(turn('prev'), 'on the page the link opened again').toMatchObject({ turned: 0, destSnapshot: { chapterNum: 3 } });
    expect(t.fromLetterStack[0]).toEqual({ sourceScreen: 'home' });
  });
  it('reading on for good leaves it behind, but not where the audio turns the pages', () => {
    const on = (/** @type {boolean} */ keep) => { let t = tab({ screen: 'bible-ch', bookId: 'psalms', chapterNum: 1, fromLetterStack: [{ sourceScreen: 'vot-letter', destSnapshot: { screen: 'bible-ch', bookId: 'psalms', chapterNum: 1 } }] });
      let n = 0; for (; n < WAY_KEPT + 5; n++) { const p = turnPatch(t, stepFrom(readingOf(t).page, 'next'), keep); if (!p.fromLetterStack) break; t = { ...t, ...p }; } return n; };
    expect(on(false)).toBe(WAY_KEPT); expect(on(true)).toBe(WAY_KEPT + 5);
  });
  it('an entry for another page than this one is not carried', () => {
    const t = tab({ screen: 'bible-ch', bookId: 'john', chapterNum: 3, fromLetterStack: [{ sourceScreen: 'vot-letter', destSnapshot: { screen: 'bible-ch', bookId: 'mark', chapterNum: 1 } }] });
    expect(turnPatch(t, stepFrom(readingOf(t).page, 'next')).fromLetterStack).toBe(undefined);
  });
  it('an id whose list is gone, or of a kind nobody gives, is no list', () => {
    expect(readingListOf('plan:gone:1')).toBe(null); expect(readingListOf('songs:1')).toBe(null);
    const t = { ...inPlan(), listId: 'plan:gone:1' };
    expect(readingOf(t).list).toBe(defaultList); expect(listIsOver(t)).toBe(true);
  });
});

describe('a plan day', () => {
  it('opens in the list, with its bar, and one way back', () => {
    const t = inPlan(); const r = readingOf(t);
    expect(r.inList).toBe(true); expect(r.bar && r.bar.id).toBe('plan:r1:6'); expect(listIsOver(t)).toBe(false);
    expect(t.fromLetterStack).toHaveLength(1); expect(t.fromLetterStack[0].sourceScreen).toBe('reading-plans');
  });
  it('turns through the day, onto its end page, and into the next day, the way back carried along', () => {
    let t = inPlan(); const seen = [];
    for (let i = 0; i < 4; i++) { const to = stepFrom(readingOf(t).page, 'next'); seen.push(pageKey(to)); t = { ...t, ...turnPatch(t, to) }; expect(readingOf(t).inList).toBe(true); expect(t.fromLetterStack).toHaveLength(1); }
    expect(seen).toEqual(['plan:r1:6/genesis:17', 'plan:r1:6/volume-one:chosen-by-god', 'plan:r1:6/plan-end:r1:6', 'plan:r1:7/genesis:18']);
    expect(t.fromLetterStack[0]).toMatchObject({ sourceScreen: 'reading-plans', destSnapshot: { screen: 'bible-ch', bookId: 'genesis', chapterNum: 18 } });
  });
  it('its end page is an ordinary page: a screen, and a place that comes back from the tab', () => {
    const p = { kind: 'plan-end', runId: 'r1', day: 6 };
    expect(tabNavOf(/** @type {any} */ (p))).toMatchObject({ screen: 'plan-end', letterId: 'plan-end:r1:6' });
    expect(placeOfTab(tab({ screen: 'plan-end', letterId: 'plan-end:r1:6' }))).toEqual(p);
  });
  it('a link opened from it is a side trip: the bar stays, its pages read on in order, and one call goes back', () => {
    const t = inPlan();
    const side = { ...t, screen: 'vot-one-letter', bookId: null, chapterNum: null, letterId: 'chosen-by-god', fromLetterStack: [...t.fromLetterStack, { sourceScreen: 'bible-ch', sourceBookId: 'genesis', sourceChapterNum: 16, destSnapshot: { screen: 'vot-one-letter', letterId: 'chosen-by-god' } }] };
    const r = readingOf(side);
    expect(r).toMatchObject({ inList: false, sideTrip: true }); expect(r.bar && r.bar.id).toBe('plan:r1:6'); expect(r.list).toBe(defaultList); expect(listIsOver(side)).toBe(false);
    const on = { ...side, ...turnPatch(side, stepFrom(r.page, 'next')) };
    expect(readingOf(on)).toMatchObject({ sideTrip: true, far: false });
    const deeper = { ...on, screen: 'bible-ch', letterId: null, bookId: 'john', chapterNum: 3, fromLetterStack: [...on.fromLetterStack, { sourceScreen: 'vot-one-letter', sourceLetterId: on.letterId, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3 } }] };
    expect(readingOf(deeper), 'two Backs from the plan').toMatchObject({ sideTrip: true, far: true });
    const back = { ...on, ...returnPatch(on) };
    expect(readingOf(back).inList).toBe(true); expect(back.fromLetterStack).toHaveLength(1);
  });
  it('a detour that leads back keeps it; reading elsewhere ends it', () => {
    const t = inPlan();
    expect(listIsOver({ ...t, screen: 'scripture-web', navOrigin: { screen: 'bible-ch', bookId: 'genesis', chapterNum: 16, returnOrigin: null } })).toBe(false);
    expect(listIsOver({ ...t, screen: 'search', searchOrigin: { screen: 'bible-ch', bookId: 'genesis', chapterNum: 16 } })).toBe(false);
    expect(listIsOver({ ...t, screen: 'home', fromLetterStack: [] })).toBe(true);
    expect(listIsOver({ ...t, screen: 'bible-ch', bookId: 'john', chapterNum: 1, fromLetterStack: [] })).toBe(true);
  });
  it('the same chapter in a plan and out of one are two pages', () => { expect(pageKey({ place: P('genesis:16'), list: 'plan:r1:6' })).not.toBe(pageKey({ place: P('genesis:16'), list: null })); });
});

describe('the calls, on the tab on screen', () => {
  it('open, turn and side trip change the tab, one patch each', () => {
    let t = tab({ screen: 'reading-plans' }); let n = 0;
    const reopen = vi.fn();
    setReadingHost({ tab: () => t, patch: (p) => { n++; t = { ...t, ...(typeof p === 'function' ? p(t) : p) }; }, reopen });
    const id = () => readingOf(t).list.id; expect(id()).toBe(''); expect(turnPage('next')).toBe(false);
    openReadingList('plan:r1:6', P('genesis:16')); expect(id()).toBe('plan:r1:6');
    expect(turnPage('next')).toBe(true); expect(t.chapterNum).toBe(17); expect(turnPage('prev')).toBe(true); expect(turnPage('prev')).toBe(false);
    t = { ...t, screen: 'bible-ch', bookId: 'john', chapterNum: 3, fromLetterStack: [...t.fromLetterStack, { sourceScreen: 'bible-ch', sourceBookId: 'genesis', sourceChapterNum: 16, sourceSheet: { tab: 'related' }, destSnapshot: { screen: 'bible-ch', bookId: 'john', chapterNum: 3 } }] };
    returnToReadingList(); expect(t).toMatchObject({ bookId: 'genesis', chapterNum: 16 }); expect(n).toBe(4);
    expect(reopen.mock.calls.map(([e]) => e.sourceSheet)).toEqual([{ tab: 'related' }]);   // the verse's sheet it was opened from
  });
  it('the engine, once up, does the turning', () => { const turn = vi.fn(() => true); setPageEngine({ turn }); expect(turnPage('prev')).toBe(true); expect(turn).toHaveBeenCalledWith('prev'); });
});
