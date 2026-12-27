/* StorageHealthBanner tests.
   ──────────────────────────
   Tests the banner component's scenario-selection logic and render
   output. Stubs StorageHealth + formatBytes as globals (they live in
   bundle-b; bundle-d code references them as free variables).
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { StorageHealth } from '../../utils/storage-health.js';
import { formatBytes } from '../../utils/format-bytes.js';
import { StorageHealthBanner, useStorageHealth } from './StorageHealthBanner.jsx';
import { OfflineLibrary } from '../../utils/offline-library.js';
import { OfflineAudio } from '../../utils/offline-audio.js';
import { SongKeep } from '../../utils/song-keep.js';
import { renderHook, act } from '@testing-library/react';

beforeEach(() => {
  /** @type {any} */ (globalThis).StorageHealth = StorageHealth;
  /** @type {any} */ (globalThis).formatBytes = formatBytes;
  StorageHealth._resetForTests({
    platform: 'chrome',
    storageApi: {
      estimate: () => Promise.resolve({ quota: 1e9, usage: 1e8 }),
      persisted: () => Promise.resolve(true),
    },
  });
});

afterEach(() => {
  cleanup();
});

/** Build a mock report with defaults. */
function mkReport(overrides) {
  return {
    tier: StorageHealth.TIER.HEALTHY,
    platform: 'chrome',
    quota: 1e9,
    usage: 1e8,
    persisted: true,
    percentUsed: 0.1,
    remaining: 9e8,
    risks: [],
    privateModeLikely: false,
    lastAssessedAt: Date.now(),
    writeFailedThisSession: false,
    storesDegraded: false,
    ...overrides,
  };
}

/** Render the banner with a fixed report. */
function renderBanner(reportOverrides, props = {}) {
  const report = mkReport(reportOverrides);
  const origGetReport = StorageHealth.getReport;
  StorageHealth.getReport = () => report;
  const result = render(
    <StorageHealthBanner onNavigateSettings={props.onNavigateSettings || vi.fn()} />
  );
  StorageHealth.getReport = origGetReport;
  return { ...result, report };
}

/* ─── useStorageHealth hook ─────────────────────────────────────── */

describe('useStorageHealth hook', () => {
  it('returns the current report from StorageHealth', () => {
    const { result } = renderHook(() => useStorageHealth());
    expect(result.current.tier).toBe(StorageHealth.TIER.HEALTHY);
  });

  it('re-renders when StorageHealth bumps version', async () => {
    const { result } = renderHook(() => useStorageHealth());
    expect(result.current.tier).toBe(StorageHealth.TIER.HEALTHY);

    await act(async () => {
      StorageHealth.onWriteFailure(new Error('QuotaExceeded'));
    });

    expect(result.current.tier).toBe(StorageHealth.TIER.READONLY);
    expect(result.current.writeFailedThisSession).toBe(true);
  });
});

/* ─── Banner: HEALTHY (nothing rendered) ───────────────────────── */

describe('StorageHealthBanner — scenario 1 (healthy)', () => {
  it('renders nothing when tier is HEALTHY', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY });
    expect(container.querySelector('.sh-banner')).toBeNull();
  });

  it('renders nothing when CAUTION but NOT not-persisted risk', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.CAUTION,
      risks: ['safari-7day'],
    });
    expect(container.querySelector('.sh-banner')).toBeNull();
  });
});

/* ─── Banner: E5 storage-slow (degraded hydration) ─────────────── */

describe('StorageHealthBanner — E5 storage-slow (degraded)', () => {
  it('data-3: a store that cannot be read is named, with Back up, instead of "slow to load"', () => {
    const orig = StorageHealth.getStoresUnreadable;
    StorageHealth.getStoresUnreadable = () => ['vot-history'];
    try {
      const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true });
      const banner = container.querySelector('.sh-banner');
      expect(banner.className).toContain('sh-banner-amber');
      expect(banner.textContent).toContain('This phone couldn’t read your reading history');
      expect(banner.textContent).toContain('New changes to them aren’t kept.');
      expect(banner.textContent).not.toContain('Your data is slow to open');
      expect([...banner.querySelectorAll('button')].map((b) => b.textContent)).toContain('Back up now');
    } finally { StorageHealth.getStoresUnreadable = orig; }
  });

  it('lw-data-10: the phone app on a full disk says the disk is full, not "slow to load"', () => {
    const orig = StorageHealth.diskNearlyFull;
    StorageHealth.diskNearlyFull = () => true;
    try {
      StorageHealth.noteStoreOpenRefused();                        // the database refused to open
      const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true });
      const banner = container.querySelector('.sh-banner');
      expect(banner.textContent).toContain('storage is full, so your data can’t open');
      expect(banner.textContent).toContain('Free some space, then close the app and open it again');
      expect(banner.textContent).not.toContain('Your data is slow to open');
    } finally { StorageHealth.diskNearlyFull = orig; }
  });

  /* review 12-03 data #5: a plain hydration timeout also sets storesDegraded; on a phone with little room any slow
     boot said "cannot open ... changes made before then are not kept", though the stores load moments later. */
  it('a slow boot on a nearly full phone is "slow to load" until the database really refuses to open', () => {
    const orig = StorageHealth.diskNearlyFull;
    StorageHealth.diskNearlyFull = () => true;
    try {
      let { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true });
      expect(container.querySelector('.sh-banner').textContent).toContain('Your data is slow to open');
      cleanup();
      StorageHealth.setDatabaseClosed();
      ({ container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true }));
      expect(container.querySelector('.sh-banner').textContent).toContain('storage is full, so your data can’t open');
    } finally { StorageHealth.diskNearlyFull = orig; }
  });

  it('lw-engine-17: a database that refused to open says so, with what to do and what closing costs', () => {
    const orig = StorageHealth.storeOpenRefused;
    StorageHealth.storeOpenRefused = () => true;
    try {
      const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true });
      const banner = container.querySelector('.sh-banner');
      expect(banner.className).toContain('sh-banner-danger');
      expect(banner.textContent).toContain('Your data couldn’t open');
      expect(banner.textContent).toContain('storage may be full');
      // vot_play36 room-back run: with 630 MB freed and the app open, Android Chrome did not open the library in
      // 180 s; a reopen did. So the line sends the reader to Back up now first, then to a reopen, never to waiting.
      expect(banner.textContent).toContain('What you add now isn’t saved');
      expect(banner.textContent).toContain('Back up now');
      expect(banner.textContent).toContain('close the app and open it again');
      expect(banner.textContent).not.toMatch(/keep the app open|opens by itself/);
      expect(banner.textContent).not.toContain('Your data is slow to open');
      expect(container.querySelector('.sh-banner .ui-notice-x')).toBeNull();
      expect([...banner.querySelectorAll('button')].map((b) => b.textContent), 'lw-engine-17d: what was added can be kept in a file').toContain('Back up now');
    } finally { StorageHealth.storeOpenRefused = orig; }
  });

  it('shows an amber, non-dismissable banner when a store is degraded', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true });
    const banner = container.querySelector('.sh-banner');
    expect(banner).not.toBeNull();
    expect(banner.className).toContain('sh-banner-amber');
    expect(banner.textContent).toContain('Your data is slow to open');
    expect(container.querySelector('.sh-banner .ui-notice-x')).toBeNull();
  });

  it('is OUTRANKED by a real CRITICAL quota banner (degraded never masks it)', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.CRITICAL,
      remaining: 1e6,
      storesDegraded: true,
    });
    const banner = container.querySelector('.sh-banner');
    expect(banner.className).toContain('sh-banner-danger');
    expect(banner.textContent).toContain('almost full');
    expect(banner.textContent).not.toContain('Your data is slow to open');
  });

  it('renders nothing when storesDegraded is false and tier is healthy', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: false });
    expect(container.querySelector('.sh-banner')).toBeNull();
  });
});

/* ─── Banner: scenario 2 (not-persisted) — REMOVED 2026-07-12 ──────
   Owner call: the "not protected from browser cleanup" nag warned about
   hypothetical eviction, not a real emergency. The banner must never
   render for this risk anymore; silent persistence upgrade + the
   Settings storage row cover it. */

describe('StorageHealthBanner — not-persisted nag is gone', () => {
  it('renders NOTHING for CAUTION + NOT_PERSISTED risk', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.CAUTION,
      risks: [StorageHealth.RISK.NOT_PERSISTED],
      persisted: false,
    });
    expect(container.querySelector('.sh-banner')).toBeNull();
  });

  it('real emergencies still render when the risk list also carries NOT_PERSISTED', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.CRITICAL,
      risks: [StorageHealth.RISK.NOT_PERSISTED, StorageHealth.RISK.CRITICAL_QUOTA],
      remaining: 5e6,
    });
    const banner = container.querySelector('.sh-banner');
    expect(banner).not.toBeNull();
    expect(banner.textContent).toContain('almost full');
    expect(banner.textContent).not.toContain('browser cleanup');
  });
});

/* ─── Banner: scenario 6 (warning) ────────────────────────────── */

describe('StorageHealthBanner — scenario 6 (warning)', () => {
  it('shows amber banner with remaining space', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.WARNING,
      remaining: 50 * 1024 * 1024,
    });
    const banner = container.querySelector('.sh-banner');
    expect(banner.className).toContain('sh-banner-amber');
    expect(banner.textContent).toContain('running low');
    expect(banner.textContent).toContain('50.0 MB');
  });

  it('shows "Back up" button', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.WARNING, remaining: 30e6 });
    expect(container.querySelector('.sh-banner .ui-btn').textContent).toBe('Back up now');
  });

  it('is NOT dismissable', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.WARNING, remaining: 30e6 });
    expect(container.querySelector('.sh-banner .ui-notice-x')).toBeNull();
  });

  it('Export button calls onNavigateSettings', () => {
    const spy = vi.fn();
    const { container } = renderBanner(
      { tier: StorageHealth.TIER.WARNING, remaining: 30e6 },
      { onNavigateSettings: spy },
    );
    /** @type {HTMLElement} */ (container.querySelector('.sh-banner .ui-btn')).click();
    expect(spy).toHaveBeenCalledOnce();
  });

  it('Back up now asks for Your data, where the backup button is (PL-SETTINGS 2)', () => {
    delete (/** @type {any} */ (window)).__votOpenYourData;
    const { container } = renderBanner({ tier: StorageHealth.TIER.CRITICAL, remaining: 1e6 });
    /** @type {HTMLElement} */ (container.querySelector('.sh-banner .ui-btn')).click();
    expect(/** @type {any} */ (window).__votOpenYourData).toBe(true);
    delete (/** @type {any} */ (window)).__votOpenYourData;
  });

  it('takes room under the nav while it shows, so Back and Home stay tappable (cz3)', () => {
    // jsdom has no layout: give the banner the 52 px it measured at 360 px (hub overlay audit s9).
    const rect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function () {
      const h = this.classList.contains('sh-banner') ? 52 : 0;
      return /** @type {DOMRect} */ ({ x: 0, y: 0, top: 0, left: 0, right: 0, width: 0, bottom: h, height: h, toJSON() { return {}; } });
    };
    const root = document.documentElement;
    try {
      const { unmount } = renderBanner({ tier: StorageHealth.TIER.WARNING, remaining: 30e6 });
      expect(document.body.classList.contains('offline-strip-open')).toBe(true);
      expect(root.style.getPropertyValue('--offline-strip-h')).toBe('52px');
      unmount();
      expect(document.body.classList.contains('offline-strip-open')).toBe(false);
      expect(root.style.getPropertyValue('--offline-strip-h')).toBe('');
    } finally {
      HTMLElement.prototype.getBoundingClientRect = rect;
    }
  });
});

/* ─── Banner: scenario 7 (critical) ───────────────────────────── */

describe('StorageHealthBanner — scenario 7 (critical)', () => {
  it('shows danger banner for critical quota', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.CRITICAL,
      remaining: 10 * 1024 * 1024,
    });
    const banner = container.querySelector('.sh-banner');
    expect(banner.className).toContain('sh-banner-danger');
    expect(banner.textContent).toContain('almost full');
    expect(banner.textContent).toContain('10.0 MB');
  });

  it('shows danger banner for write-failed (READONLY)', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.READONLY,
      writeFailedThisSession: true,
      remaining: 0,
    });
    const banner = container.querySelector('.sh-banner');
    expect(banner.className).toContain('sh-banner-danger');
    expect(banner.textContent).toContain('wasn’t saved');
  });

  it('is NOT dismissable', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.CRITICAL, remaining: 5e6 });
    expect(container.querySelector('.sh-banner .ui-notice-x')).toBeNull();
  });

  /* lw-data-9 offered no backup here, since the backup read the closed database too; lw-engine-17 backs up what is on
     screen (e2e:storage-full C2), and on a full phone that is the whole library: a restart cannot open the database. */
  it('lw-data-9 / lw-engine-17: the browser closed the storage: says so, offers Back up now first, then close and reopen', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true, writeFailKind: 'closed', remaining: 0 });
    const banner = container.querySelector('.sh-banner');
    expect(banner.textContent).toContain('The browser closed this app’s storage');
    expect(banner.textContent).toContain('Tap Back up now to keep what is here');
    expect(banner.textContent).not.toContain('Storage is full');
    expect([...banner.querySelectorAll('button')].map((b) => b.textContent)).toContain('Back up now');
  });

  it('lw-data-9: a failure that is not the quota does not say storage is full; the quota one still does', () => {
    const other = renderBanner({ tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true, writeFailKind: 'other', remaining: 0 });
    expect(other.container.querySelector('.sh-banner').textContent).toContain('This phone couldn’t write it.');
    expect(other.container.querySelector('.sh-banner').textContent).not.toContain('Storage is full');
    other.unmount();
    const full = renderBanner({ tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true, writeFailKind: 'full', remaining: 0 });
    expect(full.container.querySelector('.sh-banner').textContent).toContain('Storage is full.');
    expect(full.container.querySelector('.sh-banner').textContent).toContain('Back up now');
  });

  it('write-failed takes priority over critical-quota', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.READONLY,
      writeFailedThisSession: true,
      remaining: 10e6,
    });
    expect(container.querySelector('.sh-banner').textContent).toContain('wasn’t saved');
  });
});

/* ─── Banner: scenario 8 (private mode) ───────────────────────── */

describe('StorageHealthBanner — scenario 8 (private mode)', () => {
  it('shows danger banner for private browsing', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.CRITICAL,
      privateModeLikely: true,
    });
    const banner = container.querySelector('.sh-banner');
    expect(banner.className).toContain('sh-banner-danger');
    expect(banner.textContent).toContain('private window');
  });

  it('is NOT dismissable', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.CRITICAL, privateModeLikely: true });
    expect(container.querySelector('.sh-banner .ui-notice-x')).toBeNull();
  });

  it('private mode takes priority over critical-quota text', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.CRITICAL,
      privateModeLikely: true,
      remaining: 5e6,
    });
    const text = container.querySelector('.sh-banner').textContent;
    expect(text).toContain('private window');
    expect(text).not.toContain('almost full');
  });
});

/* ─── Priority order ───────────────────────────────────────────── */

/* ─── Banner: a database saved by a newer VOTReader (v04-03) ─────── */

describe('StorageHealthBanner - a database saved by a newer VOTReader (v04-03)', () => {
  it('says what happened and what to do, instead of promising the changes will save', () => {
    // Every store is degraded too (they cannot open the database), so the old banner
    // said "will be saved automatically once it catches up" - it never could catch up.
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true, versionTooNew: true });
    const banner = container.querySelector('.sh-banner');
    expect(banner).not.toBeNull();
    expect(banner.textContent).toMatch(/newer version of VOTReader/);
    expect(banner.textContent).toMatch(/nothing is lost/i);
    expect(banner.textContent).toMatch(/aren’t saved/);
    expect(banner.textContent).not.toMatch(/saved automatically/);
    expect(container.querySelector('.sh-banner .ui-notice-x'), 'not dismissable: it stays true all session').toBeNull();
  });

  /* n6-14 (sweep 2): on the web there is nothing to install - a reload fetches the
     latest version - so the banner said the wrong thing and offered nothing to tap. */
  it('(n6-14) on the web it says reload and offers Reload; on the phone it says install', () => {
    const G = /** @type {any} */ (globalThis);
    const prev = G.PlatformBridge;
    try {
      G.PlatformBridge = { isAndroid: false };
      let { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true, versionTooNew: true });
      expect(container.querySelector('.sh-banner').textContent).toMatch(/reload/i);
      expect(container.querySelector('.sh-banner').textContent).not.toMatch(/install/i);
      const btn = [...container.querySelectorAll('.sh-banner button')].find((b) => /Reload/.test(b.textContent));
      expect(btn, 'a Reload button').toBeTruthy();
      cleanup();
      G.PlatformBridge = { isAndroid: true };
      ({ container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true, versionTooNew: true }));
      expect(container.querySelector('.sh-banner').textContent).toMatch(/install the latest version/);
      expect([...container.querySelectorAll('.sh-banner button')].some((b) => /Reload/.test(b.textContent))).toBe(false);
    } finally {
      if (prev === undefined) delete G.PlatformBridge; else G.PlatformBridge = prev;
    }
  });

  it('CONTROL: a merely slow store keeps its own banner', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true, versionTooNew: false });
    expect(container.querySelector('.sh-banner').textContent).toContain('Your data is slow to open');
  });
});

describe('StorageHealthBanner — priority', () => {
  it('READONLY+writeFailed > privateModeLikely', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.READONLY,
      writeFailedThisSession: true,
      privateModeLikely: true,
    });
    expect(container.querySelector('.sh-banner').textContent).toContain('wasn’t saved');
  });

  it('WARNING > CAUTION not-persisted', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.WARNING,
      risks: [StorageHealth.RISK.NOT_PERSISTED],
      remaining: 30e6,
    });
    expect(container.querySelector('.sh-banner').className).toContain('sh-banner-amber');
  });

  it('CRITICAL > WARNING text', () => {
    const { container } = renderBanner({
      tier: StorageHealth.TIER.CRITICAL,
      remaining: 5e6,
    });
    expect(container.querySelector('.sh-banner').className).toContain('sh-banner-danger');
  });
});

/* ─── Null remaining fallback ──────────────────────────────────── */

describe('StorageHealthBanner — null remaining', () => {
  it('WARNING with null remaining shows "limited space"', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.WARNING, remaining: null });
    expect(container.querySelector('.sh-banner').textContent).toContain('Little space');
  });

  it('CRITICAL with null remaining shows "very little"', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.CRITICAL, remaining: null });
    expect(container.querySelector('.sh-banner').textContent).toContain('Very little space');
  });
});

/* B5 — the strip is shared: the offline library's notice shows only when
   there is no storage scenario (data danger always wins). */
describe('StorageHealthBanner — shares the strip with the offline library (B5)', () => {
  const incomplete = { type: 'OFFLINE_STATUS', total: 60, missing: ['./dist/bundle-a-bible.js'], complete: false };
  const worker = { postMessage: (_m, ports) => ports[0].postMessage(incomplete) };
  afterEach(() => { OfflineLibrary._reset(); });

  it('healthy storage + files that will not come -> the offline notice', async () => {
    await OfflineLibrary.check(() => worker, 1000);
    await OfflineLibrary.retry(1000);
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY });
    const strip = container.querySelector('.offline-library-banner');
    expect(strip).not.toBeNull();
    expect(strip && strip.textContent).toContain('Not everything opens offline yet');
  });

  it('a storage scenario takes the strip even when the offline library is incomplete', async () => {
    await OfflineLibrary.check(() => worker, 1000);
    await OfflineLibrary.retry(1000);
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, storesDegraded: true });
    expect(container.querySelector('.offline-library-banner')).toBeNull();
    expect(container.querySelector('.sh-banner')).not.toBeNull();
  });
});

/* ─── Banner: data-missing (datasafe 10-05) ─────────────────────── */

describe('StorageHealthBanner — data-missing (automatic snapshot)', () => {
  const finding = {
    name: 'snap-20261001-090000.json', at: new Date(2026, 9, 1, 9).getTime(),
    then: { highlights: 55, notes: 6, links: 3, bookmarks: 0, journal: 0, notebooks: 1, readMarks: 627, history: 1755 },
    now: { highlights: 0, notes: 0, links: 0, bookmarks: 0, journal: 0, notebooks: 0, readMarks: 96, history: 172 },
  };

  it('a change that is not being saved comes first: nothing else says it, and a restore could not be saved either', () => {
    const { container } = renderBanner({ tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true, writeFailKind: 'closed', dataMissing: finding });
    expect(container.querySelector('.sh-banner').textContent).toContain('Your last change wasn’t saved');
  });

  it('says what was there, what is there now, and offers a merge Restore', () => {
    const restoreMissing = vi.fn();
    /** @type {any} */ (globalThis).DataSafety = { restoreMissing };
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, dataMissing: finding, storesDegraded: true });
    const banner = container.querySelector('.sh-banner');
    expect(banner.className).toContain('sh-banner-danger');
    expect(banner.textContent).toContain('55 highlights, 6 notes, 3 links, 627 read marks');
    expect(banner.textContent).toContain('now 96 read marks');
    expect(banner.textContent).toContain('keeps everything you have made since');
    /** @type {HTMLElement} */ (container.querySelector('.sh-banner .ui-btn.is-primary')).click();
    expect(restoreMissing).toHaveBeenCalled();
    delete /** @type {any} */ (globalThis).DataSafety;
  });

  // ds5 s16.1: Restore and Keep as is swallowed every failure, so a tap could do nothing at all.
  it('a Restore that throws says so, and the banner stays up', async () => {
    /** @type {any} */ (globalThis).DataSafety = { restoreMissing: vi.fn(() => Promise.reject(new Error('quota'))) };
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, dataMissing: finding });
    /** @type {HTMLElement} */ (container.querySelector('.sh-banner .ui-btn.is-primary')).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById('vot-toast-restore').textContent).toMatch(/couldn’t restore.*nothing was changed/i);
    expect(container.querySelector('.sh-banner')).not.toBeNull();
    delete /** @type {any} */ (globalThis).DataSafety;
  });

  it('a Keep as is whose fresh copy fails says so', async () => {
    /** @type {any} */ (globalThis).DataSafety = { restoreMissing: vi.fn(), acceptCurrent: vi.fn(() => Promise.resolve('failed')) };
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, dataMissing: finding });
    const keep = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Keep it as it is');
    /** @type {HTMLElement} */ (keep).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById('vot-toast-restore').textContent).toMatch(/couldn’t be saved/i);
    delete /** @type {any} */ (globalThis).DataSafety;
  });

  it('a Keep as is before the library has loaded says so', async () => {
    /** @type {any} */ (globalThis).DataSafety = { restoreMissing: vi.fn(), acceptCurrent: vi.fn(() => Promise.resolve('not-loaded')) };
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, dataMissing: finding });
    const keep = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Keep it as it is');
    /** @type {HTMLElement} */ (keep).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById('vot-toast-restore').textContent).toMatch(/still loading/i);
    expect(container.querySelector('.sh-banner')).not.toBeNull();
    delete /** @type {any} */ (globalThis).DataSafety;
  });

  it('can be dismissed for the session', () => {
    StorageHealth.dismissScenario('data-missing');
    const { container } = renderBanner({ tier: StorageHealth.TIER.HEALTHY, dataMissing: finding });
    expect(container.querySelector('.sh-banner')).toBeNull();
  });
});

/* W8 (sweep 2026-10-13): another tab cleared the library or imported a backup. This tab's
   copy is old and its saves are held (utils/other-tabs.js); the banner says so and reloads. */
describe('StorageHealthBanner - W8: the library was changed in another tab', () => {
  const buttons = (c) => [...c.querySelectorAll('.sh-banner button')].map((b) => b.textContent);

  it('"changed": says so, says edits here are not kept, offers Reload, cannot be dismissed', () => {
    const { container } = renderBanner({ libraryElsewhere: 'changed' });
    const text = container.querySelector('.sh-banner').textContent;
    expect(text).toMatch(/changed in another tab/);
    expect(text).toMatch(/aren’t saved/);
    expect(buttons(container).some((b) => /Reload/.test(b))).toBe(true);
    expect(container.querySelector('.sh-banner .ui-notice-x')).toBeNull();
  });

  it('"changing": says it is being changed there', () => {
    const { container } = renderBanner({ libraryElsewhere: 'changing' });
    expect(container.querySelector('.sh-banner').textContent).toMatch(/being changed in another tab/);
  });

  it('comes before "storage is full": a save held back here is not full storage', () => {
    const { container } = renderBanner({ libraryElsewhere: 'changed', tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true });
    expect(container.querySelector('.sh-banner').textContent).not.toMatch(/storage is full/);
  });

  it('a newer version still comes first (its banner explains the rest)', () => {
    const { container } = renderBanner({ libraryElsewhere: 'changed', versionTooNew: true });
    expect(container.querySelector('.sh-banner').textContent).toMatch(/newer version of VOTReader/);
  });
});

/* lw-engine-16: on a full phone the app's own downloads (recordings, kept songs) are what a reader can give up
   before their words: the full and almost-full banners offer Make room, the Downloads screen's own word, which
   opens On this phone (Remove there asks first). Only when something is held: an empty tab frees nothing. */
describe('StorageHealthBanner — a full phone offers the downloads first (lw-engine-16)', () => {
  const g = /** @type {any} */ (globalThis);
  /** @param {number} recBytes @param {number[]} songBytes */
  const holding = (recBytes, songBytes = []) => {
    vi.spyOn(OfflineAudio, 'available').mockReturnValue(true);
    vi.spyOn(OfflineAudio, 'totalBytes').mockReturnValue(recBytes);
    vi.spyOn(SongKeep, 'keptIds').mockReturnValue(songBytes.map((_b, i) => 'song' + i));
    vi.spyOn(SongKeep, 'bytesOf').mockReturnValue(songBytes.reduce((n, b) => n + b, 0));
    g.window.__openDownloads = vi.fn();
  };
  afterEach(() => { vi.restoreAllMocks(); delete g.window.__openDownloads; });
  const makeRoom = (/** @type {HTMLElement} */ c) => /** @type {HTMLButtonElement | undefined} */ ([...c.querySelectorAll('.sh-banner button')].find((b) => b.textContent === 'Make room'));

  it('a save the full disk refused: Make room opens On this phone, and Back up now stays', () => {
    holding(300e6, [40e6]);
    const { container } = renderBanner({ tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true, writeFailKind: 'full', remaining: 0 });
    const btn = makeRoom(container);
    expect(btn).toBeTruthy();
    expect(container.querySelector('.sh-banner').textContent).toContain('Back up now');
    btn.click();
    expect(g.window.__openDownloads).toHaveBeenCalledWith({ tab: 'phone' }, '');
  });

  it('storage almost full offers it too', () => {
    holding(0, [12e6]);
    const { container } = renderBanner({ tier: StorageHealth.TIER.CRITICAL, remaining: 5e6 });
    expect(makeRoom(container)).toBeTruthy();
  });

  it('nothing downloaded or kept: no Make room', () => {
    holding(0, []);
    const { container } = renderBanner({ tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true, writeFailKind: 'full', remaining: 0 });
    expect(makeRoom(container)).toBeFalsy();
  });

  it('no downloads in this app (no store), or a cause room does not fix (closed, other): no Make room', () => {
    const none = renderBanner({ tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true, writeFailKind: 'full', remaining: 0 });
    expect(makeRoom(none.container)).toBeFalsy();
    none.unmount();
    holding(300e6);
    for (const kind of ['closed', 'other']) {
      const r = renderBanner({ tier: StorageHealth.TIER.READONLY, writeFailedThisSession: true, writeFailKind: kind, remaining: 0 });
      expect(makeRoom(r.container), kind).toBeFalsy();
      r.unmount();
    }
  });
});
