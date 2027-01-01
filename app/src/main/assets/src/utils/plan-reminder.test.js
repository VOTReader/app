/* plan-reminder (rp-s1): the runs turned into the list PlanReminder.kt keeps, and the guarded bridge around it. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { newRun, tickItem } from '../data/plan-engine.js';
import { supported, doneToday, reminderPayload, restUntil, syncPlanReminders, reminderStatus, onReminderOpen, _resetForTests } from './plan-reminder.js';

const at = (s, h = 9) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, h, 0); };
const items = (n) => Array.from({ length: n }, (_, i) => ({ k: 'gen:' + (i + 1), w: 500 }));
// Three chapters over three days, started Friday 2026-10-23, reminder at 07:30.
const run3 = (extra = {}) => ({
  ...newRun({ id: 'r1', plan: 'custom', name: 'Genesis', tracks: [{ kind: 'bible', by: 'count', items: items(3) }], pace: { mode: 'days', n: 3 } }, at('2026-10-23')),
  remind: '07:30', ...extra,
});

function fakeBridge(answer = '{"ok":true,"allowed":true,"next":5,"quiet":[]}') {
  const calls = { set: /** @type {string[]} */ ([]), status: 0, opened: /** @type {string[]} */ ([]) };
  let pending = '';
  return {
    calls,
    tap(id) { pending = id; },
    planReminderSet(json) { calls.set.push(json); return answer; },
    planReminderStatus() { calls.status++; return '{"ok":true,"allowed":false,"next":0,"quiet":["old"]}'; },
    planReminderOpened() { const p = pending; pending = ''; calls.opened.push(p); return p; },
  };
}

beforeEach(() => { _resetForTests(); });
afterEach(() => { delete window.AndroidBridge; delete window.__votPlanReminderOpen; });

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

describe('the bridge', () => {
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
});

