/* no-machine-facts — the public repo names no device serial, no Windows user folder and no second Google handle
   (pipeline-10, audit 2026-11-23). VOTReader/app is public for GitHub Pages, and CLAUDE.md, HISTORY.md, two plans
   and three scripts carried both phones' adb serials, C:/Users/<name>/ paths and the Drive account's handle. They
   are machine facts: the serials live in D:\AgentMemory\Machine\Test Phones.md, a path under the user folder is
   written %LOCALAPPDATA% / %USERPROFILE% / $HOME, and an rclone remote is named by its alias (VOT_DRIVE_REMOTE).

   audit 2026-12-07 (D): this file once held the banned strings themselves, in halves, which in a public repo is the
   leak it guards against. It now holds only each string's length and its HMAC-SHA256 under SALT. The test reads every
   tracked text file (as git grep -I would), takes each maximal run of the characters the strings are made of
   (letters, digits, / and \), hashes every window of each banned length inside it, and compares. Same matches as a
   plain substring search, without the strings. To add one (never paste the value into a file or a log):
     printf %s 'VALUE' | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(s.length, require('crypto').createHmac('sha256', process.argv[1]).update(s).digest('hex')))" <SALT>
   A string with any other character than [A-Za-z0-9/\\] needs RUN widened first. */
import { describe, it, expect, beforeAll } from 'vitest';
import { spawnSync } from './test-spawn.js'; // file stdio: no pipe another worker's child can hold
import { readFileSync } from 'fs';
import { createHmac, hash } from 'crypto';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SALT = 'd9bd7c970f29f9223fdf769aef1c9b95';
/** [length, HMAC-SHA256(SALT, string)] of each banned string: two device serials, three forms of the user folder, one handle. */
const BANNED = [
  [14, 'ddab4a2fa35186a8c6cdbf65b7c58d6bcc76aebce799186823d930568dbf42d6'],
  [11, '32705c4ff1dc4fb123ad197b63c6814064b6255266304b7bf86ac925876963e2'],
  [11, 'cc8702e132081b49076ce4a54d3afa62b4d3c472b88c865e1b752b50be7e2a91'],
  [11, 'd6c285577aaf4db3a1f309434161d5b40437e80ba716fafcb22cc02f7320a64d'],
  [12, 'd32a1dece48d812313530b98fff0e3035b589b1169a82c66361bd501e8bcbb7a'],
  [13, '389af4299c83c268dfa1176ae1d5dce656003bb7b68aa8d427b7ca02ccd549ec'],
];
/** The characters every banned string is made of: an occurrence lies inside one maximal run of them. */
const RUN = /[A-Za-z0-9/\\]+/g;

/** HMAC-SHA256(SALT, s) by its definition, two one-shot hashes (about a third faster than createHmac over ~3M windows). */
const KEY = Buffer.alloc(64);
Buffer.from(SALT).copy(KEY);
const IPAD = String.fromCharCode(...KEY.map((b) => b ^ 0x36));   // all below 0x80, so the string's UTF-8 is these bytes
const OUTER = Buffer.alloc(96);
KEY.forEach((b, i) => { OUTER[i] = b ^ 0x5c; });
const digest = (/** @type {string} */ s) => { hash('sha256', IPAD + s, 'buffer').copy(OUTER, 64); return hash('sha256', OUTER, 'hex'); };

/** The tracked files, as git grep sees them (a hook's GIT_* variables are not ours). */
function trackedFiles(cwd = ROOT) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX)$/.test(k)) delete env[k];
  const r = spawnSync('git', ['ls-files', '-z'], { cwd, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  expect(r.status).toBe(0);
  return String(r.stdout || '').split('\0').filter(Boolean);
}

/**
 * Every place a [length, digest] entry matches in the tracked text files, as "path (length)"; each distinct run is
 * hashed once.
 * @param {[number, string, string?][]} entries [length, digest, label (default: the length)]
 */
function scan(entries) {
  const want = new Map(entries.map(([len, d, label]) => [d, { len, label: label || String(len) }]));
  const lens = [...new Set(entries.map(([len]) => len))];
  const min = Math.min(...lens);
  /** @type {Map<string, string[]>} run -> the entries it holds */
  const runHits = new Map();
  const out = [];
  let files = 0;
  for (const f of trackedFiles()) {
    let buf;
    try { buf = readFileSync(join(ROOT, f)); } catch { continue; }   // a tracked path deleted on disk
    if (buf.subarray(0, 8000).includes(0)) continue;                 // binary, as git grep -I
    files++;
    const found = new Set();
    for (const m of buf.toString('utf8').matchAll(RUN)) {
      const run = m[0];
      if (run.length < min) continue;
      let hits = runHits.get(run);
      if (!hits) {
        hits = [];
        for (const len of lens) for (let i = 0; i + len <= run.length; i++) {
          const w = want.get(digest(run.slice(i, i + len)));
          if (w && w.len === len) hits.push(w.label);
        }
        runHits.set(run, hits);
      }
      for (const h of hits) found.add(h);
    }
    for (const h of found) out.push(`${f} (${h})`);
  }
  return { files, out };
}

describe('no machine facts in the public repo (pipeline-10)', () => {
  const CONTROL = 'serviceWork';   // a word the repo certainly holds, searched in the same pass at a banned length
  /** @type {{ files: number, out: string[] }} */
  let r;
  beforeAll(() => { r = scan([...BANNED, [CONTROL.length, digest(CONTROL), 'control']]); }, 300_000);

  it('the search works: it reads the tracked files and finds a word the repo certainly holds', () => {
    expect(r.files).toBeGreaterThan(1000);
    expect(r.out.filter((l) => l.endsWith(' (control)')).length).toBeGreaterThan(10);
    expect(digest('abc/X\\9')).toBe(createHmac('sha256', SALT).update('abc/X\\9').digest('hex'));
    expect(BANNED.every(([, d]) => d !== digest(CONTROL))).toBe(true);
  });

  it('no tracked file names a device serial, the Windows user folder or the Drive handle', () => {
    expect(r.out.filter((l) => !l.endsWith(' (control)'))).toEqual([]);
  });
});
