/* no-machine-facts — the public repo names no device serial, no Windows user folder and no second Google handle
   (pipeline-10, audit 2026-11-23). VOTReader/app is public for GitHub Pages, and CLAUDE.md, HISTORY.md, two plans
   and three scripts carried both phones' adb serials, C:/Users/<name>/ paths and the Drive account's handle. They
   are machine facts: the serials live in D:\AgentMemory\Machine\Test Phones.md, a path under the user folder is
   written %LOCALAPPDATA% / %USERPROFILE% / $HOME, and an rclone remote is named by its alias (VOT_DRIVE_REMOTE).
   The needles are joined from halves so this file is not its own match. */
import { describe, it, expect } from 'vitest';
import { spawnSync } from './test-spawn.js'; // file stdio: no pipe another worker's child can hold
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NEEDLES = [
  ['51071FDA', 'P000C8'],     // the Pixel's adb serial
  ['R5CT10', 'JA7SY'],        // the S22's
  ['Users/', 'corbi'],        // the Windows user folder, either slash (and the escaped backslash)
  ['Users\\', 'corbi'],
  ['Users\\\\', 'corbi'],
  ['lythgoe', 'corbin'],      // the Drive account the audio mirror signs in as
].map((p) => p.join(''));

/** git grep over the tracked files only: local.properties (gitignored) rightly holds the SDK path. */
function tracked(needles, cwd = ROOT) {
  const args = ['grep', '-n', '-I', '-F'];
  for (const n of needles) args.push('-e', n);
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX)$/.test(k)) delete env[k];   // a hook's, not ours
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env });
  return { status: r.status, lines: String(r.stdout || '').split('\n').filter(Boolean) };
}

describe('no machine facts in the public repo (pipeline-10)', () => {
  it('the search works: it finds a word the repo certainly holds', () => {
    const r = tracked(['VOTReader']);
    expect(r.status).toBe(0);
    expect(r.lines.length).toBeGreaterThan(10);
  });

  it('no tracked file names a device serial, the Windows user folder or the Drive handle', () => {
    const r = tracked(NEEDLES);
    expect(r.lines.map((l) => l.slice(0, 160))).toEqual([]);
    expect(r.status).toBe(1);   // git grep: 1 = nothing matched, 2 and up = it could not search
  });
});
