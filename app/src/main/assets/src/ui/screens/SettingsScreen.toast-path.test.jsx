/* "Back up now" in the strip that says a change was not saved lands on Settings with Your data open (A08.6 / s40.1: the words
   once named "Settings → Storage", a group that never existed): the group and the button are read against the rendered screen. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { cleanup, act } from '@testing-library/react';
import { setupSettingsGlobals, teardownSettingsGlobals, renderSettings } from './settings-harness.jsx';
import { openYourData } from '../../utils/your-data-link.js';

beforeEach(() => { setupSettingsGlobals(); });
afterEach(() => { cleanup(); teardownSettingsGlobals(); });

describe('where Back up now lands', () => {
  it('the group Your data is there, and Back up now in it', () => {
    renderSettings();
    const section = [...document.querySelectorAll('[data-settings-group]')]
      .find((s) => s.querySelector('.settings-section-label').textContent.trim() === 'Your data');
    expect(section).toBeTruthy();
    expect([...section.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Back up now')).toBe(true);
  });
});

/* id-datasafe2 171: the ask to open Your data lands on Settings with the group open. */
describe('Open Your data opens the Your Data group', () => {
  const dataOpen = () => /** @type {HTMLElement} */ (document.querySelector('[data-settings-group="data"]')).classList.contains('open');
  afterEach(() => { delete (/** @type {any} */ (window)).__votOpenYourData; });

  it('Settings mounting for the ask opens it, once', () => {
    openYourData();
    renderSettings({}, {}, { expandGroups: false });
    expect(dataOpen()).toBe(true);
    expect(/** @type {any} */ (window).__votOpenYourData).toBe(false);
  });

  it('Settings already on screen opens it at the ask', () => {
    renderSettings({}, {}, { expandGroups: false });
    expect(dataOpen()).toBe(false);
    act(() => { openYourData(); });
    expect(dataOpen()).toBe(true);
  });
});
