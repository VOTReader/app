/* AppShellOverlays — the Garden's gate. (The tab switcher has its own file and its own tests, TabSwitcher.test.jsx.)
   Stubs every free-variable global AppShellOverlays reaches for (production reality: _entry-d.js Object.assigns them
   onto window) with the minimum needed. */

import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { AppShellOverlays } from './AppShellOverlays.jsx';

/** @type {any} */ (globalThis).ErrorBoundary = ({ children }) => children;
/** @type {any} */ (globalThis).StorageHealthBanner = () => null;
/** @type {any} */ (globalThis).Safari7DayModal = () => null;
/** @type {any} */ (globalThis).IosPwaWelcomeCard = () => null;
/** @type {any} */ (globalThis).AudioPlayerBar = () => null;
/** @type {any} */ (globalThis).LibraryNav = () => null;
/** @type {any} */ (globalThis).PlatformBridge = { isAndroid: false };

const noop = () => {};
afterEach(() => cleanup());

// Sweep low (mw10): the Garden image-quality choice showed the selected tier only by a CSS class.
describe('Garden tier choice', () => {
  it('each tier says whether it is the selected one', () => {
    render(
      <AppShellOverlays
        settings={{ tabsEnabled: true, gardenTier: 'standard' }} updateSetting={noop}
        screen="home"
        gardenWarningOpen={true} setGardenWarningOpen={noop}
        setScreen={noop}
      />,
    );
    const opts = [...document.querySelectorAll('.garden-tier-option')];
    expect(opts.length).toBeGreaterThan(1);
    const pressed = opts.map((b) => b.getAttribute('aria-checked'));
    expect(pressed.filter((v) => v === 'true').length).toBe(1);
    expect(pressed.every((v) => v === 'true' || v === 'false')).toBe(true);
    expect(opts.every((b) => b.getAttribute('type') === 'button')).toBe(true);
  });
});

// U09.6: offline, the gate's Wi-Fi and size talk led on to "Failed to load"; it says it needs a connection instead.
describe('Garden gate offline', () => {
  it('says the pictures need a connection and offers only Go back', () => {
    const was = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    try {
      render(
        <AppShellOverlays
          settings={{ tabsEnabled: true, gardenTier: 'standard' }} updateSetting={noop}
          screen="home"
          gardenWarningOpen={true} setGardenWarningOpen={noop}
          setScreen={noop}
        />,
      );
      expect(document.querySelector('.garden-gate .ui-sheet-title').textContent).toBe('You’re offline');
      expect(document.querySelector('.garden-gate').textContent).not.toMatch(/stay/);   // a browser keeps no page of it
      expect(document.querySelectorAll('.garden-tier-option').length).toBe(0);
      expect([...document.querySelectorAll('.garden-gate button.ui-btn')].map((b) => b.textContent)).toEqual(['Go back']);
    } finally {
      if (was) Object.defineProperty(window.navigator, 'onLine', was); else delete /** @type {any} */ (window.navigator).onLine;
    }
  });
});
