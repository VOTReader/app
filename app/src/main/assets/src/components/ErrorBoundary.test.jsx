/* ErrorBoundary tests — E4 crash-loop guard.
   ──────────────────────────────────────────
   Renders a throwing child so the boundary catches it, and drives the
   windowed sessionStorage crash counter that surfaces "Reset to Home" on a
   repeat crash. React is a test global (vitest.setup.js). React's own
   error logging is suppressed.
*/

import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary.jsx';

// React re-throws a caught render error to window in development (invokeGuardedCallback), and jsdom prints any
// window error left unhandled as an uncaught stack. The boundary catching it is what this file asserts, so its
// own deliberate throws are marked handled; any other error still prints (console-clean).
const DELIBERATE_THROWS = ['bad callback', 'kaboom'];
window.addEventListener('error', (e) => { if (e.error && DELIBERATE_THROWS.includes(e.error.message)) e.preventDefault(); });


/** @returns {import('react').ReactElement} */
function Boom() { throw new Error('kaboom'); }

// NOISE-1 (2026-08-09): the Reset-to-Home / Reload-App handlers call
// location.reload(), which jsdom logs as "Not implemented: navigation to
// another Document". jsdom's own reload is non-configurable but the
// window.location PROPERTY is (sw-register.test.js precedent), so a
// whole-file stub keeps the click paths quiet AND lets the reset test
// assert the reload actually fires. afterAll restores the real object.
const REAL_LOCATION = window.location;

let errSpy;
beforeEach(() => {
  try { sessionStorage.clear(); } catch (_e) { /* jsdom always has it */ }
  errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  Object.defineProperty(window, 'location', { configurable: true, value: { reload: vi.fn() } });
});
afterEach(() => {
  cleanup();
  if (errSpy) errSpy.mockRestore();
});
afterAll(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: REAL_LOCATION });
});

describe('ErrorBoundary — E4 crash-loop guard', () => {
  it('renders children when there is no error', () => {
    const { getByText } = render(<ErrorBoundary><div>all good</div></ErrorBoundary>);
    expect(getByText('all good')).toBeTruthy();
  });

  it('first crash shows Reload app but NOT Go to the Read tab', () => {
    const { getByText, queryByText } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(getByText('Reload app')).toBeTruthy();
    expect(queryByText('Go to the Read tab')).toBeNull();
    expect(sessionStorage.getItem('vot-crash-count')).toBe('1');
  });

  it('a 2nd crash within the window surfaces Go to the Read tab', () => {
    // first crash, then unmount to mimic a reload
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    cleanup();
    // second crash with the counter persisted across the "reload"
    const { getByText } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(getByText('Go to the Read tab')).toBeTruthy();
    expect(sessionStorage.getItem('vot-crash-count')).toBe('2');
  });

  it('clicking Go to the Read tab sets the one-shot recover flag', () => {
    render(<ErrorBoundary><Boom /></ErrorBoundary>);
    cleanup();
    const { getByText } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
    // sessionStorage.setItem runs before location.reload() in the handler;
    // with the file-level location stub, the reload itself is observable too.
    fireEvent.click(getByText('Go to the Read tab'));
    expect(sessionStorage.getItem('vot-crash-recover')).toBe('1');
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });
});

describe('ErrorBoundary: Send feedback (ov3-mail)', () => {
  it('opens the app again on that page, with what went wrong', () => {
    const { getByText } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
    /** @type {any} */ (window.location.reload).mockClear();
    fireEvent.click(getByText('Send feedback'));
    expect(sessionStorage.getItem('vot-crash-recover')).toBe('write');
    expect(sessionStorage.getItem('vot-mail-crash')).toMatch(/^Error: /);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
    sessionStorage.removeItem('vot-mail-crash');
  });
});

// Every page has its own address (hooks/use-page-address.js), and a page loaded again is the page its address names: one that keeps failing was asked for again.
describe('ErrorBoundary: the way out leaves the page’s address too', () => {
  it('Go to the Read tab and Send feedback leave it; Reload app comes back to it', () => {
    const was = document.URL, stub = window.location;
    for (const [label, want] of [['Go to the Read tab', '/app/'], ['Send feedback', '/app/'], ['Reload app', '/app/john-3']]) {
      history.replaceState(null, '', '/app/john-3');
      Object.defineProperty(window, 'location', { configurable: true, value: { ...stub, href: document.URL } });
      sessionStorage.setItem('vot-crash-count', '5'); sessionStorage.setItem('vot-crash-first-ms', String(Date.now()));
      const { getByText } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
      fireEvent.click(getByText(label));
      expect(new URL(document.URL).pathname, label).toBe(want);
      cleanup(); sessionStorage.clear();
    }
    Object.defineProperty(window, 'location', { configurable: true, value: stub });
    history.replaceState(null, '', was);
  });
});

describe('ErrorBoundary — ERR3 custom fallback (AppShell chrome boundaries)', () => {
  it('fallback={null} renders nothing on a crash — no nuclear panel, but still logged', () => {
    const { container, queryByText } = render(<ErrorBoundary fallback={null}><Boom /></ErrorBoundary>);
    expect(queryByText('Something went wrong')).toBeNull(); // a crashed sheet/overlay must NOT replace the app
    expect(container.textContent).toBe('');                 // the crashed chrome subtree quietly vanishes
    expect(sessionStorage.getItem('vot-crash-count')).toBeNull(); // logged, but a quiet chrome crash is not a screen crash-loop (sweep mw12)
  });

  // Sweep mw12: the crash-loop counter was one sessionStorage count for every boundary, so a crashed sheet
  // (fallback={null}) and then an unrelated first-time screen crash within 20 s read as 'This screen keeps failing'.
  it('a crashed sheet does not make the next screen crash look like a loop', () => {
    const sheet = render(<ErrorBoundary fallback={null}><Boom /></ErrorBoundary>);
    sheet.unmount();
    const { getByText, queryByText } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(getByText('Something went wrong')).toBeTruthy();
    expect(queryByText('Go to the Read tab')).toBeNull();
    expect(queryByText(/keeps failing/)).toBeNull();
    expect(sessionStorage.getItem('vot-crash-count')).toBe('1');
  });

  it('a custom fallback element renders in place of the crashed child', () => {
    const { getByText, queryByText } = render(
      <ErrorBoundary fallback={<span>chrome unavailable</span>}><Boom /></ErrorBoundary>,
    );
    expect(getByText('chrome unavailable')).toBeTruthy();
    expect(queryByText('Something went wrong')).toBeNull();
  });

  it('omitting fallback keeps the default panel (screen + root boundary unchanged)', () => {
    const { getByText } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(getByText('Something went wrong')).toBeTruthy();
  });
});

/* ERR3-ACK (Wave 0): the AppShellSheets chrome boundary passes onCatch so a
   crashed sheet acknowledges itself with a toast ("That panel hit a problem
   and closed. Anything you saved is safe.") instead of vanishing silently mid-task.
   The mechanism is pinned here; the wiring lives in AppShellSheets.jsx. */
describe('ErrorBoundary — ERR3-ACK onCatch callback', () => {
  it('onCatch fires once with the error while fallback={null} still renders nothing', () => {
    const onCatch = vi.fn();
    const { container, queryByText } = render(
      <ErrorBoundary fallback={null} onCatch={onCatch}><Boom /></ErrorBoundary>,
    );
    expect(onCatch).toHaveBeenCalledTimes(1);
    expect(String(onCatch.mock.calls[0][0])).toContain('kaboom');
    expect(queryByText('Something went wrong')).toBeNull(); // fallback unchanged
    expect(container.textContent).toBe('');                 // still a quiet vanish
  });

  it('a throwing onCatch cannot break the boundary (last line of defense holds)', () => {
    const onCatch = () => { throw new Error('bad callback'); };
    const { container } = render(<ErrorBoundary fallback={null} onCatch={onCatch}><Boom /></ErrorBoundary>);
    expect(container.textContent).toBe('');
    expect(sessionStorage.getItem('vot-crash-count')).toBeNull(); // logged; only full-panel boundaries count toward the loop
  });

  it('no onCatch — behavior is byte-identical to before (default panel path)', () => {
    const { getByText } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
    expect(getByText('Something went wrong')).toBeTruthy();
  });
});

// s01.2: the root panel drew fixed dark-theme golds with no background, barely readable on parchment.
describe('ErrorBoundary — the crash panel follows the theme', () => {
  it('colours come from the theme tokens and the panel paints its own background', () => {
    const { container } = render(<ErrorBoundary><Boom /></ErrorBoundary>);
    const panel = /** @type {HTMLElement} */ (container.querySelector('.vot-crash-panel'));
    const style = panel.getAttribute('style') || '';
    expect(style).toMatch(/color:\s*var\(--text-1/);
    expect(style).toMatch(/background:\s*var\(--bg/);
    const btn = /** @type {HTMLElement} */ (panel.querySelector('button'));
    expect(btn.className).toContain('ui-btn');  // WS6: the shared button, its colours from the tokens in app.css
  });
});
