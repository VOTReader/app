/* A plan's days are level: as near to the same words as whole readings allow, none empty while there are readings enough,
   and the Bible and the letters together on every day when both have enough (levelCuts, 12-24). A plan begun before has no
   `level` in its stretches and keeps its days. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { newRun, planDays, dayItems, itemsWords, totalDays, levelCuts, changePace, markDay, runStatus, tickItem } from './plan-engine.js';
import { PLAN_KINDS, LETTER_CHAIN, startPlan, collectionItems } from './plan-catalog.js';
import { picksTracks, OLD_TESTAMENT, NEW_TESTAMENT } from './plan-builder.js';
import { withNewLetters } from '../utils/plan-edit.js';
import { settingsOf, withSet } from '../utils/plan-set.js';
import { startAgain } from '../utils/plan-runs.js';
import * as base from './__fixtures__/plan-engine-03d0ea090.js';

const NOW = new Date(2026, 11, 24, 9);
const SEVEN = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
const books = (/** @type {string[]} */ ids) => ids.map((id) => ({ t: /** @type {'b'} */ ('b'), id, some: null }));
const vols = (/** @type {string[]} */ ids) => ids.map((id) => ({ t: /** @type {'l'} */ ('l'), id, some: null }));
const own = (/** @type {any[]} */ picks, /** @type {any} */ pace) => newRun({ plan: 'custom', name: 'Own', tracks: picksTracks(picks), share: 'side', pace }, NOW);
const begun = (/** @type {any} */ run) => ({ ...run, segs: run.segs.map((/** @type {any} */ { level, ...sg }) => sg) });
const days = (/** @type {any} */ run) => planDays(run).map((_, d) => dayItems(run, d));
const keys = (/** @type {any} */ run) => days(run).map((d) => d.map((it) => it.k));

/** The plan reading these lines from here on, as its reader changes what it reads: a line it has stays the one it was. @param {any} run @param {any[][]} lines */
function reads(run, lines) {
  const s = settingsOf(run, NOW), of = lines.map((picks) => run.tracks.findIndex((/** @type {any} */ t) => JSON.stringify(t.items.map((/** @type {any} */ it) => it.k)) === JSON.stringify(picksTracks(picks).flatMap((x) => x.items.map((it) => it.k)))));
  return withSet(run, { ...s, parts: lines.map((picks, i) => ({ name: 'Line ' + i, ...(of[i] < 0 ? { picks } : { of: of[i] }), n: 1, at: null })) }, NOW);
}
/** What a reader meets: empty days, days with both kinds, and the longest day over the shortest. @param {any} run */
function look(run) {
  const all = days(run), words = all.map(itemsWords).filter(Boolean);
  return { days: all.length, empty: all.length - words.length, both: all.filter((d) => d.some((it) => it.t) && d.some((it) => !it.t)).length, times: Math.round(10 * Math.max(...words) / Math.min(...words)) / 10 };
}
/** Every reading once, each kind in its order. @param {any} run */
function whole(run) {
  run.tracks.forEach((/** @type {any} */ tr, /** @type {number} */ t) => {
    const got = planDays(run).flatMap((d) => d.parts.filter((p) => p[0] === t).flatMap(([, a, b]) => tr.items.slice(a, b)));
    expect(got).toEqual(tr.items);
  });
}

describe('level days', () => {
  it('the ready-made plans: no empty day, every reading once, and no day many times another', () => {
    /** @type {Record<string, number>} */ const most = { bible: 2, 'new-testament': 2, psalms: 2.2, john: 3, volumes: 4, everything: 3 };
    for (const k of PLAN_KINDS) {
      const run = startPlan(k.id, NOW), l = look(run);
      whole(run);
      expect([k.id, l.empty]).toEqual([k.id, 0]);
      expect(l.times, k.id).toBeLessThanOrEqual(most[k.id] || 2.2);
      expect(l.times, k.id + ' against the cut before').toBeLessThanOrEqual(look(begun(run)).times);
    }
  });

  it('the Bible and letters side by side: both on every day when both have enough, no empty day when they have not', () => {
    const year = { mode: 'days', n: 365 }, ten = { mode: 'minutes', n: 10 };
    const all = own([...books([...OLD_TESTAMENT, ...NEW_TESTAMENT]), ...vols(LETTER_CHAIN)], year), nt = own([...books(NEW_TESTAMENT), ...vols(SEVEN)], ten);
    for (const run of [all, nt]) { whole(run); const l = look(run); expect([l.empty, l.both]).toEqual([0, l.days]); }
    expect(look(all).times).toBeLessThan(3);
    const few = own([...books(NEW_TESTAMENT), ...vols(SEVEN)], year);
    whole(few);
    expect(look(begun(few)).empty).toBeGreaterThan(90);   // the cut before: the last months were empty
    expect(look(few).empty).toBe(0);
  });

  it('the Old and the New Testament side by side: each in its order, and so it stays when the reader leaves a book out', () => {
    const run = startPlan('testaments', NOW), first = keys(run)[0], nt = (/** @type {string} */ k) => NEW_TESTAMENT.includes(k.split(':')[0]);
    expect([first[0], first[first.length - 1].split(':')[0]]).toEqual(['genesis:1', 'matthew-plain']);
    expect(keys(run).filter((d) => d.some(nt) && !d.every(nt)).length).toBeGreaterThan(250);
    let read = run;
    for (let d = 0; d < 4; d++) read = markDay(read, d, true, NOW);
    const next = reads(read, [books(OLD_TESTAMENT.slice(1)), books(NEW_TESTAMENT)]), left = keys(next);
    expect(left.slice(0, 4)).toEqual(keys(run).slice(0, 4));
    expect(left.slice(4).flat().filter((k) => k.startsWith('genesis:'))).toEqual([]);
    expect(left.slice(4).filter((d) => d.some(nt) && !d.every(nt)).length).toBeGreaterThan(240);
    expect(look(next).empty).toBe(0);
  });

  it('changed on the way, then started again from day 1: each testament is still in its own order (review of batch 51)', () => {
    let run = startPlan('testaments', NOW);
    for (let d = 0; d < 10; d++) run = markDay(run, d, true, NOW);
    const nt = (/** @type {any} */ it) => NEW_TESTAMENT.includes(it.k.split(':')[0]), order = run.tracks.map((t) => t.items.map((it) => it.k));
    const without = OLD_TESTAMENT.filter((b) => b !== 'leviticus');
    for (const lines of [[books(without), books(NEW_TESTAMENT)], [books(OLD_TESTAMENT), books(NEW_TESTAMENT), vols(['one'])]]) {
      const picks = lines.flat(), next = startAgain(reads(run, lines), NOW), bible = next.tracks.filter((t) => t.kind === 'bible');
      expect(bible.map((t) => t.items.filter(nt).length)).toEqual([0, order[1].length]);
      expect(bible[0].items.map((it) => it.k)).toEqual(order[0].filter((k) => picks.some((p) => p.id === k.split(':')[0])));
      expect(bible[1].items.map((it) => it.k)).toEqual(order[1]);
      expect(keys(next).flat().filter((k) => order[1].includes(k)), 'over the days, too').toEqual(order[1]);
    }
  });

  it('days nearly as many as readings, and more than there are', () => {
    for (const n of [900, 1000, 1188, 1189]) { const run = own(books([...OLD_TESTAMENT, ...NEW_TESTAMENT]), { mode: 'days', n }); whole(run); expect([n, look(run).empty]).toEqual([n, 0]); }
    const run = own([...books(['ruth']), ...vols(['one'])], { mode: 'days', n: 200 }), all = keys(run);
    whole(run);
    expect(look(run).both, 'a letter goes to a day of its own').toBe(0);
    expect([all[0].length, all[199].length].every(Boolean), 'the first day and the last have a reading').toBe(true);
  });

  it('any lines, any number of days: always whole, never an empty day it could fill', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let q = 0; q < 400; q++) {
      const tracks = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, t) => ({ kind: 'k' + t, by: /** @type {'words'} */ ('words'), items: Array.from({ length: Math.floor(rnd() * (rnd() < 0.3 ? 4 : 60)) }, (_x, i) => ({ k: t + ':' + i, w: Math.round(rnd() < 0.1 ? rnd() * 30000 : rnd() * 1500) })) }));
      const total = tracks.reduce((a, t) => a + t.items.length, 0);
      if (!total) continue;
      const D = rnd() < 0.2 ? total : 1 + Math.floor(rnd() * total * (rnd() < 0.1 ? 2 : 1));
      const cuts = levelCuts(tracks, { day0: 0, from: tracks.map(() => 0), to: tracks.map((t) => t.items.length), days: D });
      cuts.forEach((c, t) => { expect([c.length, c[0], c[D]]).toEqual([D + 1, 0, tracks[t].items.length]); expect(c.every((x, i) => !i || x >= c[i - 1])).toBe(true); });
      let empty = 0;
      for (let d = 0; d < D; d++) if (cuts.every((c) => c[d] === c[d + 1])) empty++;
      expect(empty).toBe(Math.max(0, D - total));
    }
  });

  it('the cut itself never changes: a plan begun is cut again at every start', () => {
    const line = (/** @type {string} */ k, /** @type {number} */ n, /** @type {number} */ a) => ({ kind: k, by: /** @type {'words'} */ ('words'), items: Array.from({ length: n }, (_, i) => ({ k: k + ':' + i, w: 60 + ((i * a) % 1900) })) });
    const cut = (/** @type {any[]} */ tracks, /** @type {number} */ n) => levelCuts(tracks, { day0: 0, from: tracks.map(() => 0), to: tracks.map((t) => t.items.length), days: n });
    expect(cut([line('b', 40, 377)], 12)).toMatchInlineSnapshot(`
      [
        [
          0,
          5,
          8,
          10,
          14,
          16,
          20,
          24,
          26,
          30,
          34,
          36,
          40,
        ],
      ]
    `);
    expect(cut([line('b', 30, 377), line('l', 9, 811)], 14)).toMatchInlineSnapshot(`
      [
        [
          0,
          4,
          6,
          9,
          10,
          12,
          14,
          16,
          18,
          20,
          22,
          24,
          25,
          28,
          30,
        ],
        [
          0,
          1,
          1,
          2,
          3,
          3,
          4,
          4,
          5,
          6,
          6,
          7,
          8,
          8,
          9,
        ],
      ]
    `);
  });
});

describe('a plan that is begun', () => {
  it('keeps the days it has: one from before 12-24, and a new one after a change of pace', () => {
    const old = begun(startPlan('everything', NOW)), was = base.planDays(old).map((/** @type {any} */ d) => d.parts);
    expect(planDays(old).map((d) => d.parts)).toEqual(was);
    let run = startPlan('volumes', NOW);
    for (let d = 0; d < 5; d++) run = markDay(run, d, true, NOW);
    const before = keys(run).slice(0, 5);
    run = changePace(run, { mode: 'minutes', n: 20 }, NOW);
    whole(run);
    expect(keys(run).slice(0, 5)).toEqual(before);
    expect(look(run).empty).toBe(0);
  });

  it('a new letter lays a plan from before 12-24 out as it was; its reader\'s own change makes the days level', () => {
    const full = startPlan('volumes', NOW), last = full.tracks[0].items.slice(-1)[0].k;
    const short = { ...full, tracks: full.tracks.map((/** @type {any} */ t) => ({ ...t, items: t.items.filter((/** @type {any} */ it) => it.k !== last) })), segs: full.segs.map((/** @type {any} */ s) => ({ ...s, to: s.to.map((/** @type {number} */ n) => n - 1) })) };
    const joined = (/** @type {any} */ run) => { const next = withNewLetters(run, NOW); expect(next.tracks[0].items.some((/** @type {any} */ it) => it.k === last)).toBe(true); return !!next.segs[next.segs.length - 1].level; };
    expect([joined(begun(short)), joined(short)]).toEqual([false, true]);
    const changed = reads(begun(full), [vols(['one'])]);
    expect(changed.segs[changed.segs.length - 1].level).toBe(true);
  });

  it('every reading of a stored plan stands on a day, so it is finished when the last of them is read', () => {
    let tried = 0;
    for (const name of ['31a76523e', 'dc31d3e27']) {
      const { runs } = JSON.parse(readFileSync(fileURLToPath(new URL('../stores/plan-runs-' + name + '.fixture.json', import.meta.url)), 'utf8'));
      for (const run of /** @type {any[]} */ (Object.values(runs))) {
        const all = run.tracks.flatMap((/** @type {any} */ t) => t.items.map((/** @type {any} */ it) => it.k));
        expect([run.id, keys(run).flat().sort()]).toEqual([run.id, [...all].sort()]);
        const last = all[all.length - 1], ticks = Object.fromEntries(all.slice(0, -1).map((/** @type {string} */ k) => [k, run.start]));
        const open = { ...run, status: 'running', ticks };
        delete open.finished;
        expect(runStatus(open, NOW).finished).toBe(false);
        expect(tickItem(open, last, '2026-12-24', 1).status).toBe('finished');
        tried++;
      }
    }
    expect(tried).toBeGreaterThanOrEqual(45);
  });

  it('an app from before reads a new plan: the same days in number, every reading once, the same checks', () => {
    let run = own([...books(['genesis']), ...vols(['one'])], { mode: 'minutes', n: 10 });
    for (let d = 0; d < 3; d++) run = markDay(run, d, true, NOW);
    const there = base.planDays(run);
    expect(there.length).toBe(totalDays(run));
    expect(there.flatMap((/** @type {any} */ _, /** @type {number} */ d) => base.dayItems(run, d)).length).toBe(run.tracks.reduce((a, t) => a + t.items.length, 0));
    expect(base.runStatus(run, NOW).itemsDone).toBe(runStatus(run, NOW).itemsDone);
  });
});
