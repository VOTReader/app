import { describe, it, expect, vi, afterEach } from 'vitest';
import { installShiftedDate, parseInstant } from './clock-shift.js';

const T = Date.UTC(2027, 11, 31, 23, 59, 30);
let undo = null;
afterEach(() => { vi.useRealTimers(); undo?.(); undo = null; });

describe('parseInstant', () => {
  it('reads relative offsets from the real now', () => {
    expect(parseInstant('+30d', 1000)).toBe(1000 + 30 * 86400000);
    expect(parseInstant('-12h', 0)).toBe(-12 * 3600000);
    expect(parseInstant('+90m', 0)).toBe(90 * 60000);
  });
  it('reads ISO instants, Z as UTC', () => {
    expect(parseInstant('2027-12-31T23:59:30Z')).toBe(T);
    expect(parseInstant('2028-02-29')).toBe(new Date(2028, 1, 29).getTime());
  });
  it('refuses what is not an instant', () => {
    expect(() => parseInstant('tomorrow')).toThrow(/not an instant/);
    expect(() => parseInstant('2027-13-45T99:00')).toThrow(/not an instant/);
  });
});

describe('installShiftedDate', () => {
  it('moves now, new Date() and Date() but not dates built from a value', () => {
    const RealDate = Date;
    undo = installShiftedDate(T).restore;
    expect(Math.abs(Date.now() - T)).toBeLessThan(2000);
    expect(Math.abs(new Date().getTime() - T)).toBeLessThan(2000);
    expect(Date()).toMatch(/2027|2028/);
    expect(new Date(0).getTime()).toBe(0);
    expect(new Date(2020, 0, 1).getFullYear()).toBe(2020);
    expect(Date.UTC(2020, 0, 1)).toBe(RealDate.UTC(2020, 0, 1));
    expect(new Date()).toBeInstanceOf(Date);
    expect(new Date()).toBeInstanceOf(RealDate);
    class Sub extends Date {}
    expect(new Sub()).toBeInstanceOf(Sub);
  });

  it('ticks: elapsed time still passes', async () => {
    undo = installShiftedDate(T).restore;
    const a = Date.now();
    await new Promise((r) => setTimeout(r, 30));
    expect(Date.now() - a).toBeGreaterThanOrEqual(20);
  });

  it('fake timers start from the moved instant and give it back', () => {
    undo = installShiftedDate(T).restore;
    vi.useFakeTimers();
    expect(Math.abs(Date.now() - T)).toBeLessThan(2000);
    vi.setSystemTime(0);
    expect(Date.now()).toBe(0);
    vi.useRealTimers();
    expect(Math.abs(Date.now() - T)).toBeLessThan(2000);
  });

  it('restore puts the real Date back', () => {
    const RealDate = Date;
    installShiftedDate(T).restore();
    expect(Date).toBe(RealDate);
  });
});
