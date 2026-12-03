#!/usr/bin/env node
/* test:clock — run the vitest suite as if the clock read another instant (lw-engine-11).
   ────────────────────────────────────────────────────────────────────────────────────
     npm run test:clock -- <instant> [--tz Zone] [any vitest args]
     npm run test:clock -- 2027-12-31T23:59:30 --tz America/Denver
     npm run test:clock -- +30d tools/foo.test.js

   <instant>: an ISO date-time (wall time in --tz unless it ends in Z / an offset) or '+30d' / '-12h'. --tz sets TZ for
   the run (default: the caller's TZ, else the machine's zone). Only Date moves (tools/clock-shift.js): timers, the
   system clock and files on disk do not. A test that goes red here and green on the real clock either reads the real
   clock where it should pin its own (fix the test) or found a date bug in the app (fix the app). */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseInstant } from './clock-shift.js';

const args = process.argv.slice(2);
if (!args.length || args[0] === '--help' || args[0] === '-h') {
  console.log('usage: npm run test:clock -- <instant|+30d> [--tz Zone] [vitest args]');
  process.exit(args.length ? 0 : 2);
}
const instant = args.shift();
const env = { ...process.env };
const tzAt = args.indexOf('--tz');
if (tzAt !== -1) {
  if (!args[tzAt + 1]) { console.error('test:clock: --tz needs a zone'); process.exit(2); }
  env.TZ = args[tzAt + 1];
  args.splice(tzAt, 2);
}
// Resolve in the run's zone: a wall time means that zone's wall time.
const tzBefore = process.env.TZ;
if (env.TZ) process.env.TZ = env.TZ;
let target;
try { target = parseInstant(instant); } catch (e) { console.error(e.message); process.exit(2); }
const shown = new Date(target).toString();
if (tzBefore === undefined) delete process.env.TZ; else process.env.TZ = tzBefore;

env.VOT_CLOCK_AT = String(target);
console.log(`test:clock: Date reads ${new Date(target).toISOString()} (${shown}) TZ=${env.TZ || '(machine)'}`);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs');
const r = spawnSync(process.execPath, [vitest, 'run', ...args], { cwd: root, env, stdio: 'inherit' });
process.exit(r.status ?? 1);
