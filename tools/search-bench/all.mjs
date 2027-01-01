// @ts-nocheck: node's own modules
/* tools/search-bench/all.mjs: every bench a change of the search answers to, at once (2026-12-31). Under three minutes on a
   quarter of the PC's threads, where one after another they took ten; on half of them it gains 20 seconds and runs at 97 degrees.
   The ladder is not among them: it is for choosing between two ideas.

     node tools/search-bench/all.mjs [--threads N]   run them; exit 1 when one falls below its floor, with the open rows that miss
                                                     now and did not when the floor was recorded
     node tools/search-bench/all.mjs --quick         the fifth of their rows that tells most, each by itself (parts.mjs): a publish runs it
     node tools/search-bench/all.mjs --record        write all their floors, and the ladder's
     node tools/search-bench/all.mjs --json DIR      every bench's rows, a file each */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), argv = process.argv.slice(2);
const val = (f) => { const i = argv.indexOf(f); return i < 0 ? '' : argv[i + 1]; }, record = argv.includes('--record'), quick = argv.includes('--quick');
/** Each bench, and how long it and its short run take one process, in seconds (12-31): its share of the threads. */
const BENCHES = [['500', 'search-bench.mjs', [], 100, 27], ['tri', 'search-bench.mjs', ['--set', 'tri'], 131, 26], ['hunt', 'search-bench.mjs', ['--set', 'hunt'], 181, 27],
  ['real', 'search-bench/real.mjs', [], 80, 23], ['wordings', 'search-bench/wordings.mjs', [], 95, 42], ...(record ? [['ladder', 'search-bench.mjs', ['--set', 'ladder'], 184]] : [])]
  .map(([name, file, args, whole, short]) => ({ name, file, args, takes: quick ? short : whole, jobs: 1 }));
const threads = Number(val('--threads')) || Math.max(5, os.availableParallelism() >> 2);
for (let n = BENCHES.length; n < threads; n++) BENCHES.reduce((a, b) => (b.takes / b.jobs > a.takes / a.jobs ? b : a)).jobs++;

const t0 = Date.now(), dir = val('--json');
if (dir) fs.mkdirSync(dir, { recursive: true });
const failed = (await Promise.all(BENCHES.map(({ name, file, args, jobs }) => new Promise((done) => {
  const p = spawn(process.execPath, [path.join(TOOLS, file), ...args, '--jobs', String(jobs), ...(record ? ['--record'] : quick ? ['--quick'] : []), ...(dir ? ['--json', path.join(dir, name + '.json')] : [])], { stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { said += d; });
  p.on('close', (code) => {
    const lines = said.trim().split('\n'), news = lines.filter((l) => l.startsWith('  new: '));
    console.log(`${code ? 'FAILED' : 'ok    '} ${name.padEnd(9)} ${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s  ${lines.filter((l) => /FAILED|floor|Error/.test(l)).slice(-2).join(' | ') || lines.at(-1)}`);
    if (code) for (const l of news.slice(0, 20)) console.log(l);
    done(code ? name : '');
  });
})))).filter(Boolean);
console.log(`${BENCHES.length} benches, ${((Date.now() - t0) / 1000).toFixed(0)} s on ${threads} threads: ${failed.length ? failed.join(', ') + ' below the floor' : 'every floor held'}`);
process.exit(failed.length ? 1 : 0);
