#!/usr/bin/env node
/* check-s22-frame-time — the Scripture Web's frame-time budget, as a gate.
 * ═══════════════════════════════════════════════════════════════════════
 * WHY THIS GATE EXISTS
 * The Scripture Web is one WebGL2 shader over 63k threads, and the phone is
 * where it is read. Every landing of the structure law (2026-09-21/22) was
 * measured by hand on the S22 (Adreno 730): median / p90 rAF gap while
 * panning at fit, ~12x, the ceiling and the ceiling panned up; vsync-bound
 * is median 16.7 / p90 16.8 ms. Those numbers lived in a lane's out/ folder
 * and nothing failed when they slipped. Now measure-s22-frame-time.mjs
 * writes them to tools/perf/s22-frame-time.json with a hash of the Scripture
 * Web SOURCE it measured, and this check
 *   (a) WARNS when the Scripture Web source has changed since the measurement:
 *       the landing that touched the web owes a new measurement; and
 *   (b) FAILS when any scene is over budget (BUDGET below), a scene is
 *       missing, or there is no measurement at all.
 *
 * CI has no phone, so the measurement is made here before the commit
 * (see the recipe in measure-s22-frame-time.mjs). A stale hash is not a
 * performance failure - it is an unmeasured change. It used to fail CI too,
 * and once the deploy waited for a green CI (deploy-web.yml, 2026-09-24) that
 * froze every deploy until someone plugged the S22 in (it was off adb the day
 * a one-sentence guide edit went stale). Corbin's rule, the same day: the S22
 * must never block. So STALE is a warning: in CI a ::warning annotation and a
 * note in the job summary (staleNotice below), and the lane that touched the
 * web re-measures when the phone is back. Docs, tests, CSS and the rest of the
 * app do not move the hash.
 *
 * OVERDUE (audit 2026-12-07 E5): a warning nobody acts on stands forever (the
 * 10-30 measurement had 35 commits to the web after it). A STALE measurement
 * older than OVERDUE_DAYS is OVERDUE: an ::error annotation and a summary that
 * leads with it. Still exit 0: this runs in CI's gates job, which the deploy
 * waits on, and failing it would block every push until the phone is plugged
 * in, which the 09-24 ruling forbids.
 *
 * RE-BASELINING the budget is a deliberate act: edit BUDGET below in the
 * same commit as the reason. No env var and no flag silences the budget.
 *
 * Run: node tools/check-s22-frame-time.js   (exit 1 over budget or no measurement;
 *                                             a stale hash warns and exits 0)
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync, appendFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Where the measurement lives, relative to the repo root. */
export const JSON_PATH = 'tools/perf/s22-frame-time.json';
/** The four scenes measure-s22-frame-time.mjs records, in order. */
export const SCENES = ['fit', 'mid', 'ceiling', 'ceilingUp'];
/**
 * ms per frame. vsync on the S22 is 16.7; the median must sit on it and the
 * p90 may lose one frame in ten to the phone's own work (a p90 of 33 is a
 * dropped frame every other frame: the ceiling-up scene at landing 6 was
 * 33.4 and was fixed). Measured 2026-09-22 at landing 9: every scene
 * median 16.7 / p90 16.8.
 */
export const BUDGET = { median: 17.0, p90: 20.0 };
/** A stale measurement older than this many days is OVERDUE. */
export const OVERDUE_DAYS = 30;

/** The Scripture Web source the measurement speaks for (tests excluded). */
const SOURCE_DIRS = ['app/src/main/assets/src/utils/scripture-web', 'app/src/main/assets/src/ui/scripture-web'];
// the data asset (scripture-web-data.js) is NOT in the hash: a corpus lane
// regenerating the links must not wait on this phone; thread count is
// recorded in the JSON for the reader instead
const SOURCE_FILES = ['app/src/main/assets/src/ui/screens/ScriptureWebScreen.jsx'];
const isSource = (f) => /\.(js|jsx)$/.test(f) && !/\.test\.(js|jsx)$/.test(f);

/** sha256 over the sorted Scripture Web source files (path + bytes). */
export function sourceHash(root) {
  const files = [];
  for (const d of SOURCE_DIRS) {
    const abs = join(root, d);
    if (!existsSync(abs)) continue;
    for (const f of readdirSync(abs)) if (isSource(f)) files.push(join(d, f).replace(/\\/g, '/'));
  }
  for (const f of SOURCE_FILES) if (existsSync(join(root, f))) files.push(f);
  files.sort();
  const h = createHash('sha256');
  for (const f of files) { h.update(f); h.update('\0'); h.update(readFileSync(join(root, f))); h.update('\0'); }
  return h.digest('hex').slice(0, 16);
}

/**
 * @param {string} root
 * @param {number} [nowMs] the time to judge the measurement's age at
 * @returns {{ok:boolean, stale:boolean, overdue:boolean, lines:string[]}}  ok = no failure; stale = warn; overdue = loud
 */
export function check(root, nowMs = Date.now()) {
  const lines = [];
  const path = join(root, JSON_PATH);
  if (!existsSync(path)) return { ok: false, stale: false, overdue: false, lines: [`${JSON_PATH} missing - run npm run measure:s22 on the phone`] };
  const m = JSON.parse(readFileSync(path, 'utf8'));
  let ok = true;
  const now = sourceHash(root);
  const stale = m.sourceHash !== now;
  const at = Date.parse(m.measured);
  const days = Number.isFinite(at) ? Math.floor((nowMs - at) / 86_400_000) : null;
  const overdue = stale && (days == null || days > OVERDUE_DAYS);
  if (overdue) {
    lines.push(`OVERDUE: measured ${days == null ? 'at an unreadable date' : days + ' days ago'} (${m.measured}, ${m.sha}) and the Scripture Web source has changed since (${m.sourceHash} -> ${now}); nobody knows its frame time on the phone - with the S22 on adb, run npm run measure:s22 and commit ${JSON_PATH}`);
  }
  if (stale) {
    lines.push(`STALE (a warning, not a failure): the Scripture Web source is ${now}, the measurement (${m.measured}, ${m.sha}) speaks for ${m.sourceHash} - with the S22 on adb, run npm run measure:s22 and commit ${JSON_PATH}`);
  }
  for (const k of SCENES) {
    const s = m.scenes && m.scenes[k];
    if (!s) { ok = false; lines.push(`scene ${k} missing from ${JSON_PATH}`); continue; }
    const over = [];
    if (!(s.median <= BUDGET.median)) over.push(`median ${s.median} > ${BUDGET.median}`);
    if (!(s.p90 <= BUDGET.p90)) over.push(`p90 ${s.p90} > ${BUDGET.p90}`);
    if (over.length) { ok = false; lines.push(`OVER BUDGET ${k}: ${over.join(', ')} ms`); }
    else lines.push(`ok ${k.padEnd(9)} median ${s.median} p90 ${s.p90} ms (${s.frames} frames)`);
  }
  lines.push(`${m.device && m.device.renderer} - measured ${m.measured} at ${m.sha}, source ${m.sourceHash}`);
  return { ok, stale, overdue, lines };
}

/**
 * What CI shows for a stale measurement: a one-line GitHub Actions ::warning
 * annotation (on the measurement file) and a markdown note for the job
 * summary. Null when the measurement is fresh.
 * @param {{stale:boolean, overdue?:boolean, lines:string[]}} result
 * @returns {{annotation:string, summary:string} | null}
 */
export function staleNotice(result) {
  if (!result || !result.stale) return null;
  if (result.overdue) {
    const why = (result.lines.find((l) => l.startsWith('OVERDUE')) || 'OVERDUE').replace(/[\r\n]+/g, ' ');
    return {
      annotation: `::error file=${JSON_PATH},title=S22 frame-time measurement is OVERDUE::${why.replace(/%/g, '%25')}`,
      summary: [
        '## S22 frame-time: OVERDUE - the Scripture Web is running unmeasured on the phone',
        '',
        why,
        '',
        'Not a failure only because the S22 must never block a deploy (Corbin, 2026-09-24). Until someone measures,',
        'no number here says the web still draws at 60 fps on the S22. Plug it in and run `npm run measure:s22`,',
        'then commit `' + JSON_PATH + '`.',
        '',
      ].join('\n'),
    };
  }
  const why = (result.lines.find((l) => l.startsWith('STALE')) || 'STALE').replace(/[\r\n]+/g, ' ');
  // A workflow command ends at the newline; '%' ':' ',' in the message are fine after the '::'.
  const annotation = `::warning file=${JSON_PATH},title=S22 frame-time measurement is stale::${why.replace(/%/g, '%25')}`;
  const summary = [
    '### S22 frame-time: STALE measurement (a warning)',
    '',
    why,
    '',
    'This does not fail CI or hold the deploy (the S22 must never block). The lane that changed the',
    'Scripture Web re-measures when the phone is on adb: `npm run measure:s22`, then commit `' + JSON_PATH + '`.',
    '',
  ].join('\n');
  return { annotation, summary };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const result = check(root);
  for (const l of result.lines) console.log('[s22-frame-time] ' + l);
  const notice = staleNotice(result);
  if (notice && process.env.GITHUB_ACTIONS === 'true') {
    console.log(notice.annotation);
    if (process.env.GITHUB_STEP_SUMMARY) {
      try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, notice.summary); } catch (_e) { /* the annotation still shows */ }
    }
  }
  if (!result.ok) { console.error('[s22-frame-time] FAIL'); process.exit(1); }
  console.log(!notice ? '[s22-frame-time] ok'
    : result.overdue ? '[s22-frame-time] ok, with an ERROR notice: the measurement is OVERDUE (not blocking by the 09-24 ruling)'
      : '[s22-frame-time] ok, with a WARNING: the measurement is STALE (not blocking)');
}
