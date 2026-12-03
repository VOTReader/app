// @ts-nocheck — test-only (vitest)
/* lw-check-7 (TalkBack on the emulator, 12-03): with a sleep timer armed and the Sleep timer sheet open, its
   role="status" countdown was spoken every second over the recording ("Stops in 14:59, status" ... "14:53"). The
   visible countdown keeps ticking for the eye; what a screen reader is told changes only when the timer does
   (armed, changed, cleared). The custom length's "20 min" was a live region too and was spoken as the sheet opened. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, render, fireEvent, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { SleepSheet } from './PlayerSheets.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';

beforeEach(() => { globalThis.ReactDOM = ReactDOM; vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); delete globalThis.ReactDOM; });

const live = () => [...document.querySelectorAll('.np-sleep-sheet [role=status], .np-sleep-sheet [aria-live]')]
  .filter((e) => !e.closest('[aria-hidden="true"]'));

describe('SleepSheet: what a screen reader is told', () => {
  it('the countdown ticks on screen, but the live words change only when the timer does', () => {
    let left = 899;
    vi.spyOn(AudioPlayer, 'getSleepRemainingSeconds').mockImplementation(() => left);
    const state = { sleepEndsAt: Date.now() + 899000, sleepMinutes: 15, sleepAtTrackEnd: false, sleepAtQueueEnd: false };
    render(<SleepSheet state={state} noun="letter" onClose={() => {}} />);
    const seen = document.querySelector('.np-sheet-status');
    expect(seen.textContent).toBe('Stops in 14:59');
    const said = () => live().map((e) => e.textContent).filter(Boolean).join(' | ');
    const first = said();
    expect(first).toBe('Stops in 15 minutes');
    left = 893;
    act(() => { vi.advanceTimersByTime(6000); });
    expect(seen.textContent).toBe('Stops in 14:53');
    expect(said()).toBe(first);
  });

  it('the custom length is not a live region until a step changes it', () => {
    vi.spyOn(AudioPlayer, 'getSleepRemainingSeconds').mockImplementation(() => 0);
    const state = { sleepEndsAt: 0, sleepMinutes: 0, sleepAtTrackEnd: false, sleepAtQueueEnd: false };
    render(<SleepSheet state={state} noun="letter" onClose={() => {}} />);
    expect(live().map((e) => e.textContent).filter((t) => /min/.test(t))).toEqual([]);
    fireEvent.click(document.querySelector('[aria-label="5 minutes more"]'));
    expect(live().map((e) => e.textContent)).toContain('25 min');
    expect(document.querySelector('.np-custom-value').textContent).toBe('25 min');
  });
});
