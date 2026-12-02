// #24 (held4, hub ruling 11-28): the app's first text size follows the phone's own font size.
import { describe, it, expect, afterEach } from 'vitest';
import { phoneTextScale, seedTextScale, canReadPhoneTextScale } from './phone-text-scale.js';

/** A window with only what each route reads. */
const win = (o = {}) => ({ document, getComputedStyle: window.getComputedStyle.bind(window), ...o });

describe('seedTextScale: the phone scale as a Text size the app offers', () => {
  it.each([
    [1, null], [1.04, null], [null, null], [NaN, null], [0, null], [-1, null], ['abc', null],
    [1.3, '1.3'], [1.15, '1.2'], [1.27, '1.3'], [2, '2'], [0.85, '0.9'],
    [0.5, '0.8'], [9, '3'], ['1.3', '1.3'],
  ])('%j -> %j', (raw, want) => { expect(seedTextScale(raw)).toBe(want); });

  // The APK's getFontScale returns a Kotlin Float, which reaches the page widened to a double: 1.15f is
  // 1.149999976158142, a hair under the half step. The phone's steps snap as their decimal values do.
  it.each([
    [1.15, '1.2'], [0.85, '0.9'], [1.3, '1.3'], [1.5, '1.5'], [1.8, '1.8'], [2, '2'], [1.1, '1.1'], [0.95, null],
  ])('a Float %j from the bridge snaps as its decimal value does', (f, want) => {
    expect(seedTextScale(Math.fround(f))).toBe(want);
    expect(seedTextScale(Math.fround(f))).toBe(seedTextScale(f));
  });
});

describe('phoneTextScale: where each build reads it', () => {
  afterEach(() => { document.getElementById('vot-phone-scale-probe')?.remove(); });

  it('the Android app asks the native side (Configuration.fontScale)', () => {
    expect(phoneTextScale(win({ AndroidBridge: { getFontScale: () => 1.3 } }))).toBe(1.3);
    expect(phoneTextScale(win({ AndroidBridge: { getFontScale: () => '2.0' } }))).toBe(2);
  });

  it('an older APK without getFontScale, or one that throws, reads nothing', () => {
    expect(phoneTextScale(win({ AndroidBridge: {} }))).toBe(null);
    expect(phoneTextScale(win({ AndroidBridge: { getFontScale: () => { throw new Error('x'); } } }))).toBe(null);
    expect(phoneTextScale(win({ AndroidBridge: { getFontScale: () => 0 } }))).toBe(null);
  });

  it('a browser that supports neither route reads nothing (jsdom: no env(), no -apple-system-body)', () => {
    expect(phoneTextScale(win({ CSS: { supports: () => false } }))).toBe(null);
  });

  it('Safari: Dynamic Type through -apple-system-body, 17 px at the standard size', () => {
    const cs = (el) => ({ fontSize: el.id === 'vot-phone-scale-probe' ? '22.1px' : '16px', width: '0px' });
    const w = win({ CSS: { supports: (p, v) => p === 'font' && v === '-apple-system-body' }, getComputedStyle: cs });
    expect(phoneTextScale(w)).toBeCloseTo(1.3, 5);
  });

  it("Chrome: env(preferred-text-scale) through a probe's width", () => {
    const cs = () => ({ fontSize: '16px', width: '130px' });
    const w = win({ CSS: { supports: (p, v) => p === 'width' && /preferred-text-scale/.test(v) }, getComputedStyle: cs });
    expect(phoneTextScale(w)).toBeCloseTo(1.3, 5);
  });

  it('the probe leaves nothing in the page', () => {
    const cs = () => ({ fontSize: '16px', width: '130px' });
    phoneTextScale(win({ CSS: { supports: (p, v) => p === 'width' && /preferred-text-scale/.test(v) }, getComputedStyle: cs }));
    expect(document.getElementById('vot-phone-scale-probe')).toBe(null);
  });

  it('canReadPhoneTextScale says which builds can follow the phone', () => {
    expect(canReadPhoneTextScale(win({ AndroidBridge: { getFontScale: () => 1 } }))).toBe(true);
    expect(canReadPhoneTextScale(win({ AndroidBridge: {} }))).toBe(false);
    expect(canReadPhoneTextScale(win({ CSS: { supports: () => false } }))).toBe(false);
    expect(canReadPhoneTextScale(win({ CSS: { supports: (p, v) => v === '-apple-system-body' } }))).toBe(true);
  });
});
