// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* intuit-fix #34: the Garden's page buttons drew |◁ and ▷| (a bar beside a triangle), which read as "first page"
   and "last page". They step one page, so they wear the plain ‹ › chevrons the rest of the app uses for back
   and forward. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import { GardenView } from './GardenView.jsx';
import { UI_ICONS } from '../components/UiIcon.jsx';

const GLOBALS = ['PlatformBridge', 'gardenTierLimits', 'gardenIsCached', 'gardenPreload', 'gardenCrawled',
  'gardenCacheKey', 'gardenUrl', 'GARDEN_TOTAL', 'GardenPosStore', 'gardenImageCache'];

afterEach(() => { cleanup(); GLOBALS.forEach((k) => { delete globalThis[k]; }); });

function setup() {
  globalThis.PlatformBridge = { setImmersiveMode: () => {}, getNetworkInfo: () => ({ metered: false, slow: false }) };
  globalThis.gardenTierLimits = () => ({ ahead: 0, lru: 5 });
  globalThis.gardenIsCached = () => true;
  globalThis.gardenPreload = () => {};
  globalThis.gardenCrawled = new Set();
  globalThis.gardenImageCache = {};
  globalThis.gardenCacheKey = (p, t) => `${t}:${p}`;
  globalThis.gardenUrl = (p) => `https://example.test/${p}.jpg`;
  globalThis.GARDEN_TOTAL = 209;
  globalThis.GardenPosStore = { getState: () => 'loaded', get: () => 0, set: () => {}, subscribe: () => () => {} };
}

const pathsOf = (btn) => [...btn.querySelectorAll('path')].map((p) => p.getAttribute('d'));
const iconPaths = (name) => UI_ICONS[name].filter(([t]) => t === 'path').map(([, a]) => a.d);

describe('Garden page buttons (intuit-fix #34)', () => {
  it('Previous and Next page wear the ‹ › chevrons, not the first/last-page bars', () => {
    setup();
    render(<GardenView page={5} onPageChange={() => {}} onBack={() => {}} theme="dark" onThemeChange={() => {}} tier="std" />);
    const prev = screen.getByRole('button', { name: 'Previous page' });
    const next = screen.getByRole('button', { name: 'Next page' });
    expect(pathsOf(prev)).toEqual(iconPaths('back'));
    expect(pathsOf(next)).toEqual(iconPaths('chev'));
    // no bar: neither path draws a vertical stroke (the "|" of |◁ ▷|)
    for (const d of [...pathsOf(prev), ...pathsOf(next)]) expect(d).not.toMatch(/v\d/);
  });
});
