// @ts-nocheck — test-only (vitest)
/* lw-check-7 (TalkBack on the emulator, 12-03). The recording sheet's stages are swapped whole, so the control
   that held focus went with its stage: as the take started focus fell to <body> ("Webview") and TalkBack read the
   ticking timer aloud; Finish, and the 5-minute stop that takes the same road, opened Review in silence with
   focus on <body>, so the 5-minute stop was never said; and the editor's toolbar (the Voice button) is gone while
   the sheet is up, so closing it put focus on <body> too. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { JournalRecordingSheet } from './JournalRecordingSheet.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
/* The sheet reads PlatformBridge as a free global (it rides the lazy
   bundle-g and must not bundle a second copy of the bridge), so the double is
   INSTALLED on globalThis here, the way ConfirmStrip already is below. */
const MockBridge = /** @type {any} */ ({
  isAndroid: false,
  requestMicPermission: () => {
    setTimeout(() => { if (window.__onMicPermissionResult) window.__onMicPermissionResult(true); }, 0);
  },
  nativeRecordStart: vi.fn(() => 'ok'),
  nativeRecordAmplitude: () => 8000,
  nativeRecordStop: vi.fn(),
  nativeRecordCancel: vi.fn(),
  nativeRecordPause: vi.fn(() => 'ok'),
  nativeRecordResume: vi.fn(() => 'ok'),
  // journal-3 clause (d), 2a-web. Spies, not no-ops: the whole point of both
  // verbs is the NAME they are handed, and a stub that ignored its arguments
  // would pass whatever this code sent it.
  nativeReadRecording: vi.fn(() => null),
  nativeDeleteRecording: vi.fn(() => true),
  // journal-3 2b. Returns a STRING always: a JSON array of rows, or the
  // sentinel 'error:list_failed'. '[]' is the honest default for a test that
  // has not planted a served file.
  nativeListRecordings: vi.fn(() => '[]'),
  // lw-data-13: the take so far; null (nothing yet) unless a test plants one.
  nativeRecordSnapshot: vi.fn(() => null),
  startAudioSession: vi.fn(),
  endAudioSession: vi.fn(),
});
/** @type {any} */ (globalThis).PlatformBridge = MockBridge;
/** @type {any} */ (globalThis).ConfirmStrip = ConfirmStrip;

beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); MockBridge.nativeRecordStart.mockReturnValue('ok'); window.JournalMediaStore = { put: vi.fn(() => Promise.resolve('media-1')), delete: vi.fn(() => Promise.resolve()), markLinked: vi.fn(() => Promise.resolve()) }; });
afterEach(() => { cleanup(); vi.useRealTimers(); delete window.JournalMediaStore; });

const said = () => [...document.querySelectorAll('.jrn-rec-sheet [role=status]')].map((e) => e.textContent).filter(Boolean);
async function complete() {
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });
  await act(async () => { window.__onNativeRecordingComplete(null, 4000, 'audio/webm', blob); await Promise.resolve(); await Promise.resolve(); });
}

describe('JournalRecordingSheet: focus and what is said as the stages change', () => {
  it('the take starts: focus on Pause, not <body>', () => {
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });
    act(() => { vi.advanceTimersByTime(400); });
    expect(document.activeElement && document.activeElement.textContent).toBe('Pause');
  });

  it('Finish: Review takes focus on its Play, and the sheet says the recording stopped', async () => {
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });
    act(() => { vi.advanceTimersByTime(1300); });
    await complete();
    act(() => { vi.advanceTimersByTime(50); });
    expect(screen.getByText('Review')).toBeTruthy();
    expect(document.activeElement && document.activeElement.getAttribute('aria-label')).toBe('Play');
    expect(said().join(' ')).toMatch(/^Recording stopped/);
  });

  it('the 5-minute stop is said as that', async () => {
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });
    act(() => { vi.advanceTimersByTime(300 * 1000 + 400); });
    await complete();
    act(() => { vi.advanceTimersByTime(50); });
    expect(said().join(' ')).toMatch(/^Stopped at 5 minutes/);
  });

  it('closing gives focus to what the opener names (the editor\'s Voice button, drawn again as the sheet goes)', () => {
    const btn = document.createElement('button'); btn.textContent = 'Voice'; document.body.appendChild(btn);
    const onClose = vi.fn();
    const { unmount } = render(<JournalRecordingSheet onSave={() => {}} onClose={onClose} returnFocus={() => btn} />);
    fireEvent.click(screen.getByText('Cancel')); // requesting: closes at once
    unmount();
    expect(document.activeElement).toBe(btn);
    btn.remove();
  });
});
