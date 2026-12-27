/* A group screen is one group (PL-SETTINGS 1): "Open Your data" swaps the screen,
   it never stacks a second group under the first one's title. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { cleanup, act } from '@testing-library/react';
import { setupSettingsGlobals, teardownSettingsGlobals, renderSettings } from './settings-harness.jsx';
import { openYourData } from '../../utils/your-data-link.js';
import { setReadingHost } from '../../utils/reading-list.js';
import { _forgetViewsForTests } from '../../utils/tab-view.js';

const openIds = () => [...document.querySelectorAll('[data-settings-group].open')].map((s) => s.getAttribute('data-settings-group'));

beforeEach(() => { setupSettingsGlobals(); });
afterEach(() => {
  cleanup(); delete (/** @type {any} */ (window)).__votOpenYourData;
  teardownSettingsGlobals();
});

describe('Settings shows one group screen at a time', () => {
  it('a reload finds the page of Settings he was on, and Back goes up to Settings', async () => {
    let tab = /** @type {any} */ ({ id: 't1', screen: 'settings' });
    setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
    try {
      renderSettings({}, {}, { expandGroups: false });
      act(() => { /** @type {any} */ ([...document.querySelectorAll('[data-settings-group="reading"] button')][0]).click(); });
      expect(openIds()).toEqual(['reading']);
      await act(() => new Promise((r) => setTimeout(r, 330)));
      cleanup(); _forgetViewsForTests(); tab = JSON.parse(JSON.stringify(tab));
      renderSettings({}, {}, { expandGroups: false });
      expect(openIds()).toEqual(['reading']);
      act(() => { /** @type {any} */ (window).__screenBack(); });
      expect(openIds()).not.toContain('reading');
      await act(() => new Promise((r) => setTimeout(r, 330)));
      expect(tab.views.settings.open).toEqual([]);
    } finally { setReadingHost(null); _forgetViewsForTests(); }
  });

  it('Open Your data on another group screen swaps to Your data', () => {
    renderSettings({}, { initialGroups: ['reading'] });
    expect(openIds()).toEqual(['reading']);
    act(() => { openYourData(); });
    expect(openIds()).toEqual(['data']);
  });
});
