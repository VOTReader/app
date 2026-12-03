// @ts-nocheck — installs free-var globals; SettingsScreen reaches its cross-bundle deps as globals
/* SettingsScreen test harness — NOT a test file (no *.test.jsx suffix, so
   vitest does not collect it; import it from one that is).
   ═══════════════════════════════════════════════════════════════════════
   SettingsScreen imports only its own Cluster E helpers: every other dependency is a
   free-var global resolved at runtime through the classic-script lexical
   environment — 73 of them. That cost is why the screen had no test at all,
   and why its render gates were verified only by hand in a browser.

   This module pays that cost ONCE. `setupSettingsGlobals()` installs the
   whole surface; `renderSettings()` mounts the screen with sane defaults.

   TWO DELIBERATE CHOICES:

   - The four ROW components are the REAL ones (SettingsRow, SelectField,
     ConfirmStrip, ClearProgressRow). A stubbed row would let a test stay
     green while the actual toggle markup, disabled handling, or label
     wiring rotted underneath it — and those are exactly what assertions
     read. Testing layered UI as an integration pair is the point.
   - Everything ELSE is stubbed at the FAR boundary: stores, the platform
     bridge, backup/import plumbing, corpus loaders, storage measurement.
     None of it participates in a render gate, and faking it deeply would
     only test the fakes.

   It deliberately does NOT import `vi`: keeping vitest out of this module
   is what lets it live outside the test-file glob. Callers pass their own
   spies as props to renderSettings. */

import { render } from '@testing-library/react';
import { SettingsScreen } from './SettingsScreen.jsx';
import { SettingsRow } from '../components/SettingsRow.jsx';
import { SelectField } from '../components/SelectField.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { ClearProgressRow } from '../components/ClearProgressRow.jsx';
import { FontPickerRow } from '../components/FontPickerRow.jsx';
import { READING_FONTS, readingFontById } from '../../utils/reading-fonts.js';
import {
  AUDIO_PLAYBACK_RATES, AUDIO_READERS, BIBLE_AUDIO_EDITIONS, bibleAudioOffered, normalizeAudioRate,
} from '../../utils/audio-track.js';
import { LibraryNav } from '../components/LibraryNav.jsx';
import { NavButtons } from '../components/NavButtons.jsx';
import { clampLpm } from '../../hooks/use-autoscroll.js';
import { clampEndDwell } from '../components/ReadingChromeProvider.jsx';

const INSTALLED = [];
function put(name, value) { INSTALLED.push(name); globalThis[name] = value; }

/** A store stub satisfying the subscribe / version / count-shaped reads. */
function fakeStore(extra) {
  return {
    subscribe: () => () => {}, getVersion: () => 0, all: () => ({}), count: () => 0,
    get: () => null, set: () => {}, remove: () => {}, clear: () => {},
    // Destructive imports require every store to be fully hydrated.
    getState: () => 'loaded',
    ...extra,
  };
}

/**
 * Stateful Listening-Library stub. Settings' Default Speed row has NO
 * settings key — it reads and writes AudioLibraryStore.rate directly — so a
 * dead stub would make every write assertion vacuous. This one actually
 * holds the value, normalizes it the way the real store does, and notifies
 * subscribers, which is what the row's useSyncExternalStore re-reads.
 *
 * @param {number} [rate] starting playback rate
 */
export function fakeAudioLibrary(rate = 1) {
  let value = normalizeAudioRate(rate);
  let version = 0;
  const listeners = new Set();
  return {
    subscribe: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    getVersion: () => version,
    getPlaybackRate: () => value,
    setPlaybackRate: (next) => {
      value = normalizeAudioRate(next);
      version++;
      listeners.forEach((cb) => cb());
      return value;
    },
    saved: () => [], recent: () => [], getPlays: () => 0, getCompletions: () => 0,
    getState: () => 'loaded',
  };
}

/**
 * Install every global SettingsScreen resolves at runtime.
 * @param {Record<string, any>} [overrides] replace any stub by name.
 */
export function setupSettingsGlobals(overrides = {}) {
  // Real row components — the assertions read their markup.
  put('SettingsRow', SettingsRow);
  put('SelectField', SelectField);
  put('ConfirmStrip', ConfirmStrip);
  put('ClearProgressRow', ClearProgressRow);
  put('clampLpm', clampLpm);
  put('clampEndDwell', clampEndDwell);
  // Reading Font picker — real component + real registry (all fonts are
  // vendored + @font-face'd, so there is no loader boundary to stub).
  put('FontPickerRow', FontPickerRow);
  put('READING_FONTS', READING_FONTS);
  put('readingFontById', readingFontById);

  // Chrome the screen renders around its cards.
  // WS1 settings: the utility bar's Back is the one control the screens need from it (each group is a screen).
  put('ScreenLayout', ({ children, navChildren, utility }) => (
    <div data-testid="screen-layout">{navChildren}
      {utility && utility.onBack ? <button type="button" aria-label={utility.backLabel || 'Back'} onClick={utility.onBack} /> : null}
      {children}</div>
  ));
  put('HomeBtn', () => null);
  put('ThemeBtn', () => null);
  put('LibraryNav', LibraryNav);
  put('NavButtons', NavButtons);

  // Listening group. The two voice pickers read their registries from the
  // REAL audio-track module (same bridge the app publishes); Default Speed
  // reads/writes the library store above. AudioPlayer is deliberately NOT
  // installed by default — its absence is the store-only fallback path, and
  // a test that wants the player path passes its own stub as an override.
  put('AUDIO_PLAYBACK_RATES', AUDIO_PLAYBACK_RATES);
  put('AudioLibraryStore', fakeAudioLibrary());
  put('BIBLE_AUDIO_EDITIONS', BIBLE_AUDIO_EDITIONS);
  put('bibleAudioOffered', bibleAudioOffered);
  put('AUDIO_READERS', AUDIO_READERS);

  // Select option tables (index.html globals in the real app).
  put('TRANSLATION_OPTIONS', [{ id: 'nkjv', label: 'NKJV', desc: '' }]);
  put('ARROW_LAYOUT_OPTIONS', [{ id: 'split', label: 'Split', desc: '' }]);
  put('SCRIPTURE_LAYOUT_OPTIONS', [{ id: 'genre', label: 'Groups', desc: '' }, { id: 'canon', label: 'All books', desc: '' }]);
  put('GARDEN_TIERS', [{ id: 'balanced', label: 'Balanced', desc: '' }]);
  put('GARDEN_DEFAULT_TIER', 'balanced');

  // Render-time helpers.
  put('useStorageInfo', () => ({ usage: 0, quota: 0, persisted: false }));
  put('buildProgressGroups', () => []);
  put('countReadFor', () => 0);
  put('READ_VERSION_ID', 'v1');
  put('measureUserData', () => Promise.resolve({ bytes: 0, counts: {} }));
  put('recordUserDataSample', () => Promise.resolve([]));
  put('getUserDataSamples', () => Promise.resolve([]));
  put('formatBytes', (n) => `${n} B`);
  put('formatImportSpaceWarning', () => null);

  // Lazy corpora. The mount effect chains .catch() on the loaders, so they
  // must be thenable.
  put('__loadBibleCorpus', () => Promise.resolve());
  put('__loadVotCorpus', () => Promise.resolve());
  put('__bibleCorpus', { subscribe: () => () => {}, getVersion: () => 0 });
  put('__votCorpus', { subscribe: () => () => {}, getVersion: () => 0 });
  put('BOOKS', {});
  put('LETTERS', []);
  put('LETTERS_V1', []);

  // Platform + diagnostics.
  put('PlatformBridge', {
    isAndroid: false, setKeepScreenOn: () => {}, saveToFile: () => {},
    openExportSink: () => null, pickImportFile: () => null,
    clearGardenCache: () => {}, getCrashLog: () => '[]',
  });
  put('DiagnosticLog', { error: () => {}, all: () => [], clear: () => {} });
  put('StorageHealth', {
    subscribe: () => () => {}, getSnapshot: () => ({ tier: 'ok' }),
    onWriteFailure: () => () => {}, ensurePersistence: () => Promise.resolve(false),
    getPlatform: () => ({ name: 'web', persisted: false, privateMode: false }),
  });
  put('showToast', () => {});
  put('hideToast', () => {});
  // Build identity (utils/build-version.js, exposed by bundle-b) — the "App
  // version" row's effect calls these on mount. Stubbed as a client that is
  // running the same build the server publishes, so the row renders its
  // steady-state "up to date" text rather than a loading or error branch.
  put('getBuildVersion', () => Promise.resolve({ cacheVersion: 'v1.0.2-testhash01', corpusVersion: 'c99' }));
  put('fetchServerBuildVersion', () => Promise.resolve({ cacheVersion: 'v1.0.2-testhash01', corpusVersion: 'c99' }));
  put('formatBuildVersion', (v) => String(v || 'unknown'));
  // get: lw-data-1 (audit data-2) - Replace keeps an undo copy of every part before its first write and refuses
  // without one, so the copy must be able to read an (empty) phone.
  put('IDBAdapter', { deleteDatabase: () => Promise.resolve(), open: () => Promise.resolve(null), get: () => Promise.resolve(undefined) });

  // Stores touched by handlers/effects, never by a render gate.
  for (const s of ['StateStore', 'AnnotationStore', 'NoteStore', 'BookmarkStore',
    'LinkStore', 'NotebookStore', 'HistoryStore', 'JournalStore', 'JournalIndexStore',
    'JournalMediaStore', 'JournalNotebookStore', 'JournalStatsStore', 'ReadingStreakStore', 'ReadingStatsStore',
    'ProphecyCardsStore', 'RecentNavStore', 'HomeOrderStore', 'GardenPosStore',
    'WelcomedFlagStore', 'AboutSeenFlagStore', 'GardenWarningFlagStore',
    // C2-D [D2] — the three that joined the backup. A missing stub here does
    // not fail loudly: _exportableStores() builds a map whose value is
    // `undefined`, and the export/import handler throws deep inside instead,
    // which is how these arrived as seven unrelated-looking failures.
    'LibraryOrderStore', 'NoteDefaultStore', 'AnnHintDismissedFlagStore',
    // review-tutorial: the fifth flag, carried in the backup like the fourth.
    'TourDoneFlagStore',
    // mw18: the reading plan runs joined the backup.
    'ReadingPlanStore']) put(s, fakeStore());
  // lw-data-1: the Replace undo copy lists the media ids it must keep.
  put('JournalMediaStore', fakeStore({ allIds: () => Promise.resolve([]) }));

  // Backup/import plumbing — reachable only from buttons a render test never presses.
  for (const f of ['applyImportPayload', 'buildV3Manifest', 'applyV3',
    'writeContainer', 'readContainer', 'isContainerMagic', 'runV3AndroidExport',
    'classifyV3ImportBegin', 'v3AndroidImportEntries', 'validateImportEnvelope',
    'validateStorePayload', 'validateMediaRecord', 'isNewerBackup']) put(f, () => {});
  // Pass-through (NOT a no-op): a stubbed lock must still run the operation,
  // or every Export/Verify/Clear press in a test would silently do nothing.
  put('withBackupLock', (op) => op());
  // compat-floor-n2: Settings offers the read-along rows only where the CSS Highlight API is (utils/css-highlight.js).
  // jsdom has none; the harness renders as a browser that has it. A test of the missing case removes these.
  if (typeof globalThis.Highlight !== 'function') put('Highlight', class Highlight { constructor(...r) { this.ranges = r; } });
  if (typeof globalThis.CSS === 'undefined') put('CSS', { highlights: new Map() });
  else if (!globalThis.CSS.highlights) { globalThis.CSS.highlights = new Map(); HL_ON_CSS = true; }

  for (const [k, v] of Object.entries(overrides)) put(k, v);
}
let HL_ON_CSS = false;

/** Remove everything setupSettingsGlobals installed. Call in afterEach. */
export function teardownSettingsGlobals() {
  while (INSTALLED.length) delete globalThis[INSTALLED.pop()];
  if (HL_ON_CSS && globalThis.CSS) { delete globalThis.CSS.highlights; HL_ON_CSS = false; }
}

const DEFAULTS = { translation: 'nkjv', fontScale: '1', arrowLayout: 'split', scriptureLayout: 'genre' };

/** Every accordion group header currently rendered. */
export const groupHeads = () => [...document.querySelectorAll('.settings-group-head')];

/** The group header whose label matches, or undefined. */
export const groupHead = (label) => groupHeads()
  .find((h) => { const l = h.querySelector('.settings-section-label'); return l && l.textContent.trim() === label; });

/** The whole <div.settings-section> a group header belongs to, or undefined. */
const groupSection = (label) => {
  const head = groupHead(label);
  return head ? head.closest('.settings-section') : undefined;
};

/** Labels of the rows mounted INSIDE one group — what pins WHERE a row lives. */
export const groupRowLabels = (label) => {
  const section = groupSection(label);
  return section
    ? [...section.querySelectorAll('.settings-row-label')].map((l) => l.textContent.trim())
    : [];
};

/** Every group id. WS1 settings (2026-11-11): each group is its own screen, so "all open" is the screen
 * mounted with every group open at once (initialGroups), not a click on each root row. */
export const ALL_GROUPS = ['appearance', 'reading', 'listening', 'autoscroll', 'features', 'share', 'garden', 'data', 'progress', 'help'];

/**
 * Mount SettingsScreen with `settings` merged over sane defaults. Pass
 * `onSetting` / `onToggle` (your own spies) via `props` to assert writes.
 * Groups default COLLAPSED in production (redesign 2026-07-31); this
 * helper expands them all post-render so row-level assertions keep
 * working — pass `{ expandGroups: false }` to test the collapsed state.
 */
export function renderSettings(settings = {}, props = {}, { expandGroups = true, wrapper = undefined } = {}) {
  const result = render(
    <SettingsScreen
      settings={{ ...DEFAULTS, ...settings }}
      onToggle={() => {}}
      onSetting={() => {}}
      onBack={() => {}}
      onSearch={() => {}}
      onHistory={() => {}}
      theme="dark"
      onThemeChange={() => {}}
      readItems={{}}
      onClearBook={() => {}}
      onClearAll={() => {}}
      onClearHistory={() => {}}
      historyCount={0}
      initialGroups={expandGroups ? ALL_GROUPS : null}
      {...props}
    />,
    wrapper ? { wrapper } : undefined
  );
  return result;
}

/** Labels of every settings row currently MOUNTED. */
export const rowLabels = () =>
  [...document.querySelectorAll('.settings-row-label')].map((l) => l.textContent.trim());

/** The row with this exact label, or undefined when it is unmounted. */
export const row = (label) => [...document.querySelectorAll('.settings-row')]
  .find((r) => { const l = r.querySelector('.settings-row-label'); return l && l.textContent.trim() === label; });
