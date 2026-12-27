/* n7-05 / n7-06 (sweep 2026-09-25): every workflow job carries a timeout, The fresh-profile restore walk is a CI gate too. Without a timeout a hung browser step holds a runner - and the
   deploy that waits for CI - for GitHub's 6-hour default. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const wf = (name) => readFileSync(join(ROOT, '.github/workflows', name), 'utf8').replace(/\r\n/g, '\n');

/** Each job's text under `jobs:`, by id. */
function jobs(text) {
  const body = text.slice(text.indexOf('\njobs:\n') + 7);
  const out = {};
  let id = null;
  for (const line of body.split('\n')) {
    const m = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (m) { id = m[1]; out[id] = ''; continue; }
    if (/^\S/.test(line) && !line.startsWith('#')) break;
    if (id) out[id] += line + '\n';
  }
  return out;
}

describe('workflow job timeouts', () => {
  for (const [file, expected] of [['ci.yml', { gates: 20, vitest: 20, 'vitest-clock': 20, browser: 30, 'browser-walks': 35, 'browser-place': 28, 'search-bench': 8, build: 5, 'kotlin-tests': 20 }], ['deploy-web.yml', { gate: 5, tests: 12, checks: 12, build: 15, deploy: 10, verify: 15 }], ['site-links.yml', { links: 10 }]]) {
    it(`${file}: every job has one`, () => {
      const js = jobs(wf(file));
      expect(Object.keys(js).sort()).toEqual(Object.keys(expected).sort());
      for (const [id, mins] of Object.entries(expected)) {
        expect(js[id], `${file} ${id}`).toMatch(new RegExp(`\\n {4}timeout-minutes: ${mins}\\b`));
      }
    });
  }
});

/* lw-engine-16b (12-03): `continue-on-error` keeps a red warning step from failing its job, but not one that runs out the
   JOB's timeout: a slow runner then cancels the whole job, main goes red and the deploy holds its publish. So each warning
   step carries its own cap (about twice its measured time), and the job's timeout leaves room for every cap to run out on
   top of the job's other steps (measured on 47132206541: browser 5.8 min, browser-place 5.7 min; REST below rounds up). */
describe('a warning step cannot run out its job (lw-engine-16b)', () => {
  const REST = 6;
  /** Each step's text in a job, split on its `- name:` line. */
  const steps = (job) => job.split(/\n(?= {6}- )/).filter((s) => /^ {6}- /.test(s));
  const js = jobs(wf('ci.yml'));
  for (const [id, job] of Object.entries(js)) {
    const warn = steps(job).filter((s) => /\n {8}continue-on-error: true\b/.test(s));
    if (!warn.length) continue;
    it(`ci.yml ${id}: every warning step has its own timeout, and they all fit in the job's`, () => {
      const caps = warn.map((s) => {
        const m = /\n {8}timeout-minutes: (\d+)\b/.exec(s);
        expect(m, `${id}: ${/- name: (.*)/.exec(s)[1]}`).not.toBeNull();
        return Number(m[1]);
      });
      const jobMins = Number(/\n {4}timeout-minutes: (\d+)\b/.exec(job)[1]);
      expect(caps.reduce((a, b) => a + b, 0) + REST).toBeLessThanOrEqual(jobMins);
    });
  }
  /* lw-engine-18 (every CI run on main 12-03 read step by step, its own log not the API's 'success', which a warning
     step reports even when it failed): the Android-serif walk 20/20 PASS at ~4.0 of 8 min, the swipe walk 6/6 at ~4.5
     of 10, the full-disk walk 4/4 at ~4.9 of 11: blocking now, each keeping its own cap. The Android-serif 'more' walk
     failed 10/10 (the footnote grabber over the pager, fixed in this batch): a warning until it has run green. */
  const name = (s) => /- name: (.*)/.exec(s)[1];
  const all = Object.values(js).flatMap((j) => steps(j));
  it('the warning steps are the ones still unproven on Linux, and nothing else', () => {
    expect(all.filter((s) => /\n {8}continue-on-error: true\b/.test(s)).map(name)).toEqual([
      'Text in the Android serif on the sheets, players and inner pages (warning for now)',
      'Among the versions of one letter\'s songs (warning for now)',
    ]);
  });
  for (const [run, mins] of [['npm run e2e:textzoom:android\n', 8], ['node tools/e2e-tabs-true.mjs --no-upgrade\n', 10], ['npm run e2e:storage-full\n', 11]]) {
    it(`ci.yml blocks on \`${run.trim()}\`, inside its own ${mins}-minute cap`, () => {
      const s = all.find((x) => x.includes(`\n        run: ${run}`));
      expect(s, run).toBeTruthy();
      expect(s).not.toMatch(/continue-on-error/);
      expect(name(s)).not.toMatch(/warning/);
      expect(s).toMatch(new RegExp(`\\n {8}timeout-minutes: ${mins}\\b`));
    });
  }
});

describe('the restore walk is a CI gate (n7-06)', () => {
  it('ci.yml runs npm run e2e:restore-fresh', () => {
    expect(wf('ci.yml')).toMatch(/\n {8}run: npm run e2e:restore-fresh\n/);
  });
});

describe('the Home tiles walk is a CI gate (lw-ui-12)', () => {
  it('ci.yml runs npm run e2e:home-tiles', () => {
    expect(wf('ci.yml')).toMatch(/\n {8}run: npm run e2e:home-tiles\n/);
  });
});

describe('the never-official walk is a CI gate (task-0211, Corbin 11-18)', () => {
  it('ci.yml runs npm run e2e:official', () => {
    expect(wf('ci.yml')).toMatch(/\n {8}run: npm run e2e:official\n/);
  });
});

/* ln1 (2026-10-05): the serial build job became gates / vitest / browser in parallel. `build + syntax-check` is the only
   required status check on main, so the job that publishes it must wait for all three and must RUN when one fails: a
   skipped required check counts as passing. */
describe('the required check covers every CI job (ln1)', () => {
  const build = jobs(wf('ci.yml')).build;
  // The same condition decides the job's `if:` and its name. The copy an in-repo PR skips still publishes a check run,
  // and under the required name it read as passing before the real run had queued (#61 merged on it, 2026-11-01).
  const WORKS = "github.event_name != 'pull_request' ||\n      github.event.pull_request.head.repo.full_name != github.repository";
  it('keeps the exact required name on every run that does the work', () => {
    expect(build).toMatch(/^ {4}name: \$\{\{ \(github\.event_name != 'pull_request' \|\| github\.event\.pull_request\.head\.repo\.full_name != github\.repository\) && 'build \+ syntax-check' \|\| '([^']+)' \}\}\n/);
    expect(build).toContain(`always() &&\n      (${WORKS})`);
  });
  it('gives the skipped in-repo pull_request copy a name branch protection does not count', () => {
    const other = /&& 'build \+ syntax-check' \|\| '([^']+)' \}\}/.exec(build)[1];
    expect(other).not.toBe('build + syntax-check');
  });
  // search-bench (2026-10-05) joined them: the benchmark's floor gates main like the rest.
  // kotlin-tests (audit 2026-12-07 E1) joined them: a red Kotlin suite holds main like the rest.
  it('needs gates, vitest, browser, browser-walks, browser-place, search-bench and kotlin-tests, and runs when one of them fails', () => {
    expect(build).toMatch(/\n {4}needs: \[gates, vitest, browser, browser-walks, browser-place, search-bench, kotlin-tests\]\n/);
    expect(build).toMatch(/\n {4}if: >-\n {6}always\(\) &&/);
    expect(build).toMatch(/\[ "\$r" = success \] \|\| exit 1/);
  });
});

/* audit 2026-12-07 (E1): `build + syntax-check` is the required check on main and stands for the whole run, but its
   needs left out kotlin-tests, so a red Kotlin suite never held a merge or the deploy that waits for this check. Every
   job but build itself and a job named "(warning only)" is in its needs, and its words count them right. */
describe('ci.yml: build waits for every blocking job', () => {
  const js = jobs(wf('ci.yml'));
  const needs = (/\n {4}needs: \[([^\]]*)\]/.exec(js.build) || [])[1];
  const listed = String(needs || '').split(',').map((s) => s.trim()).filter(Boolean);
  it('needs lists every job that is not a warning', () => {
    const blocking = Object.keys(js).filter((id) => id !== 'build' && !/\n {4}name: [^\n]*\(warning only\)/.test(js[id]));
    expect(blocking).toContain('kotlin-tests');
    expect([...listed].sort()).toEqual([...blocking].sort());
  });
  it('the step that reads the results names and counts the same jobs', () => {
    const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
    expect(js.build).toContain(`All ${words[listed.length]} CI jobs passed`);
    expect(js.build).toContain(`echo "${listed.join('/')}: $RESULTS"`);
    expect(js.build).toContain(`fails unless\n    # all ${words[listed.length]} jobs succeeded`);
  });
});
