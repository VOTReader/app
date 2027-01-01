/* The app's settings: the state, its two mutators, and the effect that mirrors them onto body classes and
   PlatformBridge. usePersistedState stores them in vot-state. The raw setter stays in here: a writer that skips
   `touched` would let a later change of a default overwrite the reader's choice.
   GARDEN_DEFAULT_TIER is a global of bundle-d. */

import { keepReadersLine } from '../utils/keep-line.js';
import { lineSpacingStep } from '../utils/line-spacing.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import { DEFAULT_READING_FONT, readingFontCss, askReadingFaces } from '../utils/reading-fonts.js';
import { phoneTextScale, seedTextScale } from '../utils/phone-text-scale.js';
import { recommendedTranslations } from '../utils/recommended-translations.js';

/**
 * Loosely typed, as it grows; each default is explained in the useState initializer.
 * @typedef {Record<string, any>} Settings
 */

/* A default changed after a reader's first start reaches nobody by itself: the first start stores the WHOLE merged
   object, and `...savedS` puts it back over any new default. So a change is a ROUND: append-only, counted by
   `defaultsRev`. A key flips only if it still has the OLD default and the reader never set it (`touched`). Before round
   1 nothing recorded `touched`, so there "switched off" and "never touched" look the same, and both flip.
   @type {ReadonlyArray<Readonly<Record<string, any[]>>>}  key → [old default, new default] */
const DEFAULT_FLIPS = Object.freeze([
  // showReadingDot is no longer in round 1: it is off by default now, and a profile without a value must not get `true`
  // here.
  Object.freeze({ showSurpriseButton: [false, true], autoScrollNext: [false, true] }),
  Object.freeze({ shareLink: ['app', 'site'] }),
  // The app's own face in place of the phone's serif. Who picked System Serif is `touched` and keeps it.
  Object.freeze({ fontStyle: ['classic', DEFAULT_READING_FONT] }),
  Object.freeze({ shareLink: ['site', 'app'], linkHighlight: [false, true], shareScripture: ['reference', 'link'] }),
]);

/** The text scale from which the app lays out for large text (the root class vot-large-text). */
export const LARGE_TEXT_SCALE = 1.8;
/**
 * ... and on a narrow phone sooner: 180 % was measured at 412 px wide, and 360 px has no more room at 150 %. By the
 * narrow side, so turning it changes nothing.
 * index.html's page for a shared link reckons the same.
 */
export const largeTextFrom = () => Math.min(LARGE_TEXT_SCALE, (Math.min(screen.width, screen.height) || 999) / 240);

/* Keys no code reads any more, dropped as the settings load, or `...savedS` would carry them into every backup as if
   they were a choice. A key used again for a new setting must leave this list first. The search's own old keys are left
   as they are.
   @type {ReadonlyArray<string>} */
export const RETIRED_SETTINGS = Object.freeze([
  'showChrome', 'showChapterSummary',                       // translated by legacyChromeFor, then dropped
  'haptic',
  'trueBlack',
  'showProgressBar',
  'backupReminder', 'lastExportAt', 'lastBackupRemindedAt',
  'compactTopBar', 'showThemeBtn', 'historyInNav', 'showSettingsGear', // the three tabs drew one bar whatever they said
  'scriptureLayout',                                         // the Bible's page is one page now
]);

/**
 * `s` without the RETIRED_SETTINGS keys. Mutates and returns it (the useState initializer's fresh object).
 * @param {Record<string, any>} s
 * @returns {Record<string, any>}
 */
export function withoutRetired(s) {
  for (const key of RETIRED_SETTINGS) delete s[key];
  if (s.bibleAudio === 'tsot-matthew') delete s.bibleAudio;   // the study's own recording, no voice of the Bible: the default again
  if (typeof TRANSLATION_OPTIONS !== 'undefined' && s.translation && !TRANSLATION_OPTIONS.some((o) => o.id === s.translation)) s.translation = 'nkjv';   // taken out of the app
  return s;
}

/**
 * The two old chrome keys as what they became: showChrome:false → Chapter Titles and Section Headings off;
 * showChapterSummary:false → Chapter Titles off. Never over a key the reader set (`touched`). RETIRED_SETTINGS then
 * drops them, so this happens once.
 * @param {Record<string, any>} savedS
 * @returns {Record<string, any>}
 */
export function legacyChromeFor(savedS) {
  const touched = (savedS.touched && typeof savedS.touched === 'object') ? savedS.touched : {};
  /** @type {Record<string, any>} */
  const out = {};
  const off = (/** @type {string} */ key) => { if (!touched[key]) out[key] = false; };
  if (savedS.showChrome === false) { off('showChapterTitle'); off('showSectionHeadings'); }
  if (savedS.showChapterSummary === false) off('showChapterTitle');
  return out;
}

/**
 * What a saved profile still owes of the rounds: `{ key: newDefault }` for every key still at its OLD default that the
 * reader never set, and the stamp. A choice that is neither default stays.
 * @param {Record<string, any>} savedS
 * @param {ReadonlyArray<Readonly<Record<string, any[]>>>} [flips]  key → [old default, new default]
 * @returns {Record<string, any>}
 */
export function defaultFlipsFor(savedS, flips = DEFAULT_FLIPS) {
  const touched = (savedS.touched && typeof savedS.touched === 'object') ? savedS.touched : {};
  const out = {};
  for (let i = Number(savedS.defaultsRev) || 0; i < flips.length; i++) {
    for (const [key, [from, to]] of Object.entries(flips[i])) {
      // As the earlier rounds of this pass left it: round 4 takes back what round 2 did.
      const cur = key in out ? out[key] : savedS[key];
      if (!touched[key] && (!(key in savedS) || cur === from)) out[key] = to;
    }
  }
  out.defaultsRev = flips.length;
  return out;
}

/**
 * Until round 4 a copy's link had Share's two settings. Where he had chosen one of them himself, his copies stay as he set them.
 * @param {Record<string, any>} savedS
 * @returns {Record<string, any>}
 */
export function copyLinkFor(savedS) {
  const touched = (savedS.touched && typeof savedS.touched === 'object') ? savedS.touched : {};
  if ('copyLink' in savedS) return {};
  return { ...(touched.shareLink && savedS.shareLink === 'app' && { copyLink: 'app' }), ...(touched.linkHighlight && savedS.linkHighlight && { copyHighlight: true }) };
}

/**
 * Stored by usePersistedState.
 * @param {{ savedSettings: Settings | null | undefined, theme: string }} args
 * @returns {{
 * settings: Settings,
 * toggleSetting: (key: string) => void,
 * updateSetting: (key: string, val: any) => void
 * }}
 */
export function useSettings({ savedSettings, theme }) {
  // ── State ──────────────────────────────────────────────────────────────
  const [settings, setSettings] = React.useState(() => {
    const savedS = savedSettings || {};
    // Never over a key the reader set, and the old keys leave below (RETIRED_SETTINGS), or his choice would be undone
    // at each start.
    const migrated = legacyChromeFor(savedS);
    // Default flips (DEFAULT_FLIPS above): every round this profile has not been through.
    Object.assign(migrated, defaultFlipsFor(savedS), copyLinkFor(savedS));
    // A profile that never had a Text size starts from the phone's (utils/phone-text-scale.js). Not `touched`: it is
    // only where he starts.
    const phoneSeed = savedS.fontScale === undefined ? seedTextScale(phoneTextScale()) : null;
    if (phoneSeed) migrated.fontScale = phoneSeed;
    return withoutRetired({
      showReadingDot: false, showSurpriseButton: true, markAsRead: true,
      // The keys the reader set through the two mutators — a flip never overwrites one of these.
      touched: {},
      searchUseStopWords: true,
      searchCorpus: 'all', // 'all' | 'scriptures' | 'volumes'
      keepScreenOn: true,
      gardenTier: GARDEN_DEFAULT_TIER,
      translation: "nkjv", restoredNames: true, fontStyle: DEFAULT_READING_FONT,
      // A new reader's lists begin with the recommended translations. A library that says nothing of them (an older
      // backup) has all of them (data/translations.js tellShown).
      ...(savedSettings ? {} : { shownTranslations: recommendedTranslations() }),
      // The Bible's recording, a key of BIBLE_AUDIO_EDITIONS (utils/audio-track.js); 'off' or an unknown one hides
      // Listen.
      bibleAudio: "brm-kjv",
      // The letters' voice: 'auto' is the manifest's own pick, a code of AUDIO_READERS is used where a letter has a
      // reading by that reader.
      letterReader: "auto",
      showChapterTitle: true, showSectionHeadings: true, showInlineEchoes: true,
      // Fullscreen gesture is on by default. The hint count is deliberately
      // persisted so the brief teaching toast stops after a few uses.
      doubleTapFullscreen: true, fullscreenHintCount: 0,
      // A tap on a verse chooses it and raises its sheet (ui/sheets/verse-tap.js); a hold does either way (Corbin 2026-12-22).
      tapVerse: true,
      tabsEnabled: true,
      searchEnabled: true, historyEnabled: true,
      // On. Every default of a switch is written out here, as toggleSetting negates the STORED value: without one the
      // first tap does nothing.
      searchSynonyms: true,
      showBookmarkNav: true,
      // Sharing (utils/share-ending.js), set apart for Share and for Copy: the link ('app' | 'site'), whether it opens
      // at the words, and what is added after a verse and after a letter's words.
      shareLink: "app", linkHighlight: true, copyLink: "site", copyHighlight: false,
      copyScripture: "reference", copyLetters: "link", shareScripture: "link", shareLetters: "link",
      showScrollNotch: true,
      // Settings › Reading progress › Answers progress (AOGCG, 2026-10-22): the Answers landing's ticks,
      // "N read" counts and Continue row. A new key, so every profile starts on, as the row says.
      answersReadingPath: true,
      arrowLayout: "off", // "split" | "right" | "left" | "nav" | "off"
      fontScale: "1", // WL1 — text-size multiplier, a continuous 0.8–3 (the Settings slider); drives --font-scale on <html>
      lineSpacing: "normal", // "compact" | "normal" | "roomy" (utils/line-spacing.js)
      bibleParagraphs: false, verseNumbers: true,   // a chapter of the Bible in paragraphs, its numbers in the line or left out
      twoBibles: false, secondBible: '',   // another Bible beside it on a wide page (ui/components/TwoBibles.jsx); '' is the KJV, or the NKJV
      redLetters: false, addedItalics: false, bibleNotes: false,   // what a printed Bible sets apart (ui/components/VersePrint.jsx)
      // The speed is in LINES PER MINUTE, never px/s: a larger text would change the reading pace. Auto-Continue is on,
      // as it means nothing until Auto-Scroll is.
      autoScroll: false,
      autoScrollLpm: "16",
      autoScrollNext: true,
      autoScrollEndMs: "2500",
      // Two keys, as they are two things: the light on the words, and the scrolling after them (under the lease in
      // hooks/use-autoscroll.js). readAlongHighlight off takes both.
      readAlongHighlight: true,
      readAlongFollow: true,
      audioTurnPage: true,
      googleBar: true,   // Chrome's "Tap to see search results" over the sheet (ui/sheets/google-bar.js)
      // "Hear it sung" and "Songs from this letter".
      showLetterSongs: true,
      // Download only on Wi-Fi.
      downloadWifiOnly: false,
      // Keep the next 3 ready.
      keepNextReady: false,
      // Keep what I star on this phone.
      keepStarred: false,
      // The player's skip buttons, in seconds.
      skipSeconds: 10,
      ...savedS,
      ...migrated // migration wins over stale saved values
    });
  });

  // Both record the key in `touched`, so that DEFAULT_FLIPS can tell a choice from a default.
  const touch = (prev, key) => ({ ...(prev.touched || {}), [key]: true });
  const toggleSetting = (key) => setSettings((prev) => ({ ...prev, [key]: !prev[key], touched: touch(prev, key) }));
  // The Bible he read before is the one the Septuagint's New Testament is read in (data/translations.js otherBible): one he reads both in.
  const updateSetting = (key, val) => setSettings((prev) => ({ ...prev, [key]: val, touched: touch(prev, key),
    ...(key === 'translation' && !/lxx|orig/.test(prev.translation) && { bibleBefore: prev.translation }) }));

  // A LAYOUT effect, so the classes are on for the first paint and before useScrollMemory's restore measures the page.
  // index.html's boot script sets what can be set before React (theme, font, --font-scale).
  React.useLayoutEffect(() => {
    const root = document.documentElement, flag = (/** @type {string} */ name, /** @type {boolean} */ on) => document.body.classList.toggle(name, on);
    flag("light", theme === "light");
    flag("no-search", settings.searchEnabled === false);
    flag("no-history", settings.historyEnabled === false);
    flag("no-bookmark-nav", settings.showBookmarkNav === false);
    for (const side of ['right', 'left', 'nav', 'off']) flag("arrows-" + side, settings.arrowLayout === side);
    flag("scroll-notch", !!settings.showScrollNotch);
    // The reading font: any id of READING_FONTS, in --font-body, which app.css gives the reading text alone. "classic"
    // also turns the #custom-fonts block off, so its stack falls to the phone's serif. An unknown id (a newer backup)
    // reads in the default face.
    const customFontsEl = /** @type {HTMLStyleElement | null} */ (document.getElementById("custom-fonts"));
    if (customFontsEl) customFontsEl.disabled = settings.fontStyle === "classic";
    const _face = readingFontCss(settings.fontStyle);
    if (root.style.getPropertyValue("--font-body") !== _face) askReadingFaces(_face);
    root.style.setProperty("--font-body", _face);
    // The text size as --font-scale, which the root's font size is multiplied by (app.css "SESSION-4 TEXT-ONLY
    // SCALING"). Clamped to the slider's range, as a backup can bring any value.
    const _fs = parseFloat(String(settings.fontScale));
    const _fsSafe = Number.isFinite(_fs) ? Math.min(3, Math.max(0.8, _fs)) : 1;
    // A new size keeps the line being read where it was on the screen.
    const _fsNow = root.style.getPropertyValue("--font-scale") || "1";
    // One root class for the large sizes, set WITH the size: after it, the step over 180 % would move the page by
    // screens.
    const _setSize = () => {
      root.style.setProperty("--font-scale", String(_fsSafe));
      root.classList.toggle("vot-large-text", _fsSafe >= largeTextFrom());
    };
    if (_fsNow !== String(_fsSafe)) keepReadersLine(_setSize); else _setSize();
    const _space = lineSpacingStep(settings.lineSpacing);
    if (_space) keepReadersLine(_space);
    // On the web the status bar is CSS alone, and the screen is held on by navigator.wakeLock.
    PlatformBridge.setLightStatusBar(theme === "light");
  }, [theme, settings]);

  // Only when this setting itself changes: written again at every other one, it would drop the hold that autoscroll
  // takes for its run.
  const keepScreenOn = settings.keepScreenOn !== false;
  React.useLayoutEffect(() => {
    PlatformBridge.setKeepScreenOn(keepScreenOn);
  }, [keepScreenOn]);

  return { settings, toggleSetting, updateSetting };
}
