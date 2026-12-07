/**
 * Which commit should the Pages deploy publish right now? (ci10)
 *
 * WHY THIS EXISTS
 * ci9 made each deploy publish only the commit whose CI run triggered it, and
 * only if that commit was still main's tip. On a busy main (a push every few
 * minutes, CI about 12) that is never true: every green run found a newer tip
 * and skipped, and nothing went live for over an hour on 2026-09-25 (runs
 * 36100134740, 36100861220, 36102158492) while main moved five commits on.
 *
 * The rule now: publish the NEWEST commit on main whose CI is green, whatever
 * run woke the deploy. "On main" means an ancestor of (or equal to) main's tip,
 * which keeps out a tag or a fork branch named main. "Newest" means fewest
 * commits behind the tip.
 *
 * And never backwards, by a floor rather than by trusting the run listing:
 * every build publishes build-sha.txt (the commit it built), and the gate
 * publishes its pick only when the pick is strictly newer than the live
 * build-sha.txt. On 2026-09-25 06:50Z GitHub's `status=success` run listing
 * answered with a stale set and the picker chose 982461f6, 53 commits behind
 * the tip, over a newer live build (run 36104660970); the floor makes that a
 * skip whatever the listing says. It also covers a manual override: a red tip
 * published by hand is the floor until a newer commit goes green. The same
 * pick as the live one is a skip too (nothing to publish).
 * * Usage (the deploy's gate job; GH_TOKEN needs actions: read + contents: read):
 *   REPO=owner/name GH_TOKEN=... LIVE_SHA_URL=https://.../build-sha.txt node tools/deploy-target.mjs
 *   REPO=... GH_TOKEN=... DISPATCH_SHA=<sha> node tools/deploy-target.mjs   # manual path
 * Writes publish=true|false and sha=<commit> to $GITHUB_OUTPUT (or stdout).
 */

import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * candidates: [{ sha, status, behind }] where status/behind come from GitHub's
 * compare of candidate...tip ('identical' | 'ahead' mean the candidate is on
 * main; behind = how many commits the tip has that the candidate lacks).
 * Returns the sha of the newest on-main candidate, or null.
 */
export function pickTarget(candidates) {
  let best = null;
  for (const c of candidates) {
    if (c.status !== 'identical' && c.status !== 'ahead') continue;
    if (!Number.isInteger(c.behind) || c.behind < 0) continue;
    if (!best || c.behind < best.behind) best = c;
  }
  return best ? best.sha : null;
}

/**
 * The manual path: a dispatch publishes its own commit, and only when that
 * commit is main's tip (a dispatch of another branch must not reach the site).
 */
export function dispatchTarget(sha, tip) {
  return sha && tip && sha === tip ? sha : null;
}

async function gh(path) {
  const res = await fetch(`https://api.github.com/${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${process.env.GH_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!res.ok) throw new Error(`GET ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

/**
 * The whole decision, with the GitHub API passed in (so tests can fake it).
 * Returns the sha to publish, or null.
 */
export async function findTarget({ repo, api, dispatchSha = '', liveSha = '', log = console.log }) {
  const tip = (await api(`repos/${repo}/git/ref/heads/main`)).object.sha;
  log(`main is at ${tip}`);

  if (dispatchSha) {
    const sha = dispatchTarget(dispatchSha, tip);
    log(`manual deploy of ${dispatchSha}: ${sha ? 'it is the tip' : 'not the tip, skipped'}`);
    return sha;
  }

  const shas = new Set();
  // Green CI runs of pushes to main in this repository. The listing is read
  // unfiltered and the conclusion checked here: the API's status=success filter
  // once returned a stale set (see the header). The branch filter also matches a
  // tag or a fork branch named main; the compare below drops anything not on main.
  const ci = await api(`repos/${repo}/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=30`);
  const green = (r) => r.conclusion === 'success' && r.head_repository?.full_name === repo;
  for (const r of ci.workflow_runs) {
    if (green(r)) shas.add(r.head_sha);
  }
  // The branch listing itself goes stale: on 2026-10-05 ~09:00Z it answered with SEPTEMBER runs (newest 47c6e0c7),
  // the picker chose commits 6 and 1089 behind, the floor refused both, and nothing went live for ~40 min. So also walk
  // main's newest commits, newest first, asking CI by head_sha (an exact filter that stayed correct) until one is
  // green. The walk stops at a commit the listing already knows is green: nothing older can be the pick.
  try {
    for (const c of await api(`repos/${repo}/commits?sha=${tip}&per_page=30`)) {
      if (shas.has(c.sha)) break;
      let runs;
      try {
        runs = (await api(`repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${c.sha}&event=push`)).workflow_runs;
      } catch (e) {
        log(`::warning::CI runs of ${c.sha} unreadable, commit skipped: ${String(e.message).slice(0, 200)}`);
        continue;
      }
      if (runs.some(green)) { shas.add(c.sha); break; }
    }
  } catch (e) {
    log(`::warning::main's commit list unreadable, using the run listing alone: ${String(e.message).slice(0, 200)}`);
  }

  const compare = async (base, head) => {
    const cmp = await api(`repos/${repo}/compare/${base}...${head}?per_page=1`);
    return { status: cmp.status, behind: cmp.ahead_by };
  };
  const candidates = [];
  for (const s of shas) {
    // One failed compare (GitHub gives up on a huge diff) drops that candidate,
    // never the whole gate: a thrown gate would stop every deploy.
    try {
      candidates.push({ sha: s, ...(await compare(s, tip)) });
    } catch (e) {
      log(`::warning::compare ${s}...${tip} failed, candidate skipped: ${String(e.message).slice(0, 200)}`);
    }
  }
  const sha = pickTarget(candidates);
  if (!sha) {
    log('no green commit on main among the recent CI runs');
    return null;
  }
  log(`newest green commit on main: ${sha} (${candidates.find((c) => c.sha === sha).behind} behind the tip)`);

  // The floor: only strictly newer than what is live.
  if (!liveSha) {
    log('live build-sha.txt unknown (first deploy under ci10): publishing');
    return sha;
  }
  let rel;
  try {
    rel = await compare(liveSha, sha);
  } catch (e) {
    log(`::warning::compare live ${liveSha}...${sha} failed: not publishing (${String(e.message).slice(0, 200)})`);
    return null;
  }
  const decision = floorDecision(rel.status);
  log(`live is ${liveSha}: ${decision === 'publish' ? `publishing, ${rel.behind} newer` : decision}`);
  return decision === 'publish' ? sha : null;
}

/** The roll-up job's one step ('All seven CI jobs passed') only repeats that another job failed. */
const ROLL_UP = /^All \S+ CI jobs passed$/;

/**
 * lw-engine-15: one plain line when main's newest commit is not what the site holds after this run, naming the CI
 * check that holds it back. A flake on a push used to leave the fix off the site with nothing anywhere saying why:
 * the gate logged only "N behind the tip". null when the tip is what goes live, or its CI is green (the floor's
 * own warnings cover that). `live` is the commit the site holds once this run ends: the pick, or what was live.
 */
export async function heldNote({ repo, api, live }) {
  const tip = (await api(`repos/${repo}/git/ref/heads/main`)).object.sha;
  if (!tip || tip === live) return null;
  const short = (s) => (s ? s.slice(0, 7) : 'nothing known');
  const runs = (await api(`repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${tip}&event=push`)).workflow_runs
    .filter((r) => r.head_repository?.full_name === repo);
  const run = runs[0]; // newest first
  const head = `main's newest commit ${short(tip)} is not going live (the site has ${short(live)})`;
  if (!run) return `${head}: ${short(tip)} has no CI run.`;
  if (run.status !== 'completed') return `${head}: its CI is still running; the next window takes it once green. ${run.html_url}`;
  if (run.conclusion === 'success') return null;
  const failed = [];
  try {
    const { jobs } = await api(`repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`);
    for (const j of jobs) {
      if (j.conclusion === 'success' || j.conclusion === 'skipped') continue;
      const steps = j.steps || [];
      if (steps.some((st) => ROLL_UP.test(st.name))) continue;
      const red = steps.filter((st) => st.conclusion === 'failure');
      if (red.length) for (const st of red) failed.push(`${j.name}: ${st.name}`);
      else failed.push(`${j.name} (${j.conclusion})`);
    }
  } catch {
    // the run's link below still leads to it
  }
  const what = run.conclusion === 'failure' ? 'its CI is red' : `its CI ended ${run.conclusion}`;
  return `${head}: ${what}${failed.length ? ` (${failed.join('; ')})` : ''}. Fix it, or rerun the failed job if it was a flake: ${run.html_url}`;
}

/** compare(live...pick).status -> what to do. Only a strictly newer pick publishes. */
export function floorDecision(status) {
  if (status === 'ahead') return 'publish';
  if (status === 'identical') return 'already live, nothing to publish';
  if (status === 'behind') return '::warning::the pick is OLDER than the live build, not publishing';
  return `::warning::the pick and the live build have diverged (${status}), not publishing; a manual dispatch overrides`;
}

/**
 * The commit the live site was built from; '' when the site has none yet (404:
 * the first deploy under ci10). Any other failure throws, and the gate then
 * publishes nothing: without the floor it cannot prove the pick is newer.
 */
async function liveBuildSha() {
  const url = process.env.LIVE_SHA_URL;
  if (!url) throw new Error('LIVE_SHA_URL is required');
  const res = await fetch(`${url}?t=${Date.now()}`); // a fresh CDN key, past Pages' max-age=600
  if (res.status === 404) return '';
  if (!res.ok) throw new Error(`live build-sha.txt: HTTP ${res.status}`);
  const text = (await res.text()).trim();
  if (!/^[0-9a-f]{40}$/.test(text)) throw new Error(`live build-sha.txt is not a commit: ${text.slice(0, 60)}`);
  return text;
}

async function main() {
  const repo = process.env.REPO;
  if (!repo || !process.env.GH_TOKEN) throw new Error('REPO and GH_TOKEN are required');
  const liveSha = process.env.DISPATCH_SHA ? '' : await liveBuildSha();
  const sha = await findTarget({ repo, api: gh, dispatchSha: process.env.DISPATCH_SHA || '', liveSha });
  // lw-engine-15: the line a reader of the deploy run sees first (its summary, and a warning on the run page)
  // when main's newest commit is not what goes live. Never fatal: the pick above stands either way.
  try {
    const note = await heldNote({ repo, api: gh, live: sha || liveSha });
    if (note) {
      console.log(`::warning::${note}`);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${note}\n`);
    }
  } catch (e) {
    console.log(`held note unavailable: ${String(e.message).slice(0, 200)}`);
  }
  const out =`publish=${sha ? 'true' : 'false'}\nsha=${sha || ''}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, out);
  else process.stdout.write(out);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`deploy-target: ${e.message}`);
    process.exit(1);
  });
}
