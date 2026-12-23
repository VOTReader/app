/* What a key costs: lines typed letter by letter through the real engine, as the page asks it (2026-12-23).
     node tools/search-bench/keys.mjs                      the usual lines: median and worst ms a key, then where the time goes
     node tools/search-bench/keys.mjs "the lord is my"     your own
   In Node the meaning model runs in this thread (in the app, in the search worker), so a line's first whole words cost
   a little more here. The S22 took about as long a key as this computer did. */
import inspector from 'node:inspector';
import { engine } from './corpus.mjs';

const typed = process.argv.slice(2);
const LINES = typed.length ? typed : ['peace', 'forgiveness', 'the lord is my shepherd', 'be still and know that i am god', 'how do i forgive myself', 'prodigal son', 'vengeance is mine says the lord'];
const ASKED = { limit: 6000, perVolume: 400, corpus: 'all', allWords: true };

const { E } = await engine();
await E.search('grace', ASKED);
const session = new inspector.Session();
session.connect();
const post = (/** @type {string} */ m, /** @type {any} */ p) => new Promise((yes, no) => session.post(m, p, (/** @type {any} */ e, /** @type {any} */ r) => (e ? no(e) : yes(r))));
await post('Profiler.enable');
await post('Profiler.setSamplingInterval', { interval: 200 });
await post('Profiler.start');
for (const line of LINES) {
  /** @type {Array<[string, number]>} */ const keys = [];
  for (let n = 2; n <= line.length; n++) {
    const at = performance.now();
    await E.search(line.slice(0, n), ASKED);
    keys.push([line.slice(0, n), performance.now() - at]);
  }
  const by = keys.slice().sort((a, b) => a[1] - b[1]);
  const worst = by[by.length - 1];
  console.log(line.padEnd(34) + 'median ' + by[by.length >> 1][1].toFixed(0).padStart(4) + ' ms   worst ' + worst[1].toFixed(0).padStart(4) + ' ms at "' + worst[0] + '"');
}
const { profile } = /** @type {any} */ (await post('Profiler.stop'));
const node = new Map(profile.nodes.map((/** @type {any} */ n) => [n.id, n]));
/** @type {Map<string, number>} */ const own = new Map();
profile.samples.forEach((/** @type {number} */ id, /** @type {number} */ i) => {
  const f = node.get(id).callFrame;
  const k = f.functionName + ' ' + f.url.split('/').pop() + ':' + (f.lineNumber + 1);
  own.set(k, (own.get(k) || 0) + profile.timeDeltas[i] / 1000);
});
console.log('\nwhere the time goes, ms');
for (const [k, ms] of [...own].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(ms.toFixed(0).padStart(6) + '  ' + k);
process.exit(0);
