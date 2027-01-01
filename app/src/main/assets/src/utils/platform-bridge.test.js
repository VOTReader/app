/* PlatformBridge — interface contract tests (W1.1).
   ─────────────────────────────────────────────────────────────
   Tests both Android (window.AndroidBridge present) and Web
   (window.AndroidBridge absent) impls of the W1.1 module.

   Strategy: vi.resetModules() + dynamic import lets us re-run the
   module's isAndroid detection under different window states.

   Android impl: pure-passthrough — every method delegates 1:1 to
   window.AndroidBridge.*; the mock fn assertions prove it.
   Web impl: skeleton — three categories (no-op / safe default /
   notYetImplemented warning) per the W1.1 contract.
   ─────────────────────────────────────────────────────────────── */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

/**
 * Build a complete mock AndroidBridge whose methods are all vitest spies
 * returning sensible defaults that match the native return contracts.
 * @returns {Record<string, any>}
 */
function mockAndroidBridge() {
  return {
    setLightStatusBar: vi.fn(),
    setKeepScreenOn: vi.fn(),
    onAppReady: vi.fn(),
    requestMicPermission: vi.fn(),
    startAudioSession: vi.fn(),
    endAudioSession: vi.fn(),
    nativeRecordStart: vi.fn(() => 'ok'),
    nativeRecordPause: vi.fn(() => 'ok'),
    nativeRecordResume: vi.fn(() => 'ok'),
    nativeRecordAmplitude: vi.fn(() => 8192),
    nativeRecordStop: vi.fn(),
    nativeRecordCancel: vi.fn(),
    nativeRecordKeep: vi.fn(() => 'k.m4a'),
    nativeListRecordings: vi.fn(() => '[]'),
    nativeReadRecording: vi.fn(() => 'YWJj'),
    nativeDeleteRecording: vi.fn(() => true),
    saveToFile: vi.fn(),
    // v3 chunked bridge — defaults match the native return contracts.
    v3ExportOpen: vi.fn(),
    v3ExportBegin: vi.fn(() => 'ok'),
    v3ExportWriteBlob: vi.fn(() => 'ok'),
    v3ExportChunk: vi.fn(() => 'ok'),
    v3ExportFinish: vi.fn(() => 'ok'),
    v3ImportOpen: vi.fn(),
    v3ImportBegin: vi.fn(() => 'v3:{"app":"VOTReader","exportVersion":3}'),
    v3ImportNextBlob: vi.fn(() => '42'),
    v3ImportReadChunk: vi.fn(() => ''),
    v3ImportVerify: vi.fn(() => 'ok'),
    v3ImportClose: vi.fn(),
    getCrashLog: vi.fn(() => '[{"ts":0,"tag":"x","msg":"y"}]'),
    clearGardenCache: vi.fn(),
    shareText: vi.fn(() => true),
    shareImage: vi.fn(() => true),
    setImmersiveMode: vi.fn(),
    haptic: vi.fn(),
  };
}

/**
 * Force-reimport platform-bridge under whatever window.AndroidBridge state
 * is currently set. Returns the freshly-evaluated PlatformBridge export.
 */
async function importBridge() {
  vi.resetModules();
  const mod = await import('./platform-bridge.js');
  return mod.PlatformBridge;
}

// ─────────────────────────────────────────────────────────────────────
// Android impl: window.AndroidBridge present → pure passthrough
// ─────────────────────────────────────────────────────────────────────

describe('PlatformBridge — Android impl (passthrough)', () => {
  /** @type {Record<string, any>} */
  let mockAB;
  /** @type {any} */
  let bridge;

  beforeEach(async () => {
    mockAB = mockAndroidBridge();
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    /** @type {any} */ (globalThis.window).AndroidBridge = mockAB;
    bridge = await importBridge();
  });

  afterEach(() => {
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
  });

  /** @type {Array<[string, any[]]>} */
  const voidCases = [
    ['setLightStatusBar', [true]],
    ['setKeepScreenOn', [false]],
    ['onAppReady', []],
    ['setImmersiveMode', [true]],
    ['haptic', [2]],
    ['startAudioSession', []],
    ['endAudioSession', []],
    ['clearGardenCache', []],
    ['requestMicPermission', []],
    ['nativeRecordStop', []],
    ['nativeRecordCancel', []],
    // saveToFile is now fire-and-forget (async SAF picker on Android);
    // the result arrives via window.__onExportComplete, so the bridge
    // method itself returns void and just delegates.
    ['saveToFile', ['notes.json', '{}']],
    // v3 chunked bridge — the picker-launch + close methods return void.
    ['v3ExportOpen', ['backup.votbak']],
    ['v3ImportOpen', []],
    ['v3ImportClose', []],
  ];
  it.each(voidCases)('void method %s delegates with args %o', (name, args) => {
    bridge[name](...args);
    expect(mockAB[name]).toHaveBeenCalledTimes(1);
    expect(mockAB[name]).toHaveBeenCalledWith(...args);
  });

  /** @type {Array<[string, any[], any]>} */
  const valueCases = [
    ['nativeRecordStart', [], 'ok'],
    ['nativeRecordPause', [], 'ok'],
    ['nativeRecordResume', [], 'ok'],
    ['nativeRecordAmplitude', [], 8192],
    // journal-3 2a: the second route to a finished memo, and the handshake that
    // releases it. Passthroughs like the rest -- the validation is Kotlin-side.
    // journal-3 2b: the listing. NO ARGUMENTS, and the short name is the trap —
    // a caller written against `listRecordings` forwards, compiles, passes
    // against a stub and fails on device only as "undefined is not a function".
    ['nativeListRecordings', [], '[]'],
    // MED 4: the served name of the take let go kept ('' when none); always a String.
    ['nativeRecordKeep', [], 'k.m4a'],
    ['nativeReadRecording', ['b1b0e3a2-0000-4000-8000-000000000000.m4a'], 'YWJj'],
    ['nativeDeleteRecording', ['b1b0e3a2-0000-4000-8000-000000000000.m4a'], true],
    // getCrashLog is NO LONGER a pure passthrough — W7.4 merges the native
    // BoundedLogTree with the JS DiagnosticLog. See its own describe below.
    // v3 chunked bridge — synchronous value passthroughs (forward args, return native result).
    ['v3ExportBegin', ['{"app":"VOTReader","exportVersion":3}'], 'ok'],
    ['v3ExportWriteBlob', ['42'], 'ok'],
    ['v3ExportChunk', ['QUJD'], 'ok'],
    ['v3ExportFinish', [true], 'ok'],
    ['v3ImportBegin', [], 'v3:{"app":"VOTReader","exportVersion":3}'],
    ['v3ImportNextBlob', [], '42'],
    ['v3ImportReadChunk', [65536], ''],
    ['v3ImportVerify', [], 'ok'],
    // sh1: the phone's share sheet answers whether it took the text.
    ['shareText', ['Blessed are the meek\nMatthew 5:5 (NKJV)'], true],
    // AOGCG O6: the share card's PNG (base64); the phone answers whether it took it.
    ['shareImage', ['iVBORw0KGgo='], true],
  ];
  it.each(valueCases)('value method %s returns native result and forwards args %o', async (name, args, expected) => {
    let result = bridge[name](...args);
    // Unwrap Promise if the method is async
    if (result && typeof result.then === 'function') result = await result;
    expect(result).toBe(expected);
    expect(mockAB[name]).toHaveBeenCalledTimes(1);
    expect(mockAB[name]).toHaveBeenCalledWith(...args);
  });
});

// ─────────────────────────────────────────────────────────────────────
// Web impl: window.AndroidBridge absent → placeholders
// ─────────────────────────────────────────────────────────────────────

describe('PlatformBridge — the screen-on holder (audio2-1)', () => {
  /** @type {Record<string, any>} */ let mockAB;
  /** @type {any} */ let bridge;
  beforeEach(async () => {
    mockAB = mockAndroidBridge();
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    /** @type {any} */ (globalThis.window).AndroidBridge = mockAB;
    bridge = await importBridge();
  });
  afterEach(() => { delete (/** @type {any} */ (globalThis.window).AndroidBridge); });

  it('setting off + autoscroll running: a settings re-write (a speed tap) keeps the screen on', () => {
    bridge.setKeepScreenOn(false);                 // the reader's setting at boot
    bridge.holdScreenOn(true);                     // autoscroll starts
    expect(mockAB.setKeepScreenOn).toHaveBeenLastCalledWith(true);
    bridge.setKeepScreenOn(false);                 // the settings effect runs again mid-run
    expect(mockAB.setKeepScreenOn).toHaveBeenLastCalledWith(true);   // pre-fix: false, and the phone locked
    bridge.holdScreenOn(false);                    // autoscroll stops
    expect(mockAB.setKeepScreenOn).toHaveBeenLastCalledWith(false);
  });
});

// ─────────────────────────────────────────────────────────────────────
// Web setImmersiveMode — Fullscreen API (W1.2 Tier B.3)
// ─────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────
// Web saveToFile — Blob + anchor click → __onExportComplete (W1.2 Tier B.2)
// ─────────────────────────────────────────────────────────────────────

describe('PlatformBridge — Web saveToFile (Blob + anchor → __onExportComplete)', () => {
  /** @type {any} */ let bridge;
  /** @type {any} */ let createElementSpy;
  /** @type {any} */ let createObjectURLSpy;
  /** @type {any} */ let revokeObjectURLSpy;
  /** @type {any} */ let anchorClickSpy;
  /** @type {any} */ let anchorRemoveSpy;
  /** @type {any} */ let anchorEl;

  beforeEach(async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
    // Build a REAL <a> element (jsdom HTMLAnchorElement) so document.body.appendChild()
    // doesn't reject it as "not of type Node." Spy click + remove on the real instance.
    const realCreate = document.createElement.bind(document);
    anchorEl = /** @type {any} */ (realCreate('a'));
    anchorClickSpy = vi.fn();
    anchorEl.click = anchorClickSpy;
    anchorRemoveSpy = vi.spyOn(anchorEl, 'remove');
    createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      if (tag === 'a') return anchorEl;
      return realCreate(tag);
    });
    createObjectURLSpy = vi.fn(() => 'blob:mock-url');
    revokeObjectURLSpy = vi.fn();
    /** @type {any} */ (globalThis).URL.createObjectURL = createObjectURLSpy;
    /** @type {any} */ (globalThis).URL.revokeObjectURL = revokeObjectURLSpy;
    bridge = await importBridge();
  });

  afterEach(() => {
    createElementSpy.mockRestore();
    anchorRemoveSpy.mockRestore();
    delete (/** @type {any} */ (globalThis.window).__onExportComplete);
  });

  it('creates Blob, anchors a download link, clicks it, reports "ok"', () => {
    const cb = vi.fn();
    /** @type {any} */ (globalThis.window).__onExportComplete = cb;
    const ret = bridge.saveToFile('backup.json', '{"a":1}');
    expect(ret).toBeUndefined(); // fire-and-forget: no sync return value
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(anchorEl.download).toBe('backup.json');
    expect(anchorEl.getAttribute('href')).toBe('blob:mock-url');
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith('ok');
  });

  // W12 (sweep 2026-10-13): the URL was revoked 0 ms after the click while 'ok' was
  // already reported. WebKit starts the download asynchronously, so the file could
  // fail after the success message. It now lives for a minute.
  it('keeps the object URL alive for a minute after the click, then revokes it', () => {
    vi.useFakeTimers();
    try {
      /** @type {any} */ (globalThis.window).__onExportComplete = vi.fn();
      bridge.saveToFile('backup.json', '{}');
      vi.advanceTimersByTime(0);
      expect(revokeObjectURLSpy).not.toHaveBeenCalled();
      vi.advanceTimersByTime(59_000);
      expect(revokeObjectURLSpy).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1_000);
      expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-url');
      expect(anchorRemoveSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports "error:<reason>" via __onExportComplete when Blob construction throws', () => {
    const cb = vi.fn();
    /** @type {any} */ (globalThis.window).__onExportComplete = cb;
    const origBlob = globalThis.Blob;
    /** @type {any} */ (globalThis).Blob = function () { throw new Error('quota exceeded'); };
    bridge.saveToFile('backup.json', '{}');
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0]).toMatch(/^error:/);
    expect(cb.mock.calls[0][0]).toMatch(/quota exceeded/);
    /** @type {any} */ (globalThis).Blob = origBlob;
  });
});

// ─────────────────────────────────────────────────────────────────────
// Web setKeepScreenOn — WakeLock fire-and-forget (W1.2 Tier B.1)
// ─────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────
// Web setKeepScreenOn — WakeLock fire-and-forget (W1.2 Tier B.1)
// ─────────────────────────────────────────────────────────────────────

describe('PlatformBridge — Web setKeepScreenOn (WakeLock)', () => {
  /** @type {any} */ let bridge;
  /** @type {any} */ let warnSpy;
  /** @type {any} */ let mockSentinel;
  /** @type {any} */ let mockRequest;
  /** @type {any} */ let mockRelease;

  beforeEach(async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockRelease = vi.fn(() => Promise.resolve());
    mockSentinel = { released: false, release: mockRelease };
    mockRequest = vi.fn(() => Promise.resolve(mockSentinel));
    /** @type {any} */ (globalThis.navigator).wakeLock = { request: mockRequest };
    bridge = await importBridge();
  });

  afterEach(() => {
    warnSpy.mockRestore();
    delete (/** @type {any} */ (globalThis.navigator)).wakeLock;
    delete (/** @type {any} */ (document)).visibilityState;  // back to jsdom's own getter
  });

  it('setKeepScreenOn(true) requests WakeLock for screen, returns void (fire-and-forget)', async () => {
    const result = bridge.setKeepScreenOn(true);
    expect(result).toBeUndefined();  // contract: void return, not Promise
    // The internal Promise resolves async; flush microtasks
    await new Promise((r) => setTimeout(r, 0));
    expect(mockRequest).toHaveBeenCalledWith('screen');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('setKeepScreenOn(false) releases the held sentinel', async () => {
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));  // acquire
    bridge.setKeepScreenOn(false);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  /* W47: the browser drops the screen lock whenever the page is hidden (tab
     switch, minimise, screen off). Nothing asked for it again, so "Keep screen
     on" worked only until the first time the reader left the page. */
  const flush = () => new Promise((r) => setTimeout(r, 0));
  /** Grabs this module's own visibilitychange handler (older imports of the
      module keep theirs on the shared document, so never dispatch the event). */
  function visibilityHandler(/** @type {any} */ addSpy) {
    const call = addSpy.mock.calls.find((/** @type {any[]} */ c) => c[0] === 'visibilitychange');
    return call ? call[1] : () => {};
  }
  function setVisibility(/** @type {string} */ state) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  }

  it('takes the screen lock again when the page is shown after the browser dropped it (W47)', async () => {
    const add = vi.spyOn(document, 'addEventListener');
    bridge.setKeepScreenOn(true);
    await flush();
    expect(mockRequest).toHaveBeenCalledTimes(1);
    const onVisibility = visibilityHandler(add);

    setVisibility('hidden');
    mockSentinel.released = true;              // what the browser does on hide
    onVisibility();
    await flush();
    expect(mockRequest).toHaveBeenCalledTimes(1);

    mockSentinel = { released: false, release: mockRelease };
    mockRequest.mockImplementation(() => Promise.resolve(mockSentinel));
    setVisibility('visible');
    onVisibility();
    await flush();
    expect(mockRequest).toHaveBeenCalledTimes(2);
    add.mockRestore();
  });
});

// ─────────────────────────────────────────────────────────────────────
// Web recording — MediaRecorder + AnalyserNode (W1.2 Tier C)
// ─────────────────────────────────────────────────────────────────────

describe('PlatformBridge — Web recording (MediaRecorder + AnalyserNode)', () => {
  /** @type {any} */ let bridge;
  /** @type {any} */ let mockGetUserMedia;
  /** @type {any} */ let mockTracks;
  /** @type {any} */ let mockStream;
  /** @type {any} */ let mockRecorder;
  /** @type {any} */ let mockMediaRecorderCtor;
  /** @type {any} */ let mockAnalyser;
  /** @type {any} */ let mockAudioCtxClose;
  /** @type {any} */ let mockSource;
  /** @type {any} */ let recOnDataAvailable;
  /** @type {any} */ let recOnStop;

  /** @param {string[]} supported  list of mime types isTypeSupported returns true for */
  function setupMediaRecorderMock(supported) {
    mockMediaRecorderCtor = vi.fn();
    /** @type {any} */ (globalThis).MediaRecorder = function (/** @type {any} */ stream, /** @type {any} */ opts) {
      mockMediaRecorderCtor(stream, opts);
      mockRecorder = {
        state: 'inactive',
        mimeType: (opts && opts.mimeType) || 'audio/webm',
        set ondataavailable(fn) { recOnDataAvailable = fn; },
        set onstop(fn) { recOnStop = fn; },
        start: vi.fn(function (/** @type {any} */ _interval) { mockRecorder.state = 'recording'; }),
        pause: vi.fn(function () { mockRecorder.state = 'paused'; }),
        resume: vi.fn(function () { mockRecorder.state = 'recording'; }),
        stop: vi.fn(function () {
          mockRecorder.state = 'inactive';
          // Simulate the browser firing onstop synchronously (real impl is async,
          // but we control that timing via awaits in tests where it matters).
          if (recOnStop) setTimeout(() => recOnStop(), 0);
        }),
      };
      return mockRecorder;
    };
    /** @type {any} */ (globalThis.MediaRecorder).isTypeSupported = (/** @type {string} */ m) => supported.indexOf(m) >= 0;
  }

  beforeEach(async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
    // MediaStream + tracks
    mockTracks = [
      { stop: vi.fn(), kind: 'audio' },
    ];
    mockStream = {
      getTracks: vi.fn(() => mockTracks),
    };
    mockGetUserMedia = vi.fn(() => Promise.resolve(mockStream));
    /** @type {any} */ (globalThis.navigator).mediaDevices = { getUserMedia: mockGetUserMedia };
    // The bridge's contract: the caller installs __onMicPermissionResult BEFORE asking (the recording
    // sheet always does). Since W15 a grant with no one waiting is stopped, not stored.
    /** @type {any} */ (globalThis.window).__onMicPermissionResult = vi.fn();
    // MediaRecorder stub — default to webm/opus supported
    setupMediaRecorderMock(['audio/webm;codecs=opus']);
    // AudioContext + AnalyserNode + MediaStreamSource
    mockAudioCtxClose = vi.fn();
    mockSource = { connect: vi.fn() };
    mockAnalyser = {
      fftSize: 0,
      frequencyBinCount: 128,
      getByteTimeDomainData: vi.fn(),
    };
    /** @type {any} */ (globalThis.window).AudioContext = function () {
      this.createMediaStreamSource = vi.fn(() => mockSource);
      this.createAnalyser = vi.fn(() => mockAnalyser);
      this.close = mockAudioCtxClose;
    };
    bridge = await importBridge();
  });

  afterEach(() => {
    delete (/** @type {any} */ (globalThis.navigator)).mediaDevices;
    delete (/** @type {any} */ (globalThis)).MediaRecorder;
    delete (/** @type {any} */ (globalThis.window)).AudioContext;
    delete (/** @type {any} */ (globalThis.window)).__onMicPermissionResult;
    delete (/** @type {any} */ (globalThis.window)).__onNativeRecordingComplete;
  });

  // ── requestMicPermission ──

  it('requestMicPermission fires __onMicPermissionResult(true) on getUserMedia success', async () => {
    const cb = vi.fn();
    /** @type {any} */ (globalThis.window).__onMicPermissionResult = cb;
    bridge.requestMicPermission();
    expect(mockGetUserMedia).toHaveBeenCalledWith({ audio: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalledWith(true);
  });

  it.each(['NotAllowedError', 'NotFoundError', 'NotReadableError'])('requestMicPermission fires __onMicPermissionResult(false, %s) on getUserMedia rejection', async (name) => {
    mockGetUserMedia.mockImplementation(() => Promise.reject(Object.assign(new Error('no'), { name })));
    const cb = vi.fn();
    /** @type {any} */ (globalThis.window).__onMicPermissionResult = cb;
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalledWith(false, name);
  });

  // ── nativeRecordStart ──

  it('nativeRecordStart returns "ok" with webm/opus when supported', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    expect(bridge.nativeRecordStart()).toBe('ok');
    expect(mockMediaRecorderCtor).toHaveBeenCalledWith(mockStream, { mimeType: 'audio/webm;codecs=opus' });
    expect(mockRecorder.start).toHaveBeenCalledWith(250);  // 250ms chunk interval preserved
  });

  // 2026-12-23: only webm and ogg were asked for, and Safari before 18.4 records neither: every such iPhone read
  // "This browser can't record. Try another browser." WebKit's MediaRecorderProvider::isSupported (7615 to 7620) takes mp4 alone.
  describe('mp4', () => {
    const vendor = (/** @type {string} */ value) => Object.defineProperty(globalThis.navigator, 'vendor', { value, configurable: true });
    afterEach(() => { delete (/** @type {any} */ (globalThis.navigator)).vendor; });
    /** @param {string} who @param {string[]} supported */
    const chosen = async (who, supported) => {
      vendor(who);
      setupMediaRecorderMock(supported);
      bridge = await importBridge();
      bridge.requestMicPermission();
      await new Promise((r) => setTimeout(r, 0));
      expect(bridge.nativeRecordStart()).toBe('ok');
      return mockMediaRecorderCtor.mock.calls[0][1].mimeType;
    };
    it('an iPhone that records mp4 and nothing else records mp4', async () => {
      expect(await chosen('Apple Computer, Inc.', ['audio/mp4'])).toBe('audio/mp4');
    });
  });

  it('a recording the browser ends by itself has its length', async () => {
    const done = vi.fn();
    /** @type {any} */ (globalThis.window).__onNativeRecordingComplete = done;
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    await new Promise((r) => setTimeout(r, 40));
    recOnStop();
    expect(done.mock.calls[0][1]).toBeGreaterThanOrEqual(35);
  });

  // ── nativeRecordAmplitude ──

  // ── pause / resume ──

  it('a microphone the phone takes away (a call, the lock) pauses the take and says so once', async () => {
    const paused = vi.fn();
    /** @type {any} */ (globalThis.window).__onNativeRecordingPaused = paused;
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    mockTracks[0].onmute();
    expect(mockRecorder.pause).toHaveBeenCalledTimes(1);
    expect(paused).toHaveBeenCalledTimes(1);
    mockTracks[0].onmute();   // paused already, by the phone or by the reader
    expect(paused).toHaveBeenCalledTimes(1);
    expect(bridge.nativeRecordResume()).toBe('ok');
    delete (/** @type {any} */ (globalThis.window)).__onNativeRecordingPaused;
  });

  // ── nativeRecordStop ──

  it('nativeRecordStop triggers onstop which fires __onNativeRecordingComplete with the Blob directly (J3 — no base64) + duration + mime', async () => {
    const completeCb = vi.fn();
    /** @type {any} */ (globalThis.window).__onNativeRecordingComplete = completeCb;
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    // Simulate a chunk being captured before stop
    if (recOnDataAvailable) recOnDataAvailable({ data: new Blob(['x'], { type: 'audio/webm' }) });
    bridge.nativeRecordStop();
    // The mock fires onstop via setTimeout(0); onstop now hands the assembled
    // Blob straight through (no FileReader/base64 — J3). vi.waitFor polls the
    // assertion rather than guessing a fixed wait, resilient under heavy
    // combined-suite load.
    await vi.waitFor(() => expect(completeCb).toHaveBeenCalledTimes(1), { timeout: 1000 });
    const [b64, durMs, mime, blob] = completeCb.mock.calls[0];
    expect(b64).toBeNull();                       // web passes the Blob, not base64 (J3)
    expect(typeof durMs).toBe('number');
    expect(mime).toBe('audio/webm;codecs=opus');
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(0);
  });

  // ── nativeRecordCancel ──

  it('nativeRecordCancel stops tracks WITHOUT firing __onNativeRecordingComplete', async () => {
    const completeCb = vi.fn();
    /** @type {any} */ (globalThis.window).__onNativeRecordingComplete = completeCb;
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    bridge.nativeRecordCancel();
    // Cancel's cleanup is synchronous BUT the assertion still needs the
    // same poll-until-pass discipline so the test is uniform with the
    // stop variant above. Without polling, a sufficiently slow combined-
    // suite run can win the race and check before cancel's tracks.stop()
    // actually executed.
    await vi.waitFor(() => {
      expect(mockTracks[0].stop).toHaveBeenCalledTimes(1);
      expect(mockAudioCtxClose).toHaveBeenCalledTimes(1);
    }, { timeout: 1000 });
    // Negative assertion: by the time the positive cleanup polled
    // through, any spurious completion callback would have fired too.
    expect(completeCb).not.toHaveBeenCalled();
  });

  // ── nativeRecordSnapshot (lw-data-13) ──

  it('nativeRecordSnapshot: null with nothing recorded; the chunks so far as one Blob while recording; null after stop', async () => {
    expect(bridge.nativeRecordSnapshot()).toBeNull();
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    expect(bridge.nativeRecordSnapshot()).toBeNull();          // started, no chunk handed over yet
    recOnDataAvailable({ data: new Blob([new Uint8Array(5)]) });
    recOnDataAvailable({ data: new Blob([new Uint8Array(7)]) });
    const snap = bridge.nativeRecordSnapshot();
    expect(snap.blob.size).toBe(12);
    expect(snap.mime).toBe('audio/webm;codecs=opus');
    expect(snap.blob.type).toBe('audio/webm;codecs=opus');
    expect(typeof snap.durMs).toBe('number');
    // The snapshot is a copy: the recorder carries on and the take is still whole at stop.
    const completeCb = vi.fn();
    /** @type {any} */ (globalThis.window).__onNativeRecordingComplete = completeCb;
    recOnDataAvailable({ data: new Blob([new Uint8Array(1)]) });
    bridge.nativeRecordStop();
    await vi.waitFor(() => expect(completeCb).toHaveBeenCalledTimes(1), { timeout: 1000 });
    expect(completeCb.mock.calls[0][3].size).toBe(13);
    expect(bridge.nativeRecordSnapshot()).toBeNull();
  });

  /* When iOS ends its storage process every Blob in the page is dead, and new Blob() leaves dead pieces out without a word: a
     take of 26,000 bytes was saved as 40. */
  it('the pieces are kept as bytes, so a take outlives the Blobs it came in', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    const piece = (/** @type {number} */ n) => ({ size: n, arrayBuffer: async () => new Uint8Array(n).buffer, toString: () => '' });   // '': what new Blob() makes of a dead one
    recOnDataAvailable({ data: piece(5) });
    recOnDataAvailable({ data: piece(7) });
    await new Promise((r) => setTimeout(r, 0));
    expect(bridge.nativeRecordSnapshot().blob.size).toBe(12);
  });
});

// ─────────────────────────────────────────────────────────────────────
// Detection edge cases
// ─────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────
// getCrashLog — DiagnosticLog merge (W7.4)
// ─────────────────────────────────────────────────────────────────────

describe('PlatformBridge — getCrashLog (DiagnosticLog merge, W7.4)', () => {
  /** @type {any} */ let bridge;
  /** @type {any} */ let DiagnosticLog;

  // Import the bridge AND the DiagnosticLog it uses from the SAME module
  // generation: vi.resetModules() re-evaluates diagnostic-log.js fresh, so we
  // import it AFTER the reset (and before any further reset) so the test's
  // reference is the same singleton the bridge writes through.
  async function load() {
    vi.resetModules();
    const dlMod = await import('./diagnostic-log.js');
    DiagnosticLog = dlMod.DiagnosticLog;
    DiagnosticLog.clear();
    const pbMod = await import('./platform-bridge.js');
    bridge = pbMod.PlatformBridge;
  }

  afterEach(() => {
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
    if (DiagnosticLog) DiagnosticLog.clear();
    vi.restoreAllMocks();
  });

  it('android: merges native BoundedLogTree + JS entries, sorted by timestamp', async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    // Native log: two entries at t=10 and t=30 (Kotlin { t, lvl, tag, msg } shape).
    const nativeLog = JSON.stringify([
      { t: 10, lvl: 'W', tag: 'native', msg: 'a' },
      { t: 30, lvl: 'E', tag: 'native', msg: 'c' },
    ]);
    /** @type {any} */ (globalThis.window).AndroidBridge = { getCrashLog: () => nativeLog };
    await load();
    // Pin the JS entry to t=20 so the interleave assertion is deterministic.
    vi.spyOn(Date, 'now').mockReturnValue(20);
    DiagnosticLog.warn('js', 'b');
    const merged = JSON.parse(bridge.getCrashLog());
    expect(merged.map((/** @type {any} */ e) => e.msg)).toEqual(['a', 'b', 'c']);
    expect(merged.map((/** @type {any} */ e) => e.t)).toEqual([10, 20, 30]);
  });
});

// ─────────────────────────────────────────────────────────────────────
// v3 streaming backup I/O — web (P2)
// ─────────────────────────────────────────────────────────────────────

describe('PlatformBridge — v3 backup I/O (web)', () => {
  /** @type {any} */ let bridge;
  beforeEach(async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
    bridge = await importBridge();
  });
  afterEach(() => {
    const w = /** @type {any} */ (globalThis.window);
    delete w.showSaveFilePicker; delete w.showOpenFilePicker;
    vi.restoreAllMocks();
  });

  // ── openExportSink ──
  it('openExportSink streams through the FS Access API writable when available', async () => {
    const writes = [];
    const writable = { write: vi.fn(async (c) => { writes.push(c); }), close: vi.fn(async () => {}) };
    const handle = { createWritable: vi.fn(async () => writable) };
    /** @type {any} */ (globalThis.window).showSaveFilePicker = vi.fn(async () => handle);
    const sink = await bridge.openExportSink('backup.votbak');
    expect(sink).not.toBeNull();
    await sink.write(new Uint8Array([1, 2, 3]));
    await sink.close();
    expect(Array.from(writes[0])).toEqual([1, 2, 3]);
    expect(writable.close).toHaveBeenCalledTimes(1);
    expect(/** @type {any} */ (globalThis.window).showSaveFilePicker)
      .toHaveBeenCalledWith(expect.objectContaining({ suggestedName: 'backup.votbak' }));
  });

  it('openExportSink returns null when the save picker is cancelled (AbortError)', async () => {
    /** @type {any} */ (globalThis.window).showSaveFilePicker = vi.fn(async () => {
      const e = new Error('cancel'); /** @type {any} */ (e).name = 'AbortError'; throw e;
    });
    expect(await bridge.openExportSink('b.votbak')).toBeNull();
  });

  it('openExportSink falls back to a Blob download (no FS Access API) — bytes preserved', async () => {
    let captured = /** @type {any} */ (null);
    const origCreate = URL.createObjectURL; const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((b) => { captured = b; return 'blob:fake'; });
    URL.revokeObjectURL = vi.fn();
    try {
      const sink = await bridge.openExportSink('b.votbak'); // no showSaveFilePicker
      await sink.write(new Uint8Array([10, 20]));
      await sink.write(new Uint8Array([30]));
      await sink.close();
      expect(captured).toBeInstanceOf(Blob);
      expect(Array.from(new Uint8Array(await captured.arrayBuffer()))).toEqual([10, 20, 30]);
    } finally {
      URL.createObjectURL = origCreate; URL.revokeObjectURL = origRevoke;
    }
  });

  /* THE PICKER THAT NEVER SETTLES (export-escape)
     -------------------------------------------------------------------
     Measured by the Verifier on a fresh headless-Chromium profile:
     `showSaveFilePicker` EXISTS, opens a dialog that can never be shown, and
     its promise never settles - 30 s under a synthetic click and 30 s under a
     real trusted page.mouse.click(), both stuck on "Preparing export...". A
     trusted gesture does not help, so it is not a harness artifact. Before
     this, the reader's only backup had no way out of that state at all.

     WHY THIS IS NOT A TIMEOUT. A timer that gives up and takes the blob path
     on its own would, against a picker that is merely SLOW (a real dialog the
     reader is reading), hand them two files. The picker cannot be cancelled -
     nothing in the File System Access API can withdraw it - so the only safe
     shape is an OFFER the reader takes, plus exactly one claim on the export:
     whichever path arrives first wins and the loser turns into a no-op.
     "Two ways to write one file" is how a backup becomes two divergent
     backups, and this export is the only backup this product has. */
  it('a picker that never settles offers an escape, and the escape writes the file', async () => {
    vi.useFakeTimers();
    let captured = /** @type {any} */ (null);
    const origCreate = URL.createObjectURL; const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((b) => { captured = b; return 'blob:fake'; });
    URL.revokeObjectURL = vi.fn();
    try {
      /** @type {any} */ (globalThis.window).showSaveFilePicker = vi.fn(() => new Promise(() => {}));
      /** @type {any} */ let escape = null;
      const onSlow = vi.fn((fn) => { escape = fn; });
      const pending = bridge.openExportSink('b.votbak', { onSlow });

      // Nothing offered while the picker might still be a real dialog opening.
      await vi.advanceTimersByTimeAsync(1000);
      expect(onSlow).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(4000);
      expect(onSlow).toHaveBeenCalledTimes(1);
      expect(typeof escape).toBe('function');

      escape();
      const sink = await pending;
      expect(sink).not.toBeNull();
      await sink.write(new Uint8Array([1, 2]));
      await sink.close();
      expect(captured).toBeInstanceOf(Blob);
      expect(Array.from(new Uint8Array(await captured.arrayBuffer()))).toEqual([1, 2]);
    } finally {
      URL.createObjectURL = origCreate; URL.revokeObjectURL = origRevoke;
      vi.useRealTimers();
    }
  });

  /* THE CASE THE WHOLE FLAG EXISTS FOR (the Verifier's, by name). The reader
     took the escape; the picker settles afterwards. A late-settling picker
     that also writes leaves TWO files with different contents where the reader
     asked for one - strictly worse than the hang it replaced, because the hang
     at least never lied about what was saved. */
  it('a picker that settles AFTER the escape writes exactly one file', async () => {
    vi.useFakeTimers();
    const downloads = [];
    const origCreate = URL.createObjectURL; const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((b) => { downloads.push(b); return 'blob:fake'; });
    URL.revokeObjectURL = vi.fn();
    try {
      /** @type {any} */ let settlePicker = null;
      const writable = { write: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
      const createWritable = vi.fn(async () => writable);
      /** @type {any} */ (globalThis.window).showSaveFilePicker =
        vi.fn(() => new Promise((res) => { settlePicker = () => res({ createWritable }); }));

      /** @type {any} */ let escape = null;
      const pending = bridge.openExportSink('b.votbak', { onSlow: (fn) => { escape = fn; } });
      await vi.advanceTimersByTimeAsync(4000);
      escape();
      const sink = await pending;

      // The picker comes back mid-write, the way a real dialog the reader
      // abandoned would.
      await sink.write(new Uint8Array([9]));
      settlePicker();
      await vi.advanceTimersByTimeAsync(0);
      await sink.close();
      await vi.advanceTimersByTimeAsync(0);

      expect(downloads.length).toBe(1);            // exactly one file
      // And the losing path never even OPENS one. createWritable() creates the
      // swap entry, so short-circuiting before it is what keeps a second file
      // off the disk — a `resolve()` that is merely a no-op would not.
      expect(createWritable).not.toHaveBeenCalled();
    } finally {
      URL.createObjectURL = origCreate; URL.revokeObjectURL = origRevoke;
      vi.useRealTimers();
    }
  });

  // ── pickImportFile ──
  it('pickImportFile uses the FS Access API open picker when available', async () => {
    const file = new Blob([new Uint8Array([7])]);
    const handle = { getFile: vi.fn(async () => file) };
    /** @type {any} */ (globalThis.window).showOpenFilePicker = vi.fn(async () => [handle]);
    expect(await bridge.pickImportFile()).toBe(file);
  });

  it('pickImportFile returns null when the open picker is cancelled (AbortError)', async () => {
    /** @type {any} */ (globalThis.window).showOpenFilePicker = vi.fn(async () => {
      const e = new Error('cancel'); /** @type {any} */ (e).name = 'AbortError'; throw e;
    });
    expect(await bridge.pickImportFile()).toBeNull();
  });
});

describe('PlatformBridge — Web pickImportFile (DOM input fallback)', () => {
  /** @type {any} */ let bridge;
  /** @type {any} */ let inputEl;
  /** @type {Record<string, Function>} */ let listeners;
  /** @type {any} */ let createElementSpy;

  beforeEach(async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window)).AndroidBridge;
    delete (/** @type {any} */ (globalThis.window)).showOpenFilePicker;
    listeners = {};
    inputEl = /** @type {any} */ ({
      type: '', accept: '', onchange: null, click: vi.fn(),
      addEventListener: (/** @type {string} */ t, /** @type {Function} */ cb) => { listeners[t] = cb; },
    });
    const realCreate = document.createElement.bind(document);
    createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      if (tag === 'input') return /** @type {any} */ (inputEl);
      return realCreate(tag);
    });
    bridge = await importBridge();
  });
  afterEach(() => { createElementSpy.mockRestore(); });

  it('resolves the picked file from change', async () => {
    const p = bridge.pickImportFile();
    expect(inputEl.click).toHaveBeenCalledTimes(1);
    const file = { name: 'b.votbak' };
    inputEl.onchange({ target: { files: [file] } });
    await expect(p).resolves.toBe(file);
  });
});

// ─────────────────────────────────────────────────────────────────────
// tests-6 item 12 — platform-bridge branch gaps (74.13% -> >=80%)
// ─────────────────────────────────────────────────────────────────────
// Baseline re-checked at claim-time base: 74.13% branch (192/259), 139
// tests passing. Target >=80% (208/259). The gaps cluster in the
// error/fallback sides: message-less errors (`|| e`), console-absent
// guards, promise-less fullscreen returns, wake-lock release races,
// FileReader edges, the v3 picker rejection paths, and the recording
// throw paths. The three escape-won races (602:1, 619-inner:1, 620:1)
// are NOT covered here — they need the slow-offer timer to win first;
// recorded as the known gap in LOG.md.
describe('PlatformBridge — tests-6 item 12 branch gaps', () => {
  /** @type {any} */ let bridge;
  /** @type {any} */ let warnSpy;
  const W = () => /** @type {any} */ (globalThis.window);

  async function loadWeb() {
    delete W().AndroidBridge;
    bridge = await importBridge();
    return bridge;
  }

  beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
    const w = W();
    delete w.AndroidBridge;
    delete w.showSaveFilePicker;
    delete w.showOpenFilePicker;
    delete w.__onImportFile;
    delete w.__onExportComplete;
    delete w.__onMicPermissionResult;
    delete w.__onNativeRecordingComplete;
    delete w.AudioContext;
    delete w.webkitAudioContext;
    delete /** @type {any} */ (globalThis).MediaRecorder;
    delete /** @type {any} */ (globalThis.navigator).wakeLock;
    delete /** @type {any} */ (globalThis.navigator).mediaDevices;
    delete /** @type {any} */ (document).visibilityState;
    delete /** @type {any} */ (document.documentElement).requestFullscreen;
    delete /** @type {any} */ (document).exitFullscreen;
    delete /** @type {any} */ (document).fullscreenElement;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // ── getCrashLog merge (Android) ──

  // ── haptic NYI guard ──

  // ── WakeLock ──

  // ── setImmersiveMode (Fullscreen API) ──

  // ── saveToFile ──

  // ── v3 backup I/O (web) ──

  it('pickImportFile fallback resolves null via focus timeout when cancel never fires (Chrome 108-112)', async () => {
    vi.useFakeTimers();
    try {
      const listeners = {};
      const inputEl = /** @type {any} */ ({
        type: '', accept: '', onchange: null, files: [], click: vi.fn(),
        addEventListener: (/** @type {string} */ t, /** @type {Function} */ cb) => { listeners[t] = cb; },
      });
      const realCreate = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((tag) => (tag === 'input' ? inputEl : realCreate(tag)));
      delete W().showOpenFilePicker;
      await loadWeb();
      const ua = vi.spyOn(window.navigator, 'userAgent', 'get');
      ua.mockReturnValue('Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Mobile Safari/537.36');
      const p = bridge.pickImportFile();
      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(1600);
      await expect(p).resolves.toBeNull();
      // A browser with 'cancel': a file that comes long after the focus (iCloud, Drive) is still taken.
      ua.mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
      const slow = bridge.pickImportFile();
      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(20000);
      const file = { name: 'b.votbak' };
      inputEl.onchange({ target: { files: [file] } });
      await expect(slow).resolves.toBe(file);
    } finally {
      vi.useRealTimers();
    }
  });

  // ── recording (MediaRecorder + AnalyserNode) ──
});
