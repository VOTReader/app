/* ═══════════════════════════════════════════════════════════════════════
   useSettings — app settings state + mutators + body-class/AndroidBridge effect
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.

   OWNS:
     - settings state  (React.useState with migration initializer; initial
                        value merges saved settings + migration fixes over
                        the hardcoded defaults)
     - (the raw React setState stays INSIDE this hook, 2026-09-11: every writer outside it
                        went through the two mutators below except two that composed the object by
                        hand and so never recorded `touched` — the Garden tier and the Search corpus.
                        Handing the setter out is what let them exist; a writer that skips `touched`
                        makes a future default round overwrite the reader's choice.)
     - toggleSetting   (plain arrow fn: flips settings[key] boolean, records touched[key])
     - updateSetting   (plain arrow fn: sets settings[key] = val, records touched[key])
     - DEFAULT_FLIPS   (the rounds of default changes applied to profiles that never chose;
                        `defaultsRev` and `touched` ride inside settings — see the block above it)
     - body-class + platform-bridge LAYOUT effect (deps [theme, settings])
                        Mirrors theme + every settings flag that has a CSS
                        body-class or a platform-bridge call onto
                        document.body.classList and PlatformBridge, before
                        the paint (2026-11-04: it was passive, after it).
     - RETIRED_SETTINGS + legacyChromeFor — the keys no code reads any more,
                        dropped as the settings load (the two legacy chrome
                        keys translated first, once).

   DOES NOT OWN:
     - The vot-state PERSIST effect — it is usePersistedState (P6k+1). That
       effect is a composition-level persistence sink touching 8 values
       from 4 different subsystems (tabs, activeTabIdx, theme,
       lastReadChapters, lastReadLetterMap, activeReadKey, settings,
       readItems). It has no business inside a "settings" hook.
     - GARDEN_DEFAULT_TIER — a bare-name window global from bundle-d.js.
       Used as the gardenTier default inside the useState initializer.
       Accessed by bare name (no import, no param).

   PARAMS:
     savedSettings   — saved.settings from useSavedState in App() (may be
                       null / undefined on first launch). Passed explicitly
                       so the hook initialises React.useState with the
                       persisted value rather than re-reading localStorage.
     theme           — current theme string ("dark" | "light"); App()-local
                       useState. Required as a dep of the body-class effect
                       so the "light" body class toggles on theme changes.

   RETURNS: { settings, toggleSetting, updateSetting }

   STORAGE:
     None directly. settings rides along in the vot-state JSON written by
     usePersistedState (P6k+1) via the returned settings value.

   WINDOW: none — wires no window.__* handler bridges. The body-class
     layout effect calls PlatformBridge.setLightStatusBar / setKeepScreenOn —
     setLightStatusBar is a no-op on web; setKeepScreenOn uses
     navigator.wakeLock fire-and-forget per [[explicit-async-decision]].
   ═══════════════════════════════════════════════════════════════════════ */

import { keepReadersLine } from '../utils/keep-line.js';
import { lineSpacingStep } from '../utils/line-spacing.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import { DEFAULT_READING_FONT, readingFontCss, askReadingFaces } from '../utils/reading-fonts.js';
import { phoneTextScale, seedTextScale } from '../utils/phone-text-scale.js';
import { recommendedTranslations } from '../utils/recommended-translations.js';

/**
 * Settings object shape. Fields with stable defaults documented inline at
 * the useState initializer. Loosely-typed because the settings surface
 * grows over time and TS strictness would hurt more than it helps.
 *
 * @typedef {Record<string, any>} Settings
 */

/* A DEFAULT THAT CHANGES AFTER A READER'S FIRST BOOT REACHES NOBODY BY ITSELF. The first
   boot persists the WHOLE merged settings object into vot-state (usePersistedState writes
   it immediately, prev === null) and `...savedS` below puts those bytes back over any new
   default on every boot after — so every profile from before 2026-09-10 carries
   showSurpriseButton:false as a SAVED value whether or not the reader ever opened Settings.
   A flip is therefore a ROUND: one entry per change, append-only, keyed on `defaultsRev`
   (the last round a profile has been through, stamped into settings). A key flips only if
   it still reads the OLD default AND the reader never set it (`touched`, written by the
   two mutators). Nothing recorded `touched` before round 1, so for older profiles "switched
   off" and "never touched" are the same bytes and both flip — stated, not hidden; the reader
   switches off again in one tap and that choice is recorded. Round 1: Corbin, 2026-09-10,
   "make surprise me dice button and reading dot on by default"; Auto-Continue with them
   (only reachable once Auto-Scroll is on, i.e. once the reader asked for hands-free).
   Round 2: Corbin, 2026-10-25, "Make the share settings in VOTReader share the website link the
   default one": Share Includes moves from the app's link to the website's, for every reader who
   never picked one (a reader who chose App Link in Settings is touched and keeps it).
   Round 4: Corbin, 2026-12-29, "open at the words you shared and the VOTReader app ... these features should be
   default, copy pasting should still simply point to TVOT proper": Share gives the app's link, at the words, a verse's
   too; a copy has settings of its own from here on (copyLinkFor).
   @type {ReadonlyArray<Readonly<Record<string, any[]>>>}  key → [old default, new default] */
const DEFAULT_FLIPS = Object.freeze([
  // showReadingDot left round 1 with the three tabs (2026-11-10): the marker is off by default now (Continue is a
  // labelled row on the Read tab), so a profile with no stored value gets the new default, not this round's true.
  Object.freeze({ showSurpriseButton: [false, true], autoScrollNext: [false, true] }),
  Object.freeze({ shareLink: ['app', 'site'] }),
  // Round 3 (the lead, 12-22): the text a reader never chose a font for moves from the phone's serif to the app's own face,
  // so a page is one family. Whoever picked System Serif is `touched` and keeps it.
  Object.freeze({ fontStyle: ['classic', DEFAULT_READING_FONT] }),
  Object.freeze({ shareLink: ['site', 'app'], linkHighlight: [false, true], shareScripture: ['reference', 'link'] }),
]);

/** The text scale from which the app lays out for large text (the root class vot-large-text). */
export const LARGE_TEXT_SCALE = 1.8;
/**
 * ... and on a narrow phone sooner (12-26): 180 % was measured at 412 px, and 360 px at 150 %, a size Android offers, has no more
 * room: "Testamen / t", a sheet's right column cut off, a button outside its card. By the phone's narrow side, so turning it moves nothing.
 * index.html's page for a shared link reckons the same.
 */
export const largeTextFrom = () => Math.min(LARGE_TEXT_SCALE, (Math.min(screen.width, screen.height) || 999) / 240);

/* SETTINGS NO CODE READS ANY MORE (settings hunt, 2026-11-04). `...savedS` carries every key a profile
   ever saved into every later write and every backup, so a retired key used to live on as a value that
   looks like a choice: trueBlack, the backup-reminder trio, showProgressBar, and `haptic`, a default
   declared here that nothing ever read. They are dropped as the settings load; the mount write then
   saves the profile without them. showChrome / showChapterSummary are translated first
   (legacyChromeFor), then dropped the same way, which is what makes that translation run once.
   The search-named orphans (searchEngine, the 2026-05-11 searchInclude* flags) belong to the search
   lane and are left as they are. A key re-used for a new setting must leave this list first.
   @type {ReadonlyArray<string>} */
export const RETIRED_SETTINGS = Object.freeze([
  'showChrome', 'showChapterSummary',                       // translated by legacyChromeFor, then dropped
  'haptic',                                                  // a default nothing read (2026-11-04)
  'trueBlack',                                               // True Black is the dark theme (2026-08-03)
  'showProgressBar',                                         // retired 2026-08-03
  'backupReminder', 'lastExportAt', 'lastBackupRemindedAt',  // the boot backup toast, retired 2026-08-04
  'compactTopBar', 'showThemeBtn', 'historyInNav', 'showSettingsGear', // the old icon-row switches (W2d, X-hidden 116):
                                                            // the three tabs drew one bar whatever they said
  'scriptureLayout',                                         // the Bible page's list of 66 or groups: one page now, nothing read it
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
 * The two legacy chrome keys as the settings they became: showChrome:false → Chapter Titles and Section
 * Headings off; showChapterSummary:false (the Matthew hero, unified into the universal title) → Chapter
 * Titles off. Only the false case carries intent, and a key the reader set themselves (`touched`) is
 * theirs, never overwritten. Pure; RETIRED_SETTINGS then drops the legacy keys, so a profile goes
 * through this once.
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
 * What a saved profile still owes from the rounds it has not been through: `{ key: newDefault }`
 * for every key still at its OLD default that the reader never set, plus the stamp. Pure, so the
 * rule is tested on its own — the "still at its old default" clause is what keeps a pre-round
 * choice that is neither default (a select value) untouched, and no boolean round can show it.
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
 * Settings state container hook. Owns settings + 3 mutators plus the
 * body-class + AndroidBridge mirroring effect. Persistence lives in
 * usePersistedState (P6k+1).
 *
 * @param {{ savedSettings: Settings | null | undefined, theme: string }} args
 * @returns {{
 *   settings: Settings,
 *   toggleSetting: (key: string) => void,
 *   updateSetting: (key: string, val: any) => void
 * }}
 */
export function useSettings({ savedSettings, theme }) {
  // ── State ──────────────────────────────────────────────────────────────
  const [settings, setSettings] = React.useState(() => {
    const savedS = savedSettings || {};
    // Migration: old `showChrome` → both new masters. Old `showChapterSummary`
    // → showChapterTitle (Matthew hero is unified into the universal setting).
    // ONCE (settings hunt, 2026-11-04): never over a key the reader set (`touched`), and the
    // legacy keys leave the profile below (RETIRED_SETTINGS), so the next boot has nothing left
    // to translate. Before, a legacy key stayed in every profile that had it (the first boot
    // persists the whole merged object) and `...migrated` won at each launch: Chapter Titles and
    // Section Headings went back off at every reload for a reader who had turned them on again.
    const migrated = legacyChromeFor(savedS);
    // Default flips (DEFAULT_FLIPS above): every round this profile has not been through.
    Object.assign(migrated, defaultFlipsFor(savedS), copyLinkFor(savedS));
    // #24 (held4, hub ruling 11-28): a profile that has never held a Text size starts from the phone's font size
    // (utils/phone-text-scale.js), clamped and snapped to the app's steps. Every profile written since WL1 holds
    // fontScale (the mount write persists the whole merged object), so existing installs count as having chosen and
    // keep theirs. Not a `touched` key: it is where the reader starts, and the app's own Text size has the last word.
    const phoneSeed = savedS.fontScale === undefined ? seedTextScale(phoneTextScale()) : null;
    if (phoneSeed) migrated.fontScale = phoneSeed;
    return withoutRetired({
      showReadingDot: false, showSurpriseButton: true, markAsRead: true,
      // The keys the reader set through the two mutators — a flip never overwrites one of these.
      touched: {},
      // Search defaults — only the values that are actually wired to
      // VotSearch.search() at the call site. Previously this block also
      // declared 12 searchInclude* flags (Notes, Verses, Headings,
      // StudyNotes, CrossRefs, Footnotes, Letters, LetterBody, Wtlb,
      // Blessed, HolyDays, BibleStudies) plus searchFuzzy and
      // searchAllTranslations — all dead defaults (declared, never read,
      // never exposed in UI). Removed 2026-05-11 so future devs aren't
      // misled into wiring against them. If granular include/exclude
      // ever ships, declare AT THAT TIME with both a Settings UI toggle
      // AND a consumer in the search call.
      searchUseStopWords: true,
      searchCorpus: 'all', // 'all' | 'scriptures' | 'volumes'
      // (searchEngine removed 2026-07-02 — the Classic/FlexSearch engine is
      //  RETIRED after the owner's A/B; MiniSearch is the only engine. A stale
      //  persisted 'searchEngine' key in old vot-state blobs is simply unread.)
      // (haptic removed 2026-11-04: a default nothing read and no row offered; the
      //  buzzes go straight to PlatformBridge.haptic. RETIRED_SETTINGS drops it.)
      keepScreenOn: true,
      // (backupReminder + its lastExportAt/lastBackupRemindedAt stamps removed
      //  2026-08-04 — the boot backup-freshness toast is retired. RETIRED_SETTINGS
      //  drops the stale keys from old vot-state blobs, since 2026-11-04.)
      gardenTier: GARDEN_DEFAULT_TIER,
      translation: "nkjv", restoredNames: true, fontStyle: DEFAULT_READING_FONT,
      // The translations in his lists: a new reader's begin with the recommended ones. Never a default for a library that
      // says nothing of them (one from before, an older backup): there it is all of them (data/translations.js tellShown).
      ...(savedSettings ? {} : { shownTranslations: recommendedTranslations() }),
      // Recorded Bible edition for the whole-book Listen pill ('off' hides it).
      // Values are BIBLE_AUDIO_EDITIONS keys (utils/audio-track.js); an unknown
      // persisted value acts as 'off' (bibleAudioEdition() returns null).
      bibleAudio: "brm-kjv",
      // Default voice for the LETTER recordings ('auto' = the manifest's own
      // pick — Benjamin supersedes, then reader rank). A reader code ('B'|'T'|
      // 'V'|'M') starts every letter that HAS a reading by that reader with it;
      // letters that don't keep the primary. AUDIO_READERS (utils/audio-track.js)
      // is the registry; the player reads this through setPreferredReader.
      letterReader: "auto",
      showChapterTitle: true, showSectionHeadings: true, showInlineEchoes: true,
      // Fullscreen gesture is on by default. The hint count is deliberately
      // persisted so the brief teaching toast stops after a few uses.
      doubleTapFullscreen: true, fullscreenHintCount: 0,
      // A tap on a verse chooses it and raises its sheet (ui/sheets/verse-tap.js); a hold does either way (Corbin 2026-12-22).
      tapVerse: true,
      tabsEnabled: true,
      searchEnabled: true, historyEnabled: true,
      // Synonym Search is read as `!== false` and written by toggleSetting, which
      // negates the STORED value — with no default its first tap was dead (2026-09-12,
      // the sweep behind audioTurnPage's fix; on main since the 07-31 row). New key:
      // `...savedS` cannot shadow it, so every profile starts ON, as the row's desc says.
      searchSynonyms: true,
      showBookmarkNav: true,
      // Sharing (utils/share-ending.js), each set on its own for Share and for Copy (Corbin 2026-11-12, "For links, make it
      // controllable"): the link ('app' | 'site'; of chosen words Share's is the first of the two a tap offers), whether it
      // opens at the words themselves, and what is added after a verse and after a letter's words. Share opens VOTReader at
      // the words, a copy names the page on the website (Corbin 2026-12-29; DEFAULT_FLIPS round 4).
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
      // Autoscroll. Speed is stored in LINES PER MINUTE, never px/s: the text-
      // size slider spans 80–300%, and a px/s speed would silently change
      // reading pace by up to 3.75× when the reader resizes text. The controller
      // derives px from a measured line height, so this value is scale-
      // invariant. Off by default — the pill is chrome on every reading screen.
      // Auto-Continue is ON (round 1): it means nothing until the reader has
      // switched Auto-Scroll on, and hands-free reading that stops at every
      // chapter end is not hands-free.
      autoScroll: false,
      autoScrollLpm: "16",
      autoScrollNext: true,
      autoScrollEndMs: "2500",
      // Read-along (ui/components/ReadAlongHighlight.jsx). TWO keys, both ON
      // by default, because they are two different kinds of thing: the wash
      // is a passive paint through the CSS Custom Highlight API, while the
      // follow-scroll is a scrollTop WRITER under the lease documented in
      // hooks/use-autoscroll.js. A reader who wants the wash without the
      // motion turns off exactly that half; readAlongHighlight off takes both
      // (no paint, nothing to follow).
      readAlongHighlight: true,
      readAlongFollow: true,
      // "Turn the Page with the Audio" (w-audio-continue). Read as `!== false`, but
      // toggleSetting negates the STORED value: with no default the first tap went
      // `!undefined -> true` and the row stayed on (verifier-2, 2026-09-12). A NEW key,
      // so `...savedS` cannot shadow it and every existing profile starts ON.
      audioTurnPage: true,
      googleBar: true,   // Chrome's "Tap to see search results" over the sheet (ui/sheets/google-bar.js)
      // Songs of the Letters (L4): the HEAR IT SUNG pill and the SONGS FROM THIS LETTER card. Default ON, stated
      // (not left to `!== false`) so toggleSetting's first tap turns it OFF — the audioTurnPage lesson above.
      showLetterSongs: true,
      // Download only on Wi-Fi (ra6): off by default, stated for toggleSetting as above.
      downloadWifiOnly: false,
      // Keep the next 3 ready (dl-d5, call 5A): off by default.
      keepNextReady: false,
      // Keep what I star on this phone (W3-listen, Downloads > By themselves): off by default.
      keepStarred: false,
      // The player's skip buttons, seconds (Corbin 10-25: "10s by default, adjustable in settings"; it was a fixed 15).
      skipSeconds: 10,
      ...savedS,
      ...migrated // migration wins over stale saved values
    });
  });

  // ── Plain arrow functions ──────────────────────────────────────────────
  // Both record the key in `touched`: from here on a default flip (DEFAULT_FLIPS) can tell
  // the reader's choice from a default they never looked at.
  const touch = (prev, key) => ({ ...(prev.touched || {}), [key]: true });
  const toggleSetting = (key) => setSettings((prev) => ({ ...prev, [key]: !prev[key], touched: touch(prev, key) }));
  // The Bible he read before is the one the Septuagint's New Testament is read in (data/translations.js otherBible): one he reads both in.
  const updateSetting = (key, val) => setSettings((prev) => ({ ...prev, [key]: val, touched: touch(prev, key),
    ...(key === 'translation' && !/lxx|orig/.test(prev.translation) && { bibleBefore: prev.translation }) }));

  // ── Body-class + AndroidBridge effect ─────────────────────────────────
  // Mirrors theme + every settings flag that has a CSS body-class or a
  // native Android bridge call. Split out of the old App() save-state
  // effect (P6g) which had a combined dep array of 8 values.
  //
  // A LAYOUT effect (settings hunt, 2026-11-04), so the classes are on for the
  // App's FIRST paint. As a passive effect it ran after that paint: every launch
  // drew the split
  // arrows (no arrows-off yet), the small-text
  // layout at 180%+ — and useScrollMemory's restore, a layout effect further down
  // App, measured that page. The boot script still owns what it can set before
  // React (theme, font block, --font-scale); this is everything else, and it
  // runs before the restore because App calls useSettings first.
  //
  // SAFE TO NARROW THE DEPS to [theme, settings]: the old effect listed
  // all 8 save-state deps, so JOB A (this) re-ran whenever tabs /
  // activeTabIdx / lastRead* / activeReadKey / readItems changed too.
  // On every one of those runs theme and settings were unchanged, so the
  // 9 classList.toggle calls re-applied IDENTICAL classes —
  // classList.toggle(name, bool) is idempotent (toggling a class to the
  // value it already has is a no-op). Those runs were pure redundant
  // work; dropping them by narrowing the deps to [theme, settings] is
  // invisible. Do NOT add the other 6 deps back.
  React.useLayoutEffect(() => {
    const root = document.documentElement, flag = (/** @type {string} */ name, /** @type {boolean} */ on) => document.body.classList.toggle(name, on);
    flag("light", theme === "light");
    // [10] True Black — an OLED modifier on the DARK theme only (surfaces
    // --bg2/--bg3 drop to pure/near black; everything else untouched).
    flag("no-search", settings.searchEnabled === false);
    flag("no-history", settings.historyEnabled === false);
    flag("no-bookmark-nav", settings.showBookmarkNav === false);
    for (const side of ['right', 'left', 'nav', 'off']) flag("arrows-" + side, settings.arrowLayout === side);
    flag("scroll-notch", !!settings.showScrollNotch);
    // Reading font — settings.fontStyle holds any READING_FONTS id (was a
    // classic/modern two-state before 2026-07-31) and lands in --font-body,
    // which app.css gives the reading text alone. "classic" (System Serif)
    // also disables the #custom-fonts block, so its stack falls through to
    // the phone's serif. The reading fonts are all vendored + @font-face'd in
    // app.css (fonts/reading/), so the browser fetches exactly the chosen
    // one. An unknown id (forward-compat backup import) reads in the default
    // face (readingFontCss).
    const customFontsEl = /** @type {HTMLStyleElement | null} */ (document.getElementById("custom-fonts"));
    if (customFontsEl) customFontsEl.disabled = settings.fontStyle === "classic";
    const _face = readingFontCss(settings.fontStyle);
    if (root.style.getPropertyValue("--font-body") !== _face) askReadingFaces(_face);
    root.style.setProperty("--font-body", _face);
    // WL1/Session-4 — text-size scale. Mirror settings.fontScale onto the
    // --font-scale CSS var on <html>; app.css multiplies it into the root
    // font-size so all rem/em sizing scales (chrome is px-pinned — see the
    // "SESSION-4 TEXT-ONLY SCALING" block at the end of app.css). The
    // index.html boot script sets the initial value pre-mount (no FOUC);
    // this handles live changes from the Settings slider.
    // SEC-3: clamp numerically to the slider's range — settings (incl.
    // fontScale) are import-restorable from a backup, and an out-of-range
    // value would land in the --font-scale CSS var. The old 4-step selector
    // values ("1"/"1.15"/"1.3"/"1.5") all fall inside the range.
    const _fs = parseFloat(String(settings.fontScale));
    const _fsSafe = Number.isFinite(_fs) ? Math.min(3, Math.max(0.8, _fs)) : 1;
    // U10.1: a new size keeps the line being read where it was on screen (the same scrollTop threw it ~290 px).
    const _fsNow = root.style.getPropertyValue("--font-scale") || "1";
    // Wave 3 (J-w3g1.1): one root class for the large sizes (largeTextFrom), where gutters, letter-spacing and long
    // one-line labels stop fitting a phone; app.css keys its large-text rules on it. Set with the size: after it, the
    // step over 180 % moved the page by screens.
    const _setSize = () => {
      root.style.setProperty("--font-scale", String(_fsSafe));
      root.classList.toggle("vot-large-text", _fsSafe >= largeTextFrom());
    };
    if (_fsNow !== String(_fsSafe)) keepReadersLine(_setSize); else _setSize();
    const _space = lineSpacingStep(settings.lineSpacing);
    if (_space) keepReadersLine(_space);
    // Platform mirror — bridge owns the platform branch. Android passes
    // through to native window flags; web is a CSS-only no-op for the
    // status bar + navigator.wakeLock fire-and-forget for the screen-on
    // flag (the browser drops it on tab hide; the bridge takes it again on show).
    PlatformBridge.setLightStatusBar(theme === "light");
  }, [theme, settings]);

  // audio2-1: the screen-on mirror runs only when the pref itself changes. Inside the [theme, settings] effect
  // a speed tap (autoScrollLpm) or a theme change wrote the pref again, and with the pref off that dropped the
  // hold autoscroll takes for its run (use-autoscroll re-asserts it only at its own state edges).
  const keepScreenOn = settings.keepScreenOn !== false;
  React.useLayoutEffect(() => {
    PlatformBridge.setKeepScreenOn(keepScreenOn);
  }, [keepScreenOn]);

  // ── Return ─────────────────────────────────────────────────────────────
  return { settings, toggleSetting, updateSetting };
}
