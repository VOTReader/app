/* What GitHub's CI says of a commit. Through gh when it is here (signed in), else the public API. */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const GH = ['C:/Program Files/GitHub CLI/gh.exe'].find((p) => existsSync(p)) || 'gh';
let gh = /** @type {boolean | null} */ (null);

/** owner/name of a remote's address, or '' when it is not on GitHub. @param {string} url */
export const repoOf = (url) => (/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url) || [])[1] || '';

/** @param {string} path @param {{raw?: boolean}} [o] */
export async function api(path, { raw = false } = {}) {
  if (gh === null) gh = spawnSync(GH, ['auth', 'token'], { stdio: 'ignore' }).status === 0;
  if (gh) {
    const r = spawnSync(GH, ['api', ...(raw ? ['--allow-escape-sequences'] : []), path], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error((r.stderr || 'gh api failed').trim().slice(0, 300));
    return raw ? r.stdout : JSON.parse(r.stdout);
  }
  const r = await fetch('https://api.github.com/' + path, { headers: { accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error('GitHub answered ' + r.status);
  return raw ? r.text() : r.json();
}

/** The commit's newest CI run: null when there is none. @param {string} repo @param {string} sha @returns {Promise<{id: number, state: 'waiting'|'running'|'green'|'red', url: string, began: string} | null>} */
export async function ciOf(repo, sha) {
  const runs = (await api('repos/' + repo + '/actions/workflows/ci.yml/runs?event=push&per_page=10&head_sha=' + sha)).workflow_runs || [];
  const green = runs.find((/** @type {any} */ r) => r.conclusion === 'success'), r = green || runs[0];
  if (!r) return null;
  const state = green ? 'green' : r.status === 'completed' ? 'red' : r.status === 'in_progress' ? 'running' : 'waiting';
  return { id: r.id, state, url: r.html_url, began: r.run_started_at };
}

/** Its jobs: how many are done, and the ones that failed. @param {string} repo @param {number} id */
export async function jobsOf(repo, id) {
  const jobs = (await api('repos/' + repo + '/actions/runs/' + id + '/jobs?per_page=100')).jobs || [];
  return { all: jobs.length, done: jobs.filter((/** @type {any} */ j) => j.status === 'completed').length, failed: jobs.filter((/** @type {any} */ j) => ['failure', 'timed_out'].includes(j.conclusion)) };
}

/** The end of what a job's failed step said. @param {string} repo @param {number} job @param {number} [lines] */
export async function failureOf(repo, job, lines = 40) {
  const text = String(await api('repos/' + repo + '/actions/jobs/' + job + '/logs', { raw: true })).split('\n').map((l) => l.replace(/^\S+Z /, '').split('\u001b').map((x, i) => (i ? x.replace(/^\[[0-9;]*m/, '') : x)).join(''));
  const at = text.findIndex((l) => l.startsWith('##[error]'));
  return text.slice(Math.max(0, at - lines), at + 1).join('\n');
}
