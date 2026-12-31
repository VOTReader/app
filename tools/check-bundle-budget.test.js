/* check-bundle-budget — the shipped bytes held to what they are (audit 2026-12-07 B). The rules are pure functions
   (check, decisionStands, budgetsIn) tested directly; the command itself runs in a throwaway git repo that mirrors
   the gate, so the base it compares against is a real commit, exactly as pre-commit and CI run it. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { spawnSync, execFileSync } from './test-spawn.js'; // file stdio: no pipe another worker's child can hold
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { BUDGETS, FROZEN, check as checkRows, ceilingFor, decisionStands, mayGrow, budgetsIn, sizeOf } from './check-bundle-budget.js';

// It starts programs: seconds alone, past the 20 s default on a busy PC (12-31).
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
const GATE = resolve(HERE, 'check-bundle-budget.js');

/** @param {any[]} fails */
const rules = (fails) => fails.map((f) => `${f.rule} ${f.file}`);
const row = (over = {}) => ({ file: 'bundle-x.js', measured: 1000, max: 1030, ...over });
/** Corbin's decision line, naming the ceiling it approves. @param {number} max */
const corbin = (max) => ({ by: 'Corbin', date: '2026-12-07', words: 'let it grow for the new player', max });
/* The rules against the base, with the frozen audit list set to the rows themselves unless a case names one: the
   frozen rules have their own cases below. */
const check = (rows, sizes, base, name = 'origin/main', frozen = rows) => checkRows(rows, sizes, base, name, frozen);

describe('rule 1: a ceiling sits at most 3% over its measured size', () => {
  it('every row in the real file keeps it (or carries a decision)', () => {
    for (const r of BUDGETS) expect(mayGrow(r) || decisionStands(r, undefined) || r.max <= ceilingFor(r.measured), `${r.file} ${r.measured} -> ${r.max}`).toBeTruthy();
  });
  it("only Corbin's decision naming the ceiling lifts it: an empty, someone else's, or smaller one does not", () => {
    const wide = row({ max: 1070 });   // 7% over measured 1000
    for (const decision of [{}, { by: 'Corbin' }, { ...corbin(1070), by: 'hub' }, corbin(1069)]) {
      const r = { ...wide, decision };
      expect(rules(check([r], { 'bundle-x.js': 1000 }, [r])), JSON.stringify(decision)).toEqual(['headroom bundle-x.js']);
    }
    const ok = { ...wide, decision: corbin(1070) };
    expect(check([ok], { 'bundle-x.js': 1000 }, [ok])).toEqual([]);
  });
  it('a ceiling further over fails and names the ceiling to write', () => {
    const f = check([row({ max: 1031 })], { 'bundle-x.js': 1000 }, [row({ max: 1031 })]);
    expect(rules(f)).toEqual(['headroom bundle-x.js']);
    expect(f[0].fix).toContain('set its max to 1030');
  });
  it('missing or non-finite measured fails headroom, and decision.max: Infinity never stands', () => {
    for (const measured of [undefined, NaN, Infinity]) {
      const r = row({ measured, max: 1070 });
      expect(rules(check([r], { 'bundle-x.js': 1000 }, [r])), String(measured)).toEqual(['headroom bundle-x.js']);
    }
    for (const badMax of [Infinity, -Infinity, NaN]) {
      const r = row({ max: 1070, decision: corbin(badMax) });
      expect(decisionStands(r, undefined), String(badMax)).toBe(false);
      expect(rules(check([r], { 'bundle-x.js': 1000 }, [r])), String(badMax)).toEqual(['headroom bundle-x.js']);
    }
  });
});

describe('rule 2: a ceiling that rises against the base needs a new decision line from Corbin', () => {
  const base = [row()];
  it('a rise with no decision fails, naming both ceilings', () => {
    const f = check([row({ measured: 1100, max: 1133 })], { 'bundle-x.js': 1100 }, base, 'origin/main');
    expect(rules(f)).toEqual(['rise bundle-x.js']);
    expect(f[0].text).toBe('bundle-x.js: ceiling 1030 at origin/main -> 1133 here, with no new decision line from Corbin');
    expect(f[0].fix).toContain('ask Corbin for a decision line');
  });
  it("a rise with Corbin's dated words passes", () => {
    expect(check([row({ measured: 1100, max: 1133, decision: corbin(1133) })], { 'bundle-x.js': 1100 }, base)).toEqual([]);
  });
  it("anyone else's decision, an undated or wordless one, or the base row's own old one does not stand", () => {
    for (const d of [{ ...corbin(1030), by: 'hub' }, { ...corbin(1030), date: 'today' }, { ...corbin(1030), words: ' ' }]) {
      expect(decisionStands(/** @type {any} */ ({ ...row(), decision: d }), undefined), JSON.stringify(d)).toBe(false);
    }
    const old = [row({ decision: corbin(1030) })];
    expect(rules(check([row({ measured: 1100, max: 1133, decision: corbin(1030) })], { 'bundle-x.js': 1100 }, old))).toEqual(['rise bundle-x.js']);
  });
  it('the same or a lower ceiling, and a new row, need nothing', () => {
    expect(check([row()], { 'bundle-x.js': 1000 }, base)).toEqual([]);
    expect(check([row({ measured: 990, max: 1019 })], { 'bundle-x.js': 990 }, base)).toEqual([]);
    expect(check([row(), row({ file: 'bundle-y.js' })], { 'bundle-x.js': 1000, 'bundle-y.js': 1000 }, base)).toEqual([]);
  });
  it('a base that cannot be read fails closed', () => {
    const f = check([row()], { 'bundle-x.js': 1000 }, null, 'origin/main');
    expect(rules(f)).toEqual(['base tools/check-bundle-budget.js']);
    expect(f[0].fix).toContain('git fetch origin main');
  });
});

describe('a row is the file it weighs: renaming, removing or narrowing it moves no ceiling', () => {
  const base = [row()];
  it('the same file under another spelling is the same row, so a rise through a rename fails', () => {
    for (const file of ['dist/bundle-x.js', 'dist//bundle-x.js', 'src/../dist/bundle-x.js']) {
      const f = check([row({ file, measured: 1100, max: 1133 })], { [file]: 1100 }, base);
      expect(rules(f), file).toEqual([`rise ${file}`]);
      expect(f[0].text).toContain('ceiling 1030 at origin/main -> 1133 here');
    }
  });
  it('a row at the base that is gone here fails, by name, with the fix', () => {
    const f = check([], {}, base);
    expect(rules(f)).toEqual(['dropped bundle-x.js']);
    expect(f[0].text).toBe('bundle-x.js: its row (ceiling 1030) is at origin/main and gone here');
    expect(f[0].fix).toContain('put the row back');
    // renamed to another file: the old row is gone (and the new one is a new row)
    expect(rules(check([row({ file: 'bundle-y.js' })], { 'bundle-y.js': 1000 }, base))).toEqual(['dropped bundle-x.js']);
  });
  it('the cold-boot total removed, renamed, or with a part left out fails without a decision', () => {
    const parts = [row({ file: 'a.js' }), row({ file: 'b.js' })];
    const total = { file: 'cold-boot total', parts: ['a.js', 'b.js'], measured: 2000, max: 2060 };
    const sizes = { 'a.js': 1000, 'b.js': 1000 };
    const at = [...parts, total];
    expect(rules(check(parts, sizes, at))).toEqual(['dropped cold-boot total']);
    expect(rules(check([...parts, { ...total, file: 'boot total' }], sizes, at))).toEqual(['dropped cold-boot total']);
    const narrowed = check([...parts, { ...total, parts: ['a.js'], measured: 1000, max: 1030 }], sizes, at);
    expect(rules(narrowed)).toEqual(['parts cold-boot total']);
    expect(narrowed[0].text).toBe('cold-boot total: leaves out b.js, which it sums at origin/main, with no new decision line from Corbin');
    // the same parts spelled another way are not narrower
    expect(check([...parts, { ...total, parts: ['dist/b.js', 'a.js'] }], { ...sizes, 'dist/b.js': 1000 }, at)).toEqual([]);
    expect(check([...parts, { ...total, parts: ['a.js'], measured: 1000, max: 1030, decision: corbin(1030) }], sizes, at)).toEqual([]);
  });
  it('a row turned optional (its file may vanish unweighed) fails without a decision', () => {
    expect(rules(check([row({ optional: true })], {}, base))).toEqual(['optional bundle-x.js']);
    expect(check([row({ optional: true, decision: corbin(1030) })], {}, base)).toEqual([]);
    expect(check([row({ optional: true })], {}, [row({ optional: true })])).toEqual([]);
  });
  it('two rows for one file fail (only one ceiling can be the file\'s)', () => {
    const f = check([row(), row({ file: 'dist/bundle-x.js', max: 1020 })], { 'bundle-x.js': 1000, 'dist/bundle-x.js': 1000 }, base, 'origin/main', base);
    expect(rules(f)).toEqual(['duplicate dist/bundle-x.js']);
  });
});

/* No comparison base can raise a ceiling: the second push of a raise compares against the first, and
   BUDGET_BASE=HEAD compares a commit against itself. So each row also answers to the ceilings the audit froze on
   2026-12-07, and above one of those only Corbin's decision naming that ceiling stands. */
describe('a row Corbin lets grow (12-27: bundle-d and the cold-boot total)', () => {
  const grows = { by: 'Corbin', date: '2026-12-27', words: 'it can grow', grows: true };
  const base = [row({ decision: grows })];
  it('rises again and again on the one decision, past the base, the frozen ceiling and 3%', () => {
    const up = row({ measured: 5000, max: 5300, decision: grows });
    expect(checkRows([up], { 'bundle-x.js': 5000 }, base, 'origin/main', [row()])).toEqual([]);
  });
  it('still has a ceiling, and the message says how to raise it without asking', () => {
    const f = check([row({ decision: grows })], { 'bundle-x.js': 2000 }, base);
    expect(rules(f)).toEqual(['over bundle-x.js']);
    expect(f[0].fix).toContain('set its max to 2120 and measured to 2000');
    expect(f[0].fix).not.toContain('ask Corbin');
  });
  it('may only grow: a part left out or the row turned optional is another question', () => {
    const parts = [row({ file: 'a.js' }), row({ file: 'b.js' })], sizes = { 'a.js': 1000, 'b.js': 1000 };
    const total = { file: 'cold-boot total', parts: ['a.js', 'b.js'], measured: 2000, max: 2060, decision: grows };
    const less = { ...total, parts: ['a.js'], measured: 1000, max: 1030 };
    expect(rules(check([...parts, less], sizes, [...parts, total]))).toEqual(['parts cold-boot total']);
    expect(rules(check([row({ optional: true, decision: grows })], {}, base))).toEqual(['optional bundle-x.js']);
  });
  it("is his to give, and only those two rows have it", () => {
    for (const d of [{ ...grows, by: 'hub' }, { ...grows, date: 'today' }, { ...grows, words: '' }, { ...grows, grows: undefined }]) expect(mayGrow(row({ decision: d }))).toBe(false);
    expect(BUDGETS.filter(mayGrow).map((r) => r.file)).toEqual(['bundle-d.js', 'cold-boot total']);
  });
});

describe('the frozen 2026-12-07 ceilings hold whatever the base is', () => {
  const frozen = [row()];
  const raised = row({ measured: 1100, max: 1133 });
  it('a raise that is already in the base (a second push, BUDGET_BASE=HEAD) still fails', () => {
    const f = checkRows([raised], { 'bundle-x.js': 1100 }, [raised], 'HEAD', frozen);
    expect(rules(f)).toEqual(['frozen-rise bundle-x.js']);
    expect(f[0].text).toBe('bundle-x.js: ceiling 1030 frozen by the 2026-12-07 audit -> 1133 here, with no decision line from Corbin naming 1133');
  });
  it("only Corbin's decision naming that ceiling (or a higher one) stands; one naming less, or none, does not", () => {
    expect(checkRows([{ ...raised, decision: corbin(1133) }], { 'bundle-x.js': 1100 }, [raised], 'HEAD', frozen)).toEqual([]);
    for (const decision of [corbin(1132), { ...corbin(1133), max: undefined }, { ...corbin(1133), max: '1133' }]) {
      expect(rules(checkRows([{ ...raised, decision }], { 'bundle-x.js': 1100 }, [raised], 'HEAD', frozen)), JSON.stringify(decision)).toEqual(['frozen-rise bundle-x.js']);
      expect(decisionStands(/** @type {any} */ ({ ...raised, decision }), undefined)).toBe(false);
    }
  });
  it('a frozen row gone, narrowed or turned optional fails even when the base already lost it', () => {
    expect(rules(checkRows([], {}, [], 'HEAD', frozen))).toEqual(['frozen-dropped bundle-x.js']);
    const total = { file: 'cold-boot total', parts: ['a.js', 'b.js'], measured: 2000, max: 2060 };
    const narrowed = { ...total, parts: ['a.js'], measured: 1000, max: 1030 };
    const parts = [row({ file: 'a.js' }), row({ file: 'b.js' })];
    const sizes = { 'a.js': 1000, 'b.js': 1000 };
    expect(rules(checkRows([...parts, narrowed], sizes, [...parts, narrowed], 'HEAD', [...parts, total]))).toEqual(['frozen-parts cold-boot total']);
    const opt = row({ optional: true });
    expect(rules(checkRows([opt], {}, [opt], 'HEAD', frozen))).toEqual(['frozen-optional bundle-x.js']);
  });
  it("a row the audit never froze needs Corbin's decision naming its ceiling", () => {
    const y = row({ file: 'bundle-y.js' });
    const sizes = { 'bundle-x.js': 1000, 'bundle-y.js': 1000 };
    expect(rules(checkRows([row(), y], sizes, [row(), y], 'HEAD', frozen))).toEqual(['unfrozen bundle-y.js']);
    expect(checkRows([row(), { ...y, decision: corbin(1030) }], sizes, [row(), y], 'HEAD', frozen)).toEqual([]);
  });
  it('a ceiling at or under its frozen value needs nothing', () => {
    expect(checkRows([row()], { 'bundle-x.js': 1000 }, frozen, 'HEAD', frozen)).toEqual([]);
    expect(checkRows([row({ measured: 990, max: 1019 })], { 'bundle-x.js': 990 }, frozen, 'HEAD', frozen)).toEqual([]);
  });
  it('the frozen list is the one the audit set, unchangeable at run time, and the real rows sit at or under it or may grow', () => {
    expect(Object.isFrozen(FROZEN) && FROZEN.every((r) => Object.isFrozen(r))).toBe(true);
    // Pinned here on purpose: this list only ever changes by an edit a reviewer sees in two files.
    expect(FROZEN.map((r) => [r.file, r.max, r.parts ? r.parts.join('+') : '', r.optional ? 'optional' : ''])).toEqual([
      ['bundle-a.js', 160066, '', ''],
      ['bundle-b.js', 411600, '', ''],
      ['bundle-c.js', 22766, '', ''],
      ['bundle-d.js', 2190644, '', ''],
      ['app.min.css', 543277, '', ''],
      ['cold-boot total', 3335727, 'bundle-a.js+bundle-b.js+bundle-c.js+bundle-d.js+app.min.css', ''],
      ['bundle-w.js', 42632, '', ''],
      ['bundle-a-bible.js', 5145013, '', ''],
      ['bundle-a-matthew.js', 563102, '', ''],
      ['bundle-a-vot.js', 2350407, '', ''],
      ['src/data/bible-sync-brm-kjv.js', 186139, '', 'optional'],
      ['src/data/bible-sync-wop-nkjv.js', 188650, '', 'optional'],
      ['src/data/bible-sync-web-ebible.js', 190199, '', 'optional'],
      ['src/data/bible-sync-tsot-matthew.js', 7185, '', 'optional'],
      ['src/data/audio-sync.js', 724241, '', ''],
      ['src/data/audio-sync-sections.js', 114665, '', 'optional'],
      ['src/data/audio-lengths.js', 173267, '', ''],
      ['src/data/verse-cites.js', 125838, '', ''],
      ['src/data/answers.js', 2582804, '', ''],
      ['src/data/answers-meta.js', 378806, '', ''],
    ]);
    expect(checkRows(BUDGETS, Object.fromEntries(BUDGETS.filter((r) => !r.parts).map((r) => [r.file, r.measured])), BUDGETS, 'HEAD')).toEqual([]);
  });
});

describe('rule 3: a file more than 8% under its ceiling fails with the ceiling to write', () => {
  it('8% under passes; further under fails with "lower the ceiling to <n>"', () => {
    expect(check([row()], { 'bundle-x.js': 948 }, [row()])).toEqual([]);   // 1030 x 0.92 = 947.6
    const f = check([row()], { 'bundle-x.js': 947 }, [row()]);
    expect(rules(f)).toEqual(['slack bundle-x.js']);
    expect(f[0].fix).toContain(`lower the ceiling to ${ceilingFor(947)}`);
  });
});

describe('over, missing and the cold-boot total', () => {
  it('a file over its ceiling fails with the bytes over and the fix: cut it, or ask Corbin', () => {
    const f = check([row()], { 'bundle-x.js': 1031 }, [row()]);
    expect(rules(f)).toEqual(['over bundle-x.js']);
    expect(f[0].text).toContain('over by 1 bytes');
    expect(f[0].fix).toContain('cut it, or ask Corbin for a decision line');
    expect(f[0].fix).not.toMatch(/raise/i);
  });
  it('a missing file fails unless its row is optional', () => {
    expect(rules(check([row()], {}, [row()]))).toEqual(['missing bundle-x.js']);
    expect(check([row({ optional: true })], {}, [row({ optional: true })])).toEqual([]);
  });
  it('the total is the sum of its parts and fails on its own when the parts each fit', () => {
    const parts = [row({ file: 'a.js' }), row({ file: 'b.js' })];
    const total = { file: 'cold-boot total', parts: ['a.js', 'b.js'], measured: 2000, max: 2040 };
    const rows = [...parts, total];
    expect(sizeOf(total, { 'a.js': 1000, 'b.js': 1030 })).toBe(2030);
    expect(check(rows, { 'a.js': 1000, 'b.js': 1030 }, rows)).toEqual([]);
    expect(rules(check(rows, { 'a.js': 1030, 'b.js': 1030 }, rows))).toEqual(['over cold-boot total']);
  });
  it('the real file has the cold-boot row over a + b + c + d + app.min.css', () => {
    const t = BUDGETS.find((r) => r.file === 'cold-boot total');
    expect(t && t.parts).toEqual(['bundle-a.js', 'bundle-b.js', 'bundle-c.js', 'bundle-d.js', 'app.min.css']);
  });
});

describe('budgetsIn reads a copy of the file at another commit', () => {
  it('reads this file as the module declares it', () => {
    expect(budgetsIn(readFileSync(GATE, 'utf8'))).toEqual(JSON.parse(JSON.stringify(BUDGETS)));
  });
  // The base is often main's copy, still in the format of 5deddd414: rows between comment lines, no parts. Inline here,
  // because CI checks out one commit deep and has no 5deddd414 to `git show`.
  const OLD_FORMAT = [
    '#!/usr/bin/env node',
    'import { statSync } from \'node:fs\';',
    'const BUDGETS = [',
    '  // ── cold-boot blocking path (parsed before first paint, every launch) ──',
    '  // c43 (2026-09-03): matthew-nkjv.js LEFT this bundle for bundle-a-matthew',
    '  // (-53,976 B raw). Re-baselined DOWN so the collapse detector keeps its teeth.',
    '  { file: \'bundle-a.js\', measured: 155404, max: 178800 },   // react + react-dom + bible-audio-manifest',
    '  // 411,563.2 -> the hundred above.',
    '  { file: \'bundle-b.js\', measured: 357881, max: 411600 },   // stores/hooks/journal machinery/bridge',
    '  { file: \'bundle-d.js\', measured: 1936406, max: 2226900 },',
    '  { file: \'src/data/bible-sync-brm-kjv.js\', measured: 180717, max: 207900, optional: true },',
    '];',
    '',
    'function main() {}',
    '',
  ].join('\n');
  it('reads the old format (5deddd414) and nothing from text without the array', () => {
    const rows = budgetsIn(OLD_FORMAT);
    expect(rows && rows.map((r) => r.file)).toEqual(['bundle-a.js', 'bundle-b.js', 'bundle-d.js', 'src/data/bible-sync-brm-kjv.js']);
    expect(rows && rows.find((r) => r.file === 'bundle-d.js')).toMatchObject({ max: 2226900 });
    expect(rows && rows[3]).toMatchObject({ max: 207900, optional: true });
    expect(budgetsIn('const x = 1;')).toBe(null);
    expect(budgetsIn(OLD_FORMAT.replace('\n];', '\n'))).toBe(null);   // an array that never closes reads as nothing
  });
});

/* The command, in a throwaway git repo mirroring the gate: the base is a real commit (BUDGET_BASE=HEAD). */
const mirrors = [];
afterEach(() => { for (const m of mirrors.splice(0)) rmSync(m, { recursive: true, force: true }); });

function mirror() {
  const root = mkdtempSync(join(tmpdir(), 'vot-bundle-budget-'));
  mirrors.push(root);
  writeFileSync(join(root, 'package.json'), '{ "type": "module" }\n');
  mkdirSync(join(root, 'tools'), { recursive: true });
  copyFileSync(GATE, join(root, 'tools', 'check-bundle-budget.js'));
  copyFileSync(join(HERE, 'e2e-walk-lib.mjs'), join(root, 'tools', 'e2e-walk-lib.mjs'));
  const assets = join(root, 'app', 'src', 'main', 'assets');
  for (const r of BUDGETS) {
    if (r.parts) continue;
    const p = join(assets, r.file.includes('/') ? r.file : join('dist', r.file));
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, Buffer.alloc(r.measured));
  }
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });
  git('init', '-q');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'add', 'tools');
  git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'base');
  return { root, assets };
}

function runGate(root) {
  const env = { ...process.env, BUDGET_BASE: 'HEAD' };
  for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX)$/.test(k)) delete env[k];
  const r = spawnSync(process.execPath, [join(root, 'tools', 'check-bundle-budget.js')], { encoding: 'utf8', cwd: root, env });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

describe('the command', () => {
  it('passes the tree it was measured on and says what it held', () => {
    const r = runGate(mirror().root);
    expect(r.stderr + r.stdout).toContain('[bundle-budget] OK');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`all ${BUDGETS.length} of ${BUDGETS.length} declared`);
    expect(r.stdout).toContain('none raised against HEAD');
  });
  it('fails a ceiling raised in the working copy against the committed base, with the fix line', () => {
    const { root } = mirror();
    const p = join(root, 'tools', 'check-bundle-budget.js');
    const b = BUDGETS.find((r) => r.file === 'bundle-b.js');
    const src = readFileSync(p, 'utf8');
    writeFileSync(p, src.replace(`{ file: 'bundle-b.js', measured: ${b.measured}, max: ${b.max}`, `{ file: 'bundle-b.js', measured: ${b.measured}, max: ${b.max + 1}`));
    const r = runGate(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`[rise] bundle-b.js: ceiling ${b.max} at HEAD -> ${b.max + 1} here`);
    expect(r.stderr).toContain('ask Corbin for a decision line');
  });
  it('passes a raise of bundle-d, which Corbin lets grow', () => {
    const { root } = mirror();
    const p = join(root, 'tools', 'check-bundle-budget.js');
    const d = BUDGETS.find((r) => r.file === 'bundle-d.js');
    const src = readFileSync(p, 'utf8'), up = src.replace(`measured: ${d.measured}, max: ${d.max}`, `measured: ${d.measured}, max: ${d.max + 1}`);
    expect(up).not.toBe(src);
    writeFileSync(p, up);
    const r = runGate(root);
    expect(r.status, r.stderr + r.stdout).toBe(0);
  });
  it('fails a ceiling raised through a renamed row, and a removed cold-boot row, against the committed base', () => {
    const { root } = mirror();
    const p = join(root, 'tools', 'check-bundle-budget.js');
    const b = BUDGETS.find((r) => r.file === 'bundle-b.js');
    const src = readFileSync(p, 'utf8');
    writeFileSync(p, src.replace(`{ file: 'bundle-b.js', measured: ${b.measured}, max: ${b.max}`, `{ file: 'dist/bundle-b.js', measured: ${b.measured}, max: ${b.max + 1}`));
    let r = runGate(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`[rise] dist/bundle-b.js: ceiling ${b.max} at HEAD -> ${b.max + 1} here`);
    writeFileSync(p, src.replace(/\n *\{ file: 'cold-boot total'[^\n]*/, ''));
    r = runGate(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('[dropped] cold-boot total: its row');
  });
  it('fails a raise already committed (the second push) when compared against that commit (BUDGET_BASE=HEAD)', () => {
    const { root } = mirror();
    const p = join(root, 'tools', 'check-bundle-budget.js');
    const b = BUDGETS.find((r) => r.file === 'bundle-b.js');
    const src = readFileSync(p, 'utf8');
    // measured and max raised together, as a raise that keeps rule 1 would be (the file is still the old size: 7% under)
    const measured = Math.round(b.measured * 1.05), max = ceilingFor(measured);
    writeFileSync(p, src.replace(`{ file: 'bundle-b.js', measured: ${b.measured}, max: ${b.max}`, `{ file: 'bundle-b.js', measured: ${measured}, max: ${max}`));
    execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-am', 'push 1: raise'], { cwd: root, encoding: 'utf8' });
    const r = runGate(root);
    expect(r.status, r.stderr + r.stdout).toBe(1);
    expect(r.stderr).toContain(`[frozen-rise] bundle-b.js: ceiling ${b.max} frozen by the 2026-12-07 audit -> ${max} here`);
    expect(r.stderr).not.toContain('[headroom]');
  });
  it('fails a bundle that shrank more than 8% with the lower ceiling to write', () => {
    const { root, assets } = mirror();
    writeFileSync(join(assets, 'dist', 'bundle-c.js'), Buffer.alloc(1000));
    const r = runGate(root);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`lower the ceiling to ${ceilingFor(1000)}`);
  });
});
