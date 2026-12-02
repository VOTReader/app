/* The ladder bench's report (search200 W1, 2026-12-02): pure functions over the rows tools/search-bench.mjs writes
   for `--set ladder` (one per case: id, held, split, tier d01..d10, style, level verse/sentence/unit, pass, strict,
   top5, found, landing on/off/null, q only on open rows). Kept apart from the runner so they are tested without the
   engine (report.test.js). Sealed rows (held) enter as counts only: no id, query or per-level split of them is ever
   printed or kept in the floor. */

export const LEVELS = ['d01', 'd02', 'd03', 'd04', 'd05', 'd06', 'd07', 'd08', 'd09', 'd10'];
export const KINDS = ['verse', 'sentence', 'unit'];

/** pass / strict / top5 / found over some rows */
export function sum(rows) {
  return {
    n: rows.length,
    pass: rows.filter((o) => o.pass).length,
    strict: rows.filter((o) => o.strict).length,
    // a pass is first on screen: a reference card that leads has no engine rank, yet it is in the top 5 and found
    top5: rows.filter((o) => o.top5 || o.pass).length,
    found: rows.filter((o) => o.found || o.pass).length,
  };
}

const groupBy = (rows, key, order) => {
  const keys = order || [...new Set(rows.map((o) => o[key]))].filter((k) => k != null).sort();
  return Object.fromEntries(keys.map((k) => [k, sum(rows.filter((o) => o[key] === k))]));
};

/** Sentence targets whose first hit is in the target's class: landed on the sentence, or the right unit opened off it. */
export function landed(rows) {
  const s = rows.filter((o) => o.level === 'sentence');
  return { n: s.length, on: s.filter((o) => o.landing === 'on').length, off: s.filter((o) => o.landing === 'off').length };
}

/** The whole report as data: overall, open (and its train / dev splits), held as counts, the open rows by level,
    by form (style), by target kind, and the landing count. */
export function ladderReport(rows) {
  const open = rows.filter((o) => !o.held);
  const held = rows.filter((o) => o.held);
  return {
    overall: sum(rows),
    open: sum(open),
    held: sum(held),
    split: groupBy(open, 'split', ['train', 'dev'].filter((s) => open.some((o) => o.split === s))),
    level: groupBy(open, 'tier', LEVELS.filter((l) => open.some((o) => o.tier === l))),
    form: groupBy(open, 'style'),
    kind: groupBy(open, 'level', KINDS.filter((k) => open.some((o) => o.level === k))),
    landed: landed(open),
  };
}

/** The floor kept in ladder/baseline.json: open totals, held pass (a count), each split's and each level's open pass. */
export function ladderScore(rep) {
  return {
    open: rep.open.pass, strict: rep.open.strict, top5: rep.open.top5, found: rep.open.found, n: rep.open.n,
    held: rep.held.pass, heldN: rep.held.n,
    split: Object.fromEntries(Object.entries(rep.split).map(([k, s]) => [k, s.pass])),
    level: Object.fromEntries(Object.entries(rep.level).map(([k, s]) => [k, s.pass])),
    landed: rep.landed.on,
  };
}

/** Why a run falls below its floor: open pass, held pass, or any level's open pass lower than recorded. Empty: held. */
export function floorDrops(score, floor) {
  const drops = [];
  if (floor.open != null && score.open < floor.open) drops.push(`open ${score.open} < floor ${floor.open}`);
  if (floor.held != null && score.held < floor.held) drops.push(`held ${score.held} < floor ${floor.held}`);
  for (const [k, n] of Object.entries(floor.level || {})) if ((score.level[k] || 0) < n) drops.push(`level ${k} ${score.level[k] || 0} < ${n}`);
  return drops;
}

const pctOf = (a, n) => (n ? Math.round((100 * a) / n) : 0);
const fmt = (s) => `${s.pass}/${s.n} (strict ${s.strict}, top5 ${s.top5}, found ${s.found})`;

/** The printed report, as lines. `failures` (open rows only) are listed by id, form and query when given. */
export function formatReport(rep, { failures = [] } = {}) {
  const L = [];
  L.push(`ladder ${rep.overall.pass}/${rep.overall.n} pass overall`);
  L.push(`  open ${fmt(rep.open)}${Object.keys(rep.split).length ? '  ·  ' + Object.entries(rep.split).map(([k, s]) => `${k} ${s.pass}/${s.n}`).join('  ') : ''}`);
  L.push(`  held ${rep.held.pass}/${rep.held.n} (sealed: counts only)`);
  L.push(`  landed (open sentence targets, first hit right unit): ${rep.landed.on} on the sentence, ${rep.landed.off} off it, of ${rep.landed.n}`);
  const head = (t) => L.push(t.padEnd(22) + 'pass'.padStart(9) + '%'.padStart(5) + 'strict'.padStart(8) + 'top5'.padStart(6) + 'found'.padStart(7));
  const row = (k, s) => L.push('  ' + String(k).padEnd(20) + `${s.pass}/${s.n}`.padStart(9) + String(pctOf(s.pass, s.n)).padStart(5) + String(s.strict).padStart(8) + String(s.top5).padStart(6) + String(s.found).padStart(7));
  head('by level (open)');
  for (const [k, s] of Object.entries(rep.level)) row(k, s);
  head('by target (open)');
  for (const [k, s] of Object.entries(rep.kind)) row(k, s);
  head('by form (open)');
  for (const [k, s] of Object.entries(rep.form)) row(k, s);
  if (failures.length) {
    L.push('failures (open cases only):');
    for (const o of failures) L.push(`  ${o.id} [${o.tier}/${o.style}/${o.level}] ${JSON.stringify(o.q)} -> ${o.why}${o.rank ? ' (target at #' + o.rank + ')' : ' (not found)'}`);
  }
  return L;
}

/** A row as the --json file keeps it: a sealed row loses its query (the runner never keeps one; this is the guard). */
export function publicRow(o) {
  if (!o.held) return o;
  const rest = { ...o };
  delete rest.q;
  return rest;
}
