/* Every settings writer outside the hook records `touched` — and there are exactly two.
   ──────────────────────────────────────────────────────────────────────────────
   The default-flip round (use-settings.js, DEFAULT_FLIPS) flips a key only when the reader
   never set it, and "never set" is `touched[key]`, written by the hook's two mutators. The
   Verifier's class hunt (2026-09-11) found two writers that bypass them by composing the object
   by hand through the raw setter: the Garden image-size choice (then in AppShellOverlays, now the
   garden-view route's onTier) and the Search corpus choice, both routed through screen-routes. Neither key is in round 1, so nothing
   flips today; a future round on either key would overwrite the reader's choice because nothing
   recorded it.

   Each case here drives the REAL hook through the real site (the real route's callback) and reads `touched` back — the value assertion beside it is
   the control that the write landed at all. The third case is the by-construction form: the
   hook no longer hands out the raw setter, so a third writer of this shape cannot be written.
   That is the derived guard for the title's "exactly two": there is no third way to write. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
vi.mock('../utils/platform-bridge.js', () => ({
  PlatformBridge: { setLightStatusBar: vi.fn(), setKeepScreenOn: vi.fn() },
}));
import { useSettings } from '../hooks/use-settings.js';
import { buildScreenRoutes } from './screen-routes.jsx';
import * as garden from '../utils/garden.js';

const G = /** @type {any} */ (globalThis);
const noop = () => {};

beforeEach(() => {
  // The hook and the routes read these by bare name (bundle globals); the real ones, not stubs.
  Object.assign(G, garden);
  G.SearchScreen = () => null;
  G.GardenView = () => null;
});
afterEach(() => {
  cleanup();
  for (const k of [...Object.keys(garden), 'SearchScreen', 'GardenView']) delete G[k];
  document.body.className = '';
  document.documentElement.style.cssText = '';
});

describe('settings writers outside the hook record touched', () => {
  it('the Garden image-size choice records touched.gardenTier', () => {
    const { result } = renderHook(() => useSettings({ savedSettings: null, theme: 'dark' }));
    expect(result.current.settings.gardenTier).toBe('standard');
    expect(result.current.settings.touched).toEqual({});
    const routes = buildScreenRoutes(/** @type {any} */ ({ ...result.current, gardenPage: 1, setGardenPage: noop, goGardenBack: noop }));
    act(() => { routes['garden-view']().props.onTier('native'); });
    expect(result.current.settings.gardenTier).toBe('native');       // the control: the write landed
    expect(result.current.settings.touched.gardenTier).toBe(true);    // the claim
  });

  it('the Search corpus choice records touched.searchCorpus', () => {
    const { result } = renderHook(() => useSettings({ savedSettings: null, theme: 'dark' }));
    expect(result.current.settings.touched).toEqual({});
    // buildScreenRoutes takes the hook's own mutators as deps; the search route hands the
    // screen an onSettingsChange built from them. Everything else in the bag is untouched by
    // that route (the history-back suite builds with the same partial bag).
    const routes = buildScreenRoutes(/** @type {any} */ ({
      ...result.current,
      searchQuery: '', setSearchQuery: noop, handleSearchSelect: noop, handleSearchCommand: noop,
      goSearchOrigin: noop, searchScope: null, searchContext: null, setSearchScope: noop,
    }));
    act(() => { routes.search().props.onSettingsChange('searchCorpus', 'vot'); });
    expect(result.current.settings.searchCorpus).toBe('vot');      // the control
    expect(result.current.settings.touched.searchCorpus).toBe(true); // the claim
  });

  it('the hook keeps its raw setter to itself, so a writer that skips touched cannot be written', () => {
    const { result } = renderHook(() => useSettings({ savedSettings: null, theme: 'dark' }));
    // Read through `any`: the hook's return TYPE no longer carries the setter either, so tsc is
    // the second witness (TS2551 on a direct read once the setter left the type). The runtime check stays because
    // a JS caller never sees the type.
    expect(/** @type {any} */ (result.current).setSettings).toBeUndefined();
    // The control on the same instance: the sanctioned way still writes, and records.
    act(() => { result.current.updateSetting('gardenTier', 'mobile'); });
    expect(result.current.settings.gardenTier).toBe('mobile');
    expect(result.current.settings.touched).toEqual({ gardenTier: true });
  });
});
