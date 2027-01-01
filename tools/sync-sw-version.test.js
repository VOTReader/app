/* What the build writes into service-worker.js: the version, the hash of every file, and the worker's own. A wrong one and every
   reader's phone refuses the update. The script rewrites the real worker when it runs, so each case gives it a small
   repository of its own. That the hashes are those of the real files is asked at every ship (check-asset-integrity.js). */

import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from './test-spawn.js'; // file stdio: no pipe another worker's child can hold
import { createHash } from 'node:crypto';
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

const INT_BEGIN = '// ── BEGIN GENERATED: ASSET_INTEGRITY (tools/sync-sw-version.js) ──';
const INT_END = '// ── END GENERATED: ASSET_INTEGRITY ──';
const REV_BEGIN = '// ── BEGIN GENERATED: ASSET_REVISIONS (tools/sync-sw-version.js) ──';
const REV_END = '// ── END GENERATED: ASSET_REVISIONS ──';

const mirrors = [];
afterEach(() => { for (const m of mirrors.splice(0)) rmSync(m, { recursive: true, force: true }); });

function defaultCore() {
  return [
    "'./',",
    "'./index.html',",
    "'./dist/app.min.css',",
    "'./manifest.json',",
    "'./dist/bundle-a.js',",
    "'./logo.png',",
  ];
}

function defaultCritical() {
  return ["'./',", "'./index.html',", "'./dist/app.min.css',"];
}

/** A small synthetic service-worker.js with the same shapes the script parses. */
function swText(o = {}) {
  const lines = [];
  if (o.cacheVersion !== false) {
    lines.push(`const CACHE_VERSION = '${o.cacheVersion ?? 'v0.0.0-0000000000'}';`);
  }
  if (o.fingerprint) lines.push("const WORKER_FINGERPRINT = '';");
  if (o.extraCode) lines.push(o.extraCode);
  if (o.core !== false) {
    lines.push('const CORE_ASSETS = [');
    lines.push(...(o.core ?? defaultCore()));
    lines.push('];');
  }
  if (o.critical !== false) {
    lines.push('const CRITICAL_ASSETS = new Set([');
    lines.push(...(o.critical ?? defaultCritical()));
    lines.push(']);');
  }
  lines.push('const CORPUS_PRECACHE = [');
  lines.push(...(o.corpus ?? ["'./corpus/bundle-a.json',", "'./corpus/missing.json',"]));
  lines.push('];');
  lines.push('const READING_FONT_PRECACHE = [');
  lines.push(...(o.fonts ?? ["'./fonts/reading/lexend-latin-400-normal.woff2',"]));
  lines.push('];');
  if (o.integrity === 'missing') {
    // no integrity block at all
  } else if (o.integrity === 'duplicate') {
    lines.push(INT_BEGIN, 'const ASSET_INTEGRITY = {};', INT_END);
    lines.push(INT_BEGIN, 'const ASSET_INTEGRITY = {};', INT_END);
  } else if (o.integrity === 'misordered') {
    lines.push(INT_END, 'const ASSET_INTEGRITY = {};', INT_BEGIN);
  } else {
    lines.push(INT_BEGIN, 'const ASSET_INTEGRITY = {};', INT_END);
  }
  if (o.revisions === 'missing') {
    // no revisions block at all
  } else if (o.revisions === 'duplicate') {
    lines.push(REV_BEGIN, 'const ASSET_REVISIONS = {};', REV_END);
    lines.push(REV_BEGIN, 'const ASSET_REVISIONS = {};', REV_END);
  } else {
    lines.push(REV_BEGIN, 'const ASSET_REVISIONS = {};', REV_END);
  }
  return lines.join('\n') + '\n';
}

// Fixture assets (paths relative to app/src/main/assets). The PNG bytes
// carry a 0x0d so the CR-strip is exercised on a binary revision too.
const DEFAULT_FILES = {
  'index.html': '<!doctype html><html><body>hi</body></html>\n',
  'dist/app.min.css': 'body{margin:0}\n',
  'manifest.json': '{"name":"vot"}\n',
  'dist/bundle-a.js': "console.log('a');\n",
  'logo.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'corpus/bundle-a.json': '{"corpus":1}\n',
  'fonts/reading/lexend-latin-400-normal.woff2': Buffer.from([0, 1, 2, 3]),
  'src/data/extra.js': 'export const X = 1;\n',
};

// A runtime loader under src/: deriveRuntimeSrcAssets() picks up both
// references; ghost.js does not exist on disk, so it gets no revision.
const DEFAULT_LOADER = "const s = document.createElement('script');\ns.src = 'src/data/extra.js';\ns.src = 'src/data/ghost.js';\n";

/** A throwaway repo mirror with the real script + fixture assets. */
function mirror(o = {}) {
  const root = mkdtempSync(join(tmpdir(), 'vot-sw-version-'));
  mirrors.push(root);
  // "type": "module" — the script and its import are ESM (.js, import syntax).
  writeFileSync(join(root, 'package.json'),
    JSON.stringify({ name: 'vot-test', type: 'module', version: o.version ?? '1.2.3' }) + '\n');
  const toolsDir = join(root, 'tools');
  mkdirSync(toolsDir, { recursive: true });
  for (const f of ['sync-sw-version.js', 'list-runtime-src-assets.js', 'translation-lines.js', 'bytes.mjs']) copyFileSync(join(HERE, f), join(toolsDir, f));
  writeFileSync(join(toolsDir, 'build.py'), '# stub: no src/data files are concatenated into a bundle\n');
  const assetsDir = join(root, 'app', 'src', 'main', 'assets');
  mkdirSync(join(assetsDir, 'src'), { recursive: true });
  const files = { ...DEFAULT_FILES, ...(o.files ?? {}) };
  for (const rel of o.removeFiles ?? []) delete files[rel];
  for (const [rel, content] of Object.entries(files)) {
    const fp = join(assetsDir, rel);
    mkdirSync(dirname(fp), { recursive: true });
    writeFileSync(fp, content);
  }
  if (o.loader !== false) {
    writeFileSync(join(assetsDir, 'src', 'loader.js'), o.loader ?? DEFAULT_LOADER);
  }
  writeFileSync(join(assetsDir, 'service-worker.js'), swText(o.sw ?? {}));
  return { root, swPath: join(assetsDir, 'service-worker.js') };
}

function runScript(root) {
  const r = spawnSync(process.execPath, [join(root, 'tools', 'sync-sw-version.js')], {
    encoding: 'utf8', cwd: root,
  });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

const crStrip = (buf) => Buffer.from(buf).filter((b) => b !== 0x0d);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const asBuffer = (c) => (Buffer.isBuffer(c) ? c : Buffer.from(c));

function versionOf(sw) {
  const m = sw.match(/const CACHE_VERSION = '([^']+)';/);
  return m ? m[1] : null;
}

/** Parse a generated map block ('path': '<64 hex>',) into an object. */
function mapOf(sw, begin, end) {
  const bi = sw.indexOf(begin);
  const ei = sw.indexOf(end);
  if (bi === -1 || ei === -1) return null;
  return Object.fromEntries(
    [...sw.slice(bi, ei).matchAll(/'([^']+)': '([0-9a-f]{64})',/g)].map((x) => [x[1], x[2]]),
  );
}

/** The digest the script should produce for `files` ({ './path': content }): sha256
 * over (path + CR-stripped bytes) per file, paths sorted — the script's own algorithm. */
function expectedDigest(files) {
  const hash = createHash('sha256');
  for (const p of Object.keys(files).sort()) {
    hash.update(p);
    hash.update(crStrip(asBuffer(files[p])));
  }
  return hash.digest('hex').slice(0, 10);
}

// The five core files the default mirror hashes (all exist on disk).
const DEFAULT_CORE_FILES = {
  './dist/app.min.css': DEFAULT_FILES['dist/app.min.css'],
  './dist/bundle-a.js': DEFAULT_FILES['dist/bundle-a.js'],
  './index.html': DEFAULT_FILES['index.html'],
  './logo.png': DEFAULT_FILES['logo.png'],
  './manifest.json': DEFAULT_FILES['manifest.json'],
};

const ran = (o) => { const m = mirror(o), r = runScript(m.root); expect(r.status, r.stderr).toBe(0); return { ...m, sw: readFileSync(m.swPath, 'utf-8') }; };
const fingerprint = (sw) => (/const WORKER_FINGERPRINT = '([^']*)';/.exec(sw) || [])[1];

describe('sync-sw-version', () => {
  it('writes the version, the hash of every file there is and the worker\'s own; a second run changes nothing', () => {
    const { root, swPath, sw } = ran({ sw: { fingerprint: true } });
    expect(versionOf(sw)).toBe('v1.2.3-' + expectedDigest(DEFAULT_CORE_FILES));
    const hashes = (names) => Object.fromEntries(names.map((n) => ['./' + n, sha(crStrip(asBuffer(DEFAULT_FILES[n])))]));
    const core = hashes(['index.html', 'dist/app.min.css', 'manifest.json', 'dist/bundle-a.js']);
    expect(mapOf(sw, INT_BEGIN, INT_END)).toEqual({ ...core, './': core['./index.html'] });
    // the rest: pictures, texts, fonts and what src/ loads while it runs; what is listed and not there has none
    expect(mapOf(sw, REV_BEGIN, REV_END)).toEqual(hashes(['corpus/bundle-a.json', 'fonts/reading/lexend-latin-400-normal.woff2', 'logo.png', 'src/data/extra.js']));
    expect(fingerprint(sw)).toBe(sha(sw.replace(/(const WORKER_FINGERPRINT = ')[^']*/, '$1')).slice(0, 12));
    expect(runScript(root).stdout).toContain('already');
    expect(readFileSync(swPath, 'utf-8')).toBe(sw);
  });

  it('a changed file is another version, line ends are not, and the worker\'s own code shows in its fingerprint alone', () => {
    const was = ran({ sw: { fingerprint: true } }).sw;
    expect(versionOf(ran({ sw: { fingerprint: true }, files: { 'index.html': '<!doctype html><html><body>CHANGED</body></html>\n' } }).sw)).not.toBe(versionOf(was));
    expect(ran({ sw: { fingerprint: true }, files: { 'index.html': '<!doctype html><html><body>hi</body></html>\r\n' } }).sw).toBe(was);
    const worker = ran({ sw: { fingerprint: true, extraCode: 'function workerOnlyFix() {}' } }).sw;
    expect(versionOf(worker)).toBe(versionOf(was));
    expect(fingerprint(worker)).not.toBe(fingerprint(was));
  });

  it('the poem lines of the translations stand in it as the one list has them; one without a file is left out (docs/DATA-FORMATS.md)', () => {
    const page = (...ids) => `<script>\nconst TRANSLATION_OPTIONS = [\n${ids.map((id) => `  { id: '${id}', label: 'X', desc: 'X — x' },\n`).join('')}];\n</script>\n`;
    const core = [...defaultCore(), '  // ── BEGIN GENERATED: lines-<translation>.json (tools/sync-sw-version.js) ──', "  './lines-old.json',", '  // ── END GENERATED: lines-<translation>.json ──'];
    const listed = (sw) => Object.keys(mapOf(sw, INT_BEGIN, INT_END)).filter((f) => f.includes('lines-'));
    const { root, swPath, sw } = ran({ files: { 'lines-nkjv.json': '{"a":1}\n', 'lines-web.json': '{"b":1}\n', 'lines-old.json': '{"c":1}\n', 'index.html': page('nkjv', 'rnkjv', 'web') }, sw: { core } });
    expect(listed(sw)).toEqual(['./lines-nkjv.json', './lines-web.json']);
    writeFileSync(join(dirname(swPath), 'index.html'), page('nkjv'));
    runScript(root);
    expect(listed(readFileSync(swPath, 'utf-8'))).toEqual(['./lines-nkjv.json']);
  });

  it('a file the app cannot start without, missing or without a hash, stops the build', () => {
    for (const [o, why] of [
      [{ removeFiles: ['dist/bundle-a.js'] }, "'./dist/bundle-a.js' but it does not exist"],
      [{ sw: { critical: [...defaultCritical(), "'./logo.png',"] } }, 'have no integrity hash'],
      [{ sw: { core: [...defaultCore(), "'dist/bundle-b.js',"] }, files: { 'dist/bundle-b.js': '1\n' } }, 'parse desync'],
    ]) {
      const { root } = mirror(o), r = runScript(root);
      expect(r.status, why).toBe(1);
      expect(r.stderr).toContain(why);
    }
  });
});
