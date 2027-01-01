#!/usr/bin/env node
/* From a finished change to main, and on to the readers.

     npm run ship                this branch's commits go onto main, about a minute
     npm run ship live           and readers have them: published at once, and it comes back when they are live
     npm run ship a b c          the same for other branches, or for single commits
     npm run ship try            everything but the push

   From a checkout that has no such script: node D:/VOTReader-studio/tools/ship.mjs

   It takes main as it is, puts the commits on top in their order, builds once, tests once what they can touch
   (npm run check), and pushes. That is the only time anything is tested: GitHub only publishes. One ship at a time; what
   is asked for meanwhile goes together with the next, and when that fails, each by itself, so that one bad change never
   holds up another. The work is done in a checkout of its own (.claude/worktrees/ship): nothing here changes yours. */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SUBJECT, PATHS, MIXED, built, git, isBuilt, sameByHand, sh } from './built.mjs';
import { maskLine } from './merge-generated.mjs';

const say = console.log, sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const secs = (/** @type {number} */ since) => Math.round((Date.now() - since) / 1000);
const MERGE = ['-c', 'merge.votgen-ours.driver=true', '-c', 'merge.votgen-sw.driver=node tools/merge-generated.mjs %O %A %B', '-c', 'core.hooksPath=/dev/null'];
const MAIN = 'refs/remotes/origin/main', NOT_BUILT = PATHS.map((p) => ':(exclude)' + p);
const SITE = 'https://votreader.github.io/app/', PUBLISH = 'deploy-web.yml';

/** @typedef {{sha: string, key: string, subject: string}} Change */
/** @typedef {{id: string, pid: number, name: string, changes: Change[], dry: boolean}} Ask */

export class Ship {
  /** @param {string} cwd @param {{build?: (dir: string) => Promise<unknown>, check?: (dir: string, base: string) => Promise<string>}} [o] */
  constructor(cwd, o = {}) {
    this.cwd = cwd;
    this.common = resolve(cwd, git(cwd, 'rev-parse', '--git-common-dir'));
    this.own = join(dirname(this.common), '.claude', 'worktrees', 'ship');
    this.desk = join(this.common, 'vot-ship');   // what is asked for and what came of it
    this.build = o.build || ((/** @type {string} */ dir) => built(dir, { say }));
    this.check = o.check || ((/** @type {string} */ dir, /** @type {string} */ base) => checked(dir, base, join(this.desk, 'last.log')));
  }
  g(/** @type {string[]} */ ...a) { return git(this.own, ...a); }
  fetch() { git(this.cwd, 'fetch', '-q', 'origin', '+refs/heads/main:' + MAIN); }

  /** The hand-made commits of a range, oldest first. A commit is known by who wrote it, when, and its subject. @returns {Change[]} */
  changes(/** @type {string} */ range) {
    return git(this.cwd, 'log', '--reverse', '--topo-order', '--no-merges', '--format=%H%x09%ae %at %s%x09%s', range).split('\n').filter(Boolean)
      .map((l) => { const [sha, key, ...s] = l.split('\t'); return { sha, key, subject: s.join('\t') }; }).filter((c) => c.subject !== SUBJECT);
  }
  /** What a commit changes by hand, whatever stands around it. */
  what(/** @type {string} */ sha) {
    return git(this.cwd, 'diff-tree', '-p', '-U0', '--no-commit-id', '--no-renames', sha, '--', '.', ...NOT_BUILT)
      .split('\n').filter((l) => /^[-+]/.test(l) && maskLine(l.slice(1)).key === null).join('\n');
  }

  /** The commits a branch has and main has not, or one commit. @param {string} ref @returns {Change[]} */
  from(ref) {
    const known = (/** @type {string} */ r) => { try { return git(this.cwd, 'rev-parse', '-q', '--verify', r + '^{commit}'); } catch (_e) { return ''; } };
    if (ref.includes('..')) return this.changes(ref);
    let sha = known(ref);
    if (!sha) { try { git(this.cwd, 'fetch', '-q', 'origin', ref); sha = known('FETCH_HEAD'); } catch (_e) { throw new Error('no branch or commit named ' + ref); } }
    if (/^[0-9a-f]{7,40}$/.test(ref) && !known('refs/heads/' + ref)) return this.changes(sha + '^..' + sha);
    return this.changes(MAIN + '..' + sha);
  }
  /** Those of them that are not on main yet, under whatever hash. @param {Change[]} changes */
  fresh(changes) {
    if (!changes.length) return changes;
    const on = new Map(this.changes(git(this.cwd, 'merge-base', MAIN, changes[0].sha) + '..' + MAIN).map((c) => [c.key, c]));
    return changes.filter((c) => {
      const there = on.get(c.key);
      if (there && this.what(there.sha) !== this.what(c.sha)) say('  on main already, in another form: ' + c.subject + '\n  (what is new in it belongs in a commit of its own)');
      return !there;
    });
  }

  checkout() {
    if (!existsSync(join(this.own, '.git'))) { say('making the checkout this works in: ' + this.own); git(this.cwd, 'worktree', 'prune'); git(this.cwd, 'worktree', 'add', '-q', '--force', '--detach', this.own, MAIN); }
    this.g('checkout', '-q', '-f', '--detach', MAIN); this.g('clean', '-fdq');
  }
  async packages() {
    if (!existsSync(join(this.own, 'package-lock.json'))) return;
    try { await sh(this.own, 'node tools/check-node-modules.js'); } catch (_e) { say('installing packages in ' + this.own); await sh(this.own, 'npm ci --no-audit --no-fund'); }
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
      throw Object.assign(new Error('this does not fit on main. Settle it in its branch (git fetch origin && git rebase origin/main), and ship again:\n  ' + c.sha.slice(0, 9) + ' ' + c.subject + '\n  in ' + clash.slice(0, 8).join('\n     ') + (clash.length > 8 ? '\n     and ' + (clash.length - 8) + ' more' : '') + (near.length ? '\nwith\n  ' + near.join('\n  ') : '')), { clash: c });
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

  /** What is asked for goes onto main, all of it together; dry: everything but the push.
   *  @param {Ask[]} asks @param {(ask: Ask, ok: boolean, words: string, sha?: string) => void} answer @param {boolean} [dry] */
  async put(asks, answer, dry = false) {
    for (let turn = 1; ; turn++) {
      const began = Date.now();
      this.fetch(); this.checkout();
      const main = this.g('rev-parse', 'HEAD'), on = /** @type {{ask: Ask, put: Change[]}[]} */ ([]);
      for (const ask of asks) {
        const before = this.g('rev-parse', 'HEAD'), put = [];
        try { for (const c of this.fresh(ask.changes)) if (this.pick(c)) put.push(c); } catch (e) {
          if (!/** @type {any} */ (e).clash) throw e;
          this.g('reset', '-q', '--hard', before); this.g('clean', '-fdq');
          answer(ask, false, /** @type {Error} */ (e).message); continue;
        }
        if (put.length) on.push({ ask, put }); else answer(ask, true, 'all of it is on main already', main);
      }
      if (!on.length) return;
      const all = on.flatMap((x) => x.put);
      say(all.length + (all.length === 1 ? ' change' : ' changes') + ' on top of ' + main.slice(0, 9) + ':'); for (const c of all) say('  ' + c.subject);
      await this.packages();
      await this.build(this.own);
      say('built (' + secs(began) + ' s)');
      const red = await this.check(this.own, main);
      if (red && on.length > 1) { say('not all of it passes together: each by itself'); for (const x of on) await this.put([x.ask], answer); return; }
      if (red) { answer(on[0].ask, false, (on[0].ask.pid === process.pid ? '' : red + '\n\n') + 'not on main. Put the above right in the branch, commit, and ship again.'); return; }
      if (dry) { answer(on[0].ask, true, 'it fits and passes, ' + secs(began) + ' s (a try: not on main)'); return; }
      const sha = this.g('rev-parse', 'HEAD');
      try { git(this.own, '-c', 'core.hooksPath=/dev/null', 'push', '-q', 'origin', 'HEAD:refs/heads/main'); } catch (e) {
        if (turn > 3 || !/rejected|fetch first|non-fast-forward/.test(String(/** @type {any} */ (e).stderr))) throw e;
        say('main moved meanwhile: again'); continue;
      }
      this.fetch();
      this.noted(sha, all.length, began);
      for (const x of on) answer(x.ask, true, 'on main: ' + sha.slice(0, 9) + ', ' + secs(began) + ' s\n' + x.put.map((c) => '  ' + c.subject).join('\n'), sha);
      return;
    }
  }
  /** For the push hook, which asks nothing again of a tree that passed, and the log of who landed what. */
  noted(/** @type {string} */ sha, /** @type {number} */ n, /** @type {number} */ began) {
    passed(this.common, this.g('rev-parse', sha + '^{tree}'));
    const log = 'D:/Swarm/tools/logs/landings.log';
    if (existsSync(log) && process.env.VOT_SHIP_LOG !== 'off') appendFileSync(log, new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19) + ' ' + (process.env.SWARM_LANE || '?') + ' ' + sha + ' ' + n + ' gate=0s lockwait=0s tries=1 total=' + secs(began) + 's\n');
  }

  /** Asks, and waits for the answer: whoever finds the desk free does all that lies on it. @param {string[]} refs @param {{dry?: boolean}} [o] @returns {Promise<{ok: boolean, words: string, sha?: string}>} */
  async ask(refs, { dry = false } = {}) {
    this.fetch();
    const changes = refs.flatMap((r) => this.from(r)).filter((c, i, all) => all.findIndex((x) => x.key === c.key) === i);
    if (!changes.length) return { ok: true, words: 'nothing here that is not on main', sha: git(this.cwd, 'rev-parse', MAIN) };
    mkdirSync(this.desk, { recursive: true });
    const id = Date.now() + '-' + process.pid, lock = join(this.desk, 'lock'), mine = join(this.desk, id + '.said');
    const write = (/** @type {string} */ name, /** @type {any} */ what) => { writeFileSync(join(this.desk, name + '.tmp'), JSON.stringify(what)); renameSync(join(this.desk, name + '.tmp'), join(this.desk, name)); };
    write(id + '.ask', { id, pid: process.pid, name: refs.join(' '), changes, dry });
    for (let told = false; ; await sleep(400)) {
      if (existsSync(mine)) { const said = JSON.parse(readFileSync(mine, 'utf8')); unlinkSync(mine); return said; }
      if (!taken(lock)) { if (!told) { say('another ship is under way; this one goes with the next'); told = true; } continue; }
      try {
        const asks = /** @type {Ask[]} */ (readdirSync(this.desk).filter((f) => f.endsWith('.ask')).sort().map((f) => JSON.parse(readFileSync(join(this.desk, f), 'utf8'))))
          .filter((a) => alive(a.pid) || (rmSync(join(this.desk, a.id + '.ask')), false)).filter((a) => (dry ? a.id === id : !a.dry));
        if (!asks.length) continue;
        const open = new Set(asks);
        const answer = (/** @type {Ask} */ a, /** @type {boolean} */ ok, /** @type {string} */ words, /** @type {string} */ sha) => { open.delete(a); rmSync(join(this.desk, a.id + '.ask'), { force: true }); write(a.id + '.said', { ok, words, sha }); };
        try { await this.put(asks, /** @type {any} */ (answer), dry); } catch (e) { for (const a of open) answer(a, false, String(/** @type {any} */ (e).message || e), ''); }
      } finally { rmSync(lock, { force: true }); }
    }
  }
}

const alive = (/** @type {number} */ pid) => { try { process.kill(pid, 0); return true; } catch (e) { return /** @type {any} */ (e).code === 'EPERM'; } };
/** True when the lock is ours now. One whose owner is gone is free. */
function taken(/** @type {string} */ lock) {
  try { const fd = openSync(lock, 'wx'); writeFileSync(fd, String(process.pid)); closeSync(fd); return true; } catch (e) { if (/** @type {any} */ (e).code !== 'EEXIST') throw e; }
  try { const pid = Number(readFileSync(lock, 'utf8')); if (pid && !alive(pid)) rmSync(lock, { force: true }); } catch (_e) { /* it was just given back */ }
  return false;
}
/** Trees that passed, by name; a week of them. @param {string} common @param {string} [tree] */
export function passed(common, tree) {
  const dir = join(common, 'vot-gates');
  if (!tree) return dir;
  mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, tree + '.main'), tree + ' ' + new Date().toISOString() + '\n');
  return dir;
}

/** npm run check in the ship's own checkout, its words as they come and in a file. Resolves '' or what failed. */
function checked(/** @type {string} */ dir, /** @type {string} */ base, /** @type {string} */ log) {
  return new Promise((/** @type {(red: string) => void} */ done) => {
    const out = [], p = spawn(process.execPath, ['tools/check.mjs', '--built', '--base', base], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out.push(d); process.stdout.write(d); });
    p.on('close', (code) => {
      const said = Buffer.concat(out).toString('utf8');
      writeFileSync(log, said);
      done(code === 0 ? '' : said.split('\n').filter((l) => !/^ok /.test(l)).join('\n').trim() + '\n(all of it: ' + log + ')');
    });
  });
}

const GH = ['C:/Program Files/GitHub CLI/gh.exe'].find((p) => existsSync(p)) || 'gh';
const gh = (/** @type {string[]} */ ...a) => { const r = spawnSync(GH, a, { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.status !== 0) throw new Error((r.stderr || r.error?.message || 'gh failed').trim().slice(0, 400)); return r.stdout.trim(); };
const liveSha = () => fetch(SITE + 'build-sha.txt?' + Date.now(), { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => t.trim(), () => '');

/** Publishes main, and comes back when readers get this commit. @param {string} cwd @param {string} sha */
export async function publish(cwd, sha) {
  const began = Date.now(), repo = (/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(git(cwd, 'remote', 'get-url', 'origin')) || [])[1];
  const has = async () => { const live = await liveSha(); if (live === sha) return true; try { git(cwd, 'merge-base', '--is-ancestor', sha, live); return true; } catch (_e) { return false; } };
  if (await has()) { say('live already'); return; }
  const ask = () => gh('workflow', 'run', PUBLISH, '-R', repo, '--ref', 'main');
  let failed = 0;
  ask();
  say('publishing');
  for (let i = 0; secs(began) < 900; i++) {
    await sleep(2000);
    if (await has()) { say('live after ' + secs(began) + ' s: ' + SITE); return; }
    if (i % 8 !== 7) continue;
    const run = JSON.parse(gh('run', 'list', '-R', repo, '--workflow', PUBLISH, '--limit', '1', '--json', 'databaseId,status,conclusion,url,createdAt'))[0];
    if (!run || run.databaseId === failed || Date.parse(run.createdAt) < began - 60000 || run.status !== 'completed' || run.conclusion === 'success') continue;
    if (!failed) { failed = run.databaseId; ask(); say('GitHub did not take it, once more: ' + run.url); continue; }   // (its own step can lose the package it was just handed)
    throw new Error('the publish failed, the site is as it was: ' + run.url + '\n' + gh('run', 'view', String(run.databaseId), '-R', repo, '--log-failed').split('\n').slice(-30).join('\n'));
  }
  throw new Error('not live after 15 minutes: gh run list -R ' + repo + ' --workflow ' + PUBLISH);
}

async function main(/** @type {string[]} */ argv) {
  const began = Date.now(), words = argv.filter((w) => !['live', 'try', 'add', 'ship'].includes(w)), live = argv.includes('live'), dry = argv.includes('try');   // add, ship: what the stack before this was told
  if (words.some((w) => /^-|^help$/.test(w))) { say(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0].split('\n').slice(1, 9).join('\n')); return 0; }
  const cwd = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const loose = words.length ? '' : git(cwd, 'status', '--porcelain=v1', '--untracked-files=no').split('\n').filter((l) => l && !isBuilt(l.slice(3)) && !MIXED.includes(l.slice(3))).map((l) => '  ' + l.slice(3)).slice(0, 10).join('\n');
  if (loose) say('not committed, so not in it:\n' + loose);
  const said = await new Ship(cwd).ask(words.length ? words : ['HEAD'], { dry });
  say('\n' + said.words);
  if (!said.ok) return 1;
  if (live && !dry && said.sha) { await publish(cwd, said.sha); say('from "ship" to live: ' + secs(began) + ' s'); } else if (!dry && said.sha) say('readers get it with the next publish (five a day); at once: npm run ship live');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('ship: ' + (e.message || e)); process.exit(1); });
}
