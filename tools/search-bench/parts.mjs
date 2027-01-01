// @ts-nocheck: node's own modules
/* tools/search-bench/parts.mjs: a bench's rows asked by several processes at once (2026-12-31).

   No row depends on another, and asking them fills one thread. With `--jobs N` a bench starts N of itself and hands each a few
   rows at a time; it writes the report from all of them: the same rows, the same floors. */
import { fork } from 'node:child_process';
import fs from 'node:fs';

const argv = process.argv.slice(2), quick = argv.includes('--quick'), jobs = Number(argv[argv.indexOf('--jobs') + 1]) || 1, helps = argv.includes('--helps');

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

/* THE SHORT RUN (--quick; a publish makes it, tools/check.mjs). Of 5,200 rows a change of the ranking moves a few, and mostly the same ones. A
   floor names them (`quick`: the rows that fell in any of 50 trials, and one in nine of the others); they alone are asked, and each has to find
   its text, as it did when the floor was recorded. --record keeps the list: a row that falls for good goes, an open one come right joins. */
/** Which rows this run asks. @param {string} file  the floor @returns {(id: string) => boolean} */
export function asksOf(file) {
  const ids = new Set(quick ? JSON.parse(fs.readFileSync(file, 'utf8')).quick.split(' ') : []);
  return (id) => !quick || ids.has(id);
}
/** The short run's end. @param {{ id: string, ok: boolean, held?: boolean, q?: string, why?: string }[]} rows */
export function endQuick(rows) {
  if (!quick) return;
  const fell = rows.filter((r) => !r.ok), open = fell.filter((r) => !r.held);
  for (const r of open) console.log(`  new: ${r.id} ${JSON.stringify(r.q)} -> ${r.why}`);
  console.log(fell.length ? `FAILED: ${fell.length} of ${rows.length} rows find their text no more (${fell.length - open.length} of them held)` : `${rows.length} rows find their text`);
  process.exit(fell.length ? 1 : 0);
}

/** A floor as it is written down: with the open rows that miss, by id, and the short run's. @param {any} score @param {{ id: string }[]} misses
 *  @param {string} [file]  the floor as it was @param {{ id: string, ok: boolean }[]} [rows] */
export function floorOf(score, misses, file = '', rows = []) {
  const was = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, kept = new Set(`${was.quick || ''} ${was.misses || ''}`.split(' '));
  return JSON.stringify({ ...score, misses: misses.map((r) => r.id).join(' '), ...(file && { quick: rows.filter((r) => r.ok && kept.has(r.id)).map((r) => r.id).join(' ') }) }, null, 1) + '\n';
}

/** A fallen floor's first question: which open rows miss now and did not then. @param {any} floor @param {{ id: string, q?: string, why?: string }[]} misses */
export function sayNew(floor, misses) {
  if (floor.misses === undefined) return;
  const then = new Set(floor.misses.split(' '));
  for (const r of misses) if (!then.has(r.id)) console.log(`  new: ${r.id} ${JSON.stringify(r.q)} -> ${r.why}`);
}
