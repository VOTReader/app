// @ts-nocheck -- a recorder and a media store that stand in for the phone's
/* A voice note: written down while he speaks, kept however the sheet goes, and gone only when he throws it away himself. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { JournalRecordingSheet } from './JournalRecordingSheet.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { takeInHand } from '../../utils/memo-draft.js';
import { updateHolds } from '../../utils/update-hold.js';
import { tap, controls, back } from '../test-utils.js';

const FINISH = /^(finish|stop|done)$/i, PAUSE = /^pause/i, GO_ON = /^(resume|continue)/i, SAVE = /^save/i, AGAIN = /^try again/i;
const LEAVE = /^(cancel|discard|close)$/i, YES = /^yes/i, NO = /^(no|cancel|keep)/i;
const FILE = '3f2a9c11-0000-4aaa-8bbb-1c2d3e4f5061.m4a', SERVED = 'https://appassets.androidplatform.net/recordings/' + FILE;
const fetches = globalThis.fetch;
const sound = (bytes, type = 'audio/webm') => new Blob([new Uint8Array(bytes)], { type });
const ms = (n) => act(async () => { await vi.advanceTimersByTimeAsync(n); });
/** A promise the test lands when it wants to. */
const later = () => { let land; return { it: new Promise((ok) => { land = ok; }), land: (v) => land(v) }; };

let phone, kept, room, said, closed, page;
/** What is stored, without the sound itself: how many bytes of it. */
const notes = () => [...kept.values()].map(({ blob, ...r }) => ({ ...r, bytes: blob.size }));

beforeEach(() => {
  vi.restoreAllMocks(); vi.useFakeTimers(); modalRegistry._reset();
  kept = new Map(); room = true; said = 0; closed = vi.fn();
  phone = {
    isAndroid: false, startAudioSession() {}, endAudioSession() {},
    requestMicPermission: () => { setTimeout(() => window.__onMicPermissionResult?.(true), 0); },
    nativeRecordStart: () => 'ok', nativeRecordStop: vi.fn(), nativeRecordCancel: vi.fn(), nativeRecordKeep: vi.fn(() => ''), nativeRecordPause: () => 'ok', nativeRecordResume: () => 'ok',
    nativeRecordAmplitude: () => 8000, nativeRecordSnapshot: () => { said += 1; return { blob: sound(said), durMs: said * 1000, mime: 'audio/webm' }; },
    nativeListRecordings: () => '[]', nativeReadRecording: vi.fn(() => null), nativeDeleteRecording: vi.fn(() => true),
  };
  let n = 0;
  Object.assign(globalThis, {
    ConfirmStrip, PlatformBridge: phone, recoverNativeMemos: async () => {},
    JournalMediaStore: {
      put: vi.fn(async (rec) => {
        if (!room) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
        const id = rec.id || 'note-' + (++n); kept.set(id, { ...rec, id }); return id;
      }),
      delete: vi.fn(async (id) => { kept.delete(id); }), markLinked: vi.fn(async () => {}),
    },
  });
});
afterEach(async () => {
  room = true; cleanup(); await ms(20000); vi.useRealTimers(); globalThis.fetch = fetches;
  for (const k of ['ConfirmStrip', 'PlatformBridge', 'recoverNativeMemos', 'JournalMediaStore']) delete globalThis[k];
});

/** He opens the recorder in an entry and speaks. */
async function speak(time = 1300, props = {}) {
  function Entry() { const [open, setOpen] = React.useState(true); return open ? <JournalRecordingSheet onSave={() => {}} draftFor="entry-7" {...props} onClose={() => { closed(); setOpen(false); }} /> : null; }
  page = render(<Entry />);
  await ms(10); await ms(time);
}
/** The recorder hands the finished note over: on the web as it is, on Android by the address of its file. */
const done = (length = 4000, blob = sound(9)) => act(async () => { window.__onNativeRecordingComplete(null, length, blob.type, blob); await vi.advanceTimersByTimeAsync(0); });
const doneOnPhone = (wait = 10000) => act(async () => { window.__onNativeRecordingComplete(null, 4000, 'audio/mp4', undefined, SERVED); await vi.advanceTimersByTimeAsync(wait); });

describe('while he speaks', () => {
  it('what he has said is one record of that entry, written again as it grows', async () => {
    await speak(8200);
    expect(notes()).toEqual([expect.objectContaining({ type: 'audio', unlinked: true, draftFor: 'entry-7', bytes: said })]);
    expect(said).toBeGreaterThan(1);
  });

  it.each([
    ['he pauses', () => tap(PAUSE)],
    ['the app goes to the background', () => window.dispatchEvent(new Event('pagehide'))],
    ['the page is loaded anew', () => globalThis.flushBeforeLazyReload(1500)],
    ['the entry goes away under it', () => page.unmount()],
  ])('it is written down to the last word when %s', async (_when, leave) => {
    await speak(4100);
    const before = said;
    await act(async () => { leave(); await vi.advanceTimersByTimeAsync(0); });
    expect(said).toBeGreaterThan(before);
    expect(notes()).toEqual([expect.objectContaining({ unlinked: true, bytes: said })]);
    expect(phone.nativeRecordCancel).not.toHaveBeenCalled();
  });

  it('the recorder gives nothing at the end: what was written down stays, also when he closes', async () => {
    await speak(4100);
    tap(FINISH); await done(4000, sound(0));
    tap(LEAVE); await ms(0);
    expect(closed).toHaveBeenCalled();
    expect(notes()).toEqual([expect.objectContaining({ unlinked: true, bytes: said })]);
  });

  it('no update of the app comes in between, and no piece of it is offered back, until the sheet is gone', async () => {
    await speak(4100);
    const [{ id }] = notes();
    expect([updateHolds().length, takeInHand(id)]).toEqual([1, true]);
    page.unmount(); await ms(0);
    expect([updateHolds().length, takeInHand(id)]).toEqual([0, false]);
  });

  it('a pause is not part of its length, and after five minutes it ends by itself, whole', async () => {
    await speak(2000);
    tap(PAUSE); await ms(3000); tap(GO_ON); await ms(2000); tap(FINISH); await done(4010);
    expect(notes()[0].duration).toBe(4);
    cleanup(); kept.clear();
    await speak(300000);
    expect(phone.nativeRecordStop).toHaveBeenCalledTimes(2);
    await done(300000);
    expect(notes()[0].duration).toBe(300);
  });
});

describe('when he is done', () => {
  it('the whole note is stored before he presses anything; Save gives it to the entry, and not twice', async () => {
    const onSave = vi.fn();
    await speak(4100, { onSave });
    tap(FINISH); await done();
    expect(notes()).toEqual([expect.objectContaining({ unlinked: true, draftFor: 'entry-7', bytes: 9 })]);
    await act(async () => { tap(SAVE); });
    expect(onSave.mock.calls).toEqual([[expect.objectContaining({ mediaId: notes()[0].id, duration: notes()[0].duration })]]);
    expect(kept.size).toBe(1);
    expect(JournalMediaStore.markLinked).not.toHaveBeenCalled();   // the entry itself says so, once it is on the disk
  });

  it.each([
    ['Cancel while he speaks', async () => {}, () => tap(LEAVE)],
    ['Back while he speaks', async () => {}, back],
    ['Discard once he is done', async () => { tap(FINISH); await done(); }, () => tap(LEAVE)],
    ['Back once he is done', async () => { tap(FINISH); await done(); }, back],
    ['Close with no room for it', async () => { room = false; tap(FINISH); await done(); }, () => tap(LEAVE)],
  ])('%s asks first: no keeps it, yes leaves nothing of it', async (_how, before, leave) => {
    await speak(4100);
    await before();
    leave();
    tap(NO);
    expect(closed).not.toHaveBeenCalled();
    expect(kept.size).toBe(1);
    leave();
    tap(YES);
    await ms(20000);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(notes()).toEqual([]);
  });

  it('with nothing said yet it just closes', () => {
    render(<JournalRecordingSheet onSave={() => {}} onClose={closed} />);
    back();
    expect(closed).toHaveBeenCalled();
  });

  it.each([['thrown away', () => { tap(LEAVE); tap(YES); }, 0], ['left, not thrown away', () => page.unmount(), 1]])('%s while it is still being stored', async (_how, leave, left) => {
    await speak();
    const write = later(), { put } = JournalMediaStore;
    JournalMediaStore.put = async (rec) => { await write.it; return put(rec); };
    tap(FINISH); await done();
    leave();
    write.land(); await ms(100);
    expect(notes().map((r) => r.bytes)).toEqual(left ? [9] : []);
  });
});

describe('with no room on the phone', () => {
  it('he makes room and tries again: the note he made is stored', async () => {
    room = false;
    await speak(4100); tap(FINISH); await done();
    expect(kept.size).toBe(0);
    room = true;
    await act(async () => { tap(AGAIN); });
    expect(notes()).toEqual([expect.objectContaining({ bytes: 9 })]);
  });

  it.each([['done', async () => { tap(FINISH); await done(); }, 9], ['still speaking', async () => {}, 3]])('he leaves the page, %s: it waits for room, whole, and no update comes between', async (_when, before, bytes) => {
    await speak(1100);
    const [{ id }] = notes();
    room = false;
    await ms(4000);
    await before();
    page.unmount(); await ms(6000);
    expect([updateHolds().length, takeInHand(id)]).toEqual([1, true]);
    room = true; await ms(6000);
    expect(notes()).toEqual([expect.objectContaining({ id, draftFor: 'entry-7', unlinked: true, bytes })]);
    expect([updateHolds().length, takeInHand(id)]).toEqual([0, false]);
  });
});

describe('on Android, where the note is a file of the phone', () => {
  const answer = (bytes = 5) => Promise.resolve({ ok: true, blob: async () => sound(bytes, 'audio/mp4') }), gone = () => Promise.reject(new Error('gone'));
  beforeEach(() => { phone.isAndroid = true; vi.spyOn(console, 'warn').mockImplementation(() => {}); });

  it('a failed read is tried again, and the phone lets the file go only once the journal has it', async () => {
    const write = later(), { put } = JournalMediaStore;
    await speak();
    JournalMediaStore.put = async (rec) => { await write.it; return put(rec); };
    globalThis.fetch = vi.fn(gone).mockImplementationOnce(gone).mockImplementationOnce(() => answer());
    tap(FINISH); await doneOnPhone();
    expect(phone.nativeDeleteRecording).not.toHaveBeenCalled();
    write.land(); await ms(100);
    expect(notes()).toEqual([expect.objectContaining({ sourceName: FILE, bytes: 5 })]);
    expect(phone.nativeDeleteRecording).toHaveBeenCalledWith(FILE);
  });

  it('when its address never answers, Try again reads the file itself', async () => {
    phone.nativeRecordSnapshot = () => null;
    await speak();
    globalThis.fetch = vi.fn(gone);
    phone.nativeReadRecording.mockReturnValue(btoa('\x01\x02'));
    tap(FINISH); await doneOnPhone();
    expect([kept.size, phone.nativeDeleteRecording.mock.calls.length]).toEqual([0, 0]);
    await act(async () => { tap(AGAIN); await vi.advanceTimersByTimeAsync(10000); });
    expect(notes()).toEqual([expect.objectContaining({ sourceName: FILE, bytes: 2 })]);
  });

  it('a file with nothing in it is no note, and nothing to try again', async () => {
    phone.nativeRecordSnapshot = () => null;
    await speak();
    globalThis.fetch = vi.fn(() => answer(0));
    tap(FINISH); await doneOnPhone();
    expect([kept.size, controls(AGAIN).length]).toEqual([0, 0]);
  });

  it.each([['thrown away', () => { tap(LEAVE); tap(YES); }, 0], ['closed', () => page.unmount(), 1]])('%s while it is still being read', async (_how, leave, left) => {
    phone.nativeRecordSnapshot = () => null;
    await speak();
    const read = later();
    globalThis.fetch = vi.fn(() => read.it);
    tap(FINISH); await doneOnPhone(100);
    leave();
    read.land(await answer()); await ms(100);
    expect(kept.size).toBe(left);
    expect(phone.nativeDeleteRecording).toHaveBeenCalledWith(FILE);
  });
});
