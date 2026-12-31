#!/usr/bin/env node
/* check-bundle-budget — the shipped bytes, held to what they are.
 * ═══════════════════════════════════════════════════════════════════════
 * Every cost in this app has a gate; this one weighs dist/ and the raw src/data files the app fetches. bundle-a + b + c
 * + d + app.min.css are the cold-boot blocking path: a budget device parses all of it before first paint, every launch.
 *
 * The first version (2026-08-10) set each ceiling ~15% over the size it measured and called itself a collapse detector.
 * In practice it only ratcheted: 37 times a bundle grew into its ceiling and the ceiling went up by measured x 1.15 in
 * the same commit, while the measured values beside them went stale (audit 2026-12-07 B). Now:
 *   1. each `max` sits at most 3% over the size `measured` beside it, which was the real size on 2026-12-07;
 *   2. a `max` that rises against the base (origin/main; CI passes BUDGET_BASE) fails unless that row carries a NEW
 *      decision line in Corbin's words naming the ceiling it approves:
 *      `decision: { by: 'Corbin', date: 'YYYY-MM-DD', words: '<his words, quoted>', max: <that ceiling> }`.
 *      bundle-d and the cold-boot total carry a standing one (`grows: true`, 2026-12-27): whoever makes the change judges
 *      whether the bytes earn their place, and raises `max` and `measured` in the same commit;
 *   3. a file more than 8% under its `max` fails with the lower ceiling to write, so room never piles up unseen;
 *   4. the cold-boot total (a + b + c + d + app.min.css) has its own row under the same rules;
 *   5. a row is the file it weighs, however it is spelled ('bundle-d.js' = 'dist/bundle-d.js'), one row per file; a
 *      row at the base that is gone here, a total that leaves out a part it summed there, or a row turned optional
 *      fails unless the row carries a new decision line (a renamed file keeps its old row, optional, with one);
 *   6. the same holds against FROZEN, the ceilings the audit set on 2026-12-07, whatever the base: a second push of a
 *      raise (whose base is the first) or BUDGET_BASE=HEAD cannot carry a ceiling over its frozen value, drop or narrow a
 *      frozen row, or add a row the audit never froze, without Corbin's decision naming that ceiling.
 * There is no env var or flag that skips a rule; BUDGET_BASE only says where main's copy is (the hooks pin it).
 *
 * Run: node tools/check-bundle-budget.js   (exit 1 on any failure)
 */
import { statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fixLine } from './e2e-walk-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(HERE, '..', 'app', 'src', 'main', 'assets');
const DIST = join(ASSETS, 'dist');

/** A ceiling may sit this far over its measured size (rule 1). */
export const HEADROOM = 1.03;
/** A file this far under its ceiling fails until the ceiling comes down (rule 3). */
export const SLACK = 0.08;
/** The ceiling rule 1 gives a size. @param {number} size */
export const ceilingFor = (size) => Math.round(size * HEADROOM);

/* file -> max bytes. A path with a separator is relative to the assets root (a raw src/data file the app fetches
   directly); a bare name is a dist/ bundle. `parts` makes a row the sum of other rows' files. `optional`: a ceiling
   that may stand before its file lands. Measured 2026-12-07 on main 64dbab0da; bundle-b keeps main's 411,600
   (x 1.012), because x 1.03 would have raised it. */
export const BUDGETS = [
  // ── cold-boot blocking path (parsed before first paint, every launch) ──
  { file: 'bundle-a.js', measured: 155404, max: 160066 },   // react + react-dom + bible-audio-manifest
  { file: 'bundle-b.js', measured: 406771, max: 411600 },   // stores/hooks/journal machinery/bridge
  { file: 'bundle-c.js', measured: 20074, max: 20676 },   // renderer
  { file: 'bundle-d.js', measured: 2190625, max: 2340000, decision: { by: 'Corbin', date: '2026-12-27', words: "Both can grow to whatever they need, if it's a good coding move.", grows: true } },   // every screen/sheet/util (bundles e-h folded in by lz1)
  { file: 'app.min.css', measured: 498764, max: 513727 },   // render-blocking <link> in index.html
  { file: 'cold-boot total', parts: ['bundle-a.js', 'bundle-b.js', 'bundle-c.js', 'bundle-d.js', 'app.min.css'], measured: 3259775, max: 3440000, decision: { by: 'Corbin', date: '2026-12-27', words: "Both can grow to whatever they need, if it's a good coding move.", grows: true } },
  // ── fetched on first use ──
  { file: 'bundle-w.js', measured: 42461, max: 42632, decision: { by: 'Corbin', date: '2026-12-31', words: 'Yes, bundle-w can grow to 42,632.', max: 42632 } },   // the search worker: every translation's words (search/wordings.js)
  // ── lazy, but still fetched + parsed on the reader's device ──
  { file: 'bundle-a-bible.js', measured: 4995158, max: 5145013 },
  { file: 'bundle-a-matthew.js', measured: 546701, max: 563102 },
  { file: 'bundle-a-vot.js', measured: 2281949, max: 2350407 },
  // ── raw src/data files the app fetches directly (never bundled) ──
  // Bible read-along verse timings, one per audio edition, loaded only while a Bible recording plays.
  { file: 'src/data/bible-sync-brm-kjv.js', measured: 180717, max: 186139, optional: true },
  { file: 'src/data/bible-sync-wop-nkjv.js', measured: 183155, max: 188650, optional: true },
  { file: 'src/data/bible-sync-web-ebible.js', measured: 184659, max: 190199, optional: true },
  { file: 'src/data/bible-sync-tsot-matthew.js', measured: 6976, max: 7185, optional: true },
  // The letter read-along timings (AUDIO_SYNC / AUDIO_SYNC_ALT), lazy since c41, and the WTLB compilation timelines.
  { file: 'src/data/audio-sync.js', measured: 703147, max: 724241 },
  { file: 'src/data/audio-sync-sections.js', measured: 111325, max: 114665, optional: true },
  // Recording lengths (AUDIO_LENGTHS), Search's "Letters that cite", Answers and its sidecars: lazy, raw.
  { file: 'src/data/audio-lengths.js', measured: 168220, max: 173267 },
  { file: 'src/data/verse-cites.js', measured: 122173, max: 125838 },
  { file: 'src/data/answers.js', measured: 2507577, max: 2582804 },
  { file: 'src/data/answers-meta.js', measured: 367773, max: 378806 },
];

/* The ceilings the audit froze on 2026-12-07 (the rows above as first written). This list is never edited: a ceiling
   over its frozen value needs Corbin's decision naming it, and tools/check-bundle-budget.test.js pins every value, so
   a change here is an edit a reviewer sees in two files. */
export const FROZEN = Object.freeze([
  { file: 'bundle-a.js', max: 160066 },
  { file: 'bundle-b.js', max: 411600 },
  { file: 'bundle-c.js', max: 22766 },
  { file: 'bundle-d.js', max: 2190644 },
  { file: 'app.min.css', max: 543277 },
  { file: 'cold-boot total', parts: Object.freeze(['bundle-a.js', 'bundle-b.js', 'bundle-c.js', 'bundle-d.js', 'app.min.css']), max: 3335727 },
  { file: 'bundle-w.js', max: 42632 },
  { file: 'bundle-a-bible.js', max: 5145013 },
  { file: 'bundle-a-matthew.js', max: 563102 },
  { file: 'bundle-a-vot.js', max: 2350407 },
  { file: 'src/data/bible-sync-brm-kjv.js', max: 186139, optional: true },
  { file: 'src/data/bible-sync-wop-nkjv.js', max: 188650, optional: true },
  { file: 'src/data/bible-sync-web-ebible.js', max: 190199, optional: true },
  { file: 'src/data/bible-sync-tsot-matthew.js', max: 7185, optional: true },
  { file: 'src/data/audio-sync.js', max: 724241 },
  { file: 'src/data/audio-sync-sections.js', max: 114665, optional: true },
  { file: 'src/data/audio-lengths.js', max: 173267 },
  { file: 'src/data/verse-cites.js', max: 125838 },
  { file: 'src/data/answers.js', max: 2582804 },
  { file: 'src/data/answers-meta.js', max: 378806 },
].map((r) => Object.freeze(r)));

/** @typedef {{ file: string, measured?: number, max: number, parts?: readonly string[], optional?: boolean,
 *   decision?: { by: string, date: string, words: string, max?: number, grows?: boolean } }} Row */

/** The path a row's file is stat'ed at. @param {string} file */
export const pathOf = (file) => (file.includes('/') ? join(ASSETS, file) : join(DIST, file));
/** What a row weighs, as one spelling: 'bundle-d.js', 'dist/bundle-d.js' and 'dist//bundle-d.js' are one file, one row.
 * @param {string} file */
export const keyOf = (file) => relative(ASSETS, pathOf(file)).split(sep).join('/');

/** Corbin's, dated, in his words. @param {NonNullable<Row['decision']>} d */
const his = (d) => d.by === 'Corbin' && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date)) && typeof d.words === 'string' && d.words.trim().length >= 3;
/** He lets this row grow as it needs. Growing only: a part left out or a row gone still wants a decision of its own. @param {Row} row */
export const mayGrow = (row) => !!row.decision && row.decision.grows === true && his(row.decision) && Number.isFinite(row.max);

/**
 * A decision line that may stand for a rise: Corbin's, dated, in his words, naming a ceiling at or over the row's, and
 * not the one the base row already had.
 * @param {Row} row @param {Row | undefined} base
 */
export function decisionStands(row, base) {
  const d = row.decision;
  if (!d || !his(d)) return false;
  if (typeof d.max !== 'number' || !Number.isFinite(d.max) || !(row.max <= d.max)) return false;
  const b = base && base.decision;
  return !(b && b.date === d.date && b.words === d.words);
}

/** A row's size: its file's, or the sum of its parts (undefined when any is absent). @param {Row} r @param {Record<string, number | undefined>} sizes */
export function sizeOf(r, sizes) {
  if (!r.parts) return sizes[r.file];
  let sum = 0;
  for (const p of r.parts) { const s = sizes[p]; if (s == null) return undefined; sum += s; }
  return sum;
}

/**
 * Every failure, as { file, rule, text, fix }.
 * @param {Row[]} rows @param {Record<string, number | undefined>} sizes file -> bytes on disk (undefined: absent)
 * @param {Row[] | null} baseRows the rows at the base, or null when it could not be read
 * @param {string} [baseName]
 * @param {readonly Row[]} [frozen] the ceilings no base can move (FROZEN)
 */
export function check(rows, sizes, baseRows, baseName = 'origin/main', frozen = FROZEN) {
  const out = [];
  if (!baseRows) {
    out.push({ file: 'tools/check-bundle-budget.js', rule: 'base', text: `cannot read the ceilings at ${baseName}, so a rise cannot be checked`,
      fix: 'git fetch origin main (CI: the step fetches BUDGET_BASE), then run node tools/check-bundle-budget.js again' });
  }
  const baseBy = new Map((baseRows || []).map((r) => [keyOf(r.file), r]));
  const frozenBy = new Map(frozen.map((r) => [keyOf(r.file), r]));
  const here = new Set();
  for (const r of rows) {
    const key = keyOf(r.file);
    if (here.has(key)) {
      out.push({ file: r.file, rule: 'duplicate', text: `${r.file}: a second row for ${key}, which another row already weighs`,
        fix: `${r.file}: keep one row per file in tools/check-bundle-budget.js (the one with the lower ceiling)` });
    }
    here.add(key);
    const size = sizeOf(r, sizes);
    const base = baseBy.get(key);
    if (base && r.max > base.max && !mayGrow(r) && !decisionStands(r, base)) {
      out.push({ file: r.file, rule: 'rise', text: `${r.file}: ceiling ${base.max} at ${baseName} -> ${r.max} here, with no new decision line from Corbin`,
        fix: `${r.file}: put its ceiling back to ${base.max} and cut the growth, or ask Corbin for a decision line and add decision: { by: 'Corbin', date, words } (his words) to its row` });
    }
    if (base && base.parts) {
      const has = new Set((r.parts || []).map(keyOf));
      const left = base.parts.filter((p) => !has.has(keyOf(p)));
      if (left.length && !decisionStands(r, base)) {
        out.push({ file: r.file, rule: 'parts', text: `${r.file}: leaves out ${left.join(', ')}, which it sums at ${baseName}, with no new decision line from Corbin`,
          fix: `${r.file}: put ${left.join(', ')} back in its parts, or ask Corbin for a decision line and add it to the row` });
      }
    }
    if (base && !base.optional && r.optional && !decisionStands(r, base)) {
      out.push({ file: r.file, rule: 'optional', text: `${r.file}: optional here, required at ${baseName}, with no new decision line from Corbin`,
        fix: `${r.file}: drop optional: true from its row, or ask Corbin for a decision line and add it to the row` });
    }
    const cap = frozenBy.get(key);
    if (!cap) {
      if (!decisionStands(r, undefined)) out.push({ file: r.file, rule: 'unfrozen', text: `${r.file}: the 2026-12-07 audit froze no ceiling for it, and it has no decision line from Corbin naming ${r.max}`,
        fix: `${r.file}: ask Corbin for a decision line and add decision: { by: 'Corbin', date, words, max: ${r.max} } (his words) to its row` });
    } else {
      const ask = `ask Corbin for a decision line and add decision: { by: 'Corbin', date, words, max: ${r.max} } (his words) to its row`;
      if (r.max > cap.max && !mayGrow(r) && !decisionStands(r, undefined)) {
        out.push({ file: r.file, rule: 'frozen-rise', text: `${r.file}: ceiling ${cap.max} frozen by the 2026-12-07 audit -> ${r.max} here, with no decision line from Corbin naming ${r.max}`,
          fix: `${r.file}: put its ceiling back to ${cap.max} or under and cut the growth, or ${ask}` });
      }
      if (cap.parts) {
        const has = new Set((r.parts || []).map(keyOf));
        const left = cap.parts.filter((p) => !has.has(keyOf(p)));
        if (left.length && !decisionStands(r, undefined)) out.push({ file: r.file, rule: 'frozen-parts', text: `${r.file}: leaves out ${left.join(', ')}, which it summed when the 2026-12-07 audit froze it, with no decision line from Corbin`,
          fix: `${r.file}: put ${left.join(', ')} back in its parts, or ${ask}` });
      }
      if (!cap.optional && r.optional && !decisionStands(r, undefined)) {
        out.push({ file: r.file, rule: 'frozen-optional', text: `${r.file}: optional here, required when the 2026-12-07 audit froze it, with no decision line from Corbin`,
          fix: `${r.file}: drop optional: true from its row, or ${ask}` });
      }
    }
    if ((!Number.isFinite(r.measured) || !(r.max <= ceilingFor(r.measured))) && !mayGrow(r) && !decisionStands(r, undefined)) {
      const cap = Number.isFinite(r.measured) ? `${ceilingFor(r.measured)} (measured x 1.03)` : 'measured x 1.03 (and record measured)';
      out.push({ file: r.file, rule: 'headroom', text: `${r.file}: ceiling ${r.max} is more than 3% over its measured ${r.measured}`,
        fix: `${r.file}: set its max to ${cap}, or ask Corbin for a decision line` });
    }
    if (size == null) {
      if (!r.optional) out.push({ file: r.file, rule: 'missing', text: `${r.file} is missing`,
        fix: `run npm run build; if ${r.file} was renamed or dropped on purpose, change or remove its row in tools/check-bundle-budget.js` });
      continue;
    }
    if (size > r.max) {
      out.push({ file: r.file, rule: 'over', text: `${r.file} ${size} B > ceiling ${r.max} B, over by ${size - r.max} bytes (measured ${r.measured})`,
        fix: `${r.file} is ${size - r.max} bytes over its ${r.max}-byte ceiling: find what the change pulled in (npx esbuild --analyze on its entry) and ${mayGrow(r) ? `cut what does not earn its place; for the rest set its max to ${Math.round(size * 1.06)} and measured to ${size}` : 'cut it, or ask Corbin for a decision line'}` });
    } else if (size < r.max * (1 - SLACK)) {
      out.push({ file: r.file, rule: 'slack', text: `${r.file} ${size} B is more than 8% under its ceiling ${r.max} B`,
        fix: `${r.file}: lower the ceiling to ${ceilingFor(size)} and measured to ${size} in tools/check-bundle-budget.js` });
    }
  }
  for (const [key, base] of baseBy) {
    if (here.has(key)) continue;
    out.push({ file: base.file, rule: 'dropped', text: `${base.file}: its row (ceiling ${base.max}) is at ${baseName} and gone here`,
      fix: `${base.file}: put the row back in tools/check-bundle-budget.js; a file renamed or gone for good keeps its old row, with optional: true and a decision line from Corbin` });
  }
  for (const [key, cap] of frozenBy) {
    if (here.has(key)) continue;
    out.push({ file: cap.file, rule: 'frozen-dropped', text: `${cap.file}: the 2026-12-07 audit froze its ceiling (${cap.max}) and its row is gone here`,
      fix: `${cap.file}: put the row back in tools/check-bundle-budget.js; a file renamed or gone for good keeps its old row, with optional: true and a decision line from Corbin` });
  }
  return out;
}

/**
 * The BUDGETS array a copy of this file declares, or null. The base copy is this repository's own file at a commit;
 * its array is plain literals and is read as such.
 * @param {string} text
 * @returns {Row[] | null}
 */
export function budgetsIn(text) {
  const a = text.indexOf('const BUDGETS = [');
  if (a < 0) return null;
  const b = text.indexOf('\n];', a);
  if (b < 0) return null;
  try {
    const rows = new Function('return ' + text.slice(a + 'const BUDGETS = '.length, b + 2))();
    return Array.isArray(rows) && rows.every((r) => r && typeof r.file === 'string' && Number.isFinite(r.max)) ? rows : null;
  } catch (_e) { return null; }
}

function main() {
  const baseName = process.env.BUDGET_BASE || 'origin/main';
  let baseRows = null;
  try {
    baseRows = budgetsIn(execFileSync('git', ['show', baseName + ':tools/check-bundle-budget.js'],
      { cwd: join(HERE, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024 }));
  } catch (_e) { baseRows = null; }
  /** @type {Record<string, number | undefined>} */
  const sizes = {};
  for (const r of BUDGETS) for (const f of r.parts || [r.file]) {
    try { sizes[f] = statSync(pathOf(f)).size; } catch (_e) { sizes[f] = undefined; }
  }
  const fails = check(BUDGETS, sizes, baseRows, baseName);
  if (fails.length) {
    console.error('[bundle-budget] FAILED:');
    for (const f of fails) console.error(`  [${f.rule}] ${f.text}`);
    console.error(fixLine(fails[0].fix));
    process.exit(1);
  }
  const seen = BUDGETS.map((r) => ({ r, size: sizeOf(r, sizes) })).filter((x) => x.size != null);
  console.log(`[bundle-budget] OK — all ${seen.length} of ${BUDGETS.length} declared (${BUDGETS.length - seen.length} optional absent) within 3% over and 8% under their ceilings, none raised against ${baseName} or over the 2026-12-07 frozen ceilings without Corbin's decision.`);
  const t = seen.reduce((a, b) => (b.r.max - /** @type {number} */ (b.size) < a.r.max - /** @type {number} */ (a.size) ? b : a));
  console.log(`  tightest: ${t.r.file} ${t.size} / ${t.r.max}, ${t.r.max - /** @type {number} */ (t.size)} left`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
