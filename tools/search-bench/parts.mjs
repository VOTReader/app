// @ts-nocheck: node's own modules
/* tools/search-bench/parts.mjs: a bench's rows asked by several processes at once (2026-12-31).

   No row depends on another, and asking them fills one thread. With `--jobs N` a bench starts N of itself and hands each a few
   rows at a time; it writes the report from all of them: the same rows, the same floors. */
import { fork } from 'node:child_process';

const argv = process.argv.slice(2), jobs = Number(argv[argv.indexOf('--jobs') + 1]) || 1, helps = argv.includes('--helps');

/**
 * @template R
 * @param {R[]} rows
 * @param {() => Promise<{ ask: (row: R) => Promise<any>, about?: any }>} ready  loads what asking takes
 * @returns {Promise<{ got: any[], about: any }>} what `ask` gave for each row, in their order
 */
export async function askAll(rows, ready) {
  const some = async (/** @type {any} */ { ask }, from, to) => { const got = []; for (let i = from; i < to; i++) got.push(await ask(rows[i])); return got; };
  if (helps) {
    const it = await ready();
    process.on('message', async ([from, to]) => process.send({ from, got: await some(it, from, to) }));
    process.send({ about: it.about });
    return new Promise(() => {});   // the report is the first one's
  }
  if (!argv.includes('--jobs') || jobs < 2) { const it = await ready(); return { got: await some(it, 0, rows.length), about: it.about }; }
  const got = [], few = Math.ceil(rows.length / jobs / 12);
  let about, next = 0;
  await Promise.all(Array.from({ length: jobs }, () => new Promise((done, fail) => {
    const p = fork(process.argv[1], [...argv, '--helps'], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    p.on('message', (m) => {
      if (m.got) m.got.forEach((x, i) => { got[m.from + i] = x; });
      else about ||= m.about;
      if (next < rows.length) p.send([next, next = Math.min(rows.length, next + few)]);
      else { done(); p.kill(); }
    });
    p.on('exit', (code) => fail(new Error(`a process of ${process.argv[1]} ended with ${code} before its rows were asked`)));
  })));
  return { got, about };
}

/** A floor as it is written down: with the open rows that miss, by id. @param {any} score @param {{ id: string }[]} misses */
export const floorOf = (score, misses) => JSON.stringify({ ...score, misses: misses.map((r) => r.id).join(' ') }, null, 1) + '\n';

/** A fallen floor's first question: which open rows miss now and did not then. @param {any} floor @param {{ id: string, q?: string, why?: string }[]} misses */
export function sayNew(floor, misses) {
  if (floor.misses === undefined) return;
  const then = new Set(floor.misses.split(' '));
  for (const r of misses) if (!then.has(r.id)) console.log(`  new: ${r.id} ${JSON.stringify(r.q)} -> ${r.why}`);
}
