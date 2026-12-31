/* AppShellOverlays — the Home Screen app's first card. (The tab switcher has its own file and its own tests, TabSwitcher.test.jsx.)
   Stubs every free-variable global AppShellOverlays reaches for (production reality: _entry-d.js Object.assigns them
   onto window) with the minimum needed. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, act } from '@testing-library/react';
import { takeYourDataAsk } from '../../utils/your-data-link.js';
import { TourController } from '../../utils/tour-controller.js';
import { useTour } from '../../hooks/use-tour.js';
import { AppShellOverlays } from './AppShellOverlays.jsx';
import { StorageHealthBanner } from './StorageHealthBanner.jsx';
import { StorageHealth } from '../../utils/storage-health.js';
import { formatBytes } from '../../utils/format-bytes.js';

/** @type {any} */ (globalThis).ErrorBoundary = ({ children }) => children;
/** @type {any} */ (globalThis).StorageHealthBanner = () => null;
/** @type {any} */ (globalThis).Safari7DayModal = () => null;
/** @type {any} */ (globalThis).IosPwaWelcomeCard = () => null;
/** @type {any} */ (globalThis).AudioPlayerBar = () => null;
/** @type {any} */ (globalThis).LibraryNav = () => null;
/** @type {any} */ (globalThis).PlatformBridge = { isAndroid: false };

afterEach(() => cleanup());

// 2026-12-23: "Bring my data over" opened Settings' first page, and Restore from a backup is a page further.
describe('the Home Screen app’s first card', () => {
  it('goes to Settings with Your data asked for', () => {
    const was = /** @type {any} */ (globalThis).IosPwaWelcomeCard;
    /** @type {any} */ (globalThis).IosPwaWelcomeCard = (/** @type {any} */ p) => <button type="button" onClick={p.onBringOver}>Bring</button>;
    const setScreen = vi.fn();
    try {
      render(<AppShellOverlays screen="home" setScreen={setScreen} />);
      screen.getByRole('button', { name: 'Bring' }).click();
      expect(setScreen).toHaveBeenCalledWith('settings');
      expect(takeYourDataAsk()).toBe(true);
    } finally { /** @type {any} */ (globalThis).IosPwaWelcomeCard = was; }
  });
});

// 2026-12-27: these two asked for Your data, which goes to Settings itself, and for Settings as well. Each asking keeps
// the way back once more, so Back from Settings reached "What you can do", or Highlights, twice.
describe('one tap to Your data goes to Settings once', () => {
  afterEach(() => TourController._resetForTests());
  const none = () => {};

  it('"Make a backup" under "What you can do"', () => {
    const goSettings = vi.fn();
    const tabState = { tabs: [{ screen: 'about' }], activeTabIdx: 0, setTabs: none, setActiveTabIdx: none };
    const App = () => {
      useTour({ goHome: none, goScripturesHome: none, goJournalHub: none, setScreen: none, setLetterId: none, pushFromLetter: none, tabState, withLivePlace: (/** @type {any} */ t) => t, forgetLivePlace: none });
      return <AppShellOverlays screen="about" setScreen={none} goSettings={goSettings} />;
    };
    render(<App />);
    act(() => TourController.show('backup'));
    expect(goSettings).toHaveBeenCalledTimes(1);
    expect(takeYourDataAsk()).toBe(true);
  });

  it('"Back up now" in the notice that storage is almost full', () => {
    const goSettings = vi.fn(), g = /** @type {any} */ (globalThis), was = { ...g }, report = StorageHealth.getReport;
    Object.assign(g, { StorageHealth, formatBytes, StorageHealthBanner });
    StorageHealth.getReport = () => ({ ...report(), tier: StorageHealth.TIER.CRITICAL, remaining: 3e7 });
    try {
      render(<AppShellOverlays screen="highlights-index" setScreen={none} goSettings={goSettings} />);
      screen.getByRole('button', { name: 'Back up now' }).click();
    } finally { StorageHealth.getReport = report; Object.assign(g, { StorageHealth: was.StorageHealth, formatBytes: was.formatBytes, StorageHealthBanner: was.StorageHealthBanner }); }
    expect(goSettings).toHaveBeenCalledTimes(1);
    expect(takeYourDataAsk()).toBe(true);
  });
});
