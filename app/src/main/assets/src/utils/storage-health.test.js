/* W2.7a — StorageHealth tests.
   ─────────────────────────────
   Plain-module tests (no React). Exercises the detection engine, tier
   computation, risk flags, write-path integration, dismissal state,
   reactivity contract, and periodic refresh lifecycle through the
   public API with injected mock storage via _resetForTests.
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StorageHealth, SAFARI_ANSWER_KEY, SAFARI_REST_DAYS, WRITE_FAIL_TOAST_TEXT, WRITE_FAIL_CLOSED_TOAST_TEXT, WRITE_FAIL_OTHER_TOAST_TEXT } from './storage-health.js';
import { PlatformBridge } from './platform-bridge.js';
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
  it('Chrome UA → chrome', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'
    )).toBe(PLATFORM.CHROME);
  });

  it('Edge UA → edge', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 Edg/125.0.0.0'
    )).toBe(PLATFORM.EDGE);
  });

  it('Firefox UA → firefox', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0'
    )).toBe(PLATFORM.FIREFOX);
  });

  it('Safari UA (no Chrome token) → safari-tab', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
    )).toBe(PLATFORM.SAFARI_TAB);
  });

  it('genuine iOS Safari → safari-tab', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
    )).toBe(PLATFORM.SAFARI_TAB);
  });

  // U20: browsers that carry "Safari" but are NOT Safari must NOT receive the
  // Safari-specific 7-day-eviction warning / first-data-creation gate — they
  // fall to the conservative, SILENT UNKNOWN path instead of a wrong warning.
  it('Chrome-iOS (CriOS) → NOT safari (was misclassified)', () => {
    const p = StorageHealth._detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.0.0 Mobile/15E148 Safari/604.1'
    );
    expect(p).not.toBe(PLATFORM.SAFARI_TAB);
    expect(p).toBe(PLATFORM.UNKNOWN);
  });

  it('Firefox-iOS (FxiOS) → NOT safari', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/126.0 Mobile/15E148 Safari/605.1.15'
    )).not.toBe(PLATFORM.SAFARI_TAB);
  });

  it('Edge-iOS (EdgiOS) → edge, not safari', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 EdgiOS/125.0.0.0 Mobile/15E148 Safari/605.1.15'
    )).toBe(PLATFORM.EDGE);
  });

  it('DuckDuckGo-iOS → NOT safari (conservative silent path)', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15'
    )).not.toBe(PLATFORM.SAFARI_TAB);
  });

  it('in-app WebView with a Safari token (Line) → NOT safari', () => {
    expect(StorageHealth._detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Line/13.0.0 Safari/605.1.15'
    )).not.toBe(PLATFORM.SAFARI_TAB);
  });

  it('Android (PlatformBridge.isAndroid) → android-webview', () => {
    // U14: _detectPlatform now routes through the bridge's single source of
    // truth instead of probing window.AndroidBridge directly.
    const orig = PlatformBridge.isAndroid;
    PlatformBridge.isAndroid = true;
    try {
      expect(StorageHealth._detectPlatform()).toBe(PLATFORM.ANDROID_WEBVIEW);
    } finally {
      PlatformBridge.isAndroid = orig;
    }
  });

  it('empty UA → unknown', () => {
    expect(StorageHealth._detectPlatform('')).toBe(PLATFORM.UNKNOWN);
  });

  it('getPlatform caches after first call', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    expect(StorageHealth.getPlatform()).toBe(PLATFORM.CHROME);
    expect(StorageHealth.getPlatform()).toBe(PLATFORM.CHROME);
  });

  it('platform injected via _resetForTests overrides detection', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB, storageApi: mockStorage() });
    const r = await StorageHealth.assess();
    expect(r.platform).toBe(PLATFORM.SAFARI_TAB);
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

  it('caution: >50% used', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 1_000_000_000, usage: 600_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.CAUTION);
  });

  it('caution: not persisted on a prompt engine (Firefox), not installed', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.FIREFOX,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.CAUTION);
  });

  it('NOT caution: not persisted on Chromium (silently upgradable, no user-clickable lever)', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.HEALTHY);
  });

  it('NOT caution: not persisted on a prompt engine when INSTALLED (standalone)', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.FIREFOX,
      standalone: true,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.HEALTHY);
  });

  it('android-webview: persisted=false does NOT force caution (app-private storage is durable)', async () => {
    // On the installed APK the WebView's data is durable app-private storage,
    // so navigator.storage.persisted() returning false is meaningless — the
    // tier must stay healthy and report persisted:true (no false alarm).
    StorageHealth._resetForTests({
      platform: PLATFORM.ANDROID_WEBVIEW,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.HEALTHY);
    expect(r.persisted).toBe(true);
  });

  it('caution: safari-tab platform', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.SAFARI_TAB,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.CAUTION);
  });

  it('warning: >80% used', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 1_000_000_000, usage: 850_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.WARNING);
  });

  it('warning: quota < 100 MB', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 80_000_000, usage: 10_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.WARNING);
  });

  it('critical: >95% used', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 1_000_000_000, usage: 960_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.CRITICAL);
  });

  it('critical: quota < 50 MB', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 40_000_000, usage: 5_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.CRITICAL);
  });

  it('critical: private mode likely (Safari + tiny quota)', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.SAFARI_TAB,
      storageApi: mockStorage({ quota: 100_000_000, usage: 5_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.CRITICAL);
    expect(r.privateModeLikely).toBe(true);
  });

  it('private-mode heuristic does NOT fire on Chrome even with small quota', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 100_000_000, usage: 5_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.privateModeLikely).toBe(false);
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

  it('higher severity wins: >95% beats not-persisted', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 1_000_000_000, usage: 960_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.CRITICAL);
  });

  it('exactly 50% → caution (boundary)', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 1_000_000_000, usage: 500_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.CAUTION);
  });

  it('just under 50% → healthy', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 1_000_000_000, usage: 499_999_999, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.HEALTHY);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   Risk flags
   ═══════════════════════════════════════════════════════════════════ */

describe('risk flags', () => {
  it('safari-tab → safari-7day risk but NOT not-persisted (persist() does not stop the 7-day sweep)', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.SAFARI_TAB,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).toContain(RISK.SAFARI_7DAY);
    expect(r.risks).not.toContain(RISK.NOT_PERSISTED);
  });

  it('android-webview: persisted=false does NOT raise the not-persisted risk (no "protect my data" banner on the APK)', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.ANDROID_WEBVIEW,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).not.toContain(RISK.NOT_PERSISTED);
    expect(r.persisted).toBe(true);
  });

  it('firefox (not installed) + persisted=false → not-persisted risk (the one place a button can grant it)', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.FIREFOX,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).toContain(RISK.NOT_PERSISTED);
  });

  it('chromium (not installed) + persisted=false → NO not-persisted risk (silent upgrade, no user lever)', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).not.toContain(RISK.NOT_PERSISTED);
  });

  it('installed PWA (standalone) suppresses the not-persisted risk even on a prompt engine', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.FIREFOX,
      standalone: true,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).not.toContain(RISK.NOT_PERSISTED);
  });

  it('Safari 16, which has no estimate(), still has the safari-7day risk in a tab and not on the Home Screen', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB, storageApi: /** @type {any} */ ({}) });
    expect((await StorageHealth.assess()).risks).toEqual([RISK.SAFARI_7DAY]);
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB, standalone: true, storageApi: /** @type {any} */ ({}) });
    expect((await StorageHealth.assess()).risks).toEqual([]);
  });

  it('installed PWA (standalone) suppresses the safari-7day risk', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.SAFARI_TAB,
      standalone: true,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).not.toContain(RISK.SAFARI_7DAY);
  });

  it('safari-pwa → ios-pwa-isolate risk', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.SAFARI_PWA,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).toContain(RISK.IOS_PWA_ISOLATE);
    expect(r.risks).not.toContain(RISK.SAFARI_7DAY);
  });

  it('low quota → low-quota risk', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 80_000_000, usage: 10_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).toContain(RISK.LOW_QUOTA);
  });

  it('critical quota → both low-quota and critical-quota risks', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 40_000_000, usage: 5_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).toContain(RISK.LOW_QUOTA);
    expect(r.risks).toContain(RISK.CRITICAL_QUOTA);
  });

  it('private mode → private-mode risk', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.SAFARI_TAB,
      storageApi: mockStorage({ quota: 100_000_000, usage: 5_000_000, persisted: false }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).toContain(RISK.PRIVATE_MODE);
  });

  it('write failure → write-failed risk', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage(),
    });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('quota'));
    expect(StorageHealth.getReport().risks).toContain(RISK.WRITE_FAILED);
  });

  it('quota declining between assessments → quota-declining risk', async () => {
    const api = mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();

    api.estimate.mockResolvedValue({ quota: 1_800_000_000, usage: 100_000_000 });
    const r = await StorageHealth.assess();
    expect(r.risks).toContain(RISK.QUOTA_DECLINING);
  });

  it('healthy Chrome → no risk flags', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r.risks).toEqual([]);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   assess() — report shape and edge cases
   ═══════════════════════════════════════════════════════════════════ */

describe('assess', () => {
  it('returns a complete report shape', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 200_000_000, persisted: true }),
    });
    const r = await StorageHealth.assess();
    expect(r).toMatchObject({
      tier: TIER.HEALTHY,
      platform: PLATFORM.CHROME,
      quota: 2_000_000_000,
      usage: 200_000_000,
      persisted: true,
      writeFailedThisSession: false,
      privateModeLikely: false,
    });
    expect(r.percentUsed).toBeCloseTo(0.1);
    expect(r.remaining).toBe(1_800_000_000);
    expect(r.lastAssessedAt).toBeGreaterThan(0);
    expect(Array.isArray(r.risks)).toBe(true);
  });

  it('storage API unavailable → fallback report with nulls', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: null });
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.HEALTHY);
    expect(r.quota).toBeNull();
    expect(r.usage).toBeNull();
    expect(r.persisted).toBeNull();
  });

  it('storage API unavailable + prior write failure → fallback stays READONLY', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage(),
    });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('quota'));
    await vi.advanceTimersByTimeAsync(0);

    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: null });
    StorageHealth.onWriteFailure(new Error('quota'));
    const r = await StorageHealth.assess();
    expect(r.tier).toBe(TIER.READONLY);
    expect(r.risks).toContain(RISK.WRITE_FAILED);
  });

  it('estimate() rejects → quota/usage null', async () => {
    const api = {
      estimate: vi.fn().mockRejectedValue(new Error('boom')),
      persisted: vi.fn().mockResolvedValue(false),
    };
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    const r = await StorageHealth.assess();
    expect(r.quota).toBeNull();
    expect(r.usage).toBeNull();
  });

  it('persisted() rejects → treated as false (→ caution on a prompt engine)', async () => {
    const api = {
      estimate: vi.fn().mockResolvedValue({ quota: 1_000_000_000, usage: 100_000_000 }),
      persisted: vi.fn().mockRejectedValue(new Error('denied')),
    };
    // Firefox: a prompt engine, so persisted=false legitimately yields caution
    // (Chromium would stay healthy — not-persisted there is the silent-upgrade path).
    StorageHealth._resetForTests({ platform: PLATFORM.FIREFOX, storageApi: api });
    const r = await StorageHealth.assess();
    expect(r.persisted).toBe(false);
    expect(r.tier).toBe(TIER.CAUTION);
  });

  it('estimate returns missing fields → null', async () => {
    const api = {
      estimate: vi.fn().mockResolvedValue({}),
      persisted: vi.fn().mockResolvedValue(true),
    };
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    const r = await StorageHealth.assess();
    expect(r.quota).toBeNull();
    expect(r.usage).toBeNull();
    expect(r.percentUsed).toBeNull();
    expect(r.remaining).toBeNull();
  });

  it('concurrent calls are coalesced — estimate called only once', async () => {
    const api = mockStorage();
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });

    const [r1, r2, r3] = await Promise.all([
      StorageHealth.assess(),
      StorageHealth.assess(),
      StorageHealth.assess(),
    ]);

    expect(api.estimate).toHaveBeenCalledTimes(1);
    expect(r1).toBe(r2);
    expect(r2).toBe(r3);
  });

  it('getReport returns default before first assess', () => {
    StorageHealth._resetForTests();
    const r = StorageHealth.getReport();
    expect(r.tier).toBe(TIER.HEALTHY);
    expect(r.quota).toBeNull();
    expect(r.lastAssessedAt).toBe(0);
  });

  it('getReport returns cached report after assess', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 500_000_000, usage: 100_000_000 }),
    });
    await StorageHealth.assess();
    const r = StorageHealth.getReport();
    expect(r.quota).toBe(500_000_000);
    expect(r.usage).toBe(100_000_000);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   checkBeforeWrite
   ═══════════════════════════════════════════════════════════════════ */

describe('checkBeforeWrite', () => {
  it('ok when plenty of space', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true }),
    });
    await StorageHealth.assess();
    const result = StorageHealth.checkBeforeWrite(1_000_000);
    expect(result.ok).toBe(true);
    expect(result.reason).toBeUndefined();
  });

  it('ok with warning when projected usage crosses 80%', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 1_000_000_000, usage: 790_000_000, persisted: true }),
    });
    await StorageHealth.assess();
    const result = StorageHealth.checkBeforeWrite(20_000_000);
    expect(result.ok).toBe(true);
    expect(result.reason).toBe('warning');
  });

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

  it('not ok when write-failed flag is set', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true }),
    });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('quota'));
    const result = StorageHealth.checkBeforeWrite(1000);
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('write-failed');
  });

  it('ok when no report exists yet', () => {
    StorageHealth._resetForTests();
    const result = StorageHealth.checkBeforeWrite(1_000_000);
    expect(result.ok).toBe(true);
  });

  it('ok when quota/usage are null', async () => {
    const api = {
      estimate: vi.fn().mockResolvedValue({}),
      persisted: vi.fn().mockResolvedValue(true),
    };
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();
    const result = StorageHealth.checkBeforeWrite(1_000_000);
    expect(result.ok).toBe(true);
  });

  it('critical when quota is zero', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage({ quota: 0, usage: 0, persisted: true }),
    });
    await StorageHealth.assess();
    const result = StorageHealth.checkBeforeWrite(1_000);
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

  it('onWriteFailure adds write-failed risk without duplicating', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage(),
    });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('a'));
    StorageHealth.onWriteFailure(new Error('b'));

    const risks = StorageHealth.getReport().risks;
    const writeFailedCount = risks.filter(r => r === RISK.WRITE_FAILED).length;
    expect(writeFailedCount).toBe(1);
  });

  /* D5 — per-action write-failure toast (cooldown-deduped). */
  it('onWriteFailure shows a write-fail toast, deduped within the cooldown', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    StorageHealth.onWriteFailure(new Error('quota'));
    StorageHealth.onWriteFailure(new Error('quota')); // same instant → suppressed
    StorageHealth.onWriteFailure(new Error('quota'));
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(vi.mocked(showToast).mock.calls[0][0].id).toBe('vot-toast-writefail');
    expect(vi.mocked(showToast).mock.calls[0][0].ariaLive).toBe('assertive');
  });

  it('a writer that says it itself (the recorder) gets no toast over its words; the state is the same', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new DOMException('full', 'QuotaExceededError'), '', true);
    expect(showToast).not.toHaveBeenCalled();
    expect(StorageHealth.getReport().writeFailKind).toBe('full');
    StorageHealth.onWriteFailure(new DOMException('full', 'QuotaExceededError'), 'vot-notes');   // another change lost meanwhile is said
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  /* id-datasafe2 171 — the toast opens Your Data in one tap. */
  it('the write-fail toast carries an Open Your data button that asks for Your Data', () => {
    vi.mocked(showToast).mockImplementationOnce((opts) => {
      const el = document.createElement('div');
      el.id = opts.id; el.className = 'vot-toast'; el.textContent = opts.text;
      document.body.appendChild(el);
    });
    const heard = vi.fn();
    window.addEventListener('vot-open-your-data', heard);
    try {
      StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
      StorageHealth.onWriteFailure(new Error('quota'));
      const el = /** @type {HTMLElement} */ (document.getElementById('vot-toast-writefail'));
      expect(el.classList.contains('vot-toast-action')).toBe(true);
      const btn = /** @type {HTMLButtonElement} */ (el.querySelector('button.vot-toast-link'));
      expect(btn.textContent).toBe('Open Your data');
      btn.click();
      expect(hideToast).toHaveBeenCalledWith('vot-toast-writefail');
      expect(heard).toHaveBeenCalledTimes(1);
      expect(/** @type {any} */ (window).__votOpenYourData).toBe(true);
    } finally {
      window.removeEventListener('vot-open-your-data', heard);
      document.getElementById('vot-toast-writefail')?.remove();
      delete (/** @type {any} */ (window)).__votOpenYourData;
    }
  });

  it('re-shows the write-fail toast once the cooldown elapses', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    StorageHealth.onWriteFailure(new Error('quota'));
    expect(showToast).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(8001); // past WRITE_FAIL_TOAST_COOLDOWN_MS (8000)
    StorageHealth.onWriteFailure(new Error('quota'));
    expect(showToast).toHaveBeenCalledTimes(2);
  });

  it('onWriteSuccess hides the toast + resets cooldown so the next failure toasts immediately', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('quota'));
    expect(showToast).toHaveBeenCalledTimes(1);
    await StorageHealth.onWriteSuccess();
    expect(hideToast).toHaveBeenCalledWith('vot-toast-writefail');
    StorageHealth.onWriteFailure(new Error('quota')); // cooldown reset → immediate
    expect(showToast).toHaveBeenCalledTimes(2);
  });

  it('onWriteSuccess clears READONLY and re-assesses', async () => {
    const api = mockStorage({ quota: 2_000_000_000, usage: 100_000_000, persisted: true });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();

    StorageHealth.onWriteFailure(new Error('quota'));
    expect(StorageHealth.getReport().tier).toBe(TIER.READONLY);

    await StorageHealth.onWriteSuccess();
    expect(StorageHealth.getReport().tier).toBe(TIER.HEALTHY);
    expect(StorageHealth.getReport().writeFailedThisSession).toBe(false);
  });

  it('onWriteSuccess is a no-op when no failure recorded', async () => {
    const api = mockStorage();
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();
    const vBefore = StorageHealth.getVersion();

    await StorageHealth.onWriteSuccess();
    expect(StorageHealth.getVersion()).toBe(vBefore);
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

  // Refuter round 1: a health check already running when the failure came in finished first
  // (it still counted the failure) and the store's put landed in the same turn; the success
  // joined that finished check instead of starting a fresh one, and the banner stayed up.
  it('W11: a landed save right after a health check counted its failure still clears it', async () => {
    /** @type {any} */ let held = null;
    const api = {
      estimate: vi.fn().mockResolvedValue({ quota: 2_000_000_000, usage: 100_000_000 }),
      persisted: vi.fn(() => (held ? held.promise : Promise.resolve(true))),
      persist: vi.fn().mockResolvedValue(true),
    };
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();
    /** @type {any} */ let resolvePersisted;
    held = { promise: new Promise((r) => { resolvePersisted = r; }) };
    StorageHealth.onWriteFailure(new Error('quota'), 'vot-notes');   // its check waits on persisted()
    for (let i = 0; i < 10 && api.persisted.mock.calls.length < 2; i++) await Promise.resolve();
    expect(api.persisted).toHaveBeenCalledTimes(2);
    held = null;
    resolvePersisted(true);                                          // the check finishes first ...
    const landed = Promise.resolve().then(() => StorageHealth.onWriteSuccess('vot-notes'));   // ... then the put lands
    await landed;
    expect(StorageHealth.getReport().writeFailedThisSession).toBe(false);
    expect(StorageHealth.getReport().tier).toBe(TIER.HEALTHY);
  });

  it('W11: a failure no store owns (a journal photo or memo) still clears on the next landed save', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('quota'));
    await StorageHealth.onWriteSuccess('vot-notes');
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

  it('setVersionTooNew puts versionTooNew on the report, and a re-assess keeps it', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    expect(StorageHealth.getReport().versionTooNew).toBe(false);
    StorageHealth.setVersionTooNew(true);
    expect(StorageHealth.getReport().versionTooNew).toBe(true);
    await StorageHealth.assess();
    expect(StorageHealth.getReport().versionTooNew, 'the rebuilt report must carry the flag').toBe(true);
  });

  it('a write that fails on a newer database does not tell the reader their storage may be full', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    StorageHealth.onWriteFailure(versionError());
    expect(showToast).not.toHaveBeenCalled();
  });

  it('CONTROL: any other write failure still raises the write-fail toast', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    StorageHealth.onWriteFailure(new Error('quota'));
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});

describe('requestPersistence', () => {
  it('granted → returns true and re-assesses', async () => {
    const api = mockStorage({ persisted: false, persistResult: true });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();
    expect(StorageHealth.getReport().persisted).toBe(false);

    const result = await StorageHealth.requestPersistence();
    expect(result).toBe(true);
    expect(api.persist).toHaveBeenCalledTimes(1);
  });

  it('denied → returns false, no re-assess', async () => {
    const api = mockStorage({ persisted: false, persistResult: false });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();
    api.estimate.mockClear();

    const result = await StorageHealth.requestPersistence();
    expect(result).toBe(false);
    expect(api.estimate).not.toHaveBeenCalled();
  });

  it('persist() throws → returns false', async () => {
    const api = {
      estimate: vi.fn().mockResolvedValue({ quota: 1_000_000_000, usage: 100_000_000 }),
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn().mockRejectedValue(new Error('nope')),
    };
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    const result = await StorageHealth.requestPersistence();
    expect(result).toBe(false);
  });

  it('persist() not available → returns false', async () => {
    const api = {
      estimate: vi.fn().mockResolvedValue({ quota: 1_000_000_000, usage: 100_000_000 }),
      persisted: vi.fn().mockResolvedValue(false),
    };
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    const result = await StorageHealth.requestPersistence();
    expect(result).toBe(false);
  });

  it('storage API unavailable → returns false', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: null });
    const result = await StorageHealth.requestPersistence();
    expect(result).toBe(false);
  });

  it('already persisted → returns true WITHOUT a redundant persist() call', async () => {
    const api = mockStorage({ persisted: true });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();
    api.persist.mockClear();
    const result = await StorageHealth.requestPersistence();
    expect(result).toBe(true);
    expect(api.persist).not.toHaveBeenCalled();
  });
});

/* ═══════════════════════════════════════════════════════════════════
   ensurePersistence (silent, prompt-free auto-grant) + standalone
   ═══════════════════════════════════════════════════════════════════ */

describe('ensurePersistence (silent auto-grant)', () => {
  it('Chromium + not persisted → silently calls persist() and flips to persisted', async () => {
    const api = mockStorageGrantable({ persisted: false });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();
    expect(StorageHealth.getReport().persisted).toBe(false);

    await StorageHealth.ensurePersistence();
    expect(api.persist).toHaveBeenCalledTimes(1);
    expect(StorageHealth.getReport().persisted).toBe(true);
  });

  it('Firefox (prompt engine) → does NOT silently persist (would surprise the user)', async () => {
    const api = mockStorage({ persisted: false, persistResult: true });
    StorageHealth._resetForTests({ platform: PLATFORM.FIREFOX, storageApi: api });
    await StorageHealth.assess();
    await StorageHealth.ensurePersistence();
    expect(api.persist).not.toHaveBeenCalled();
  });

  it('Safari → does NOT silently persist (avoids false "protected" while the 7-day sweep still applies)', async () => {
    const api = mockStorage({ persisted: false, persistResult: true });
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB, storageApi: api });
    await StorageHealth.assess();
    await StorageHealth.ensurePersistence();
    expect(api.persist).not.toHaveBeenCalled();
  });

  it('already persisted → no-op (no redundant persist call)', async () => {
    const api = mockStorage({ persisted: true });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();
    api.persist.mockClear();
    await StorageHealth.ensurePersistence();
    expect(api.persist).not.toHaveBeenCalled();
  });

  it('start() silently secures persistence on Chromium', async () => {
    const api = mockStorageGrantable({ persisted: false });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    StorageHealth.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.persist).toHaveBeenCalledTimes(1);
    expect(StorageHealth.getReport().persisted).toBe(true);
    StorageHealth.stop();
  });
});

describe('standalone / installed detection', () => {
  it('_isStandalone honors the test override', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage(), standalone: true });
    expect(StorageHealth._isStandalone()).toBe(true);
  });

  it('_isStandalone defaults to false in a plain (non-standalone) environment', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    expect(StorageHealth._isStandalone()).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   checkFirstDataCreation (Safari 7-day gate)
   ═══════════════════════════════════════════════════════════════════ */

describe('checkFirstDataCreation', () => {
  it('non-Safari platform → shouldBlock false', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    expect(StorageHealth.checkFirstDataCreation()).toEqual({ shouldBlock: false });
  });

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

  it('Safari tab, dismissed → shouldBlock false', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
    StorageHealth.dismissScenario('safari-7day');
    expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);
  });

  /* newcomer (2026-11-27): the walk saw it at every session's first save. The reader's answer is kept. */
  describe('the answer outlasts the session', () => {
    afterEach(() => { localStorage.removeItem(SAFARI_ANSWER_KEY); vi.useRealTimers(); });
    it('Back or Escape (no answer): this session only, as before', () => {
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      StorageHealth.dismissScenario('safari-7day');
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(true);
    });
    it('"Don’t ask again": not asked again on this browser', () => {
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      StorageHealth.checkFirstDataCreation();
      StorageHealth.dismissScenario('safari-7day', 'understood');
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);
    });
    it('"Not now": not asked for SAFARI_REST_DAYS, then asked again', () => {
      vi.useFakeTimers({ now: Date.UTC(2026, 10, 27) });
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      StorageHealth.dismissScenario('safari-7day', 'later');
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);
      vi.setSystemTime(Date.UTC(2026, 10, 27) + SAFARI_REST_DAYS * 86400000);
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(true);
    });
  });

  it('Safari PWA → shouldBlock false (PWA is safe from 7-day eviction)', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_PWA });
    expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);
  });

  it('installed (standalone) Safari → shouldBlock false (Home Screen / Add to Dock is exempt)', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB, standalone: true });
    expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);
  });

  it('resets across _resetForTests', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
    StorageHealth.checkFirstDataCreation();
    expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);

    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
    expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(true);
  });

  it('bumps version when shouldBlock fires', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
    const vBefore = StorageHealth.getVersion();
    StorageHealth.checkFirstDataCreation();
    expect(StorageHealth.getVersion()).toBe(vBefore + 1);
  });

  it('does not bump version when shouldBlock is false', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    const vBefore = StorageHealth.getVersion();
    StorageHealth.checkFirstDataCreation();
    expect(StorageHealth.getVersion()).toBe(vBefore);
  });

  it('sets safariGateBlocked in report when shouldBlock fires', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.SAFARI_TAB,
      storageApi: { estimate: () => Promise.resolve({ quota: 1e9, usage: 1e6 }), persisted: () => Promise.resolve(false) },
    });
    await StorageHealth.assess();
    expect(StorageHealth.getReport().safariGateBlocked).toBe(false);
    StorageHealth.checkFirstDataCreation();
    expect(StorageHealth.getReport().safariGateBlocked).toBe(true);
  });

  it('dismissScenario clears safariGateBlocked', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.SAFARI_TAB,
      storageApi: { estimate: () => Promise.resolve({ quota: 1e9, usage: 1e6 }), persisted: () => Promise.resolve(false) },
    });
    await StorageHealth.assess();
    StorageHealth.checkFirstDataCreation();
    expect(StorageHealth.getReport().safariGateBlocked).toBe(true);
    StorageHealth.dismissScenario('safari-7day');
    expect(StorageHealth.getReport().safariGateBlocked).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   setStoresDegraded (E5)
   ═══════════════════════════════════════════════════════════════════ */

describe('noteStoreOpenRefused (lw-engine-17: the database did not open, not just slow)', () => {
  it('records the refusal, bumps once, and lets go once no store is degraded', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    expect(StorageHealth.storeOpenRefused()).toBe(false);
    StorageHealth.setStoresDegraded(true);
    const v = StorageHealth.getVersion();
    StorageHealth.noteStoreOpenRefused();
    expect(StorageHealth.storeOpenRefused()).toBe(true);
    expect(StorageHealth.getVersion()).toBe(v + 1);
    StorageHealth.noteStoreOpenRefused();
    expect(StorageHealth.getVersion(), 'the same refusal again is no news').toBe(v + 1);
    StorageHealth.setStoresDegraded(false);
    expect(StorageHealth.storeOpenRefused()).toBe(false);
  });
});

describe('setStoresDegraded (E5)', () => {
  const healthyApi = {
    estimate: () => Promise.resolve({ quota: 1e9, usage: 1e6 }),
    persisted: () => Promise.resolve(true),
  };

  it('default report carries storesDegraded:false', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    expect(StorageHealth.getReport().storesDegraded).toBe(false);
  });

  it('flips the report flag + bumps version', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: healthyApi });
    await StorageHealth.assess();
    expect(StorageHealth.getReport().storesDegraded).toBe(false);
    const vBefore = StorageHealth.getVersion();
    StorageHealth.setStoresDegraded(true);
    expect(StorageHealth.getReport().storesDegraded).toBe(true);
    expect(StorageHealth.getVersion()).toBe(vBefore + 1);
  });

  it('clearing flips it back + bumps again', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: healthyApi });
    await StorageHealth.assess();
    StorageHealth.setStoresDegraded(true);
    const v = StorageHealth.getVersion();
    StorageHealth.setStoresDegraded(false);
    expect(StorageHealth.getReport().storesDegraded).toBe(false);
    expect(StorageHealth.getVersion()).toBe(v + 1);
  });

  it('no-op early-return: setting the same value does not bump', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    StorageHealth.setStoresDegraded(true);
    const v = StorageHealth.getVersion();
    StorageHealth.setStoresDegraded(true);
    expect(StorageHealth.getVersion()).toBe(v);
  });

  it('resets across _resetForTests', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    StorageHealth.setStoresDegraded(true);
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    expect(StorageHealth.getReport().storesDegraded).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   Dismissal state
   ═══════════════════════════════════════════════════════════════════ */

describe('dismissal state', () => {
  it('isDismissed returns false for unknown scenarios', () => {
    StorageHealth._resetForTests();
    expect(StorageHealth.isDismissed('persist-banner')).toBe(false);
  });

  it('dismissScenario marks scenario as dismissed', () => {
    StorageHealth._resetForTests();
    StorageHealth.dismissScenario('persist-banner');
    expect(StorageHealth.isDismissed('persist-banner')).toBe(true);
  });

  it('dismissal is per-session (cleared by _resetForTests)', () => {
    StorageHealth._resetForTests();
    StorageHealth.dismissScenario('persist-banner');
    StorageHealth._resetForTests();
    expect(StorageHealth.isDismissed('persist-banner')).toBe(false);
  });

  it('dismissScenario bumps version', () => {
    StorageHealth._resetForTests();
    const v = StorageHealth.getVersion();
    StorageHealth.dismissScenario('persist-banner');
    expect(StorageHealth.getVersion()).toBe(v + 1);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   Reactivity — subscribe / getVersion
   ═══════════════════════════════════════════════════════════════════ */

describe('reactivity', () => {
  it('version increments on assess', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage(),
    });
    const v0 = StorageHealth.getVersion();
    await StorageHealth.assess();
    expect(StorageHealth.getVersion()).toBe(v0 + 1);
  });

  it('subscribers are notified on assess', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage(),
    });
    const cb = vi.fn();
    StorageHealth.subscribe(cb);
    await StorageHealth.assess();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('unsubscribe stops notifications', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage(),
    });
    const cb = vi.fn();
    const unsub = StorageHealth.subscribe(cb);
    unsub();
    await StorageHealth.assess();
    expect(cb).not.toHaveBeenCalled();
  });

  it('subscriber that throws does not block siblings', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage(),
    });
    const bad = vi.fn(() => { throw new Error('bad'); });
    const good = vi.fn();
    StorageHealth.subscribe(bad);
    StorageHealth.subscribe(good);
    await StorageHealth.assess();
    expect(bad).toHaveBeenCalled();
    expect(good).toHaveBeenCalled();
  });

  it('onWriteFailure bumps version', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage(),
    });
    await StorageHealth.assess();
    const v = StorageHealth.getVersion();
    StorageHealth.onWriteFailure(new Error('quota'));
    // onWriteFailure bumps once immediately, then assess bumps again
    expect(StorageHealth.getVersion()).toBeGreaterThan(v);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   start / stop lifecycle
   ═══════════════════════════════════════════════════════════════════ */

describe('start / stop', () => {
  it('start kicks off an initial assess', async () => {
    const api = mockStorage();
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    StorageHealth.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.estimate).toHaveBeenCalledTimes(1);
    StorageHealth.stop();
  });

  it('start is idempotent', async () => {
    const api = mockStorage();
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    StorageHealth.start();
    StorageHealth.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.estimate).toHaveBeenCalledTimes(1);
    StorageHealth.stop();
  });

  it('periodic refresh fires after REFRESH_INTERVAL_MS', async () => {
    const api = mockStorage();
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    StorageHealth.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.estimate).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(300_000);
    expect(api.estimate).toHaveBeenCalledTimes(2);
    StorageHealth.stop();
  });

  it('stop clears interval — no more periodic refreshes', async () => {
    const api = mockStorage();
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    StorageHealth.start();
    await vi.advanceTimersByTimeAsync(0);
    StorageHealth.stop();
    api.estimate.mockClear();

    await vi.advanceTimersByTimeAsync(600_000);
    expect(api.estimate).not.toHaveBeenCalled();
  });

  it('stop is idempotent', () => {
    StorageHealth._resetForTests();
    expect(() => {
      StorageHealth.stop();
      StorageHealth.stop();
    }).not.toThrow();
  });
});

/* ═══════════════════════════════════════════════════════════════════
   _resetForTests
   ═══════════════════════════════════════════════════════════════════ */

/* lw-data-9: driven in Chrome, an evicted (browser-closed) database said "Storage is full". The cause is told apart. */
describe('lw-data-9: a refused write is worded by its cause', () => {
  const fail = async (err) => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    vi.mocked(showToast).mockClear();
    StorageHealth.onWriteFailure(err, 'vot-notes');
    return { kind: StorageHealth.getReport().writeFailKind, text: vi.mocked(showToast).mock.calls[0][0].text };
  };
  const named = (name) => Object.assign(new Error('x'), { name });
  it('quota: full, the free-space words', async () => {
    expect(await fail(named('QuotaExceededError'))).toEqual({ kind: 'full', text: WRITE_FAIL_TOAST_TEXT });
  });
  it('a transaction on a closed connection: closed, back-up-then-reopen words, and the Your data button (lw-engine-17)', async () => {
    expect(await fail(named('InvalidStateError'))).toEqual({ kind: 'closed', text: WRITE_FAIL_CLOSED_TOAST_TEXT });
    expect(WRITE_FAIL_CLOSED_TOAST_TEXT).toMatch(/Back up now/);
    const el = document.getElementById(vi.mocked(showToast).mock.calls[0][0].id);
    if (el) expect(el.querySelector('button.vot-toast-link')).not.toBeNull();
  });
  it('anything else: other, without blaming a full disk', async () => {
    const r = await fail(named('UnknownError'));
    expect(r).toEqual({ kind: 'other', text: WRITE_FAIL_OTHER_TOAST_TEXT });
    expect(r.text).not.toMatch(/full/);
  });
  it('the browser closing the database makes the next failure, and one already shown, "closed"', async () => {
    await fail(named('UnknownError'));
    StorageHealth.setDatabaseClosed();
    expect(StorageHealth.getReport().writeFailKind).toBe('closed');
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    StorageHealth.setDatabaseClosed();
    StorageHealth.onWriteFailure(named('AbortError'), 'vot-notes');
    expect(StorageHealth.getReport().writeFailKind).toBe('closed');
  });
  // lw-data-10, driven on WebView 113 (the phone app) with the disk filled: the write failed as UnknownError, the
  // browser then closed the database, and the reader was told to back up, then to close and reopen (which opens on
  // an empty library: the database cannot open with no room). The app reads its free space from the phone.
  describe('lw-data-10: the phone app on a full disk', () => {
    let free;
    beforeEach(() => { free = 10 * 1024 * 1024; globalThis.AndroidBridge = {}; /** @type {any} */ (globalThis).OfflineAudio = { refresh: vi.fn(), freeBytes: () => free }; });
    afterEach(() => { delete globalThis.AndroidBridge; delete /** @type {any} */ (globalThis).OfflineAudio; });
    it('an UnknownError with almost no space left is a full disk, and the close after it stays one', async () => {
      expect(await fail(named('UnknownError'))).toEqual({ kind: 'full', text: WRITE_FAIL_TOAST_TEXT });
      StorageHealth.setDatabaseClosed();
      expect(StorageHealth.getReport().writeFailKind).toBe('full');
    });
    it('a close with the disk full turns an earlier "other" into full', async () => {
      free = 900e6;
      await fail(named('UnknownError'));
      expect(StorageHealth.getReport().writeFailKind).toBe('other');
      free = 1e6;
      StorageHealth.setDatabaseClosed();
      expect(StorageHealth.getReport().writeFailKind).toBe('full');
    });
    it('the free space is read fresh each time, not the mirror from boot', () => {
      StorageHealth.diskNearlyFull();
      expect(/** @type {any} */ (globalThis).OfflineAudio.refresh).toHaveBeenCalled();
    });
    it('room left, or a browser: nothing changes', async () => {
      free = 900e6;
      expect(StorageHealth.diskNearlyFull()).toBe(false);
      free = -1;
      expect(StorageHealth.diskNearlyFull()).toBe(false);
      delete globalThis.AndroidBridge;
      free = 1e6;
      expect(StorageHealth.diskNearlyFull()).toBe(false);
      expect(await fail(named('UnknownError'))).toEqual({ kind: 'other', text: WRITE_FAIL_OTHER_TOAST_TEXT });
    });
  });
  /* lw-engine-20 (review LOW 3): in Chrome a real full disk fails a write as UnknownError (then the browser closes the
     database), never naming the disk, and a browser cannot read its free space. The reader is still told 'other' /
     'closed' (no guess in the words), but room may help: the search index (rebuilt offline) may give way for it. */
  it('lw-engine-20: in a browser an UnknownError write says room may help; a closed or other cause alone does not', async () => {
    await fail(named('UnknownError'));
    expect(StorageHealth.roomMayHelp()).toBe(true);
    StorageHealth.setDatabaseClosed();
    expect(StorageHealth.getReport().writeFailKind).toBe('closed');
    expect(StorageHealth.roomMayHelp(), 'the close after it does not undo it').toBe(true);
    await fail(named('InvalidStateError'));
    expect(StorageHealth.roomMayHelp()).toBe(false);
    await fail(named('AbortError'));
    expect(StorageHealth.roomMayHelp()).toBe(false);
    await fail(named('QuotaExceededError'));
    expect(StorageHealth.roomMayHelp()).toBe(true);
  });
  it('lw-engine-20: in the phone app an UnknownError with room left is not taken for a full disk', async () => {
    globalThis.AndroidBridge = {}; /** @type {any} */ (globalThis).OfflineAudio = { refresh: () => {}, freeBytes: () => 900e6 };
    try {
      await fail(named('UnknownError'));
      expect(StorageHealth.roomMayHelp()).toBe(false);
    } finally { delete globalThis.AndroidBridge; delete /** @type {any} */ (globalThis).OfflineAudio; }
  });
  it('a landed save clears the kind with the failure', async () => {
    await fail(named('QuotaExceededError'));
    await StorageHealth.onWriteSuccess('vot-notes');
    expect(StorageHealth.getReport().writeFailKind).toBe(null);
  });
});

describe('_resetForTests', () => {
  it('clears all state', async () => {
    StorageHealth._resetForTests({
      platform: PLATFORM.CHROME,
      storageApi: mockStorage(),
    });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure(new Error('x'));
    StorageHealth.dismissScenario('test');

    StorageHealth._resetForTests();
    expect(StorageHealth.getReport().lastAssessedAt).toBe(0);
    expect(StorageHealth.getVersion()).toBe(0);
    expect(StorageHealth.isDismissed('test')).toBe(false);
  });

  it('accepts platform override', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.FIREFOX });
    expect(StorageHealth.getPlatform()).toBe(PLATFORM.FIREFOX);
  });

  it('accepts storageApi override', async () => {
    const api = mockStorage({ quota: 999, usage: 111 });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    const r = await StorageHealth.assess();
    expect(r.quota).toBe(999);
    expect(r.usage).toBe(111);
  });
});

/* W8 (sweep 2026-10-13): another tab cleared the library or imported a backup (utils/other-tabs.js).
   The flag rides every report, built before the first assess or after it. */
describe('W8: the library was changed in another tab', () => {
  it('setLibraryElsewhere puts it on the report, before and after an assess and a failed write', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    StorageHealth.setLibraryElsewhere('changing');
    expect(StorageHealth.getReport().libraryElsewhere, 'no assess yet').toBe('changing');
    await StorageHealth.assess();
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changing');
    StorageHealth.setLibraryElsewhere('changed');
    StorageHealth.onWriteFailure(new Error('x'));
    expect(StorageHealth.getReport().libraryElsewhere).toBe('changed');
    StorageHealth.setLibraryElsewhere(null);
    expect(StorageHealth.getReport().libraryElsewhere).toBeNull();
  });
});

describe('safari 7-day gate: the first save is not lost (fix list #1)', () => {
  it('shows the warning even when no storage report exists yet', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB, storageApi: mockStorage(), standalone: false });
    expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(true);
    expect(StorageHealth.getReport().safariGateBlocked).toBe(true);
  });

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

  it('a resume that throws still clears the gate', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB, storageApi: mockStorage(), standalone: false });
    StorageHealth.checkFirstDataCreation(() => { throw new Error('boom'); });
    expect(() => StorageHealth.dismissScenario('safari-7day')).not.toThrow();
    expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   Item 5a (tests-12): platform and detection edges. The hub's 20:47
   ruling on the item-5 escalation set the bar at 95% of 381 = 362
   branch sides; these tests take the detection half of the gap.
   ═══════════════════════════════════════════════════════════════════ */

describe('item 5a (tests-12): platform and detection edges', () => {
  const SAFARI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

  /** Run body with window.matchMedia stubbed to answer per query.
   * jsdom's MediaQueryList is far wider than the two fields read here. */
  function withMatchMedia(answer, body) {
    const orig = window.matchMedia;
    window.matchMedia = /** @type {any} */ ((query) => ({ matches: answer(query), media: query }));
    try { return body(); } finally {
      if (orig === undefined) delete window.matchMedia;
      else window.matchMedia = orig;
    }
  }

  it('no navigator at all → assess falls back, platform detects unknown', async () => {
    vi.stubGlobal('navigator', undefined);
    try {
      StorageHealth._resetForTests();
      const r = await StorageHealth.assess();
      expect(r.tier).toBe(TIER.HEALTHY);
      expect(r.platform).toBe(PLATFORM.UNKNOWN);
      expect(r.quota).toBeNull();
      expect(StorageHealth.getPlatform()).toBe(PLATFORM.UNKNOWN);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Safari UA + navigator.standalone → safari-pwa', () => {
    vi.stubGlobal('navigator', { standalone: true });
    try {
      expect(StorageHealth._detectPlatform(SAFARI_UA)).toBe(PLATFORM.SAFARI_PWA);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('matchMedia display-mode standalone → installed', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    expect(withMatchMedia((q) => q === '(display-mode: standalone)', () => StorageHealth._isStandalone())).toBe(true);
  });

  it('matchMedia window-controls-overlay → installed', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    expect(withMatchMedia((q) => q === '(display-mode: window-controls-overlay)', () => StorageHealth._isStandalone())).toBe(true);
  });

  it('matchMedia minimal-ui → installed', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    expect(withMatchMedia((q) => q === '(display-mode: minimal-ui)', () => StorageHealth._isStandalone())).toBe(true);
  });

  it('matchMedia fullscreen → installed', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    expect(withMatchMedia((q) => q === '(display-mode: fullscreen)', () => StorageHealth._isStandalone())).toBe(true);
  });

  it('matchMedia all browser + navigator.standalone → installed', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    vi.stubGlobal('navigator', { standalone: true });
    try {
      expect(withMatchMedia(() => false, () => StorageHealth._isStandalone())).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('storage without persisted() → persisted is false', async () => {
    const api = {
      estimate: vi.fn().mockResolvedValue({ quota: 1_000_000_000, usage: 100_000_000 }),
      persist: vi.fn().mockResolvedValue(true),
    };
    StorageHealth._resetForTests({ platform: PLATFORM.FIREFOX, storageApi: api });
    const r = await StorageHealth.assess();
    expect(r.persisted).toBe(false);
    expect(r.tier).toBe(TIER.CAUTION);
  });

  it('an unsubscribe taken before a reset is a silent no-op', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    const unsub = StorageHealth.subscribe(() => {});
    StorageHealth._resetForTests();
    const v = StorageHealth.getVersion();
    expect(() => unsub()).not.toThrow();
    expect(StorageHealth.getVersion()).toBe(v);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   item 5b (tests-12): the uncovered sides
   ───────────────────────────────────────────────────────────────────
   Baseline (single suite): 149 tests, branch 91.07% (347/381). The
   uncovered sides the hub's split left for 5b: setStoresUnreadable /
   noteUnreadableWrite / setDataMissing / setVersionTooNew /
   setLibraryElsewhere (never called), the quota-message arm of
   _failKind, setDatabaseClosed with no report yet, diskNearlyFull
   without a refresh hook, the in-flight guard and the denied arm of
   ensurePersistence, noteStoreOpenRefused with a report, and the
   hidden / stale arms of start's interval and visibility handler.
   The two typeof-window sides (_detectPlatform, _isStandalone) stay
   uncovered: untestable in this repo (5a).
   ═══════════════════════════════════════════════════════════════════ */
describe('item 5b (tests-12): the uncovered sides', () => {
  it('setStoresUnreadable sorts names and reports them; the same set again is no news; a non-list clears', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    StorageHealth.setStoresUnreadable(['vot-notes', 'vot-journal']);
    expect(StorageHealth.getStoresUnreadable()).toEqual(['vot-journal', 'vot-notes']);
    const v = StorageHealth.getVersion();
    StorageHealth.setStoresUnreadable(['vot-journal', 'vot-notes']);
    expect(StorageHealth.getVersion(), 'the same set again is no news').toBe(v);
    StorageHealth.setStoresUnreadable(/** @type {any} */ ('not-a-list'));
    expect(StorageHealth.getStoresUnreadable()).toEqual([]);
  });

  it('setStoresUnreadable after an assess re-renders the report', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    const v = StorageHealth.getVersion();
    StorageHealth.setStoresUnreadable(['vot-notes']);
    expect(StorageHealth.getStoresUnreadable()).toEqual(['vot-notes']);
    expect(StorageHealth.getVersion()).toBe(v + 1);
  });

  it('noteUnreadableWrite warns once per store per session', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    StorageHealth.noteUnreadableWrite('vot-notes');
    expect(vi.mocked(showToast)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(showToast).mock.calls[0][0].text).toMatch(/notes/);
    StorageHealth.noteUnreadableWrite('vot-notes');
    expect(vi.mocked(showToast)).toHaveBeenCalledTimes(1);
    StorageHealth.noteUnreadableWrite('vot-journal');
    expect(vi.mocked(showToast)).toHaveBeenCalledTimes(2);
  });

  it('noteUnreadableWrite with the toast on screen adds the Your data button', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    const el = document.createElement('div');
    el.id = 'vot-toast-unreadable';
    document.body.appendChild(el);
    try {
      StorageHealth.noteUnreadableWrite('vot-journal');
      const btn = el.querySelector('button.vot-toast-link');
      expect(btn).not.toBeNull();
      /** @type {any} */ (btn).click();
      expect(vi.mocked(hideToast)).toHaveBeenCalledWith('vot-toast-unreadable');
      expect(/** @type {any} */ (window).__votOpenYourData).toBe(true);
    } finally {
      el.remove();
      delete /** @type {any} */ (window).__votOpenYourData;
    }
  });

  it('setDataMissing(null) with no report clears to the default report', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    StorageHealth.setDataMissing(null);
    expect(StorageHealth.getReport().dataMissing).toBeNull();
  });

  it('setDataMissing puts the finding on the report', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    const finding = { name: 'vot-notes', at: 1, then: { a: 1 }, now: null };
    StorageHealth.setDataMissing(finding);
    expect(StorageHealth.getReport().dataMissing).toEqual(finding);
  });

  it('setting the same version flag is a no-op', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    const v = StorageHealth.getVersion();
    StorageHealth.setVersionTooNew(false);
    expect(StorageHealth.getVersion()).toBe(v);
  });

  it('setVersionTooNew(true) before any report still lands on the next assess', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    StorageHealth.setVersionTooNew(true);
    expect(StorageHealth.getReport().versionTooNew).toBe(false);
    const r = await StorageHealth.assess();
    expect(r.versionTooNew).toBe(true);
  });

  it('setVersionTooNew(true) flips the live report', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    expect(StorageHealth.getReport().versionTooNew).toBe(false);
    StorageHealth.setVersionTooNew(true);
    expect(StorageHealth.getReport().versionTooNew).toBe(true);
  });

  it('setting the same library state is a no-op', () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME });
    const v = StorageHealth.getVersion();
    StorageHealth.setLibraryElsewhere(null);
    expect(StorageHealth.getVersion()).toBe(v);
  });

  it('a quota message without the error name still reads full', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure({ message: 'storage quota exceeded while saving' }, 'vot-notes');
    expect(StorageHealth.getReport().writeFailKind).toBe('full');
    expect(StorageHealth.getReport().tier).toBe(TIER.READONLY);
  });

  it('an error with no message at all still reads other', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    StorageHealth.onWriteFailure({}, 'vot-notes');
    expect(StorageHealth.getReport().writeFailKind).toBe('other');
  });

  it('a close before any report still rewords the failure to closed', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    StorageHealth.onWriteFailure(new Error('boom'), 'vot-notes');
    StorageHealth.setDatabaseClosed();
    const r = await StorageHealth.assess();
    expect(r.writeFailKind).toBe('closed');
  });

  it('diskNearlyFull without a refresh hook still reads the mirror; a throwing mirror reads as not-full', () => {
    globalThis.AndroidBridge = {};
    /** @type {any} */ (globalThis).OfflineAudio = { freeBytes: () => 1024 };
    try {
      expect(StorageHealth.diskNearlyFull()).toBe(true);
      /** @type {any} */ (globalThis).OfflineAudio = { freeBytes: () => { throw new Error('mirror dead'); } };
      expect(StorageHealth.diskNearlyFull()).toBe(false);
    } finally {
      delete globalThis.AndroidBridge;
      delete /** @type {any} */ (globalThis).OfflineAudio;
    }
  });

  it('a second ensurePersistence while one is in flight does not call persist again', async () => {
    /** @type {(() => void) | null} */
    let releasePersist = null;
    const api = {
      estimate: vi.fn().mockResolvedValue({ quota: 1e9, usage: 1e6 }),
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn(() => new Promise((resolve) => { releasePersist = () => resolve(true); })),
    };
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    const first = StorageHealth.ensurePersistence();
    const second = StorageHealth.ensurePersistence();
    await second;
    expect(api.persist).toHaveBeenCalledTimes(1);
    if (releasePersist) releasePersist();
    await first;
    expect(api.persist).toHaveBeenCalledTimes(1);
  });

  it('a denied persist is not a re-assess', async () => {
    const api = mockStorage({ persisted: false, persistResult: false });
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    await StorageHealth.assess();
    expect(StorageHealth.getReport().persisted).toBe(false);
    const v = StorageHealth.getVersion();
    await StorageHealth.ensurePersistence();
    expect(api.persist).toHaveBeenCalledTimes(1);
    expect(StorageHealth.getReport().persisted).toBe(false);
    expect(StorageHealth.getVersion(), 'no re-assess on a denial').toBe(v);
  });

  it('noteStoreOpenRefused with a report re-renders it', async () => {
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: mockStorage() });
    await StorageHealth.assess();
    expect(StorageHealth.storeOpenRefused()).toBe(false);
    const before = StorageHealth.getReport();
    const v = StorageHealth.getVersion();
    StorageHealth.noteStoreOpenRefused();
    expect(StorageHealth.storeOpenRefused()).toBe(true);
    expect(StorageHealth.getVersion()).toBe(v + 1);
    expect(StorageHealth.getReport()).not.toBe(before);
  });

  it('the periodic refresh skips a hidden tab', async () => {
    const api = mockStorage();
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    StorageHealth.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.estimate).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try {
      await vi.advanceTimersByTimeAsync(300_000);
      expect(api.estimate).toHaveBeenCalledTimes(1);
    } finally {
      delete /** @type {any} */ (document).visibilityState;
      StorageHealth.stop();
    }
  });

  it('a visible resume re-assesses only when stale', async () => {
    const api = mockStorage();
    StorageHealth._resetForTests({ platform: PLATFORM.CHROME, storageApi: api });
    StorageHealth.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.estimate).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
      expect(api.estimate, 'hidden resume does nothing').toHaveBeenCalledTimes(1);
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      await vi.advanceTimersByTimeAsync(61_000);
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
      expect(api.estimate, 'stale resume re-assesses').toHaveBeenCalledTimes(2);
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
      expect(api.estimate, 'fresh resume does not re-assess').toHaveBeenCalledTimes(2);
    } finally {
      delete /** @type {any} */ (document).visibilityState;
      StorageHealth.stop();
    }
  });

  it('a corrupt stored answer does not stop the gate', () => {
    localStorage.setItem(SAFARI_ANSWER_KEY, '{not json');
    try {
      StorageHealth._resetForTests({ platform: PLATFORM.SAFARI_TAB });
      expect(StorageHealth.checkFirstDataCreation().shouldBlock).toBe(true);
    } finally {
      localStorage.removeItem(SAFARI_ANSWER_KEY);
    }
  });
});

