// @ts-nocheck — free-var globals stubbed per test
/* unasked — the one gate for what the app says without being asked (newcomer, 2026-11-27). */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mayShow, claim, markFirstRunSession, WAIT_ORDER, ANSWERS, _resetUnasked } from './unasked.js';

const ALL = [...WAIT_ORDER, ...ANSWERS];
let readItems = {};
beforeEach(() => {
  _resetUnasked();
  readItems = { a: 1 };
  globalThis.StateStore = { get: () => ({ readItems }) };
});
afterEach(() => { delete globalThis.StateStore; delete globalThis.HistoryStore; _resetUnasked(); });

describe('mayShow: the rule', () => {
  const base = { spoke: null, firstRun: false, pause: true, finished: 1, wanting: [] };
  it('one a session: whatever spoke keeps it, nothing else is held to the pause rule after it', () => {
    for (const k of WAIT_ORDER) {
      expect(mayShow(k, { ...base, spoke: k })).toBe(true);
      for (const other of ALL.filter((x) => x !== k)) expect(mayShow(k, { ...base, spoke: other })).toBe(false);
    }
  });
});

describe('claim: two can never show in one session', () => {
  /* Every order in which the surfaces could ask, at a pause with a reading finished: the first to claim is the
     only one that shows, and each answering one that shows after it shows alone of the held ones. */
  const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
  it('in every order of asking, at most one held surface shows', () => {
    for (const order of perms([...WAIT_ORDER])) {
      _resetUnasked();
      const shown = order.filter((k) => claim(k, { pause: true }));
      expect(shown, order.join(' > ')).toEqual([order[0]]);
    }
  });
  it('the welcome\'s session: nothing', () => {
    markFirstRunSession();
    for (const k of WAIT_ORDER) expect(claim(k, { pause: true })).toBe(false);
  });
});

