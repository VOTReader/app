#!/usr/bin/env node
/* What a commit is checked for (.githooks/pre-commit): what it touches, side by side, in seconds.

   ESLint reads the staged text itself, so edits you have not staged stay out of it and nothing is put aside. Nothing is
   built: a commit holds what somebody wrote, and the built files come once per update (tools/built.mjs). What only makes
   sense for a finished update (byte budgets, the texts' version) is CI's. */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GATES, runGates } from './gates.mjs';

const CODE = /^(app\/src\/main\/assets\/src\/.*\.jsx?|app\/src\/main\/assets\/service-worker\.js|tools\/.*\.m?js)$/;
const TYPED = /^(app\/src\/main\/assets\/src\/.*\.(jsx?|d\.ts)|tools\/.*\.(m?js|d\.ts)|tsconfig.*\.json)$/;
const NAMES = ['tools/eslint-globals.generated.js', 'tools/globals.generated.d.ts', 'tools/hook-globals.generated.d.ts', 'tools/hook-globals.any.generated.d.ts'];

/** The gates of these files, as the tree has them; for a Python tool, its own test. */
export function gatesFor(files, tree) {
  const own = files.map((f) => (/^(?:tools\/)?(?:test_)?([^/]+)\.py$/.exec(f) || [])[1]).filter(Boolean).map((n) => 'test_' + n.replace(/-/g, '_')).filter((m) => existsSync(join(tree, m + '.py')));
  return [
    ...GATES.filter((g) => g.on && files.some((f) => g.on.test(f)) && existsSync(join(tree, (/\S+\.(py|m?js)\b/.exec(g.run) || [''])[0]))).map((g) => ({ ...g, after: undefined })),
    ...(own.length ? [{ id: 'python', run: 'python -m unittest ' + [...new Set(own)].join(' ') }] : []),
  ];
}

/** tsc's errors that this commit answers for: not those in a file whose unstaged edits made them. */
export function typeErrors(said, unstaged, staged) {
  return said.split('\n').filter((l) => /\(\d+,\d+\): error/.test(l)).filter((l) => { const f = l.split('(')[0].replace(/\\/g, '/'); return !unstaged.includes(f) || staged.includes(f); });
}

async function main() {
  const began = Date.now(), tree = process.cwd(), mine = { ...process.env };
  for (const k of Object.keys(process.env)) if (k.startsWith('GIT_')) delete process.env[k];   // for what runs below: git's hook variables are for this commit's index only
  const git = (/** @type {string[]} */ ...a) => execFileSync('git', a, { cwd: tree, env: mine, encoding: 'utf8', maxBuffer: 1 << 28 });
  const files = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean);
  const code = files.filter((f) => CODE.test(f) && !NAMES.includes(f)), typed = files.some((f) => TYPED.test(f));
  const unstaged = typed ? git('diff', '--name-only', '-z').split('\0').filter(Boolean) : [];
  const need = createRequire(join(tree, 'package.json'));

  const lint = async () => {
    if (!code.length || !existsSync(join(tree, 'node_modules', 'eslint'))) return [];
    const { ESLint } = need('eslint'), es = new ESLint({ cwd: tree }), out = [];
    for (const f of code) out.push(...await es.lintText(git('show', ':' + f), { filePath: join(tree, f), warnIgnored: false }));
    return out.flatMap((r) => r.messages.map((m) => r.filePath.slice(tree.length + 1).replace(/\\/g, '/') + ':' + m.line + ':' + m.column + '  ' + m.message + '  (' + m.ruleId + ')'));
  };
  const types = () => new Promise((/** @type {(v: string[]) => void} */ done) => {
    if (!typed || !existsSync(join(tree, 'node_modules', 'typescript'))) { done([]); return; }
    const said = [], p = spawn('npx tsc --noEmit', { cwd: tree, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', (d) => said.push(d)); p.on('close', () => done(typeErrors(Buffer.concat(said).toString('utf8'), unstaged, files)));
  });
  const both = async () => { const t = types(); return [...await lint(), ...await t]; };

  const bad = [], gates = gatesFor(files, tree);
  const [red, words] = await Promise.all([gates.length ? runGates(gates, { cwd: tree, say: (/** @type {string} */ s) => { if (!/^ok|gates, /.test(s)) bad.push(s); } }) : [], both()]);
  let wrong = words;
  // A name new to the app is in no list yet: write the lists again, and look once more.
  if (wrong.some((l) => /no-undef|Cannot find name|does not exist on type/.test(l)) && existsSync(join(tree, 'tools/gen-eslint-globals.py'))) {
    execFileSync('python', ['tools/gen-eslint-globals.py'], { cwd: tree, stdio: 'ignore' });
    if (git('diff', '--name-only', '--', ...NAMES).trim()) { git('add', '--', ...NAMES.filter((n) => existsSync(join(tree, n)))); wrong = await both(); }
  }
  if (red.length || wrong.length) {
    console.log([...bad, ...wrong.slice(0, 40)].join('\n') + (wrong.length > 40 ? '\n... and ' + (wrong.length - 40) + ' more' : '') + '\n\nnot committed: put the above right, stage it, commit again');
    return 1;
  }
  if (files.length && (code.length || typed || gates.length)) console.log('checked in ' + ((Date.now() - began) / 1000).toFixed(1) + ' s: ' + [code.length && 'lint', typed && 'types', ...gates.map((g) => g.id)].filter(Boolean).join(', '));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c), (e) => { console.error('commit-checks: ' + (e.stack || e)); process.exit(1); });
