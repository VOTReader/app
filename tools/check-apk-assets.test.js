/* check-apk-assets — the gate must not pass vacuously.
   ─────────────────────────────────────────────────────────────────────────
   tools/check-apk-assets.js proves every RUNTIME-INJECTED asset survives
   app/build.gradle.kts's ignoreAssetsPatterns. It derives BOTH sides by regex
   over source text, and a regex that stops matching does not fail — it finds
   nothing, and "nothing excluded" reads as OK. Two paths make the gate
   vacuous today (found in the 2026-09-01 Verifier orientation):

     1. readIgnorePatterns() returns null when the `ignoreAssetsPatterns +=
        listOf(` block is not matched, and the gate exits 0 with "nothing to
        check". A reformat of build.gradle.kts (`.addAll(`, `= listOf(`, a
        different indent style) silently disarms the only check standing
        between a `<dir>` pattern and a silent NKJV fallback on device.
     2. collectInjectedPaths() finding zero `.src = '…'` sites exits 0 with
        "OK — 0 runtime-injected assets". A loader refactor to
        setAttribute('src', …) or a template literal leaves the gate checking
        an empty list forever, and the list is the whole point.

   The sibling gates already refuse to pass on zero: smoke-lite's linkage
   check and list-runtime-src-assets --check both FAIL when their scan comes
   back empty. This suite holds check-apk-assets to the same standard.

   HOW: the gate resolves ROOT from its own import.meta.url and exports no
   functions, so each case copies the script VERBATIM into a temp mirror of
   the repo layout (tools/ + app/build.gradle.kts + app/src/main/assets/src)
   and runs it as a child process, exactly as the pre-commit hook does. Two
   positive controls prove the harness drives the real gate (a genuine
   exclusion fails, a clean tree passes and reports its count), so the two
   RED cases cannot themselves pass vacuously. */

import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from './test-spawn.js'; // file stdio: no pipe another worker's child can hold
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const HERE = dirname(fileURLToPath(import.meta.url));
const GATE = resolve(HERE, 'check-apk-assets.js');

/** The block exactly as build.gradle.kts writes it (the shape the gate's regex expects). */
const GRADLE_WITH_BLOCK = `
android {
    androidResources {
        ignoreAssetsPatterns += listOf(
            "!.svn", ".*", "<dir>_*",
            "<dir>components", "<dir>hooks", "<dir>ui", "<dir>utils",
            "app.jsx"
        )
    }
}
`;

/** The same intent in a DSL form the gate's regex does not recognise. */
const GRADLE_WITHOUT_BLOCK = `
android {
    androidResources {
        // The list moved to a different DSL form; the gate's regex no longer sees it.
        ignoreAssetsPatterns.addAll(listOf("<dir>src"))
    }
}
`;

/** A loader the gate's regex sees: script.src = 'src/data/bible-studies.js'. */
const LOADER_LITERAL = `
export function loadStudies() {
  const s = document.createElement('script');
  s.src = 'src/data/bible-studies.js';
  document.head.appendChild(s);
}
`;

/** The same loader after a refactor the gate's regex does NOT see. */
const LOADER_INVISIBLE = `
export function loadStudies() {
  const s = document.createElement('script');
  s.setAttribute('src', 'src/data/bible-studies.js');
  document.head.appendChild(s);
}
`;

/**
 * Why this file needs its own timeout, and why it is not a global bump.
 *
 * Every case here does REAL WORK before it can assert: mkdtemp a throwaway
 * repo mirror, write five files into it, copy the gate in, then spawnSync a
 * fresh node process and wait for it. Five cases, five processes. That is the
 * design — the gate resolves ROOT from its own import.meta.url and exports
 * nothing, so driving it any other way would stop testing the thing the
 * pre-commit hook runs.
 *
 * Measured 2026-09-04 on this machine (24 cores): 100-822 ms per case idle,
 * the first case paying node's cold start. Under a full 238-file suite it has
 * been seen at 7.9-11.4 s (Verifier) and once past the 5 s default (Data
 * Builder) — two independent sightings on different branches, so it is load,
 * not a hang. 30 s is ~36x the idle worst case and ~2.6x the worst seen, and
 * still fails fast if a spawn genuinely never returns.
 *
 * Do NOT "fix" this back to the default and do NOT raise testTimeout globally:
 * every other suite in this repo is pure and should keep failing at 5 s.
 */
const SPAWN_TIMEOUT_MS = 30_000;

const mirrors = [];
afterEach(() => { for (const m of mirrors.splice(0)) rmSync(m, { recursive: true, force: true }); });

/**
 * A throwaway repo mirror: the real gate script, a gradle file, one loader
 * module, and the data file the loader names (so the gate's missing-on-disk
 * failure stays out of the cases that are about the ignore list).
 */
function mirror({ gradle, loader, dataFiles = ['bible-studies.js'], rootFiles = [] }) {
  const root = mkdtempSync(join(tmpdir(), 'vot-apk-assets-'));
  mirrors.push(root);
  // The gate is ESM under a .js extension, which node accepts only inside a
  // "type":"module" package — mirror the repo's package.json setting.
  writeFileSync(join(root, 'package.json'), '{ "type": "module" }\n');
  mkdirSync(join(root, 'tools'), { recursive: true });
  copyFileSync(GATE, join(root, 'tools', 'check-apk-assets.js'));
  mkdirSync(join(root, 'app'), { recursive: true });
  writeFileSync(join(root, 'app', 'build.gradle.kts'), gradle);
  const src = join(root, 'app', 'src', 'main', 'assets', 'src');
  mkdirSync(join(src, 'data'), { recursive: true });
  mkdirSync(join(src, 'utils'), { recursive: true });
  writeFileSync(join(src, 'utils', 'translations.js'), loader);
  for (const f of dataFiles) writeFileSync(join(src, 'data', f), 'window.STUB = 1;\n');
  for (const f of rootFiles) { mkdirSync(dirname(join(src, '..', f)), { recursive: true }); writeFileSync(join(src, '..', f), '{}\n'); }
  return root;
}

function runGate(root) {
  const r = spawnSync(process.execPath, [join(root, 'tools', 'check-apk-assets.js')], { encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', all: (r.stdout || '') + (r.stderr || '') };
}

describe('check-apk-assets — the harness drives the real gate (positive controls)', { timeout: SPAWN_TIMEOUT_MS }, () => {
  it('FAILS when a runtime-injected asset is excluded by a <dir> pattern', () => {
    const gradle = GRADLE_WITH_BLOCK.replace('"<dir>ui",', '"<dir>ui", "<dir>data",');
    const r = runGate(mirror({ gradle, loader: LOADER_LITERAL }));
    expect(r.status, r.all).toBe(1);
    expect(r.stderr).toMatch(/\[apk-assets\] FAIL/);
    expect(r.stderr).toContain('src/data/bible-studies.js');
    expect(r.stderr).toContain('<dir>data');
  });

  it('PASSES a tree whose one injected asset survives the list, and reports the count it checked', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_LITERAL }));
    expect(r.status, r.all).toBe(0);
    expect(r.stdout).toMatch(/\[apk-assets\] OK — 1 runtime-injected/);
  });

  it('FAILS when a runtime-injected asset does not exist on disk', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_LITERAL, dataFiles: [] }));
    expect(r.status, 'a missing injected file only warned and the gate still passed:\n' + r.all).toBe(1);
    expect(r.stderr).toMatch(/\[apk-assets\] FAIL/);
    expect(r.stderr).toContain('src/data/bible-studies.js');
  });
});

describe('check-apk-assets — refuses to pass vacuously (RED against the old gate; GREEN since the floors landed 2026-09-01)', { timeout: SPAWN_TIMEOUT_MS }, () => {
  it('FAILS, not "nothing to check", when the ignoreAssetsPatterns block is not found', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITHOUT_BLOCK, loader: LOADER_LITERAL }));
    expect(r.status, 'exit 0 with the block unmatched means the gate is disarmed:\n' + r.all).toBe(1);
    expect(r.stderr).toMatch(/\[apk-assets\]/);
  });

  it('FAILS, not "OK — 0 runtime-injected assets", when the source scan derives zero paths', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_INVISIBLE }));
    expect(r.status, 'exit 0 with zero derived paths means the gate checks nothing:\n' + r.all).toBe(1);
    expect(r.stderr).toMatch(/\[apk-assets\]/);
  });
});

/* search200 B7: the search's substitution lexicon is FETCHED, not injected, so it is named by a shape of its own:
   VotSearchMini.setAlignLexiconSource('search-lexicon.json') in the bundle-d entry, a file at the assets root. */
const LOADER_WITH_LEXICON = LOADER_LITERAL + `
VotSearchMini.setAlignLexiconSource('search-lexicon.json');
`;

describe('check-apk-assets — the search lexicon a loader names (search200 B7)', { timeout: SPAWN_TIMEOUT_MS }, () => {
  it('counts the lexicon among the assets it checks', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_WITH_LEXICON, rootFiles: ['search-lexicon.json'] }));
    expect(r.status, r.all).toBe(0);
    expect(r.stdout).toMatch(/\[apk-assets\] OK — 2 runtime-injected/);
  });

  it('FAILS when the ignore list would leave the lexicon out of the APK', () => {
    const gradle = GRADLE_WITH_BLOCK.replace('"app.jsx"', '"app.jsx", "*.json"');
    const r = runGate(mirror({ gradle, loader: LOADER_WITH_LEXICON, rootFiles: ['search-lexicon.json'] }));
    expect(r.status, r.all).toBe(1);
    expect(r.stderr).toContain('search-lexicon.json');
    expect(r.stderr).toContain('*.json');
  });

  it('FAILS when the lexicon it names is not on disk', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_WITH_LEXICON }));
    expect(r.status, r.all).toBe(1);
    expect(r.stderr).toContain('search-lexicon.json');
  });
});

/* search200 fix1 "ed": every verse's KJV wording is fetched the same way, named by
   VotSearchMini.setKjvTwinSource('search-kjv-twin.json'), a file at the assets root. */
const LOADER_WITH_TWIN = LOADER_LITERAL + `
VotSearchMini.setKjvTwinSource('search-kjv-twin.json');
`;

describe('check-apk-assets — the KJV wording file a loader names (search200 fix1)', { timeout: SPAWN_TIMEOUT_MS }, () => {
  it('counts the file among the assets it checks', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_WITH_TWIN, rootFiles: ['search-kjv-twin.json'] }));
    expect(r.status, r.all).toBe(0);
    expect(r.stdout).toMatch(/\[apk-assets\] OK — 2 runtime-injected/);
  });

  it('FAILS when the ignore list would leave the file out of the APK', () => {
    const gradle = GRADLE_WITH_BLOCK.replace('"app.jsx"', '"app.jsx", "*.json"');
    const r = runGate(mirror({ gradle, loader: LOADER_WITH_TWIN, rootFiles: ['search-kjv-twin.json'] }));
    expect(r.status, r.all).toBe(1);
    expect(r.stderr).toContain('search-kjv-twin.json');
  });

  it('FAILS when the file it names is not on disk', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_WITH_TWIN }));
    expect(r.status, r.all).toBe(1);
    expect(r.stderr).toContain('search-kjv-twin.json');
  });
});

/* Every verse as each translation prints it (2026-12-31), a file in semantic/. */
describe('check-apk-assets — every translation’s words, which a loader names', { timeout: SPAWN_TIMEOUT_MS }, () => {
  const loader = LOADER_LITERAL + `
VotSearchMini.setWordingsSource('semantic/wordings-0a1b2c3d.bin');
`;
  it('counts the file, and FAILS when it is not on disk', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader, rootFiles: ['semantic/wordings-0a1b2c3d.bin'] }));
    expect(r.status, r.all).toBe(0);
    expect(r.stdout).toMatch(/\[apk-assets\] OK — 2 runtime-injected/);
    const without = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader }));
    expect(without.status, without.all).toBe(1);
    expect(without.stderr).toContain('semantic/wordings-0a1b2c3d.bin');
  });
});

/* platform-6 (audit 2026-11-23): the APK packaged 182 src files nothing loads at runtime (all of src/utils, its
   .test.jsx files and a fixture, and 7 reading-plan and manifest modules bundle-d already holds). The gate now derives
   the other side too: a file under src/ that no loader names and no pattern excludes is dead weight, and fails. */
describe('check-apk-assets — no dead src file is packaged (platform-6)', { timeout: SPAWN_TIMEOUT_MS }, () => {
  it('FAILS, naming the file, when a src file nothing loads would ship', () => {
    const gradle = GRADLE_WITH_BLOCK.replace(' "<dir>utils",', '');
    const r = runGate(mirror({ gradle, loader: LOADER_LITERAL }));
    expect(r.status, r.all).toBe(1);
    expect(r.stderr).toMatch(/\[apk-assets\] FAIL/);
    expect(r.stderr).toContain('src/utils/translations.js');
  });

  it('FAILS on a bundled data module left out of the list', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_LITERAL, dataFiles: ['bible-studies.js', 'plan-engine.js'] }));
    expect(r.status, r.all).toBe(1);
    expect(r.stderr).toContain('src/data/plan-engine.js');
  });
});

/* 2026-12-23, the Garden: a data file fetched by name, and a family of pictures named by number in a style's url(). */
const LOADER_WITH_GARDEN = LOADER_LITERAL + `
fetch('garden-pages.json');
const bg = \`url(garden-small-\${n}.webp)\`;
`;

describe('check-apk-assets — the Garden\'s own files', { timeout: SPAWN_TIMEOUT_MS }, () => {
  it('counts the letters\' file and every sheet of small pictures among the assets it checks', () => {
    const r = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_WITH_GARDEN, rootFiles: ['garden-pages.json', 'garden-small-1.webp', 'garden-small-2.webp'] }));
    expect(r.status, r.all).toBe(0);
    expect(r.stdout).toMatch(/\[apk-assets\] OK — 4 runtime-injected/);
  });

  it('FAILS when the ignore list would leave one out of the APK, or it is not on disk', () => {
    const gradle = GRADLE_WITH_BLOCK.replace('"app.jsx"', '"app.jsx", "*.webp"');
    const r = runGate(mirror({ gradle, loader: LOADER_WITH_GARDEN, rootFiles: ['garden-pages.json', 'garden-small-1.webp'] }));
    expect(r.status, r.all).toBe(1);
    expect(r.stderr).toContain('garden-small-1.webp');
    const none = runGate(mirror({ gradle: GRADLE_WITH_BLOCK, loader: LOADER_WITH_GARDEN }));
    expect(none.status, none.all).toBe(1);
    expect(none.stderr).toContain('garden-pages.json');
    expect(none.stderr).toContain('garden-small-1.webp');
  });
});
