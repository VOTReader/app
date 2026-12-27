/* ReadingStatsStore — the durable ledger the read detector writes into.
   ────────────────────────────────────────────────────────────────────
   Mirrors reading-streak-store.test.js conventions: `_resetForTests(
   { forceLoaded: true })` bypasses the IDB state machine.

   Silent-failure modes guarded:
     - zero-word completions polluting totals/samples.
     - implausible-pace completions (parked autoscroll) becoming wpm
       evidence.
     - wordsByDay growing unbounded / progress map growing unbounded.
     - a completed item keeping a stale frontier.
     - a re-render with a different segment count resurrecting stale
       frontier indices.
     - measuredWpm reporting before it has honest sample support.
*/

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { ReadingStatsStore } from './reading-stats-store.js';

// tests-4 item 5: pin the clock for the whole file. Only one test asserts
// actual calendar dates (the DST-safe wordsForDays test, computed from
// "today" on both sides), but the store stamps "today" into wordsByDay on
// every completion, so the suite runs against one fixed day, not the real
// clock. Sunday 2026-11-22, noon local, the same pin item 2 uses. Only
// Date is faked; IDB and timers keep the real clock.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-22T12:00:00') });
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  localStorage.clear();
  ReadingStatsStore._resetForTests({ forceLoaded: true });
});

describe('recordCompletion', () => {
  it('accumulates words, time, completions, and the day bucket', () => {
    ReadingStatsStore.recordCompletion({ key: 'k1', words: 900, activeMs: 240000 });
    ReadingStatsStore.recordCompletion({ key: 'k2', words: 100, activeMs: 30000 });
    const s = ReadingStatsStore.get();
    expect(s.totalWordsRead).toBe(1000);
    expect(s.totalActiveMs).toBe(270000);
    expect(s.totalCompletions).toBe(2);
    const days = ReadingStatsStore.wordsForDays(1);
    expect(days).toHaveLength(1);
    expect(days[0].words).toBe(1000);
  });

  it('zero-word completions are ignored entirely', () => {
    ReadingStatsStore.recordCompletion({ key: 'k', words: 0, activeMs: 60000 });
    expect(ReadingStatsStore.get().totalCompletions).toBe(0);
  });

  it('counts rereads only when flagged', () => {
    ReadingStatsStore.recordCompletion({ key: 'k', words: 10, activeMs: 9000 });
    ReadingStatsStore.recordCompletion({ key: 'k', words: 10, activeMs: 9000, wasReadBefore: true });
    expect(ReadingStatsStore.get().rereads).toBe(1);
  });

  it('clears the item frontier on completion', () => {
    ReadingStatsStore.recordProgress('k', 10, [0, 1, 2]);
    expect(ReadingStatsStore.getProgress('k')).not.toBeNull();
    ReadingStatsStore.recordCompletion({ key: 'k', words: 500, activeMs: 120000 });
    expect(ReadingStatsStore.getProgress('k')).toBeNull();
  });

  it('prunes wordsByDay past 400 day keys (oldest first)', () => {
    const data = ReadingStatsStore.get();
    for (let i = 0; i < 405; i++) {
      const d = new Date(2020, 0, 1 + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      data.wordsByDay[key] = 1;
    }
    ReadingStatsStore.recordCompletion({ key: 'k', words: 5, activeMs: 2000 });
    const keys = Object.keys(ReadingStatsStore.get().wordsByDay);
    expect(keys.length).toBeLessThanOrEqual(400);
    expect(keys).not.toContain('2020-01-01');  // oldest pruned
  });
});

describe('pace samples (recordPaceSample) + measuredWpm', () => {
  // Visit-end sampling (review 2026-08-03): completion-time sampling was
  // biased toward exactly 600 wpm on every fits-viewport page, because
  // completion fires the instant activeMs crosses the required floor.
  const sample = (words, activeMs, requiredMs = 0) =>
    ReadingStatsStore.recordPaceSample({ words, activeMs, requiredMs });

  it('recordCompletion NEVER samples pace (the biased instant)', () => {
    ReadingStatsStore.recordCompletion({ key: 'k', words: 400, activeMs: 40000 });
    expect(ReadingStatsStore.get().wpmSamples || []).toHaveLength(0);
  });

  it('stays null until 5 plausible samples exist', () => {
    for (let i = 0; i < 4; i++) sample(400, 120000);
    expect(ReadingStatsStore.measuredWpm()).toBeNull();
    sample(400, 120000);
    expect(ReadingStatsStore.measuredWpm()).toBe(200);  // 400w / 2min
  });

  it('rejects implausible paces as evidence (flick, parked overnight)', () => {
    sample(1000, 6000);     // 10,000 wpm
    sample(10, 120000);     // 5 wpm
    expect(ReadingStatsStore.get().wpmSamples || []).toHaveLength(0);
  });

  it('BOUNDARY GUARD: a session that ended at the required minimum is walk-away noise, not pace', () => {
    // 90 words, required 9000ms, ended at 9400ms — exactly the fits-viewport
    // walk-away signature (would read as ~600 wpm). Must not sample.
    sample(90, 9400, 9000);
    expect(ReadingStatsStore.get().wpmSamples || []).toHaveLength(0);
    // The same words with genuine continued reading DOES sample.
    sample(90, 24000, 9000);
    expect(ReadingStatsStore.get().wpmSamples).toHaveLength(1);
  });

  it('is a median — one weird-but-plausible sample cannot drag the pace', () => {
    for (let i = 0; i < 6; i++) sample(230, 60000);
    sample(1400, 60000);
    expect(ReadingStatsStore.measuredWpm()).toBe(230);
  });

  it('caps the rolling window at 50 samples', () => {
    for (let i = 0; i < 60; i++) sample(200, 60000);
    expect(ReadingStatsStore.get().wpmSamples).toHaveLength(50);
  });
});

describe('the rest of a visit (recordPaceSample moreMs)', () => {
  const read = (/** @type {string} */ key) => ReadingStatsStore.recordCompletion({ key, words: 94, activeMs: 9400 });
  const left = (/** @type {string} */ key, /** @type {number} */ moreMs) => ReadingStatsStore.recordPaceSample({ key, words: 94, activeMs: 9400 + moreMs, requiredMs: 9400, moreMs });
  const spent = () => ReadingStatsStore.get().totalActiveMs;

  it('is time spent reading too, once, and only of the page that was just counted', () => {
    read('a');
    left('a', 41000);
    expect(spent()).toBe(50400);
    left('a', 5000);                       // this visit counted no reading
    left('b', 5000);
    expect(spent()).toBe(50400);
  });

  it('counts at a pace that is no evidence, too', () => {
    read('a');
    left('a', 400);                        // left almost at once
    expect(spent()).toBe(9800);
    expect(ReadingStatsStore.get().wpmSamples).toHaveLength(0);
  });
});

describe('replaceAll (backup restore path)', () => {
  it('fills defaults from a partial payload so old backups cannot break readers', () => {
    ReadingStatsStore.replaceAll({ totalWordsRead: 1234 });
    const s = ReadingStatsStore.get();
    expect(s.totalWordsRead).toBe(1234);
    expect(s.totalActiveMs).toBe(0);
    expect(s.wordsByDay).toEqual({});
    expect(s.wpmSamples).toEqual([]);
    expect(s.progress).toEqual({});
    expect(ReadingStatsStore.measuredWpm()).toBeNull();   // readers all survive
    expect(ReadingStatsStore.wordsForDays(3)).toHaveLength(3);
  });

  /* wordsForDays walks LOCAL CALENDAR dates. The old fixed 24-hour arithmetic
     (now - i * 86400000) skipped a day across DST spring-forward: run this
     suite with TZ=America/Denver just after midnight on 2026-03-09 and the
     bars read 03-06, 03-07, 03-09. Timezone-independent assertion: the
     returned dates are always N consecutive calendar days ending today. */
  it('returns N consecutive local calendar days ending today (DST-safe)', () => {
    const days = ReadingStatsStore.wordsForDays(5);
    expect(days).toHaveLength(5);
    const seen = days.map((d) => d.date);
    expect(new Set(seen).size).toBe(5);                    // no duplicated bar
    const today = new Date();
    for (let i = 0; i < 5; i++) {
      const want = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (4 - i));
      const pad = (v) => String(v).padStart(2, '0');
      expect(seen[i]).toBe(`${want.getFullYear()}-${pad(want.getMonth() + 1)}-${pad(want.getDate())}`);
    }
  });

  it('normalizes imported progress: types, ranges, dedup, and the LRU bound', () => {
    /* Import is a trust boundary — the envelope validator checks the top
       level only, so a hand-edited or corrupt .votbak used to seed nested
       reading stats unchecked and unbounded. */
    const many = {};
    for (let i = 0; i < 70; i++) many['k' + i] = { b: 4, c: [0], t: 1000 + i };
    ReadingStatsStore.replaceAll({
      progress: {
        ...many,
        good: { b: 5, c: [2, 0, 0, 9, -1, 1.5], t: 99999, tw: 100, w: 500 },
        noBlocks: { b: 0, c: [1], t: 5 },
        junkEntry: /** @type {any} */ ('not an object'),
        nanBlocks: /** @type {any} */ ({ b: 'abc', c: [1], t: 5 }),
      },
    });
    const p = ReadingStatsStore.get().progress;
    expect(Object.keys(p).length).toBe(50);          // LRU bound applied
    expect(p.good).toBeTruthy();                     // newest survives the prune
    expect(p.good.c).toEqual([0, 1, 2]);             // in-range, integral, deduped, sorted
    expect(p.good.w).toBe(100);                      // credited words can't exceed the total
    expect(p.noBlocks).toBeUndefined();
    expect(p.junkEntry).toBeUndefined();
    expect(p.nanBlocks).toBeUndefined();
  });

  /* Every subscriber (MyProgressScreen.jsx:118, SettingsScreen.jsx:405) reads
     this store through useSyncExternalStore(subscribe, getVersion). CachedStore's
     contract is "_bump() AFTER _save()" — a mutation that saves without bumping
     leaves getVersion() frozen, so an open stats screen keeps showing stale
     numbers no matter how much the reader reads. */
  it('bumps the version on every mutation, so subscribed screens re-render', () => {
    const v0 = ReadingStatsStore.getVersion();
    ReadingStatsStore.recordCompletion({ words: 100, activeMs: 60000, key: 'k1' });
    const v1 = ReadingStatsStore.getVersion();
    expect(v1).toBeGreaterThan(v0);

    ReadingStatsStore.recordPaceSample({ words: 500, activeMs: 120000, requiredMs: 50000 });
    const v2 = ReadingStatsStore.getVersion();
    expect(v2).toBeGreaterThan(v1);

    ReadingStatsStore.recordProgress('k2', 4, [0, 1], [10, 10, 10, 10]);
    const v3 = ReadingStatsStore.getVersion();
    expect(v3).toBeGreaterThan(v2);

    ReadingStatsStore.clearProgress('k2');
    expect(ReadingStatsStore.getVersion()).toBeGreaterThan(v3);
  });

  it('survives garbage payloads (null, arrays, wrong types)', () => {
    ReadingStatsStore.replaceAll(null);
    expect(ReadingStatsStore.get().totalWordsRead).toBe(0);
    ReadingStatsStore.replaceAll(/** @type {any} */ ([1, 2, 3]));
    expect(ReadingStatsStore.get().progress).toEqual({});
  });
});

describe('progress frontiers', () => {
  it('unions credited indices across sessions of the same render shape', () => {
    ReadingStatsStore.recordProgress('k', 10, [0, 1, 4]);
    ReadingStatsStore.recordProgress('k', 10, [2, 4, 5]);
    expect(ReadingStatsStore.getProgress('k').c).toEqual([0, 1, 2, 4, 5]);
  });

  it('stores word-weighted progress for uneven segments', () => {
    ReadingStatsStore.recordProgress('weighted', 3, [0, 1], [10, 90, 100]);
    expect(ReadingStatsStore.getProgress('weighted')).toMatchObject({
      b: 3, c: [0, 1], w: 100, tw: 200,
    });
  });

  it('keeps the time they took, through a backup too, and makes none up for a record without it', () => {
    ReadingStatsStore.recordProgress('timed', 2, [0], [10, 10], 5000);
    ReadingStatsStore.recordProgress('older', 2, [0], [10, 10]);
    ReadingStatsStore.replaceAll(JSON.parse(JSON.stringify(ReadingStatsStore.get())));
    expect(ReadingStatsStore.getProgress('timed').ms).toBe(5000);
    expect(ReadingStatsStore.getProgress('older')).not.toHaveProperty('ms');
    ReadingStatsStore.recordProgress('timed', 2, [1], [10, 10], 1000);   // written before the record had come: no time is lost
    expect(ReadingStatsStore.getProgress('timed').ms).toBe(5000);
    ReadingStatsStore.recordProgress('timed', 3, [1], [10, 10, 10], 1000);
    expect(ReadingStatsStore.getProgress('timed').ms, 'another text: its own').toBe(1000);
  });

  it('clears frontiers by precise prefix without touching the lifetime ledger', () => {
    ReadingStatsStore.recordCompletion({ key: 'done', words: 500, activeMs: 60000 });
    ReadingStatsStore.recordProgress('v1:matthew:1', 3, [0]);
    ReadingStatsStore.recordProgress('v1:matthew-study:1', 3, [0]);
    ReadingStatsStore.recordProgress('v1:mark:1', 3, [0]);
    ReadingStatsStore.clearProgressByPrefix('v1:matthew:');
    expect(ReadingStatsStore.getProgress('v1:matthew:1')).toBeNull();
    expect(ReadingStatsStore.getProgress('v1:matthew-study:1')).not.toBeNull();
    expect(ReadingStatsStore.getProgress('v1:mark:1')).not.toBeNull();
    expect(ReadingStatsStore.get().totalWordsRead).toBe(500);
  });

  it('resets credits when the segment count changes (stale indices are useless)', () => {
    ReadingStatsStore.recordProgress('k', 10, [0, 1, 2]);
    ReadingStatsStore.recordProgress('k', 12, [3]);
    expect(ReadingStatsStore.getProgress('k')).toMatchObject({ b: 12, c: [3] });
  });

  it('LRU-prunes to 50 in-progress items by last touch', () => {
    const now = vi.spyOn(Date, 'now');
    for (let i = 0; i < 55; i++) { now.mockReturnValue(1000 + i); ReadingStatsStore.recordProgress('p' + i, 5, [0]); }
    now.mockRestore();
    const map = ReadingStatsStore.get().progress;
    expect(Object.keys(map)).toHaveLength(50);
    expect(map['p0']).toBeUndefined();   // oldest touch pruned
    expect(map['p54']).toBeDefined();
  });
});

/* ── The retired milestone ledger (Milestones removed 2026-10-05) ─────────
   recordCompletion no longer unlocks anything. `milestonesUnlocked` stays in
   the shape so old backups import and export unchanged. */
describe('the retired milestone ledger', () => {
  it('a completion records its numbers, returns nothing, and leaves the ledger alone', () => {
    ReadingStatsStore.replaceAll({ milestonesUnlocked: ['read-first'] });
    expect(ReadingStatsStore.recordCompletion({ key: 'a', words: 20000, activeMs: 60000 })).toBeUndefined();
    const stats = ReadingStatsStore.get();
    expect(stats.totalWordsRead).toBe(20000);
    expect(stats.totalCompletions).toBe(1);
    expect(stats.milestonesUnlocked).toEqual(['read-first']);
  });

  it('a fresh store keeps an empty ledger however much is read', () => {
    ReadingStatsStore.recordCompletion({ key: 'a', words: 50, activeMs: 9000 });
    expect(ReadingStatsStore.get().milestonesUnlocked).toEqual([]);
  });

  it('survives a backup restore: replaceAll carries milestonesUnlocked', () => {
    ReadingStatsStore.replaceAll({ totalWordsRead: 50, milestonesUnlocked: ['read-first', 'words-10k'] });
    const saved = ReadingStatsStore.get();
    ReadingStatsStore.replaceAll(saved);
    expect(ReadingStatsStore.get().milestonesUnlocked).toEqual(['read-first', 'words-10k']);
  });

  it('drops non-string junk from an imported milestone list', () => {
    ReadingStatsStore.replaceAll(/** @type {any} */ ({ milestonesUnlocked: ['read-first', 42, null, { k: 1 }] }));
    expect(ReadingStatsStore.get().milestonesUnlocked).toEqual(['read-first']);
  });
});

// W10 (sweep 2026-10-13): imported pace samples were kept unchecked, so one bad
// sample turned measuredWpm into NaN or a throw on My Progress and the reading
// minutes chip. replaceAll keeps only real samples; measuredWpm steps over
// anything an earlier import already stored.
describe('pace samples from a damaged import (W10)', () => {
  const real = () => [1, 2, 3, 4, 5].map(() => ({ w: 400, ms: 120000 }));   // 200 wpm each

  it('replaceAll keeps only samples with a positive word count and time', () => {
    ReadingStatsStore.replaceAll(/** @type {any} */ ({
      wpmSamples: [null, 7, { w: 'x', ms: 1000 }, { w: 400, ms: 0 }, { w: 400 }, { w: -5, ms: 1000 },
        { w: Infinity, ms: 1000 }, { w: 400, ms: NaN }, ...real()],
    }));
    expect(ReadingStatsStore.get().wpmSamples).toEqual(real());
    expect(ReadingStatsStore.measuredWpm()).toBe(200);
  });

  it('measuredWpm steps over damaged samples already in the store', () => {
    ReadingStatsStore.replaceAll({});
    ReadingStatsStore.get().wpmSamples = /** @type {any} */ ([null, { w: 400, ms: 0 }, { w: 'x' }, ...real()]);
    expect(ReadingStatsStore.measuredWpm()).toBe(200);
    ReadingStatsStore.get().wpmSamples = /** @type {any} */ ([null, { w: 400, ms: 0 }, { w: 'x' }, { w: 1, ms: 1 }, { w: 1, ms: 1 }]);
    expect(ReadingStatsStore.measuredWpm()).toBeNull();   // two real samples is not enough to say
  });

  it('a sample outside the pace band recordPaceSample keeps is not evidence (no Infinity)', () => {
    const huge = [1, 2, 3, 4, 5].map(() => ({ w: 1e308, ms: 1e-308 }));     // finite parts, an Infinity pace
    const fast = [1, 2, 3, 4, 5].map(() => ({ w: 100000, ms: 60000 }));     // 100,000 wpm
    const slow = [1, 2, 3, 4, 5].map(() => ({ w: 1, ms: 600000 }));         // 0.1 wpm
    ReadingStatsStore.replaceAll(/** @type {any} */ ({ wpmSamples: [...huge, ...fast, ...slow] }));
    expect(ReadingStatsStore.get().wpmSamples).toEqual([]);
    expect(ReadingStatsStore.measuredWpm()).toBeNull();
    ReadingStatsStore.get().wpmSamples = /** @type {any} */ ([...huge, ...real()]);
    expect(ReadingStatsStore.measuredWpm()).toBe(200);
  });
});

// v062 (sweep 2026-10-14): replaceAll normalized progress and wpmSamples but
// copied the totals and the wordsByDay values straight through, and never
// pruned wordsByDay. A backup carrying `totalWordsRead: "100"` (hand-edited or
// corrupt) made the next completion compute "100" + 300 = "100300", and My
// Progress showed and saved that number.
describe('imported totals and day buckets from a damaged backup (v062)', () => {
  it('a string total from the backup adds as a number on the next completion', () => {
    const today = ReadingStatsStore.wordsForDays(1)[0].date;
    ReadingStatsStore.replaceAll(/** @type {any} */ ({
      totalWordsRead: '100', totalActiveMs: '6000', totalCompletions: '2', rereads: '1',
      wordsByDay: { [today]: '50' },
    }));
    ReadingStatsStore.recordCompletion({ key: 'k', words: 300, activeMs: 60000, wasReadBefore: true });
    const s = ReadingStatsStore.get();
    expect(s.totalWordsRead).toBe(400);
    expect(s.totalActiveMs).toBe(66000);
    expect(s.totalCompletions).toBe(3);
    expect(s.rereads).toBe(2);
    expect(s.wordsByDay[today]).toBe(350);
    expect(ReadingStatsStore.wordsForDays(1)[0].words).toBe(350);
  });

  it('replaceAll keeps only finite, non-negative totals', () => {
    ReadingStatsStore.replaceAll(/** @type {any} */ ({
      totalWordsRead: 'lots', totalActiveMs: -5000, totalCompletions: Infinity, rereads: { n: 1 },
    }));
    const s = ReadingStatsStore.get();
    expect(s.totalWordsRead).toBe(0);
    expect(s.totalActiveMs).toBe(0);
    expect(s.totalCompletions).toBe(0);
    expect(s.rereads).toBe(0);
  });

  it('replaceAll keeps only real day keys with finite word counts', () => {
    ReadingStatsStore.replaceAll(/** @type {any} */ ({
      wordsByDay: {
        '2026-10-01': 120, '2026-10-02': '80', '2026-10-03': 'many', '2026-10-04': -3,
        '2026-10-05': NaN, '2026-10-06': null, 'yesterday': 40, '2026-13-01': 40, '2026-1-5': 40,
      },
    }));
    expect(ReadingStatsStore.get().wordsByDay).toEqual({ '2026-10-01': 120, '2026-10-02': 80 });
  });

  it('replaceAll prunes wordsByDay to the newest 400 days, as a completion does', () => {
    const byDay = {};
    for (let i = 0; i < 450; i++) {
      const d = new Date(2020, 0, 1 + i);
      byDay[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`] = 10;
    }
    ReadingStatsStore.replaceAll({ wordsByDay: byDay });
    const keys = Object.keys(ReadingStatsStore.get().wordsByDay).sort();
    expect(keys).toHaveLength(400);
    expect(keys[0]).toBe('2020-02-20');              // the 50 oldest went
    expect(keys[399]).toBe('2021-03-25');            // the newest stayed
  });

  it('a total an earlier import already stored as a string still adds as a number', () => {
    const today = ReadingStatsStore.wordsForDays(1)[0].date;
    const data = /** @type {any} */ (ReadingStatsStore.get());
    data.totalWordsRead = '100';
    data.wordsByDay[today] = '50';
    ReadingStatsStore.recordCompletion({ key: 'k', words: 300, activeMs: 60000 });
    expect(ReadingStatsStore.get().totalWordsRead).toBe(400);
    expect(ReadingStatsStore.get().wordsByDay[today]).toBe(350);
  });
});
