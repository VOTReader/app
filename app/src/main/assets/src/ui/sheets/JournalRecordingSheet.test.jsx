/* JRNL-3 — downsampleWave bounds the stored voice-memo waveform.
   The amplitude poll accumulates ~3750 floats over a 5-min clip, but only ~48
   bars render; storing the full array inflated every journal autosave + export.
   These pin the max-pool downsample (peaks survive; result is a fixed size). */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { downsampleWave, JournalRecordingSheet } from './JournalRecordingSheet.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { takeInHand } from '../../utils/memo-draft.js';
import { _resetNativeMemoRecoveryForTest, MEMOS_RECOVERED_EVENT, recoverNativeMemos } from '../../utils/native-memo-recovery.js';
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
  // MED 4: the take let go kept; '' (nothing kept) unless a test says otherwise.
  nativeRecordKeep: vi.fn(() => ''),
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
/** @type {any} */ (globalThis).recoverNativeMemos = recoverNativeMemos;   // bundle-b's global

describe('downsampleWave (JRNL-3)', () => {
  it('returns arrays at/under the bucket count unchanged', () => {
    expect(downsampleWave([0.1, 0.2, 0.3], 48)).toEqual([0.1, 0.2, 0.3]);
  });

  it('max-pools a large array down to `buckets` bars, preserving peaks', () => {
  // A 1.0 peak at the start of every 8-wide window; 384 / 48 = 8 per bucket.
    const arr = Array.from({ length: 384 }, (_, i) => (i % 8 === 0 ? 1 : 0.1));
    const out = downsampleWave(arr, 48);
    expect(out.length).toBe(48);
    expect(out.every((v) => v === 1)).toBe(true);   // each bucket's peak survives
  });

  it('downsamples the real 5-min poll size (3750 → 48)', () => {
    const arr = Array.from({ length: 3750 }, () => 0.5);
    expect(downsampleWave(arr, 48).length).toBe(48);
  });

  it('null → null, [] → []', () => {
    expect(downsampleWave(null, 48)).toBeNull();
    expect(downsampleWave([], 48)).toEqual([]);
  });
});

/* Discard is confirm-gated when audio is at risk.
   ─────────────────────────────────────────────────────────────────
   Discard destroys an in-progress take or a finished recording, yet it was
   reachable INSTANTLY from the backdrop, the header ×, the recording-stage
   Cancel, and the preview × sitting next to Save. requestDiscard() now gates
   all four behind a ConfirmStrip whenever recorded seconds exist (or a
   preview is up); the empty `requesting` stage still closes instantly.
   The bridge is mocked (top of file); the REAL ConfirmStrip renders so the
   gate is non-vacuous. */

/** @type {any} */ (globalThis).ConfirmStrip = ConfirmStrip;

beforeEach(() => {
  vi.clearAllMocks();
  MockBridge.isAndroid = false;
  MockBridge.nativeRecordStart.mockReturnValue('ok');
  MockBridge.nativeRecordSnapshot.mockReturnValue(null);
});

/** Mount + grant mic + let ~1.3s of "recording" elapse (seconds > 0). */
function renderRecording(onClose) {
  const utils = render(<JournalRecordingSheet onSave={() => {}} onClose={onClose} />);
  act(() => { vi.advanceTimersByTime(10); });    // permission grant fires
  act(() => { vi.advanceTimersByTime(1300); });  // tick interval → seconds >= 1
  return utils;
}

describe('JournalRecordingSheet lets a take go kept, never deleted, without the reader\'s Discard (MED 4)', () => {
  beforeEach(() => { vi.useFakeTimers(); MockBridge.isAndroid = true; });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('REPRO: the sheet going away mid-take (a remount, the page going) keeps the native take', () => {
    const utils = renderRecording(() => {});
    utils.unmount();
    expect(MockBridge.nativeRecordKeep).toHaveBeenCalledTimes(1);
    expect(MockBridge.nativeRecordCancel).not.toHaveBeenCalled();
  });

  it('the reader\'s confirmed Discard deletes the take, and the sheet closing after keeps nothing', () => {
    const utils = renderRecording(() => {});
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByText('Yes, discard'));
    expect(MockBridge.nativeRecordCancel).toHaveBeenCalled();
    utils.unmount();
    expect(MockBridge.nativeRecordKeep).not.toHaveBeenCalled();
  });

  it('a split take from a failed join recovers its remaining parts immediately while leaving part 1 to the sheet (LOW 2)', async () => {
    const realFetch = globalThis.fetch;
    const part1 = '11111111-1111-1111-1111-111111111111.m4a';
    const part2 = '22222222-2222-2222-2222-222222222222.m4a';
    const puts = [];
    const recoveredEvents = [];
    const onRecovered = (e) => recoveredEvents.push(e.detail);
    window.addEventListener(MEMOS_RECOVERED_EVENT, onRecovered);
    _resetNativeMemoRecoveryForTest();
    window.JournalMediaStore = {
      put: vi.fn((rec) => { puts.push(rec); return Promise.resolve('media-' + puts.length); }),
      sourceNames: vi.fn(() => Promise.resolve([])),
      delete: vi.fn(() => Promise.resolve()),
      markLinked: vi.fn(() => Promise.resolve()),
    };
    MockBridge.nativeListRecordings.mockReturnValue(JSON.stringify([
      { name: part1, size: 100, mtime: 1000, dur: 4200 },
      { name: part2, size: 200, mtime: 1000, dur: 8000 },
    ]));
    globalThis.fetch = /** @type {any} */ (vi.fn((u) => Promise.resolve({
      ok: true,
      blob: () => Promise.resolve(new Blob([String(u).includes(part2) ? 'part2-bytes' : 'part1-bytes'], { type: 'audio/mp4' })),
    })));
    try {
      renderRecording(() => {});
      await act(async () => {
        window.__onNativeRecordingComplete(
          null, 4200, 'audio/mp4', undefined,
          'https://appassets.androidplatform.net/recordings/' + part1,
          true
        );
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(puts.map((r) => r.sourceName).sort()).toEqual([part1, part2]);
      expect(MockBridge.nativeDeleteRecording).toHaveBeenCalledWith(part2);
      expect(recoveredEvents).toEqual([{ count: 1 }]);
    } finally {
      window.removeEventListener(MEMOS_RECOVERED_EVENT, onRecovered);
      globalThis.fetch = realFetch;
      delete window.JournalMediaStore;
      _resetNativeMemoRecoveryForTest();
    }
  });
});

describe('JournalRecordingSheet discard confirm', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('Cancel during a real take shows the confirm instead of closing; confirming closes', () => {
    const onClose = vi.fn();
    renderRecording(onClose);
    fireEvent.click(screen.getByText('Cancel'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Discard this voice note?')).toBeTruthy();
    fireEvent.click(screen.getByText('Yes, discard'));
    expect(onClose).toHaveBeenCalled();
  });

  it('the confirm can be cancelled — recording UI returns, nothing closed', () => {
    const onClose = vi.fn();
    renderRecording(onClose);
    fireEvent.click(screen.getByText('Cancel'));
  // The action row is REPLACED by the strip, so this is the strip's Cancel.
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Discard this voice note?')).toBeNull();
    expect(screen.getByText('Recording')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('backdrop tap during a real take is confirm-gated too', () => {
    const onClose = vi.fn();
    const { container } = renderRecording(onClose);
    fireEvent.click(container.querySelector('.note-sheet-overlay'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Discard this voice note?')).toBeTruthy();
  });

  it('the empty requesting stage still closes instantly (nothing at risk)', () => {
    const onClose = vi.fn();
    render(<JournalRecordingSheet onSave={() => {}} onClose={onClose} />);
  // Do NOT advance timers — permission unresolved, stage stays 'requesting'
    fireEvent.click(screen.getByText('Cancel'));
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByText('Discard this voice note?')).toBeNull();
  });
});

/* journal-3 clause (a) — durable BEFORE preview.
   ─────────────────────────────────────────────────────────────────
   The sheet used to hold a finished recording in memory through the whole
   preview stage and only `put` it when the user tapped Save. Everything
   between native's stop() and that tap — reviewing, retrying, composing —
   was a window in which the process dying lost the take outright, with the
   bytes sitting on disk the whole time (P2).

   The order now inverts: commit with the `unlinked` marker, THEN preview.
   Discarding at preview deletes what was committed, which is an explicit
   user choice rather than a silent drop.

   The trade, deliberately taken: a take the user means to bin is written and
   then deleted, so a crash between those two leaves it in the Hub banner. A
   visible unwanted recording costs one tap; an invisible lost one is gone. */

/** A JournalMediaStore stub that records what it was asked to store. */
function stubMediaStore() {
  const puts = [];
  const deletes = [];
  window.JournalMediaStore = {
    put: vi.fn((rec) => { puts.push(rec); return Promise.resolve('media-1'); }),
    delete: vi.fn((id) => { deletes.push(id); return Promise.resolve(); }),
    markLinked: vi.fn(() => Promise.resolve()),
  };
  return { puts, deletes };
}

/** Mount, grant mic, record ~1.3s, then hand the sheet a finished web Blob. */
async function renderThroughStop(props) {
  const utils = render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} {...props} />);
  act(() => { vi.advanceTimersByTime(10); });
  act(() => { vi.advanceTimersByTime(1300); });
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });
  await act(async () => {
    window.__onNativeRecordingComplete(null, 4000, 'audio/webm', blob);
    await Promise.resolve();
    await Promise.resolve();
  });
  return utils;
}

describe('JournalRecordingSheet — durable before preview (journal-3)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    delete window.JournalMediaStore;
  });

  it('the length saved is the one the clock stopped on; the recorder\'s own count stands where the clock had none', async () => {
    for (const [ms, own, length] of [[12900, 13040, 12], [12600, 12600, 12], [13020, 12950, 13], [1300, 60700, 60]]) {
      const { puts } = stubMediaStore();
      const onSave = vi.fn();
      const { container } = render(<JournalRecordingSheet onSave={onSave} onClose={() => {}} />);
      act(() => { vi.advanceTimersByTime(10); });
      act(() => { vi.advanceTimersByTime(ms - 10); });
      fireEvent.click(screen.getByText('Finish'));
      await act(async () => {
        window.__onNativeRecordingComplete(null, own, 'audio/webm', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }));
        await Promise.resolve(); await Promise.resolve();
      });
      expect(puts[0].duration, ms + ' ms').toBe(length);
      expect(container.querySelector('.jrn-rec-time-total').textContent).toBe('/ ' + JournalHelpers.formatDuration(length));
      fireEvent.click(screen.getByText('Save'));
      expect(onSave.mock.calls[0][0].duration).toBe(length);
      cleanup();
    }
  });

  it('R1: the blob is in the media store, marked unlinked, by the time preview renders', async () => {
    const { puts } = stubMediaStore();
    await renderThroughStop();

    expect(window.JournalMediaStore.put).toHaveBeenCalledTimes(1);
    expect(puts[0].type).toBe('audio');
    expect(puts[0].blob.size).toBe(3);
  // The marker is the whole point: until an entry references this record,
  // the sweep must be able to tell "never linked" from "owner deleted".
    expect(puts[0].unlinked).toBe(true);
  // And it happened BEFORE the user can see or discard anything.
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('R2: discarding at preview deletes the record that was committed', async () => {
    const { deletes } = stubMediaStore();
    await renderThroughStop();

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    fireEvent.click(screen.getByText('Yes, discard'));
    await act(async () => { await Promise.resolve(); });

    expect(deletes).toEqual(['media-1']);
  });

  it('saving links the record rather than putting it a second time', async () => {
    const onSave = vi.fn();
    stubMediaStore();
    await renderThroughStop({ onSave });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await Promise.resolve();
    });

    expect(window.JournalMediaStore.put).toHaveBeenCalledTimes(1);   // not twice
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].mediaId).toBe('media-1');
    // The marker stays until the editor sees the entry on disk (review 11-26), never cleared by the sheet itself.
    expect(window.JournalMediaStore.markLinked).not.toHaveBeenCalled();
  });
});

/* break2 12-24: the phone fills up while a voice note is recorded. "Couldn’t save the voice note. Try again." stood there
   with Close alone, and Close threw away up to five minutes that only this sheet still held. */
describe('JournalRecordingSheet: a finished take there is no room for', () => {
  const full = () => Promise.reject(Object.assign(new Error('full'), { name: 'QuotaExceededError' }));
  beforeEach(() => { vi.useFakeTimers(); stubMediaStore(); window.JournalMediaStore.put.mockImplementationOnce(full); });
  afterEach(() => { cleanup(); vi.useRealTimers(); delete window.JournalMediaStore; });

  it('Try again saves the take he made, once there is room', async () => {
    await renderThroughStop();
    const first = window.JournalMediaStore.put.mock.calls[0][0].blob;
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    expect(window.JournalMediaStore.put).toHaveBeenCalledTimes(2);
    expect(window.JournalMediaStore.put.mock.calls[1][0].blob).toBe(first);
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('the page left with it unsaved ("Open Your data", a link): saved as soon as there is room, and said so', async () => {
    const said = vi.fn();
    window.addEventListener(MEMOS_RECOVERED_EVENT, said);
    const page = await renderThroughStop({ draftFor: 'entry-7' });
    window.JournalMediaStore.put.mockImplementationOnce(full);
    page.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    const puts = window.JournalMediaStore.put.mock.calls;
    expect(puts, 'the first, one more without room, then the one that landed').toHaveLength(3);
    expect(puts[2][0]).toMatchObject({ draftFor: 'entry-7', unlinked: true });
    expect(puts[2][0].blob).toBe(puts[0][0].blob);
    expect(said).toHaveBeenCalledTimes(1);
    window.removeEventListener(MEMOS_RECOVERED_EVENT, said);
  });

  /* review of batch 50: the entry offered the second that had been written down, "(0:01)"; added it stayed one, deleted it came back. */
  it('while it waits, nobody offers the piece of it that is stored, the app is not updated, and the phone\'s file goes at the end', async () => {
    const letGo = vi.fn(), hold = vi.fn(() => letGo), was = /** @type {any} */ (globalThis).holdUpdateReload;
    /** @type {any} */ (globalThis).holdUpdateReload = hold;
    MockBridge.nativeDeleteRecording.mockClear();
    try {
      window.JournalMediaStore.put.mockReset().mockImplementation(full);
      const page = await renderThroughStop({ draftFor: 'entry-7' });
      const record = window.JournalMediaStore.put.mock.calls[0][0];
      record.id = 'piece'; record.sourceName = 'memo.m4a';     // a piece was written down under this id, from this file
      hold.mockClear();
      page.unmount();
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(takeInHand('piece')).toBe(true);
      expect(hold).toHaveBeenCalledTimes(1);
      expect(letGo).not.toHaveBeenCalled();
      expect(MockBridge.nativeDeleteRecording).not.toHaveBeenCalled();
      window.JournalMediaStore.put.mockImplementation(() => Promise.resolve('piece'));
      await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
      expect(takeInHand('piece')).toBe(false);
      expect(letGo).toHaveBeenCalledTimes(1);
      expect(MockBridge.nativeDeleteRecording).toHaveBeenCalledWith('memo.m4a');
    } finally { /** @type {any} */ (globalThis).holdUpdateReload = was; }
  });

  it('Close and Back ask before they throw it away; no keeps it, yes takes the phone\'s file of it too', async () => {
    const onClose = vi.fn();
    MockBridge.nativeDeleteRecording.mockClear();
    await renderThroughStop({ onClose });
    window.JournalMediaStore.put.mock.calls[0][0].sourceName = 'memo.m4a';
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Discard this voice note?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^(No|Cancel|Keep)/ }));
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    act(() => { modalRegistry.peek().dismiss(); });
    expect(MockBridge.nativeDeleteRecording).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Yes, discard'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(MockBridge.nativeDeleteRecording).toHaveBeenCalledWith('memo.m4a');
  });
});

/* Pause freezes the on-screen timer (owner-reported).
   ─────────────────────────────────────────────────────────────────
   The recorder pauses correctly, but the seconds counter kept climbing while
   paused and "snapped back" on resume — the display tick was left running
   against a stale segment-start, double-counting. Pausing must FREEZE the
   counter; resuming must continue from where it was. */
describe('JournalRecordingSheet pause freezes the timer', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const timeText = () => document.querySelector('.jrn-rec-time').textContent;

  it('the seconds counter does not advance while paused, then continues on resume', () => {
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });      // permission grant → startCapture
    act(() => { vi.advanceTimersByTime(2000); });    // ~2s recorded
    const atPause = timeText();

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(screen.getByText('Paused')).toBeTruthy();

  // The bug: the tick kept firing here and the counter climbed. It must freeze.
    act(() => { vi.advanceTimersByTime(3000); });
    expect(timeText()).toBe(atPause);

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Recording')).toBeTruthy();

  // Resumed → the counter advances again (past the pre-pause value), and the
  // 3s of paused time is NOT counted.
    act(() => { vi.advanceTimersByTime(2000); });
    expect(timeText()).not.toBe(atPause);
  });

  // Sweep W14: a screen locked mid-memo recorded silence (Android gives a backgrounded app a silent mic) and saved
  // it at full length. The phone now pauses the memo itself when the app leaves the screen and tells the page.
  it('the phone paused it (the screen locked): Paused shows, the counter freezes, Resume carries on', () => {
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });
    act(() => { vi.advanceTimersByTime(2000); });
    const atPause = timeText();
    act(() => { window.__onNativeRecordingPaused(); });
    expect(screen.getByText('Paused')).toBeTruthy();
    expect(MockBridge.nativeRecordPause).not.toHaveBeenCalled();   // the phone paused it already
    act(() => { vi.advanceTimersByTime(3000); });
    expect(timeText()).toBe(atPause);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(MockBridge.nativeRecordResume).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Recording')).toBeTruthy();
  });
});

describe('JournalRecordingSheet audio-session lifecycle', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('acquires the web audio session before capture and releases it on Finish', () => {
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Record a voice note' })).toBeTruthy();
    act(() => { vi.advanceTimersByTime(10); });

    expect(MockBridge.startAudioSession).toHaveBeenCalledTimes(1);
  expect(MockBridge.nativeRecordStart).toHaveBeenCalledTimes(1);
    expect(MockBridge.startAudioSession.mock.invocationCallOrder[0])
    .toBeLessThan(MockBridge.nativeRecordStart.mock.invocationCallOrder[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(MockBridge.endAudioSession).toHaveBeenCalledTimes(1);
  });

  it('leaves Android session acquisition to the atomic native start call', () => {
    MockBridge.isAndroid = true;
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });

    expect(MockBridge.startAudioSession).not.toHaveBeenCalled();
  expect(MockBridge.nativeRecordStart).toHaveBeenCalledTimes(1);
  });

  it('releases the audio session when capture fails to start', () => {
  MockBridge.nativeRecordStart.mockReturnValueOnce('error:permission');
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });

    expect(screen.getByText(/isn’t allowed to use the microphone/)).toBeTruthy();
    expect(MockBridge.endAudioSession).toHaveBeenCalledTimes(1);
  });

  // id-datasafe 123: a denied mic showed only Close, with no word on where to allow it.
  it('a denied mic names the Android switch and Try again asks for the mic again', () => {
    MockBridge.isAndroid = true;
    MockBridge.nativeRecordStart.mockReturnValueOnce('error:permission');
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });
    expect(screen.getByText(/In your phone’s settings, open Apps, VOTReader, then Permissions/)).toBeTruthy();
    const ask = vi.spyOn(MockBridge, 'requestMicPermission');
    fireEvent.click(screen.getByText('Try again'));
    act(() => { vi.advanceTimersByTime(10); });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(MockBridge.nativeRecordStart).toHaveBeenCalledTimes(2);
    ask.mockRestore();
    expect(screen.queryByText('Try again')).toBeNull();   // granted this time: recording
  });

  // Each of these said "Try again" and had only Close under it.
  it.each([
    ['the microphone\u2019s question is never answered', /No answer about the microphone/, () => vi.spyOn(MockBridge, 'requestMicPermission').mockImplementationOnce(() => {})],
    ['it cannot be asked for', /Couldn\u2019t ask for the microphone/, () => vi.spyOn(MockBridge, 'requestMicPermission').mockImplementationOnce(() => { throw new Error('gone'); })],
    ['it does not start', /Couldn\u2019t start recording/, () => { MockBridge.nativeRecordStart.mockReturnValueOnce('error:exception'); return null; }],
  ])('%s: Try again asks once more and records', (_when, says, fail) => {
    const ask = fail();
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(screen.getByText(says)).toBeTruthy();
    MockBridge.nativeRecordStart.mockClear();
    fireEvent.click(screen.getByText('Try again'));
    act(() => { vi.advanceTimersByTime(10); });
    expect(MockBridge.nativeRecordStart).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Recording')).toBeTruthy();
    if (ask) ask.mockRestore();
  });

  // A PC without a microphone, or one that a call or another app holds, was told the site isn\u2019t allowed to use it.
  it.each([
    ['refused', 'NotAllowedError', /isn\u2019t allowed to use the microphone/],
    ['refused on Android, whose bridge gives no reason', undefined, /isn\u2019t allowed to use the microphone/],
    ['not there', 'NotFoundError', /No microphone was found/],
    ['held by another app', 'NotReadableError', /Couldn\u2019t start recording/],
  ])('a microphone %s: the sheet says so, and Try again asks once more', (_how, why, says) => {
    const ask = vi.spyOn(MockBridge, 'requestMicPermission').mockImplementationOnce(() => { /** @type {any} */ (window).__onMicPermissionResult(false, why); });
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });
    expect(screen.getByText(says)).toBeTruthy();
    fireEvent.click(screen.getByText('Try again'));
    act(() => { vi.advanceTimersByTime(10); });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Recording')).toBeTruthy();
    ask.mockRestore();
  });

  it.each(['error:unsupported-codec', 'error:no-MediaRecorder'])('a browser that cannot record at all (%s) says so and offers no Try again', (res) => {
    MockBridge.nativeRecordStart.mockReturnValueOnce(res);
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} />);
    act(() => { vi.advanceTimersByTime(10); });
    expect(screen.getByText(/This browser can\u2019t record/)).toBeTruthy();
    expect(screen.queryByText('Try again')).toBeNull();
  });
});

/* P1-6 — Escape / Android-back must route through the discard confirm.
   ─────────────────────────────────────────────────────────────────────
   The editor used to register a bare setShowRec(false) as the modal-registry
   dismiss for this sheet, so hardware back while recording DESTROYED the
   take without the discard confirm that every tap path (backdrop, ×, Cancel)
   already had. The sheet now registers ITSELF (NoteSheet precedent) with
   requestDiscard as the dismiss. Driven through the REAL modalRegistry
   (vitest.setup.js supplies it), exactly like the app-level dispatcher. */
describe('JournalRecordingSheet — registry dismiss routes through requestDiscard (P1-6)', () => {
  beforeEach(() => { vi.useFakeTimers(); modalRegistry._reset(); });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    modalRegistry._reset();
  });

  it('back/Escape during a real take opens the discard confirm instead of destroying the take', () => {
    const onClose = vi.fn();
    renderRecording(onClose); // permission granted + ~1.3s recorded (seconds > 0)

    expect(modalRegistry.openIds()).toContain('journal-recording-sheet');
    act(() => { modalRegistry.peek().dismiss(); }); // the dispatcher's Escape/back path

  // The bug: the sheet was already gone here, take destroyed, no confirm.
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Discard this voice note?')).toBeTruthy();

    fireEvent.click(screen.getByText('Yes, discard'));
    expect(onClose).toHaveBeenCalled();
  });

  it('back/Escape with nothing recorded still closes instantly (nothing at risk)', () => {
    const onClose = vi.fn();
    render(<JournalRecordingSheet onSave={() => {}} onClose={onClose} />);
  // Do NOT advance timers — permission unresolved, stage stays 'requesting'.
    act(() => { modalRegistry.peek().dismiss(); });
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByText('Discard this voice note?')).toBeNull();
  });
});

/* journal-3 — the Android fetch bridge (#1) must not lose a finished
   recording to one transient fetch blip.
   ─────────────────────────────────────────────────────────────────────
   NativeAudioRecorder.stop() serves the file and keeps it on disk ~60s;
   AppInterface.postNativeComplete then fires __onNativeRecordingComplete
   with base64=null and a url (its own doc comment: "exactly one of the two
   is non-null on success"). So on this path the `if (b64)` fallback below
   the fetch was dead code — a single rejected fetch had nothing left to
   fall back to and went straight to fail(), destroying the take. The fix
   retries the same url a bounded number of times with a short backoff
   (well inside the 60s window) before giving up; that dead branch is now
   deleted rather than merely documented.

   These cases need a JournalMediaStore stub because finalize() commits
   before preview now (clause (a)) — a successful fetch reaches the store. */
describe('JournalRecordingSheet Android fetch-bridge retry (journal-3)', () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    vi.useFakeTimers();
    window.JournalMediaStore = {
      put: vi.fn(() => Promise.resolve('media-1')),
      delete: vi.fn(() => Promise.resolve()),
      markLinked: vi.fn(() => Promise.resolve()),
    };
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    globalThis.fetch = realFetch;
    delete window.JournalMediaStore;
  });

  it('retries a transient fetch failure with backoff and still finalizes the recording', async () => {
    MockBridge.isAndroid = true;
    let attempts = 0;
    globalThis.fetch = /** @type {any} */ (vi.fn(() => {
      attempts++;
      if (attempts < 2) return Promise.reject(new Error('network blip'));
      return Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob(['audio'], { type: 'audio/mp4' })) });
    }));
    renderRecording(() => {});

    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, 'blob:mock/served-file');
      await vi.advanceTimersByTimeAsync(3000);
    });

    expect(attempts).toBeGreaterThan(1); // it actually retried, not one-and-done
  // The recording must survive: no error stage, no lost take.
    expect(screen.queryByText(/could not read the recording/i)).toBeNull();
  });

  it('gives up after a bounded number of retries on a persistent failure — loudly, not silently', async () => {
    MockBridge.isAndroid = true;
    let attempts = 0;
    globalThis.fetch = vi.fn(() => { attempts++; return Promise.reject(new Error('server gone')); });
    renderRecording(() => {});

    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, 'blob:mock/served-file');
      await vi.advanceTimersByTimeAsync(10000);
    });

    expect(attempts).toBeGreaterThan(1);  // it did retry
    expect(attempts).toBeLessThan(10);    // ...but bounded, not an infinite loop
  // journal-3 reworded this: "Could not process the recording. Please try
  // again." read as an instruction to RECORD IT AGAIN, which is the one
  // thing the user must not do while the finished take is still on disk.
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy(); // surfaced, not swallowed

  // ...and the error stage now offers the real second chance.
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  /* The scripture-web-5 shape, checked deliberately rather than assumed: a
     retry that re-awaits a settled promise passes its own test (the transport
     is stubbed) and does nothing whatsoever in the app. Asserting the button
     exists proves nothing about that; asserting that pressing it puts NEW
     calls through the transport does. */
  it('Try again re-issues the fetch instead of re-awaiting the failed one', async () => {
    MockBridge.isAndroid = true;
    let attempts = 0;
    globalThis.fetch = vi.fn(() => { attempts++; return Promise.reject(new Error('server gone')); });
    renderRecording(() => {});

    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, 'blob:mock/served-file');
      await vi.advanceTimersByTimeAsync(10000);
    });
    const afterFirst = attempts;

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await vi.advanceTimersByTimeAsync(10000);
    });

    expect(attempts).toBeGreaterThan(afterFirst);
  });
});


/* journal-3 clause (d), the JS half — THE HANDSHAKE AND THE SECOND ROUTE.
   ═══════════════════════════════════════════════════════════════════════
   Native moves a finished memo into recordings/<uuid>.m4a, hands JS a URL, and
   holds the file until JS says it has the bytes. Two things were missing on the
   JS side and both are in this batch:

   1. NOTHING EVER SAID IT HAD THEM. `nativeDeleteRecording` existed on the
      bridge with no caller, so the only thing that ever removed a served file
      was native's own TTL sweep — a timer guessing, which is exactly what
      clause (d) says must not decide. The delete goes AFTER the store commit
      resolves, never before: JournalMediaStore.put() resolving IS the
      durability line (STORE-3 makes it resolve on the transaction commit), so
      deleting before it would put a window between "native let go" and "JS has
      it" in which a crash loses the recording outright.

   2. A FETCH THAT KEPT FAILING LOST THE TAKE while the bytes sat on disk.
    `nativeReadRecording` also existed with no caller. It is the SECOND
      route: after the reader has taken the offered Try again and that failed
      too, read the same file by name off the device and commit that.

   WHY THE SECOND ROUTE WAITS FOR TRY AGAIN, since it looks like it should just
   run: the read comes back as base64, which for a 5-minute memo is ~7.9 MB of
   string for the renderer to parse — the exact cost the fetch bridge exists to
   avoid, and it can freeze the UI. So the cheap path gets its second chance
   first, and the expensive one only runs when the alternative is losing the
   recording. The third case below is the control for that ordering. */
describe('JournalRecordingSheet native re-read + delete handshake (journal-3 2a-web)', () => {
  const realFetch = globalThis.fetch;
  const SERVED = 'https://appassets.androidplatform.net/recordings/3f2a9c11-0000-4aaa-8bbb-1c2d3e4f5061.m4a';
  const SERVED_NAME = '3f2a9c11-0000-4aaa-8bbb-1c2d3e4f5061.m4a';

  beforeEach(() => {
    vi.useFakeTimers();
    MockBridge.isAndroid = true;
  MockBridge.nativeReadRecording.mockReset().mockReturnValue(null);
  MockBridge.nativeDeleteRecording.mockReset().mockReturnValue(true);
  MockBridge.nativeListRecordings.mockReset().mockReturnValue('[]');
    window.JournalMediaStore = {
      put: vi.fn(() => Promise.resolve('media-1')),
      delete: vi.fn(() => Promise.resolve()),
      markLinked: vi.fn(() => Promise.resolve()),
    };
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    globalThis.fetch = realFetch;
    delete window.JournalMediaStore;
  });

  it('records the served name and releases the file ONLY after the commit resolves', async () => {
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.resolve({
      ok: true, blob: () => Promise.resolve(new Blob(['audio'], { type: 'audio/mp4' })),
    })));
  // A put we settle by hand, so "after the commit" is a measurement and not a
  // reading of the source. With an already-resolved put both orders pass.
    let settlePut;
    window.JournalMediaStore.put = vi.fn(() => new Promise((res) => { settlePut = () => res('media-1'); }));

    renderRecording(() => {});
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED);
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(window.JournalMediaStore.put).toHaveBeenCalledTimes(1);
  // The name travels with the record: 2b diffs the files on disk against the
  // sourceNames already in the store, and cannot do that if nothing stored it.
    expect(window.JournalMediaStore.put).toHaveBeenCalledWith(
      expect.objectContaining({ sourceName: SERVED_NAME, unlinked: true }),
    );
  // Native still holds the file: the commit has not landed.
  expect(MockBridge.nativeDeleteRecording).not.toHaveBeenCalled();

    await act(async () => { settlePut(); await vi.advanceTimersByTimeAsync(100); });
  expect(MockBridge.nativeDeleteRecording).toHaveBeenCalledWith(SERVED_NAME);
  });

  it('after Try again fails too, it reads the file by name and commits those bytes', async () => {
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.reject(new Error('server gone'))));
  // Two audible bytes, so the commit can be checked for THESE bytes rather
  // than for any blob at all.
  MockBridge.nativeReadRecording.mockReturnValue(btoa('\x01\x02'));

    renderRecording(() => {});
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED);
      await vi.advanceTimersByTimeAsync(10000);
    });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();   // nothing saved yet

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await vi.advanceTimersByTimeAsync(10000);
    });

  expect(MockBridge.nativeReadRecording).toHaveBeenCalledWith(SERVED_NAME);
    expect(window.JournalMediaStore.put).toHaveBeenCalledTimes(1);
    const rec = window.JournalMediaStore.put.mock.calls[0][0];
    expect(rec.blob.size).toBe(2);                                  // the recovered bytes
    expect(rec.sourceName).toBe(SERVED_NAME);
  // Recovered, therefore not lost: the error stage is gone.
    expect(screen.queryByText(/couldn’t read the voice note/i)).toBeNull();
  });

  /* journal-3 2b — THE ZERO-BYTE CASE, ported from the parked RED fbf5e325 with
     one deliberate change to its mechanism, quoted in the commit.

   The parked version made `nativeReadRecording` return the empty STRING,
     because that is what a zero-byte served file returns TODAY. The native half
     of this batch returns NULL for it instead — and null is also what JS gets for
     gone, refused and over-ceiling, so after that change the read cannot carry
     "empty" at all. The LISTING is the channel that can: a zero-byte file is
     listed with `"size": 0`, which is a POSITIVE fact, while a swept one is
     simply absent.

     Every assertion of the parked test is kept: /empty/i present, the
     could-not-read sentence absent, and JournalMediaStore.put never called,
     because nothing empty may be committed as a memo whatever the sheet says.
     The wording is asserted by MEANING and not by string — pinning the exact
     sentence would make the test a second definition of the copy. */
  const listing = (rows) => JSON.stringify(rows);
  const drive = async () => {
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.reject(new Error('server gone'))));
    renderRecording(() => {});
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED);
      await vi.advanceTimersByTimeAsync(10000);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await vi.advanceTimersByTimeAsync(10000);
    });
  };

  it('an empty served file is reported as EMPTY, not as a read that failed', async () => {
  MockBridge.nativeReadRecording.mockReturnValue(null);            // native's answer for empty
  MockBridge.nativeListRecordings.mockReturnValue(
      listing([{ name: SERVED_NAME, size: 0, mtime: 1788000000000 }]));
    await drive();

  expect(MockBridge.nativeReadRecording).toHaveBeenCalledWith(SERVED_NAME);
  // Nothing empty is ever committed as a memo.
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
  // And the reason given is the true one.
    expect(screen.queryByText(/couldn’t read the voice note/i)).toBeNull();
    expect(screen.getByText(/nothing was recorded/i)).toBeTruthy();
  });

  /* THREE CONTROLS, because "says empty" is satisfied by a sheet that says empty
     for EVERY null read, and that would be a worse lie than the one being fixed:
     a reader whose file was swept, or whose device could not be read at all,
     would be told their recording held nothing. Each control is a different way
     the listing can fail to be positive evidence. */

  it('CONTROL: a null read with the file ABSENT from the listing keeps the loud failure', async () => {
  MockBridge.nativeReadRecording.mockReturnValue(null);
  MockBridge.nativeListRecordings.mockReturnValue(listing([]));    // looked, nothing there
    await drive();
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy();
  });

  it('CONTROL: error:list_failed is NOT an empty file — could-not-enumerate is not nothing-to-recover', async () => {
  MockBridge.nativeReadRecording.mockReturnValue(null);
  MockBridge.nativeListRecordings.mockReturnValue('error:list_failed');
    await drive();
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy();
  });

  it('CONTROL: a listed file WITH bytes that still reads null is a failure, not an empty memo', async () => {
  MockBridge.nativeReadRecording.mockReturnValue(null);
  MockBridge.nativeListRecordings.mockReturnValue(
      listing([{ name: SERVED_NAME, size: 91234, mtime: 1788000000000 }]));
    await drive();
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy();
  });

  /* FOUR MORE CONTROLS, each added because a bite on the line it covers left the
     suite green. Every one is another way the listing can look like evidence of
     emptiness without being it, and the whole point of the guard is that only a
     positive `"size": 0` row for THIS name counts. */

  it('CONTROL: a listing that parses to a NON-ARRAY is not evidence of anything', async () => {
    /* `JSON.parse('null')` returns null instead of throwing, so a try/catch alone
       lets it through — the same family as atob(null) returning three bytes. */
  MockBridge.nativeReadRecording.mockReturnValue(null);
  MockBridge.nativeListRecordings.mockReturnValue('null');
    await drive();
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy();
  });

  it('CONTROL: a row whose size is not the NUMBER 0 is not an empty file', async () => {
  // A missing size, and the string "0", are both absent information rather than
  // a measurement of nothing. `=== 0` is what keeps them out.
  MockBridge.nativeReadRecording.mockReturnValue(null);
  MockBridge.nativeListRecordings.mockReturnValue(
      listing([{ name: SERVED_NAME, mtime: 1788000000000 }]));
    await drive();
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy();

    cleanup();
  MockBridge.nativeListRecordings.mockReturnValue(
      listing([{ name: SERVED_NAME, size: '0', mtime: 1788000000000 }]));
    await drive();
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy();
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
  });

  it('CONTROL: SOMEONE ELSE\'S empty memo is not this reader\'s', async () => {
    /* The sharpest of the four. Without the name match the first row decides, so
       an unrelated zero-byte file left by another session would make THIS reader's
       missing recording report as empty — a wrong cause attached to a real loss,
       which is the exact defect this branch exists to fix, inverted. */
  MockBridge.nativeReadRecording.mockReturnValue(null);
  MockBridge.nativeListRecordings.mockReturnValue(listing([
      { name: 'aaaaaaaa-1111-4aaa-8bbb-000000000000.m4a', size: 0, mtime: 1788000000000 },
      { name: 'bbbbbbbb-2222-4aaa-8bbb-000000000000.m4a', size: 5120, mtime: 1788000000000 },
    ]));
    await drive();
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy();
  });

  it('CONTROL: a listing verb that THROWS is not evidence of an empty file', async () => {
  // An APK without the verb at all: `undefined is not a function`. The reader
  // gets the honest failure rather than being told their memo held nothing.
  MockBridge.nativeReadRecording.mockReturnValue(null);
  MockBridge.nativeListRecordings.mockImplementation(() => {
    throw new TypeError('nativeListRecordings is not a function');
    });
    await drive();
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy();
  });

  it('does NOT reach for the expensive read before the reader has taken Try again', async () => {
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.reject(new Error('server gone'))));
  MockBridge.nativeReadRecording.mockReturnValue(btoa('\x01\x02'));

    renderRecording(() => {});
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED);
      await vi.advanceTimersByTimeAsync(10000);
    });

  // The first exhaustion offers the cheap second chance and nothing else. A
  // ~7.9 MB base64 parse is not inflicted on a reader who has not asked for it.
  expect(MockBridge.nativeReadRecording).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('when the read comes back empty the recording is reported lost, not silently dropped', async () => {
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.reject(new Error('server gone'))));
  MockBridge.nativeReadRecording.mockReturnValue(null);   // swept, or refused by native

    renderRecording(() => {});
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED);
      await vi.advanceTimersByTimeAsync(10000);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await vi.advanceTimersByTimeAsync(10000);
    });

  expect(MockBridge.nativeReadRecording).toHaveBeenCalledTimes(1);
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
    expect(screen.getByText(/couldn’t read the voice note/i)).toBeTruthy();
  // And native still holds the file: nothing committed, so nothing released.
  expect(MockBridge.nativeDeleteRecording).not.toHaveBeenCalled();
  });

  /* A url that is not a served-recording url yields no name, and no name means
     no native call at all. The name is the last segment of native's own
     /recordings/ URL; native re-validates it (uuid shape AND canonical parent),
     so this is not a second copy of that rule — it is a check that we are
     parsing the right URL in the first place. */
  it('a non-served url produces no sourceName and no native calls', async () => {
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.resolve({
      ok: true, blob: () => Promise.resolve(new Blob(['audio'], { type: 'audio/mp4' })),
    })));
    renderRecording(() => {});
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, 'blob:mock/served-file');
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(window.JournalMediaStore.put).toHaveBeenCalledTimes(1);
    expect(window.JournalMediaStore.put.mock.calls[0][0].sourceName).toBeUndefined();
  expect(MockBridge.nativeDeleteRecording).not.toHaveBeenCalled();
  });

  /* Sweep v028/v029. Finish moves the sheet to the preview at once, but the take is committed by an
     async put. A discard confirmed inside that window found no committed id and deleted nothing; the
     editor then unmounted the sheet, and the put's .then returned early on `cancelled`. The take the
     reader threw away stayed in the store marked unlinked, came back as an unclaimed recording in the
     Hub, and native never released the served file. The editor's own open/close is modelled here
     (onClose sets showRec false), so the unmount is the real one and not a test shortcut. */
  function EditorHost() {
    const [show, setShow] = React.useState(true);
    return show ? <JournalRecordingSheet onSave={() => {}} onClose={() => setShow(false)} /> : null;
  }

  /** Mount through the editor host, record, tap Finish, and land the take with its put still open. */
  async function finishWithPutInFlight() {
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.resolve({
      ok: true, blob: () => Promise.resolve(new Blob(['audio'], { type: 'audio/mp4' })),
    })));
    let settlePut;
    window.JournalMediaStore.put = vi.fn(() => new Promise((res) => { settlePut = () => res('media-1'); }));
    const utils = render(<EditorHost />);
    act(() => { vi.advanceTimersByTime(10); });
    act(() => { vi.advanceTimersByTime(1300); });
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED);
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(window.JournalMediaStore.put).toHaveBeenCalledTimes(1);
    return { utils, settlePut };
  }

  it('a discard confirmed while the take is still committing deletes it when the commit lands (sweep v028, v029)', async () => {
    const { settlePut } = await finishWithPutInFlight();
  // The preview is already up (Finish moved it there eagerly), so the reader can discard now.
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    fireEvent.click(screen.getByText('Yes, discard'));
    expect(screen.queryByRole('dialog')).toBeNull();   // the editor closed the sheet

    await act(async () => { settlePut(); await vi.advanceTimersByTimeAsync(100); });
  // The bug: nothing was deleted, so the discarded take sat in the Hub as an unclaimed recording.
    expect(window.JournalMediaStore.delete).toHaveBeenCalledWith('media-1');
  // And native lets go of the served file: the reader said they do not want these bytes.
    expect(MockBridge.nativeDeleteRecording).toHaveBeenCalledWith(SERVED_NAME);
  });

  it('CONTROL: the sheet closing WITHOUT a discard keeps the take (the trade documented at finalize)', async () => {
    const { utils, settlePut } = await finishWithPutInFlight();
    utils.unmount();   // gone some other way than the reader's discard
    await act(async () => { settlePut(); await vi.advanceTimersByTimeAsync(100); });
    expect(window.JournalMediaStore.delete).not.toHaveBeenCalled();
  });

  /* One step earlier in the same window: the discard is confirmed while the fetch is still
     bringing the take in. Nothing may be committed for a take the reader threw away, and native
     lets go of the served file instead of holding it until its sweep. */
  it('a discard confirmed while the take is still being fetched commits nothing and releases the file (sweep v028)', async () => {
    let settleFetch;
    globalThis.fetch = /** @type {any} */ (vi.fn(() => new Promise((res) => {
      settleFetch = () => res({ ok: true, blob: () => Promise.resolve(new Blob(['audio'], { type: 'audio/mp4' })) });
    })));
    render(<EditorHost />);
    act(() => { vi.advanceTimersByTime(10); });
    act(() => { vi.advanceTimersByTime(1300); });
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED);
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    fireEvent.click(screen.getByText('Yes, discard'));
    expect(screen.queryByRole('dialog')).toBeNull();

    await act(async () => { settleFetch(); await vi.advanceTimersByTimeAsync(100); });
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
    expect(MockBridge.nativeDeleteRecording).toHaveBeenCalledWith(SERVED_NAME);
  });

  /* CONTROL for what counts as a discard. Close on the retrieving stage asks the reader nothing,
     and they have not heard the take yet: a commit that lands after it keeps the take, unlinked,
     for the Hub banner (the trade documented at finalize). Only "Yes, discard" drops it. */
  it('CONTROL: Close while Try again is still committing the take keeps it', async () => {
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.reject(new Error('blip'))));
    let settlePut;
    window.JournalMediaStore.put = vi.fn(() => new Promise((res) => { settlePut = () => res('media-1'); }));
    render(<EditorHost />);
    act(() => { vi.advanceTimersByTime(10); });
    act(() => { vi.advanceTimersByTime(1300); });
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED);
      await vi.advanceTimersByTimeAsync(10000);
    });
    // Every attempt failed; this time the fetch works, and the commit stays open.
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.resolve({
      ok: true, blob: () => Promise.resolve(new Blob(['audio'], { type: 'audio/mp4' })),
    })));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(window.JournalMediaStore.put).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Getting your recording/)).toBeTruthy();   // still retrieving
    fireEvent.click(screen.getByText('Close'));
    expect(screen.queryByRole('dialog')).toBeNull();

    await act(async () => { settlePut(); await vi.advanceTimersByTimeAsync(100); });
    expect(window.JournalMediaStore.delete).not.toHaveBeenCalled();
    // The journal has it: the phone's file goes, or the next start takes it in again after the reader deleted it.
    expect(MockBridge.nativeDeleteRecording).toHaveBeenCalledTimes(1);
  });

  /* ds5 s28.1: one step earlier than the CONTROL above. Close while Try again is still FETCHING:
     the take arrives after the sheet is gone and must still be committed (unlinked, for the Hub
     banner), not dropped with the served file left to the native sweep. */
  it('Close while Try again is still fetching the take keeps it', async () => {
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.reject(new Error('blip'))));
    window.JournalMediaStore.put = vi.fn(() => Promise.resolve('media-1'));
    render(<EditorHost />);
    act(() => { vi.advanceTimersByTime(10); });
    act(() => { vi.advanceTimersByTime(1300); });
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED);
      await vi.advanceTimersByTimeAsync(10000);
    });
    let settleFetch;
    globalThis.fetch = /** @type {any} */ (vi.fn(() => new Promise((res) => {
      settleFetch = () => res({ ok: true, blob: () => Promise.resolve(new Blob(['audio'], { type: 'audio/mp4' })) });
    })));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(window.JournalMediaStore.put).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Close'));
    expect(screen.queryByRole('dialog')).toBeNull();

    await act(async () => { settleFetch(); await vi.advanceTimersByTimeAsync(100); });
    expect(window.JournalMediaStore.put).toHaveBeenCalledTimes(1);
    expect(window.JournalMediaStore.put.mock.calls[0][0]).toMatchObject({ type: 'audio', unlinked: true, sourceName: SERVED_NAME });
    expect(window.JournalMediaStore.delete).not.toHaveBeenCalled();
  });
});

/* ds2 (2026-10-13): a take lives in memory until it is saved, so an app update waits while
   the sheet is open (sw-register.js reloads once the hold lets go). */
describe('JournalRecordingSheet holds the app-update reload while open (ds2)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('holds from mount to unmount', async () => {
    const { updateHolds } = await import('../../utils/update-hold.js');
    const utils = renderRecording(() => {});
    expect(updateHolds()).toEqual(['recording']);
    utils.unmount();
    expect(updateHolds()).toEqual([]);
  });
});

/* W15 (sweep 2026-10-13). Try again re-fetches a finished take, yet it put the sheet back in the
   'recording' stage: Pause, Finish and Cancel were live over a fetch, and Finish ran stopRecording on
   an idle recorder and jumped to an empty preview. The 5-minute auto-stop read a stale stage and
   showed a 1-second take. An empty file offered Try again, which only fetched the same empty file.
   And the scrubber claimed role=slider with no value and no keyboard. */
describe('JournalRecordingSheet W15: honest stages, copy and scrubber', () => {
  const realFetch = globalThis.fetch;
  const realCreate = URL.createObjectURL;
  beforeEach(() => {
    vi.useFakeTimers();
    window.JournalMediaStore = {
      put: vi.fn(() => Promise.resolve('media-1')),
      delete: vi.fn(() => Promise.resolve()),
      markLinked: vi.fn(() => Promise.resolve()),
    };
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    globalThis.fetch = realFetch;
    URL.createObjectURL = realCreate;
    delete window.JournalMediaStore;
  });

  it('Try again shows the recording being fetched, with no recorder controls over it', async () => {
    MockBridge.isAndroid = true;
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.reject(new Error('server gone'))));
    renderRecording(() => {});
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, 'blob:mock/served-file');
      await vi.advanceTimersByTimeAsync(10000);
    });
    globalThis.fetch = /** @type {any} */ (vi.fn(() => new Promise(() => {})));   // the retry is still in flight
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    expect(screen.queryByRole('button', { name: 'Finish' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
    expect(screen.queryByText('Recording')).toBeNull();
    expect(screen.getByText(/getting your recording/i)).toBeTruthy();
    expect(MockBridge.nativeRecordStop).not.toHaveBeenCalled();
  });

  it('an empty recording offers no Try again (it would fetch the same empty file) and says to record again', async () => {
    MockBridge.isAndroid = true;
    globalThis.fetch = /** @type {any} */ (vi.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob([], { type: 'audio/mp4' })) })));
    renderRecording(() => {});
    await act(async () => {
      window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, 'blob:mock/served-file');
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByText(/nothing was recorded/i)).toBeTruthy();
    expect(screen.getByText(/record again/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('the 5-minute auto-stop shows the whole take, not one second', () => {
    renderRecording(() => {});
    act(() => { vi.advanceTimersByTime(300 * 1000); });
    expect(MockBridge.nativeRecordStop).toHaveBeenCalled();
    expect(screen.getByText('/ 5:00')).toBeTruthy();
  });

  it('the scrubber is a real slider: it reports its value and moves with the arrow keys', async () => {
    URL.createObjectURL = /** @type {any} */ (vi.fn(() => 'blob:mock/preview'));
    renderRecording(() => {});
    await act(async () => {
      window.__onNativeRecordingComplete(null, 65000, 'audio/webm', new Blob(['take'], { type: 'audio/webm' }));
      await vi.advanceTimersByTimeAsync(10);
    });
    const slider = screen.getByRole('slider', { name: 'Place in the recording' });
    expect(slider.querySelectorAll('.bar.is-played')).toHaveLength(0);   // not begun: the whole wave stands
    expect(slider.getAttribute('tabindex')).toBe('0');
    expect(slider.getAttribute('aria-valuemin')).toBe('0');
    expect(slider.getAttribute('aria-valuemax')).toBe('65');
    expect(slider.getAttribute('aria-valuenow')).toBe('0');
    expect(slider.getAttribute('aria-valuetext')).toBe('0:00 of 1:05');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(slider.getAttribute('aria-valuenow')).toBe('5');
    fireEvent.keyDown(slider, { key: 'End' });
    expect(slider.getAttribute('aria-valuenow')).toBe('65');
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(slider.getAttribute('aria-valuenow')).toBe('0');
  });
});

/* lw-data-13: a take STILL RECORDING when a reload comes. The update reload waits for this sheet (ds2), but a
   reader's lazy ask after a takeover reloads at once (index.html, the 11-20 ruling), and a kill never waited:
   the chunks lived in memory only. The take so far is now one unlinked draft record, rewritten in place, that
   the finished take reuses. */
describe('JournalRecordingSheet keeps a take still recording (lw-data-13)', () => {
  /** A store that keeps what it is given, by id, the way JournalMediaStore.put replaces a record. */
  function keepingStore(opts) {
    const recs = new Map();
    const puts = [];
    let n = 0;
    window.JournalMediaStore = {
      put: vi.fn((rec) => {
        puts.push({ ...rec });
        if (opts && opts.full && opts.full()) return Promise.reject(new DOMException('full', 'QuotaExceededError'));
        const id = rec.id || 'media-' + (++n);
        recs.set(id, { ...rec, id });
        return Promise.resolve(id);
      }),
      delete: vi.fn((id) => { recs.delete(id); return Promise.resolve(); }),
      markLinked: vi.fn(() => Promise.resolve()),
    };
    return { recs, puts };
  }
  /** The recorder's chunks so far: grows by one byte per call. */
  function growingTake() {
    let bytes = 0;
    MockBridge.nativeRecordSnapshot.mockImplementation(() => {
      bytes += 1;
      return { blob: new Blob([new Uint8Array(bytes)], { type: 'audio/webm' }), durMs: bytes * 1000, mime: 'audio/webm' };
    });
    return () => bytes;
  }
  const settle = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms || 0); }); };

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); delete window.JournalMediaStore; });

  it('while recording, the take so far is in the store as ONE unlinked draft for its entry, rewritten in place', async () => {
    const { recs } = keepingStore();
    growingTake();
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />);
    await settle(10);
    await settle(4100);
    await settle(4100);
    expect(recs.size).toBe(1);
    const [rec] = [...recs.values()];
    expect(rec.unlinked).toBe(true);
    expect(rec.draftFor).toBe('entry-7');
    expect(rec.type).toBe('audio');
    expect(rec.blob.size).toBeGreaterThanOrEqual(2);   // the second write, not the first
    expect(rec.duration).toBeGreaterThanOrEqual(2);    // a length to show
  });

  it('a lazy-ask reload gets the take as of that moment, not as of the last timed write', async () => {
    const { recs } = keepingStore();
    const bytes = growingTake();
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />);
    await settle(10);
    let landed = false;
    await act(async () => {
      const p = /** @type {any} */ (globalThis).flushBeforeLazyReload(1500);
      expect(p).not.toBeNull();
      p.then(() => { landed = true; });
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(landed).toBe(true);
    expect([...recs.values()][0].blob.size).toBe(bytes());
  });

  it('pausing writes the take down; leaving the page does too', async () => {
    const { recs } = keepingStore();
    growingTake();
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />);
    await settle(10);
    await act(async () => { window.dispatchEvent(new Event('pagehide')); await vi.advanceTimersByTimeAsync(0); });
    expect(recs.size).toBe(1);                              // left before the first timed write: written down
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await settle(0);
    expect([...recs.values()][0].blob.size).toBe(2);        // the pause wrote the take as it stands
    // Paused, the recorder hands over nothing new: the timer rewrites nothing.
    const still = MockBridge.nativeRecordSnapshot();
    MockBridge.nativeRecordSnapshot.mockImplementation(() => still);
    const putsBefore = window.JournalMediaStore.put.mock.calls.length;
    await settle(9000);
    expect(window.JournalMediaStore.put.mock.calls.length).toBe(putsBefore + 1);   // the 3-byte snapshot once, then nothing
  });

  it('a finished take leaves one record, under the draft id, still naming its entry until Save links it', async () => {
    const { recs } = keepingStore();
    growingTake();
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />);
    await settle(10);
    await settle(4100);
    const draftId = [...recs.keys()][0];
    await act(async () => {
      window.__onNativeRecordingComplete(null, 6000, 'audio/webm', new Blob([new Uint8Array(9)], { type: 'audio/webm' }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(recs.size).toBe(1);
    const rec = recs.get(draftId);
    expect(rec.blob.size).toBe(9);
    expect(rec.unlinked).toBe(true);
    expect(rec.draftFor).toBe('entry-7');                 // markLinked drops it once the entry holding it saves
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('a confirmed discard deletes the audio written so far', async () => {
    const { recs } = keepingStore();
    growingTake();
    const onClose = vi.fn();
    render(<JournalRecordingSheet onSave={() => {}} onClose={onClose} draftFor="entry-7" />);
    await settle(10);
    await settle(4100);
    expect(recs.size).toBe(1);
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByText('Yes, discard'));
    await settle(0);
    expect(onClose).toHaveBeenCalled();
    expect(recs.size).toBe(0);
    await settle(9000);
    expect(recs.size).toBe(0);   // and nothing writes it again
  });

  it('nobody offers the piece of a take back while the sheet has it, nor once it is discarded; let go, its entry looks again', async () => {
    const said = vi.fn();
    window.addEventListener(MEMOS_RECOVERED_EVENT, said);
    const take = async () => { const { recs } = keepingStore(); growingTake(); const page = render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />); await settle(10); await settle(1100); return { page, recs, id: [...recs.keys()][0] }; };
    const finish = async () => { await act(async () => { window.__onNativeRecordingComplete(null, 6000, 'audio/webm', new Blob([new Uint8Array(9)], { type: 'audio/webm' })); await vi.advanceTimersByTimeAsync(0); }); };
    try {
      const running = await take();
      expect(takeInHand(running.id)).toBe(true);
      fireEvent.click(screen.getByText('Cancel'));
      fireEvent.click(screen.getByText('Yes, discard'));
      expect(takeInHand(running.id), 'its delete is on the way').toBe(true);
      await settle(0); running.page.unmount(); await settle(0);
      expect(said, 'discarded: nothing to offer').not.toHaveBeenCalled();

      const crashed = await take();
      crashed.page.unmount(); await settle(0);
      expect(takeInHand(crashed.id)).toBe(false);
      expect(said).toHaveBeenCalledTimes(1);

      const heard = await take();
      await finish();
      expect(takeInHand(heard.id), 'heard, before Save').toBe(true);
      heard.page.unmount(); await settle(0);
      expect(takeInHand(heard.id)).toBe(false);
      expect(said).toHaveBeenCalledTimes(2);
    } finally { window.removeEventListener(MEMOS_RECOVERED_EVENT, said); }
  });

  it('no room, and the sheet goes while the take still runs: it waits for room whole, and no update comes between', async () => {
    let full = false;
    const { recs } = keepingStore({ full: () => full });
    growingTake();
    let held = 0, free = 0;
    const g = /** @type {any} */ (globalThis), wasHold = g.holdUpdateReload, wasUse = g.useUpdateHold;
    g.holdUpdateReload = () => { held++; return () => { if (!--held) free++; }; };
    g.useUpdateHold = function useHold() { React.useEffect(() => g.holdUpdateReload('recording'), []); };
    try {
      const page = render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />);
      await settle(10);
      await settle(1100);                        // the first second is written down
      expect([...recs.values()].map((r) => r.blob.size)).toEqual([1]);
      full = true;
      await settle(4000);                        // the next write finds no room
      page.unmount();
      await settle(6000);
      const id = [...recs.keys()][0];
      expect(takeInHand(id)).toBe(true);
      expect(free, 'an update would drop the take').toBe(0);
      full = false;
      await settle(6000);
      expect([...recs.keys()]).toEqual([id]);
      expect(recs.get(id)).toMatchObject({ draftFor: 'entry-7', unlinked: true });
      expect(recs.get(id).blob.size, 'as it stood when the sheet went').toBe(3);
      expect(takeInHand(id)).toBe(false);
      expect(free).toBe(1);
    } finally { g.holdUpdateReload = wasHold; g.useUpdateHold = wasUse; }
  });

  it('a take discarded while Finish finds no room leaves nothing behind', async () => {
    let full = false;
    const { recs } = keepingStore({ full: () => full });
    growingTake();
    const page = render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />);
    await settle(10);
    await settle(1100);
    expect(recs.size).toBe(1);
    full = true;
    let fail = () => {};
    window.JournalMediaStore.put.mockImplementationOnce(() => new Promise((_ok, no) => { fail = () => no(new Error('full')); }));
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    await act(async () => { window.__onNativeRecordingComplete(null, 6000, 'audio/webm', new Blob([new Uint8Array(9)], { type: 'audio/webm' })); await vi.advanceTimersByTimeAsync(0); });
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    fireEvent.click(screen.getByText('Yes, discard'));
    page.unmount();
    fail();
    await settle(20000);
    expect(recs.size).toBe(0);
  });

  it('Finish finds no room: the recorder says the take is still here', async () => {
    const g = /** @type {any} */ (globalThis), was = g.StorageHealth;
    g.StorageHealth = { checkBeforeWrite: () => ({ ok: true }), onWriteFailure: vi.fn(), getReport: () => ({ writeFailKind: 'full' }) };
    try {
      keepingStore({ full: () => true });
      growingTake();
      render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />);
      await settle(1200);
      fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
      await act(async () => { window.__onNativeRecordingComplete(null, 6000, 'audio/webm', new Blob([new Uint8Array(9)], { type: 'audio/webm' })); await vi.advanceTimersByTimeAsync(0); });
      expect(screen.getByText('Your voice note is still here. Free some space, then try again.')).toBeTruthy();
      expect(g.StorageHealth.onWriteFailure).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'QuotaExceededError' }));
    } finally { if (was) g.StorageHealth = was; else delete g.StorageHealth; }
  });

  it('storage full on the draft write is quiet: the take goes on and Finish still keeps it', async () => {
    let full = true;   // full while it records; space again by Finish
    const { recs } = keepingStore({ full: () => full });
    growingTake();
    render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />);
    await settle(10);
    await settle(8200);
    expect(screen.getByText('Recording')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.querySelector('.jrn-rec-error')).toBeNull();   // nothing said to the reader
    expect(recs.size).toBe(0);                           // every draft write failed
    full = false;
    await act(async () => {
      window.__onNativeRecordingComplete(null, 6000, 'audio/webm', new Blob([new Uint8Array(9)], { type: 'audio/webm' }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(recs.size).toBe(1);
    expect([...recs.values()][0].blob.size).toBe(9);
  });

  it('the sheet going away without a discard (a crash) keeps the take as of that moment', async () => {
    const { recs } = keepingStore();
    const bytes = growingTake();
    const utils = render(<JournalRecordingSheet onSave={() => {}} onClose={() => {}} draftFor="entry-7" />);
    await settle(10);
    utils.unmount();
    await settle(0);
    expect(recs.size).toBe(1);
    expect([...recs.values()][0].blob.size).toBe(bytes());
    // The recorder is let go kept (MED 4): on the web that releases the mic, the draft above already holding the take.
    expect(MockBridge.nativeRecordKeep).toHaveBeenCalled();
    expect(MockBridge.nativeRecordCancel).not.toHaveBeenCalled();
  });
});
