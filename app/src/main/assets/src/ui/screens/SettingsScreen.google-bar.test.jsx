// @ts-nocheck — the settings harness installs free-var globals
/* Settings, Reading, The page: Google's search bar (Corbin 12-26: "I'd like the app to bump up when google search comes up
   [...] we need settings so users, depending on their phone and what it does, can select what they want suppressed vs what
   they want accommodated"). The row is there only where the bar is: in Google's own Chrome on Android (google-bar.js). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { renderSettings, setupSettingsGlobals, teardownSettingsGlobals, rowLabels } from './settings-harness.jsx';

const ROW = 'Google’s search bar';
const chrome = (platform) => Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { platform, brands: [{ brand: 'Google Chrome', version: '158' }] } });
const row = () => screen.getByRole('switch', { name: new RegExp(ROW) });

beforeEach(() => setupSettingsGlobals());
afterEach(() => { cleanup(); teardownSettingsGlobals(); delete navigator.userAgentData; });

describe('the setting for Google’s search bar', () => {
  it('is on from the start, though nothing is saved, and the first tap turns it off', () => {
    chrome('Android');
    const onSetting = vi.fn();
    renderSettings({}, { onSetting });
    expect(row().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(row());
    expect(onSetting).toHaveBeenCalledWith('googleBar', false);
  });

  it('and on again', () => {
    chrome('Android');
    const onSetting = vi.fn();
    renderSettings({ googleBar: false }, { onSetting });
    expect(row().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(row());
    expect(onSetting).toHaveBeenCalledWith('googleBar', true);
  });

  it.each([['google'], ['touch to search'], ['search bar'], ['popup']])('“%s” finds it', (typed) => {
    chrome('Android');
    renderSettings({}, {}, { expandGroups: false });
    fireEvent.change(screen.getByLabelText('Find a setting'), { target: { value: typed } });
    expect(rowLabels()).toContain(ROW);
  });

  it('is not there where there is no such bar, not even for a search', () => {
    renderSettings({}, {});
    expect(rowLabels()).not.toContain(ROW);
    cleanup();
    chrome('Windows');
    renderSettings({}, {}, { expandGroups: false });
    fireEvent.change(screen.getByLabelText('Find a setting'), { target: { value: 'touch to search' } });
    expect(rowLabels()).not.toContain(ROW);
  });
});
