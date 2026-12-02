/* plan-reminder (rp-s1): the runs turned into the list PlanReminder.kt keeps, and the guarded bridge around it. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { newRun, tickItem, pauseRun, resumeRun, runStatus } from '../data/plan-engine.js';
import {
  supported, isReminderTime, lastActive, doneToday, reminderPayload, restUntil, syncPlanReminders, reminderStatus,
  askForReminders, openReminderSettings, onReminderOpen, _resetForTests,
} from './plan-reminder.js';

const at = (s, h = 9) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, h, 0); };
const items = (n) => Array.from({ length: n }, (_, i) => ({ k: 'gen:' + (i + 1), w: 500 }));
// Three chapters over three days, started Friday 2026-10-23, reminder at 07:30.
const run3 = (extra = {}) => ({
  ...newRun({ id: 'r1', plan: 'custom', name: 'Genesis', tracks: [{ kind: 'bible', by: 'count', items: items(3) }], pace: { mode: 'days', n: 3 } }, at('2026-10-23')),
  remind: '07:30', ...extra,
});

function fakeBridge(answer = '{"ok":true,"allowed":true,"next":5,"quiet":[]}') {
  const calls = { set: /** @type {string[]} */ ([]), status: 0, ask: 0, settings: 0, opened: /** @type {string[]} */ ([]) };
  let pending = '';
  return {
    calls,
    tap(id) { pending = id; },
    planReminderSet(json) { calls.set.push(json); return answer; },
    planReminderStatus() { calls.status++; return '{"ok":true,"allowed":false,"next":0,"quiet":["old"]}'; },
    planReminderAsk() { calls.ask++; },
    planReminderSettings() { calls.settings++; },
    planReminderOpened() { const p = pending; pending = ''; calls.opened.push(p); return p; },
  };
}

beforeEach(() => { _resetForTests(); });
afterEach(() => { delete window.AndroidBridge; delete window.__votPlanReminderOpen; delete window.__votNotificationsResult; });

describe('isReminderTime', () => {
  it('takes 24 h HH:MM only', () => {
    for (const ok of ['07:30', '7:30', '00:00', '23:59']) expect(isReminderTime(ok)).toBe(true);
    for (const bad of ['24:00', '7:60', '', '7', null, 730, '07:30:00']) expect(isReminderTime(bad)).toBe(false);
  });
});

describe('lastActive', () => {
  it('is the latest of the start, a tick, a resume and a saved change', () => {
    const r = run3({ updated: undefined });
    expect(lastActive(r)).toBe('2026-10-23');
    const ticked = { ...tickItem(r, 'gen:1', '2026-10-25', undefined), updated: undefined };
    expect(lastActive(ticked)).toBe('2026-10-25');
    const resumed = { ...resumeRun(pauseRun(r, at('2026-10-24')), at('2026-10-28')), updated: undefined };
    expect(lastActive(resumed)).toBe('2026-10-28');
    expect(lastActive({ ...r, updated: at('2026-10-30').getTime() })).toBe('2026-10-30');
    expect(lastActive(/** @type {any} */ ({ ticks: {}, start: 'bad' }))).toBe('');
  });
});

describe('doneToday', () => {
  it('is true once a day was finished today, reading ahead included', () => {
    const r = run3();
    expect(doneToday(r, at('2026-10-23'))).toBe(false);
    const one = tickItem(r, 'gen:1', '2026-10-23', 0);
    expect(doneToday(one, at('2026-10-23'))).toBe(true);
    // Read ahead into tomorrow's chapter the same day: still done today.
    const ahead = tickItem(one, 'gen:2', '2026-10-23', 0);
    expect(doneToday(ahead, at('2026-10-23'))).toBe(true);
    // Yesterday's reading does not count for today.
    expect(doneToday(one, at('2026-10-24'))).toBe(false);
    // Two chapters a day: today's two read and one of tomorrow's begun (the engine's doneToday turns false here).
    const two = { ...newRun({ id: 'r2', plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: items(4) }], pace: { mode: 'days', n: 2 } }, at('2026-10-23')), remind: '07:30' };
    let begun = two;
    for (const k of ['gen:1', 'gen:2', 'gen:3']) begun = tickItem(begun, k, '2026-10-23', 0);
    expect(doneToday(begun, at('2026-10-23'))).toBe(true);
    expect(doneToday(tickItem(two, 'gen:1', '2026-10-23', 0), at('2026-10-23'))).toBe(false);
  });
});

describe('reminderPayload', () => {
  it('lists running plans with a reminder on, with their weekdays, last touch and today done', () => {
    const now = at('2026-10-23');
    const runs = [
      run3(),
      run3({ id: 'off', remind: undefined }),
      run3({ id: 'bad', remind: '25:00' }),
      { ...pauseRun(run3({ id: 'paused' }), now) },
      run3({ id: 'fin', status: 'finished' }),
      tickItem(run3({ id: 'done' }), 'gen:1', '2026-10-23', now.getTime()),
      null,
    ];
    const out = reminderPayload(/** @type {any} */ (runs), now, (r) => (r.id === 'r1' ? 'Genesis in three days' : ''));
    expect(out.plans.map((p) => p.id)).toEqual(['r1', 'done']);
    expect(out.plans[0]).toEqual({ id: 'r1', name: 'Genesis in three days', time: '07:30', active: '2026-10-23', weekdays: [true, true, true, true, true, true, true], start: '2026-10-23' });
    expect(out.plans[1].done).toBe('2026-10-23');
    expect(out.plans[1].name).toBe('Genesis');
    expect(reminderPayload(/** @type {any} */ (null), now).plans).toEqual([]);
  });
});

describe('reminderPayload and a later start', () => {
  it('sends the start date so the phone stays quiet until then', () => {
    const now = at('2026-10-23');
    const later = run3({ id: 'later', start: '2026-11-01' });
    const out = reminderPayload(/** @type {any} */ ([later, run3({ id: 'bad', start: 'soon' })]), now);
    expect(out.plans.find((p) => p.id === 'later')?.start).toBe('2026-11-01');
    expect(out.plans.find((p) => p.id === 'bad')?.start).toBeUndefined();
  });
});

describe('the bridge', () => {
  it('is a quiet no-op on the web', () => {
    expect(supported()).toBe(false);
    expect(syncPlanReminders([run3()])).toBe(null);
    expect(reminderStatus()).toBe(null);
    let answer = /** @type {boolean | null} */ (null);
    askForReminders((a) => { answer = a; });
    expect(answer).toBe(false);
    openReminderSettings();
    const off = onReminderOpen(() => { throw new Error('no'); });
    off();
  });

  it('sends the list, once while it is unchanged, and reads the status', () => {
    const b = fakeBridge();
    window.AndroidBridge = b;
    expect(supported()).toBe(true);
    const st = syncPlanReminders([run3()], { now: at('2026-10-23') });
    expect(st).toEqual({ ok: true, allowed: true, next: 5, quiet: [] });
    expect(JSON.parse(b.calls.set[0]).plans[0].id).toBe('r1');
    syncPlanReminders([run3()], { now: at('2026-10-23') });
    expect(b.calls.set.length).toBe(1);
    expect(b.calls.status).toBe(1);
    syncPlanReminders([run3()], { now: at('2026-10-23'), force: true });
    expect(b.calls.set.length).toBe(2);
    // A new day re-sends nothing new unless the list changed; a tick today does change it.
    syncPlanReminders([tickItem(run3(), 'gen:1', '2026-10-23', 0)], { now: at('2026-10-23') });
    expect(b.calls.set.length).toBe(3);
    expect(reminderStatus()).toEqual({ ok: true, allowed: false, next: 0, quiet: ['old'] });
  });

  it('sends again after a refusal, and a throwing or garbled bridge reads as null', () => {
    const refused = fakeBridge('{"ok":false,"allowed":true,"next":0,"quiet":[]}');
    syncPlanReminders([run3()], { bridge: refused });
    syncPlanReminders([run3()], { bridge: refused });
    expect(refused.calls.set.length).toBe(2);
    expect(syncPlanReminders([run3()], { bridge: { planReminderSet: () => { throw new Error('x'); } } })).toBe(null);
    expect(syncPlanReminders([run3()], { bridge: { planReminderSet: () => 'nope' } })).toBe(null);
    expect(reminderStatus({ planReminderSet() {}, planReminderStatus: () => { throw new Error('x'); } })).toBe(null);
  });

  it('asks for notifications and hands the answer back once, keeping the other listener', () => {
    const b = fakeBridge();
    const seen = [];
    window.__votNotificationsResult = (g) => seen.push('other:' + g);
    const answers = [];
    askForReminders((a) => answers.push(a), b);
    expect(b.calls.ask).toBe(1);
    window.__votNotificationsResult(true);
    expect(answers).toEqual([true]);
    expect(seen).toEqual(['other:true']);
    window.__votNotificationsResult(false);   // the restored listener only
    expect(answers).toEqual([true]);
    openReminderSettings(b);
    expect(b.calls.settings).toBe(1);
  });

  it('opens the tapped plan on a cold start, and on a tap while the page runs, once each', () => {
    const b = fakeBridge();
    b.tap('r1');
    const opened = [];
    const off = onReminderOpen((id) => opened.push(id), b);
    expect(opened).toEqual(['r1']);
    b.tap('r2');
    window.__votPlanReminderOpen('r2');
    expect(opened).toEqual(['r1', 'r2']);
    // Taken, so a later boot does not reopen it.
    expect(b.planReminderOpened()).toBe('');
    off();
    expect(window.__votPlanReminderOpen).toBeUndefined();
  });
});

describe('a spread-out plan\'s empty days (the reminder said "ready" while the card said "Nothing to read today")', () => {
  // Ruth's 4 chapters over 7 days, made Thursday Nov 26 2026: readings on days 1, 3, 5 and 7.
  const at = (s, h = 9) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, h); };
  const ruth = () => ({ ...newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: [1, 2, 3, 4].map((c) => ({ k: 'ruth:' + c, w: 600 })) }], pace: { mode: 'days', n: 7 } }, at('2026-11-26')), id: 'ruth', remind: '07:30' });
  it('Ruth 1 read Thursday: the list sent that evening names Friday a rest day, so Friday morning stays quiet', () => {
    const run = tickItem(ruth(), 'ruth:1', '2026-11-26', 1);
    const p = reminderPayload([run], at('2026-11-26', 20)).plans[0];
    expect(p.done).toBe('2026-11-26');
    expect(p.restUntil).toBe('2026-11-28');
    expect('rest' in p).toBe(false);
    expect(restUntil(run, at('2026-11-27'))).toBe('2026-11-28');
  });
  it('a reading due today, or a plan read day after day: no rest days, and the list keeps its old shape', () => {
    const run = tickItem(ruth(), 'ruth:1', '2026-11-26', 1);
    expect(restUntil(run, at('2026-11-28'))).toBe('');
    expect('restUntil' in reminderPayload([run], at('2026-11-28')).plans[0]).toBe(false);
    expect('restUntil' in reminderPayload([{ ...run3({ id: 'g' }), remind: '07:30' }], at('2026-11-26')).plans[0]).toBe(false);
  });
  it('a long wait (2 chapters over 30 days, 14 rest days): a list sent days later still names the rest days since the read', () => {
    // Day 8 (Dec 3) holds chapter 1, day 23 (Dec 18) chapter 2: Dec 4 to Dec 17 have nothing to read.
    const run = { ...newRun({ plan: 'custom', tracks: [{ kind: 'bible', by: 'count', items: [1, 2].map((c) => ({ k: 'phm:' + c, w: 600 })) }], pace: { mode: 'days', n: 30 } }, at('2026-11-26')), id: 'p', remind: '07:30' };
    const read = tickItem(run, 'phm:1', '2026-12-03', 1);
    expect(runStatus(read, at('2026-12-09')).spreadOn).toBe('2026-12-18');
    const p = reminderPayload([read], at('2026-12-09')).plans[0];
    expect(p.active).toBe('2026-12-03');
    expect(p.restUntil).toBe('2026-12-18');
  });
  // The third review's cases: a wait with days off in it, and a wait longer than any list the page could send.
  const book = (b, n, days, weekdays, startOn) => ({ ...newRun({ plan: 'custom', startOn, weekdays, tracks: [{ kind: 'bible', by: 'count', items: Array.from({ length: n }, (_, i) => ({ k: b + ':' + (i + 1), w: 600 })) }], pace: { mode: 'days', n: days } }, at('2026-11-26')), id: b, remind: '07:30' });
  it('Saturdays only, 3 readings over 6 Saturdays, read Dec 12: the next reading Dec 26 is sent as the end of the wait', () => {
    const sat = [false, false, false, false, false, false, true];
    const run = tickItem(book('jonah', 3, 6, sat, '2026-12-12'), 'jonah:1', '2026-12-12', 1);
    expect(runStatus(run, at('2026-12-14')).spreadOn).toBe('2026-12-26');
    expect(reminderPayload([run], at('2026-12-14')).plans[0]).toMatchObject({ active: '2026-12-12', restUntil: '2026-12-26' });
  });
  it('weekdays, 4 readings over 50 weekdays, and daily, 3 readings over 90 days read Dec 1: the whole wait in one date', () => {
    const wk = [false, true, true, true, true, true, false];
    let run = book('nahum', 3, 90, undefined, '2026-12-01');
    run = tickItem(run, runStatus(run, at('2026-12-01')).todayItems[0]?.k ?? 'nahum:1', '2026-12-01', 1);
    const due = runStatus(run, at('2026-12-02')).spreadOn;
    expect(due >= '2026-12-31').toBe(true);   // a wait of 30 days, longer than the 31-day list's rest days less a week of quiet
    expect(reminderPayload([run], at('2026-12-02')).plans[0].restUntil).toBe(due);
    const w = book('haggai', 4, 50, wk, '2026-12-01');
    const first = /** @type {string} */ (runStatus(w, at('2026-12-01')).spreadOn || '2026-12-01');
    const read = tickItem(w, 'haggai:1', first, 1);
    const next = runStatus(read, at(first)).spreadOn;
    expect(next > first).toBe(true);
    expect(reminderPayload([read], at(first)).plans[0].restUntil).toBe(next);
  });
});

describe('tests-9 item 5', () => {
  it('lastActive tolerates a run with no ticks and a pause that never beats the start', () => {
    expect(lastActive(/** @type {any} */ ({ start: '2026-10-23' }))).toBe('2026-10-23');
    expect(lastActive(/** @type {any} */ ({ ...run3({ updated: undefined }), pauses: [['2026-10-20', '2026-10-21']] }))).toBe('2026-10-23');
  });

  it('doneToday tolerates a run with no ticks', () => {
    expect(doneToday(/** @type {any} */ ({ ...run3(), ticks: undefined }), at('2026-10-23'))).toBe(false);
  });

  it('a garbled or missing status reads as null, a status without quiet reads as an empty quiet list', () => {
    const statusBridge = (answer) => ({ planReminderSet() {}, planReminderStatus: () => answer });
    expect(reminderStatus(statusBridge(''))).toBe(null);
    expect(reminderStatus(statusBridge('null'))).toBe(null);
    expect(reminderStatus(statusBridge('"x"'))).toBe(null);
    expect(reminderStatus(statusBridge('{"ok":true,"allowed":true,"next":5}'))).toEqual({ ok: true, allowed: true, next: 5, quiet: [] });
    expect(reminderStatus(statusBridge('{"ok":true,"allowed":true,"next":"abc","quiet":"no"}'))).toEqual({ ok: true, allowed: true, next: 0, quiet: [] });
  });

  it('askForReminders works without an answer callback, and a throwing ask answers false', () => {
    const b = fakeBridge();
    askForReminders(undefined, b);
    expect(b.calls.ask).toBe(1);
    let answer = /** @type {boolean | null} */ (null);
    const throwing = { planReminderSet() {}, planReminderAsk() { throw new Error('x'); } };
    askForReminders((a) => { answer = a; }, throwing);
    expect(answer).toBe(false);
    askForReminders(undefined, throwing); // no callback, no throw out
  });

  it('askForReminders keeps a non-function previous listener untouched', () => {
    const b = fakeBridge();
    window.__votNotificationsResult = 'not-a-function';
    const answers = [];
    askForReminders((a) => answers.push(a), b);
    window.__votNotificationsResult(true);
    expect(answers).toEqual([true]);
    expect(window.__votNotificationsResult).toBe('not-a-function');
  });

  it('onReminderOpen with nothing pending opens nothing, and a tap with no id opens the kept plan', () => {
    const b = fakeBridge();
    const opened = [];
    const off = onReminderOpen((id) => opened.push(id), b);
    expect(opened).toEqual([]);
    window.__votPlanReminderOpen('');
    expect(opened).toEqual([]);
    b.tap('r9');
    window.__votPlanReminderOpen('');
    expect(opened).toEqual(['r9']);
    off();
    expect(window.__votPlanReminderOpen).toBeUndefined();
  });

  it('uninstall leaves a replaced handler alone', () => {
    const b = fakeBridge();
    const replacement = () => {};
    const off = onReminderOpen(() => {}, b);
    window.__votPlanReminderOpen = replacement;
    off();
    expect(window.__votPlanReminderOpen).toBe(replacement);
  });
});
