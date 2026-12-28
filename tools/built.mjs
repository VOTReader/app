#!/usr/bin/env node
/* npm run built: the app built from this checkout, in one commit of its own on top.

   Commits hold what somebody wrote. What the build writes (dist/, the names, the hashes in service-worker.js and
   index.html) comes once per update, here: npm run stack does it, land.sh does it, and a branch that goes to main or to CI
   by hand needs it once, at the end. */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { mask } from './merge-generated.mjs';

export const SUBJECT = 'chore(build): the built files';
/** Whole files the build writes. */
export const PATHS = ['app/src/main/assets/dist', 'tools/eslint-globals.generated.js', 'tools/globals.generated.d.ts', 'tools/hook-globals.generated.d.ts',
  'tools/hook-globals.any.generated.d.ts', 'app/src/main/assets/src/data/reading-index.js', 'app/src/main/assets/src/data/reading-words.js', 'tools/corpus-version.lock'];
/** Written by hand, with lines in them that the build writes. */
export const MIXED = ['app/src/main/assets/service-worker.js', 'app/src/main/assets/index.html'];
const WORKER = MIXED[0], SEARCH_CACHE = 'app/src/main/assets/src/search/cache.js', LOCK = 'tools/corpus-version.lock';

export const isBuilt = (/** @type {string} */ path) => PATHS.some((p) => path === p || path.startsWith(p + '/'));
/** The same file but for the lines the build writes? */
export const sameByHand = (/** @type {string} */ a, /** @type {string} */ b) => mask(a.replace(/\r\n/g, '\n')).text === mask(b.replace(/\r\n/g, '\n')).text;

const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/.test(k)));   // a hook's GIT_DIR is not this checkout's
export const git = (/** @type {string} */ cwd, /** @type {string[]} */ ...a) => execFileSync('git', a, { cwd, env: ENV, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\n$/, '');

/** Runs a line in a shell. Resolves its words; a failure throws them. */
export function sh(cwd, line) {
  return new Promise((yes, no) => {
    const out = [], p = spawn(line, { cwd, shell: true, env: { ...ENV, PYTHONUTF8: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', (d) => out.push(d)); p.stderr.on('data', (d) => out.push(d));
    p.on('close', (code) => { const said = Buffer.concat(out).toString('utf8').trim(); if (code === 0) yes(said); else no(Object.assign(new Error(line + ' failed:\n' + said.split('\n').slice(-40).join('\n')), { said })); });
  });
}

/** Tracked files changed on disk that the build did not write. */
export function byHand(cwd) {
  return git(cwd, 'status', '--porcelain=v1', '-z', '--untracked-files=no').split('\0').filter(Boolean).map((l) => l.slice(3)).filter((f) => {
    if (isBuilt(f)) return false;
    return !(MIXED.includes(f) && existsSync(join(cwd, f)) && sameByHand(git(cwd, 'show', 'HEAD:' + f), readFileSync(join(cwd, f), 'utf8')));
  });
}

/* One update asks a reader for the texts at most once. Whatever its changes did to CORPUS_VERSION, it is main's own when the
   texts are main's, and one above main's when they are not. (Raised by one with the texts as they were: that was meant.) */
async function corpusVersion(cwd, base, say) {
  const LINE = /const CORPUS_VERSION = '[^\n]*/, CONTENT = /(CORPUS_CONTENT_VERSION = ')[^']+/;
  const at = (/** @type {string} */ f) => readFileSync(join(cwd, f), 'utf8'), check = () => sh(cwd, 'node tools/check-corpus-version.js');
  const number = (/** @type {string} */ t) => Number((/const CORPUS_VERSION = 'c(\d+)'/.exec(t) || [])[1]);
  try { writeFileSync(join(cwd, LOCK), git(cwd, 'show', base + ':' + LOCK) + '\n'); } catch (_e) { return; }
  const [theirs] = LINE.exec(git(cwd, 'show', base + ':' + WORKER)) || [''], [mine] = LINE.exec(at(WORKER)) || [''], n = number(theirs), was = at(WORKER) + at(SEARCH_CACHE);
  try { await check(); if (number(mine) <= n + 1) return; } catch (_e) { /* settled below */ }
  const set = (/** @type {string} */ line) => {
    writeFileSync(join(cwd, WORKER), at(WORKER).replace(LINE, () => line));
    writeFileSync(join(cwd, SEARCH_CACHE), at(SEARCH_CACHE).replace(CONTENT, '$1c' + number(line)));
  };
  set(theirs);
  try { await check(); } catch (_e) {
    const why = git(cwd, 'log', '--reverse', '--format=%s', base + '..HEAD', '--', 'app/src/main/assets/src/data', 'app/src/main/assets/fonts').split('\n').filter((s) => s && s !== SUBJECT).join('; ');
    set(number(mine) === n + 1 && mine !== theirs.replace('c' + n, 'c' + (n + 1)) ? mine
      : "const CORPUS_VERSION = 'c" + (n + 1) + "'; // c" + n + '->c' + (n + 1) + ' (' + new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) + '): ' + (why || 'the texts changed') + '. Every bump\'s full note: HISTORY.md, "CORPUS_VERSION changelog".');
    say('the texts changed: CORPUS_VERSION c' + (n + 1));
    await check();
  }
  if (at(WORKER) + at(SEARCH_CACHE) !== was) { await sh(cwd, 'npm run build'); await check(); }
}

/** Builds the checkout at cwd and commits what that writes. Resolves true when there was something to commit. */
export async function built(cwd, { base = 'origin/main', say = console.log } = {}) {
  const mine = byHand(cwd);
  if (mine.length) throw new Error('commit these first, the build reads them:\n  ' + mine.slice(0, 20).join('\n  '));
  await sh(cwd, 'node tools/check-node-modules.js');
  // Python writes CRLF on Windows; git calls the file clean, but the build reads the bytes.
  for (const l of git(cwd, 'ls-files', '--eol', '--', 'app/src/main/assets', 'tools').split('\n')) {
    if (!/^i\/lf\s+w\/crlf/.test(l)) continue;
    const f = join(cwd, l.split('\t')[1]); writeFileSync(f, readFileSync(f, 'utf8').replace(/\r\n/g, '\n'));
  }
  await Promise.all([sh(cwd, 'python tools/gen-eslint-globals.py'), sh(cwd, 'npm run build')]);
  await corpusVersion(cwd, base, say);
  git(cwd, 'add', '-A', '--', ...PATHS.filter((p) => existsSync(join(cwd, p))), ...MIXED, SEARCH_CACHE);
  if (!git(cwd, 'diff', '--cached', '--name-only')) return false;
  git(cwd, 'commit', '-q', '--no-verify', '-m', SUBJECT);
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t = Date.now();
  built(join(dirname(fileURLToPath(import.meta.url)), '..')).then((did) => console.log((did ? 'built and committed' : 'already built') + ' (' + Math.round((Date.now() - t) / 1000) + ' s)'), (e) => { console.error('built: ' + e.message); process.exit(1); });
}
