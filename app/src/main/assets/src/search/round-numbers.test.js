import { describe, it, expect } from 'vitest';
import { roundNumbers } from './numbers.js';

describe('roundNumbers: a round number typed in digits is its words', () => {
  it('beside a word', () => {
    expect(roundNumbers('1000 years')).toBe('thousand years');
    expect(roundNumbers('1,000 years')).toBe('thousand years');
    expect(roundNumbers('300 men')).toBe('three hundred men');
    expect(roundNumbers('100 sheep')).toBe('hundred sheep');
    expect(roundNumbers('feeding of the 5000')).toBe('feeding of the five thousand');
    expect(roundNumbers('12000 from each tribe')).toBe('twelve thousand from each tribe');
  });
  it('never alone, nor in a longer number or a reference', () => {
    for (const q of ['1000', '144000 sealed', '1300 men', '3000:1 a', '666', '40 days', '20000 men', 'psalm 100 make a joyful noise', 'Ps 100 joyful']) expect(roundNumbers(q), q).toBe(q);
  });
});
