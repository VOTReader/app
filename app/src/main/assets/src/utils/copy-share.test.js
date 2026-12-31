/* copy-share — the outcome words are the contract SelectionToolbar and
   NoteSheet act on (A15). Every path resolves; nothing rejects. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { copyText, copyNow, COPY_WAIT_MS, shareText, watchShareSheet, copyFromSelection, shareCanvasImage } from './copy-share.js';

/** @type {PropertyDescriptor | undefined} */ let origClipboard;
/** @type {PropertyDescriptor | undefined} */ let origShare;
/** @type {any} */ let origExec;

beforeEach(() => {
  origClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  origShare = Object.getOwnPropertyDescriptor(navigator, 'share');
  origExec = /** @type {any} */ (document).execCommand;
});

afterEach(() => {
  if (origClipboard) Object.defineProperty(navigator, 'clipboard', origClipboard);
  else delete /** @type {any} */ (navigator).clipboard;
  if (origShare) Object.defineProperty(navigator, 'share', origShare);
  else delete /** @type {any} */ (navigator).share;
  /** @type {any} */ (document).execCommand = origExec;
});

/** @param {any} value */
function setClipboard(value) {
  Object.defineProperty(navigator, 'clipboard', { value, writable: true, configurable: true });
}
/** @param {any} value */
function setShare(value) {
  Object.defineProperty(navigator, 'share', { value, writable: true, configurable: true });
}
/** @param {string} name */
function rejectWith(name) {
  return () => Promise.reject(Object.assign(new Error(name), { name }));
}

describe('copyText', () => {
  it("resolves 'copied' when the clipboard accepts the text", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard({ writeText });
    await expect(copyText('Grace')).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith('Grace');
  });

  it("a browser that never answers has failed after the wait: \u22ef's Copy, Home's link and an answer's card say so too", async () => {
    vi.useFakeTimers();
    try {
      setClipboard({ writeText: () => new Promise(() => {}) });
      const said = vi.fn();
      copyText('x').then(said);
      await vi.advanceTimersByTimeAsync(COPY_WAIT_MS - 1);
      expect(said).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(said).toHaveBeenCalledWith('failed');
    } finally { vi.useRealTimers(); }
  });

  it("resolves 'failed' (never rejects) when the browser refuses", async () => {
    setClipboard({ writeText: rejectWith('NotAllowedError') });
    await expect(copyText('Grace')).resolves.toBe('failed');
  });

  it("resolves 'failed' when there is no Clipboard API (insecure page, old WebView)", async () => {
    setClipboard(undefined);
    await expect(copyText('Grace')).resolves.toBe('failed');
  });

  it("resolves 'failed' when writeText throws synchronously", async () => {
    setClipboard({ writeText: () => { throw new TypeError('Illegal invocation'); } });
    await expect(copyText('Grace')).resolves.toBe('failed');
  });
});

describe('shareText', () => {
  it("resolves 'shared' when the native share sheet completes", async () => {
    const share = vi.fn(() => Promise.resolve());
    setShare(share);
    await expect(shareText('Peace')).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: 'Peace' });
  });

  it('says when the sheet is up over the page, and when it is gone, however it went', async () => {
    /** @type {boolean[]} */ const said = [];
    const stop = watchShareSheet((up) => said.push(up));
    /** @type {any} */ let done;
    setShare(() => new Promise((yes) => { done = yes; }));
    const shared = shareText('Peace');
    expect(said).toEqual([true]);
    done();
    await shared;
    expect(said).toEqual([true, false]);
    setShare(rejectWith('AbortError'));
    await shareText('Peace');
    expect(said).toEqual([true, false, true, false]);
    stop();
    await shareText('Peace');
    expect(said).toHaveLength(4);
  });

  it("resolves 'cancelled' on AbortError and copies nothing", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard({ writeText });
    setShare(rejectWith('AbortError'));
    await expect(shareText('Peace')).resolves.toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies instead when the share fails for another reason: 'copied-instead'", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard({ writeText });
    setShare(rejectWith('NotAllowedError'));
    await expect(shareText('Peace')).resolves.toBe('copied-instead');
    expect(writeText).toHaveBeenCalledWith('Peace');
  });

  it("resolves 'failed' when the share fails and the copy is refused too", async () => {
    setClipboard({ writeText: rejectWith('NotAllowedError') });
    setShare(rejectWith('DataError'));
    await expect(shareText('Peace')).resolves.toBe('failed');
  });

  it("copies when there is no share sheet at all: 'copied-instead'", async () => {
    setShare(undefined);
    setClipboard({ writeText: () => Promise.resolve() });
    await expect(shareText('Peace')).resolves.toBe('copied-instead');
  });

  it('treats a share() that throws synchronously like a failed share', async () => {
    setShare(() => { throw new TypeError('share is not allowed'); });
    setClipboard({ writeText: () => Promise.resolve() });
    await expect(shareText('Peace')).resolves.toBe('copied-instead');
  });
});

describe("shareText in the Android app: the phone's own share sheet (sh1)", () => {
  /** @type {any} */ let bridge;
  /** @type {any} */ const G = globalThis;
  /** @type {any} */ let prev;

  beforeEach(() => {
    prev = G.PlatformBridge;
    bridge = { isAndroid: true, shareText: vi.fn(() => true) };
    G.PlatformBridge = bridge;
    setShare(undefined);   // the WebView has no navigator.share
  });
  afterEach(() => {
    if (prev === undefined) delete G.PlatformBridge; else G.PlatformBridge = prev;
  });

  it("hands the text to the share sheet: 'shared', and nothing is copied", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard({ writeText });
    await expect(shareText('Peace')).resolves.toBe('shared');
    expect(bridge.shareText).toHaveBeenCalledWith('Peace');
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies instead when the phone refuses the text (empty, or too long for one share)", async () => {
    bridge.shareText = vi.fn(() => false);
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard({ writeText });
    await expect(shareText('Peace')).resolves.toBe('copied-instead');
    expect(writeText).toHaveBeenCalledWith('Peace');
  });

  it('a bridge that throws falls through to the web paths', async () => {
    bridge.shareText = vi.fn(() => { throw new Error('bridge gone'); });
    const share = vi.fn(() => Promise.resolve());
    setShare(share);
    await expect(shareText('Peace')).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: 'Peace' });
  });

  it('on the web the bridge is never asked', async () => {
    bridge.isAndroid = false;
    const share = vi.fn(() => Promise.resolve());
    setShare(share);
    await expect(shareText('Peace')).resolves.toBe('shared');
    expect(bridge.shareText).not.toHaveBeenCalled();
    expect(share).toHaveBeenCalledWith({ text: 'Peace' });
  });
});

describe('copyFromSelection (the Try again path)', () => {
  it("copies the selected field with execCommand inside the tap: 'copied', no async call", async () => {
    const field = document.createElement('textarea');
    field.value = 'Hope';
    document.body.appendChild(field);
    const select = vi.spyOn(field, 'select');
    /** @type {any} */ (document).execCommand = vi.fn(() => true);
    const writeText = vi.fn(() => Promise.resolve());
    setClipboard({ writeText });
    await expect(copyFromSelection(field, 'Hope')).resolves.toBe('copied');
    expect(select).toHaveBeenCalled();
    expect(/** @type {any} */ (document).execCommand).toHaveBeenCalledWith('copy');
    expect(writeText).not.toHaveBeenCalled();
    field.remove();
  });

  it('falls back to the async API when execCommand is refused', async () => {
    /** @type {any} */ (document).execCommand = vi.fn(() => false);
    setClipboard({ writeText: () => Promise.resolve() });
    await expect(copyFromSelection(null, 'Hope')).resolves.toBe('copied');
  });

  it('falls back to the async API when execCommand throws, and reports a refusal', async () => {
    /** @type {any} */ (document).execCommand = vi.fn(() => { throw new Error('nope'); });
    setClipboard({ writeText: rejectWith('NotAllowedError') });
    await expect(copyFromSelection(null, 'Hope')).resolves.toBe('failed');
  });
});

/* A reader's report, 2026-11-20: "I hit copy and nothing happens. Then the highlighted area is deselected."
   The Copy button waited on the async Clipboard API alone; a browser that never answers it showed nothing. */
describe('copyNow (the Copy button, inside the tap)', () => {
  /** execCommand('copy') as a browser runs it: a `copy` event with a clipboardData, true when a listener took it.
      @param {Record<string, string>} data */
  function realExec(data) {
    return vi.fn(() => {
      const ev = new Event('copy', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'clipboardData', { value: { setData: (/** @type {string} */ t, /** @type {string} */ v) => { data[t] = v; } } });
      document.body.dispatchEvent(ev);
      return ev.defaultPrevented;
    });
  }

  it("puts the text on the copy event the tap raises: 'copied', and the async API is never asked", async () => {
    /** @type {Record<string, string>} */ const data = {};
    /** @type {any} */ (document).execCommand = realExec(data);
    const writeText = vi.fn(() => new Promise(() => {}));   // would never answer
    setClipboard({ writeText });
    await expect(copyNow('Grace')).resolves.toBe('copied');
    expect(data['text/plain']).toBe('Grace');
    expect(writeText).not.toHaveBeenCalled();
  });

  it("its words win over the page's own copy listener, which is not reached", async () => {
    /** @type {Record<string, string>} */ const data = {};
    /** @type {any} */ (document).execCommand = realExec(data);
    const pages = vi.fn((/** @type {any} */ e) => { e.clipboardData.setData('text/plain', 'the page\'s words'); e.preventDefault(); });
    document.addEventListener('copy', pages);
    try {
      await expect(copyNow('Grace')).resolves.toBe('copied');
      expect(data['text/plain']).toBe('Grace');
      expect(pages).not.toHaveBeenCalled();
    } finally { document.removeEventListener('copy', pages); }
  });

  it('leaves no listener behind: a later copy of the page is the page\'s own', async () => {
    /** @type {Record<string, string>} */ const data = {};
    /** @type {any} */ (document).execCommand = realExec(data);
    await copyNow('Grace');
    /** @type {Record<string, string>} */ const later = {};
    realExec(later)();
    expect(later['text/plain']).toBeUndefined();
  });

  it('a browser that says yes but raised no copy event is not believed: the async API decides', async () => {
    /** @type {any} */ (document).execCommand = vi.fn(() => true);
    setClipboard({ writeText: rejectWith('NotAllowedError') });
    await expect(copyNow('Grace')).resolves.toBe('failed');
  });

  it('execCommand refused or throwing falls back to the async API', async () => {
    /** @type {any} */ (document).execCommand = vi.fn(() => false);
    setClipboard({ writeText: () => Promise.resolve() });
    await expect(copyNow('Grace')).resolves.toBe('copied');
    /** @type {any} */ (document).execCommand = vi.fn(() => { throw new Error('nope'); });
    await expect(copyNow('Grace')).resolves.toBe('copied');
  });

  it("an async clipboard that never answers is 'failed' after the wait, not silence", async () => {
    vi.useFakeTimers();
    try {
      /** @type {any} */ (document).execCommand = vi.fn(() => false);
      setClipboard({ writeText: () => new Promise(() => {}) });
      const seen = vi.fn();
      copyNow('Grace').then(seen);
      await vi.advanceTimersByTimeAsync(COPY_WAIT_MS - 1);
      expect(seen).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2);
      expect(seen).toHaveBeenCalledWith('failed');
    } finally { vi.useRealTimers(); }
  });
});

describe('shareCanvasImage (the Answers share card, AOGCG O6)', () => {
  /** @type {any} */ let origCanShare;
  beforeEach(() => { origCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare'); });
  afterEach(() => {
    if (origCanShare) Object.defineProperty(navigator, 'canShare', origCanShare);
    else delete /** @type {any} */ (navigator).canShare;
    delete /** @type {any} */ (window).PlatformBridge;
    delete /** @type {any} */ (window).__onExportComplete;
  });
  const blob = new Blob(['png'], { type: 'image/png' });
  const canvas = () => /** @type {any} */ ({
    toDataURL: vi.fn(() => 'data:image/png;base64,QUJD'),
    toBlob: vi.fn((/** @type {any} */ cb) => cb(blob)),
  });
  /** @param {boolean} ok */
  const setCanShare = (ok) => Object.defineProperty(navigator, 'canShare', { value: vi.fn(() => ok), writable: true, configurable: true });

  it('the Android app takes the PNG as base64 through the bridge, and nothing else is tried', async () => {
    const shareImage = vi.fn(() => true);
    /** @type {any} */ (window).PlatformBridge = { isAndroid: true, shareImage, saveToFile: vi.fn() };
    const c = canvas();
    expect(await shareCanvasImage(c, 'answer-card.png')).toBe('shared');
    expect(shareImage).toHaveBeenCalledWith('QUJD');
    expect(c.toBlob).not.toHaveBeenCalled();
    shareImage.mockReturnValue(false);
    expect(await shareCanvasImage(c, 'answer-card.png')).toBe('failed');
  });

  it('a browser that can share files gets the PNG as a file; closing the sheet is quiet', async () => {
    const share = vi.fn(() => Promise.resolve());
    setShare(share);
    setCanShare(true);
    expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('shared');
    const arg = /** @type {any} */ (share.mock.calls[0])[0];
    expect(arg.files[0].name).toBe('answer-card.png');
    expect(arg.files[0].type).toBe('image/png');
    setShare(rejectWith('AbortError'));
    expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('cancelled');
  });

  it('with no file share, or a share that fails, the PNG is saved through the app\'s one download path', async () => {
    const saveToFile = vi.fn(() => /** @type {any} */ (window).__onExportComplete('ok'));
    /** @type {any} */ (window).PlatformBridge = { isAndroid: false, saveToFile };
    setCanShare(false);
    expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('saved');
    expect(saveToFile).toHaveBeenCalledWith('answer-card.png', blob);
    setCanShare(true);
    setShare(rejectWith('NotAllowedError'));
    expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('saved');
    saveToFile.mockImplementation(() => /** @type {any} */ (window).__onExportComplete('error:quota'));
    setCanShare(false);
    expect(await shareCanvasImage(canvas(), 'answer-card.png')).toBe('failed');
  });

  it('a PNG made ahead (when the card was painted) is shared inside the tap, with no wait on toBlob', async () => {
    const share = vi.fn(() => Promise.resolve());
    setShare(share);
    setCanShare(true);
    const c = canvas();
    const out = shareCanvasImage(c, 'answer-card.png', blob);
    expect(share).toHaveBeenCalledTimes(1); // synchronously, before any await
    expect(c.toBlob).not.toHaveBeenCalled();
    expect(await out).toBe('shared');
  });

  it('a canvas that cannot give its PNG fails, never throws', async () => {
    const c = canvas();
    c.toBlob = vi.fn(() => { throw new Error('tainted'); });
    expect(await shareCanvasImage(c, 'answer-card.png')).toBe('failed');
  });
});
/* lw-data-3: a journal entry's Share row shows only where a share sheet exists (the app's or the browser's). */
describe('canShareText', () => {
  afterEach(() => { delete /** @type {any} */ (globalThis).PlatformBridge; });
  it('false on a page with neither the Web Share API nor the app bridge', async () => {
    const { canShareText } = await import('./copy-share.js');
    delete /** @type {any} */ (navigator).share;
    expect(canShareText()).toBe(false);
  });
  it('true with the Web Share API', async () => {
    const { canShareText } = await import('./copy-share.js');
    setShare(() => Promise.resolve());
    expect(canShareText()).toBe(true);
  });
  it("true in the Android app, whose WebView has no navigator.share (sh1's bridge)", async () => {
    const { canShareText } = await import('./copy-share.js');
    delete /** @type {any} */ (navigator).share;
    /** @type {any} */ (globalThis).PlatformBridge = { isAndroid: true, shareText: () => true };
    expect(canShareText()).toBe(true);
    /** @type {any} */ (globalThis).PlatformBridge = { isAndroid: false, shareText: () => true };
    expect(canShareText()).toBe(false);
  });
});
