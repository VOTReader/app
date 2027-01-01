/* The unit tests: *.test.js and *.test.jsx beside their files, in jsdom. npm run check picks those a change can touch.

   They run in the vmThreads pool, which sets jsdom up once a worker instead of once a file. The few in vitest.isolated.txt
   do not work in a VM context and run in a process of their own; VOT_VITEST_PLAIN=1 runs every file that way. */
import { defineConfig, configDefaults } from 'vitest/config';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';

/** Every test, or the files a run is given in a list (VOT_VITEST_FILES: a JSON file; a command line holds only so many). */
const include = process.env.VOT_VITEST_FILES ? JSON.parse(readFileSync(process.env.VOT_VITEST_FILES, 'utf8')) : ['app/src/main/assets/src/**/*.test.{js,jsx}', 'app/src/main/assets/*.test.{js,jsx}', 'tools/**/*.test.{js,jsx}',
  'relay/**/*.test.js', 'votes/**/*.test.js', 'mail/**/*.test.js'];   // three small servers: the recordings, the song votes, the mail to the app's maker
const each = {
  environment: 'jsdom',
  setupFiles: [...(process.env.VOT_CLOCK_AT ? ['./tools/clock-shift.setup.js'] : []), './vitest.setup.js'],   // npm run test:clock moves the clock first
  testTimeout: 20000,   // a busy machine is not a fault
};
const alone = readFileSync(new URL('./vitest.isolated.txt', import.meta.url), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && (!process.env.VOT_VITEST_FILES || include.includes(l)));
const together = include.filter((f) => !alone.includes(f));

export default defineConfig({
  test: {
    globalSetup: ['./tools/temp-folder.setup.js'],   // one Temp folder for the run, gone at its end
    maxWorkers: Number(process.env.VOT_VITEST_WORKERS || Math.max(2, Math.round(availableParallelism() * 0.4))),   // this PC runs other things too
    ...(process.env.VOT_VITEST_PLAIN === '1' ? { ...each, include } : {
      projects: [
        ...(together.length ? [{ test: { ...each, name: 'fast', pool: 'vmThreads', include: together, exclude: [...configDefaults.exclude, ...alone] } }] : []),
        ...(alone.length ? [{ test: { ...each, name: 'alone', include: alone } }] : []),
      ],
    }),
  },
});
