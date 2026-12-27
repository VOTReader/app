// @ts-nocheck
/* plan-edit — what a plan has read stays as it was, day for day, when what it reads next changes. */
import { describe, it, expect } from 'vitest';
import FIX from '../stores/plan-runs-31a76523e.fixture.json';
import { changeContents, withNewLetters, withTail } from './plan-edit.js';
import { missedNote, planNow, settle } from './plan-now.js';
import { dayItems, runStatus, totalDays, planDays, pauseRun, newRun, markDay, againPace, changePace, hasEmptyDays, dayNum, dateOf, todayKey, tickItem } from '../data/plan-engine.js';
import { bibleItems, collectionItems, startPlan, wholeCollections } from '../data/plan-catalog.js';
import { picksOfRun, picksTracks, picksWhole, picksName } from '../data/plan-builder.js';

const NOW = new Date(FIX.now);
/** The plans as they were kept on 12-22, when Volume Seven still held a letter that has since left the app (12-25). */
const KEPT = Object.fromEntries(FIX.runs.map((r) => [r.id.slice(3), r]));
const R = Object.fromEntries(FIX.runs.map((r) => [r.id.slice(3), withNewLetters(r, NOW)]));
const clone = (x) => JSON.parse(JSON.stringify(x));
const keys = (run, a, b) => Array.from({ length: b - a }, (_, i) => dayItems(run, a + i).map((it) => it.k));
const all = (run) => run.tracks.flatMap((t) => t.items.map((it) => it.k));

/** A plan as if it had been started before some letters existed. @param {string[]} gone */
const without = (run, gone) => {
  const r = clone(run), day = runStatus(r, NOW).day;
  const tail = r.tracks.map((t) => ({ ...t, items: t.items.slice(t.items.findIndex((y) => y.k === dayItems(r, day)[0].k)).filter((it) => !gone.includes(it.k)) }));
  return withTail(r, day, tail, totalDays(r) - day, NOW);
};

describe('a new letter joins the plans that read its collection whole', () => {
  const last = (v) => collectionItems(v).at(-1).k;

  it('in its place, with every day read and today as they were', () => {
    const old = without(R.volumes, [last('seven'), last('two')]);
    expect(all(old)).not.toContain(last('seven'));
    const now = withNewLetters(old, NOW), day = runStatus(old, NOW).day;
    expect(all(now).slice().sort()).toEqual(all(R.volumes).slice().sort());
    expect(keys(now, 0, day + 1)).toEqual(keys(old, 0, day + 1));
    expect(all(now).indexOf(last('two')) - all(now).indexOf(collectionItems('two').at(-2).k)).toBe(1);
    expect(now.ticks).toEqual(old.ticks);
    expect(planNow(now, NOW).day).toBe(planNow(old, NOW).day);
    expect(withNewLetters(now, NOW)).toBe(now);
  });

  it('next, when its place has been read past', () => {
    const one = collectionItems('one').map((it) => it.k);
    let run = newRun({ plan: 'volumes', tracks: [{ kind: 'letters', by: 'words', items: R.volumes.tracks[0].items.filter((it) => it.k !== one[1]) }], pace: { mode: 'minutes', n: 5 } }, NOW);
    for (let d = 0; d < 3; d++) run = markDay(run, d, true, NOW);
    const now = withNewLetters(run, NOW), day = runStatus(run, NOW).day;
    expect(dayItems(now, day + 1).map((it) => it.k)).toContain(one[1]);
    expect(keys(now, 0, day + 1)).toEqual(keys(run, 0, day + 1));
  });

  it('never the letters a plan left out on purpose, never a plan that chose its letters one by one, never a finished one', () => {
    expect(withNewLetters(R.fromWhereIAm, NOW)).toBe(R.fromWhereIAm);
    for (const id of ['someLetters', 'mixedSide', 'finished', 'stopped', 'ontrack', 'credited', 'matthewStudy']) expect(withNewLetters(R[id], NOW)).toBe(R[id]);
    for (const id of ['volumes', 'collection', 'blessed', 'timothy', 'holyDays']) expect(withNewLetters(R[id], NOW)).toBe(R[id]);
  });

  it('a plan of the reader\'s own takes one in when it picked the collection whole', () => {
    const picks = [{ t: 'b', id: 'ruth', some: null }, { t: 'l', id: 'timothy', some: null }];
    const run = { ...startPlan('psalms', NOW), plan: 'custom', whole: picksWhole(picks) };
    expect(wholeCollections(run)).toEqual(['timothy']);
  });

  it('a letter gone from the app leaves the days ahead, unless it was read', () => {
    const run = clone(R.timothy);
    run.tracks[0].items[9] = { ...run.tracks[0].items[9], k: 'letters-timothy:no-such-letter' };
    const now = withNewLetters(run, NOW);
    expect(all(now)).not.toContain('letters-timothy:no-such-letter');
    expect(all(now).slice().sort()).toEqual(all(R.timothy).slice().sort());
  });

  it('so did the letter that left Volume Seven, from a plan kept while it was there: every other letter stays', () => {
    const left = 'volume-seven:my-anger-runs-deep', was = all(KEPT.volumes), day = runStatus(KEPT.volumes, NOW).day;
    expect(was).toContain(left);
    expect(all(R.volumes).slice().sort()).toEqual(was.filter((k) => k !== left).sort());
    expect(keys(R.volumes, 0, day + 1)).toEqual(keys(KEPT.volumes, 0, day + 1));
    expect(R.volumes.ticks).toEqual(KEPT.volumes.ticks);
  });

  it('one gone from today\'s readings leaves them, the rest of today as it was; and nothing is asked for twice: the app saves until nothing changes', () => {
    const run = clone(R.timothy), day = runStatus(run, NOW).day, k = dayItems(run, day)[0].k;
    for (const t of run.tracks) t.items = t.items.map((it) => (it.k === k ? { ...it, k: 'letters-timothy:no-such-letter' } : it));
    const now = withNewLetters(run, NOW);
    expect(all(now)).not.toContain('letters-timothy:no-such-letter');
    expect(all(now)).toContain(k);   // the letter in its place is new to the plan
    expect(withNewLetters(now, NOW)).toBe(now);
  });

  it('chosen one by one too: alone on its day it makes room for the next, last it lets the plan end', () => {
    const [a, b, c] = collectionItems('timothy'), gone = { ...b, k: 'letters-timothy:no-such-letter' };
    const plan = (items, n) => newRun({ plan: 'custom', tracks: [{ kind: 'letters', by: 'words', items }], pace: { mode: 'items', n } }, NOW);
    const days = (r) => keys(r, 0, totalDays(r)), saved = (r) => { const out = withNewLetters(r, NOW); expect(withNewLetters(out, NOW)).toBe(out); return settle(out, NOW); };
    expect(days(saved(plan([a, gone, c], 3)))).toEqual([[a.k, c.k]]);
    expect(days(saved(plan([gone, a, c], 1)))).toEqual([[a.k], [c.k]]);
    const last = saved(tickItem(plan([a, gone], 2), a.k, todayKey(NOW), 1));
    expect([last.status, last.finished, days(last)]).toEqual(['finished', todayKey(NOW), [[a.k]]]);
    const only = plan([gone], 1);
    expect(withNewLetters(only, NOW)).toBe(only);
  });
});

describe('What you read, changed on a running plan', () => {
  const change = (run, edit) => { const picks = edit(picksOfRun(run)); return changeContents(run, { name: picksName(picks), tracks: picksTracks(picks), share: 'side', whole: picksWhole(picks) }, NOW); };

  it('keeps the plan, its days read and its checks, and lays out the rest at the same pace', () => {
    const run = clone(R.missed3), day = runStatus(run, NOW).day;   // the Gospels, six days in
    const next = change(run, (p) => p.filter((x) => x.id !== 'mark').concat({ t: 'l', id: 'timothy', some: null }));
    expect([next.id, next.start, next.created]).toEqual([run.id, run.start, run.created]);
    expect(next.ticks).toEqual(run.ticks);
    expect(keys(next, 0, day)).toEqual(keys(run, 0, day));
    expect(runStatus(next, NOW).day).toBe(day);
    expect(all(next).some((k) => k.startsWith('mark:'))).toBe(false);
    expect(all(next).filter((k) => k.startsWith('letters-timothy:')).length).toBe(15);
    expect(next.name).toBe('Matthew, Luke and 2 more');
    const w = (r) => runStatus(r, NOW).perDay.words;
    expect(w(next) / w(run)).toBeGreaterThan(0.8);
    expect(w(next) / w(run)).toBeLessThan(1.25);
    expect(planDays(next).every((d) => d.parts.length > 0)).toBe(true);
  });

  it('keeps a finish date; keeps a pause; finishes when nothing is left', () => {
    const by = settle(clone(R.byDateMissed), NOW), more = change(by, (p) => p.concat({ t: 'b', id: 'jude', some: null }));
    expect(runStatus(more, NOW).projected).toBe(by.pace.date);
    const paused = change(pauseRun(clone(R.ontrack), NOW), (p) => p.filter((x) => x.id === 'genesis'));
    expect([paused.status, planNow(paused, NOW).state]).toEqual(['paused', 'paused']);
    const done = change(clone(R.partway), (p) => p.filter((x) => x.id === 'matthew-plain').map((x) => ({ ...x, some: [1, 2, 3, 4, 5, 6, 7, 8] })));
    expect(planNow(done, NOW).state).toBe('finished');
  });

  it('finished by taking out what is not read: on the day of the latest reading, whatever its place, and no reading is dated anew', () => {
    const d = (/** @type {number} */ n) => dateOf(dayNum(todayKey(NOW)) - n);
    let run = newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'words', items: [...bibleItems('ruth'), ...bibleItems('jonah')] }], pace: { mode: 'items', n: 1 } }, NOW);
    run = { ...run, start: d(9), ticks: { 'ruth:4': d(8), 'ruth:1': d(7), 'ruth:2': d(6), 'ruth:3': d(5) } };
    const done = change(run, (p) => p.filter((x) => x.id === 'ruth'));
    expect([done.status, done.finished, done.ticks]).toEqual(['finished', d(5), run.ticks]);
  });

  it('Ruth for Genesis, by a date seven weeks off: one a day and done sooner, no day without a reading', () => {
    const date = dateOf(dayNum(todayKey(NOW)) + 49);
    const run = newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'words', items: bibleItems('genesis') }], pace: { mode: 'by', date } }, NOW);
    const ruth = change(run, () => [{ t: 'b', id: 'ruth', some: null }]);
    expect(keys(ruth, 0, totalDays(ruth))).toEqual([1, 2, 3, 4].map((n) => ['ruth:' + n]));
    expect(ruth.pace).toEqual({ mode: 'by', date });
  });

  it('a finish date further off than one reading a day: one a day and done before it, and the date stands for what comes later', () => {
    const picks = (/** @type {string[]} */ ...ids) => () => ids.map((id) => ({ t: 'b', id, some: null })), later = (n) => new Date(NOW.getTime() + n * 86400000);
    const less = change(changePace(startPlan('psalms', NOW), { mode: 'by', date: '2027-04-30' }, NOW), picks('ruth', 'jude'));
    expect([totalDays(less), hasEmptyDays(less), runStatus(less, NOW).projected, less.pace.date]).toEqual([5, false, '2026-12-26', '2027-04-30']);
    expect(settle(less, NOW)).toBe(less);
    // Two days missed: it finishes two days later, which is before the date still, and asks for no more a day.
    const read = markDay(less, 0, true, NOW), back = settle(read, later(3));
    expect(back).toBe(read);
    expect(missedNote(back, later(3)).text).toBe('You missed 2 days, so it finishes 2 days later.');
    const more = change(less, picks('ruth', 'jude', 'psalms'));
    expect([runStatus(more, NOW).projected, planDays(more).every((d) => d.parts.length > 0)]).toEqual(['2027-04-30', true]);
  });

  it('today read in part: no day ahead is left without a reading', () => {
    const picks = (...ids) => ids.map((id) => ({ t: id === 'answers' ? 'l' : 'b', id, some: null })), next = (n) => new Date(NOW.getTime() + n * 86400000);
    for (const more of [['ruth', 'mark', 'answers'], ['ruth', 'mark', 'genesis'], ['mark']]) for (const days of [6, 10, 13]) {
      let run = newRun({ plan: 'custom', name: 'Ruth and Mark', tracks: picksTracks(picks('ruth', 'mark')), share: 'side', pace: { mode: 'days', n: days } }, NOW);
      run = markDay(markDay(run, 0, true, NOW), 1, true, next(1));
      const st = runStatus(run, next(2)), to = picks(...more);
      run = tickItem(run, st.todayItems[0].k, todayKey(next(2)), 1);
      const now = changeContents(run, { name: 'x', tracks: picksTracks(to), share: 'side', whole: [] }, next(2));
      expect(planDays(now).map((d, i) => (d.parts.length ? null : i)).filter((i) => i != null), more + ' in ' + days).toEqual([]);
      expect(hasEmptyDays(now), more + ' in ' + days).toBe(false);
    }
  });

  it('so many minutes a day are so many still: long readings put in and taken out again leave the plan as it was', () => {
    const mark = newRun({ plan: 'mark', name: 'Mark', tracks: picksTracks([{ t: 'b', id: 'mark', some: null }]), share: 'side', pace: { mode: 'minutes', n: 8 } }, NOW);
    const run = markDay(mark, 0, true, NOW), more = change(run, (p) => p.concat({ t: 'l', id: 'answers', some: null })), back = change(more, (p) => p.slice(0, 1));
    expect(totalDays(more)).toBeGreaterThan(100);
    expect([totalDays(back), back.pace]).toEqual([totalDays(run), { mode: 'minutes', n: 8 }]);
  });

  it('a short book put in and taken out again leaves the finish where it was, at so many minutes a day too', () => {
    for (const n of [6, 8, 12]) {
      const john = newRun({ plan: 'john', name: 'John', tracks: picksTracks([{ t: 'b', id: 'john', some: null }]), share: 'side', pace: { mode: 'minutes', n } }, NOW);
      const run = markDay(john, 0, true, NOW), back = change(change(run, (p) => p.concat({ t: 'b', id: 'jonah', some: null })), (p) => p.filter((x) => x.id !== 'jonah'));
      expect(runStatus(back, NOW).projected, n + ' minutes').toBe(runStatus(run, NOW).projected);
    }
  });

  it('is as long from day 1 again as it is now', () => {
    const john = markDay(startPlan('john', NOW), 0, true, NOW), again = (run) => totalDays(newRun({ plan: run.plan, tracks: run.tracks, pace: againPace(run) }, NOW));
    const more = change(john, (p) => p.concat({ t: 'b', id: 'genesis', some: null }));
    expect(totalDays(more)).toBeGreaterThan(50);
    expect(again(more)).toBe(totalDays(more));
    const less = change(john, (p) => p.map((x) => ({ ...x, some: [1] })));
    expect([planNow(less, NOW).state, again(less)]).toEqual(['finished', 1]);
    const by = change({ ...john, pace: { mode: 'by', date: '2026-12-22' } }, (p) => p.concat({ t: 'b', id: 'genesis', some: null }));
    expect(again(by)).toBe(totalDays(by));
  });

  it('a run\'s own picks give the run back', () => {
    for (const id of ['ontrack', 'missed3', 'volumes', 'mixedSide', 'someLetters', 'matthewStudy', 'fromWhereIAm']) {
      expect(picksTracks(picksOfRun(R[id])).flatMap((t) => t.items.map((it) => it.k)).sort()).toEqual(all(R[id]).slice().sort());
    }
    expect(picksName(picksOfRun(R.ontrack))).toBe('The Bible');
    expect(picksName(picksOfRun(R.volumes))).toBe('The Volumes of Truth');
    expect(picksName(picksOfRun(R.mixedSide))).toBe('Genesis 1-11 and Volume One');
    expect(picksName([{ t: 'b', id: 'genesis', some: null }, { t: 'b', id: 'john', some: null }, { t: 'l', id: 'two', some: collectionItems('two').slice(0, 2).map((it) => it.k.split(':')[1]) }])).toBe('Genesis, John and 2 letters');
    expect(picksName(['genesis', 'exodus', 'leviticus', 'numbers', 'deuteronomy'].map((id) => ({ t: 'b', id, some: null })))).toBe('Genesis to Deuteronomy');
    expect(bibleItems('nope')).toEqual([]);
  });
});
