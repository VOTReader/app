#!/usr/bin/env node
/* Change after change after change on one update, built, tested and landed once.

     npm run stack                  what is on the update, and how its tests stand
     npm run stack add              this branch's commits go on top of it
     npm run stack add a b c        the same for other branches, or for single commits
     npm run stack drop WHAT        takes one off: a commit, a branch, or words of its subject
     npm run stack ship             waits for its tests; green, it is main

   From a checkout that has no such script: node D:/VOTReader-studio/tools/stack.mjs add

   The update is a branch on GitHub, stack/<n>: main, then every change in the order it came, then one commit with the
   built files. Each add or drop writes stack/<n+1> and takes the old one away, so CI tests the newest and stops the rest.
   A commit put on again in another form takes its old one's place. ship moves main to the very commit CI found green; when
   main has moved meanwhile, it puts the update on the new main and waits for that. The work is done in a checkout of its
   own (.claude/worktrees/stack): nothing here changes yours. A change that does not fit leaves the update as it was. */
import { execFileSync } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SUBJECT, PATHS, MIXED, built, git, isBuilt, sameByHand, sh } from './built.mjs';
import { maskLine } from './merge-generated.mjs';
import { ciOf, failureOf, jobsOf, repoOf } from './ci-state.mjs';

const say = console.log, sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const MERGE = ['-c', 'merge.votgen-ours.driver=true', '-c', 'merge.votgen-sw.driver=node tools/merge-generated.mjs %O %A %B', '-c', 'core.hooksPath=/dev/null'];
const MAIN = 'refs/remotes/origin/main', NOT_BUILT = PATHS.map((p) => ':(exclude)' + p);

/** @typedef {{sha: string, key: string, subject: string}} Change */

export class Stack {
  /** @param {string} cwd @param {{build?: (cwd: string) => Promise<unknown>, check?: string}} [o] */
  constructor(cwd, o = {}) {
    this.cwd = cwd;
    this.common = resolve(cwd, git(cwd, 'rev-parse', '--git-common-dir'));
    this.own = join(dirname(this.common), '.claude', 'worktrees', 'stack');
    this.repo = repoOf(git(cwd, 'remote', 'get-url', 'origin'));
    this.build = o.build || ((/** @type {string} */ dir) => built(dir, { say }));
    this.check = o.check ?? 'node tools/gates.mjs --built types structure css-tokens budget integrity app-size';
  }
  g(/** @type {string[]} */ ...a) { return git(this.own, ...a); }

  /** What a branch that clashes is rebased on. */
  under() { const { n, fits } = this.now(); return n && fits ? 'origin/stack/' + n : 'origin/main'; }

  /** One at a time on this machine. */
  async alone(/** @type {() => Promise<any>} */ work) {
    const file = join(this.common, 'vot-stack.lock');
    for (let told = false; ;) {
      try { const fd = openSync(file, 'wx'); writeFileSync(fd, String(process.pid)); closeSync(fd); break; } catch (e) { if (/** @type {any} */ (e).code !== 'EEXIST') throw e; }
      let live = true;
      try { process.kill(Number(readFileSync(file, 'utf8')) || -1, 0); } catch (e) { live = /** @type {any} */ (e).code === 'EPERM'; }
      if (!live) { try { unlinkSync(file); } catch (_e) { /* somebody else did */ } continue; }
      if (!told) { say('another change is going on the update; waiting for it'); told = true; }
      await sleep(1500);
    }
    try { return await work(); } finally { unlinkSync(file); }
  }

  fetch() { git(this.cwd, 'fetch', '-q', '--prune', 'origin', '+refs/heads/main:' + MAIN, '+refs/heads/stack/*:refs/remotes/origin/stack/*'); }

  /** @returns {{n: number, sha: string, changes: Change[], fits: boolean}} the update as GitHub has it */
  now() {
    const refs = git(this.cwd, 'for-each-ref', '--format=%(refname) %(objectname)', MAIN, 'refs/remotes/origin/stack/').split('\n').map((l) => l.split(' '));
    const [top] = refs.map(([ref, sha]) => ({ n: Number((/stack\/(\d+)$/.exec(ref) || [])[1] || 0), sha })).filter((x) => x.n).sort((x, y) => y.n - x.n);
    if (!top) return { n: 0, sha: '', changes: [], fits: true };
    const left = git(this.cwd, 'merge-base', MAIN, top.sha), fits = refs.some(([ref, sha]) => ref === MAIN && sha === left), landed = fits ? new Set() : this.landed(left);
    return { ...top, changes: this.changes(MAIN + '..' + top.sha).filter((c) => !landed.has(c.key)), fits };
  }

  /** The hand-made commits of a range, oldest first. A commit is known by who wrote it, when, and its subject. @returns {Change[]} */
  changes(/** @type {string} */ range) {
    return git(this.cwd, 'log', '--reverse', '--topo-order', '--no-merges', '--format=%H%x09%ae %at %s%x09%s', range).split('\n').filter(Boolean)
      .map((l) => { const [sha, key, ...s] = l.split('\t'); return { sha, key, subject: s.join('\t') }; }).filter((c) => c.subject !== SUBJECT);
  }
  /** What main got since a branch left it at this commit. */
  landed(/** @type {string} */ left) { return new Set(this.changes(left + '..' + MAIN).map((c) => c.key)); }
  /** What a commit changes by hand, whatever stands around it. A test that main has taken away is no part of it. */
  what(/** @type {string} */ sha) {
    const gone = git(this.cwd, 'diff', '--name-only', '--diff-filter=D', sha, MAIN, '--', '*.test.js', '*.test.jsx').split('\n').filter(Boolean);
    return git(this.cwd, 'diff-tree', '-p', '-U0', '--no-commit-id', '--no-renames', sha, '--', '.', ...NOT_BUILT, ...gone.map((p) => ':(exclude)' + p))
      .split('\n').filter((l) => /^[-+]/.test(l) && maskLine(l.slice(1)).key === null).join('\n');
  }

  /** @returns {{changes: Change[], landed: number}} the new commits of a branch, or one commit */
  from(/** @type {string} */ ref) {
    const known = (/** @type {string} */ r) => { try { return git(this.cwd, 'rev-parse', '-q', '--verify', r + '^{commit}'); } catch (_e) { return ''; } };
    if (ref.includes('..')) return { changes: this.changes(ref), landed: 0 };
    let sha = known(ref);
    if (!sha) { try { git(this.cwd, 'fetch', '-q', 'origin', ref); sha = known('FETCH_HEAD'); } catch (_e) { throw new Error('no branch or commit named ' + ref); } }
    if (/^[0-9a-f]{7,40}$/.test(ref) && !known('refs/heads/' + ref)) return { changes: this.changes(sha + '^..' + sha), landed: 0 };
    const all = this.changes(MAIN + '..' + sha), landed = this.landed(git(this.cwd, 'merge-base', MAIN, sha)), fresh = all.filter((c) => !landed.has(c.key));
    return { changes: fresh, landed: all.length - fresh.length };
  }

  checkout() {
    if (!existsSync(join(this.own, '.git'))) { say('making the update\'s own checkout: ' + this.own); git(this.cwd, 'worktree', 'prune'); git(this.cwd, 'worktree', 'add', '-q', '--force', '--detach', this.own, MAIN); }
    this.g('checkout', '-q', '-f', '--detach', MAIN); this.g('clean', '-fdq');
  }

  /** These files as the last commit has them. */
  asBefore(/** @type {string[]} */ files) {
    if (!files.length) return;
    this.g('reset', '-q', 'HEAD', '--', ...files);
    const there = this.g('ls-files', '--', ...files).split('\n').filter(Boolean);
    if (there.length) this.g('checkout', '-q', '--', ...there);
    if (there.length < files.length) this.g('clean', '-fdq', '--', ...files);
  }

  /** Puts one change on top. Resolves false when nothing of it is left to put. */
  pick(/** @type {Change} */ c) {
    let stuck = '';
    try { this.g(...MERGE, 'cherry-pick', '-n', c.sha); } catch (e) { stuck = String(/** @type {any} */ (e).stderr || e); }
    // `status` once, and more only for what it names: a stack is hundreds of commits
    const touched = this.g('status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=no').split('\0').filter(Boolean).map((l) => ({ how: l.slice(0, 2), file: l.slice(3) }));
    this.asBefore(touched.map((f) => f.file).filter(isBuilt));   // the build writes these again
    const left = touched.filter((f) => !isBuilt(f.file)), unmerged = left.filter((f) => /U|AA|DD/.test(f.how)).map((f) => f.file);
    const clash = unmerged.filter((f) => {
      const sides = this.g('ls-files', '-u', '--', f).split('\n').map((l) => l.split(/\s+/)[2]);
      if (!/\.test\.jsx?$/.test(f) || sides.includes('2')) return true;
      this.g('rm', '-qf', '--', f); say('  ' + f + ' is gone from main and stays gone (' + c.subject + ')'); return false;
    });
    if (clash.length) {
      const near = this.g('log', '--format=%h %s', this.g('merge-base', c.sha, 'HEAD') + '..HEAD', '--', ...clash).split('\n').filter(Boolean).slice(0, 6);
      throw Object.assign(new Error('this does not fit, and the update stays as it was (git rebase the branch on ' + this.under() + ', settle it there, add it again):\n  ' + c.sha.slice(0, 9) + ' ' + c.subject + '\n  in ' + clash.slice(0, 8).join('\n     ') + (clash.length > 8 ? '\n     and ' + (clash.length - 8) + ' more' : '') + (near.length ? '\nwith\n  ' + near.join('\n  ') : '')), { clash: c });
    }
    if (stuck && !unmerged.length && !/could not apply|conflict/i.test(stuck)) throw new Error(c.subject + ': ' + stuck.trim());
    for (const f of MIXED.filter((m) => left.some((x) => x.file === m))) {
      const [was, is] = [this.g('show', 'HEAD:' + f), this.g('show', ':' + f)], corpus = (/** @type {string} */ t) => (/^const CORPUS_VERSION = .*$/m.exec(t) || [''])[0];
      if (sameByHand(was, is) && corpus(was) === corpus(is)) this.asBefore([f]);
    }
    if (!left.length || !this.g('diff', '--cached', '--name-only')) return false;
    this.g('-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--no-verify', '-C', c.sha);
    return true;
  }

  /** main + these changes + the built files, on GitHub as the next stack/<n>. */
  async write(/** @type {Change[]} */ changes, /** @type {ReturnType<Stack['now']>} */ was) {
    const old = was.n ? [':refs/heads/stack/' + was.n] : [];
    if (!changes.length) { if (old.length) this.push(old); say('nothing is on the update now'); return ''; }
    this.checkout();
    let on = 0;
    for (const c of changes) { if (this.pick(c)) on++; else say('  nothing left to add of ' + c.subject); }
    if (!on) { if (old.length) this.push(old); say('all of it is on main already'); return ''; }
    if (existsSync(join(this.own, 'package-lock.json'))) await this.packages();
    say('building');
    await this.build(this.own);
    if (this.check) await sh(this.own, this.check);
    this.push(['HEAD:refs/heads/stack/' + (was.n + 1), ...old]);
    return this.g('rev-parse', 'HEAD');
  }
  async packages() { try { await sh(this.own, 'node tools/check-node-modules.js'); } catch (_e) { say('installing packages in the update\'s checkout'); await sh(this.own, 'npm ci --no-audit --no-fund'); } }
  push(/** @type {string[]} */ refs) { git(existsSync(this.own) ? this.own : this.cwd, '-c', 'core.hooksPath=/dev/null', 'push', '-q', '--atomic', 'origin', ...refs); }

  /** The same again when another machine wrote the update meanwhile. */
  async change(/** @type {() => Promise<any>} */ work) {
    return this.alone(async () => {
      for (let i = 1; ; i++) {
        this.fetch();
        try { return await work(); } catch (e) { if (i > 2 || !/\[(remote )?rejected\]|remote ref does not exist/.test(String(/** @type {any} */ (e).stderr))) throw e; say('the update moved meanwhile: again'); }
      }
    });
  }

  /** Branches or commits go on top. None: the update as it is, on main as it is. Of several, one that does not fit stays off,
   *  whole, and the others go on. */
  async add(/** @type {string[]} */ refs) {
    /** @type {string[]} */ const off = [];
    const sha = await this.change(() => { off.length = 0; return this.put(refs, off); });
    if (off.length) throw new Error((sha ? 'the rest is on; ' : '') + 'left off: ' + off.join('\n\nleft off: '));
    return sha;
  }

  async put(/** @type {string[]} */ refs, /** @type {string[]} */ off) {
    for (;;) {
      const was = this.now(), changes = [...was.changes], put = [], of = new Map();
      for (const ref of refs) {
        const { changes: fresh, landed } = this.from(ref);
        if (landed) say(ref + ': ' + landed + ' already on main');
        for (const c of fresh) {
          const i = changes.findIndex((x) => x.key === c.key);
          if (i < 0) changes.push(c); else if (this.what(changes[i].sha) !== this.what(c.sha)) changes[i] = c; else continue;
          put.push(c); of.set(c.key, ref);
        }
      }
      if (!put.length && was.fits) { if (!off.length) say('nothing new to add'); return off.length ? '' : was.sha; }
      let sha = '';
      try { sha = await this.write(changes, was); } catch (e) {
        const ref = /** @type {any} */ (e).clash && of.get(/** @type {any} */ (e).clash.key);
        if (!ref || (refs.length < 2 && !off.length)) throw e;
        off.push(ref + ', ' + /** @type {Error} */ (e).message.replace('this does not fit, and the update stays as it was', 'which does not fit')); refs = refs.filter((r) => r !== ref);
        continue;
      }
      if (sha) { for (const c of put) say('+ ' + c.subject); say(changes.length + ' on the update, stack/' + (was.n + 1) + '; its tests are running'); }
      return sha;
    }
  }

  async drop(/** @type {string} */ what) {
    return this.change(async () => {
      const was = this.now(), keys = new Set();
      try { for (const c of this.from(what).changes) keys.add(c.key); } catch (_e) { /* no such branch: words, then */ }
      let off = was.changes.filter((c) => keys.has(c.key) || (/^[0-9a-f]{6,40}$/.test(what) && c.sha.startsWith(what)));
      if (!off.length) off = was.changes.filter((c) => c.subject.toLowerCase().includes(what.toLowerCase()));
      if (!off.length) throw new Error('nothing on the update is ' + what);
      const sha = await this.write(was.changes.filter((c) => !off.includes(c)), was);
      for (const c of off) say('- ' + c.subject);
      return sha;
    });
  }

  async status() {
    this.fetch();
    const s = this.now();
    if (!s.changes.length) { say('nothing is on the update'); return; }
    for (const c of s.changes) say(c.sha.slice(0, 9) + '  ' + c.subject);
    const ci = await ciOf(this.repo, s.sha), jobs = ci && ci.state !== 'green' ? await jobsOf(this.repo, ci.id) : null;
    say('\n' + s.changes.length + ' on stack/' + s.n + (s.fits ? '' : ' (main has moved; ship puts it on the new one)') + ', tests: ' + (ci ? ci.state + (jobs ? ', ' + jobs.done + ' of ' + jobs.all + ' jobs done' + (jobs.failed.length ? ', failed: ' + jobs.failed.map((/** @type {any} */ j) => j.name).join(', ') : '') : '') + '  ' + ci.url : 'not begun'));
  }

  async ship() {
    const began = Date.now();
    for (let told = '', none = 0; ; await sleep(12000)) {
      try { this.fetch(); } catch (_e) { continue; }   // the net blinked
      const s = this.now();
      if (!s.changes.length) { say(told ? 'the update is on main' : 'nothing is on the update'); return; }
      if (!s.fits) { say('main has moved: putting the update on it'); await this.add([]); told = ''; continue; }
      const ci = await ciOf(this.repo, s.sha).catch(() => null);
      if (!ci) { if (++none > 15) throw new Error('CI has not begun on stack/' + s.n + ' in three minutes'); continue; }
      if (ci.state === 'red') {
        const { failed } = await jobsOf(this.repo, ci.id);
        for (const j of failed.filter((/** @type {any} */ x) => x.name !== 'build + syntax-check').slice(0, 4)) say('\n' + j.name + ' failed:\n' + await failureOf(this.repo, j.id).catch(() => j.html_url));
        throw new Error('CI is red on stack/' + s.n + ': ' + ci.url + '\nput the fix on it (npm run stack add) or take the change off (npm run stack drop ...), then ship again\nnothing to do with the changes? gh run rerun ' + ci.id + ' --failed, and ship');
      }
      if (ci.state !== 'green') { if (told !== s.sha) say('waiting for the tests of stack/' + s.n + ' (' + s.changes.length + ' changes): ' + ci.url); told = s.sha; continue; }
      const done = await this.alone(async () => {
        this.fetch();
        if (this.now().sha !== s.sha || !this.now().fits) return false;
        this.push([s.sha + ':refs/heads/main', ':refs/heads/stack/' + s.n]);
        return true;
      });
      if (!done) continue;
      for (const c of s.changes) say('  ' + c.subject);
      say('on main: ' + s.changes.length + ' changes, ' + s.sha.slice(0, 9));
      const log = 'D:/Swarm/tools/logs/landings.log';   // main-ci-watch.py reads who landed what
      if (existsSync(log)) appendFileSync(log, new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19) + ' ' + (process.env.SWARM_LANE || '?') + ' ' + s.sha + ' ' + s.changes.length + ' gate=0s lockwait=0s tries=1 total=' + Math.round((Date.now() - began) / 1000) + 's\n');
      return;
    }
  }
}

async function main(/** @type {string[]} */ [cmd = '', ...rest]) {
  const s = new Stack(execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim());
  if (!cmd) return s.status();
  if (cmd === 'add') return s.add(rest.length ? rest : ['HEAD']);
  if (cmd === 'drop' && rest.length) return s.drop(rest.join(' '));
  if (cmd === 'ship') return s.ship();
  say(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0].split('\n').slice(2, 9).join('\n'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(() => process.exit(0), (e) => { console.error('stack: ' + (e.message || e)); process.exit(1); });
}
