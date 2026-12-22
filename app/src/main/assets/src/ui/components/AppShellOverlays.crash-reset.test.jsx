/* The overlay boundary comes back too (v15-01). AppShellOverlays wraps the
   storage-health banner and every other notice in one ErrorBoundary with
   fallback={null} that never reset: a crash in one of them also took the
   storage warning away until a restart. It now resets whenever an overlay
   opens or closes, or the screen changes - a reader's action, so a broken
   overlay can never loop. Real ErrorBoundary; the rest stubbed as in
   AppShellOverlays.test.jsx. */
import { it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { AppShellOverlays } from './AppShellOverlays.jsx';
import { ErrorBoundary } from '../../components/ErrorBoundary.jsx';

// React re-throws a caught render error to window in development (invokeGuardedCallback), and jsdom prints any
// window error left unhandled as an uncaught stack. The boundary catching it is what this file asserts, so its
// own deliberate throws are marked handled; any other error still prints (console-clean).
const DELIBERATE_THROWS = ['the tour broke'];
window.addEventListener('error', (e) => { if (e.error && DELIBERATE_THROWS.includes(e.error.message)) e.preventDefault(); });


const G = /** @type {any} */ (globalThis);
G.PlatformBridge = { isAndroid: false };
G.ErrorBoundary = ErrorBoundary;
G.StorageHealthBanner = () => <div data-testid="storage-banner" />;
G.Safari7DayModal = () => null;
G.IosPwaWelcomeCard = () => null;
G.AudioPlayerBar = () => null;
G.LibraryNav = () => null;
let broken = false;
G.TourOverlay = () => { if (broken) throw new Error('the tour broke'); return null; };

afterEach(() => cleanup());

const noop = () => {};
function overlays(gardenWarningOpen) {
  return (
    <AppShellOverlays
      settings={{ tabsEnabled: true }} updateSetting={noop}
      screen="home"
      gardenWarningOpen={gardenWarningOpen} setGardenWarningOpen={noop}
      setScreen={noop}
    />
  );
}

it('after one overlay crashes, opening or closing another brings the storage banner back (v15-01)', () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    broken = true;
    const { rerender } = render(overlays(false));              // the tour throws: the boundary catches
    expect(screen.queryByTestId('storage-banner')).toBe(null);
    broken = false;
    rerender(overlays(true));                                  // the reader opens something
    expect(screen.getByTestId('storage-banner')).toBeTruthy(); // RED before: gone until restart
  } finally { broken = false; quiet.mockRestore(); }
});
