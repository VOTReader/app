/* useSettings — the settings container hook: defaults + migration merge,
   the body-class/CSS-var/PlatformBridge mirror effect, and the SEC-3
   font-scale clamp.
   ─────────────────────────────────────────────────────────────────────
   This hook is a trust boundary: settings are restorable wholesale from
   an imported .votbak, so every value must be treated as hostile. The
   clamp matrix below RED-proves the SEC-3 guard — reverting :199 to the
   old Math.min(1.6, …) cap, or dropping the Number.isFinite branch,
   fails it.
   PlatformBridge is mocked (native mirror is a call-contract assertion);
   the DOM side (body classes, #custom-fonts, CSS vars) is real jsdom. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, render, act } from '@testing-library/react';

vi.mock('../utils/platform-bridge.js', () => ({
  PlatformBridge: {
    setLightStatusBar: vi.fn(),
    setKeepScreenOn: vi.fn(),
  },
}));
import { PlatformBridge } from '../utils/platform-bridge.js';
/** What had changed by the time the line was measured again. */
const held = vi.hoisted(() => /** @type {any[]} */ ([]));
vi.mock('../utils/keep-line.js', async (real) => ({ .../** @type {any} */ (await real()), keepReadersLine: (/** @type {() => void} */ change) => {
  change();
  held.push([document.documentElement.style.getPropertyValue('--font-scale'), document.documentElement.classList.contains('vot-large-text')]);
} }));

// The hook reads GARDEN_DEFAULT_TIER as a bare window global (bundle-d).
/** @type {any} */ (globalThis).GARDEN_DEFAULT_TIER = 2;

import { useSettings, withoutRetired } from './use-settings.js';

/** Render the hook with props, defaulting to a fresh first launch. */
function mount({ savedSettings = null, theme = 'dark' } = {}) {
  return renderHook(
    (props) => useSettings(props),
    { initialProps: { savedSettings, theme } }
  );
}

beforeEach(() => {
  // Fresh #custom-fonts style element per test — the effect flips .disabled.
  const style = document.createElement('style');
  style.id = 'custom-fonts';
  document.head.appendChild(style);
});

afterEach(() => {
  document.getElementById('custom-fonts')?.remove();
  document.body.className = '';
  document.documentElement.style.cssText = '';
  vi.clearAllMocks();
});

describe('useSettings — defaults + migration', () => {
  it('saved settings override defaults', () => {
    const { result } = mount({ savedSettings: { translation: 'kjv', keepScreenOn: false } });
    expect(result.current.settings.translation).toBe('kjv');
    expect(result.current.settings.keepScreenOn).toBe(false);
    // untouched defaults survive
    expect(result.current.settings.markAsRead).toBe(true);
  });

  it('migrates old showChrome:false into both new masters', () => {
    const { result } = mount({ savedSettings: { showChrome: false } });
    expect(result.current.settings.showChapterTitle).toBe(false);
    expect(result.current.settings.showSectionHeadings).toBe(false);
  });
});

/* Settings hunt (2026-11-04): the two legacy chrome keys were translated on EVERY boot and never removed.
   The first boot persists the whole merged settings object, legacy key included, so `...migrated` put
   Chapter Titles and Section Headings back off at each reload: a reader whose old profile had
   showChrome:false could turn them on and see them gone again after the next launch. */
describe('useSettings — the translations in a reader’s lists (shownTranslations)', () => {
  const read = (/** @type {any} */ savedSettings) => mount({ savedSettings }).result.current.settings;
  beforeEach(() => vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'nkjv', recommended: true }, { id: 'web' }, { id: 'kjv', recommended: true }]));
  afterEach(() => vi.unstubAllGlobals());

  it('whoever has a library keeps his: one that says nothing of them stays so, which is all of them', () => {
    expect('shownTranslations' in read({ translation: 'web' })).toBe(false);
    expect('shownTranslations' in read({})).toBe(false);
    expect(read({ shownTranslations: ['nkjv', 'web'] }).shownTranslations).toEqual(['nkjv', 'web']);
    expect(read({ shownTranslations: 'all' }).shownTranslations).toBe('all');
  });
});

describe('useSettings — the legacy chrome keys translate once', () => {
  /** One launch: mount on what the last launch saved, let the reader act, return what this one saves. */
  function launch(saved, act_ = null) {
    const { result, unmount } = mount({ savedSettings: saved });
    if (act_) act(() => act_(result.current));
    const persisted = JSON.parse(JSON.stringify(result.current.settings));
    unmount();
    return persisted;
  }

  it('Chapter Titles and Section Headings turned back on stay on across a reload (showChrome:false profile)', () => {
    const first = launch({ showChrome: false });
    expect(first.showChapterTitle).toBe(false);
    expect(first.showSectionHeadings).toBe(false);
    const second = launch(first, (r) => { r.toggleSetting('showChapterTitle'); r.toggleSetting('showSectionHeadings'); });
    expect(second.showChapterTitle).toBe(true);
    const third = launch(second);
    expect(third.showChapterTitle).toBe(true);
    expect(third.showSectionHeadings).toBe(true);
  });

  it('a key the reader set themselves is never overwritten by a legacy key still in the profile', () => {
    const s = launch({ showChrome: false, showChapterTitle: true, showSectionHeadings: true,
      touched: { showChapterTitle: true, showSectionHeadings: true } });
    expect(s.showChapterTitle).toBe(true);
    expect(s.showSectionHeadings).toBe(true);
  });
});

/* Settings hunt (2026-11-04): keys no code reads any more used to ride in every profile forever. */
describe('useSettings — retired keys leave the profile', () => {
  it('the Study Bible\'s own recording, once kept as the voice of the Bible, gives way to the default (matthew-3)', () => {
    expect([withoutRetired({ bibleAudio: 'tsot-matthew' }), withoutRetired({ bibleAudio: 'wop-nkjv' })]).toEqual([{}, { bibleAudio: 'wop-nkjv' }]);
  });

  it('a translation that is in no line any more (index.html) is the NKJV again; one that is stays, and without the list nothing is judged', () => {
    const read = (translation) => renderHook(() => useSettings({ savedSettings: { ...(translation && { translation }) }, theme: 'dark' })).result.current.settings.translation;
    expect(read('gnv')).toBe('gnv');
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'nkjv' }, { id: 'web' }]);
    try { expect([read('web'), read('gnv'), read(undefined)]).toEqual(['web', 'nkjv', 'nkjv']); } finally { vi.unstubAllGlobals(); }
  });
});

describe('useSettings — mutators', () => {
  it('a Bible picked after another keeps which one it was, for the Septuagint\u2019s New Testament; the Septuagint and the Greek are no such Bible', () => {
    const { result } = mount();
    const pick = (code) => { act(() => result.current.updateSetting('translation', code)); return result.current.settings.bibleBefore; };
    expect([pick('kjv'), pick('lxx'), pick('orig'), pick('lxx'), pick('bsb'), pick('lxx')]).toEqual(['nkjv', 'kjv', 'kjv', 'kjv', 'kjv', 'bsb']);
    act(() => result.current.updateSetting('arrowLayout', 'split'));
    expect(result.current.settings.bibleBefore).toBe('bsb');
  });
});

describe('useSettings — body-class mirror', () => {
  const cls = () => document.body.classList;

  it('theme drives .light and re-renders track it', () => {
    const { rerender } = mount({ theme: 'dark' });
    expect(cls().contains('light')).toBe(false);
    rerender({ savedSettings: null, theme: 'light' });
    expect(cls().contains('light')).toBe(true);
  });

  /* Settings hunt (2026-11-04): the mirror ran as a PASSIVE effect, i.e. after the App's first paint.
     The body classes decide what that paint shows: arrows-off takes the arrows off the words, vot-large-text re-lays the large sizes. So each launch painted the default bar and arrows first,
     and the scroll restore (a layout effect later in App) measured that wrong page. Probe: a layout
     effect after useSettings in the same component, which runs before any passive effect. */
  it('the classes are on before the first paint (a later layout effect already sees them)', () => {
    /** @type {Record<string, boolean>} */ const seen = {};
    function Probe() {
      useSettings({ savedSettings: { arrowLayout: 'off', fontScale: '2', showScrollNotch: true }, theme: 'light' });
      React.useLayoutEffect(() => {
        seen.arrowsOff = cls().contains('arrows-off');
        seen.notch = cls().contains('scroll-notch');
        seen.light = cls().contains('light');
        seen.large = document.documentElement.classList.contains('vot-large-text');
        seen.scale = document.documentElement.style.getPropertyValue('--font-scale') === '2';
      }, []);
      return null;
    }
    render(React.createElement(Probe));
    expect(seen).toEqual({ arrowsOff: true, notch: true, light: true, large: true, scale: true });
  });
});

describe('useSettings — SEC-3 font-scale clamp (hostile .votbak values)', () => {
  const scaleVar = () => document.documentElement.style.getPropertyValue('--font-scale');

  it.each([
    ['1',    '1'],    // default
    ['1.5',  '1.5'],  // legacy 4-step value passes through
    ['2.5',  '2.5'],  // 300%-era in-range value
    ['3',    '3'],    // cap value exact
    ['9',    '3'],    // over cap clamps DOWN (RED: Math.min(1.6,…) fails here)
    ['0.5',  '0.8'],  // under floor clamps UP
    ['-2',   '0.8'],  // negative clamps to floor
    ['abc',  '1'],    // NaN degrades to 1 (RED: dropping isFinite fails here)
    ['',     '1'],    // empty string degrades to 1
  ])('fontScale %j lands --font-scale %j', (input, expected) => {
    mount({ savedSettings: { fontScale: input } });
    expect(scaleVar()).toBe(expected);
  });

  // 12-26: at 360 px and 150 % (a size Android offers) "Testamen / t", a cut column, a button outside its card
  it.each([[360, 780, '1.5', true], [360, 780, '1.4', false], [780, 360, '1.5', true], [390, 844, '1.7', true], [390, 844, '1.6', false], [412, 915, '1.7', false], [412, 915, '1.8', true], [820, 1180, '1.7', false], [1920, 1080, '1.7', false]])(
    'a screen of %i x %i at %s: laid out for large text %j', (w, h, input, on) => {
      vi.stubGlobal('screen', { width: w, height: h });
      try {
        mount({ savedSettings: { fontScale: input } });
        expect(document.documentElement.classList.contains('vot-large-text')).toBe(on);
      } finally { vi.unstubAllGlobals(); }
    });
});

describe('useSettings — reading-font routing', () => {
  const fontsEl = () => /** @type {HTMLStyleElement} */ (document.getElementById('custom-fonts'));
  const bodyVar = () => document.documentElement.style.getPropertyValue('--font-body');

  it('a registry font enables the block and routes --font-body', () => {
    mount({ savedSettings: { fontStyle: 'cardo' } });
    expect(fontsEl().disabled).toBe(false);
    expect(bodyVar()).toContain('Cardo');
  });

  it("an unknown id (newer-version backup) reads in the app's own face", () => {
    mount({ savedSettings: { fontStyle: 'font-from-the-future' } });
    expect(fontsEl().disabled).toBe(false);
    expect(bodyVar()).toBe("'Source Serif 4 Text', serif"); // readingFontCss fallback
  });
});

describe('useSettings — PlatformBridge mirror', () => {
  it('light theme → setLightStatusBar(true); dark → false', () => {
    mount({ theme: 'light' });
    expect(PlatformBridge.setLightStatusBar).toHaveBeenLastCalledWith(true);
    mount({ theme: 'dark' });
    expect(PlatformBridge.setLightStatusBar).toHaveBeenLastCalledWith(false);
  });
});

/* THE 2026-09-10 DEFAULT FLIPS ARE A MIGRATION, NOT A NEW LITERAL (Corbin: "make surprise me
   dice button and reading dot on by default"). A default that changes in the defaults block
   reaches nobody who has opened the app before: the first boot persists the WHOLE merged
   settings object into vot-state (use-persisted-state.js, prev === null → immediate write), and
   `...savedS` puts those bytes back over any new default on every boot after. So every existing
   profile carries showSurpriseButton:false as a SAVED value whether or not the reader ever
   touched it. The flip therefore runs as a round keyed on `defaultsRev`: a key still at its OLD
   default that the reader never set (`touched`) takes the new one, once; an explicit choice is
   never overwritten. Nothing recorded `touched` before tonight, so for older profiles "switched
   off" and "never touched" are the same bytes and both flip — stated, not hidden. */
/** How many default-flip rounds have shipped: a booted profile is stamped with it. */
const ROUNDS = 4;

describe('useSettings — the 2026-09-10 default flips reach every profile that never chose', () => {
  // showReadingDot left the round with the three tabs (2026-11-10): its own case is at the end of this block.
  const FLIPPED = { showSurpriseButton: true, autoScrollNext: true };

  it('a profile saved before tonight, still carrying the OLD defaults, is flipped once and stamped; nothing else moves', () => {
    const s = mount({ savedSettings: { showSurpriseButton: false, showReadingDot: false, autoScrollNext: false, translation: 'kjv', autoScroll: false } }).result.current.settings;
    for (const [k, v] of Object.entries(FLIPPED)) expect(s[k], k).toBe(v);
    expect(s.defaultsRev).toBe(ROUNDS);
    expect(s.translation).toBe('kjv');
    expect(s.autoScroll).toBe(false);
  });

  it("an OFF the reader chose (touched) keeps OFF across the flip; the untouched sibling still flips", () => {
    const s = mount({ savedSettings: { showSurpriseButton: false, autoScrollNext: false, touched: { showSurpriseButton: true } } }).result.current.settings;
    expect(s.showSurpriseButton).toBe(false);
    expect(s.autoScrollNext).toBe(true);
    expect(s.touched).toEqual({ showSurpriseButton: true });
  });

  /* The next two are green on the code BEFORE the flip (nothing flips, so nothing over-flips);
     they exist to go red if a round ever ignores the stamp or rewrites a value already at the
     new default. Their teeth are the bite, not the RED. */
  it('the round runs once: a stamped profile is never re-flipped, touched record or not', () => {
    const s = mount({ savedSettings: { defaultsRev: 1, showSurpriseButton: false } }).result.current.settings;
    expect(s.showSurpriseButton).toBe(false);
    expect(s.defaultsRev).toBe(ROUNDS);
  });

  it('flipped, switched off by the reader, saved, booted again: still off, and the sibling still on', () => {
    const first = mount();
    act(() => first.result.current.toggleSetting('showSurpriseButton'));
    // What vot-state carries between the two boots — a JSON round trip, as IDB's structured clone is.
    const saved = JSON.parse(JSON.stringify(first.result.current.settings));
    const s = mount({ savedSettings: saved }).result.current.settings;
    expect(s.showSurpriseButton).toBe(false);
    expect(s.autoScrollNext).toBe(true);
    expect(s.defaultsRev).toBe(ROUNDS);
  });
});

/* Round 2 (share-fn, Corbin 2026-10-25: "Make the share settings in VOTReader share the website
   link the default one"). Share Includes was 'app' for everyone since cp3 (09-27) and every
   profile saved it; it moves to 'site' unless the reader picked App Link (touched). */
describe('useSettings — the 2026-10-25 flip made the website link the default for Share, and round 4 took it back', () => {
  it('a reader who chose App Link keeps it', () => {
    const s = mount({ savedSettings: { shareLink: 'app', defaultsRev: 1, touched: { shareLink: true } } }).result.current.settings;
    expect(s.shareLink).toBe('app');
  });
});

/* Round 3 (the look, 2026-12-22): the reading text's own default moves from the phone's serif to Source Serif 4, the
   interface's face, so a page is one family. Only a reader who never picked moves: "classic" picked by hand (touched) and
   every other font stay. Picks are recorded since round 1; a pick of System Serif older than that reads as the default. */
describe("useSettings — the 2026-12-22 flip makes the app's own face the reading font's default", () => {
  const font = (savedSettings) => mount({ savedSettings }).result.current.settings.fontStyle;
  it('a saved profile that never picked (classic, no touched record) moves, once', () => {
    expect(font({ fontStyle: 'classic', defaultsRev: 2, translation: 'kjv' })).toBe('source-serif-4');
    expect(font({ translation: 'kjv', defaultsRev: 2 })).toBe('source-serif-4');
    expect(font({ fontStyle: 'classic', defaultsRev: 3 })).toBe('classic');
  });
  it('a reader who picked System Serif keeps it', () => {
    expect(font({ fontStyle: 'classic', defaultsRev: 2, touched: { fontStyle: true } })).toBe('classic');
  });
});

/* Round 4 (Corbin 2026-12-29): Share points to the app and opens at the shared words by
   default; a reader who picked the website / switched the highlight off keeps that. A copy
   "should still simply point to TVOT proper": it has two settings of its own since. */
describe('useSettings — the 2026-12-29 flip makes Share open the app at the shared words', () => {
  const s = (savedSettings) => mount({ savedSettings }).result.current.settings;
  const link = (/** @type {any} */ x) => ['shareLink', 'linkHighlight', 'shareScripture', 'copyLink', 'copyHighlight'].map((k) => x[k]);
  it('what he picked for a verse stays: only the reference, if that is his own choice', () => {
    expect(s({ shareScripture: 'reference', defaultsRev: 3, touched: { shareScripture: true } }).shareScripture).toBe('reference');
    for (const own of ['translation', 'none']) expect(s({ shareScripture: own, defaultsRev: 3 }).shareScripture).toBe(own);
  });
  it('his copies stay as he set them while Copy and Share had one setting, and only then', () => {
    const touched = { shareLink: true, linkHighlight: true };
    expect(link(s({ shareLink: 'app', linkHighlight: true, defaultsRev: 3, touched })).slice(3)).toEqual(['app', true]);
    expect(link(s({ shareLink: 'app', linkHighlight: false, defaultsRev: 3, touched: { shareLink: true } }))).toEqual(['app', true, 'link', 'app', false]);
    expect(link(s({ shareLink: 'site', linkHighlight: false, defaultsRev: 3, touched })).slice(3)).toEqual(['site', false]);
    expect(link(s({ shareLink: 'app', linkHighlight: true, defaultsRev: 3 })).slice(3), 'nobody chose it').toEqual(['site', false]);
    // afterwards each is its own: a share set to the app moves no copy
    expect(link(s({ shareLink: 'app', linkHighlight: true, copyLink: 'site', copyHighlight: false, defaultsRev: ROUNDS, touched })).slice(3)).toEqual(['site', false]);
  });
  it('a reader who picked the website and highlight off keeps both', () => {
    const got = s({ shareLink: 'site', linkHighlight: false, defaultsRev: 3, touched: { shareLink: true, linkHighlight: true } });
    expect(got.shareLink).toBe('site');
    expect(got.linkHighlight).toBe(false);
  });
});

describe("useSettings — #24 the first Text size follows the phone's font size", () => {
  const scaleVar = () => document.documentElement.style.getPropertyValue('--font-scale');
  afterEach(() => { delete window.AndroidBridge; });

  it.each([[1, '1'], [1.3, '1.3'], [2, '2'], [1.15, '1.2'], [5, '3']])(
    'a first run on a phone at %j starts at fontScale %j', (phone, want) => {
      window.AndroidBridge = { getFontScale: () => phone };
      const { result } = mount({ savedSettings: null });
      expect(result.current.settings.fontScale).toBe(want);
      expect(scaleVar()).toBe(want);
    });

  it.each(['1', '0.9', '2.5'])('a profile that holds fontScale %j keeps it, whatever the phone says', (kept) => {
    window.AndroidBridge = { getFontScale: () => 1.3 };
    const { result } = mount({ savedSettings: { fontScale: kept } });
    expect(result.current.settings.fontScale).toBe(kept);
  });

  it("the seed is not a reader's choice: touched stays as it was, and the app's own control has the last word", () => {
    window.AndroidBridge = { getFontScale: () => 2 };
    const { result } = mount({ savedSettings: null });
    expect(result.current.settings.touched.fontScale).toBeUndefined();
    act(() => { result.current.updateSetting('fontScale', '1.1'); });
    expect(result.current.settings.fontScale).toBe('1.1');
  });
});
