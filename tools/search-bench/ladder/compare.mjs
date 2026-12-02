/* Paired comparison of two ladder runs (search200 W1, 2026-12-02).

     node tools/search-bench/ladder/compare.mjs A.json B.json [--json out]

   A.json and B.json are `node tools/search-bench.mjs --set ladder --json <file>` outputs (A: before, B: after).
   On the open rows both runs scored: per level and overall, wins (B passes where A failed), losses (A passed, B fails),
   ties, and McNemar's exact two-sided p on the wins and losses (binomial, p = 0.5). Sealed rows enter only as pass
   counts per run: never an id, a query or a per-level split. Tune on train, decide on dev (`--split dev`), score
   sealed once per idea family (tools/search-bench/ladder/README.md). */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LEVELS } from './report.mjs';

/** McNemar's exact test: two-sided binomial p of the smaller discordant count among wins + losses, capped at 1. */
export function mcnemarExact(wins, losses) {
  const n = wins + losses;
  if (!n) return 1;
  const k = Math.min(wins, losses);
  // sum_{i<=k} C(n,i) / 2^n, in logs so a big n does not overflow
  let logC = 0; let tail = 0;
  for (let i = 0; i <= k; i++) {
    if (i > 0) logC += Math.log(n - i + 1) - Math.log(i);
    tail += Math.exp(logC - n * Math.LN2);
  }
  return Math.min(1, 2 * tail);
}

/** Wins, losses and ties over paired rows ([a, b] with .pass). */
function tally(pairs) {
  let wins = 0; let losses = 0; let ties = 0;
  for (const [a, b] of pairs) { if (!a.pass && b.pass) wins++; else if (a.pass && !b.pass) losses++; else ties++; }
  return { n: pairs.length, wins, losses, ties, p: mcnemarExact(wins, losses) };
}

/** The comparison as data. `split` keeps only open rows of that split (train / dev). */
export function compareRuns(A, B, { split = null } = {}) {
  const byId = new Map(A.filter((o) => !o.held).map((o) => [o.id, o]));
  const keep = (o) => !o.held && (!split || o.split === split);
  const pairs = B.filter(keep).filter((o) => byId.has(o.id) && keep(byId.get(o.id))).map((b) => [byId.get(b.id), b]);
  const paired = new Set(pairs.map(([, b]) => b.id));
  const unpaired = A.filter(keep).filter((o) => !paired.has(o.id)).length + B.filter(keep).filter((o) => !paired.has(o.id)).length;
  const levels = LEVELS.filter((l) => pairs.some(([a]) => a.tier === l));
  const sealed = (R) => { const h = R.filter((o) => o.held); return { n: h.length, pass: h.filter((o) => o.pass).length }; };
  return {
    overall: tally(pairs),
    level: Object.fromEntries(levels.map((l) => [l, tally(pairs.filter(([a]) => a.tier === l))])),
    unpaired,
    sealed: { a: sealed(A), b: sealed(B) },
  };
}

const p3 = (p) => (p < 0.001 ? '<0.001' : p.toFixed(3));

/** The printed comparison, as lines. */
export function formatCompare(cmp, { split = null } = {}) {
  const L = [];
  const row = (k, t) => L.push('  ' + k.padEnd(9) + String(t.n).padStart(5) + String(t.wins).padStart(6) + String(t.losses).padStart(8) + String(t.ties).padStart(6) + String(t.wins - t.losses > 0 ? '+' + (t.wins - t.losses) : t.wins - t.losses).padStart(6) + p3(t.p).padStart(9));
  L.push(`ladder compare (open rows${split ? ', split ' + split : ''}; B against A)`);
  L.push('  ' + 'level'.padEnd(9) + 'n'.padStart(5) + 'wins'.padStart(6) + 'losses'.padStart(8) + 'ties'.padStart(6) + 'net'.padStart(6) + 'p'.padStart(9));
  for (const [k, t] of Object.entries(cmp.level)) row(k, t);
  row('all', cmp.overall);
  if (cmp.unpaired) L.push(`  ${cmp.unpaired} open rows are in only one run (not compared)`);
  L.push(`  sealed: A ${cmp.sealed.a.pass}/${cmp.sealed.a.n}, B ${cmp.sealed.b.pass}/${cmp.sealed.b.n} (counts only)`);
  return L;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const argv = process.argv.slice(2);
  const val = (f) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
  const files = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')));
  if (files.length !== 2) { console.error('usage: node tools/search-bench/ladder/compare.mjs A.json B.json [--split train|dev] [--json out]'); process.exit(2); }
  const [A, B] = files.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const split = val('--split');
  const cmp = compareRuns(A, B, { split });
  console.log(formatCompare(cmp, { split }).join('\n'));
  if (val('--json')) fs.writeFileSync(val('--json'), JSON.stringify(cmp, null, 1) + '\n');
}
