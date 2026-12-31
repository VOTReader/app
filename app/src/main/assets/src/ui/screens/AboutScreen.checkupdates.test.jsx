// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* WHAT IT PINS: Check for updates shows that it ran and what it found (vot-ui 11-15, hub: the tap fetched
   ./service-worker.js and nothing on screen changed at 0/1/3/8 s).

   - The press holds "Checking…" on the status line long enough to be seen, then the verdict says it is fresh.
   - "Up to date" is said only when the server answered this time; a failed fetch says it could not reach it.
   - A new worker already waiting (read with getRegistration, never asked for) reads as an update that is ready.
   - The check only looks: it never calls registration.update(), skipWaiting or a reload.
   - An update found has a button that gets it (Corbin 2026-12-27): it asks for the new build, has it take over, and
     says so when it did not come. The reload itself is sw-register's. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { AboutScreen } from './AboutScreen.jsx';
import { versionWords } from '../components/about-parts.jsx';
import { takeUpdate } from '../../utils/build-version.js';

const RUN = { cacheVersion: 'v1.0.2-d2f98765c6', corpusVersion: 'c77' };
const KEYS = ['ScreenLayout', 'PlatformBridge', 'getBuildVersion', 'fetchServerBuildVersion', 'takeUpdate'];
let reg;

function setGlobals({ server = { ...RUN } } = {}) {
  globalThis.ScreenLayout = ({ children }) => <div data-testid="screen-layout">{children}</div>;
  globalThis.PlatformBridge = { isAndroid: false };
  globalThis.getBuildVersion = () => Promise.resolve({ ...RUN });
  globalThis.fetchServerBuildVersion = vi.fn(() => Promise.resolve(server));
  globalThis.takeUpdate = takeUpdate;
}

beforeEach(() => {
  reg = { waiting: null, update: vi.fn(), unregister: vi.fn() };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: vi.fn(() => Promise.resolve(reg)) } });
  setGlobals();
});
afterEach(() => { cleanup(); vi.useRealTimers(); KEYS.forEach((k) => { delete globalThis[k]; }); delete navigator.serviceWorker; });

const status = (c) => c.querySelector('.ws3-version [role="status"]').textContent;

describe('About: Check for updates', () => {
  it('holds Checking… for the press, then says the check is fresh, and only looks', async () => {
    const { container, getByText } = render(<AboutScreen firstRun={false} onBack={() => {}} onContinue={() => {}} />);
    await act(async () => {});
    expect(status(container)).toBe('You have the newest version');
    vi.useFakeTimers();
    fireEvent.click(getByText('Check for updates'));
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(status(container)).toBe('Checking…');
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(status(container)).toBe('Checking…');
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(status(container)).toBe('You have the newest version · checked just now');
    expect(globalThis.fetchServerBuildVersion).toHaveBeenCalledTimes(2);
    expect(reg.update).not.toHaveBeenCalled();
  });

  it('says it could not reach the server when the fetch failed, never Up to date', () => {
    expect(versionWords({ state: 'ok', running: RUN, server: null, checkedAt: 1 }).line).toBe('Couldn’t check for an update · tried just now');
  });

  it('a waiting worker and a newer published build both read as an update, never as something to close and open', () => {
    for (const b of [{ waiting: true, server: { ...RUN } }, { waiting: true, server: null }, { server: { cacheVersion: 'v1.0.2-aaaaaaaaaa' }, checkedAt: 1 }]) {
      expect(versionWords({ state: 'ok', running: RUN, ...b })).toMatchObject({ line: 'There is an update.', update: true });
    }
    expect(versionWords({ state: 'ok', running: RUN, server: { ...RUN } }).update).toBe(false);
  });
});

describe('About: Update', () => {
  const NEWER = { cacheVersion: 'v1.0.2-aaaaaaaaaa', corpusVersion: 'c77' };
  /** A new worker as the browser hands it out; `to` moves it on. */
  const worker = (state) => {
    const heard = [];
    return { state, postMessage: vi.fn(), addEventListener: (_t, f) => heard.push(f), to(s) { this.state = s; heard.forEach((f) => f()); } };
  };
  const about = async () => {
    const r = render(<AboutScreen firstRun={false} onBack={() => {}} onContinue={() => {}} />);
    await act(async () => {});
    return r;
  };
  const press = async (r) => { fireEvent.click(r.getByRole('button', { name: 'Update' })); await act(async () => {}); };

  it('stands where the check stood, gets the new build and has it take over', async () => {
    setGlobals({ server: NEWER });
    const next = worker('installing');
    reg.update = vi.fn(async () => { reg.installing = next; });
    const r = await about();
    expect(status(r.container)).toBe('There is an update.');
    expect(r.queryByText('Check for updates')).toBe(null);
    expect(reg.update).not.toHaveBeenCalled();
    await press(r);
    expect(reg.update).toHaveBeenCalledTimes(1);
    expect(status(r.container)).toBe('Updating…');
    expect(r.getByRole('button', { name: 'Update' }).disabled).toBe(true);
    await act(async () => { next.to('installed'); });
    expect(next.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    await act(async () => { next.to('activated'); });
    expect(status(r.container)).toBe('Updating…');              // the page reloads from here (sw-register.js)
  });

  it('a build that already waits takes over with nothing fetched', async () => {
    const next = worker('installed');
    reg.waiting = next;
    await press(await about());
    expect(next.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reg.update).not.toHaveBeenCalled();
  });

  it('says when it did not come, offline or refused, and can be pressed again', async () => {
    setGlobals({ server: NEWER });
    reg.update = vi.fn(async () => { throw new TypeError('offline'); });
    const r = await about();
    await press(r);
    expect(status(r.container)).toBe('Couldn’t update. Try again.');
    const next = worker('installing');
    reg.update = vi.fn(async () => { reg.installing = next; });
    await press(r);
    expect(status(r.container)).toBe('Updating…');
    await act(async () => { next.to('redundant'); });
    expect(status(r.container)).toBe('Couldn’t update. Try again.');
    expect(r.getByRole('button', { name: 'Update' }).disabled).toBe(false);
  });
});
