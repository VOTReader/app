/* Vitest setup run first when VOT_CLOCK_AT is set (vitest.config.js): the whole file runs under a moved clock.
   VOT_CLOCK_AT holds the target as epoch ms (tools/test-clock.mjs resolves '+30d' once, so every file and worker
   starts at the same instant). See tools/clock-shift.js. */
import { installShiftedDate, parseInstant } from './clock-shift.js';

const at = process.env.VOT_CLOCK_AT;
if (at) installShiftedDate(/^\d+$/.test(at) ? Number(at) : parseInstant(at));
