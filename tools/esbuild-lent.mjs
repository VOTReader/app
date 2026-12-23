#!/usr/bin/env node
/* esbuild for a bundle that takes some modules from the one loaded before it (2026-12-23).

   bundle-b and bundle-d are built apart, so a module both of them import stood in both: a hundred kilobytes of bundle-d were such
   copies, parsed at every launch, and a module that remembers something remembered it twice. For the modules in LENT, bundle-d now
   reads bundle-b's: src/stores/_entry-b.js puts these names on window.__lent, and here an import of one of them becomes a read of that.
   The source keeps its plain imports, so the tests and the tools that run in Node need to know nothing of it.

   A name bundle-d imports that is not listed fails the build ("No matching export"); a name listed that _entry-b.js does not lend
   fails tools/esbuild-lent.test.js. To lend another module: its names here, and the same names there (each name is one module's alone).

     node tools/esbuild-lent.mjs ENTRY --outfile=FILE [esbuild's own flags, those of FLAGS] */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Module (under src/) -> what bundle-d uses of it. */
export const LENT = {
  'data/canon-books.js': ['BIBLE_BOOKS'],
  'data/scripture-resolution.js': ['COLLECTIONS', 'COL_BY_KEY', 'COL_BY_LETTER_SC', 'COL_BY_READ_KEY', 'LETTER_SCREEN_SET', 'OWN_LETTER_COLS',
    'READING_CHAIN', '_boundaryShort', '_matthew', 'colLetterArr', 'colPreface', 'editionBookId', 'findBook', 'splitCompoundRef'],
  'hooks/use-modal-registry.js': ['modalRegistry'],
  'stores/app-flag-stores.js': ['AboutSeenFlagStore', 'TourDoneFlagStore'],
  'stores/idb-chunks.js': ['PIECES_PER_TX', 'chunkOwner', 'commitNow', 'deleteValue', 'foldRows', 'getValue', 'isChunkKey', 'writeQueue', 'writeValue'],
  'stores/journal-media-store.js': ['JournalMediaStore'],
  'utils/answers-retired.js': ['answersRetiredPlace', 'isAnswersGroupKey'],
  'utils/app-sections.js': ['TABS', 'TAB_LABELS', 'TAB_ROOTS', 'barShown', 'litTab', 'sectionOf', 'tabTap'],
  'utils/audio-track.js': ['AUDIO_BIBLE_RELEASE_PREFIX', 'AUDIO_PLAYBACK_RATES', 'AUDIO_RATE_MAX', 'AUDIO_RATE_MIN', 'AUDIO_READERS',
    'AUDIO_RESUME_END_FRACTION', 'AUDIO_RESUME_MIN_SEC', 'AUDIO_RESUME_REWIND_SEC', 'BIBLE_AUDIO_EDITIONS', 'SLEEP_REWIND_SEC', 'SONG_KEY_PREFIX',
    'audioAssetUrl', 'audioReaderLabel', 'bibleAudioAssetUrl', 'bibleAudioEdition', 'bibleAudioOffered', 'bibleReleaseTagFor', 'bibleSyncEditionFor',
    'bibleSyncGlobalFor', 'displayPartLabel', 'formatAudioRate', 'isSongId', 'isSongKey', 'isSongUrl', 'isVotAudioUrl', 'normalizeAudioRate',
    'normalizeAudioTrack', 'queuePlace', 'queuePlaceOnPhone', 'recordedBookId', 'resolveBibleAudio', 'rewindAfter', 'songIdOfKey', 'upNextWord'],
  'utils/backup-lock.js': ['BACKUP_LOCK', 'backupLockBusy', 'canQueryBackupLock', 'withBackupLockIfFree', 'withBackupLockWithin'],
  'utils/build-version.js': ['fetchServerBuildVersion', 'getBuildVersion'],
  'utils/device-word.js': ['deviceCopy', 'deviceWord'],
  'utils/focus-return.js': ['FOCUSABLE_SELECTOR', 'focusHeading', 'focusPlace', 'isShown', 'offerFocusReturn', 'pageHeading', 'spotOf'],
  'utils/fold-accents.js': ['foldAccents', 'foldLower'],
  'utils/import-validators.js': ['findUnsafeKey', 'isKnownBackupPart', 'validateStorePayload', 'validateV3MediaMetadata'],
  'utils/keep-line.js': ['keepReadersLine'],
  'utils/landing-mark.js': ['clearLanding', 'landingRange', 'markLanding', 'scrollLandingIntoView'],
  'utils/marked-forms.js': ['formsToMark'],
  'utils/metered-link.js': ['_connection', 'bulkDownloadsOk', 'networkType'],
  'utils/nav-handoff.js': ['navHandoff'],
  'utils/note-draft.js': ['NOTE_DRAFT_DELAY_MS', 'clearNoteDraft', 'clearNoteDraftWhenSaved', 'noteDraftRecoverable', 'readNoteDraft',
    'writeNoteDraft'],
  'utils/passage-link.js': ['PUBLIC_APP_URL', 'passageLinkFor'],
  'utils/phone-text-scale.js': ['phoneTextScale', 'seedTextScale'],
  'utils/platform-bridge.js': ['PlatformBridge'],
  'utils/scroll-key.js': ['scrollKeyForTabWith'],
  'utils/scroll-place.js': ['announceLanding', 'announcePlaced', 'atTextEnd', 'captureAnchor', 'placeTarget'],
  'utils/song-votes-backup.js': ['applyBackupMeta', 'readBackupMeta'],
  'utils/toast.js': ['TOAST_SAY_MS', 'hideToast', 'offerMs', 'showToast', 'showUndoToast'],
  'utils/wait-notice.js': ['noteDone', 'noteGaveUp', 'noteLoading'],
  'utils/whats-new.js': ['OPEN_EVENT', 'byDay', 'openWhatsNew'],
};

/** esbuild's plugin for it. @returns {import('esbuild').Plugin} */
export const lent = () => ({
  name: 'lent',
  setup(build) {
    build.onResolve({ filter: /^\.{1,2}\/.*\.js$/ }, (a) => {
      const full = resolve(a.resolveDir, a.path).replace(/\\/g, '/');
      const key = Object.keys(LENT).find((k) => full.endsWith('/src/' + k));
      return key ? { path: key, namespace: 'lent' } : undefined;
    });
    build.onResolve({ filter: /^lent$/, namespace: 'lent' }, () => ({ path: 'lent', namespace: 'lent' }));
    build.onLoad({ filter: /.*/, namespace: 'lent' }, (a) => ({
      loader: 'js',
      contents: a.path === 'lent' ? 'export const from = window.__lent;'
        : "import { from } from 'lent';\n" + LENT[/** @type {keyof typeof LENT} */ (a.path)].map((n) => 'export const ' + n + ' = from.' + n + ';').join('\n'),
    }));
  },
});

/** The flags this passes on, as esbuild's API calls them. */
const FLAGS = {
  bundle: () => ({ bundle: true }), minify: () => ({ minify: true }), format: (/** @type {string} */ v) => ({ format: v }), charset: (/** @type {string} */ v) => ({ charset: v }),
  target: (/** @type {string} */ v) => ({ target: v.split(',') }), outfile: (/** @type {string} */ v) => ({ outfile: v }), metafile: (/** @type {string} */ v) => ({ metafile: v }),
  'jsx-factory': (/** @type {string} */ v) => ({ jsxFactory: v }), 'jsx-fragment': (/** @type {string} */ v) => ({ jsxFragment: v }),
};

/** @param {string[]} argv @returns {any} esbuild's options */
export function optionsOf(argv) {
  const o = /** @type {any} */ ({ entryPoints: [], inject: [], logLevel: 'info', plugins: [lent()] });
  for (const arg of argv) {
    const m = /^--([a-z-]+)(?:[=:](.+))?$/.exec(arg);
    if (!m) o.entryPoints.push(arg);
    else if (m[1] === 'inject') o.inject.push(m[2]);
    else if (m[1] in FLAGS) Object.assign(o, FLAGS[/** @type {keyof typeof FLAGS} */ (m[1])](m[2]));
    else throw new Error('tools/esbuild-lent.mjs does not pass on ' + arg + ': add it to FLAGS');
  }
  return o;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { build } = await import('esbuild');
  const { writeFileSync } = await import('node:fs');
  const o = optionsOf(process.argv.slice(2));
  const meta = o.metafile;
  try {
    const done = await build({ ...o, metafile: !!meta });
    if (meta) writeFileSync(meta, JSON.stringify(done.metafile));
  } catch { process.exitCode = 1; }   // esbuild has said why
}
