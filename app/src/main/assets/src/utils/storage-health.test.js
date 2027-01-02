/* W2.7a — StorageHealth tests.
   ─────────────────────────────
   Plain-module tests (no React). Exercises the detection engine, tier
   computation, risk flags, write-path integration, dismissal state,
   reactivity contract, and periodic refresh lifecycle through the
   public API with injected mock storage via _resetForTests.
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StorageHealth, SAFARI_ANSWER_KEY } from './storage-health.js';
// D5: spy on the toast primitive so onWriteFailure tests don't touch real DOM
// and the dedup behavior is assertable.
import { showToast, hideToast } from './toast.js';
vi.mock('./toast.js', () => ({ showToast: vi.fn(), hideToast: vi.fn() }));

const { TIER, PLATFORM, RISK } = StorageHealth;

/** Helper: build a mock navigator.storage object. */
function mockStorage(opts = {}) {
  return {
    estimate: vi.fn().mockResolvedValue({
      quota: opts.quota ?? 2_400_000_000,
      usage: opts.usage ?? 45_000_000,
    }),
    persisted: vi.fn().mockResolvedValue(opts.persisted ?? true),
    persist: vi.fn().mockResolvedValue(opts.persistResult ?? true),
  };
}

/**
 * Helper: a REALISTIC mock where a granted persist() flips persisted() to true
 * on the next read — exactly how a real browser behaves. Lets us prove the full
 * silent-upgrade chain (persist → re-assess → persisted=true), which the static
 * mockStorage can't (its persisted() is fixed independent of persist()).
 */
function mockStorageGrantable(opts = {}) {
  let _persisted = opts.persisted ?? false;
  return {
    estimate: vi.fn().mockResolvedValue({
      quota: opts.quota ?? 2_000_000_000,
      usage: opts.usage ?? 100_000_000,
    }),
    persisted: vi.fn(() => Promise.resolve(_persisted)),
    persist: vi.fn(() => { _persisted = true; return Promise.resolve(true); }),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
  vi.mocked(showToast).mockClear();
  vi.mocked(hideToast).mockClear();
});

afterEach(() => {
  StorageHealth._resetForTests();
  vi.useRealTimers();
});

/* ═══════════════════════════════════════════════════════════════════
   Platform detection
   ═══════════════════════════════════════════════════════════════════ */

describe('platform detection', () => {
  it('genuine iOS Safari → safari-tab', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
    )).toBe(PLATFORM.SAFARI_TAB);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   Tier computation (through assess)
   ═══════════════════════════════════════════════════════════════════ */

describe('tier computation', () => {
  it('healthy: <50% used, persisted, no risks', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.HEALTHY);
  });

  it('critical: >95% used', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 1_000_000_000, usage: 960_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.CRITICAL);
  });

  it('readonly: write failure this session', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true }),
    });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('QuotaExceededError'));
    expect(StorageHealth.getReport().tier).toBe(TIER.READONLY);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   Risk flags
   ═══════════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════════
   assess() — report shape and edge cases
   ═══════════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════════
   checkBeforeWrite
   ═══════════════════════════════════════════════════════════════════ */

describe('checkBeforeWrite', () => {
  it('not ok when projected usage crosses 95%', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 1_000_000_000, usage: 940_000_000, persisted: true }),
    });
    await StorageHealth.assess();
    const result = StorageHealth.checkBeforeWrite(20_000_000);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('critical');
  });
});

/* ═══════════════════════════════════════════════════════════════════
   onWriteFailure / onWriteSuccess
   ═══════════════════════════════════════════════════════════════════ */

describe('write-path integration', () => {
  it('onWriteFailure transitions to READONLY', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true }),
    });
    await StorageHealth.assess();
    expect(StorageHealth.getReport().tier).toBe(TIER.HEALTHY);

    StorageHealth.onWriteFailure(new Error('QuotaExceeded'));
    expect(StorageHealth.getReport().tier).toBe(TIER.READONLY);
    expect(StorageHealth.getReport().writeFailedThisSession).toBe(true);
    expect(StorageHealth.getReport().risks).toContain(RISK.WRITE_FAILED);
  });

  /* The strip under the bar says "Your last change wasn't saved" on every page until a save lands. A toast said the same words over
     the text, again every eight seconds, for as long as the reader read on (a place is saved every few seconds). */
  it('a failed write is said once, by the strip: no toast over the text, however often it fails', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    for (let i = 0; i < 3; i++) { StorageHealth.onWriteFailure(new DOMException('full', 'QuotaExceededError'), 'vot-notes'); vi.advanceTimersByTime(9000); }
    expect(showToast).not.toHaveBeenCalled();
    expect(StorageHealth.getReport()).toMatchObject({ tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true, writeFailKind: 'full' });
  });

  /* W11 (sweep 2026-10-13): one flag for every store let ANY store's landed save lift the
     "won't be kept" banner while another store's failed write was still only in memory.
     A store's failure is kept under its name; only its own landed save clears it. */
  it('W11: one store\'s landed save does not clear another store\'s failed write', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('quota'), 'vot-notes');
    await StorageHealth.onWriteSuccess('vot-history');
    expect(StorageHealth.getReport().tier).toBe(TIER.READONLY);
    expect(StorageHealth.getReport().writeFailedThisSession).toBe(true);
    expect(StorageHealth.checkBeforeWrite(1).reason).toBe('write-failed');
    expect(hideToast).not.toHaveBeenCalled();
    await StorageHealth.onWriteSuccess('vot-notes');
    expect(StorageHealth.getReport().tier).toBe(TIER.HEALTHY);
    expect(StorageHealth.getReport().writeFailedThisSession).toBe(false);
  });

  it('W11: with two stores failing, the banner stays until both have saved', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('quota'), 'vot-notes');
    StorageHealth.onWriteFailure(new Error('quota'), 'vot-journal');
    await StorageHealth.onWriteSuccess('vot-notes');
    expect(StorageHealth.getReport().writeFailedThisSession).toBe(true);
    await StorageHealth.onWriteSuccess('vot-journal');
    expect(StorageHealth.getReport().writeFailedThisSession).toBe(false);
    expect(StorageHealth.getReport().tier).toBe(TIER.HEALTHY);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   requestPersistence
   ═══════════════════════════════════════════════════════════════════ */

/* v04-03 (improvement sweep 2026-09-22): the stores meet a database a NEWER VOTReader saved. */
describe('a database saved by a newer VOTReader (v04-03)', () => {
  const versionError = () => Object.assign(new Error('newer'), { name: 'VersionError' });

  it('a write that fails on a newer database does not tell the reader their storage is full', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    StorageHealth.onWriteFailure(versionError());
    expect(StorageHealth.getReport().writeFailKind).not.toBe('full');
  });
});

/* ═══════════════════════════════════════════════════════════════════
   ensurePersistence (silent, prompt-free auto-grant) + standalone
   ═══════════════════════════════════════════════════════════════════ */

describe('ensurePersistence (silent auto-grant)', () => {
  it.each([PLATFORM.CHROME, PLATFORM.SAFARI_PWA])('%s, not persisted → silently calls persist() and flips to persisted', async (platform) => {
    const api = mockStorageGrantable({ persisted: false });
    StorageHealth._resetForTests({ platform, storageApi: api });
    await StorageHealth.assess();
    expect(StorageHealth.getReport().persisted).toBe(false);

    await StorageHealth.ensurePersistence();
    expect(api.persist).toHaveBeenCalledTimes(1);
    expect(StorageHealth.getReport().persisted).toBe(true);
  });

  it.each([[PLATFORM.FIREFOX, 'it would ask the reader'], [PLATFORM.SAFARI_TAB, 'it says no there']])('%s → does NOT silently persist: %s', async (platform, _why) => {
    const api = mockStorage({ persisted: false, persistResult: true });
    StorageHealth._resetForTests({ platform, standalone: false, storageApi: api });
    await StorageHealth.assess();
    await StorageHealth.ensurePersistence();
    expect(api.persist).not.toHaveBeenCalled();
  });
});

/* ═══════════════════════════════════════════════════════════════════
   checkFirstDataCreation (Safari's gate)
   ═══════════════════════════════════════════════════════════════════ */

describe('checkFirstDataCreation', () => {
  it('Safari tab, first call → shouldBlock true', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
    const result = StorageHealth.checkFirstDataCreation();
    expect(result.shouldBlock).toBe(true);
    expect(result.reason).toBe('safari-7day');
  });

  it('Safari tab, second call → shouldBlock false (shown this session)', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
    StorageHealth.checkFirstDataCreation();
    expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);
  });

  /* newcomer (2026-11-27): the walk saw it at every session's first save. The reader's answer is kept. */
  describe('the answer outlasts the session', () => {
    afterEach(() => { localStorage.removeItem(SAFARI_ANSWER_KEY); vi.useRealTimers(); });
    it('"Don’t ask again": not asked again on this browser', () => {
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      StorageHealth.checkFirstDataCreation();
      StorageHealth.dismissScenario('safari-7day', 'understood');
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);
    });
  });

  it('Safari PWA → shouldBlock false (nothing is cleared there)', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_PWA });
    expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   setStoresDegraded (E5)
   ═══════════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════════
   Dismissal state
   ═══════════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════════
   Reactivity — subscribe / getVersion
   ═══════════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════════
   start / stop lifecycle
   ═══════════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════════
   _resetForTests
   ═══════════════════════════════════════════════════════════════════ */

/* lw-data-9: driven in Chrome, an evicted (browser-closed) database said "Storage is full". The cause is told apart. */
describe('lw-data-9: a refused write is worded by its cause', () => {
  const fail = async (err, platform = /** @type {any} */ (PLATFORM.CHROME)) => {
    StorageHealth._resetForTests({ platform, storageApi: mockStorage() });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(err, 'vot-notes');
    return StorageHealth.getReport().writeFailKind;
  };
  const named = (name) => Object.assign(new Error('x'), { name });
  it('quota: full', async () => {
    expect(await fail(named('QuotaExceededError'))).toBe('full');
  });
  it('an iPhone that is itself full ends the write without a word of why: full', async () => {
    expect(await fail(named('AbortError'), PLATFORM.SAFARI_TAB)).toBe('full');
    expect(await fail(named('AbortError')), 'another browser would have said').toBe('other');
  });
  // lw-data-10, driven on WebView 113 (the phone app) with the disk filled: the write failed as UnknownError, the
  // browser then closed the database, and the reader was told to back up, then to close and reopen (which opens on
  // an empty library: the database cannot open with no room). The app reads its free space from the phone.
  describe('lw-data-10: the phone app on a full disk', () => {
    let free;
    beforeEach(() => { free = 10 * 1024 * 1024; globalThis.AndroidBridge = {}; /** @type {any} */ (globalThis).OfflineAudio = { refresh: vi.fn(), freeBytes: () => free }; });
    afterEach(() => { delete globalThis.AndroidBridge; delete /** @type {any} */ (globalThis).OfflineAudio; });
    it('an UnknownError with almost no space left is a full disk, and the close after it stays one', async () => {
      expect(await fail(named('UnknownError'))).toBe('full');
      StorageHealth.setDatabaseClosed();
      expect(StorageHealth.getReport().writeFailKind).toBe('full');
    });
  });
});

describe('Safari\'s gate: the first save is not lost (fix list #1)', () => {
  it('runs the blocked gesture once the warning is answered', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB, storageApi: mockStorage(), standalone: false });
    const resume = vi.fn();
    expect(StorageHealth.checkFirstDataCreation(resume).shouldBlock).toBe(true);
    expect(resume).not.toHaveBeenCalled();
    StorageHealth.dismissScenario('safari-7day');
    expect(resume).toHaveBeenCalledTimes(1);
    expect(StorageHealth.getReport().safariGateBlocked).toBe(false);
    StorageHealth.dismissScenario('safari-7day');
    expect(resume).toHaveBeenCalledTimes(1);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   Item 5a (tests-12): platform and detection edges. The hub's 20:47
   ruling on the item-5 escalation set the bar at 95% of 381 = 362
   branch sides; these tests take the detection half of the gap.
   ═══════════════════════════════════════════════════════════════════ */

