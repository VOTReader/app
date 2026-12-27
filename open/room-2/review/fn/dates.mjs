/* every way a day or a date is written, BASE's functions against the lane's newest: 9 time zones, stamps of every kind (also none, text, too big), whole days */
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
const S = '/tmp/claude-0/s/624242455109/scratchpad/';
const esbuild = createRequire(S + 'wt-lane/package.json')('esbuild');
globalThis.window = globalThis; globalThis.document = { addEventListener() {}, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), documentElement: { style: {} }, body: null }; globalThis.addEventListener ||= () => {}; globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
const M = [];
for (const [c, dir] of [['base', 'wt-base'], ['now', 'review/wt-now']]) {
  const src = S + dir + '/app/src/main/assets/src', now = c === 'now';
  const entry = `import { JournalHelpers } from './data/journal-helpers.js'; import { todayKey, dateOf } from './data/plan-engine.js'; import { _jrnDateStr } from './stores/journal-stats-store.js';
import * as D from './utils/dates.js'; ${now ? "import { MONTHS, dateWords, dayKey } from './utils/day-words.js';" : "const MONTHS = null; import { _localStamp } from './utils/backup-flow.js'; import { _absoluteDate } from './utils/notes-export.js';"}
import { composeNotesExport, notesExportFilename } from './utils/notes-export.js'; import { mergeBackup } from './utils/backup-merge.js'; import * as P from './utils/plan-now.js'; import * as LD from './search/letter-dates.js'; import * as AB from './utils/answers-browse.js';
export const F = { short: JournalHelpers.shortDate, time: JournalHelpers.shortTime, long: JournalHelpers.longDate, text: (t) => JournalHelpers.entryAsText({ title: 'A', created: t, blocks: [] }), textU: (t) => JournalHelpers.entryAsText({ title: '', updated: t, blocks: [{ type: 'text', text: 'x' }] }),
 today: (t) => todayKey(new Date(t)), dateOf: (t) => dateOf(Math.floor(t / 864e5)), jrn: _jrnDateStr, stamp: (t) => ${now ? 'dayKey' : '_localStamp'}(new Date(t)), abs: ${now ? 'dateWords' : '_absoluteDate'},
 file: (t) => notesExportFilename('My: notes/for? you', t), file2: (t) => notesExportFilename('Devotional', t), doc: (t) => composeNotesExport({ title: 'N', notes: [{ body: 'b', updated: t }, { body: 'c', created: t }], resolveLabel: () => 'L', now: t }),
 plan: (t) => [P.longDate(todayKey(new Date(t)), new Date(1798380000000)), P.nearDate(todayKey(new Date(t)), new Date(1798380000000))],
 dates: (t) => Object.keys(D).filter((k) => k !== 'MONTHS' && typeof D[k] === 'function').sort().map((k) => { try { return k + '=' + JSON.stringify(D[k](t)); } catch (e) { return k + ' E ' + e.message; } }),
 dates2: (t) => { const x = new Date(t); const s = (x.getMonth() + 1) + '/' + x.getDate() + '/' + x.getFullYear(); return Object.keys(D).filter((k) => k !== 'MONTHS' && typeof D[k] === 'function').sort().map((k) => { try { return k + '=' + JSON.stringify(D[k](s)); } catch (e) { return k + ' E ' + e.message; } }); },
 merge: (t) => { const e = (id, c) => ({ id, title: id, created: c, updated: c, blocks: [], tags: [], notebookIds: [] }); const j = (l) => ({ list: l, version: 1 }); try { return mergeBackup({ 'vot-journal': j([e('a', t), e('b', t - 864e5)]), 'vot-journal-stats': { totalEntries: 2, currentStreak: 1, longestStreak: 1, lastEntryDate: '2026-01-01' } }, { 'vot-journal': j([e('c', t - 2 * 864e5), e('d', t - 9 * 864e5)]), 'vot-journal-stats': { totalEntries: 2, currentStreak: 2, longestStreak: 2, lastEntryDate: '2025-01-01' } }); } catch (x) { return 'E ' + x.message; } } };`;
  const r = await esbuild.build({ stdin: { contents: entry, resolveDir: src, loader: 'js' }, bundle: true, format: 'esm', write: false, platform: 'neutral', logLevel: 'error', loader: { '.js': 'jsx' }, jsxFactory: 'x', define: { 'React.useState': 'undefined' } });
  mkdirSync(S + 'review/fn/out', { recursive: true }); const f = S + 'review/fn/out/' + c + '-dates.mjs'; writeFileSync(f, r.outputFiles[0].text.replace(/^var React\b.*$/m, '')); M.push((await import(f)).F);
}
const [B, L] = M; let q = 7; const rnd = () => (q = (q * 48271) % 2147483647) / 2147483647; let n = 0, bad = 0; const per = {};
const odd = [0, null, undefined, '', NaN, -1, 1, 'x', '2026-05-14', '2026-05-14T23:30:00', '1798380000000', 8.64e15, 8.7e15, -8.64e15, Infinity, {}, [], true, -62135596800000, 253402300800000, 2461449600000];
const real = Date.now; Date.now = () => 1798380000000;
for (const tz of ['UTC', 'America/Denver', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata', 'Asia/Jerusalem', 'Australia/Lord_Howe', 'Africa/Cairo']) {
  process.env.TZ = tz; new Date().getTimezoneOffset();
  const ts = [...odd]; for (let i = 0; i < 1500; i++) ts.push(Math.floor(9e11 + rnd() * 1.3e12)); for (let d = 0; d < 800; d++) for (const h of [0, 86399999]) { const x = new Date(2025, 0, 1 + d); ts.push(x.getTime() + h); }
  for (const t of ts) for (const k of Object.keys(B)) { const say = (f) => { try { return JSON.stringify(f[k](t)); } catch (e) { return 'THROWS ' + e.message; } }; const x = say(B), y = say(L); n++; (per[k] ||= [0, 0])[0]++; if (x !== y) { bad++; per[k][1]++; if (per[k][1] <= 12) console.log(tz, k, String(JSON.stringify(t) ?? t), '|', x?.slice(0, 160), '|', y?.slice(0, 160)); } }
}
Date.now = real; console.log(n, 'questions,', bad, 'answered otherwise'); console.log(JSON.stringify(per)); process.exit(0);
