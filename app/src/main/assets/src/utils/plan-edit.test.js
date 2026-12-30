// @ts-nocheck
/* plan-edit — what a plan has read stays as it was, day for day, when what it reads next changes. */
import { describe, it, expect } from 'vitest';
import FIX from '../stores/plan-runs-31a76523e.fixture.json';
import { withNewLetters, withTail } from './plan-edit.js';
import { planNow, settle } from './plan-now.js';
import { dayItems, runStatus, totalDays, newRun, markDay, todayKey, tickItem } from '../data/plan-engine.js';
import { collectionItems, startPlan, wholeCollections } from '../data/plan-catalog.js';
import { picksWhole } from '../data/plan-builder.js';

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

  it('so did the letter that left Volume Seven, from a plan kept while it was there: every other letter stays, and only letters new since join', () => {
    const left = 'volume-seven:my-anger-runs-deep', was = all(KEPT.volumes), day = runStatus(KEPT.volumes, NOW).day;
    expect(was).toContain(left);
    const is = all(R.volumes), added = is.filter((k) => !was.includes(k)), letters = startPlan('volumes', NOW).tracks[0].items.map((it) => it.k);
    expect(is.filter((k) => was.includes(k)).sort()).toEqual(was.filter((k) => k !== left).sort());
    expect(added).toEqual(letters.filter((k) => added.includes(k)));   // each once, and a letter the app has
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

