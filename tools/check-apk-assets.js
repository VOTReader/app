#!/usr/bin/env node
/* check-apk-assets — the APK must still contain every RUNTIME-INJECTED asset.
 * ═══════════════════════════════════════════════════════════════════════
 * WHY THIS GATE EXISTS
 * app/build.gradle.kts trims dead weight out of the packaged assets via
 * androidResources.ignoreAssetsPatterns. That list is basename-matched and
 * has no negative-include, so it is easy to exclude something that IS
 * needed. It happened once: `<dir>src` removed assets/src/ wholesale, which
 * also removed the nine alternate Bible translations (NKJV-R and KJV-R
 * among them) and bible-studies.js — ~36 MB that src/data/translations.js
 * injects at runtime as <script src="src/data/…">. Nothing failed loudly:
 * the translation loader's onerror resolves, so every non-default
 * translation silently fell back to NKJV and Studies dead-ended.
 *
 * index.html's own <script>/<link> tags are NOT the whole runtime surface.
 * This gate reads the DYNAMIC injections out of the source and proves each
 * one survives the ignore list. Two loader shapes are recognised:
 * `addScript('src/data/…', …)` (utils/add-script.js; also a bare `el.src = …`) and, since c41, the app's own
 * lazy-loader primitive `__makeLazyLoader(name, 'src/data/…', …)` used by
 * src/utils/sync-loaders.js for the read-along timing files — a shape this
 * gate could not see before, which would have let a "dead weight" exclusion
 * of audio-sync.js break read-along on the APK with every gate green. A third,
 * since search200 B7: `setAlignLexiconSource('search-lexicon.json')`, the
 * search's substitution lexicon, fetched (not injected) beside the index; and
 * `setKjvTwinSource('search-kjv-twin.json')`, every verse's KJV wording, alike.
 *
 * Run: node tools/check-apk-assets.js
 * Exits non-zero (and explains) when a needed asset would be excluded.
 *
 * NON-VACUITY FLOORS (2026-09-01, tools/check-apk-assets.test.js): both sides
 * of this check are derived by regex over source text, and a regex that stops
 * matching finds nothing rather than failing. So the gate REFUSES to pass when
 * the ignoreAssetsPatterns block cannot be found (a reformat of
 * build.gradle.kts would otherwise disarm it silently) and when the source
 * scan derives zero runtime-injected paths (a loader refactor to
 * setAttribute('src', ...) would otherwise leave it checking an empty list
 * forever). Same standard as smoke-lite's linkage check and
 * list-runtime-src-assets --check, which already fail on an empty scan.
 */
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = join(ROOT, 'app', 'src', 'main', 'assets');
const GRADLE = join(ROOT, 'app', 'build.gradle.kts');

/** Every `addScript('literal', …)` (utils/add-script.js) and `script.src = 'literal'` in the assets source tree. */
function collectInjectedPaths() {
  const found = new Set();
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'dist') walk(p); continue; }
      if (!/\.(js|jsx)$/.test(e.name) || /\.test\.(js|jsx)$/.test(e.name)) continue;
      const src = readFileSync(p, 'utf8');
      // addScript('src/data/bible-studies.js', …), script.src = 'src/data/bible-studies.js'
      for (const m of src.matchAll(/(?:\.src\s*=|addScript\()\s*['"]([^'"]+\.js)['"]/g)) found.add(m[1]);
      // addScript('src/data/bible-' + code + '.js', …)  → expand the family
      for (const m of src.matchAll(/(?:\.src\s*=|addScript\()\s*['"]([^'"]*\/)([a-z-]*)-['"]\s*\+/gi)) {
        found.add({ dir: m[1], prefix: m[2] + '-' });
      }
      // __makeLazyLoader('audio-sync', 'src/data/audio-sync.js', null) — the
      // app's own loader primitive (index.html), used by src/utils/sync-loaders.js
      // for the read-along timing files. Same two shapes as `.src =` above.
      for (const m of src.matchAll(/__makeLazyLoader\(\s*[^,()]+,\s*['"]([^'"]+\.js)['"]/g)) found.add(m[1]);
      for (const m of src.matchAll(/__makeLazyLoader\(\s*[^,()]+,\s*['"]([^'"]*\/)([a-z-]*)-['"]\s*\+/gi)) {
        found.add({ dir: m[1], prefix: m[2] + '-' });
      }
      // VotSearchMini.setAlignLexiconSource('search-lexicon.json') — the search's
      // substitution lexicon (search200 B7), fetched beside the index; without it
      // a quote with a traded word is ranked as if the lexicon did not exist.
      for (const m of src.matchAll(/setAlignLexiconSource\(\s*['"]([^'"]+)['"]\s*\)/g)) found.add(m[1]);
      // VotSearchMini.setKjvTwinSource('search-kjv-twin.json') — every verse's KJV
      // wording (search200 fix1 "ed"), fetched the same way; without it a verse is
      // searched in the reader's edition alone.
      for (const m of src.matchAll(/setKjvTwinSource\(\s*['"]([^'"]+)['"]\s*\)/g)) found.add(m[1]);
      // VotSearchMini.setReaderWordsSource('search-words.json') — the synonyms and named passages —,
      // setWorthSource('search-worth.json'), the verses that matter most, and setWordingsSource('semantic/wordings-<sha8>.bin'),
      // every verse as each translation prints it, alike.
      for (const m of src.matchAll(/set(?:ReaderWords|Worth|Wordings)Source\(\s*['"]([^'"]+)['"]\s*\)/g)) found.add(m[1]);
      // lines-${edition}.json — where a poem's lines begin, one file an edition (ui/components/VerseLines.jsx fileOf).
      if (/`lines-\$\{[^}]*\}\.json`/.test(src)) readdirSync(ASSETS).filter((f) => /^lines-[a-z]+\.json$/.test(f)).forEach((f) => found.add(f));
      // fetch('garden-pages.json') — a data file fetched by name (utils/garden.js: the letters of the Garden's pages).
      for (const m of src.matchAll(/\bfetch\(\s*['"]([^'":]+\.json)['"]/g)) found.add(m[1]);
      // garden-small-${sheet}.webp — the Garden's small pictures, a family by number (utils/garden.js gardenSmall).
      for (const m of src.matchAll(/url\(([a-z-]+-)\$\{[^}]*\}(\.webp)\)/g)) {
        const sheets = readdirSync(ASSETS).filter((f) => f.startsWith(m[1]) && f.endsWith(m[2]));
        if (sheets.length) sheets.forEach((f) => found.add(f)); else found.add(m[1] + '1' + m[2]);
      }
    }
  };
  walk(ASSETS);
  return found;
}

/** Resolve a concatenation-built family (src/data/bible-<code>.js) to real files. */
function expandFamily(entry) {
  const dir = join(ASSETS, entry.dir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.startsWith(entry.prefix) && f.endsWith('.js') && !f.includes('.test.'))
    .map((f) => entry.dir + f);
}

/** The ignoreAssetsPatterns list, as written in build.gradle.kts. */
function readIgnorePatterns() {
  const g = readFileSync(GRADLE, 'utf8');
  const block = g.match(/ignoreAssetsPatterns\s*\+=\s*listOf\(([\s\S]*?)\n\s*\)/);
  if (!block) return null;
  return [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/** Does an aapt basename pattern exclude this relative asset path? */
function isExcluded(relPath, patterns) {
  const parts = relPath.split('/');
  const base = parts[parts.length - 1];
  const dirs = parts.slice(0, -1);
  for (const raw of patterns) {
    if (raw.startsWith('!')) continue;          // "!" only suppresses the warning
    let pat = raw, kind = 'any';
    if (pat.startsWith('<dir>')) { kind = 'dir'; pat = pat.slice(5); }
    else if (pat.startsWith('<file>')) { kind = 'file'; pat = pat.slice(6); }
    const match = (name) => {
      if (pat.startsWith('*')) return name.toLowerCase().endsWith(pat.slice(1).toLowerCase());
      if (pat.endsWith('*')) return name.toLowerCase().startsWith(pat.slice(0, -1).toLowerCase());
      return name.toLowerCase() === pat.toLowerCase();
    };
    if (kind !== 'file' && dirs.some(match)) return raw;   // an ancestor dir is ignored
    if (kind !== 'dir' && match(base)) return raw;
  }
  return null;
}

const patterns = readIgnorePatterns();
if (!patterns) {
  console.error('[apk-assets] FAIL — no `ignoreAssetsPatterns += listOf(` block found in');
  console.error('app/build.gradle.kts, so there is nothing to check the runtime assets');
  console.error('against. If the list moved to another DSL form (.addAll, = listOf, a');
  console.error('different indent), teach readIgnorePatterns() the new shape; if the list');
  console.error('is gone, retire this gate deliberately. A gate that finds no list must');
  console.error('not report success.');
  process.exit(1);
}

const needed = [];
for (const entry of collectInjectedPaths()) {
  for (const rel of (typeof entry === 'string' ? [entry] : expandFamily(entry))) {
    // One file can be reached twice — an exact literal AND a family prefix, or
    // two prefixes (bible- and bible-sync- both cover the Bible timings). Count
    // it once so the reported total is the number of files, not of matches.
    if (!needed.includes(rel)) needed.push(rel);
  }
}

if (needed.length === 0) {
  console.error('[apk-assets] FAIL — the source scan derived 0 runtime-injected paths, so');
  console.error('this gate would be checking an empty list. The lazy loaders inject their');
  console.error('scripts as `el.src = "src/data/..."`; if one was refactored to');
  console.error('setAttribute("src", ...) or a template literal, teach collectInjectedPaths()');
  console.error('the new shape. A gate that checks nothing must not report success.');
  process.exit(1);
}

const missing = [];
const violations = [];
for (const rel of needed) {
  if (!existsSync(join(ASSETS, rel))) { missing.push(rel); continue; }
  const by = isExcluded(rel, patterns);
  if (by) violations.push({ rel, by });
}

if (missing.length) {
  console.error('\n[apk-assets] FAIL — these are injected at RUNTIME but do not exist on disk:\n');
  for (const m of missing) console.error('   ' + m);
  console.error('\nA loader names a file that was renamed or deleted. The app would still');
  console.error('build and boot, then fail silently at the feature. Fix the loader string');
  console.error('or restore the file.\n');
  process.exit(1);
}

if (violations.length) {
  console.error('\n[apk-assets] FAIL — these are injected at RUNTIME but would be');
  console.error('excluded from the packaged APK by ignoreAssetsPatterns:\n');
  for (const v of violations) console.error(`   ${v.rel}\n      excluded by pattern: "${v.by}"`);
  console.error('\nThe app would still build and boot, then fail silently at the');
  console.error('feature (the translation loader\'s onerror falls back to NKJV).');
  console.error('Narrow the pattern in app/build.gradle.kts.\n');
  process.exit(1);
}

/* THE OTHER SIDE: DEAD WEIGHT (platform-6, audit 2026-11-23). The APK packaged 182 src files nothing loads at
   runtime: all of src/utils (its .test.jsx files and a fixture too), and 7 data modules bundle-d already holds. A file
   under src/ that no loader above names and no pattern excludes ships for nothing, so it fails here: add its name (or
   its directory) to ignoreAssetsPatterns, or, if the app loads it at runtime, teach collectInjectedPaths() the shape. */
const dead = [];
const walkSrc = (dir, rel) => {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const r = rel + '/' + e.name;
    if (isExcluded(r, patterns)) continue;
    if (e.isDirectory()) walkSrc(join(dir, e.name), r);
    else if (!needed.includes(r)) dead.push(r);
  }
};
walkSrc(join(ASSETS, 'src'), 'src');
if (dead.length) {
  console.error('\n[apk-assets] FAIL — these src files would be packaged in the APK, but nothing loads them at runtime:\n');
  for (const d of dead.slice(0, 40)) console.error('   ' + d);
  if (dead.length > 40) console.error(`   ... and ${dead.length - 40} more`);
  console.error("\nThey are bundled into dist/ (or dead). Exclude them in app/build.gradle.kts's");
  console.error('ignoreAssetsPatterns; if one IS loaded at runtime, teach this gate the loader.\n');
  process.exit(1);
}

console.log(`[apk-assets] OK — ${needed.length} runtime-injected assets all survive the ignore list (${patterns.length} patterns), and no dead src file is packaged.`);
