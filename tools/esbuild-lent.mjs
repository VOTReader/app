#!/usr/bin/env node
/* esbuild for the two bundles that share modules (2026-12-23).

   bundle-b and bundle-d are built apart, so a module both of them import stood in both: more than a hundred kilobytes of bundle-d were
   such copies, parsed at every launch, and a module that remembers something remembered it twice. The modules in LENT stand in bundle-b
   alone. bundle-b puts what bundle-d uses of them on window.__lent, and in bundle-d an import of one of them becomes a read of that.
   Which names those are, the build finds out by itself, from bundle-d's own imports.

   The source keeps its plain imports, so the tests and the tools that run in Node need to know nothing of it. To lend another module,
   add its path here (worth it where bundle-b holds about as much of it as bundle-d: tree shaking leaves a part in each).

     node tools/esbuild-lent.mjs ENTRY --outfile=FILE [esbuild's own flags, those of FLAGS] */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'app', 'src', 'main', 'assets', 'src').replace(/\\/g, '/');
const LENDER = SRC + '/stores/_entry-b.js', BORROWER = SRC + '/ui/_entry-d.js';

/** The modules (under src/) that stand in bundle-b alone. */
export const LENT = [
  'data/canon-books.js',
  'data/scripture-resolution.js',
  'hooks/use-date-field.js',
  'hooks/use-from-letter-stack.js',
  'hooks/use-history-sync.js',
  'hooks/use-modal-registry.js',
  'hooks/use-ref-mirror.js',
  'hooks/use-store-version.js',
  'renderer/anchor-resolve.js',
  'renderer/anchor-view.js',
  'renderer/word-char.js',
  'stores/app-flag-stores.js',
  'stores/idb-adapter.js',
  'stores/idb-chunks.js',
  'stores/journal-mark-rekey.js',
  'stores/journal-media-store.js',
  'utils/add-script.js',
  'utils/answers-retired.js',
  'utils/app-sections.js',
  'utils/audio-track.js',
  'utils/backup-lock.js',
  'utils/build-version.js',
  'utils/chapter-name.js',
  'utils/css-highlight.js',
  'utils/cut-at-word.js',
  'utils/device-word.js',
  'utils/excerpt-display.js',
  'utils/focus-return.js',
  'utils/fold-accents.js',
  'utils/found-in.js',
  'utils/hl-keys.js',
  'utils/ipad.js',
  'utils/keep-line.js',
  'utils/landing-mark.js',
  'utils/marked-forms.js',
  'utils/metered-link.js',
  'utils/native-memo-recovery.js',
  'utils/nav-handoff.js',
  'utils/note-draft.js',
  'utils/on-idle.js',
  'utils/opening.js',
  'utils/passage-link.js',
  'utils/phone-text-scale.js',
  'utils/platform-bridge.js',
  'utils/reader-hand.js',
  'utils/recommended-translations.js',
  'utils/scroll-key.js',
  'utils/scroll-place.js',
  'utils/search-visit.js',
  'utils/shared-state.js',
  'utils/song-votes-backup.js',
  'utils/storage-health.js',
  'utils/store-labels.js',
  'utils/sw-register.js',
  'utils/toast.js',
  'utils/verse-was.js',
  'utils/wait-notice.js',
  'utils/whats-new.js',
  'utils/your-data-link.js',
];

const slashes = (/** @type {string} */ p) => p.replace(/\\/g, '/');
/** @param {import('esbuild').PluginBuild} build  an import of a lent module is answered by `load` */
const answer = (build, /** @type {(module: string) => string} */ load) => {
  build.onResolve({ filter: /^\.{1,2}\/.*\.js$/ }, (a) => {
    const module = slashes(resolve(a.resolveDir, a.path)).slice(SRC.length + 1);
    return LENT.includes(module) ? { path: module, namespace: 'lent' } : undefined;
  });
  build.onLoad({ filter: /.*/, namespace: 'lent' }, (a) => ({ loader: 'js', contents: load(a.path) }));
};

/** What bundle-d uses of each lent module: its entry built with those modules empty, and what esbuild then finds missing.
 *  @param {typeof import('esbuild')} esbuild @returns {Promise<Record<string, string[]>>} */
export async function askedOf(esbuild) {
  const said = await esbuild.build({
    entryPoints: [BORROWER], bundle: true, write: false, format: 'iife', logLevel: 'silent', logLimit: 0,
    plugins: [{ name: 'nothing lent', setup: (build) => answer(build, () => 'export {};') }],
  }).then(() => ({ errors: [], warnings: [] }), (e) => e);
  if (!said.errors) throw said;
  const asked = /** @type {Record<string, string[]>} */ ({}), owner = /** @type {Record<string, string>} */ ({});
  for (const { text } of said.errors) {
    const m = /^No matching export in "lent:([^"]+)" for import "([^"]+)"$/.exec(text);
    if (!m) continue;   // a fault of the source: the build itself says it, with its place
    if (owner[m[2]] && owner[m[2]] !== m[1]) throw new Error(m[2] + ' is a name of ' + owner[m[2]] + ' and of ' + m[1] + ', both lent (tools/esbuild-lent.mjs): one of them needs another name');
    owner[m[2]] = m[1];
    (asked[m[1]] ||= []).includes(m[2]) || asked[m[1]].push(m[2]);
  }
  for (const { text } of said.warnings || []) if (/"lent:/.test(text) || /import-is-undefined/.test(text)) throw new Error('import a lent module by its names, not as a whole: ' + text);
  for (const names of Object.values(asked)) names.sort();
  return asked;
}

/** esbuild's plugin for both ends: bundle-b lends, bundle-d reads. Any other entry is built as it is.
 *  @param {string} [short] ui/jsx-inject.js, where it goes into the bundle @returns {import('esbuild').Plugin} */
export const lent = (short) => ({
  name: 'lent',
  setup(build) {
    const o = build.initialOptions, entry = slashes(resolve(o.absWorkingDir || '.', String(/** @type {any} */ (o.entryPoints)[0])));
    if (entry !== LENDER && entry !== BORROWER) return;
    let asked = /** @type {Record<string, string[]>} */ ({});
    build.onStart(async () => { asked = await askedOf(build.esbuild); });
    if (entry === BORROWER) {
      build.onResolve({ filter: /^lent$/, namespace: 'lent' }, () => ({ path: 'lent', namespace: 'lent' }));
      answer(build, (module) => (module === 'lent' ? 'export const from = window.__lent;'
        : "import { from } from 'lent';\n" + (asked[module] || []).map((n) => 'export const ' + n + ' = from.' + n + ';').join('\n')));
      return;
    }
    build.onLoad({ filter: /[\\/]_entry-b\.js$/ }, (a) => {
      const all = Object.entries(asked), entryB = settle(readFileSync(a.path, 'utf8'));
      return {
        loader: 'js',
        contents: entryB + takes(entryB, false, short)
          + all.map(([module, names], i) => 'import { ' + names.map((n) => n + ' as lent' + i + '_' + n).join(', ') + " } from '../" + module + "';\n").join('')
          + 'window.__lent = { ' + all.map(([, names], i) => names.map((n) => n + ': lent' + i + '_' + n).join(', ')).join(', ') + ' };\n',
      };
    });
  },
});

/** What every browser this app opens in has, and what `typeof` says of it (Chrome 108 and Safari 16.4 are the floor: CLAUDE.md, rule 6). */
export const THERE = /** @type {Record<string, string>} */ ({
  window: 'object', document: 'object', navigator: 'object', console: 'object', performance: 'object', crypto: 'object', CSS: 'object',
  URL: 'function', Blob: 'function', Event: 'function', AbortController: 'function', ResizeObserver: 'function', MutationObserver: 'function',
  IntersectionObserver: 'function', fetch: 'function', matchMedia: 'function', 'window.matchMedia': 'function', getComputedStyle: 'function',
  requestAnimationFrame: 'function', cancelAnimationFrame: 'function',
});
const ASKED = new RegExp('\\btypeof (' + Object.keys(THERE).join('|').replaceAll('.', '\\.') + ") ([!=])== '(undefined|function|object)'", 'g');
/** The source asks whether they are there because the tests run in Node, where some are not. In a page the answer is always the same, so the
 *  build gives it, and what was only for the other answer goes (12-24: 9 KB of the two bundles). @param {string} code @returns {string} */
export const settle = (code) => code.replace(ASKED, (_all, name, sign, kind) => String((THERE[name] === kind) === (sign === '=')))
  .replaceAll('Object.prototype.hasOwnProperty.call(', 'Object.hasOwn(');   // the same question, shorter (both floors have it)
/** What bundle-b hands over: the names of its entry's Object.assign(window, …). bundle-d reads window.__lent, which bundle-b sets after them, as
 *  it starts: without bundle-b it does not run at all, so for its code they are always there. For bundle-b's own code they are there once it has
 *  started, and nothing in it asks before that: a name asked for too early would stop the app at every start (`npm run walks -- start`). @returns {string[]} */
export const handedOver = () => namesSet(LENDER);
/** What bundle-d itself puts on the page as it ends its start. Its code runs after that, all but what stands at the top of a module; a name
 *  asked for there would stop the app at every start, so `npm run walks -- start` tells. @returns {string[]} */
export const ownNames = () => namesSet(BORROWER);
/** What index.html's own scripts set before bundle-d starts. */
export const OF_THE_PAGE = ['TRANSLATION_OPTIONS', 'window.__loadBibleCorpus', 'window.__loadMatthewCorpus', 'window.__loadVotCorpus'];
/** The names of an entry's Object.assign(window, { … }). @param {string} file @returns {string[]} */
function namesSet(file) {
  const entry = readFileSync(file, 'utf8'), from = entry.indexOf('Object.assign(window, {');
  return entry.slice(from + 23, entry.indexOf('\n});', from)).replace(/\/\/[^\n]*/g, '').split(',').map((n) => n.trim()).filter(Boolean);
}
/** Those of them that are functions, where the source asks for that. */
export const HANDED_FUNCTIONS = ['findEntryContext', 'showToast', 'hideToast', 'colPreface', 'colLetterArr', 'splitCompoundRef', 'lookupVersesFromBooks', 'resolveVerseText',
  'findBook', 'parseRefStr', '_matthew', '_allBooks', '_studies', 'getBuildVersion', 'fetchServerBuildVersion', 'takeUpdate', 'setStoreWriteFence', 'isStoreWriteFenced', 'heldByOtherTab',
  'announceLibraryChange', 'suppressNextHistoryPush', 'useModalRegistry', 'bkmId',
  // bundle-d's own
  'loadBibleStudies', '_bookmarkSourceEndpoint', '_bookmarkSourceLabel', 'countItemWords', 'relativeDate', 'readingMinutes', '_bookTitle', 'noteSourceNav',
  'loadTranslation', 'bookCategory', 'noteSourceLabel', 'groupWordStats', 'releaseTranslationsExcept', 'bibleAudioOffered', 'noteSourceSegments',
  'srchGroupKey', 'ScreenLayout', 'LibraryNav', 'bookItemsFor', 'countTextWords', 'findSongFamilies', 'translateVerse', 'getRecentSearches', 'addRecentSearch', 'withImportLock',
  'isNewerBackup',
  ...OF_THE_PAGE.slice(1)];
/** What some of them can do, where the source asks for it: a test's stand-in has only what that test needs. */
export const HANDED_METHODS = ['AnnotationStore.get', 'AudioLengths.lengthsReady', 'AudioLibraryStore.saved', 'AudioPlayer.getPreciseTime', 'AudioPlayer.hasAudio',
  'AudioPlayer.playTrack', 'AudioPlayer.playbackTracks', 'AudioPlayer.renditionsFor', 'DataSafety.savePreImport', 'DiagnosticLog.error', 'JournalMediaStore.allIds',
  'JournalMediaStore.list', 'JournalStore.all', 'JournalStore.collectAllMediaIds', 'JournalStore.isReady', 'OfflineAudio.refresh', 'PlatformBridge.nativeRecordKeep',
  'PlatformBridge.nativeRecordSnapshot', 'PlatformBridge.shareText', 'ReadingStatsStore.get', 'ReadingStatsStore.getProgress', 'ReadingStatsStore.measuredWpm',
  'ReadingStatsStore.wordsForDays', 'SongCatalog.subscribe', 'StateStore.getState', 'StorageHealth.diskNearlyFull', 'StorageHealth.getStoresUnreadable',
  'StorageHealth.storeOpenRefused'];
/** The same for them: the source asks for the tests' sake whether a store is there (12-25: 6 KB; 12-27, a store's method and bundle-b too: 2.5 KB). @param {string} code @param {string[]} names @returns {string} */
export const settleOurs = (code, names) => code.replace(new RegExp('\\btypeof (' + [...HANDED_METHODS, ...names].join('|').replace(/[$.]/g, '\\$&') + ") ([!=])== '(undefined|function)'", 'g'),
  (all, name, sign, kind) => (kind === 'undefined' ? String(sign === '!') : HANDED_FUNCTIONS.includes(name) || HANDED_METHODS.includes(name) ? String(sign === '=') : all));
/** What the app asks React, Array, Math and Object for most often, and the name ui/jsx-inject.js gives it: where that file goes into the bundle,
 *  `React.useState` is read as that. */
export const SHORT = /** @type {Record<string, string>} */ ({ 'React.createElement': '__jsx', 'React.Fragment': '__jsxFrag', ...Object.fromEntries([
  'React useState useRef useEffect useCallback useMemo useLayoutEffect useSyncExternalStore useContext useId', 'Array isArray', 'Math max min round floor abs', 'Object keys assign',
].flatMap((line) => { const [of, ...names] = line.split(' '); return names.map((n) => [of + '.' + n, '__' + n]); })) });
/** Which of those names a file of the app uses, by hand or in its JSX. One too many costs nothing; one missing would stand in the bundle as it is
 *  written here (esbuild-lent.test.js looks). @param {string} code @param {boolean} jsx @returns {string[]} */
export const shortNamesIn = (code, jsx) => Object.keys(SHORT).filter((n) => (jsx && (n === 'React.createElement' || (n === 'React.Fragment' && /<\s*>/.test(code))))
  || new RegExp('\\b' + n.replace('.', '\\s*\\.\\s*') + '\\b').test(code)).map((n) => SHORT[n]);
/** The import of them, for the end of the file. @param {string} code @param {boolean} jsx @param {string | undefined} short @returns {string} */
const takes = (code, jsx, short) => {
  const names = short ? shortNamesIn(code, jsx) : [];
  return names.length ? '\nimport { ' + names.join(', ') + " } from 'short-names';\n" : '';
};

/** What one of bundle-b's names is called in bundle-d's code while it is built. @param {string} n @returns {string} */
export const readOnce = (n) => 'b__' + n;
/** Which of `names` a file has the word of: it gets an import of each, and one it only speaks of, or has itself, leaves nothing in the bundle.
 *  @param {string} code @param {string[]} names @returns {string[]} */
const wordsOf = (code, names) => { const words = new Set(code.match(/[\w$]+/g)); return names.filter((n) => words.has(n)); };

/** esbuild's plugin for both. What came from outside (search/vendor) gets the short names only: it gives the name `document` to something of its
 *  own, which the app's own files never do (esbuild-lent.test.js).
 *  The short names go in as each file's own import, not by esbuild's inject: that puts all of them into every file, and the minifier counts it as a
 *  use of each. useId, asked for 13 times, so took one of the 54 names of one letter from something named 600 times (12-27: 3 KB of bundle-d).
 *  What bundle-b put on the page, bundle-d reads off it once, as it starts. The source has those names bare (the tests put their own there), and
 *  each stood in full at every use, 1,000 times in all (7 KB). `define` gives a bare one, never a parameter or an import of that name, the name
 *  each file then imports from a module of its own, which goes in only where it is used.
 *  @param {string} [short] ui/jsx-inject.js, where it goes into the bundle @returns {import('esbuild').Plugin} */
export const settled = (short) => ({
  name: 'settled',
  setup(build) {
    const o = build.initialOptions, entry = slashes(resolve(String(/** @type {any} */ (o.entryPoints)[0])));
    const ours = entry === BORROWER ? [...handedOver(), ...ownNames(), ...OF_THE_PAGE] : entry === LENDER ? handedOver() : null;
    const once = entry === BORROWER ? handedOver() : [];
    if (once.length) {
      o.define = { ...o.define, ...Object.fromEntries(once.map((n) => [n, readOnce(n)])) };
      build.onResolve({ filter: /^handed-over(?:\/|$)/ }, (a) => ({ path: a.path, namespace: 'handed-over', sideEffects: false }));
      build.onLoad({ filter: /.*/, namespace: 'handed-over' }, ({ path }) => ({ loader: 'js', contents: path === 'handed-over' ? 'export const page = window;'
        : "import { page } from 'handed-over';\nexport const " + readOnce(path.slice(12)) + ' = page.' + path.slice(12) + ';' }));
    }
    if (short) build.onResolve({ filter: /^short-names$/ }, () => ({ path: resolve(short) }));
    build.onLoad({ filter: /[\\/]src[\\/].*\.jsx?$/ }, (a) => {
      if (a.path.endsWith('jsx-inject.js')) return undefined;
      const code = readFileSync(a.path, 'utf8'), jsx = a.path.endsWith('x'), foreign = /[\\/]vendor[\\/]/.test(a.path);
      const said = foreign ? code + takes(code, jsx, short) : (ours ? settleOurs(settle(code), ours) : settle(code)) + takes(code, jsx, short)
        + wordsOf(code, once).map((n) => '\nimport { ' + readOnce(n) + " } from 'handed-over/" + n + "';").join('');
      return said === code ? undefined : { loader: jsx ? 'jsx' : 'js', contents: said };
    });
  },
});

/** What holds the Scripture Web's graphics programs, in template strings: no minifier looks into those. */
const PROGRAMS = /[\\/]scripture-web[\\/](?:web-renderer|geometry|palette)\.js$/;
/** A program's line breaks, indents and spaces go as well, 1.2 KB that says nothing to the driver; the one line break it needs ends its
 *  first line. A space beside a + or a - stays: "a - -b" is not "a--b". Only a template of several lines is a program.
 *  @param {string} t @returns {string} */
const tight = (t) => (t.includes('\n') ? t.replace(/\s+/g, ' ').replace(/ ?([(){},;=<>*/?:&|]) ?/g, '$1').replace('` ', '`').replace('#version 300 es ', '#version 300 es\n') : t);
/** esbuild's plugin: the programs' comments stay in the source (7 KB of bundle-d; the phone's graphics driver only skips them). esbuild
 *  takes the JavaScript's own comments out first, so a "//" that is still there stands in a program.
 *  @param {string} [short] as above @returns {import('esbuild').Plugin} */
export const programs = (short) => ({
  name: 'programs',
  setup(build) {
    build.onLoad({ filter: PROGRAMS }, async (a) => {
      const { code } = await build.esbuild.transform(settle(readFileSync(a.path, 'utf8')), { legalComments: 'none', charset: 'utf8' });
      const small = code.replace(/\n[ \t]*\/\/[^\n`]*(?=\n)/g, '').replace(/[ \t]+\/\/[^\n`]*/g, '').replace(/`[^`]*`/g, tight);
      return { loader: 'js', contents: small + takes(small, false, short) };
    });
  },
});

/** esbuild's plugin: the journal's styles stand in a script, a rule to a line (styles/journal-styles.js), and no minifier looks into those
 *  strings either. They go in as one sheet, made small as app.css is, with the prefixes Safari's floor needs (4 KB of bundle-b).
 *  @returns {import('esbuild').Plugin} */
export const journalStyles = () => ({
  name: 'journal-styles',
  setup(build) {
    build.onLoad({ filter: /[\\/]styles[\\/]journal-styles\.js$/ }, async (a) => {
      const code = readFileSync(a.path, 'utf8');
      let sheet = '';
      new Function('document', code)({ getElementById: () => null, createElement: () => ({ set textContent(/** @type {string} */ v) { sheet = v; } }), head: { appendChild() {} } });
      const { code: small } = await build.esbuild.transform(sheet, { loader: 'css', minify: true, target: ['chrome108', 'safari16.4', 'ios16.4'] });
      const contents = code.replace(/^ *R\(.*$/gm, '').replace("rules.join('\\n')", () => JSON.stringify(small.trim()));
      if (!sheet || !contents.includes(small.slice(0, 40)) || /^\s*R\(/m.test(contents)) throw new Error('styles/journal-styles.js: a rule is one line, R(\'…\'), and rules.join puts them on the page (tools/esbuild-lent.mjs)');
      return { loader: 'js', contents };
    });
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
  const o = /** @type {any} */ ({ entryPoints: [], inject: [], logLevel: 'info' });
  for (const arg of argv) {
    const m = /^--([a-z-]+)(?:[=:](.+))?$/.exec(arg);
    if (!m) o.entryPoints.push(arg);
    else if (m[1] === 'inject') o.inject.push(m[2]);
    else if (m[1] in FLAGS) Object.assign(o, FLAGS[/** @type {keyof typeof FLAGS} */ (m[1])](m[2]));
    else throw new Error('tools/esbuild-lent.mjs does not pass on ' + arg + ': add it to FLAGS');
  }
  const short = o.inject.find((/** @type {string} */ f) => f.endsWith('/jsx-inject.js'));
  if (short) {
    o.inject = o.inject.filter((/** @type {string} */ f) => f !== short);
    o.define = { ...SHORT };
  }
  o.plugins = [lent(short), programs(short), journalStyles(), settled(short)];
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
  } catch (e) {
    if (!/** @type {any} */ (e).errors?.length) console.error(e);   // a fault of the source esbuild has said itself, one of a plugin it has not
    process.exitCode = 1;
  }
}
