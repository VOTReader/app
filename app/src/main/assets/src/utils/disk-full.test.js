import { describe, it, expect } from 'vitest';
import { isQuotaError } from './disk-full.js';

const named = (/** @type {string} */ name, message = 'x') => Object.assign(new Error(message), { name });

describe('isQuotaError', () => {
  it('by its name, by the old number, or only in its words', () => {
    expect(isQuotaError(named('QuotaExceededError'))).toBe(true);
    expect(isQuotaError({ code: 22 })).toBe(true);
    expect(isQuotaError(new Error('The quota has been exceeded.'))).toBe(true);
    expect(isQuotaError('QuotaExceededError')).toBe(true);
  });

  it('any other failure is none, nor is no error at all', () => {
    for (const e of [named('AbortError', 'Transaction aborted'), named('VersionError'), new Error('random'), new Error(''), {}, null, undefined]) {
      expect(isQuotaError(e)).toBe(false);
    }
  });
});
