/* ci10: the deploy publishes the newest commit on main whose CI is green.
   ci9 published only a commit that was still main's tip when its own CI finished, so a busy
   main starved the site: nothing went live for over an hour on 2026-09-25. */
import { describe, it, expect } from 'vitest';
import { pickTarget, dispatchTarget, findTarget, floorDecision, heldNote } from './deploy-target.mjs';

describe('pickTarget - the newest green commit on main', () => {
  it('publishes the tip when the tip is green', () => {
    expect(pickTarget([
      { sha: 'old', status: 'ahead', behind: 3 },
      { sha: 'tip', status: 'identical', behind: 0 },
    ])).toBe('tip');
  });

  it('publishes the newest green commit while the tip is still in CI (the starvation case)', () => {
    // 2026-09-25: b1f8d91a went green one commit behind 8e4d2277; ci9 skipped it.
    expect(pickTarget([
      { sha: '92f0b90a-parent', status: 'ahead', behind: 4 },
      { sha: 'b1f8d91a', status: 'ahead', behind: 1 },
      { sha: '598e749d', status: 'ahead', behind: 5 },
    ])).toBe('b1f8d91a');
  });

  it('an old commit re-run green later still loses to a newer green commit (never backwards)', () => {
    // Order is the API's (newest run first): the re-run of 'old' is listed first.
    expect(pickTarget([
      { sha: 'old', status: 'ahead', behind: 9 },
      { sha: 'newer', status: 'ahead', behind: 2 },
    ])).toBe('newer');
  });

  it('never publishes a commit that is not on main (a tag or fork branch named main)', () => {
    expect(pickTarget([
      { sha: 'tag-only', status: 'diverged', behind: 0 },
      { sha: 'future', status: 'behind', behind: 0 },
    ])).toBeNull();
    expect(pickTarget([
      { sha: 'tag-only', status: 'diverged', behind: 0 },
      { sha: 'onmain', status: 'ahead', behind: 7 },
    ])).toBe('onmain');
  });

  it('publishes nothing when no recent CI run is green', () => {
    expect(pickTarget([])).toBeNull();
  });

  it('ignores a malformed compare', () => {
    expect(pickTarget([{ sha: 'x', status: 'ahead', behind: undefined }])).toBeNull();
    expect(pickTarget([{ sha: 'x', status: 'ahead', behind: -1 }])).toBeNull();
  });
});

/** A fake GitHub API: history is main's commits oldest-first; compare derives from it. */
function fakeApi({ history, ciGreen = [], ciRed = [], failCompare = [], listing = null }) {
  const tip = history[history.length - 1];
  const runs = [
    ...ciGreen.map((sha) => ({ head_sha: sha, conclusion: 'success' })),
    ...ciRed.map((sha) => ({ head_sha: sha, conclusion: 'failure' })),
  ].map((r) => ({ ...r, head_repository: { full_name: 'o/r' } }));
  return async (path) => {
    if (path.endsWith('/git/ref/heads/main')) return { object: { sha: tip } };
    if (path.includes('/commits?sha=')) return [...history].reverse().map((sha) => ({ sha }));
    const bySha = /head_sha=([^&]+)/.exec(path);
    if (bySha) return { workflow_runs: runs.filter((r) => r.head_sha === bySha[1]) };
    // `listing` stands in for a stale branch listing (2026-10-05): only those runs, whatever CI really holds
    if (path.includes('/workflows/ci.yml/runs')) {
      return { workflow_runs: listing ? runs.filter((r) => listing.includes(r.head_sha)) : runs };
    }
    const cmp = /\/compare\/([^.]+)\.\.\.([^?]+)/.exec(path);
    if (cmp) {
      if (failCompare.includes(cmp[1])) throw new Error('GET compare: 500 diff taking too long');
      const b = history.indexOf(cmp[1]);
      const h = history.indexOf(cmp[2]);
      if (b < 0 || h < 0) return { status: 'diverged', ahead_by: 1 };
      if (h === b) return { status: 'identical', ahead_by: 0 };
      return h > b ? { status: 'ahead', ahead_by: h - b } : { status: 'behind', ahead_by: 0 };
    }
    throw new Error(`unexpected ${path}`);
  };
}

describe('findTarget - the gate end to end, on a fake API', () => {
  const quiet = () => {};
  const repo = 'o/r';

  it('publishes the newest green commit when it is newer than the live build', async () => {
    const api = fakeApi({ history: ['A', 'B', 'C', 'D'], ciGreen: ['C', 'A'], ciRed: ['D'] });
    expect(await findTarget({ repo, api, liveSha: 'B', log: quiet })).toBe('C');
  });

  it('never publishes behind the live build, whatever the run listing says (06:50Z, run 36104660970)', async () => {
    // A stale listing that holds only an old green commit: the live floor refuses it.
    const api = fakeApi({ history: ['old', 'B', 'C', 'D'], ciGreen: ['old'] });
    expect(await findTarget({ repo, api, liveSha: 'C', log: quiet })).toBeNull();
  });

  it('a manual override on a red tip is the floor until something newer goes green', async () => {
    const api = fakeApi({ history: ['T1', 'T2', 'T3'], ciGreen: ['T1'], ciRed: ['T2'] });
    expect(await findTarget({ repo, api, liveSha: 'T2', log: quiet })).toBeNull();
  });

  it('a stale branch listing cannot hide the newest green commit (2026-10-05, deploys 37286439058 / 37286970281)', async () => {
    // The listing answered with old runs only; CI by head_sha knows C is green.
    const api = fakeApi({ history: ['old', 'B', 'C', 'D'], ciGreen: ['old', 'C'], ciRed: ['D'], listing: ['old'] });
    expect(await findTarget({ repo, api, liveSha: 'B', log: quiet })).toBe('C');
  });

  it('a commit whose CI cannot be read is skipped, not fatal', async () => {
    const base = fakeApi({ history: ['A', 'B', 'C'], ciGreen: ['A', 'B'], listing: [] });
    const api = async (path) => {
      if (path.includes('head_sha=C')) throw new Error('GET runs: 502');
      return base(path);
    };
    expect(await findTarget({ repo, api, liveSha: 'A', log: quiet })).toBe('B');
  });

  it('the pick that is already live publishes nothing', async () => {
    const api = fakeApi({ history: ['A', 'B'], ciGreen: ['B'] });
    expect(await findTarget({ repo, api, liveSha: 'B', log: quiet })).toBeNull();
  });

  it('no live build-sha.txt yet (the first deploy under ci10) publishes the pick', async () => {
    const api = fakeApi({ history: ['A', 'B'], ciGreen: ['B'] });
    expect(await findTarget({ repo, api, liveSha: '', log: quiet })).toBe('B');
  });

  it('a live build off main (history rewritten) publishes nothing; a dispatch overrides', async () => {
    const api = fakeApi({ history: ['A', 'B'], ciGreen: ['B'] });
    expect(await findTarget({ repo, api, liveSha: 'rewritten', log: quiet })).toBeNull();
  });

  it('red and cancelled runs are not candidates (the conclusion is checked, not the listing filter)', async () => {
    const api = fakeApi({ history: ['A', 'B'], ciGreen: ['A'], ciRed: ['B'] });
    expect(await findTarget({ repo, api, liveSha: '', log: quiet })).toBe('A');
  });

  it('a compare that fails drops that candidate, not the gate', async () => {
    const api = fakeApi({ history: ['A', 'B', 'C'], ciGreen: ['B', 'A'], failCompare: ['B'] });
    expect(await findTarget({ repo, api, log: quiet })).toBe('A');
  });

  it('a tag named main (not in main\'s history) never publishes', async () => {
    const api = fakeApi({ history: ['A', 'B'], ciGreen: ['tag-commit'] });
    expect(await findTarget({ repo, api, log: quiet })).toBeNull();
  });

  it('the manual path publishes its commit only when it is the tip', async () => {
    const api = fakeApi({ history: ['A', 'B'] });
    expect(await findTarget({ repo, api, dispatchSha: 'B', log: quiet })).toBe('B');
    expect(await findTarget({ repo, api, dispatchSha: 'A', log: quiet })).toBeNull();
  });
});

describe('floorDecision - only strictly newer than live publishes', () => {
  it('maps the compare of live...pick', () => {
    expect(floorDecision('ahead')).toBe('publish');
    for (const s of ['identical', 'behind', 'diverged', undefined]) expect(floorDecision(s)).not.toBe('publish');
  });
});
describe('dispatchTarget - the manual override', () => {
  it('publishes the dispatched commit only when it is main\'s tip', () => {
    expect(dispatchTarget('abc', 'abc')).toBe('abc');
    expect(dispatchTarget('branch-head', 'abc')).toBeNull();
    expect(dispatchTarget('abc', '')).toBeNull();
  });
});

/* lw-engine-15: when main's newest commit does not go live, the deploy run says why in one plain line (its summary
   and a warning on the run page), naming the red check, so nobody has to read three logs to learn the publish is
   waiting on it. */
describe("heldNote - one line when main's newest commit is not what goes live", () => {
  const repo = 'o/r';
  const TIP = 'b'.repeat(40);
  const LIVE = 'a'.repeat(40);
  const api = ({ run = null, jobs = [] }) => async (path) => {
    if (path.endsWith('/git/ref/heads/main')) return { object: { sha: TIP } };
    if (path.includes(`head_sha=${TIP}`)) return { workflow_runs: run ? [run] : [] };
    if (path.includes('/runs/77/jobs')) return { jobs };
    throw new Error(`unexpected ${path}`);
  };
  const red = { id: 77, status: 'completed', conclusion: 'failure', html_url: 'https://github.com/o/r/actions/runs/77', head_repository: { full_name: repo } };
  const jobs = [
    { name: 'gates (lint, data)', conclusion: 'success', steps: [{ name: 'Lint', conclusion: 'success' }] },
    { name: 'browser (smoke render walk + end-to-end)', conclusion: 'failure', steps: [
      { name: 'Checkout', conclusion: 'success' },
      { name: 'Phone fit (fonts, highlight bar, touch targets)', conclusion: 'failure' },
    ] },
    // the roll-up job only repeats that another job failed: naming it would send a reader to the wrong log
    { name: 'build + syntax-check', conclusion: 'failure', steps: [{ name: 'All six CI jobs passed', conclusion: 'failure' }] },
  ];

  it('a red tip: names the job and step that failed, what goes live instead, and the run', async () => {
    const note = await heldNote({ repo, api: api({ run: red, jobs }), live: LIVE });
    expect(note).toContain('bbbbbbb');
    expect(note).toContain('CI is red');
    expect(note).toContain('browser (smoke render walk + end-to-end): Phone fit (fonts, highlight bar, touch targets)');
    expect(note).not.toContain('All six CI jobs passed');
    expect(note).toContain('aaaaaaa');
    expect(note).toContain('https://github.com/o/r/actions/runs/77');
  });

  it('the tip is what goes live: no line', async () => {
    expect(await heldNote({ repo, api: api({ run: { ...red, conclusion: 'success' } }), live: TIP })).toBeNull();
  });

  it('a tip still in CI says so (the next window takes it once green)', async () => {
    const note = await heldNote({ repo, api: api({ run: { ...red, status: 'in_progress', conclusion: null } }), live: LIVE });
    expect(note).toContain('still running');
  });

  it('a tip with no CI run says so', async () => {
    expect(await heldNote({ repo, api: api({}), live: LIVE })).toContain('no CI run');
  });

  it('a red run whose jobs cannot be read still gives the line and the run', async () => {
    const broken = async (path) => { if (path.includes('/jobs')) throw new Error('GET jobs: 502'); return api({ run: red })(path); };
    const note = await heldNote({ repo, api: broken, live: LIVE });
    expect(note).toContain('CI is red');
    expect(note).toContain('runs/77');
  });

  it('a green tip that the floor kept off says nothing about red', async () => {
    expect(await heldNote({ repo, api: api({ run: { ...red, conclusion: 'success' } }), live: LIVE })).toBeNull();
  });
});
