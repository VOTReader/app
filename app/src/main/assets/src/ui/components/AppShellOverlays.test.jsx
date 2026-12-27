/* AppShellOverlays — the Home Screen app's first card. (The tab switcher has its own file and its own tests, TabSwitcher.test.jsx.)
   Stubs every free-variable global AppShellOverlays reaches for (production reality: _entry-d.js Object.assigns them
   onto window) with the minimum needed. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, act } from '@testing-library/react';
import { takeYourDataAsk } from '../../utils/your-data-link.js';
import { useTour } from '../../hooks/use-tour.js';
import { TourController } from '../../utils/tour-controller.js';
import { AppShellOverlays } from './AppShellOverlays.jsx';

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

// Two ways to Settings at once put the page he came from on the way back twice: a Back that did nothing, then out of the app.
describe('the task "Make a backup"', () => {
  it('goes to Settings once', () => {
    const attach = vi.spyOn(TourController, 'attachNav');
    const goSettings = vi.fn(), none = () => {};
    const App = () => {
      useTour({ goHome: none, goScripturesHome: none, goJournalHub: none, setScreen: none, setLetterId: none, tabState: {}, withLivePlace: (t) => t, forgetLivePlace: none });
      return <AppShellOverlays screen="about" setScreen={none} goSettings={goSettings} />;
    };
    try {
      render(<App />);
      act(() => attach.mock.lastCall[0].data());
      expect(goSettings).toHaveBeenCalledTimes(1);
      expect(takeYourDataAsk()).toBe(true);
    } finally { attach.mockRestore(); TourController.attachNav({}); }
  });
});
