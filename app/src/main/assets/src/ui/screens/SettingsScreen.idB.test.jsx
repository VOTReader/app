// @ts-nocheck — the harness installs free-var globals for this screen
/* SettingsScreen — id-myweb group B (2026-10-23): the find box, the copy and the small a11y pieces the
   10-22 sweep approved (s23.3, L1.8, A09.9, A09.12, s23.8, A09.10). */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, cleanup, fireEvent, act } from '@testing-library/react';
import { setupSettingsGlobals, teardownSettingsGlobals, renderSettings, groupHeads, groupHead, row } from './settings-harness.jsx';
import * as ReactDOM from 'react-dom';

beforeEach(() => { setupSettingsGlobals(); });
afterEach(() => { cleanup(); teardownSettingsGlobals(); });

const find = (value) => fireEvent.change(screen.getByLabelText('Find a setting'), { target: { value } });
// WS2 settings (st-find): the find draws found ROWS, each with its place, not whole groups.
const foundPlaces = () => [...document.querySelectorAll('[data-found] .ws2-place')].map((p) => p.textContent);

describe('the find box matches the start of a word (s23.3)', () => {
  it('"a" no longer lights every row', () => {
    renderSettings();
    const all = document.querySelectorAll('.settings-row').length;   // every group's screen at once
    cleanup();
    renderSettings({}, {}, { expandGroups: false });
    find('a');
    expect(groupHeads()).toHaveLength(0);   // no group heads while finding
    expect(foundPlaces().length).toBeGreaterThan(0);
    expect(foundPlaces().length).toBeLessThan(all);
    expect(row('Answers progress')).toBeTruthy();
    expect(row('Search')).toBeUndefined();
  });

  it('the Answers switch promises what there is: Continue, and no check marks, since none are drawn there', () => {
    renderSettings();
    expect(row('Answers progress').textContent).toContain('Continue in Answers');
    expect(row('Answers progress').textContent).not.toMatch(/check marks/i);
  });

  it('a word typed in part still finds its rows, and the middle of a word does not', () => {
    renderSettings({}, {}, { expandGroups: false });
    find('backu');
    expect(foundPlaces().length).toBeGreaterThan(0);
    for (const place of foundPlaces()) expect(place).toMatch(/^Your data/);
    expect(row('Check a backup file')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(foundPlaces().length + ' settings');
    find('ackup');
    expect(foundPlaces()).toEqual([]);
    expect(screen.getByRole('status').textContent).toContain('No settings match');
  });

  it('says "Find a setting" in the empty box', () => {
    renderSettings({}, {}, { expandGroups: false });
    expect(screen.getByLabelText('Find a setting').getAttribute('placeholder')).toBe('Find a setting');
  });
});

describe('Your data > Growth', () => {
  const withSamples = async (samples) => {
    teardownSettingsGlobals();
    setupSettingsGlobals({
      measureUserData: () => Promise.resolve({ total: 2e6, structured: 2e6, media: 0, mediaCount: 0 }),
      recordUserDataSample: () => Promise.resolve(samples),
    });
    renderSettings();
    await act(async () => {});
  };

  it('is not drawn until two measurements exist, and never promises a later day', async () => {
    await withSamples([{ d: '2026-11-09', b: 2e6 }]);
    expect(row('Growth')).toBeFalsy();
    expect(document.body.textContent).not.toMatch(/First measurement|appears the next day/);
  });

  it('is drawn from two measurements on', async () => {
    await withSamples([{ d: '2026-11-09', b: 2e6 }, { d: '2026-11-10', b: 2.5e6 }]);
    expect(row('Growth')).toBeTruthy();
    expect(row('Growth').textContent).toMatch(/Grown by .* since November 9, 2026\./);   // it said "2026-11-09"
  });
});

describe('small copy and a11y pieces', () => {
  it('the Scroll Speed slider speaks its unit (L1.8)', () => {
    renderSettings({ autoScroll: true, autoScrollLpm: '16' });
    const s = document.querySelector('input[type="range"][aria-label^="Auto-scroll speed"]');
    expect(s.getAttribute('aria-valuetext')).toBe('16 lines per minute');
  });

  it('Sharing has its own icon, not the Appearance sun (A09.9)', () => {
    renderSettings({}, {}, { expandGroups: false });
    const icon = (id) => document.querySelector(`[data-settings-group="${id}"] .ui-row-lead svg`).innerHTML;
    expect(icon('share')).not.toBe(icon('appearance'));
  });

  // WS2 settings: the line is the design's short one; the live dwell time is the row's value beside it.
  // product-10 (audit 11-23): the knob sets when a day counts toward the streak, not when a page is marked read
  // (Mark as read has its own rule), so it is named for the streak.
  it('the streak row states the live dwell time (A09.12)', () => {
    renderSettings({ dwellMs: '45000' });
    expect(row('Count a streak day after').textContent).toContain('In one chapter or letter');
    expect(screen.getByRole('button', { name: 'Count a streak day after: 45 seconds' })).toBeTruthy();
    expect(screen.queryByText('Count a page as read after')).toBeNull();
    cleanup();
    renderSettings({ dwellMs: '60000' });
    expect(screen.getByRole('button', { name: 'Count a streak day after: 60 seconds' })).toBeTruthy();
  });

  it('the Letter voice row is its name and the voice: the sheet says where it is heard', () => {
    renderSettings();
    expect(row('Letter voice').querySelector('.settings-row-desc')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Letter voice/ }));
    expect(document.querySelector('.select-sheet-note').textContent).toBe('You hear this voice wherever it has a recording.');
  });
});

describe('Help keeps the promise of its summary (A09.10)', () => {
  it('summary says About, and the group holds an About link that opens it', () => {
    const onAbout = vi.fn();
    renderSettings({}, { onAbout });
    expect(groupHead('Help').textContent).toContain('About');
    fireEvent.click(screen.getByRole('button', { name: 'About VOTReader' }));
    expect(onAbout).toHaveBeenCalledTimes(1);
  });
});

describe('Text Size reset (A01.8 / A09.11)', () => {
  it('is gone at 100%, and away from it says "Reset to 100%" and resets', () => {
    renderSettings({ fontScale: '1' });
    expect(document.querySelector('.ws1-txtsize .txtsize-reset')).toBeNull();
    cleanup();
    const onSetting = vi.fn();
    renderSettings({ fontScale: '1.5' }, { onSetting });
    const reset = screen.getByRole('button', { name: 'Reset to 100%' });
    fireEvent.click(reset);
    expect(onSetting).toHaveBeenCalledWith('fontScale', '1');
  });
});

describe('Install VOTReader in Help (PO2 19)', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  it('a browser that can install gets the row; one that cannot gets none', () => {
    renderSettings({}, {});
    expect(screen.queryByRole('button', { name: /Install VOTReader/ })).toBeNull();
    cleanup();
    const was = navigator.userAgent;
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => iphone });
    try {
      renderSettings({}, {});
      expect(screen.getByRole('button', { name: /Install VOTReader/ })).toBeTruthy();
    } finally {
      Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => was });
    }
  });

  /* 2026-11-20: the test above mounts Settings with every group open. The Settings a reader opens is the root,
     and the root never opens the Help group, so from st-root (2026-11-11) the app had no way to install at all:
     a reader who uninstalled could not find how she had installed it. The row is a root row now. */
  it('the Settings a reader opens (the root, no group open) has the row, beside Show me around and About', () => {
    const was = navigator.userAgent;
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => iphone });
    try {
      globalThis.ReactDOM = ReactDOM;   // the app's global (bundle-a): the steps sheet is a portal
      renderSettings({}, { onAbout: () => {} }, { expandGroups: false });
      const help = document.querySelector('[data-settings-group="help"]');
      const titles = [...help.querySelectorAll('.ui-row-title')].map((t) => t.textContent);
      expect(titles).toEqual(['Show me around', 'Install VOTReader', 'Send feedback', 'About VOTReader']);
      const install = screen.getByRole('button', { name: /Install VOTReader/ });
      expect(install.textContent).toContain('Put it on your home screen');
      fireEvent.click(install);
      expect(document.querySelector('.install-steps-title').textContent).toBe('Add to Home Screen');
    } finally {
      Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => was });
    }
  });

  it('typing "install" in Find a setting finds it', () => {
    const was = navigator.userAgent;
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => iphone });
    try {
      renderSettings({}, { onAbout: () => {} }, { expandGroups: false });
      fireEvent.change(screen.getByLabelText('Find a setting'), { target: { value: 'install' } });
      expect(screen.getByRole('button', { name: /Install VOTReader/ })).toBeTruthy();
    } finally {
      Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => was });
    }
  });
});
