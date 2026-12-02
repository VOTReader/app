/* gen-eslint-globals.py — the globals it emits are real bindings (v15-code-health-03).
   ═══════════════════════════════════════════════════════════════════════
   Every name the generator emits becomes an app-wide `readonly` global for
   eslint and an `any` for tsc, so a wrong one does not fail anything: it
   silences no-undef for a name nothing binds. Two leaks did exactly that
   until 2026-09-26: the section-label comments inside the entry files'
   Object.assign(window, {...}) blocks ("// Stores", "// Late stores + data")
   were read as exports, and src/data/*.test.js constants (HERE, DIST, BUNDLES,
   DATA, DOORWAYS) were read as corpus globals. */
import { describe, it, expect, vi } from 'vitest';
import { spawnSync } from './test-spawn.js'; // file stdio: no pipe another worker's child can hold
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { jsBridgeSetters, kotlinEntryPoints, readRegistry } from './bridge-scan.mjs';

// Each case spawns python: ~150 ms alone, past the 20 s default once under a loaded land (11-04).
vi.setConfig({ testTimeout: 120_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
const GENERATED = readFileSync(join(HERE, 'eslint-globals.generated.js'), 'utf8');
const emitted = new Set([...GENERATED.matchAll(/^ {2}([A-Za-z_$][\w$]*): "readonly",$/gm)].map((m) => m[1]));

/** Run one of the generator's functions on `input`, in the generator's own Python. */
function py(fn, input) {
  const code = [
    'import importlib.util, json, sys',
    "spec = importlib.util.spec_from_file_location('g', sys.argv[1])",
    'g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)',
    'text = sys.stdin.read()',
    `r = g.${fn}(text) if '${fn}' == 'strip_js_comments' else sorted(g.${fn}(text, None))`,
    'print(json.dumps(r))',
  ].join('\n');
  for (const exe of ['python', 'python3']) {
    const res = spawnSync(exe, ['-c', code, join(HERE, 'gen-eslint-globals.py')], { input, encoding: 'utf8' });
    if (!res.error && res.status === 0) return JSON.parse(res.stdout);
  }
  throw new Error('gen-eslint-globals.test: no python on PATH could run the generator');
}

describe('gen-eslint-globals', () => {
  it('the checked-in list parsed (a dead matcher would pass every case below)', () => {
    expect(emitted.size).toBeGreaterThan(500);
    expect(emitted.has('React')).toBe(true);
    expect(emitted.has('AnnotationStore')).toBe(true);
    // index.html's top-level `const root = ReactDOM.createRoot(...)` IS a
    // script-scope binding every later classic script sees: it stays.
    expect(emitted.has('root')).toBe(true);
  });

  it('emits no section-label word and no test-file constant', () => {
    for (const name of ['Stores', 'Components', 'Hooks', 'Data', 'data', 'Renderer', 'Utilities', 'Screens', 'Sheets',
      'HERE', 'DIST', 'BUNDLES', 'DATA', 'DOORWAYS']) {
      expect(emitted.has(name), `${name} is emitted as a global`).toBe(false);
    }
  });

  it('tsc gets React and ReactDOM typed, not any (v15-code-health-02)', () => {
    const dts = readFileSync(join(HERE, 'globals.generated.d.ts'), 'utf8');
    expect(dts).toContain("declare const React: typeof import('react');");
    expect(dts).toContain("declare const ReactDOM: typeof import('react-dom') & typeof import('react-dom/client');");
  });

  it('tsc gets each hook typed from its module, and the strict pass gets it as any (v15-code-health-09)', () => {
    const dts = readFileSync(join(HERE, 'globals.generated.d.ts'), 'utf8');
    const typed = readFileSync(join(HERE, 'hook-globals.generated.d.ts'), 'utf8');
    const loose = readFileSync(join(HERE, 'hook-globals.any.generated.d.ts'), 'utf8');
    expect(typed).toContain("declare const useNav: typeof import('../app/src/main/assets/src/hooks/use-nav.js').useNav;");
    expect(typed).toContain("declare const useTabs: typeof import('../app/src/main/assets/src/hooks/use-tabs.js').useTabs;");
    expect(loose).toContain('declare const useNav: any;');
    expect(dts).not.toMatch(/declare const useNav\b/);   // declared twice is a tsc error
    const names = (t) => [...t.matchAll(/^declare const (\w+):/gm)].map((m) => m[1]);
    expect(names(loose)).toEqual(names(typed));
    for (const [cfg, file] of [['tsconfig.json', 'tools/hook-globals.generated.d.ts'], ['tsconfig.strict-data.json', 'tools/hook-globals.any.generated.d.ts']]) {
      expect(JSON.parse(readFileSync(join(HERE, '..', cfg), 'utf8')).include).toContain(file);
    }
  });

  it('Window names every bridge and has no index signature (typed-bridges)', () => {
    // With `[key: string]: any` on Window, tsc passed any window.__x at all, so a misspelt bridge was a silent
    // no-op. The generator's scan and bridge-scan.mjs's are two readers of one thing: this holds them together.
    const dts = readFileSync(join(HERE, 'globals.generated.d.ts'), 'utf8');
    const block = (/interface Window \{\n([\s\S]*?)\n\}/.exec(dts) || ['', ''])[1];
    expect(block).not.toMatch(/\[\s*\w+\s*:\s*string\s*\]/);
    const members = new Set([...block.matchAll(/^ {2}([A-Za-z_$][\w$]*): any;$/gm)].map((m) => m[1]));
    const want = [...jsBridgeSetters().keys(), ...kotlinEntryPoints().keys(), ...(readRegistry()?.headings ?? []).map((h) => h.name),
      'AndroidBridge', 'AnnotationStore', 'React'];
    expect(want.length).toBeGreaterThan(60);   // a dead scan would pass the line below
    expect(want.filter((n) => !members.has(n))).toEqual([]);
  });

  it('tsc passes a bridge the page sets and fails a misspelt one (typed-bridges)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vot-window-dts-'));
    try {
      writeFileSync(join(dir, 'probe.js'), 'if (window.__goHome) window.__goHome();\nif (window.__gohome) window.__gohome();\n');
      writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({
        compilerOptions: { allowJs: true, checkJs: true, noEmit: true, strict: false, skipLibCheck: true, target: 'ES2020', module: 'ES2020', moduleResolution: 'bundler', types: [] },
        files: [join(HERE, 'globals.generated.d.ts'), join(dir, 'probe.js')],
      }));
      const res = spawnSync(process.execPath, [join(HERE, '..', 'node_modules', 'typescript', 'bin', 'tsc'), '-p', dir], { encoding: 'utf8' });
      const out = String(res.stdout || '') + String(res.stderr || '');
      expect(out).toMatch(/probe\.js\(2,\d+\): error TS\d+: Property '__gohome' does not exist/);
      expect(out).not.toMatch(/probe\.js\(1,/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('an export block reads identifiers, never its comments', () => {
    const entry = [
      'Object.assign(window, {',
      '  // Stores',
      '  AnnotationStore, NoteStore,',
      '  /* Late stores + data */',
      '  ThumbStore, // trailing words here',
      '});',
    ].join('\n');
    expect(py('extract_object_assign_idents', entry)).toEqual(['AnnotationStore', 'NoteStore', 'ThumbStore']);
  });

  it('the comment stripper leaves strings whole and keeps every line', () => {
    const src = "a // x\nb /* y\nz */ c 'http://q' \"//\" `/*` d 'it\\'s // no'";
    const out = py('strip_js_comments', src);
    expect(out.split('\n')).toHaveLength(3);
    expect(out).toContain("'http://q'");
    expect(out).toContain('"//"');
    expect(out).toContain('`/*`');
    expect(out).toContain("'it\\'s // no'");
    expect(out).not.toMatch(/\bx\b|\by\b|\bz\b/);
  });
});

/* arch-3 (lw-engine-4, 2026-12-02): the ten most-used module globals are typed from their one exporting module.
   A rename or a second exporter drops a name back to `any` silently; this says which. */
describe('module globals typed from their module (arch-3)', () => {
  const HERE = dirname(fileURLToPath(import.meta.url));
  const typed = readFileSync(join(HERE, 'hook-globals.generated.d.ts'), 'utf8');
  const anyFile = readFileSync(join(HERE, 'hook-globals.any.generated.d.ts'), 'utf8');
  const all = readFileSync(join(HERE, 'globals.generated.d.ts'), 'utf8');
  for (const name of ['PlatformBridge', 'AudioPlayer', 'JournalStore', 'NoteStore', 'JournalHelpers',
    'AnnotationStore', 'ReadingStatsStore', 'BookmarkStore', 'LinkStore', 'JournalMediaStore']) {
    it(name + ' is typeof import(its module), `any` only for the strict-data program, and declared once', () => {
      const line = typed.split('\n').find((l) => l.startsWith('declare const ' + name + ': ')) || '';
      expect(line.startsWith('declare const ' + name + ": typeof import('../app/src/main/assets/src/")).toBe(true);
      expect(line.endsWith("')." + name + ';')).toBe(true);
      expect(anyFile.split('\n')).toContain('declare const ' + name + ': any;');
      expect(all.split('\n').some((l) => l.startsWith('declare const ' + name + ':'))).toBe(false);
    });
  }
});
