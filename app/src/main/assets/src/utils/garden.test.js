import { describe, it, expect, beforeEach } from 'vitest';
import {
  GARDEN_TOTAL,
  GARDEN_DEFAULT_TIER,
  getGardenTier,
  gardenSizesNote,
  gardenUrl,
  gardenCacheKey,
  gardenPreload,
  gardenImageCache,
  gardenCrawled,
  gardenIsCached,
  gardenTierLimits,
  gardenClearCache,
} from './garden.js';

// The decoded-image cache, its LRU and the crawled set are MODULE state, shared
// by every test in this file. Each test starts from an empty Garden and arranges
// the pages it asserts on; none may lean on what an earlier test preloaded (a
// shuffled run, --sequence.shuffle --sequence.seed=11, caught three that did).
beforeEach(() => {
  gardenClearCache();
  gardenCrawled.clear();
});

describe('getGardenTier', () => {
  it('resolves a known tier id', () => {
    expect(getGardenTier('ultra').tag).toBe('garden-ultra');
  });
  it('falls back to the default tier for an unknown id (never undefined)', () => {
    expect(getGardenTier('nope').id).toBe(GARDEN_DEFAULT_TIER);
    expect(getGardenTier(undefined).id).toBe(GARDEN_DEFAULT_TIER);
  });
});

describe('gardenSizesNote', () => {
  it('counts pages: the first and the last of the 209 are words on white, no photograph', () => {
    expect(gardenSizesNote()).toBe('For all 209 pages. Pages load as you read.');
  });
});

describe('gardenUrl', () => {
  it('builds a zero-padded release URL for an in-range page', () => {
    expect(gardenUrl(42, 'standard')).toBe(
      'https://github.com/VOTReader/votreader-assets/releases/download/garden-standard/garden_042.jpg'
    );
  });
  it('pads page 1 to three digits', () => {
    expect(gardenUrl(1, 'mobile')).toContain('/garden_001.jpg');
  });

  // SE4 — n is clamped to an integer in [1, GARDEN_TOTAL] so a bad caller can
  // never shape the path (traversal, malformed page, out-of-range fetch).
  it('clamps n below 1 up to page 1 (SE4)', () => {
    expect(gardenUrl(0, 'standard')).toContain('/garden_001.jpg');
    expect(gardenUrl(-7, 'standard')).toContain('/garden_001.jpg');
  });
  it('clamps n above the total down to GARDEN_TOTAL (SE4)', () => {
    expect(gardenUrl(GARDEN_TOTAL + 50, 'standard')).toContain(`/garden_${GARDEN_TOTAL}.jpg`);
  });
  it('floors a non-integer n (SE4)', () => {
    expect(gardenUrl(1.9, 'standard')).toContain('/garden_001.jpg');
  });
  it('coerces a non-numeric n to page 1 (SE4)', () => {
    // The param is typed number; the SE4 guard exists for an UNTYPED/hostile
    // caller, so the cast is deliberate — we are testing the runtime coercion.
    expect(gardenUrl(/** @type {any} */ ('../../etc'), 'standard')).toContain('/garden_001.jpg');
    expect(gardenUrl(/** @type {any} */ (undefined), 'standard')).toContain('/garden_001.jpg');
  });
});

describe('gardenCacheKey', () => {
  it('keys by tier and page', () => {
    expect(gardenCacheKey(5, 'native')).toBe('native:5');
  });
});

describe('gardenPreload LRU + crawled set (PF5)', () => {
  it('bounds the live decoded-image cache to the per-tier cap (PERF-2)', () => {
    const stdCap = gardenTierLimits('standard').cap;
    const N = 18;
    for (let p = 1; p <= N; p++) gardenPreload(p, 'standard');
    // resident decoded bitmaps never exceed the STANDARD cap (the ~700 MB unbounded-crawl fix)
    expect(Object.keys(gardenImageCache).length).toBeLessThanOrEqual(stdCap);
    // the most-recent page stays resident; the oldest was evicted (LRU order)
    expect(gardenImageCache[gardenCacheKey(N, 'standard')]).toBeTruthy();
    expect(gardenImageCache[gardenCacheKey(1, 'standard')]).toBeUndefined();
  });
  it('PERF-2 invariant: every tier cap >= look-ahead + 2, and higher-res tiers hold fewer', () => {
    for (const t of ['mobile', 'standard', 'native', 'ultra']) {
      const { cap, ahead } = gardenTierLimits(t);
      expect(cap).toBeGreaterThanOrEqual(ahead + 2);     // priority window never evicts the current page
      expect(cap).toBeLessThanOrEqual(12);
    }
    expect(gardenTierLimits('ultra').cap).toBeLessThan(gardenTierLimits('native').cap);
    expect(gardenTierLimits('native').cap).toBeLessThan(gardenTierLimits('standard').cap);
  });
  it('records EVERY fetched page in gardenCrawled even after its bitmap is evicted', () => {
    const N = 18;
    for (let p = 1; p <= N; p++) gardenPreload(p, 'standard');
    for (let p = 1; p <= N; p++) {
      expect(gardenCrawled.has(gardenCacheKey(p, 'standard'))).toBe(true); // crawl won't re-fetch
    }
    // page 1's bitmap is gone (evicted) but it's still marked crawled — proves the
    // done-marker is the Set, not the live ref (no re-crawl loop, refs freed).
    expect(gardenImageCache[gardenCacheKey(1, 'standard')]).toBeUndefined();
    expect(gardenCrawled.has(gardenCacheKey(1, 'standard'))).toBe(true);
  });
  it('re-touching a resident page does not grow the cache', () => {
    for (let p = 1; p <= 3; p++) gardenPreload(p, 'standard');
    const residentKey = Object.keys(gardenImageCache)[0];
    const before = Object.keys(gardenImageCache).length;
    const [tierId, pageStr] = residentKey.split(':');
    gardenPreload(Number(pageStr), tierId);
    expect(Object.keys(gardenImageCache).length).toBe(before);
  });
});

describe('gardenPreload — cross-tier eviction on a tier switch (gap-garden-viewer-and-image-cache-3)', () => {
  it('evicts every foreign-tier bitmap when the tier switches, instead of stacking both tiers', () => {
    // Read the Garden at Ultra (cap 4) — fills to the Ultra cap.
    const ultraCap = gardenTierLimits('ultra').cap;
    for (let p = 1; p <= ultraCap * 2; p++) gardenPreload(p, 'ultra');
    expect(Object.keys(gardenImageCache).filter((k) => k.startsWith('ultra:')).length).toBe(ultraCap);

    // Switch to Mobile in Settings (cap 12) and reopen — mirrors GardenView's
    // priority-preload effect re-running with the new tier.
    const mobileCap = gardenTierLimits('mobile').cap;
    for (let p = 1; p <= 8; p++) gardenPreload(p, 'mobile');

    // The stale Ultra bitmaps (~112 MB each) must not ride along under Mobile's
    // cap, which assumes every resident entry is Mobile-sized (~25 MB).
    const residentUltra = Object.keys(gardenImageCache).filter((k) => k.startsWith('ultra:'));
    expect(residentUltra).toEqual([]);
    expect(Object.keys(gardenImageCache).length).toBeLessThanOrEqual(mobileCap);
  });
});

describe('gardenClearCache — memory-trim purge (gap-garden-viewer-and-image-cache-4)', () => {
  it('drops every decoded bitmap but leaves the crawled done-markers alone', () => {
    for (let p = 1; p <= 3; p++) gardenPreload(p, 'native');
    expect(Object.keys(gardenImageCache).filter((k) => k.startsWith('native:')).length).toBe(3);

    gardenClearCache();

    expect(Object.keys(gardenImageCache).filter((k) => k.startsWith('native:'))).toEqual([]);
    // The done-marker survives the purge — a re-open serves from the HTTP/
    // native disk cache instead of re-crawling from page 1.
    for (let p = 1; p <= 3; p++) expect(gardenCrawled.has(gardenCacheKey(p, 'native'))).toBe(true);
  });

  it('a page preloaded again after the purge is fetched fresh (not treated as still resident)', () => {
    gardenPreload(9, 'native');
    gardenClearCache();
    gardenPreload(9, 'native');
    expect(gardenImageCache[gardenCacheKey(9, 'native')]).toBeTruthy();
  });
});

describe('gardenIsCached', () => {
  // A seeded stand-in: gardenIsCached only reads complete + naturalWidth, so a
  // plain object stands in for a decoded bitmap. Seeded straight into the cache
  // (not via gardenPreload, which never completes in jsdom) and deleted after,
  // because gardenClearCache only evicts LRU-tracked keys.
  const seed = (n, tierId, img) => {
    gardenImageCache[gardenCacheKey(n, tierId)] = /** @type {any} */ (img);
  };
  const unseed = (n, tierId) => {
    delete gardenImageCache[gardenCacheKey(n, tierId)];
  };

  it('false for a page that was never preloaded', () => {
    expect(gardenIsCached(200, 'standard')).toBe(false);
  });

  it('false right after preload: jsdom never decodes the image', () => {
    gardenPreload(5, 'standard');
    expect(gardenImageCache[gardenCacheKey(5, 'standard')]).toBeTruthy();
    expect(gardenIsCached(5, 'standard')).toBe(false);
  });

  it('true once a decoded image sits in the cache', () => {
    const key = gardenCacheKey(7, 'standard');
    seed(7, 'standard', { complete: true, naturalWidth: 2880 });
    try {
      expect(gardenIsCached(7, 'standard')).toBe(true);
    } finally {
      unseed(7, 'standard');
    }
    expect(gardenImageCache[key]).toBeUndefined();
  });

  it('false when the cached image never completed', () => {
    seed(8, 'standard', { complete: false, naturalWidth: 2880 });
    try {
      expect(gardenIsCached(8, 'standard')).toBe(false);
    } finally {
      unseed(8, 'standard');
    }
  });

  it('false when the cached image decoded to zero width (a broken file)', () => {
    seed(9, 'standard', { complete: true, naturalWidth: 0 });
    try {
      expect(gardenIsCached(9, 'standard')).toBe(false);
    } finally {
      unseed(9, 'standard');
    }
  });
});

describe('gardenTierLimits + gardenPreload guards', () => {
  it('an unknown tier falls back to the standard limits', () => {
    expect(gardenTierLimits('nope')).toEqual(gardenTierLimits('standard'));
  });

  it('gardenPreload ignores an out-of-range page (nothing cached, nothing crawled)', () => {
    gardenPreload(0, 'standard');
    gardenPreload(GARDEN_TOTAL + 1, 'standard');
    expect(gardenImageCache[gardenCacheKey(0, 'standard')]).toBeUndefined();
    expect(gardenImageCache[gardenCacheKey(GARDEN_TOTAL + 1, 'standard')]).toBeUndefined();
    expect(gardenCrawled.has(gardenCacheKey(0, 'standard'))).toBe(false);
    expect(gardenCrawled.has(gardenCacheKey(GARDEN_TOTAL + 1, 'standard'))).toBe(false);
  });
});
