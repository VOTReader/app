#!/usr/bin/env python3
"""Generate tools/eslint-globals.generated.js + tools/globals.generated.d.ts
by scanning all sources of window-attached globals.

  eslint.config.js imports the .js file.
  tsconfig.json includes the .d.ts file (Q4 — types the cross-bundle
  boundary globals as `any` so the in-scope Q4 layers — utils/stores/hooks —
  can typecheck without declaring 330 individual ambient types).

Runs as part of `npm run lint` (chained before eslint) and is diff-checked
by `npm run smoke-lite` (checkGlobalsMirror regenerates + `git diff
--exit-code`). The pre-commit hook also runs `npm run lint:globals` when the
commit stages a .js/.jsx file under src/, index.html or this generator, then
stages all four generated files before lint-staged; it fails the commit if the
regeneration fails.

Sources scanned:
  1. Every file in ENTRY_FILES below (_entry-b.js, _entry.js, _entry-d.js;
     _entry-e..h folded into d by lz1) — Object.assign(window, {...}) blocks (the
     canonical export point for each bundle's modules).
  2. index.html — top-level `const|let|var|function|class NAME` declarations
     inside the inline <script> blocks (TabsContext, BIBLE_BOOK_LIST,
     COLLECTIONS, the hook-DAG-style declarations, etc.).
  3. index.html — `window.NAME = …` assignments (the lexical-mirror script
     + any runtime window writes inside inline boot code).
  4. src/data/*.js — top-level UPPER_CASE_DECL declarations (corpus data
     globals like LETTERS_V1, MATTHEW, BIBLE_STUDIES, BOOKS, etc.).
  5. A hand-maintained VENDOR list (React, ReactDOM, FlexSearch, etc.
     — globals from .min.js files we don't parse).

Outputs:
  tools/eslint-globals.generated.js — `readonly` mode for everything
  tools/globals.generated.d.ts      — `declare const X: any;` for everything
                                       + `interface Window` naming every
                                       property the page, the Kotlin host or
                                       a tool puts on window (window_members
                                       below). No index signature: tsc refuses
                                       a `window.__x` read that nothing sets.
  tools/hook-globals.generated.d.ts + hook-globals.any.generated.d.ts
                                     — the hook globals, typed and as `any`
                                       (see OUT_HOOKS_DTS below).
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

ENTRY_FILES = [
    ROOT / 'app/src/main/assets/src/stores/_entry-b.js',
    ROOT / 'app/src/main/assets/src/renderer/_entry.js',
    ROOT / 'app/src/main/assets/src/ui/_entry-d.js',
]
INDEX_HTML = ROOT / 'app/src/main/assets/index.html'
DATA_DIR = ROOT / 'app/src/main/assets/src/data'
OUT_FILE = ROOT / 'tools/eslint-globals.generated.js'
OUT_DTS = ROOT / 'tools/globals.generated.d.ts'
# The hook globals live in their own pair of files: typed for tsconfig.json,
# `any` for tsconfig.strict-data.json, whose strictNullChecks would otherwise
# follow each typed hook into its module and check every hook under it.
OUT_HOOKS_DTS = ROOT / 'tools/hook-globals.generated.d.ts'
OUT_HOOKS_ANY_DTS = ROOT / 'tools/hook-globals.any.generated.d.ts'

SRC_DIR = ROOT / 'app/src/main/assets/src'
KOTLIN_DIR = ROOT / 'app/src/main/java'
BRIDGES_MD = ROOT / 'BRIDGES.md'

VENDOR_GLOBALS = [
    'React', 'ReactDOM',
    'VotSearchData',
]

# The globals tsc gets a REAL type for instead of `any` (v15-code-health-02).
# With React as `any`, tsc checked no JSX prop and no hook call anywhere. The
# types come from @types/react / @types/react-dom, pinned in package.json to
# the major of the vendored runtime (react.min.js, 18.2.0; react-version.test.js
# holds both to it).
TYPED_GLOBALS = {
    'React': "typeof import('react')",
    'ReactDOM': "typeof import('react-dom') & typeof import('react-dom/client')",
}


# Hooks are typed from their module (v15-code-health-09): a bare-name global
# `useX` that exactly one src/hooks/*.js module exports gets that export's
# type (in OUT_HOOKS_DTS), so App()'s navigation state and the route deps it
# hands to buildScreenRoutes stop being `any` at their source.
HOOKS_DIR = ROOT / 'app/src/main/assets/src/hooks'


# arch-3 (audit 2026-11-23): the ten most-used module globals, by bare-name uses in src outside the files that
# import them (lw-engine-4, 2026-12-02), are typed from the one module that exports each, beside the hooks in
# hook-globals*.generated.d.ts. Components and corpus data stay `any` (JSX props and multi-MB data are their own job).
MODULE_TYPED_GLOBALS = ['PlatformBridge', 'AudioPlayer', 'JournalStore', 'NoteStore', 'JournalHelpers',
                        'AnnotationStore', 'ReadingStatsStore', 'BookmarkStore', 'LinkStore', 'JournalMediaStore']
SRC_DIR = ROOT / 'app/src/main/assets/src'


def module_global_types():
    """name -> typeof import of the one non-test module under src that exports it; a name with no exporter or with
    two is left out (it stays `any`), so the list cannot point a global at the wrong module."""
    # Stripping walks a file letter by letter, and src/data holds whole Bibles: read each file once, and strip only one
    # whose raw text exports the name (126 s for every commit until 2026-12-27, under 2 now).
    raw = {f: f.read_text(encoding='utf-8') for f in sorted(SRC_DIR.rglob('*.js')) if '.test.' not in f.name}
    found = {}
    for name in MODULE_TYPED_GLOBALS:
        rx = re.compile(r'^export\s+(?:var|let|const|function|class)\s+' + re.escape(name) + r'\b', re.M)
        owners = [f for f, text in raw.items() if name in text and rx.search(text) and rx.search(strip_js_comments(text))]
        if len(owners) == 1:
            found[name] = f"typeof import('../{owners[0].relative_to(ROOT).as_posix()}').{name}"
    return found


def hook_global_types():
    owners = {}
    for f in sorted(HOOKS_DIR.glob('*.js')):
        if f.name.endswith('.test.js'):
            continue
        text = strip_js_comments(f.read_text(encoding='utf-8'))
        for name in re.findall(r'^export\s+(?:async\s+)?(?:function|const)\s+(use[A-Z][A-Za-z0-9_$]*)', text, re.M):
            owners.setdefault(name, []).append(f)
    rel = lambda f: f.relative_to(ROOT).as_posix()
    return {name: f"typeof import('../{rel(fs[0])}').{name}" for name, fs in owners.items() if len(fs) == 1}


def strip_js_comments(text):
    """Blank out // and /* */ comments, leaving string literals alone (an
    import path or a URL may hold '//'). Newlines survive, so a line-anchored
    match downstream still sees the same lines."""
    out, i, n = [], 0, len(text)
    while i < n:
        ch = text[i]
        if ch in '"\'`':
            j = i + 1
            while j < n and text[j] != ch:
                j += 2 if text[j] == chr(92) else 1   # a backslash escapes the next character
            out.append(text[i:j + 1]); i = j + 1
        elif text.startswith('//', i):
            j = text.find('\n', i)
            i = n if j == -1 else j
        elif text.startswith('/*', i):
            j = text.find('*/', i + 2)
            j = n if j == -1 else j + 2
            out.append(re.sub(r'[^\n]', ' ', text[i:j])); i = j
        else:
            out.append(ch); i += 1
    return ''.join(out)


def extract_object_assign_idents(text, entry_file):
    """Find every Object.assign(window, ...) call and harvest its exports.

    Three call shapes appear in the entry files:
      1. Object.assign(window, { A, B, C })        — explicit named exports
      2. Object.assign(window, NS1, NS2, NS3)      — wildcard namespace spreads
      3. Mixed: Object.assign(window, NS1, { D })  — combo
    """
    out = set()
    # Comments first: the export blocks carry section labels ("// Stores",
    # "// Late stores + data"), and the identifier scan below read their words
    # as exports, so `Stores`, `Data`, `data` and the rest became app-wide
    # readonly globals that silenced no-undef for names nothing binds
    # (v15-code-health-03).
    text = strip_js_comments(text)
    # Match Object.assign(window, <args...>) and split on top-level commas.
    for m in re.finditer(
        r'Object\.assign\s*\(\s*window\s*,\s*((?:[^()]*|\([^()]*\))*)\)',
        text, re.DOTALL,
    ):
        args = m.group(1)
        # Walk args, splitting on commas that are at brace depth 0
        parts, buf, depth = [], '', 0
        for ch in args:
            if ch == '{': depth += 1
            if ch == '}': depth -= 1
            if ch == ',' and depth == 0:
                parts.append(buf.strip()); buf = ''
            else:
                buf += ch
        if buf.strip(): parts.append(buf.strip())

        for part in parts:
            if part.startswith('{'):
                # Inline object — pull every identifier
                body = part.strip('{}')
                for ident in re.findall(r'(?:^|[,\s])([A-Za-z_$][A-Za-z0-9_$]*)\s*(?=[,}\n])', body):
                    if ident not in ('window', 'Object', 'assign'):
                        out.add(ident)
            else:
                # Bare identifier — a wildcard namespace import. Resolve to the
                # module it was imported from and extract its named exports.
                ns = part.strip()
                if not re.match(r'^[A-Za-z_$][A-Za-z0-9_$]*$', ns):
                    continue
                ns_idents = resolve_wildcard_namespace(ns, text, entry_file)
                out |= ns_idents
    return out


def resolve_wildcard_namespace(ns_name, entry_text, entry_file):
    """Given a namespace identifier like 'HubScreen', find its
    `import * as HubScreen from '...'` line in the entry file, then read
    that target file and extract its top-level `export function|const|let|var|class NAME`.
    """
    m = re.search(
        r'import\s+\*\s+as\s+' + re.escape(ns_name) + r"\s+from\s+['\"]([^'\"]+)['\"]",
        entry_text,
    )
    if not m:
        return set()
    rel_path = m.group(1)
    # Resolve relative to the entry file's directory
    target = (entry_file.parent / rel_path).resolve()
    if not target.exists():
        return set()
    target_text = target.read_text(encoding='utf-8')
    # All top-level `export NAME` (function/const/let/var/class)
    exports = set(re.findall(
        r'^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)',
        target_text, re.MULTILINE,
    ))
    return exports


def extract_top_level_decls(text):
    """Find `const|let|var|function|class NAME` at column 0 (top-level)."""
    return set(re.findall(
        r'^(?:const|let|var|function|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)',
        text, re.MULTILINE,
    ))


def extract_window_writes(text):
    """Find `window.NAME = …` assignments. Excludes `window.NAME = null` cleanups —
    those are bridge writes the same NAME is also created by, so they're already
    captured by a setup elsewhere. We collect every name; dedup happens via set."""
    return set(re.findall(r'window\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=', text))


# A property written on window: any name on window/globalThis/self, and a `__` name on the aliases the code uses
# for window (w, win, g, _g()). The same shape as SETTER_RE in tools/bridge-scan.mjs, which check-bridges reads;
# gen-eslint-globals.test.js holds the two to each other.
WINDOW_WRITE_RE = re.compile(r'(?<![\w$.])(window|globalThis|self|w|win|g|_g\(\))\s*\)?\s*\.([A-Za-z_$][\w$]*)\s*=(?![=>])')


def blank_comments(text):
    """bridge-scan.mjs's stripComments: blank /* */ and drop // to the end of the line, keeping every newline.
    A `//` straight after a colon, a backslash or a quote (a URL, a regex, a string) is kept."""
    text = re.sub(r'/\*[\s\S]*?\*/', lambda m: re.sub(r'[^\n]', ' ', m.group(0)), text)
    return re.sub(r'(^|[^:\\\'"`])//[^\n]*', r'\1', text)


def page_window_writes(text):
    """Names assigned on window in one page source (see WINDOW_WRITE_RE)."""
    out = set()
    for m in WINDOW_WRITE_RE.finditer(blank_comments(text)):
        if m.group(1) in ('window', 'globalThis', 'self') or m.group(2).startswith('__'):
            out.add(m.group(2))
    return out


def kotlin_window_names(text):
    """What the Kotlin host puts on window or calls there: each JsEvent's page function, each window.__x /
    window.handleX a Kotlin string evaluates, and each object addJavascriptInterface injects (AndroidBridge)."""
    text = blank_comments(text)
    out = set(re.findall(r'data object \w+\s*:\s*JsEvent\("([\w$]+)"\)', text))
    out |= set(re.findall(r'window\.(__[A-Za-z][\w$]*|handle[A-Z][\w$]*)', text))
    out |= set(re.findall(r'addJavascriptInterface\([^,()]+,\s*"([\w$]+)"\s*\)', text))
    return out


def registry_bridges(text):
    """BRIDGES.md's bridge headings (a ### line naming one in backticks). check-bridges keeps each one live, so
    this adds only the bridges a tool sets from outside the page (the smoke walk, the first-paint measure)."""
    return set(re.findall(r'^###\s+`(__[A-Za-z][\w$]*|handle[A-Z][\w$]*)`', text, re.M))


def window_members(all_globals):
    """Every property tsc may read off `window`. A name outside this set is a compile error at its use, which is
    the check a bridge never had: `window.__gohome` for `window.__goHome` used to be a silent no-op."""
    out = set(all_globals)
    for f in sorted(SRC_DIR.rglob('*')):
        rel = f.relative_to(SRC_DIR).as_posix()
        if not f.is_file() or rel.startswith('data/') or f.suffix not in ('.js', '.jsx', '.mjs'):
            continue
        if '.test.' in f.name or '.fixture.' in f.name:
            continue
        out |= page_window_writes(f.read_text(encoding='utf-8'))
    for name in ('index.html', 'offline.html', 'service-worker.js'):
        f = SRC_DIR.parent / name
        if f.exists():
            out |= page_window_writes(f.read_text(encoding='utf-8'))
    if KOTLIN_DIR.exists():
        for f in sorted(KOTLIN_DIR.rglob('*.kt')):
            out |= kotlin_window_names(f.read_text(encoding='utf-8'))
    if BRIDGES_MD.exists():
        out |= registry_bridges(BRIDGES_MD.read_text(encoding='utf-8'))
    return out


def extract_corpus_globals():
    """Top-level UPPER_CASE_NAME decls in src/data/*.js — corpus + translation
    globals. Filter to ALL_CAPS_WITH_UNDERSCORES naming so we don't slurp
    function-scoped helpers that happen to have leading-cap names."""
    out = set()
    for f in sorted(DATA_DIR.glob('*.js')):
        # A test file's constants (HERE, DIST, BUNDLES) are its own, never the
        # app's: *.test.js is not a data module (v15-code-health-03).
        if '.test.' in f.name:
            continue
        text = f.read_text(encoding='utf-8')
        for ident in re.findall(
            r'^(?:const|let|var)\s+([A-Z_][A-Z0-9_]*)\s*=',
            text, re.MULTILINE,
        ):
            out.add(ident)
    return out


def main():
    all_globals = set(VENDOR_GLOBALS)

    # 1. Bundle entry Object.assign blocks
    for f in ENTRY_FILES:
        if not f.exists():
            print(f'WARN: missing entry file {f}', file=sys.stderr)
            continue
        text = f.read_text(encoding='utf-8')
        idents = extract_object_assign_idents(text, f)
        all_globals |= idents

    # 2 + 3. index.html — top-level decls + window.X = …
    if INDEX_HTML.exists():
        idx_text = INDEX_HTML.read_text(encoding='utf-8')
        all_globals |= extract_top_level_decls(idx_text)
        all_globals |= extract_window_writes(idx_text)

    # 4. Corpus data globals
    all_globals |= extract_corpus_globals()

    # Sort for stable git diffs
    sorted_globals = sorted(all_globals)

    # Emit JS module
    lines = [
        '// AUTO-GENERATED by tools/gen-eslint-globals.py — do not hand-edit.',
        '// Regenerate via `npm run lint:globals` (also runs implicitly via',
        '// `npm run lint` and the pre-commit hook).',
        '//',
        '// Sources scanned: _entry-{b,d}.js Object.assign(window) blocks,',
        '// _entry.js (renderer), index.html top-level decls + window.X = …,',
        '// src/data/*.js top-level UPPER_CASE_DECL, plus a hand-maintained',
        '// VENDOR list inside the generator script.',
        f'// Total: {len(sorted_globals)} distinct identifiers.',
        '',
        'export const projectGlobals = {',
    ]
    for name in sorted_globals:
        lines.append(f'  {name}: "readonly",')
    lines.append('};')
    lines.append('')

    # newline='\n' because .gitattributes stores AND checks out these files with
    # LF (`* text=auto eol=lf`). write_text defaults to newline=None, which
    # translates every '\n' to os.linesep — CRLF on Windows — so this generator
    # rewrote both files on every `npm run lint` and left `git status` reporting
    # them modified while `git diff` showed nothing. Cosmetic on its own, but a
    # tree that reads dirty after a lint is how a session decides it is not clean,
    # and the weekly flock-audio sync refuses to run on exactly that signal.
    OUT_FILE.write_text('\n'.join(lines), encoding='utf-8', newline='\n')
    print(f'WROTE {OUT_FILE.relative_to(ROOT)} ({len(sorted_globals)} globals)')

    # ── Parallel emit: .d.ts ambient declarations ───────────────────────
    # Cross-bundle / cross-cluster references are uncheckable by design in
    # Q4 — the agent shouldn't try to give them proper types. Declare each
    # bare-name global as `any` so tsc --checkJs stops reporting them as
    # undefined, AND name on Window every property something really puts
    # there, so a bridge read that nothing sets fails the typecheck.
    dts_lines = [
        '// AUTO-GENERATED by tools/gen-eslint-globals.py — do not hand-edit.',
        '// Regenerate via `npm run lint:globals`.',
        '//',
        '// Purpose: silence cross-bundle "Cannot find name X" errors during',
        '// Q4 (JSDoc + tsc --checkJs on hooks/stores/utils). Cross-bundle',
        '// references go through window or are bare names — TypeScript can\'t',
        '// trace them without ambient declarations. This file declares every',
        '// known bare-name global as `any`, and on Window every property the',
        '// page, the Kotlin host or a tool sets. NOT proper types — that\'s a',
        '// separate project.',
        f'// Total: {len(sorted_globals)} distinct identifiers.',
        '',
        '// Cross-bundle bare-name globals — `any` by design, except React and',
        '// ReactDOM, typed from @types/react 18 (TYPED_GLOBALS in the generator).',
        '// The hooks are declared in hook-globals*.generated.d.ts (hook_global_types).',
    ]
    hooks = {**hook_global_types(), **module_global_types()}
    for name in sorted_globals:
        if name in hooks:
            continue
        dts_lines.append(f'declare const {name}: {TYPED_GLOBALS.get(name, "any")};')
    dts_lines.append('')
    dts_lines.append('// Everything on window: the globals above, each window.NAME the page assigns')
    dts_lines.append('// (the window.__* bridges among them), what the Kotlin host calls or injects,')
    dts_lines.append('// and the bridges BRIDGES.md lists. Each is `any`, so the name is all tsc holds:')
    dts_lines.append('// with no index signature, reading a window property nothing sets is an error.')
    dts_lines.append('// A dynamic lookup takes a cast: /** @type {any} */ (window)[name].')
    dts_lines.append('interface Window {')
    for name in sorted(window_members(all_globals)):
        dts_lines.append(f'  {name}: any;')
    dts_lines.append('}')
    dts_lines.append('')

    OUT_DTS.write_text('\n'.join(dts_lines), encoding='utf-8', newline='\n')  # LF: see OUT_FILE above
    print(f'WROTE {OUT_DTS.relative_to(ROOT)} ({len(sorted_globals)} globals)')

    hook_names = [n for n in sorted_globals if n in hooks]
    head = ['// AUTO-GENERATED by tools/gen-eslint-globals.py — do not hand-edit.',
            '// Regenerate via `npm run lint:globals`.', '//']
    typed_lines = head + [
        '// The hook globals, typed from the src/hooks module that exports each',
        '// (v15-code-health-09), and the ten most-used module globals (arch-3,',
        '// MODULE_TYPED_GLOBALS). tsconfig.json reads this file; tsconfig.strict-data.json',
        '// reads hook-globals.any.generated.d.ts instead.', '',
    ] + [f'declare const {n}: {hooks[n]};' for n in hook_names] + ['']
    any_lines = head + [
        '// The hook globals as `any`, for tsconfig.strict-data.json: typed, they would',
        '// pull every hook module into its strictNullChecks program.', '',
    ] + [f'declare const {n}: any;' for n in hook_names] + ['']
    OUT_HOOKS_DTS.write_text('\n'.join(typed_lines), encoding='utf-8', newline='\n')
    OUT_HOOKS_ANY_DTS.write_text('\n'.join(any_lines), encoding='utf-8', newline='\n')
    print(f'WROTE {OUT_HOOKS_DTS.relative_to(ROOT)} + {OUT_HOOKS_ANY_DTS.name} ({len(hook_names)} hooks)')


if __name__ == '__main__':
    main()
