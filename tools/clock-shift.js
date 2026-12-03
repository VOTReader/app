/* clock-shift — run code as if the machine clock read another instant (lw-engine-11).
   ─────────────────────────────────────────────────────────────────────────────────
   The suite is run with the clock moved (`npm run test:clock -- <instant>`), without touching the system clock and
   without fake timers: only `Date` is replaced, by one that reads the real clock plus a fixed offset. It TICKS, so a
   test that waits on elapsed Date.now() still sees time pass; a frozen Date would hang those and read as date bugs.

   - `new Date()`, `Date.now()` and `Date()` read the shifted clock; `new Date(x)`, `Date.UTC`, `Date.parse` and every
     instance method are the real ones (same prototype, so `instanceof Date` and subclasses still work).
   - vi.useFakeTimers() starts its fake clock from Date.now(), i.e. from the shifted instant, and puts this Date back
     on useRealTimers(); a test that pins its own clock (setSystemTime) is unaffected, which is the point.
   - The zone is the process's: set TZ before the run (tools/test-clock.mjs does) to read an instant as Denver or UTC.

   parseInstant accepts an ISO date-time (local wall time unless it ends in Z or an offset, so with TZ=America/Denver
   '2027-03-14T02:30' is the hour that does not exist and lands on 03:30 MDT, as a phone's clock would) or a relative
   '+30d' / '-12h' / '+90m'. */

const UNITS = { d: 86400000, h: 3600000, m: 60000, s: 1000 };

export function parseInstant(text, realNow = Date.now()) {
  const s = String(text || '').trim();
  const rel = /^([+-])(\d+(?:\.\d+)?)([dhms])$/.exec(s);
  if (rel) return realNow + (rel[1] === '-' ? -1 : 1) * Number(rel[2]) * UNITS[rel[3]];
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) throw new Error(`clock-shift: not an instant: ${JSON.stringify(text)} (ISO date-time or +30d)`);
  const ms = new Date(s.length === 10 ? `${s}T00:00` : s).getTime();
  if (!Number.isFinite(ms)) throw new Error(`clock-shift: not an instant: ${JSON.stringify(text)}`);
  return ms;
}

/* Replace global Date with one offset to `target` (ms since epoch). Returns { offset, restore }. */
export function installShiftedDate(target, global = globalThis) {
  const RealDate = global.Date;
  const offset = target - RealDate.now();
  function ShiftedDate(...args) {
    if (!new.target) return new RealDate(RealDate.now() + offset).toString();
    return Reflect.construct(RealDate, args.length ? args : [RealDate.now() + offset], new.target);
  }
  Object.setPrototypeOf(ShiftedDate, RealDate); // Date.UTC, Date.parse
  ShiftedDate.prototype = RealDate.prototype;
  ShiftedDate.now = () => RealDate.now() + offset;
  ShiftedDate.__clockShift = offset;
  global.Date = ShiftedDate;
  return { offset, restore: () => { global.Date = RealDate; } };
}

/* The same moved clock in a puppeteer page, for every document it loads from now on: real clock + `offset` ms (pass
   the node side's offset so seeds made here and the page agree, and a reload does not jump back), in zone `tz`. */
export async function shiftPageClock(page, offset, tz) {
  if (tz) await page.emulateTimezone(tz);
  await page.evaluateOnNewDocument((off) => {
    const R = Date;
    function S(...a) {
      if (!new.target) return new R(R.now() + off).toString();
      return Reflect.construct(R, a.length ? a : [R.now() + off], new.target);
    }
    Object.setPrototypeOf(S, R);
    S.prototype = R.prototype;
    S.now = () => R.now() + off;
    S.__clockShift = off;
    globalThis.Date = S;
  }, offset);
}

/* `--clock <instant>` for a walk: moves this process's Date (so seeds dated "today" use the moved day) and returns
   { offset, tz } for shiftPageClock, or null without the flag. The zone is TZ (default America/Denver, the phone's). */
export function clockFromArgs(argv) {
  const i = argv.indexOf('--clock');
  if (i < 0) return null;
  if (!process.env.TZ) process.env.TZ = 'America/Denver';
  const { offset } = installShiftedDate(parseInstant(argv[i + 1]));
  return { offset, tz: process.env.TZ };
}
