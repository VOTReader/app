// every old backup the app's builds wrote, added to a library or put in its place, through the page; then Undo
import { both, sleep } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { sayStored } from '../stored.mjs';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
const F = '/tmp/claude-0/s/624242455109/scratchpad/wt-lane/tools/fixtures/backups/';
const OUT = '/tmp/claude-0/s/624242455109/scratchpad/review/fx/';
// made here: a cut file, a file of no kind, one of a newer build
const cut = OUT + 'cut.votbak', junk = OUT + 'junk.json', newer = OUT + 'newer.json', empty = OUT + 'empty.json';
if (!existsSync(cut)) { const b = readFileSync(F + 'v3-97bda7084-songs.votbak'); writeFileSync(cut, b.subarray(0, b.length - 1000)); writeFileSync(junk, '{"hello": 1}'); const w = JSON.parse(readFileSync(F + 'weekly-ea11d0f33.json', 'utf8')); w.version = 9; if (w.schemaVersion) w.schemaVersion = 99; writeFileSync(newer, JSON.stringify(w)); writeFileSync(empty, ''); }
const FILES = { v1: F + 'v1-bea5877d6.json', v2: F + 'v2-ef8834b90.json', first: F + 'v3-33cbc23d3-first.votbak', nocrc: F + 'v3-a1b87380e-nocrc.votbak', crc: F + 'v3-7bcef9e66-crc.votbak', counts: F + 'v3-ea11d0f33-counts1.votbak', songs: F + 'v3-97bda7084-songs.votbak', weekly: F + 'weekly-ea11d0f33.json', ownBase: OUT + 'export-wt-base.vot', ownLane: OUT + 'export-wt-lane.vot', cut, junk, newer, empty };
const words = (ctx) => ctx.page.evaluate(() => [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].filter((x) => x.getClientRects().length).map((x) => x.innerText.replace(/\s+/g, ' ')).join(' // '));
const has = (ctx, t) => ctx.page.evaluate((t) => [...document.querySelectorAll('button')].some((b) => b.getClientRects().length && b.textContent.trim() === t), t);
const want = (process.argv[2] || Object.keys(FILES).join(',')).split(','), ways = (process.argv[3] || 'merge,replace').split(',');
for (const w of want) for (const way of ways) await both('backup ' + w + ' ' + way, async (ctx, say) => {
  const k = kit(ctx, say), { page } = ctx;
  await openWith(ctx); await sleep(500);
  await sayStored(ctx, say, 'before');
  await k.tab('Read'); await ctx.press(/^Quick settings/); await ctx.press(/^Settings/); await sleep(700); await ctx.press(/^Your Data/i); await sleep(1500); await ctx.snap('your data');
  const [ch] = await Promise.all([page.waitForFileChooser({ timeout: 10000 }), ctx.press(/^Restore from a backup/)]); await ch.accept([FILES[w]]);
  await sleep(2500); say('asked', await words(ctx)); say('focus', await ctx.focus()); await ctx.snap('asked'); say('toast', await k.toasts());
  const label = way === 'merge' ? 'Add what is missing' : 'Replace';
  if (!(await has(ctx, label))) return;
  await ctx.press(new RegExp('^' + label + '$')); if (way === 'replace') { await sleep(700); say('sure', await words(ctx)); await ctx.snap('sure'); if (await has(ctx, 'Replace what is here')) await ctx.press(/^Replace what is here$/, { after: 100 }); }
  await sleep(300); say('toast', await k.toasts());
  await page.waitForFunction(() => document.querySelector('#merge-result-sheet'), { timeout: 40000 }).catch(() => say('no result sheet')); await sleep(1500);
  say('result', await words(ctx)); say('focus', await ctx.focus()); await ctx.snap('result'); await sayStored(ctx, say, 'after');
  if (await has(ctx, 'Undo')) { await page.evaluate(() => [...document.querySelectorAll('#merge-result-sheet button')].find((x) => x.textContent.trim() === 'Undo')?.click()); await sleep(1500); await page.waitForFunction(() => !document.querySelector('#merge-result-sheet') && document.querySelector('.tabbar-tab'), { timeout: 40000 }); await sleep(2500); say('toast', await k.toasts()); await sayStored(ctx, say, 'undone'); await ctx.snap('undone'); }
}, { max: 8, lines: 8, start: { before: [() => { delete window.showOpenFilePicker; }] } });
