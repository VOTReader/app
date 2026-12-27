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
 * The full bridge surface. Most methods mirror AppInterface.kt
 * @JavascriptInterface 1:1; openExportSink/pickImportFile are the v3 streaming
 * backup I/O added in P2 (web-real now; Android native chunked bridge in P3).
 */
const METHODS = [
  'setLightStatusBar',
  'setStatusBarTint',
  'setKeepScreenOn',
  'onAppReady',
  'requestMicPermission',
  'startAudioSession',
  'endAudioSession',
  'nativeRecordStart',
  'nativeRecordPause',
  'nativeRecordResume',
  'nativeRecordAmplitude',
  'nativeRecordStop',
  'nativeRecordCancel',
  'nativeRecordKeep',
  'nativeRecordSnapshot',
  'nativeListRecordings',
  'nativeReadRecording',
  'nativeDeleteRecording',
  'nativeClearRecordings',
  'saveToFile',
  'openExportSink',
  'pickImportFile',
  // v3 streaming backup — native chunked bridge (P3). Android passthrough; web throws.
  'v3ExportOpen',
  'v3ExportBegin',
  'v3ExportWriteBlob',
  'v3ExportChunk',
  'v3ExportFinish',
  'v3ImportOpen',
  'v3ImportBegin',
  'v3ImportNextBlob',
  'v3ImportReadChunk',
  'v3ImportVerify',
  'v3ImportClose',
  'getCrashLog',
  'clearGardenCache',
  'shareText',
  'shareImage',
  'setImmersiveMode',
  'haptic',
  'isAndroid',
  'holdScreenOn',   // audio2-1: the screen-on holder, JS-side only (not an AppInterface method)
];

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

  it('a dark frame under the status bar lights its icons, and an app without that call keeps the theme\'s', () => {
    const calls = [];
    window.AndroidBridge.setLightStatusBar = (/** @type {boolean} */ l) => { calls.push('bars ' + l); };
    window.AndroidBridge.setLightStatusIcons = (/** @type {boolean} */ l) => { calls.push('icons ' + l); };
    bridge.setLightStatusBar(true); bridge.setStatusBarTint('--pl-frame'); bridge.setStatusBarTint(null);
    expect(calls).toEqual(['bars true', 'bars true', 'icons false', 'bars true']);
    delete window.AndroidBridge.setLightStatusIcons;
    expect(() => bridge.setStatusBarTint('--pl-frame')).not.toThrow();
    bridge.setStatusBarTint(null);
  });
  it('exposes exactly the 40 expected keys', () => {
    const actual = Object.keys(bridge).sort();
    const expected = [...METHODS].sort();
    expect(actual).toEqual(expected);
  });

  it('openExportSink/pickImportFile reject on Android (web-only — Android uses the v3 chunked bridge)', async () => {
    // These two are the WEB v3 file primitives (FS Access API / sliceable Blob);
    // Android streams through the v3Export*/v3Import* chunked methods instead, so
    // SettingsScreen never calls these on Android. They reject loudly if anything does.
    await expect(bridge.openExportSink('b.votbak')).rejects.toThrow(/web only/);
    await expect(bridge.pickImportFile()).rejects.toThrow(/web only/);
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

  it('setting on: autoscroll stopping does not turn it off; turning the setting off mid-run does not either', () => {
    bridge.setKeepScreenOn(true);
    bridge.holdScreenOn(true);
    bridge.holdScreenOn(false);
    expect(mockAB.setKeepScreenOn).toHaveBeenLastCalledWith(true);
    bridge.holdScreenOn(true);
    bridge.setKeepScreenOn(false);                 // pref turned off in Settings while a run goes on
    expect(mockAB.setKeepScreenOn).toHaveBeenLastCalledWith(true);
    bridge.holdScreenOn(false);
    expect(mockAB.setKeepScreenOn).toHaveBeenLastCalledWith(false);
  });
});

describe('PlatformBridge — Web impl (placeholders)', () => {
  /** @type {any} */
  let bridge;
  /** @type {any} */
  let warnSpy;

  beforeEach(async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    bridge = await importBridge();
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('exposes the same 40 keys as Android impl (uniform shape)', () => {
    const actual = Object.keys(bridge).sort();
    const expected = [...METHODS].sort();
    expect(actual).toEqual(expected);
  });

  // Category 1 — genuine no-ops do not warn
  /** @type {Array<[string, any[]]>} */
  const noopCases = [
    ['startAudioSession', []],
    ['endAudioSession', []],
  ];
  it.each(noopCases)('genuine no-op %s does not warn', (name, args) => {
    bridge[name](...args);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  // pwa-bars: an installed PWA paints the phone's status + gesture bars from meta theme-color, so it follows the
  // theme: the bar black on dark, the light theme's own background on light (never the old gold).
  it('setLightStatusBar keeps meta theme-color in step with the theme', () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#b8860b';
    document.head.appendChild(meta);
    try {
      bridge.setLightStatusBar(true);
      expect(meta.content).toBe('#f5ecdb');
      bridge.setLightStatusBar(false);
      expect(meta.content).toBe('#000000');
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      meta.remove();
    }
  });
  // Reading inside a plan: the frame's tint reaches up into the status bar, in either theme, and goes with the frame.
  it('setStatusBarTint lays a frame\'s colour over the theme\'s, and gives it back', () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
    document.body.style.setProperty('--pl-frame', '#1b2d2f');
    try {
      bridge.setLightStatusBar(true);
      bridge.setStatusBarTint('--pl-frame');
      expect(meta.content).toBe('#1b2d2f');
      bridge.setLightStatusBar(false);   // the theme turned while the frame stands
      expect(meta.content).toBe('#1b2d2f');
      bridge.setStatusBarTint(null);
      expect(meta.content).toBe('#000000');
    } finally {
      meta.remove();
      document.body.style.removeProperty('--pl-frame');
    }
  });
  it('setLightStatusBar with no meta theme-color is a quiet no-op', () => {
    expect(() => bridge.setLightStatusBar(true)).not.toThrow();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  // Category 2 — safe defaults
  it('getCrashLog returns valid empty JSON array string on web', () => {
    const out = bridge.getCrashLog();
    expect(out).toBe('[]');
    expect(JSON.parse(out)).toEqual([]);
  });
  it('nativeRecordAmplitude returns 0 on web', () => {
    expect(bridge.nativeRecordAmplitude()).toBe(0);
  });
  it('shareText never takes the text on web (navigator.share is copy-share’s own path)', () => {
    expect(bridge.shareText('Blessed are the meek')).toBe(false);
    expect(bridge.shareImage('iVBORw0KGgo=')).toBe(false);
    expect(warnSpy).not.toHaveBeenCalled();
  });
  it('the journal-3 2a recovery verbs are inert on web', () => {
    // Web has no served-file dir: webNativeRecordStop hands the Blob straight to
    // __onNativeRecordingComplete, so there is never a second route to fall back
    // to and never a native copy to release. The VALUES matter — JS branches on
    // null ("unrecoverable") and on false ("nothing was released").
    expect(bridge.nativeReadRecording('b1b0e3a2-0000-4000-8000-000000000000.m4a')).toBeNull();
    expect(bridge.nativeDeleteRecording('b1b0e3a2-0000-4000-8000-000000000000.m4a')).toBe(false);
  });
  // Category 3 — notYetImplemented warns but doesn't throw
  // (Most methods now have real impls in their own describe blocks below:
  //   setKeepScreenOn (Tier B.1), saveToFile (Tier B.2),
  //   setImmersiveMode
  //   (Tier B.3), recording methods (Tier C). Only haptic remains — its JS
  //   wiring is post-W1; see [[haptic-bridge-ready]].)
  it.each([
    'haptic',
  ])('notYetImplemented method %s warns once but does not throw', (name) => {
    expect(() => bridge[name](0)).not.toThrow();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining(name));
  });

  it('warnings are tagged with [PlatformBridge]', () => {
    bridge.haptic(1);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[PlatformBridge]'));
  });

  // The v3 native chunked methods are Android-only — on web the v3 container is
  // streamed via openExportSink/writeContainer + pickImportFile/readContainer, so
  // these throw (rather than silently no-op) to surface a wiring mistake loudly.
  it.each([
    'v3ExportOpen', 'v3ExportBegin', 'v3ExportWriteBlob', 'v3ExportChunk', 'v3ExportFinish',
    'v3ImportOpen', 'v3ImportBegin', 'v3ImportNextBlob', 'v3ImportReadChunk', 'v3ImportClose',
  ])('v3 method %s throws on web (Android-only)', (name) => {
    expect(() => bridge[name]()).toThrow(/Android-only/);
  });

  // dead-code-docs-n1 (audit 11-23): the base64 import picker and the WebView zoom trio are gone from both
  // impls (dead since 06-02 and 05-31; the v3 picker and GardenView's own pinch replaced them).
  it('neither impl carries the retired import picker or zoom bridges', () => {
    for (const name of ['openFilePicker', 'setZoomEnabled', 'resetZoom', 'getZoomScale']) {
      expect(bridge[name]).toBeUndefined();
    }
  });
});

// ─────────────────────────────────────────────────────────────────────
// Web setImmersiveMode — Fullscreen API (W1.2 Tier B.3)
// ─────────────────────────────────────────────────────────────────────

describe('PlatformBridge — Web setImmersiveMode (Fullscreen API)', () => {
  /** @type {any} */ let bridge;
  /** @type {any} */ let warnSpy;
  /** @type {any} */ let mockRequestFullscreen;
  /** @type {any} */ let mockExitFullscreen;

  beforeEach(async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockRequestFullscreen = vi.fn(() => Promise.resolve());
    mockExitFullscreen = vi.fn(() => Promise.resolve());
    /** @type {any} */ (document.documentElement).requestFullscreen = mockRequestFullscreen;
    /** @type {any} */ (document).exitFullscreen = mockExitFullscreen;
    /** @type {any} */ (document).fullscreenElement = null;
    bridge = await importBridge();
  });

  afterEach(() => {
    warnSpy.mockRestore();
    delete (/** @type {any} */ (document.documentElement)).requestFullscreen;
    delete (/** @type {any} */ (document)).exitFullscreen;
    delete (/** @type {any} */ (document)).fullscreenElement;
  });

  it('setImmersiveMode(true) calls documentElement.requestFullscreen', () => {
    bridge.setImmersiveMode(true);
    expect(mockRequestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('setImmersiveMode(false) calls document.exitFullscreen only when in fullscreen', () => {
    // Not in fullscreen — no exit attempt
    bridge.setImmersiveMode(false);
    expect(mockExitFullscreen).not.toHaveBeenCalled();
    // Pretend we entered fullscreen
    /** @type {any} */ (document).fullscreenElement = document.documentElement;
    bridge.setImmersiveMode(false);
    expect(mockExitFullscreen).toHaveBeenCalledTimes(1);
  });

  it('swallows requestFullscreen rejection (user-gesture blocked) with a warn', async () => {
    mockRequestFullscreen.mockImplementation(() => Promise.reject(new Error('Permissions check failed')));
    expect(() => bridge.setImmersiveMode(true)).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toMatch(/requestFullscreen blocked/);
  });

  /* #59's console-clean found it in the Scripture Web (use-forced-landscape.js), and platform-bridge already noted
     it for Garden: immersive mode asks from a mount effect, and with no tap behind it (a restored history entry, a
     reload, a driven walk) Chromium refuses and logs "requestFullscreen blocked: Permissions check failed" plus its
     own user-gesture error. Where the browser reports activation, a request it would refuse is not made. */
  describe('only asks when a tap is behind it', () => {
    const setActivation = (v) => Object.defineProperty(navigator, 'userActivation', { configurable: true, value: v });
    afterEach(() => { delete (/** @type {any} */ (navigator)).userActivation; });

    it('no activation: no request, so nothing is refused or logged', async () => {
      setActivation({ isActive: false, hasBeenActive: true });
      mockRequestFullscreen.mockImplementation(() => Promise.reject(new Error('Permissions check failed')));
      bridge.setImmersiveMode(true);
      await new Promise((r) => setTimeout(r, 0));
      expect(mockRequestFullscreen).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('a tap just behind it: fullscreen is asked for, as before', () => {
      setActivation({ isActive: true, hasBeenActive: true });
      bridge.setImmersiveMode(true);
      expect(mockRequestFullscreen).toHaveBeenCalledTimes(1);
    });

    it('leaving still exits fullscreen whatever the activation', () => {
      setActivation({ isActive: false, hasBeenActive: true });
      /** @type {any} */ (document).fullscreenElement = document.documentElement;
      bridge.setImmersiveMode(false);
      expect(mockExitFullscreen).toHaveBeenCalledTimes(1);
    });
  });

  it('silently no-ops when Fullscreen API is absent', () => {
    delete (/** @type {any} */ (document.documentElement)).requestFullscreen;
    delete (/** @type {any} */ (document)).exitFullscreen;
    expect(() => bridge.setImmersiveMode(true)).not.toThrow();
    expect(() => bridge.setImmersiveMode(false)).not.toThrow();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});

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

  // W12: the Blob type follows the name, so a notes export (.md) is a Markdown file.
  it('a .md name downloads as text/markdown; a .json name as application/json', () => {
    /** @type {any} */ (globalThis.window).__onExportComplete = vi.fn();
    bridge.saveToFile('Matthew notes 2026-10-14.md', '# Notes');
    expect(createObjectURLSpy.mock.calls[0][0].type).toBe('text/markdown');
    bridge.saveToFile('backup.json', '{}');
    expect(createObjectURLSpy.mock.calls[1][0].type).toBe('application/json');
  });

  // AOGCG O6: the Answers share card is saved as a PNG where the browser cannot share it.
  it('a .png name downloads the card Blob as image/png, its bytes whole', () => {
    /** @type {any} */ (globalThis.window).__onExportComplete = vi.fn();
    const png = new Blob(['\x89PNG'], { type: 'image/png' });
    bridge.saveToFile('answer-card.png', png);
    const saved = createObjectURLSpy.mock.calls[0][0];
    expect(saved.type).toBe('image/png');
    expect(saved.size).toBe(png.size);
    expect(/** @type {any} */ (globalThis.window).__onExportComplete).toHaveBeenCalledWith('ok');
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

  it('does not throw when __onExportComplete is absent', () => {
    delete (/** @type {any} */ (globalThis.window).__onExportComplete);
    expect(() => bridge.saveToFile('backup.json', '{}')).not.toThrow();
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

  it('setKeepScreenOn(true) twice while held = no double-acquire (no second request call)', async () => {
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockRequest).toHaveBeenCalledTimes(1);
    // Second call — sentinel still held + not released
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockRequest).toHaveBeenCalledTimes(1);  // still only the one call
  });

  it('setKeepScreenOn(false) releases the held sentinel', async () => {
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));  // acquire
    bridge.setKeepScreenOn(false);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it('setKeepScreenOn(false) when nothing held = no-op (no release call)', () => {
    bridge.setKeepScreenOn(false);
    expect(mockRelease).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('logs warn but does not throw when WakeLock.request rejects', async () => {
    mockRequest.mockImplementation(() => Promise.reject(new Error('document not visible')));
    expect(() => bridge.setKeepScreenOn(true)).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][0]).toMatch(/setKeepScreenOn\(true\)/);
    expect(warnSpy.mock.calls[0][0]).toMatch(/\[PlatformBridge\]/);
  });

  it('de-duplicates repeat failures with the same reason (no log spam)', async () => {
    mockRequest.mockImplementation(() => Promise.reject(new Error('document not visible')));
    // Simulate the useSettings effect firing many times (e.g. on each
    // settings mutation) — each call triggers a fresh wakeLock.request that
    // rejects, but only the FIRST rejection should log.
    for (let i = 0; i < 5; i++) {
      bridge.setKeepScreenOn(true);
      await new Promise((r) => setTimeout(r, 0));
    }
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('a new failure reason resets the de-dup and logs again', async () => {
    mockRequest.mockImplementation(() => Promise.reject(new Error('reason A')));
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    // Same reason — no re-log
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    // Different reason — log again
    mockRequest.mockImplementation(() => Promise.reject(new Error('reason B')));
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(warnSpy).toHaveBeenCalledTimes(2);
  });

  it('successful acquire resets the de-dup flag', async () => {
    // First call fails
    mockRequest.mockImplementation(() => Promise.reject(new Error('reason A')));
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(warnSpy).toHaveBeenCalledTimes(1);
    // Recovery: release any held sentinel + change behavior to succeed once
    mockRequest.mockImplementation(() => Promise.resolve(mockSentinel));
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));
    // Now release and try again with same failure reason — should log again
    bridge.setKeepScreenOn(false);
    mockRequest.mockImplementation(() => Promise.reject(new Error('reason A')));
    bridge.setKeepScreenOn(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(warnSpy).toHaveBeenCalledTimes(2);
  });

  it('skips piling-up requests while one is in flight', async () => {
    // Deferred-resolve mock: only resolve when we explicitly call resolveFn
    /** @type {(value: any) => void} */ let resolveFn = () => {};
    mockRequest.mockImplementation(
      () => new Promise((resolve) => { resolveFn = resolve; })
    );
    bridge.setKeepScreenOn(true);  // starts request 1 — in-flight
    bridge.setKeepScreenOn(true);  // 2nd call while in-flight — should skip
    bridge.setKeepScreenOn(true);  // 3rd call — also skipped
    expect(mockRequest).toHaveBeenCalledTimes(1);
    // Resolve the in-flight request
    resolveFn(mockSentinel);
    await new Promise((r) => setTimeout(r, 0));
    // Now sentinel is held; further calls early-return on "already held"
    bridge.setKeepScreenOn(true);
    expect(mockRequest).toHaveBeenCalledTimes(1);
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

  it('a lock the browser announces as released counts as gone, even without a released flag', async () => {
    const add = vi.spyOn(document, 'addEventListener');
    /** @type {any} */ let onRelease = null;
    const oldSentinel = { release: mockRelease, addEventListener: vi.fn((/** @type {string} */ type, /** @type {any} */ fn) => { if (type === 'release') onRelease = fn; }) };
    mockRequest.mockImplementation(() => Promise.resolve(oldSentinel));
    bridge.setKeepScreenOn(true);
    await flush();
    onRelease && onRelease();
    setVisibility('visible');
    visibilityHandler(add)();
    await flush();
    expect(mockRequest).toHaveBeenCalledTimes(2);
    add.mockRestore();
  });

  it('does not take the lock again on return once Keep screen on is off', async () => {
    const add = vi.spyOn(document, 'addEventListener');
    bridge.setKeepScreenOn(true);
    await flush();
    bridge.setKeepScreenOn(false);
    mockSentinel.released = true;
    setVisibility('visible');
    visibilityHandler(add)();
    await flush();
    expect(mockRequest).toHaveBeenCalledTimes(1);
    add.mockRestore();
  });

  it('releases a lock that arrives after Keep screen on was turned off', async () => {
    /** @type {(value: any) => void} */ let resolveFn = () => {};
    mockRequest.mockImplementation(() => new Promise((resolve) => { resolveFn = resolve; }));
    bridge.setKeepScreenOn(true);
    bridge.setKeepScreenOn(false);              // turned off while the request is pending
    resolveFn(mockSentinel);
    await flush();
    expect(mockRelease).toHaveBeenCalledTimes(1);

    // Turning it back on asks again rather than trusting the released lock.
    mockSentinel = { released: false, release: mockRelease };
    mockRequest.mockImplementation(() => Promise.resolve(mockSentinel));
    bridge.setKeepScreenOn(true);
    await flush();
    expect(mockRequest).toHaveBeenCalledTimes(2);
  });

  it('keeps a lock that arrives after off-then-on while the request was pending', async () => {
    /** @type {(value: any) => void} */ let resolveFn = () => {};
    mockRequest.mockImplementation(() => new Promise((resolve) => { resolveFn = resolve; }));
    bridge.setKeepScreenOn(true);
    bridge.setKeepScreenOn(false);
    bridge.setKeepScreenOn(true);
    resolveFn(mockSentinel);
    await flush();
    expect(mockRelease).not.toHaveBeenCalled();
    bridge.setKeepScreenOn(false);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it('silently no-ops when navigator.wakeLock is absent (older browsers / http://)', async () => {
    delete (/** @type {any} */ (globalThis.navigator)).wakeLock;
    bridge = await importBridge();
    expect(() => bridge.setKeepScreenOn(true)).not.toThrow();
    expect(() => bridge.setKeepScreenOn(false)).not.toThrow();
    expect(warnSpy).not.toHaveBeenCalled();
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

  // W15 (sweep 2026-10-13): closing the recording sheet while the browser's mic prompt is up, then
  // clicking Allow, used to store the stream with nobody to use or stop it: the mic light stayed on.
  it('a mic stream granted after the sheet stopped waiting is stopped, not stored (W15)', async () => {
    /** @type {any} */ let grant;
    mockGetUserMedia.mockImplementation(() => new Promise((r) => { grant = r; }));
    /** @type {any} */ (globalThis.window).__onMicPermissionResult = vi.fn();
    bridge.requestMicPermission();
    delete (/** @type {any} */ (globalThis.window)).__onMicPermissionResult;   // the sheet closed mid-prompt
    grant(mockStream);
    await new Promise((r) => setTimeout(r, 0));
    expect(mockTracks[0].stop).toHaveBeenCalled();
    expect(bridge.nativeRecordStart()).toBe('error:no-stream');
  });

  it('a new grant stops the unused stream it replaces (W15)', async () => {
    const oldTrack = { stop: vi.fn(), kind: 'audio' };
    const oldStream = { getTracks: vi.fn(() => [oldTrack]) };
    mockGetUserMedia.mockImplementationOnce(() => Promise.resolve(oldStream));
    /** @type {any} */ (globalThis.window).__onMicPermissionResult = vi.fn();
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.requestMicPermission();   // a second ask before anything recorded with the first stream
    await new Promise((r) => setTimeout(r, 0));
    expect(oldTrack.stop).toHaveBeenCalled();
    expect(mockTracks[0].stop).not.toHaveBeenCalled();
    expect(bridge.nativeRecordStart()).toBe('ok');
    expect(mockMediaRecorderCtor).toHaveBeenCalledWith(mockStream, { mimeType: 'audio/webm;codecs=opus' });
  });

  it('requestMicPermission fires (false) when navigator.mediaDevices is absent', () => {
    delete (/** @type {any} */ (globalThis.navigator)).mediaDevices;
    const cb = vi.fn();
    /** @type {any} */ (globalThis.window).__onMicPermissionResult = cb;
    bridge.requestMicPermission();
    expect(cb).toHaveBeenCalledWith(false);
  });

  // ── nativeRecordStart ──

  it('nativeRecordStart returns "ok" with webm/opus when supported', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    expect(bridge.nativeRecordStart()).toBe('ok');
    expect(mockMediaRecorderCtor).toHaveBeenCalledWith(mockStream, { mimeType: 'audio/webm;codecs=opus' });
    expect(mockRecorder.start).toHaveBeenCalledWith(250);  // 250ms chunk interval preserved
  });

  it('nativeRecordStart falls back to ogg/opus when webm/opus unsupported', async () => {
    setupMediaRecorderMock(['audio/ogg;codecs=opus']);
    bridge = await importBridge();
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    expect(bridge.nativeRecordStart()).toBe('ok');
    expect(mockMediaRecorderCtor).toHaveBeenCalledWith(mockStream, { mimeType: 'audio/ogg;codecs=opus' });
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
    it('an iPhone that knows webm too still records mp4, which an older one can play', async () => {
      expect(await chosen('Apple Computer, Inc.', ['audio/webm;codecs=opus', 'audio/mp4'])).toBe('audio/mp4');
    });
    it('Chrome, which can do both, stays with opus', async () => {
      expect(await chosen('Google Inc.', ['audio/webm;codecs=opus', 'audio/mp4'])).toBe('audio/webm;codecs=opus');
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

  it('nativeRecordStart returns "error:unsupported-codec" when none of webm, ogg and mp4 is supported (no wav fallback)', async () => {
    setupMediaRecorderMock([]);  // nothing supported
    bridge = await importBridge();
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    expect(bridge.nativeRecordStart()).toBe('error:unsupported-codec');
    // Track cleanup must run — leak prevention per [[mediastream-track-cleanup]]
    expect(mockTracks[0].stop).toHaveBeenCalled();
  });

  // ds5 s36.2: MediaRecorder.start can throw (NotSupportedError, InvalidStateError on a dead track).
  it('nativeRecordStart returns "error:<reason>" when start() throws, and lets go of the mic and the AudioContext', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    const Real = /** @type {any} */ (globalThis).MediaRecorder;
    /** @type {any} */ (globalThis).MediaRecorder = function (/** @type {any} */ stream, /** @type {any} */ opts) {
      const r = new Real(stream, opts);
      r.start = vi.fn(() => { throw new Error('track ended'); });
      return r;
    };
    /** @type {any} */ (globalThis.MediaRecorder).isTypeSupported = Real.isTypeSupported;
    expect(bridge.nativeRecordStart()).toBe('error:track ended');
    expect(mockTracks[0].stop).toHaveBeenCalled();
    expect(mockAudioCtxClose).toHaveBeenCalled();
    expect(bridge.nativeRecordStart()).toBe('error:no-stream');   // nothing left half-started
  });

  it('nativeRecordStart returns "error:no-stream" when called before requestMicPermission', () => {
    expect(bridge.nativeRecordStart()).toBe('error:no-stream');
  });

  it('nativeRecordStart pre-allocates AnalyserNode buffer at start (not per amplitude call)', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    expect(mockAnalyser.fftSize).toBe(256);
    // Probe amplitude — getByteTimeDomainData should be called with the SAME buffer instance each time
    bridge.nativeRecordAmplitude();
    bridge.nativeRecordAmplitude();
    const callA = mockAnalyser.getByteTimeDomainData.mock.calls[0][0];
    const callB = mockAnalyser.getByteTimeDomainData.mock.calls[1][0];
    expect(callA).toBe(callB);  // SAME instance, not a fresh allocation
    expect(callA).toBeInstanceOf(Uint8Array);
    expect(callA.length).toBe(mockAnalyser.frequencyBinCount);
  });

  // ── nativeRecordAmplitude ──

  it('nativeRecordAmplitude returns 0 when not recording', () => {
    expect(bridge.nativeRecordAmplitude()).toBe(0);
  });

  it('nativeRecordAmplitude maps RMS [0,1] to amp [0,32767] (Android contract)', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    // Stub time-domain data: all values 192 → (192-128)/128 = 0.5 → RMS = 0.5 → amp ≈ 16384
    mockAnalyser.getByteTimeDomainData.mockImplementation((/** @type {Uint8Array} */ buf) => {
      for (let i = 0; i < buf.length; i++) buf[i] = 192;
    });
    const amp = bridge.nativeRecordAmplitude();
    expect(amp).toBeCloseTo(16384, -2);  // within ±100
  });

  // ── pause / resume ──

  it('nativeRecordPause returns "ok" and updates state', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    expect(bridge.nativeRecordPause()).toBe('ok');
    expect(mockRecorder.pause).toHaveBeenCalledTimes(1);
  });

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

  it('nativeRecordPause returns "error:not-recording" if not currently recording', () => {
    expect(bridge.nativeRecordPause()).toBe('error:not-recording');
  });

  it('nativeRecordResume returns "ok" after pause', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    bridge.nativeRecordPause();
    expect(bridge.nativeRecordResume()).toBe('ok');
    expect(mockRecorder.resume).toHaveBeenCalledTimes(1);
  });

  it('nativeRecordResume returns "error:not-paused" if not currently paused', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    expect(bridge.nativeRecordResume()).toBe('error:not-paused');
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

  it('nativeRecordStop cleans up — stops MediaStream tracks (no mic indicator leak)', async () => {
    bridge.requestMicPermission();
    await new Promise((r) => setTimeout(r, 0));
    bridge.nativeRecordStart();
    bridge.nativeRecordStop();
    // onstop fires the callback then runs _webRecorderCleanup synchronously
    // (no Blob → base64 chain anymore — J3); the mock still defers onstop via
    // setTimeout(0), so vi.waitFor polls until cleanup actually completed.
    await vi.waitFor(() => {
      expect(mockTracks[0].stop).toHaveBeenCalledTimes(1);
      expect(mockAudioCtxClose).toHaveBeenCalledTimes(1);
    }, { timeout: 1000 });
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

  it('nativeRecordCancel is safe when no recording in progress (no-op)', () => {
    expect(() => bridge.nativeRecordCancel()).not.toThrow();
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

describe('PlatformBridge — detection edge cases', () => {
  afterEach(() => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
  });

  it('falsy AndroidBridge value selects Web impl (matches JournalRecordingSheet:214 truthy check)', async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    /** @type {any} */ (globalThis.window).AndroidBridge = null;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bridge = await importBridge();
    // Web impl returns 0; Android impl would crash trying to call null.nativeRecordAmplitude()
    expect(bridge.nativeRecordAmplitude()).toBe(0);
    warnSpy.mockRestore();
  });

  it('truthy AndroidBridge value selects Android impl', async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    /** @type {any} */ (globalThis.window).AndroidBridge = { nativeRecordAmplitude: () => 2500 };
    const bridge = await importBridge();
    expect(bridge.nativeRecordAmplitude()).toBe(2500);
  });
});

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

  it('web: returns the JS DiagnosticLog entries as a JSON string', async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
    await load();
    DiagnosticLog.warn('store', 'boom');
    const parsed = JSON.parse(bridge.getCrashLog());
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({ lvl: 'W', tag: 'store', msg: 'boom' });
  });

  it('web: empty DiagnosticLog → "[]"', async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    delete (/** @type {any} */ (globalThis.window).AndroidBridge);
    await load();
    expect(bridge.getCrashLog()).toBe('[]');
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

  it('android: malformed native log falls back to JS-only (no throw)', async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    /** @type {any} */ (globalThis.window).AndroidBridge = { getCrashLog: () => 'not json{' };
    await load();
    DiagnosticLog.warn('js', 'survives');
    const merged = JSON.parse(bridge.getCrashLog());
    expect(merged).toHaveLength(1);
    expect(merged[0].msg).toBe('survives');
  });

  it('android: non-array native payload is ignored', async () => {
    /** @type {any} */ (globalThis).window = globalThis.window || /** @type {any} */ ({});
    /** @type {any} */ (globalThis.window).AndroidBridge = { getCrashLog: () => '{"t":1}' };
    await load();
    expect(JSON.parse(bridge.getCrashLog())).toEqual([]);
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

  it('the Blob-download fallback keeps its object URL for a minute (W12)', async () => {
    const origCreate = URL.createObjectURL; const origRevoke = URL.revokeObjectURL;
    const revoke = vi.fn();
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = revoke;
    try {
      const sink = await bridge.openExportSink('b.votbak');
      await sink.write(new Uint8Array([1]));
      vi.useFakeTimers();
      await sink.close();
      vi.advanceTimersByTime(59_000);
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1_000);
      expect(revoke).toHaveBeenCalledWith('blob:fake');
    } finally {
      vi.useRealTimers();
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

  /* The other half, and the half that makes the first one mean anything: a
     picker that SETTLES must never offer the escape. If it did, every ordinary
     export on a slow disk would show the reader a second way to save the same
     file. */
  it('a picker that settles never offers the escape', async () => {
    vi.useFakeTimers();
    try {
      const writable = { write: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
      /** @type {any} */ (globalThis.window).showSaveFilePicker = vi.fn(async () => ({ createWritable: async () => writable }));
      const onSlow = vi.fn();
      const sink = await bridge.openExportSink('b.votbak', { onSlow });
      expect(sink).not.toBeNull();
      // Well past the offer point: the timer must have been cancelled, not
      // merely not-yet-fired when the assertion ran.
      await vi.advanceTimersByTimeAsync(60000);
      expect(onSlow).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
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

  /* THE RACE INSIDE THE AWAIT. `createWritable()` is itself asynchronous and
     it opens the swap file, so an escape taken while it is in flight leaves a
     real open writable that this promise is about to throw away. Aborting it is
     what keeps the reader's existing file intact (BAK5) instead of leaking an
     unclosed stream to the garbage collector. This is why the claim is taken
     AFTER that await and not before it. */
  it('an escape during createWritable() aborts the writable it just opened', async () => {
    vi.useFakeTimers();
    const downloads = [];
    const origCreate = URL.createObjectURL; const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((b) => { downloads.push(b); return 'blob:fake'; });
    URL.revokeObjectURL = vi.fn();
    try {
      const writable = { write: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
      /** @type {any} */ let finishCreateWritable = null;
      const handle = { createWritable: vi.fn(() => new Promise((res) => { finishCreateWritable = () => res(writable); })) };
      /** @type {any} */ (globalThis.window).showSaveFilePicker = vi.fn(async () => handle);

      /** @type {any} */ let escape = null;
      const pending = bridge.openExportSink('b.votbak', { onSlow: (fn) => { escape = fn; } });
      // The picker resolves, createWritable() hangs; the offer still arrives.
      await vi.advanceTimersByTimeAsync(4000);
      expect(handle.createWritable).toHaveBeenCalledTimes(1);
      expect(typeof escape).toBe('function');

      escape();
      finishCreateWritable();
      const sink = await pending;
      await vi.advanceTimersByTimeAsync(0);

      expect(writable.abort).toHaveBeenCalledTimes(1);   // the swap file is dropped
      expect(writable.close).not.toHaveBeenCalled();
      await sink.write(new Uint8Array([7]));
      await sink.close();
      expect(downloads.length).toBe(1);                  // still exactly one file
    } finally {
      URL.createObjectURL = origCreate; URL.revokeObjectURL = origRevoke;
      vi.useRealTimers();
    }
  });

  /* The same claim from the other side. The UI hides the escape once the sink
     resolves, so a reader should not be able to reach this - but "the UI does
     not offer it" is an instruction, and the flag is the guarantee. */
  it('an escape taken AFTER the picker won is a no-op, not a second file', async () => {
    vi.useFakeTimers();
    const downloads = [];
    const origCreate = URL.createObjectURL; const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((b) => { downloads.push(b); return 'blob:fake'; });
    URL.revokeObjectURL = vi.fn();
    try {
      /** @type {any} */ let settlePicker = null;
      const writable = { write: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
      /** @type {any} */ (globalThis.window).showSaveFilePicker =
        vi.fn(() => new Promise((res) => { settlePicker = () => res({ createWritable: async () => writable }); }));

      /** @type {any} */ let escape = null;
      const pending = bridge.openExportSink('b.votbak', { onSlow: (fn) => { escape = fn; } });
      await vi.advanceTimersByTimeAsync(4000);
      settlePicker();                              // the picker wins the claim
      const sink = await pending;
      escape();                                    // late tap on a stale offer
      await vi.advanceTimersByTimeAsync(0);
      await sink.write(new Uint8Array([4]));
      await sink.close();
      expect(downloads.length).toBe(0);            // no blob file at all
      expect(writable.close).toHaveBeenCalledTimes(1);
    } finally {
      URL.createObjectURL = origCreate; URL.revokeObjectURL = origRevoke;
      vi.useRealTimers();
    }
  });

  /* Cancel keeps its existing meaning. The offer may already be on screen when
     the reader dismisses the dialog - that is still a cancel, and it must not
     resolve a blob sink behind them. */
  it('AbortError after the offer is still a cancel, not a silent blob save', async () => {
    vi.useFakeTimers();
    const downloads = [];
    const origCreate = URL.createObjectURL;
    URL.createObjectURL = vi.fn((b) => { downloads.push(b); return 'blob:fake'; });
    try {
      /** @type {any} */ let rejectPicker = null;
      /** @type {any} */ (globalThis.window).showSaveFilePicker =
        vi.fn(() => new Promise((_res, rej) => {
          rejectPicker = () => { const e = new Error('cancel'); /** @type {any} */ (e).name = 'AbortError'; rej(e); };
        }));
      const onSlow = vi.fn();
      const pending = bridge.openExportSink('b.votbak', { onSlow });
      await vi.advanceTimersByTimeAsync(4000);
      expect(onSlow).toHaveBeenCalledTimes(1);
      rejectPicker();
      expect(await pending).toBeNull();
      expect(downloads.length).toBe(0);
    } finally {
      URL.createObjectURL = origCreate;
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

  it('pickImportFile falls back to a DOM file input (no FS Access API)', async () => {
    const file = new Blob([new Uint8Array([5, 5])]);
    /** @type {any} */ const fakeInput = { addEventListener: () => {} };
    fakeInput.click = vi.fn(function () { if (fakeInput.onchange) fakeInput.onchange({ target: { files: [file] } }); });
    const orig = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((/** @type {any} */ tag) => (tag === 'input' ? fakeInput : orig(tag)));
    expect(await bridge.pickImportFile()).toBe(file);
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

  it('resolves null when the picker is dismissed (cancel event; change never fires)', async () => {
    const p = bridge.pickImportFile();
    // Without a cancel listener the await in SettingsScreen's backup mutex
    // never settles and Import stays busy for the session.
    expect(typeof listeners.cancel).toBe('function');
    listeners.cancel();
    await expect(p).resolves.toBeNull();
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
  const flush = () => new Promise((r) => setTimeout(r, 0));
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

  it('android: an empty native log string takes the || [] side (no throw, JS-only)', async () => {
    W().AndroidBridge = { getCrashLog: () => '' };
    bridge = await importBridge();
    expect(JSON.parse(bridge.getCrashLog())).toEqual([]);
  });

  it('android: native entries without t sort as 0 (both || 0 sides)', async () => {
    W().AndroidBridge = {
      getCrashLog: () => JSON.stringify([
        { t: 9, lvl: 'I', tag: 'n', msg: 'late' },
        { lvl: 'W', tag: 'n', msg: 'notime' },
        { t: 5, lvl: 'I', tag: 'n', msg: 'early' },
      ]),
    };
    bridge = await importBridge();
    const merged = JSON.parse(bridge.getCrashLog());
    expect(merged.map((/** @type {any} */ e) => e.msg)).toEqual(['notime', 'early', 'late']);
  });

  // ── haptic NYI guard ──

  it('haptic() with console.warn absent is a silent no-op (no throw)', async () => {
    await loadWeb();
    const origWarn = console.warn;
    /** @type {any} */ (console).warn = undefined;
    try {
      expect(() => bridge.haptic(1)).not.toThrow();
    } finally {
      console.warn = origWarn;
    }
  });

  // ── WakeLock ──

  function setupWakeLock() {
    const mockRelease = vi.fn(() => Promise.resolve());
    const mockSentinel = { released: false, release: mockRelease };
    const mockRequest = vi.fn(() => Promise.resolve(mockSentinel));
    /** @type {any} */ (globalThis.navigator).wakeLock = { request: mockRequest };
    return { mockRelease, mockSentinel, mockRequest };
  }

  it('a WakeLock failure without .message reports String(e) (the || String(e) side)', async () => {
    const mockRequest = vi.fn(() => Promise.reject('wake denied'));
    /** @type {any} */ (globalThis.navigator).wakeLock = { request: mockRequest };
    await loadWeb();
    bridge.setKeepScreenOn(true);
    await flush();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toBe('wake denied');
  });

  it('a WakeLock failure with console.warn absent still records it (no throw)', async () => {
    const mockRequest = vi.fn(() => Promise.reject(new Error('wake boom')));
    /** @type {any} */ (globalThis.navigator).wakeLock = { request: mockRequest };
    await loadWeb();
    const origWarn = console.warn;
    /** @type {any} */ (console).warn = undefined;
    try {
      bridge.setKeepScreenOn(true);
      await flush();
    } finally {
      console.warn = origWarn;
    }
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('a lock arriving after off whose release() returns no promise is released, not awaited', async () => {
    /** @type {(value: any) => void} */ let resolveFn = () => {};
    const mockRelease = vi.fn(() => undefined);
    const mockSentinel = { released: false, release: mockRelease };
    const mockRequest = vi.fn(() => new Promise((resolve) => { resolveFn = resolve; }));
    /** @type {any} */ (globalThis.navigator).wakeLock = { request: mockRequest };
    await loadWeb();
    bridge.setKeepScreenOn(true);
    bridge.setKeepScreenOn(false);
    resolveFn(mockSentinel);
    await flush();
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it("a stale sentinel's release event is a no-op once a newer lock holds the slot", async () => {
    /** @type {any} */ let releaseHandler = null;
    const mockRelease = vi.fn(() => Promise.resolve());
    const mockSentinel = {
      released: false,
      release: mockRelease,
      addEventListener: vi.fn((/** @type {string} */ type, /** @type {any} */ fn) => { if (type === 'release') releaseHandler = fn; }),
    };
    const mockRequest = vi.fn(() => Promise.resolve(mockSentinel));
    /** @type {any} */ (globalThis.navigator).wakeLock = { request: mockRequest };
    await loadWeb();
    bridge.setKeepScreenOn(true);
    await flush();
    expect(typeof releaseHandler).toBe('function');
    bridge.setKeepScreenOn(false);
    await flush();
    expect(mockRelease).toHaveBeenCalledTimes(1);
    releaseHandler();
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('a visibilitychange with navigator.wakeLock gone does not re-request', async () => {
    const { mockRequest } = setupWakeLock();
    await loadWeb();
    bridge.setKeepScreenOn(true);
    await flush();
    expect(mockRequest).toHaveBeenCalledTimes(1);
    delete /** @type {any} */ (globalThis.navigator).wakeLock;
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('turning Keep screen on off releases a sentinel whose release() returns no promise', async () => {
    const { mockRelease } = setupWakeLock();
    await loadWeb();
    bridge.setKeepScreenOn(true);
    await flush();
    mockRelease.mockReturnValue(undefined);
    bridge.setKeepScreenOn(false);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  // ── setImmersiveMode (Fullscreen API) ──

  function setupFullscreen() {
    const mockRequestFullscreen = vi.fn(() => Promise.resolve());
    const mockExitFullscreen = vi.fn(() => Promise.resolve());
    /** @type {any} */ (document.documentElement).requestFullscreen = mockRequestFullscreen;
    /** @type {any} */ (document).exitFullscreen = mockExitFullscreen;
    /** @type {any} */ (document).fullscreenElement = null;
    return { mockRequestFullscreen, mockExitFullscreen };
  }

  it('navigator absent takes the null side of _mayRequestFullscreen and still asks', async () => {
    const { mockRequestFullscreen } = setupFullscreen();
    await loadWeb();
    vi.stubGlobal('navigator', undefined);
    try {
      bridge.setImmersiveMode(true);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(mockRequestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('requestFullscreen returning no promise is a silent no-op (no .catch)', async () => {
    const { mockRequestFullscreen } = setupFullscreen();
    await loadWeb();
    mockRequestFullscreen.mockReturnValue(undefined);
    expect(() => bridge.setImmersiveMode(true)).not.toThrow();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('a message-less requestFullscreen rejection warns with the rejection itself (the || e side)', async () => {
    const { mockRequestFullscreen } = setupFullscreen();
    await loadWeb();
    mockRequestFullscreen.mockImplementation(() => Promise.reject('plain-string'));
    bridge.setImmersiveMode(true);
    await flush();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toBe('plain-string');
  });

  it('a requestFullscreen rejection with console.warn absent is swallowed silently', async () => {
    const { mockRequestFullscreen } = setupFullscreen();
    await loadWeb();
    mockRequestFullscreen.mockImplementation(() => Promise.reject(new Error('blocked')));
    const origWarn = console.warn;
    /** @type {any} */ (console).warn = undefined;
    try {
      bridge.setImmersiveMode(true);
      await flush();
    } finally {
      console.warn = origWarn;
    }
    expect(mockRequestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('exitFullscreen returning no promise is a silent no-op (no .catch)', async () => {
    const { mockExitFullscreen } = setupFullscreen();
    await loadWeb();
    /** @type {any} */ (document).fullscreenElement = document.documentElement;
    mockExitFullscreen.mockReturnValue(undefined);
    expect(() => bridge.setImmersiveMode(false)).not.toThrow();
    expect(mockExitFullscreen).toHaveBeenCalledTimes(1);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('a rejecting exitFullscreen warns with the Error message', async () => {
    const { mockExitFullscreen } = setupFullscreen();
    await loadWeb();
    /** @type {any} */ (document).fullscreenElement = document.documentElement;
    mockExitFullscreen.mockImplementation(() => Promise.reject(new Error('exit blocked')));
    bridge.setImmersiveMode(false);
    await flush();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toBe('exit blocked');
  });

  it('a message-less exitFullscreen rejection warns with the rejection itself', async () => {
    const { mockExitFullscreen } = setupFullscreen();
    await loadWeb();
    /** @type {any} */ (document).fullscreenElement = document.documentElement;
    mockExitFullscreen.mockImplementation(() => Promise.reject('exit string'));
    bridge.setImmersiveMode(false);
    await flush();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toBe('exit string');
  });

  it('an exitFullscreen rejection with console.warn absent is swallowed silently', async () => {
    const { mockExitFullscreen } = setupFullscreen();
    await loadWeb();
    /** @type {any} */ (document).fullscreenElement = document.documentElement;
    mockExitFullscreen.mockImplementation(() => Promise.reject(new Error('exit blocked')));
    const origWarn = console.warn;
    /** @type {any} */ (console).warn = undefined;
    try {
      bridge.setImmersiveMode(false);
      await flush();
    } finally {
      console.warn = origWarn;
    }
    expect(mockExitFullscreen).toHaveBeenCalledTimes(1);
  });

  it('a synchronously throwing exitFullscreen warns with the Error message (outer catch)', async () => {
    const { mockExitFullscreen } = setupFullscreen();
    await loadWeb();
    /** @type {any} */ (document).fullscreenElement = document.documentElement;
    mockExitFullscreen.mockImplementation(() => { throw new Error('sync boom'); });
    expect(() => bridge.setImmersiveMode(false)).not.toThrow();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toBe('sync boom');
  });

  it('a message-less synchronous exitFullscreen throw warns with the thrown value', async () => {
    const { mockExitFullscreen } = setupFullscreen();
    await loadWeb();
    /** @type {any} */ (document).fullscreenElement = document.documentElement;
    mockExitFullscreen.mockImplementation(() => { throw 'sync string'; });
    expect(() => bridge.setImmersiveMode(false)).not.toThrow();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0][1]).toBe('sync string');
  });

  it('a synchronous exitFullscreen throw with console.warn absent is swallowed silently', async () => {
    const { mockExitFullscreen } = setupFullscreen();
    await loadWeb();
    /** @type {any} */ (document).fullscreenElement = document.documentElement;
    mockExitFullscreen.mockImplementation(() => { throw new Error('sync boom'); });
    const origWarn = console.warn;
    /** @type {any} */ (console).warn = undefined;
    try {
      expect(() => bridge.setImmersiveMode(false)).not.toThrow();
    } finally {
      console.warn = origWarn;
    }
    expect(mockExitFullscreen).toHaveBeenCalledTimes(1);
  });

  // ── saveToFile ──

  it('a message-less failure in the download path reports error:<value>', async () => {
    await loadWeb();
    const cb = vi.fn();
    W().__onExportComplete = cb;
    const origCreate = globalThis.URL.createObjectURL;
    /** @type {any} */ (globalThis.URL).createObjectURL = () => { throw 'blob fail'; };
    try {
      bridge.saveToFile('backup.json', '{}');
    } finally {
      /** @type {any} */ (globalThis.URL).createObjectURL = origCreate;
    }
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith('error:blob fail');
  });

  // ── v3 backup I/O (web) ──

  it('openExportSink rejects when createWritable() throws (claim free)', async () => {
    await loadWeb();
    W().showSaveFilePicker = vi.fn(() => Promise.resolve({ createWritable: vi.fn(() => Promise.reject(new Error('no writable'))) }));
    await expect(bridge.openExportSink('x.votbak')).rejects.toThrow('no writable');
  });

  it('openExportSink rejects a non-AbortError picker failure (not a cancel)', async () => {
    await loadWeb();
    W().showSaveFilePicker = vi.fn(() => Promise.reject(new Error('picker denied')));
    await expect(bridge.openExportSink('x.votbak')).rejects.toThrow('picker denied');
  });

  it('pickImportFile returns null when the open picker resolves with no handles', async () => {
    await loadWeb();
    W().showOpenFilePicker = vi.fn(() => Promise.resolve([]));
    await expect(bridge.pickImportFile()).resolves.toBeNull();
  });

  it('pickImportFile rethrows a non-AbortError open-picker failure', async () => {
    await loadWeb();
    W().showOpenFilePicker = vi.fn(() => Promise.reject(new Error('open denied')));
    await expect(bridge.pickImportFile()).rejects.toThrow('open denied');
  });

  it('pickImportFile fallback resolves null when the change fires with no file', async () => {
    /** @type {Record<string, Function>} */ const listeners = {};
    const inputEl = /** @type {any} */ ({
      type: '', accept: '', onchange: null, click: vi.fn(),
      addEventListener: (/** @type {string} */ t, /** @type {Function} */ cb) => { listeners[t] = cb; },
    });
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => (tag === 'input' ? inputEl : realCreate(tag)));
    delete W().showOpenFilePicker;
    await loadWeb();
    const p = bridge.pickImportFile();
    /** @type {any} */ (inputEl).onchange({ target: { files: [] } });
    await expect(p).resolves.toBeNull();
  });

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

  /**
   * @param {string[]} [supported]
   */
  function setupRecording(supported) {
    /** @type {any} */ let mockRecorder = null;
    /** @type {any} */ let onData = null;
    /** @type {any} */ let onStop = null;
    /** @type {any} */ const mockTracks = [{ stop: vi.fn(), kind: 'audio' }];
    const mockStream = { getTracks: vi.fn(() => mockTracks) };
    /** @type {any} */ (globalThis.navigator).mediaDevices = { getUserMedia: vi.fn(() => Promise.resolve(mockStream)) };
    W().__onMicPermissionResult = vi.fn();
    /** @type {any} */ (globalThis).MediaRecorder = function (/** @type {any} */ stream, /** @type {any} */ opts) {
      mockRecorder = {
        state: 'inactive',
        mimeType: (opts && opts.mimeType) || 'audio/webm',
        set ondataavailable(fn) { onData = fn; },
        set onstop(fn) { onStop = fn; },
        start: vi.fn(function () { mockRecorder.state = 'recording'; }),
        pause: vi.fn(function () { mockRecorder.state = 'paused'; }),
        resume: vi.fn(function () { mockRecorder.state = 'recording'; }),
        stop: vi.fn(function () { mockRecorder.state = 'inactive'; if (onStop) setTimeout(() => onStop(), 0); }),
      };
      return mockRecorder;
    };
    /** @type {any} */ (globalThis.MediaRecorder).isTypeSupported = (/** @type {string} */ m) => (supported || ['audio/webm;codecs=opus']).indexOf(m) >= 0;
    const mockAnalyser = { fftSize: 0, frequencyBinCount: 128, getByteTimeDomainData: vi.fn() };
    const mockSource = { connect: vi.fn() };
    const mockClose = vi.fn();
    W().AudioContext = function () {
      /** @type {any} */ (this).createMediaStreamSource = vi.fn(() => mockSource);
      /** @type {any} */ (this).createAnalyser = vi.fn(() => mockAnalyser);
      /** @type {any} */ (this).close = mockClose;
    };
    return {
      get recorder() { return mockRecorder; },
      get onData() { return onData; },
      get onStop() { return onStop; },
      mockTracks, mockStream, mockAnalyser, mockSource, mockClose,
    };
  }

  async function grantMic() {
    bridge.requestMicPermission();
    await flush();
  }

  it('requestMicPermission with no listener installed is a silent no-op', async () => {
    await loadWeb();
    delete /** @type {any} */ (globalThis.navigator).mediaDevices;
    delete W().__onMicPermissionResult;
    expect(() => bridge.requestMicPermission()).not.toThrow();
  });

  it('nativeRecordStart returns error:no-MediaRecorder when the constructor is absent', async () => {
    setupRecording();
    await loadWeb();
    delete /** @type {any} */ (globalThis).MediaRecorder;
    expect(bridge.nativeRecordStart()).toBe('error:no-MediaRecorder');
  });

  it('nativeRecordStart returns error:<value> when the MediaRecorder constructor throws message-less', async () => {
    const rec = setupRecording();
    await loadWeb();
    await grantMic();
    /** @type {any} */ (globalThis).MediaRecorder = function () { throw 'ctor boom'; };
    /** @type {any} */ (globalThis.MediaRecorder).isTypeSupported = (/** @type {string} */ m) => m === 'audio/webm;codecs=opus';
    expect(bridge.nativeRecordStart()).toBe('error:ctor boom');
    expect(rec.mockTracks[0].stop).toHaveBeenCalled();
  });

  it('an empty ondataavailable (null data / zero-size data) pushes no chunk', async () => {
    const rec = setupRecording();
    await loadWeb();
    const completeCb = vi.fn();
    W().__onNativeRecordingComplete = completeCb;
    await grantMic();
    expect(bridge.nativeRecordStart()).toBe('ok');
    if (rec.onData) rec.onData({ data: null });
    if (rec.onData) rec.onData({ data: { size: 0 } });
    bridge.nativeRecordStop();
    await vi.waitFor(() => expect(completeCb).toHaveBeenCalledTimes(1), { timeout: 1000 });
    expect(completeCb.mock.calls[0][3].size).toBe(0);
  });

  it('an onstop after a failed start takes the || mime fallback (mime was cleared)', async () => {
    const rec = setupRecording();
    await loadWeb();
    const completeCb = vi.fn();
    W().__onNativeRecordingComplete = completeCb;
    await grantMic();
    const Real = /** @type {any} */ (globalThis).MediaRecorder;
    /** @type {any} */ (globalThis).MediaRecorder = function (/** @type {any} */ stream, /** @type {any} */ opts) {
      const r = new Real(stream, opts);
      r.start = vi.fn(() => { throw new Error('track ended'); });
      return r;
    };
    /** @type {any} */ (globalThis.MediaRecorder).isTypeSupported = Real.isTypeSupported;
    expect(bridge.nativeRecordStart()).toBe('error:track ended');
    expect(typeof rec.onStop).toBe('function');
    rec.onStop();
    expect(completeCb).toHaveBeenCalledTimes(1);
    expect(completeCb.mock.calls[0][2]).toBe('audio/webm;codecs=opus');
  });

  it('nativeRecordStart falls back to webkitAudioContext when AudioContext is absent', async () => {
    const rec = setupRecording();
    await loadWeb();
    await grantMic();
    const RealAudio = W().AudioContext;
    delete W().AudioContext;
    W().webkitAudioContext = RealAudio;
    try {
      expect(bridge.nativeRecordStart()).toBe('ok');
      expect(rec.mockAnalyser.fftSize).toBe(256);
    } finally {
      delete W().webkitAudioContext;
    }
  });

  it('nativeRecordStart returns error:<value> when start() throws message-less', async () => {
    setupRecording();
    await loadWeb();
    await grantMic();
    const Real = /** @type {any} */ (globalThis).MediaRecorder;
    /** @type {any} */ (globalThis).MediaRecorder = function (/** @type {any} */ stream, /** @type {any} */ opts) {
      const r = new Real(stream, opts);
      r.start = vi.fn(() => { throw 'start boom'; });
      return r;
    };
    /** @type {any} */ (globalThis.MediaRecorder).isTypeSupported = Real.isTypeSupported;
    expect(bridge.nativeRecordStart()).toBe('error:start boom');
  });

  it('nativeRecordPause returns error:<value> when pause() throws message-less', async () => {
    const rec = setupRecording();
    await loadWeb();
    await grantMic();
    expect(bridge.nativeRecordStart()).toBe('ok');
    rec.recorder.pause.mockImplementation(() => { throw 'pause boom'; });
    expect(bridge.nativeRecordPause()).toBe('error:pause boom');
  });

  it('nativeRecordResume returns error:<value> when resume() throws message-less', async () => {
    const rec = setupRecording();
    await loadWeb();
    await grantMic();
    expect(bridge.nativeRecordStart()).toBe('ok');
    expect(bridge.nativeRecordPause()).toBe('ok');
    rec.recorder.resume.mockImplementation(() => { throw 'resume boom'; });
    expect(bridge.nativeRecordResume()).toBe('error:resume boom');
  });

  it('nativeRecordStop with no recorder is a silent no-op', async () => {
    await loadWeb();
    expect(bridge.nativeRecordStop()).toBeUndefined();
  });

  it('nativeRecordStop while paused skips the duration accumulate and still fires the callback', async () => {
    setupRecording();
    await loadWeb();
    const completeCb = vi.fn();
    W().__onNativeRecordingComplete = completeCb;
    await grantMic();
    expect(bridge.nativeRecordStart()).toBe('ok');
    expect(bridge.nativeRecordPause()).toBe('ok');
    bridge.nativeRecordStop();
    await vi.waitFor(() => expect(completeCb).toHaveBeenCalledTimes(1), { timeout: 1000 });
    expect(typeof completeCb.mock.calls[0][1]).toBe('number');
  });

  it('nativeRecordCancel with an inactive recorder skips stop() but still cleans up', async () => {
    const rec = setupRecording();
    await loadWeb();
    await grantMic();
    expect(bridge.nativeRecordStart()).toBe('ok');
    rec.recorder.state = 'inactive';
    bridge.nativeRecordCancel();
    expect(rec.recorder.stop).not.toHaveBeenCalled();
    expect(rec.mockTracks[0].stop).toHaveBeenCalled();
  });

  it('a throwing __onNativeRecordingComplete consumer is warned about, not thrown', async () => {
    const rec = setupRecording();
    await loadWeb();
    W().__onNativeRecordingComplete = () => { throw new Error('consumer boom'); };
    await grantMic();
    expect(bridge.nativeRecordStart()).toBe('ok');
    if (rec.onData) rec.onData({ data: new Blob(['x'], { type: 'audio/webm' }) });
    bridge.nativeRecordStop();
    await vi.waitFor(() => expect(warnSpy).toHaveBeenCalledTimes(1), { timeout: 1000 });
    expect(warnSpy.mock.calls[0][1]).toBe('consumer boom');
  });

  it('a message-less throwing consumer is warned about with the thrown value', async () => {
    setupRecording();
    await loadWeb();
    W().__onNativeRecordingComplete = () => { throw 'consumer string'; };
    await grantMic();
    expect(bridge.nativeRecordStart()).toBe('ok');
    bridge.nativeRecordStop();
    await vi.waitFor(() => expect(warnSpy).toHaveBeenCalledTimes(1), { timeout: 1000 });
    expect(warnSpy.mock.calls[0][1]).toBe('consumer string');
  });

  it('a throwing consumer with console.warn absent is swallowed silently', async () => {
    setupRecording();
    await loadWeb();
    W().__onNativeRecordingComplete = () => { throw new Error('consumer boom'); };
    await grantMic();
    expect(bridge.nativeRecordStart()).toBe('ok');
    const origWarn = console.warn;
    /** @type {any} */ (console).warn = undefined;
    try {
      bridge.nativeRecordStop();
      await new Promise((r) => setTimeout(r, 10));
    } finally {
      console.warn = origWarn;
    }
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
