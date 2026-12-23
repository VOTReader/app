import { describe, it, expect } from 'vitest';
import { isIpad } from './ipad.js';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
describe('isIpad', () => {
  it('a "Macintosh" with a touch screen is one, a Mac and an iPhone are not', () => {
    expect(isIpad({ userAgent: MAC, maxTouchPoints: 5 })).toBe(true);
    expect(isIpad({ userAgent: MAC, maxTouchPoints: 0 })).toBe(false);
    expect(isIpad({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 16_4 like Mac OS X) Safari/604.1' })).toBe(true);
    expect(isIpad({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Safari/604.1', maxTouchPoints: 5 })).toBe(false);
    expect(isIpad(null)).toBe(false);
  });
});
